import { storage } from '@/core/storage/store';

export const CHAVE_ROBO_ESTADO = 'robopje_robo_estado_v1';

export interface EstadoRotinaRobo {
  ativo: boolean;
  ultimoStatus?: string;
  atualizadoEm?: string;
}

export type EstadoRotinaRoboSalvo = EstadoRotinaRobo;

export type MapaEstadoRobo = Record<string, EstadoRotinaRobo>;

export function carregarEstadoRotinasRobo(): MapaEstadoRobo {
  const salvo = storage.get<unknown>(CHAVE_ROBO_ESTADO, null);
  if (!salvo || typeof salvo !== 'object' || Array.isArray(salvo)) {
    return {};
  }
  return { ...(salvo as MapaEstadoRobo) };
}

export function salvarEstadoRotinaRobo(
  rotinaId: string,
  patch: Partial<EstadoRotinaRobo>,
): EstadoRotinaRobo {
  const mapa = carregarEstadoRotinasRobo();
  const atual = mapa[rotinaId] ?? { ativo: false };
  const proximo: EstadoRotinaRobo = {
    ...atual,
    ...patch,
    atualizadoEm: patch.atualizadoEm ?? new Date().toISOString(),
  };
  mapa[rotinaId] = proximo;
  storage.set(CHAVE_ROBO_ESTADO, mapa);
  return proximo;
}
