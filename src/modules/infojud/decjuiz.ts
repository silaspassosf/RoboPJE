import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';

export interface EnderecoParseado {
  logradouro: string;
  numero: string;
  complemento: string;
  raw: string;
}

export interface DadosDecjuiz {
  tipo: 'CPF' | 'CNPJ';
  tipoOrigem: 'CPF_DIRETO' | 'CNPJ_NORMAL';
  nome: string;
  documento: string;
  cpfResponsavel?: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  enderecoRaw: string;
}

export interface ResultadoParseDecjuiz {
  ativo: boolean;
  encontrado: boolean;
  motivo?: 'sessao_inativa' | 'nenhum_registro' | 'sem_dados';
  dados?: DadosDecjuiz;
  campos: Record<string, string>;
}

export interface MetaRespostaDecjuiz {
  status?: number;
  finalUrl?: string;
}

export interface EnderecoComparacaoObj {
  logradouro?: string | null;
  nomeLogradouro?: string | null;
  rua?: string | null;
  numero?: string | number | null;
  numeroEndereco?: string | number | null;
  complemento?: string | null;
  cep?: string | { numero?: string; cep?: string; codigo?: string } | null;
  numeroCep?: string | null;
}

export type EnderecoComparacao = EnderecoComparacaoObj | string;

export interface SocioCertidaoInfojud {
  nome: string;
  cpf: string;
  endereco?: string;
}

export interface ResultadoCertidaoInfojud {
  tipo?: 'PF' | 'EMPRESA';
  tipoDoc?: 'CPF' | 'CNPJ';
  nome: string;
  documento: string;
  endereco?: string;
  /** Sócios descobertos a partir de CNPJ: aparecem indentados no corpo, NUNCA no título. */
  socio?: SocioCertidaoInfojud | SocioCertidaoInfojud[] | null;
  socios?: SocioCertidaoInfojud[];
}

export interface MontarHtmlCertidaoOptions {
  incluirCabecalho?: boolean;
}

const ENTIDADES_HTML: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  aacute: 'á',
  Aacute: 'Á',
  agrave: 'à',
  Agrave: 'À',
  acirc: 'â',
  Acirc: 'Â',
  atilde: 'ã',
  Atilde: 'Ã',
  eacute: 'é',
  Eacute: 'É',
  ecirc: 'ê',
  Ecirc: 'Ê',
  iacute: 'í',
  Iacute: 'Í',
  oacute: 'ó',
  Oacute: 'Ó',
  ocirc: 'ô',
  Ocirc: 'Ô',
  otilde: 'õ',
  Otilde: 'Õ',
  uacute: 'ú',
  Uacute: 'Ú',
  ccedil: 'ç',
  Ccedil: 'Ç',
  ordm: 'º',
  ordf: 'ª',
};

function apenasDigitos(valor: unknown): string {
  return String(valor ?? '').replace(/\D/g, '');
}

