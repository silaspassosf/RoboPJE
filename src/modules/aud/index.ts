import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import {
  DIAS_SEMANA_PT,
  listarAudienciasProcesso,
  obterDiaSemanaAudiencia,
  type AudienciaProcesso,
  type GrupoPautaAudiencia,
  type InfoDiaSemanaAudiencia,
  type NomeDiaSemanaPt,
  type SiglaDiaSemanaPt,
} from '@/pje-api/audiencias';

import { instalarMarcadorDiaAudienciaDetalhe } from './detalhe-badge';
import {
  abrirDialogAudAta,
  abrirDialogCancelarAud,
  alternarJuizoDigitalAud,
  executarAudNova,
} from './marcar-modal';
import { executarBaixarPauta } from './baixar-pauta';

export {
  DIAS_SEMANA_PT,
  listarAudienciasProcesso,
  obterDiaSemanaAudiencia,
  type AudienciaProcesso,
  type GrupoPautaAudiencia,
  type InfoDiaSemanaAudiencia,
  type NomeDiaSemanaPt,
  type SiglaDiaSemanaPt,
};
export * from './aud-api';
export * from './tempo-real-motor';
export * from './tempo-real-ui';
export * from './detalhe-badge';
export * from './marcar-modal';
export * from './baixar-pauta';

export interface AudHandlers {
  onAbrirAud?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onMarcarAudiencia?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onMarcarViaAta?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onCancelarAudiencia?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onAlternarJuizoDigital?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único do módulo AUD no Bloco 2 (`bloco: 'modulo'`).
 */
export function registrarModuloAud(
  registry: ModuleRegistry,
  handlers: AudHandlers = {},
): void {
  const defaultMarcarNova = (ctx: ContextoExecucao) =>
    executarAudNova({ idProcesso: ctx.idProcesso });
  const defaultMarcarAta = (ctx: ContextoExecucao): void => {
    abrirDialogAudAta({ idProcesso: ctx.idProcesso });
  };
  const defaultCancelar = (ctx: ContextoExecucao) =>
    abrirDialogCancelarAud({ idProcesso: ctx.idProcesso });
  const defaultJuizoDigital = (ctx: ContextoExecucao) =>
    alternarJuizoDigitalAud({ idProcesso: ctx.idProcesso });

  // Mantém referência ativa para garantir re-export utilizado no boot de /detalhe
  void instalarMarcadorDiaAudienciaDetalhe;

  registry.registrar({
    id: 'aud',
    bloco: 'modulo',
    nome: '🎙️ AUD',
    icone: '🎙️',
    descricao:
      'Consulta de audiências, cálculo de dia da semana (seg/ter/sex vs qua/qui), marcação, cancelamento e Juízo 100% Digital via API REST.',
    cor: '#1d4ed8',
    tags: ['aud', 'audiencia', 'pauta', 'marcar', 'cancelar', 'juizo digital', 'dia da semana', 'ata'],
    executar: (ctx) => (handlers.onAbrirAud ?? handlers.onMarcarAudiencia ?? defaultMarcarNova)(ctx),
    acoesSecundarias: [
      {
        id: 'aud_marcar_api',
        label: 'Marcar Audiência (API)',
        executar: (ctx) => (handlers.onMarcarAudiencia ?? defaultMarcarNova)(ctx),
      },
      {
        id: 'aud_marcar_ata',
        label: 'Marcar via Ata',
        executar: (ctx) => (handlers.onMarcarViaAta ?? defaultMarcarAta)(ctx),
      },
      {
        id: 'aud_cancelar_api',
        label: 'Cancelar Audiência',
        executar: (ctx) => (handlers.onCancelarAudiencia ?? defaultCancelar)(ctx),
      },
      {
        id: 'aud_juizo_digital',
        label: 'Juízo 100% Digital',
        executar: (ctx) => (handlers.onAlternarJuizoDigital ?? defaultJuizoDigital)(ctx),
      },
      {
        id: 'aud_baixar_pauta',
        label: 'Baixar Pauta',
        executar: (ctx) => executarBaixarPauta({ idProcesso: ctx.idProcesso }),
      },
    ],
  });
}
