import type { FaseProcessual } from '@/core/config/acoes-schema';
import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';

export interface DadosProcesso {
  id: number;
  numero?: string;
  classeJudicial?: string;
  valorDaCausa?: number;
  juizoDigital?: boolean;
  faseProcessual?: string;
  fase?: string;
  labelFaseProcessual?: string;
  orgaoJulgador?: { id?: number; descricao?: string };
  idOrgaoJulgador?: number;
  processoJT?: Record<string, unknown>;
  [chave: string]: unknown;
}

export interface TimelineItem {
  id?: number;
  idDocumento?: number;
  idSignatario?: number | null;
  titulo?: string;
  descricao?: string;
  texto?: string;
  tipo?: string;
  data?: string | null;
  dataHora?: string | null;
  dataInclusao?: string | null;
  sigiloso?: boolean;
  documentoSigiloso?: boolean;
  anexos?: TimelineItem[];
  [chave: string]: unknown;
}

export interface ObterTimelineOpcoes {
  signal?: AbortSignal;
  buscarDocumentos?: boolean;
  buscarMovimentos?: boolean;
  somenteDocumentosAssinados?: boolean;
  cacheTtlMs?: number;
}

export interface RepresentanteParte {
  id?: number;
  idPessoa?: number;
  nome?: string;
  numeroOab?: string;
  cpf?: string;
  documento?: string;
  email?: string;
}

export interface ParteProcesso {
  id?: number;
  idPessoa?: number;
  nome?: string;
  documento?: string;
  cpf?: string;
  cnpj?: string;
  tipo?: string;
  email?: string;
  representantes?: RepresentanteParte[];
  [chave: string]: unknown;
}

export interface PartesProcesso {
  ATIVO?: ParteProcesso[];
  PASSIVO?: ParteProcesso[];
  TERCEIROS?: ParteProcesso[];
  [polo: string]: ParteProcesso[] | undefined;
}

export interface ModeloDocumentoResumo {
  id: number;
  titulo: string;
  norm: string;
}

export interface TopicoMinuta {
  id?: number;
  tipo?: string;
  titulo?: string;
  exibirTitulo?: boolean;
  somenteLeitura?: boolean;
  numerado?: boolean;
  conteudo?: string;
  dataModificacao?: string;
  [chave: string]: unknown;
}

export interface TemplateMinutaMesclado {
  topicos: TopicoMinuta[];
  conteudoCabecalho?: string;
  version?: number;
  md5?: string;
}

export interface RascunhoRemovidoDetalhe {
  id: number;
  origem: 'minuta' | 'timeline';
  titulo: string;
}

export interface RascunhoFalhaDetalhe {
  id: number | string;
  origem: 'minuta' | 'timeline';
  erro: string;
}

export interface LimparRascunhosResultado {
  ok: boolean;
  removidos: number;
  detalhes: RascunhoRemovidoDetalhe[];
  falhas: RascunhoFalhaDetalhe[];
  restantes: Array<{ id: number; titulo: string }>;
  preservados?: Array<{ id: number; tipo: string; titulo: string }>;
}

interface CacheModelosEntrada {
  lista: ModeloDocumentoResumo[] | null;
  carregando: Promise<ModeloDocumentoResumo[]> | null;
}

interface NodoModeloApi {
  id?: number;
  titulo?: string;
  nodoPasta?: boolean;
  nodosFilhos?: NodoModeloApi[];
}

interface MinutaPecResumo {
  id?: number;
  documentoProcessualPDF?: {
    id?: number;
    titulo?: string;
  };
}

const cacheModelosPorCliente = new WeakMap<PjeApiClient, CacheModelosEntrada>();

/**
 * Normaliza texto removendo acentos, convertendo para minúsculas e colapsando espaços.
 */
export function normalizarCompacto(valor: unknown): string {
  return normalizarTexto(valor).replace(/\s+/g, ' ').trim();
}

/**
 * Interpreta flags booleanas ou textuais vindas de configurações/comandos especiais do PJe.
 */
