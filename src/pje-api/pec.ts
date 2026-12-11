import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { fecharAbaAposConfirmacao } from '@/pje-api/fechar-aba';
import {
  transitarParaDestino,
  type ResultadoTransicaoDestino,
} from '@/pje-api/movimentos';
import {
  aplicarColarNoMarcador,
  buscarModeloPorNome,
  extrairLista,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  obterTimeline,
  parseComandosEspeciais,
  type LeitorClipboardFn,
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
  tipoDestinatario?: { id?: number; descricao?: string; representado?: boolean; parteComProcuradoria?: boolean };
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
  assinar?: string | boolean;
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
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
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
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
  urlConferencia: string | null;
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
  prioridade?: number;
  bloqueiaMeioExpedicao?: boolean;
  exclusivo?: boolean;
  idConfiguracaoExpedicaoSistemaExterno?: number;
  meioExpedicao?: {
    codigo?: string;
    descricao?: string;
    domicilioEletronico?: boolean;
    tipoExpedicao?: { codigo?: string };
  };
}

interface ExpedienteMateriaApi {
  id?: number;
  expedienteMateriaPadrao?: boolean;
  expedienteMeioExpedicao?: Record<string, unknown>;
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

  const [htmlBruto, tmplP] = await Promise.all([
    obterCorpoModelo(modelo.id, idProcesso, client),
    obterTemplateMinuta(idProcesso, 'P', estP.id, null, client),
  ]);
  const querColarMarcador =
    input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
  const html = (
    await aplicarColarNoMarcador(htmlBruto, querColarMarcador, {
      leitorClipboard: input.leitorClipboard,
    })
  ).html;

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
      (d) =>
        d.domicilioEletronico === true ||
        d.ehDomicilioEletronico === true ||
        Number(d.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0,
    );
    if (comDom.length === 0) {
      throw new Error('Nenhum destinatário do polo possui Domicílio Eletrônico habilitado.');
    }
    alvosComQtd = comDom.map((d) => ({ dest: d, qtd: 1, meio: 'J' }));
    avisoModoDest = `${comDom.length} parte(s) com Domicílio Eletrônico`;
  } else if (modoDest === 'sem_domicilio') {
    const semDom = destLista.filter(
      (d) =>
        !(
          d.domicilioEletronico === true ||
          d.ehDomicilioEletronico === true ||
          Number(d.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0
        ),
    );
    if (semDom.length === 0) {
      throw new Error('Todos os destinatários do polo possuem Domicílio Eletrônico.');
    }
    alvosComQtd = semDom.map((d) => ({ dest: d, qtd: 1, meio: 'C' }));
    avisoModoDest = `${semDom.length} parte(s) sem Domicílio (Correio)`;
  } else if (interpretarSim(cmd.primeiro) || modoDest === 'primeiro') {
    const primeiroDest = destLista[0];
    if (primeiroDest) {
      alvosComQtd = [{ dest: primeiroDest, qtd: 1, meio: null }];
    }
  }

  const usuarioAssinaturaEfetivo: UsuarioAssinaturaPec | null =
    input.usuarioAssinatura ?? client.obterUsuarioJwt();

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
    const meioEscolha = String(alvoItem.meio ?? '').toUpperCase().trim();

    const habDom = Boolean(
      dest.domicilioEletronico ||
        dest.ehDomicilioEletronico ||
        Number(dest.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0 ||
        meioEscolha === 'J' ||
        meioEscolha === 'G',
    );

    const meiosBrutos = extrairLista<MeioExpedicaoApi>(
      (
        await client.request<unknown>(
          `/pje-comum-api/api/expedientesmeioexpedicao/${idTipoDest}/${teObj.codigo}`,
          {
            params: {
              idPessoaDestinatario: idPessoa,
              pessoaHabilitadaMeioExpedicao: String(habDom),
              idProcesso,
            },
          },
        )
      ).data,
    );

    const meios = [...meiosBrutos].sort((a, b) => {
      const pa = Number(a.prioridade ?? 0) > 0 ? Number(a.prioridade) : 999;
      const pb = Number(b.prioridade ?? 0) > 0 ? Number(b.prioridade) : 999;
      return pa - pb;
    });

    if (meios.length === 0) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem meio)`);
      continue;
    }

    const buscarMeioPorCodigo = (codAlvo: string): MeioExpedicaoApi | undefined => {
      const cod = codAlvo.toUpperCase();
      if (cod === 'J' || cod === 'G') {
        return meios.find(
          (m) =>
            Boolean(m.meioExpedicao?.domicilioEletronico) ||
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'J' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('domicilio'),
        );
      }
      if (cod === 'C') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'C' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('correio'),
        );
      }
      if (cod === 'P') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'P' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('diario'),
        );
      }
      if (cod === 'E') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'E' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('sistema'),
        );
      }
      if (cod === 'M') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'M' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('mandado') ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('oficial'),
        );
      }
      if (cod === 'S') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'S' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('maos'),
        );
      }
      return meios.find((m) => String(m.meioExpedicao?.codigo ?? '').toUpperCase() === cod);
    };

    let meioObj: MeioExpedicaoApi | undefined;
    if (meioEscolha) {
      meioObj = buscarMeioPorCodigo(meioEscolha) ?? meios[0];
    } else if (forcarCorreios) {
      meioObj = buscarMeioPorCodigo('C') ?? meios[0];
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
    const materiaRaw =
      materias.find((m) => m.expedienteMateriaPadrao === true) ?? materias[0];
    if (!materiaRaw) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem matéria)`);
      continue;
    }

    const meioInner = meioObj.meioExpedicao ?? {};
    const codMeio = String(meioInner.codigo ?? '').toUpperCase();
    const ehDomicilio =
      Boolean(meioInner.domicilioEletronico) ||
      codMeio === 'J' ||
      codMeio === 'G' ||
      normalizarCompacto(meioInner.descricao).includes('domicilio');
    const tipoExpCod = String(meioInner.tipoExpedicao?.codigo ?? '').toUpperCase();
    const ehFisico = tipoExpCod === 'F' || codMeio === 'M' || codMeio === 'C';

    const materiaObj: ExpedienteMateriaApi =
      ehDomicilio && meioObj.idConfiguracaoExpedicaoSistemaExterno !== undefined
        ? {
            ...materiaRaw,
            expedienteMeioExpedicao: {
              ...(materiaRaw.expedienteMeioExpedicao ?? {}),
              idConfiguracaoExpedicaoSistemaExterno: meioObj.idConfiguracaoExpedicaoSistemaExterno,
              ...(meioObj.prioridade !== undefined ? { prioridade: meioObj.prioridade } : {}),
            },
          }
        : materiaRaw;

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
        idDestinatarioExpedienteDomicilioEletronico: ehDomicilio
          ? Number(dest.idDestinatarioExpedienteDomicilioEletronico ?? 0)
          : -1,
        idDestinatarioExpedienteCorreiosEcarta: codMeio === 'C' ? -1 : 0,
      };

      if (ehDomicilio && meioObj.idConfiguracaoExpedicaoSistemaExterno !== undefined) {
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
      if (usuarioAssinaturaEfetivo) {
        exp.usuarioAssinatura = {
          id: Number(usuarioAssinaturaEfetivo.id),
          nome: usuarioAssinaturaEfetivo.nome ?? '',
          login: usuarioAssinaturaEfetivo.login ?? '',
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

  salvarRascunhoAtoAgrupado(idProcesso, rascunhoAtoAgrupado);

  const avisos: string[] = [];
  if (avisoModoDest) avisos.push(avisoModoDest);
  if (puladosSemEnd.length > 0) avisos.push(`ignorado(s): ${puladosSemEnd.join(', ')}`);

  const querAssinar = interpretarSim(
    input.assinar !== undefined ? input.assinar : cmd.assinar,
  );
  let assinadoViaApi = false;
  if (querAssinar) {
    // A UI exige "salvar de novo" a minuta antes de assinar: o 1º POST ainda não gera o
    // documentoProcessualPDF.id. Re-salvamos (POST com ids existentes) e assinamos via API.
    const salvarNovamente = async (): Promise<void> => {
      const existentes = await listarMinutasTemporariasProcesso(idProcesso, client).catch(
        () => [] as MinutaTemporariaApi[],
      );
      if (existentes.length === 0) return;
      const usadas = new Set<number>();
      const reexp = expedientes.map((exp) => {
        const eppE = (exp.expedienteParteProcessual ?? {}) as {
          pessoaParte?: { id?: number };
        };
        const tdId = (exp.tipoDocumento as { id?: number } | undefined)?.id;
        const idx = existentes.findIndex(
          (m, i) =>
            !usadas.has(i) &&
            m.expedienteParteProcessual?.pessoaParte?.id === eppE.pessoaParte?.id &&
            m.tipoDocumento?.id === tdId,
        );
        if (idx < 0) return exp;
        usadas.add(idx);
        const m = existentes[idx]!;
        const novo: Record<string, unknown> = { ...exp };
        if (m.id !== undefined && m.id !== null) novo.id = m.id;
        if (m.documentoProcessualPDF?.id) {
          novo.documentoProcessualPDF = {
            ...m.documentoProcessualPDF,
            ...(exp.documentoProcessualPDF as Record<string, unknown>),
            id: m.documentoProcessualPDF.id,
          };
        }
        const eppAnt = m.expedienteParteProcessual;
        if (eppAnt?.idProcessoParteExpediente) {
          novo.expedienteParteProcessual = {
            ...(exp.expedienteParteProcessual as Record<string, unknown>),
            idProcessoParteExpediente: eppAnt.idProcessoParteExpediente,
            ...(eppAnt.idProcessoParteExpedienteEndereco
              ? { idProcessoParteExpedienteEndereco: eppAnt.idProcessoParteExpedienteEndereco }
              : {}),
          };
        }
        if (m.anexosPdf && m.anexosPdf.length > 0) novo.anexosPdf = m.anexosPdf;
        return novo;
      });
      await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais', {
        method: 'POST',
        body: { expedientes: reexp },
      });
    };

    let resAss = await assinarMinutasComunicacaoApi(idProcesso, { client });
    if (!resAss.ok) {
      try {
        await salvarNovamente();
        resAss = await assinarMinutasComunicacaoApi(idProcesso, { client });
      } catch (e) {
        avisos.push(`re-salvar minuta falhou: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (resAss.ok) {
      assinadoViaApi = true;
      limparRascunhosLocaisAtoAgrupado(idProcesso);
      avisos.push(`assinado via API (${resAss.quantidade})`);
    } else {
      if (resAss.motivo) avisos.push(`assinatura via API falhou: ${resAss.motivo}`);
      marcarAutoAssinaturaPec(idProcesso);
    }
  }

  const deveAbrir = assinadoViaApi
    ? false
    : querAssinar
      ? true
      : input.abrirConferencia === undefined || String(input.abrirConferencia).trim() === ''
        ? true
        : interpretarSim(input.abrirConferencia);

  return {
    ok: true,
    destinatario: nomesDest.filter(Boolean).join(', '),
    modelo: modelo.titulo,
    quantidade: expedientes.length,
    minutasReaproveitadas,
    httpStatus: resPost.status,
    aviso: avisos.length > 0 ? avisos.join(' | ') : undefined,
    urlConferencia: deveAbrir
      ? montarUrlConferencia(
          `/pjekz/processo/${idProcesso}/comunicacoesprocessuais/minutas`,
          input.origin,
        )
      : null,
    rascunhoAtoAgrupado,
  };
}

// ── Hidratação do bloco "Elaboração de ato agrupado" em /comunicacoesprocessuais/minutas ──
// Portado integralmente de `88c540e:Script/pjeactions/api_engine.js:2178-2489`.

const ATO_AGRUPADO_PREFIX = 'pjeactions_ato_agrupado_';
const ATO_AGRUPADO_TTL_MS = 6 * 60 * 60 * 1000;
const MINUTA_RECENTE_MS = 12 * 60 * 60 * 1000;

let vigiaAtoAgrupadoTimer: ReturnType<typeof setInterval> | null = null;

export interface RascunhoAtoAgrupadoPersistido extends RascunhoAtoAgrupadoPec {
  ts: number;
  idProc: string;
}

export interface ResultadoHidratacaoAtoAgrupado {
  ok: boolean;
  hidratado?: boolean;
  jaConfeccionado?: boolean;
  titulo?: string;
  motivo?: string;
}

interface AtoAgrupadoAngular {
  situacao?: number;
  constructor?: { PENDENTE?: number; ELABORADO?: number };
  tipoExpediente?: Record<string, unknown>;
  tipoPrazo?: Record<string, unknown>;
  prazoDiasUteis?: number;
  tipoDocumento?: Record<string, unknown>;
  documento?: Record<string, unknown>;
  documentoMinuta?: Record<string, unknown>;
  anexosPdf?: unknown[];
}

interface CompAtoAgrupadoAngular {
  atoAgrupado?: {
    ato?: AtoAgrupadoAngular;
    tiposExpedienteAtoAgrupado?: Array<Record<string, unknown>>;
    tiposPrazoAtoAgrupado?: Array<Record<string, unknown>>;
  };
  pecViewService?: {
    confirmarAtoAgrupado?: (atoAgrupado: unknown) => unknown;
    __pjeActionsConfirmarHooked?: boolean;
  };
  limparExcluirAtoAgrupado?: (...args: unknown[]) => unknown;
  __pjeActionsLimparHooked?: boolean;
}

interface InfoCompAtoAgrupado {
  el: Element;
  comp: CompAtoAgrupadoAngular;
}

function limparAtosAgrupadosExpirados(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const agora = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(ATO_AGRUPADO_PREFIX)) continue;
      try {
        const obj = JSON.parse(localStorage.getItem(k) || 'null') as { ts?: number } | null;
        if (!obj || !obj.ts || agora - obj.ts > ATO_AGRUPADO_TTL_MS) {
          localStorage.removeItem(k);
        }
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Storage indisponível
  }
}

function normalizarRascunhoParaStorage(
  idProcesso: number | string,
  ato: RascunhoAtoAgrupadoPec | Record<string, unknown>,
): RascunhoAtoAgrupadoPersistido {
  const raw = ato as Record<string, unknown>;
  const doc = { ...((raw.documento as Record<string, unknown> | undefined) ?? {}) };
  delete doc.id;
  delete doc.version;

  const tipoPrazoObj = raw.tipoPrazo as { id?: string; codigo?: string } | undefined;
  const tipoExpObj = raw.tipoExpediente as { codigo?: string } | undefined;
  const codigoTipoExpediente = String(
    raw.codigoTipoExpediente ?? tipoExpObj?.codigo ?? 'I',
  ).toUpperCase();
  const codigoTipoPrazo = String(
    raw.codigoTipoPrazo ?? tipoPrazoObj?.id ?? tipoPrazoObj?.codigo ?? 'D',
  ).toUpperCase();

  return {
    ts: Date.now(),
    idProc: String(idProcesso),
    codigoTipoExpediente,
    codigoTipoPrazo,
    prazoDiasUteis:
      typeof raw.prazoDiasUteis === 'number' ? raw.prazoDiasUteis : undefined,
    tipoDocumento: { ...((raw.tipoDocumento as Record<string, unknown> | undefined) ?? {}) },
    documento: doc,
    documentoMinuta: raw.documentoMinuta as RascunhoAtoAgrupadoPec['documentoMinuta'],
  };
}

/**
 * Salva o rascunho limpo de Ato Agrupado no `localStorage` (TTL 6h) para hidratação automática
 * em `/comunicacoesprocessuais/minutas`.
 */
export function salvarRascunhoAtoAgrupado(
  idProcesso: number | string,
  ato: RascunhoAtoAgrupadoPec | Record<string, unknown>,
): boolean {
  if (typeof localStorage === 'undefined') return false;
  if (!ato || !(ato as Record<string, unknown>).documentoMinuta) return false;
  try {
    limparAtosAgrupadosExpirados();
    const payload = normalizarRascunhoParaStorage(idProcesso, ato);
    localStorage.setItem(`${ATO_AGRUPADO_PREFIX}${idProcesso}`, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function pararVigiaAtoAgrupadoPec(): void {
  if (vigiaAtoAgrupadoTimer !== null) {
    clearInterval(vigiaAtoAgrupadoTimer);
    vigiaAtoAgrupadoTimer = null;
  }
}

export function limparRascunhosLocaisAtoAgrupado(idProcesso?: number | string): number {
  let removidos = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(ATO_AGRUPADO_PREFIX)) continue;
        if (idProcesso !== undefined && k !== `${ATO_AGRUPADO_PREFIX}${idProcesso}`) continue;
        localStorage.removeItem(k);
        removidos++;
      }
    } catch {
      // Ignora erro de storage
    }
  }
  pararVigiaAtoAgrupadoPec();
  return removidos;
}

async function listarMinutasTemporariasProcesso(
  idProcesso: number | string,
  client: PjeApiClient,
): Promise<MinutaTemporariaApi[]> {
  const res = await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais/minutas/', {
    params: {
      idProcesso: String(idProcesso),
      temporario: 'true',
      origemExpedientes: ['PEC_MENU', 'NOTIFICACAO_EXPRESSA'],
    },
  });
  return extrairLista<MinutaTemporariaApi>(res.data);
}

async function obterEstruturaDocumentoPadraoPec(
  idProcesso: number | string,
  client: PjeApiClient,
): Promise<Record<string, unknown> | null> {
  try {
    const r = await client.request<ParametrosMinutaP>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/P/parametros`,
    );
    const p = r.data ?? {};
    const lista = p.estruturasDocumento ?? [];
    return lista.find((e) => e.padraoFuncionalidade) ?? lista[0] ?? null;
  } catch {
    return null;
  }
}

async function reconstruirRascunhoDeMinuta(
  idProcesso: number | string,
  minutas: MinutaTemporariaApi[],
  client: PjeApiClient,
): Promise<RascunhoAtoAgrupadoPersistido | null> {
  const comMinuta = minutas
    .filter(
      (m) =>
        Boolean(m?.documentoMinuta && Array.isArray(m.documentoMinuta.topicos)) &&
        (m.documentoMinuta?.topicos ?? []).some(
          (t) => String(t.conteudo ?? '').replace(/<[^>]*>/g, '').trim().length > 0,
        ),
    )
    .filter((m) => {
      const criadoEm = String(
        (m.documentoProcessualPDF as Record<string, unknown> | undefined)?.criadoEm ?? '',
      );
      const t = Date.parse(criadoEm);
      return !Number.isNaN(t) && Date.now() - t <= MINUTA_RECENTE_MS;
    });

  if (comMinuta.length === 0) return null;

  comMinuta.sort(
    (a, b) =>
      Number(b.documentoProcessualPDF?.id ?? b.id ?? 0) -
      Number(a.documentoProcessualPDF?.id ?? a.id ?? 0),
  );

  const m = comMinuta[0]!;
  const pdf = (m.documentoProcessualPDF ?? {}) as Record<string, unknown>;
  const epp = (m.expedienteParteProcessual ?? {}) as Record<string, unknown>;
  const expMat = (m as unknown as Record<string, unknown>).expedienteMateria as
    | { expedienteMeioExpedicao?: { tipoExpediente?: { codigo?: string } } }
    | undefined;
  const te = expMat?.expedienteMeioExpedicao?.tipoExpediente ?? {};
  const td = (m.tipoDocumento ?? {}) as Record<string, unknown>;
  const codPrazo = String(epp.codigoTipoPrazo ?? 'D').toUpperCase();
  const est = await obterEstruturaDocumentoPadraoPec(idProcesso, client);

  const doc: Record<string, unknown> = {
    idProcesso: Number(idProcesso),
    tipoArquivo: pdf.tipoArquivo ?? 'HTML',
    sigiloso: Boolean(pdf.sigiloso),
    anexos: [],
    responder: true,
    numComentariosNaoLidos: 0,
    idTipoDocumento: Number(td.id ?? pdf.idTipoDocumento),
    idTipo: Number(td.id ?? pdf.idTipo),
    codigoTipoDocumento: td.codigoDocumento ?? pdf.codigoTipoDocumento,
    tipo: td.nomeTipoProcessoDocumento ?? pdf.tipo,
    titulo: pdf.titulo ?? td.nomeTipoProcessoDocumento ?? 'Expediente',
  };
  if (est) doc.estruturaDocumento = est;

  const docMin: RascunhoAtoAgrupadoPec['documentoMinuta'] = {
    topicos: JSON.parse(JSON.stringify(m.documentoMinuta?.topicos ?? [])) as TopicoMinuta[],
  };
  if (m.documentoMinuta?.conteudoCabecalho) {
    docMin.conteudoCabecalho = m.documentoMinuta.conteudoCabecalho;
  }

  return {
    ts: Date.now(),
    idProc: String(idProcesso),
    codigoTipoExpediente: te.codigo ?? 'I',
    codigoTipoPrazo: codPrazo,
    prazoDiasUteis:
      codPrazo === 'S' ? undefined : Number(epp.prazoLegal) || undefined,
    tipoDocumento: td,
    documento: doc,
    documentoMinuta: docMin,
  };
}

function acharCompAtoAgrupado(): InfoCompAtoAgrupado | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector('pje-pec-ato-agrupado') as
    | (Element & { __ngContext__?: unknown[] })
    | null;
  if (!el || !Array.isArray(el.__ngContext__)) return null;
  for (const item of el.__ngContext__) {
    if (
      item &&
      typeof item === 'object' &&
      'atoAgrupado' in item &&
      'pecViewService' in item &&
      (item as CompAtoAgrupadoAngular).atoAgrupado &&
      (item as CompAtoAgrupadoAngular).pecViewService
    ) {
      return { el, comp: item as CompAtoAgrupadoAngular };
    }
  }
  return null;
}

function compAtoAgrupadoPronto(info: InfoCompAtoAgrupado | null): boolean {
  const aa = info?.comp?.atoAgrupado;
  return Boolean(
    aa?.ato &&
      Array.isArray(aa.tiposExpedienteAtoAgrupado) &&
      aa.tiposExpedienteAtoAgrupado.length > 0 &&
      Array.isArray(aa.tiposPrazoAtoAgrupado) &&
      aa.tiposPrazoAtoAgrupado.length > 0,
  );
}

function instalarHooksAtoAgrupado(
  info: InfoCompAtoAgrupado,
  idProcesso: number | string,
  chave: string,
): void {
  const comp = info.comp;
  const svc = comp.pecViewService;

  if (svc && !svc.__pjeActionsConfirmarHooked && typeof svc.confirmarAtoAgrupado === 'function') {
    const origConfirmar = svc.confirmarAtoAgrupado.bind(svc);
    svc.confirmarAtoAgrupado = (atoAgrupado: unknown) => {
      try {
        const ato = (atoAgrupado as { ato?: AtoAgrupadoAngular } | null)?.ato;
        const ctor = ato?.constructor ?? {};
        const ELABORADO = ctor.ELABORADO !== undefined ? ctor.ELABORADO : 2;
        const topicos = (ato?.documentoMinuta as { topicos?: unknown[] } | undefined)?.topicos;
        if (ato && ato.situacao === ELABORADO && Array.isArray(topicos) && topicos.length > 0) {
          salvarRascunhoAtoAgrupado(idProcesso, ato as unknown as Record<string, unknown>);
        }
      } catch {
        // Ignora erro ao capturar rascunho
      }
      return origConfirmar(atoAgrupado);
    };
    svc.__pjeActionsConfirmarHooked = true;
  }

  if (!comp.__pjeActionsLimparHooked && typeof comp.limparExcluirAtoAgrupado === 'function') {
    const origLimpar = comp.limparExcluirAtoAgrupado.bind(comp);
    comp.limparExcluirAtoAgrupado = (...args: unknown[]) => {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(chave);
      } catch {
        // Ignora erro de storage
      }
      pararVigiaAtoAgrupadoPec();
      return origLimpar(...args);
    };
    comp.__pjeActionsLimparHooked = true;
  }
}

