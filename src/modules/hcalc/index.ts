import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export * from './parser';

export interface HcalcHandlers {
  onAbrir?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único do módulo Homologação de Cálculos (HCalc) no Bloco 2 (`bloco: 'modulo'`).
 */
export function registrarModuloHcalc(
  registry: ModuleRegistry,
  handlers: HcalcHandlers = {},
): void {
  registry.registrar({
    id: 'hcalc',
    bloco: 'modulo',
    nome: '🧮 Homologação de Cálculos',
    icone: '🧮',
    descricao:
      'Extração de planilhas PJe-Calc (verbas, FGTS, INSS, IRRF, custas, depósitos e honorários periciais) e minuta de decisão de homologação.',
    cor: '#7c3aed',
    tags: [
      'hcalc',
      'calculos',
      'homologacao',
      'planilha',
      'pjecalc',
      'inss',
      'irrf',
      'fgts',
      'perito',
      'custas',
    ],
    executar: (ctx) => handlers.onAbrir?.(ctx),
  });
}
