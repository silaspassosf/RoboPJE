import { storage, type StorageAdapter } from '@/core/storage/store';

/**
 * Núcleo compartilhado de persistência de flag ON/OFF e extração de listas paginadas
 * para os módulos de limpeza de escaninho (`peticao/limpeza-escaninho.ts` e `mandado/limpeza-escaninho.ts`).
 */
export function lerFlagLimpezaEscaninho(
  chave: string,
  store: StorageAdapter = storage,
): boolean {
  const val = store.get<boolean>(chave, false);
  if (val) return true;
  try {
    return globalThis.localStorage?.getItem(chave) === '1';
  } catch {
    return false;
  }
}

export function salvarFlagLimpezaEscaninho(
  chave: string,
  ativo: boolean,
  store: StorageAdapter = storage,
): boolean {
  store.set(chave, Boolean(ativo));
  try {
    if (ativo) globalThis.localStorage?.setItem(chave, '1');
    else globalThis.localStorage?.removeItem(chave);
  } catch {
    // ignora
  }
  return Boolean(ativo);
}

export function extrairListaPaginaEscaninho(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) return obj.resultado as Array<Record<string, unknown>>;
    if (Array.isArray(obj.content)) return obj.content as Array<Record<string, unknown>>;
  }
  return [];
}
