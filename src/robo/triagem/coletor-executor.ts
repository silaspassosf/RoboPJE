import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { abrirUrlSegura } from '@/app/host-router';
import { AcaoBotaoItem } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { SlotVinculoId, resolverSlotModulo } from '@/core/config/vinculos-modulos';
import { lerConteudoDocumentoPjeApi } from '@/core/docs/leitor-pdf-doc';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { aguardarMs } from '@/core/utils/formatacao';
import { executarDespacho } from '@/pje-api/despacho';
import { criarComentarioGigs } from '@/pje-api/gigs';
import { obterTarefaMaisRecente, transitarTarefa } from '@/pje-api/movimentos';
import { executarComunicacaoPec } from '@/pje-api/pec';
import {
  TimelineItem,
  obterDadosProcesso,
  obterPartesPorPolo,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import {
  CardProgressoHandle,
  StatusEtapaProgresso,
  criarCardProgresso,
  mostrarToast,
} from '@/ui/toasts-e-progresso';
import { criarSecaoVinculosModulo } from '@/ui/vinculos-modulo-ui';
import {
  ExecutorAcaoNome,
  criarExecutorAcaoCatalogo,
} from '../peticao/coletor-executor';
import {
  AnexoTriagem,
  AudienciaTriagem,
  DecisaoCitacaoTriagem,
  DespachoTriagemChave,
  EntradaTriagemInicial,
  FluxoTriagemId,
  ParteTriagem,
  PecTriagemChave,
  ProcessoAssociadoTriagem,
  ProcessoTriagem,
  ResultadoTriagemInicial,
  TextosComentarioCitacaoTriagem,
  analisarTriagemInicial,
  decidirCitacaoTriagem,
  diaSemanaTriagem,
  ehDiaSegTerSex,
  extrairDocParte,
  normTriagem,
} from './analise';

export const CHAVE_CFG_TRIAGEM = 'pjeactions_triagem_fluxos_v1';
export const CHAVE_CFG_CITACAO_TRIAGEM = 'robopje_triagem_citacao_cfg_v1';

export interface ConfigCitacaoTriagemUsuario {
  todosDomicilio: string;
  mistoDomicilioCorreio: string;
  todosCorreio: string;
}

export const CFG_CITACAO_TRIAGEM_PADRAO: ConfigCitacaoTriagemUsuario = {
  todosDomicilio: '',
  mistoDomicilioCorreio: '',
  todosCorreio: '',
};

export function carregarCfgCitacaoTriagem(): ConfigCitacaoTriagemUsuario {
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_CFG_CITACAO_TRIAGEM);
    if (!raw) return { ...CFG_CITACAO_TRIAGEM_PADRAO };
    const obj = JSON.parse(raw) as Partial<ConfigCitacaoTriagemUsuario> | null;
    if (!obj || typeof obj !== 'object') return { ...CFG_CITACAO_TRIAGEM_PADRAO };
    return {
      todosDomicilio: typeof obj.todosDomicilio === 'string' ? obj.todosDomicilio : '',
      mistoDomicilioCorreio: typeof obj.mistoDomicilioCorreio === 'string' ? obj.mistoDomicilioCorreio : '',
      todosCorreio: typeof obj.todosCorreio === 'string' ? obj.todosCorreio : '',
    };
  } catch {
    return { ...CFG_CITACAO_TRIAGEM_PADRAO };
  }
}

export function salvarCfgCitacaoTriagem(cfg: ConfigCitacaoTriagemUsuario): void {
  try {
    globalThis.localStorage?.setItem(CHAVE_CFG_CITACAO_TRIAGEM, JSON.stringify(cfg));
  } catch {
    // silencioso
  }
}

const CACHE_TTL_MS = 30_000;
const MODAL_CONFIG_TRIAGEM_ID = 'pjeactions-triagem-config-modal';

export interface ConfigDespachoTriagem {
  acaoTipo: 'despacho';
  nm_botao: string;
  tipo: string;
  descricao: string;
  sigilo: 'nao' | 'sim';
  modelo: string;
  assinar: 'nao' | 'sim';
  comandosEspeciais: string;
}

export const CFG_DESPACHOS_TRIAGEM: Record<DespachoTriagemChave, ConfigDespachoTriagem> = {
  ato_100: {
    acaoTipo: 'despacho',
    nm_botao: 'ato_100',
    tipo: 'Despacho',
    descricao: 'Despacho 100% digital',
    sigilo: 'nao',
    modelo: 'aud100',
    assinar: 'nao',
    comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;]',
  },
  ato_v100: {
    acaoTipo: 'despacho',
    nm_botao: 'ato_v100',
    tipo: 'Despacho',
    descricao: 'Despacho 100% digital (seg/ter/sex)',
    sigilo: 'nao',
    modelo: 'Dr. Victor -Aud p',
    assinar: 'nao',
    comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;]',
  },
  ato_vpp: {
    acaoTipo: 'despacho',
    nm_botao: 'ato_vpp',
    tipo: 'Despacho',
    descricao: 'Despacho audiência (seg/ter/sex)',
    sigilo: 'nao',
    modelo: 'Dr. Victor -Aud u',
    assinar: 'nao',
    comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;]',
  },
  ato_unap: {
    acaoTipo: 'despacho',
    nm_botao: 'ato_unap',
    tipo: 'Despacho',
    descricao: 'Despacho audiência presencial (qua/qui)',
    sigilo: 'nao',
    modelo: 'aud una presenc',
    assinar: 'nao',
    comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;]',
  },
};

export interface ConfigPecTriagem {
  acaoTipo: 'comunicacao';
  nm_botao: string;
  tipo: string;
  subtipo: string;
  tipo_prazo: string;
  prazo: string;
  descricao: string;
  sigilo: 'nao' | 'sim';
  modelo: string;
  salvar: 'nao' | 'sim';
  comandosEspeciais: string;
}

export const CFG_PECS_TRIAGEM: Record<PecTriagemChave, ConfigPecTriagem> = {
  pec_ord: {
    acaoTipo: 'comunicacao',
    nm_botao: 'ordD',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'zordd',
    salvar: 'nao',
    comandosEspeciais: '[ativo:não;passivo:sim;terceiros:não;assinar:não;destinatarios:somente_domicilio;]',
  },
  pec_sum: {
    acaoTipo: 'comunicacao',
    nm_botao: 'sumD',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: 'Not UNA',
    sigilo: 'nao',
    modelo: 'zsumd',
    salvar: 'nao',
    comandosEspeciais: '[ativo:não;passivo:sim;terceiros:não;assinar:não;destinatarios:somente_domicilio;]',
  },
  pec_ordv: {
    acaoTipo: 'comunicacao',
    nm_botao: 'ordVD',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'vord.',
    salvar: 'nao',
    comandosEspeciais: '[ativo:não;passivo:sim;terceiros:não;assinar:não;destinatarios:somente_domicilio;]',
  },
  pec_sumv: {
    acaoTipo: 'comunicacao',
    nm_botao: 'sumVD',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: 'Not UNA',
    sigilo: 'nao',
    modelo: 'v.sum',
    salvar: 'nao',
    comandosEspeciais: '[ativo:não;passivo:sim;terceiros:não;assinar:não;destinatarios:somente_domicilio;]',
  },
};

