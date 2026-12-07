import { secureStorage } from '@/core/storage/store';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;
declare const GM_getValue: (<T>(key: string, defaultValue?: T) => T) | undefined;
declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare const GM_addValueChangeListener:
  | ((
      key: string,
      cb: (name: string, oldVal: unknown, newVal: unknown, remote: boolean) => void,
    ) => unknown)
  | undefined;
declare const GM_removeValueChangeListener: ((listenerId: unknown) => void) | undefined;
declare const GM_setClipboard: ((data: string, info?: string | { type?: string; mimetype?: string }) => void) | undefined;
declare const GM_xmlhttpRequest:
  | ((details: {
      method: string;
      url: string;
      headers?: Record<string, string>;
      data?: string;
      anonymous?: boolean;
      timeout?: number;
      onload?: (resp: { status: number; responseText?: string }) => void;
      onerror?: (err: unknown) => void;
      ontimeout?: () => void;
    }) => void)
  | undefined;

export const CHAVE_SISB_TOKEN = 'pjetools_sisbajud_token';
export const CHAVE_SISB_TOKEN_REQ = 'pjetools_sisbajud_token_req';
export const CHAVE_SISB_TOKEN_RESP = 'pjetools_sisbajud_token_resp';
export const CHAVE_SISB_SERIES_REQ = 'pjetools_sisbajud_series_req';
export const CHAVE_SISB_SERIES_RESP = 'pjetools_sisbajud_series_resp';
export const CHAVE_SISB_API_REQ = 'pjetools_sisbajud_api_req';
export const CHAVE_SISB_API_RESP = 'pjetools_sisbajud_api_resp';
export const CHAVE_SISB_DADOS_PROXY_REQ = 'pjetools_sisb_dados_api_req';
export const CHAVE_SISB_DADOS_PROXY_RESP = 'pjetools_sisb_dados_api_resp';

export const SISBAJUD_ORIGIN_PADRAO = 'https://sisbajud.pdpj.jus.br';

export interface JwtPayloadSisbajud {
  exp?: number;
  sub?: string;
  cpf?: string;
  preferred_username?: string;
  name?: string;
  nome?: string;
  [chave: string]: unknown;
}

export interface SisbajudHttpResult<T = unknown> {
  ok: boolean;
  status: number;
  text: string;
  data: T | null;
}

export interface RequisitarApiSisbajudOpcoes {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  token?: string;
  body?: unknown;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
  priorizarAba?: boolean;
}

function getPageWin(): Window & Record<string, unknown> {
  return (
    typeof unsafeWindow !== 'undefined'
      ? unsafeWindow
      : (globalThis as unknown as Window & Record<string, unknown>)
  ) as Window & Record<string, unknown>;
}

export function ehHostSisbajud(hostname = globalThis.location?.hostname ?? ''): boolean {
  return /^sisbajud\.(pdpj|cnj)\.jus\.br$/i.test(hostname);
}

export function limparTokenSisbajud(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/^"+|"+$/g, '')
    .trim();
}

export function decodificarJwtSisbajud(token: string): JwtPayloadSisbajud | null {
  try {
    const limpo = limparTokenSisbajud(token);
    const partes = limpo.split('.');
    if (partes.length < 2 || !partes[1]) return null;
    let b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    return JSON.parse(atob(b64)) as JwtPayloadSisbajud;
  } catch {
    return null;
  }
}

export function expDoJwtSisbajud(token: string): number {
  const payload = decodificarJwtSisbajud(token);
  return Number(payload?.exp ?? 0) || 0;
}

export function tokenSisbajudExpirado(token: string, agoraMs = Date.now()): boolean {
  const limpo = limparTokenSisbajud(token);
  if (!limpo) return true;
  const exp = expDoJwtSisbajud(limpo);
  return Boolean(exp && exp * 1000 < agoraMs);
}

/**
 * Lê o JWT diretamente dos storages da página SISBAJUD (`unsafeWindow.localStorage` e `window.localStorage`).
 */
