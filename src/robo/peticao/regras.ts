/**
 * Motor puro de análise de petições ("O texto contém" + E/OU/Não contém/Próximo de/Regex)
 * + Filtros de Partes e Timeline + Catálogo dos 5 grupos de regras.
 * Portado de `Script/pjeactions/robo_peticao_regras.js` para TypeScript strict (100% puro, sem acesso a DOM).
 */

export type OperadorTexto =
  | 'contem'
  | 'nao_contem'
  | 'contem_qualquer'
  | 'contem_todos'
  | 'contem_proximo'
  | 'nao_contem_proximo'
  | 'regex';

export type OperadorNumerico = 'eq' | 'gte' | 'lte' | 'neq';

export type OperadorCondicao = OperadorTexto | OperadorNumerico;

export type CampoAlvoPeticao =
  | 'texto'
  | 'tipo'
  | 'descricao'
  | 'eh_perito'
  | 'polo'
  | 'fase'
  | 'tarefa'
  | 'partes_qtd_reus'
  | 'partes_reu_tem_adv'
  | 'partes_terceiro_termo'
  | 'partes_nome_termo'
  | 'pet_assinante_eh_adv'
  | 'tl_existe_doc'
  | 'tl_ultimo_ato_tipo'
  | 'tl_ultimo_ato_texto';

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
}

export interface BlocoAnalise {
  combinador?: CombinadorLogico;
  condicoes: CondicaoAnalise[];
}

export type CondicaoAnalise = CondicaoSimples | BlocoAnalise;

export interface PartesContextoPeticao {
  reus?: readonly unknown[];
  reuTemAdvogado?: boolean;
  textoTerceiros?: string;
  textoTodasPartes?: string;
  advogados?: readonly string[];
}

export interface TimelineDocPeticao {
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
  tarefa?: string;
  assinante?: string;
  partes?: PartesContextoPeticao;
  timelineDocs?: readonly TimelineDocPeticao[];
  ultimoAtoJudicial?: { tipo?: string | null } | null;
  textosAtosJudiciais?: Record<string, readonly string[]>;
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
  analise: BlocoAnalise;
  acoes: AcaoRegraPeticao[];
}

export interface ResultadoAvaliacaoPeticao {
  casou: boolean;
  regra: RegraPeticao | null;
  acoes: AcaoRegraPeticao[];
}

export interface MetaNecessariaAnalise {
  fase: boolean;
  tarefa: boolean;
  partes: boolean;
  timeline: boolean;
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
  tipoUi: 'texto' | 'booleano' | 'numero' | 'ato_timeline';
  defaultOp: OperadorCondicao;
  defaultValor: string;
  defaultAtoTipo?: string;
  defaultAtoQtd?: number;
  tooltip: string;
}