function normalizarMaiusculo(txt: unknown): string {
  return String(txt ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function decodificarEntidadesHtml(texto: string): string {
  return texto
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (m, nome: string) => ENTIDADES_HTML[nome] ?? m);
}

function limparCelulaHtml(fragmento: string): string {
  const semTags = fragmento.replace(/<[^>]+>/g, ' ');
  return decodificarEntidadesHtml(semTags).replace(/\s+/g, ' ').trim();
}

export function escapeHtml(s: unknown): string {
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

export function normalizarCep8Digitos(cepRaw: unknown): string {
  let dig = apenasDigitos(cepRaw);
  if (dig.length === 7) {
    dig = `0${dig}`;
  }
  return dig;
}

export function formatarDocumentoBr(docRaw: unknown): string {
  const dig = apenasDigitos(docRaw);
  if (dig.length === 14) {
    return `${dig.slice(0, 2)}.${dig.slice(2, 5)}.${dig.slice(5, 8)}/${dig.slice(8, 12)}-${dig.slice(12)}`;
  }
  if (dig.length === 11) {
    return `${dig.slice(0, 3)}.${dig.slice(3, 6)}.${dig.slice(6, 9)}-${dig.slice(9)}`;
  }
  return String(docRaw ?? '').trim();
}

/**
 * Decodifica o buffer HTML do Classic ASP Decjuiz (ISO-8859-1 por padrão quando sem charset UTF-8).
 */
export function decodificarHtmlIso88591(
  buffer: ArrayBuffer | Uint8Array,
  contentType = '',
): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const ctLower = String(contentType ?? '').toLowerCase();

  if (ctLower.includes('8859') || ctLower.includes('1252') || ctLower.includes('latin')) {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
  if (ctLower.includes('utf-8') || ctLower.includes('utf8')) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  // Sem charset explícito: tenta UTF-8 estrito; ao encontrar byte Latin-1 (ex.: 0xE7 em "Endereço"), cai para ISO-8859-1.
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('iso-8859-1').decode(bytes);
  }
}

/**
 * Quebra uma linha bruta de endereço ("RUA EXEMPLO 123 APTO 4") em logradouro, número e complemento.
 */
export function parsearEnderecoRaw(endRaw: string): EnderecoParseado {
  const bruto = String(endRaw ?? '').replace(/\s+/g, ' ').trim();
  if (!bruto) {
    return { logradouro: '', numero: 'S/N', complemento: '', raw: '' };
  }

  const tokens = bruto.split(' ');
  const numeroIdx = tokens.findIndex((t) => /^\d+$/.test(t));

  if (numeroIdx > -1) {
    const logradouro = tokens.slice(0, numeroIdx).join(' ').replace(/,\s*$/, '').trim();
    const numero = tokens[numeroIdx] ?? 'S/N';
    let resto = tokens.slice(numeroIdx + 1).join(' ').trim();
    if (resto.startsWith('-') || resto.startsWith(',')) {
      resto = resto.slice(1).trim();
    }
    return { logradouro, numero, complemento: resto, raw: bruto };
  }

  return { logradouro: bruto, numero: 'S/N', complemento: '', raw: bruto };
}

function ehPaginaSessaoInativa(html: string, meta?: MetaRespostaDecjuiz): boolean {
  if (meta?.status !== undefined) {
    if (meta.status === 401 || meta.status === 403 || meta.status >= 500) {
      return true;
    }
  }

  const url = String(meta?.finalUrl ?? '').toLowerCase();
  if (url.includes('/autenticacao/') || url.includes('acesso.gov.br') || url.includes('/login')) {
    return true;
  }

  const temCelulaDecjuiz = /\bazulEsquerdaNeg\b/i.test(html);
  if (/autenticacao\/login/i.test(html) || /formul[aá]rio de login/i.test(html)) {
    return true;
  }

  if (!temCelulaDecjuiz) {
    const texto = limparCelulaHtml(html);
    if (
      /(acesso\.gov\.br|certificado\s+digital|sess[aã]o\s+expirada|autentica[cç][aã]o|fa[cç]a\s+login|entrar\s+com\s+gov\.br|acesso\s+negado)/i.test(
        texto,
      )
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Faz parsing 100% puro (sem DOM) do HTML retornado pelo Decjuiz (`detalheNICPF.asp` / `detalheNICNPJ.asp`).
 * Extrai pares `td.azulEsquerdaNeg` + próximo `td`, completa zero à esquerda em CEPs de 7 dígitos
 * e sinaliza `{ ativo: false }` quando a sessão e-CAC expirou/redirecionou para login.
 */
export function parsearHtmlDecjuiz(
  html: string,
  meta?: MetaRespostaDecjuiz,
): ResultadoParseDecjuiz {
  const bruto = String(html ?? '');

  if (ehPaginaSessaoInativa(bruto, meta)) {
    return {
      ativo: false,
      encontrado: false,
      motivo: 'sessao_inativa',
      campos: {},
    };
  }

  const regexPar =
    /<td\b[^>]*\bclass\s*=\s*(?:"[^"]*\bazulEsquerdaNeg\b[^"]*"|'[^']*\bazulEsquerdaNeg\b[^']*'|\bazulEsquerdaNeg\b)[^>]*>([\s\S]*?)<\/td>\s*<td\b[^>]*>([\s\S]*?)<\/td>/gi;

  const campos: Record<string, string> = {};
  let match: RegExpExecArray | null;

  let nomePf = '';
  let nomeEmpresa = '';
  let cpf = '';
  let cnpj = '';
  let cpfResponsavel = '';
  let cepRaw = '';
  let enderecoRaw = '';
  let complementoDireto = '';
  let bairro = '';
  let municipio = '';
  let uf = '';

  while ((match = regexPar.exec(bruto)) !== null) {
    const rawLabel = limparCelulaHtml(match[1] ?? '').replace(/:/g, '').trim();
    const valor = limparCelulaHtml(match[2] ?? '');
    if (!rawLabel) continue;

    const label = normalizarMaiusculo(rawLabel);
    campos[label] = valor;

    if (label.includes('CPF') && label.includes('RESP')) {
      cpfResponsavel = apenasDigitos(valor);
    } else if (label === 'CNPJ' || label.includes('CNPJ')) {
      cnpj = apenasDigitos(valor);
    } else if (label === 'CPF' || label.includes('CPF')) {
      cpf = apenasDigitos(valor);
    }

    if (
      label.includes('NOME EMPRESARIAL') ||
      label.includes('RAZAO SOCIAL') ||
      label.includes('NOME FANTASIA')
    ) {
      if (!nomeEmpresa || label.includes('EMPRESARIAL') || label.includes('RAZAO')) {
        nomeEmpresa = valor;
      }
    } else if (label.includes('NOME') && (label.includes('COMPLETO') || !nomePf)) {
      if (!label.includes('MAE') && !label.includes('PAI') && !label.includes('MUNICIP')) {
        nomePf = valor;
      }
    }

    if (label === 'CEP' || label.includes('CEP')) {
      cepRaw = valor;
    }

    if (
      label === 'ENDERECO' ||
      label.includes('ENDERE') ||
      label.includes('LOGRADOURO') ||
      label === 'RUA' ||
      label === 'AVENIDA'
    ) {
      if (!enderecoRaw || label === 'ENDERECO' || label.includes('LOGRADOURO')) {
        enderecoRaw = valor;
      }
    }

    if (label.includes('COMPLEMENTO')) {
      complementoDireto = valor;
    }
    if (label.includes('BAIRRO')) {
      bairro = valor;
    }
    if (label.includes('MUNICIP') || label.includes('CIDADE')) {
      municipio = valor;
    }
    if (label === 'UF' || label === 'ESTADO') {
      uf = valor;
    }
  }

  if (Object.keys(campos).length === 0) {
    const textoLimpo = normalizarMaiusculo(limparCelulaHtml(bruto));
    if (textoLimpo.includes('NENHUM REGISTRO') || textoLimpo.includes('NAO ENCONTRAD')) {
      return {
        ativo: true,
        encontrado: false,
        motivo: 'nenhum_registro',
        campos: {},
      };
    }
    return {
      ativo: true,
      encontrado: false,
      motivo: 'sem_dados',
      campos: {},
    };
  }

  const cep = normalizarCep8Digitos(cepRaw);
  const parsedEnd = parsearEnderecoRaw(enderecoRaw);
  const ehCnpj = Boolean(cnpj || nomeEmpresa);

  const dados: DadosDecjuiz = {
    tipo: ehCnpj ? 'CNPJ' : 'CPF',
    tipoOrigem: ehCnpj ? 'CNPJ_NORMAL' : 'CPF_DIRETO',
    nome: (ehCnpj ? nomeEmpresa : nomePf).trim(),
    documento: ehCnpj ? cnpj : cpf,
    ...(cpfResponsavel ? { cpfResponsavel } : {}),
    logradouro: parsedEnd.logradouro,
    numero: parsedEnd.numero,
    complemento: complementoDireto || parsedEnd.complemento,
    bairro,
    municipio,
    uf,
    cep,
    enderecoRaw: parsedEnd.raw,
  };

  return {
    ativo: true,
    encontrado: Boolean(dados.cep || dados.logradouro || dados.enderecoRaw || dados.documento),
    dados,
    campos,
  };
}

/**
 * Normaliza logradouro para deduplicação (remove acentos, tipos de via, títulos e preposições).
 */
export function normalizarLogradouro(logradouro: string): string {
  return normalizarMaiusculo(logradouro)
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(
      /\b(RUA|R|AVENIDA|AV|ALAMEDA|AL|TRAVESSA|TV|TRAV|PRACA|PCA|ESTRADA|EST|ESTR|RODOVIA|ROD|DOUTOR|DR|DRA|PROFESSOR|PROF|ENGENHEIRO|ENG|PRESIDENTE|PRES|GENERAL|GEN|CORONEL|CEL|MARECHAL|MAL|SENADOR|SEN|DEPUTADO|DEP|DONA|SAO|SANTO|SANTA|DE|DA|DO|DAS|DOS)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDistancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const custos = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) {
    custos[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    let diagAnterior = custos[0] ?? 0;
    custos[0] = i;
    for (let j = 1; j <= n; j++) {
      const cima = custos[j] ?? 0;
      const esq = custos[j - 1] ?? 0;
      const custoSub = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      const novo = Math.min(cima + 1, esq + 1, diagAnterior + custoSub);
      diagAnterior = cima;
      custos[j] = novo;
    }
  }

  return custos[n] ?? Math.max(m, n);
}

/**
 * Calcula similaridade (0..1) entre dois logradouros já normalizados.
 */
export function similaridadeLogradouro(a: string, b: string): number {
  const s1 = normalizarLogradouro(a);
  const s2 = normalizarLogradouro(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  const maxLen = Math.max(s1.length, s2.length);
  const dist = levenshteinDistancia(s1, s2);
  return (maxLen - dist) / maxLen;
}

function normalizarNumeroEndereco(numRaw: unknown): string {
  const s = normalizarMaiusculo(numRaw);
  if (!s || s === 'SN' || s === 'S/N' || s === 'SEM NUMERO' || s === '0') {
    return '';
  }
  const dig = apenasDigitos(s).replace(/^0+/, '');
  return dig || s;
}

function extrairNumerosComplemento(compRaw: unknown): string {
  const s = normalizarMaiusculo(compRaw);
  if (!s) return '';
  const nums = s.match(/\d+/g);
  return nums ? nums.map((n) => n.replace(/^0+/, '') || '0').join('-') : '';
}

function extrairCamposComparacao(end: EnderecoComparacao): {
  logradouro: string;
  numero: string;
  complemento: string;
  cep: string;
} {
  if (typeof end === 'string') {
    const mCep = end.match(/(?:CEP\s*:?\s*)?(\d{5}-?\d{3}|\b\d{7}\b)/i);
    const cep = mCep?.[1] ? normalizarCep8Digitos(mCep[1]) : '';
    const partes = end.split(',').map((p) => p.trim());
    if (partes.length >= 2) {
      const rua = partes[0] ?? '';
      const num = partes[1] ?? '';
      const comp = partes.length >= 4 ? (partes[2] ?? '') : '';
      return {
        logradouro: rua,
        numero: normalizarNumeroEndereco(num),
        complemento: comp,
        cep,
      };
    }
    const parsed = parsearEnderecoRaw(end);
    return {
      logradouro: parsed.logradouro,
      numero: normalizarNumeroEndereco(parsed.numero),
      complemento: parsed.complemento,
      cep,
    };
  }

  const cepBruto =
    end.cep && typeof end.cep === 'object'
      ? (end.cep.numero ?? end.cep.cep ?? end.cep.codigo ?? '')
      : (end.cep ?? end.numeroCep ?? '');

  return {
    logradouro: String(end.logradouro ?? end.nomeLogradouro ?? end.rua ?? '').trim(),
    numero: normalizarNumeroEndereco(end.numero ?? end.numeroEndereco ?? ''),
    complemento: String(end.complemento ?? '').trim(),
    cep: normalizarCep8Digitos(cepBruto),
  };
}

/**
 * Verifica se dois endereços (ex.: API do PJe vs INFOJUD) representam o mesmo local:
 * - CEPs (8 dígitos) não podem divergir;
 * - Números não podem divergir;
 * - Números no complemento (quando ambos presentes) devem coincidir;
 * - Similaridade de logradouro >= 0.68 (ou um contido no outro) com mesmo CEP, ou >= 0.85 sem CEP igual.
 */
export function enderecosEquivalentes(
  endApi: EnderecoComparacao,
  endInfojud: EnderecoComparacao,
): boolean {
  const a = extrairCamposComparacao(endApi);
  const b = extrairCamposComparacao(endInfojud);

  if (a.cep.length === 8 && b.cep.length === 8 && a.cep !== b.cep) {
    return false;
  }

  if (a.numero && b.numero && a.numero !== b.numero) {
    return false;
  }

  const compNumsA = extrairNumerosComplemento(a.complemento);
  const compNumsB = extrairNumerosComplemento(b.complemento);
  if (compNumsA && compNumsB && compNumsA !== compNumsB) {
    return false;
  }

  const cepIgual = a.cep.length === 8 && a.cep === b.cep;
  const ruaA = normalizarLogradouro(a.logradouro);
  const ruaB = normalizarLogradouro(b.logradouro);

  if (!ruaA || !ruaB) {
    return cepIgual && a.numero === b.numero;
  }

  const sim = similaridadeLogradouro(ruaA, ruaB);
  const contido = ruaA.includes(ruaB) || ruaB.includes(ruaA);

  if (cepIgual) {
    return sim >= 0.68 || contido;
  }

  return sim >= 0.85;
}

function extrairSocios(item: ResultadoCertidaoInfojud): SocioCertidaoInfojud[] {
  const lista: SocioCertidaoInfojud[] = [];
  if (Array.isArray(item.socios)) {
    lista.push(...item.socios);
  }
  if (Array.isArray(item.socio)) {
    lista.push(...item.socio);
  } else if (item.socio) {
    lista.push(item.socio);
  }
  return lista.filter((s) => Boolean(s && (s.nome || s.cpf)));
}

/**
 * Monta o título/descrição da certidão INFOJUD.
 * Regra obrigatória: **somente partes efetivamente pesquisadas do processo** entram no título;
 * sócios descobertos a partir de CNPJ NUNCA entram no título.
 */
export function montarTituloCertidaoInfojud(
  partesPesquisadas: ReadonlyArray<ResultadoCertidaoInfojud | string>,
): string {
  const vistos = new Set<string>();
  const nomes: string[] = [];

  for (const item of partesPesquisadas) {
    const nome = (typeof item === 'string' ? item : item?.nome ?? '').trim();
    if (!nome) continue;
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    nomes.push(nome);
  }

  return nomes.length > 0 ? `Infojud - ${nomes.join(', ')}` : 'Infojud';
}

/**
 * Monta o corpo HTML da certidão INFOJUD pronto para `executarAnexarHtml` (minuta A).
 * Sócios descobertos via CNPJ aparecem indentados logo abaixo da empresa, nunca no título.
 */
export function montarHtmlCertidaoInfojud(
  resultados: ReadonlyArray<ResultadoCertidaoInfojud>,
  opts: MontarHtmlCertidaoOptions = {},
): string {
  const incluirCabecalho = opts.incluirCabecalho !== false;
  const styleTitulo =
    'font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:center;text-indent:4.5cm;';
  const styleCorpo =
    'font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:justify;text-indent:4.5cm;';
  const styleSocio =
    'font-size:12pt;line-height:1.5;margin-left:1cm;text-align:justify;text-indent:4.5cm;';

  const partesHtml: string[] = [];

  if (incluirCabecalho) {
    partesHtml.push(
      `<p style="${styleTitulo}" class="corpo"><strong>JUNTADA - pesquisa INFOJUD</strong></p>`,
    );
    partesHtml.push(
      `<p class="corpo" style="${styleCorpo}">Nessa data, procedo à juntada de pesquisa INFOJUD de endereços:</p>`,
    );
  }

  resultados.forEach((bloco, i) => {
    const num = `${i + 1}. `;
    const ehEmpresa =
      bloco.tipo === 'EMPRESA' ||
      bloco.tipoDoc === 'CNPJ' ||
      apenasDigitos(bloco.documento).length === 14;

    if (ehEmpresa) {
      const nomeEmpresa = escapeHtml((bloco.nome || 'Empresa').trim());
      const cnpj = escapeHtml(formatarDocumentoBr(bloco.documento));
      const endEmpresa = escapeHtml((bloco.endereco || 'Endereço não informado').trim());

      partesHtml.push(
        `<p class="corpo" style="${styleCorpo}"><strong>${num}${nomeEmpresa} - CNPJ ${cnpj}</strong></p>`,
      );
      partesHtml.push(`<p class="corpo" style="${styleCorpo}">${endEmpresa}</p>`);

      const socios = extrairSocios(bloco);
      for (const sc of socios) {
        const socioNome = escapeHtml((sc.nome || '').trim());
        const socioCpf = escapeHtml(formatarDocumentoBr(sc.cpf));
        const socioEnd = escapeHtml((sc.endereco || 'Endereço não informado').trim());

        partesHtml.push(
          `<p class="corpo" style="${styleSocio}"><u>${socioNome} (sócio desta empresa) - CPF ${socioCpf}</u></p>`,
        );
        partesHtml.push(`<p class="corpo" style="${styleSocio}">${socioEnd}</p>`);
      }
    } else {
      const nomePf = escapeHtml((bloco.nome || 'Parte').trim());
      const cpf = escapeHtml(formatarDocumentoBr(bloco.documento));
      const endPf = escapeHtml((bloco.endereco || 'Endereço não informado').trim());

      partesHtml.push(
        `<p class="corpo" style="${styleCorpo}"><strong>${num}${nomePf} - CPF ${cpf}</strong></p>`,
      );
      partesHtml.push(`<p class="corpo" style="${styleCorpo}">${endPf}</p>`);
    }
  });

  return partesHtml.join('');
}

// ═══════════════════════════════════════════════════════════════
// AUTUAÇÃO & MINUTA AUD (paridade com 88c540e:infojud.js)
// ═══════════════════════════════════════════════════════════════

export type ClassificacaoEnderecoAutuacao = 'NOVO' | 'JA_CONSTA' | 'SEM_ENDERECO';

export interface ParteEnderecosAutuacao {
  nome: string;
  documento: string;
  idPessoa: number | null;
  enderecos: EnderecoComparacao[];
}

export interface EntradaMinutaAudInfojud {
  tipo?: 'PF' | 'EMPRESA' | 'CPF' | 'CNPJ';
  tipoDoc?: 'CPF' | 'CNPJ';
  nome?: string;
  documento?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  cep?: string;
  enderecoRaw?: string;
  endereco?: string;
  cpfResponsavel?: string;
  dados?: DadosDecjuiz;
  socio?: SocioCertidaoInfojud | null;
  certidaoItem?: ResultadoCertidaoInfojud;
}

const ALIASES_SEMANTICO: Record<string, string> = {
  JARDIM: 'JD',
  PARQUE: 'PQ',
  VILA: 'VL',
  AVENIDA: 'AV',
  RUA: 'R',
  DOUTOR: 'DR',
  PROFESSOR: 'PROF',
  ENGENHEIRO: 'ENG',
  SANTA: 'STA',
  SANTO: 'STO',
  SAO: 'S',
  PRESIDENTE: 'PRES',
  GENERAL: 'GEN',
  CORONEL: 'CEL',
  CONSELHEIRO: 'CONS',
  BRIGADEIRO: 'BRIG',
};

const STOPWORDS_SEMANTICO = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'A', 'O']);

function tokensLogradouroSemantico(txt: string): string[] {
  const limpo = normalizarMaiusculo(txt)
    .replace(
      /^(RUA|R\.?|AVENIDA|AV\.?|ALAMEDA|AL\.?|PRACA|PCA\.?|TRAVESSA|TV\.?|ESTRADA|EST\.?|RODOVIA|ROD\.?)\s+/,
      '',
    )
    .replace(/[^A-Z0-9\s]/g, ' ')
    .trim();
  return limpo
    .split(/\s+/)
    .filter((t) => Boolean(t && !STOPWORDS_SEMANTICO.has(t)))
    .map((t) => ALIASES_SEMANTICO[t] ?? t);
}

function logradourosSemanticamenteIguais(rua1: string, rua2: string): boolean {
  if (!rua1 || !rua2) return false;
  const t1 = tokensLogradouroSemantico(rua1);
  const t2 = tokensLogradouroSemantico(rua2);
  if (!t1.length || !t2.length) return false;
  const s1 = t1.join(' ');
  const s2 = t2.join(' ');
  if (s1 === s2 || s1.includes(s2) || s2.includes(s1)) return true;
  if (similaridadeLogradouro(s1, s2) >= 0.75) return true;

  const set2 = new Set(t2);
  const inter = t1.filter((x) => set2.has(x)).length;
  if (inter / Math.min(t1.length, t2.length) >= 0.7) return true;

  const hits = t1.filter((a) =>
    t2.some((b) => {
      if (a === b) return true;
      const maxLen = Math.max(a.length, b.length);
      if (maxLen === 0) return false;
      return (maxLen - levenshteinDistancia(a, b)) / maxLen >= 0.82;
    }),
  ).length;
  return hits / t1.length >= 0.75;
}

/**
 * Carrega os endereços cadastrados na autuação de todas as partes do processo
 * (incluindo fallback `/pje-comum-api/api/pessoas/id/{idPessoa}/enderecos`).
 * Retorna um `Map` indexado pelos dígitos (11 ou 14) do CPF/CNPJ da parte.
 */
export async function carregarEnderecosAutuacaoProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<Map<string, ParteEnderecosAutuacao>> {
  const mapa = new Map<string, ParteEnderecosAutuacao>();
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return mapa;

  try {
    const resPartes = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${pid}/partes`,
    );
    const raw = resPartes.data;
    const lista: Array<Record<string, unknown>> = Array.isArray(raw)
      ? (raw as Array<Record<string, unknown>>)
      : raw && typeof raw === 'object'
        ? (Object.values(raw as Record<string, unknown>)
            .flat()
            .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')))
        : [];

    for (const p of lista) {
      const doc = apenasDigitos(
        p.documento ?? p.numeroDocumentoPrincipal ?? p.cpf ?? p.cnpj ?? '',
      );
      if (doc.length !== 11 && doc.length !== 14) continue;

      const enderecos: EnderecoComparacao[] = [];
      if (p.endereco) enderecos.push(p.endereco as EnderecoComparacao);
      if (Array.isArray(p.enderecos)) {
        enderecos.push(...(p.enderecos as EnderecoComparacao[]));
      }

      const pessoaObj = p.pessoa as { id?: number } | undefined;
      const idPessoaRaw = p.idPessoa ?? pessoaObj?.id ?? null;
      const idPessoa =
        idPessoaRaw && Number.isFinite(Number(idPessoaRaw)) ? Number(idPessoaRaw) : null;

      if (enderecos.length === 0 && idPessoa) {
        try {
          const rEnd = await client.request<unknown>(
            `/pje-comum-api/api/pessoas/id/${idPessoa}/enderecos`,
            { params: { tamanhoPagina: 20 } },
          );
          const dataEnd = rEnd.data;
          const arr = Array.isArray(dataEnd)
            ? dataEnd
            : dataEnd &&
                typeof dataEnd === 'object' &&
                Array.isArray((dataEnd as { resultado?: unknown }).resultado)
              ? ((dataEnd as { resultado: unknown[] }).resultado)
              : [];
          enderecos.push(...(arr as EnderecoComparacao[]));
        } catch {
          // Segue sem endereços adicionais desta pessoa
        }
      }

      const existente = mapa.get(doc);
      if (existente) {
        existente.enderecos.push(...enderecos);
      } else {
        mapa.set(doc, {
          nome: String(p.nome ?? '').trim(),
          documento: doc,
          idPessoa,
          enderecos,
        });
      }
    }
  } catch {
    // Falha na leitura de partes devolve mapa vazio
  }

  return mapa;
}

/**
 * Classifica um endereço obtido no Infojud em relação aos endereços da autuação:
 * - `'SEM_ENDERECO'`: o endereço do Infojud está vazio/sem dados mínimos;
 * - `'JA_CONSTA'`: coincide semanticamente com ao menos um endereço da autuação;
 * - `'NOVO'`: endereço inédito (não consta na autuação).
 */
export function classificarEnderecoAutuacao(
  endInfojud: EnderecoComparacao | DadosDecjuiz | null | undefined,
  endsAutuacao: ReadonlyArray<EnderecoComparacao> | null | undefined,
): ClassificacaoEnderecoAutuacao {
  if (!endInfojud) return 'SEM_ENDERECO';

  const camposInf = extrairCamposComparacao(endInfojud);
  if (!camposInf.logradouro && !camposInf.cep) {
    return 'SEM_ENDERECO';
  }

  const listaAut = Array.isArray(endsAutuacao) ? endsAutuacao : [];
  if (listaAut.length === 0) return 'NOVO';

  for (const endAut of listaAut) {
    if (!endAut) continue;
    if (enderecosEquivalentes(endAut, endInfojud)) {
      return 'JA_CONSTA';
    }
    const camposAut = extrairCamposComparacao(endAut);
    if (camposInf.numero && camposAut.numero && camposInf.numero !== camposAut.numero) {
      continue;
    }
    if (
      camposInf.logradouro &&
      camposAut.logradouro &&
      logradourosSemanticamenteIguais(camposAut.logradouro, camposInf.logradouro)
    ) {
      if (camposInf.cep.length === 8 && camposAut.cep.length === 8 && camposInf.cep !== camposAut.cep) {
        continue;
      }
      return 'JA_CONSTA';
    }
  }

  return 'NOVO';
}

function formatarEnderecoAudInline(d: DadosDecjuiz): string {
  const num = d.numero && d.numero !== 'S/N' ? d.numero : '';
  const partes = [d.logradouro, num, d.complemento].filter(Boolean);
  if (d.bairro && !partes.join(' ').toUpperCase().includes(d.bairro.toUpperCase())) {
    partes.push(d.bairro);
  }
  let txt = partes.join(' ').trim() || String(d.enderecoRaw ?? '').trim();
  const local = [d.municipio, d.uf].filter(Boolean).join('/');
  const cep = apenasDigitos(d.cep);
  if (cep) txt += `${txt ? ', ' : ''}CEP ${cep}`;
  if (local) txt += `${txt ? ' - ' : ''}${local}`;
  return txt || 'Endereço não informado';
}

/**
 * Gera texto em formato de minuta para o painel AUD / ata de audiência.
 * Aceita `DadosDecjuiz`, `ResultadoConsultaInfojud` ou `ResultadoCertidaoInfojud`.
 */
export function gerarTextoMinutaAudInfojud(resultado: EntradaMinutaAudInfojud): string {
  const dados = resultado.dados;
  const socio = resultado.socio ?? null;
  const certItem = resultado.certidaoItem;

  const docBruto =
    dados?.documento ?? certItem?.documento ?? resultado.documento ?? '';
  const docDig = apenasDigitos(docBruto);
  const ehEmpresa =
    dados?.tipo === 'CNPJ' ||
    resultado.tipo === 'EMPRESA' ||
    resultado.tipo === 'CNPJ' ||
    resultado.tipoDoc === 'CNPJ' ||
    docDig.length === 14;

  const nome = (dados?.nome ?? certItem?.nome ?? resultado.nome ?? (ehEmpresa ? 'Empresa' : 'Parte')).trim();

  if (ehEmpresa) {
    const linhas: string[] = [];
    const cnpjFmt = formatarDocumentoBr(docDig || docBruto);
    const endEmp = dados
      ? formatarEnderecoAudInline(dados)
      : (certItem?.endereco ?? resultado.endereco ?? 'Endereço não informado');
    linhas.push(`Empresa pesquisada: ${nome} (${cnpjFmt})`);
    linhas.push(`Endereço Infojud: ${endEmp}`);

    const cpfResp = apenasDigitos(socio?.cpf ?? dados?.cpfResponsavel ?? resultado.cpfResponsavel ?? '');
    if (cpfResp || socio) {
      if (cpfResp) {
        linhas.push(`Responsável no infojud: (${formatarDocumentoBr(cpfResp)})`);
      }
      if (socio) {
        const endSocio = socio.endereco ? `, residente no endereço: ${socio.endereco}` : '';
        linhas.push(
          `Dados do responsável no infojud: ${socio.nome}, CPF nº ${formatarDocumentoBr(socio.cpf)}${endSocio}.`,
        );
      }
    }
    return linhas.join('\n');
  }

  const cpfFmt = formatarDocumentoBr(docDig || docBruto);
  if (dados) {
    const num = dados.numero && dados.numero !== 'S/N' ? dados.numero : '';
    const endBase = [dados.logradouro, num, dados.complemento, dados.bairro]
      .filter(Boolean)
      .join(' ')
      .trim() || String(dados.enderecoRaw ?? '').trim();
    const local = [dados.municipio, dados.uf].filter(Boolean).join('/');
    const cep = apenasDigitos(dados.cep);
    const partes = [
      nome,
      cpfFmt ? `CPF nº ${cpfFmt}` : '',
      endBase ? `residente no endereço: ${endBase}` : '',
    ].filter(Boolean);
    let texto = partes.join(', ');
    if (cep) texto += `, CEP ${cep}`;
    if (local) texto += ` - ${local}`;
    return `${texto}.`;
  }

  const endTexto = (certItem?.endereco ?? resultado.endereco ?? '').trim();
  const partes = [
    nome,
    cpfFmt ? `CPF nº ${cpfFmt}` : '',
    endTexto ? `residente no endereço: ${endTexto}` : '',
  ].filter(Boolean);
  return `${partes.join(', ')}.`;
}
