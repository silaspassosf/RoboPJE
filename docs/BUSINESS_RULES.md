# Especificação de Regras de Negócio

## C.1. Sobrestamento (Tarefa `333`)

1. **Identificação de processos vencidos em lote:**
   - Consultar `POST /pje-comum-api/api/agrupamentotarefas/processos/todos` filtrando `idTarefa: [333]` e `faseProcessualString` (ex.: `"Liquidação"` ou `"Execução"`); fallback: `PATCH /agrupamentotarefas/10/processos`.
   - Para cada processo, consultar `GET /processos/id/{id}/sobrestamentos` e selecionar o registro com `motivoSobrestamentoAtivo`.
   - Comparar `prazoExpiracao` com a data de corte desejada (ex.: vencido há > 80 dias ou `<= dataCorte`). Ignorar o campo `prazoExpirado` do painel global.
2. **Definição de novo prazo (`sobrestar_prazo`):**
   - Ler tarefa atual (`GET /tarefas?maisRecente=true`).
   - **Guardas:** se o nome da tarefa já contém `"aguardando prazo"`, retorna no-op (`ja_aguardando_prazo: true`); se não for tarefa `333` nem contiver `"aguardando final"`/`"sobrestamento"`, retorna no-op (`fora_sobrestamento: true`).
   - Consultar `GET /sobrestamentos` e extrair o primeiro `idEventoSobrestamento` ativo.
   - Reservar/abrir a tarefa com `PUT /tarefas/333/` (`{"idProcesso": pid}`).
   - Calcular `prazoExpiracao` somando `N` meses calendário à data/hora UTC atual (ajustando o dia para o último dia do mês destino quando necessário, ex.: 31/jan + 1 mês → 28/fev) no formato `YYYY-MM-DDTHH:MM:SS.mmmZ`.
   - Enviar `POST /sobrestamentos/prazo`.
3. **Encerramento de sobrestamento e guarda de movimento:**
   - Executar `POST /sobrestamentos/tarefa/333/` com `{}` → retorna o processo para `500 Análise`.
   - **Regra pós-encerramento obrigatória:** consultar a timeline de movimentos (`buscarDocumentos=false&buscarMovimentos=true`, com 1 retry após 500ms se negativo) buscando texto `"reativado o processo"` na data de hoje (local ou UTC). Se ausente, criar automaticamente atividade GIGS com prazo `-1` (hoje) e observação `"xs Abrir chamado - movimento reativado faltante"`.

---

## C.2. Triagem de Petição Inicial

### 1. Coleta API-First
Obtém em paralelo: capa do processo (`/processos/id/{id}`), partes (`/partes`), audiências (`/audiencias`), timeline (`/timeline`), texto da Petição Inicial (PDF via `pdf.js` ou HTML via `/conteudo`) e Certidão de Distribuição da mesma data (excluindo redistribuição). Dados da API (`partes`, `valorCausa`, `juizoDigital`) têm prioridade sobre o texto da certidão.

### 2. Blocos de Análise (B1–B14)
Parâmetros monetários de referência (2026): `SALARIO_MINIMO = R$ 1.622,00` | `ALCADA = 2 SM (R$ 3.244,00)` | `RITO_SUMARISSIMO_MAX = 40 SM (R$ 64.880,00)`.

| Bloco | Verificação |
|---|---|
| **B1** | Procuração + documento de identidade nos anexos (título e conteúdo). Falta gera flag `d_docs`. |
| **B2** | Competência territorial por faixas oficiais de CEP (ex.: Zona Sul vs Zona Leste vs Fórum Ruy Barbosa vs outro município). Fora da faixa da unidade gera flag `b2_incompetencia`. |
| **B3** | Identificação do reclamante; idade < 18 anos gera flag `e_menor` (intimar MPT); detecta PJDP (União, Estado, Município, Autarquia, INSS, etc.) no polo passivo. |
| **B4** | Pedido de segredo de justiça + verificação de art. 189 do CPC. |
| **B5** | Validação de CNPJ/CPF das reclamadas; alerta para filial sem matriz. |
| **B6** | Pedido de tutela provisória / cautelar / liminar gera flag `b6_tutela`. |
| **B7** | Compara pedido de Juízo 100% Digital na PI com a flag `juizoDigital` na API. |
| **B8** | Verifica se os pedidos possuem valores liquidados em `R$` (art. 840 §1º CLT, desconsiderando apenas o valor da causa). Ausência gera flag `c_pedidos`. |
| **B9** | Pessoa física no polo passivo sem fundamentação explícita. |
| **B10** | Menção a outros números CNJ / litispendência / prevenção / coisa julgada (`litispendencia`). |
| **B11** | Quando há > 1 reclamada, checa pedido de responsabilidade subsidiária/solidária. |
| **B12** | Endereço do reclamante fora do estado/região ou pedido de audiência telepresencial/virtual. |
| **B13** | Rito declarado vs rito calculado (`valorCausa <= 40 SM` sem PJDP → Sumaríssimo `ATSum`; acima de 40 SM ou com PJDP → Ordinário `ATOrd`). |
| **B14** | Menção ao art. 611-B da CLT (gera lembrete obrigatório). |

