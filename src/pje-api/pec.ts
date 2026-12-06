import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  buscarModeloPorNome,
  extrairLista,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  obterTimeline,
  parseComandosEspeciais,
  type TimelineItem,
  type TopicoMinuta,
} from '@/pje-api/processo';

export type PoloPecCodigo = 'A' | 'P' | 'T';

export interface EnderecoDestinatarioPec {
  id?: number;
  idPessoa?: number;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  idMunicipio?: number;
  municipio?: string;
  estado?: { id: number; sigla: string; descricao: string };
  pais?: { id: number; codigo: string; descricao: string };
  nroCep?: string;
  correspondencia?: boolean;
  situacao?: string;
  [chave: string]: unknown;
}

export interface DestinatarioPec {
  id?: number;
  idPessoa?: number;
  idParteProcesso?: number;
  nome?: string;
  nomeParte?: string;
  documento?: string;
  cpf?: string;
  cnpj?: string;
  email?: string;
  nomeFantasia?: string;
  procuradoria?: unknown;
  domicilioEletronico?: boolean;
  ehDomicilioEletronico?: boolean;
  prazoExpedienteAutomatico?: number;
  idDestinatarioExpedienteDomicilioEletronico?: number;
  tipoDestinatario?: { id?: number; descricao?: string };
  parteProcessualResumo?: { idProcessoParte?: number };
  endereco?: EnderecoDestinatarioPec | null;
  _poloOrigem?: PoloPecCodigo;
  [chave: string]: unknown;
}

export interface DestinatarioSelecionadoPec {
  dest: DestinatarioPec;
  qtd?: number;
  meio?: string | null;
}

export interface UsuarioAssinaturaPec {
  id: number;
  nome?: string;
  login?: string;
}

export interface ComunicacaoPecInput {
  idProcesso: number;
  modelo: string;
  tipo?: string;
  subtipo?: string;
  descricao?: string;
  prazo?: number | string;
  tipoPrazo?: string;
  sigilo?: string | boolean;
  comandosEspeciais?: string;
  nomeBotao?: string;
  destinatariosPreSelecionados?: DestinatarioSelecionadoPec[];
  forcarEscolherDestinatarios?: boolean;
  selecionarDestinatarios?: (
    destinatarios: DestinatarioPec[],
    contexto: {
      titulo: string;
      permitirEscolhaMeio: boolean;
      forcarCorreiosPadrao: boolean;
    },
  ) => Promise<DestinatarioSelecionadoPec[] | null>;
  usuarioAssinatura?: UsuarioAssinaturaPec;
  cepTrt?: string;
  origin?: string;
}

export interface RascunhoAtoAgrupadoPec {
  codigoTipoExpediente: string;
  codigoTipoPrazo: string;
  prazoDiasUteis?: number;
  tipoDocumento: Record<string, unknown>;
  documento: Record<string, unknown>;
  documentoMinuta: {
    topicos: TopicoMinuta[];
    conteudoCabecalho?: string;
  };
}

export interface ComunicacaoPecResultado {
  ok: true;
  destinatario: string;
  modelo: string;
  quantidade: number;
  minutasReaproveitadas: number;
  httpStatus: number;
  aviso?: string;
  urlConferencia: string;
  rascunhoAtoAgrupado: RascunhoAtoAgrupadoPec;
}

interface TipoExpedienteApi {
  codigo: string;
  descricao?: string;
  [k: string]: unknown;
}

interface TipoDocumentoPecApi {
  id: number;
  codigoDocumento?: string;
  nomeTipoProcessoDocumento?: string;
  tipoDocumentoProcesso?: TipoDocumentoPecApi;
  tipoDocumento?: TipoDocumentoPecApi;
  [k: string]: unknown;
}

interface PapelSignatarioApi {
  nome?: string;
  identificador?: string;
}

interface MeioExpedicaoApi {
  id: number;
  idConfiguracaoExpedicaoSistemaExterno?: number;
  meioExpedicao?: {
    codigo?: string;
    descricao?: string;
    tipoExpedicao?: { codigo?: string };
  };
}

interface ExpedienteMateriaApi {
  id?: number;
  tipoPrazo?: string;
  bloqueiaPrazo?: boolean;
  [k: string]: unknown;
}

interface MinutaTemporariaApi {
  id?: number;
  tipoDocumento?: { id?: number };
  expedienteParteProcessual?: {
    pessoaParte?: { id?: number };
    idProcessoParteExpediente?: number;
    idProcessoParteExpedienteEndereco?: number;
  };
  documentoProcessualPDF?: Record<string, unknown> & { id?: number };
  documentoMinuta?: {
    topicos?: TopicoMinuta[];
    conteudoCabecalho?: string;
    [k: string]: unknown;
  };
  anexosPdf?: unknown[];
}

interface ParametrosMinutaP {
  estruturasDocumento?: Array<{ id?: number; padraoFuncionalidade?: boolean; [k: string]: unknown }>;
}

