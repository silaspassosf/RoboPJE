# RoboPJE — Referência Estrutural Completa para LLMs

> **Objetivo deste documento:** permitir que qualquer LLM (ou novo mantenedor) entenda a arquitetura completa, invariantes, contratos, fluxo de execução e pontos de entrada do **RoboPJE** em uma única leitura — sem precisar varrer 170+ arquivos antes de propor ou aplicar um patch seguro.

---

## 1. Identidade, Stack e Fronteira de Repositório

- **Produto:** Userscript **API-first** para automação do **PJe-KZ** (Justiça do Trabalho, multi-TRT) e portais externos integrados (**SISCONDJ/SIF**, **SISBAJUD**, **Infojud/e-CAC**, **Argos**, **AUD**, **SIMBA/BCB**, **e-Carta**, **SSO OTP**).
- **Stack:** TypeScript `5.8` (strict), Vite `6` + `vite-plugin-monkey`, Vitest `5` + `happy-dom`, **zero runtime `dependencies`** (tudo é empacotado em um único `dist/robopje.user.js` + `dist/robopje.meta.js`).
- **Independência total:** Este repositório não depende de Python nem do repositório `pjeplus`. Toda a validação roda via `npm run check` (`tsc --noEmit` + `vitest run` + `vite build`).
- **Build & Minificação (`v2.6.2` / Fase 1 — `1.324,81 kB` / −20,0% vs `v2.5.130` e −259,9 kB vs Terser puro):**
  - `terser` (`ecma: 2020`, `passes: 3`, `pure_getters: true`, `unsafe_arrows: true`, `toplevel: true`, `reserved: ['Q', 'W']`, `comments: false`);
  - Plugin [`scripts/vite-inline-minify.ts`](../scripts/vite-inline-minify.ts) (`minifyInlineAssetsPlugin`) que minifica **CSS e HTML inline** em template literals com segurança (preservando `calc()`, `var()`, `clamp()`, `url()`, `<pre>`, `<code>`, `<textarea>`, `<script>`, `<style>` e interpolações `${...}`);
  - Plugin [`scripts/vite-string-pool.ts`](../scripts/vite-string-pool.ts) (`compressStringPoolPlugin`, `enforce: 'post'`) calibrado em `vite.config.ts` com **Perfil B** (`minLenUnica: 24`, `minLenRepetida: 24`, `poolPropriedades: false`, `poolRegexStateless: false`, `4.020` entradas únicas, zero indirection de props/regex), `deflate-raw` nível 9 + `basE91` 100% síncrono e **CSP-safe** (zero `eval`/`new Function`), com gate `vm.Script`.
- **Leveza em Runtime (Fase 1):**
  - `REGRAS_PRONTAS_PETICAO` (`src/robo/peticao/regras-catalogo.ts`) e `AUD_DADOS_ORIGINAIS` (`src/modules/aud/aud-dados-padrao.ts`) usam inicialização 100% **lazy** via cache singleton + `Proxy` retrocompatível (`obterRegrasProntasPeticao()` / `obterDadosAudOriginais()`); `carregarCatalogoUsuario()` possui fast-path sem clone profundo quando migrações já foram concluídas.
  - Modal 3 Blocos (`src/ui/modal-shell.ts`) usa **hidratação lazy**: no boot monta apenas `MODAL_FAB_CSS` + `.fab-bar` (`9` nós Shadow DOM); `MODAL_PANEL_CSS` e `.panel` só são construídos na primeira abertura (`abrir()`) ou digitação na busca (`Ctrl+K`).
  - `MutationObserver`s e workers são escopados por rota (`trocar-juiz` gerido pelo `spa-monitor.ts` só em `/minutar`; `baixar-pauta` só em `/pauta-audiencias`; `detalhe-badge`, `filtros-peticoes` e `mandado/limpeza-escaninho` observam seus containers Angular em vez de `document.body`).

---

## 2. Grafo de Camadas e Invariantes (Travados pelo CI)

O arquivo [`tests/architecture-invariants.test.ts`](../tests/architecture-invariants.test.ts) impede regressões estruturais a cada `npm test`:

