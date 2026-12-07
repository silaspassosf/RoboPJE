import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { executarHcalcNoPje, limparRascunhoHcalc } from './overlay';

export * from './parser';
export * from './pdf-reader';
export * from './prep';
export * from './overlay';

export interface HcalcHandlers {
  onAbrir?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onLimparRascunho?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único do módulo Homologação de Cálculos (HCalc) no Bloco 2 (`bloco: 'modulo'`).
 */
export function registrarModuloHcalc(
  registry: ModuleRegistry,
  handlers: HcalcHandlers = {},
): void {
  const defaultAbrir = (ctx: ContextoExecucao) =>
    executarHcalcNoPje({ idProcesso: ctx.idProcesso });
  const defaultLimpar = (ctx: ContextoExecucao) =>
    limparRascunhoHcalc(ctx.idProcesso);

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
    executar: (ctx) => (handlers.onAbrir ?? defaultAbrir)(ctx),
    acoesSecundarias: [
      {
        id: 'hcalc_limpar_rascunho',
        label: '🧹 Limpar Rascunho',
        executar: (ctx) => (handlers.onLimparRascunho ?? defaultLimpar)(ctx),
      },
    ],
  });
}
