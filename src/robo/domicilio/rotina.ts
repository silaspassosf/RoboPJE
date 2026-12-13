import { SlotVinculoId, resolverSlotModulo } from '@/core/config/vinculos-modulos';
import { PjeApiClient, extrairListaApi, pjeClientPadrao } from '@/core/http/pje-client';
import { criarComentarioGigs, criarPostit } from '@/pje-api/gigs';
import {
  DestinatarioSelecionadoPec,
  executarComunicacaoPec,
  listarDestinatariosProcesso,
} from '@/pje-api/pec';
import { obterFaseProcesso } from '@/pje-api/processo';
import {
  AlvoDom,
  CFG_DOM_PADRAO,
  ChavePecDom,
  DomConfig,
  DomConfigParcial,
  DocumentoDom,
  ExpedienteDom,
  FatosDom,
  FluxoDom,
  PartesEntradaDom,
  PassoDom,
  PostitDom,
  TimelineItemDom,
  acharLembreteDom,
  candidatosPorParte,
  classificarPassivo,
  decidirDomicilio,
  diaSemanaPython,
  mesclarCfgDom,
  montarAlvos,
  normDom,
  temAtaAudiencia,
} from './regras';

export const CHAVE_CFG_DOM = 'pjeactions_dom_cfg_v1';
export const CHAVE_PROG_DOM = 'pjeactions_dom_progresso_v1';

export interface ConfigPecAr {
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
}

export const CFG_PEC_AR: Record<ChavePecDom, ConfigPecAr> = {
  pec_arord: {
    acaoTipo: 'comunicacao',
    nm_botao: 'ord-AR',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'Ar-ord',
    salvar: 'nao',
  },
  pec_arsum: {
    acaoTipo: 'comunicacao',
    nm_botao: 'sum-AR',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'Ar-Sum',
    salvar: 'nao',
  },
  pec_arordv: {
    acaoTipo: 'comunicacao',
    nm_botao: 'ord-ARV',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'arvord',
    salvar: 'nao',
  },
  pec_arsumv: {
    acaoTipo: 'comunicacao',
    nm_botao: 'sum-ARV',
    tipo: 'Notificação Inicial',
    subtipo: 'Notificação',
    tipo_prazo: 'Dias Úteis',
    prazo: '5',
    descricao: '',
    sigilo: 'nao',
    modelo: 'arvsum',
    salvar: 'nao',
  },
};

export interface EtiquetaProcessoDom {
  id?: number;
  idEtiqueta?: number;
  nome?: string;
  nomeTag?: string;
  etiqueta?: {
    id?: number;
    nome?: string;
    nomeTag?: string;
  };
}

export interface ProcessoLoteDom {
  id: number;
  numeroProcesso?: string;
  numero?: string;
  [k: string]: unknown;
}

export interface FatosDomColetados extends FatosDom {
  idProcesso: number;
  alvos: AlvoDom[];
  pjdp: string[];
  comAdvogado: string[];
  temAta: boolean;
  lembreteExiste: boolean;
  tipoProcesso: string;
  diaSemana: number | null;
  dataAudiencia: string | null;
  idOrgaoJulgador?: number;
}

export interface AcaoExecutadaDom {
  tipo: PassoDom['tipo'];
  ok?: boolean;
  erro?: string;
  removidas?: string[];
  falhas?: string[];
  texto?: string;
  titulo?: string;
  chave?: ChavePecDom;
  dia?: string;
  configPec?: ConfigPecAr;
  delegada?: boolean;
}

export interface ResultadoExecucaoDom {
  ok: boolean;
  executada: boolean;
  simulado: boolean;
  idProcesso: number;
  fluxo?: FluxoDom;
  motivo: string;
  plano?: PassoDom[];
  fatos?: FatosDomColetados;
  acoes: AcaoExecutadaDom[];
  erro?: string;
  resumo: string;
}

export type ExecutorPecDom = (params: {
  idProcesso: number;
  chave: ChavePecDom;
  config: ConfigPecAr;
  fatos: FatosDomColetados;
  cfg: DomConfig;
  client: PjeApiClient;
  comandosEspeciais?: string;
  destinatariosPreSelecionados?: DestinatarioSelecionadoPec[];
}) => Promise<unknown>;