export const CFG_MOV_AUD_TRIAGEM = {
  acaoTipo: 'movimento' as const,
  nm_botao: 'Ag Aud',
  destino: 'Aguardando Audiência',
};

export type TipoEstagioTriagem =
  | 'tri_comentario'
  | 'tri_marcar_aud'
  | 'tri_citacao'
  | 'tri_despacho_auto'
  | 'tri_mov_aud'
  | 'pjeaction';

export interface EstagioFluxoTriagem {
  tipo: TipoEstagioTriagem;
  ativo: boolean;
  acaoNome?: string;
}

export type FluxoTriagemConfigId = FluxoTriagemId | 'litispendencia';

export interface FluxoTriagemConfig {
  id: FluxoTriagemConfigId;
  titulo: string;
  diferencial: string;
  cor: string;
  ativo: boolean;
  estagios: EstagioFluxoTriagem[];
}

export const ETAPAS_NATIVAS_TRIAGEM: ReadonlyArray<{ tipo: Exclude<TipoEstagioTriagem, 'pjeaction'>; label: string }> = [
  { tipo: 'tri_comentario', label: '📋 Gravar comentário GIGS (Relatório da Triagem)' },
  { tipo: 'tri_marcar_aud', label: '📅 Checagem 100% + Marcação de Audiência (PjeMarcarAud)' },
  {
    tipo: 'tri_citacao',
    label: '📨 Citação / GIGS (Domicílio→PEC+assinar | Misto→PEC+correio | Correio→Citação)',
  },
  { tipo: 'tri_despacho_auto', label: '⚖️ Despacho automático (ato_v100 / ato_vpp / ato_100 / ato_unap)' },
  { tipo: 'tri_mov_aud', label: '➡️ Movimento Ag Aud (Aguardando Audiência)' },
];

export const FLUXOS_TRIAGEM: readonly FluxoTriagemConfig[] = [
  {
    id: 'bucket_a',
    titulo: 'Fluxo Normal — Sem Audiência',
    diferencial: 'Sem alertas impeditivos • Sem audiência designada',
    cor: '#15803d',
    ativo: true,
    estagios: [
      { tipo: 'tri_comentario', ativo: true },
      { tipo: 'tri_marcar_aud', ativo: true },
      { tipo: 'tri_citacao', ativo: true },
      { tipo: 'tri_despacho_auto', ativo: true },
    ],
  },
  {
    id: 'bucket_b',
    titulo: 'Fluxo Normal — Com Audiência + 100% Digital',
    diferencial: 'Sem alertas • Audiência já marcada • Juízo 100% Digital',
    cor: '#0284c7',
    ativo: true,
    estagios: [
      { tipo: 'tri_comentario', ativo: true },
      { tipo: 'tri_citacao', ativo: true },
      { tipo: 'tri_despacho_auto', ativo: true },
    ],
  },
  {
    id: 'bucket_c',
    titulo: 'Fluxo Normal — Com Audiência (Sem 100% Digital)',
    diferencial: 'Sem alertas • Audiência já marcada • Presencial/Híbrida',
    cor: '#0f766e',
    ativo: true,
    estagios: [
      { tipo: 'tri_comentario', ativo: true },
      { tipo: 'tri_citacao', ativo: true },
      { tipo: 'tri_despacho_auto', ativo: true },
      { tipo: 'tri_mov_aud', ativo: true },
    ],
  },
  {
    id: 'b2_incompetencia',
    titulo: 'Incompetência Territorial',
    diferencial: 'Incompetência detectada (CEP fora da Zona Sul)',
    cor: '#b91c1c',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'd_docs',
    titulo: 'Falta Documentos Essenciais',
    diferencial: 'Não achou documento (procuração e/ou identidade)',
    cor: '#b45309',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'c_pedidos',
    titulo: 'Pedidos Não Liquidados',
    diferencial: 'Sem valores em R$ nos pedidos (art. 840 §1º CLT)',
    cor: '#b45309',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'e_menor',
    titulo: 'Menor de Idade (MPT)',
    diferencial: 'Reclamante menor de 18 anos — intimar MPT',
    cor: '#7c3aed',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'b6_tutela',
    titulo: 'Tutela Provisória / Liminar',
    diferencial: 'Pedido de tutela/liminar detectado',
    cor: '#c2410c',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'litispendencia',
    titulo: 'Litispendência / Prevenção',
    diferencial: 'Constou litispendência / processo associado',
    cor: '#6d28d9',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'carta_precatoria',
    titulo: 'Carta Precatória',
    diferencial: 'Classe Carta Precatória',
    cor: '#475569',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
  {
    id: 'bucket_d',
    titulo: 'HTE (Homologação de Transação)',
    diferencial: 'Classe HTE',
    cor: '#475569',
    ativo: true,
    estagios: [{ tipo: 'tri_comentario', ativo: true }],
  },
];

export type ExecutorMarcarAudiencia = (
  idProcesso: number,
  client: PjeApiClient,
) => Promise<{ dataInicio?: string; data?: string; dataAudiencia?: string } | null>;

export interface ExecutarFluxoPosTriagemOptions {
  idProcesso: number;
  analise?: ResultadoTriagemInicial;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  marcarAudiencia?: ExecutorMarcarAudiencia;
  onEtapa?: (info: { id: string; rotulo: string; status: StatusEtapaProgresso; detalhe?: string }) => void;
  fluxoForcado?: FluxoTriagemConfigId | '';
  pularComentario?: boolean;
  exibirProgresso?: boolean;
  exigirTarefaTriagem?: boolean;
}

export interface ResultadoFluxoPosTriagem {
  ok: boolean;
  executada: boolean;
  fluxo: string;
  acoes: string[];
  triagem: ResultadoTriagemInicial | null;
  citacao?: DecisaoCitacaoTriagem | null;
  desativado?: boolean;
  erro?: string;
  resumo: string;
}

export interface AbrirModalConfigTriagemOptions {
  shadowRoot?: ShadowRoot;
  onChanged?: (fluxos: FluxoTriagemConfig[]) => void;
}

const _cacheTriagem = new Map<string, { ts: number; resultado: ResultadoTriagemInicial }>();
let _ultimoResultadoTriagem: ResultadoTriagemInicial | null = null;

function clonarFluxosPadrao(): FluxoTriagemConfig[] {
  return FLUXOS_TRIAGEM.map((f) => ({
    ...f,
    estagios: f.estagios.map((e) => ({ ...e })),
  }));
}

export function carregarCfgTriagem(): FluxoTriagemConfig[] {
  const padrao = clonarFluxosPadrao();
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_CFG_TRIAGEM);
    if (!raw) return padrao;
    const salvo = JSON.parse(raw) as unknown;
    if (!Array.isArray(salvo) || !salvo.length) return padrao;
    const mapSalvo = new Map<string, Partial<FluxoTriagemConfig>>();
    for (const item of salvo) {
      if (item && typeof item === 'object' && 'id' in item) {
        const f = item as Partial<FluxoTriagemConfig>;
        if (f.id) mapSalvo.set(String(f.id), f);
      }
    }
    return padrao.map((def) => {
      const s = mapSalvo.get(def.id);
      if (!s) return def;
      return {
        ...def,
        ativo: s.ativo !== false,
        estagios: Array.isArray(s.estagios)
          ? s.estagios.map((e) => ({ ...e, ativo: e.ativo !== false }))
          : def.estagios,
      };
    });
  } catch {
    return padrao;
  }
}