export function interpretarSim(valor: unknown): boolean {
  if (typeof valor === 'boolean') return valor;
  const n = normalizarCompacto(valor);
  return n === 'sim' || n === 'true' || n === '1' || n === 's' || n.startsWith('sim[');
}

/**
 * Faz o parse da sintaxe `[chave:valor; chave2:valor2]` usada em `comandosEspeciais`.
 */
export function parseComandosEspeciais(str?: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!str) return out;
  const inner = String(str).trim().replace(/^\[|\]$/g, '');
  for (const part of inner.split(';')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const chave = normalizarCompacto(part.slice(0, idx));
    const valor = part.slice(idx + 1).trim();
    if (chave) {
      out[chave] = valor;
    }
  }
  return out;
}

/**
 * Extrai um array a partir de respostas REST do PJe que podem vir como array direto,
 * `{ resultado: [...] }`, `{ content: [...] }` ou `{ itens: [...] }`.
 */
export function extrairLista<T = unknown>(dados: unknown): T[] {
  if (Array.isArray(dados)) return dados as T[];
  if (dados && typeof dados === 'object') {
    const obj = dados as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) return obj.resultado as T[];
    if (Array.isArray(obj.content)) return obj.content as T[];
    if (Array.isArray(obj.itens)) return obj.itens as T[];
  }
  return [];
}

/**
 * Monta URL de conferência sem depender de `window.location`.
 */
export function montarUrlConferencia(caminho: string, origin?: string): string {
  const limpo = caminho.startsWith('/') ? caminho : `/${caminho}`;
  if (!origin) return limpo;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') {
      return limpo;
    }
    return `${parsed.origin}${limpo}`;
  } catch {
    return limpo;
  }
}

export async function obterDadosProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  signal?: AbortSignal,
  opcoes?: { cacheTtlMs?: number },
): Promise<DadosProcesso> {
  const res = await client.request<DadosProcesso>(`/pje-comum-api/api/processos/id/${idProcesso}`, {
    signal,
    cacheTtlMs: opcoes?.cacheTtlMs,
  });
  return res.data ?? ({ id: idProcesso } as DadosProcesso);
}

export async function obterFaseProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  signal?: AbortSignal,
): Promise<FaseProcessual> {
  try {
    const dados = await obterDadosProcesso(idProcesso, client, signal);
    const raw = normalizarCompacto(dados.faseProcessual ?? dados.fase ?? dados.labelFaseProcessual ?? '');
    if (raw.includes('exec')) return 'execucao';
    if (raw.includes('liq')) return 'liquidacao';
    if (raw.includes('conh')) return 'conhecimento';
  } catch {
    // Fallback neutro quando não é possível determinar a fase
  }
  return 'todas';
}

export async function obterTimeline(
  idProcesso: number,
  opcoes: ObterTimelineOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<TimelineItem[]> {
  const params: Record<string, string> = {};
  if (opcoes.buscarDocumentos !== undefined) {
    params.buscarDocumentos = String(opcoes.buscarDocumentos);
  }
  if (opcoes.buscarMovimentos !== undefined) {
    params.buscarMovimentos = String(opcoes.buscarMovimentos);
  }
  if (opcoes.somenteDocumentosAssinados !== undefined) {
    params.somenteDocumentosAssinados = String(opcoes.somenteDocumentosAssinados);
  }
  const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/timeline`, {
    params,
    signal: opcoes.signal,
    cacheTtlMs: opcoes.cacheTtlMs,
  });
  return extrairLista<TimelineItem>(res.data);
}

export async function obterPartes(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesProcesso> {
  const res = await client.request<PartesProcesso>(`/pje-comum-api/api/processos/id/${idProcesso}/partes`);
  return res.data ?? {};
}

export async function obterAudiencias<T = Record<string, unknown>>(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<T[]> {
  const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/audiencias`);
  return extrairLista<T>(res.data);
}

