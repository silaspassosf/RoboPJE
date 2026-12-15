import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { extrairLista, interpretarSim, normalizarCompacto } from '@/pje-api/processo';

interface PostitInput {
  idProcesso: number;
  titulo: string;
  texto: string;
  idOrgaoJulgador?: number;
}

interface PostitCriado {
  id?: number;
  titulo?: string;
  textoPostit?: string;
}

interface LembretePostitInput {
  idProcesso: number;
  titulo: string;
  texto: string;
  salvar?: string | boolean;
  idOrgaoJulgador?: number;
}

interface LembretePostitResultado {
  ok: true;
  tipo: 'lembrete';
  via: 'api' | 'dom';
  titulo: string;
  id?: number;
  aviso?: string;
}

interface ComentarioGigsInput {
  idProcesso: number;
  descricao: string;
  visibilidade?: 'local' | 'restrita' | 'global' | 0 | 1 | 2 | string;
  idOrgaoJulgador?: number;
}

interface AtividadeGigsInput {
  idProcesso: number;
  tipo?: 'prazo' | 'preparo' | 'sem_prazo' | string;
  tipoAtividadeNome?: string;
  prazo?: string | number | null;
  responsavel?: string;
  observacao: string;
  idOrgaoJulgador?: number;
  destaque?: boolean;
  dataReferencia?: Date;
}

interface AtividadeGigsSemPrazoInput {
  idProcesso: number;
  observacao: string;
  tipoAtividadeNome?: string;
  responsavel?: string;
  idOrgaoJulgador?: number;
  destaque?: boolean;
}

interface AtividadeGigsResultado {
  ok: true;
  tipo: 'atividade';
  id?: number;
  prazo: string | null;
  observacao: string;
  data?: unknown;
}

interface TipoAtividadeApi {
  id?: number;
  descricao?: string;
  nome?: string;
}

interface ResponsavelGigsApi {
  id?: number;
  idUsuario?: number;
  nome?: string;
  nomeUsuario?: string;
}

const VISIBILIDADE_MAP: Record<string, 0 | 1 | 2> = {
  local: 0,
  l: 0,
  '0': 0,
  '': 0,
  restrita: 1,
  restrito: 1,
  privado: 1,
  privada: 1,
  r: 1,
  '1': 1,
  global: 2,
  g: 2,
  '2': 2,
};

const cacheTiposGigsPorCliente = new WeakMap<PjeApiClient, TipoAtividadeApi[]>();
const cacheResponsaveisGigsPorCliente = new WeakMap<PjeApiClient, ResponsavelGigsApi[]>();

export async function resolverIdOrgaoJulgador(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<number> {
  const { data } = await client.request<{ orgaoJulgador?: { id?: number }; idOrgaoJulgador?: number }>(
    `/pje-comum-api/api/processos/id/${idProcesso}`,
  );
  const oj = data?.orgaoJulgador?.id ?? data?.idOrgaoJulgador;
  if (!oj) {
    throw new Error(`idOrgaoJulgador não encontrado no processo ${idProcesso}`);
  }
  return Number(oj);
}

async function obterTiposAtividadeGigs(client: PjeApiClient): Promise<TipoAtividadeApi[]> {
  const cached = cacheTiposGigsPorCliente.get(client);
  if (cached) return cached;
  const res = await client.request<unknown>('/pje-gigs-api/api/tiposatividades');
  const lista = extrairLista<TipoAtividadeApi>(res.data);
  cacheTiposGigsPorCliente.set(client, lista);
  return lista;
}

async function obterResponsaveisGigs(client: PjeApiClient): Promise<ResponsavelGigsApi[]> {
  const cached = cacheResponsaveisGigsPorCliente.get(client);
  if (cached) return cached;
  const res = await client.request<unknown>('/pje-gigs-api/api/responsaveis');
  const lista = extrairLista<ResponsavelGigsApi>(res.data);
  cacheResponsaveisGigsPorCliente.set(client, lista);
  return lista;
}

async function calcularDataPrazoGigs(
  prazoRaw: string | number | null | undefined,
  idOrgaoJulgador: number,
  client: PjeApiClient = pjeClientPadrao,
  dataReferencia: Date = new Date(),
): Promise<string | null> {
  const s = String(prazoRaw ?? '').trim();
  const hoje = dataReferencia.toISOString().slice(0, 10);
  if (!s) return null;
  if (s === '-1') return hoje;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split('/');
    return `${y}-${m}-${d}`;
  }
  if (/^[+-]?\d+$/.test(s)) {
    try {
      const r = await client.request<string | { DATA?: string; dataPrazo?: string }>(
        `/pje-gigs-api/api/atividade/retorna-prazo/${s}`,
        { params: { idOj: idOrgaoJulgador, dataInicio: hoje } },
      );
      if (typeof r.data === 'string' && r.data.trim()) {
        return r.data.trim().slice(0, 10);
      }
      if (r.data && typeof r.data === 'object') {
        const val = r.data.DATA ?? r.data.dataPrazo;
        if (val) return String(val).slice(0, 10);
      }
    } catch {
      // Fallback para cálculo local de dias corridos
    }
    const dt = new Date(dataReferencia.getTime());
    dt.setDate(dt.getDate() + Math.max(0, Number(s)));
    return dt.toISOString().slice(0, 10);
  }
  return null;
}

