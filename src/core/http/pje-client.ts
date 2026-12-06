import { detectarRegionalAtual } from '@/core/config/regionais';

export type FetchLike = typeof fetch;

export interface PjeFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  params?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  grauInstancia?: 1 | 2;
  signal?: AbortSignal;
}

export interface PjeResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
  headers: Headers;
}

export class PjeHttpError extends Error {
  readonly status: number;
  readonly url: string;
  readonly payload: unknown;

  constructor(message: string, status: number, url: string, payload?: unknown) {
    super(message);
    this.name = 'PjeHttpError';
    this.status = status;
    this.url = url;
    this.payload = payload;
  }
}

export function normalizarTexto(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function lerCookie(nome: string, cookieStr = globalThis.document?.cookie ?? ''): string {
  const prefixo = `${nome}=`;
  for (const parte of cookieStr.split(';')) {
    const limpa = parte.trim();
    if (limpa.startsWith(prefixo)) {
      return decodeURIComponent(limpa.slice(prefixo.length));
    }
  }
  return '';
}

/**
 * O cookie do PJe-KZ tem case misto (`Xsrf-Token`), enquanto o header é `X-XSRF-TOKEN`.
 */
export function obterXsrfToken(cookieStr?: string): string {
  return lerCookie('Xsrf-Token', cookieStr) || lerCookie('XSRF-TOKEN', cookieStr);
}

export function extrairIdProcessoDaUrl(href = globalThis.location?.href ?? ''): number | null {
  const m = href.match(/\/processo\/(\d+)\b/i);
  if (!m?.[1]) return null;
  const id = Number(m[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export interface PjeClientConfig {
  baseUrl?: string;
  grauInstancia?: 1 | 2;
  fetchFn?: FetchLike;
  getCookieString?: () => string;
}

export class PjeApiClient {
  private readonly baseUrl: string;
  private readonly grauInstancia: 1 | 2;
  private readonly fetchFn: FetchLike;
  private readonly getCookieString: () => string;

  constructor(cfg: PjeClientConfig = {}) {
    this.baseUrl = cfg.baseUrl ?? globalThis.location?.origin ?? 'https://pje.trt2.jus.br';
    this.grauInstancia = cfg.grauInstancia ?? detectarRegionalAtual().grauInstancia;
    this.fetchFn = cfg.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.getCookieString = cfg.getCookieString ?? (() => globalThis.document?.cookie ?? '');
  }

  async request<T = unknown>(path: string, opts: PjeFetchOptions = {}): Promise<PjeResponse<T>> {
    const method = opts.method ?? 'GET';
    const baseOrigin = new URL(this.baseUrl).origin;
    const url = new URL(path.startsWith('http') ? path : `${this.baseUrl}${path}`);
    if (url.origin !== baseOrigin) {
      throw new PjeHttpError(
        `Bloqueado por política same-origin: ${url.origin} difere de ${baseOrigin}`,
        403,
        url.toString(),
      );
    }

    if (opts.params) {
      for (const [k, v] of Object.entries(opts.params)) {
        if (v !== undefined && v !== null) {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      'X-Grau-Instancia': String(opts.grauInstancia ?? this.grauInstancia),
      ...opts.headers,
    };

    const xsrf = obterXsrfToken(this.getCookieString());
    if (xsrf) {
      headers['X-XSRF-TOKEN'] = xsrf;
    }

    let body: BodyInit | undefined;
    if (opts.body !== undefined) {
      if (typeof opts.body === 'string' || opts.body instanceof FormData) {
        body = opts.body;
      } else {
        headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
        body = JSON.stringify(opts.body);
      }
    }

    const res = await this.fetchFn(url.toString(), {
      method,
      credentials: 'include',
      headers,
      body,
      signal: opts.signal,
    });

    let data: unknown = null;
    if (res.status !== 204) {
      const contentType = res.headers.get('content-type') ?? '';
      const rawText = await res.text();
      if (rawText) {
        if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
          try {
            data = JSON.parse(rawText);
          } catch {
            data = rawText;
          }
        } else {
          data = rawText;
        }
      }
    }

    if (!res.ok) {
      const msg =
        (typeof data === 'object' && data !== null && 'mensagem' in data && String((data as { mensagem: unknown }).mensagem)) ||
        `HTTP ${res.status} em ${method} ${url.pathname}`;
      throw new PjeHttpError(msg, res.status, url.toString(), data);
    }

    return {
      ok: true,
      status: res.status,
      data: data as T,
      headers: res.headers,
    };
  }
}

export const pjeClientPadrao = new PjeApiClient();
