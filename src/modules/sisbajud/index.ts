import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export * from './series';

export interface SisbajudHandlers {
  onConsultarSeries?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onExtrairPdf?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onMinuta?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onRequisicaoDados?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único do módulo SISBAJUD no Bloco 2 (`bloco: 'modulo'`):
 * - Ação principal: `Séries (API)`
 * - Ações secundárias: `Extrair PDF`, `Minuta` e `Req. Dados`
 */
export function registrarModuloSisbajud(
  registry: ModuleRegistry,
  handlers: SisbajudHandlers = {},
): void {
  registry.registrar({
    id: 'sisbajud',
    bloco: 'modulo',
    nome: '💸 SISBAJUD',
    icone: '💸',
    descricao:
      'Consulta de séries da Teimosinha via API REST (Bearer), extração de PDF, minuta de bloqueio e requisição de dados.',
    cor: '#0369a1',
    tags: ['sisbajud', 'series', 'teimosinha', 'bloqueio', 'pdf', 'minuta', 'req dados'],
    executar: (ctx) => handlers.onConsultarSeries?.(ctx),
    acoesSecundarias: [
      {
        id: 'sisbajud_extrair_pdf',
        label: 'Extrair PDF',
        executar: (ctx) => handlers.onExtrairPdf?.(ctx),
      },
      {
        id: 'sisbajud_minuta',
        label: 'Minuta',
        executar: (ctx) => handlers.onMinuta?.(ctx),
      },
      {
        id: 'sisbajud_req_dados',
        label: 'Req. Dados',
        executar: (ctx) => handlers.onRequisicaoDados?.(ctx),
      },
    ],
  });
}
