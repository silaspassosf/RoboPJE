import { expect, it, vi } from 'vitest';
import { PjeApiClient, type FetchLike } from '@/core/http/pje-client';
import { obterDadosProcesso, obterTimeline } from '@/pje-api/processo';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import {
  executarReconhecerRascunhoTimeline,
  lerTarefaProcesso,
  registrarListenerRascunhosDetectados,
} from '@/robo/regras-extras';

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

it('propaga cancelamento em chamada direta de lerTarefaProcesso', async () => {
  const { chamadas, client } = clientPendente();
  const controller = new AbortController();
  const pendente = lerTarefaProcesso(5068538, client, controller.signal);
  expect(chamadas).toHaveLength(2);
  controller.abort();
  await expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
});

it('aborta na 2ª fase (precisaTarefa === true) sem notificar listeners', async () => {
  const controller = new AbortController();
  const listener = vi.fn();
  const removerListener = registrarListenerRascunhosDetectados(listener);
  let sinalizarTarefas!: () => void;
  const tarefasIniciada = new Promise<void>(resolve => {
    sinalizarTarefas = resolve;
  });

  const fetchFn: FetchLike = vi.fn((input, init) => {
    const url = String(input);
    if (url.includes('/timeline')) {
      return Promise.resolve(
        new Response(JSON.stringify([{ id: 10, tipo: 'Despacho' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    if (url.includes('/minuta/A/metadados')) {
      return Promise.resolve(new Response('{}', { status: 404 }));
    }
    if (url.includes('/tarefas')) {
      sinalizarTarefas();
      return new Promise<Response>((_resolve, reject) => {
        const sig = init?.signal;
        const abortar = () => reject(new DOMException('Leitura cancelada', 'AbortError'));
        if (sig?.aborted) abortar();
        else sig?.addEventListener('abort', abortar, { once: true });
      });
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  }) as unknown as FetchLike;

  const client = new PjeApiClient({ baseUrl: 'https://pje.trt2.jus.br', fetchFn, getCookieString: () => '' });

  try {
    const pendente = executarReconhecerRascunhoTimeline(5068538, client, {
      abrirAba: false,
      signal: controller.signal,
    });
    await tarefasIniciada;
    controller.abort();
    await expect(pendente).rejects.toMatchObject({ name: 'AbortError' });
    expect(listener).not.toHaveBeenCalled();
  } finally {
    removerListener();
  }
});

it('não consulta GET /api/processos/id/{id} ao reconhecer rascunho de Despacho', async () => {
  const paths: string[] = [];
  const fetchFn: FetchLike = vi.fn((input) => {
    const url = String(input);
    paths.push(new URL(url).pathname);
    if (url.includes('/timeline')) {
      return Promise.resolve(
        new Response(JSON.stringify([{ id: 10, tipo: 'Despacho', titulo: 'Despacho' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    if (url.includes('/minuta/A/metadados')) {
      return Promise.resolve(new Response('{}', { status: 404 }));
    }
    if (url.includes('/tarefas')) {
      return Promise.resolve(
        new Response(
          JSON.stringify([{ idTarefa: 503, nomeTarefa: 'Elaborar despacho', caminhoRecursoTarefa: 'minutar' }]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  }) as unknown as FetchLike;

  const client = new PjeApiClient({ baseUrl: 'https://pje.trt2.jus.br', fetchFn, getCookieString: () => '' });
  const res = await executarReconhecerRascunhoTimeline(5068538, client, { abrirAba: false });
  expect(res.encontrado).toBe(true);
  expect(res.principal?.url).toContain('/tarefa/503/minutar');
  expect(paths.some((p) => p.endsWith('/tarefas'))).toBe(true);
  expect(paths.some((p) => /\/api\/processos\/id\/\d+$/.test(p))).toBe(false);
});

it('encaminha cacheTtlMs em obterDadosProcesso e obterTimeline (hit no TTL, miss após expirar e bypass no abort)', async () => {
  let seqDados = 0;
  let seqTl = 0;
  const fetchFn: FetchLike = vi.fn((input, init) => {
    if (init?.signal?.aborted) {
      return Promise.reject(new DOMException('Leitura cancelada', 'AbortError'));
    }
    const url = String(input);
    if (url.includes('/timeline')) {
      seqTl += 1;
      return Promise.resolve(
        new Response(JSON.stringify([{ id: seqTl }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    seqDados += 1;
    return Promise.resolve(
      new Response(JSON.stringify({ id: 5068538, numero: String(seqDados) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  }) as unknown as FetchLike;

  const client = new PjeApiClient({
    baseUrl: 'https://pje.trt2.jus.br',
    fetchFn,
    getCookieString: () => '',
  });

  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));

    // obterDadosProcesso: miss -> hit dentro do TTL -> miss após expirar
    const d1 = await obterDadosProcesso(5068538, client, undefined, { cacheTtlMs: 3000 });
    vi.advanceTimersByTime(2999);
    const d2 = await obterDadosProcesso(5068538, client, undefined, { cacheTtlMs: 3000 });
    expect(d1.numero).toBe('1');
    expect(d2.numero).toBe('1');
    expect(seqDados).toBe(1);

    vi.advanceTimersByTime(1);
    const d3 = await obterDadosProcesso(5068538, client, undefined, { cacheTtlMs: 3000 });
    expect(d3.numero).toBe('2');
    expect(seqDados).toBe(2);

    // obterTimeline: miss -> hit dentro do TTL -> miss após expirar
    const t1 = await obterTimeline(5068538, { buscarDocumentos: true, cacheTtlMs: 3000 }, client);
    vi.advanceTimersByTime(2999);
    const t2 = await obterTimeline(5068538, { buscarDocumentos: true, cacheTtlMs: 3000 }, client);
    expect(t1).toEqual([{ id: 1 }]);
    expect(t2).toEqual([{ id: 1 }]);
    expect(seqTl).toBe(1);

    vi.advanceTimersByTime(1);
    const t3 = await obterTimeline(5068538, { buscarDocumentos: true, cacheTtlMs: 3000 }, client);
    expect(t3).toEqual([{ id: 2 }]);
    expect(seqTl).toBe(2);

    // Sinal já abortado faz bypass do cache mesmo dentro do TTL e propaga AbortError
    const controller = new AbortController();
    controller.abort();
    await expect(
      obterDadosProcesso(5068538, client, controller.signal, { cacheTtlMs: 3000 }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      obterTimeline(5068538, { buscarDocumentos: true, signal: controller.signal, cacheTtlMs: 3000 }, client),
    ).rejects.toMatchObject({ name: 'AbortError' });
  } finally {
    vi.useRealTimers();
  }

  // Abort em voo durante miss com cacheTtlMs não grava cache nem impede próxima leitura
  const { chamadas, client: clientPend } = clientPendente();
  const c2 = new AbortController();
  const pDados = obterDadosProcesso(5068538, clientPend, c2.signal, { cacheTtlMs: 3000 });
  const pTl = obterTimeline(5068538, { signal: c2.signal, cacheTtlMs: 3000 }, clientPend);
  expect(chamadas).toHaveLength(2);
  c2.abort();
  await expect(pDados).rejects.toMatchObject({ name: 'AbortError' });
  await expect(pTl).rejects.toMatchObject({ name: 'AbortError' });
});