### 3. Árvore de Decisão e Prioridade de Fluxos Pós-Triagem
O relatório consolidado (`[COMPETENCIA]`, `[Alertas]`, `[ITENS OK]`) é gravado como comentário GIGS. A seleção do fluxo principal segue esta **ordem estrita de prioridade**:

1. **Alertas impeditivos** (gravam apenas o relatório GIGS e **não** marcam audiência nem expedem citação):
   `b2_incompetencia` → `e_menor` → `c_pedidos` → `d_docs` → `b6_tutela`
2. **Classes especiais** (apenas relatório GIGS):
   `carta_precatoria` (CP) → `bucket_d` (HTE — Homologação de Transação Extrajudicial)
3. **Sub-buckets normais** (sem alertas impeditivos):
   - **`bucket_a` (Sem audiência designada):** Relatório GIGS → Marcar audiência (inclui verificação 100% digital) → Citação → Despacho automático (`seg/ter/sex`: `ato_v100` se 100% digital ou `ato_vpp` se presencial; `qua/qui`: `ato_100`).
   - **`bucket_b` (Com audiência + Juízo 100% Digital):** Relatório GIGS → Citação → Despacho automático (`seg/ter/sex`: `ato_v100`; `qua/qui`: `ato_100`).
   - **`bucket_c` (Com audiência, Presencial/Híbrida):** Relatório GIGS → Citação → se `seg/ter/sex`, elabora despacho `ato_vpp` (mantém concluso); se `qua/qui` **e** modo de citação = `todos_domicilio`, movimenta para `Aguardando Audiência`.

### 4. Regra de Citação Pós-Triagem (`def_citacao`)
Para cada parte do polo passivo, verifica habilitação no Domicílio Judicial Eletrônico (flag inline na parte ou `GET /pessoajuridicadomicilioeletronico/{idPessoa}`; PF com CPF de 11 dígitos é automaticamente `sem_domicilio`).
- **Escolha do modelo PEC Domicílio:** rito (`ATSum` → `sum`, demais → `ord`) × dia da semana da audiência (`0=seg, 1=ter, 4=sex` → variante `V`: `pec_ordv`/`pec_sumv`; `qua/qui` → padrão: `pec_ord`/`pec_sum`).
- **Decisão:**
  - `todos_domicilio` (`comDom > 0 && semDom === 0`): gera PEC Domicílio + grava comentário GIGS para assinatura.
  - `misto_domicilio_correio` (`comDom > 0 && semDom > 0`): gera PEC apenas para destinatários com domicílio (`destinatarios:somente_domicilio`) + grava comentário GIGS indicando citação por correio para os demais.
  - `todos_correio` (`comDom === 0`): não gera PEC Domicílio; grava comentário GIGS indicando citação por correio.

---

## C.3. Robô de Petições (Escaninho & Motor de Regras)

### 1. Arquitetura do Motor
- Lê petições do escaninho (`GET /escaninhos/peticoesjuntadas`) ou a última petição da timeline no `/detalhe`.
- Busca metadados sob demanda (apenas se alguma regra ativa exigir): `fase`, `tarefa`, `partes` (qtd de réus, réu tem advogado, terceiros, nomes de partes, lista de advogados), `timeline` (existência de documento, tipo do último ato judicial, texto dos últimos `N` atos judiciais — `1..5`).
- Normaliza todo texto (sem acentos, minúsculas, espaços colapsados). Suporta combinadores aninhados `E`/`OU`, operadores de texto (`contem`, `nao_contem`, `contem_todos`, `contem_qualquer`, `contem_proximo` / `nao_contem_proximo` com distância configurável em chars — padrão `120`, `regex`), operadores numéricos (`=`, `>=`, `<=`, `!=`) e extração do assinante pelo rodapé `"Documento assinado eletronicamente por <Nome>"`.