```text
  src/main.ts
      │
      ▼
  src/app/         (orquestração: host-router, spa-monitor, executor-acoes, registrar-modulos, robo-bridge)
      │
      ├──► src/ui/          (Shadow DOM closed, 3 Blocos, Command Palette Ctrl+K, editores, modais operacionais)
      ├──► src/robo/        (rotinas automáticas: Petição [141 regras], Triagem [B1–B14], Domicílio, Mandado, Regras Extras)
      ├──► src/modules/     (workbenches de domínio: Alvará, Argos, AUD, Auditoria Execução, HCalc, Infojud, Processo, SISBAJUD...)
      └──► src/adapters/dom/ (quarentena DOM: refresh parcial, botão atualizar tarefa)
                  │
                  ▼
            src/pje-api/    (camada REST 100% agnóstica de UI/modules/robo: processo, despacho/, gigs, pec/, movimentos, variados/, audiencias, pericias, acordo, anexar, pipeline)
                  │
                  ▼
            src/core/       (infraestrutura pura: PjeApiClient, storage, gm/sandbox, registry, config, utils/formatacao, dom/helpers, docs/pdf, bridge, updater)
```

### Invariantes Obrigatórios (falham no CI se violados)
1. **`src/core/`** **NUNCA** importa `src/pje-api/`, `src/modules/`, `src/robo/`, `src/ui/` ou `src/app/`.
2. **`src/pje-api/`** **NUNCA** importa `src/ui/`, `src/modules/`, `src/robo/` ou `src/app/`.
3. **Zero importações circulares** em todo `src/` (`detectarCiclosDeImportacao() === []`).
4. **Hardening de segurança** (`tests/security-hardening.test.ts`):
   - `PjeApiClient` bloqueia chamadas *cross-origin* (protege `X-XSRF-TOKEN` e cookies);
   - `montarUrlConferencia` rejeita `javascript:` e `http:`;
   - Importador JSON bloqueia *prototype pollution* (`__proto__`, `constructor`, `prototype`);
   - `secureStorage` falha fechado sem `GM_*`;
   - Modal principal usa Shadow DOM `mode: 'closed'`.
5. **Catálogo de Petições** (`tests/robo-regras.test.ts` + `tests/architecture-invariants.test.ts`):
   - Todas as 141 regras padrão têm IDs únicos e `tooltip` explicativo obrigatório (>10 chars).

---

## 3. Fluxo de Boot, Multi-Host e SPA (`src/main.ts` + `src/app/`)

1. **`src/main.ts` (`@run-at document-idle`):**
   - Ignora iframes (`window.self !== window.top`), exceto em `/aud` (`ehRotaAud()`).
   - Checa `ehHostSuportado(host)` e grava marca idempotente `data-robopje-boot="1"`.
   - Sobe `probeMod.instalarPjeProbeHost()` em todos os domínios suportados.
   - Chama `rotearHostExterno(APP_VERSION)` (`src/app/host-router.ts`):
     - `sso.cloud.pje.jus.br/auth*` → barra OTP SSO (`atalhos`);
     - `aplicacoes1.trt*/ecarta-web/*` → worker e-Carta (`carta`);
     - `cav.receita.fazenda.gov.br/decjuiz/*` → worker e-CAC (`infojud`);
     - `sisbajud.*.jus.br` → host UI + tab-bridge (`sisbajud`);
     - `simba-novo.redejt` / `www3.bcb.gov.br` → worker SIMBA (`simba`);
     - `aud.*` ou `/aud/*` → painel AUD Tempo Real (`aud`);
     - `alvaraeletronico.*` / `siscondj.*` / `/sif` → Painel 2 Dock (`alvara`);
     - Qualquer outro `.jus.br` fora de `^(pje|pje1g|pje2g)` → encerra boot silenciosamente.
   - No **PJe principal**:
     - Sobe workers de rotas internas (refresh de escaninho, limpeza de mandados, worker aba Argos);
     - Carrega catálogo do usuário (`carregarCatalogoUsuario`) + indexa ações + cria `executor` (`src/app/executor-acoes.ts`);
     - Registra todos os Módulos e Rotinas no `moduleRegistry` (`src/app/registrar-modulos.ts`, compartilhando ponte com `src/app/robo-bridge.ts`);
     - Monta o Modal 3 Blocos em Shadow DOM fechado (`src/ui/modal-shell.ts`);
     - Inicia `iniciarMonitorSpaPje` (`src/app/spa-monitor.ts`) que intercepta `history.pushState`/`replaceState`/`popstate` com debounce de `80ms` e `AbortController` por rota.

