import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';

export interface TarefaProcesso {
  idTarefa: number;
  nomeTarefa: string;
  caminhoRecursoTarefa?: string;
}

export interface SobrestamentoItem {
  id: number;
  idTipoSobrestamento?: number;
  descricao?: string;
  dataFim?: string | null;
}

export async function obterTarefaMaisRecente(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaProcesso | null> {
  const res = await client.request<TarefaProcesso[] | { resultado?: TarefaProcesso[] }>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas`,
    { params: { maisRecente: true } },
  );
  const lista = Array.isArray(res.data) ? res.data : res.data?.resultado ?? [];
  return lista[0] ?? null;
}

export async function transitarTarefa(
  idProcesso: number,
  idTarefa: number,
  nomeTransicaoAlvo: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaProcesso | null> {
  const resLista = await client.request<string[] | Array<{ nome?: string; descricao?: string }>>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas/${idTarefa}/transicoes`,
  );
  const alvoNorm = normalizarTexto(nomeTransicaoAlvo);
  const opcoes = Array.isArray(resLista.data) ? resLista.data : [];
  const encontrada = opcoes.find((op) => {
    const nome = typeof op === 'string' ? op : op.nome ?? op.descricao ?? '';
    return normalizarTexto(nome).includes(alvoNorm);
  });

  if (!encontrada) {
    throw new Error(`Transição "${nomeTransicaoAlvo}" não disponível na tarefa ${idTarefa}`);
  }

  const nomeTransicao = typeof encontrada === 'string' ? encontrada : encontrada.nome ?? encontrada.descricao ?? '';
  const resPost = await client.request<TarefaProcesso>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas/${idTarefa}/transicoes`,
    {
      method: 'POST',
      body: { nomeTransicao },
    },
  );
  return resPost.data ?? null;
}

/**
 * Define prazo de sobrestamento 100% via API (espelha `sobrestar_prazo_api` de `atos/api_fluxos.py`):
 * 1) GET /sobrestamentos → identifica sobrestamento ativo
 * 2) PUT /tarefas/333/ → adquire lock da tarefa de prazo
 * 3) POST /sobrestamentos/prazo → grava data limite sem abrir tela DOM
 */
export async function definirPrazoSobrestamento(
  idProcesso: number,
  dataLimiteIso: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ idSobrestamento: number; dataLimite: string }> {
  const resLista = await client.request<SobrestamentoItem[]>(
    `/pje-comum-api/api/processos/id/${idProcesso}/sobrestamentos`,
  );
  const ativos = (Array.isArray(resLista.data) ? resLista.data : []).filter((s) => !s.dataFim);
  const alvo = ativos[0];
  if (!alvo?.id) {
    throw new Error(`Nenhum sobrestamento ativo encontrado para o processo ${idProcesso}`);
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/tarefas/333/`, {
    method: 'PUT',
    body: {},
  });

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/sobrestamentos/prazo`, {
    method: 'POST',
    body: {
      idSobrestamento: alvo.id,
      dataPrazo: dataLimiteIso,
    },
  });

  return { idSobrestamento: alvo.id, dataLimite: dataLimiteIso };
}
