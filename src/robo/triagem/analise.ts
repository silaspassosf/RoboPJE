import { detectarRegionalAtual } from '@/core/config/regionais';

/**
 * Motor puro de análise de Triagem Inicial (blocos B1..B14, relatório GIGS,
 * árvore de prioridade de buckets e decisão de citação) — ZERO DOM, ZERO I/O.
 * Portado de `Script/pjeactions/triagem_rotina.js` para TypeScript strict.
 */

export interface ParametrosMonetariosTriagem {
  salarioMinimo: number;
  multiplicadorAlcada: number;
  multiplicadorSumarissimo: number;
}

export interface LimitesRitoTriagem {
  salarioMinimo: number;
  alcadaMax: number;
  sumarissimoMax: number;
}

export const SALARIO_MINIMO_PADRAO = 1622.0;
export const MULTIPLICADOR_ALCADA_PADRAO = 2;
export const MULTIPLICADOR_SUMARISSIMO_PADRAO = 40;

export const PARAMETROS_MONETARIOS_PADRAO: ParametrosMonetariosTriagem = {
  salarioMinimo: SALARIO_MINIMO_PADRAO,
  multiplicadorAlcada: MULTIPLICADOR_ALCADA_PADRAO,
  multiplicadorSumarissimo: MULTIPLICADOR_SUMARISSIMO_PADRAO,
};

export function calcularLimitesRito(
  params: Partial<ParametrosMonetariosTriagem> = {},
): LimitesRitoTriagem {
  const salarioMinimo = params.salarioMinimo ?? PARAMETROS_MONETARIOS_PADRAO.salarioMinimo;
  const multAlcada = params.multiplicadorAlcada ?? PARAMETROS_MONETARIOS_PADRAO.multiplicadorAlcada;
  const multSum = params.multiplicadorSumarissimo ?? PARAMETROS_MONETARIOS_PADRAO.multiplicadorSumarissimo;
  return {
    salarioMinimo,
    alcadaMax: salarioMinimo * multAlcada,
    sumarissimoMax: salarioMinimo * multSum,
  };
}

export type FaixaCep = readonly [number, number];

// Faixas oficiais de CEP do TRT-2 (São Paulo)
export const ZONA_SUL_CEPS: readonly FaixaCep[] = [
  [4307000, 4314999],
  [4316000, 4477999],
  [4603000, 4620999],
  [4624000, 4703999],
  [4708000, 4967999],
  [5640000, 5642999],
  [5657000, 5665999],
  [5692000, 5692999],
  [5703000, 5743999],
  [5745000, 5750999],
  [5752000, 5895999],
];

export const ZONA_LESTE_CEPS: readonly FaixaCep[] = [
  [3125000, 3147999],
  [3150000, 3156999],
  [3201000, 3216999],
  [3220000, 3221999],
  [3224000, 3224999],
  [3226000, 3272999],
  [3275000, 3295999],
  [3317000, 3317999],
  [3333000, 3333999],
  [3335000, 3335999],
  [3337000, 3338999],
  [3374000, 3390999],
  [3402000, 3989999],
  [8010000, 8491999],
];

export const RUI_BARBOSA_CEPS: readonly FaixaCep[] = [
  [1001000, 1553999],
  [3001000, 3124999],
  [3149000, 3149999],
  [3157000, 3195999],
  [3222000, 3223999],
  [3225000, 3225999],
  [3273000, 3274999],
  [3301000, 3316999],
  [3318000, 3332999],
  [3334000, 3334999],
  [3336000, 3336999],
  [3340000, 3373999],
  [3401000, 3401999],
  [4001000, 4306999],
  [4315000, 4315999],
  [4501000, 4602999],
  [4621000, 4623999],
  [4704000, 4707999],
  [5001000, 5095999],
  [5102000, 5109999],
  [5114000, 5118999],
  [5301000, 5338999],
  [5343000, 5348999],
  [5401000, 5477999],
  [2001000, 2998999],
  [5101000, 5101999],
  [5110000, 5110999],
  [5112000, 5113999],
  [5119000, 5289999],
  [5339000, 5340999],
  [5350000, 5399999],
  [5501000, 5639999],
  [5650000, 5656999],
  [5670000, 5691999],
  [5693000, 5693999],
];

export type FluxoTriagemId =
  | 'b2_incompetencia'
  | 'e_menor'
  | 'c_pedidos'
  | 'd_docs'
  | 'b6_tutela'
  | 'carta_precatoria'
  | 'bucket_d'
  | 'bucket_a'
  | 'bucket_b'
  | 'bucket_c';

export type BucketNormalTriagem = 'carta_precatoria' | 'bucket_d' | 'bucket_a' | 'bucket_b' | 'bucket_c';

export type DespachoTriagemChave = 'ato_100' | 'ato_v100' | 'ato_vpp' | 'ato_unap';

export type PecTriagemChave = 'pec_ord' | 'pec_ordv' | 'pec_sum' | 'pec_sumv';

export type ModoCitacaoTriagem = 'todos_domicilio' | 'misto_domicilio_correio' | 'todos_correio';

export interface ClassificacaoCep {
  cep: string;
  num: number;
  zonaSul: boolean;
  foro: string;
  faixa?: FaixaCep;
}

export interface EnderecoParteTriagem {
  logradouro?: string | null;
  numero?: string | null;
  bairro?: string | null;
  municipio?: string | null;
  cidade?: string | null;
  uf?: string | null;
  estado?: string | { sigla?: string | null; nome?: string | null } | null;
  nroCep?: string | null;
  cep?: string | null;
}

export interface ParteTriagem {
  id?: number | string;
  idPessoa?: number | string;
  idParte?: number | string;
  idParticipante?: number | string;
  nome?: string | null;
  documento?: string | null;
  cpfCnpj?: string | null;
  numeroDocumento?: string | null;
  tipoPessoa?: string | null;
  tipo?: string | null;
  dataNascimento?: string | Date | null;
  nascimento?: string | Date | null;
  endereco?: EnderecoParteTriagem | null;
  enderecos?: readonly EnderecoParteTriagem[] | null;
  nroCep?: string | null;
  cep?: string | null;
  domicilioEletronico?: boolean | null;
  possuiDomicilioEletronico?: boolean | null;
}

