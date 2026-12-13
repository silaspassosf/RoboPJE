# RoboPJE — análise técnica pré-limpeza

Referência: `pre-limpeza`, commit `d53581c`, versão `2.0.0-alpha.75`. Este relatório descreve a situação **antes** das mudanças. A tag aponta para o código original, sem este documento.

## Diagnóstico

O projeto permite refatoração incremental. Preservar regras jurídicas, IDs, formatos de configuração, dados do Tampermonkey, comunicação entre abas, endpoints, payloads, cálculos, seletores alternativos e fallbacks. Evitar reescrita geral. Não há medição de CPU ou latência que justifique prometer ganho percentual.

`npm run check`: TypeScript aprovado, 216 testes em 16 arquivos aprovados, build aprovado usando TEMP e TMP locais. Userscript: 1.401,90 kB (389,83 kB gzip). 104 arquivos versionados em src. As 35 ocorrências de setInterval ou MutationObserver são candidatas à revisão, não 35 gargalos demonstrados.

## Plano priorizado

1. **Código sem uso (risco baixo).** `tsc --noEmit --noUnusedLocals --noUnusedParameters` apontou `interpretarSim` no importador, imports `ALVARA_GM_ESTADO_KEY` em Alvará/minuta e `montarLinhaEnderecoAud` em audiência, e `coletores` reinicializado sem leitura no editor. Preservar a posição do parâmetro `method` em SISBAJUD/host-ui: o interceptor de XHR repassa `arguments`. Ativar as duas verificações após a limpeza.
2. **Build (baixo).** `check` executa `typecheck` e depois `build`, que repete o compilador. Separar o empacotamento Vite mantendo a validação do build isolado.
3. **Testes de navegação (baixo).** Simular trocas rápidas de rota, respostas invertidas, saídas do detalhe e eventos externos. Confirmar que o processo atual prevalece e que o robô dispara uma única vez quando autorizado.
4. **Monitor SPA (médio).** Em `src/app/spa-monitor.ts`, o timer de 600 ms era cancelado apenas ao entrar em outro detalhe. Ao voltar ao painel, podia iniciar regras do processo anterior. A consulta de fase também podia atualizar o modal depois de trocar de processo. Cancelar o agendamento e validar rota, ID e geração nas continuações. Riscos identificados por inspeção, não reproduzidos em produção.
5. **Rascunhos (baixo/médio).** `executarReconhecerRascunhoTimeline` em `src/robo/regras-extras.ts` notifica listeners e o monitor também atualiza pelo retorno. Evitar filtragem e atualização duplicadas, mantendo notificações externas, vazios e tratamento de erros. Não se comprovou duplicidade HTTP nesse trecho.
6. **Alvará (médio).** `src/modules/alvara/dock-painel2.ts` repete a montagem no observer de toda a árvore, com leitura do estado salvo. Reutilizar a rotina e agrupar mutações, mantendo recuperação do DOM, validação do processo, troca de URL, botão de saldo e sincronização GM. Não remover a proteção de inicialização única do SISCONDJ.

## Etapas posteriores, fora do primeiro lote

7. Medir frequência e custo dos ciclos de SISBAJUD (host-ui 1,5 s e tab-bridge 5 s), SIMBA (2 s), SISCONDJ (800 ms), processo/check e audiência/detalhe-badge. Não alterar intervalos indiscriminadamente.
8. Avaliar compartilhamento da espera e cancelamento de assinatura em `src/pje-api/{anexar,despacho,pec}.ts`. Risco alto. Preservar atrasos de 500/400/450 ms, limites de 15/20/20 s, polling de 250 ms, validação de expedientes da PEC e critérios individuais de confirmação. Testar clique único, botão tardio ou substituído, timeout, cancelamento, falta de expedientes e fechamento somente após confirmação.
9. Separar responsabilidades quando houver benefício: HCalc/overlay (128 kB), PEC (83 kB), petição/regras (76 kB), audiência/tempo-real-ui (60 kB), modal-shell e regras-extras (58 kB cada), coletores de petição e triagem (57 e 56 kB). Catálogo padrão (175 kB) e dados de audiência (55 kB) contêm dados: tamanho sozinho não justifica divisão nem prevê redução do bundle.