export interface ExecutarDomicilioOptions {
  simular?: boolean;
  exigirChip?: boolean;
  cfg?: DomConfigParcial;
  executarPec?: ExecutorPecDom;
}

export interface ItemLoteDom {
  id: number;
  numero: string;
  fluxo?: FluxoDom;
  ok: boolean;
  resumo: string;
}

export interface ResultadoLoteDom {
  ok: boolean;
  total: number;
  processados: number;
  erros: number;
  ignorados: number;
  itens: ItemLoteDom[];
  resumo: string;
  cancelado?: boolean;
}

export interface ProgressoDiarioDom {
  data: string;
  pendentes: Array<{ id: string; numero: string }>;
  ok: string[];
  erro: string[];
}

export interface ExecutarLoteDomOptions {
  simular?: boolean;
  limite?: number;
  atrasoMs?: number;
  cfg?: DomConfigParcial;
  idsJaProcessados?: Iterable<number | string>;
  /** Reutiliza o cache diário (`pjeactions_dom_progresso_v1`) para pular processos já processados no dia. Default: `true`. */
  reusarCache?: boolean;
  /** Ignora o cache diário existente nesta execução (equivale a `reusarCache: false`). */
  ignorarCache?: boolean;
  /** Limpa o cache diário antes de iniciar o lote. */
  limparCacheAntes?: boolean;
  /** Quando `true`, solicita confirmação ao usuário antes de processar o lote. */
  confirmar?: boolean;
  executarPec?: ExecutorPecDom;
  onProgresso?: (info: { i: number; total: number; processo: { id: number; numero: string } }) => void;
}

export function carregarCfgDom(): DomConfig {
  let extra: DomConfigParcial | null = null;
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_CFG_DOM);
    extra = raw ? (JSON.parse(raw) as DomConfigParcial) : null;
  } catch {
    extra = null;
  }
  return mesclarCfgDom(CFG_DOM_PADRAO, extra);
}

export function salvarCfgDom(cfg: DomConfigParcial): DomConfig {
  const mesclada = mesclarCfgDom(CFG_DOM_PADRAO, cfg);
  try {
    globalThis.localStorage?.setItem(CHAVE_CFG_DOM, JSON.stringify(mesclada));
  } catch {
    // silencioso em ambientes sem storage
  }
  return mesclada;
}

export function resetarCfgDom(): DomConfig {
  try {
    globalThis.localStorage?.removeItem(CHAVE_CFG_DOM);
  } catch {
    // silencioso
  }
  return carregarCfgDom();
}

function dataHojeIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function lerProgressoDomHoje(): ProgressoDiarioDom | null {
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_PROG_DOM);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<ProgressoDiarioDom> | null;
    if (p && p.data === dataHojeIso() && Array.isArray(p.pendentes)) {
      return {
        data: p.data,
        pendentes: p.pendentes,
        ok: Array.isArray(p.ok) ? p.ok.map(String) : [],
        erro: Array.isArray(p.erro) ? p.erro.map(String) : [],
      };
    }
  } catch {
    // silencioso
  }
  return null;
}

function gravarProgressoDom(prog: ProgressoDiarioDom): void {
  try {
    globalThis.localStorage?.setItem(CHAVE_PROG_DOM, JSON.stringify(prog));
  } catch {
    // silencioso
  }
}

export function limparProgressoDom(): void {
  try {
    globalThis.localStorage?.removeItem(CHAVE_PROG_DOM);
  } catch {
    // silencioso
  }
}

const MAPA_CHAVE_PEC_DOM_SLOT: Record<ChavePecDom, SlotVinculoId> = {
  pec_arord: 'dom_pec_arord',
  pec_arsum: 'dom_pec_arsum',
  pec_arordv: 'dom_pec_arordv',
  pec_arsumv: 'dom_pec_arsumv',
};

/**
 * Executor PEC AR padrão conectado à API real (`executarComunicacaoPec`),
 * sempre usando o botão do catálogo escolhido pelo usuário em `⚙️ Config` do DOM.
 */