export function salvarCfgTriagem(lista: readonly FluxoTriagemConfig[]): void {
  try {
    globalThis.localStorage?.setItem(
      CHAVE_CFG_TRIAGEM,
      JSON.stringify(Array.isArray(lista) ? lista : clonarFluxosPadrao()),
    );
  } catch {
    // silencioso
  }
}

export function resetarCfgTriagem(): FluxoTriagemConfig[] {
  const padrao = clonarFluxosPadrao();
  salvarCfgTriagem(padrao);
  return padrao;
}

function extrairListaAudiencias(raw: unknown): AudienciaTriagem[] {
  if (Array.isArray(raw)) return raw as AudienciaTriagem[];
  if (raw && typeof raw === 'object') {
    const obj = raw as { resultado?: unknown; content?: unknown };
    if (Array.isArray(obj.resultado)) return obj.resultado as AudienciaTriagem[];
    if (Array.isArray(obj.content)) return obj.content as AudienciaTriagem[];
  }
  return [];
}

function extrairDataAudienciaItem(a: AudienciaTriagem | null | undefined): string {
  if (!a || typeof a !== 'object') return '';
  return String(a.dataInicio ?? a.dataHoraInicio ?? a.data ?? a.dataAudiencia ?? '');
}

/**
 * Consulta real de Domicílio Judicial Eletrônico da parte via API REST do PJe.
 */
export async function _checarDomicilioParteApi(
  _idProcesso: number,
  idParte: number | string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<boolean> {
  const idAlvo = String(idParte ?? '').trim();
  if (!idAlvo || idAlvo === '0') return false;
  try {
    const res = await client.request<unknown>(`/pje-comum-api/api/pessoajuridicadomicilioeletronico/${idAlvo}`);
    const data = res.data;
    if (typeof data === 'boolean') return data;
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      const fl =
        obj.habilitada ??
        obj.habilitado ??
        obj.ativo ??
        obj.domicilioEletronico ??
        obj.possuiDomicilioEletronico;
      if (typeof fl === 'boolean') return fl;
    }
  } catch {
    // Ausência ou 404 => sem domicílio eletrônico habilitado
  }
  return false;
}

export const checarDomicilioParteApi = _checarDomicilioParteApi;

function extrairListaAssociados(raw: unknown): ProcessoAssociadoTriagem[] {
  if (Array.isArray(raw)) return raw as ProcessoAssociadoTriagem[];
  if (raw && typeof raw === 'object') {
    const obj = raw as { resultado?: unknown; content?: unknown; itens?: unknown };
    if (Array.isArray(obj.resultado)) return obj.resultado as ProcessoAssociadoTriagem[];
    if (Array.isArray(obj.content)) return obj.content as ProcessoAssociadoTriagem[];
    if (Array.isArray(obj.itens)) return obj.itens as ProcessoAssociadoTriagem[];
  }
  return [];
}

/**
 * Coleta dados reais do processo via API para alimentar `analisarTriagemInicial`.
 */
export async function coletarEntradaTriagemPadrao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  maxPaginasInicial = 80,
): Promise<EntradaTriagemInicial> {
  const [procRes, partesPolo, tlRaw, resAud, resAssoc] = await Promise.all([
    obterDadosProcesso(idProcesso, client).catch(() => ({}) as ProcessoTriagem),
    obterPartesPorPolo(idProcesso, client).catch(() => ({
      ativo: [],
      passivo: [],
      terceiros: [],
      todas: [],
    })),
    obterTimelineCacheada(
      idProcesso,
      {
        buscarDocumentos: true,
        buscarMovimentos: false,
        somenteDocumentosAssinados: false,
        forcarAtualizacao: true,
      },
      client,
    ).catch(() => [] as TimelineItem[]),
    client
      .request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/audiencias`)
      .catch(() => ({ data: [] as AudienciaTriagem[] })),
    client
      .request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/associados`)
      .catch(() => ({ data: [] as ProcessoAssociadoTriagem[] })),
  ]);

  const proc = (procRes && typeof procRes === 'object' ? procRes : {}) as ProcessoTriagem;
  const ativos = partesPolo.ativo as unknown as ParteTriagem[];
  const passivos = partesPolo.passivo as unknown as ParteTriagem[];
  const associadosSistema = extrairListaAssociados(resAssoc?.data);

  const docs = tlRaw.filter((it) => Boolean(it && (it.id || it.idDocumento)));
  const docsCrono = docs.slice().reverse();
  const docInicial =
    docsCrono.find((d) => {
      const t = normTriagem(d.tipo ?? (d.tipoDocumento as string | undefined) ?? '');
      const tit = normTriagem(d.titulo ?? d.descricao ?? '');
      return t.includes('peticao inicial') || tit.includes('peticao inicial');
    }) ??
    docsCrono[0] ??
    null;

  const idInicial = docInicial ? Number(docInicial.id ?? docInicial.idDocumento ?? 0) : 0;
  const textoInicial = idInicial
    ? (
        await lerConteudoDocumentoPjeApi(idProcesso, idInicial, {
          client,
          maxPaginas: maxPaginasInicial,
          ordenarPorCoordenadas: true,
        })
      ).texto
        .replace(/[ \t]+/g, ' ')
        .trim()
    : '';

  // Anexos da Petição Inicial (paridade com bianca/triagem/coleta.py + triagem_rotina.js)
  const dataPi = String(docInicial?.data ?? (docInicial?.dataJuntada as string | undefined) ?? '').slice(0, 10);
  const anexosRaw: AnexoTriagem[] = [];
  const seenAnx = new Set<string>();
  const addAnx = (d: TimelineItem) => {
    if (!d || typeof d !== 'object') return;
    const idA = String(d.id ?? d.idDocumento ?? (d.idUnicoDocumento as string | undefined) ?? '');
    const key = idA || `${String(d.tipo ?? '')}|${String(d.titulo ?? '')}`;
    if (seenAnx.has(key)) return;
    seenAnx.add(key);
    anexosRaw.push({
      id: d.id ?? d.idDocumento ?? null,
      tipo: String(d.tipo ?? (d.tipoDocumento as string | undefined) ?? ''),
      titulo: String(d.titulo ?? d.descricao ?? ''),
    });
  };

  if (docInicial && Array.isArray(docInicial.anexos)) {
    docInicial.anexos.forEach(addAnx);
  }
  for (const d of docsCrono) {
    const dataDoc = String(d.data ?? (d.dataJuntada as string | undefined) ?? '').slice(0, 10);
    if (Array.isArray(d.anexos)) {
      const ehMesmaData = Boolean(dataPi) && dataDoc === dataPi;
      if (d === docInicial || ehMesmaData) d.anexos.forEach(addAnx);
    }
    if (idInicial && d.idDocumentoPai && String(d.idDocumentoPai) === String(idInicial)) {
      addAnx(d);
    }
    if (dataPi && d !== docInicial && dataDoc === dataPi) {
      addAnx(d);
    }
  }

  const anexosIniciais: AnexoTriagem[] = anexosRaw.length
    ? anexosRaw
    : docsCrono.slice(0, 25).map((d) => ({
        id: d.id ?? d.idDocumento ?? null,
        tipo: String(d.tipo ?? (d.tipoDocumento as string | undefined) ?? ''),
        titulo: String(d.titulo ?? d.descricao ?? ''),
      }));

  // Fallback B1: se há procuração mas não achou identidade pelo título, lê conteúdo da procuração
  const reProc = /\b(procuracao|substabelecimento|mandato)\b/;
  const reIdTit =
    /\b(rg|cnh|cpf|ctps|identidade|documento pessoal|doc pessoal|doc\.?\s*pessoal|documento de identificacao|carteira de trabalho|identificacao|comprovante de residencia|documentos pessoais)\b/;
  let temProcuracao = false;
  let temIdentidade = false;
  const anexosProcIds: Array<number | string> = [];

  for (const a of anexosIniciais) {
    const rot = normTriagem(`${a.tipo ?? ''} ${a.titulo ?? ''}`);
    if (reProc.test(rot)) {
      temProcuracao = true;
      if (a.id) anexosProcIds.push(a.id);
    }
    if (reIdTit.test(rot)) {
      temIdentidade = true;
    }
  }

  const textosAnexosProcuracao: string[] = [];
  if (temProcuracao && !temIdentidade && anexosProcIds.length) {
    for (const idAnx of anexosProcIds.slice(0, 2)) {
      const txtAnx = (
        await lerConteudoDocumentoPjeApi(idProcesso, idAnx, { client, maxPaginas: 6 }).catch(() => ({
          texto: '',
        }))
      ).texto
        .replace(/\s+/g, ' ')
        .trim();
      if (txtAnx) textosAnexosProcuracao.push(txtAnx);
    }
  }

  const audiencias = extrairListaAudiencias(resAud?.data);

  return {
    idProcesso,
    processo: proc,
    ativos,
    passivos,
    textoInicial,
    anexosIniciais,
    textosAnexosProcuracao,
    audiencias,
    associadosSistema,
  };
}