export interface AnexoTriagem {
  id?: number | string | null;
  tipo?: string | null;
  tipoDocumento?: string | null;
  titulo?: string | null;
  descricao?: string | null;
}

export interface AudienciaTriagem {
  status?: string | null;
  statusDescricao?: string | null;
  situacao?: string | null;
  dataInicio?: string | null;
  dataHoraInicio?: string | null;
  data?: string | null;
  dataAudiencia?: string | null;
}

export interface ProcessoAssociadoTriagem {
  id?: number | string;
  idProcesso?: number | string;
  numero?: string | null;
  numeroCnj?: string | null;
  numeroProcesso?: string | null;
  num?: string | null;
  situacao?: string | null;
  status?: string | null;
  fase?: string | null;
  tipoConexao?: string | null;
}

export interface ProcessoTriagem {
  id?: number | string;
  numero?: string | null;
  numeroProcesso?: string | null;
  numeroProcessoReferencia?: string | null;
  classeJudicial?: { sigla?: string | null; descricao?: string | null } | null;
  siglaClasse?: string | null;
  valorDaCausa?: number | string | null;
  valorCausa?: number | string | null;
  segredoJustica?: boolean | null;
  segredoDeJustica?: boolean | null;
  juizoDigital?: boolean | null;
  processosAssociados?: readonly ProcessoAssociadoTriagem[] | null;
  associados?: readonly ProcessoAssociadoTriagem[] | null;
  dataProximaAudiencia?: string | null;
}

export interface EntradaTriagemInicial {
  idProcesso?: number | string;
  processo?: ProcessoTriagem;
  ativos?: readonly ParteTriagem[];
  passivos?: readonly ParteTriagem[];
  textoInicial?: string;
  anexosIniciais?: readonly AnexoTriagem[];
  /** Conteúdos já extraídos de procurações para o fallback do B1 (identidade dentro da procuração). */
  textosAnexosProcuracao?: readonly string[];
  audiencias?: readonly AudienciaTriagem[];
  /** Processos associados/prevenção retornados por `/processos/id/{id}/associados`. */
  associadosSistema?: readonly ProcessoAssociadoTriagem[];
  parametrosMonetarios?: Partial<ParametrosMonetariosTriagem>;
  /** Data de referência para cálculo de idade (útil em testes determinísticos). */
  dataReferencia?: Date;
}

export interface ClassificacaoBucketEntrada {
  flags: Iterable<string>;
  ehCartaPrecatoria?: boolean;
  ehHte?: boolean;
  temAudiencia: boolean;
  juizo100: boolean;
  dataAudiencia?: string | Date | null;
  modoCitacao?: ModoCitacaoTriagem;
}

export interface ClassificacaoBucketResultado {
  bucketNormal: BucketNormalTriagem;
  fluxoPrincipal: FluxoTriagemId;
  fluxoExplicito: string;
  ehAlertaImpeditivo: boolean;
  diaSemana: number | null;
  isSegTerSex: boolean;
  despachoRecomendado: DespachoTriagemChave | null;
  movimentarAgAud: boolean;
}

export interface ResultadoTriagemInicial {
  idProcesso: string;
  numero: string;
  classeSigla: string;
  valorCausa: number;
  limitesRito: LimitesRitoTriagem;
  ehAlcada: boolean;
  juizo100: boolean;
  temAudiencia: boolean;
  dataAudiencia: string;
  passivos: readonly ParteTriagem[];
  bucketNormal: BucketNormalTriagem;
  fluxoPrincipal: FluxoTriagemId;
  fluxoExplicito: string;
  despachoRecomendado: DespachoTriagemChave | null;
  movimentarAgAud: boolean;
  flags: string[];
  alertas: string[];
  okItens: string[];
  competencia: string;
  relatorio: string;
  resumo: string;
}

export interface TextosComentarioCitacaoTriagem {
  todosDomicilio?: string;
  mistoDomicilioCorreio?: string;
  todosCorreio?: string;
}

export interface EntradaCitacaoTriagem {
  passivos: readonly ParteTriagem[];
  tipoClasse?: string | null;
  dataAudiencia?: string | Date | null;
  /** Prefixo opcional do responsável no comentário GIGS (se omitido, usa `detectarRegionalAtual().usuarioPadrao`). */
  responsavel?: string;
  /** Textos customizados de comentário GIGS por modo de citação (configuráveis em ⚙️ Config da Triagem). */
  textosComentario?: TextosComentarioCitacaoTriagem;
}

export interface DecisaoCitacaoTriagem {
  sucesso: boolean;
  rito: 'sum' | 'ord';
  modoCitacao: ModoCitacaoTriagem;
  pecModelo: PecTriagemChave;
  executarPec: boolean;
  comentarioGigs: string;
  comDomicilio: number;
  semDomicilio: number;
  total: number;
  diaSemana: number | null;
  isSegTerSex: boolean;
}