## Aceite

Preservar os 216 testes originais, acrescentar testes de comportamento, validar tipos e build, comparar artefato e revisar diff. Validar integrações em ambiente de teste sem operações judiciais efetivas. Testes simulados não garantem ausência de regressões em sistemas externos. Usar a tag para comparação e recuperação da versão de referência.

## Resultado das etapas 1–6 — alpha.76

- Os cinco testes iniciais do monitor falharam antes da correção, reproduzindo a execução fora da rota, a fase obsoleta e notificações repetidas ou antigas. Depois, `npm run check` passou com 223 testes em 18 arquivos (216 anteriores + 6 de SPA + 1 de Alvará). TypeScript com verificação de declarações sem uso e build aprovados. Bundle: 1.402,06 kB (389,93 kB gzip), sem redução de tamanho.
- No teste simulado do Alvará, 20 notificações consecutivas após a remoção do painel resultaram em uma leitura do estado e um único painel recuperado. O agrupamento usa uma janela de 50 ms. Não houve validação bancária real.
- No Firefox headless, funções empacotadas do código alterado consultaram um processo real em modo somente leitura: cinco GET com HTTP 200, fase reconhecida, uma notificação válida e nenhuma para o resultado marcado como obsoleto. Não foi executado o userscript completo nem foram disparadas ações judiciais. A troca de rota foi testada em ambiente simulado.

## Etapa 7 — medições (alpha.77)

Firefox headless, mesmo processo, três rodadas sequenciais com `obterDadosProcesso` e `executarReconhecerRascunhoTimeline` em paralelo, sem abrir abas. Cada rodada fez exatamente três GET (fase, timeline e metadados A), todos HTTP 200, e emitiu uma notificação. Tempos de ponta a ponta: 271, 202 e 167 ms (mediana 202 ms). A timeline foi a última resposta nas três rodadas. Não são tempos de carregamento do Angular ou do userscript inteiro. Heap não disponível via `performance.memory` nesse Firefox.

No Firefox com documento sintético, o marcador de audiência sem cabeçalho fez uma busca inicial e quatro tentativas em 2,3 s; nenhuma busca nos 1,5 s seguintes sem mutações. Inserido o cabeçalho, 100 inserções separadas por microtarefas provocaram 100 buscas e mantiveram um marcador. Candidato a agrupamento futuro, não a alteração de intervalo sem medir o DOM real.

Nos testes de SPA, dez substituições da mesma rota e 10 s ociosos não repetiram as leituras. Com 20 trocas a cada 100 ms, houve 21 conjuntos de consultas (incluindo a abertura), uma execução automática simulada, no último processo, e nenhum timer restante. Descartar respostas antigas não cancela a rede já iniciada.

### Ciclos em isolamento

Node 26 + happy-dom, janela de 10,1 s por módulo, sem rede, armazenamento vazio e páginas mínimas. Instrumentação por `performance.now()` ao redor de cada callback. Tempo acumulado síncrono, não CPU do navegador nem tempo de trabalho assíncrono. Uma amostra por cenário; não extrapolar para páginas externas reais.

| Ciclo | Disparos | Tempo acumulado (ms) |
| --- | ---: | ---: |
| SISBAJUD UI / 1500 ms | 6 | 0,53 |
| SISBAJUD ponte / 5000 ms | 2 | 0,31 |
| SIMBA inativo / 2000 ms | 5 | 0,49 |
| SISCONDJ sem formulário / 800 ms | 12 | 0,50 |
| Check com uma linha e remoção externa / 600 ms | 16 | 1,41 |
| Check, observer no mesmo cenário | 3 | 0,20 |
| Audiência sem cabeçalho / 500 ms | 4 | 0,47 |

