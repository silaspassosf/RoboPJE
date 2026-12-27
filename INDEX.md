# RoboPJE — INDEX (Mapa Rápido para Novas Sessões)

> Guia de navegação direta do repositório **RoboPJE** (`github.com/silaspassosf/RoboPJE`) para iniciar rapidamente em outro PC ou nova sessão de desenvolvimento/IA.
> Para referência arquitetural completa (contratos, invariantes, gotchas e "onde mexer"), veja **[docs/LLM_ARCHITECTURE_REFERENCE.md](docs/LLM_ARCHITECTURE_REFERENCE.md)**.

---

## 1. Checklist de início em novo PC / nova sessão

1. Confirmar repositório e branch: `git branch --show-current` → **`main`**.
2. Instalar dependências (se novo PC): `npm install`.
3. Validar ambiente local: `npm run check` (`tsc --noEmit` + `vitest run` + `vite build`).
   - Se `esbuild` falhar com acesso negado em `%TEMP%` no Windows, aponte `TEMP`/`TMP` para `.scratch/tmp`.
4. Para testar ao vivo no navegador com HMR: `npm run dev`.
5. **Publicação obrigatória** após qualquer edição:
   - Bump SemVer estável em `package.json` e `package-lock.json` → `npm run check` → commit (sem `dist/`) → `git push origin main` → `git tag v<versao> && git push origin v<versao>`.

---

## 2. Entrypoint e Camada de Aplicação (`src/main.ts`, `src/app/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/main.ts` | Bootstrap do userscript (`@run-at document-idle`), inicialização por host |
| `src/app/host-router.ts` | Roteamento por domínio (PJe-KZ, SISBAJUD, SISCONDJ/SIF, e-CAC/Infojud, Argos, AUD, SIMBA, e-Carta, SSO) |
| `src/app/registrar-modulos.ts` | Registro central de todos os módulos e rotinas no `moduleRegistry` |
| `src/app/executor-acoes.ts` | Executor de ações configuráveis/pipelines |
| `src/app/robo-bridge.ts` | Ponte compartilhada entre `registrar-modulos` e `spa-monitor` (ações do Robô, audiência, toasts de escaninho) |
| `src/app/spa-monitor.ts` | Observador de navegação SPA do PJe-KZ com debounce e `AbortController` |

---

## 3. Núcleo e Infraestrutura (`src/core/`, `src/adapters/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/core/http/pje-client.ts` | Cliente HTTP único com XSRF, same-origin, cache LRU por TTL e coalescência de `GET`s *in-flight* |
| `src/core/http/cep.ts` | Consulta de CEP |
| `src/core/storage/store.ts` | Persistência local (`storage` + `secureStorage` fail-closed) |
| `src/core/gm/sandbox.ts` | Camada de abstração de APIs Tampermonkey (`GM_*`) |
| `src/core/registry/modules.ts` | Registry único de módulos e rotinas |
| `src/core/config/acoes-schema.ts` | Schema tipado das ações do Bloco 1 |
| `src/core/config/acoes-resolver.ts` | Resolução flexível de ações no catálogo (independente da aba) |
| `src/core/config/catalogo-padrao.ts` | Catálogo base seco (7 abas + `ferramentas`), persistência e migração |
| `src/core/config/importador.ts` | Importação/exportação JSON com proteção contra *prototype pollution* |
| `src/core/config/regionais.ts` | Configurações por TRT/regional |
| `src/core/config/robo-estado.ts` | Estado persistente ON/OFF e status das rotinas do Robô |
| `src/core/config/vinculos-modulos.ts` | Vínculos configuráveis entre módulos e botões do catálogo |
| `src/core/docs/leitor-pdf-doc.ts` | Leitura lazy de PDFs/documentos do processo (`pdf.js`/`pdf-lib`) |
| `src/core/dom/helpers.ts` | `injetarEstiloUnico` e `observarMutacoesDebounced` |
| `src/core/bridge/companion-client.ts` | Cliente opcional da bridge local (`127.0.0.1:8765`, OTP/PDF) |
| `src/core/updater.ts` | Verificação de atualização no GitHub Releases (desacoplado de UI via callback) |
| `src/core/utils/formatacao.ts` | Fonte única: `escapeHtml`, `normalizarTexto`, `normalizarCompacto`, `apenasDigitos`, moeda BR, entidades HTML |
| `src/adapters/dom/pje-refresh.ts` | Quarentena DOM — refresh parcial leve da UI do PJe |
| `src/adapters/dom/botao-atualizar-tarefa.ts` | Botão pontual de atualização de tarefa em `/detalhe` |

