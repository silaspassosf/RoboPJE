export interface GmXhrDetails {
  method: string;
  url: string;
  headers?: Record<string, string>;
  data?: string | FormData | Blob | ArrayBuffer;
  responseType?: 'text' | 'arraybuffer' | 'blob' | 'json';
  timeout?: number;
  anonymous?: boolean;
  onload?: (res: GmHttpRawResponse) => void;
  onerror?: (err: unknown) => void;
  ontimeout?: () => void;
}

export type GmXhrFn = (details: GmXhrDetails) => void;

declare const unsafeWindow: Window | undefined;
declare const GM_setClipboard:
  | ((data: string, info?: string | { type?: string; mimetype?: string }) => void)
  | undefined;
declare const GM_xmlhttpRequest: GmXhrFn | undefined;

export interface GmHttpRawResponse {
  status: number;
  statusText?: string;
  responseText?: string;
  response?: unknown;
  responseHeaders?: string;
  finalUrl?: string;
}

export interface GmHttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';
  url: string;
  headers?: Record<string, string>;
  data?: string | FormData | Blob | ArrayBuffer;
  responseType?: 'text' | 'arraybuffer' | 'blob' | 'json';
  timeoutMs?: number;
  anonymous?: boolean;
}

/**
 * Resolve `GM_xmlhttpRequest` (ou `GM.xmlHttpRequest`) no escopo léxico do sandbox Tampermonkey
 * ou em `globalThis`, retornando `null` quando indisponível.
 */
export function obterGmXhr(): GmXhrFn | null {
  try {
    if (typeof GM_xmlhttpRequest === 'function') {
      return GM_xmlhttpRequest;
    }
  } catch {
    // ambiente sem GM_xmlhttpRequest léxico
  }
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrFn;
    GM?: { xmlHttpRequest?: GmXhrFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

/**
 * Retorna a janela real da página (`unsafeWindow` no Tampermonkey, fallback `window`),
 * evitando que acessos a globais da página (jQuery, Chosen, Angular, pdfjsLib) falhem no sandbox.
 */
export function obterPageWin<T extends Window = Window>(): T {
  try {
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
      return unsafeWindow as unknown as T;
    }
  } catch {
    // ambiente sem unsafeWindow
  }
  return window as unknown as T;
}

/**
 * Executa requisição HTTP cross-origin via `GM_xmlhttpRequest` (quando disponível)
 * com fallback para `fetch` em ambientes de teste/same-origin.
 */
export async function gmRequest(opts: GmHttpRequestOptions): Promise<GmHttpRawResponse> {
  const method = opts.method ?? 'GET';
  const timeout = opts.timeoutMs ?? 20_000;
  const gmXhr = obterGmXhr();

  if (gmXhr) {
    return new Promise<GmHttpRawResponse>((resolve, reject) => {
      try {
        gmXhr({
          method,
          url: opts.url,
          headers: opts.headers,
          data: opts.data,
          responseType: opts.responseType,
          timeout,
          anonymous: opts.anonymous,
          onload: (res) => resolve(res),
          onerror: (err) => reject(new Error(`GM_xmlhttpRequest erro em ${opts.url}: ${String(err)}`)),
          ontimeout: () => reject(new Error(`GM_xmlhttpRequest timeout (${timeout}ms) em ${opts.url}`)),
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
  try {
    const res = await fetch(opts.url, {
      method,
      headers: opts.headers,
      body: opts.data as BodyInit | undefined,
      credentials: opts.anonymous ? 'omit' : 'include',
      signal: controller?.signal,
    });
    if (opts.responseType === 'arraybuffer') {
      const buf = await res.arrayBuffer();
      return { status: res.status, statusText: res.statusText, response: buf, finalUrl: res.url };
    }
    if (opts.responseType === 'blob') {
      const blob = await res.blob();
      return { status: res.status, statusText: res.statusText, response: blob, finalUrl: res.url };
    }
    const text = await res.text();
    let parsed: unknown = text;
    if (opts.responseType === 'json') {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    return {
      status: res.status,
      statusText: res.statusText,
      responseText: text,
      response: parsed,
      finalUrl: res.url,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Copia texto plano ou HTML rico para a área de transferência usando
 * `GM_setClipboard` → `navigator.clipboard` → `execCommand('copy')`.
 */
export async function copiarParaClipboard(
  conteudo: string | { texto: string; html?: string },
): Promise<boolean> {
  const texto = typeof conteudo === 'string' ? conteudo : conteudo.texto;
  const html = typeof conteudo === 'string' ? undefined : conteudo.html;

  if (typeof GM_setClipboard === 'function') {
    try {
      if (html) {
        GM_setClipboard(html, 'html');
      } else {
        GM_setClipboard(texto, 'text');
      }
      return true;
    } catch {
      // segue para fallback
    }
  }

  try {
    if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([texto], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // segue para fallback execCommand
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Resolve uma biblioteca externa carregada via `@require` no sandbox Tampermonkey ou na página
 * (ex.: `pdfjsLib`, `PDFLib`, `Tesseract`).
 */
export function obterGlobalExterno<T = unknown>(nome: string): T | null {
  const g = globalThis as Record<string, unknown>;
  if (g[nome]) return g[nome] as T;
  try {
    const w = window as unknown as Record<string, unknown>;
    if (w[nome]) return w[nome] as T;
  } catch {
    // ignorado
  }
  try {
    const pw = obterPageWin() as unknown as Record<string, unknown>;
    if (pw[nome]) return pw[nome] as T;
  } catch {
    // ignorado
  }
  return null;
}