export function lerTokenSisbajudDoStorageDaPagina(): string {
  const pageWin = getPageWin();
  const storages: Storage[] = [];
  try {
    const uls = pageWin.localStorage as Storage | undefined;
    if (uls) storages.push(uls);
  } catch {
    // Ignora
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage && !storages.includes(window.localStorage)) {
      storages.push(window.localStorage);
    }
  } catch {
    // Ignora
  }
  try {
    if (typeof sessionStorage !== 'undefined') storages.push(sessionStorage);
  } catch {
    // Ignora
  }

  for (const st of storages) {
    try {
      const direto = limparTokenSisbajud(
        st.getItem('sisbajud-token') || st.getItem('LS.sisbajud-token') || '',
      );
      if (direto) return direto;
    } catch {
      // Ignora
    }
  }

  for (const st of storages) {
    try {
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i);
        if (!k) continue;
        const v = st.getItem(k) || '';
        const m = v.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/);
        if (m?.[0]) return m[0];
      }
    } catch {
      // Ignora
    }
  }
  return '';
}

export function lerTokenSisbajudSalvo(): string {
  const deGm = limparTokenSisbajud(secureStorage.get<string>(CHAVE_SISB_TOKEN, ''));
  if (deGm) return deGm;
  if (ehHostSisbajud()) {
    return lerTokenSisbajudDoStorageDaPagina();
  }
  try {
    if (typeof GM_getValue === 'function') {
      const val = limparTokenSisbajud(GM_getValue<string>(CHAVE_SISB_TOKEN, ''));
      if (val) return val;
    }
  } catch {
    // Ignora
  }
  return '';
}

export function salvarTokenSisbajud(token: string): void {
  const limpo = limparTokenSisbajud(token);
  if (!limpo) return;
  secureStorage.set(CHAVE_SISB_TOKEN, limpo);
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(CHAVE_SISB_TOKEN, limpo);
    }
  } catch {
    // Ignora
  }
}

export function pedirTokenParaAbaSisbajud(timeoutMs = 1800): Promise<string> {
  return new Promise((resolve) => {
    if (typeof GM_setValue !== 'function' || typeof GM_addValueChangeListener !== 'function') {
      resolve(lerTokenSisbajudSalvo());
      return;
    }
    const reqId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let resolvido = false;
    let listenerRespId: unknown = null;
    let listenerTokId: unknown = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finalizar = (val: unknown) => {
      if (resolvido) return;
      resolvido = true;
      if (timer !== null) clearTimeout(timer);
      try {
        if (typeof GM_removeValueChangeListener === 'function') {
          if (listenerRespId != null) GM_removeValueChangeListener(listenerRespId);
          if (listenerTokId != null) GM_removeValueChangeListener(listenerTokId);
        }
      } catch {
        // Ignora
      }
      resolve(limparTokenSisbajud(val));
    };

    listenerRespId = GM_addValueChangeListener(CHAVE_SISB_TOKEN_RESP, (_n, _o, newVal) => {
      const nv = newVal as { id?: string; token?: string } | null;
      if (nv && nv.id === reqId) finalizar(nv.token ?? '');
    });

    listenerTokId = GM_addValueChangeListener(CHAVE_SISB_TOKEN, (_n, _o, newVal) => {
      const limpo = limparTokenSisbajud(newVal);
      if (limpo) finalizar(limpo);
    });

    timer = setTimeout(() => {
      finalizar(lerTokenSisbajudSalvo());
    }, timeoutMs);

    GM_setValue(CHAVE_SISB_TOKEN_REQ, { id: reqId, ts: Date.now() });
  });
}

function parseJsonSafe<T>(text: string): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function fetchSameOriginSisbajud<T = unknown>(
  method: string,
  url: string,
  token: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<SisbajudHttpResult<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extraHeaders,
  };
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
  }
  const tok = limparTokenSisbajud(token);
  if (tok) headers.Authorization = `Bearer ${tok}`;

  const caminho = url.replace(/^https?:\/\/[^/]+/, '');
  const fullUrl = ehHostSisbajud() ? `${location.origin}${caminho}` : url;

  const r = await fetch(fullUrl, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  return {
    ok: r.ok,
    status: r.status,
    text,
    data: parseJsonSafe<T>(text),
  };
}

