# Sessão RoboPJE — 2026-12-06 (bruto)

> Relatório de contexto + ações, seguido do registro bruto da conversa.
> Ambiente: Windows, workspace `D:\PjePlus`, projeto `D:\PjePlus\RoboPJE` (TypeScript + Vite + vite-plugin-monkey).
> Janela da sessão: 2026-12-06 19:23 → 20:16 (America/Sao_Paulo).
> Agente: DeepSeek Harness (root `lead`), modelo deepseek/deepseek-v4.1-flash-1017.
> Verificação real: Firefox Developer Edition headless via `tools/cdp_lab.py` (BiDi 9222), login PJe TRT2, bundle injetado.

---

## 1. Contexto

O pedido inicial foi curto (“cuidado de robopje”) e evoluiu para três frentes:

1. **Modal “➕ Ação” do Bloco 1** — estava “totalmente errado”; deveria ser o modal completo do PJeActions, com todos os parâmetros e detecção automática do tipo a partir do local de acionamento (aba/divisor).
2. **Painel AUD Tempo Real** (`/aud`) — faltavam botões do painel original do PJeTools (módulo `aud/`), painel precisava ser móvel/redimensionável, botões de ação no último divisor “Ações” sempre cabendo na horizontal, e botão direito nos botões de inserção deveria abrir editor de HTML compatível com o CKEditor do PJe.
3. **Fluxo “Gravação (n)” e “Infojud CPF”** — o painel não deve abrir nada no PJe: tudo via API; o botão de gravação deve criar o GIGS `xs cumprimento ata - Gravação (n)` e executar **internamente** a ação “Gravação” já existente no robô; o Infojud CPF deve usar a mesma API do robô e gerar a linha AUD “residente na rua…” sem juntar certidão.

## 2. Diagnóstico inicial

- O modal completo do PJeActions **já existia no working tree**, não commitado: `src/ui/editor-acao-form.ts` (novo) + reescrita de `editor-acoes.ts`/`modal-shell.ts` por outro LLM.
- A versão **publicada** (release `v2.0.0-alpha.15`) ainda trazia o modal genérico: Nome, Cor, Fase, Modelo e **Payload JSON**. Era isso que aparecia no “➕ Ação”.
- Teste novo `tests/editor-acao-completo.test.ts` falhava: `selects[0].value` vinha `autogigs` em vez de `comunicacao`.
  - Causa real: `option.selected = true` antes do `append` não sobrevive no happy-dom; a seleção nunca era fixada de forma confiável.
- `dist/robopje.meta.js` estava com `@version 2.0.0-alpha.13` (build antigo) e o repo usa CI/release por tag (`v*`), com `dist/` ignorado no git.

## 3. Ações realizadas (com especificidade)

### 3.1 Modal completo de Nova Ação — `v2.0.0-alpha.16` (commit `600f968`)

- `src/ui/editor-acao-form.ts`:
  - `mkSelect()` corrigido: popula opções e só então atribui `sel.value` (correção também em `criarSelectFase` de `editor-acoes.ts`).
  - Novo aviso no topo do modal: `🎯 Tipo detectado do local: <Aba> › <Divisor> — campos, cor e fase já vêm preenchidos.` (`data-tipo-detectado`).
  - Label do seletor: “⚡ Tipo de Ação (define a aba onde o botão fica)”.
- `src/ui/modal-shell.ts`: passa `grupos`, `contexto` (via `detectarContextoNovaAcao`), `onDuplicar`; move item de aba ao trocar o tipo.
- `tests/editor-acao-completo.test.ts`: 6 casos (detecção por divisor, PEC pré-preenchido, despacho exige modelo, troca de tipo, vínculos `Tipo|Nome,...,Nenhum`, duplicar/excluir).
- Publicado: tag `v2.0.0-alpha.16`; asset com `rp-box-title`, “Vínculos encadeados”, “Tipo detectado do local”; zero ocorrências de “Payload JSON”.

### 3.2 Vínculo do botão “Gravação” no AUD — `v2.0.0-alpha.17` (commit `c674c84`)

- `src/pje-api/pipeline.ts`: exporta `montarCatalogoPipeline(grupos)` (antes duplicado em `main.ts`).
- `src/modules/aud/tempo-real-motor.ts`: `executarGravacaoAtaViaApi` passa a executar o botão “Gravação” via pipeline (expande vínculos/ondas), busca tolerante a nomes “Gravação (n)”, retorno com `vinculosExecutados`. Motor passa a aceitar executor.
- `src/modules/aud/tempo-real-ui.ts`: toast lista vínculos executados.
- (`v2.0.0-alpha.17` foi superado pela correção de fluxo em alpha.19.)