const STOPWORDS_NOME = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'e',
  'ou',
  'em',
  'para',
  'com',
  'sem',
  'ltda',
  'me',
  'epp',
  'sa',
  's/a',
  'eireli',
  'cia',
  'advogado',
  'advogados',
  'suscitado',
  'suscitada',
  'suscitados',
  'suscitadas',
]);

const MAPA_CHAVE_POLO: Record<PoloPecCodigo, 'ATIVO' | 'PASSIVO' | 'TERCEIROS'> = {
  A: 'ATIVO',
  P: 'PASSIVO',
  T: 'TERCEIROS',
};

function decodificarBase64Utf8(b64: string): string {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    try {
      return atob(b64);
    } catch {
      return '';
    }
  }
}

/**
 * Decodifica conteúdo de documento da API do PJe (string HTML ou objeto `{ conteudoBase64 | conteudo }`)
 * em texto plano sem depender de `DOMParser`.
 */
export function decodificarConteudoDocumento(data: unknown): string {
  if (!data) return '';
  let bruto = '';
  if (typeof data === 'string') {
    bruto = data;
  } else if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.conteudoBase64 === 'string' && obj.conteudoBase64) {
      bruto = decodificarBase64Utf8(obj.conteudoBase64);
    } else if (typeof obj.conteudo === 'string' && obj.conteudo) {
      bruto = obj.conteudo;
    }
  }
  if (!bruto || bruto.startsWith('%PDF-')) return '';
  return bruto
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function casarNomeDestinatario(nomeAlvo: string, textoNorm: string): boolean {
  const tokens = normalizarCompacto(nomeAlvo)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS_NOME.has(t));
  if (tokens.length < 2) return false;
  const primeiro = tokens[0]!;
  const ultimo = tokens[tokens.length - 1]!;
  const re = new RegExp(`\\b${primeiro}\\b[\\s\\S]{0,60}\\b${ultimo}\\b`, 'i');
  return re.test(textoNorm);
}

export function extrairReusMencionadosNoTexto(
  texto: string,
  destLista: DestinatarioPec[],
  padraoProximidade?: string | null,
): DestinatarioPec[] {
  if (!texto || !Array.isArray(destLista) || destLista.length === 0) return [];

  let textoAlvo = texto;
  if (padraoProximidade) {
    const reProx = new RegExp(padraoProximidade, 'gi');
    const trechos: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = reProx.exec(texto)) !== null) {
      const inicio = m.index + m[0].length;
      let janela = texto.slice(inicio, inicio + 600);
      const mFim = janela.match(/(\n\s*\n|\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/);
      if (mFim && typeof mFim.index === 'number') {
        janela = janela.slice(0, mFim.index + 1);
      }
      trechos.push(janela);
      if (m[0].length === 0) reProx.lastIndex++;
    }
    if (trechos.length === 0) return [];
    textoAlvo = trechos.join(' ... ');
  }

  const textoDigitos = textoAlvo.replace(/\D/g, '');
  const matchCpf: DestinatarioPec[] = [];
  const matchCnpj: DestinatarioPec[] = [];
  const vistosDoc = new Set<string>();

  for (const d of destLista) {
    const docRaw = String(d.documento ?? d.cpf ?? d.cnpj ?? '').trim();
    const dig = docRaw.replace(/\D/g, '');
    if (dig.length !== 11 && dig.length !== 14) continue;
    if ((docRaw && textoAlvo.includes(docRaw)) || textoDigitos.includes(dig)) {
      const k = `${d.idPessoa ?? d.id ?? d.nome ?? ''}:${dig}`;
      if (vistosDoc.has(k)) continue;
      vistosDoc.add(k);
      if (dig.length === 11) matchCpf.push(d);
      else matchCnpj.push(d);
    }
  }
  if (matchCpf.length > 0) return matchCpf;
  if (matchCnpj.length > 0) return matchCnpj;

  const textoNorm = normalizarCompacto(textoAlvo)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
  const matched: DestinatarioPec[] = [];
  const vistosNome = new Set<string>();

  for (const d of destLista) {
    const nome = String(d.nome ?? d.nomeParte ?? '').trim();
    if (!nome) continue;
    const nomeNorm = normalizarCompacto(nome)
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!nomeNorm || vistosNome.has(nomeNorm)) continue;

    if (
      (nomeNorm.length >= 5 && textoNorm.includes(nomeNorm)) ||
      casarNomeDestinatario(nome, textoNorm)
    ) {
      vistosNome.add(nomeNorm);
      matched.push(d);
    }
  }

  return matched;
}