export function requisitarSeriesViaAbaSisbajud(
  url: string,
  timeoutMs = 8000,
): Promise<SisbajudHttpResult<unknown> | null> {
  return new Promise((resolve) => {
    if (typeof GM_setValue !== 'function' || typeof GM_addValueChangeListener !== 'function') {
      resolve(null);
      return;
    }
    const reqId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let resolvido = false;
    let listenerId: unknown = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finalizar = (val: SisbajudHttpResult<unknown> | null) => {
      if (resolvido) return;
      resolvido = true;
      if (timer !== null) clearTimeout(timer);
      try {
        if (listenerId != null && typeof GM_removeValueChangeListener === 'function') {
          GM_removeValueChangeListener(listenerId);
        }
      } catch {
        // Ignora
      }
      resolve(val);
    };

    listenerId = GM_addValueChangeListener(CHAVE_SISB_SERIES_RESP, (_n, _o, newVal) => {
      const nv = newVal as { id?: string; status?: number; texto?: string } | null;
      if (nv && nv.id === reqId) {
        const status = Number(nv.status ?? 0);
        const text = String(nv.texto ?? '');
        finalizar({
          ok: status >= 200 && status < 300,
          status,
          text,
          data: parseJsonSafe(text),
        });
      }
    });

    timer = setTimeout(() => finalizar(null), timeoutMs);
    GM_setValue(CHAVE_SISB_SERIES_REQ, { id: reqId, url, ts: Date.now() });
  });
}

export function requisitarApiViaAbaSisbajud<T = unknown>(
  opts: RequisitarApiSisbajudOpcoes,
): Promise<SisbajudHttpResult<T> | null> {
  return new Promise((resolve) => {
    if (typeof GM_setValue !== 'function' || typeof GM_addValueChangeListener !== 'function') {
      resolve(null);
      return;
    }
    const reqId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let resolvido = false;
    let lid1: unknown = null;
    let lid2: unknown = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finalizar = (val: SisbajudHttpResult<T> | null) => {
      if (resolvido) return;
      resolvido = true;
      if (timer !== null) clearTimeout(timer);
      try {
        if (typeof GM_removeValueChangeListener === 'function') {
          if (lid1 != null) GM_removeValueChangeListener(lid1);
          if (lid2 != null) GM_removeValueChangeListener(lid2);
        }
      } catch {
        // Ignora
      }
      resolve(val);
    };

    const handleResp = (_n: string, _o: unknown, newVal: unknown) => {
      const nv = newVal as { id?: string; status?: number; text?: string; texto?: string } | null;
      if (nv && nv.id === reqId) {
        const status = Number(nv.status ?? 0);
        const text = String(nv.text ?? nv.texto ?? '');
        finalizar({
          ok: status >= 200 && status < 300,
          status,
          text,
          data: parseJsonSafe<T>(text),
        });
      }
    };

    lid1 = GM_addValueChangeListener(CHAVE_SISB_API_RESP, handleResp);
    lid2 = GM_addValueChangeListener(CHAVE_SISB_DADOS_PROXY_RESP, handleResp);

    timer = setTimeout(() => finalizar(null), opts.timeoutMs ?? 15000);
    const payload = {
      id: reqId,
      method: opts.method ?? 'GET',
      url: opts.url,
      token: limparTokenSisbajud(opts.token ?? ''),
      body: opts.body !== undefined ? opts.body : null,
      extraHeaders: opts.extraHeaders ?? null,
      ts: Date.now(),
    };
    GM_setValue(CHAVE_SISB_API_REQ, payload);
  });
}

