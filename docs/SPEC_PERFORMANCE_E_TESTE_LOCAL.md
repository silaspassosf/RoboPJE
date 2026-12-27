# SPEC — Leveza de Carregamento, Execução e Validação Local (RoboPJE)

> **Objetivo:** guiar o agente local (com acesso ao PC e ao navegador de teste já logado nos portais) para **medir em ambiente real**, **decidir com dados** e **implementar otimizações de carregamento, memória e execução** no **RoboPJE**, mantendo a **manutenção simples e descomplicada** e **100% de segurança (zero mutações em processos reais durante os testes)**.

---

## 1. Contexto Atual (`v2.6.1` na `main`)

- **Repositório:** `silaspassosf/RoboPJE` (branch `main`, baseline atual: `v2.6.1`, commit `7dccb4d`).
- **Não alterar:** repositório `pjeplus` (apenas atualizar `docs/SYNC_PW_BACKLOG.md` se algo for transponível ao Python).
- **Estado atual do bundle (`v2.6.1`):**
  - `dist/robopje.user.js`: **1.185,80 kB** (−28,4% vs `1.656,63 kB` da `v2.5.130`).
  - Pipeline atual: Terser (`passes: 3`) + `scripts/vite-inline-minify.ts` (CSS+HTML) + `scripts/vite-string-pool.ts` (`deflate-raw` + `basE91`, 100% CSP-safe, zero `eval`/`new Function`).
  - Testes: **30 arquivos / 367 testes** verdes (`npm run check`), 0 ciclos de importação, 0 violações de camada (`tests/architecture-invariants.test.ts`).
- **Distribuição real do peso por domínio (`src/`):**
  - `src/robo/peticao` (`442,7 KB`)
  - `src/pje-api` (`392,5 KB`)
  - `src/ui` (`321,2 KB`)
  - `src/modules/hcalc` (`263,8 KB`)
  - `src/modules/aud` (`239,8 KB`)
  - `src/modules/alvara` (`237,5 KB`)
  - `src/modules/sisbajud` (`175,7 KB`)
  - `src/modules/argos` (`133,1 KB`)
  - `src/modules/processo` (`130,6 KB`)
  - `src/modules/infojud` (`118,2 KB`)
  - Demais (`core`, `app`, `triagem`, `regras-extras`, `domicilio`, `mandado`, `simba`, `auditoria-execucao`, `retificar`): ~`560 KB`.

**Principal gargalo de carregamento e execução hoje:**
Mesmo quando o usuário abre uma aba simples (ou um portal externo como SISCONDJ, SISBAJUD, AUD, e-CAC ou SSO), o userscript hoje:
1. Decodifica todo o string-pool (`8.463` entradas / `455 KB` de texto) de forma síncrona no boot;
2. Avalia módulos pesados e inicializa estruturas *eager* no top-level (ex.: `REGRAS_PRONTAS_PETICAO = criarRegrasProntasPeticao()`, `aud-dados-padrao`, catálogo completo);
3. Monta o Shadow DOM completo do Modal 3 Blocos e instala `MutationObserver`s no boot mesmo quando a aba ainda não abriu o modal ou não está na rota daquela feature.

---

## 2. Regras Inegociáveis de Segurança nos Testes (Modo Somente-Leitura)

Ao usar o navegador teste com logins/tokens reais:
1. **PROIBIDO qualquer escrita em processo real:** não clicar em ações que executem `POST`, `PUT`, `PATCH` ou `DELETE` no PJe-KZ, SISCONDJ, SISBAJUD, AUD ou e-CAC (sem despachar, sem assinar, sem criar GIGS, sem limpar escaninho, sem enviar PEC).
2. **Permitido apenas `GET` / leitura e UI passiva:**
   - Abrir páginas reais (`/pjekz/processo/<id>/detalhe`, escaninho, `/aud`, SISCONDJ, SISBAJUD, e-CAC);
   - Medir tempos de parse, inflate, boot, RAM e Long Tasks;
   - Abrir/fechar Modal 3 Blocos, alternar abas, abrir `Ctrl+K`, abrir modal de configuração de Petições (sem disparar execução);
   - Validar leitura de token `Xsrf-Token` + `GET`s read-only (`/processos/id/...`, `/timeline`, `/partes`, cache LRU e coalescência).
3. **LGPD:** nunca salvar números reais de processos, nomes de partes, CPFs/CNPJs ou tokens em `docs/`, `tests/` ou commits. Registrar nos relatórios apenas métricas numéricas (ms, KB, MB, booleanos de CSP).

---

## 3. Protocolo de Medição no Navegador Real (Fase 0 — Diagnóstico)

Antes de alterar arquitetura, o agente local deve coletar dados reais em **pelo menos 3 cenários**:
- **Cenário A:** PJe-KZ `/detalhe` de um processo (logado)
- **Cenário B:** PJe-KZ tela inicial / escaninho (logado)
- **Cenário C:** 1 ou mais portais externos ativos (`SISCONDJ`, `SISBAJUD`, `AUD`, `e-CAC`)