function achatarModelos(nodo: unknown, saida: ModeloDocumentoResumo[]): void {
  if (Array.isArray(nodo)) {
    for (const item of nodo) {
      achatarModelos(item, saida);
    }
    return;
  }
  if (!nodo || typeof nodo !== 'object') return;
  const n = nodo as NodoModeloApi;
  if (!n.nodoPasta && n.id && n.titulo) {
    saida.push({
      id: Number(n.id),
      titulo: String(n.titulo),
      norm: normalizarCompacto(n.titulo),
    });
  }
  if (Array.isArray(n.nodosFilhos)) {
    for (const filho of n.nodosFilhos) {
      achatarModelos(filho, saida);
    }
  }
}

const CHAVE_CACHE_MODELOS_LS = 'robopje_cache_modelos_v1';
const CACHE_MODELOS_TTL_MS = 24 * 60 * 60 * 1000;

interface CacheModelosPersistido {
  atualizadoEm: number;
  host: string;
  lista: ModeloDocumentoResumo[];
}

function obterHostCacheModelos(): string {
  try {
    return typeof location !== 'undefined' && location.host ? location.host : 'default';
  } catch {
    return 'default';
  }
}

function lerCacheModelosPersistido(): ModeloDocumentoResumo[] | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CHAVE_CACHE_MODELOS_LS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheModelosPersistido>;
    if (
      !parsed ||
      parsed.host !== obterHostCacheModelos() ||
      !Array.isArray(parsed.lista) ||
      !parsed.lista.length
    ) {
      return null;
    }
    const idade = Date.now() - Number(parsed.atualizadoEm || 0);
    if (!Number.isFinite(idade) || idade < 0 || idade > CACHE_MODELOS_TTL_MS) {
      return null;
    }
    return parsed.lista;
  } catch {
    return null;
  }
}

function gravarCacheModelosPersistido(lista: ModeloDocumentoResumo[]): void {
  try {
    if (typeof localStorage === 'undefined' || !lista.length) return;
    const payload: CacheModelosPersistido = {
      atualizadoEm: Date.now(),
      host: obterHostCacheModelos(),
      lista,
    };
    localStorage.setItem(CHAVE_CACHE_MODELOS_LS, JSON.stringify(payload));
  } catch {
    // Quota ou storage indisponível — segue apenas com cache em memória
  }
}

function encontrarModeloNaLista(
  lista: readonly ModeloDocumentoResumo[],
  alvo: string,
): ModeloDocumentoResumo | null {
  return (
    lista.find((m) => m.norm === alvo) ??
    lista.find((m) => m.norm.startsWith(alvo)) ??
    lista.find((m) => m.norm.includes(alvo)) ??
    null
  );
}

export function limparCacheModelos(client?: PjeApiClient): void {
  if (client) {
    cacheModelosPorCliente.delete(client);
  } else {
    cacheModelosPorCliente.delete(pjeClientPadrao);
  }
  if (!client || client === pjeClientPadrao) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(CHAVE_CACHE_MODELOS_LS);
      }
    } catch {
      // ignora
    }
  }
}

export async function buscarModeloPorNome(
  nome: string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { forcarRecarga?: boolean } = {},
): Promise<ModeloDocumentoResumo | null> {
  const alvo = normalizarCompacto(nome);
  if (!alvo) return null;

  const usarPersistido = client === pjeClientPadrao;
  let entrada = cacheModelosPorCliente.get(client);
  let veioDeCachePersistido = false;

  if (!entrada || opcoes.forcarRecarga) {
    entrada = { lista: null, carregando: null };
    cacheModelosPorCliente.set(client, entrada);
  }

  if (!entrada.lista && !opcoes.forcarRecarga && usarPersistido) {
    const doStorage = lerCacheModelosPersistido();
    if (doStorage) {
      entrada.lista = doStorage;
      veioDeCachePersistido = true;
    }
  }

  const carregarDaApi = async (): Promise<ModeloDocumentoResumo[]> => {
    if (!entrada!.carregando) {
      entrada!.carregando = client
        .request<unknown>('/pje-comum-api/api/modelosdocumentos/pastas/raiz')
        .then((res) => {
          const lista: ModeloDocumentoResumo[] = [];
          achatarModelos(res.data, lista);
          entrada!.lista = lista;
          entrada!.carregando = null;
          if (usarPersistido) gravarCacheModelosPersistido(lista);
          return lista;
        })
        .catch((err) => {
          entrada!.carregando = null;
          throw err;
        });
    }
    return entrada!.carregando;
  };

  if (!entrada.lista) {
    await carregarDaApi();
  }

  const hit = encontrarModeloNaLista(entrada.lista ?? [], alvo);
  if (hit) return hit;

  // Se veio do cache persistido e não achou (ex.: modelo recém-criado), recarrega da API 1 vez.
  if (veioDeCachePersistido) {
    entrada.lista = null;
    await carregarDaApi();
    return encontrarModeloNaLista(entrada.lista ?? [], alvo);
  }

  return null;
}