### 3.3 Painel AUD completo — `v2.0.0-alpha.18` (commit `e15507e`)

- **Dados originais**: extraídos do módulo `Aud.data.js` do PJeTools (recuperado do histórico git do repo pai: `scratch/Aud_old.js` 108 KB, `scratch/Aud_data_old.js` 66 KB) via `RoboPJE/.scratch/extrair-aud-dados.cjs`.
  - Gerado `src/modules/aud/aud-dados-padrao.ts` (55,9 KB): perfis `otavio` e `victor` (S1/S3/S4/S5), `S2` compartilhado, `PR` (7 peritos) e `HH` (honorários).
  - Total por perfil: 17 botões (S1+S2+S3+S4+S5); 28 itens próprios nos dois perfis + 4 S2 por perfil.
- `criarConfigAudPadrao()` agora monta o catálogo original; `GrupoItemAud` ganhou `acordo` e `extras`.
- **Migração**: `ConfigAudTempoReal.itensVersao = 2`; `carregarConfigAud()` mescla itens faltantes em configs já salvas (sem perder edições) e persiste.
- **UI**:
  - Painel arrastável pelo cabeçalho (pointer events, limites de tela) e redimensionável pelas bordas (`resize: both`, mín. 300×220), layout persistido em `robopje_aud_layout_v1`.
  - Botões de ação movidos para a **última seção “Ações”** (`data-role="aud-acoes"`), em `flex-wrap`.
  - **Botão direito** em botão de inserção abre modal de edição HTML (`data-role="aud-editor-html"`) com toolbar: negrito, itálico, sublinhado, justificar, recuo/outdent, parágrafo, remover formatação; salva no catálogo e re-renderiza.
  - **Honorários periciais**: select de perito (PR) + inserir; preenche perito/banco/agência/conta e mantém `R$*` para digitar (`montarHtmlHonorarios`).
- Testes novos: ações na última seção, editor HTML no botão direito + persistência, honorários.

### 3.4 Correção do fluxo Gravação + CEP/Infojud do painel antigo — `v2.0.0-alpha.19` (commit `eed258c`)

- **Gravação (n)** (ordem correta, sem abrir nada no PJe):
  1. o painel cria o GIGS `xs cumprimento ata - Gravação (n)` via API e confirma o contador do dia;
  2. em seguida executa **direto** a ação “Gravação” do robô (`executarAcaoDoCatalogo` → `executarPipelineOndas`), com os vínculos dela, sem clique/UI;
  3. o motor **não** faz juntada própria quando há executor (sem duplicação); fallback API só quando não há executor.
  - `main.ts` injeta o executor no painel `/aud`; não injeta mais `observacao` por cima do payload do botão.
- **CEP** (`buscarEnderecoPorCep` + `formatarEnderecoCep`): ViaCEP → BrasilAPI → BrasilCEP, mescla de campos, texto `Rua, número __ - bairro - complemento - CEP 00000-000 - Cidade/UF`, cópia automática (clipboard + fallback textarea), botão `📍 CEP` em Ações.
- **Infojud (primeira versão)**: `consultarInfojudComRetorno` quando existisse, senão Decjuiz no e-CAC. (Substituído em alpha.20.)

### 3.5 Infojud CPF via API do robô — `v2.0.0-alpha.20` (commit `c5acf07`)

- `consultarInfojudCpfAud()` usa exatamente `consultarDocumentoInfojud()` do módulo Infojud (Decjuiz/e-CAC via `GM_xmlhttpRequest`), **sem** abrir e-CAC e **sem** juntar certidão.
- Nova `montarLinhaEnderecoAud(dados, comNome=true)`:
  - `FULANO DE TAL, residente na Rua das Flores, nº 100, Apto 2, Centro, São Paulo/SP, CEP 01001-000`
  - Campos vazios omitidos; CEP formatado; nome opcional.
- Resultado copiado para a área de transferência e exibido na caixa do painel.
- Testes: linha com nome, linha sem nome/campos vazios.

## 4. Arquivos

Criados:
- `RoboPJE/src/ui/editor-acao-form.ts`
- `RoboPJE/tests/editor-acao-completo.test.ts`
- `RoboPJE/src/modules/aud/aud-dados-padrao.ts` (gerado)
- `RoboPJE/.scratch/extrair-aud-dados.cjs` (não versionado)