function aplicarAtoAgrupadoNoComp(
  info: InfoCompAtoAgrupado,
  salvo: RascunhoAtoAgrupadoPersistido,
): ResultadoHidratacaoAtoAgrupado {
  const comp = info.comp;
  const aa = comp.atoAgrupado!;
  const ato = aa.ato!;
  const ctor = ato.constructor ?? {};
  const PENDENTE = ctor.PENDENTE !== undefined ? ctor.PENDENTE : 1;
  const ELABORADO = ctor.ELABORADO !== undefined ? ctor.ELABORADO : 2;

  if (ato.situacao !== undefined && ato.situacao !== PENDENTE) {
    return { ok: true, jaConfeccionado: true };
  }

  const tiposExp = aa.tiposExpedienteAtoAgrupado ?? [];
  const tiposPrazo = aa.tiposPrazoAtoAgrupado ?? [];

  const te =
    tiposExp.find(
      (t) =>
        String(t.codigo ?? '').toUpperCase() ===
        String(salvo.codigoTipoExpediente || 'I').toUpperCase(),
    ) ?? tiposExp[0];

  const tp =
    tiposPrazo.find(
      (t) =>
        String(t.id ?? '').toUpperCase() === String(salvo.codigoTipoPrazo || 'D').toUpperCase(),
    ) ?? tiposPrazo[0];

  ato.tipoExpediente = te;
  ato.tipoPrazo = tp;
  if (
    salvo.codigoTipoPrazo !== 'S' &&
    salvo.prazoDiasUteis !== undefined &&
    salvo.prazoDiasUteis !== null
  ) {
    ato.prazoDiasUteis = Number(salvo.prazoDiasUteis);
  } else {
    ato.prazoDiasUteis = undefined;
  }
  ato.tipoDocumento = { ...salvo.tipoDocumento };
  ato.situacao = ELABORADO;
  ato.documento = { ...salvo.documento };
  delete ato.documento.id;
  delete ato.documento.version;
  ato.documentoMinuta = JSON.parse(JSON.stringify(salvo.documentoMinuta)) as Record<string, unknown>;
  ato.anexosPdf = [];

  comp.pecViewService?.confirmarAtoAgrupado?.(aa);

  try {
    const targetEv = info.el.querySelector('mat-select, mat-radio-group, input') ?? info.el;
    if (typeof FocusEvent !== 'undefined') {
      targetEv.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('resize'));
    }
  } catch {
    // Ignora falha de dispatch em ambiente sem DOM completo
  }

  return {
    ok: true,
    hidratado: true,
    titulo: typeof salvo.documento?.titulo === 'string' ? salvo.documento.titulo : undefined,
  };
}