---

## 4. Contratos Fundamentais (Onde cada primitiva vive)

### 4.1 Cliente HTTP API-First (`src/core/http/pje-client.ts`)
- **Classe:** `PjeApiClient` (instância padrão: `pjeClientPadrao`).
- **Headers automáticos:** `X-XSRF-TOKEN` (lido do cookie `Xsrf-Token` *case-insensitive*), `X-Grau-Instancia` (`1` ou `2`), `credentials: 'include'`.
- **Segurança:** Same-origin estrito (lança `PjeHttpError(403)` para origens diferentes).
- **Performance embutida:**
  - **Cache LRU com TTL** (`cacheTtlMs` em `GET`, capacidade padrão `250` entradas);
  - **Coalescência de GETs *in-flight*** (`inFlightGet`): requisições `GET` idênticas e simultâneas (sem `signal` e sem headers customizados) compartilham a mesma `Promise` de rede;
  - **Invalidação automática:** qualquer `POST`/`PUT`/`PATCH`/`DELETE` limpa `cacheLeitura` + `inFlightGet` e incrementa `cacheGeracao`;
  - Diagnóstico via `client.obterEstatisticasCache()`.
- **Regra de ouro:** toda função em `src/pje-api/` e `src/modules/` recebe `client: PjeApiClient = pjeClientPadrao` como último parâmetro para permitir testes Vitest puros com `fetchFn` mock.

### 4.2 Persistência e Utilitários (`src/core/`)
- `src/core/storage/store.ts`: `storage` (abstrai `GM_getValue`/`GM_setValue` com fallback `localStorage`) e `secureStorage` (falha fechado sem `GM_*`, usado para segredos TOTP/bridge).
- `src/core/utils/formatacao.ts`: **fonte única** de `escapeHtml`, `normalizarTexto`, `normalizarCompacto`, `apenasDigitos`, `aguardarMs`, `parseMoedaBr`, `formatarMoedaBr`, `decodificarEntidadesHtml`.
- `src/core/dom/helpers.ts`: `injetarEstiloUnico(id, css, root?)` e `observarMutacoesDebounced(alvo, cb, opts?)`.
- `src/core/config/acoes-schema.ts` & `acoes-resolver.ts`: schema dos botões do Bloco 1 e resolução flexível independente da aba (`id → tipoAcao+modelo → modelo → tipoAcao+nome → nome`).
- `src/core/config/robo-estado.ts`: persistência de estado ON/OFF e último status das rotinas do Bloco 3 (`robopje_robo_estado_v1`).
- `src/core/registry/modules.ts`: `moduleRegistry` (única fonte que alimenta Bloco 2, Bloco 3, Command Palette `Ctrl+K` e ações do Robô).

---

## 5. Mapa Completo de Domínios (`src/pje-api/`, `src/robo/`, `src/modules/`, `src/ui/`)