export function normTriagem(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function cepEmFaixas(cepNum: number, faixas: readonly FaixaCep[]): FaixaCep | null {
  for (const faixa of faixas) {
    if (cepNum >= faixa[0] && cepNum <= faixa[1]) return faixa;
  }
  return null;
}

export function classificarForoCep(cepStr: unknown): ClassificacaoCep | null {
  const dig = String(cepStr ?? '').replace(/\D/g, '');
  if (dig.length !== 8) return null;
  const num = Number.parseInt(dig, 10);
  const cep = `${dig.slice(0, 2)}.${dig.slice(2, 5)}-${dig.slice(5)}`;
  const zs = cepEmFaixas(num, ZONA_SUL_CEPS);
  if (zs) return { cep, num, zonaSul: true, foro: 'Zona Sul', faixa: zs };
  if (cepEmFaixas(num, ZONA_LESTE_CEPS)) return { cep, num, zonaSul: false, foro: 'Zona Leste' };
  if (cepEmFaixas(num, RUI_BARBOSA_CEPS)) return { cep, num, zonaSul: false, foro: 'Fórum Ruy Barbosa' };
  return { cep, num, zonaSul: false, foro: 'Outro município / fora de SP-ZS' };
}

export function parseDataTriagem(val: unknown): Date | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  const s = String(val).trim();
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) return new Date(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
  const mBr = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (mBr) return new Date(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
  return null;
}

/** 0=seg .. 6=dom (convenção Python `date.weekday()`). */
export function diaSemanaTriagem(val: unknown): number | null {
  const dt = parseDataTriagem(val);
  if (!dt) return null;
  return (dt.getDay() + 6) % 7;
}

export function ehDiaSegTerSex(diaSemana: number | null): boolean {
  return diaSemana === 0 || diaSemana === 1 || diaSemana === 4;
}

export function calcularIdadeAnos(dataNasc: unknown, dataReferencia: Date = new Date()): number | null {
  const d = parseDataTriagem(dataNasc);
  if (!d) return null;
  let idade = dataReferencia.getFullYear() - d.getFullYear();
  const mDiff = dataReferencia.getMonth() - d.getMonth();
  if (mDiff < 0 || (mDiff === 0 && dataReferencia.getDate() < d.getDate())) {
    idade--;
  }
  return idade;
}

export function extrairCepParte(parte: ParteTriagem | undefined | null): string {
  if (!parte || typeof parte !== 'object') return '';
  const end = parte.endereco ?? (Array.isArray(parte.enderecos) ? parte.enderecos[0] : null) ?? {};
  return String(end.nroCep ?? end.cep ?? parte.nroCep ?? parte.cep ?? '').replace(/\D/g, '');
}

export function extrairDocParte(parte: ParteTriagem | undefined | null): string {
  if (!parte || typeof parte !== 'object') return '';
  return String(parte.documento ?? parte.cpfCnpj ?? parte.numeroDocumento ?? '').replace(/\D/g, '');
}

export function ehPjdpParte(parte: ParteTriagem | undefined | null): boolean {
  if (!parte || typeof parte !== 'object') return false;
  const tipoPessoa = normTriagem(parte.tipoPessoa ?? parte.tipo);
  if (
    tipoPessoa.includes('direito publico') ||
    tipoPessoa.includes('autoridade') ||
    tipoPessoa.includes('ente publico')
  ) {
    return true;
  }
  const nome = normTriagem(parte.nome);
  return /\b(uniao federal|estado de sao paulo|fazenda publica|municipio de|prefeitura municipal|autarquia|fundacao publica|inss|instituto nacional do seguro social|universidade de sao paulo|usp|unesp|unicamp|hospital das clinicas|detran|der|febem|fundacao casa)\b/.test(
    nome,
  );
}

export function descreverFluxoTriagem(
  fluxoId: string,
  opts: { juizo100?: boolean; temAudiencia?: boolean } = {},
): string {
  const juizo100 = Boolean(opts.juizo100);
  const temAud = Boolean(opts.temAudiencia);
  const modDig = juizo100 ? '100% Digital' : 'Presencial/Híbrida';
  switch (fluxoId) {
    case 'bucket_a':
      return `${modDig} - Marcada nova Audiência - Despachado e feita a citação`;
    case 'bucket_b':
      return '100% Digital - Audiência já designada - Despachado e feita a citação';
    case 'bucket_c':
      return 'Presencial/Híbrida - Audiência já designada - Feita a citação e despacho/movimento';
    case 'b2_incompetencia':
      return 'Incompetência Territorial detectada - Relatório salvo em GIGS (sem audiência/citação)';
    case 'e_menor':
      return 'Menor de Idade (MPT) - Relatório salvo em GIGS (intimar MPT)';
    case 'c_pedidos':
      return 'Pedidos Não Liquidados - Relatório salvo em GIGS';
    case 'd_docs':
      return 'Não achou documento essencial (procuração/identidade) - Relatório salvo em GIGS';
    case 'b6_tutela':
      return 'Tutela Provisória / Liminar detectada - Relatório salvo em GIGS (encaminhar para despacho)';
    case 'litispendencia':
      return 'Constou Litispendência / Prevenção - Relatório salvo em GIGS';
    case 'carta_precatoria':
      return 'Carta Precatória - Relatório salvo em GIGS';
    case 'bucket_d':
      return 'HTE (Homologação de Transação) - Relatório salvo em GIGS';
    default:
      return `${modDig} - ${temAud ? 'Com audiência' : 'Sem audiência'} (${fluxoId})`;
  }
}

/**
 * Árvore de prioridade da Triagem:
 * 1) Alertas impeditivos: `b2_incompetencia` -> `e_menor` -> `c_pedidos` -> `d_docs` -> `b6_tutela`
 * 2) Classes especiais: `carta_precatoria`, `bucket_d` (HTE)
 * 3) Buckets normais: `bucket_a` (sem aud) / `bucket_b` (com aud + 100% digital) / `bucket_c` (com aud presencial)
 * 4) Regra de dia da semana (seg/ter/sex vs qua/qui) para escolha do despacho e movimento Ag Aud.
 */
export function classificarBucketTriagem(entrada: ClassificacaoBucketEntrada): ClassificacaoBucketResultado {
  const flags = new Set(Array.from(entrada.flags).map(normTriagem));
  const ehCP = Boolean(entrada.ehCartaPrecatoria || flags.has('carta_precatoria'));
  const ehHTE = Boolean(entrada.ehHte || flags.has('bucket_d'));

  let bucketNormal: BucketNormalTriagem = 'bucket_c';
  if (ehCP) bucketNormal = 'carta_precatoria';
  else if (ehHTE) bucketNormal = 'bucket_d';
  else if (!entrada.temAudiencia) bucketNormal = 'bucket_a';
  else if (entrada.juizo100) bucketNormal = 'bucket_b';
  else bucketNormal = 'bucket_c';

  let fluxoPrincipal: FluxoTriagemId = bucketNormal;
  let ehAlertaImpeditivo = false;
  if (flags.has('b2_incompetencia')) {
    fluxoPrincipal = 'b2_incompetencia';
    ehAlertaImpeditivo = true;
  } else if (flags.has('e_menor')) {
    fluxoPrincipal = 'e_menor';
    ehAlertaImpeditivo = true;
  } else if (flags.has('c_pedidos')) {
    fluxoPrincipal = 'c_pedidos';
    ehAlertaImpeditivo = true;
  } else if (flags.has('d_docs')) {
    fluxoPrincipal = 'd_docs';
    ehAlertaImpeditivo = true;
  } else if (flags.has('b6_tutela')) {
    fluxoPrincipal = 'b6_tutela';
    ehAlertaImpeditivo = true;
  }

  const diaSemana = diaSemanaTriagem(entrada.dataAudiencia);
  const isSegTerSex = ehDiaSegTerSex(diaSemana);

  let despachoRecomendado: DespachoTriagemChave | null = null;
  let movimentarAgAud = false;

  if (!ehAlertaImpeditivo) {
    if (fluxoPrincipal === 'bucket_b') {
      despachoRecomendado = isSegTerSex ? 'ato_v100' : 'ato_100';
    } else if (fluxoPrincipal === 'bucket_c') {
      if (isSegTerSex) {
        despachoRecomendado = 'ato_vpp';
      } else {
        despachoRecomendado = null;
        movimentarAgAud = !entrada.modoCitacao || entrada.modoCitacao === 'todos_domicilio';
      }
    } else if (fluxoPrincipal === 'bucket_a') {
      if (entrada.juizo100) {
        despachoRecomendado = isSegTerSex ? 'ato_v100' : 'ato_100';
      } else {
        despachoRecomendado = isSegTerSex ? 'ato_vpp' : 'ato_unap';
      }
    }
  }

  return {
    bucketNormal,
    fluxoPrincipal,
    fluxoExplicito: descreverFluxoTriagem(fluxoPrincipal, {
      juizo100: entrada.juizo100,
      temAudiencia: entrada.temAudiencia,
    }),
    ehAlertaImpeditivo,
    diaSemana,
    isSegTerSex,
    despachoRecomendado,
    movimentarAgAud,
  };
}

export function formatarRelatorioTriagem(dados: {
  competencia: string;
  alertas: readonly string[];
  okItens: readonly string[];
}): string {
  const linhas = [
    '[COMPETENCIA]',
    dados.competencia,
    '',
    '[Alertas]',
    ...(dados.alertas.length ? dados.alertas.map((a) => `- ${a}`) : ['- nenhum alerta identificado']),
    '',
    '[ITENS OK]',
    ...(dados.okItens.length ? dados.okItens.map((o) => `- ${o}`) : ['- nenhum item concluído com OK/INFO']),
  ];
  return linhas.join('\n');
}

function extrairDataAudiencia(a: AudienciaTriagem | null | undefined): string {
  if (!a) return '';
  return String(a.dataInicio ?? a.dataHoraInicio ?? a.data ?? a.dataAudiencia ?? '');
}

/**
 * Executa a análise pura completa dos blocos B1 a B14 da Triagem Inicial.
 */
export function analisarTriagemInicial(entrada: EntradaTriagemInicial): ResultadoTriagemInicial {
  const proc = entrada.processo ?? {};
  const ativos = entrada.ativos ?? [];
  const passivos = entrada.passivos ?? [];
  const textoInicial = String(entrada.textoInicial ?? '');
  const textoNorm = normTriagem(textoInicial);
  const anexosIniciais = entrada.anexosIniciais ?? [];
  const limitesRito = calcularLimitesRito(entrada.parametrosMonetarios);
  const dataRef = entrada.dataReferencia ?? new Date();

  const alertas: string[] = [];
  const okItens: string[] = [];
  const flags = new Set<string>();

  // ── B1: Documentos essenciais ──────────────────────────────────────────────
  const reProc = /\b(procuracao|substabelecimento|mandato)\b/;
  const reIdTit =
    /\b(rg|cnh|cpf|ctps|identidade|documento pessoal|doc pessoal|doc\.?\s*pessoal|documento de identificacao|carteira de trabalho|identificacao|comprovante de residencia|documentos pessoais)\b/;
  const reIdConteudo =
    /\b(carteira de identidade|registro geral|carteira nacional de habilitacao|cnh|orgao expedidor|ssp\s*[/-]?\s*[a-z]{2}|detran|filiacao|naturalidade|carteira de trabalho|ctps|documento de identificacao)\b/;

  let temProcuracao = false;
  let temIdentidade = false;
  for (const a of anexosIniciais) {
    const rot = normTriagem(`${a.tipo ?? a.tipoDocumento ?? ''} ${a.titulo ?? a.descricao ?? ''}`);
    if (reProc.test(rot)) temProcuracao = true;
    if (reIdTit.test(rot)) temIdentidade = true;
  }

  if (temProcuracao && !temIdentidade && entrada.textosAnexosProcuracao?.length) {
    for (const txtAnx of entrada.textosAnexosProcuracao) {
      if (reIdConteudo.test(normTriagem(txtAnx))) {
        temIdentidade = true;
        break;
      }
    }
  }

  if (!temProcuracao || !temIdentidade) {
    const faltando: string[] = [];
    if (!temProcuracao) faltando.push('procuração');
    if (!temIdentidade) faltando.push('documento de identidade');
    alertas.push(`Documentos essenciais: faltando ${faltando.join(' e ')}`);
    flags.add('d_docs');
  } else {
    okItens.push('Documentos essenciais: procuração e identidade presentes');
  }

  // ── B2: Competência territorial por CEP ────────────────────────────────────
  const cepsTexto: ClassificacaoCep[] = [];
  const reCep = /\b(\d{2}\.?\d{3}-?\d{3})\b/g;
  let mCep: RegExpExecArray | null;
  while ((mCep = reCep.exec(textoInicial)) !== null) {
    const cl = classificarForoCep(mCep[1]);
    if (cl) cepsTexto.push(cl);
  }

  const cepAutorDig = extrairCepParte(ativos[0]);
  const cepAutor = cepAutorDig ? classificarForoCep(cepAutorDig) : null;
  const cepsReus = passivos
    .map((p) => extrairCepParte(p))
    .filter(Boolean)
    .map((c) => classificarForoCep(c))
    .filter((c): c is ClassificacaoCep => c !== null);

  const algumZsTexto = cepsTexto.find((c) => c.zonaSul);
  const algumZsReu = cepsReus.find((c) => c.zonaSul);
  let competenciaLinha = '';

  if (algumZsTexto) {
    competenciaLinha = `CEP: ${algumZsTexto.cep} (${algumZsTexto.num}) - Zona Sul [petição inicial]`;
  } else if (algumZsReu) {
    competenciaLinha = `CEP: ${algumZsReu.cep} (${algumZsReu.num}) - Zona Sul [reclamada]`;
  } else if (cepAutor?.zonaSul) {
    competenciaLinha = `CEP: ${cepAutor.cep} (${cepAutor.num}) - Zona Sul [domicílio do reclamante]`;
    alertas.unshift('Competência territorial: domicílio do reclamante como referência subsidiária (art. 651 §3º CLT)');
    flags.add('domicilio_autor');
  } else {
    const ref = cepsReus[0] ?? cepsTexto[0] ?? cepAutor;
    competenciaLinha = ref
      ? `CEP: ALERTA - Zona Sul não detectado - CEP ${ref.cep} (${ref.foro})`
      : 'CEP: ALERTA - Zona Sul não detectado - nenhum CEP identificado';
    alertas.push(`Incompetência territorial: ${competenciaLinha}`);
    flags.add('b2_incompetencia');
  }

  // ── B12 (Endereço do reclamante) ───────────────────────────────────────────
  const rec1: ParteTriagem = ativos[0] ?? {};
  const endRecObj: EnderecoParteTriagem =
    rec1.endereco ?? (Array.isArray(rec1.enderecos) ? rec1.enderecos[0] : null) ?? {};
  const ufRec =
    endRecObj.uf ||
    (endRecObj.estado && typeof endRecObj.estado === 'object'
      ? (endRecObj.estado.sigla ?? endRecObj.estado.nome ?? '')
      : (endRecObj.estado ?? ''));
  const endRecPartes = [
    endRecObj.logradouro,
    endRecObj.numero,
    endRecObj.bairro,
    endRecObj.municipio ?? endRecObj.cidade,
    ufRec,
  ]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);

  if (cepAutor) {
    okItens.push(
      `Endereço do reclamante: ${endRecPartes.length ? `${endRecPartes.join(', ')} - ` : ''}CEP ${cepAutor.cep} (${cepAutor.foro})`,
    );
  } else if (endRecPartes.length) {
    okItens.push(`Endereço do reclamante: ${endRecPartes.join(', ')}`);
  } else {
    okItens.push('Endereço do reclamante: não identificado na capa');
  }

  // ── B3: Partes (menor de idade / PJDP) ─────────────────────────────────────
  const rec1Nome = String(rec1.nome ?? '').trim();
  const rec1Doc = extrairDocParte(rec1);
  if (rec1Nome) {
    okItens.push(`Partes: reclamante: ${rec1Nome}${rec1Doc ? ` | CPF/Doc: ${rec1Doc}` : ''}`);
  } else {
    okItens.push('Partes: reclamante não identificado na capa');
  }

  const idadeAutor = calcularIdadeAnos(rec1.dataNascimento ?? rec1.nascimento, dataRef);
  const menorNoTexto =
    /\b(menor de idade|menor impubere|menor pubere|assistido por sua mae|representado por sua mae|estatuto da crianca)\b/.test(
      textoNorm,
    );
  if ((idadeAutor !== null && idadeAutor < 18) || menorNoTexto) {
    alertas.push(
      `Partes: reclamante menor de idade${idadeAutor !== null ? ` (${idadeAutor} anos)` : ''}; intimar MPT custos legis`,
    );
    flags.add('e_menor');
  }

  const pjdps = passivos.filter(ehPjdpParte);
  if (pjdps.length) {
    alertas.push(`Partes: PJDP no polo passivo (${pjdps.map((p) => p.nome ?? '(sem nome)').join(', ')})`);
    flags.add('pjdp');
  } else {
    okItens.push('Partes: sem PJDP ou menor de idade no polo');
  }

  // ── B4: Segredo de justiça ─────────────────────────────────────────────────
  const segredoCapa = Boolean(proc.segredoJustica || proc.segredoDeJustica);
  const segredoTexto = /\b(segredo de justica|tramitacao em segredo|sigilo processual)\b/.test(textoNorm);
  if (segredoCapa || segredoTexto) {
    alertas.push(`Segredo de justiça: ${segredoCapa ? 'ativo na capa' : 'requerido na inicial'}`);
    flags.add('segredo');
  } else {
    okItens.push('Segredo de justiça: não requerido / inativo');
  }

  // ── B5: Reclamadas ─────────────────────────────────────────────────────────
  if (passivos.length) {
    const listaRec = passivos
      .map((p) => {
        const nm = String(p.nome ?? '').trim() || '(sem nome)';
        const dc = extrairDocParte(p);
        return dc ? `${nm} (${dc})` : nm;
      })
      .join('; ');
    okItens.push(`Reclamadas: ${passivos.length} no polo passivo: ${listaRec}`);
  } else {
    alertas.push('Reclamadas: nenhuma reclamada identificada no polo passivo');
  }

  // ── B11: Responsabilidade subsidiária / solidária (paridade com fluxos/triagem/regras.py) ──
  const nRec = passivos.length;
  const tipoResp =
    /\b(responsabilidade\s+subsidiaria|subsidiariamente\s+responsaveis?|responsabilizacao\s+subsidiaria|condenacao\s+subsidiaria|devedoras?\s+subsidiar|respondam?\s+subsidiariamente)\b/.test(
      textoNorm,
    )
      ? 'subsidiaria'
      : /\b(responsabilidade\s+solidaria|solidariamente\s+(?:responsaveis?|condena)|condenacao\s+solidar|devedoras?\s+solidar|respondam?\s+solidariamente)\b/.test(
            textoNorm,
          )
        ? 'solidaria'
        : 'subsidiaria/solidaria';

  let temPedidoResp =
    /\b(responsabilidade\s+(?:subsidiaria|solidaria)|responsabilizacao\s+subsidiaria|solidariamente\s+(?:responsaveis?|condena)|subsidiariamente\s+responsaveis?|condenacao\s+(?:subsidiaria|solidar)|devedoras?\s+(?:solidar|subsidiar)|respondam?\s+(?:solidariamente|subsidiariamente)|grupo\s+economico|tomadora\s+d[eo]s?\s+servicos?)\b/.test(
      textoNorm,
    );

  if (!temPedidoResp && nRec >= 2) {
    const reRecOrd = /\b(?:primeira|segunda|terceira|demais|todas?\s+as?|2[aª]|3[aª])\s+reclamad[ao]\b/g;
    let mRec: RegExpExecArray | null;
    while ((mRec = reRecOrd.exec(textoNorm)) !== null) {
      const janela = textoNorm.slice(Math.max(0, mRec.index - 400), mRec.index + mRec[0].length + 400);
      if (/\b(responsabilid|devedora|solidar|subsidiar|prestadora\s+de\s+servico|tomadora)\b/.test(janela)) {
        temPedidoResp = true;
        break;
      }
    }
  }

  const temCausaResp =
    /\b(tomador[a]?\s+d[eo]s?\s+servicos?|terceirizacao|prestacao\s+de\s+servicos?|grupo\s+economico|subempreitada|terceirizad[ao]|prestadora\s+(?:de\s+)?servicos?|soci[ao][- ]proprietari|soci[ao][- ]gerente|dono\s+da\s+empresa|proprietari[ao]\s+d[ao]|empres[ao]\s+d[ao]\s+grupo|administrador[ao]|culpa\s+in\s+eligendo|culpa\s+in\s+vigilando)\b/.test(
      textoNorm,
    );

  if (nRec <= 1) {
    if (tipoResp !== 'subsidiaria/solidaria') {
      alertas.push(`Responsabilidade subsidiária / solidária: 1 reclamada mas pedido de responsabilidade ${tipoResp}`);
      flags.add('responsabilidade');
    } else {
      okItens.push('Responsabilidade subsidiária / solidária: única reclamada, não aplicável');
    }
  } else if (!temPedidoResp) {
    alertas.push(`Responsabilidade subsidiária / solidária: ${nRec} reclamadas sem pedido de responsabilidade subsidiária/solidária`);
  } else if (!temCausaResp) {
    alertas.push(`Responsabilidade subsidiária / solidária: pedido de responsabilidade ${tipoResp} sem causa de pedir explícita (${nRec} reclamadas)`);
    flags.add('responsabilidade');
  } else {
    okItens.push(`Responsabilidade subsidiária / solidária: ${nRec} reclamadas com pedido de responsabilidade ${tipoResp} e causa de pedir`);
    flags.add('responsabilidade');
  }

  // ── B6: Tutela provisória / liminar ────────────────────────────────────────
  const idxPedidosTut = Math.max(
    textoNorm.lastIndexOf('dos pedidos'),
    textoNorm.lastIndexOf('pedidos'),
    textoNorm.lastIndexOf('requerimentos'),
    textoNorm.length - 4000,
  );
  const secPedidosTut = textoNorm.slice(Math.max(0, idxPedidosTut));
  const cabecalhoTut = textoNorm.slice(0, 3000);
  const reTutela =
    /\b(tutela de urgencia|tutela urgencia|tutela antecipada|tutela provisoria|tutela de evidencia|tutela cautelar|medida liminar|pedido liminar|medida cautelar|medida de urgencia|tutela liminar|art\.?\s*300|art\.?\s*305|art\.?\s*311)\b/;
  if (reTutela.test(secPedidosTut) || reTutela.test(cabecalhoTut)) {
    alertas.push('Tutela provisória: pedido de tutela provisória / liminar detectado; encaminhar para despacho');
    flags.add('b6_tutela');
  } else {
    okItens.push('Tutela provisória: não requerida');
  }

  // ── B7: Juízo 100% digital (paridade com fluxos/triagem/regras.py) ─────────
  const juizo100 = Boolean(proc.juizoDigital);
  const opoeDigital =
    /(discordanc[ai]|discorda|nao\s+concorda|nao\s+adere|nao\s+opta|se\s+opoe|oposicao|recusa)[^.\n]{0,80}juizo\s*100%?\s*digital|juizo\s*100%?\s*digital[^.\n]{0,80}(discordanc[ai]|discorda|nao\s+concorda|nao\s+adere|se\s+opoe|oposicao|recusa)/.test(
      textoNorm,
    );
  const pedidoDigital =
    /(adesao\s+ao\s+juizo\s*100%?\s*digital|manifestacao\s+de\s+adesao\s+ao\s+juizo\s*100%?\s*digital|requer(?:e|ido)?\s+o\s+juizo\s*100%?\s*digital|opta\s+pelo\s+juizo\s*100%?\s*digital|adere\s+ao\s+juizo\s*100%?\s*digital)/.test(
      textoNorm,
    );
  if (opoeDigital) {
    okItens.push('Juízo 100% digital: parte manifesta discordância na inicial (não quer)');
    flags.add('opoe_digital');
  } else if (pedidoDigital && !juizo100) {
    alertas.push('Juízo 100% digital: pedido expresso na inicial, mas processo não marcado na API');
    flags.add('digital_nao_marcado');
  } else {
    okItens.push(`Juízo 100% digital: ${juizo100 ? 'ativo' : 'inativo'}`);
  }

  // ── B8: Pedidos liquidados (art. 840 §1º CLT — paridade com fluxos/triagem/regras.py) ──
  const reSkipPedido =
    /atribui|nao inferior|valor da causa|valor atribuido|nao deve ser utiliz|fator limitador|estimativa|base de calculo/;
  const linhasInicial = textoInicial.split(/\r?\n/);
  const valoresLiquidados = new Set<string>();

  for (const linha of linhasInicial) {
    const ls = linha.trim();
    if (!ls) continue;
    const ln = normTriagem(ls);
    if (reSkipPedido.test(ln)) continue;
    const reVal = /R\$\s*([\d.]+,\d{2})/gi;
    let mv: RegExpExecArray | null;
    while ((mv = reVal.exec(ls)) !== null) {
      const valStr = mv[1] ?? '';
      const num = Number.parseFloat(valStr.replace(/\./g, '').replace(',', '.'));
      if (Number.isFinite(num) && num > 50) {
        valoresLiquidados.add(valStr);
      }
    }
  }

  // Fallback para textos sem quebras de linha (ex.: mocks em linha única)
  if (valoresLiquidados.size === 0 && linhasInicial.length <= 2) {
    const idxPedidos = Math.max(
      textoNorm.lastIndexOf('dos pedidos'),
      textoNorm.lastIndexOf('requerimentos finais'),
      textoNorm.lastIndexOf('requer a condenacao'),
      textoNorm.lastIndexOf('diante do exposto'),
    );
    const trechoPed =
      idxPedidos >= 0 && textoInicial.length - idxPedidos >= 200
        ? textoInicial.slice(idxPedidos)
        : textoInicial;
    const matches = trechoPed.match(/R\$\s*[\d.,]+/gi) ?? [];
    for (const m of matches) {
      const limpo = m.replace(/^R\$\s*/i, '');
      const num = Number.parseFloat(limpo.replace(/\./g, '').replace(',', '.'));
      if (!Number.isFinite(num) || num > 50) valoresLiquidados.add(limpo);
    }
  }

  if (valoresLiquidados.size === 0) {
    alertas.push('Pedidos liquidados: nenhum valor em R$ identificado na seção de pedidos (art. 840 §1º CLT)');
    flags.add('c_pedidos');
  } else {
    okItens.push(`Pedidos liquidados: ${valoresLiquidados.size} valor(es) identificado(s)`);
  }

  // ── B9: Pessoa física no polo passivo ──────────────────────────────────────
  const pfPassivo = passivos.filter((p) => extrairDocParte(p).length === 11);
  if (pfPassivo.length) {
    okItens.push(`Pessoa física no polo passivo: ${pfPassivo.map((p) => p.nome ?? '(sem nome)').join(', ')}`);
    flags.add('pessoa_fisica');
  } else {
    okItens.push('Pessoa física no polo passivo: nenhuma pessoa física no polo passivo');
  }

  // ── B10: Litispendência / prevenção (paridade com fluxos/triagem/regras.py) ──
  const assocSistemaBruto: ProcessoAssociadoTriagem[] = [
    ...(Array.isArray(entrada.associadosSistema) ? entrada.associadosSistema : []),
    ...(Array.isArray(proc.processosAssociados) ? proc.processosAssociados : []),
    ...(Array.isArray(proc.associados) ? proc.associados : []),
  ];
  const reCnj = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g;
  const numsSistema = new Set<string>();
  const detalhesSistema: string[] = [];
  for (const assoc of assocSistemaBruto) {
    if (!assoc || typeof assoc !== 'object') continue;
    const num = String(assoc.numero ?? assoc.numeroCnj ?? assoc.numeroProcesso ?? assoc.num ?? '').trim();
    if (/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(num) && !numsSistema.has(num)) {
      numsSistema.add(num);
      const extra = [assoc.situacao, assoc.status, assoc.fase].filter(Boolean).join(' / ');
      detalhesSistema.push(extra ? `${num} (${extra})` : num);
    }
  }
  const numRef = String(proc.numeroProcessoReferencia ?? '').trim();
  const numAtual = String(proc.numero ?? proc.numeroProcesso ?? '').trim();
  if (
    /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(numRef) &&
    numRef !== numAtual &&
    !numsSistema.has(numRef)
  ) {
    numsSistema.add(numRef);
    detalhesSistema.push(`${numRef} (processo referência)`);
  }

  const termosJuris = [
    'acordao',
    'ementa',
    'jurisprudencia',
    'precedente',
    'relator',
    'turma',
    'tst',
    'stj',
    'stf',
    'dejt',
    'sumula',
    'oj',
    'rot',
    'rorsum',
    'rr',
    'airr',
  ];
  const cnjsPeticao = new Set<string>();
  for (const linha of linhasInicial) {
    const ln = normTriagem(linha);
    if (termosJuris.some((t) => ln.includes(t))) continue;
    const hits = linha.match(reCnj) ?? [];
    for (const h of hits) {
      if (h !== numAtual) cnjsPeticao.add(h);
    }
  }

  const partesAlertaLit: string[] = [];
  if (detalhesSistema.length > 0) {
    partesAlertaLit.push(`Prevenção/associação detectada no sistema: ${detalhesSistema.join('; ')}`);
  }
  const apenasPeticao = [...cnjsPeticao].filter((n) => !numsSistema.has(n));
  if (apenasPeticao.length > 0) {
    partesAlertaLit.push(`menção a outro(s) processo(s) na inicial (${apenasPeticao.slice(0, 4).join(', ')})`);
  }
  if (
    partesAlertaLit.length === 0 &&
    /\b(acao anterior|processo anterior|ja ajuizou|litispendencia|coisa julgada|distribuicao por dependencia)\b/.test(
      textoNorm,
    )
  ) {
    partesAlertaLit.push('menção a ação anterior / dependência na inicial');
  }

  if (partesAlertaLit.length > 0) {
    alertas.push(`Litispendência / prevenção: ${partesAlertaLit.join(' | ')}`);
    flags.add('litispendencia');
  } else {
    okItens.push('Litispendência / prevenção: sem processos associados ou menção');
  }

  // ── B12 (Audiência virtual) ────────────────────────────────────────────────
  if (/\b(audiencia telepresencial|audiencia virtual|videoconferencia|balcao virtual)\b/.test(textoNorm)) {
    alertas.push('Audiência virtual / telepresencial: pedido detectado na inicial');
    flags.add('aud_virtual');
  } else {
    okItens.push('Audiência virtual / telepresencial: não requerida');
  }

  // ── B13: Rito processual / Classe ──────────────────────────────────────────
  const classeSigla = String(
    proc.classeJudicial?.sigla ?? proc.classeJudicial?.descricao ?? proc.siglaClasse ?? '',
  ).toUpperCase();
  const valorCausa = Number(proc.valorDaCausa ?? proc.valorCausa ?? 0) || 0;
  const ehAlcada = valorCausa > 0 && valorCausa <= limitesRito.alcadaMax;
  const ehCP = classeSigla.includes('CARTPREC') || classeSigla === 'CP' || classeSigla.includes('CARTA PRECATORIA');
  const ehHTE = classeSigla.includes('HTE') || classeSigla.includes('HOMOLOGACAO DE TRANSACAO');

  if (ehCP) {
    flags.add('carta_precatoria');
    okItens.push(`Rito processual: Carta Precatória (${classeSigla || 'CP'})`);
  } else if (ehHTE) {
    flags.add('bucket_d');
    okItens.push(
      `Rito processual: Homologação de Transação Extrajudicial (${classeSigla || 'HTE'}) | Valor da causa: R$ ${valorCausa.toFixed(2)}`,
    );
  } else if (classeSigla.includes('ATSUM')) {
    flags.add('rito_sumarissimo');
    if (ehAlcada) flags.add('rito_alcada');
    if (pjdps.length || valorCausa > limitesRito.sumarissimoMax) {
      alertas.push(
        `Rito processual: ATSum incompatível (${pjdps.length ? 'PJDP no polo passivo' : `valor R$ ${valorCausa.toFixed(2)} > 40 SM`})`,
      );
      flags.add('rito_incompativel');
    } else {
      okItens.push(
        `Rito processual: ${classeSigla} (Sumaríssimo) | Valor da causa: R$ ${valorCausa.toFixed(2)} (compatível, <= 40 SM)`,
      );
    }
  } else {
    flags.add('rito_ordinario');
    if (ehAlcada) flags.add('rito_alcada');
    okItens.push(`Rito processual: ${classeSigla || 'ATOrd'} (Ordinário) | Valor da causa: R$ ${valorCausa.toFixed(2)}`);
  }

  // ── B14: Art. 611-B CLT ────────────────────────────────────────────────────
  if (/\b611[\s-]*b\b/.test(textoNorm)) {
    alertas.push('Art. 611-B CLT: menção ao art. 611-B CLT - colocar lembrete no processo');
    flags.add('art611b');
  } else {
    okItens.push('Art. 611-B CLT: sem menção');
  }

  // ── Audiência ativa ────────────────────────────────────────────────────────
  const auds = entrada.audiencias ?? [];
  const audAtiva =
    auds.find((a) => a && !normTriagem(a.status ?? a.statusDescricao ?? a.situacao).includes('cancel')) ?? null;
  const dataAudiencia = extrairDataAudiencia(audAtiva) || String(proc.dataProximaAudiencia ?? '');
  const temAudiencia = Boolean(audAtiva || dataAudiencia);
  flags.add(temAudiencia ? 'com_audiencia' : 'sem_audiencia');
  if (juizo100) flags.add('juizo_100_digital');
  okItens.push(`Audiência: ${temAudiencia ? dataAudiencia.slice(0, 10) || 'designada' : 'não designada'}`);

  // ── Classificação na árvore de prioridade ──────────────────────────────────
  const classificacao = classificarBucketTriagem({
    flags,
    ehCartaPrecatoria: ehCP,
    ehHte: ehHTE,
    temAudiencia,
    juizo100,
    dataAudiencia,
  });

  if (!classificacao.ehAlertaImpeditivo) {
    flags.add('b1_normal');
    flags.add(classificacao.bucketNormal);
  }
  flags.add(classificacao.fluxoPrincipal);

  okItens.push(`Fluxo: ${classificacao.fluxoExplicito} (${classificacao.fluxoPrincipal})`);

  const relatorio = formatarRelatorioTriagem({
    competencia: competenciaLinha,
    alertas,
    okItens,
  });

  return {
    idProcesso: String(entrada.idProcesso ?? proc.id ?? ''),
    numero: String(proc.numero ?? proc.numeroProcesso ?? ''),
    classeSigla,
    valorCausa,
    limitesRito,
    ehAlcada,
    juizo100,
    temAudiencia,
    dataAudiencia,
    passivos,
    bucketNormal: classificacao.bucketNormal,
    fluxoPrincipal: classificacao.fluxoPrincipal,
    fluxoExplicito: classificacao.fluxoExplicito,
    despachoRecomendado: classificacao.despachoRecomendado,
    movimentarAgAud: classificacao.movimentarAgAud,
    flags: Array.from(flags),
    alertas,
    okItens,
    competencia: competenciaLinha,
    relatorio,
    resumo: `${classificacao.fluxoExplicito} | Alertas=${alertas.length}`,
  };
}