/**
 * Executa a Triagem Geral completa (coleta via API + PDF até 80 páginas + associados + fallback B1 + `analisarTriagemInicial`).
 */
export async function executarTriagemGeral(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { forcar?: boolean; maxPaginas?: number } = {},
): Promise<ResultadoTriagemInicial> {
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    throw new Error('idProcesso inválido para Triagem');
  }
  const chave = String(idProcesso);
  const hit = _cacheTriagem.get(chave);
  if (!opts.forcar && hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    _ultimoResultadoTriagem = hit.resultado;
    return hit.resultado;
  }

  const entrada = await coletarEntradaTriagemPadrao(idProcesso, client, opts.maxPaginas ?? 80);
  const resultado = analisarTriagemInicial(entrada);
  _cacheTriagem.set(chave, { ts: Date.now(), resultado });
  _ultimoResultadoTriagem = resultado;
  return resultado;
}

export function obterUltimoResultadoTriagem(): ResultadoTriagemInicial | null {
  return _ultimoResultadoTriagem;
}

export function copiarRelatorioTriagem(relatorio?: string): boolean {
  const texto = relatorio ?? _ultimoResultadoTriagem?.relatorio ?? '';
  if (!texto) {
    if (typeof document !== 'undefined') {
      mostrarToast('⚠️ Execute a triagem antes de copiar o relatório.', { tipo: 'aviso', duracaoMs: 3000 });
    }
    return false;
  }
  try {
    const g = globalThis as unknown as { GM_setClipboard?: (t: string) => void };
    if (typeof g.GM_setClipboard === 'function') {
      g.GM_setClipboard(texto);
    } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(texto);
    } else {
      return false;
    }
    if (typeof document !== 'undefined') {
      mostrarToast('📋 Relatório da Triagem copiado!', { tipo: 'sucesso', duracaoMs: 2500 });
    }
    return true;
  } catch {
    return false;
  }
}

async function calcularCitacaoComApi(
  idProcesso: number,
  passivos: readonly ParteTriagem[],
  tipoClasse: string,
  dataAudiencia: string,
  client: PjeApiClient,
): Promise<DecisaoCitacaoTriagem> {
  const enriquecidos: ParteTriagem[] = [];
  for (const parte of passivos) {
    const inline = parte.domicilioEletronico ?? parte.possuiDomicilioEletronico;
    if (inline === true) {
      enriquecidos.push(parte);
      continue;
    }
    const docParte = extrairDocParte(parte);
    if (docParte.length === 11) {
      enriquecidos.push({ ...parte, domicilioEletronico: false });
      continue;
    }
    const idPessoa = String(parte.idPessoa ?? '').trim();
    const idParte = String(parte.id ?? parte.idParte ?? parte.idParticipante ?? '').trim();
    let hab = false;
    if (idPessoa) {
      hab = await _checarDomicilioParteApi(idProcesso, idPessoa, client);
    }
    if (!hab && idParte && idParte !== idPessoa) {
      hab = await _checarDomicilioParteApi(idProcesso, idParte, client);
    }
    enriquecidos.push({ ...parte, domicilioEletronico: hab });
  }
  const cfgCit = carregarCfgCitacaoTriagem();
  const textosComentario: TextosComentarioCitacaoTriagem = {
    ...(cfgCit.todosDomicilio.trim() ? { todosDomicilio: cfgCit.todosDomicilio.trim() } : {}),
    ...(cfgCit.mistoDomicilioCorreio.trim()
      ? { mistoDomicilioCorreio: cfgCit.mistoDomicilioCorreio.trim() }
      : {}),
    ...(cfgCit.todosCorreio.trim() ? { todosCorreio: cfgCit.todosCorreio.trim() } : {}),
  };
  return decidirCitacaoTriagem({
    passivos: enriquecidos,
    tipoClasse,
    dataAudiencia,
    textosComentario,
  });
}