---

## 4. Motor REST PJe-KZ (`src/pje-api/`)

| Arquivo / Pasta | Responsabilidade |
|---|---|
| `src/pje-api/processo.ts` | Capa, partes, audiências básicas, timeline cacheada, documentos e templates |
| `src/pje-api/audiencias.ts` | `listarAudienciasProcesso` e cálculo de dia da semana/pauta (`seg/ter/sex` vs `qua/qui`) |
| `src/pje-api/gigs.ts` | Criação, leitura e gestão de atividades/comentários/post-its GIGS |
| `src/pje-api/despacho.ts` + `despacho/` | Orquestrador + `tipos.ts`, `html-minuta.ts`, `movimentos-minuta.ts`, `auto-assinatura.ts` |
| `src/pje-api/movimentos.ts` + `movimentos-reativacao.ts` | Transição de tarefas, conclusão e guarda pós-sobrestamento |
| `src/pje-api/anexar.ts` | Juntada e anexação de documentos HTML/PDF |
| `src/pje-api/pec.ts` + `pec/` | Expedição de comunicações/PEC (`tipos`, `destinatarios`, `ato-agrupado`, `assinatura`, `execucao`) |
| `src/pje-api/pericias.ts` | Perícias (consulta, finalização, esclarecimentos) |
| `src/pje-api/acordo.ts` | Custas e operações de acordo |
| `src/pje-api/variados.ts` + `variados/` | Barrel fino de `bndt-sigilo.ts`, `gigs-prazos.ts` e `processo-atalhos.ts` |
| `src/pje-api/variaveis-modelo.ts` | Resolução de variáveis `[maisPje:...]` em minutas |
| `src/pje-api/pipeline.ts` | Composição sequencial/paralela de etapas API |
| `src/pje-api/modelos-crud.ts`, `assinatura-espera.ts`, `fechar-aba.ts` | CRUD de modelos, espera de assinatura e fechamento de aba |

---

## 5. Módulos de Domínio (`src/modules/`)

| Módulo | Pasta | Arquivos-chave |
|---|---|---|
| **Alvará** | `src/modules/alvara/` | `tipos.ts`, `estado.ts`, `dados-processo.ts`, `extracao.ts`, `leitor-decisao.ts`, `minuta.ts`, `siscondj.ts`, `preenchimento-*.ts`, `siscon-contas*.ts`, `overlay-painel1.ts`, `dock-painel2.ts`, `index.ts` |
| **Argos** | `src/modules/argos/` | `tipos.ts`, `index.ts`, `argos-modals.ts`, `argos-tab-worker.ts`, `poupa-pdf.ts` |
| **Atalhos** | `src/modules/atalhos/` | `index.ts` — atalhos de teclado e OTP SSO |
| **AUD** | `src/modules/aud/` | `aud-api.ts`, `index.ts`, `marcar-modal.ts`, `detalhe-badge.ts`, `baixar-pauta.ts`, `ecarta-api.ts`, `tempo-real-*.ts` |
| **Auditoria Execução** | `src/modules/auditoria-execucao/` | `index.ts` — auditoria patrimonial manual e contextual |
| **Carta** | `src/modules/carta/` | `index.ts` — expedição de cartas / e-Carta |
| **Escaninho** | `src/modules/escaninho/` | `index.ts`, `filtros-peticoes.ts` |
| **HCalc** | `src/modules/hcalc/` | `index.ts`, `parser.ts`, `pdf-reader.ts`, `prep.ts`, `overlay*.ts`, `draft-storage.ts`, `minuta-generator.ts`, `timeline-dom.ts` |
| **Infojud / e-CAC** | `src/modules/infojud/` | `certidao-api.ts`, `index.ts`, `decjuiz.ts`, `ecac-client.ts`, `ecac-tab-worker.ts`, `infojud-modal.ts`, `minutas-worker.ts` |
| **Modelos** | `src/modules/modelos/` | `variaveis-ui.ts` — barra de variáveis no editor de modelos |
| **PDF** | `src/modules/pdf/` | `compress.ts` — compressão/ajuste de PDF |
| **Pesquisa F1/F2** | `src/modules/pesquisa-f1/` | `index.ts` — pesquisa rápida de processos |
| **Probe** | `src/modules/probe/` | `index.ts`, `pje-probe-core.ts` — captura/inspeção de chamadas REST |
| **Processo** | `src/modules/processo/` | `timeline-check.ts`, `check.ts`, `pgto.ts`, `debito.ts`, `ecarta.ts`, `edital.ts`, `extrator-doc.ts`, `index.ts` |
| **Retificar / SIMBA / SISBAJUD / Trocar Juiz** | `src/modules/{retificar,simba,sisbajud,trocar-juiz}/` | Retificação de autuação, SIMBA, SISBAJUD cross-tab e troca rápida de magistrado |

