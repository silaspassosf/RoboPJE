import { secureStorage, type StorageAdapter } from '@/core/storage/store';

export const BRIDGE_BASE_URL_PADRAO = 'http://127.0.0.1:8765';
export const CHAVE_BRIDGE_TOKEN = 'pjeplus_bridge_token';

export type TipoOtpBridge = 'pje' | 'sisb';
export type FetchLike = typeof fetch;

export interface BridgeRequestOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  /** Token local enviado em `X-PjePlus-Token` quando a bridge exigir autenticação. */
  token?: string;
}

export interface OtpBridgeOptions extends BridgeRequestOptions {
  storageAdapter?: StorageAdapter;
  secretFallback?: string;
  timestampMs?: number;
}

export interface SenhaSisbBridgeOptions extends BridgeRequestOptions {
  storageAdapter?: StorageAdapter;
}

export interface OtpBridgeResultado {
  ok: boolean;
  tipo: TipoOtpBridge;
  codigo?: string;
  restante?: number;
  origem?: 'keyring' | 'local';
  erro?: string;
}

export interface SenhaSisbResultado {
  ok: boolean;
  senha?: string;
  origem?: 'keyring' | 'storage';
  erro?: string;
}

export interface ArquivoPdfBridge {
  nome: string;
  tamanho: number;
  mtime: number;
  base64: string;
}

export interface PdfDownloadsBridgeResultado {
  ok: boolean;
  encontrado: boolean;
  arquivo?: ArquivoPdfBridge;
  offline?: boolean;
  status?: number;
  erro?: string;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIODO_SEGUNDOS = 30;
const TOTP_DIGITOS = 6;

const STORAGE_KEY_OTP_PJE = 'pjeplus_totp_secret_pje';
const STORAGE_KEY_OTP_SISB = 'pjeplus_totp_secret_sisb';
const STORAGE_KEY_SISB_SENHA = 'pjeplus_sisb_senha';

/**
 * Extrai o segredo Base32 puro de uma string ou URI `otpauth://totp/...?secret=...`.
 */
export function extrairSecretBase32(input: string): string {
  const bruto = String(input ?? '').trim();
  if (!bruto) return '';
  if (/^otpauth:\/\//i.test(bruto)) {
    try {
      const url = new URL(bruto);
      const secret = url.searchParams.get('secret') ?? '';
      return secret.trim();
    } catch {
      const m = bruto.match(/[?&]secret=([^&]+)/i);
      return m?.[1] ? decodeURIComponent(m[1]).trim() : '';
    }
  }
  return bruto;
}

/**
 * Decodifica uma string Base32 (RFC 4648) para `Uint8Array`.
 * Ignora espaços, hifens e padding `=`.
 */
export function decodificarBase32(str: string): Uint8Array<ArrayBuffer> {
  const limpo = extrairSecretBase32(str)
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/=+$/g, '');

  if (!limpo) {
    return new Uint8Array(new ArrayBuffer(0));
  }

  let bits = 0;
  let bitCount = 0;
  const out: number[] = [];

  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo.charAt(i);
    const val = BASE32_ALPHABET.indexOf(ch);
    if (val === -1) {
      throw new Error(`Caractere Base32 inválido na posição ${i}: "${ch}"`);
    }
    bits = (bits << 5) | val;
    bitCount += 5;
    if (bitCount >= 8) {
      out.push((bits >>> (bitCount - 8)) & 0xff);
      bitCount -= 8;
    }
  }

  const buffer = new ArrayBuffer(out.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    view[i] = out[i] ?? 0;
  }
  return view;
}

/**
 * Calcula quantos segundos restam na janela atual de 30s do TOTP.
 */
export function calcularSegundosRestantesTotp(
  timestampMs = Date.now(),
  periodoSegundos = TOTP_PERIODO_SEGUNDOS,
): number {
  const seg = Math.floor(timestampMs / 1000);
  return periodoSegundos - (seg % periodoSegundos);
}

/**
 * Gera código TOTP RFC 6238 (HMAC-SHA1, janela de 30s, 6 dígitos) via Web Crypto API.
 * Aceita segredo Base32 direto ou URI `otpauth://`.
 */