### 3.1. Sonda de CSP e Ambiente (executar no console/contexto do userscript e da página)
Registrar para cada portal:
- Navegador + versão (Chrome/Edge/Firefox) e gerenciador de userscript (Tampermonkey/Violentmonkey + versão + modo MV3);
- Resultado de:
  1. `new Function('return 1')()` (dentro do sandbox do userscript **e** no contexto da página);
  2. `URL.createObjectURL(new Blob(['export const ok = 1;'], { type: 'text/javascript' }))` + `await import(url)`;
  3. Presença de `DecompressionStream` nativo (`typeof DecompressionStream === 'function'`);
  4. Erros/avisos no Console ao carregar `v2.6.1` (`dist/robopje.user.js`).

### 3.2. Benchmark Comparativo Real (`v2.6.1` vs build sem String-Pool)
Medir e tabular (média de 5 reloads `Ctrl+R` por cenário):
| Métrica | `v2.6.1` (com String-Pool) | Build Terser puro (sem String-Pool) | Alvo desejado |
|---|---:|---:|---|
| Tamanho do `.user.js` (KB) | 1.186 KB | ~1.544 KB | Menor possível sem piorar boot |
| Tempo de decode do pool `Q` (ms) | medir | 0 ms | `< 25 ms` |
| Tempo total de `boot()` até `window.RoboPJE` (ms) | medir | medir | `< 40 ms` |
| Long Tasks > 50 ms no carregamento | medir | medir | `0` causadas pelo RoboPJE |
| JS Heap utilizado (`performance.memory.usedJSHeapSize`, MB) | medir | medir | Redução real por aba |
| `GET`s duplicados ao abrir `/detalhe` (via `PjeApiClient.obterEstatisticasCache()`) | medir | medir | `coalesced >= 1` / `cacheHits >= 1` |

> **Critério crítico sobre o String-Pool (`scripts/vite-string-pool.ts`):**
> Se no navegador real do usuário o tempo de decode síncrono de `Q` (`basE91 + inflateRaw`) for **maior que o ganho de parse** (ex.: `> 45 ms` de bloqueio na main thread em toda aba, inclusive portais externos), **reavaliar**:
> - Alternativa 1: manter String-Pool **apenas para payloads grandes** (`minLenUnica: 32`, sem property-access pooling) — reduz o tamanho do pool comprimido pela metade e corta o decode para `< 10 ms`, mantendo ótima legibilidade de stack traces e performance máxima no V8!
> - Alternativa 2: decodificação lazy por bloco (só infla o bloco de strings do módulo quando acessado).

---

## 4. Plano de Otimizações Priorizadas (Foco: Leveza + Manutenção Simples)

### Fase 1 — Obrigatória (Zero Risco de CSP, Máximo Ganho de Execução, Manutenção Trivial)

Aplicar e validar com testes unitários + medição no navegador real:

1. **Inicialização 100% Lazy de Dados Pesados (Zero custo no boot):**
   - [`src/robo/peticao/regras-catalogo.ts`](../src/robo/peticao/regras-catalogo.ts): substituir o `export const REGRAS_PRONTAS_PETICAO = criarRegrasProntasPeticao()` *eager* por inicialização *lazy* (ou `Proxy` / getter `obterRegrasProntasPeticao()` mantendo retrocompatibilidade de exports) para que as 141 regras **nunca sejam instanciadas** em abas que não rodam o robô de Petição (SISCONDJ, SISBAJUD, AUD, e-CAC, `/detalhe` com rotina desligada).
   - [`src/modules/aud/aud-dados-padrao.ts`](../src/modules/aud/aud-dados-padrao.ts): garantir construção *lazy* dos presets/templates de audiência (só alocar memória quando o módulo AUD for realmente aberto).
   - [`src/core/config/catalogo-padrao.ts`](../src/core/config/catalogo-padrao.ts): evitar `JSON.parse(JSON.stringify(...))` desnecessário no boot quando o catálogo já está em `localStorage`.

2. **Hidratação Lazy do Modal 3 Blocos (`src/ui/modal-shell.ts`):**
   - No `boot()` do PJe principal: criar **apenas** o host Shadow DOM mínimo + botão flutuante / atalho `Ctrl+K` (custo `< 2 ms` e quase 0 nós DOM).
   - Construir o CSS completo e a árvore interna dos 3 Blocos (Ações, Módulos, Robô) **somente na primeira abertura** do modal (ou `Ctrl+K`).
   - Preservar 100% da API pública retornada por `montarModalShell()` (`abrir`, `fechar`, `atualizarGrupos`, `atualizarRascunhosDetectados`, `registrarStatusRobo`, `shadow`) de forma transparente (enfileirando/armazenando estado pendente até a primeira abertura).

