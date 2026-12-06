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
});
