import { normalizarTexto } from '@/core/http/pje-client';
import {
  calcularDiasDesdeDocumento,
  chaveQuorumPartes,
  textoEhDespachoIndicacaoMeios,
  type QuorumPublicoAlvo,
  type ResultadoQuorumPartes,
  type TimelineDocQuorumInput,
} from './contexto-processual';

/**
 * Motor puro de análise de petições ("O texto contém" + E/OU/Não contém/Próximo de/Regex)
 * + Filtros de Partes, Timeline e Contexto Processual parametrizável + metadados de grupos e campos.
 * Portado de `Script/pjeactions/robo_peticao_regras.js` para TypeScript strict (100% puro, sem acesso a DOM).
 */

export type OperadorTexto =
  | 'contem'
  | 'nao_contem'
  | 'contem_qualquer'
  | 'nao_contem_qualquer'
  | 'contem_todos'
  | 'contem_proximo'
  | 'nao_contem_proximo'
  | 'regex';

export type OperadorNumerico = 'eq' | 'gte' | 'lte' | 'neq';

export type OperadorCondicao = OperadorTexto | OperadorNumerico;

export type CampoAlvoPeticao =
  | 'texto'
  | 'texto_pedidos'
  | 'tipo'
  | 'descricao'
  | 'eh_perito'
  | 'polo'
  | 'fase'
  | 'classe_judicial'
  | 'tarefa'
  | 'partes_qtd_reus'
  | 'partes_reu_tem_adv'
  | 'partes_todos_reus_tem_adv'
  | 'partes_terceiro_termo'
  | 'partes_nome_termo'
  | 'pet_assinante_eh_adv'
  | 'pet_tem_anexo'
  | 'tl_existe_doc'
  | 'tl_ultimo_ato_tipo'
  | 'tl_ultimo_ato_texto'
  | 'tl_ultimo_sisbajud_dias'
  | 'tl_doc_dias'
  | 'tl_movimento'
  | 'tl_todas_reclamadas_manifestaram'
  | 'tl_contrarrazoes_pronta_remessa'
  | 'tl_quorum_partes'
  | 'tl_despacho_indicacao_meios'
  | 'audiencia_designada_tipo'
  | 'audiencia_designada_dias'
  | 'pericia_situacao'
  | 'acordo_pendente'
  | 'gigs_aberto';

export type CombinadorLogico = 'E' | 'OU' | 'AND' | 'OR' | 'ALL' | 'ANY';

export type GrupoPeticaoId = 'apagar' | 'pericias' | 'recurso' | 'diretos' | 'analise';

export interface CondicaoSimples {
  campo?: CampoAlvoPeticao;
  op?: OperadorCondicao;
  valor?: string | number;
  valor2?: string;
  distancia?: number;
  atoTipo?: string;
  atoQtd?: number;
  /** Limite opcional dos primeiros N caracteres de cada ato em `tl_ultimo_ato_texto` (ex.: 2000 para cabeçalho). */
  atoTrechoChars?: number;
  /** Parâmetros do motor unificado de quórum (`tl_quorum_partes`). */
  marcoTipo?: string;
  marcoTermos?: string;
  marcoQtd?: number;
  quorumPublico?: QuorumPublicoAlvo;
  quorumFiltro?: string;
}

export interface BlocoAnalise {
  combinador?: CombinadorLogico;
  condicoes: CondicaoAnalise[];
}

export type CondicaoAnalise = CondicaoSimples | BlocoAnalise;

export interface PartesContextoPeticao {
  reus?: readonly unknown[];
  reuTemAdvogado?: boolean;
  todosReusTemAdvogado?: boolean;
  textoTerceiros?: string;
  textoTodasPartes?: string;
  advogados?: readonly string[];
}

export interface TimelineDocPeticao extends TimelineDocQuorumInput {
  tipo?: string | null;
  tipoDocumento?: string | null;
  titulo?: string | null;
  descricao?: string | null;
  tipoPolo?: string | null;
  polo?: string | null;
}

export interface ContextoPeticao {
  texto?: string;
  textoConteudo?: string;
  tipo?: string;
  descricao?: string;
  titulo?: string;
  ehPerito?: boolean;
  polo?: string;
  tipoPolo?: string;
  fase?: string;
  classeJudicial?: string;
  tarefa?: string;
  assinante?: string;
  /** True quando a petição possui ao menos 1 anexo vinculado na timeline. */
  temAnexo?: boolean;
  partes?: PartesContextoPeticao;
  timelineDocs?: readonly TimelineDocPeticao[];
  /** Textos de movimentos da timeline (ex.: `Julgado(s) improcedente(s)`, `IDPJ procedente`). */
  movimentos?: readonly string[];
  ultimoAtoJudicial?: { tipo?: string | null } | null;
  textosAtosJudiciais?: Record<string, readonly string[]>;
  /** Tipo(s) da(s) audiência(s) designada(s) do processo (ex.: Ordinário, Sumaríssimo, Instrução, Julgamento, Encerramento). */
  audienciaDesignadaTipo?: string;
  /** Maior distância em dias corridos até audiência designada futura (excl. julgamento/encerramento); null se não houver. */
  audienciaDesignadaDias?: number | null;
  /** Dias corridos desde o último documento oficial SISBAJUD/Teimosinha na timeline (null se nunca houve). */
  ultimoSisbajudDias?: number | null;
  /** True quando todas as reclamadas com advogado ou PJDP já protocolaram manifestação/impugnação após o último despacho. */
  todasReclamadasManifestaram?: boolean;
  /** True quando há sentença + decisão de admissibilidade de RO (rcte/rcda/ambas) e todas as partes obrigadas (com adv + PJDP) já apresentaram contrarrazões. */
  contrarrazoesProntaRemessa?: boolean;
  /** Resultados pré-computados do motor unificado de quórum (`tl_quorum_partes`), indexados por `chaveQuorumPartes`. */
  quorumResultados?: Readonly<Record<string, ResultadoQuorumPartes>>;
  /** True quando algum despacho/decisão recente determinou indicação (ou reiteração) de meios na execução. */
  despachoIndicacaoMeios?: boolean;
  /** Situação textual consolidada das perícias ativas do processo. */
  periciaSituacao?: string;
  /** True quando existe acordo cadastrado com obrigações ainda pendentes de cumprimento. */
  acordoPendente?: boolean;
  /** Observações/descrições de atividades e comentários GIGS atualmente em aberto no processo. */
  gigsAbertos?: readonly string[];
}

export type TipoAcaoSemantica =
  | 'despacho'
  | 'autogigs'
  | 'anexar'
  | 'comunicacao'
  | 'movimento'
  | 'ferramentas';

export interface AcaoRegraPeticao {
  origem: 'actions' | 'modulo';
  id: string;
  nome: string;
  /** Tipo operacional da ação (despacho, autogigs, etc.) — independente da aba/categoria na UI. */
  tipoAcao?: TipoAcaoSemantica;
  /** Código/trecho do modelo do PJe (ex.: 'xp112', 'aos esclarecimentos') para identificação direta imune a renomeação ou mudança de aba. */
  modelo?: string;
}