export function normPeticao(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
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
  const a = normPeticao(termoA);
  const b = normPeticao(termoB);
  if (!a || !b) return false;
  const alvo = normPeticao(texto);
  const idxsA = indicesDe(alvo, a);
  if (!idxsA.length) return false;
  const idxsB = indicesDe(alvo, b);
  if (!idxsB.length) return false;
  const lim = Number.isFinite(Number(maxDistancia)) && Number(maxDistancia) > 0 ? Number(maxDistancia) : 120;

  for (const ia of idxsA) {
    const fimA = ia + a.length;
    for (const ib of idxsB) {
      const fimB = ib + b.length;
      const dist = ia <= ib ? Math.max(0, ib - fimA) : Math.max(0, ia - fimB);
      if (dist <= lim) return true;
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
    tooltip: 'Lê o conteúdo dos últimos N atos judiciais da timeline e aplica operadores de texto.',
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

  if (campo === 'tl_existe_doc') {
    const docs = Array.isArray(ctx?.timelineDocs) ? ctx.timelineDocs : [];
    const algumCasa = docs.some((d) => {
      const rotulo = `${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`;
      if (op === 'nao_contem') return oTextoContem(rotulo, cond.valor);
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
    const atoQtd = Math.max(1, Math.min(5, Number(cond.atoQtd) || 1));
    const mapa = ctx?.textosAtosJudiciais ?? {};
    const lista = mapa[atoTipo];
    const listaTextos = Array.isArray(lista) ? lista.slice(0, atoQtd) : [];
    if (!listaTextos.length) return op === 'nao_contem' || op === 'nao_contem_proximo';
    if (op === 'nao_contem' || op === 'nao_contem_proximo') {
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
    case 'tarefa':
      alvo = ctx?.tarefa ?? '';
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
    atosJudiciais: {},
  };
  if (!analise || !Array.isArray(analise.condicoes)) return res;

  for (const c of analise.condicoes) {
    if (!c) continue;
    if (ehBlocoAnalise(c)) {
      const sub = analisePrecisaMeta(c);
      res.fase = res.fase || sub.fase;
      res.tarefa = res.tarefa || sub.tarefa;
      res.partes = res.partes || sub.partes;
      res.timeline = res.timeline || sub.timeline;
      for (const [k, q] of Object.entries(sub.atosJudiciais)) {
        res.atosJudiciais[k] = Math.max(res.atosJudiciais[k] ?? 0, q);
      }
    } else {
      if (c.campo === 'fase') res.fase = true;
      if (c.campo === 'tarefa') res.tarefa = true;
      if (
        c.campo === 'partes_qtd_reus' ||
        c.campo === 'partes_reu_tem_adv' ||
        c.campo === 'partes_terceiro_termo' ||
        c.campo === 'partes_nome_termo' ||
        c.campo === 'pet_assinante_eh_adv'
      ) {
        res.partes = true;
      }
      if (c.campo === 'tl_existe_doc' || c.campo === 'tl_ultimo_ato_tipo' || c.campo === 'tl_ultimo_ato_texto') {
        res.timeline = true;
      }
      if (c.campo === 'tl_ultimo_ato_texto') {
        const k = normPeticao(c.atoTipo ?? 'qualquer');
        const q = Math.max(1, Math.min(5, Number(c.atoQtd) || 1));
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
  if (campo === 'partes_qtd_reus') {
    const mapaSym: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', neq: '!=' };
    return `Qtd réus ${mapaSym[op] ?? '='} ${cond.valor ?? 1}`;
  }
  if (campo === 'partes_reu_tem_adv') {
    return querSim(cond.valor) ? 'Réu tem advogado' : 'Réu SEM advogado (revel)';
  }
  if (campo === 'pet_assinante_eh_adv') {
    return querSim(cond.valor) ? 'Assinante é adv. do processo' : 'Assinante é adv. DIVERSO';
  }

  const rotulos: Record<string, string> = {
    texto: 'Texto',
    tipo: 'Tipo',
    descricao: 'Descrição',
    polo: 'Polo',
    fase: 'Fase',
    tarefa: 'Tarefa',
    partes_terceiro_termo: 'Terceiros',
    partes_nome_termo: 'Partes',
    tl_existe_doc: 'Timeline doc',
    tl_ultimo_ato_tipo: 'Últ. ato judicial',
    tl_ultimo_ato_texto: `Últ. ${cond.atoQtd ?? 1} ${cond.atoTipo ?? 'ato'}(s)`,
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

// ── Catálogo dos 5 grupos de regras ──────────────────────────────────────────

const MODELO_PADRAO_POR_BOTAO_PET: Record<string, string> = {
  'Renúncia 112': 'xp112',
  'Transação HTE': 'xphte',
  'Acordo parcial': 'xpacopar',
  'Obrig. cumprida': 'xpcobf',
  'Retorno SERPJUD': 'xpserp',
  'Retorno RENAJUD': 'xprena',
  'Doc. novo Rda': 'xpdocrda',
  'Susp. autos princ.': 'xpsusp',
  'Dilação curta': 'xpdil',
  'Rosto ofício': 'xprosto',
  'Atraso <5d': 'xpatr5',
  'Testem. fora SP': 'xptest',
  'Indef. adiamento': 'xp765',
  'Hab. indiv. 185': 'xp185',
  'Art. 434 tardios': 'xp434',
  'Cert. juízo univ.': 'xpcju',
  'Indícios ativ.': 'xpsisin',
  'Indef. Tema 75': 'xptema75',
  'SISBAJUD ARGOS': 'xpargos',
  'Acordo padrão': 'xpacopad',
  'Urgência perito': 'xpperurg',
  'Planilha 2d': 'xp2dc',
  'Já decidido (836)': 'xp836',
};

function btnGigs(nome: string): AcaoRegraPeticao {
  return { origem: 'actions', id: `gigs:${nome}`, tipoAcao: 'autogigs', nome };
}

function btnDesp(nome: string, modelo?: string): AcaoRegraPeticao {
  return {
    origem: 'actions',
    id: modelo ? `despacho:${modelo}` : `despacho:${nome}`,
    tipoAcao: 'despacho',
    nome,
    ...(modelo ? { modelo } : {}),
  };
}

function btnPet(nome: string, modelo?: string): AcaoRegraPeticao {
  return btnDesp(nome, modelo ?? MODELO_PADRAO_POR_BOTAO_PET[nome]);
}

export const GRUPOS_PETICAO: readonly GrupoPeticaoMeta[] = [
  { id: 'apagar', nome: 'Apagar', icone: '🗑️', descricao: 'Petições dispensáveis -> botão AutoGigs "Apagar"' },
  { id: 'pericias', nome: 'Perícias', icone: '🔬', descricao: 'Petições de perito -> botões Despacho/AutoGigs' },
  { id: 'recurso', nome: 'Recurso', icone: '⚖️', descricao: 'Agravo de Instrumento e Agravo de Petição (com checagem de timeline)' },
  { id: 'diretos', nome: 'Diretos', icone: '⚡', descricao: 'Regras diretas por tipo/descrição + partes/timeline (COAF, SIMBA, Habilitação, Quesitos, Cálculos, etc.)' },
  { id: 'analise', nome: 'Padrão Análise', icone: '🔍', descricao: 'Análise do texto da petição com operadores de texto (E / OU / Não contém / Próximo de)' },
];

export function criarRegrasProntasPeticao(opcoes: OpcoesCatalogoPeticao = {}): RegraPeticao[] {
  const acaoLiberacao = opcoes.acaoLiberacao?.trim() || 'Lib0';
  const acaoEsclLiquidacao = opcoes.acaoEsclLiquidacao?.trim() || 'escl Perito';
  const nomeExcluido = opcoes.nomeExcluidoImpugnacao?.trim() || '';

  const condicoesImpugnacaoLiq: CondicaoAnalise[] = [
    { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
    { campo: 'fase', op: 'contem', valor: 'liquidacao' },
    { campo: 'partes_qtd_reus', op: 'eq', valor: '1' },
    { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
    { campo: 'partes_terceiro_termo', op: 'nao_contem', valor: 'perito' },
  ];
  if (nomeExcluido) {
    condicoesImpugnacaoLiq.push({ campo: 'partes_nome_termo', op: 'nao_contem', valor: nomeExcluido });
  }

  return [
    // ── GRUPO 1: APAGAR ──
    {
      id: 'pet_apagar_parecer_assistente',
      grupo: 'apagar',
      nome: 'Apagar: Parecer do assistente',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'parecer do assistente' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_razoes_carta',
      grupo: 'apagar',
      nome: 'Apagar: Razões finais / Carta convite',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem_qualquer', valor: 'razoes finais; carta convite' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_manif_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (réplica/razões/preposição/substab.) em Conhecimento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'replica; razoes finais; preposicao; substabelecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_replica_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Réplica em Conhecimento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'replica' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_aguard_acordo',
      grupo: 'apagar',
      nome: 'Apagar: Tarefa Aguardando cumprimento de acordo',
      analise: { combinador: 'E', condicoes: [{ campo: 'tarefa', op: 'contem', valor: 'aguardando cumprimento de acordo' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_manif_prep_subst',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (carta de preposição / substabelecimento)',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'carta de preposicao; substabelecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_subst_reserva',
      grupo: 'apagar',
      nome: 'Apagar: Substabelecimento com reserva',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'substabelecimento com reserva' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_triagem_inicial',
      grupo: 'apagar',
      nome: 'Apagar: Fase Triagem inicial',
      analise: { combinador: 'E', condicoes: [{ campo: 'fase', op: 'contem', valor: 'triagem inicial' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_contestacao_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Contestação em Conhecimento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'contestacao' },
              { campo: 'descricao', op: 'contem', valor: 'contestacao' },
            ],
          },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },

    // ── GRUPO 2: PERÍCIAS ──
    {
      id: 'pet_pericia_escl_liq',
      grupo: 'pericias',
      nome: `Perícias: Esclarecimentos em Liquidação -> Despacho ${acaoEsclLiquidacao}`,
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
        ],
      },
      acoes: [btnDesp(acaoEsclLiquidacao, 'aos esclarecimentos')],
    },
    {
      id: 'pet_pericia_escl_encerra',
      grupo: 'pericias',
      nome: 'Perícias: Esclarecimentos em Conhecimento (com Ata de Audiência) -> Despacho Escl Encerra',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'contem_todos', valor: 'ata; audiencia' },
        ],
      },
      acoes: [btnDesp('Escl Encerra')],
    },
    {
      id: 'pet_pericia_escl',
      grupo: 'pericias',
      nome: 'Perícias: Esclarecimentos (geral) -> Despacho Escl Perito',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Escl Perito', 'Conhecimento - Ciencia dos esclarecimentos do Perito')],
    },
    {
      id: 'pet_pericia_laudo',
      grupo: 'pericias',
      nome: 'Perícias: Apresentação de laudo pericial -> Despacho Laudo',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'apresentacao de laudo pericial' },
        ],
      },
      acoes: [btnDesp('Laudo')],
    },
    {
      id: 'pet_pericia_data',
      grupo: 'pericias',
      nome: 'Perícias: Indicação de data -> GIGS Aud -1 + Despacho Data Pericia',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'indicacao de data' },
        ],
      },
      acoes: [btnGigs('Aud -1'), btnDesp('Data Pericia')],
    },
    {
      id: 'pet_pericia_exames',
      grupo: 'pericias',
      nome: 'Perícias: Manifestação solicitando exames/prontuário -> Despacho Exames Perito',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:exames?\\s+(?:medicos?|complementares)|possa\\s+concluir\\s+o\\s+laudo|prontuario|apresenta\\w*\\s+exames?)\\b',
          },
        ],
      },
      acoes: [btnDesp('Exames Perito')],
    },
    {
      id: 'pet_pericia_geral',
      grupo: 'pericias',
      nome: 'Perícias: Outra petição de perito -> Despacho Laudo',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'eh_perito', op: 'contem', valor: 'sim' }],
      },
      acoes: [btnDesp('Laudo')],
    },

    // ── GRUPO 3: RECURSO ──
    {
      id: 'pet_rec_ro_rte',
      grupo: 'recurso',
      nome: 'Recurso: Recurso Ordinário (Polo Ativo) -> RO Rte',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'recurso ordinario' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
        ],
      },
      acoes: [btnDesp('RO Rte')],
    },
    {
      id: 'pet_rec_ro_rda',
      grupo: 'recurso',
      nome: 'Recurso: Recurso Ordinário (Polo Passivo) -> RO Rda',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'recurso ordinario' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
        ],
      },
      acoes: [btnDesp('RO Rda')],
    },
    {
      id: 'pet_rec_emb_exec',
      grupo: 'recurso',
      nome: 'Recurso: Embargos à Execução -> Defesa EmbExec',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'embargos a execucao' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
        ],
      },
      acoes: [btnDesp('Defesa EmbExec')],
    },
    {
      id: 'pet_rec_ai_liq_exec',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Instrumento (Liq./Exec.) -> AI Liq/Exec',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de instrumento' },
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
        ],
      },
      acoes: [btnDesp('AI Liq/Exec')],
    },
    {
      id: 'pet_rec_ai_conhec',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Instrumento (Conhecimento) -> AI Conhec',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'tipo', op: 'contem', valor: 'agravo de instrumento' }],
      },
      acoes: [btnDesp('AI Conhec')],
    },
    {
      id: 'pet_rec_agp_idpj',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Sentença IDPJ) -> AGP IDPJ',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'desconsideracao', atoTipo: 'sentenca', atoQtd: 1 },
          { campo: 'tl_ultimo_ato_texto', op: 'contem_qualquer', valor: 'defiro; indefiro', atoTipo: 'sentenca', atoQtd: 1 },
        ],
      },
      acoes: [btnDesp('AGP IDPJ')],
    },
    {
      id: 'pet_rec_agp_sentenca',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Sentença geral) -> AGP',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
        ],
      },
      acoes: [btnDesp('AGP')],
    },
    {
      id: 'pet_rec_agp_interloc',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Decisão/Despacho interloc.) -> AGP Interloc',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'nao_contem', valor: 'sentenca' },
        ],
      },
      acoes: [btnDesp('AGP Interloc')],
    },

    // ── GRUPO 4: DIRETOS ──
    {
      id: 'pet_dir_hab_div_excl',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso + pede exclusão) -> Hab Div+Excl',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [btnGigs('Hab Div+Excl')],
    },
    {
      id: 'pet_dir_hab_div',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso) -> Hab Adv Div',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [btnGigs('Hab Adv Div')],
    },
    {
      id: 'pet_dir_hab_excl',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (pede exclusão) -> Hab Exclusao',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [btnGigs('Hab Exclusao')],
    },
    {
      id: 'pet_dir_hab_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (com Ata de Audiência na timeline) -> Interesse CEJUSC',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tl_existe_doc', op: 'contem_todos', valor: 'ata; audiencia' },
        ],
      },
      acoes: [btnDesp('Interesse CEJUSC')],
    },
    {
      id: 'pet_dir_renuncia_112',
      grupo: 'diretos',
      nome: 'Diretos: Renúncia de mandato (art. 112 CPC) -> Petição Renúncia 112',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'renuncia' },
              { campo: 'descricao', op: 'contem', valor: 'renuncia' },
            ],
          },
          { campo: 'texto', op: 'contem_qualquer', valor: 'art. 112; artigo 112; renuncia ao mandato; renuncia de poderes; renuncia de mandato' },
        ],
      },
      acoes: [btnPet('Renúncia 112')],
    },
    {
      id: 'pet_dir_transacao_hte',
      grupo: 'diretos',
      nome: 'Diretos: Transação extrajudicial (HTE) em Conhecimento -> Petição Transação HTE',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem_qualquer', valor: 'transacao extrajudicial; acordo extrajudicial' },
              { campo: 'descricao', op: 'contem_qualquer', valor: 'transacao extrajudicial; acordo extrajudicial; hte' },
              { campo: 'texto', op: 'contem_qualquer', valor: 'transacao extrajudicial; homologacao de acordo extrajudicial; jurisdicao voluntaria' },
            ],
          },
        ],
      },
      acoes: [btnPet('Transação HTE')],
    },
    {
      id: 'pet_dir_acordo_parcial',
      grupo: 'diretos',
      nome: 'Diretos: Acordo parcial em Execução -> Petição Acordo parcial',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'acordo parcial' },
              { campo: 'texto', op: 'contem', valor: 'acordo parcial' },
            ],
          },
        ],
      },
      acoes: [btnPet('Acordo parcial')],
    },
    {
      id: 'pet_dir_ratificacao_acordo',
      grupo: 'diretos',
      nome: 'Diretos: Ratificação do acordo -> Hom Acordo',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'ratificacao do acordo' }] },
      acoes: [btnDesp('Hom Acordo')],
    },
    {
      id: 'pet_dir_acordo_ratificar',
      grupo: 'diretos',
      nome: 'Diretos: Acordo (sem ratificação) -> Ratificar',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'ratificacao do acordo' },
        ],
      },
      acoes: [btnDesp('Ratificar')],
    },
    {
      id: 'pet_dir_quesitos_assist',
      grupo: 'diretos',
      nome: 'Diretos: Quesitos em Conhecimento (indica assistente, sem despacho futuro) -> Assist',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'quesitos' },
              { campo: 'descricao', op: 'contem', valor: 'quesitos' },
            ],
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'indicar assistente; indicar assistentes; assistente tecnico; assistentes tecnicos',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem',
            valor: 'venham a ser nomeados futuramente',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
        ],
      },
      acoes: [btnDesp('Assist')],
    },
    {
      id: 'pet_dir_coaf',
      grupo: 'diretos',
      nome: 'Diretos: COAF -> Nao COAF',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'coaf' }] },
      acoes: [btnDesp('Nao COAF')],
    },
    {
      id: 'pet_dir_simba',
      grupo: 'diretos',
      nome: 'Diretos: SIMBA -> Nao SIMBA',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'simba' }] },
      acoes: [btnDesp('Nao SIMBA')],
    },
    {
      id: 'pet_dir_teimosinha',
      grupo: 'diretos',
      nome: 'Diretos: Teimosinha / SISBAJUD -> GIGS Teimosinha + Despacho Teim',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem_qualquer', valor: 'teimosinha; sisbajud' }] },
      acoes: [btnGigs('Teimosinha'), btnDesp('Teim')],
    },
    {
      id: 'pet_dir_recurso_adesivo',
      grupo: 'diretos',
      nome: 'Diretos: Recurso Adesivo -> Rec Adesivo',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'recurso adesivo' }] },
      acoes: [btnDesp('Rec Adesivo')],
    },
    {
      id: 'pet_dir_calc_passivo',
      grupo: 'diretos',
      nome: 'Diretos: Apresentação de cálculos pelo Polo Passivo (Liq./Exec.) -> Concordar',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'apresentacao de calculos' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
        ],
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_calc_contestar',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu com adv.) -> Contestar Calc',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'para apresentar calculos de liquidacao', atoTipo: 'despacho', atoQtd: 1 },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [btnDesp('Contestar Calc')],
    },
    {
      id: 'pet_dir_calc_revel',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu revel) -> Revel Calc',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'para apresentar calculos de liquidacao', atoTipo: 'despacho', atoQtd: 1 },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [btnDesp('Revel Calc')],
    },
    {
      id: 'pet_dir_calculos',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (geral) -> Resp Calc',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'calculos' }] },
      acoes: [btnDesp('Resp Calc')],
    },
    {
      id: 'pet_dir_assistente',
      grupo: 'diretos',
      nome: 'Diretos: Assistente (tipo) -> GIGS Aud 1 + Despacho Assist',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'assistente' }] },
      acoes: [btnGigs('Aud 1'), btnDesp('Assist')],
    },
    {
      id: 'pet_dir_impugnacao_liq',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação em Liquidação (1 réu c/ adv, sem perito) -> Concordar',
      analise: {
        combinador: 'E',
        condicoes: condicoesImpugnacaoLiq,
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_caged',
      grupo: 'diretos',
      nome: 'Diretos: CAGED -> GIGS pec + Despacho Prevjud',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'caged' }] },
      acoes: [btnGigs('pec'), btnDesp('Prevjud')],
    },
    {
      id: 'pet_dir_concordancia_liq',
      grupo: 'diretos',
      nome: 'Diretos: Concordância em Liquidação -> GIGS Homologacao',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem', valor: 'concordancia' },
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
        ],
      },
      acoes: [btnGigs('Homologacao')],
    },
    {
      id: 'pet_dir_impug_pos_escl',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação do Polo Ativo após esclarecimentos em Conhecimento -> Pós-Escl Nada',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Pós-Escl Nada')],
    },
    {
      id: 'pet_dir_desistencia',
      grupo: 'diretos',
      nome: 'Diretos: Desistência em Conhecimento (sem contestação na timeline) -> Homol Desist',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desistencia' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'contestacao' },
        ],
      },
      acoes: [btnDesp('Homol Desist')],
    },
    {
      id: 'pet_dir_aditamento',
      grupo: 'diretos',
      nome: 'Diretos: Emenda à inicial / Aditamento em Conhecimento -> Recebe Aditam',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem_qualquer', valor: 'emenda a inicial; aditamento' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
        ],
      },
      acoes: [btnDesp('Recebe Aditam')],
    },
    {
      id: 'pet_dir_cont_idpj',
      grupo: 'diretos',
      nome: 'Diretos: Contestação/Impugnação de IDPJ (Polo Passivo em Execução) -> Ciência Cont IDPJ',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'tipo', op: 'contem_qualquer', valor: 'contestacao; impugnacao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'idpj; desconsideracao' },
        ],
      },
      acoes: [btnDesp('Ciência Cont IDPJ')],
    },
    {
      id: 'pet_dir_idpj_sem_jucesp',
      grupo: 'diretos',
      nome: 'Diretos: Pedido de IDPJ sem JUCESP / contrato social / ficha cadastral -> JUCESP IDPJ',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desconsideracao da personalidade' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'nao_contem', valor: 'jucesp' },
          { campo: 'texto', op: 'nao_contem', valor: 'contrato social' },
          { campo: 'texto', op: 'nao_contem', valor: 'ficha cadastral' },
        ],
      },
      acoes: [btnDesp('JUCESP IDPJ')],
    },
    {
      id: 'pet_dir_obrig_cumprida',
      grupo: 'diretos',
      nome: 'Diretos: Cumprimento de obrigação de fazer em Liquidação -> Petição Obrig. cumprida',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'cumprimento da obrigacao de fazer; obrigacao de fazer cumprida; baixa na ctps; retificacao da ctps; entrega das guias',
          },
        ],
      },
      acoes: [btnPet('Obrig. cumprida')],
    },
    {
      id: 'pet_dir_retorno_serpjud',
      grupo: 'diretos',
      nome: 'Diretos: Retorno SERPJUD em Execução -> Petição Retorno SERPJUD',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'serpjud' },
              { campo: 'tipo', op: 'contem', valor: 'serpjud' },
            ],
          },
        ],
      },
      acoes: [btnPet('Retorno SERPJUD')],
    },
    {
      id: 'pet_dir_retorno_renajud',
      grupo: 'diretos',
      nome: 'Diretos: Retorno RENAJUD em Execução -> Petição Retorno RENAJUD',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; retorno' },
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; resposta' },
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; resultado' },
            ],
          },
        ],
      },
      acoes: [btnPet('Retorno RENAJUD')],
    },
    {
      id: 'pet_dir_doc_novo_rda',
      grupo: 'diretos',
      nome: 'Diretos: Documento novo (Polo Ativo em Conhecimento) -> Petição Doc. novo Rda',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'descricao', op: 'contem', valor: 'documento novo' },
        ],
      },
      acoes: [btnPet('Doc. novo Rda')],
    },
    {
      id: 'pet_dir_susp_autos_princ',
      grupo: 'diretos',
      nome: 'Diretos: Suspensão/Sobrestamento (autos principais em Execução) -> Petição Susp. autos princ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'descricao', op: 'contem', valor: 'autos principais' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'suspens; sobrest' },
        ],
      },
      acoes: [btnPet('Susp. autos princ.')],
    },
    {
      id: 'pet_dir_dilacao_curta',
      grupo: 'diretos',
      nome: 'Diretos: Dilação curta (48h / 2–3 dias) -> Petição Dilação curta',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem', valor: 'dilacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'curta; 2 dias; 3 dias; 48 horas' },
        ],
      },
      acoes: [btnPet('Dilação curta')],
    },
    {
      id: 'pet_dir_comprovante',
      grupo: 'diretos',
      nome: `Diretos: Comprovante / Depósito / Pagamento / Guia -> GIGS ${acaoLiberacao}`,
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'descricao', op: 'regex', valor: 'comprovante|deposito|pagamento|guia' }],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },

    // ── GRUPO 5: PADRÃO ANÁLISE ──
    {
      id: 'pet_analise_conv_triplo',
      grupo: 'analise',
      nome: 'Análise: CCS + CENSEC + INFOJUD -> GIGS Cumprir + Despacho Conv Triplo',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem_todos', valor: 'ccs; censec; infojud' }],
      },
      acoes: [btnGigs('Cumprir'), btnDesp('Conv Triplo')],
    },
    {
      id: 'pet_analise_censec_sem_ccs',
      grupo: 'analise',
      nome: 'Análise: CENSEC (sem CCS) -> GIGS CENSEC + Despacho Def CENSEC',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'contem', valor: 'censec' },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [btnGigs('CENSEC'), btnDesp('Def CENSEC')],
    },
    {
      id: 'pet_analise_ccs',
      grupo: 'analise',
      nome: 'Análise: CCS -> GIGS CCS + Despacho Def CCS',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'ccs' }],
      },
      acoes: [btnGigs('CCS'), btnDesp('Def CCS')],
    },
    {
      id: 'pet_analise_plataformas',
      grupo: 'analise',
      nome: 'Análise: Plataformas digitais / Uber / iFood -> Despacho Uber',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem_qualquer', valor: 'plataformas digitais; uber; ifood' }],
      },
      acoes: [btnDesp('Uber')],
    },
    {
      id: 'pet_analise_crcjud',
      grupo: 'analise',
      nome: 'Análise: CRC-JUD -> GIGS SERP + Despacho Def SERP',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem_qualquer', valor: 'crcjud; crc-jud; crc jud' }],
      },
      acoes: [btnGigs('SERP'), btnDesp('Def SERP')],
    },
    {
      id: 'pet_analise_discordancia_escl',
      grupo: 'analise',
      nome: 'Análise: Discordância aos esclarecimentos -> GIGS Apagar',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'discordancia aos esclarecimentos' }],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_analise_assistente_texto',
      grupo: 'analise',
      nome: 'Análise: Assistente técnico (no texto) -> Despacho Assist',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'assistente tecnico' }],
      },
      acoes: [btnDesp('Assist')],
    },
    {
      id: 'pet_analise_comprovante_exec',
      grupo: 'analise',
      nome: `Análise: Comprovante de pagamento em Execução -> GIGS ${acaoLiberacao}`,
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'contem', valor: 'comprovante de pagamento' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
        ],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },
    {
      id: 'pet_analise_sniper',
      grupo: 'analise',
      nome: 'Análise: SNIPER (sem CCS) em Execução -> GIGS SNIPER + Despacho Def SNIPER',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'sniper' },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [btnGigs('SNIPER'), btnDesp('Def SNIPER')],
    },
    {
      id: 'pet_analise_infojud',
      grupo: 'analise',
      nome: 'Análise: INFOJUD (sem CCS/CENSEC) em Execução -> GIGS INFOJUD + Despacho Def INFOJUD',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'infojud' },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
          { campo: 'texto', op: 'nao_contem', valor: 'censec' },
        ],
      },
      acoes: [btnGigs('INFOJUD'), btnDesp('Def INFOJUD')],
    },
    {
      id: 'pet_analise_cartoes',
      grupo: 'analise',
      nome: 'Análise: Operadoras de cartão / maquininhas em Execução -> Despacho Ofício Cartões',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'operadoras?\\s+de\\s+cart(?:ao|oes)|maquininhas?|cielo|pagseguro|stone|getnet|mercado\\s+pago',
          },
        ],
      },
      acoes: [btnDesp('Ofício Cartões')],
    },
    {
      id: 'pet_analise_rosto_oficio',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos (ofício/vênia) em Execução -> Petição Rosto ofício',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'penhora no rosto dos autos' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'oficio; venia; carta precatoria' },
        ],
      },
      acoes: [btnPet('Rosto ofício')],
    },
    {
      id: 'pet_analise_penhora_rosto',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos em Execução -> Despacho Penhora Rosto',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'penhora no rosto dos autos' },
        ],
      },
      acoes: [btnDesp('Penhora Rosto')],
    },
    {
      id: 'pet_analise_atraso_acordo_5d',
      grupo: 'analise',
      nome: 'Análise: Descumprimento de acordo com atraso < 5 dias -> Petição Atraso <5d',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento)\\s+(?:de|do)\\s+acordo',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor:
              'atraso infimo; demora insignificante; atraso de 1 dia; atraso de 2 dias; atraso de 3 dias; atraso de 4 dias; atraso inferior a 5',
          },
        ],
      },
      acoes: [btnPet('Atraso <5d')],
    },
    {
      id: 'pet_analise_descump_acordo',
      grupo: 'analise',
      nome: 'Análise: Descumprimento / Inadimplemento de acordo -> Despacho AcordoExec',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento)\\s+(?:de|do)\\s+acordo',
          },
        ],
      },
      acoes: [btnDesp('AcordoExec')],
    },
    {
      id: 'pet_analise_dilacao_pgto',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo para pagamento (Polo Passivo em Execução) -> Despacho Dilação Pgto',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'pagamento; parcela; quitar' },
        ],
      },
      acoes: [btnDesp('Dilação Pgto')],
    },
    {
      id: 'pet_analise_dilacao_curta',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação curta (48h / 2–3 dias) -> Petição Dilação curta',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'dilacao curta; breve dilacao; 48 horas; 2 dias; dois dias; 3 dias; tres dias',
          },
        ],
      },
      acoes: [btnPet('Dilação curta')],
    },
    {
      id: 'pet_analise_dilacao_geral',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo (geral) -> Despacho Dilação Prazo',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
        ],
      },
      acoes: [btnDesp('Dilação Prazo')],
    },
    {
      id: 'pet_analise_justif_ausencia',
      grupo: 'analise',
      nome: 'Análise: Justificativa de ausência / atestado / reconsideração arquivamento -> Despacho Justif Ausência',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'justificativa\\s+de\\s+ausencia|atestado\\s+medico|reconsideracao\\s+d[eo]\\s+arquivamento',
          },
        ],
      },
      acoes: [btnDesp('Justif Ausência')],
    },
    {
      id: 'pet_analise_testem_fora_sp',
      grupo: 'analise',
      nome: 'Análise: Testemunha fora de SP (telepresencial) em Conhecimento -> Petição Testem. fora SP',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'texto', op: 'contem', valor: 'testemunha' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'telepresencial|videoconferencia|virtual',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'fora da cidade; fora de sao paulo; reside em; outro estado; outro municipio',
          },
        ],
      },
      acoes: [btnPet('Testem. fora SP')],
    },
    {
      id: 'pet_analise_indef_aud_virtual',
      grupo: 'analise',
      nome: 'Análise: Pedido de audiência telepresencial/virtual (sem fora da cidade) -> Despacho AudPresencial',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'audiencia\\s+(?:telepresencial|virtual|por\\s+videoconferencia)|link\\s+da\\s+audiencia',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'fora da cidade' },
          { campo: 'texto', op: 'nao_contem', valor: 'reside em' },
        ],
      },
      acoes: [btnDesp('AudPresencial')],
    },
    {
      id: 'pet_analise_impug_laudo_sem_escl',
      grupo: 'analise',
      nome: 'Análise: Impugnação ao laudo pericial sem pedido de esclarecimentos/quesitos -> Despacho Impug Sem Escl',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'texto', op: 'contem', valor: 'impugnacao' },
          { campo: 'texto', op: 'contem', valor: 'laudo pericial' },
          { campo: 'texto', op: 'nao_contem', valor: 'quesitos complementares' },
          { campo: 'texto', op: 'nao_contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Impug Sem Escl')],
    },
    {
      id: 'pet_analise_adiamento_aud',
      grupo: 'analise',
      nome: 'Análise: Pedido de adiamento/redesignação de audiência em Conhecimento -> Petição Indef. adiamento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:adiamento|redesignacao|transferencia)\\s+da\\s+audiencia',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'atestado medico' },
          { campo: 'texto', op: 'nao_contem', valor: 'justificativa de ausencia' },
        ],
      },
      acoes: [btnPet('Indef. adiamento')],
    },
    {
      id: 'pet_analise_hab_indiv_185',
      grupo: 'analise',
      nome: 'Análise: Habilitação em bloco sem uso do PJe (Res. 185) em Conhecimento -> Petição Hab. indiv. 185',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'resolucao 185; solicitar habilitacao; habilitacao das reclamadas; habilitacao de todas as reclamadas',
          },
        ],
      },
      acoes: [btnPet('Hab. indiv. 185')],
    },
    {
      id: 'pet_analise_doc_tardio_434',
      grupo: 'analise',
      nome: 'Análise: Documentos tardios/extemporâneos (art. 434 CPC) em Conhecimento -> Petição Art. 434 tardios',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'art. 434; artigo 434; documentos extemporaneos; juntada tardia',
          },
        ],
      },
      acoes: [btnPet('Art. 434 tardios')],
    },
    {
      id: 'pet_analise_cert_juizo_univ',
      grupo: 'analise',
      nome: 'Análise: Certidão de crédito / Juízo universal em Execução -> Petição Cert. juízo univ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'certidao de credito; habilitacao de credito; juizo universal; recuperacao judicial; massa falida',
          },
        ],
      },
      acoes: [btnPet('Cert. juízo univ.')],
    },
    {
      id: 'pet_analise_indicios_ativ',
      grupo: 'analise',
      nome: 'Análise: Penhora no faturamento / boca do caixa em Execução -> Petição Indícios ativ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'penhora no faturamento; penhora de faturamento; penhora sobre faturamento; boca do caixa',
          },
        ],
      },
      acoes: [btnPet('Indícios ativ.')],
    },
    {
      id: 'pet_analise_tema75',
      grupo: 'analise',
      nome: 'Análise: Diligência genérica / Tema 75 em Execução -> Petição Indef. Tema 75',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'tema 75; quebra de sigilo fiscal; operadoras de telefonia',
          },
        ],
      },
      acoes: [btnPet('Indef. Tema 75')],
    },
    {
      id: 'pet_analise_sisbajud_argos',
      grupo: 'analise',
      nome: 'Análise: Pesquisa SISBAJUD + ARGOS em Execução -> Petição SISBAJUD ARGOS',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_todos', valor: 'sisbajud; argos' },
        ],
      },
      acoes: [btnPet('SISBAJUD ARGOS')],
    },
    {
      id: 'pet_analise_susp_autos_princ',
      grupo: 'analise',
      nome: 'Análise: Suspensão/Sobrestamento (autos principais em Execução) -> Petição Susp. autos princ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'autos principais; processo principal' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'suspens; sobrest; aguardar retorno' },
        ],
      },
      acoes: [btnPet('Susp. autos princ.')],
    },
    {
      id: 'pet_analise_acordo_padrao',
      grupo: 'analise',
      nome: 'Análise: Homologação de acordo padrão -> Petição Acordo padrão',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'homologacao de acordo; homologacao do acordo; minuta de acordo',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'parcial' },
          { campo: 'texto', op: 'nao_contem', valor: 'extrajudicial' },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
        ],
      },
      acoes: [btnPet('Acordo padrão')],
    },
    {
      id: 'pet_analise_doc_novo_rda',
      grupo: 'analise',
      nome: 'Análise: Documento novo em Conhecimento -> Petição Doc. novo Rda',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'documento novo; documentos novos; juntada de documento novo',
          },
        ],
      },
      acoes: [btnPet('Doc. novo Rda')],
    },
    {
      id: 'pet_analise_urgencia_perito',
      grupo: 'analise',
      nome: 'Análise: Urgência / cobrança de laudo ao perito -> Petição Urgência perito',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor:
              'urgencia perito; perito em atraso; laudo em atraso; intimacao urgente do perito; cobranca de laudo',
          },
        ],
      },
      acoes: [btnPet('Urgência perito')],
    },
    {
      id: 'pet_analise_atraso_multa_5d',
      grupo: 'analise',
      nome: 'Análise: Atraso ínfimo / multa de parcela (< 5 dias) -> Petição Atraso <5d',
      analise: {
        combinador: 'OU',
        condicoes: [
          { campo: 'texto', op: 'contem_qualquer', valor: 'atraso infimo; demora insignificante' },
          {
            combinador: 'E',
            condicoes: [
              { campo: 'texto', op: 'contem_todos', valor: 'multa; parcela' },
              {
                campo: 'texto',
                op: 'contem_qualquer',
                valor: 'paga com atraso; quitada com atraso; atraso inferior a 5',
              },
            ],
          },
        ],
      },
      acoes: [btnPet('Atraso <5d')],
    },
    {
      id: 'pet_analise_planilha_2d',
      grupo: 'analise',
      nome: 'Análise: Ausência de planilha detalhada de cálculos em Liquidação -> Petição Planilha 2d',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'planilha detalhada de calculos; ausencia de planilha; sem planilha de calculos',
          },
        ],
      },
      acoes: [btnPet('Planilha 2d')],
    },
    {
      id: 'pet_analise_ja_decidido_836',
      grupo: 'analise',
      nome: 'Análise: Reconsideração / reiteração de pedido já decidido (art. 836 CLT) -> Petição Já decidido (836)',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'pedido de reconsideracao; requer a reconsideracao; reitera o pedido',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'arquivamento' },
        ],
      },
      acoes: [btnPet('Já decidido (836)')],
    },
  ];
}