/**
 * Vigia o componente `<pje-pec-ato-agrupado>` por até 2 minutos para reaplicar o rascunho
 * caso o Angular monte/remonte após a navegação SPA.
 */
export function iniciarVigiaAtoAgrupadoPec(
  idProcesso: number | string,
  chaveCustom?: string,
  opcoes: { intervaloMs?: number; timeoutMs?: number } = {},
): () => void {
  pararVigiaAtoAgrupadoPec();
  if (typeof document === 'undefined' || typeof localStorage === 'undefined') {
    return () => undefined;
  }

  const chave = chaveCustom ?? `${ATO_AGRUPADO_PREFIX}${idProcesso}`;
  const inicio = Date.now();
  const timeoutMs = opcoes.timeoutMs ?? 120000;
  const intervaloMs = opcoes.intervaloMs ?? 700;

  vigiaAtoAgrupadoTimer = setInterval(() => {
    if (Date.now() - inicio > timeoutMs) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    let salvo: RascunhoAtoAgrupadoPersistido | null = null;
    try {
      salvo = JSON.parse(localStorage.getItem(chave) || 'null') as RascunhoAtoAgrupadoPersistido | null;
    } catch {
      salvo = null;
    }
    if (!salvo || !salvo.documentoMinuta) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    const info = acharCompAtoAgrupado();
    if (!info || !compAtoAgrupadoPronto(info)) return;
    instalarHooksAtoAgrupado(info, idProcesso, chave);
    const ato = info.comp.atoAgrupado?.ato;
    const ctor = ato?.constructor ?? {};
    const PENDENTE = ctor.PENDENTE !== undefined ? ctor.PENDENTE : 1;
    if (!ato || (ato.situacao !== undefined && ato.situacao !== PENDENTE)) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    const res = aplicarAtoAgrupadoNoComp(info, salvo);
    if (res.hidratado || res.jaConfeccionado) {
      pararVigiaAtoAgrupadoPec();
    }
  }, intervaloMs);

  return pararVigiaAtoAgrupadoPec;
}