export function criarExecutorPecDomPadrao(): ExecutorPecDom {
  return async ({ idProcesso, chave, client, comandosEspeciais, destinatariosPreSelecionados }) => {
    const slotId = MAPA_CHAVE_PEC_DOM_SLOT[chave];
    const resolucao = resolverSlotModulo(slotId);

    if (resolucao.status === 'desativado') {
      return { ok: true, pulado: true, motivo: `Slot "${resolucao.slot.rotulo}" desativado nas configurações.` };
    }

    if (!resolucao.acao) {
      throw new Error(
        `Ação "${resolucao.slot.rotulo}" não vinculada a nenhum botão do seu catálogo. Abra ⚙️ Config de Domicílio Eletrônico para escolher qual botão usar.`,
      );
    }

    const p = (resolucao.acao.payload ?? {}) as Record<string, unknown>;
    const comandosBotao =
      typeof p.comandosEspeciais === 'string' && p.comandosEspeciais.trim()
        ? p.comandosEspeciais.trim()
        : '';

    return executarComunicacaoPec(
      {
        idProcesso,
        tipo: typeof p.tipo === 'string' && p.tipo.trim() ? p.tipo : 'Notificação Inicial',
        subtipo: typeof p.subtipo === 'string' && p.subtipo.trim() ? p.subtipo : 'Notificação',
        tipoPrazo: typeof p.tipo_prazo === 'string' && p.tipo_prazo.trim() ? p.tipo_prazo : 'Dias Úteis',
        prazo: p.prazo !== undefined ? String(p.prazo) : '5',
        descricao: typeof p.descricao === 'string' ? p.descricao : '',
        sigilo: (p.sigilo as string | boolean | undefined) ?? 'nao',
        modelo: typeof p.modelo === 'string' ? p.modelo : '',
        nomeBotao: resolucao.acao.nome,
        comandosEspeciais: comandosEspeciais || comandosBotao,
        destinatariosPreSelecionados,
      },
      client,
    );
  };
}

function extrairListaDom<T>(data: unknown): T[] {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as { resultado?: unknown; content?: unknown; itens?: unknown };
    if (!Array.isArray(obj.resultado) && !Array.isArray(obj.content) && Array.isArray(obj.itens)) {
      return obj.itens as T[];
    }
  }
  return extrairListaApi<T>(data);
}

function obterNomeEtiqueta(e: EtiquetaProcessoDom): string {
  return String(e.nome ?? e.nomeTag ?? e.etiqueta?.nome ?? e.etiqueta?.nomeTag ?? '').trim();
}

function obterIdEtiqueta(e: EtiquetaProcessoDom): number | null {
  const id = Number(e.id ?? e.idEtiqueta ?? e.etiqueta?.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function listarTimelineProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TimelineItemDom[]> {
  const res = await client.request<TimelineItemDom[]>(`/pje-comum-api/api/processos/id/${idProcesso}/timeline`, {
    params: {
      buscarDocumentos: 'true',
      buscarMovimentos: 'false',
      somenteDocumentosAssinados: 'false',
    },
  });
  return extrairListaDom<TimelineItemDom>(res.data);
}

export async function listarEtiquetasProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<EtiquetaProcessoDom[]> {
  const res = await client.request<EtiquetaProcessoDom[]>(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`);
  return extrairListaDom<EtiquetaProcessoDom>(res.data);
}

export async function removerEtiquetasPorNome(
  idProcesso: number,
  nomesAlvo: readonly string[],
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ removidas: string[]; falhas: string[]; total: number }> {
  const alvos = new Set(nomesAlvo.map(normDom));
  const lista = await listarEtiquetasProcesso(idProcesso, client);
  const removidas: string[] = [];
  const falhas: string[] = [];

  for (const e of lista) {
    const nome = obterNomeEtiqueta(e);
    const idEt = obterIdEtiqueta(e);
    if (!idEt || !alvos.has(normDom(nome))) continue;
    try {
      await client.request(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas/${idEt}`, {
        method: 'DELETE',
      });
      removidas.push(nome);
    } catch {
      falhas.push(nome);
    }
  }

  return { removidas, falhas, total: lista.length };
}

