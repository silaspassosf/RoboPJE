// Fachada unificada do módulo Alvará (SISCONDJ/SIF + Extração de Decisão)
// Registra UM único card unificado no ModuleRegistry — sem injetar botão verde solto no DOM do PJe.

import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export * from './extracao';
export * from './siscondj';
export * from './siscon-contas';
export * from './siscon-contas-modal';
export * from './dados-processo';
export * from './leitor-decisao';
export * from './estado';
export * from './minuta';
export * from './overlay-painel1';
export * from './preenchimento-siscondj';
export * from './preenchimento-sif';
export * from './dock-painel2';

export interface AlvaraHandlers {
  onElaborarAlvara?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onConsultarContasSiscon?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onConsultarSaldoSiscondj?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único unificado do módulo Alvará no ModuleRegistry:
 * - Ação principal: `⚖️ Elaborar Alvará`
 * - Ações secundárias: `🏦 Contas Cadastradas (SISCON)` + `💰 Saldo / Parcelas SISCONDJ`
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
      'Extração de valores de decisões judiciais, consulta de contas bancárias cadastradas (SISCON TRT-2) e elaboração de alvará.',
    cor: '#15803d',
    tags: ['alvara', 'siscondj', 'siscon', 'contas', 'bancarias', 'sif', 'saldo', 'parcelas', 'deposito', 'extracao'],
    executar: (ctx) => handlers.onElaborarAlvara?.(ctx),
    acoesSecundarias: [
      {
        id: 'alvara_contas_siscon',
        label: '🏦 Contas Cadastradas (SISCON)',
        executar: (ctx) => handlers.onConsultarContasSiscon?.(ctx),
      },
      {
        id: 'alvara_saldo_siscondj',
        label: '💰 Saldo / Parcelas SISCONDJ',
        executar: (ctx) => handlers.onConsultarSaldoSiscondj?.(ctx),
      },
    ],
  });
}