/**
 * Hidrata o bloco `<pje-pec-ato-agrupado>` na tela `/comunicacoesprocessuais/minutas`
 * usando rascunho salvo em `localStorage` ou reconstruindo-o a partir das minutas temporárias recentes.
 */
export async function hidratarAtoAgrupadoPec(
  idProcesso: number | string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { maxTentativas?: number; intervaloTentativaMs?: number } = {},
): Promise<ResultadoHidratacaoAtoAgrupado> {
  const idProc = String(idProcesso || '').trim();
  if (!idProc) return { ok: false, motivo: 'sem_id_processo' };

  const chave = `${ATO_AGRUPADO_PREFIX}${idProc}`;
  let salvo: RascunhoAtoAgrupadoPersistido | null = null;

  if (typeof localStorage !== 'undefined') {
    try {
      salvo = JSON.parse(localStorage.getItem(chave) || 'null') as RascunhoAtoAgrupadoPersistido | null;
    } catch {
      salvo = null;
    }
    if (
      salvo &&
      (!salvo.documentoMinuta || !salvo.ts || Date.now() - salvo.ts > ATO_AGRUPADO_TTL_MS)
    ) {
      try {
        localStorage.removeItem(chave);
      } catch {
        // Ignora
      }
      salvo = null;
    }
  }

  const minutas = await listarMinutasTemporariasProcesso(idProc, client).catch(() => []);
  if (minutas.length === 0) {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(chave);
      } catch {
        // Ignora
      }
    }
    return { ok: false, motivo: 'sem_minutas' };
  }

  if (!salvo) {
    salvo = await reconstruirRascunhoDeMinuta(idProc, minutas, client);
    if (!salvo) return { ok: false, motivo: 'sem_rascunho' };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(chave, JSON.stringify(salvo));
      } catch {
        // Ignora
      }
    }
  }

  const maxTentativas = opcoes.maxTentativas ?? 100;
  const intervaloMs = opcoes.intervaloTentativaMs ?? 200;

  let info: InfoCompAtoAgrupado | null = null;
  for (let tent = 0; tent < maxTentativas; tent++) {
    info = acharCompAtoAgrupado();
    if (compAtoAgrupadoPronto(info)) break;
    info = null;
    if (intervaloMs > 0) {
      await new Promise((r) => setTimeout(r, intervaloMs));
    }
  }

  if (!info) {
    iniciarVigiaAtoAgrupadoPec(idProc, chave);
    return { ok: false, motivo: 'componente_indisponivel' };
  }

  instalarHooksAtoAgrupado(info, idProc, chave);
  const res = aplicarAtoAgrupadoNoComp(info, salvo);
  if (res.hidratado) {
    iniciarVigiaAtoAgrupadoPec(idProc, chave);
  }
  return res;
}