export interface PostitItem {
  id?: number;
  titulo?: string | null;
  textoPostit?: string | null;
  texto?: string | null;
  conteudo?: string | null;
}

/**
 * Lista post-its / lembretes do processo (`GET /pje-comum-api/api/processos/id/{id}/postits/`).
 */
export async function listarPostits(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PostitItem[]> {
  const res = await client.request<PostitItem[] | { resultado?: PostitItem[]; content?: PostitItem[] }>(
    `/pje-comum-api/api/processos/id/${idProcesso}/postits/`,
  );
  const data = res.data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    if (Array.isArray(data.resultado)) return data.resultado;
    if (Array.isArray(data.content)) return data.content;
  }
  return [];
}

/**
 * Exclui um post-it / lembrete pelo ID (`DELETE /pje-comum-api/api/processos/id/{id}/postits/{idPostit}`).
 */
export async function excluirPostit(
  idProcesso: number,
  idPostit: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: boolean; id: number }> {
  await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/postits/${idPostit}`,
    { method: 'DELETE' },
  );
  return { ok: true, id: idPostit };
}

/**
 * Cria post-it / lembrete 100% via API REST (`POST /postits/`), sem clicar no DOM.
 */
export async function criarPostit(
  input: PostitInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PostitCriado> {
  let idOj = input.idOrgaoJulgador;
  if (!idOj) {
    try {
      idOj = await resolverIdOrgaoJulgador(input.idProcesso, client);
    } catch {
      idOj = undefined;
    }
  }

  const body: Record<string, unknown> = {
    processo: { id: Number(input.idProcesso) },
    instancia: 1,
    titulo: String(input.titulo || 'Lembrete').slice(0, 100),
    textoPostit: String(input.texto || '').slice(0, 200),
  };
  if (idOj) {
    body.idOrgaoJulgador = Number(idOj);
  }

  const res = await client.request<PostitCriado>(`/pje-comum-api/api/processos/id/${input.idProcesso}/postits/`, {
    method: 'POST',
    body,
  });
  return res.data ?? {};
}

/**
 * Cria lembrete post-it via API (`salvar !== 'nao'`) ou abre o dialog DOM do PJe quando `salvar === 'nao'`,
 * espelhando `88c540e:api_engine.js:1367-1384`.
 */
export async function criarLembretePostit(
  input: LembretePostitInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LembretePostitResultado> {
  const titulo = String(input.titulo || 'Lembrete').trim();
  const texto = String(input.texto || '').trim();
  const salvarAuto = input.salvar === undefined ? true : interpretarSim(input.salvar);

  if (salvarAuto) {
    const resPostit = await criarPostit(
      {
        idProcesso: input.idProcesso,
        titulo,
        texto,
        idOrgaoJulgador: input.idOrgaoJulgador,
      },
      client,
    );
    return {
      ok: true,
      tipo: 'lembrete',
      via: 'api',
      titulo,
      id: resPostit.id,
    };
  }

  if (typeof document !== 'undefined') {
    const btnPostit = document.querySelector<HTMLButtonElement>(
      'pje-icone-post-it button, button[aria-label*="Lembrete" i]',
    );
    if (btnPostit) {
      btnPostit.click();
    }
  }

  return {
    ok: true,
    tipo: 'lembrete',
    via: 'dom',
    titulo,
    aviso: `Dialog de lembrete aberto (título: ${titulo})`,
  };
}

export async function criarComentarioGigs(
  input: ComentarioGigsInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<unknown> {
  const idOrgaoJulgador = input.idOrgaoJulgador ?? (await resolverIdOrgaoJulgador(input.idProcesso, client));
  const key = normalizarTexto(input.visibilidade ?? 'local');
  const tipoVisibilidade = VISIBILIDADE_MAP[key] ?? 0;

  const body: Record<string, unknown> = {
    idProcesso: Number(input.idProcesso),
    descricao: String(input.descricao ?? '').slice(0, 3900),
    tipoVisibilidade,
    idOrgaoJulgador,
  };

  if (tipoVisibilidade === 1) {
    const uTok = client.obterUsuarioJwt();
    if (uTok?.id) {
      body.usuarios = [Number(uTok.id)];
    }
  }

  const res = await client.request('/pje-gigs-api/api/comentario', {
    method: 'POST',
    body,
  });
  return res.data;
}

/**
 * Cria atividade GIGS unificada (`prazo` / `preparo` / `sem_prazo`) via `POST /pje-gigs-api/api/atividade`,
 * com cache de tipos e responsáveis e cálculo oficial de prazo via `GET /atividade/retorna-prazo/{prazo}`.
 */
export async function criarAtividadeGigs(
  input: AtividadeGigsInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<AtividadeGigsResultado> {
  const idOrgaoJulgador =
    input.idOrgaoJulgador ?? (await resolverIdOrgaoJulgador(input.idProcesso, client));

  let idTipoAtividade = 1;
  try {
    const lista = await obterTiposAtividadeGigs(client);
    const tipoNorm = normalizarCompacto(input.tipo ?? '');
    const nomePadrao =
      input.tipoAtividadeNome ?? (tipoNorm === 'preparo' ? 'Preparo' : 'Prazo');
    const alvoNorm = normalizarCompacto(nomePadrao);
    const achado =
      lista.find((t) => normalizarCompacto(t.descricao ?? t.nome ?? '') === alvoNorm) ??
      lista.find((t) => normalizarCompacto(t.descricao ?? t.nome ?? '').includes(alvoNorm)) ??
      lista[0];
    if (achado?.id) {
      idTipoAtividade = Number(achado.id);
    }
  } catch {
    // Fallback seguro: id 1
  }

  const agora = input.dataReferencia ?? new Date();
  const hoje = agora.toISOString().slice(0, 10);
  const tipoGigsNorm = normalizarCompacto(input.tipo ?? '');
  const ehSemPrazo = tipoGigsNorm === 'sem_prazo' || tipoGigsNorm === 'sem prazo';

  const dataPrazo = ehSemPrazo
    ? null
    : await calcularDataPrazoGigs(input.prazo, idOrgaoJulgador, client, agora);

  const payload: Record<string, unknown> = {
    idProcesso: Number(input.idProcesso),
    tipoAtividade: { id: idTipoAtividade },
    tipoDiaPrazo: 'U',
    observacao: String(input.observacao ?? '').trim(),
    destaque: Boolean(input.destaque),
    reabrir: false,
    idOrgaoJulgador,
  };

  if (dataPrazo) {
    payload.dataPrazo = dataPrazo;
    payload.dataInicioPrazo = hoje;
  }

  if (input.responsavel && input.responsavel.trim()) {
    try {
      const usuarios = await obterResponsaveisGigs(client);
      const respAlvo = normalizarCompacto(input.responsavel);
      const u = usuarios.find((x) =>
        normalizarCompacto(x.nome ?? x.nomeUsuario ?? '').includes(respAlvo),
      );
      const uid = u?.id ?? u?.idUsuario;
      if (uid) {
        payload.idUsuarioDestinatario = Number(uid);
        const nomeDest = u?.nome ?? u?.nomeUsuario;
        if (nomeDest) {
          payload.nomeUsuarioDestinatario = String(nomeDest);
        }
      }
    } catch {
      // Continua sem destinatário se o endpoint falhar
    }
  }

  const res = await client.request<{ id?: number; dataPrazo?: string }>('/pje-gigs-api/api/atividade', {
    method: 'POST',
    body: payload,
  });

  return {
    ok: true,
    tipo: 'atividade',
    id: res.data?.id,
    prazo: res.data?.dataPrazo ?? dataPrazo,
    observacao: String(input.observacao ?? '').trim(),
    data: res.data,
  };
}

/**
 * Cria atividade GIGS SEM PRAZO (`POST /pje-gigs-api/api/atividade`, omitindo `dataPrazo`).
 */
export async function criarAtividadeGigsSemPrazo(
  input: AtividadeGigsSemPrazoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<unknown> {
  const res = await criarAtividadeGigs(
    {
      idProcesso: input.idProcesso,
      tipo: 'sem_prazo',
      tipoAtividadeNome: input.tipoAtividadeNome ?? 'Prazo',
      responsavel: input.responsavel,
      observacao: input.observacao,
      idOrgaoJulgador: input.idOrgaoJulgador,
      destaque: input.destaque,
    },
    client,
  );
  return res.data;
}