### 5.1 Motor REST PJe-KZ (`src/pje-api/`)
| Arquivo / Pasta | Responsabilidade |
|---|---|
| `processo.ts` | Capa do processo, partes por polo, timeline cacheada, audiências básicas, modelos/templates de minuta, clipboard |
| `audiencias.ts` | `listarAudienciasProcesso`, `obterDiaSemanaAudiencia` (`seg/ter/sex` vs `qua/qui`) |
| `despacho.ts` + `despacho/` | Orquestrador de minutas/despachos + submódulos `tipos.ts`, `html-minuta.ts` (puro), `movimentos-minuta.ts`, `auto-assinatura.ts` |
| `gigs.ts` | Atividades, comentários, post-its e `resolverIdOrgaoJulgador` |
| `movimentos.ts` + `movimentos-reativacao.ts` | Transições de tarefa, conclusão ao magistrado e verificação de movimento `"reativado o processo"` pós-sobrestamento |
| `pec.ts` + `pec/` | Expedição de comunicações PEC (`tipos`, `destinatarios`, `ato-agrupado`, `assinatura`, `execucao`) |
| `anexar.ts` | Juntada de documentos HTML/PDF (`minuta/A`) e auto-assinatura |
| `pericias.ts` | Consulta, finalização e solicitação de esclarecimentos de perícias |
| `acordo.ts` | Registro de custas e operações de acordo |
| `variados.ts` + `variados/` | Barrel fino de `bndt-sigilo.ts`, `gigs-prazos.ts` e `processo-atalhos.ts` |
| `variaveis-modelo.ts` | Resolução de variáveis `[maisPje:...]` em minutas |
| `pipeline.ts` | Execução de ações compostas em ondas sequenciais/paralelas |
| `modelos-crud.ts`, `assinatura-espera.ts`, `fechar-aba.ts` | CRUD de modelos, espera de assinatura e fechamento seguro de abas |