export const REGRAS_PRONTAS_PETICAO: readonly RegraPeticao[] = criarRegrasProntasPeticao();

export function obterRegrasDoGrupo(
  grupoId?: GrupoPeticaoId | 'todos',
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): RegraPeticao[] {
  if (!grupoId || grupoId === 'todos') return [...catalogo];
  return catalogo.filter((r) => r.grupo === grupoId);
}

export function obterRegraPorId(
  id: string,
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): RegraPeticao | null {
  return catalogo.find((r) => r.id === id) ?? null;
}

export function avaliarGrupoPeticao(
  grupoId: GrupoPeticaoId | 'todos',
  ctx: ContextoPeticao,
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): ResultadoAvaliacaoPeticao {
  const lista = obterRegrasDoGrupo(grupoId, catalogo);
  for (const regra of lista) {
    if (avaliarAnalise(ctx, regra.analise)) {
      return {
        casou: true,
        regra,
        acoes: regra.acoes.map((a) => ({ ...a })),
      };
    }
  }
  return { casou: false, regra: null, acoes: [] };
}

export function avaliarRegrasPeticao(
  ctx: ContextoPeticao,
  opts: { grupo?: GrupoPeticaoId | 'todos'; catalogo?: readonly RegraPeticao[] } = {},
): ResultadoAvaliacaoPeticao {
  return avaliarGrupoPeticao(opts.grupo ?? 'todos', ctx, opts.catalogo ?? REGRAS_PRONTAS_PETICAO);
}