export interface GrupoPeticaoMeta {
  id: GrupoPeticaoId;
  nome: string;
  icone: string;
  descricao: string;
}

export interface RegraPeticao {
  id: string;
  grupo: GrupoPeticaoId;
  nome: string;
  /** Explicação clara e sucinta do que a regra identifica e executa. */
  tooltip?: string;
  analise: BlocoAnalise;
  acoes: AcaoRegraPeticao[];
}

export interface ResultadoAvaliacaoPeticao {
  casou: boolean;
  regra: RegraPeticao | null;
  acoes: AcaoRegraPeticao[];
}

export interface QuorumConsultaMeta {
  chave: string;
  marcoTipo: string;
  marcoTermos: string;
  marcoQtd: number;
  quorumPublico: QuorumPublicoAlvo;
  quorumFiltro: string;
}

export interface MetaNecessariaAnalise {
  fase: boolean;
  classeJudicial?: boolean;
  tarefa: boolean;
  partes: boolean;
  timeline: boolean;
  movimentos?: boolean;
  audiencias?: boolean;
  pericias?: boolean;
  acordo?: boolean;
  gigs?: boolean;
  contrarrazoesRo?: boolean;
  quorumConsultas?: QuorumConsultaMeta[];
  atosJudiciais: Record<string, number>;
}

export interface OpcoesCatalogoPeticao {
  /** Nome do botão AutoGigs usado em regras de comprovante/liberação (default: 'Liberacao'). */
  acaoLiberacao?: string;
  /** Nome do botão de despacho usado em esclarecimentos de perito em liquidação (default: 'Escl Perito Liq'). */
  acaoEsclLiquidacao?: string;
  /** Termo opcional de nome a excluir na regra de impugnação em liquidação. */
  nomeExcluidoImpugnacao?: string;
}

export interface OperadorTextoMeta {
  value: OperadorTexto;
  label: string;
  precisaSegundo: boolean;
  placeholder: string;
  tooltip: string;
}

export interface OperadorNumericoMeta {
  value: OperadorNumerico;
  label: string;
}

export interface CampoAlvoMeta {
  value: CampoAlvoPeticao;
  grupo: string;
  label: string;
  tipoUi: 'texto' | 'booleano' | 'numero' | 'ato_timeline' | 'doc_dias' | 'quorum_partes';
  defaultOp: OperadorCondicao;
  defaultValor: string;
  defaultValor2?: string;
  defaultAtoTipo?: string;
  defaultAtoQtd?: number;
  defaultMarcoTipo?: string;
  defaultMarcoTermos?: string;
  defaultQuorumPublico?: QuorumPublicoAlvo;
  tooltip: string;
}

export function normPeticao(valor: unknown): string {
  return normalizarTexto(valor).replace(/\s+/g, ' ');
}

export const norm = normPeticao;

export function normalizarPoloPeticao(valor: unknown): string {
  const n = normPeticao(valor);
  if (!n) return '';
  if (n === 'a' || n === 'autor' || n === 'reclamante' || n === 'exequente') return 'ativo';
  if (
    n === 'p' ||
    n === 'reu' ||
    n === 'reclamada' ||
    n === 'reclamado' ||
    n === 'executado' ||
    n === 'executada'
  ) {
    return 'passivo';
  }
  if (n === 't') return 'terceiro';
  return n;
}

export function extrairPoloPeticao(ctx: ContextoPeticao | null | undefined): string {
  if (!ctx) return '';
  const direto = normalizarPoloPeticao(ctx.polo ?? ctx.tipoPolo);
  if (direto) return direto;
  if (!Array.isArray(ctx.timelineDocs) || !ctx.timelineDocs.length) return '';

  const tipoAlvo = normPeticao(ctx.tipo);
  if (tipoAlvo) {
    const docCasado = ctx.timelineDocs.find((d) => {
      const p = normalizarPoloPeticao(d.tipoPolo ?? d.polo);
      if (!p) return false;
      const rotulo = normPeticao(`${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`);
      return rotulo.includes(tipoAlvo);
    });
    if (docCasado) return normalizarPoloPeticao(docCasado.tipoPolo ?? docCasado.polo);
  }

  for (const doc of ctx.timelineDocs) {
    const p = normalizarPoloPeticao(doc.tipoPolo ?? doc.polo);
    if (p) return p;
  }
  return '';
}

function splitTermos(val: string | readonly string[] | undefined): string[] {
  if (Array.isArray(val)) return val.map(normPeticao).filter(Boolean);
  return String(val ?? '')
    .split(/[;|&,]/)
    .map(normPeticao)
    .filter(Boolean);
}

function indicesDe(alvo: string, termo: string): number[] {
  const res: number[] = [];
  if (!alvo || !termo) return res;
  let pos = 0;
  while (pos <= alvo.length) {
    const idx = alvo.indexOf(termo, pos);
    if (idx === -1) break;
    res.push(idx);
    pos = idx + Math.max(1, termo.length);
  }
  return res;
}

// ── Operadores puros de texto ────────────────────────────────────────────────

export function oTextoContem(texto: unknown, termo: unknown): boolean {
  const t = normPeticao(termo);
  if (!t) return true;
  return normPeticao(texto).includes(t);
}

export function oTextoNaoContem(texto: unknown, termo: unknown): boolean {
  const t = normPeticao(termo);
  if (!t) return true;
  return !normPeticao(texto).includes(t);
}

export function oTextoContemTodos(texto: unknown, termos: string | readonly string[] | undefined): boolean {
  const lista = splitTermos(termos);
  if (!lista.length) return true;
  const alvo = normPeticao(texto);
  return lista.every((t) => alvo.includes(t));
}

export function oTextoContemQualquer(texto: unknown, termos: string | readonly string[] | undefined): boolean {
  const lista = splitTermos(termos);
  if (!lista.length) return true;
  const alvo = normPeticao(texto);
  return lista.some((t) => alvo.includes(t));
}

export function oTextoContemProximoDe(
  texto: unknown,
  termoA: unknown,
  termoB: unknown,
  maxDistancia = 120,
): boolean {
  const termosA = splitTermos(Array.isArray(termoA) ? termoA : String(termoA ?? ''));
  const termosB = splitTermos(Array.isArray(termoB) ? termoB : String(termoB ?? ''));
  if (!termosA.length || !termosB.length) return false;
  const alvo = normPeticao(texto);
  const lim = Number.isFinite(Number(maxDistancia)) && Number(maxDistancia) > 0 ? Number(maxDistancia) : 120;

  const todasOcorrenciasA: Array<{ inicio: number; fim: number }> = [];
  for (const a of termosA) {
    for (const ia of indicesDe(alvo, a)) {
      todasOcorrenciasA.push({ inicio: ia, fim: ia + a.length });
    }
  }
  if (!todasOcorrenciasA.length) return false;

  for (const b of termosB) {
    for (const ib of indicesDe(alvo, b)) {
      const fimB = ib + b.length;
      for (const occA of todasOcorrenciasA) {
        const dist = occA.inicio <= ib ? Math.max(0, ib - occA.fim) : Math.max(0, occA.inicio - fimB);
        if (dist <= lim) return true;
      }
    }
  }
  return false;
}