3. **Escopamento Estrito de `MutationObserver`s e Workers por Rota:**
   - Revisar em [`src/main.ts`](../src/main.ts) e [`src/app/spa-monitor.ts`](../src/app/spa-monitor.ts):
     - `iniciarBotaoTrocarJuizNaMinuta()`: só observar DOM quando a rota for `/detalhe` ou editor de minuta (desconectar ao sair da rota).
     - `iniciarMonitorLimpezaMandados()`: só observar DOM quando a rotina de limpeza de mandados estiver habilitada ou a rota for escaninho/mandados.
     - `iniciarWorkerBaixarPautaNaPagina()`: só rodar na rota de pauta/audiências.
     - Garantir que **nenhum** `MutationObserver` rode em `document.body` com `{ subtree: true, childList: true }` continuamente sem debounce e sem filtro de rota.

4. **Ajuste Fino do String-Pool (`scripts/vite-string-pool.ts`) baseado no Benchmark Real:**
   - Comparar no Chrome/Firefox real:
     - Perfil A: `v2.6.1` completo (strings + templates + props + regex, `1.185 kB`)
     - Perfil B: **Strings/Templates longos apenas (`>= 24` chars, sem prop-access pooling)** — zero overhead de `obj[Q[i]]` em hot paths do V8, stack traces mais limpos, decode ~3x mais rápido (`< 15 ms`) e ainda economiza ~260–300 KB!
     - Perfil C: Terser puro sem pool (`~1.544 kB`).
   - Escolher o perfil com **melhor combinação real de tempo de boot + execução + tamanho**, priorizando leveza em runtime.

---

### Fase 2 — Condicional (Code-Splitting / Lazy Loading Real por Portal & Módulo)

**Só executar a Fase 2 se TODAS as condições abaixo forem verdadeiras após a Fase 0 e Fase 1:**
1. A sonda da Fase 0 provar um mecanismo de carregamento dinâmico **100% compatível com a CSP** de todos os portais (PJe-KZ, SISCONDJ, SISBAJUD, AUD, e-CAC, SIMBA);
2. O tempo de parse/RAM do bundle único após a Fase 1 ainda for perceptivelmente pesado (`boot > 60 ms` ou `heap > 25 MB`);
3. A solução mantiver **manutenção simples**:
   - Código-fonte continua usando `import()` padrão do TypeScript (sem wrappers manuais por função);
   - `npm run dev` (HMR), `npm test` e `npm run check` continuam funcionando com 1 comando;
   - Chunks versionados pela mesma Release do GitHub (`vX.Y.Z`) com cache local persistente (`GM_setValue` ou Cache API) + validação de integridade (hash) + fallback limpo em caso de erro de rede.

**Divisão recomendada de chunks (caso a Fase 2 seja aprovada):**
- **Shell Core (`robopje.user.js`, ~250–350 KB):** `main`, `app`, `core`, `pje-api` básico, `ui/modal-shell` (trigger + toasts).
- **Chunks sob demanda:**
  1. `chunk-peticao.js` (`src/robo/peticao` — só carrega ao abrir modal de petições ou com rotina ligada)
  2. `chunk-hcalc.js` (`src/modules/hcalc` — só ao clicar em Homologação)
  3. `chunk-aud.js` (`src/modules/aud` — só em `/aud` ou ao clicar em ações AUD)
  4. `chunk-alvara.js` (`src/modules/alvara` — só em SISCONDJ/SIF ou ao clicar em Alvará)
  5. `chunk-sisbajud.js` (`src/modules/sisbajud` — só em SISBAJUD ou ao clicar em SISBAJUD)
  6. `chunk-externos.js` (`argos`, `infojud`, `simba`, `carta`, `pdf`)

> **Regra de ouro:** se a Fase 2 exigir hacks frágeis de CSP ou complicar o fluxo de patch/release para outros contribuidores, **NÃO aplicar** — ficar na Fase 1 (bundle único ultra-leve em runtime) e registrar a decisão técnica em `docs/ARCHITECTURE.md`.

---

## 5. Critérios de Aceite (Definition of Done)

- [ ] Relatório objetivo preenchido com os números reais do navegador teste (Antes vs Depois: tamanho KB, boot ms, decode ms, heap MB, Long Tasks, CSP por portal).
- [ ] **Zero mutações** realizadas em processos reais durante a validação.
- [ ] `npm run check` 100% verde (`tsc --noEmit` + `vitest run` + `vite build`).
- [ ] `tests/architecture-invariants.test.ts` verde (0 ciclos, 0 violações de camada, 141 regras íntegras com tooltips).
- [ ] Verificação LGPD verde (sem CNJs reais em `tests/` e `docs/`).
- [ ] Documentação atualizada (`README.md`, `docs/ARCHITECTURE.md`, `docs/LLM_ARCHITECTURE_REFERENCE.md`, `docs/SYNC_PW_BACKLOG.md`).
- [ ] Sem arquivos `dist/` ou `.scratch/` commitados; release publicada em SemVer (`v2.6.2` ou `v2.7.0`) apenas quando tudo estiver validado no navegador real.
