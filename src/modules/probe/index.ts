import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { ativarPjeProbe, instalarPjeProbeHost } from './pje-probe-core';

export { ativarPjeProbe, instalarPjeProbeHost };

export interface ProbeHandlers {
  onAtivar?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o botão solto do PJe Probe no final do Bloco 2 (Módulos), sem categoria.
 */
export function registrarModuloProbe(
  registry: ModuleRegistry,
  handlers: ProbeHandlers = {},
): void {
  registry.registrar({
    id: 'probe',
    bloco: 'modulo',
    nome: 'Probe',
    icone: '📡',
    descricao: '',
    cor: '#0f172a',
    semCategoria: true,
    tags: ['probe', 'gravar', 'seletores', 'endpoints', 'api', 'diagnostico', 'rede'],
    executar: (ctx) => {
      if (handlers.onAtivar) return handlers.onAtivar(ctx);
      ativarPjeProbe();
    },
  });
}