export function oTextoNaoContemProximoDe(
  texto: unknown,
  termoA: unknown,
  termoB: unknown,
  maxDistancia = 120,
): boolean {
  return !oTextoContemProximoDe(texto, termoA, termoB, maxDistancia);
}

export function oTextoCasaRegex(texto: unknown, padrao: unknown): boolean {
  const p = String(padrao ?? '').trim();
  if (!p) return true;
  try {
    const re = new RegExp(p, 'i');
    return re.test(normPeticao(texto));
  } catch {
    return false;
  }
}

export function compararNumero(valor: number, op: OperadorNumerico, alvo: number): boolean {
  if (!Number.isFinite(alvo)) return true;
  switch (op) {
    case 'gte':
      return valor >= alvo;
    case 'lte':
      return valor <= alvo;
    case 'neq':
      return valor !== alvo;
    case 'eq':
    default:
      return valor === alvo;
  }
}

export function extrairNomeAssinante(texto: unknown): string {
  const bruto = String(texto ?? '');
  const linhas = bruto.split(/\r?\n/);
  for (let i = linhas.length - 1; i >= 0; i--) {
    const linha = (linhas[i] ?? '').trim();
    const m = linha.match(
      /Documento assinado eletronicamente por\s+([^,;\n]+?)(?=\s*[,;]|\s+em\s+\d|[.!?]*$)/i,
    );
    if (m?.[1]) {
      return m[1].trim().replace(/[.,;:!?]+$/, '');
    }
  }
  const mInline = bruto.match(/Documento assinado eletronicamente por\s+([^,.;\n]{3,80})/i);
  return mInline?.[1] ? mInline[1].trim() : '';
}

export const OPERADORES_TEXTO: readonly OperadorTextoMeta[] = [
  {
    value: 'contem',
    label: 'O texto contém',
    precisaSegundo: false,
    placeholder: 'Termo (ex.: censec)',
    tooltip: 'Verdadeiro se o texto contiver o termo informado (ignora acentos e maiúsculas).',
  },
  {
    value: 'nao_contem',
    label: 'Não contém',
    precisaSegundo: false,
    placeholder: 'Termo ausente (ex.: ccs)',
    tooltip: 'Verdadeiro se o termo NÃO aparecer no texto.',
  },
  {
    value: 'contem_qualquer',
    label: 'Contém qualquer um (OU)',
    precisaSegundo: false,
    placeholder: 'Termos separados por ; (ex.: uber; ifood; plataformas digitais)',
    tooltip: 'Verdadeiro se PELO MENOS UM dos termos separados por ; aparecer.',
  },
  {
    value: 'nao_contem_qualquer',
    label: 'Não contém qualquer um (OU)',
    precisaSegundo: false,
    placeholder: 'Termos separados por ; (ex.: acordo; suspens; cancel)',
    tooltip: 'Verdadeiro se NENHUM dos termos separados por ; aparecer.',
  },
  {
    value: 'contem_todos',
    label: 'Contém todos (E)',
    precisaSegundo: false,
    placeholder: 'Termos separados por ; (ex.: ccs; censec; infojud)',
    tooltip: 'Verdadeiro se TODOS os termos separados por ; aparecerem.',
  },
  {
    value: 'contem_proximo',
    label: 'Contém próximo de',
    precisaSegundo: true,
    placeholder: '1º termo (ex.: comprovante)',
    tooltip: 'Verdadeiro se o 1º termo aparecer a até N caracteres do 2º termo.',
  },
  {
    value: 'nao_contem_proximo',
    label: 'Não contém próximo de',
    precisaSegundo: true,
    placeholder: '1º termo (ex.: acordo)',
    tooltip: 'Verdadeiro se o 1º termo NÃO aparecer próximo do 2º termo.',
  },
  {
    value: 'regex',
    label: 'Expressão regular (Regex)',
    precisaSegundo: false,
    placeholder: 'Regex (ex.: comprovante|deposito|pagamento|guia)',
    tooltip: 'Avalia uma expressão regular (case-insensitive, texto sem acentos).',
  },
];

export const OPERADORES_NUM: readonly OperadorNumericoMeta[] = [
  { value: 'eq', label: 'igual a (=)' },
  { value: 'gte', label: 'maior ou igual (>=)' },
  { value: 'lte', label: 'menor ou igual (<=)' },
  { value: 'neq', label: 'diferente de (!=)' },
];

const RE_SECAO_PEDIDOS_TITULO = /\b(?:dos\s+pedidos|do\s+pedido|dos\s+requerimentos|do\s+requerimento)\b/g;
const RE_SECAO_PEDIDOS_FECHO =
  /\b(?:diante\s+do\s+exposto|ante\s+o\s+exposto|pelo\s+exposto|isto\s+posto|face\s+ao\s+exposto|por\s+todo\s+o\s+exposto)\b/g;

/**
 * Isola o bloco de pedidos da petição (prioriza cabeçalho explícito DOS PEDIDOS;
 * se não houver, usa o último marcador de fecho; caso contrário devolve o texto completo).
 */
export function extrairBlocoPedidos(texto: unknown): string {
  const norm = normPeticao(texto);
  if (!norm) return '';
  for (const reBase of [RE_SECAO_PEDIDOS_TITULO, RE_SECAO_PEDIDOS_FECHO]) {
    const matches = Array.from(norm.matchAll(new RegExp(reBase.source, 'g')));
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const idx = matches[i]?.index;
      if (typeof idx !== 'number') continue;
      const trecho = norm.slice(idx).trim();
      if (trecho.length >= 40) return trecho;
    }
  }
  return norm;
}