function requisitarGmXhr<T = unknown>(
  opts: RequisitarApiSisbajudOpcoes,
): Promise<SisbajudHttpResult<T>> {
  const method = opts.method ?? 'GET';
  const tok = limparTokenSisbajud(opts.token ?? '');
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Origin: SISBAJUD_ORIGIN_PADRAO,
    Referer: `${SISBAJUD_ORIGIN_PADRAO}/`,
    ...opts.extraHeaders,
  };
  if (opts.body !== undefined && opts.body !== null) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
  }
  if (tok) headers.Authorization = `Bearer ${tok}`;

  if (typeof GM_xmlhttpRequest === 'function') {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method,
        url: opts.url,
        headers,
        data: opts.body !== undefined && opts.body !== null ? JSON.stringify(opts.body) : undefined,
        anonymous: Boolean(tok),
        timeout: opts.timeoutMs ?? 25000,
        onload: (r) => {
          const text = r.responseText ?? '';
          resolve({
            ok: r.status >= 200 && r.status < 300,
            status: r.status,
            text,
            data: parseJsonSafe<T>(text),
          });
        },
        onerror: () => reject(new Error(`Falha de rede na API SISBAJUD (${method} ${opts.url})`)),
        ontimeout: () => reject(new Error(`Timeout na API SISBAJUD (${method} ${opts.url})`)),
      });
    });
  }

  return fetchSameOriginSisbajud<T>(method, opts.url, tok, opts.body, opts.extraHeaders);
}

/**
 * Executa requisição à API do SISBAJUD:
 * - Se já estiver em `sisbajud.pdpj.jus.br` / `sisbajud.cnj.jus.br`, faz `fetch` same-origin.
 * - Fora do host SISBAJUD, tenta delegação same-origin pela aba aberta (quando `priorizarAba`)
 *   ou `GM_xmlhttpRequest` com headers `Origin`/`Referer` e fallback automático para a aba em 403 CORS.
 */
export async function requisitarApiSisbajud<T = unknown>(
  opts: RequisitarApiSisbajudOpcoes,
): Promise<SisbajudHttpResult<T>> {
  const method = opts.method ?? 'GET';
  const token = limparTokenSisbajud(opts.token ?? '');

  if (ehHostSisbajud()) {
    return fetchSameOriginSisbajud<T>(method, opts.url, token, opts.body, opts.extraHeaders);
  }

  if (opts.priorizarAba) {
    const viaAba = await requisitarApiViaAbaSisbajud<T>(opts);
    if (viaAba && viaAba.status > 0) return viaAba;
  }

  const resp = await requisitarGmXhr<T>(opts);
  if (resp.status === 403) {
    const viaAba = await requisitarApiViaAbaSisbajud<T>(opts);
    if (viaAba && viaAba.status > 0) return viaAba;
  }
  return resp;
}

/**
 * Garante um token JWT válido (do storage ou requisitando à aba do SISBAJUD aberta).
 */
export async function obterTokenSisbajudValido(timeoutMs = 1800): Promise<string> {
  let token = lerTokenSisbajudSalvo();
  if (!token || tokenSisbajudExpirado(token)) {
    const novo = await pedirTokenParaAbaSisbajud(timeoutMs);
    if (novo) token = novo;
  }
  return token;
}

/**
 * Instala o coletor de JWT e os listeners cross-tab (`token_req`, `series_req`, `api_req` e `dados_api_req`)
 * quando executado em uma aba de `sisbajud.pdpj.jus.br` ou `sisbajud.cnj.jus.br`.
 */