### 2. Categorias de Regras (5 Grupos — Primeiro Match Vence)
1. **Apagar (petições dispensáveis → atividade de descarte/apagar):**
   - Descrição contém `"parecer do assistente"`; tipo contém `"razoes finais"` ou `"carta convite"`; fase `"conhecimento"` + manifestação de réplica/razões finais/preposição/substabelecimento; réplica em Conhecimento; tarefa `"aguardando cumprimento de acordo"`; manifestação de carta de preposição/substabelecimento; substabelecimento com reserva; fase `"triagem inicial"`; contestação (tipo ou descrição) em Conhecimento.
2. **Perícias (exige `eh_perito == true`):**
   - `esclarecimentos` em `liquidacao` → despacho específico de esclarecimentos contábeis/liquidação.
   - `esclarecimentos` (outras fases) → despacho esclarecimentos de perito.
   - `apresentacao de laudo pericial` → despacho laudo.
   - `indicacao de data` → GIGS prazo audiência/perícia + despacho data de perícia.
   - Qualquer outra petição de perito → despacho laudo.
3. **Recurso:**
   - `agravo de instrumento` em `liquidacao`/`execucao` → despacho AI Liq/Exec; demais fases → AI Conhecimento.
   - `agravo de peticao` cruzando último ato judicial da timeline:
     - Último ato é `sentenca` e texto contém `"desconsideracao"` + (`"defiro"` ou `"indefiro"`) → despacho AGP IDPJ;
     - Último ato é `sentenca` (geral) → despacho AGP;
     - Último ato **não** é `sentenca` → despacho AGP Interlocutória.
4. **Diretos (tipo/descrição + partes/timeline):**
   - **Habilitação:** testa se assinante é advogado diverso (`pet_assinante_eh_adv == nao`) e se o texto pede `"excluir"`/`"exclusao"` → 3 rotas distintas (`Hab Div+Excl`, `Hab Adv Div`, `Hab Exclusao`); caso contrário, se há `"ata"` + `"audiencia"` na timeline → despacho interesse CEJUSC.
   - **Ratificação do acordo** → despacho homologação de acordo.
   - **Quesitos em Conhecimento** com indicação de assistente técnico no texto e sem `"venham a ser nomeados futuramente"` nos 2 últimos despachos → despacho Assistente.
   - **COAF** / **SIMBA** → despachos padronizados de indeferimento/tratamento.
   - **Teimosinha / SISBAJUD** → GIGS + despacho Teimosinha.
   - **Recurso Adesivo** → despacho Recurso Adesivo.
   - **Cálculos:** se o último despacho contém `"para apresentar calculos de liquidacao"`, bifurca conforme réu tem advogado (`Contestar Calc`) vs réu revel (`Revel Calc`); senão → `Resp Calc`.
   - **Impugnação em Liquidação:** `qtd_reus == 1` + `reu_tem_adv == sim` + sem perito nos terceiros/partes → despacho Concordar.
   - **CAGED** → GIGS PEC + despacho Prevjud.
   - **Concordância em Liquidação** → GIGS Homologação.
   - **Comprovante / Depósito / Pagamento / Guia** (regex na descrição) → GIGS Liberação/Conferência.
5. **Padrão Análise (busca no texto integral da petição):**
   - `ccs` E `censec` E `infojud` → GIGS Cumprir + despacho Convênio Triplo.
   - `censec` E NÃO `ccs` → GIGS CENSEC + despacho Def CENSEC.
   - `ccs` → GIGS CCS + despacho Def CCS.
   - `plataformas digitais` OU `uber` OU `ifood` → despacho Plataformas/Uber.
   - `crcjud` / `crc-jud` / `crc jud` → GIGS SERP + despacho Def SERP.
   - `discordancia aos esclarecimentos` → GIGS Apagar.
   - `assistente tecnico` no texto → despacho Assistente.
   - `comprovante de pagamento` em `execucao` → GIGS Liberação/Conferência.

---

## C.4. Domicílio Eletrônico (Rotina DOM)

