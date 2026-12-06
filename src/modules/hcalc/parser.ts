export type FaseHonorarioPericial = 'conhecimento' | 'liquidacao';
export type EspecialidadePericia = 'tecnica' | 'medica' | 'contabil' | 'geral';

export interface HonorarioPericialExtraido {
  nome: string;
  valor: string;
  valorNumerico: number;
  fase: FaseHonorarioPericial;
  especialidade: EspecialidadePericia;
  pagoPeloTrt: boolean;
  esclarecimentos: boolean;
  idPeca?: string;
}

export interface DepositoExtraido {
  tipo: 'recursal' | 'judicial' | 'garantia' | 'fgts';
  valor?: string;
  valorNumerico?: number;
  idDocumento?: string;
  trecho: string;
}

export interface EsclarecimentosLaudoInfo {
  encontrado: boolean;
  idPeca: string | null;
}

export interface QualidadeExtracaoHcalc {
  percentual: number;
  extraidos: number;
  validos: number;
  total: number;
  faltando: string[];
  invalidos: Array<{ campo: string; valor: string }>;
}

export interface ParsePlanilhaOptions {
  idArquivo?: string;
  peritosConhecidos?: ReadonlyArray<string>;
}

export interface ExtrairHonorariosOptions {
  peritosConhecidos?: ReadonlyArray<string>;
  honAutorJaExtraido?: boolean;
}

export interface ResumoPlanilhaHcalc {
  idPlanilha: string;
  dataAtualizacao: string;
  periodoCalculo: string | null;
  verbas: string;
  verbasValor: number;
  fgts: string;
  fgtsValor: number;
  inssTotal: string;
  inssTotalValor: number;
  inssAutor: string;
  inssAutorValor: number;
  inssReclamada: string;
  inssReclamadaValor: number;
  irrf: string;
  irrfValor: number;
  irrfIsento: boolean;
  custas: string;
  custasValor: number;
  honAutor: string;
  honAutorValor: number;
  honReu: string;
  honReuValor: number;
  honorariosPericiais: HonorarioPericialExtraido[];
  depositos: DepositoExtraido[];
  esclarecimentos: EsclarecimentosLaudoInfo;
  qualidade: QualidadeExtracaoHcalc;
}

export interface DadosResumoHomologacao {
  resumo: Partial<ResumoPlanilhaHcalc>;
  autoria?: 'autor' | 'reclamada' | 'perito';
  concordancia?: 'tacita' | 'expressa' | 'ambas';
  indice?: 'lei14905' | 'adc58' | 'tr';
  fgtsSeparado?: boolean;
  ignorarInss?: boolean;
  irrfMeses?: number | string;
  custasStatus?: 'devidas' | 'pagas' | 'recurso' | 'isentas';
  honReuSuspensiva?: boolean;
  esclarecimentosId?: string | null;
  honorariosPericiais?: ReadonlyArray<HonorarioPericialExtraido>;
  depositos?: ReadonlyArray<DepositoExtraido>;
}

export interface TotaisHomologacao {
  principal: number;
  fgts: number;
  inssReclamada: number;
  inssAutor: number;
  inssTotal: number;
  irrf: number;
  custas: number;
  honAutor: number;
  honReu: number;
  honorariosPericiaisTotal: number;
}

export interface ResumoHomologacaoMontado {
  html: string;
  texto: string;
  totais: TotaisHomologacao;
}

function normalizarTextoSimples(str: unknown): string {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarNomeComparacao(nome: string): string {
  return normalizarTextoSimples(nome).replace(/\./g, '').toUpperCase();
}

function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return c;
    }
  });
}

/**
 * Converte string monetária pt-BR ("12.345,67" ou "R$ 1.200,00") em número.
 */