// ── Movimentação pós-assinatura em /comunicacoesprocessuais/minutas ──

export const CHAVE_MOV_POS_ASSINATURA_PEC_PREFIX = 'robopje_pec_mov_pos_assinatura_v1_';
const TTL_MOV_POS_ASSINATURA_MS = 30 * 60 * 1000;

export interface PendenciaMovimentoPosAssinaturaPec {
  idProcesso: number;
  destino: string;
  nomeAcao?: string;
  quantidadeMinutas?: number;
  ts: number;
}

export interface OpcoesListenerMovimentoPosAssinaturaPec {
  idProcesso: number;
  client?: PjeApiClient;
  doc?: Document;
  intervaloMs?: number;
  timeoutMs?: number;
  atrasoPosAssinaturaMs?: number;
  maxTentativasMovimento?: number;
  intervaloRetryMs?: number;
  onAguardando?: (pendencia: PendenciaMovimentoPosAssinaturaPec) => void;
  onMovido?: (
    resultado: ResultadoTransicaoDestino,
    pendencia: PendenciaMovimentoPosAssinaturaPec,
  ) => void;
  onErro?: (mensagem: string, pendencia: PendenciaMovimentoPosAssinaturaPec) => void;
}

let pararListenerMovPosAssinaturaAtual: (() => void) | null = null;

export function ehDestinoAguardandoPrazo(destino: string): boolean {
  const base = normalizarCompacto(String(destino ?? '').replace(/\[.*?\]/g, ''));
  return (
    base === 'aguardando prazo' ||
    base.includes('aguardando prazo') ||
    base === 'ag pz' ||
    base === 'ag pz-'
  );
}

function chaveMovPosAssinatura(idProcesso: number | string): string {
  return `${CHAVE_MOV_POS_ASSINATURA_PEC_PREFIX}${Number(idProcesso)}`;
}

function parsePendenciaMovPosAssinatura(
  bruto: unknown,
  idProcessoEsperado: number,
): PendenciaMovimentoPosAssinaturaPec | null {
  if (!bruto) return null;
  try {
    const obj = (
      typeof bruto === 'string' ? JSON.parse(bruto) : bruto
    ) as Partial<PendenciaMovimentoPosAssinaturaPec>;
    const pid = Number(obj.idProcesso);
    const ts = Number(obj.ts);
    const destino = typeof obj.destino === 'string' ? obj.destino.trim() : '';
    if (
      pid === Number(idProcessoEsperado) &&
      destino.length > 0 &&
      Number.isFinite(ts) &&
      ts > 0 &&
      Date.now() - ts <= TTL_MOV_POS_ASSINATURA_MS
    ) {
      return {
        idProcesso: pid,
        destino,
        nomeAcao: typeof obj.nomeAcao === 'string' ? obj.nomeAcao : undefined,
        quantidadeMinutas:
          typeof obj.quantidadeMinutas === 'number' ? obj.quantidadeMinutas : undefined,
        ts,
      };
    }
  } catch {
    // JSON inválido
  }
  return null;
}