/**
 * Decide o modo de citação pós-triagem (`todos_domicilio` / `misto_domicilio_correio` / `todos_correio`)
 * e o modelo de PEC (`pec_ord` / `pec_ordv` / `pec_sum` / `pec_sumv`) conforme rito e dia da audiência.
 */
export function decidirCitacaoTriagem(entrada: EntradaCitacaoTriagem): DecisaoCitacaoTriagem {
  const rito: 'sum' | 'ord' = String(entrada.tipoClasse ?? '').toUpperCase().includes('ATSUM') ? 'sum' : 'ord';
  const lista = Array.isArray(entrada.passivos) ? entrada.passivos : [];
  const diaSemana = diaSemanaTriagem(entrada.dataAudiencia);
  const isSegTerSex = ehDiaSegTerSex(diaSemana);
  const pecModelo: PecTriagemChave = isSegTerSex
    ? rito === 'ord'
      ? 'pec_ordv'
      : 'pec_sumv'
    : rito === 'ord'
      ? 'pec_ord'
      : 'pec_sum';

  if (!lista.length) {
    return {
      sucesso: false,
      rito,
      modoCitacao: 'todos_correio',
      pecModelo,
      executarPec: false,
      comentarioGigs: '',
      comDomicilio: 0,
      semDomicilio: 0,
      total: 0,
      diaSemana,
      isSegTerSex,
    };
  }

  let comDomicilio = 0;
  let semDomicilio = 0;

  for (const parte of lista) {
    const docParte = extrairDocParte(parte);
    // Pessoa física (CPF 11 dígitos) não possui Domicílio Judicial Eletrônico PJ
    if (docParte.length === 11) {
      semDomicilio++;
      continue;
    }
    const possuiDom = Boolean(parte.domicilioEletronico ?? parte.possuiDomicilioEletronico);
    if (possuiDom) comDomicilio++;
    else semDomicilio++;
  }

  let modoCitacao: ModoCitacaoTriagem = 'todos_correio';
  if (comDomicilio > 0 && semDomicilio === 0) modoCitacao = 'todos_domicilio';
  else if (comDomicilio > 0 && semDomicilio > 0) modoCitacao = 'misto_domicilio_correio';

  const responsavel = (entrada.responsavel ?? detectarRegionalAtual().usuarioPadrao).trim();
  const prefixo = responsavel ? `${responsavel} ` : '';
  const txtCustom = entrada.textosComentario;

  let comentarioGigs: string;
  if (modoCitacao === 'todos_domicilio') {
    comentarioGigs = txtCustom?.todosDomicilio?.trim() || `${prefixo}assinar`.trim();
  } else if (modoCitacao === 'misto_domicilio_correio') {
    comentarioGigs = txtCustom?.mistoDomicilioCorreio?.trim() || `${prefixo}citação correio`.trim();
  } else {
    comentarioGigs = txtCustom?.todosCorreio?.trim() || `${prefixo}Citação`.trim();
  }

  return {
    sucesso: true,
    rito,
    modoCitacao,
    pecModelo,
    executarPec: modoCitacao !== 'todos_correio',
    comentarioGigs,
    comDomicilio,
    semDomicilio,
    total: lista.length,
    diaSemana,
    isSegTerSex,
  };
}
