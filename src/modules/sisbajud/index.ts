import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { executarExtrairPdfSisbajud } from './extrair-pdf';
import { iniciarMinutaSisbajudDoPje } from './minuta-auto';
import { abrirModalRequisicaoDadosSisbajud } from './requisicao-dados';
import { executarConsultaSeriesSisbajud } from './series';

export * from './tab-bridge';
export * from './series';
export * from './requisicao-dados';
export * from './extrair-pdf';
export * from './minuta-auto';
export * from './host-ui';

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
  const onSeries =
    handlers.onConsultarSeries ??
    ((ctx) => executarConsultaSeriesSisbajud({ idProcesso: ctx.idProcesso }));
  const onPdf =
    handlers.onExtrairPdf ??
    ((ctx) => executarExtrairPdfSisbajud({ idProcesso: ctx.idProcesso }));
  const onMinuta =
    handlers.onMinuta ??
    ((ctx) => iniciarMinutaSisbajudDoPje({ idProcesso: ctx.idProcesso }));
  const onReqDados =
    handlers.onRequisicaoDados ??
    ((ctx) => abrirModalRequisicaoDadosSisbajud({ idProcesso: ctx.idProcesso }));

  registry.registrar({
    id: 'sisbajud',
    bloco: 'modulo',
    nome: '💸 SISBAJUD',
    icone: '💸',
    descricao:
      'Consulta de séries da Teimosinha via API REST (Bearer), extração de PDF, minuta de bloqueio e requisição de dados.',
    cor: '#0369a1',
    tags: ['sisbajud', 'series', 'teimosinha', 'bloqueio', 'pdf', 'minuta', 'req dados'],
    executar: (ctx) => onSeries(ctx),
    acoesSecundarias: [
      {
        id: 'sisbajud_extrair_pdf',
        label: 'Extrair PDF',
        executar: (ctx) => onPdf(ctx),
      },
      {
        id: 'sisbajud_minuta',
        label: 'Minuta',
        executar: (ctx) => onMinuta(ctx),
      },
      {
        id: 'sisbajud_req_dados',
        label: 'Req. Dados',
        executar: (ctx) => onReqDados(ctx),
      },
    ],
  });
}