export function agendarMovimentoPosAssinaturaPec(
  pendencia: Omit<PendenciaMovimentoPosAssinaturaPec, 'ts'>,
): PendenciaMovimentoPosAssinaturaPec {
  const pid = Number(pendencia.idProcesso);
  const registro: PendenciaMovimentoPosAssinaturaPec = {
    idProcesso: pid,
    destino: String(pendencia.destino ?? '').trim(),
    nomeAcao: pendencia.nomeAcao,
    quantidadeMinutas: pendencia.quantidadeMinutas,
    ts: Date.now(),
  };
  if (!Number.isFinite(pid) || pid <= 0 || !registro.destino) return registro;

  const chave = chaveMovPosAssinatura(pid);
  const json = JSON.stringify(registro);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(chave, json);
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(chave, json);
  } catch {
    // ignora
  }
  return registro;
}

export function limparMovimentoPosAssinaturaPec(idProcesso: number | string): void {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return;
  const chave = chaveMovPosAssinatura(pid);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(chave, '');
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.removeItem(chave);
  } catch {
    // ignora
  }
}

export function obterMovimentoPosAssinaturaPec(
  idProcesso: number | string,
): PendenciaMovimentoPosAssinaturaPec | null {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return null;
  const chave = chaveMovPosAssinatura(pid);

  try {
    const g = globalThis as unknown as { GM_getValue?: (k: string, fb?: unknown) => unknown };
    if (typeof g.GM_getValue === 'function') {
      const val = g.GM_getValue(chave, null);
      const parsed = parsePendenciaMovPosAssinatura(val, pid);
      if (parsed) return parsed;
    }
  } catch {
    // ignora
  }

  try {
    const raw = globalThis.localStorage?.getItem(chave);
    const parsed = parsePendenciaMovPosAssinatura(raw, pid);
    if (parsed) return parsed;
    if (raw) {
      limparMovimentoPosAssinaturaPec(pid);
    }
  } catch {
    // ignora
  }

  return null;
}

const TERMOS_ERRO_SNACKBAR_PEC = [
  'erro',
  'falha',
  'nao foi possivel',
  'invalido',
  'invalida',
  'cancelad',
  'negad',
  'recusad',
  'obrigatori',
];

function contemTermoErroSnackbar(textoNorm: string): boolean {
  return TERMOS_ERRO_SNACKBAR_PEC.some((t) => textoNorm.includes(t));
}

export function ehSnackbarAssinaturaPecSucesso(texto: string): boolean {
  const n = normalizarCompacto(texto);
  if (!n || contemTermoErroSnackbar(n)) return false;
  return (
    n.includes('assinad') &&
    (n.includes('sucesso') || n.includes('expedid') || n.includes('concluid') || n.includes('enviad'))
  );
}

export function ehBotaoAssinarMinutasPec(el: Element | null): boolean {
  if (!el) return false;
  const btn = el.closest('button') as HTMLButtonElement | null;
  if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
  if (btn.classList.contains('botao-detalhe')) return false;
  if ((btn.getAttribute('accesskey') ?? '').toLowerCase() === 't') return false;
  if (btn.closest('pje-cabecalho-processo, header, nav')) return false;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  if (!txt) return false;
  if (
    txt.includes('abre a tarefa') ||
    txt.includes('abrir tarefa') ||
    txt.includes('cancelar') ||
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('limpar')
  ) {
    return false;
  }
  return (
    txt.includes('assinar ato') ||
    txt.includes('enviar para assinatura') ||
    txt.includes('assinar documento') ||
    txt === 'assinar' ||
    (txt.includes('assinar') &&
      Boolean(btn.closest('pje-pec-tabela-destinatarios, pje-assinador')))
  );
}

export const CHAVE_AUTO_ASSINAR_PEC = 'robopje_auto_assinar_pec_v1';
const TTL_AUTO_ASSINAR_PEC_MS = 120_000;

interface SinalAutoAssinarPec {
  idProcesso: number;
  ts: number;
}

export function marcarAutoAssinaturaPec(idProcesso: number): void {
  const pid = Number(idProcesso);
  if (!pid) return;
  const json = JSON.stringify({ idProcesso: pid, ts: Date.now() } satisfies SinalAutoAssinarPec);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(CHAVE_AUTO_ASSINAR_PEC, json);
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(CHAVE_AUTO_ASSINAR_PEC, json);
  } catch {
    // ignora
  }
}

export function consumirAutoAssinaturaPec(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  const pid = Number(idProcesso);
  const temQuery = /[?&]robopje_assinar=1\b/i.test(search || '');
  let sinalValido = false;

  const lerDe = (bruto: unknown): SinalAutoAssinarPec | null => {
    if (!bruto) return null;
    try {
      const obj = (typeof bruto === 'string' ? JSON.parse(bruto) : bruto) as Partial<SinalAutoAssinarPec>;
      if (
        obj &&
        Number(obj.idProcesso) === pid &&
        Number.isFinite(Number(obj.ts)) &&
        Date.now() - Number(obj.ts) <= TTL_AUTO_ASSINAR_PEC_MS
      ) {
        return { idProcesso: pid, ts: Number(obj.ts) };
      }
    } catch {
      // ignora
    }
    return null;
  };

  try {
    const g = globalThis as unknown as {
      GM_getValue?: (k: string, d?: unknown) => unknown;
      GM_setValue?: (k: string, v: string) => void;
    };
    if (typeof g.GM_getValue === 'function' && lerDe(g.GM_getValue(CHAVE_AUTO_ASSINAR_PEC, null))) {
      sinalValido = true;
      g.GM_setValue?.(CHAVE_AUTO_ASSINAR_PEC, '');
    }
  } catch {
    // ignora
  }

  try {
    if (lerDe(globalThis.localStorage?.getItem(CHAVE_AUTO_ASSINAR_PEC))) {
      sinalValido = true;
    }
    if (sinalValido || temQuery) {
      globalThis.localStorage?.removeItem(CHAVE_AUTO_ASSINAR_PEC);
    }
  } catch {
    // ignora
  }

  return temQuery || sinalValido;
}

export function localizarBotaoAssinarMinutasPec(doc: Document = document): HTMLButtonElement | null {
  const seletores = [
    'pje-assinador button:not([disabled])',
    'button[aria-label*="Assinar ato"]:not([disabled])',
    'button[mattooltip*="Assinar ato"]:not([disabled])',
    'button[aria-label*="Enviar para assinatura"]:not([disabled])',
    'button[aria-label*="Assinar"]:not([disabled])',
  ];
  for (const sel of seletores) {
    const candidatos = Array.from(doc.querySelectorAll<HTMLButtonElement>(sel));
    for (const btn of candidatos) {
      if (ehBotaoAssinarMinutasPec(btn)) {
        return btn;
      }
    }
  }
  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (ehBotaoAssinarMinutasPec(b)) {
      return b;
    }
  }
  return null;
}

/**
 * Quando a tela `/comunicacoesprocessuais/minutas` abre com assinatura solicitada
 * (`?robopje_assinar=1` ou sinal `marcarAutoAssinaturaPec`), aguarda o botão de assinatura
 * ficar habilitado e dispara o clique automaticamente.
 */
export interface ResultadoAssinarMinutasApi {
  ok: boolean;
  quantidade: number;
  idsDocumentos: number[];
  motivo?: string;
}