1. **Seleção do lote:** processos na fase `Conhecimento` que contenham ao menos um dos chips DOM configurados (padrão: IDs `274`, `275`, `302` — Ciência Automática, Prazo de Ciência Expirado, Prazo de Resposta Excedido).
2. **Definição de Bucket:**
   - `bucket1`: sem audiência designada **ou** já existe `"Ata de Audiência"` na timeline.
   - `bucket2`: com audiência designada e sem Ata.
3. **Filtragem de Alvos (Polo Passivo):**
   - Classifica partes do `PASSIVO` separando **PJDP** (`parte.procuradoria` preenchido) e partes **com advogado** (`representantes` não vazio).
   - Seleciona expedientes com `meioExpedienteEnum === 'DOMICILIO_ELETRONICO'` e (`cienciaViaSistema === true` ou `dataCiencia == null`).
   - Descarta expedientes cuja parte seja PJDP ou já possua advogado.
   - Havendo mais de um expediente por empresa, escolhe o melhor por pontuação: `Notificação (300) > Citação (200) > Outros (100) > Intimação (50)`, desempate por presença de `idUnicoDocumento (+50)` e maior `id` do expediente.
4. **Detecção de Lembrete Prévio:** varre os post-its (`/postits/`) procurando marcadores de título (`domelet`, `not. id`, `dom elet`, `domiceletr`, `dom eletronico`) ou conteúdo (`renovei via correios`, `renovado por correio`).
5. **Matriz de 4 Fluxos:**
   - **`d0_ata` (tem Ata na timeline):** padrão `ignorar` (ou remove os 4 chips DOM — incluindo *Erro na Transmissão* — se `acaoAta = 'remover_chips'`).
   - **`d1_sem_alvo` (nenhum alvo elegível):** não faz nada (registra se todos tinham advogado ou eram PJDP).
   - **`d2_lembrete` (alvo existe, mas lembrete `DomElet` já existe):** remove os 3 chips DOM + grava comentário GIGS (`"DOM"` ou `"DOM com PJDP detectado"`). **Não** cria novo lembrete nem PEC.
   - **`d3_citar` (alvo existe e não há lembrete):**
     1. Remove os 3 chips DOM;
     2. Grava comentário GIGS (`"DOM"` ou `"DOM com PJDP detectado"`);
     3. Cria post-it título `"DomElet"` com texto `"Citação - renovei via correios: <Empresa> - <idUnicoDocumento>, ..."` (truncado em 200 chars);
     4. Expede PEC AR (via Correios) escolhendo modelo por rito (`ATSum` → sumaríssimo; demais → ordinário) × dia da audiência (`seg/ter/sex` → variante `V`: `pec_arordv`/`pec_arsumv`; `qua/qui` ou indefinido → padrão: `pec_arord`/`pec_arsum`).

---

## C.5. Saldo / Parcela SISCONDJ e Conferência de Alvarás

### 1. Extração de Saldo e Parcelas no SISCONDJ
1. **Busca inicial:** envia `POST /portaltrtsp/pages/movimentacao/conta/buscar` apenas com `numeroProcesso` (demais campos vazios). Se o HTML retornado não contiver `#form_movimentacao_conta` nem `#table_contas`, sinaliza `SESSAO_EXPIRADA`.
2. **Descoberta do Valor Disponível por Conta (3 níveis):**
   - **Nível 1 (HTML):** se a célula `td[id^="td_saldo_corrigido_conta_"]` já vier com valor numérico > 0 (sem `<img>`), usa diretamente sem chamada extra.
   - **Nível 2 (API da conta — padrão quando há ícone `<img>` "Atualizar"):** chama `GET .../obterSaldo/{idConta}` (1 request por conta). Se `codigoRetorno === "0"`, usa `valorSaldoCorrigido` / `valorSaldoCorrigidoFormatado`.
   - **Nível 3 (fallback):** somente se o Nível 2 falhar, recorre à soma das parcelas.
   - **Regra crítica:** nunca usar `td_saldo_conta_*` (é o total depositado histórico, não o saldo disponível).
3. **Discriminação de Depósitos (Parcelas):**
   - Executada **apenas** para contas com saldo disponível `> 0`.
   - Data (`tds[2]`) e depositante (`tds[3]`) são lidos do HTML de `tr[id^="linhaParcela_{idConta}_{idParcela}"]`; o valor disponível da parcela vem da API paginada `GET .../obterSaldo/{idConta}/parcelas/{pagina}/3` (até `{emptyList: true}`, limite 60 páginas) ou, na página do portal, de `td[id^="td_saldo_parcela_saldo_"]`.
   - Filtra apenas parcelas com valor disponível `> 0`.
