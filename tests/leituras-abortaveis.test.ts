import { expect, it, vi } from 'vitest';
import { PjeApiClient, type FetchLike } from '@/core/http/pje-client';
import { obterDadosProcesso, obterTimeline } from '@/pje-api/processo';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import { executarReconhecerRascunhoTimeline } from '@/robo/regras-extras';

function clientPendente() {
  const chamadas: Array<{ url: string; signal?: AbortSignal }> = [];
  const fetchFn: FetchLike = vi.fn((input, init) => new Promise<Response>((_resolve, reject) => {
    const url = String(input);
    const signal = init?.signal ?? undefined;
    chamadas.push({ url, signal });
    const abortar = () => reject(new DOMException('Leitura cancelada', 'AbortError'));
    if (signal?.aborted) abortar();
    else signal?.addEventListener('abort', abortar, { once: true });
  })) as unknown as FetchLike;
  return {
    chamadas,
    client: new PjeApiClient({ baseUrl: 'https://pje.trt2.jus.br', fetchFn, getCookieString: () => '' }),
  };
}

it.each([
  ['dados do processo', (id: number, client: PjeApiClient, signal: AbortSignal) => obterDadosProcesso(id, client, signal)],
  ['timeline', (id: number, client: PjeApiClient, signal: AbortSignal) => obterTimeline(id, { signal }, client)],
  ['tarefa mais recente', (id: number, client: PjeApiClient, signal: AbortSignal) => obterTarefaMaisRecente(id, client, signal)],
])('encaminha AbortSignal à leitura de %s', async (_nome, ler) => {
  const { chamadas, client } = clientPendente();
  const controller = new AbortController();
  const pendente = ler(5068538, client, controller.signal);
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0]?.signal).toBe(controller.signal);
  controller.abort();
  await expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
});

it('propaga cancelamento ao reconhecimento e aborta seus dois GET', async () => {
  const { chamadas, client } = clientPendente();
  const controller = new AbortController();
  const pendente = executarReconhecerRascunhoTimeline(5068538, client, {
    abrirAba: false,
    signal: controller.signal,
  });
  expect(chamadas).toHaveLength(2);
  expect(chamadas.map(c => c.signal)).toEqual([controller.signal, controller.signal]);
  controller.abort();
  await expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
});