export async function obterCorpoModelo(
  idModelo: number,
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opcoes?: { resolverVariaveis?: boolean },
): Promise<string> {
  const res = await client.request<{ conteudo?: string }>(
    `/pje-comum-api/api/modelosdocumentos/modelos/${idModelo}/corpo`,
    {
      method: 'POST',
      params: { substituirVariaveis: 'true', idProcesso },
      body: [],
    },
  );
  const conteudo = res.data?.conteudo ? String(res.data.conteudo) : '';
  if (!conteudo || opcoes?.resolverVariaveis === false || !/\[maisPje:/i.test(conteudo)) {
    return conteudo;
  }
  const { resolverVariaveisModelo } = await import('@/pje-api/variaveis-modelo');
  return resolverVariaveisModelo(conteudo, idProcesso, client);
}

/**
 * Carrega e mescla tópicos do template da estrutura com os tópicos já persistidos na minuta,
 * preservando `dataModificacao`, `version` e `md5` para evitar PJE-006 / PJE-134 / 404 de tópico ausente.
 */
export async function obterTemplateMinuta(
  idProcesso: number,
  codTipo: 'A' | 'M' | 'P',
  idEstrutura?: number | null,
  idDocExistente?: number | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TemplateMinutaMesclado> {
  let exData: Record<string, unknown> | null = null;
  if (idDocExistente) {
    try {
      const ex = await client.request<Record<string, unknown>>(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${idDocExistente}`,
      );
      if (ex.data && typeof ex.data === 'object') {
        exData = ex.data;
      }
    } catch {
      // Minuta ainda sem conteúdo salvo
    }
  }

  let tmplData: Record<string, unknown> | null = null;
  if (idEstrutura) {
    for (let tent = 0; tent < 2; tent++) {
      try {
        const res = await client.request<Record<string, unknown>>(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${codTipo}/template`,
          {
            method: 'POST',
            params: { idEstruturaDocumento: idEstrutura },
            headers: { 'Content-Type': 'application/json' },
            body: '',
          },
        );
        if (
          res.data &&
          typeof res.data === 'object' &&
          Array.isArray(res.data.topicos) &&
          res.data.topicos.length > 0
        ) {
          tmplData = res.data;
          break;
        }
      } catch {
        // Retry único para oscilação do endpoint de template
      }
    }
  }

  const tmplTops = Array.isArray(tmplData?.topicos) ? (tmplData.topicos as TopicoMinuta[]) : [];
  const exTops = Array.isArray(exData?.topicos) ? (exData.topicos as TopicoMinuta[]) : [];

  let topicos: TopicoMinuta[];
  if (tmplTops.length > 0 && exTops.length > 0) {
    const exById = new Map<string, TopicoMinuta>();
    for (const t of exTops) {
      if (t && t.id !== undefined) {
        exById.set(String(t.id), t);
      }
    }
    topicos = tmplTops.map((t) => {
      const match = t && t.id !== undefined ? exById.get(String(t.id)) : undefined;
      return match ? { ...t, ...match } : { ...t };
    });
    const tmplIds = new Set(
      topicos.filter((t) => t && t.id !== undefined).map((t) => String(t.id)),
    );
    for (const et of exTops) {
      if (et && et.id !== undefined && !tmplIds.has(String(et.id))) {
        topicos.push({ ...et });
      }
    }
  } else if (tmplTops.length > 0) {
    topicos = tmplTops.map((t) => ({ ...t }));
  } else {
    topicos = exTops.map((t) => ({ ...t }));
  }

  const conteudoCabecalho =
    (typeof exData?.conteudoCabecalho === 'string' && exData.conteudoCabecalho) ||
    (typeof tmplData?.conteudoCabecalho === 'string' && tmplData.conteudoCabecalho) ||
    undefined;

  const version =
    typeof exData?.version === 'number'
      ? exData.version
      : typeof tmplData?.version === 'number'
        ? tmplData.version
        : undefined;

  const md5 =
    (typeof exData?.md5 === 'string' && exData.md5) ||
    (typeof tmplData?.md5 === 'string' && tmplData.md5) ||
    undefined;

  return { topicos, conteudoCabecalho, version, md5 };
}

export async function listarRascunhosTimeline(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TimelineItem[]> {
  const itens = await obterTimeline(
    idProcesso,
    {
      somenteDocumentosAssinados: false,
      buscarMovimentos: false,
      buscarDocumentos: true,
    },
    client,
  );
  return itens.filter((item) => Boolean(item && item.id && !item.idSignatario && !item.data));
}

export function ehAtoJudicialRascunho(item: TimelineItem): boolean {
  const raw = item as Record<string, unknown>;
  if (String(raw.codTipoMinuta ?? '').trim().toUpperCase() === 'M') return true;
  const tipoNorm = normalizarCompacto(item.tipo ?? '');
  return (
    tipoNorm.includes('despacho') ||
    tipoNorm.includes('decisao') ||
    tipoNorm.includes('sentenca')
  );
}

async function processoEstaEmTarefaAssinar(
  idProcesso: number,
  client: PjeApiClient,
): Promise<boolean> {
  try {
    const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${idProcesso}/tarefas`);
    const lista = extrairLista<Record<string, unknown>>(res.data);
    return lista.some((t) => {
      const nome = normalizarCompacto(
        t.nomeTarefa ?? t.nome ?? t.descricao ?? t.tarefa ?? '',
      );
      const caminho = normalizarCompacto(t.caminhoRecursoTarefa ?? '');
      return (
        caminho === 'assinar' ||
        nome === 'assinar' ||
        nome.startsWith('assinar ') ||
        nome.includes('assinatura')
      );
    });
  } catch {
    return false;
  }
}

export async function limparRascunhosTimeline(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LimparRascunhosResultado> {
  const removidos: RascunhoRemovidoDetalhe[] = [];
  const falhas: RascunhoFalhaDetalhe[] = [];
  const preservados: Array<{ id: number; tipo: string; titulo: string }> = [];
  const preservadosIds = new Set<string>();
  const jaRemovidos = new Set<string>();

  let minutas: MinutaPecResumo[] = [];
  try {
    const qs = new URLSearchParams();
    qs.set('idProcesso', String(idProcesso));
    qs.set('temporario', 'true');
    qs.append('origemExpedientes', 'PEC_MENU');
    qs.append('origemExpedientes', 'NOTIFICACAO_EXPRESSA');
    const rMin = await client.request<unknown>(
      `/pje-comum-api/api/comunicacoesprocessuais/minutas/?${qs.toString()}`,
    );
    minutas = extrairLista<MinutaPecResumo>(rMin.data);
  } catch {
    minutas = [];
  }

  for (let i = 0; i < minutas.length; i += 3) {
    const lote = minutas.slice(i, i + 3);
    await Promise.all(
      lote.map(async (m) => {
        if (!m.id) return;
        const docId = m.documentoProcessualPDF?.id;
        try {
          await client.request(`/pje-comum-api/api/comunicacoesprocessuais/${m.id}`, {
            method: 'DELETE',
          });
          jaRemovidos.add(String(m.id));
          if (docId) jaRemovidos.add(String(docId));
          removidos.push({
            id: Number(m.id),
            origem: 'minuta',
            titulo: m.documentoProcessualPDF?.titulo ?? '',
          });
        } catch (err) {
          falhas.push({
            id: Number(m.id),
            origem: 'minuta',
            erro: err instanceof Error ? err.message : String(err),
          });
        }
      }),
    );
  }

  let rascunhos: TimelineItem[] = [];
  try {
    rascunhos = (await listarRascunhosTimeline(idProcesso, client)).filter(
      (x) => x.id !== undefined && !jaRemovidos.has(String(x.id)),
    );
  } catch (err) {
    falhas.push({
      id: '-',
      origem: 'timeline',
      erro: err instanceof Error ? err.message : String(err),
    });
  }

  // Protege despacho/decisão/sentença quando a tarefa do processo for "Assinar ..."
  if (rascunhos.some((r) => ehAtoJudicialRascunho(r))) {
    const emAssinar = await processoEstaEmTarefaAssinar(idProcesso, client);
    if (emAssinar) {
      const filtrados: TimelineItem[] = [];
      for (const r of rascunhos) {
        if (r.id !== undefined && ehAtoJudicialRascunho(r)) {
          preservadosIds.add(String(r.id));
          preservados.push({
            id: Number(r.id),
            tipo: String(r.tipo ?? ''),
            titulo: String(r.titulo ?? ''),
          });
        } else {
          filtrados.push(r);
        }
      }
      rascunhos = filtrados;
    }
  }

  for (let i = 0; i < rascunhos.length; i += 3) {
    const lote = rascunhos.slice(i, i + 3);
    await Promise.all(
      lote.map(async (r) => {
        if (!r.id) return;
        try {
          await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${r.id}`, {
            method: 'DELETE',
          });
          removidos.push({
            id: Number(r.id),
            origem: 'timeline',
            titulo: r.titulo ?? '',
          });
        } catch (err) {
          falhas.push({
            id: Number(r.id),
            origem: 'timeline',
            erro: err instanceof Error ? err.message : String(err),
          });
        }
      }),
    );
  }

  let restantes: Array<{ id: number; titulo: string }> = [];
  try {
    restantes = (await listarRascunhosTimeline(idProcesso, client))
      .filter((x) => typeof x.id === 'number' && !preservadosIds.has(String(x.id)))
      .map((x) => ({ id: Number(x.id), titulo: x.titulo ?? '' }));
  } catch {
    restantes = [];
  }

  return {
    ok: falhas.length === 0 && restantes.length === 0,
    removidos: removidos.length,
    detalhes: removidos,
    falhas,
    restantes,
    preservados,
  };
}