Sem itens, a tabela Check retorna antes de instalar o watchdog. Não há evidência para mudar os intervalos com base nessas amostras. Não houve uso de contas externas nem operação judicial. `npm run check`: 225 testes aprovados, tipos e build aprovados.

## Etapa 8 — espera de assinatura (alpha.78)

Os 19 cenários de `tests/assinatura-espera.test.ts` passaram nas três implementações originais e novamente após extrair `src/pje-api/assinatura-espera.ts`. O mecanismo comum controla o observer, polling de 250 ms, clique único, cancelamento e timeout. Cada adaptador mantém o consumo do sinal, seletores, tempos e confirmação específicos. A PEC continua exigindo expedientes para agendar o clique. O fechamento após o clique permanece independente do cancelamento da espera.

Validação em DOM isolado com relógio simulado: ausência de sinal, substituição do botão, carregamento tardio sem observer, cancelamento, limite padrão, erro, confirmação e fechamento alternativo por fluxo. Nenhuma assinatura real. `npm run check`: 244 testes em 19 arquivos, tipos e build aprovados. Bundle: 1.401,14 kB (389,67 kB gzip).

## Etapa 7.1 — marcador de audiência (alpha.79)

No teste controlado, 100 notificações consecutivas do observer geravam 101 buscas de cabeçalho (incluindo a primeira atualização). Após agrupar por janela fixa de 50 ms, geram uma. A recriação do cabeçalho com a mesma data volta a exibir o marcador; desconectar cancela a atualização pendente. Mantidas as tentativas de 500 ms. Os dois testes falharam antes e passaram depois, com `npm run check` aprovado. Não é uma medição de tempo de CPU em produção.

## Etapa 7.2 — leituras obsoletas (alpha.80)

O monitor usa controladores separados para a fase e os rascunhos. Ao processar outra rota, cancela as leituras anteriores; ao revalidar rascunhos, preserva a fase. O sinal acompanha timeline, metadados e consultas complementares de tarefa/fase. Mantida a verificação da rota para respostas que chegam fora de ordem. Nenhum sinal do monitor é repassado a operações de escrita ou às regras automáticas.

Dois testes de monitoramento das leituras pendentes passaram após a correção do cenário de teste. Simulam saída, troca de processo, rota idêntica e revalidação. Quatro testes adicionais verificam que AbortSignal chega a dados de processo, timeline, tarefa e aos dois GET paralelos de reconhecimento de rascunhos. Cancelar no cliente não garante que o servidor interrompa trabalho já iniciado. `npm run check`: 252 testes em 21 arquivos aprovados; TypeScript e build aprovados. Bundle: 1.401,49 kB (389,78 kB gzip).

## Rodada paralela de otimização e limpeza — alpha.82

Executada em 4 estágios/commits independentes na branch `main` (preservando `src/core/config/catalogo-padrao.ts` intacto para decisão sobre o backup de referência):

