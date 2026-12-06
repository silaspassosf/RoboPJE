export interface StorageAdapter {
  get<T>(key: string, fallback: T): T;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
}

declare const GM_getValue: (<T>(key: string, defaultValue?: T) => T) | undefined;
declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare const GM_deleteValue: ((key: string) => void) | undefined;

/**
 * Abstração de persistência sobre GM_* (Tampermonkey) com fallback para localStorage.
 * Facilita migração futura para `browser.storage.local` (WXT) sem alterar módulos de negócio.
 */
export const storage: StorageAdapter = {
  get<T>(key: string, fallback: T): T {
    try {
      if (typeof GM_getValue === 'function') {
        const val = GM_getValue<T>(key, fallback);
        return val === undefined ? fallback : val;
      }
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
        return;
      }
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {
      // Silencioso em ambientes restritos
    }
  },
  remove(key: string): void {
    try {
      if (typeof GM_deleteValue === 'function') {
        GM_deleteValue(key);
        return;
      }
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Silencioso
    }
  },
};

/**
 * Storage restrito para segredos (TOTP, token da bridge, senha):
 * NUNCA faz fallback para `localStorage` (evita exposição a scripts/XSS da página).
 */
export const secureStorage: StorageAdapter = {
  get<T>(key: string, fallback: T): T {
    try {
      if (typeof GM_getValue === 'function') {
        const val = GM_getValue<T>(key, fallback);
        return val === undefined ? fallback : val;
      }
    } catch {
      // Falha fechado
    }
    return fallback;
  },
  set<T>(key: string, value: T): void {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
      }
    } catch {
      // Falha fechado
    }
  },
  remove(key: string): void {
    try {
      if (typeof GM_deleteValue === 'function') {
        GM_deleteValue(key);
      }
    } catch {
      // Falha fechado
    }
  },
};
