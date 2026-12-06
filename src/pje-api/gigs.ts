import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';

export interface PostitInput {
  idProcesso: number;
  titulo: string;
  texto: string;
  idOrgaoJulgador?: number;
}

export interface PostitCriado {
  id?: number;
  titulo?: string;
  textoPostit?: string;
}

export interface ComentarioGigsInput {
  idProcesso: number;
  descricao: string;
  visibilidade?: 'local' | 'restrita' | 'global' | 0 | 1 | 2;
  idOrgaoJulgador?: number;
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

export async function criarComentarioGigs(
  input: ComentarioGigsInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<unknown> {
  const idOrgaoJulgador = input.idOrgaoJulgador ?? (await resolverIdOrgaoJulgador(input.idProcesso, client));
  const key = normalizarTexto(input.visibilidade ?? 'local');
  const tipoVisibilidade = VISIBILIDADE_MAP[key] ?? 0;

  const res = await client.request('/pje-gigs-api/api/comentario', {
    method: 'POST',
    body: {
      idProcesso: Number(input.idProcesso),
      descricao: input.descricao,
      tipoVisibilidade,
      idOrgaoJulgador,
    },
  });
  return res.data;
}

export async function excluirAtividadeGigs(
  idAtividade: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<void> {
  await client.request(`/pje-gigs-api/api/atividade/${idAtividade}`, { method: 'DELETE' });
}

export interface AtividadeGigsSemPrazoInput {
  idProcesso: number;
  observacao: string;
  tipoAtividadeNome?: string;
  idOrgaoJulgador?: number;
  destaque?: boolean;
}

/**
 * Cria atividade GIGS SEM PRAZO (`POST /pje-gigs-api/api/atividade`, omitindo `dataPrazo`).
 */
export async function criarAtividadeGigsSemPrazo(
  input: AtividadeGigsSemPrazoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<unknown> {
  const idOrgaoJulgador =
    input.idOrgaoJulgador ?? (await resolverIdOrgaoJulgador(input.idProcesso, client));

  let idTipoAtividade = 1;
  try {
    const resTipos = await client.request<Array<{ id?: number; descricao?: string; nome?: string }>>(
      '/pje-gigs-api/api/tiposatividades',
    );
    const lista = Array.isArray(resTipos.data) ? resTipos.data : [];
    const alvoNorm = normalizarTexto(input.tipoAtividadeNome ?? 'prazo');
    const achado =
      lista.find((t) => normalizarTexto(t.descricao ?? t.nome ?? '').includes(alvoNorm)) ??
      lista[0];
    if (achado?.id) {
      idTipoAtividade = Number(achado.id);
    }
  } catch {
    // Fallback seguro: id 1
  }

  const res = await client.request('/pje-gigs-api/api/atividade', {
    method: 'POST',
    body: {
      idProcesso: Number(input.idProcesso),
      tipoAtividade: { id: idTipoAtividade },
      tipoDiaPrazo: 'U',
      observacao: String(input.observacao ?? '').trim(),
      destaque: Boolean(input.destaque),
      reabrir: false,
      idOrgaoJulgador,
    },
  });
  return res.data;
}