// ── Leitores Canônicos Compartilhados (Fase B) ────────────────────────────────

export interface PartesPorPolo {
  ativo: ParteProcesso[];
  passivo: ParteProcesso[];
  terceiros: ParteProcesso[];
  todas: ParteProcesso[];
}

export interface PeritoProcessoApi {
  id?: number;
  idPessoa?: number;
  nome?: string;
  nomePerito?: string;
  especialidade?: string;
  cpf?: string;
  documento?: string;
  [chave: string]: unknown;
}

export interface ValorExecucaoProcesso {
  valor: number | null;
  dataAtualizacao: string | null;
  origem: 'gigs_execucao' | 'calculos' | 'nenhuma';
}

interface CacheTimelineEntry {
  ts: number;
  itens: TimelineItem[];
}

const TTL_TIMELINE_CACHE_MS = 3 * 60 * 1000;
const cacheTimelinePorCliente = new WeakMap<PjeApiClient, Map<string, CacheTimelineEntry>>();

export function invalidarCacheTimeline(idProcesso?: number, client: PjeApiClient = pjeClientPadrao): void {
  const mapa = cacheTimelinePorCliente.get(client);
  if (!mapa) return;
  if (!idProcesso) {
    mapa.clear();
    return;
  }
  const prefixo = `${idProcesso}|`;
  for (const k of [...mapa.keys()]) {
    if (k.startsWith(prefixo)) mapa.delete(k);
  }
}

