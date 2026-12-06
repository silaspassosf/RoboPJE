import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { criarComentarioGigs, criarPostit } from '@/pje-api/gigs';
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
}

export interface ExecutarLoteDomOptions {
  simular?: boolean;
  limite?: number;
  atrasoMs?: number;
  cfg?: DomConfigParcial;
  idsJaProcessados?: Iterable<number | string>;
  executarPec?: ExecutorPecDom;
  onProgresso?: (info: { i: number; total: number; processo: { id: number; numero: string } }) => void;
}

function extrairLista<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    const obj = data as { resultado?: unknown; content?: unknown; itens?: unknown };
    if (Array.isArray(obj.resultado)) return obj.resultado as T[];
    if (Array.isArray(obj.content)) return obj.content as T[];
    if (Array.isArray(obj.itens)) return obj.itens as T[];
  }
  return [];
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
  return extrairLista<TimelineItemDom>(res.data);
}

export async function listarEtiquetasProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<EtiquetaProcessoDom[]> {
  const res = await client.request<EtiquetaProcessoDom[]>(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`);
  return extrairLista<EtiquetaProcessoDom>(res.data);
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
  return extrairLista<PostitDom>(res.data);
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
      lista = extrairLista<ExpedienteDom>(res.data);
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
    const lista = extrairLista<{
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
    const lista = extrairLista<ProcessoLoteDom>(res.data);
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
      const itens = extrairLista<{ idProcesso?: number; etiquetas?: Array<{ id?: number }> }>(res.data);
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
    return { tipo: 'chips', removidas: r.removidas, falhas: r.falhas };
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
    return { tipo: 'comentario', texto: passo.texto };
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
    return { tipo: 'lembrete', titulo: passo.titulo, texto: passo.texto };
  }

  const configPec = CFG_PEC_AR[passo.chave];
  if (executarPec) {
    await executarPec({
      idProcesso,
      chave: passo.chave,
      config: configPec,
      fatos,
      cfg,
      client,
    });
    return { tipo: 'pec', chave: passo.chave, dia: passo.diaDesc, configPec, delegada: true };
  }
  return { tipo: 'pec', chave: passo.chave, dia: passo.diaDesc, configPec, delegada: false };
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

  const cfg = mesclarCfgDom(CFG_DOM_PADRAO, opts.cfg);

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      resultado.ok = false;
      resultado.erro = `${passo.tipo}: ${msg}`;
      resultado.acoes.push({ tipo: passo.tipo, erro: resultado.erro });
      break;
    }
  }

  resultado.executada = resultado.acoes.some((a) => !a.erro);
  resultado.resumo = `[DOM ${plano.fluxo}] ${plano.motivo} -> ${resultado.acoes
    .map((a) => `${a.tipo}${a.erro ? '✗' : '✓'}`)
    .join(' -> ')}`;
  return resultado;
}

const esperar = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function executarLoteDomicilio(
  opts: ExecutarLoteDomOptions = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoLoteDom> {
  const cfg = mesclarCfgDom(CFG_DOM_PADRAO, opts.cfg);
  const lista = await buscarProcessosConhecimentoComChips(cfg.chipsLote, {}, client);

  const feitos = new Set(Array.from(opts.idsJaProcessados ?? []).map(String));
  let fila = lista
    .map((p) => ({
      id: Number(p.id),
      numero: String(p.numeroProcesso ?? p.numero ?? p.id),
    }))
    .filter((p) => Number.isFinite(p.id) && p.id > 0 && !feitos.has(String(p.id)) && !feitos.has(p.numero));

  if (opts.limite && opts.limite > 0) {
    fila = fila.slice(0, opts.limite);
  }

  const atrasoMs = opts.atrasoMs ?? 0;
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

    if (atrasoMs > 0 && i < fila.length - 1) {
      await esperar(atrasoMs);
    }
  }

  saida.ok = saida.erros === 0;
  saida.resumo = `DOM lote: ${saida.processados} processado(s), ${saida.ignorados} sem ação, ${saida.erros} erro(s) de ${saida.total}${opts.simular ? ' (simulação)' : ''}`;
  return saida;
}
