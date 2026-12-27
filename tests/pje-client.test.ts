import { describe, expect, it, vi } from 'vitest';
import {
  PjeApiClient,
  PjeHttpError,
  extrairIdProcessoDaUrl,
  obterXsrfToken,
} from '@/core/http/pje-client';

describe('PjeApiClient', () => {
  it('envia X-XSRF-TOKEN (lido de Xsrf-Token case-sensitive), X-Grau-Instancia e credentials include', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: 123456, numero: '0000001-00.2025.5.02.0001' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      grauInstancia: 1,
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'foo=bar; Xsrf-Token=abc-123-xyz; outro=1',
    });

    const res = await client.request<{ id: number }>('/pje-comum-api/api/processos/id/123456', {
      params: { maisRecente: true },
    });

    expect(res.data.id).toBe(123456);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://pje.trt2.jus.br/pje-comum-api/api/processos/id/123456?maisRecente=true');
    expect(init.credentials).toBe('include');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-XSRF-TOKEN']).toBe('abc-123-xyz');
    expect(headers['X-Grau-Instancia']).toBe('1');
  });

  it('trata resposta 204 No Content sem tentar fazer JSON.parse', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    const res = await client.request('/pje-gigs-api/api/atividade/999', { method: 'DELETE' });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(204);
    expect(res.data).toBeNull();
  });

  it('lança PjeHttpError com mensagem da API em respostas 4xx/5xx', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ mensagem: 'Tarefa bloqueada por outro usuário' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    await expect(client.request('/pje-comum-api/api/processos/id/1/tarefas/503/', { method: 'PUT' })).rejects.toThrow(
      PjeHttpError,
    );
  });

  it('extrai idProcesso de URLs do PJe-KZ e token XSRF de cookies', () => {
    expect(extrairIdProcessoDaUrl('https://pje.trt2.jus.br/pjekz/processo/987654/detalhe')).toBe(987654);
    expect(extrairIdProcessoDaUrl('https://pje.trt2.jus.br/pjekz/painel/global/todos')).toBeNull();
    expect(obterXsrfToken('a=1; Xsrf-Token=tok%2F42')).toBe('tok/42');
  });

  it('reutiliza resposta GET em cache dentro do TTL evitando segunda chamada fetchFn', async () => {
    let seq = 0;
    const fetchMock = vi.fn(async () => {
      seq += 1;
      return new Response(JSON.stringify({ seq, itens: ['a'] }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-custom': 'ok' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      grauInstancia: 1,
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));

      const r1 = await client.request<{ seq: number; itens: string[] }>('/pje-comum-api/api/processos/id/1', {
        params: { aba: 'resumo' },
        cacheTtlMs: 5000,
      });
      vi.advanceTimersByTime(4999);
      const r2 = await client.request<{ seq: number; itens: string[] }>('/pje-comum-api/api/processos/id/1', {
        params: { aba: 'resumo' },
        cacheTtlMs: 5000,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(r2).not.toBe(r1);
      expect(r2.ok).toBe(r1.ok);
      expect(r2.status).toBe(r1.status);
      expect(r2.data).toBe(r1.data);
      expect(r2.headers).toBe(r1.headers);

      // Grau diferente não colide no cache
      const rOutroGrau = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/1', {
        params: { aba: 'resumo' },
        grauInstancia: 2,
        cacheTtlMs: 5000,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(rOutroGrau.data.seq).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('realiza miss após expirar o TTL do cache', async () => {
    let seq = 0;
    const fetchMock = vi.fn(async () => {
      seq += 1;
      return new Response(JSON.stringify({ seq }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T12:00:00.000Z'));

      const r1 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/2', {
        cacheTtlMs: 1000,
      });
      expect(r1.data.seq).toBe(1);

      vi.advanceTimersByTime(1000);
      const r2 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/2', {
        cacheTtlMs: 1000,
      });
      expect(r2.data.seq).toBe(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalida o cache automaticamente ao executar escrita (POST, PATCH, DELETE) e via limparCacheLeitura()', async () => {
    let seq = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        seq += 1;
        return new Response(JSON.stringify({ seq }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    for (const method of ['POST', 'PATCH', 'DELETE'] as const) {
      const antes = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/3', {
        cacheTtlMs: 60_000,
      });
      const emCache = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/3', {
        cacheTtlMs: 60_000,
      });
      expect(emCache.data.seq).toBe(antes.data.seq);

      await client.request('/pje-comum-api/api/qualquer-mutacao', { method });

      const depois = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/3', {
        cacheTtlMs: 60_000,
      });
      expect(depois.data.seq).toBe(antes.data.seq + 1);
    }

    const antesManual = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/3', {
      cacheTtlMs: 60_000,
    });
    client.limparCacheLeitura();
    const depoisManual = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/3', {
      cacheTtlMs: 60_000,
    });
    expect(depoisManual.data.seq).toBe(antesManual.data.seq + 1);
  });

  it('mantém comportamento original (sem cachear) quando cacheTtlMs não é informado ou <= 0', async () => {
    let seq = 0;
    const fetchMock = vi.fn(async () => {
      seq += 1;
      return new Response(JSON.stringify({ seq }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    const r1 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4');
    const r2 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4');
    const r3 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4', { cacheTtlMs: 0 });
    const r4 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4', { cacheTtlMs: 5000 });
    // Se r1/r2/r3 não cachearam, r4 ainda precisa ir à rede; já r5 deve usar cache de r4
    const r5 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4', { cacheTtlMs: 5000 });
    // Chamada sem cacheTtlMs também não lê do cache povoado por r4
    const r6 = await client.request<{ seq: number }>('/pje-comum-api/api/processos/id/4');

    expect(r1.data.seq).toBe(1);
    expect(r2.data.seq).toBe(2);
    expect(r3.data.seq).toBe(3);
    expect(r4.data.seq).toBe(4);
    expect(r5.data.seq).toBe(4);
    expect(r6.data.seq).toBe(5);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('coalesce chamadas GET simultâneas idênticas em uma única requisição de rede', async () => {
    let resolverFetch!: (r: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolverFetch = resolve;
        }),
    );

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
    });

    const p1 = client.request<{ ok: number }>('/pje-comum-api/api/processos/id/99', {
      cacheTtlMs: 3000,
    });
    const p2 = client.request<{ ok: number }>('/pje-comum-api/api/processos/id/99', {
      cacheTtlMs: 3000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(client.obterEstatisticasCache().coalescedHits).toBe(1);

    resolverFetch(
      new Response(JSON.stringify({ ok: 42 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.data.ok).toBe(42);
    expect(r2.data.ok).toBe(42);
    expect(r1).not.toBe(r2);
    expect(client.obterEstatisticasCache().requisicoesEmVoo).toBe(0);
  });

  it('respeita capacidade máxima LRU do cache de leitura (sem vazamento de memória)', async () => {
    let seq = 0;
    const fetchMock = vi.fn(async () => {
      seq += 1;
      return new Response(JSON.stringify({ seq }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => '',
      maxCacheEntries: 10,
    });

    for (let i = 1; i <= 15; i++) {
      await client.request(`/pje-comum-api/api/processos/id/${i}`, { cacheTtlMs: 60_000 });
    }
    expect(client.obterEstatisticasCache().entradasAtivas).toBe(10);

    // O item 1 foi expulso pelo LRU e precisa ir à rede; o item 15 segue em cache
    const callsAntes = fetchMock.mock.calls.length;
    await client.request('/pje-comum-api/api/processos/id/15', { cacheTtlMs: 60_000 });
    expect(fetchMock).toHaveBeenCalledTimes(callsAntes);
    await client.request('/pje-comum-api/api/processos/id/1', { cacheTtlMs: 60_000 });
    expect(fetchMock).toHaveBeenCalledTimes(callsAntes + 1);
  });
});