/**
 * Tenta assinar diretamente via API (`/pje-comum-api/api/assinaturas2/certificadotribunal`)
 * as minutas de comunicação pendentes do processo, reutilizando a validação já ativa na sessão
 * (`otpPersistido: true`) sem precisar abrir a aba `/comunicacoesprocessuais/minutas`.
 */
export async function assinarMinutasComunicacaoApi(
  idProcesso: number,
  opts: {
    client?: PjeApiClient;
    idsDocumentos?: number[];
  } = {},
): Promise<ResultadoAssinarMinutasApi> {
  const client = opts.client ?? pjeClientPadrao;
  const pid = Number(idProcesso);
  if (!pid) {
    return { ok: false, quantidade: 0, idsDocumentos: [], motivo: 'idProcesso inválido' };
  }

  try {
    let minutas = await listarMinutasTemporariasProcesso(pid, client);
    if (minutas.length === 0) {
      try {
        const resTarefa = await client.request<unknown>(
          '/pje-comum-api/api/comunicacoesprocessuais/minutas/',
          {
            params: {
              idProcesso: String(pid),
              temporario: 'true',
              origemExpedientes: ['TAREFA'],
            },
          },
        );
        minutas = extrairLista<MinutaTemporariaApi>(resTarefa.data);
      } catch {
        // segue com lista vazia
      }
    }

    const docsPrincipais: Array<{
      idProcesso: number;
      idProcessoDocumento: number;
      anexos: Array<{ idProcesso: number; idProcessoDocumento: number }>;
      associados: unknown[];
    }> = [];
    const vistos = new Set<number>();

    for (const m of minutas) {
      const idDoc = Number(m.documentoProcessualPDF?.id ?? 0);
      if (!idDoc || vistos.has(idDoc)) continue;
      vistos.add(idDoc);
      const anexos = Array.isArray(m.anexosPdf)
        ? m.anexosPdf
            .map((a) => {
              const rec = a as { id?: number; idProcessoDocumento?: number } | null;
              return Number(rec?.id ?? rec?.idProcessoDocumento ?? 0);
            })
            .filter((n) => n > 0)
            .map((idAx) => ({ idProcesso: pid, idProcessoDocumento: idAx }))
        : [];
      docsPrincipais.push({
        idProcesso: pid,
        idProcessoDocumento: idDoc,
        anexos,
        associados: [],
      });
    }

    if (docsPrincipais.length === 0 && Array.isArray(opts.idsDocumentos)) {
      for (const rawId of opts.idsDocumentos) {
        const idDoc = Number(rawId ?? 0);
        if (!idDoc || vistos.has(idDoc)) continue;
        vistos.add(idDoc);
        docsPrincipais.push({
          idProcesso: pid,
          idProcessoDocumento: idDoc,
          anexos: [],
          associados: [],
        });
      }
    }

    if (docsPrincipais.length === 0) {
      return {
        ok: false,
        quantidade: 0,
        idsDocumentos: [],
        motivo: 'Nenhuma minuta temporária encontrada para assinar via API.',
      };
    }

    const res = await client.request<{
      sucesso?: boolean;
      mensagem?: string;
      processos?: Array<{ mensagemDeErro?: string | null }>;
    }>('/pje-comum-api/api/assinaturas2/certificadotribunal', {
      method: 'POST',
      params: {
        modoExecucao: 'SEQUENCIAL',
        esperarAssinaturas: 'true',
      },
      body: {
        processos: [
          {
            idProcesso: pid,
            documentosPrincipais: docsPrincipais,
            nomeRecurso: 'page:processo-comunicacao-processual',
          },
        ],
        tipoAssinador: 'OTP',
        algoritmoAssinatura: 'RSA_SHA256',
        transitarNoFluxo: false,
        otp: '',
        otpPersistido: true,
      },
    });

    const data = res.data;
    const erroProc = (data?.processos ?? [])
      .map((p) => String(p?.mensagemDeErro ?? '').trim())
      .find(Boolean);
    if (data?.sucesso === true && !erroProc) {
      return {
        ok: true,
        quantidade: docsPrincipais.length,
        idsDocumentos: docsPrincipais.map((d) => d.idProcessoDocumento),
      };
    }

    return {
      ok: false,
      quantidade: 0,
      idsDocumentos: docsPrincipais.map((d) => d.idProcessoDocumento),
      motivo: erroProc || data?.mensagem || 'Assinatura via certificado do tribunal não confirmada.',
    };
  } catch (err) {
    return {
      ok: false,
      quantidade: 0,
      idsDocumentos: [],
      motivo: err instanceof Error ? err.message : String(err),
    };
  }
}

export function iniciarAutoAssinaturaPecNaPagina(opts: {
  idProcesso: number;
  doc?: Document;
  search?: string;
  timeoutMs?: number;
  atrasoCliqueMs?: number;
  onDisparado?: (btn: HTMLButtonElement) => void;
  onTimeout?: () => void;
}): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaPec(opts.idProcesso, opts.search)) {
    return () => {};
  }

  let encerrado = false;
  let timerClique: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;
  let intervalo: ReturnType<typeof setInterval> | null = null;
  let timerMax: ReturnType<typeof setTimeout> | null = null;

  const limpar = () => {
    encerrado = true;
    if (timerClique) clearTimeout(timerClique);
    if (intervalo) clearInterval(intervalo);
    if (timerMax) clearTimeout(timerMax);
    observer?.disconnect();
  };

  const tentar = () => {
    if (encerrado || timerClique) return;
    if (contarLinhasExpedientesMinutas(doc) === 0) return;
    const btn = localizarBotaoAssinarMinutasPec(doc);
    if (!btn) return;
    const atraso = opts.atrasoCliqueMs ?? 450;
    timerClique = setTimeout(() => {
      const btnAtual = localizarBotaoAssinarMinutasPec(doc) ?? btn;
      limpar();
      btnAtual.click();
      opts.onDisparado?.(btnAtual);
      // Fallback via aba: ap\u00f3s confirmar a assinatura, fecha a aba.
      fecharAbaAposConfirmacao({
        detectarConfirmacao: () =>
          domMostraListaExpedientesVazia(doc) || inspecionarSnackbarsMinutas(doc).sucessoAssinatura,
      });
    }, atraso);
  };

  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(tentar);
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
  }
  intervalo = setInterval(tentar, 250);
  timerMax = setTimeout(() => {
    if (!encerrado) {
      limpar();
      opts.onTimeout?.();
    }
  }, opts.timeoutMs ?? 20_000);

  tentar();
  return limpar;
}

function ehBotaoExclusaoMinutasPec(el: Element | null): boolean {
  if (!el) return false;
  const btn = el.closest('button') as HTMLButtonElement | null;
  if (!btn) return false;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  return (
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('lixeira') ||
    txt.includes('limpar')
  );
}

function contarLinhasExpedientesMinutas(doc: Document): number {
  const linhasDrag = doc.querySelectorAll('tbody.cdk-drop-list tr.cdk-drag');
  if (linhasDrag.length > 0) return linhasDrag.length;
  return doc.querySelectorAll('pje-pec-tabela-destinatarios tbody tr').length;
}

