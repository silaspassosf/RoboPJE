// Fachada unificada do módulo Alvará (SISCONDJ/SIF + Extração de Decisão)
// Registra UM único card unificado no ModuleRegistry — sem injetar botão verde solto no DOM do PJe.

import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export * from './extracao';
export * from './siscondj';

export interface AlvaraHandlers {
  onElaborarAlvara?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onConsultarSaldoSiscondj?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único unificado do módulo Alvará no ModuleRegistry:
 * - Ação principal: `⚖️ Elaborar Alvará`
 * - Ação secundária: `🏦 Saldo / Parcelas SISCONDJ`
 */
export function registrarModuloAlvara(
  registry: ModuleRegistry,
  handlers: AlvaraHandlers = {},
): void {
  registry.registrar({
    id: 'alvara',
    bloco: 'modulo',
    nome: '⚖️ Elaborar Alvará',
    icone: '⚖️',
    descricao:
      'Extração de valores de decisões judiciais, elaboração de alvará (SISCONDJ/SIF) e consulta unificada de saldo e parcelas.',
    cor: '#15803d',
    tags: ['alvara', 'siscondj', 'sif', 'saldo', 'parcelas', 'deposito', 'extracao'],
    executar: (ctx) => handlers.onElaborarAlvara?.(ctx),
    acoesSecundarias: [
      {
        id: 'alvara_saldo_siscondj',
        label: '🏦 Saldo / Parcelas SISCONDJ',
        executar: (ctx) => handlers.onConsultarSaldoSiscondj?.(ctx),
      },
    ],
  });
}