export async function listarPostits(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PostitDom[]> {
  const res = await client.request<PostitDom[]>(`/pje-comum-api/api/processos/id/${idProcesso}/postits/`);
  return extrairListaDom<PostitDom>(res.data);
}

export async function listarExpedientesProcesso(
  idProcesso: number,
  tamanhoPagina = 100,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExpedienteDom[]> {
  const todos: ExpedienteDom[] = [];
  for (let pagina = 1; pagina <= 50; pagina++) {
    let lista: ExpedienteDom[] = [];
    try {
      const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/expedientes`, {
        params: { pagina, tamanhoPagina, instancia: 1 },
      });
      lista = extrairListaDom<ExpedienteDom>(res.data);
    } catch {
      break;
    }
    todos.push(...lista);
    if (lista.length < tamanhoPagina) break;
  }
  return todos;
}

export async function listarPartesProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesEntradaDom> {
  const res = await client.request<PartesEntradaDom>(`/pje-comum-api/api/processos/id/${idProcesso}/partes`);
  return res.data ?? {};
}

export async function documentoPorId(
  idProcesso: number,
  idDocumento: number | string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<DocumentoDom | null> {
  if (!idDocumento) return null;
  try {
    const res = await client.request<DocumentoDom>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDocumento}`,
      {
        params: {
          incluirAssinatura: 'false',
          incluirAnexos: 'false',
          incluirMovimentos: 'false',
          incluirApreciacao: 'false',
        },
      },
    );
    return res.data ?? null;
  } catch {
    return null;
  }
}

export async function proximaAudienciaIso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string | null> {
  try {
    const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/audiencias`);
    const lista = extrairListaDom<{
      status?: string;
      statusDescricao?: string;
      situacao?: string;
      dataInicio?: string;
      dataHoraInicio?: string;
    }>(res.data);
    for (const a of lista) {
      if (!a || typeof a !== 'object') continue;
      const st = normDom(a.status ?? a.statusDescricao ?? a.situacao);
      if (st.includes('cancel')) continue;
      const data = a.dataInicio ?? a.dataHoraInicio;
      if (data) return String(data);
    }
  } catch {
    // silenciado: ausência de audiência é tratada como null
  }
  return null;
}

/**
 * Busca processos da fase Conhecimento que carregam algum dos chips informados (ex.: 274, 275, 302).
 */
export async function buscarProcessosConhecimentoComChips(
  idsChip: readonly number[] = CFG_DOM_PADRAO.chipsLote,
  opts: { tamanhoPagina?: number; maxPaginas?: number } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ProcessoLoteDom[]> {
  const tamanhoPagina = opts.tamanhoPagina ?? 100;
  const maxPaginas = opts.maxPaginas ?? 200;
  const alvo = new Set(idsChip.map(Number));
  const todos: ProcessoLoteDom[] = [];

  for (let pagina = 1; pagina <= maxPaginas; pagina++) {
    const res = await client.request<unknown>('/pje-comum-api/api/agrupamentotarefas/processos/todos', {
      method: 'PATCH',
      body: {
        pagina,
        tamanhoPagina,
        subCaixa: null,
        tipoAtividade: null,
        processos: null,
        nomeConclusoMagistrado: null,
        usuarioResponsavel: null,
        faseProcessualString: ['Conhecimento'],
        numeroProcesso: null,
      },
    });
    const lista = extrairListaDom<ProcessoLoteDom>(res.data);
    todos.push(...lista);
    if (lista.length < tamanhoPagina) break;
  }

  const mapaEtiquetas = new Map<number, number[]>();
  for (let i = 0; i < todos.length; i += 100) {
    const ids = todos
      .slice(i, i + 100)
      .map((p) => Number(p.id))
      .filter((id) => Number.isFinite(id) && id > 0);
    if (!ids.length) continue;
    try {
      const res = await client.request<unknown>('/pje-etiquetas-api/api/etiquetas/etiquetasprocessos', {
        method: 'POST',
        body: { idsProcesso: ids },
      });
      const itens = extrairListaDom<{ idProcesso?: number; etiquetas?: Array<{ id?: number }> }>(res.data);
      for (const it of itens) {
        if (it && it.idProcesso !== undefined && it.idProcesso !== null) {
          mapaEtiquetas.set(
            Number(it.idProcesso),
            (it.etiquetas ?? []).map((e) => Number(e.id)).filter((id) => Number.isFinite(id) && id > 0),
          );
        }
      }
    } catch {
      // lote de etiquetas indisponível; segue com os demais lotes
    }
  }

  return todos.filter((p) => (mapaEtiquetas.get(Number(p.id)) ?? []).some((id) => alvo.has(id)));
}

interface ProcessoApiBasico {
  classeJudicial?: { sigla?: string; descricao?: string };
  siglaClasse?: string;
  orgaoJulgador?: { id?: number };
  idOrgaoJulgador?: number;
  faseProcessual?: string;
  descricaoFase?: string;
}

export async function coletarFatosDomicilio(
  idProcesso: number,
  cfg?: DomConfigParcial,
  client: PjeApiClient = pjeClientPadrao,
): Promise<FatosDomColetados> {
  const cfgEfetiva = mesclarCfgDom(CFG_DOM_PADRAO, cfg);

  const [timeline, expedientes, partes, procRes, dataAud, postits] = await Promise.all([
    listarTimelineProcesso(idProcesso, client).catch(() => [] as TimelineItemDom[]),
    listarExpedientesProcesso(idProcesso, 100, client).catch(() => [] as ExpedienteDom[]),
    listarPartesProcesso(idProcesso, client).catch(() => ({}) as PartesEntradaDom),
    client
      .request<ProcessoApiBasico>(`/pje-comum-api/api/processos/id/${idProcesso}`)
      .catch(() => ({ data: {} as ProcessoApiBasico })),
    proximaAudienciaIso(idProcesso, client).catch(() => null),
    listarPostits(idProcesso, client).catch(() => [] as PostitDom[]),
  ]);

  const proc = procRes?.data ?? {};
  const tipoProcesso = String(
    proc.classeJudicial?.sigla ?? proc.classeJudicial?.descricao ?? proc.siglaClasse ?? 'ATOrd',
  );
  const idOrgaoJulgador = proc.orgaoJulgador?.id ?? proc.idOrgaoJulgador;

  const temAta = temAtaAudiencia(timeline);
  const { pjdp, comAdvogado } = classificarPassivo(partes);
  const porParte = candidatosPorParte(expedientes, { pjdp, comAdvogado });

  const docs = new Map<number | string, DocumentoDom | null>();
  const idsDoc = new Set<number | string>();
  for (const lista of porParte.values()) {
    for (const e of lista) {
      if (e.idDocumento !== undefined && e.idDocumento !== null) {
        idsDoc.add(e.idDocumento);
      }
    }
  }

  await Promise.all(
    [...idsDoc].map(async (idDoc) => {
      docs.set(idDoc, await documentoPorId(idProcesso, idDoc, client));
    }),
  );

  const alvos = montarAlvos(porParte, docs);

  return {
    idProcesso,
    temAta,
    alvos,
    pjdp,
    comAdvogado,
    lembreteExiste: Boolean(acharLembreteDom(postits, cfgEfetiva)),
    tipoProcesso,
    diaSemana: diaSemanaPython(dataAud),
    dataAudiencia: dataAud,
    idOrgaoJulgador: idOrgaoJulgador ? Number(idOrgaoJulgador) : undefined,
  };
}

async function executarPassoDom(
  idProcesso: number,
  passo: PassoDom,
  fatos: FatosDomColetados,
  cfg: DomConfig,
  client: PjeApiClient,
  executarPec?: ExecutorPecDom,
): Promise<AcaoExecutadaDom> {
  if (passo.tipo === 'chips') {
    const r = await removerEtiquetasPorNome(idProcesso, passo.nomes, client);
    return { tipo: 'chips', ok: true, removidas: r.removidas, falhas: r.falhas };
  }

  if (passo.tipo === 'comentario') {
    await criarComentarioGigs(
      {
        idProcesso,
        descricao: passo.texto,
        visibilidade: 0,
        idOrgaoJulgador: fatos.idOrgaoJulgador,
      },
      client,
    );
    return { tipo: 'comentario', ok: true, texto: passo.texto };
  }

  if (passo.tipo === 'lembrete') {
    await criarPostit(
      {
        idProcesso,
        titulo: passo.titulo,
        texto: passo.texto,
        idOrgaoJulgador: fatos.idOrgaoJulgador,
      },
      client,
    );
    return { tipo: 'lembrete', ok: true, titulo: passo.titulo, texto: passo.texto };
  }

  const configPec = CFG_PEC_AR[passo.chave];
  if (!configPec) {
    throw new Error(`PEC AR desconhecida: ${passo.chave}`);
  }
  if (!executarPec) {
    throw new Error('Executor PEC nao configurado');
  }

  let comandosEspeciais: string | undefined;
  let destinatariosPreSelecionados: DestinatarioSelecionadoPec[] | undefined;

  if (cfg.pecDestinatarios === 'alvos') {
    const nomes = new Set((fatos.alvos ?? []).map((a) => normDom(a.empresa)));
    const dests = await listarDestinatariosProcesso(idProcesso, ['P'], client);
    const sel = dests.filter((d) => nomes.has(normDom(d.nome ?? d.nomeParte)));
    if (!sel.length) {
      throw new Error('Nenhum destinatário do polo passivo casa com as partes-alvo DOM');
    }
    destinatariosPreSelecionados = sel.map((dest) => ({ dest, qtd: 1, meio: 'C' }));
  } else {
    comandosEspeciais = '[ativo:não;passivo:sim;terceiros:não;assinar:não;]';
  }

  await executarPec({
    idProcesso,
    chave: passo.chave,
    config: configPec,
    fatos,
    cfg,
    client,
    comandosEspeciais,
    destinatariosPreSelecionados,
  });
  return { tipo: 'pec', ok: true, chave: passo.chave, dia: passo.diaDesc, configPec, delegada: true };
}

export async function executarDomicilio(
  idProcesso: number,
  opts: ExecutarDomicilioOptions = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoExecucaoDom> {
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    return {
      ok: false,
      executada: false,
      simulado: Boolean(opts.simular),
      idProcesso,
      motivo: 'Processo não detectado',
      erro: 'Processo não detectado',
      acoes: [],
      resumo: '[DOM erro] Processo não detectado',
    };
  }

  const cfg = mesclarCfgDom(carregarCfgDom(), opts.cfg);

  if (opts.exigirChip) {
    const ets = await listarEtiquetasProcesso(idProcesso, client).catch(() => [] as EtiquetaProcessoDom[]);
    const idsAlvo = new Set(cfg.chipsLote.map(Number));
    const temChip = ets.some((e) => {
      const idEt = obterIdEtiqueta(e);
      return idEt !== null && idsAlvo.has(idEt);
    });
    if (!temChip) {
      return {
        ok: true,
        executada: false,
        simulado: Boolean(opts.simular),
        idProcesso,
        motivo: 'sem_chip_dom',
        acoes: [],
        resumo: '[DOM ignorado] Processo sem chip DOM configurado',
      };
    }

    const fase = await obterFaseProcesso(idProcesso, client).catch(() => 'todas' as const);
    if (fase !== 'conhecimento' && fase !== 'todas') {
      return {
        ok: true,
        executada: false,
        simulado: Boolean(opts.simular),
        idProcesso,
        motivo: `fase_${fase}`,
        acoes: [],
        resumo: `[DOM ignorado] Fase "${fase}" diferente de Conhecimento`,
      };
    }
  }

  const fatos = await coletarFatosDomicilio(idProcesso, cfg, client);
  const plano = decidirDomicilio(fatos, cfg);

  const resultado: ResultadoExecucaoDom = {
    ok: true,
    executada: false,
    simulado: Boolean(opts.simular),
    idProcesso,
    fluxo: plano.fluxo,
    motivo: plano.motivo,
    plano: plano.passos,
    fatos,
    acoes: [],
    resumo: '',
  };

  if (opts.simular || !plano.passos.length) {
    resultado.resumo = `[DOM ${plano.fluxo}] ${plano.motivo}${opts.simular ? ' (simulação)' : ''}`;
    return resultado;
  }

  for (const passo of plano.passos) {
    try {
      const acao = await executarPassoDom(idProcesso, passo, fatos, cfg, client, opts.executarPec);
      resultado.acoes.push(acao);
      if (acao.ok === false || acao.erro) {
        resultado.ok = false;
        resultado.erro = acao.erro ?? `${passo.tipo}: falha na execução`;
        break;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      resultado.ok = false;
      resultado.erro = `${passo.tipo}: ${msg}`;
      resultado.acoes.push({ tipo: passo.tipo, ok: false, erro: msg });
      break;
    }
  }

  resultado.executada = resultado.acoes.some((a) => !a.erro && a.ok !== false);
  resultado.resumo = `[DOM ${plano.fluxo}] ${plano.motivo} -> ${resultado.acoes
    .map((a) => `${a.tipo}${a.erro || a.ok === false ? '✗' : '✓'}`)
    .join(' -> ')}`;
  return resultado;
}

const esperar = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function executarLoteDomicilio(
  opts: ExecutarLoteDomOptions = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoLoteDom> {
  const cfg = mesclarCfgDom(carregarCfgDom(), opts.cfg);

  if (opts.limparCacheAntes) {
    limparProgressoDom();
  }

  const reusarCache = opts.ignorarCache ? false : (opts.reusarCache ?? true);
  let prog = reusarCache ? lerProgressoDomHoje() : null;

  if (!prog) {
    const lista = await buscarProcessosConhecimentoComChips(cfg.chipsLote, {}, client);
    prog = {
      data: dataHojeIso(),
      pendentes: lista
        .map((p) => ({
          id: String(Number(p.id)),
          numero: String(p.numeroProcesso ?? p.numero ?? p.id),
        }))
        .filter((p) => Number.isFinite(Number(p.id)) && Number(p.id) > 0),
      ok: [],
      erro: [],
    };
    if (!opts.simular) {
      gravarProgressoDom(prog);
    }
  }

  const feitos = new Set<string>([
    ...Array.from(opts.idsJaProcessados ?? []).map(String),
    ...prog.ok.map(String),
    ...prog.erro.map(String),
  ]);

  let fila = prog.pendentes
    .map((p) => ({
      id: Number(p.id),
      numero: p.numero,
    }))
    .filter((p) => Number.isFinite(p.id) && p.id > 0 && !feitos.has(String(p.id)) && !feitos.has(p.numero));

  if (opts.limite && opts.limite > 0) {
    fila = fila.slice(0, opts.limite);
  }

  if (
    opts.confirmar &&
    fila.length > 0 &&
    typeof globalThis.confirm === 'function' &&
    !globalThis.confirm(
      `Executar rotina Domicílio Eletrônico em ${fila.length} processo(s)${opts.simular ? ' (simulação)' : ''}?`,
    )
  ) {
    return {
      ok: true,
      cancelado: true,
      total: fila.length,
      processados: 0,
      erros: 0,
      ignorados: fila.length,
      itens: [],
      resumo: `DOM lote cancelado pelo usuário (${fila.length} pendente(s))`,
    };
  }

  const atrasoMs = opts.atrasoMs ?? 1250;
  const saida: ResultadoLoteDom = {
    ok: true,
    total: fila.length,
    processados: 0,
    erros: 0,
    ignorados: 0,
    itens: [],
    resumo: '',
  };

  for (let i = 0; i < fila.length; i++) {
    const proc = fila[i];
    if (!proc) continue;
    opts.onProgresso?.({ i: i + 1, total: fila.length, processo: proc });

    let r: ResultadoExecucaoDom;
    try {
      r = await executarDomicilio(
        proc.id,
        {
          simular: opts.simular,
          cfg,
          executarPec: opts.executarPec,
        },
        client,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      r = {
        ok: false,
        executada: false,
        simulado: Boolean(opts.simular),
        idProcesso: proc.id,
        motivo: msg,
        erro: msg,
        acoes: [],
        resumo: msg,
      };
    }

    saida.itens.push({
      id: proc.id,
      numero: proc.numero,
      fluxo: r.fluxo,
      ok: r.ok,
      resumo: r.resumo || r.erro || '',
    });

    if (!r.ok) saida.erros++;
    else if (!r.executada) saida.ignorados++;
    else saida.processados++;

    if (!opts.simular) {
      (r.ok ? prog.ok : prog.erro).push(String(proc.id));
      gravarProgressoDom(prog);
    }

    if (atrasoMs > 0 && i < fila.length - 1) {
      await esperar(atrasoMs);
    }
  }

  saida.ok = saida.erros === 0;
  saida.resumo = `DOM lote: ${saida.processados} processado(s), ${saida.ignorados} sem ação, ${saida.erros} erro(s) de ${saida.total}${opts.simular ? ' (simulação)' : ''}`;
  return saida;
}

export {
  abrirModalConfigDom,
  type AbrirModalConfigDomOptions,
} from './modal-ui';