export async function gerarTotpRfc6238(
  secretBase32: string,
  timestampMs = Date.now(),
): Promise<string> {
  const keyBytes = decodificarBase32(secretBase32);
  if (keyBytes.length === 0) {
    throw new Error('Segredo Base32 vazio para geração de TOTP');
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) indisponível neste ambiente');
  }

  const counter = Math.floor(timestampMs / 1000 / TOTP_PERIODO_SEGUNDOS);
  const counterBuffer = new ArrayBuffer(8);
  const counterView = new DataView(counterBuffer);
  counterView.setUint32(0, Math.floor(counter / 0x100000000), false);
  counterView.setUint32(4, counter >>> 0, false);

  const cryptoKey = await subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );

  const assinatura = new Uint8Array(await subtle.sign('HMAC', cryptoKey, counterBuffer));
  const ultimoByte = assinatura[assinatura.length - 1] ?? 0;
  const offset = ultimoByte & 0x0f;

  const b0 = (assinatura[offset] ?? 0) & 0x7f;
  const b1 = (assinatura[offset + 1] ?? 0) & 0xff;
  const b2 = (assinatura[offset + 2] ?? 0) & 0xff;
  const b3 = (assinatura[offset + 3] ?? 0) & 0xff;

  const codigoNumerico = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) % 10 ** TOTP_DIGITOS;
  return String(codigoNumerico).padStart(TOTP_DIGITOS, '0');
}

async function fetchJsonComTimeout<T>(
  url: string,
  timeoutMs: number,
  fetchFn: FetchLike,
  token?: string,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;

  const headers: Record<string, string> = { Accept: 'application/json' };
  const tok = (token ?? secureStorage.get<string>(CHAVE_BRIDGE_TOKEN, '')).trim();
  if (tok) {
    headers['X-PjePlus-Token'] = tok;
  }

  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers,
      signal: controller?.signal,
    });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

function normalizarBaseUrl(baseUrl?: string): string {
  return (baseUrl ?? BRIDGE_BASE_URL_PADRAO).replace(/\/+$/, '');
}

/**
 * Verifica se a bridge local (`GET /health`) está respondendo.
 */
export async function verificarBridgeOnline(opts: BridgeRequestOptions = {}): Promise<boolean> {
  const baseUrl = normalizarBaseUrl(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? 1200;
  const fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);

  try {
    const res = await fetchJsonComTimeout<{ ok?: boolean }>(`${baseUrl}/health`, timeoutMs, fetchFn);
    return res.ok && res.data?.ok === true;
  } catch {
    return false;
  }
}

/**
 * Obtém código OTP (6 dígitos) via `GET /otp/{tipo}` da bridge local.
 * Quando a bridge está offline ou retorna 404, executa fallback local via TOTP RFC 6238
 * usando segredo salvo em storage (`pjeplus_totp_secret_pje` / `pjeplus_totp_secret_sisb`)
 * ou fornecido via `opts.secretFallback`.
 */
