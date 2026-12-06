# Referência Completa da API PJe & Portais

## A.1. Autenticação, Headers e Sessão

Todas as APIs do PJe-KZ utilizam a sessão autenticada do navegador (cookies de sessão + proteção CSRF padrão Angular):

| Item | Regra / Valor | Observações |
|---|---|---|
| **Cookie CSRF** | `XSRF-TOKEN` (busca *case-insensitive* em `document.cookie`, com `decodeURIComponent`) | Cookie **não-HttpOnly**, legível via JS no contexto do domínio. |
| **Header CSRF** | `X-XSRF-TOKEN: <valor do cookie>` | **Obrigatório** em toda mutação (`POST`, `PUT`, `PATCH`, `DELETE`); ausência retorna HTTP `403`. |
| **Grau / Instância** | `X-Grau-Instancia: 1` (ou `2`) | Enviado em todas as chamadas REST do PJe. |
| **Accept / Content-Type** | `Accept: application/json, text/plain, */*` e `Content-Type: application/json` | Exceções importantes: `POST /tarefas/502/conclusao` e `POST /portaltrtsp/.../buscar` usam `application/x-www-form-urlencoded`. |
| **Credenciais no `fetch`** | `credentials: 'include'` | Garante envio automático dos cookies de sessão `HttpOnly` no mesmo domínio. |
| **Origin / Referer** | `Origin: https://<host>` e `Referer: https://<host>/pjekz/...` | Recomendado em mutações sensíveis (`POST /comunicacoesprocessuais`, `POST /sobrestamentos/prazo`, `PATCH /expedientes/fechamentos`). |
| **Usuário logado (sem HTTP extra)** | Decodificar payload JWT do cookie `access_token` (base64url) | Extrai `{ id, nome, login }` (`id`/`idUsuario`/`sub`, `nome`/`nomeUsuario`, `login`/`cpf`/`preferred_username`) sem disparar endpoint que pode retornar `404`. |
| **Portais Cross-Origin (SISCONDJ / e-CAC)** | `GM_xmlhttpRequest` (com `@grant` e `@connect`) ou contexto autenticado do navegador | `fetch` cross-origin falha por CORS e cookies `HttpOnly`. |

---

## A.2. Endpoints por Domínio

> Base padrão PJe: `https://<host>` (ex.: `https://pje.trt2.jus.br`). Exemplos sanitizados: `idProcesso = 123456`, `numero = 0000001-00.2025.5.02.0001`, `idDocumento = 987654`, `idUnicoDocumento = abc1234`.

### 1. Processo, Órgão Julgador, Permissões e Consultas Gerais

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}` | — | Dados completos (`id`, `numero`, `classeJudicial`, `faseProcessual`, `justicaGratuita`, `segredoDeJustica`, `juizoDigital`, `valorCausa`, `autuadoEm`, `orgaoJulgador`, `dataTransito`, `prioridades`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/simplificado` | — | Versão leve (`id`, `numero`, `faseProcessual`, `status`, `autuadoEm`, `segredoJustica`). Preferir quando não precisar da capa completa. |
| `GET` | `/pje-comum-api/api/processos/numero/{numero}/completo` | — | Processo completo a partir do número CNJ formatado. |
| `GET` | `/pje-comum-api/api/processos` | `?numero=0000001-00.2025.5.02.0001` | Resolve CNJ → ID interno (`id`). |
| `GET` | `/pje-comum-api/api/agrupamentotarefas/processos` | `?numero=<parcial_ou_completo>` | Lookup de ID por número parcial/incompleto. |
| `GET` | `/pje-gigs-api/api/processo/{idProcesso}` | — | Versão rápida do processo pela API GIGS. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/associados` | `?pagina=1&tamanhoPagina=100&ordenacaoCrescente=true` | Processos associados / apensos / dependentes. |
| `GET` | `/pje-comum-api/api/processos/numero/{numero}/validacaosigilo` | — | Verifica permissão de acesso em processo sigiloso. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/associados/permissaoassociado` | — | Valida permissão de acesso ao processo e associados. |
| `GET` | `/pje-comum-api/api/orgaosjulgadores/` | — | Dados do Órgão Julgador ativo na sessão (`codigoOJ`). |
| `GET` | `/pje-comum-api/api/orgaosjulgadores/{codigoOJ}` | — | Detalhes de um Órgão Julgador específico. |
| `GET` | `/pje-seguranca/api/token/perfis` | — | Perfis de permissão do token atual. |
| `GET` | `/pje-consulta-api/api/processos/dadosbasicos/{numero}` | — | Dados básicos públicos do processo. |
| `GET` | `/pje-administracao-api/api/calendarioseventos/` | `?pagina=1&ativo=true&tamanhoPagina=1000&ano=2025&mes=5` | Feriados e suspensões de prazo do tribunal. |
| `GET` | `/pje-comum-api/api/regrasimpedimentomagistrado/regrasimpedimento` | — | Regras de impedimento de magistrados. |