- **Estágio 1 — Ciclo de vida SPA, assinatura e observers (`43c6f14`):** `spa-monitor.ts` passa a limpar handlers de auto-assinatura ativos, `pararVigiaAtoAgrupadoPec()`, marcador de audiência e sincronização de limpeza de escaninho ao sair da rota, zera `leituraFase` ao abortar e coalesce o debounce de 80 ms da SPA; `regras-extras.ts` elimina o `GET /api/processos/id/{id}` duplicado ao reconhecer minutas (`incluirFase: false`); `assinatura-espera.ts` centraliza sinalização GM/localStorage (`criarSinalizadorAutoAssinatura`) e `ehBotaoNavegacaoOuTarefa`, protege o fallback pós-delay contra clique em botão desabilitado/desconectado e restringe atributos observados; `detalhe-badge.ts` evita `setInterval` quando o marcador já existe na montagem inicial e ignora auto-mutações com `takeRecords()`; `dock-painel2.ts` também drena auto-mutações com `takeRecords()`.
- **Estágio 2 — Remoção de código morto e deduplicação AUD (`dd3818e`):** removidos os blocos/exports sem referência externa nem interna (incluindo ~180 linhas de `atalhos/index.ts`, `dialog-kit`, `gigs`, `check`, `argos-modals`, `simba`, coletores) e retirado `export` de símbolos puramente internos; `aud-dados-padrao.ts` extraiu os 9 templates repetidos entre `otavio` e `victor` mantendo SHA-256 idêntico byte-a-byte (`d79c6a9712a2dcea5ebebd365059a2b2f58dc7cf1830f2a752381e6cf367287b`).
- **Estágio 3 — Plugin CSS inline e consolidação Core Utils/GM (`91c0f63`):** `vite.config.ts` passa a minificar CSS inline em tempo de build preservando `calc(...)`, `var(...)`, strings e seletores; `formatacao.ts`, `sandbox.ts`, `pje-client.ts` e `movimentos.ts` concentram `decodificarEntidadesHtml`, `obterGmXhr`, `extrairListaApi` e `nomeTransicaoDe`. `pool: 'vmThreads'` em `vitest.config.ts` foi avaliado (4,53 s vs 4,49 s na suíte completa) e revertido por não trazer ganho líquido.
- **Estágio 4 — Camada base PDF/OCR e modularização de HCalc (`690580f`):** `core/docs/leitor-pdf-doc.ts` centraliza `obterPdfJsLib`, `obterPdfLibGlobal`, `obterTesseractLib`, `ehBufferPdf` e `PDFJS_WORKER_FALLBACK_URL`; `modules/hcalc/overlay.ts` (2.789 → 1.556 linhas) foi dividido mantendo re-exports completos em `draft-storage.ts`, `minuta-generator.ts` e `timeline-dom.ts`.

### Validação alpha.82

- `npm run check`: `tsc --noEmit` aprovado (0 erros), **266 testes aprovados em 21 arquivos** (+14 novos testes), build aprovado (**109 módulos**, `dist/robopje.user.js`: **1.382,81 kB** / **386,87 kB gzip** vs `1.401,49 kB` / `389,78 kB gzip` na `alpha.81`).
- Validação em navegador real via `py tools/cdp_lab.py abrir --headless` não executada nesta rodada por `PermissionError` ao gravar `C:\Users\Silas\AppData\Local\PjePlus\ff_dev_lab_profile\user.js`.

## Conclusão da refatoração — v2.5.0

Rodada final executada em 4 estágios/commits incrementais no branch `main`, adotando versionamento estável **`2.5.0`** (sem sufixo `alpha`):