export const CAMPOS_ALVO: readonly CampoAlvoMeta[] = [
  {
    value: 'texto',
    grupo: 'Petição & Processo',
    label: '📄 Texto da petição',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Analisa o conteúdo completo (PDF/HTML) da última petição usando operadores de texto e combinações.',
  },
  {
    value: 'texto_pedidos',
    grupo: 'Petição & Processo',
    label: '📌 Seção de pedidos (ou texto completo)',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Isola a seção DOS PEDIDOS / DIANTE DO EXPOSTO para evitar falsos positivos no histórico; se não houver seção separada, usa o texto completo.',
  },
  {
    value: 'tipo',
    grupo: 'Petição & Processo',
    label: '🏷️ Tipo da petição',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Verifica o tipo da última petição juntada na timeline (ex.: Agravo de Instrumento, Contestação, Habilitação).',
  },
  {
    value: 'descricao',
    grupo: 'Petição & Processo',
    label: '📝 Descrição / Título da petição',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Verifica o título/descrição da última petição na timeline (ex.: parecer do assistente, ratificação do acordo).',
  },
  {
    value: 'eh_perito',
    grupo: 'Petição & Processo',
    label: '🔬 Signatário é perito',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se a última petição foi protocolada/assinada por perito do juízo (sim ou não).',
  },
  {
    value: 'polo',
    grupo: 'Petição & Processo',
    label: '⚖️ Polo da petição (ativo/passivo)',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Verifica o polo da parte que protocolou a petição na timeline (ativo, passivo ou terceiro).',
  },
  {
    value: 'fase',
    grupo: 'Petição & Processo',
    label: '⚖️ Fase do processo',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Consulta a fase processual via API do PJe (ex.: Conhecimento, Liquidação, Execução, Triagem Inicial).',
  },
  {
    value: 'classe_judicial',
    grupo: 'Petição & Processo',
    label: '🏛️ Classe judicial (ex.: ATOrd, ATSum, HTE)',
    tipoUi: 'texto',
    defaultOp: 'contem_qualquer',
    defaultValor: 'hte; transacao extrajudicial',
    tooltip: 'Verifica a sigla ou descrição da classe judicial do processo via API (ex.: ATOrd, ATSum, HTE — Homologação de Transação Extrajudicial).',
  },
  {
    value: 'tarefa',
    grupo: 'Petição & Processo',
    label: '📌 Tarefa atual do processo',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: '',
    tooltip: 'Consulta a tarefa atual do processo no PJe (ex.: Aguardando cumprimento de acordo, Análise).',
  },
  {
    value: 'partes_qtd_reus',
    grupo: 'Partes (Módulo Petição)',
    label: '👥 Qtd. de réus (polo passivo)',
    tipoUi: 'numero',
    defaultOp: 'eq',
    defaultValor: '1',
    tooltip: 'Conta quantos réus existem no polo passivo via API de partes do processo.',
  },
  {
    value: 'partes_reu_tem_adv',
    grupo: 'Partes (Módulo Petição)',
    label: '👔 Réu/Reclamada tem advogado',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se há advogado constituído no polo passivo (reclamada).',
  },
  {
    value: 'partes_todos_reus_tem_adv',
    grupo: 'Partes (Módulo Petição)',
    label: '👥 Todos os réus têm advogado?',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se TODAS as partes do polo passivo possuem advogado constituído ou procuradoria.',
  },
  {
    value: 'partes_terceiro_termo',
    grupo: 'Partes (Módulo Petição)',
    label: '🧑‍⚖️ Terceiros (nome/papel)',
    tipoUi: 'texto',
    defaultOp: 'nao_contem',
    defaultValor: 'perito',
    tooltip: 'Verifica os nomes e papéis de todos os terceiros cadastrados nas partes do processo.',
  },
  {
    value: 'partes_nome_termo',
    grupo: 'Partes (Módulo Petição)',
    label: '🪪 Qualquer parte (autor/réu/terceiro)',
    tipoUi: 'texto',
    defaultOp: 'nao_contem',
    defaultValor: '',
    tooltip: 'Verifica os nomes de todas as partes do processo (autores, réus e terceiros).',
  },
  {
    value: 'pet_assinante_eh_adv',
    grupo: 'Partes (Módulo Petição)',
    label: '✍️ Assinante é advogado do processo',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'nao',
    tooltip: 'Extrai o assinante do rodapé da última petição e compara com os advogados cadastrados nas partes.',
  },
  {
    value: 'pet_tem_anexo',
    grupo: 'Petição & Processo',
    label: '📎 Petição possui anexo(s)',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se a petição possui ao menos 1 documento anexo vinculado na timeline.',
  },
  {
    value: 'tl_existe_doc',
    grupo: 'Timeline (Módulo Petição)',
    label: '🗂️ Timeline contém documento (tipo/título)',
    tipoUi: 'texto',
    defaultOp: 'contem_todos',
    defaultValor: 'ata; audiencia',
    tooltip: 'Varre todos os documentos da timeline verificando se algum tipo/título casa com os termos informados.',
  },
  {
    value: 'tl_ultimo_ato_tipo',
    grupo: 'Timeline (Módulo Petição)',
    label: '⚖️ Último ato judicial (tipo)',
    tipoUi: 'texto',
    defaultOp: 'contem',
    defaultValor: 'sentenca',
    tooltip: 'Localiza na timeline o ato judicial mais recente (Sentença, Decisão ou Despacho) e verifica seu tipo.',
  },
  {
    value: 'tl_ultimo_ato_texto',
    grupo: 'Timeline (Módulo Petição)',
    label: '📜 Texto dos últimos atos judiciais',
    tipoUi: 'ato_timeline',
    defaultOp: 'contem',
    defaultValor: 'para apresentar calculos de liquidacao',
    defaultAtoTipo: 'despacho',
    defaultAtoQtd: 1,
    tooltip: 'Lê o conteúdo dos últimos N atos judiciais da timeline (opcionalmente limitado aos primeiros N chars) e aplica operadores de texto.',
  },
  {
    value: 'tl_ultimo_sisbajud_dias',
    grupo: 'Timeline (Módulo Petição)',
    label: '🏦 Dias desde último SISBAJUD oficial',
    tipoUi: 'numero',
    defaultOp: 'lte',
    defaultValor: '59',
    tooltip: 'Dias corridos desde o último documento oficial SISBAJUD/Teimosinha na timeline (ignora petições das partes). Para <= N, ausência retorna falso; para >= N, ausência retorna verdadeiro.',
  },
  {
    value: 'tl_doc_dias',
    grupo: 'Timeline (Módulo Petição)',
    label: '🗓️ Dias desde documento na timeline (genérico)',
    tipoUi: 'doc_dias',
    defaultOp: 'lte',
    defaultValor: 'sisbajud; teimosinha',
    defaultValor2: '180',
    tooltip: 'Calcula dias corridos desde o documento mais recente na timeline contendo qualquer termo informado (separado por ;). Generaliza o prazo para qualquer convênio ou documento.',
  },
  {
    value: 'tl_movimento',
    grupo: 'Timeline (Módulo Petição)',
    label: '🧾 Movimentos da timeline contêm',
    tipoUi: 'texto',
    defaultOp: 'contem_qualquer',
    defaultValor: 'julgado(s) improcedente(s); improcedente',
    tooltip: 'Consulta os movimentos processuais da timeline via API (ex.: Julgado(s) improcedente(s), IDPJ procedente).',
  },
  {
    value: 'tl_despacho_indicacao_meios',
    grupo: 'Timeline (Módulo Petição)',
    label: '🧭 Despacho anterior pediu indicação de meios?',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    defaultAtoTipo: 'despacho',
    defaultAtoQtd: 2,
    tooltip: 'Verifica se algum dos últimos despachos/decisões determinou indicação (ou reiteração) de meios eficazes para prosseguimento da execução.',
  },
  {
    value: 'tl_quorum_partes',
    grupo: 'Quórum de Partes (Motor Unificado)',
    label: '✅ Quórum de partes habilitadas após marco',
    tipoUi: 'quorum_partes',
    defaultOp: 'contem',
    defaultValor: 'completo',
    defaultMarcoTipo: 'despacho',
    defaultMarcoTermos: 'ciencia do laudo; contestar calculos',
    defaultQuorumPublico: 'todas_habilitadas',
    tooltip: 'Verifica se todas as partes obrigadas (com advogado, procuradoria ou PJDP — inclusive em petição conjunta) já se manifestaram após um despacho/decisão-marco configurável.',
  },
  {
    value: 'tl_todas_reclamadas_manifestaram',
    grupo: 'Timeline (Módulo Petição)',
    label: '👥 Todas reclamadas (adv/PJDP) se manifestaram?',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se todas as reclamadas com advogado constituído ou PJDP/procuradoria já protocolaram manifestação após o último despacho.',
  },
  {
    value: 'tl_contrarrazoes_pronta_remessa',
    grupo: 'Timeline (Módulo Petição)',
    label: '📤 Contrarrazões completas p/ Remessa 2º Grau?',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Verifica se há sentença + decisão de admissibilidade de RO (rcte/rcda/ambas) e se todas as partes obrigadas (reclamante e/ou todas as reclamadas com adv + PJDP) já apresentaram contrarrazões.',
  },
  {
    value: 'audiencia_designada_tipo',
    grupo: 'Processo / Audiência',
    label: '📅 Audiência designada (tipo)',
    tipoUi: 'texto',
    defaultOp: 'contem_qualquer',
    defaultValor: 'julgamento; encerramento',
    tooltip: 'Consulta a audiência designada do processo via API (ex.: Ordinário, Sumaríssimo, Instrução, Julgamento, Encerramento).',
  },
  {
    value: 'audiencia_designada_dias',
    grupo: 'Processo / Audiência',
    label: '⏳ Dias corridos até audiência designada',
    tipoUi: 'numero',
    defaultOp: 'gte',
    defaultValor: '30',
    tooltip: 'Calcula quantos dias corridos faltam até a audiência designada futura (excluindo julgamento/encerramento).',
  },
  {
    value: 'pericia_situacao',
    grupo: 'Processo / Módulos API',
    label: '🔬 Situação da perícia ativa',
    tipoUi: 'texto',
    defaultOp: 'contem_qualquer',
    defaultValor: 'aguardando laudo; aguardando esclarecimentos',
    tooltip: 'Consulta via API a situação consolidada das perícias do processo.',
  },
  {
    value: 'acordo_pendente',
    grupo: 'Processo / Módulos API',
    label: '🤝 Processo possui acordo com obrigações pendentes?',
    tipoUi: 'booleano',
    defaultOp: 'contem',
    defaultValor: 'sim',
    tooltip: 'Consulta via API se existe acordo homologado com obrigações de pagar/fazer ainda pendentes.',
  },
  {
    value: 'gigs_aberto',
    grupo: 'Processo / Módulos API',
    label: '📌 GIGS / Comentário em aberto contém',
    tipoUi: 'texto',
    defaultOp: 'contem_qualquer',
    defaultValor: 'argos; bianca - ccs; xs sigilo',
    tooltip: 'Verifica atividades e comentários GIGS atualmente abertos no processo via API.',
  },
];