4. **Saída:** gera bloco HTML estilizado (padrão CKEditor do PJe) com data da conferência, número de cada conta com saldo, total disponível e lista de depósitos (`• DD/MM/AAAA - Depositante - R$ X,XX`) e copia para o clipboard.

### 2. Conferência de Pagamentos / Alvarás na Timeline
- Cruza o beneficiário extraído do PDF/HTML do alvará com partes (`/partes`) e peritos (`/peritos`) do processo:
  - **Contam como pagamento/registro esperado:** Autor, Advogado do Autor, Perito e Órgãos Públicos (`INSS`, `União`, `DARF`, `GPS`, `Fazenda Nacional`, `Receita Federal`).
  - **NÃO contam como pagamento judicial:** Alvará de saque de **FGTS** ou **Seguro-Desemprego**; devolução/levantamento em favor da **Reclamada** ou seu advogado; terceiros não listados no polo ativo.
- Compara a contagem de alvarás que exigem registro contra os movimentos de pagamento na timeline para sinalizar pendência.

---

## C.6. INFOJUD / Decjuiz (Pesquisa de Endereços, Deduplicação e Certidão)

1. **Consulta HTTP Silenciosa (e-CAC / Decjuiz):**
   - **PF (CPF 11 dígitos):** `GET detalheNICPF.asp?NI={cpf}` → retorna `tipoOrigem = "CPF_DIRETO"`.
   - **PJ (CNPJ 14 dígitos):** `GET detalheNICNPJ.asp?NI={cnpj}`. Se o HTML retornar `CPF do Responsável` (11 dígitos), encadeia automaticamente `GET detalheNICPF.asp?NI={cpfResp}`, mescla os dados da empresa com os do sócio (`tipoOrigem = "CNPJ_NORMAL"`) e acrescenta `"N/P <Nome do Sócio>"` ao complemento ao cadastrar o endereço.
   - **Parsing e Encoding:** decodifica em `ISO-8859-1` (ou UTF-8 se explicitado no `Content-Type`), extrai pares `(label, valor)` de células `td.azulEsquerdaNeg` + próximo `td` e completa zero à esquerda em CEPs de 7 dígitos.
   - **Detecção de sessão inativa:** HTTP `401`/`403`/`>=500`, redirect para `acesso.gov.br`/login ou HTML sem `azulEsquerdaNeg` contendo termos de login/certificado → retorna `ativo: false` e o fluxo cai em fallback transparente (sem bloquear a expedição).
2. **Deduplicação Inteligente (`API == INFOJUD`):**
   - Normaliza logradouro (remove prefixos `RUA`, `AV`, `AL`, `PCA`, `ESTR`, `ROD`, etc.), número (`S/N`/`0` → vazio) e números presentes no complemento.
   - Considera o endereço INFOJUD **igual** ao da API do PJe quando:
     - CEPs (8 dígitos) não divergem, números não divergem, números do complemento (se ambos existirem) coincidem, **e**
     - Similaridade de logradouro (`SequenceMatcher`) `>= 0.68` (ou um contido no outro) com CEP igual, **ou** similaridade `>= 0.85`.
3. **Regras de Geração de Minutas PEC (ex.: `pec_idpj`):**
   - Se `API == INFOJUD`: gera **1 única minuta** com o endereço da API.
   - Se `API != INFOJUD`: verifica `GET /pessoas/{idPessoa}/enderecos` se o endereço INFOJUD já está cadastrado; se não, consulta `GET /cep/{cep}` e cadastra via `POST /pessoas/{idPessoa}/enderecos` (fallback `POST /enderecos`); gera **2 minutas** (`[end_api, end_infojud]`).
4. **Certidão Automática via API (`minuta/A`):**
   - Ao final, junta certidão HTML com título `"Infojud - <Nome Parte 1>, <Nome Parte 2>"`.
   - **Regra do título vs corpo:** somente as **partes efetivamente pesquisadas do processo** entram na descrição/título da certidão; sócios descobertos automaticamente a partir de CNPJ aparecem indentados no corpo da certidão logo abaixo da empresa (`<Nome> (sócio desta empresa) - CPF ...`), mas **não** entram no título.
