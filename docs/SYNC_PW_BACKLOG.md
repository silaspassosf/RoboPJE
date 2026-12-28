# Backlog de Transposição RoboPJE → PW (`pjeplus` / Python)

> **Propósito:** manter um registro simples e objetivo das melhorias estruturais e de desempenho aplicadas apenas no **RoboPJE** (a partir da reestruturação `v2.6.0`), indicando claramente o que vale transpor depois para o fluxo Playwright/Python (`pjeplus`) e o que é exclusivo do userscript.

---

## Legenda de Status
- `⬜ Pendente`: aplicável ao PW (`pjeplus`) e ainda não transposto.
- `✅ Já existe / Paridade OK`: já implementado no PW (`pjeplus`).
- `➖ Exclusivo RoboPJE`: específico de userscript/browser/Vite — não precisa transpor.

---

## Reestruturação `v2.6.0` (Limpeza Agressiva, Modularização & Minificação)

| # | Melhoria no RoboPJE | Status PW | O que transpor para o `pjeplus` (se cabível) |
|---|---|---|---|
| 1 | **Coalescência de `GET`s *in-flight* + Cache LRU limitado** (`src/core/http/pje-client.ts`) | ⬜ Pendente | Adicionar cache LRU com TTL curto + invalidação automática em `POST/PUT/PATCH/DELETE` no cliente HTTP Python (`pje_api/client.py` ou equivalente), reduzindo chamadas repetidas de `processo`/`timeline`/`partes` por processo. |
| 2 | **Quebra de ciclos de importação (`15 → 0`) + Teste de Invariantes Arquiteturais** (`tests/architecture-invariants.test.ts`) | ⬜ Pendente | Incorporar checagem de grafo acíclico e fronteiras de camada (`pje_api/` não importa `fluxos/` nem `ui/`) em `tools/check_pw.py`. |
| 3 | **Extração de `pje-api/audiencias.ts` e `pje-api/movimentos-reativacao.ts`** | ⬜ Pendente | Verificar se consultas de audiências e verificação pós-sobrestamento (`reativado o processo`) estão isoladas na camada `pje_api/` no Python sem acoplamento de fluxo. |
| 4 | **Modularização do catálogo de regras de petição por grupo** (`src/robo/peticao/catalogo/grupo-*.ts`) | ⬜ Pendente | No Python, `fluxos/peticao/regras_execucao.py` ainda concentra muitos helpers e regras num único arquivo; avaliar divisão por grupo/domínio (`apagar`, `pericias`, `recurso`, `diretos`, `analise`) mantendo `regras_execucao.py` como fachada. |
| 5 | **Separação do executor de petições em submódulos** (`executor/{tipos,admissibilidade-ro,coletor-contexto,storage-migracoes,despachador-acoes}.ts`) | ⬜ Pendente | `admissibilidade-ro.ts` e `coletor-contexto.ts` têm paralelo direto com `fluxos/peticao/api/contexto_api.py` e `contexto_processual.py`; `storage-migracoes.ts` é específico do RoboPJE. |
| 6 | **Modularização de `pje-api/despacho/` e `pje-api/variados/`** | ⬜ Pendente | Opcional: espelhar separação pura de `html-minuta` e `movimentos-minuta` se `pje_api/` Python crescer em complexidade. |
| 7 | **Centralização de `normalizarTexto`/`normalizarCompacto` e eliminação de `escapeHtml` duplicado** (`src/core/utils/formatacao.ts`) | ✅ Já existe / Paridade OK | No Python, normalização já está centralizada em `fluxos/peticao/core/normalizacao.py` e `contexto_processual.py`. |
| 8 | **Núcleo compartilhado de limpeza de escaninho** (`src/robo/shared/escaninho-base.ts`) | ➖ Exclusivo RoboPJE | Específico dos monitores de UI/escaninho no navegador. |
| 9 | **Utilitários DOM com debounce (`src/core/dom/helpers.ts`) e ponte `src/app/robo-bridge.ts`** | ➖ Exclusivo RoboPJE | Específico de `MutationObserver`, Shadow DOM e ciclo de vida do userscript. |
| 10 | **Minificador seguro de CSS + HTML inline (`scripts/vite-inline-minify.ts`) e otimizações `esbuild`** | ➖ Exclusivo RoboPJE | Específico do empacotamento Vite/Tampermonkey (`robopje.user.js`). |
| 11 | **Documentação estrutural para contribuidores e LLMs** (`README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/LLM_ARCHITECTURE_REFERENCE.md`) | ⬜ Pendente | Opcional: replicar o formato conciso de referência estrutural para LLMs no `pjeplus` se desejar padronizar os dois repos. |

---

## Otimização de Bundle `v2.6.1` (`1.656,6 kB → 1.185,8 kB`, −28,4%, 100% CSP-safe)