function aplicarOpTexto(
  alvo: unknown,
  op: OperadorCondicao | undefined,
  valor: string | number | undefined,
  valor2: string | undefined,
  distancia: number | undefined,
): boolean {
  const valStr = valor === undefined ? '' : String(valor);
  switch (op ?? 'contem') {
    case 'contem':
      return oTextoContem(alvo, valStr);
    case 'nao_contem':
      return oTextoNaoContem(alvo, valStr);
    case 'contem_todos':
      return oTextoContemTodos(alvo, valStr);
    case 'contem_qualquer':
      return oTextoContemQualquer(alvo, valStr);
    case 'nao_contem_qualquer':
      return !oTextoContemQualquer(alvo, valStr);
    case 'contem_proximo':
      return oTextoContemProximoDe(alvo, valStr, valor2, distancia);
    case 'nao_contem_proximo':
      return oTextoNaoContemProximoDe(alvo, valStr, valor2, distancia);
    case 'regex':
      return oTextoCasaRegex(alvo, valStr);
    default:
      return oTextoContem(alvo, valStr);
  }
}

function querSim(val: unknown): boolean {
  const n = normPeticao(val ?? 'sim');
  return n !== 'nao' && n !== 'false' && n !== '0';
}

function ehBlocoAnalise(cond: CondicaoAnalise): cond is BlocoAnalise {
  return 'condicoes' in cond && Array.isArray(cond.condicoes);
}