export async function resolverDestinatariosPorDocumento(
  idProcesso: number,
  tipoDocAlvo: string,
  destLista: DestinatarioPec[],
  padraoProximidade?: string | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: boolean; destinatarios: DestinatarioPec[]; idDoc?: number; tipoDoc?: string }> {
  const mapaTipos: Record<string, string[]> = {
    despacho: ['despacho'],
    decisao: ['decisao', 'decisão'],
    sentenca: ['sentenca', 'sentença'],
  };
  const tipoNorm = normalizarCompacto(tipoDocAlvo);
  const tiposBusca = mapaTipos[tipoNorm] ?? [tipoNorm];

  const tl = await obterTimeline(
    idProcesso,
    { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
    client,
  );

  const docsFlat: TimelineItem[] = [];
  for (const it of tl) {
    docsFlat.push(it);
    for (const ax of it.anexos ?? []) {
      docsFlat.push(ax);
    }
  }

  const candidatosDoc = docsFlat
    .filter((d) => {
      const tp = normalizarCompacto(d.tipo);
      return Boolean(tp) && tiposBusca.some((t) => tp.includes(normalizarCompacto(t))) && Boolean(d.id || d.idDocumento);
    })
    .slice(0, 2);

  for (const docInfo of candidatosDoc) {
    const idDoc = docInfo.id ?? docInfo.idDocumento;
    if (!idDoc) continue;
    try {
      const rCont = await client.request<unknown>(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDoc}/conteudo`,
        { params: { incluirAssinatura: 'false', grau: 1 } },
      );
      const texto = decodificarConteudoDocumento(rCont.data);
      if (!texto) continue;
      const matched = extrairReusMencionadosNoTexto(texto, destLista, padraoProximidade);
      if (matched.length > 0) {
        return { ok: true, destinatarios: matched, idDoc: Number(idDoc), tipoDoc: docInfo.tipo };
      }
    } catch {
      // Tenta o próximo documento candidato
    }
  }

  return { ok: false, destinatarios: [] };
}

export async function resolverEnderecoTrt(
  idPessoa: number,
  cepTrt = '01302906',
  client: PjeApiClient = pjeClientPadrao,
): Promise<EnderecoDestinatarioPec> {
  const cepAlvo = String(cepTrt || '01302906').replace(/\D/g, '');
  if (idPessoa) {
    try {
      const rEnds = await client.request<EnderecoDestinatarioPec[]>(
        `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
      );
      const lista = Array.isArray(rEnds.data) ? rEnds.data : [];
      const hit = lista.find((e) => {
        const c = String(e.nroCep ?? '').replace(/\D/g, '');
        return (Boolean(cepAlvo) && c === cepAlvo) || normalizarCompacto(e.logradouro).includes('tribunal');
      });
      if (hit) return hit;
    } catch {
      // Segue para criação/consulta via CEP
    }
  }

  let cepData: Record<string, unknown> = {};
  try {
    const rCep = await client.request<Record<string, unknown>>(`/pje-comum-api/api/cep/${cepAlvo}`);
    if (rCep.data && typeof rCep.data === 'object') cepData = rCep.data;
  } catch {
    // Usa fallback padrão
  }

  const nroCep =
    (typeof cepData.numero === 'string' && cepData.numero) ||
    `${cepAlvo.slice(0, 5)}-${cepAlvo.slice(5)}`;
  const novoEnd: EnderecoDestinatarioPec = {
    logradouro: String(cepData.nomeLogradouro ?? 'TRIBUNAL REGIONAL DO TRABALHO'),
    numero: '',
    complemento: '',
    bairro: String(cepData.nomeBairro ?? 'CONSOLACAO'),
    idMunicipio: Number(cepData.idMunicipio ?? 4689),
    municipio: String(cepData.nomeMunicipio ?? 'SAO PAULO'),
    estado: {
      id: Number(cepData.idEstado ?? 26),
      sigla: String(cepData.siglaUf ?? 'SP'),
      descricao: String(cepData.nomeEstado ?? 'SÃO PAULO'),
    },
    pais: { id: 271, codigo: '076', descricao: 'Brasil' },
    nroCep,
    correspondencia: false,
    situacao: 'P',
  };

  if (idPessoa) {
    novoEnd.idPessoa = Number(idPessoa);
    for (const ep of [
      `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
      '/pje-comum-api/api/enderecos',
    ]) {
      try {
        const rAdd = await client.request<EnderecoDestinatarioPec>(ep, {
          method: 'POST',
          body: novoEnd,
        });
        if (rAdd.data && rAdd.data.id) return rAdd.data;
      } catch {
        // Tenta próximo endpoint
      }
    }
  }

  return novoEnd;
}

export async function listarDestinatariosProcesso(
  idProcesso: number,
  polos: PoloPecCodigo[] = ['A', 'P', 'T'],
  client: PjeApiClient = pjeClientPadrao,
): Promise<DestinatarioPec[]> {
  const resPolos = await Promise.all(
    polos.map((polo) =>
      client
        .request<Record<string, { resultado?: DestinatarioPec[] }>>(
          `/pje-comum-api/api/comunicacoesprocessuais/${idProcesso}/destinatarios`,
          { params: { pagina: 1, tamanhoPagina: 50, polos: polo } },
        )
        .then((r) => ({ polo, data: r.data ?? {} }))
        .catch(() => ({ polo, data: {} as Record<string, { resultado?: DestinatarioPec[] }> })),
    ),
  );

  const destLista: DestinatarioPec[] = [];
  const vistos = new Set<string>();
  for (const itemRes of resPolos) {
    const chaveP = MAPA_CHAVE_POLO[itemRes.polo];
    const listaP = itemRes.data[chaveP]?.resultado ?? [];
    for (const d of listaP) {
      const k = `${itemRes.polo}:${d.idPessoa ?? d.id ?? d.nome ?? ''}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      destLista.push({ ...d, _poloOrigem: itemRes.polo });
    }
  }
  return destLista;
}

function extrairTipoDocumentoPec(entry?: TipoDocumentoPecApi): TipoDocumentoPecApi | null {
  if (!entry) return null;
  return entry.tipoDocumentoProcesso ?? entry.tipoDocumento ?? entry;
}

/**
 * Executa elaboração de comunicação/PEC 100% via API REST:
 * - Resolve polos, destinatários e meios de expedição
 * - Reaproveita minutas temporárias existentes para evitar conflito `ARQ-516`
 * - Envia `POST /pje-comum-api/api/comunicacoesprocessuais` aceitando HTTP `204 No Content`
 */
export async function executarComunicacaoPec(
  input: ComunicacaoPecInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ComunicacaoPecResultado> {
  const { idProcesso } = input;
  const cmd = parseComandosEspeciais(input.comandosEspeciais);
  const nmNorm = normalizarCompacto(input.nomeBotao ?? '');
  const modNorm = normalizarCompacto(input.modelo);
  const descNorm = normalizarCompacto(input.descricao ?? '');

  const preSelecionados =
    Array.isArray(input.destinatariosPreSelecionados) &&
    input.destinatariosPreSelecionados.length > 0
      ? input.destinatariosPreSelecionados
      : null;
  const forcarEscolher = !preSelecionados && Boolean(input.forcarEscolherDestinatarios);
  const modoDestInit = forcarEscolher ? 'escolher' : normalizarCompacto(cmd.destinatarios ?? '');

  const polosAlvo: PoloPecCodigo[] = [];
  if (!forcarEscolher && !preSelecionados) {
    if (interpretarSim(cmd.ativo)) polosAlvo.push('A');
    if (interpretarSim(cmd.passivo)) polosAlvo.push('P');
    if (interpretarSim(cmd.terceiros)) polosAlvo.push('T');
  }
  if (polosAlvo.length === 0) {
    if (modoDestInit === 'escolher' || preSelecionados) {
      polosAlvo.push('A', 'P', 'T');
    } else if (nmNorm === 'exeq' || modNorm === 'xsexeq' || descNorm.includes('exequente')) {
      polosAlvo.push('A');
    } else {
      polosAlvo.push('P');
    }
  }

  const modelo = await buscarModeloPorNome(input.modelo, client);
  if (!modelo) {
    throw new Error(`Modelo PEC "${input.modelo}" não encontrado`);
  }

  const qsMinutas = new URLSearchParams();
  qsMinutas.set('idProcesso', String(idProcesso));
  qsMinutas.set('temporario', 'true');
  qsMinutas.append('origemExpedientes', 'PEC_MENU');
  qsMinutas.append('origemExpedientes', 'NOTIFICACAO_EXPRESSA');

  const [teRes, minExistRes, paramPRes, destLista] = await Promise.all([
    client.request<TipoExpedienteApi[]>('/pje-comum-api/api/tiposexpediente/', {
      params: { apenasUsuarioAssina: 'true', atoAgrupado: 'true' },
    }),
    client
      .request<unknown>(`/pje-comum-api/api/comunicacoesprocessuais/minutas/?${qsMinutas.toString()}`)
      .catch(() => ({ data: [] as MinutaTemporariaApi[] })),
    client.request<ParametrosMinutaP>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/P/parametros`,
    ),
    listarDestinatariosProcesso(idProcesso, polosAlvo, client),
  ]);

  const teLista = extrairLista<TipoExpedienteApi>(teRes.data);
  const teAlvo = normalizarCompacto(input.tipo || 'Intimação');
  const teObj =
    teLista.find((t) => normalizarCompacto(t.descricao) === teAlvo) ??
    teLista.find(
      (t) =>
        normalizarCompacto(t.descricao).includes(teAlvo) ||
        teAlvo.includes(normalizarCompacto(t.descricao)),
    );
  if (!teObj) {
    throw new Error(`Tipo expediente "${input.tipo || 'Intimação'}" não encontrado`);
  }

  const [docsTeRes, papeisRes] = await Promise.all([
    client.request<TipoDocumentoPecApi[]>(`/pje-comum-api/api/expedientesdocumento/${teObj.codigo}`),
    client
      .request<PapelSignatarioApi[]>(`/pje-comum-api/api/papelsignatarioexpediente/${teObj.codigo}/`, {
        params: { idTarefa: 0 },
      })
      .catch(() => ({ data: [] as PapelSignatarioApi[] })),
  ]);

  const docsTe = extrairLista<TipoDocumentoPecApi>(docsTeRes.data);
  const subAlvo = normalizarCompacto(input.subtipo ?? input.tipo ?? '');
  const docEntry =
    docsTe.find(
      (d) =>
        normalizarCompacto(extrairTipoDocumentoPec(d)?.nomeTipoProcessoDocumento) === subAlvo,
    ) ??
    docsTe.find((d) =>
      normalizarCompacto(extrairTipoDocumentoPec(d)?.nomeTipoProcessoDocumento).includes(subAlvo),
    ) ??
    docsTe[0];
  const tipoDocObj = extrairTipoDocumentoPec(docEntry);
  if (!tipoDocObj || !tipoDocObj.id) {
    throw new Error(`Subtipo "${input.subtipo ?? input.tipo ?? ''}" inválido`);
  }

  const papeis = extrairLista<PapelSignatarioApi>(papeisRes.data);
  const papelNome = papeis[0]?.nome ?? papeis[0]?.identificador ?? 'USUARIO';

  if (destLista.length === 0 && !preSelecionados) {
    throw new Error(
      `Sem destinatário no(s) polo(s) ${polosAlvo.map((p) => MAPA_CHAVE_POLO[p]).join(', ')}`,
    );
  }

  const paramP = paramPRes.data ?? {};
  const estP =
    (paramP.estruturasDocumento ?? []).find((e) => e.padraoFuncionalidade) ??
    paramP.estruturasDocumento?.[0] ?? { id: 70 };

  const [html, tmplP] = await Promise.all([
    obterCorpoModelo(modelo.id, idProcesso, client),
    obterTemplateMinuta(idProcesso, 'P', estP.id, null, client),
  ]);

  const minutasExistentes: MinutaTemporariaApi[] =
    forcarEscolher || preSelecionados ? [] : extrairLista<MinutaTemporariaApi>(minExistRes.data);

  const tpNorm = normalizarCompacto(input.tipoPrazo || 'Dias Úteis');
  const codPrazoBase =
    tpNorm.includes('sem') || String(teObj.codigo).toUpperCase() === 'M'
      ? 'S'
      : tpNorm.includes('corrid')
        ? 'X'
        : tpNorm.includes('certa')
          ? 'C'
          : 'D';

  const forcarCorreios =
    nmNorm.includes('-ar') ||
    modNorm.startsWith('ar-') ||
    modNorm.startsWith('arv') ||
    nmNorm === 'exeq' ||
    modNorm === 'xsexeq' ||
    descNorm.includes('correio') ||
    descNorm.includes('pessoal');

  const sigiloOn = interpretarSim(input.sigilo);
  const tituloDoc = (
    input.descricao ||
    tipoDocObj.nomeTipoProcessoDocumento ||
    input.subtipo ||
    'Expediente'
  ).trim();
  const prazoCfg = Number(
    input.prazo !== undefined && String(input.prazo).trim() !== '' ? input.prazo : 5,
  );

  const modoDest = forcarEscolher ? 'escolher' : normalizarCompacto(cmd.destinatarios ?? '');
  const proxCustom = (cmd.proximidade ?? '').trim();

  let alvosComQtd: Array<{ dest: DestinatarioPec; qtd: number; meio: string | null }> =
    destLista.map((d) => ({ dest: d, qtd: 1, meio: null }));
  let avisoModoDest = '';

  if (preSelecionados) {
    alvosComQtd = preSelecionados.map((s) => ({
      dest: s.dest,
      qtd: Math.max(1, Math.min(10, Number(s.qtd) || 1)),
      meio: s.meio ?? null,
    }));
    const totalInt = alvosComQtd.reduce((acc, s) => acc + s.qtd, 0);
    avisoModoDest = `${alvosComQtd.length} parte(s), ${totalInt} intimação(ões)`;
  } else if (modoDest === 'escolher') {
    if (typeof input.selecionarDestinatarios !== 'function') {
      throw new Error('Callback selecionarDestinatarios não fornecido para modo "escolher"');
    }
    const tipoExpNorm = normalizarCompacto(teObj.descricao ?? input.tipo ?? '');
    const permitirEscolhaMeio =
      tipoExpNorm.includes('notifica') || tipoExpNorm.includes('intima');
    const selecionados = await input.selecionarDestinatarios(destLista, {
      titulo: input.nomeBotao || tituloDoc,
      permitirEscolhaMeio,
      forcarCorreiosPadrao: forcarCorreios,
    });
    if (!selecionados || selecionados.length === 0) {
      throw new Error('Seleção de destinatários cancelada');
    }
    alvosComQtd = selecionados.map((s) => ({
      dest: s.dest,
      qtd: Math.max(1, Math.min(10, Number(s.qtd) || 1)),
      meio: s.meio ?? null,
    }));
    const totalInt = alvosComQtd.reduce((acc, s) => acc + s.qtd, 0);
    avisoModoDest = `${alvosComQtd.length} parte(s), ${totalInt} intimação(ões)`;
  } else if (modoDest.startsWith('informado')) {
    let tipoDocBusca = 'decisao';
    if (modoDest.includes('despacho')) tipoDocBusca = 'despacho';
    else if (modoDest.includes('sentenca')) tipoDocBusca = 'sentenca';

    let regexProx: string | null = null;
    if (proxCustom) {
      regexProx = `\\b${proxCustom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-zà-ú]*\\b`;
    } else if (modoDest.includes('suscitad')) {
      regexProx = '\\b(?:suscitad[oas]{1,2})\\b';
    }

    const rDoc = await resolverDestinatariosPorDocumento(
      idProcesso,
      tipoDocBusca,
      destLista,
      regexProx,
      client,
    );
    if (rDoc.ok && rDoc.destinatarios.length > 0) {
      alvosComQtd = rDoc.destinatarios.map((d) => ({ dest: d, qtd: 1, meio: null }));
      avisoModoDest = `extraído(s) de ${rDoc.tipoDoc ?? tipoDocBusca} #${rDoc.idDoc ?? ''}`;
    } else {
      throw new Error(
        `Nenhum destinatário encontrado no(a) último(a) ${tipoDocBusca}` +
          (regexProx ? ` com padrão "${proxCustom || 'suscitado(a)(s)'}"` : ''),
      );
    }
  } else if (modoDest === 'somente_domicilio' || modoDest === 'domicilio') {
    const comDom = destLista.filter(
      (d) => d.domicilioEletronico === true || d.ehDomicilioEletronico === true,
    );
    if (comDom.length === 0) {
      throw new Error('Nenhum destinatário do polo possui Domicílio Eletrônico habilitado.');
    }
    alvosComQtd = comDom.map((d) => ({ dest: d, qtd: 1, meio: null }));
    avisoModoDest = `${comDom.length} parte(s) com Domicílio Eletrônico`;
  } else if (modoDest === 'sem_domicilio') {
    const semDom = destLista.filter(
      (d) => !(d.domicilioEletronico === true || d.ehDomicilioEletronico === true),
    );
    if (semDom.length === 0) {
      throw new Error('Todos os destinatários do polo possuem Domicílio Eletrônico.');
    }
    alvosComQtd = semDom.map((d) => ({ dest: d, qtd: 1, meio: null }));
    avisoModoDest = `${semDom.length} parte(s) sem Domicílio (Correio)`;
  } else if (interpretarSim(cmd.primeiro) || modoDest === 'primeiro') {
    const primeiroDest = destLista[0];
    if (primeiroDest) {
      alvosComQtd = [{ dest: primeiroDest, qtd: 1, meio: null }];
    }
  }

  const expedientes: Array<Record<string, unknown>> = [];
  const nomesDest: string[] = [];
  const puladosSemEnd: string[] = [];
  const minutasUsadasIdx = new Set<number>();
  let minutasReaproveitadas = 0;

  for (const alvoItem of alvosComQtd) {
    const { dest } = alvoItem;
    const qtdInt = Math.max(1, Number(alvoItem.qtd) || 1);
    const poloDest = dest._poloOrigem ?? polosAlvo[0] ?? 'P';
    const idTipoDest = dest.tipoDestinatario?.id ?? (poloDest === 'P' ? 2 : 1);
    const idPessoa = dest.idPessoa ?? 0;
    const meioEscolha = String(alvoItem.meio ?? '').toUpperCase();

    let meios = extrairLista<MeioExpedicaoApi>(
      (
        await client.request<unknown>(
          `/pje-comum-api/api/expedientesmeioexpedicao/${idTipoDest}/${teObj.codigo}`,
          {
            params: {
              idPessoaDestinatario: idPessoa,
              pessoaHabilitadaMeioExpedicao:
                meioEscolha === 'C' ? 'false' : String(Boolean(dest.domicilioEletronico)),
              idProcesso,
            },
          },
        )
      ).data,
    );

    if (meios.length === 0 && meioEscolha === 'C') {
      meios = extrairLista<MeioExpedicaoApi>(
        (
          await client.request<unknown>(
            `/pje-comum-api/api/expedientesmeioexpedicao/${idTipoDest}/${teObj.codigo}`,
            {
              params: {
                idPessoaDestinatario: idPessoa,
                pessoaHabilitadaMeioExpedicao: String(Boolean(dest.domicilioEletronico)),
                idProcesso,
              },
            },
          )
        ).data,
      );
    }

    if (meios.length === 0) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem meio)`);
      continue;
    }

    let meioObj: MeioExpedicaoApi | undefined;
    if (meioEscolha === 'C') {
      meioObj =
        meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'C' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('correio'),
        ) ?? meios[0];
    } else if (meioEscolha === 'G') {
      meioObj =
        meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'G' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('domicilio'),
        ) ?? meios[0];
    } else if (forcarCorreios) {
      meioObj =
        meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'C' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('correio'),
        ) ?? meios[0];
    } else {
      meioObj = meios[0];
    }

    if (!meioObj) continue;

    const materias = extrairLista<ExpedienteMateriaApi>(
      (
        await client.request<unknown>(`/pje-comum-api/api/expedientesmateria/${meioObj.id}`, {
          params: { idTarefa: 0 },
        })
      ).data,
    );
    const materiaObj = materias[0];
    if (!materiaObj) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem matéria)`);
      continue;
    }

    const meioInner = meioObj.meioExpedicao ?? {};
    const codMeio = String(meioInner.codigo ?? '').toUpperCase();
    const tipoExpCod = String(meioInner.tipoExpedicao?.codigo ?? '').toUpperCase();
    const ehFisico = tipoExpCod === 'F' || codMeio === 'M' || codMeio === 'C';

    if (ehFisico && !dest.endereco) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem endereço)`);
      continue;
    }

    const usarTrt = interpretarSim(cmd.trt) || normalizarCompacto(cmd.endereco) === 'trt';
    const endTrtCache =
      ehFisico && usarTrt ? await resolverEnderecoTrt(idPessoa, input.cepTrt, client) : null;

    for (let rep = 0; rep < qtdInt; rep++) {
      let existente: MinutaTemporariaApi | null = null;
      for (let idxM = 0; idxM < minutasExistentes.length; idxM++) {
        if (minutasUsadasIdx.has(idxM)) continue;
        const m = minutasExistentes[idxM];
        if (!m) continue;
        const idPesEx = m.expedienteParteProcessual?.pessoaParte?.id;
        if (idPesEx === idPessoa && m.tipoDocumento?.id === tipoDocObj.id) {
          existente = m;
          minutasUsadasIdx.add(idxM);
          minutasReaproveitadas++;
          break;
        }
      }

      const docMinBase = existente?.documentoMinuta ?? {};
      const topicosFonte =
        Array.isArray(docMinBase.topicos) && docMinBase.topicos.length > 0
          ? docMinBase.topicos
          : tmplP.topicos;
      const topicosP: TopicoMinuta[] = topicosFonte.map((t) => ({ ...t }));
      if (topicosP.length === 0) {
        topicosP.push({
          tipo: 'TEXTO',
          titulo: 'Conteúdo principal',
          exibirTitulo: false,
          somenteLeitura: false,
          numerado: false,
          conteudo: '',
        });
      }

      const alvoTp = topicosP.find((t) => !t.somenteLeitura) ?? topicosP[0]!;
      alvoTp.conteudo = html || '<p></p>';
      alvoTp.dataModificacao = new Date().toISOString();

      const semPrazo =
        codPrazoBase === 'S' ||
        (materiaObj.tipoPrazo === 'SEM_PRAZO' && Boolean(materiaObj.bloqueiaPrazo)) ||
        prazoCfg <= 0;
      const codigoTipoPrazo = semPrazo ? 'S' : codPrazoBase;
      const multAuto = Number(dest.prazoExpedienteAutomatico ?? 1);
      const prazoLegal = semPrazo ? 0 : prazoCfg * (multAuto > 0 ? multAuto : 1);

      const epp: Record<string, unknown> = {
        codigoTipoPrazo,
        fechado: false,
        nomeParte: dest.nome ?? '',
        prazoLegal,
        prazoExpedienteAutomatico: multAuto,
        pessoaParte: {
          id: idPessoa,
          ...(dest.documento ? { documentoIdentificacaoPrincipal: dest.documento } : {}),
        },
        idDestinatarioExpedienteDomicilioEletronico:
          codMeio === 'G' ? Number(dest.idDestinatarioExpedienteDomicilioEletronico ?? 0) : -1,
        idDestinatarioExpedienteCorreiosEcarta: codMeio === 'C' ? -1 : 0,
      };

      if (codMeio === 'G' && meioObj.idConfiguracaoExpedicaoSistemaExterno !== undefined) {
        epp.idConfiguracaoExpedicaoSistemaExterno = meioObj.idConfiguracaoExpedicaoSistemaExterno;
      }

      const idParteProc =
        dest.parteProcessualResumo?.idProcessoParte ?? dest.idParteProcesso ?? dest.id;
      if (idParteProc !== undefined && idParteProc !== null) {
        epp.idParteProcessual = idParteProc;
      }

      if (ehFisico) {
        if (usarTrt && endTrtCache) {
          epp.endereco = endTrtCache;
        } else if (dest.endereco) {
          epp.endereco = dest.endereco;
        }
      }
      if (dest.email) epp.email = dest.email;
      if (dest.nomeFantasia) epp.nomeFantasia = dest.nomeFantasia;
      if (dest.procuradoria) epp.procuradoria = dest.procuradoria;

      if (existente?.expedienteParteProcessual) {
        const eppAnt = existente.expedienteParteProcessual;
        if (eppAnt.idProcessoParteExpediente) {
          epp.idProcessoParteExpediente = eppAnt.idProcessoParteExpediente;
        }
        if (ehFisico && eppAnt.idProcessoParteExpedienteEndereco) {
          epp.idProcessoParteExpedienteEndereco = eppAnt.idProcessoParteExpedienteEndereco;
        }
      }

      let docPdf: Record<string, unknown>;
      if (existente?.documentoProcessualPDF && existente.documentoProcessualPDF.id) {
        docPdf = {
          ...existente.documentoProcessualPDF,
          idTipoDocumento: Number(tipoDocObj.id),
          idTipo: Number(tipoDocObj.id),
          codigoTipoDocumento: tipoDocObj.codigoDocumento,
          tipo: tipoDocObj.nomeTipoProcessoDocumento,
          titulo: tituloDoc,
          sigiloso: sigiloOn,
        };
      } else {
        docPdf = {
          idProcesso: Number(idProcesso),
          tipoArquivo: 'HTML',
          sigiloso: sigiloOn,
          anexos: [],
          responder: true,
          numComentariosNaoLidos: 0,
          estruturaDocumento: estP,
          idTipoDocumento: Number(tipoDocObj.id),
          idTipo: Number(tipoDocObj.id),
          codigoTipoDocumento: tipoDocObj.codigoDocumento,
          tipo: tipoDocObj.nomeTipoProcessoDocumento,
          titulo: tituloDoc,
        };
      }

      const docMinuta: Record<string, unknown> = {
        ...docMinBase,
        topicos: topicosP,
      };
      if (tmplP.conteudoCabecalho && !docMinuta.conteudoCabecalho) {
        docMinuta.conteudoCabecalho = tmplP.conteudoCabecalho;
      }

      const exp: Record<string, unknown> = {
        processo: { id: Number(idProcesso) },
        enviadoParaCentralPje2: false,
        tipoDocumento: tipoDocObj,
        temporario: true,
        origemExpediente: 'PEC_MENU',
        expedienteMateria: materiaObj,
        urgencia: false,
        papelAssinatura: { identificador: papelNome },
        impresso: false,
        expedienteParteProcessual: epp,
        documentoProcessualPDF: docPdf,
        documentoMinuta: docMinuta,
        anexosPdf: existente?.anexosPdf ?? [],
      };
      if (existente && existente.id !== undefined && existente.id !== null) {
        exp.id = existente.id;
      }
      if (input.usuarioAssinatura) {
        exp.usuarioAssinatura = {
          id: Number(input.usuarioAssinatura.id),
          nome: input.usuarioAssinatura.nome ?? '',
          login: input.usuarioAssinatura.login ?? '',
        };
      }

      expedientes.push(exp);
      nomesDest.push(dest.nome ?? '');
    }
  }

  if (expedientes.length === 0) {
    throw new Error(
      `Nenhum destinatário apto para expedição (${puladosSemEnd.join('; ') || 'lista vazia'})`,
    );
  }

  const resPost = await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais', {
    method: 'POST',
    body: { expedientes },
  });

  const topicosLote: TopicoMinuta[] = tmplP.topicos.map((t) => ({ ...t }));
  if (topicosLote.length > 0) {
    const alvoLote = topicosLote.find((t) => !t.somenteLeitura) ?? topicosLote[0]!;
    alvoLote.conteudo = html || '<p></p>';
    alvoLote.dataModificacao = new Date().toISOString();
  }
  const semPrazoLote = codPrazoBase === 'S' || prazoCfg <= 0;
  const rascunhoAtoAgrupado: RascunhoAtoAgrupadoPec = {
    codigoTipoExpediente: teObj.codigo || 'I',
    codigoTipoPrazo: semPrazoLote ? 'S' : codPrazoBase,
    prazoDiasUteis: semPrazoLote ? undefined : prazoCfg,
    tipoDocumento: { ...tipoDocObj },
    documento: {
      idProcesso: Number(idProcesso),
      tipoArquivo: 'HTML',
      sigiloso: sigiloOn,
      anexos: [],
      responder: true,
      numComentariosNaoLidos: 0,
      estruturaDocumento: estP,
      idTipoDocumento: Number(tipoDocObj.id),
      idTipo: Number(tipoDocObj.id),
      codigoTipoDocumento: tipoDocObj.codigoDocumento,
      tipo: tipoDocObj.nomeTipoProcessoDocumento,
      titulo: tituloDoc,
    },
    documentoMinuta: {
      topicos: topicosLote,
      ...(tmplP.conteudoCabecalho ? { conteudoCabecalho: tmplP.conteudoCabecalho } : {}),
    },
  };

  const avisos: string[] = [];
  if (avisoModoDest) avisos.push(avisoModoDest);
  if (puladosSemEnd.length > 0) avisos.push(`ignorado(s): ${puladosSemEnd.join(', ')}`);

  return {
    ok: true,
    destinatario: nomesDest.filter(Boolean).join(', '),
    modelo: modelo.titulo,
    quantidade: expedientes.length,
    minutasReaproveitadas,
    httpStatus: resPost.status,
    aviso: avisos.length > 0 ? avisos.join(' | ') : undefined,
    urlConferencia: montarUrlConferencia(
      `/pjekz/processo/${idProcesso}/comunicacoesprocessuais/minutas`,
      input.origin,
    ),
    rascunhoAtoAgrupado,
  };
}
