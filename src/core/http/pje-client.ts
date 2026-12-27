import { detectarRegionalAtual } from '@/core/config/regionais';
import { normalizarTexto } from '@/core/utils/formatacao';

export { normalizarTexto };

export type FetchLike = typeof fetch;

export type PjeParamPrimitive = string | number | boolean | null | undefined;
export type PjeParamValue = PjeParamPrimitive | readonly PjeParamPrimitive[];

export interface PjeFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  params?: Record<string, PjeParamValue>;
  body?: unknown;
  headers?: Record<string, string>;
  grauInstancia?: 1 | 2;
  signal?: AbortSignal;
  cacheTtlMs?: number;
}

export interface UsuarioJwtPje {
  id: number;
  nome?: string;
  login?: string;
}

export interface PjeResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
  headers: Headers;
}

export interface EstatisticasCachePje {
  entradasAtivas: number;
  requisicoesEmVoo: number;
  cacheHits: number;
  coalescedHits: number;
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

export function extrairListaApi<T = unknown>(raw: unknown): T[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) return obj.resultado as T[];
    if (Array.isArray(obj.content)) return obj.content as T[];
    if ('id' in obj && obj.id) return [raw as T];
  }
  return [];
}

/**
 * O cookie do PJe-KZ pode ter case variado (`Xsrf-Token`, `XSRF-TOKEN`, `xsrf-token`),
 * enquanto o header é `X-XSRF-TOKEN`.
 */
export function obterXsrfToken(cookieStr = globalThis.document?.cookie ?? ''): string {
  for (const parte of cookieStr.split(';')) {
    const limpa = parte.trim();
    const eq = limpa.indexOf('=');
    if (eq === -1) continue;
    if (limpa.slice(0, eq).trim().toLowerCase() === 'xsrf-token') {
      return decodeURIComponent(limpa.slice(eq + 1));
    }
  }
  return '';
}

/**
 * Decodifica o payload JWT do cookie `access_token` (Base64URL), espelhando `_obterUsuarioJwt` do `api_engine.js`.
 */