---

## 6. Rotinas Automáticas (`src/robo/`) e UI (`src/ui/`)

### `src/robo/`
- `src/robo/index.ts`, `src/robo/ui-helpers.ts`, `src/robo/shared/escaninho-base.ts`
- `src/robo/peticao/`:
  - `contexto-processual.ts`, `regras-motor.ts`, `roteador-descricao.ts`, `regras.ts`
  - `regras-catalogo.ts` + `catalogo/{helpers,grupo-apagar,grupo-pericias,grupo-recurso,grupo-diretos,grupo-analise}.ts`
  - `coletor-executor.ts` + `executor/{tipos,admissibilidade-ro,coletor-contexto,storage-migracoes,despachador-acoes}.ts`
  - `auditoria-pesquisas.ts`, `manifestacoes-laudo.ts`, `limpeza-escaninho.ts`, `botao-atalho-timeline.ts`, `modal-ui.ts`, `modal-config-pesquisas.ts`
- `src/robo/domicilio/` — `regras.ts`, `rotina.ts`, `modal-ui.ts`
- `src/robo/triagem/` — `analise.ts`, `coletor-executor.ts`, `modal-ui.ts`
- `src/robo/mandado/` — `limpeza-escaninho.ts`
- `src/robo/regras-extras/` — `rascunhos.ts`, `motor.ts`, `modal-ui.ts`, `botao-assinar-timeline.ts`

### `src/ui/`
- `modal-shell.ts`, `modal-shell-css.ts`, `modal-shell-palette.ts` — Modal 3 Blocos em Shadow DOM fechado + Command Palette (`Ctrl+K`)
- `dialog-kit.ts`, `modais-operacionais.ts` (`modais-operacionais/{shared,anexar-pdf,escolher-destinatarios,ctrl-comunicacao,modo-modelo}.ts`), `modais-operacionais-css.ts`, `rascunho-ato-dialog.ts`, `toasts-e-progresso.ts`
- `editor-acoes.ts`, `editor-acao-form.ts`, `criar-modelo-modal.ts`, `importador-modal.ts`, `vinculos-modulo-ui.ts`

---

## 7. Build, Documentação e Testes

- `vite.config.ts` + `scripts/vite-inline-minify.ts` + `scripts/vite-string-pool.ts` — empacotamento `vite-plugin-monkey` + Terser (`passes: 3`) + minificação segura de CSS/HTML inline + String/Prop/RegExp Pool (`deflate-raw` + `basE91`, 100% CSP-safe)
- `vitest.config.ts`, `tsconfig.json` — testes `happy-dom` e tipagem estrita
- `tests/architecture-invariants.test.ts` + `tests/string-pool-bundle.test.ts` — guarda contra ciclos, fronteiras de camada e integridade do String-Pool CSP-safe
- `docs/LLM_ARCHITECTURE_REFERENCE.md` — referência estrutural completa para LLMs
- `docs/SYNC_PW_BACKLOG.md` — backlog simples das melhorias para transposição futura ao PW (`pjeplus`)
- `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/PJE_API_REFERENCE.md`, `docs/BUSINESS_RULES.md`, `docs/COMPANION_BRIDGE.md`, `docs/TESTING_AND_FIXTURES.md`