export function avaliarCondicao(ctx: ContextoPeticao | null | undefined, cond: CondicaoAnalise | null | undefined): boolean {
  if (!cond) return true;
  if (ehBlocoAnalise(cond)) {
    return avaliarAnalise(ctx, cond);
  }

  const campo: CampoAlvoPeticao = cond.campo ?? 'texto';
  const op: OperadorCondicao = cond.op ?? 'contem';

  if (campo === 'eh_perito') {
    const eh = Boolean(ctx?.ehPerito);
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? eh !== quer : eh === quer;
  }

  if (campo === 'partes_qtd_reus') {
    const qtd = Array.isArray(ctx?.partes?.reus) ? ctx.partes.reus.length : 0;
    const alvo = Number(cond.valor);
    const opNum: OperadorNumerico =
      op === 'gte' || op === 'lte' || op === 'neq' || op === 'eq' ? op : 'eq';
    return compararNumero(qtd, opNum, alvo);
  }

  if (campo === 'partes_reu_tem_adv') {
    const tem = Boolean(ctx?.partes?.reuTemAdvogado);
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? tem !== quer : tem === quer;
  }

  if (campo === 'partes_todos_reus_tem_adv') {
    const temTodos = Boolean(ctx?.partes?.todosReusTemAdvogado);
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? temTodos !== quer : temTodos === quer;
  }

  if (campo === 'tl_todas_reclamadas_manifestaram') {
    if (typeof ctx?.todasReclamadasManifestaram !== 'boolean') return false;
    const todas = ctx.todasReclamadasManifestaram;
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? todas !== quer : todas === quer;
  }

  if (campo === 'tl_contrarrazoes_pronta_remessa') {
    if (typeof ctx?.contrarrazoesProntaRemessa !== 'boolean') return false;
    const pronta = ctx.contrarrazoesProntaRemessa;
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? pronta !== quer : pronta === quer;
  }

  if (campo === 'audiencia_designada_dias') {
    const dias = ctx?.audienciaDesignadaDias;
    if (typeof dias !== 'number' || !Number.isFinite(dias)) return false;
    const alvo = Number(cond.valor);
    const opNum: OperadorNumerico =
      op === 'gte' || op === 'lte' || op === 'neq' || op === 'eq' ? op : 'gte';
    return compararNumero(dias, opNum, alvo);
  }

  if (campo === 'tl_ultimo_sisbajud_dias') {
    const dias = ctx?.ultimoSisbajudDias;
    const opNum: OperadorNumerico =
      op === 'gte' || op === 'lte' || op === 'neq' || op === 'eq' ? op : 'lte';
    if (typeof dias !== 'number' || !Number.isFinite(dias)) {
      return opNum === 'gte';
    }
    return compararNumero(dias, opNum, Number(cond.valor));
  }

  if (campo === 'tl_doc_dias') {
    const dias = calcularDiasDesdeDocumento(ctx?.timelineDocs, String(cond.valor ?? ''));
    const opNum: OperadorNumerico =
      op === 'gte' || op === 'lte' || op === 'neq' || op === 'eq' ? op : 'lte';
    const alvoDias = Number(cond.valor2 ?? 0);
    if (dias === null) {
      return opNum === 'gte';
    }
    return compararNumero(dias, opNum, alvoDias);
  }

  if (campo === 'tl_movimento') {
    const movs = Array.isArray(ctx?.movimentos) ? ctx.movimentos.join(' | ') : '';
    return aplicarOpTexto(movs, op, cond.valor, cond.valor2, cond.distancia);
  }

  if (campo === 'tl_despacho_indicacao_meios') {
    const quer = querSim(cond.valor);
    let tem = Boolean(ctx?.despachoIndicacaoMeios);
    if (!tem && ctx?.textosAtosJudiciais) {
      const qtd = Math.max(1, Math.min(10, Number(cond.atoQtd) || 2));
      const lista = [
        ...(ctx.textosAtosJudiciais.despacho ?? []).slice(0, qtd),
        ...(ctx.textosAtosJudiciais.decisao ?? []).slice(0, qtd),
        ...(ctx.textosAtosJudiciais.qualquer ?? []).slice(0, qtd),
      ];
      tem = lista.some((t) => textoEhDespachoIndicacaoMeios(t));
    }
    return op === 'nao_contem' ? tem !== quer : tem === quer;
  }

  if (campo === 'tl_quorum_partes') {
    const chave = chaveQuorumPartes(
      cond.marcoTipo ?? 'despacho',
      cond.marcoTermos ?? '',
      cond.quorumPublico ?? 'todas_habilitadas',
      cond.quorumFiltro ?? '',
    );
    const res = ctx?.quorumResultados?.[chave];
    if (!res || !res.contextoOk) return false;
    const valNorm = normPeticao(cond.valor ?? 'completo');
    const querCompleto = valNorm === 'completo' || querSim(cond.valor);
    return op === 'nao_contem' ? res.completo !== querCompleto : res.completo === querCompleto;
  }

  if (campo === 'acordo_pendente') {
    const tem = Boolean(ctx?.acordoPendente);
    const quer = querSim(cond.valor);
    return op === 'nao_contem' ? tem !== quer : tem === quer;
  }

  if (campo === 'gigs_aberto') {
    const gigs = Array.isArray(ctx?.gigsAbertos) ? ctx.gigsAbertos.join(' | ') : '';
    return aplicarOpTexto(gigs, op, cond.valor, cond.valor2, cond.distancia);
  }

  if (campo === 'partes_terceiro_termo') {
    return aplicarOpTexto(ctx?.partes?.textoTerceiros ?? '', op, cond.valor, cond.valor2, cond.distancia);
  }

  if (campo === 'partes_nome_termo') {
    return aplicarOpTexto(ctx?.partes?.textoTodasPartes ?? '', op, cond.valor, cond.valor2, cond.distancia);
  }

  if (campo === 'pet_assinante_eh_adv') {
    const assinante = normPeticao(ctx?.assinante || extrairNomeAssinante(ctx?.textoConteudo ?? ctx?.texto));
    const advs = Array.isArray(ctx?.partes?.advogados) ? ctx.partes.advogados : [];
    const quer = querSim(cond.valor);
    if (!assinante || !advs.length) return false;
    const ehAdv = advs.some((a) => {
      const na = normPeticao(a);
      return Boolean(na) && (assinante.includes(na) || na.includes(assinante));
    });
    return op === 'nao_contem' ? ehAdv !== quer : ehAdv === quer;
  }

  if (campo === 'pet_tem_anexo') {
    const quer = querSim(cond.valor);
    const tem = Boolean(ctx?.temAnexo);
    return op === 'nao_contem' ? tem !== quer : tem === quer;
  }

  if (campo === 'tl_existe_doc') {
    const docs = Array.isArray(ctx?.timelineDocs) ? ctx.timelineDocs : [];
    const valStr = cond.valor === undefined ? '' : String(cond.valor);
    const algumCasa = docs.some((d) => {
      const rotulo = `${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`;
      if (op === 'nao_contem') {
        return valStr.includes(';') ? oTextoContemTodos(rotulo, valStr) : oTextoContem(rotulo, valStr);
      }
      return aplicarOpTexto(rotulo, op, cond.valor, cond.valor2, cond.distancia);
    });
    return op === 'nao_contem' ? !algumCasa : algumCasa;
  }

  if (campo === 'tl_ultimo_ato_tipo') {
    const tipoAto = ctx?.ultimoAtoJudicial?.tipo ?? '';
    return aplicarOpTexto(tipoAto, op, cond.valor, cond.valor2, cond.distancia);
  }

  if (campo === 'tl_ultimo_ato_texto') {
    const atoTipo = normPeticao(cond.atoTipo ?? 'qualquer');
    const atoQtd = Math.max(1, Math.min(20, Number(cond.atoQtd) || 1));
    const trechoChars = Number(cond.atoTrechoChars) > 0 ? Number(cond.atoTrechoChars) : 0;
    const mapa = ctx?.textosAtosJudiciais ?? {};
    const lista = mapa[atoTipo];
    const ehNegacao = op === 'nao_contem' || op === 'nao_contem_proximo' || op === 'nao_contem_qualquer';
    // Para buscas positivas com atoQtd >= 2, varre toda a janela de atos assinados carregados
    // (até 15–20 atos) para não depender de contagem frágil de despachos intermediários.
    const janela = !ehNegacao && atoQtd >= 2 ? Math.max(atoQtd, 15) : atoQtd;
    const listaTextos = Array.isArray(lista)
      ? lista.slice(0, janela).map((t) => (trechoChars > 0 ? t.slice(0, trechoChars) : t))
      : [];
    if (!listaTextos.length) return ehNegacao;
    if (ehNegacao) {
      return listaTextos.every((t) => aplicarOpTexto(t, op, cond.valor, cond.valor2, cond.distancia));
    }
    return listaTextos.some((t) => aplicarOpTexto(t, op, cond.valor, cond.valor2, cond.distancia));
  }

  let alvo = '';
  switch (campo) {
    case 'tipo':
      alvo = ctx?.tipo ?? '';
      break;
    case 'descricao':
      alvo = ctx?.descricao ?? ctx?.titulo ?? '';
      break;
    case 'polo':
      alvo = extrairPoloPeticao(ctx);
      break;
    case 'fase':
      alvo = ctx?.fase ?? '';
      break;
    case 'classe_judicial':
      alvo = ctx?.classeJudicial ?? '';
      break;
    case 'tarefa':
      alvo = ctx?.tarefa ?? '';
      break;
    case 'audiencia_designada_tipo':
      alvo = ctx?.audienciaDesignadaTipo ?? '';
      break;
    case 'pericia_situacao':
      alvo = ctx?.periciaSituacao ?? '';
      break;
    case 'texto_pedidos':
      alvo = extrairBlocoPedidos(ctx?.texto ?? ctx?.textoConteudo ?? '');
      break;
    case 'texto':
    default:
      alvo = ctx?.texto ?? ctx?.textoConteudo ?? '';
      break;
  }

  return aplicarOpTexto(alvo, op, cond.valor, cond.valor2, cond.distancia);
}