### 2. Timeline, Documentos, Modelos, Sigilo e Visibilidade

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/timeline` | `?somenteDocumentosAssinados=false&buscarMovimentos=true&buscarDocumentos=true` | Lista cronológica de documentos (`id`, `idUnicoDocumento`, `tipo`, `titulo`, `data`, `assinado`, `anexos[]`) e movimentos (`codEvento`, `titulo`, `data`, `textoFinalExterno`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/movimentos/` | `?codEventos=334&codEventos=11024&ordemAscendente=false` | Filtra movimentos por códigos CNJ (ex.: `26` Distribuído, `221` Sentença, `848` Trânsito em Julgado, `50047` Homologada Liquidação). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos` | `?idUnicoDocumento=abc1234` | **Conversão direta** de `idUnicoDocumento` (hex 7 chars) → objeto com `id` numérico (sem percorrer timeline). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/id/{idDoc}` | `?incluirAssinatura=false&incluirAnexos=false&incluirMovimentos=false&incluirApreciacao=false` | Metadados do documento (`tipo`, `idUnicoDocumento`, `idPessoaInclusao`, `criador`, `anexos`). Exige `id` numérico. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/id/{idDoc}/html` | — | Conteúdo HTML do documento (quando HTML). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/id/{idDoc}/conteudo` | `?incluirAssinatura=false&grau=1` | Bytes PDF (`%PDF-`), HTML puro ou JSON (`conteudo` / `conteudoBase64`). |
| `GET` | `/pje-comum-api/api/modelosdocumentos/pastas/raiz` | — | Árvore completa de pastas e modelos (`nodoPasta`, `id`, `titulo`, `nodosFilhos[]`). Cachear por host na sessão. |
| `POST` | `/pje-comum-api/api/modelosdocumentos/modelos/{idModelo}/corpo` | Query: `?substituirVariaveis=true&idProcesso=123456`<br>Body: `[]` | Retorna `{ "conteudo": "<p>...</p>" }` já com variáveis server-side do PJe resolvidas. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/0/sigilo` | Body: `[987654, 987655]` (array de `id` numéricos) | **Aplica sigilo em lote.** |
| `PATCH` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/0/sigilo` | Body: `[987654, 987655]` | **Remove sigilo em lote.** |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/0/sigilo/0/visibilidadesigilo` | Query: `?apenasPessoaComParteENaoParte=false&armazenarHistorico=true`<br>Body: `[{"terceiro": false, "visibilidade": true, "idPessoa": 111222, "idDocumento": 987654}]` | Atribui/remove visibilidade de documentos sigilosos em lote (produto cartesiano `ids_documentos × ids_pessoas` do polo e seus representantes). |

### 3. Conclusão (CLS), Minutas (`M`), Intimações, Movimentos e Vista

**Fluxo mínimo a partir de Análise (`500`) até Elaborar (`503`/`504`/`505`):**
`GET /tarefas?maisRecente=true` → `PUT /tarefas/500/` → `POST /tarefas/500/transicoes` (`Conclusão ao magistrado`) → `GET /tarefas/502/conclusao/magistrados` → `POST /tarefas/502/conclusao` → `PUT /tarefas/{idTarefaMinuta}/`.

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas` | `?maisRecente=true` | Array cuja posição `[0]` é a tarefa atual (`idTarefa`, `nomeTarefa`, `caminhoRecursoTarefa`). |
| `GET` | `/pje-comum-api/api/tarefas/{idTarefa}` | — | Definição/metadados da tarefa. |
| `PUT` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/{idTarefa}/` | Body: `{"idProcesso": 123456}` | Checa bloqueio e reserva/abre a tarefa. Retorna `{ bloqueado, permiteDesbloqueio, mensagemBloqueio }`. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/502/conclusao/magistrados` | — | Retorna `idMagistradoSugerido` e (normalmente) `tipos[]` (`nomeBotao`, `habilitado`, `elementoDominioMovimento`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/502/conclusao/tipos` | — | Fallback caso `magistrados` não traga `tipos[]`. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/502/conclusao` | `Content-Type: application/x-www-form-urlencoded;charset=UTF-8`<br>Body: `tituloConclusao=Decis%C3%A3o+Geral&idMagistrado=1001` | Conclui para `503` (`DESPACHO`), `504` (`DECISAO`) ou `505` (`JULGAMENTO`). Retorna objeto da nova tarefa. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/M/parametros` | — | Retorna `estruturasDocumento[]`, `tiposDocumentoProcessoRecurso[]` e `movimentosPossiveis[]`. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/M/metadados` | — | Retorna minuta em elaboração existente (`id`, `version`, `idBin`, `md5`, `estruturaDocumento`), se houver. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/M/metadados` | Body: `{"responder": true, "estruturaDocumento": {...}, "numComentariosNaoLidos": 0, "tipoArquivo": "HTML", "tipo": "Decisão", "anexos": [], "idTipo": 64, "titulo": "Decisão", "sigiloso": false}` (+ `id`, `version`, `idBin`, `md5`, `idProcesso` se já existir) | Cria ou atualiza metadados da minuta; retorna `id` do documento criado. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/{cod}/template` | `cod` = `M`, `A` ou `P`<br>Query: `?idEstruturaDocumento=70` | Retorna `conteudoCabecalho` e lista completa de `topicos[]` (`idEstruturaDocumentoTopico`, `somenteLeitura`, etc.). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/{idDoc}` | — | Lê a minuta persistida com `topicos[]` (incluindo `id` de cada tópico), `version` e `md5` frescos. |
| `PUT` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/{idDoc}` | Body: `{"topicos": [...], "version": 1, "md5": "..."}` | Salva o HTML no tópico editável (`!somenteLeitura`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/{idDoc}/intimacoes/` | — | Lista configuração de intimações da minuta (`enviarPEC`, `intimacoes[]` com `idTipoDestinatario`: `1`=Ativo, `2`=Passivo, `7`=Perito; `marcado`, `prazo`, `parte`, `domicilioEletronico`). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/{idDoc}/intimacoes/` | Body: objeto retornado no GET com `enviarPEC`, `marcado` e `prazo` ajustados | Persiste seleção de intimações/prazos/PEC na minuta. |
| `POST` | `/pje-comum-api/api/definicaomovimentos` | Query: `?agrupamento=false` (ou `true`)<br>Body: `[50071]` (ou array `movimentosPossiveis`) | Resolve código CNJ / árvore de movimentos possíveis para `id` interno do movimento. |
| `GET` | `/pje-comum-api/api/lancadormovimentos/{idProcesso}/{idMov}/complementos` | `?filtrarLancamentoManual=true` | Lista definições e `opcoes[]` de complementos exigidos pelo movimento (`id`, `tipoComplemento`, `parExcludente`, `opcoes[]`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/movimentos/temporario/documento/{idDoc}` | — | Lista movimentos temporários já vinculados à minuta. |
| `POST` | `/pje-comum-api/api/lancadormovimentos/{idProcesso}` | Body: `{"idProcessoDocumento": 987654, "assinar": true, "movimentos": [{"id": 50071, "complementos": [{"id": 10, "idOpcao": 20, "tipoComplemento": "TABELADO"}]}]}` | Grava movimento temporário vinculado à assinatura da minuta (para complemento livre usar `"valor": "..."` em vez de `idOpcao`). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/{idTarefa}/conclusao/vista` | — | Move a minuta de **Elaborar** (`503`/`504`/`505`) para **Assinar** (`506`/`507`/`508`). |

### 4. Anexar / Juntada de Documentos (`minuta/A`)

| Modo | Sequência de Endpoints | Detalhes do Payload |
|---|---|---|
| **HTML (Certidão/Peça via Modelo)** | 1. `GET .../documentos/minuta/A/parametros`<br>2. `GET .../documentos/minuta/A/metadados` (reuso)<br>3. `POST .../documentos/minuta/A/metadados`<br>4. `POST .../minuta/A/template?idEstruturaDocumento={id}` + `GET .../minuta/{idDoc}`<br>5. `PUT .../documentos/minuta/{idDoc}` | Mesmo esquema de `minuta/M`, com `codTipoMinuta = "A"` e `tipoArquivo: "HTML"`. |
| **PDF (Upload Base64 em 1 POST)** | 1. `GET .../documentos/minuta/A/parametros` (filtrar `documentoPrincipalPdf !== false`)<br>2. `POST .../documentos/minuta/A/metadados` | `{"responder": true, "estruturaDocumento": {...}, "numComentariosNaoLidos": 0, "tipoArquivo": "PDF", "tipo": "Certidão", "anexos": [], "titulo": "Documento", "sigiloso": false, "conteudoBase64": "<base64_sem_prefixo_data>", "nomeArquivo": "doc.pdf", "persistirPDF": true, "idTipo": 12, "tamanho": 12345, "mimeType": "application/pdf"}` |

### 5. GIGS (Atividades, Comentários, Execução) e Post-its (Lembretes)

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-gigs-api/api/atividade/processo/{idProcesso}` | — | Lista atividades GIGS (`tipoAtividade`, `statusAtividade`, `dataPrazo`, `observacao`). |
| `GET` | `/pje-gigs-api/api/tiposatividades` | — | Catálogo de tipos de atividade GIGS (cacheável). |
| `GET` | `/pje-gigs-api/api/responsaveis` | — | Catálogo de usuários responsáveis GIGS (cacheável). |
| `GET` | `/pje-gigs-api/api/atividade/retorna-prazo/{dias}` | `?idOj=23&dataInicio=2025-05-01` | Calcula data futura somando `{dias}` úteis conforme calendário do Órgão Julgador. |
| `POST` | `/pje-gigs-api/api/atividade` | `{"idProcesso": 123456, "tipoAtividade": {"id": 1}, "tipoDiaPrazo": "U", "observacao": "Texto", "destaque": false, "reabrir": false, "idOrgaoJulgador": 23, "dataPrazo": "2025-05-10", "dataInicioPrazo": "2025-05-01", "idUsuarioDestinatario": 500}` | Cria atividade GIGS (campos de prazo e destinatário opcionais). |
| `POST` | `/pje-gigs-api/api/comentario` | `{"idProcesso": 123456, "descricao": "Texto (até 3900 chars)", "tipoVisibilidade": 0, "idOrgaoJulgador": 23}` | Cria comentário GIGS. `tipoVisibilidade`: `0` = LOCAL, `1` = RESTRITA (enviar `"usuarios": [idUsuario]`), `2` = GLOBAL. |
| `GET` | `/pje-gigs-api/api/execucao/{idProcesso}` | — | Valor atualizado da execução (`valor`, `data`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/postits/` | — | Lista lembretes (post-its) do processo (`id`, `titulo`, `textoPostit`). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/postits/` | `{"processo": {"id": 123456}, "instancia": 1, "titulo": "DomElet", "textoPostit": "Texto (até 200 chars)", "idOrgaoJulgador": 23}` | Cria post-it no processo (`titulo` max 100 chars, `textoPostit` max 200 chars). |

### 6. PEC (Comunicações Processuais) e Expedientes

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/tiposexpediente/` | `?apenasUsuarioAssina=true&atoAgrupado=true` | Tipos de expediente disponíveis (`codigo`, `descricao`, ex.: `N` = Notificação inicial, `M` = Mandado). |
| `GET` | `/pje-comum-api/api/expedientesdocumento/{codTipoExp}` | — | Subtipos de documento permitidos (`tipoDocumentoProcesso.id`, `nomeTipoProcessoDocumento`, `codigoDocumento`). |
| `GET` | `/pje-comum-api/api/comunicacoesprocessuais/{idProcesso}/destinatarios` | `?pagina=1&tamanhoPagina=50&polos=P` (`A`, `P` ou `T`) | Destinatários elegíveis agrupados sob `ATIVO`/`PASSIVO`/`TERCEIROS` → `resultado[]` (inclui `idPessoa`, `endereco`, `habilitadaMeioExpedicao`, `prazoExpedienteAutomatico`, `idDestinatarioExpedienteDomicilioEletronico`). |
| `GET` | `/pje-comum-api/api/papelsignatarioexpediente/{codTipoExp}/` | `?idTarefa=0` | Papel signatário (`nome` / `identificador`, fallback `"USUARIO"`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/documentos/minuta/P/parametros` | — | Estruturas de documento para minuta PEC (`P`). |
| `GET` | `/pje-comum-api/api/comunicacoesprocessuais/minutas/` | `?idProcesso=123456&temporario=true&origemExpedientes=PEC_MENU` (aceita múltiplos `origemExpedientes`: `PEC_FLUXO`, `PEC_MENU`, `NOTIFICACAO_EXPRESSA`) | Lista minutas PEC temporárias existentes (devem ser reaproveitadas por `id` + `idProcessoParteExpediente` para evitar `ARQ-516`). |
| `GET` | `/pje-comum-api/api/expedientesmeioexpedicao/{idTipoDest}/{codTipoExp}` | `?idPessoaDestinatario=111222&pessoaHabilitadaMeioExpedicao=true&idProcesso=123456` | Meios disponíveis ordenados por prioridade (`meioExpedicao.codigo`: `G`=Domicílio, `C`=Correios/eCarta, `M`=Mandado; `tipoExpedicao.codigo`: `F`=Físico). |
| `GET` | `/pje-comum-api/api/expedientesmateria/{idMeioExpedicao}` | `?idTarefa=0` | Objeto `expedienteMateria` (inclui `tipoPrazo`, `bloqueiaPrazo`). |
| `POST` | `/pje-comum-api/api/comunicacoesprocessuais` | Body: `{"expedientes": [ { "processo": {"id": 123456}, "enviadoParaCentralPje2": false, "tipoDocumento": {...}, "temporario": true, "origemExpediente": "PEC_MENU", "expedienteMateria": {...}, "urgencia": false, "papelAssinatura": {"identificador": "USUARIO"}, "impresso": false, "expedienteParteProcessual": {"codigoTipoPrazo": "D"|"S"|"X"|"C", "fechado": false, "nomeParte": "Empresa Exemplo Ltda.", "prazoLegal": 5, "prazoExpedienteAutomatico": 1, "pessoaParte": {"id": 111222}, "idDestinatarioExpedienteDomicilioEletronico": -1, "idDestinatarioExpedienteCorreiosEcarta": 0, "endereco": {...}}, "documentoProcessualPDF": {...}, "documentoMinuta": {"topicos": [...], "conteudoCabecalho": "..."}, "anexosPdf": [], "usuarioAssinatura": {"id": 999, "nome": "...", "login": "..."} } ]}` | **Retorna HTTP `204 No Content`** em caso de sucesso. `codigoTipoPrazo`: `D` = dias úteis, `X` = dias corridos, `C` = data certa, `S` = sem prazo. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/expedientes` | `?pagina=1&tamanhoPagina=50&instancia=1` | Lista expedientes do processo (`id`, `nomePessoaParte`, `tipoExpediente`, `meioExpediente`, `meioExpedienteEnum`, `prazoLegal`, `dataCriacao`, `dataCiencia`, `cienciaViaSistema`, `fimDoPrazoLegal`, `fechado`, `idDocumento`). |
| `PATCH` | `/pje-comum-api/api/processos/id/{idProcesso}/expedientes/fechamentos` | Body: `[10001, 10002]` (array de `id` dos expedientes) | Fecha um ou mais expedientes abertos em lote. |

### 7. Transições jBPM, Bloqueio, Arquivamento e Sobrestamento

**Mapa de Tarefas jBPM (referência TRT2 — Fluxo Geral Principal):**
- Hub central: `500` Análise
- Conclusão/Minutas/Assinatura: `502` Conclusão ao magistrado → `503` Elaborar despacho / `504` Elaborar decisão / `505` Elaborar sentença → `506` Assinar despacho / `507` Assinar decisão / `508` Assinar sentença (também `514`/`515` Dependência, `519`/`520` Desarquivar com Reativação)
- Subfluxos saindo de `500`: `277` Escolher tipo de arquivamento (→ `499` Arquivo), `492` Preparar expedientes e comunicações, `462` Controle de acordo, `491` Cumprimento de providências, `497` CEJUSC, `495` Posto avançado, `509` Redistribuir, `199` Remeter ao 2º Grau, `332` Escolher sobrestamento (→ `333` Aguardando final do sobrestamento), `501` Trânsito em Julgado, `510` Aguardando prazo (→ `511` Prazos Vencidos), `291` Aguardando audiência, `77` Iniciar execução, `81` Iniciar liquidação, `516` Controle de parcelamento, `521` Convênios.

| Método | Endpoint | Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/{idTarefa}/transicoes` | — | Lista transições válidas (`nomeTransicaoDestino`, `transicaoDisponivel`). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/tarefas/{idTarefa}/transicoes` | `{"idProcesso": 123456, "idTarefaOrigem": 500, "nomeTransicaoDestino": "Aguardando audiência"}` | Executa a transição jBPM e retorna objeto da nova tarefa. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/bloqueiotarefas` | — | Dispara bloqueio de segurança de tarefa/contexto (exige XSRF). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/arquivamento` | Body raw string: `'C'` (Arquivar carta) ou `'P'` (Arquivo provisório) | Efetiva arquivamento a partir da tarefa `277`. **Nota:** `'D'` (Arquivo definitivo) em 1º grau exige assinatura de certidão na tela `277`. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/sobrestamentos` | — | Lista sobrestamentos (`idEventoSobrestamento`, `motivoSobrestamentoAtivo`, `prazoExpiracao`, `textoFinalExternoSobrestamento`, `idMotivoSobrestamento`). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/sobrestamentos/prazo` | `{"idProcesso": 123456, "idEventoSobrestamento": 77889, "prazoExpiracao": "2026-06-15T18:00:00.000Z"}` | Define prazo na tarefa `333` (requer `PUT /tarefas/333/` antes). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/sobrestamentos/tarefa/333/` | Body: `{}` | Encerra todos os motivos de sobrestamento na tarefa `333` e retorna o processo para `500` Análise. |

### 8. Partes, Pessoas, Endereços, Retificação, Audiências, Cálculos, Perícias e e-Rec

| Método | Endpoint | Parâmetros / Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/partes` | Opcionais: `?retornaEndereco=true`, `?comInativas=true` | `{ ATIVO: [...], PASSIVO: [...], OUTROS/TERCEIROS: [...] }` com `id`, `idPessoa`, `nome`, `documento`, `representantes[]`, `procuradoria`, `pessoaFisica`. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/partes/representadas` | `?idRepresentante=789012` | Partes representadas por um representante específico. |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/partes/` | `{"representados": [], "polo": "passivo"|"ativo"|"outros", "principal": true, "idProcesso": 123456, "idTipoParte": 66, "idPessoa": 111222, "idEndereco": 333444, "enderecoDesconhecido": false}` | Inclui parte na autuação (`idTipoParte`: `65` Reclamante, `66` Reclamado, `10` Terceiro Interessado). |
| `DELETE` | `/pje-comum-api/api/processos/id/{idProcesso}/partes/{idParte}` | — | Exclui parte (se tiver expediente/ato vinculado, o servidor recusa → usar `PUT /partes/situacao`). |
| `PUT` | `/pje-comum-api/api/processos/id/{idProcesso}/partes/situacao` | `{"idProcesso": 123456, "idParte": 555666, "situacao": "I"}` | Inativa parte no processo (fallback obrigatório do `DELETE`). |
| `GET` | `/pje-comum-api/api/dominio/tiposparte` | `?apenasTerceiros=true` | Domínio de tipos de parte. |
| `GET` / `POST` | `/pje-comum-api/api/pessoas/fisicas` | GET: `?cpf=00000000000` (ou `pagina`, `tamanhoPagina`, `situacao=1`)<br>POST: `{"cpf": "00000000000", "consulente": {}}` | Consulta local ou busca/cadastra PF via Receita Federal. Detalhes por ID: `GET /pessoas/fisicas/{id}`. |
| `GET` / `POST` | `/pje-comum-api/api/pessoas/juridicas` | GET: `?cnpj=00000000000100` (ou `nome`, `esfera`, `tipoEntidade`, `idJurisdicao`, `apenasMPT=true`)<br>POST: `{"cnpj": "00000000000100", "consulente": {}}` | Consulta local ou busca/cadastra PJ via Receita Federal. |
| `GET` / `POST` | `/pje-comum-api/api/pessoas/{idPessoa}/enderecos` | GET: `?somenteValidos=true&ordenacaoColuna=id&ordenacaoAscendente=false&pagina=1&tamanhoPagina=10000`<br>POST: `{logradouro, numero, complemento, bairro, idMunicipio, municipio, estado, pais, nroCep, correspondencia: false, situacao: "P", idPessoa}` | Lista (usar `tamanhoPagina=10000`) ou cadastra endereço na pessoa (fallback de cadastro: `POST /pje-comum-api/api/enderecos`). |
| `GET` | `/pje-comum-api/api/cep/{cep8digitos}` | — | Dados oficiais do CEP no PJe (`numero`, `nomeLogradouro`, `nomeBairro`, `idMunicipio`, `nomeMunicipio`, `idEstado`, `siglaUf`, `nomeEstado`). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/audiencias` | `?status=M` (opcional) | Audiências do processo (`dataInicio`, `status`). |
| `GET` | `/pje-comum-api/api/calculos/processo` | `?idProcesso=123456&pagina=1&tamanhoPagina=50&ordenacaoCrescente=false` | Cálculos homologados (PJeCalc). |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/obrigacoespagar` | — | Obrigações de pagar (credor, devedor, rubricas). |
| `GET` | `/pje-comum-api/api/pericias` | `?idProcesso=123456` | Perícias vinculadas ao processo. Peritos do processo: `GET /processos/id/{id}/peritos`; pesquisa geral: `GET /pje-comum-api/api/peritos?parametroPesquisa=<nome>&somenteAtivos=true&idEspecialidade=<id>`. |
| `GET` | `/pje-erec-api/api/despachos/{idDespacho}` | `?titulos=true` | Despacho no e-Rec (`titulos=true` é obrigatório para trazer nome da parte recorrente). Partes do recurso: `GET /pje-erec-api/api/recursos/{idRecurso}/partes`. |

### 9. BNDT (Banco Nacional de Devedores Trabalhistas)

| Método | Endpoint | Payload | Retorno / Notas |
|---|---|---|---|
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/debitostrabalhistas` | — | Partes já inscritas no BNDT. |
| `GET` | `/pje-comum-api/api/processos/id/{idProcesso}/debitostrabalhistas/adimplentes` | `?polo=PASSIVO` | Partes do polo passivo elegíveis (ainda não inscritas). |
| `POST` | `/pje-comum-api/api/processos/id/{idProcesso}/partes/{idParte}/debitostrabalhistas` | `{"idSituacao": 1}` | Inclui a parte como devedora no BNDT. |

### 10. Domicílio Judicial Eletrônico

| Método | Endpoint | Retorno / Notas |
|---|---|---|
| `GET` | `/pje-comum-api/api/pessoajuridicadomicilioeletronico/{idPessoa}` | `{"habilitada": true|false}` (ou booleano/objeto com `habilitado`/`ativo`). **Apenas Pessoa Jurídica** (PF retorna `404` → tratar como não habilitada / `null`). |

### 11. Painel Global, Filtros, Chips/Etiquetas e Consulta Administrativa

| Método | Endpoint | Payload / Parâmetros | Retorno / Notas |
|---|---|---|---|
| `PATCH` | `/pje-comum-api/api/agrupamentotarefas/{id}/processos` (ex.: `id=10`) | `{"pagina": 1, "tamanhoPagina": 100, "subCaixa": null, "tipoAtividade": null, "processos": null, "nomeConclusoMagistrado": null, "usuarioResponsavel": null, "faseProcessualString": "Execução", "numeroProcesso": null, "juizoDigital": null}` | **Usa `PATCH`** (`POST` retorna `405`). Filtros aceitam `null`, `string` ou `array`. Valores de fase: `"Conhecimento"`, `"Liquidação"`, `"Execução"`, `"Cautelar"`, `"Recursal"`. |
| `POST` / `PATCH` | `/pje-comum-api/api/agrupamentotarefas/processos/todos` | Mesmo payload acima + opcional `"idTarefa": [333]` | Lista global do painel (paginar até `resultado.length < tamanhoPagina`). |
| `GET` | `/pje-comum-api/api/escaninhos/peticoesjuntadas` | Paginado (GET simples, sem XSRF) | Escaninho de petições juntadas (`nomeTipoProcessoDocumento`, `descricao`, `nomeTarefa`, `faseProcessual`, `nomePapelUsuarioDocumento`, `poloPeticionante`, `dataJuntada`). |
| `GET` | `/pje-etiquetas-api/api/processos/{idProcesso}/etiquetas` | — | Lista chips/etiquetas do processo (`id`, `nome`). |
| `DELETE` | `/pje-etiquetas-api/api/processos/{idProcesso}/etiquetas/{idEtiqueta}` | — | Remove chip do processo. |
| `POST` | `/pje-etiquetas-api/api/etiquetas/etiquetasprocessos` | `{"idsProcesso": [123456, 123457]}` (em lotes de 100) | Consulta etiquetas em lote para cruzar com processos do Painel Global. |
| `GET` | `/pje-administracao-api/api/consultaprocessosadm` | `?pagina=1&tamanhoPagina=50&idEtiqueta=274&idsOrgaosJulgadores=23&naoValidar=true&ordenacaoColuna=numero&ordenacaoCrescente=true` | Consulta administrativa por chips/filtros (ver pegadinha abaixo). |

### 12. Validação de Advogado na OAB (Chip "Advogado Impedido")

| Método | Endpoint | Retorno / Notas |
|---|---|---|
| `POST` | `/pje-comum-api/api/pessoas/fisicas/{idPessoa}/validacaooab?especializacao=Advogado` | Consulta **live** ao WebService da OAB por `idPessoa`. Retorna `dadosOab[]` (`uf`, `numInscricao`, `tipoInscricao`, `codigoSituacao`, `nomeSituacao`), `pessoaOab`, `multiplasOab`, `dadosWsOab`. |

**Códigos `codigoSituacao` da OAB:** `1` Regular | `2` Cancelado | `3` Falecido | `4` Suspenso | `5` Licenciado | `6` Excluído | `7` Em processo de inscrição.

### 13. Argos (Pesquisa Patrimonial — Em Validação)

| Método | Endpoint | Payload / Notas |
|---|---|---|
| `POST` | `/pje-argos-api/api/reaproveitamentos?incluirTarefasProprioProcesso=true` | `{"numeroProcesso": "0000001-00.2025.5.02.0001", "valorExecucao": 10000.00, "exequente": {"nome": "Fulano de Tal", "numeroCpj": "00000000000", "pessoaFisica": true}, "executados": [{"numeroCpj": "00000000000100", "pessoaFisica": false, "nome": "Empresa Exemplo Ltda.", "tipoPolo": "PASSIVO"}], "conveniosSelecionados": [...], "apenasImoveisEmNomeDosExecutados": ..., "desbloquearValoresExcedentes": ...}` |
| `POST` | `/pje-argos-api/api/integracao-pje` | `{"numeroProcesso": "...", "tipoExportacao": "CRIACAO_ORDEM", "deveCriarDocumentosNoPJe": true, "documentosSigilosos": true, "deveCriarAtividadesGigs": false, "novaOrdem": {...}}` → retorna `{ id, numeroProcesso, codigoTipoExportacao, documentoPrincipalPreAssinatura }`. |
| `GET` | `/pje-comum-api/api/parametros/PARAMETRO_CODIGO_SEGURANCA_PJEOFFICE` | Parâmetro de assinatura PJeOffice. |
| `POST` | `/pje-seguranca/api/pjeoffice/token` | Retorna UUID (36 chars) para assinatura via PJeOffice local (`http://127.0.0.1:8800`). *(Pendente mapear chamada final pós-assinatura até criação confirmada da ordem).* |

### 14. Portais Externos (SISBAJUD, SISCONDJ, SIF e INFOJUD/Decjuiz)

#### SISBAJUD (`https://sisbajud.pdpj.jus.br` ou `sisbajud.cnj.jus.br` — Auth: `Authorization: Bearer <jwt>`)
| Método | Endpoint | Uso / Retorno |
|---|---|---|
| `GET` | `/v1/serie?codProcesso={20digitos_sem_mascara}` | Fonte única das séries de teimosinha do processo (séries válidas, valores bloqueados/a bloquear, definição de fluxo `POSITIVO`/`DESBLOQUEIO`/`NEGATIVO`). |
| `GET` | `/v1/serie/{idSerie}` | Detalhes e lista de ordens da série (id, protocolo, sequencial, valor, situação). |
| `GET` | `/v1/ordem/judicial/{idOrdem}` | Metadados completos da ordem judicial. |
| `GET` | `/v1/ordem/{idOrdem}/reus-com-resposta` | Executados, CPF/CNPJ, valores bloqueados e saldos (`0,01`) por instituição financeira. |
| `PUT` | `/v1/ordem/{idOrdem}/lida/true` | Marca ordem como lida (automático pelo SPA). |
| *(Nav)* | `https://sisbajud.pdpj.jus.br/teimosinha/{idSerie}/detalhes` | Navegação direta para uma série (evita depender de índice de linha na tabela `table.mat-table`). |

#### SISCONDJ / Alvará Eletrônico (`https://alvaraeletronico.trt2.jus.br` — via `GM_xmlhttpRequest`)
| Método | Endpoint | Payload / Retorno |
|---|---|---|
| `POST` | `/portaltrtsp/pages/movimentacao/conta/buscar` | `Content-Type: application/x-www-form-urlencoded`<br>Body: `contaSelecionada=&exibirTJSP=false&numeroProcesso=0000001-00.2025.5.02.0001&idProcesso=&numeroConta=` → retorna HTML com `#table_contas`, `tr[id^="linhaConta_"]` e sublinhas `tr[id^="linhaParcela_{idConta}_{idParcela}"]`. |
| `GET` | `/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/{idConta}?_={ts}` | Header: `X-Requested-With: XMLHttpRequest`. Retorna JSON (`codigoRetorno: "0"`, `valorSaldoCorrigido`, `valorSaldoCorrigidoFormatado`, `valorCapitalAgendadoFormatado`, `valorCapitalBloqueadoFormatado`, `valorDepositoOriginalFormatado`). |
| `GET` | `/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/{idConta}/parcelas/{pagina}/3?_={ts}` | Header: `X-Requested-With: XMLHttpRequest`. Pagina a partir de `0` (máx. `60`); encerra quando retorna `{"emptyList": true}`. |
| `GET` | `/portaltrtsp/pages/movimentacao/conta/downloadPdf/extrato/{dataInicio}/{dataFim}/{conta}` | Download do PDF de extrato. |

#### SIF (Sistema de Informações Financeiras — mesmo domínio do PJe)
- `GET /sif-financeiro-api/api/listas/contas/{numeroProcesso}`
- `GET /sif-financeiro-api/api/contas/{numeroProcesso}/104/{conta}/extrato/0/{dataAutuacao}/{dataFim}`
- `GET /sif-financeiro-api/api/contas/{numeroProcesso}/104/{conta}/detalhes`
- `GET /sif-financeiro-api/api/alvaras/lista/{numeroProcesso}/104/{contaJudicial}`
- `GET /sif-financeiro-api/api/prestacaocontas/agrupador/alvaras?situacoesAlvara=AGUARDANDO_CONFERENCIA&pagina=1&tamanhoPagina=50`

#### INFOJUD / Decjuiz (`https://cav.receita.fazenda.gov.br` — sessão e-CAC autenticada)
- **CPF:** `GET /Servicos/ATSDR/Decjuiz/detalheNICPF.asp?NI={cpf11digitos}`
- **CNPJ:** `GET /Servicos/ATSDR/Decjuiz/detalheNICNPJ.asp?NI={cnpj14digitos}`

---

## A.3. Pegadinhas Conhecidas (Gotchas Críticos)

1. **HTTP `204 No Content` em `POST /comunicacoesprocessuais`:** sucesso retorna corpo vazio. Nunca chame `resp.json()` sem antes ler `resp.text()` e checar se está vazio.
2. **HTTP `405` no Painel Global:** `agrupamentotarefas/10/processos` exige **`PATCH`**, não `POST`.
3. **`id` numérico vs `idUnicoDocumento` (hex 7 chars):** endpoints `/documentos/id/{idDoc}/...` exigem `id` numérico; passar `idUnicoDocumento` devolve `404`. Converta direto via `GET /documentos?idUnicoDocumento={uid}`.
4. **Grafo rígido do jBPM e Lock de Tarefa:**
   - Nunca há pulo arbitrário entre tarefas: `POST /tarefas/{orig}/conclusao` fora de `502` gera `400 PJE-329`; `POST /tarefas/500/transicoes` direto para `"Elaborar despacho"` gera `500 ARQ-516`; `PUT /tarefas/503/` estando em `500` gera `500 ARQ-509`; `GET/POST /transicoes` fora da tarefa atual gera `PJE-368` / `ARQ-505`.
   - Sempre checar `PUT /tarefas/{idTarefa}/`: se `bloqueado === true && !permiteDesbloqueio`, outro usuário está com o processo aberto — **aborte**.
5. **`Content-Type` em `POST /tarefas/502/conclusao`:** exige `application/x-www-form-urlencoded;charset=UTF-8` (`tituloConclusao=...&idMagistrado=...`), não JSON.
6. **Erros `PJE-006` e `PJE-134` em `PUT /documentos/minuta/{idDoc}`:**
   - Para evitar `PJE-006` ("Tópico com id=N não foi informado"), mescle os tópicos do `POST /template` com os tópicos já persistidos em `GET /documentos/minuta/{idDoc}` por `idEstruturaDocumentoTopico`, garantindo `conteudo: ""` em todo tópico editável (`!somenteLeitura`).
   - Para evitar `PJE-134` (conflito de versão), sempre reenvie `version` e `md5` mais recentes devolvidos por `GET /minuta/{idDoc}` (ou pelo `POST /metadados`).
7. **Erro `ARQ-516` em PEC:** se já existir minuta temporária para a mesma `(idPessoa, idTipoDocumento)` em `GET /comunicacoesprocessuais/minutas/`, reutilize seu `id`, `idProcessoParteExpediente` e `idProcessoParteExpedienteEndereco` no payload.
8. **Persistência de movimento em Sentença (`505`):** após `POST /lancadormovimentos/{id}`, recarregue `GET /minuta/M/metadados` (para obter novos `version`/`md5`), reenvie `POST /lancadormovimentos/{id}` e faça novo `PUT /minuta/{idDoc}`.
9. **Timeline não informa `polo` nem `nomeParte`:** os campos `polo`, `nomeParte`, `nomeAutor`, `poloPeticionante` não existem em `/timeline` nem em `/documentos/id/{id}`. Para resolver a parte peticionante: cruze `meta.idPessoaInclusao` com `partes.{ATIVO|PASSIVO}[*].representantes[*].idPessoa` (mapeando `idPessoa → Array` de partes, pois um advogado pode representar múltiplas partes).
10. **`consultaprocessosadm` com chips:** `idEtiqueta` sozinho é **ignorado** pelo backend (retorna toda a base). Só filtra quando combinado com `idsOrgaosJulgadores` e `naoValidar=true` (que libera busca sem filtro obrigatório de parte/número/CPF).
11. **OAB no DOM vs POST live:**
    - `GET /partes?retornaEndereco=true` retorna `situacaoOab` **vazio** para advogados inativos, e o painel trata vazio como `"NÃO ENCONTRADA"` (irregular).
    - A comparação de OAB no backend falha com variações de grafia (`AP0001` vs `AP0001-A`, zeros à esquerda `00922`, ponto `4.923-A`, barra `11065/A`). A comparação correta é **UF + dígitos sem zeros à esquerda**, checando apenas a inscrição usada no processo (advogados com `multiplasOab: true` podem estar suspensos em outra UF e regulares na UF do processo).
    - O chip *"Advogado impedido de Atuar"* pode ficar **órfão** por presença de advogado inativo regular; nesse caso só desaparece ao reprocessar chips do processo.
12. **Exclusão de parte (`DELETE /partes/{idParte}`):** falha se a parte já possui expediente ou ato vinculado → fazer fallback automático para `PUT /partes/situacao` com `{"idProcesso": pid, "idParte": idParte, "situacao": "I"}`.
13. **Encoding `ISO-8859-1` no INFOJUD/Decjuiz:** o HTML das páginas `.asp` do e-CAC costuma vir em `ISO-8859-1`/`latin-1` (acentos quebram se decodificar cegamente como UTF-8). Sessão expirada pode responder HTTP `200` com HTML de login/certificado — validar presença de `td.azulEsquerdaNeg`.
14. **SISCONDJ — Depositado vs Disponível & Payload do `/buscar`:**
    - `td_saldo_conta_*` e `td_saldo_parcela_depositado_*` são **valor depositado**, **NÃO** saldo disponível. O saldo real está em `td_saldo_corrigido_conta_*` (ou `valorSaldoCorrigido` na API) e `td_saldo_parcela_saldo_*`.
    - No `POST /buscar`, `contaSelecionada`, `idProcesso` e `numeroConta` devem ser enviados vazios; enviar IDs residuais de outro processo corrompe a busca.
    - No HTML das parcelas, localizar valores pelo **ID do `<td>`**, não pelo índice da coluna (o DOM perde o `<td>` do ícone e desloca os índices após a coluna 4).
15. **Sobrestamento no Painel Global:** o campo `prazoExpirado` da lista global **não** equivale ao vencimento do sobrestamento; é obrigatório consultar `GET /processos/id/{id}/sobrestamentos` por processo. Além disso, após encerrar sobrestamento (`POST /sobrestamentos/tarefa/333/`), verificar na timeline se o movimento `"Reativado o processo"` foi gravado na data atual.