export function obterUsuarioJwt(cookieStr = globalThis.document?.cookie ?? ''): UsuarioJwtPje | null {
  try {
    let tok = '';
    for (const parte of cookieStr.split(';')) {
      const limpa = parte.trim();
      const eq = limpa.indexOf('=');
      if (eq === -1) continue;
      if (limpa.slice(0, eq).trim().toLowerCase() === 'access_token') {
        tok = decodeURIComponent(limpa.slice(eq + 1));
        break;
      }
    }
    if (!tok) return null;
    const partes = tok.split('.');
    if (partes.length < 2 || !partes[1]) return null;
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(b64 + pad);
    let jsonStr = bin;
    try {
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      jsonStr = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch {
      jsonStr = bin;
    }
    const d = JSON.parse(jsonStr) as Record<string, unknown>;
    const uid = d.id ?? d.idUsuario ?? d.sub;
    if (uid === undefined || uid === null || !/^\d+$/.test(String(uid))) return null;
    return {
      id: Number(uid),
      nome: String(d.nome ?? d.nomeUsuario ?? d.name ?? ''),
      login: String(d.login ?? d.cpf ?? d.preferred_username ?? ''),
    };
  } catch {
    return null;
  }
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
  /** Capacidade máxima do cache de leitura LRU (padrão: 250). */
  maxCacheEntries?: number;
}

const MAX_CACHE_ENTRIES_PADRAO = 250;

export class PjeApiClient {
  private readonly baseUrl: string;
  private readonly grauInstancia: 1 | 2;
  private readonly fetchFn: FetchLike;
  private readonly getCookieString: () => string;
  private readonly maxCacheEntries: number;
  private readonly cacheLeitura = new Map<string, { expiraEm: number; resposta: PjeResponse<unknown> }>();
  private readonly inFlightGet = new Map<string, Promise<PjeResponse<unknown>>>();
  private cacheGeracao = 0;
  private cacheHits = 0;
  private coalescedHits = 0;

  constructor(cfg: PjeClientConfig = {}) {
    this.baseUrl = cfg.baseUrl ?? globalThis.location?.origin ?? 'https://pje.trt2.jus.br';
    this.grauInstancia = cfg.grauInstancia ?? detectarRegionalAtual().grauInstancia;
    this.fetchFn = cfg.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.getCookieString = cfg.getCookieString ?? (() => globalThis.document?.cookie ?? '');
    this.maxCacheEntries = Math.max(10, cfg.maxCacheEntries ?? MAX_CACHE_ENTRIES_PADRAO);
  }

  limparCacheLeitura(): void {
    this.cacheLeitura.clear();
    this.inFlightGet.clear();
    this.cacheGeracao += 1;
  }

  obterEstatisticasCache(): EstatisticasCachePje {
    return {
      entradasAtivas: this.cacheLeitura.size,
      requisicoesEmVoo: this.inFlightGet.size,
      cacheHits: this.cacheHits,
      coalescedHits: this.coalescedHits,
    };
  }

  obterUsuarioJwt(): UsuarioJwtPje | null {
    return obterUsuarioJwt(this.getCookieString());
  }

  private gravarCacheLru(chave: string, expiraEm: number, resposta: PjeResponse<unknown>): void {
    if (this.cacheLeitura.has(chave)) {
      this.cacheLeitura.delete(chave);
    }
    this.cacheLeitura.set(chave, { expiraEm, resposta });
    while (this.cacheLeitura.size > this.maxCacheEntries) {
      const maisAntiga = this.cacheLeitura.keys().next().value;
      if (maisAntiga === undefined) break;
      this.cacheLeitura.delete(maisAntiga);
    }
  }

  private clonarRespostaRasa<T>(r: PjeResponse<unknown>): PjeResponse<T> {
    return {
      ok: r.ok,
      status: r.status,
      data: r.data as T,
      headers: r.headers,
    };
  }

  async request<T = unknown>(path: string, opts: PjeFetchOptions = {}): Promise<PjeResponse<T>> {
    const method = (opts.method ?? 'GET').toUpperCase() as NonNullable<PjeFetchOptions['method']>;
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
        if (v === undefined || v === null) continue;
        if (Array.isArray(v)) {
          for (const item of v) {
            if (item !== undefined && item !== null) {
              url.searchParams.append(k, String(item));
            }
          }
        } else {
          url.searchParams.append(k, String(v));
        }
      }
    }

    const grau = opts.grauInstancia ?? this.grauInstancia;
    const isMutation =
      method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
    if (isMutation) {
      this.limparCacheLeitura();
    }

    const cacheTtlMs =
      method === 'GET' && opts.cacheTtlMs && opts.cacheTtlMs > 0 && !opts.signal?.aborted
        ? opts.cacheTtlMs
        : 0;
    const chaveCache = `${grau}:${url.toString()}`;
    const geracaoInicio = this.cacheGeracao;

    if (cacheTtlMs > 0) {
      const entrada = this.cacheLeitura.get(chaveCache);
      if (entrada) {
        if (Date.now() < entrada.expiraEm) {
          // Promove entrada no LRU
          this.cacheLeitura.delete(chaveCache);
          this.cacheLeitura.set(chaveCache, entrada);
          this.cacheHits += 1;
          return this.clonarRespostaRasa<T>(entrada.resposta);
        }
        this.cacheLeitura.delete(chaveCache);
      }
    }

    // Coalescência de requisições GET idênticas em voo (evita tempestade de chamadas simultâneas no PJe)
    const temHeadersCustom = Boolean(opts.headers && Object.keys(opts.headers).length > 0);
    const podeCoalescer = method === 'GET' && !opts.signal && !temHeadersCustom;
    if (podeCoalescer) {
      const emVoo = this.inFlightGet.get(chaveCache);
      if (emVoo) {
        this.coalescedHits += 1;
        const respostaCompartilhada = await emVoo;
        if (cacheTtlMs > 0 && geracaoInicio === this.cacheGeracao) {
          this.gravarCacheLru(chaveCache, Date.now() + cacheTtlMs, respostaCompartilhada);
        }
        return this.clonarRespostaRasa<T>(respostaCompartilhada);
      }
    }

    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      'X-Grau-Instancia': String(grau),
      ...opts.headers,
    };

    const xsrf = obterXsrfToken(this.getCookieString());
    if (xsrf && !Object.keys(headers).some((k) => k.toLowerCase() === 'x-xsrf-token')) {
      headers['X-XSRF-TOKEN'] = xsrf;
    }

    const temContentType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
    const isWriteMethod = method === 'POST' || method === 'PUT' || method === 'PATCH';

    let body: BodyInit | undefined;
    if (opts.body !== undefined) {
      if (opts.body instanceof FormData) {
        body = opts.body;
      } else if (typeof opts.body === 'string') {
        if (isWriteMethod && !temContentType) {
          headers['Content-Type'] = 'application/json';
        }
        body = opts.body;
      } else {
        if (!temContentType) {
          headers['Content-Type'] = 'application/json';
        }
        body = JSON.stringify(opts.body);
      }
    } else if (isWriteMethod && !temContentType) {
      headers['Content-Type'] = 'application/json';
    }

    const executarFetch = async (): Promise<PjeResponse<T>> => {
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
          if (
            contentType.includes('application/json') ||
            rawText.trim().startsWith('{') ||
            rawText.trim().startsWith('[')
          ) {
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
          (typeof data === 'object' &&
            data !== null &&
            'mensagem' in data &&
            String((data as { mensagem: unknown }).mensagem)) ||
          `HTTP ${res.status} em ${method} ${url.pathname}`;
        throw new PjeHttpError(msg, res.status, url.toString(), data);
      }

      const resposta: PjeResponse<T> = {
        ok: true,
        status: res.status,
        data: data as T,
        headers: res.headers,
      };

      if (cacheTtlMs > 0 && !opts.signal?.aborted && geracaoInicio === this.cacheGeracao) {
        this.gravarCacheLru(chaveCache, Date.now() + cacheTtlMs, resposta);
      }

      return resposta;
    };

    if (!podeCoalescer) {
      return executarFetch();
    }

    const promessa = executarFetch();
    this.inFlightGet.set(chaveCache, promessa);
    try {
      return await promessa;
    } finally {
      if (this.inFlightGet.get(chaveCache) === promessa) {
        this.inFlightGet.delete(chaveCache);
      }
    }
  }
}

export const pjeClientPadrao = new PjeApiClient();