| # | Melhoria no RoboPJE | Status PW | O que transpor para o `pjeplus` (se cabível) |
|---|---|---|---|
| 12 | **Builders posicionais compactos no catálogo de regras** (`R`, `E`, `OU`, `c` em `src/robo/peticao/catalogo/helpers.ts` e `grupo-*.ts`) | ⬜ Pendente | Opcional: adotar helpers compactos análogos se o catálogo Python crescer em verbosidade (em Python já é compacto). |
| 13 | **Compactação declarativa de migrações de storage** (`src/robo/peticao/executor/storage-migracoes.ts`: 696 → 342 linhas) | ➖ Exclusivo RoboPJE | Específico do `localStorage` do userscript no navegador. |
| 14 | **Terser (`passes: 3`) + String/Prop/RegExp Pool comprimido** (`scripts/vite-string-pool.ts`, `deflate-raw` + `basE91`, zero `eval`, gate `vm.Script`) | ➖ Exclusivo RoboPJE | Específico do empacotamento single-file Tampermonkey (`robopje.user.js`). |

---

## Otimizações de Runtime — Fase 1 (`v2.6.2`)

| # | Melhoria no RoboPJE | Status PW | O que transpor para o `pjeplus` (se cabível) |
|---|---|---|---|
| 15 | **Inicialização 100% lazy de catálogos/presets pesados** (`obterRegrasProntasPeticao()` + Proxy em `src/robo/peticao/regras-catalogo.ts`, `obterDadosAudOriginais()` + Proxy em `src/modules/aud/aud-dados-padrao.ts`, fast-path de `carregarCatalogoUsuario()` em `src/core/config/catalogo-padrao.ts`) | ⬜ Pendente | Opcional: avaliar lazy init para catálogos grandes carregados no import de módulos de fluxo no Python caso o tempo de startup do `pw.py` cresça. |
| 16 | **Hidratação lazy do Modal 3 Blocos** (`MODAL_FAB_CSS` + `MODAL_PANEL_CSS` em `src/ui/modal-shell.ts`, `9` nós Shadow DOM no boot vs `42` antes; `.panel` só nasce na abertura/busca) | ➖ Exclusivo RoboPJE | Específico de Shadow DOM e UI injetada no navegador. |
| 17 | **Escopamento estrito de `MutationObserver`s e workers por rota** (`trocar-juiz` só em `/minutar`, `baixar-pauta` só em `/pauta-audiencias`, `detalhe-badge`/`filtros-peticoes`/`mandado` escopados aos containers Angular; `0` observers em `document.body` em `/detalhe`) | ➖ Exclusivo RoboPJE | Específico do ciclo de vida SPA/DOM do userscript. |
| 18 | **Calibragem do String-Pool para Perfil B** (`minLenUnica: 24`, `minLenRepetida: 24`, `poolPropriedades: false`, `poolRegexStateless: false` em `vite.config.ts`; `4.020` entradas únicas vs `8.463`, zero indirection de props/regex, decode `−31%` a `−40%`) | ➖ Exclusivo RoboPJE | Específico do empacotamento single-file Tampermonkey (`robopje.user.js`). |

---

## Como atualizar este documento em futuros patches
Ao finalizar um patch no **RoboPJE** que altere regras jurídicas, endpoints da API do PJe ou otimizações de rede/lógica:
1. Adicione uma linha na tabela correspondente (ou crie uma nova seção `v2.x.y`).
2. Marque `⬜ Pendente` se a melhoria ainda não existir no `pjeplus`, indicando o módulo-alvo em Python.
3. Quando for transposto para o `pjeplus`, altere o status para `✅ Transposto (commit <hash>)`.

---

## Auditoria Fluxo Petição `04/12`–`18/12` (`v2.6.3`)

| # | Melhoria | Status PW | Detalhe |
|---|---|---|---|
| 19 | **Paridade auditoria `04/12`–`18/12` (142 regras)** | ✅ Já existe / Paridade OK | `ato_parcelamento` / `pet_analise_parcelamento_916` (art. 916 CPC), `justificativa_ausencia` em fase `Arquivados` (+ isenção/dispensa de custas com trava de Ata), `perito`/`perita`, `esclarecimentos` em `tipo` ou `desc`, `quebra de acordo`, `art. 855-b` em HTE (anti-custas), e `ato_xptema75` alinhado (sem penhora de aposentadoria). |
| 20 | **5 furos do roteador + 3 padrões reais (`v2.6.4`, 143 regras)** | ✅ Já existe / Paridade OK | `prosseguimento` sem `"da"`, confirmação ampliada em `auditoria_pesquisas` (`simba`/`coaf`/`penhora`/`bloqueio`), `reapresentação cálculos`, núcleo `adiamento_audiencia`, fallback `ato_jucesp_idpj` no Python, `JUNTADA VIDEO` (`ratificando os termos do acordo`), `auto negativo de leilao` (`pet_analise_leilao_negativo_meios` / `mod_despacho_xsmeios`) e `retificacao e baixa na ctps` / `guias do seguro desemprego`. |