export function instalarPonteAbaSisbajud(): boolean {
  if (!ehHostSisbajud()) return false;
  const pageWin = getPageWin();
  if (pageWin.__robopjeSisbTabBridgeInstalada) return true;
  pageWin.__robopjeSisbTabBridgeInstalada = true;

  let ultimo = '';
  const capturarToken = (forcar = false): string => {
    const t = lerTokenSisbajudDoStorageDaPagina();
    if (t && (forcar || t !== ultimo)) {
      ultimo = t;
      salvarTokenSisbajud(t);
    }
    return t || ultimo || lerTokenSisbajudSalvo();
  };

  capturarToken(true);
  setInterval(() => capturarToken(false), 5000);
  try {
    window.addEventListener('storage', () => capturarToken(false));
  } catch {
    // Ignora
  }
  try {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) capturarToken(false);
    });
  } catch {
    // Ignora
  }

  if (typeof GM_addValueChangeListener !== 'function' || typeof GM_setValue !== 'function') {
    return true;
  }

  // 1) Pedido de token
  GM_addValueChangeListener(CHAVE_SISB_TOKEN_REQ, (_n, _o, reqRaw) => {
    const req = reqRaw as { id?: string } | null;
    const t = capturarToken(true);
    if (req?.id) {
      GM_setValue(CHAVE_SISB_TOKEN_RESP, { id: req.id, token: t || '', ts: Date.now() });
    }
  });

  // 2) Proxy GET de séries
  GM_addValueChangeListener(CHAVE_SISB_SERIES_REQ, (_n, _o, reqRaw) => {
    const req = reqRaw as { id?: string; url?: string } | null;
    if (!req?.id || !req.url) return;
    const t = capturarToken(true);
    fetchSameOriginSisbajud('GET', req.url, t)
      .then((r) => {
        GM_setValue(CHAVE_SISB_SERIES_RESP, {
          id: req.id,
          status: r.status,
          texto: r.text,
          ts: Date.now(),
        });
      })
      .catch((err) => {
        GM_setValue(CHAVE_SISB_SERIES_RESP, {
          id: req.id,
          status: 0,
          texto: err instanceof Error ? err.message : String(err),
          ts: Date.now(),
        });
      });
  });

  // 3) Proxy genérico de API (usado por Req. Dados, Séries e demais chamadas SISBAJUD)
  const atenderApiReq = (respKey: string) => (_n: string, _o: unknown, reqRaw: unknown) => {
    const req = reqRaw as {
      id?: string;
      method?: string;
      url?: string;
      token?: string;
      body?: unknown;
      extraHeaders?: Record<string, string> | null;
    } | null;
    if (!req?.id || !req.url) return;
    const tok = capturarToken(true) || limparTokenSisbajud(req.token ?? '');
    fetchSameOriginSisbajud(
      req.method ?? 'GET',
      req.url,
      tok,
      req.body ?? undefined,
      req.extraHeaders ?? undefined,
    )
      .then((r) => {
        GM_setValue(respKey, {
          id: req.id,
          status: r.status,
          text: r.text,
          texto: r.text,
          ts: Date.now(),
        });
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        GM_setValue(respKey, {
          id: req.id,
          status: 0,
          text: msg,
          texto: msg,
          ts: Date.now(),
        });
      });
  };

  GM_addValueChangeListener(CHAVE_SISB_API_REQ, atenderApiReq(CHAVE_SISB_API_RESP));
  GM_addValueChangeListener(CHAVE_SISB_DADOS_PROXY_REQ, atenderApiReq(CHAVE_SISB_DADOS_PROXY_RESP));
  return true;
}

/**
 * Copia HTML formatado (e texto plano) para o clipboard usando `ClipboardItem`, `GM_setClipboard`
 * ou fallback via seleção DOM (`execCommand('copy')`).
 */
export async function copiarHtmlSisbajud(html: string, textoPlano?: string): Promise<boolean> {
  const plano =
    textoPlano ??
    (() => {
      if (typeof document === 'undefined') return html.replace(/<[^>]+>/g, ' ').trim();
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      return (tmp.textContent ?? '').trim();
    })();

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plano], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
  } catch {
    // Fallback
  }

  try {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(html, 'html');
      return true;
    }
  } catch {
    // Fallback
  }

  if (typeof document !== 'undefined') {
    const div = document.createElement('div');
    div.innerHTML = html;
    div.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
    document.body.appendChild(div);
    let ok = false;
    try {
      const range = document.createRange();
      range.selectNodeContents(div);
      const sel = document.getSelection?.() ?? window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
        ok = document.execCommand('copy');
        sel.removeAllRanges();
      }
    } catch {
      ok = false;
    }
    div.remove();
    if (ok) return true;
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(plano);
      return true;
    }
  } catch {
    // Ignora
  }
  return false;
}