- **Catálogo base seco e micro-cache HTTP (`48d8960`):** `src/core/config/catalogo-padrao.ts` passa a carregar apenas as 7 abas estruturais (6 vazias + `ferramentas` com 25 ações universais), alimentado exclusivamente por importação JSON local do usuário (sem busca no GitHub). A referência de 318 botões para testes foi isolada em `tests/fixtures/catalogo-referencia.ts`. Em `src/core/http/pje-client.ts`, adicionado micro-cache opt-in de GET (`cacheTtlMs`) invalidado automaticamente em escritas (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Modularização de `pje-api/pec.ts` (`0aacb48`):** quebrado em `src/pje-api/pec/{tipos,destinatarios,ato-agrupado,assinatura,execucao}.ts` com grafo acíclico e barrel fino em `src/pje-api/pec.ts`.
- **Modularização das UIs do Robô (`be12dbd`):** extraídos `src/robo/{peticao,triagem,domicilio}/modal-ui.ts` e `src/robo/ui-helpers.ts`, reduzindo os coletores/rotina e eliminando cópia local de `extrairLista` em domicílio.
- **Deduplicações residuais e extração CSS (`238c115`):** eliminadas duplicações restantes de `normalizarTexto`, `nomeTransicaoDe`, `obterGmXhr`, `obterPageWin` e `formatarMoedaBr`; extraídos `tempo-real-css.ts`, `modal-shell-css.ts` e `modais-operacionais-css.ts` mantendo minificação pelo plugin Vite.
- **`@require` mantidos em `vite.config.ts`:** `pdf.js`, `pdf.worker.js`, `pdf-lib` e `tesseract.js` foram preservados no cabeçalho `@require` para evitar regressões por CSP nos portais `.jus.br` sem ambiente ativo de navegador para teste ao vivo.

### Balanço consolidado (`pre-limpeza` `2.0.0-alpha.75` → `v2.5.0`)

| Indicador | `pre-limpeza` (`alpha.75`) | Final (`v2.5.0`) | Variação |
|---|---:|---:|---:|
| Arquivos em `src/` | 104 | **120** | +16 módulos coesos |
| Linhas em `src/` | — (78.381 na `alpha.81`) | **71.818** | -6.563 linhas desde `alpha.81` |
| Testes automatizados | 216 (16 arquivos) | **271 (21 arquivos)** | **+55 testes** |
| TypeScript (`tsc --noEmit`) | OK (5 não usados ocultos) | **OK (`noUnusedLocals/Parameters`)** | 0 avisos |
| `dist/robopje.user.js` | 1.401,90 kB (389,83 kB gzip) | **1.283,14 kB (375,47 kB gzip)** | **-118,76 kB (-14,36 kB gzip)** |

- **Navegador real (processo `5068538`):** verificado em modo somente leitura na `alpha.76` e `alpha.77` (`cdp_lab.py`). Na rodada final, `py tools/cdp_lab.py status` indicou laboratório inativo na porta `9222` e a inicialização automática pelo agente permanece bloqueada por `PermissionError` em `C:\Users\Silas\AppData\Local\PjePlus\ff_dev_lab_profile\user.js`; caso queira smoke test ao vivo da `v2.5.0` no processo `5068538`, basta subir `PJePlus_CDP_Lab.bat` manualmente.

## Fechamento completo — v2.5.1 (Etapa 9 integral + lazy-load + cache ativo)

Com o laboratório Firefox 153.0 ativo na porta `9222` (`maisPJe=OK`, `Tampermonkey=OK`) e validação prévia de CSP em `pje.trt2.jus.br` (apenas `frame-ancestors`, `evalOk: true`), foram fechados todos os itens pendentes das Ondas B/C/D em 4 commits incrementais:

- **Lazy-load de `pdf.js`, `pdf-lib` e `tesseract.js` + CSS do HCalc (`a45e27e`):** removidos os 4 `@require` pesados do cabeçalho de `vite.config.ts` (`dist/robopje.meta.js` de 2,33 kB para 2,01 kB), centralizado carregador sob demanda com deduplicação concorrente e fallback `gmRequest` em `src/core/docs/leitor-pdf-doc.ts`, atualizados os 6 consumidores async e extraído `src/modules/hcalc/overlay-css.ts`.
- **Modularização das regras de Petição (`55ab57b`):** `src/robo/peticao/regras.ts` (2.246 L) dividido de forma acíclica em `regras-motor.ts` + `regras-catalogo.ts` + barrel, e unificada normalização em `domicilio/regras.ts` e `triagem/analise.ts`.
- **Modularização de `regras-extras` e cache HTTP ativo (`905e8ac`):** `src/robo/regras-extras.ts` (1.674 L) dividido em `regras-extras/{rascunhos,motor,modal-ui}.ts` + barrel; `obterDadosProcesso` (`{ cacheTtlMs: 3000 }` no `spa-monitor.ts`) e `obterTimeline` passam a propagar `cacheTtlMs` para o `PjeApiClient`.
- **UI Shell, AUD Editor e polimento GM (`f1955c1`):** extraídos `src/ui/modal-shell-palette.ts` e `src/modules/aud/tempo-real-editor.ts` com re-exports preservados, centralizado `abrirAbaSegura` e `copiarParaClipboard` em `src/core/gm/sandbox.ts`, e removidos os 5 exports residuais sem uso (`criarCatalogoPadrao`, `limparCacheCep`, `formatarBrlSiscondj`, `formatarBrlSisbajud`, `marcarAutoAssinaturaAtoJudicial`).

### Validação final (`v2.5.1`)

- **`npm run check`:** `tsc --noEmit` aprovado (0 erros), **282 testes aprovados em 22 arquivos** (+66 testes desde `pre-limpeza`), `vite build` aprovado (**129 módulos**, `dist/robopje.meta.js` **2,01 kB** sem `@require`, `dist/robopje.user.js`: **1.285,01 kB** / **375,84 kB gzip**, redução líquida de **-116,89 kB** desde `pre-limpeza` mesmo incluindo o carregador dinâmico sob demanda e utilitários novos; **128 arquivos / 72.246 linhas** em `src/`).
- **Firefox Developer Edition 153.0 ao vivo (processo `5068538`, somente leitura):** antes do carregamento `pdfjsLib`, `PDFLib` e `Tesseract` estavam `undefined`; após chamar `garantirPdfJsLib`, `garantirPdfLibGlobal` e `garantirTesseractLib`, os 3 carregaram dinamicamente (12 ms com deduplicação + 0 ms cache, 34 ms, 7 ms) com `GlobalWorkerOptions.workerSrc` preenchido; `obterDadosProcesso(..., { cacheTtlMs: 3000 })` acertou cache na 2ª leitura em 0 ms com 1 único GET HTTP 200; `executarReconhecerRascunhoTimeline`, `avaliarRegrasPeticao`, `HCALC_OVERLAY_CSS` (7 regras no `CSSStyleSheet`) e `montarModalShell` executaram sem erros e sem nenhuma escrita judicial.

## Encerramento da Onda D — v2.5.2

Fechados os dois últimos itens organizacionais previstos na Onda D em 2 commits incrementais na branch `main`:

- **Consolidação dos leitores REST em `src/pje-api/processo.ts` (`0bfdd77`):** `extrairLista` passou a aceitar também o envelope `{ itens: [...] }`, criada `obterAudiencias` em `src/pje-api/processo.ts`, e `src/robo/domicilio/rotina.ts`, `src/robo/peticao/limpeza-escaninho.ts` e `src/robo/triagem/coletor-executor.ts` passaram a delegar leituras de dados do processo, timeline, partes e audiências para `@/pje-api/processo` mantendo as assinaturas públicas originais.
- **Modularização de `src/ui/modais-operacionais.ts` (`c1ed40e`):** dividido em 5 submódulos coesos em `src/ui/modais-operacionais/` (`shared.ts`, `anexar-pdf.ts`, `escolher-destinatarios.ts`, `ctrl-comunicacao.ts`, `modo-modelo.ts`), preservando `src/ui/modais-operacionais.ts` como barrel fino com exatamente os 10 tipos e 4 funções públicos originais.

### Validação final (`v2.5.2`)

- **`npm run check`:** `tsc --noEmit` aprovado (0 erros), **282 testes aprovados em 22 arquivos**, `vite build` aprovado (**134 módulos**, `dist/robopje.meta.js` **2,01 kB** sem `@require`, `dist/robopje.user.js`: **1.284,49 kB** / **375,77 kB gzip**, CSS dos modais operacionais preservado no bundle; **133 arquivos / 72.197 linhas** em `src/`).
- **Firefox Developer Edition 153.0 ao vivo (processo `5068538`, somente leitura):** 7 consultas paralelas (`obterDadosProcesso`, `obterPartes`, `obterTimeline`, `obterAudiencias`, `listarTimelineProcesso`, `listarPartesProcesso`, `proximaAudienciaIso`) concluídas em 912 ms com paridade exata entre `pje-api/processo` e `robo/domicilio/rotina` (`tlCount: 186`, `partesPolos: 3`, `audCount: 2`); `abrirModalEscolherModoModelo` e `abrirModalEscolherDestinatarios` renderizaram em `ShadowRoot` isolado e resolveram `null` via `Escape` sem erros nem escritas judiciais.