export function parseMoedaBr(valor: string | number | null | undefined): number {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? valor : 0;
  }
  const limpo = String(valor ?? '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!limpo) return 0;

  // Formato BR: 1.234,56 ou 123,45
  if (limpo.includes(',')) {
    const num = Number.parseFloat(limpo.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) ? num : 0;
  }
  const num = Number.parseFloat(limpo);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Formata número em string monetária pt-BR sem prefixo ("12.345,67").
 */
export function formatarMoedaBr(valor: number): string {
  const seguro = Number.isFinite(valor) ? valor : 0;
  const negativo = seguro < 0;
  const abs = Math.abs(seguro);
  const [intPart = '0', decPart = '00'] = abs.toFixed(2).split('.');
  const intFmt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}${intFmt},${decPart}`;
}

export function validarValorBr(valor: string): boolean {
  if (!valor || valor === '0,00') return false;
  return /^\d{1,3}(\.\d{3})*,\d{2}$/.test(valor.trim());
}

export function validarDataBr(data: string): boolean {
  const m = String(data ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return false;
  const dia = Number.parseInt(m[1] ?? '0', 10);
  const mes = Number.parseInt(m[2] ?? '0', 10);
  const ano = Number.parseInt(m[3] ?? '0', 10);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 && ano >= 2000 && ano <= 2099;
}

function extrairSecaoEntreMarcadores(
  texto: string,
  inicio: RegExp,
  fim: RegExp,
): string | null {
  const sIdx = texto.search(inicio);
  if (sIdx === -1) return null;
  const restante = texto.slice(sIdx);
  const eRel = restante.search(fim);
  if (eRel <= 0) return null;
  return restante.slice(0, eRel);
}

function buscarPrimeiroGrupo(texto: string, padroes: ReadonlyArray<RegExp>): string {
  for (const rx of padroes) {
    const m = texto.match(rx);
    if (m?.[1]) {
      return m[1].replace(/[.,]+$/, '').trim();
    }
  }
  return '';
}

function inferirEspecialidade(trecho: string): EspecialidadePericia {
  const norm = normalizarTextoSimples(trecho).toLowerCase();
  if (/contab/.test(norm)) return 'contabil';
  if (/medic|pericia medica|ortoped|psiquiatr/.test(norm)) return 'medica';
  if (/tecnic|engenh|insalubr|periculos/.test(norm)) return 'tecnica';
  return 'geral';
}

function inferirFasePericia(trecho: string, especialidade: EspecialidadePericia): FaseHonorarioPericial {
  const norm = normalizarTextoSimples(trecho).toLowerCase();
  if (/fase\s+de\s+conhecimento|conhecimento|sentenca|aj[-\s]?jt|pagos?\s+pelo\s+tribunal|trt/.test(norm)) {
    return 'conhecimento';
  }
  if (especialidade === 'medica' || especialidade === 'tecnica') {
    return 'conhecimento';
  }
  if (especialidade === 'contabil' || /liquidac|planilha/.test(norm)) {
    return 'liquidacao';
  }
  return 'liquidacao';
}

/**
 * Detecta menção a esclarecimentos ao laudo pericial e eventual ID da peça.
 */
export function detectarEsclarecimentosLaudo(texto: string): EsclarecimentosLaudoInfo {
  const bruto = String(texto ?? '');
  const match = bruto.match(
    /(?:apresenta[cç][aã]o\s+de\s+)?esclarecimentos(?:\s+ao\s+laudo(?:\s+pericial)?|\s+pel[oa]\s+(?:sr\.?\s+)?perit[oa])(?:[\s\S]{0,60}?(?:#|id\.?\s*:?\s*)([a-zA-Z0-9]{4,}))?/i,
  );
  if (!match) {
    return { encontrado: false, idPeca: null };
  }
  return {
    encontrado: true,
    idPeca: match[1] ? match[1].trim() : null,
  };
}

/**
 * Extrai honorários periciais a partir de texto de planilha PJe-Calc, sentença ou despacho,
 * cobrindo honorários de conhecimento (inclusive pagos pelo TRT/AJ-JT), honorários contábeis
 * e flag de esclarecimentos ao laudo.
 */
export function extrairHonorariosPericiais(
  texto: string,
  opts: ExtrairHonorariosOptions = {},
): HonorarioPericialExtraido[] {
  const bruto = String(texto ?? '');
  if (!bruto.trim()) return [];

  const esclarecimentosInfo = detectarEsclarecimentosLaudo(bruto);
  const peritosConhecidos = (opts.peritosConhecidos ?? []).map(normalizarNomeComparacao).filter(Boolean);
  const encontrados: HonorarioPericialExtraido[] = [];
  const chavesVistas = new Set<string>();

  const registrar = (item: HonorarioPericialExtraido): void => {
    const nomeLimpo = item.nome
      .replace(/\s+(?:no\s+(?:valor|importe)\s+de|fixad[oa]s?\s+em|arbitrad[oa]s?\s+em|em\s+favor\s+de)\b[\s\S]*$/i, '')
      .replace(/[,.:;-]+$/, '')
      .trim() || (item.especialidade === 'contabil' ? 'Perito Contábil' : 'Perito');
    const itemNorm: HonorarioPericialExtraido = { ...item, nome: nomeLimpo };
    const nomeKey = normalizarNomeComparacao(nomeLimpo);
    const chave = `${nomeKey}|${item.valor}|${item.fase}`;
    if (chavesVistas.has(chave)) return;

    const existenteIdx = encontrados.findIndex((e) => {
      if (e.valor !== item.valor || e.fase !== item.fase || e.especialidade !== item.especialidade) {
        return false;
      }
      const eKey = normalizarNomeComparacao(e.nome);
      return (
        eKey === nomeKey ||
        eKey === 'PERITO' ||
        nomeKey === 'PERITO' ||
        eKey.includes(nomeKey) ||
        nomeKey.includes(eKey)
      );
    });

    if (existenteIdx >= 0) {
      const existente = encontrados[existenteIdx]!;
      if (normalizarNomeComparacao(existente.nome) === 'PERITO' && nomeKey !== 'PERITO') {
        encontrados[existenteIdx] = itemNorm;
        chavesVistas.add(chave);
      }
      return;
    }

    chavesVistas.add(chave);
    encontrados.push(itemNorm);
  };

  // 1. Entrada explícita em planilha: "HONORÁRIOS PERICIAIS [PARA <NOME>] [R$] <valor>"
  const rePlanilhaExplicito =
    /HONOR[AÁ]RIOS\s+PERICIAIS(?:\s+(?:T[EÉ]CNICOS|M[EÉ]DICOS|CONT[AÁ]BEIS))?(?:\s+(?:DE|DA\s+FASE\s+DE)\s+CONHECIMENTO)?(?:\s+(?:PARA|EM\s+FAVOR\s+DE)\s+([A-ZÀ-Ÿ][A-ZÀ-Ÿ\s.]{2,60}?))?\s*(?:[-–:]\s*)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
  let m: RegExpExecArray | null;
  while ((m = rePlanilhaExplicito.exec(bruto)) !== null) {
    const trecho = m[0];
    const valor = (m[2] ?? '').trim();
    const valorNumerico = parseMoedaBr(valor);
    if (valorNumerico <= 0) continue;

    const nomeBruto = (m[1] ?? '').replace(/[-–:,]+$/, '').trim();
    const inicioLinha = bruto.lastIndexOf('\n', m.index) + 1;
    const fimLinhaIdx = bruto.indexOf('\n', m.index + trecho.length);
    const fimLinha = fimLinhaIdx === -1 ? bruto.length : fimLinhaIdx;
    const contextoJanela = bruto.slice(
      Math.max(inicioLinha, m.index - 40),
      Math.min(fimLinha, m.index + trecho.length + 120),
    );
    const especialidade = inferirEspecialidade(contextoJanela);
    const pagoPeloTrt = /pagos?\s+pelo\s+(?:tribunal|trt)|aj[-\s]?jt|\btrt\b/i.test(contextoJanela);
    const fase = inferirFasePericia(contextoJanela, especialidade);
    const mId = contextoJanela.match(/(?:#|id\.?\s*:?\s*)([a-zA-Z0-9]{4,})/i);

    registrar({
      nome: nomeBruto || (especialidade === 'contabil' ? 'Perito Contábil' : 'Perito'),
      valor,
      valorNumerico,
      fase,
      especialidade,
      pagoPeloTrt,
      esclarecimentos: esclarecimentosInfo.encontrado,
      ...(mId?.[1] ? { idPeca: mId[1] } : esclarecimentosInfo.idPeca ? { idPeca: esclarecimentosInfo.idPeca } : {}),
    });
  }

  // 2. Sentença / decisão em texto corrido: "honorários periciais ... R$ <valor> ..."
  const reSentenca =
    /honor[aá]rios\s+periciais([^.\n]{0,180}?)R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})([^.\n]{0,120})/gi;
  while ((m = reSentenca.exec(bruto)) !== null) {
    const meio = m[1] ?? '';
    const valor = (m[2] ?? '').trim();
    const fim = m[3] ?? '';
    const trechoCompleto = `${m[0]}`;
    const valorNumerico = parseMoedaBr(valor);
    if (valorNumerico <= 0) continue;

    const mNome = meio.match(/(?:em\s+favor\s+de|ao\s+perit[oa]|para)\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ\s.]{2,60}?)(?:,|\s+no\s+|\s+em\s+|\s+fixad|\s+arbitrad|$)/i);
    const especialidade = inferirEspecialidade(trechoCompleto);
    const pagoPeloTrt = /pagos?\s+pelo\s+(?:tribunal|trt)|aj[-\s]?jt|\btrt\b/i.test(`${meio} ${fim}`);
    const fase = inferirFasePericia(trechoCompleto, especialidade);
    const mId = trechoCompleto.match(/(?:#|id\.?\s*:?\s*)([a-zA-Z0-9]{4,})/i);

    registrar({
      nome: mNome?.[1]?.trim() || (especialidade === 'contabil' ? 'Perito Contábil' : 'Perito'),
      valor,
      valorNumerico,
      fase,
      especialidade,
      pagoPeloTrt,
      esclarecimentos: esclarecimentosInfo.encontrado,
      ...(mId?.[1] ? { idPeca: mId[1] } : esclarecimentosInfo.idPeca ? { idPeca: esclarecimentosInfo.idPeca } : {}),
    });
  }

  // 3. Honorários contábeis explícitos: "honorários contábeis em favor de <NOME>, ora arbitrados em R$ <valor>"
  const reContabil =
    /honor[aá]rios\s+cont[aá]beis(?:\s+em\s+favor\s+de\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ\s.]{2,60}?))?(?:,\s*|\s+)(?:(?:ora\s+)?(?:arbitrados|fixados)\s+em|no\s+(?:valor|importe)\s+de|em)?\s*R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
  while ((m = reContabil.exec(bruto)) !== null) {
    const valor = (m[2] ?? '').trim();
    const valorNumerico = parseMoedaBr(valor);
    if (valorNumerico <= 0) continue;
    const nome = (m[1] ?? '').replace(/[,.:;-]+$/, '').trim() || 'Perito Contábil';
    registrar({
      nome,
      valor,
      valorNumerico,
      fase: 'liquidacao',
      especialidade: 'contabil',
      pagoPeloTrt: false,
      esclarecimentos: esclarecimentosInfo.encontrado,
      ...(esclarecimentosInfo.idPeca ? { idPeca: esclarecimentosInfo.idPeca } : {}),
    });
  }

  // 4. Planilha PJe-Calc: "HONORÁRIOS LÍQUIDOS PARA <NOME> <valor>" (excluindo patrono das partes)
  const reLiquidos =
    /HONOR[AÁ]RIOS\s+L[IÍ]QUIDOS\s+PARA\s+(?!PATRONO\s+D[OA]\s+RECLAMANT|PATRONO\s+D[OA]\s+RECLAMAD)([A-ZÀ-Ÿ][A-ZÀ-Ÿ\s.]{2,60}?)\s+(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
  while ((m = reLiquidos.exec(bruto)) !== null) {
    const nome = (m[1] ?? '').trim();
    const valor = (m[2] ?? '').trim();
    const valorNumerico = parseMoedaBr(valor);
    if (!nome || valorNumerico <= 0) continue;

    if (/\b(PATRONO|ADVOGAD|RECLAMANT|RECLAMAD)\b/i.test(nome)) continue;

    const nomeNorm = normalizarNomeComparacao(nome);
    const ehConhecido = peritosConhecidos.some(
      (p) => p.includes(nomeNorm) || nomeNorm.includes(p),
    );

    if (ehConhecido || opts.honAutorJaExtraido || /\bPERIT[OA]\b/i.test(nome)) {
      registrar({
        nome,
        valor,
        valorNumerico,
        fase: 'liquidacao',
        especialidade: 'contabil',
        pagoPeloTrt: false,
        esclarecimentos: esclarecimentosInfo.encontrado,
        ...(esclarecimentosInfo.idPeca ? { idPeca: esclarecimentosInfo.idPeca } : {}),
      });
    }
  }

  return encontrados;
}

function extrairDepositosTexto(texto: string): DepositoExtraido[] {
  const depositos: DepositoExtraido[] = [];
  const reDeposito =
    /(dep[oó]sito\s+(?:recursal|judicial)|seguro\s+garantia|dep[oó]sito\s+fgts)([^.\n]{0,120})/gi;

  let m: RegExpExecArray | null;
  while ((m = reDeposito.exec(texto)) !== null) {
    const rotulo = normalizarTextoSimples(m[1] ?? '').toLowerCase();
    const trecho = `${m[1] ?? ''}${m[2] ?? ''}`.trim();
    const mVal = trecho.match(/(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/);
    const mId = trecho.match(/(?:#|id\.?\s*:?\s*)([a-zA-Z0-9]{4,})/i);

    let tipo: DepositoExtraido['tipo'] = 'judicial';
    if (rotulo.includes('recursal')) tipo = 'recursal';
    else if (rotulo.includes('garantia')) tipo = 'garantia';
    else if (rotulo.includes('fgts')) tipo = 'fgts';

    const valor = mVal?.[1];
    depositos.push({
      tipo,
      ...(valor ? { valor, valorNumerico: parseMoedaBr(valor) } : {}),
      ...(mId?.[1] ? { idDocumento: mId[1] } : {}),
      trecho,
    });
  }

  return depositos;
}

function calcularQualidade(dados: {
  idPlanilha: string;
  verbas: string;
  fgts: string;
  inssTotal: string;
  inssAutor: string;
  custas: string;
  dataAtualizacao: string;
}): QualidadeExtracaoHcalc {
  const campos: Array<{
    nome: keyof typeof dados;
    label: string;
    obrigatorio: boolean;
    validar: (v: string) => boolean;
  }> = [
    { nome: 'idPlanilha', label: 'ID', obrigatorio: true, validar: (v) => v.length > 3 },
    { nome: 'verbas', label: 'Crédito', obrigatorio: true, validar: validarValorBr },
    { nome: 'fgts', label: 'FGTS', obrigatorio: false, validar: (v) => !v || v === '0,00' || validarValorBr(v) },
    { nome: 'inssTotal', label: 'INSS Total', obrigatorio: false, validar: validarValorBr },
    { nome: 'inssAutor', label: 'INSS Rec', obrigatorio: false, validar: (v) => !v || v === '0,00' || validarValorBr(v) },
    { nome: 'custas', label: 'Custas', obrigatorio: false, validar: (v) => !v || v === '0,00' || validarValorBr(v) },
    { nome: 'dataAtualizacao', label: 'Data', obrigatorio: true, validar: validarDataBr },
  ];

  let extraidos = 0;
  let validos = 0;
  const faltando: string[] = [];
  const invalidos: Array<{ campo: string; valor: string }> = [];

  for (const campo of campos) {
    const valor = dados[campo.nome];
    const temValor = Boolean(valor && valor !== '0,00');
    if (temValor) {
      extraidos++;
      if (campo.validar(valor)) {
        validos++;
      } else {
        invalidos.push({ campo: campo.label, valor });
      }
    } else if (campo.obrigatorio) {
      faltando.push(campo.label);
    }
  }

  return {
    percentual: Math.round((validos / campos.length) * 100),
    extraidos,
    validos,
    total: campos.length,
    faltando,
    invalidos,
  };
}

/**
 * Parser 100% puro do resumo de cálculos (PJe-Calc / planilhas de liquidação):
 * extrai verbas, FGTS, INSS (total, cota reclamante, cota reclamada), IRRF, custas,
 * honorários advocatícios e periciais, depósitos, período e data de atualização.
 */
export function parseResumoPlanilhaHcalc(
  texto: string,
  opts: ParsePlanilhaOptions = {},
): ResumoPlanilhaHcalc {
  const bruto = String(texto ?? '');
  const limiteMarcador = /Crit[eé]rio\s+de\s+C[aá]lculo\s+e\s+Fundamenta[cç][aã]o\s+Legal/i;
  const idxLimite = bruto.search(limiteMarcador);
  const textoResumo = idxLimite !== -1 ? bruto.slice(0, idxLimite) : bruto;

  const verbas = buscarPrimeiroGrupo(textoResumo, [
    /VERBAS\s+(?:R\$\s*)?([\d.,]+)/i,
    /VALOR\s+PRINCIPAL\s*[:\-]?\s*(?:R\$\s*)?([\d.,]+)/i,
  ]);

  const fgts = buscarPrimeiroGrupo(textoResumo, [
    /VERBAS\s+(?:R\$\s*)?[\d.,]+\s+FGTS\s+(?:R\$\s*)?([\d.,]+)/i,
    /DEP[OÓ]SITO\s+FGTS\s*[:\-.,]?\s*(?:R\$\s*)?([\d.,]+)/i,
    /\bFGTS\s*[:\-]?\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i,
  ]);

  const inssTotal = buscarPrimeiroGrupo(textoResumo, [
    /SAL[AÁ]RIOS\s+DEVIDOS[\s|:]*(?:R\$\s*)?([\d.,]+)/i,
    /INSS\s+TOTAL[\s|:\-]*(?:R\$\s*)?([\d.,]+)/i,
  ]);

  const inssAutor = buscarPrimeiroGrupo(textoResumo, [
    /DEDU[CÇ][AÃ]O(?:\s+DA\s+CONTRIBUI[CÇ][AÃ]O\s+SOCIAL)?[\s\S]{0,50}?[\s|]*(?:\(\s*)?(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})(?:\s*\))?/i,
    /INSS\s+(?:RECLAMANTE|EMPREGADO|AUTOR)[\s|:\-]*(?:R\$\s*)?([\d.,]+)/i,
  ]);

  const inssReclamadaExplicito = buscarPrimeiroGrupo(textoResumo, [
    /INSS\s+(?:RECLAMAD[AO]|PATRONAL|EMPRESA)[\s|:\-]*(?:R\$\s*)?([\d.,]+)/i,
  ]);

  const custas = buscarPrimeiroGrupo(textoResumo, [
    /CUSTAS[\s\S]{0,40}?[\s|:]*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i,
  ]);

  const irrf = buscarPrimeiroGrupo(textoResumo, [
    /(?:IRPF|IRRF|IMPOSTO\s+DE\s+RENDA)[\s\S]{0,60}?[\s|:]*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i,
  ]);

  const secaoHonAutor =
    extrairSecaoEntreMarcadores(
      textoResumo,
      /Descri[cç][aã]o\s+de\s+D[eé]bitos\s+do\s+Reclamado\s+por\s+Credor/i,
      /Total\s+Devido\s+pelo\s+Reclamado/i,
    ) ?? textoResumo;

  const secaoHonReu =
    extrairSecaoEntreMarcadores(
      textoResumo,
      /Descri[cç][aã]o\s+de\s+D[eé]bitos\s+do\s+Reclamante/i,
      /Total\s+Devido\s+pelo\s+Reclamante/i,
    ) ?? textoResumo;

  const padroesHonAutor = [
    /HONOR[AÁ]RIOS\s+L[IÍ]QUIDOS\s+PARA\s+PATRONO\s+D[OA]\s+RECLAMANTE(?:\s*[-–]\s*[^\d\n]+?)?\s+(?:R\$\s*)?([\d.,]+)/i,
    /HONOR[AÁ]RIOS\s+ADVOCAT[IÍ]CIOS.*?RECLAMANTE[\s\S]{0,60}?R\$\s*([\d.,]+)/i,
    /HONOR[AÁ]RIOS.*?RECLAMANTE[\s\S]{0,60}?R\$\s*([\d.,]+)/i,
  ];

  const padroesHonReu = [
    /HONOR[AÁ]RIOS\s+L[IÍ]QUIDOS\s+PARA\s+PATRONO\s+D[OA]\s+RECLAMAD[AO](?:\s*[-–]\s*[\s\S]{0,60}?)?\s+(?:R\$\s*)?([\d.,]+)/i,
    /HONOR[AÁ]RIOS\s+ADVOCAT[IÍ]CIOS.*?RECLAMAD[AO][\s\S]{0,60}?R\$\s*([\d.,]+)/i,
    /HONOR[AÁ]RIOS.*?RECLAMAD[AO][\s\S]{0,60}?R\$\s*([\d.,]+)/i,
  ];

  const honAutor =
    buscarPrimeiroGrupo(secaoHonAutor, padroesHonAutor) ||
    buscarPrimeiroGrupo(textoResumo, padroesHonAutor);

  const honReu =
    buscarPrimeiroGrupo(secaoHonReu, padroesHonReu) ||
    buscarPrimeiroGrupo(textoResumo, padroesHonReu);

  const dataAtualizacao = buscarPrimeiroGrupo(textoResumo, [
    /Data\s+Liquida[cç][aã]o\s*[:\-\u2014\u2013]*\s*(\d{2}\/\d{2}\/\d{4})/i,
    /(\d{2}\/\d{2}\/\d{4})\s+[A-ZÀ-Ÿ\s]+Data\s+Liquida[cç][aã]o/i,
    /\bem\s+(\d{2}\/\d{2}\/\d{4})/i,
  ]);

  const idAssinatura = buscarPrimeiroGrupo(bruto, [
    /Documento\s+assinado\s+eletronicamente[\s\S]*?-\s*([a-zA-Z0-9]+)(?:\s|$)/i,
  ]);
  const idPlanilha = (opts.idArquivo ?? idAssinatura).trim();

  const periodoMatch = textoResumo.match(/(\d{2}\/?\d{2}\/?\d{4})\s+a\s+(\d{2}\/?\d{2}\/?\d{4})/);
  let periodoCalculo: string | null = null;
  if (periodoMatch?.[1] && periodoMatch[2]) {
    const fmt = (s: string) =>
      s.includes('/') ? s : `${s.slice(0, 2)}/${s.slice(2, 4)}/${s.slice(4, 8)}`;
    periodoCalculo = `${fmt(periodoMatch[1])} a ${fmt(periodoMatch[2])}`;
  }

  const verbasValor = parseMoedaBr(verbas);
  const fgtsValor = parseMoedaBr(fgts);
  const inssTotalValor = parseMoedaBr(inssTotal);
  const inssAutorValor = parseMoedaBr(inssAutor);
  const inssReclamadaValor = inssReclamadaExplicito
    ? parseMoedaBr(inssReclamadaExplicito)
    : inssTotalValor > 0
      ? Math.max(0, Number((inssTotalValor - inssAutorValor).toFixed(2)))
      : 0;
  const inssReclamada =
    inssReclamadaExplicito || (inssReclamadaValor > 0 ? formatarMoedaBr(inssReclamadaValor) : '');

  const irrfValor = parseMoedaBr(irrf);
  const irrfIsento = irrfValor <= 0;
  const custasValor = parseMoedaBr(custas);
  const honAutorValor = parseMoedaBr(honAutor);
  const honReuValor = parseMoedaBr(honReu);

  const honorariosPericiais = extrairHonorariosPericiais(bruto, {
    peritosConhecidos: opts.peritosConhecidos,
    honAutorJaExtraido: Boolean(honAutor),
  });
  const depositos = extrairDepositosTexto(bruto);
  const esclarecimentos = detectarEsclarecimentosLaudo(bruto);

  const qualidade = calcularQualidade({
    idPlanilha,
    verbas,
    fgts,
    inssTotal,
    inssAutor,
    custas,
    dataAtualizacao,
  });

  return {
    idPlanilha,
    dataAtualizacao,
    periodoCalculo,
    verbas,
    verbasValor,
    fgts,
    fgtsValor,
    inssTotal,
    inssTotalValor,
    inssAutor,
    inssAutorValor,
    inssReclamada,
    inssReclamadaValor,
    irrf,
    irrfValor,
    irrfIsento,
    custas,
    custasValor,
    honAutor,
    honAutorValor,
    honReu,
    honReuValor,
    honorariosPericiais,
    depositos,
    esclarecimentos,
    qualidade,
  };
}

/**
 * Monta o resumo de homologação de cálculos (HTML + texto plano + totais consolidados)
 * 100% puro, sem manipulação de DOM ou clipboard.
 */
export function montarResumoHomologacao(
  dados: DadosResumoHomologacao,
): ResumoHomologacaoMontado {
  const r = dados.resumo;
  const autoria = dados.autoria ?? 'autor';
  const concordancia = dados.concordancia ?? 'tacita';
  const indice = dados.indice ?? 'lei14905';
  const idPlanilha = r.idPlanilha || '[ID DA PLANILHA]';
  const dataAtualizacao = r.dataAtualizacao || '[DATA]';
  const principalValor = r.verbasValor ?? parseMoedaBr(r.verbas);
  const fgtsValor = r.fgtsValor ?? parseMoedaBr(r.fgts);
  const fgtsSeparado = dados.fgtsSeparado ?? fgtsValor > 0;
  const inssAutorValor = r.inssAutorValor ?? parseMoedaBr(r.inssAutor);
  const inssTotalValor = r.inssTotalValor ?? parseMoedaBr(r.inssTotal);
  const inssReclamadaValor =
    r.inssReclamadaValor ??
    (inssTotalValor > 0 ? Math.max(0, Number((inssTotalValor - inssAutorValor).toFixed(2))) : 0);
  const irrfValor = r.irrfValor ?? parseMoedaBr(r.irrf);
  const irrfIsento = r.irrfIsento ?? irrfValor <= 0;
  const custasValor = r.custasValor ?? parseMoedaBr(r.custas);
  const honAutorValor = r.honAutorValor ?? parseMoedaBr(r.honAutor);
  const honReuValor = r.honReuValor ?? parseMoedaBr(r.honReu);

  const periciais = [...(dados.honorariosPericiais ?? r.honorariosPericiais ?? [])];
  const depositos = [...(dados.depositos ?? r.depositos ?? [])];
  const esclarecimentosId =
    dados.esclarecimentosId !== undefined
      ? dados.esclarecimentosId
      : (r.esclarecimentos?.encontrado ? (r.esclarecimentos.idPeca ?? '[ID PEÇA]') : null);

  const pStyle = 'text-align:justify; text-indent: 4.5cm; font-size:12pt;';
  const paragrafosHtml: string[] = [];
  const paragrafosTxt: string[] = [];

  const addParagrafo = (html: string, txt: string): void => {
    paragrafosHtml.push(`<p style="${pStyle}">${html}</p>`);
    paragrafosTxt.push(txt);
  };

  addParagrafo('Vistos.', 'Vistos.');

  const principalFmt = `R$ ${formatarMoedaBr(principalValor)}`;
  const fgtsFmt = `R$ ${formatarMoedaBr(fgtsValor)}`;

  let introHtml: string;
  let introTxt: string;
  if (autoria === 'perito' && esclarecimentosId) {
    introHtml = `As impugnações apresentadas já foram objeto de esclarecimentos pelo Sr. Perito sob o #<strong>${escapeHtml(esclarecimentosId)}</strong>, nada havendo a ser reparado no laudo. Portanto, HOMOLOGO os cálculos do expert (#<strong>${escapeHtml(idPlanilha)}</strong>), `;
    introTxt = `As impugnações apresentadas já foram objeto de esclarecimentos pelo Sr. Perito sob o #${esclarecimentosId}, nada havendo a ser reparado no laudo. Portanto, HOMOLOGO os cálculos do expert (#${idPlanilha}), `;
  } else {
    const tipoConc = concordancia === 'expressa' ? 'expressa' : 'tácita';
    const autorLabel =
      autoria === 'reclamada'
        ? 'Reclamada'
        : autoria === 'perito'
          ? 'Perito'
          : 'Reclamante';
    const concAlvo =
      autoria === 'reclamada'
        ? 'do(a) Reclamante'
        : autoria === 'perito'
          ? 'das partes'
          : 'da(s) reclamada(s)';
    introHtml = `Tendo em vista a concordância ${tipoConc} ${concAlvo}, HOMOLOGO os cálculos apresentados pelo(a) <u>${autorLabel}</u> (#<strong>${escapeHtml(idPlanilha)}</strong>), `;
    introTxt = `Tendo em vista a concordância ${tipoConc} ${concAlvo}, HOMOLOGO os cálculos apresentados pelo(a) ${autorLabel} (#${idPlanilha}), `;
  }

  if (fgtsSeparado) {
    introHtml += `fixando o crédito do autor em <strong>${escapeHtml(principalFmt)}</strong> relativo ao principal, e <strong>${escapeHtml(fgtsFmt)}</strong> relativo ao <strong>FGTS</strong> a ser recolhido em conta vinculada, para <strong>${escapeHtml(dataAtualizacao)}</strong>. `;
    introTxt += `fixando o crédito do autor em ${principalFmt} relativo ao principal, e ${fgtsFmt} relativo ao FGTS a ser recolhido em conta vinculada, para ${dataAtualizacao}. `;
  } else {
    introHtml += `fixando o crédito em <strong>${escapeHtml(principalFmt)}</strong>, referente ao valor principal, atualizado para <strong>${escapeHtml(dataAtualizacao)}</strong>. `;
    introTxt += `fixando o crédito em ${principalFmt}, referente ao valor principal, atualizado para ${dataAtualizacao}. `;
  }

  if (indice === 'adc58') {
    const crit =
      'Atualização pelo IPCA-E na fase pré-judicial e taxa SELIC a partir do ajuizamento (ADC 58/STF).';
    introHtml += crit;
    introTxt += crit;
  } else if (indice === 'tr') {
    const crit = 'Atualização pela TR/IPCA-E e juros legais conforme sentença transitada em julgado.';
    introHtml += crit;
    introTxt += crit;
  } else {
    const crit =
      'Atualização na forma da Lei 14.905/2024 e da SDI-1 do C. TST (IPCA-E pré-judicial; SELIC até 29/08/2024; IPCA e taxa legal a partir de 30/08/2024).';
    introHtml += crit;
    introTxt += crit;
  }
  addParagrafo(introHtml, introTxt);

  if (dados.ignorarInss || (inssTotalValor <= 0 && inssAutorValor <= 0 && inssReclamadaValor <= 0)) {
    addParagrafo(
      'Pela natureza do crédito, não há contribuições previdenciárias devidas.',
      'Pela natureza do crédito, não há contribuições previdenciárias devidas.',
    );
  } else {
    const recFmt = `R$ ${formatarMoedaBr(inssReclamadaValor)}`;
    const autFmt = `R$ ${formatarMoedaBr(inssAutorValor)}`;
    addParagrafo(
      `A reclamada deverá pagar o valor de sua cota-parte no INSS, a saber, <strong>${escapeHtml(recFmt)}</strong>, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
      `A reclamada deverá pagar o valor de sua cota-parte no INSS, a saber, ${recFmt}, para ${dataAtualizacao}.`,
    );
    addParagrafo(
      `Ficam autorizados os descontos previdenciários (cota do reclamante) fixados em <strong>${escapeHtml(autFmt)}</strong>, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
      `Ficam autorizados os descontos previdenciários (cota do reclamante) fixados em ${autFmt}, para ${dataAtualizacao}.`,
    );
  }

  if (irrfIsento) {
    addParagrafo('Não há deduções fiscais cabíveis.', 'Não há deduções fiscais cabíveis.');
  } else {
    const irrfFmt = `R$ ${formatarMoedaBr(irrfValor)}`;
    const mesesTxt = dados.irrfMeses ? `, pelo período de ${dados.irrfMeses} meses` : '';
    addParagrafo(
      `Deduções fiscais de IRRF fixadas em <strong>${escapeHtml(irrfFmt)}</strong> para <strong>${escapeHtml(dataAtualizacao)}</strong>${escapeHtml(mesesTxt)}.`,
      `Deduções fiscais de IRRF fixadas em ${irrfFmt} para ${dataAtualizacao}${mesesTxt}.`,
    );
  }

  if (honAutorValor > 0) {
    const honAFmt = `R$ ${formatarMoedaBr(honAutorValor)}`;
    addParagrafo(
      `Honorários advocatícios sucumbenciais pela reclamada, no importe de <strong>${escapeHtml(honAFmt)}</strong>, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
      `Honorários advocatícios sucumbenciais pela reclamada, no importe de ${honAFmt}, para ${dataAtualizacao}.`,
    );
  }

  if (honReuValor > 0) {
    const honRFmt = `R$ ${formatarMoedaBr(honReuValor)}`;
    if (dados.honReuSuspensiva) {
      addParagrafo(
        `Honorários advocatícios pela parte autora sob condição suspensiva, no importe de <strong>${escapeHtml(honRFmt)}</strong>, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
        `Honorários advocatícios pela parte autora sob condição suspensiva, no importe de ${honRFmt}, para ${dataAtualizacao}.`,
      );
    } else {
      addParagrafo(
        `Honorários advocatícios sucumbenciais em favor da reclamada, no importe de <strong>${escapeHtml(honRFmt)}</strong>, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
        `Honorários advocatícios sucumbenciais em favor da reclamada, no importe de ${honRFmt}, para ${dataAtualizacao}.`,
      );
    }
  }

  const periciaisConhecimento = periciais.filter((p) => p.fase === 'conhecimento');
  const periciaisLiquidacao = periciais.filter((p) => p.fase === 'liquidacao');

  for (const pc of periciaisLiquidacao) {
    const vFmt = `R$ ${formatarMoedaBr(pc.valorNumerico)}`;
    addParagrafo(
      `Honorários contábeis em favor de <strong>${escapeHtml(pc.nome)}</strong>, arbitrados em <strong>${escapeHtml(vFmt)}</strong>.`,
      `Honorários contábeis em favor de ${pc.nome}, arbitrados em ${vFmt}.`,
    );
  }

  if (periciaisConhecimento.length > 0) {
    addParagrafo(
      'Honorários periciais da fase de conhecimento assim estabelecidos:',
      'Honorários periciais da fase de conhecimento assim estabelecidos:',
    );
    for (const p of periciaisConhecimento) {
      if (p.pagoPeloTrt) {
        const refId = p.idPeca ? ` (#<strong>${escapeHtml(p.idPeca)}</strong>)` : '';
        const refIdTxt = p.idPeca ? ` (#${p.idPeca})` : '';
        addParagrafo(
          `- Em favor de <strong>${escapeHtml(p.nome)}</strong>, pagos pelo TRT${refId}.`,
          `- Em favor de ${p.nome}, pagos pelo TRT${refIdTxt}.`,
        );
      } else {
        const vFmt = `R$ ${formatarMoedaBr(p.valorNumerico)}`;
        addParagrafo(
          `- Em favor de <strong>${escapeHtml(p.nome)}</strong>, pagamento de <strong>${escapeHtml(vFmt)}</strong> pela reclamada, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
          `- Em favor de ${p.nome}, pagamento de ${vFmt} pela reclamada, para ${dataAtualizacao}.`,
        );
      }
    }
  }

  const custasStatus = dados.custasStatus ?? (custasValor > 0 ? 'devidas' : 'isentas');
  if (custasStatus === 'pagas' || custasStatus === 'recurso') {
    addParagrafo(
      'Custas já recolhidas nos autos em razão de recurso.',
      'Custas já recolhidas nos autos em razão de recurso.',
    );
  } else if (custasStatus === 'devidas' && custasValor > 0) {
    const cFmt = `R$ ${formatarMoedaBr(custasValor)}`;
    addParagrafo(
      `Custas de <strong>${escapeHtml(cFmt)}</strong> pela reclamada, para <strong>${escapeHtml(dataAtualizacao)}</strong>.`,
      `Custas de ${cFmt} pela reclamada, para ${dataAtualizacao}.`,
    );
  }

  for (const dep of depositos) {
    const idTxt = dep.idDocumento ? ` (#${dep.idDocumento})` : '';
    const valTxt = dep.valor ? ` no valor de R$ ${dep.valor}` : '';
    addParagrafo(
      `Depósito ${escapeHtml(dep.tipo)} identificado${escapeHtml(idTxt)}${escapeHtml(valTxt)}.`,
      `Depósito ${dep.tipo} identificado${idTxt}${valTxt}.`,
    );
  }

  const honorariosPericiaisTotal = Number(
    periciais.reduce((acc, item) => acc + (item.pagoPeloTrt ? 0 : item.valorNumerico), 0).toFixed(2),
  );

  return {
    html: paragrafosHtml.join(''),
    texto: paragrafosTxt.join('\n'),
    totais: {
      principal: principalValor,
      fgts: fgtsValor,
      inssReclamada: inssReclamadaValor,
      inssAutor: inssAutorValor,
      inssTotal: inssTotalValor,
      irrf: irrfValor,
      custas: custasValor,
      honAutor: honAutorValor,
      honReu: honReuValor,
      honorariosPericiaisTotal,
    },
  };
}