Modificados:
- `RoboPJE/src/ui/editor-acoes.ts`, `RoboPJE/src/ui/modal-shell.ts`
- `RoboPJE/src/pje-api/pipeline.ts`
- `RoboPJE/src/modules/aud/tempo-real-motor.ts`, `RoboPJE/src/modules/aud/tempo-real-ui.ts`
- `RoboPJE/src/main.ts`, `RoboPJE/package.json`
- `RoboPJE/tests/aud-tempo-real.test.ts`

## 5. Verificação

- `npx tsc --noEmit` → 0 erros em todas as etapas.
- `npm test` (vitest): 132 → 133 → 136 → 139 → **141 testes / 15 arquivos**, todos passando.
- `npm run build` / `npx vite build`: bundle final `dist/robopje.user.js` ≈ 440 kB (gzip ≈ 112 kB).
- Browser real (cdp_lab, PJe TRT2):
  - alpha.16: modal completo abre na aba PEC com “Mandado/Edital” detectados; salvar cria botão na seção certa; editar/duplicar/excluir OK.
  - alpha.17/18: `/aud` com 17 botões no perfil ativo, última seção `aud-acoes` (8 botões), `resize: both`, cabeçalho `cursor: move`, modal do botão direito com 8 comandos e HTML original.
  - alpha.19: 9 botões em Ações (Abrir no PJe, GIGS ATA, Gravação (n), Infojud, SISCON, CEP, Infojud CPF); caixas CEP/Infojud abrindo/fechando.
  - alpha.20: Infojud CPF dispara `consultarDocumentoInfojud` e retorna a mensagem do próprio módulo quando `GM_xmlhttpRequest` não existe (injeção via lab), confirmando que a chamada é API e não abre PJe.
- Catálogo do perfil de teste do lab limpo (itens “Teste Mandado Div” e “Edital API teste” removidos).

## 6. Releases

| Tag | Commit | Conteúdo |
|---|---|---|
| `v2.0.0-alpha.16` | `600f968` | modal completo de Nova Ação (porte PJeActions) + correção de select + aviso de tipo detectado |
| `v2.0.0-alpha.17` | `c674c84` | vínculo do botão Gravação executado pelo pipeline no AUD |
| `v2.0.0-alpha.18` | `e15507e` | painel AUD completo do PJeTools, móvel/redimensionável, Ações no fim, editor HTML |
| `v2.0.0-alpha.19` | `eed258c` | GIGS (n) + execução direta do botão Gravação; CEP e Infojud CPF |
| `v2.0.0-alpha.20` | `c5acf07` | Infojud CPF via API do robô + linha “residente na…” |

CI (`ci.yml`) e Release (`release.yml`) verdes em todas as tags.

## 7. Pendências / observações

- Se o botão “Gravação” do catálogo **também** criar o GIGS, a criação local do painel deve ser removida para não duplicar o `(n)` — aguardando confirmação do payload/vínculos reais.
- CEP depende de CORS das APIs públicas (ViaCEP/BrasilAPI) na página do PJe; em caso de bloqueio de CSP, migrar para `GM_xmlhttpRequest` com `@connect` para os três domínios.
- `EXTRACAO` dos textos originais é gerada; para regerar: `node .scratch/extrair-aud-dados.cjs` (depende de `D:/PjePlus/scratch/Aud_data_old.js`).

---

# Registro bruto da conversa

## Usuário 1
> cuidado de robopje

## Usuário 2
> p bnptaod e adiconar acoes esta totalmente errado. ele deve ser o que tinha no pjeactions, modal completo com tratamento de todos parametros com detecção automatica de tipo a partir do local onde é acionado!
> ja houve edicoes neste sentido por outro LLM, vejas ocm calma pra nao refazer a toa

### Assistente (resumo fiel do turno)
- Localização do projeto (`RoboPJE`), leitura de `editor-acao-form.ts`, `editor-acoes.ts`, `modal-shell.ts`, catálogo e testes.
- Verificado que o modal completo já existia no working tree, sem commit; release alpha.15 ainda com modal genérico (“Payload JSON”).
- Teste novo falhando por seleção de `<select>` (happy-dom); correção em `mkSelect` e `criarSelectFase`.
- Adicionado aviso de tipo detectado; busca real no PJe TRT2 confirmando PEC › Mandado/Edital pré-preenchidos.
- Commit `600f968`, tag `v2.0.0-alpha.16`; CI/release verdes; asset sem “Payload JSON”.