function domMostraListaExpedientesVazia(doc: Document): boolean {
  const spans = Array.from(doc.querySelectorAll('span, p, div'));
  for (const el of spans) {
    if (el.children.length > 0) continue;
    const txt = normalizarCompacto(el.textContent ?? '');
    if (txt.includes('nao ha expedientes sendo confeccionados')) {
      return true;
    }
  }
  return false;
}

function inspecionarSnackbarsMinutas(doc: Document): {
  sucessoAssinatura: boolean;
  erro: boolean;
} {
  const nos = Array.from(
    doc.querySelectorAll(
      'snack-bar-container, simple-snack-bar, mat-snack-bar-container, .mat-mdc-snack-bar-container, [role="status"]',
    ),
  );
  let sucessoAssinatura = false;
  let erro = false;
  for (const no of nos) {
    const txt = (no.textContent ?? '').trim();
    if (!txt) continue;
    const norm = normalizarCompacto(txt);
    if (contemTermoErroSnackbar(norm)) {
      erro = true;
    } else if (ehSnackbarAssinaturaPecSucesso(txt)) {
      sucessoAssinatura = true;
    }
  }
  return { sucessoAssinatura, erro };
}

export function pararListenerMovimentoPosAssinaturaPec(): void {
  if (pararListenerMovPosAssinaturaAtual) {
    const fn = pararListenerMovPosAssinaturaAtual;
    pararListenerMovPosAssinaturaAtual = null;
    fn();
  }
}

/**
 * Ativa listener na aba `/comunicacoesprocessuais/minutas` para detectar a assinatura efetiva
 * da comunicação PEC e somente então executar a movimentação vinculada (ex.: "Aguardando Prazo").
 */
export function iniciarListenerMovimentoPosAssinaturaPec(
  opts: OpcoesListenerMovimentoPosAssinaturaPec,
): () => void {
  pararListenerMovimentoPosAssinaturaPec();

  const docRaw = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!docRaw) return () => {};
  const doc: Document = docRaw;

  const pendenciaRaw = obterMovimentoPosAssinaturaPec(opts.idProcesso);
  if (!pendenciaRaw) return () => {};
  const pendencia: PendenciaMovimentoPosAssinaturaPec = pendenciaRaw;

  const client = opts.client ?? pjeClientPadrao;
  const intervaloMs = opts.intervaloMs ?? 600;
  const timeoutMs = opts.timeoutMs ?? TTL_MOV_POS_ASSINATURA_MS;
  const atrasoPosAssinaturaMs = opts.atrasoPosAssinaturaMs ?? 500;
  const maxTentativasMovimento = Math.max(1, opts.maxTentativasMovimento ?? 4);
  const intervaloRetryMs = opts.intervaloRetryMs ?? 1200;

  let encerrado = false;
  let disparado = false;
  let assinaturaIniciada = false;
  let tinhaExpedientesNaTabela = contarLinhasExpedientesMinutas(doc) > 0;
  let linhasAoIniciarAssinatura = 0;

  let observer: MutationObserver | null = null;
  let intervalo: ReturnType<typeof setInterval> | null = null;
  let timerTimeout: ReturnType<typeof setTimeout> | null = null;

  const limparRecursos = () => {
    encerrado = true;
    if (intervalo) {
      clearInterval(intervalo);
      intervalo = null;
    }
    if (timerTimeout) {
      clearTimeout(timerTimeout);
      timerTimeout = null;
    }
    observer?.disconnect();
    observer = null;
    doc.removeEventListener('click', onDocClick, true);
    if (pararListenerMovPosAssinaturaAtual === limparRecursos) {
      pararListenerMovPosAssinaturaAtual = null;
    }
  };

  async function executarMovimentoAposAssinatura(): Promise<void> {
    if (disparado) return;
    disparado = true;
    limparRecursos();

    const pendAtual = obterMovimentoPosAssinaturaPec(opts.idProcesso) ?? pendencia;
    if (atrasoPosAssinaturaMs > 0) {
      await new Promise((r) => setTimeout(r, atrasoPosAssinaturaMs));
    }

    let ultimoErro = '';
    for (let tent = 1; tent <= maxTentativasMovimento; tent++) {
      try {
        const res = await transitarParaDestino(pendAtual.idProcesso, pendAtual.destino, client);
        limparMovimentoPosAssinaturaPec(pendAtual.idProcesso);
        opts.onMovido?.(res, pendAtual);
        return;
      } catch (err) {
        ultimoErro = err instanceof Error ? err.message : String(err);
        const ehTransitorio = normalizarCompacto(ultimoErro).includes('nao disponivel');
        if (!ehTransitorio || tent >= maxTentativasMovimento) {
          break;
        }
        if (intervaloRetryMs > 0) {
          await new Promise((r) => setTimeout(r, intervaloRetryMs));
        }
      }
    }

    limparMovimentoPosAssinaturaPec(pendAtual.idProcesso);
    opts.onErro?.(ultimoErro || 'Falha ao executar movimentação após assinatura.', pendAtual);
  }

  function verificarAssinaturaConcluida(): void {
    if (encerrado || disparado) return;

    const linhasAtuais = contarLinhasExpedientesMinutas(doc);
    if (linhasAtuais > 0) {
      tinhaExpedientesNaTabela = true;
    }

    const snacks = inspecionarSnackbarsMinutas(doc);
    if (snacks.erro) {
      assinaturaIniciada = false;
      return;
    }

    if (snacks.sucessoAssinatura) {
      void executarMovimentoAposAssinatura();
      return;
    }

    if (assinaturaIniciada) {
      const listaVazia =
        domMostraListaExpedientesVazia(doc) ||
        (tinhaExpedientesNaTabela && linhasAtuais === 0);
      const linhasReduziram =
        linhasAoIniciarAssinatura > 0 && linhasAtuais < linhasAoIniciarAssinatura;
      if (listaVazia || linhasReduziram) {
        void executarMovimentoAposAssinatura();
      }
    }
  }

  function onDocClick(ev: Event): void {
    if (encerrado || disparado) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    if (ehBotaoExclusaoMinutasPec(target)) {
      assinaturaIniciada = false;
      return;
    }
    if (ehBotaoAssinarMinutasPec(target)) {
      assinaturaIniciada = true;
      linhasAoIniciarAssinatura = contarLinhasExpedientesMinutas(doc);
      if (linhasAoIniciarAssinatura > 0) {
        tinhaExpedientesNaTabela = true;
      }
    }
  }

  doc.addEventListener('click', onDocClick, true);
  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(verificarAssinaturaConcluida);
    observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  }
  if (intervaloMs > 0) {
    intervalo = setInterval(verificarAssinaturaConcluida, intervaloMs);
  }
  if (timeoutMs > 0) {
    timerTimeout = setTimeout(() => {
      if (!encerrado) {
        limparRecursos();
      }
    }, timeoutMs);
  }

  pararListenerMovPosAssinaturaAtual = limparRecursos;
  opts.onAguardando?.(pendencia);
  verificarAssinaturaConcluida();
  return limparRecursos;
}