### 5.2 Motor do Robô (`src/robo/`)
- **Petição (`src/robo/peticao/`) — Arquitetura em 4 camadas (v2.6.0):**
  1. **Contexto Processual Unificado (`contexto-processual.ts`)**: consulta declarativa de timeline, contagem de dias desde documento, quórum de partes pós-marco (advogado + PJDP + petição conjunta no preâmbulo) e detecção de despacho de indicação de meios.
  2. **Motor de Regras (`regras-motor.ts`)**: avaliador booleano recursivo (`E`/`OU`) com operadores de texto (`contem`, `nao_contem`, `proximo_de`, `regex`...) e numéricos sobre `CAMPOS_ALVO` (incluindo `pet_tem_anexo`, `tl_doc_dias`, `tl_movimento`, `tl_quorum_partes`, `tl_despacho_indicacao_meios`, `pericia_situacao`, `acordo_pendente`, `gigs_aberto`).
  3. **Roteador Semântico por Descrição (`roteador-descricao.ts`)**: 16 núcleos semânticos (`NUCLEOS_DESCRICAO`) que priorizam famílias compatíveis com a `descricao` confirmada no texto e afastam famílias conflitantes, respeitando precedência absoluta (`REGRAS_PRECEDENCIA_ABSOLUTA`).
  4. **Catálogo Modular (`regras-catalogo.ts` → `catalogo/`)**:
     - `catalogo/helpers.ts`: builders (`btnGigs`, `btnDesp`, `btnPet`, `acaoModulo`, `CONDICOES_ASSISTENTE_SEM_DESPACHO`);
     - `catalogo/grupo-apagar.ts`: precedência máxima + Grupo 1 Apagar;
     - `catalogo/grupo-pericias.ts`: Grupo 2 Perícias;
     - `catalogo/grupo-recurso.ts`: Grupo 3 Recurso;
     - `catalogo/grupo-diretos.ts`: Grupo 4 Diretos;
     - `catalogo/grupo-analise.ts`: Grupo 5 Padrão Análise (inclui fallback #141 `pet_analise_auditoria_pos_indicacao_meios`).
  5. **Executor Modular (`coletor-executor.ts` → `executor/`)**:
     - `executor/tipos.ts`: tipos + `ehRascunhoNaoAssinadoTimeline` + `tipoAtoJudicialDoc`;
     - `executor/admissibilidade-ro.ts`: classificação de decisão de admissibilidade de RO e contrarrazões;
     - `executor/coletor-contexto.ts`: coleta API-first sob demanda (`analisePrecisaMeta` → só busca o que as regras ativas realmente usam);
     - `executor/storage-migracoes.ts`: persistência + 26 migrações *one-shot* de `localStorage` + `verificarVinculosRegraPeticao`;
     - `executor/despachador-acoes.ts`: execução de módulos, catálogo, limpeza DOM/habilitação, auditoria patrimonial e esclarecimentos;
     - `coletor-executor.ts`: orquestrador `executarRotinaPeticaoCompleta` + barrel retrocompatível.
  6. **UI & Auditoria:** `modal-ui.ts` (gerenciador + editor de regras com controles de contexto/quórum), `modal-config-pesquisas.ts` (sub-modal de pesquisas patrimoniais), `auditoria-pesquisas.ts`, `limpeza-escaninho.ts`, `botao-atalho-timeline.ts`, `manifestacoes-laudo.ts`.
- **Triagem (`src/robo/triagem/`):** `analise.ts` (B1–B14), `coletor-executor.ts`, `modal-ui.ts`.
- **Domicílio (`src/robo/domicilio/`):** `regras.ts`, `rotina.ts`, `modal-ui.ts`.
- **Mandado (`src/robo/mandado/`):** `limpeza-escaninho.ts` (compartilha `src/robo/shared/escaninho-base.ts` com `peticao/limpeza-escaninho.ts`).
- **Regras Extras (`src/robo/regras-extras/`):** `rascunhos.ts`, `motor.ts`, `modal-ui.ts`, `botao-assinar-timeline.ts`.

### 5.3 Módulos de Domínio (`src/modules/`)
| Módulo | Pasta | Nota arquitetural |
|---|---|---|
| **Alvará** | `src/modules/alvara/` | Painel 1 (PJe `/detalhe`) + Painel 2 Dock (SISCONDJ/SIF) via `GM_*` (`tipos.ts`, `estado.ts`, `dados-processo.ts`, `extracao.ts`, `minuta.ts`, `siscon-contas*.ts`) |
| **Argos** | `src/modules/argos/` | Reaproveitamento Art. 131 + gerador de PDFs (`tipos.ts`, `index.ts`, `argos-modals.ts`, `argos-tab-worker.ts`, `poupa-pdf.ts`) |
| **AUD** | `src/modules/aud/` | `aud-api.ts` (API pura), `detalhe-badge.ts`, `marcar-modal.ts`, `baixar-pauta.ts`, `tempo-real-*` (assistente de sala) |
| **Auditoria Execução** | `src/modules/auditoria-execucao/` | Módulo nativo de auditoria patrimonial (manual e contextual pós-indicação de meios) |
| **HCalc** | `src/modules/hcalc/` | Homologação de cálculos (`parser.ts`, `pdf-reader.ts`, `prep.ts`, `overlay.ts`, `minuta-generator.ts`, `draft-storage.ts`) |
| **Infojud / e-CAC** | `src/modules/infojud/` | `certidao-api.ts`, `decjuiz.ts`, `ecac-client.ts`, `ecac-tab-worker.ts`, `minutas-worker.ts`, `infojud-modal.ts` |
| **Processo** | `src/modules/processo/` | `timeline-check.ts` (leitura/filtro/seleção de timeline), `check.ts` (overlay Check), `pgto.ts`, `edital.ts`, `ecarta.ts`, `debito.ts`, `extrator-doc.ts` |
| **SISBAJUD** | `src/modules/sisbajud/` | Bridge cross-tab + minuta automática + séries + extração de PDF |
| **Outros** | `atalhos/`, `carta/`, `escaninho/`, `modelos/`, `pdf/`, `pesquisa-f1/`, `probe/`, `retificar/`, `simba/`, `trocar-juiz/` | Utilitários especializados e quarentena DOM pontual |

---

## 6. Guia Rápido: "Onde Mexer Para Cada Tarefa"

| Objetivo do Patch | Arquivos-Alvo | Testes Obrigatórios |
|---|---|---|
| Adicionar/editar regra de petição | `src/robo/peticao/catalogo/grupo-*.ts` (+ migração em `executor/storage-migracoes.ts` se impactar usuários existentes) | `tests/robo-regras.test.ts` + `tests/architecture-invariants.test.ts` (atualizar contagem se adicionar regra!) |
| Adicionar novo campo/operador no motor de petições | `src/robo/peticao/regras-motor.ts` + `contexto-processual.ts` + `executor/coletor-contexto.ts` + `modal-ui.ts` | `tests/robo-regras.test.ts` |
| Adicionar núcleo no roteador por descrição | `src/robo/peticao/roteador-descricao.ts` | `tests/robo-regras.test.ts` |
| Adicionar endpoint REST PJe-KZ | `src/pje-api/<dominio>.ts` (ou novo arquivo em `src/pje-api/`) recebendo `client = pjeClientPadrao` | `tests/pje-api-domains.test.ts` |
| Corrigir despacho/minuta/movimentos | `src/pje-api/despacho/` (`html-minuta.ts`, `movimentos-minuta.ts`, `auto-assinatura.ts`) ou `src/pje-api/despacho.ts` | `tests/pje-api.test.ts` + `tests/pje-api-domains.test.ts` |
| Novo módulo no Bloco 2 | `src/modules/<nome>/index.ts` + registro em `src/app/registrar-modulos.ts` | Novo `tests/modules-<nome>.test.ts` |
| Nova rota/worker SPA no PJe | `src/app/spa-monitor.ts` (sempre limpar observers/timers ao sair da rota) | `tests/spa-monitor.test.ts` |
| Otimização de build / minificação | `scripts/vite-inline-minify.ts`, `scripts/vite-string-pool.ts` e `vite.config.ts` | `tests/inline-minify.test.ts` + `tests/string-pool-bundle.test.ts` + `tests/pdf-lazy-loader.test.ts` |

---

## 7. Armadilhas Conhecidas (Gotchas)

1. **`tests/architecture-invariants.test.ts` trava a contagem exata de regras padrão (`141`)**: ao adicionar/remover regra no catálogo padrão, atualize a asserção e garanta `tooltip` não-vazio + migração *one-shot* em `storage-migracoes.ts`.
2. **Mocks parciais em `tests/spa-monitor.test.ts`**: `spa-monitor.test.ts` faz `vi.mock('@/robo', ...)` parcial — nunca dependa de um novo export de `@/robo` em `src/app/spa-monitor.ts` ou `src/app/robo-bridge.ts` sem conferir o mock.
3. **Sem `window`/`document` em `src/pje-api/` puro** (exceto helpers explícitos de auto-assinatura/conferência que guardam `typeof document !== 'undefined'`).
4. **Rascunhos na timeline**: `/timeline?somenteDocumentosAssinados=false` devolve minutas não assinadas (`data: null`, sem signatário). Use sempre `ehRascunhoNaoAssinadoTimeline()` antes de tratar um item como ato judicial proferido.
5. **Coalescência no `PjeApiClient`**: `inFlightGet` só coalesce `GET`s **concorrentes** sem `signal` e sem headers customizados. Nunca mute o objeto `res.data` retornado em cache/coalescência in-place.
6. **Sanitização LGPD no CI**: `.github/workflows/ci.yml` falha o build se qualquer arquivo em `tests/` ou `docs/` contiver número de processo real no padrão TRT-2 fora de `0000001-00.2025.5.02.0001` / `0000002-00.2025.5.02.0001`.
7. **Windows `%TEMP%` com `esbuild`**: se `vite build` falhar com acesso negado em `%TEMP%`, redirecione `$env:TEMP` e `$env:TMP` para `.scratch\tmp`.

---

## 8. Checklist Final de Qualquer Patch

- [ ] `npm run check` passa 100% (`tsc --noEmit` + `vitest run` + `vite build`).
- [ ] Zero importações circulares e zero violações de camada (`architecture-invariants.test.ts` verde).
- [ ] Nenhum dado real de processo/parte em `tests/` ou `docs/`.
- [ ] Nenhum arquivo de `dist/` ou `.scratch/` no `git status`.
- [ ] Se houver mudança reaproveitável no fluxo Python/Playwright (`pjeplus`), registrada em [`docs/SYNC_PW_BACKLOG.md`](SYNC_PW_BACKLOG.md).
- [ ] Para release: bump SemVer em `package.json` + `package-lock.json` → push `main` → tag `vX.Y.Z`.