export function avaliarAnalise(
  ctx: ContextoPeticao | null | undefined,
  analise: BlocoAnalise | null | undefined,
): boolean {
  if (!analise || !Array.isArray(analise.condicoes) || !analise.condicoes.length) return true;
  const comb = String(analise.combinador ?? 'E').toUpperCase();
  if (comb === 'OU' || comb === 'OR' || comb === 'ANY') {
    return analise.condicoes.some((c) => avaliarCondicao(ctx, c));
  }
  return analise.condicoes.every((c) => avaliarCondicao(ctx, c));
}

export function analisePrecisaMeta(analise: BlocoAnalise | null | undefined): MetaNecessariaAnalise {
  const res: MetaNecessariaAnalise = {
    fase: false,
    tarefa: false,
    partes: false,
    timeline: false,
    movimentos: false,
    audiencias: false,
    pericias: false,
    acordo: false,
    gigs: false,
    quorumConsultas: [],
    atosJudiciais: {},
  };
  if (!analise || !Array.isArray(analise.condicoes)) return res;

  const chavesQuorum = new Set<string>();
  const addQuorum = (q: QuorumConsultaMeta) => {
    if (chavesQuorum.has(q.chave)) return;
    chavesQuorum.add(q.chave);
    res.quorumConsultas = res.quorumConsultas ?? [];
    res.quorumConsultas.push(q);
  };

  for (const c of analise.condicoes) {
    if (!c) continue;
    if (ehBlocoAnalise(c)) {
      const sub = analisePrecisaMeta(c);
      res.fase = res.fase || sub.fase;
      res.classeJudicial = Boolean(res.classeJudicial || sub.classeJudicial);
      res.tarefa = res.tarefa || sub.tarefa;
      res.partes = res.partes || sub.partes;
      res.timeline = res.timeline || sub.timeline;
      res.movimentos = Boolean(res.movimentos || sub.movimentos);
      res.audiencias = Boolean(res.audiencias || sub.audiencias);
      res.pericias = Boolean(res.pericias || sub.pericias);
      res.acordo = Boolean(res.acordo || sub.acordo);
      res.gigs = Boolean(res.gigs || sub.gigs);
      res.contrarrazoesRo = Boolean(res.contrarrazoesRo || sub.contrarrazoesRo);
      for (const q of sub.quorumConsultas ?? []) addQuorum(q);
      for (const [k, q] of Object.entries(sub.atosJudiciais)) {
        res.atosJudiciais[k] = Math.max(res.atosJudiciais[k] ?? 0, q);
      }
    } else {
      if (c.campo === 'fase') res.fase = true;
      if (c.campo === 'classe_judicial') res.classeJudicial = true;
      if (c.campo === 'tarefa') res.tarefa = true;
      if (c.campo === 'audiencia_designada_tipo' || c.campo === 'audiencia_designada_dias') res.audiencias = true;
      if (c.campo === 'pericia_situacao') res.pericias = true;
      if (c.campo === 'acordo_pendente') res.acordo = true;
      if (c.campo === 'gigs_aberto') res.gigs = true;
      if (c.campo === 'tl_movimento') res.movimentos = true;
      if (
        c.campo === 'partes_qtd_reus' ||
        c.campo === 'partes_reu_tem_adv' ||
        c.campo === 'partes_todos_reus_tem_adv' ||
        c.campo === 'partes_terceiro_termo' ||
        c.campo === 'partes_nome_termo' ||
        c.campo === 'pet_assinante_eh_adv' ||
        c.campo === 'tl_todas_reclamadas_manifestaram' ||
        c.campo === 'tl_contrarrazoes_pronta_remessa' ||
        c.campo === 'tl_quorum_partes'
      ) {
        res.partes = true;
      }
      if (
        c.campo === 'tl_existe_doc' ||
        c.campo === 'tl_ultimo_ato_tipo' ||
        c.campo === 'tl_ultimo_ato_texto' ||
        c.campo === 'tl_ultimo_sisbajud_dias' ||
        c.campo === 'tl_doc_dias' ||
        c.campo === 'tl_todas_reclamadas_manifestaram' ||
        c.campo === 'tl_contrarrazoes_pronta_remessa' ||
        c.campo === 'tl_quorum_partes' ||
        c.campo === 'tl_despacho_indicacao_meios'
      ) {
        res.timeline = true;
      }
      if (c.campo === 'tl_contrarrazoes_pronta_remessa') {
        res.contrarrazoesRo = true;
      }
      if (c.campo === 'tl_despacho_indicacao_meios') {
        const q = Math.max(1, Math.min(10, Number(c.atoQtd) || 2));
        res.atosJudiciais.despacho = Math.max(res.atosJudiciais.despacho ?? 0, q);
        res.atosJudiciais.decisao = Math.max(res.atosJudiciais.decisao ?? 0, q);
      }
      if (c.campo === 'tl_quorum_partes') {
        const marcoTipo = normPeticao(c.marcoTipo ?? 'despacho') || 'despacho';
        const marcoTermos = String(c.marcoTermos ?? '');
        const marcoQtd = Math.max(1, Math.min(20, Number(c.marcoQtd) || 15));
        const quorumPublico = c.quorumPublico ?? 'todas_habilitadas';
        const quorumFiltro = String(c.quorumFiltro ?? '');
        addQuorum({
          chave: chaveQuorumPartes(marcoTipo, marcoTermos, quorumPublico, quorumFiltro),
          marcoTipo,
          marcoTermos,
          marcoQtd,
          quorumPublico,
          quorumFiltro,
        });
      }
      if (c.campo === 'tl_ultimo_ato_texto') {
        const k = normPeticao(c.atoTipo ?? 'qualquer');
        const q = Math.max(1, Math.min(20, Number(c.atoQtd) || 1));
        res.atosJudiciais[k] = Math.max(res.atosJudiciais[k] ?? 0, q);
      }
    }
  }
  return res;
}