## Usuário 3
> botao anexar - gravação ja criado. ver se o vinculo esta correto na acao do painel aud apos gigs video (n)

### Assistente (resumo fiel do turno)
- Análise do fluxo `executarGravacaoAtaViaApi`; descoberto que a juntada chamava `executarAnexarHtml` direto e ignorava `vinculo`.
- Implementado `montarCatalogoPipeline` exportado, execução por pipeline com vínculos, busca tolerante “Gravação (n)”, toast com vínculos.
- Teste novo provando 2 juntadas (Gravação + vínculo).
- Commit `c674c84`, tag `v2.0.0-alpha.17`.

## Usuário 4
> Voce esta maluco. o botao gravacao do robopje faz tudo via api, entao nao tem que abrir nada do pje nem o gigs nem a juntada! conheca o engine antes de fazer merda.. so precisa chamar a execucao do botao ja existente no robo.
> alem disso:
> 1- revisar painel AUD TEMPO REAL
> - faltam bootoes do painel orioginal - todos tem que ser inckuidos (vinham do modulo aud/ de pjetools
> -painel deve ser movel e domensionavel pelas borttas
> -Os botoes de acao devem ficar no ultivo divisor - Açoes e caber sempre na dimensao horizontal
> -Clicar com botao direto em algum botao de insercao de testo abre modal compativel com html do aud/pje pra edição em,m tempo real do conteudo que ele insere. co opcoes nativas de formatacao como o modal do pje/aud

### Assistente (resumo fiel do turno)
- Recuperado o módulo antigo `Script/modules/Aud/Aud.js`/`Aud.data.js` do histórico git; gerado `aud-dados-padrao.ts` com os 38 textos (S1–S5), 7 peritos e honorários.
- `criarConfigAudPadrao()` reescrito; migração `itensVersao: 2`.
- Painel: drag pelo cabeçalho, `resize: both`, layout persistido; Ações na última seção em flex-wrap; botão direito abre editor HTML com 8 comandos; honorários com select de perito.
- Gravação passou a aceitar `executarAcaoDoCatalogo` (execução direta da ação do robô).
- 136 testes; browser real confirmando 17 botões e `aud-acoes` por último.
- Commit `e15507e`, tag `v2.0.0-alpha.18`.

## Usuário 5
> 1- o botao de saida é o proprio Gravacao no painel aud. ele ja esta pronto pra criar gigs via api e vc so deve adiconar a execucao direta via api dada pelo botao ro robo Gravação - essa chamada deve ser interna do p´roprio robo, ele nao tem que depender de “clicar” no botao gravação, apenas executa-lo
> 2- CEP sim, trazer a impenmetacao do painel antigo por completo.

### Assistente (resumo fiel do turno)
- Gravação reordenada: GIGS `(n)` criado pelo painel via API + execução direta (pipeline) da ação “Gravação” do robô; sem juntada duplicada; fallback só sem executor.
- CEP completo (ViaCEP/BrasilAPI/BrasilCEP, mescla, texto padrão antigo, cópia automática) e Infojud CPF na seção Ações.
- 139 testes; browser real com 9 botões em Ações; release `v2.0.0-alpha.19` (commit `eed258c`).

## Usuário 6
> Infojud CPF/CNPJ — botão 🏛️ Infojud CPF na seção Ações:
> o que ele tem que fazer é exatamente oq ue o botao infojud do robo faz! pesquisar via api, gerar a linha de saida no padrao aud “residente na rua…”, nao precisa fazer juntada no pje

### Assistente (resumo fiel do turno)
- Botão passou a usar `consultarDocumentoInfojud()` (mesma API do módulo Infojud), removendo `consultarInfojudComRetorno`/Decjuiz `window.open`.
- `montarLinhaEnderecoAud()` gerando `NOME, residente na RUA ..., nº ..., bairro, Cidade/UF, CEP ...` + cópia automática; sem juntada.
- 141 testes; browser real confirmando chamada API (mensagem de `GM_xmlhttpRequest` no lab) e alpha.20.
- Commit `c5acf07`, tag `v2.0.0-alpha.20`.

## Usuário 7
> criar .md bruto desta conversa inciado com relatorio seu sorbe contexto e acoes realizadas com esoppecificidade

*(este documento)*