async function obterAudienciaAtivaApi(
  idProcesso: number,
  client: PjeApiClient,
): Promise<AudienciaTriagem | null> {
  try {
    const r = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/audiencias`);
    const auds = extrairListaAudiencias(r.data);
    return auds.find((a) => a && !normTriagem(a.status ?? a.statusDescricao ?? a.situacao).includes('cancel')) ?? null;
  } catch {
    return null;
  }
}

async function marcarAudienciaSeNecessario(
  idProcesso: number,
  client: PjeApiClient,
  marcarAudiencia?: ExecutorMarcarAudiencia,
): Promise<AudienciaTriagem | null> {
  const jaTem = await obterAudienciaAtivaApi(idProcesso, client);
  if (jaTem) return jaTem;

  if (typeof marcarAudiencia === 'function') {
    const r = await marcarAudiencia(idProcesso, client);
    if (r) return r;
    return obterAudienciaAtivaApi(idProcesso, client);
  }

  const w = globalThis as unknown as {
    PjeMarcarAud?: {
      marcarAudienciaCompleta?: (id: number, opts?: { silencioso?: boolean }) => Promise<{ ok?: boolean; diaIso?: string }>;
      marcarAudienciaApi?: (id: number, opts?: { silencioso?: boolean }) => Promise<{ ok?: boolean; diaIso?: string }>;
      executarNova?: () => Promise<unknown>;
    };
  };

  if (typeof w.PjeMarcarAud?.marcarAudienciaCompleta === 'function') {
    const rAud = await w.PjeMarcarAud.marcarAudienciaCompleta(idProcesso, { silencioso: true });
    if (rAud?.ok && rAud.diaIso) return { dataInicio: rAud.diaIso };
    return obterAudienciaAtivaApi(idProcesso, client);
  }
  if (typeof w.PjeMarcarAud?.marcarAudienciaApi === 'function') {
    const rAud = await w.PjeMarcarAud.marcarAudienciaApi(idProcesso, { silencioso: true });
    if (rAud?.ok && rAud.diaIso) return { dataInicio: rAud.diaIso };
    return obterAudienciaAtivaApi(idProcesso, client);
  }
  if (typeof w.PjeMarcarAud?.executarNova === 'function') {
    await w.PjeMarcarAud.executarNova();
    await aguardarMs(1500);
    return obterAudienciaAtivaApi(idProcesso, client);
  }

  throw new Error('Executor de marcação de audiência indisponível');
}

/**
 * Verifica silenciosamente se o processo está na tarefa `Triagem Inicial` antes de
 * montar cards de progresso ou ler documentos no disparo automático de abertura da SPA.
 */
export async function processoEstaEmTriagemInicial(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ elegivel: boolean; nomeTarefa: string }> {
  try {
    const tarefa = await obterTarefaMaisRecente(idProcesso, client);
    const rawTarefa = tarefa as Record<string, unknown> | null;
    const nomeTarefa = String(tarefa?.nomeTarefa ?? rawTarefa?.nome ?? '').trim();
    if (nomeTarefa) {
      return {
        elegivel: /\btriagem\b/i.test(normTriagem(nomeTarefa)),
        nomeTarefa,
      };
    }
  } catch {
    // fallback para metadados básicos do processo
  }

  try {
    const dados = (await obterDadosProcesso(idProcesso, client)) as Record<string, unknown> | null;
    const tarefaObj = (dados?.tarefa as Record<string, unknown> | undefined) ?? undefined;
    const nomeFallback = String(
      dados?.nomeTarefa ?? tarefaObj?.nomeTarefa ?? tarefaObj?.nome ?? '',
    ).trim();
    if (nomeFallback) {
      return {
        elegivel: /\btriagem\b/i.test(normTriagem(nomeFallback)),
        nomeTarefa: nomeFallback,
      };
    }
  } catch {
    // sem metadados disponíveis
  }

  return { elegivel: false, nomeTarefa: '' };
}

/**
 * Executa o fluxo pós-triagem completo configurável:
 * comentário GIGS, marcação de audiência, cálculo de citação + PEC, despacho (`ato_100`/`ato_v100`/`ato_vpp`/`ato_unap`),
 * movimento `Ag Aud` ou ação customizada do catálogo, com card de progresso.
 */
export async function executarFluxoPosTriagem(
  opts: ExecutarFluxoPosTriagemOptions,
): Promise<ResultadoFluxoPosTriagem> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    throw new Error('Processo não identificado para execução pós-triagem');
  }

  if (opts.exigirTarefaTriagem) {
    const chk = await processoEstaEmTriagemInicial(idProcesso, client);
    if (!chk.elegivel) {
      return {
        ok: true,
        executada: false,
        fluxo: 'fora_triagem_inicial',
        acoes: [],
        triagem: null,
        resumo: `[Triagem] Ignorado (tarefa atual: ${chk.nomeTarefa || 'fora de Triagem Inicial'})`,
      };
    }
  }

  const mostrarCard = opts.exibirProgresso !== false && typeof document !== 'undefined';
  const prog: CardProgressoHandle | null = mostrarCard
    ? criarCardProgresso('🧭 Triagem em andamento…', [
        { id: 'analise', rotulo: 'Analisando Petição Inicial e anexos (B1..B14)', status: 'executando' },
      ])
    : null;

  const reportar = (id: string, rotulo: string, status: StatusEtapaProgresso, detalhe?: string) => {
    prog?.setEtapa(id, status, detalhe);
    opts.onEtapa?.({ id, rotulo, status, detalhe });
  };

  let res: ResultadoTriagemInicial;
  try {
    res = opts.analise ?? (await executarTriagemGeral(idProcesso, client, { forcar: !opts.exigirTarefaTriagem }));
    _ultimoResultadoTriagem = res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    reportar('analise', 'Analisando Petição Inicial e anexos (B1..B14)', 'erro', msg);
    prog?.finalizar(false, `❌ Falha na análise da petição inicial: ${msg}`);
    throw err;
  }

  const chaveFluxo = (opts.fluxoForcado || res.fluxoPrincipal) as FluxoTriagemConfigId;
  const cfgFluxos = carregarCfgTriagem();
  const cfg = cfgFluxos.find((f) => f.id === chaveFluxo);

  const resumoAnalise = res.numero
    ? `${res.numero} • ${res.competencia.slice(0, 55)}`
    : res.competencia.slice(0, 60);
  reportar('analise', 'Analisando Petição Inicial e anexos (B1..B14)', 'concluido', resumoAnalise);
  prog?.setSubtitulo(`Fluxo: ${cfg?.titulo ?? chaveFluxo}`);

  if (cfg && cfg.ativo === false) {
    prog?.finalizar(true, `⏭️ Fluxo [${cfg.titulo}] desativado nas configurações.`);
    if (typeof document !== 'undefined') {
      mostrarToast(`🧭 Triagem [${cfg.titulo}] está desativado nas configurações.`, {
        tipo: 'info',
        duracaoMs: 3400,
      });
    }
    return {
      ok: true,
      executada: false,
      fluxo: chaveFluxo,
      acoes: [],
      triagem: res,
      desativado: true,
      resumo: `[Triagem] Fluxo ${cfg.titulo} desativado nas configurações`,
    };
  }

  const estagios: EstagioFluxoTriagem[] =
    cfg && Array.isArray(cfg.estagios)
      ? cfg.estagios.filter((e) => e && e.ativo !== false)
      : [{ tipo: 'tri_comentario', ativo: true }];

  const LABEL_EST: Record<Exclude<TipoEstagioTriagem, 'pjeaction'>, string> = {
    tri_comentario: 'Gravar relatório da Triagem no GIGS',
    tri_marcar_aud: 'Marcar audiência (100% digital + pauta)',
    tri_citacao: 'Citação (Domicílio Eletrônico / Comentário GIGS)',
    tri_despacho_auto: 'Elaborar despacho automático',
    tri_mov_aud: 'Movimentar para Aguardando Audiência',
  };

  for (let i = 0; i < estagios.length; i++) {
    const est = estagios[i]!;
    const lbl =
      est.tipo === 'pjeaction'
        ? `Ação: ${est.acaoNome || '-'}`
        : (LABEL_EST[est.tipo] ?? est.tipo);
    reportar(`est_${i}`, lbl, 'pendente');
  }

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const passos: string[] = [];
  let dataAud = res.dataAudiencia;
  let citacaoInfo: DecisaoCitacaoTriagem | null = null;

  try {
    for (let i = 0; i < estagios.length; i++) {
      const est = estagios[i]!;
      const etId = `est_${i}`;
      const lbl =
        est.tipo === 'pjeaction'
          ? `Ação: ${est.acaoNome || '-'}`
          : (LABEL_EST[est.tipo] ?? est.tipo);
      reportar(etId, lbl, 'executando');

      if (est.tipo === 'tri_comentario') {
        if (!opts.pularComentario) {
          await criarComentarioGigs(
            {
              idProcesso,
              descricao: res.relatorio,
              visibilidade: 0,
            },
            client,
          );
          passos.push('comentario_gigs');
          reportar(etId, lbl, 'concluido', 'Relatório salvo');
          void atualizarDomParcial(['gigsComentarios'], idProcesso, client);
        } else {
          reportar(etId, lbl, 'ignorado', 'Comentário pulado');
        }
      } else if (est.tipo === 'tri_marcar_aud') {
        const audNova = await marcarAudienciaSeNecessario(idProcesso, client, opts.marcarAudiencia);
        const dataNova = extrairDataAudienciaItem(audNova);
        if (!audNova && !dataAud) {
          reportar(etId, lbl, 'erro', 'Falha ao marcar audiência');
          prog?.finalizar(false, '❌ Interrompido: falha ao marcar audiência.');
          return {
            ok: false,
            executada: passos.length > 0,
            fluxo: chaveFluxo,
            acoes: passos,
            triagem: res,
            citacao: citacaoInfo,
            erro: 'Falha ao marcar audiência',
            resumo: `[Triagem ${chaveFluxo}] Interrompida: falha ao marcar audiência`,
          };
        }
        dataAud = dataNova || dataAud;
        passos.push('marcar_audiencia');
        reportar(etId, lbl, 'concluido', dataAud ? `Data: ${dataAud.slice(0, 10)}` : 'OK');
      } else if (est.tipo === 'tri_citacao') {
        citacaoInfo = await calcularCitacaoComApi(
          idProcesso,
          res.passivos,
          res.classeSigla,
          dataAud,
          client,
        );
        if (!citacaoInfo.sucesso) {
          reportar(etId, lbl, 'erro', 'Polo passivo vazio');
          prog?.finalizar(false, '❌ Interrompido na citação: polo passivo vazio');
          return {
            ok: false,
            executada: passos.length > 0,
            fluxo: chaveFluxo,
            acoes: passos,
            triagem: res,
            citacao: citacaoInfo,
            erro: 'Polo passivo vazio',
            resumo: `[Triagem ${chaveFluxo}] Interrompida na citação: polo passivo vazio`,
          };
        }

        const acoesCit: string[] = [];
        if (citacaoInfo.executarPec) {
          const mapaSlotPecTri: Record<PecTriagemChave, SlotVinculoId> = {
            pec_ord: 'tri_pec_ord',
            pec_sum: 'tri_pec_sum',
            pec_ordv: 'tri_pec_ordv',
            pec_sumv: 'tri_pec_sumv',
          };
          const resSlotPec = resolverSlotModulo(mapaSlotPecTri[citacaoInfo.pecModelo]);
          if (resSlotPec.status === 'desativado') {
            acoesCit.push(`${citacaoInfo.pecModelo}(desativado)`);
          } else if (!resSlotPec.acao) {
            throw new Error(
              `Botão "${resSlotPec.slot.rotulo}" não vinculado no catálogo. Abra ⚙️ Config da Triagem para escolher seu botão.`,
            );
          } else {
            const p = (resSlotPec.acao.payload ?? {}) as Record<string, unknown>;
            // Na etapa `tri_citacao`, a PEC é SEMPRE exclusiva para reclamadas habilitadas no Domicílio Eletrônico
            // (mesmo no fluxo misto domicílio + correio), jamais enviando correio para quem está no domicílio.
            const comandosTriDomicilio =
              '[ativo:não;passivo:sim;terceiros:não;assinar:não;destinatarios:somente_domicilio;]';
            const rPec = await executarComunicacaoPec(
              {
                idProcesso,
                tipo: typeof p.tipo === 'string' && p.tipo.trim() ? p.tipo : 'Notificação Inicial',
                subtipo: typeof p.subtipo === 'string' && p.subtipo.trim() ? p.subtipo : 'Notificação',
                tipoPrazo: typeof p.tipo_prazo === 'string' && p.tipo_prazo.trim() ? p.tipo_prazo : 'Dias Úteis',
                prazo: p.prazo !== undefined ? String(p.prazo) : '5',
                descricao: typeof p.descricao === 'string' ? p.descricao : '',
                sigilo: (p.sigilo as string | boolean | undefined) ?? 'nao',
                modelo: typeof p.modelo === 'string' ? p.modelo : '',
                nomeBotao: resSlotPec.acao.nome,
                abrirConferencia: resSlotPec.acao.abrirConferencia,
                comandosEspeciais: comandosTriDomicilio,
              },
              client,
            );
            if (rPec.urlConferencia) {
              abrirUrlSegura(rPec.urlConferencia, true);
            }
            acoesCit.push(
              citacaoInfo.modoCitacao === 'misto_domicilio_correio'
                ? `${resSlotPec.acao.nome}(domicilio)`
                : resSlotPec.acao.nome,
            );
          }
        }

        if (citacaoInfo.comentarioGigs) {
          await criarComentarioGigs(
            {
              idProcesso,
              descricao: citacaoInfo.comentarioGigs,
              visibilidade: 0,
            },
            client,
          );
          acoesCit.push(`comentario:${citacaoInfo.comentarioGigs}`);
          void atualizarDomParcial(['gigsComentarios'], idProcesso, client);
        }

        passos.push(...acoesCit);
        reportar(etId, lbl, 'concluido', acoesCit.join(' → '));
      } else if (est.tipo === 'tri_despacho_auto') {
        const isSegTerSex = citacaoInfo
          ? citacaoInfo.isSegTerSex
          : ehDiaSegTerSex(diaSemanaTriagem(dataAud));
        if (chaveFluxo === 'bucket_c' && !isSegTerSex) {
          reportar(etId, lbl, 'ignorado', 'Qua/qui sem despacho');
          continue;
        }
        const chaveAto: DespachoTriagemChave =
          chaveFluxo === 'bucket_b'
            ? isSegTerSex
              ? 'ato_v100'
              : 'ato_100'
            : chaveFluxo === 'bucket_c'
              ? 'ato_vpp'
              : res.juizo100
                ? isSegTerSex
                  ? 'ato_v100'
                  : 'ato_100'
                : isSegTerSex
                  ? 'ato_vpp'
                  : 'ato_unap';

        const mapaSlotDespTri: Record<DespachoTriagemChave, SlotVinculoId> = {
          ato_100: 'tri_desp_100',
          ato_v100: 'tri_desp_v100',
          ato_vpp: 'tri_desp_vpp',
          ato_unap: 'tri_desp_unap',
        };
        const resSlotDesp = resolverSlotModulo(mapaSlotDespTri[chaveAto]);
        if (resSlotDesp.status === 'desativado') {
          reportar(etId, lbl, 'ignorado', 'Desativado nas configurações');
          continue;
        }
        if (!resSlotDesp.acao) {
          throw new Error(
            `Botão "${resSlotDesp.slot.rotulo}" não vinculado no catálogo. Abra ⚙️ Config da Triagem para escolher seu botão.`,
          );
        }
        const pDesp = (resSlotDesp.acao.payload ?? {}) as Record<string, unknown>;
        const rDesp = await executarDespacho(
          {
            idProcesso,
            tipo: typeof pDesp.tipo === 'string' && pDesp.tipo.trim() ? pDesp.tipo : 'Despacho',
            descricao: typeof pDesp.descricao === 'string' ? pDesp.descricao : resSlotDesp.acao.nome,
            sigilo: (pDesp.sigilo as string | boolean | undefined) ?? 'nao',
            modelo: typeof pDesp.modelo === 'string' ? pDesp.modelo : '',
            assinar: (pDesp.assinar as string | boolean | undefined) ?? 'nao',
            abrirConferencia: resSlotDesp.acao.abrirConferencia,
            comandosEspeciais:
              typeof pDesp.comandosEspeciais === 'string' ? pDesp.comandosEspeciais : undefined,
          },
          client,
        );
        if (rDesp.urlConferencia) {
          abrirUrlSegura(rDesp.urlConferencia, true);
        }
        passos.push(resSlotDesp.acao.nome);
        reportar(etId, lbl, 'concluido', resSlotDesp.acao.nome);
      } else if (est.tipo === 'tri_mov_aud') {
        const isSegTerSexMov = citacaoInfo
          ? citacaoInfo.isSegTerSex
          : ehDiaSegTerSex(diaSemanaTriagem(dataAud));
        if (chaveFluxo === 'bucket_c' && isSegTerSexMov) {
          reportar(etId, lbl, 'ignorado', 'Mantido concluso (ato_vpp)');
          continue;
        }
        const deveMov = !citacaoInfo || citacaoInfo.modoCitacao === 'todos_domicilio';
        if (deveMov) {
          const resSlotMov = resolverSlotModulo('tri_mov_aud');
          if (resSlotMov.status === 'desativado') {
            reportar(etId, lbl, 'ignorado', 'Desativado nas configurações');
            continue;
          }
          if (!resSlotMov.acao) {
            throw new Error(
              `Botão "${resSlotMov.slot.rotulo}" não vinculado no catálogo. Abra ⚙️ Config da Triagem para escolher seu botão.`,
            );
          }
          const pMov = (resSlotMov.acao.payload ?? {}) as Record<string, unknown>;
          const destinoMov = String(
            pMov.destino ?? pMov.nomeTransicao ?? pMov.movimento ?? pMov.tarefa ?? CFG_MOV_AUD_TRIAGEM.destino,
          ).trim();
          const tarefaAtual = await obterTarefaMaisRecente(idProcesso, client);
          if (!tarefaAtual) {
            throw new Error(`Tarefa atual não encontrada para movimentar para ${destinoMov}`);
          }
          await transitarTarefa(idProcesso, tarefaAtual.idTarefa, destinoMov, client);
          passos.push(resSlotMov.acao.nome);
          reportar(etId, lbl, 'concluido', `${resSlotMov.acao.nome} (${destinoMov})`);
        } else {
          reportar(etId, lbl, 'ignorado', 'Aguardando citação correio');
        }
      } else if (est.tipo === 'pjeaction' && est.acaoNome) {
        await executarAcao({ origem: 'actions', nome: est.acaoNome }, { idProcesso });
        passos.push(est.acaoNome);
        reportar(etId, lbl, 'concluido', est.acaoNome);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    prog?.finalizar(false, `❌ Erro na Triagem: ${msg}`);
    throw err;
  }

  const tituloFl = cfg?.titulo ?? chaveFluxo;
  const passosTxt = passos.join(' → ');
  const resumoFinal = `🧭 Triagem [${tituloFl}] ${res.fluxoExplicito}${passosTxt ? ` | Etapas: ${passosTxt}` : ''}`;
  if (passos.length > 0) {
    void atualizarDomParcial(['gigsComentarios', 'timeline', 'tarefa'], idProcesso, client);
  }
  prog?.finalizar(true, `✅ Triagem concluída (${passos.length} etapa(s)).`);
  if (typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: 'sucesso', duracaoMs: 5600 });
  }

  return {
    ok: true,
    executada: passos.length > 0,
    fluxo: chaveFluxo,
    acoes: passos,
    triagem: res,
    citacao: citacaoInfo,
    resumo: resumoFinal,
  };
}

function listarAcoesCatalogoTriagem(): Array<{ grupo: string; itens: Array<{ nome: string; label: string }> }> {
  const grupos = carregarCatalogoUsuario();
  const out: Array<{ grupo: string; itens: Array<{ nome: string; label: string }> }> = [];
  for (const g of grupos) {
    const itens = g.itens
      .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
      .map((it) => ({
        nome: it.nome,
        label: `${it.nome} [${it.categoria}]`,
      }));
    if (itens.length) {
      out.push({ grupo: `${g.icone} ${g.nome}`, itens });
    }
  }
  return out;
}

/**
 * Modal de configuração discriminada dos fluxos da Triagem (paridade com `triagem_rotina.js`).
 */
export function abrirModalConfigTriagem(opts: AbrirModalConfigTriagemOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_CONFIG_TRIAGEM_ID) ??
    document.getElementById(MODAL_CONFIG_TRIAGEM_ID);
  if (existente) existente.remove();

  let fluxosState = carregarCfgTriagem();
  const catalogoActions = listarAcoesCatalogoTriagem();

  const overlay = document.createElement('div');
  overlay.id = MODAL_CONFIG_TRIAGEM_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.58);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:720px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const tit = document.createElement('div');
  tit.textContent = '🧭 Rotina Triagem — Fluxos e Ações Configuráveis';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:9px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
  const infoTop = document.createElement('div');
  infoTop.textContent =
    'Etapa 1 (Leitura da Petição Inicial + Geração do Relatório) é sempre automática. Configure abaixo os estágios de cada fluxo.';
  infoTop.style.cssText = 'font:11px system-ui;color:#475569;flex:1;';
  const btnCopiar = document.createElement('button');
  btnCopiar.type = 'button';
  btnCopiar.textContent = '📋 Copiar último relatório';
  btnCopiar.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#0f172a;font:600 11px system-ui;cursor:pointer;';
  btnCopiar.onclick = () => copiarRelatorioTriagem();
  const btnReset = document.createElement('button');
  btnReset.type = 'button';
  btnReset.textContent = '↺ Restaurar padrão';
  btnReset.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
  barra.append(infoTop, btnCopiar, btnReset);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;flex:1;';

  function persistir(): void {
    salvarCfgTriagem(fluxosState);
    opts.onChanged?.(fluxosState);
  }

  function renderFluxos(): void {
    listaEl.replaceChildren();

    const detVinculos = document.createElement('details');
    detVinculos.open = true;
    detVinculos.style.cssText = 'border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;padding:8px 10px;';
    const sumVinculos = document.createElement('summary');
    sumVinculos.textContent = '🔗 Botões do seu catálogo usados nas etapas automáticas (Despacho, PEC e Movimento)';
    sumVinculos.style.cssText = 'cursor:pointer;font:700 12px system-ui;color:#0f172a;margin-bottom:6px;';
    detVinculos.append(
      sumVinculos,
      criarSecaoVinculosModulo({
        moduloId: 'robo_triagem',
        titulo: 'Escolha os botões da Triagem',
        descricao:
          'Variantes de seg/ter/sex são opcionais e herdam automaticamente o botão principal se deixadas em Automático.',
      }),
    );
    listaEl.appendChild(detVinculos);

    // Textos editáveis dos comentários GIGS extras da citação (todos domicílio / misto / todos correio)
    const detCitTxt = document.createElement('details');
    detCitTxt.style.cssText = 'border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;padding:8px 10px;';
    const sumCitTxt = document.createElement('summary');
    sumCitTxt.textContent = '💬 Comentários GIGS da Citação (Domicílio / Misto / Correio)';
    sumCitTxt.style.cssText = 'cursor:pointer;font:700 12px system-ui;color:#0f172a;';
    const citCfgAtual = carregarCfgCitacaoTriagem();
    const gridCit = document.createElement('div');
    gridCit.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-top:8px;';
    const mkInpCit = (rotulo: string, chave: keyof ConfigCitacaoTriagemUsuario, placeholder: string) => {
      const wrap = document.createElement('label');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:3px;font:600 11px system-ui;color:#334155;';
      const sp = document.createElement('span');
      sp.textContent = rotulo;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = citCfgAtual[chave];
      inp.placeholder = placeholder;
      inp.style.cssText = 'padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font:12px system-ui;background:#fff;';
      inp.addEventListener('change', () => {
        citCfgAtual[chave] = inp.value;
        salvarCfgCitacaoTriagem(citCfgAtual);
      });
      wrap.append(sp, inp);
      return wrap;
    };
    gridCit.append(
      mkInpCit('Todos Domicílio', 'todosDomicilio', 'Padrão: assinar'),
      mkInpCit('Misto (Domicílio + Correio)', 'mistoDomicilioCorreio', 'Ex.: Responsável - citação'),
      mkInpCit('Todos Correio', 'todosCorreio', 'Padrão: Citação'),
    );
    detCitTxt.append(sumCitTxt, gridCit);
    listaEl.appendChild(detCitTxt);

    for (const fl of fluxosState) {
      const card = document.createElement('div');
      card.style.cssText = `border:1px solid #cbd5e1;border-left:5px solid ${fl.cor || '#1d4ed8'};border-radius:8px;background:#fff;padding:9px 11px;display:flex;flex-direction:column;gap:7px;`;

      const top = document.createElement('div');
      top.style.cssText = 'display:flex;align-items:center;gap:7px;flex-wrap:wrap;';

      const cbFl = document.createElement('input');
      cbFl.type = 'checkbox';
      cbFl.checked = fl.ativo !== false;
      cbFl.title = 'Ativar/desativar execução automática deste fluxo';
      cbFl.style.cssText = 'cursor:pointer;';
      cbFl.onchange = () => {
        fl.ativo = cbFl.checked;
        persistir();
      };

      const nmFl = document.createElement('div');
      nmFl.textContent = fl.titulo;
      nmFl.style.cssText = 'font:700 12.5px system-ui;color:#0f172a;';

      const badgeDif = document.createElement('span');
      badgeDif.textContent = fl.diferencial;
      badgeDif.style.cssText = `font:600 10.5px system-ui;padding:2px 7px;border-radius:999px;background:#f1f5f9;color:${fl.cor || '#334155'};border:1px solid #e2e8f0;`;

      const btnAdd = document.createElement('button');
      btnAdd.type = 'button';
      btnAdd.textContent = '➕ Ação';
      btnAdd.style.cssText =
        'margin-left:auto;padding:3px 8px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 10.5px system-ui;cursor:pointer;';
      btnAdd.onclick = () => {
        fl.estagios.push({ tipo: 'tri_comentario', ativo: true });
        persistir();
        renderFluxos();
      };

      top.append(cbFl, nmFl, badgeDif, btnAdd);

      const fixo = document.createElement('div');
      fixo.textContent = '🔒 1. Leitura da Petição Inicial + Geração do Relatório (sempre automático)';
      fixo.style.cssText =
        'font:600 11px system-ui;color:#1d4ed8;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:5px 8px;';

      const caixa = document.createElement('div');
      caixa.style.cssText =
        'display:flex;flex-direction:column;gap:5px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;';

      fl.estagios.forEach((est, eIdx) => {
        const rowE = document.createElement('div');
        rowE.style.cssText = 'display:flex;align-items:center;gap:6px;';

        const cbE = document.createElement('input');
        cbE.type = 'checkbox';
        cbE.checked = est.ativo !== false;
        cbE.style.cssText = 'cursor:pointer;';
        cbE.onchange = () => {
          est.ativo = cbE.checked;
          persistir();
        };

        const num = document.createElement('span');
        num.textContent = `${eIdx + 2}.`;
        num.style.cssText = 'font:700 11px system-ui;color:#64748b;min-width:16px;';

        const sel = document.createElement('select');
        sel.style.cssText = 'flex:1;padding:5px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

        const ogNat = document.createElement('optgroup');
        ogNat.label = '🧭 Etapas Nativas da Triagem';
        for (const nat of ETAPAS_NATIVAS_TRIAGEM) {
          const o = document.createElement('option');
          o.value = JSON.stringify({ tipo: nat.tipo });
          o.textContent = nat.label;
          if (est.tipo === nat.tipo) o.selected = true;
          ogNat.appendChild(o);
        }
        sel.appendChild(ogNat);

        for (const g of catalogoActions) {
          const og = document.createElement('optgroup');
          og.label = g.grupo;
          for (const it of g.itens) {
            const o = document.createElement('option');
            o.value = JSON.stringify({ tipo: 'pjeaction', acaoNome: it.nome });
            o.textContent = it.label;
            if (est.tipo === 'pjeaction' && est.acaoNome === it.nome) o.selected = true;
            og.appendChild(o);
          }
          sel.appendChild(og);
        }

        sel.onchange = () => {
          try {
            const parsed = JSON.parse(sel.value) as { tipo: TipoEstagioTriagem; acaoNome?: string };
            est.tipo = parsed.tipo;
            if (parsed.acaoNome) est.acaoNome = parsed.acaoNome;
            else delete est.acaoNome;
            persistir();
          } catch {
            // ignorado
          }
        };

        const btnRem = document.createElement('button');
        btnRem.type = 'button';
        btnRem.textContent = '✕';
        btnRem.title = 'Remover estágio';
        btnRem.style.cssText =
          'padding:3px 7px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;font:700 11px system-ui;cursor:pointer;';
        btnRem.onclick = () => {
          fl.estagios.splice(eIdx, 1);
          persistir();
          renderFluxos();
        };

        rowE.append(cbE, num, sel, btnRem);
        caixa.appendChild(rowE);
      });

      card.append(top, fixo, caixa);
      listaEl.appendChild(card);
    }
  }

  btnReset.onclick = () => {
    if (
      typeof globalThis.confirm === 'function' &&
      !globalThis.confirm('Restaurar todos os fluxos e estágios padrão da Triagem?')
    ) {
      return;
    }
    fluxosState = resetarCfgTriagem();
    renderFluxos();
    opts.onChanged?.(fluxosState);
    mostrarToast('↺ Fluxos padrão da Triagem restaurados.', { tipo: 'info', duracaoMs: 2800 });
  };

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') fechar();
  };
  document.addEventListener('keydown', onKey);
  btnX.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  renderFluxos();
  dlg.append(hdr, barra, listaEl);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