export function descreverCondicao(cond: CondicaoAnalise | null | undefined): string {
  if (!cond) return '';
  if (ehBlocoAnalise(cond)) return `(${descreverAnalise(cond)})`;
  const campo = cond.campo ?? 'texto';
  const op = cond.op ?? 'contem';

  if (campo === 'eh_perito') return querSim(cond.valor) ? 'É perito' : 'Não é perito';
  if (campo === 'pet_tem_anexo') return querSim(cond.valor) ? 'Petição tem anexo' : 'Petição SEM anexo';
  if (campo === 'acordo_pendente') return querSim(cond.valor) ? 'Acordo c/ obrig. pendente' : 'Sem acordo pendente';
  if (campo === 'tl_despacho_indicacao_meios') {
    return querSim(cond.valor)
      ? `Despacho anterior (${cond.atoQtd ?? 2}) pediu indicação de meios`
      : 'Despacho anterior não pediu indicação de meios';
  }
  if (campo === 'tl_doc_dias') {
    const mapaSym: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', neq: '!=' };
    return `Doc [${cond.valor ?? ''}] há ${mapaSym[op] ?? '<='} ${cond.valor2 ?? 0} dias`;
  }
  if (campo === 'tl_quorum_partes') {
    const pub = cond.quorumPublico ?? 'todas_habilitadas';
    const estado = normPeticao(cond.valor ?? 'completo') === 'completo' || querSim(cond.valor) ? 'completo' : 'incompleto';
    return `Quórum (${pub}) após ${cond.marcoTipo ?? 'despacho'} [${cond.marcoTermos ?? '*'}] = ${estado}`;
  }
  if (campo === 'partes_qtd_reus') {
    const mapaSym: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', neq: '!=' };
    return `Qtd réus ${mapaSym[op] ?? '='} ${cond.valor ?? 1}`;
  }
  if (campo === 'partes_reu_tem_adv') {
    return querSim(cond.valor) ? 'Réu tem advogado' : 'Réu SEM advogado (revel)';
  }
  if (campo === 'partes_todos_reus_tem_adv') {
    return querSim(cond.valor) ? 'Todos os réus têm advogado' : 'Há réu sem advogado';
  }
  if (campo === 'tl_todas_reclamadas_manifestaram') {
    return querSim(cond.valor) ? 'Todas reclamadas (adv/PJDP) manifestaram' : 'Falta reclamada (adv/PJDP) manifestar';
  }
  if (campo === 'tl_contrarrazoes_pronta_remessa') {
    return querSim(cond.valor)
      ? 'Contrarrazões completas p/ Remessa 2º Grau'
      : 'Faltam contrarrazões p/ Remessa 2º Grau';
  }
  if (campo === 'audiencia_designada_dias') {
    const mapaSym: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', neq: '!=' };
    return `Audiência em ${mapaSym[op] ?? '>='} ${cond.valor ?? 30} dias`;
  }
  if (campo === 'tl_ultimo_sisbajud_dias') {
    const mapaSym: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', neq: '!=' };
    return `Últ. SISBAJUD ${mapaSym[op] ?? '<='} ${cond.valor ?? 59} dias`;
  }
  if (campo === 'pet_assinante_eh_adv') {
    return querSim(cond.valor) ? 'Assinante é adv. do processo' : 'Assinante é adv. DIVERSO';
  }

  const rotulos: Record<string, string> = {
    texto: 'Texto',
    texto_pedidos: 'Pedidos',
    tipo: 'Tipo',
    descricao: 'Descrição',
    polo: 'Polo',
    fase: 'Fase',
    classe_judicial: 'Classe judicial',
    tarefa: 'Tarefa',
    partes_terceiro_termo: 'Terceiros',
    partes_nome_termo: 'Partes',
    tl_existe_doc: 'Timeline doc',
    tl_movimento: 'Movimento',
    tl_ultimo_ato_tipo: 'Últ. ato judicial',
    tl_ultimo_ato_texto: `Últ. ${cond.atoQtd ?? 1} ${cond.atoTipo ?? 'ato'}(s)${cond.atoTrechoChars ? ` [${cond.atoTrechoChars}c]` : ''}`,
    audiencia_designada_tipo: 'Audiência designada',
    pericia_situacao: 'Perícia',
    gigs_aberto: 'GIGS aberto',
  };
  const campoLbl = rotulos[campo] ?? campo;
  const valStr = cond.valor === undefined ? '' : String(cond.valor);

  switch (op) {
    case 'contem':
      return `${campoLbl} contém "${valStr}"`;
    case 'nao_contem':
      return `${campoLbl} não contém "${valStr}"`;
    case 'contem_todos':
      return `${campoLbl} contém todos [${valStr}]`;
    case 'contem_qualquer':
      return `${campoLbl} contém algum [${valStr}]`;
    case 'nao_contem_qualquer':
      return `${campoLbl} não contém nenhum [${valStr}]`;
    case 'contem_proximo':
      return `${campoLbl} "${valStr}" próximo(${cond.distancia ?? 120}c) de "${cond.valor2 ?? ''}"`;
    case 'nao_contem_proximo':
      return `${campoLbl} "${valStr}" não próximo(${cond.distancia ?? 120}c) de "${cond.valor2 ?? ''}"`;
    case 'regex':
      return `${campoLbl} /${valStr}/`;
    default:
      return `${campoLbl}: ${valStr}`;
  }
}

export function descreverAnalise(analise: BlocoAnalise | null | undefined): string {
  if (!analise || !Array.isArray(analise.condicoes) || !analise.condicoes.length) return 'Qualquer petição';
  const comb = String(analise.combinador ?? 'E').toUpperCase();
  const sep = comb === 'OU' || comb === 'OR' || comb === 'ANY' ? ' OU ' : ' E ';
  return analise.condicoes.map(descreverCondicao).filter(Boolean).join(sep);
}

export const GRUPOS_PETICAO: readonly GrupoPeticaoMeta[] = [
  { id: 'apagar', nome: 'Apagar', icone: '🗑️', descricao: 'Petições dispensáveis (separadas em Apagar — sem marcar GIGS por enquanto)' },
  { id: 'pericias', nome: 'Perícias', icone: '🔬', descricao: 'Petições de perito -> botões Despacho/AutoGigs' },
  { id: 'recurso', nome: 'Recurso', icone: '⚖️', descricao: 'Agravo de Instrumento e Agravo de Petição (com checagem de timeline)' },
  { id: 'diretos', nome: 'Diretos', icone: '⚡', descricao: 'Regras diretas por tipo/descrição + partes/timeline (COAF, SIMBA, Habilitação, Quesitos, Cálculos, etc.)' },
  { id: 'analise', nome: 'Padrão Análise', icone: '🔍', descricao: 'Análise do texto da petição com operadores de texto (E / OU / Não contém / Próximo de)' },
];