/**
 * Obtém a timeline com cache compartilhado em memória (TTL 3 min) por cliente/processo/opções.
 */
export async function obterTimelineCacheada(
  idProcesso: number,
  opcoes: ObterTimelineOpcoes & { forcarAtualizacao?: boolean } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<TimelineItem[]> {
  let mapa = cacheTimelinePorCliente.get(client);
  if (!mapa) {
    mapa = new Map<string, CacheTimelineEntry>();
    cacheTimelinePorCliente.set(client, mapa);
  }
  const chave = `${idProcesso}|${opcoes.buscarDocumentos ?? true}|${opcoes.buscarMovimentos ?? true}|${opcoes.somenteDocumentosAssinados ?? false}`;
  const hit = mapa.get(chave);
  if (!opcoes.forcarAtualizacao && hit && Date.now() - hit.ts < TTL_TIMELINE_CACHE_MS) {
    return hit.itens;
  }
  const itens = await obterTimeline(idProcesso, opcoes, client);
  mapa.set(chave, { ts: Date.now(), itens });
  return itens;
}

/**
 * Normaliza `/partes` (maiúsculo/minúsculo, `TERCEIROS`/`OUTROS`) em listas tipadas por polo.
 */
export async function obterPartesPorPolo(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesPorPolo> {
  const raw = (await obterPartes(idProcesso, client)) as Record<string, unknown>;
  const extrairLista = (...chaves: string[]): ParteProcesso[] => {
    for (const c of chaves) {
      const val = raw?.[c];
      if (Array.isArray(val)) return val as ParteProcesso[];
    }
    return [];
  };
  const ativo = extrairLista('ATIVO', 'ativo');
  const passivo = extrairLista('PASSIVO', 'passivo');
  const terceiros = extrairLista('TERCEIROS', 'terceiros', 'OUTROS', 'outros');
  return {
    ativo,
    passivo,
    terceiros,
    todas: [...ativo, ...passivo, ...terceiros],
  };
}

/**
 * Obtém a lista de peritos do processo (`/pje-comum-api/api/processos/id/{id}/peritos`).
 */
export async function obterPeritosProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PeritoProcessoApi[]> {
  try {
    const { data } = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${idProcesso}/peritos`,
    );
    if (Array.isArray(data)) return data as PeritoProcessoApi[];
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      const lista = obj.resultado ?? obj.content ?? obj.itens;
      if (Array.isArray(lista)) return lista as PeritoProcessoApi[];
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Obtém o valor da execução (GIGS `/execucao/processo/{id}` com fallback `/calculos/processo`).
 * Unifica a lógica antes duplicada em Argos e SISBAJUD.
 */
export async function obterValorExecucaoProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ValorExecucaoProcesso> {
  try {
    const { data } = await client.request<unknown>(
      `/pje-gigs-api/api/execucao/processo/${idProcesso}`,
    );
    const lista = Array.isArray(data)
      ? data
      : data && typeof data === 'object'
        ? [data]
        : [];
    for (const item of lista) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const v = Number(obj.valorExecucao ?? obj.valor ?? obj.valorTotal ?? NaN);
      if (Number.isFinite(v) && v > 0) {
        const dt = obj.dataAtualizacao ?? obj.dataLiquidacao ?? obj.data ?? null;
        return {
          valor: v,
          dataAtualizacao: dt ? String(dt) : null,
          origem: 'gigs_execucao',
        };
      }
    }
  } catch {
    // fallback para cálculos
  }

  try {
    const { data } = await client.request<unknown>('/pje-comum-api/api/calculos/processo', {
      params: { idProcesso },
    });
    const lista = Array.isArray(data)
      ? data
      : data && typeof data === 'object'
        ? ((data as Record<string, unknown>).resultado as unknown[]) ?? [data]
        : [];
    for (const item of lista) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const v = Number(obj.valorTotal ?? obj.valor ?? obj.total ?? NaN);
      if (Number.isFinite(v) && v > 0) {
        const dt = obj.dataLiquidacao ?? obj.dataAtualizacao ?? obj.data ?? null;
        return {
          valor: v,
          dataAtualizacao: dt ? String(dt) : null,
          origem: 'calculos',
        };
      }
    }
  } catch {
    // sem cálculo
  }

  return { valor: null, dataAtualizacao: null, origem: 'nenhuma' };
}

// ── Substituição automática do marcador `--` pelo último dado copiado (clipboard) ──

export type LeitorClipboardFn = () => Promise<string | null> | string | null;

/**
 * Lê o último texto copiado na área de transferência do navegador.
 * Retorna string vazia se o clipboard estiver indisponível ou bloqueado.
 */
export async function lerTextoAreaTransferencia(
  leitorCustom?: LeitorClipboardFn,
): Promise<string> {
  if (typeof leitorCustom === 'function') {
    try {
      const v = await leitorCustom();
      return typeof v === 'string' ? v : '';
    } catch {
      return '';
    }
  }

  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.readText === 'function'
    ) {
      const txt = await navigator.clipboard.readText();
      if (typeof txt === 'string') return txt;
    }
  } catch {
    // Fallback abaixo se readText estiver bloqueado por permissão
  }

  try {
    if (typeof document !== 'undefined' && document.body && typeof document.execCommand === 'function') {
      const ta = document.createElement('textarea');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      document.execCommand('paste');
      const val = ta.value ?? '';
      ta.remove();
      if (val) return val;
    }
  } catch {
    // silencioso
  }

  return '';
}

/**
 * Substitui o marcador `--` no HTML do modelo pelo texto colado:
 * - Quando `--` está sozinho em um parágrafo (`<p ...>--</p>`), preserva os atributos/estilos do `<p>`
 *   e converte múltiplas linhas em parágrafos com o mesmo estilo.
 * - Quando `--` está inline dentro de um texto, substitui apenas o marcador (quebras de linha viram `<br>`),
 *   sem tocar em tags HTML ou comentários `<!-- ... -->`.
 */
export function substituirMarcadorPorTexto(
  htmlModelo: string,
  textoColado: string,
): { html: string; substituido: boolean } {
  const html = String(htmlModelo ?? '');
  const limpo = String(textoColado ?? '').replace(/\r\n?/g, '\n').trim();
  if (!html || !limpo || !html.includes('--')) {
    return { html, substituido: false };
  }

  let substituido = false;
  const linhas = limpo.split('\n');

  // 1) Parágrafo contendo apenas o marcador `--` (preserva estilo/classe do parágrafo original)
  const reMarcadorParagrafo =
    /<p(\b[^>]*)>(?:\s|&nbsp;|<(?!\/?p\b)[^>]+>)*--(?:\s|&nbsp;|<(?!\/?p\b)[^>]+>)*<\/p>/gi;
  let saida = html.replace(reMarcadorParagrafo, (_match, attrs: string) => {
    substituido = true;
    const linhasNaoVazias = linhas.map((l) => l.trim()).filter(Boolean);
    if (linhasNaoVazias.length <= 1) {
      return `<p${attrs}>${escapeHtml(limpo)}</p>`;
    }
    return linhasNaoVazias.map((l) => `<p${attrs}>${escapeHtml(l)}</p>`).join('');
  });

  // 2) Ocorrências inline de `--` apenas em nós de texto (nunca dentro de tags `<...>` ou `<!-- ... -->`)
  if (saida.includes('--')) {
    const htmlInline = escapeHtml(limpo).replace(/\n/g, '<br>');
    const partes = saida.split(/(<!--[\s\S]*?-->|<[^>]+>)/g);
    saida = partes
      .map((seg, idx) => {
        // Índices ímpares são comentários HTML ou tags capturadas pelo split
        if (idx % 2 === 1 || !seg.includes('--')) return seg;
        substituido = true;
        return seg.replace(/--/g, htmlInline);
      })
      .join('');
  }

  return { html: saida, substituido };
}

/**
 * Aplica a substituição do marcador `--` pelo último dado copiado na área de transferência
 * somente quando o parâmetro `colarMarcador` estiver ativo (`sim`/`true`) e o modelo contiver `--`.
 */
export async function aplicarColarNoMarcador(
  htmlModelo: string,
  ativo: unknown,
  opts: { leitorClipboard?: LeitorClipboardFn } = {},
): Promise<{ html: string; substituido: boolean }> {
  if (!interpretarSim(ativo) || !htmlModelo || !htmlModelo.includes('--')) {
    return { html: htmlModelo, substituido: false };
  }
  const texto = await lerTextoAreaTransferencia(opts.leitorClipboard);
  return substituirMarcadorPorTexto(htmlModelo, texto);
}
