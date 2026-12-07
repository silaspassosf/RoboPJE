import { gmRequest } from '@/core/gm/sandbox';
import { apenasDigitos } from '@/core/utils/formatacao';

export interface EnderecoCepResultado {
  cep: string;
  logradouro: string;
  bairro: string;
  localidade: string;
  uf: string;
  fonte?: 'ViaCEP' | 'BrasilAPI' | 'BrasilCEP';
}

const cacheCep = new Map<string, EnderecoCepResultado | null>();

export function limparCacheCep(): void {
  cacheCep.clear();
}

async function fetchJsonCep(url: string, timeoutMs = 8000): Promise<Record<string, unknown> | null> {
  try {
    const res = await gmRequest({
      method: 'GET',
      url,
      headers: { Accept: 'application/json' },
      responseType: 'text',
      timeoutMs,
      anonymous: true,
    });
    if (res.status < 200 || res.status >= 300) return null;
    const raw = res.responseText ?? (typeof res.response === 'string' ? res.response : '');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Consulta CEP com fallback automático ViaCEP → BrasilAPI → BrasilCEP e cache em memória.
 * Reutilizado pelos módulos AUD e Infojud.
 */
export async function buscarEnderecoPorCep(
  cepRaw: string,
  opcoes: { usarCache?: boolean; timeoutMs?: number } = {},
): Promise<EnderecoCepResultado | null> {
  const cep = apenasDigitos(cepRaw);
  if (cep.length !== 8) return null;

  const usarCache = opcoes.usarCache !== false;
  if (usarCache && cacheCep.has(cep)) {
    return cacheCep.get(cep) ?? null;
  }

  const timeoutMs = opcoes.timeoutMs ?? 8000;

  // 1) ViaCEP
  const via = await fetchJsonCep(`https://viacep.com.br/ws/${cep}/json/`, timeoutMs);
  if (via && !via.erro && (via.logradouro || via.localidade)) {
    const out: EnderecoCepResultado = {
      cep,
      logradouro: String(via.logradouro ?? '').trim(),
      bairro: String(via.bairro ?? '').trim(),
      localidade: String(via.localidade ?? '').trim(),
      uf: String(via.uf ?? '').trim(),
      fonte: 'ViaCEP',
    };
    if (usarCache) cacheCep.set(cep, out);
    return out;
  }

  // 2) BrasilAPI
  const br = await fetchJsonCep(`https://brasilapi.com.br/api/cep/v2/${cep}`, timeoutMs);
  if (br && (br.street || br.city)) {
    const out: EnderecoCepResultado = {
      cep,
      logradouro: String(br.street ?? '').trim(),
      bairro: String(br.neighborhood ?? '').trim(),
      localidade: String(br.city ?? '').trim(),
      uf: String(br.state ?? '').trim(),
      fonte: 'BrasilAPI',
    };
    if (usarCache) cacheCep.set(cep, out);
    return out;
  }

  // 3) BrasilCEP
  const bcep = await fetchJsonCep(`https://brasilcep.dev/api/v1/cep/${cep}`, timeoutMs);
  if (bcep && (bcep.logradouro || bcep.localidade || bcep.cidade)) {
    const out: EnderecoCepResultado = {
      cep,
      logradouro: String(bcep.logradouro ?? '').trim(),
      bairro: String(bcep.bairro ?? '').trim(),
      localidade: String(bcep.localidade ?? bcep.cidade ?? '').trim(),
      uf: String(bcep.uf ?? bcep.estado ?? '').trim(),
      fonte: 'BrasilCEP',
    };
    if (usarCache) cacheCep.set(cep, out);
    return out;
  }

  if (usarCache) cacheCep.set(cep, null);
  return null;
}