export async function obterOtpBridge(
  tipo: TipoOtpBridge,
  opts: OtpBridgeOptions = {},
): Promise<OtpBridgeResultado> {
  const baseUrl = normalizarBaseUrl(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? 1800;
  const fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);
  const timestampMs = opts.timestampMs ?? Date.now();

  let erroBridge = '';

  try {
    const res = await fetchJsonComTimeout<{
      ok?: boolean;
      codigo?: string;
      restante?: number;
      erro?: string;
    }>(`${baseUrl}/otp/${tipo}`, timeoutMs, fetchFn);

    if (res.ok && res.data?.ok && res.data.codigo) {
      return {
        ok: true,
        tipo,
        codigo: String(res.data.codigo).trim(),
        restante:
          typeof res.data.restante === 'number'
            ? res.data.restante
            : calcularSegundosRestantesTotp(timestampMs),
        origem: 'keyring',
      };
    }

    erroBridge = res.data?.erro ?? `HTTP ${res.status}`;
  } catch (err) {
    erroBridge = err instanceof Error ? err.message : 'Bridge local indisponível';
  }

  // Fallback local via Web Crypto API (RFC 6238)
  const store = opts.storageAdapter ?? secureStorage;
  const storageKey = tipo === 'pje' ? STORAGE_KEY_OTP_PJE : STORAGE_KEY_OTP_SISB;
  const secret = (opts.secretFallback ?? store.get<string>(storageKey, '')).trim();

  if (secret) {
    try {
      const codigo = await gerarTotpRfc6238(secret, timestampMs);
      return {
        ok: true,
        tipo,
        codigo,
        restante: calcularSegundosRestantesTotp(timestampMs),
        origem: 'local',
      };
    } catch (err) {
      return {
        ok: false,
        tipo,
        erro: `Falha ao gerar TOTP local: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    ok: false,
    tipo,
    erro: erroBridge || `Chave TOTP (${tipo.toUpperCase()}) não encontrada na bridge nem no storage local`,
  };
}

/**
 * Obtém a senha de protocolo do SISBAJUD via `GET /cred/sisb-senha`,
 * com fallback automático para `storage` (`pjeplus_sisb_senha`).
 */
export async function obterSenhaSisbBridge(
  opts: SenhaSisbBridgeOptions = {},
): Promise<SenhaSisbResultado> {
  const baseUrl = normalizarBaseUrl(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? 1500;
  const fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);

  let erroBridge = '';

  try {
    const res = await fetchJsonComTimeout<{
      ok?: boolean;
      senha?: string;
      erro?: string;
    }>(`${baseUrl}/cred/sisb-senha`, timeoutMs, fetchFn);

    if (res.ok && res.data?.ok && typeof res.data.senha === 'string' && res.data.senha.length > 0) {
      return {
        ok: true,
        senha: res.data.senha,
        origem: 'keyring',
      };
    }

    erroBridge = res.data?.erro ?? `HTTP ${res.status}`;
  } catch (err) {
    erroBridge = err instanceof Error ? err.message : 'Bridge local indisponível';
  }

  const store = opts.storageAdapter ?? secureStorage;
  const senhaLocal = store.get<string>(STORAGE_KEY_SISB_SENHA, '');
  if (typeof senhaLocal === 'string' && senhaLocal.length > 0) {
    return {
      ok: true,
      senha: senhaLocal,
      origem: 'storage',
    };
  }

  return {
    ok: false,
    erro: erroBridge || 'Credencial de senha SISBAJUD não encontrada na bridge nem no storage local',
  };
}

/**
 * Busca na pasta `~/Downloads` (via bridge local `GET /downloads/pdf?processo=...`)
 * o PDF mais recente cujo nome contenha o número do processo (mínimo 20 dígitos).
 * Nunca lança exceção se a bridge estiver offline — retorna `{ ok: false, encontrado: false, offline: true }`.
 */
export async function buscarPdfDownloadsBridge(
  numeroProcesso: string,
  opts: BridgeRequestOptions = {},
): Promise<PdfDownloadsBridgeResultado> {
  const digitos = String(numeroProcesso ?? '').replace(/\D/g, '');
  if (digitos.length < 20) {
    return {
      ok: false,
      encontrado: false,
      status: 400,
      erro: 'Informe o número completo do processo (20 dígitos)',
    };
  }

  const baseUrl = normalizarBaseUrl(opts.baseUrl);
  const timeoutMs = opts.timeoutMs ?? 3500;
  const fetchFn = opts.fetchFn ?? globalThis.fetch.bind(globalThis);
  const url = `${baseUrl}/downloads/pdf?processo=${encodeURIComponent(numeroProcesso.trim())}`;

  try {
    const res = await fetchJsonComTimeout<{
      ok?: boolean;
      encontrado?: boolean;
      arquivo?: ArquivoPdfBridge;
      erro?: string;
    }>(url, timeoutMs, fetchFn);

    if (!res.ok) {
      return {
        ok: false,
        encontrado: false,
        status: res.status,
        erro: res.data?.erro ?? `HTTP ${res.status} ao consultar PDF na bridge`,
      };
    }

    if (res.data?.encontrado && res.data.arquivo) {
      return {
        ok: true,
        encontrado: true,
        arquivo: res.data.arquivo,
        status: res.status,
      };
    }

    return {
      ok: true,
      encontrado: false,
      status: res.status,
      erro: res.data?.erro,
    };
  } catch (err) {
    return {
      ok: false,
      encontrado: false,
      offline: true,
      erro: err instanceof Error ? err.message : 'Bridge local indisponível',
    };
  }
}
