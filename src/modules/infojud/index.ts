import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export * from './certidao-api';
export * from './decjuiz';
export * from './ecac-client';
export * from './infojud-modal';
export * from './ecac-tab-worker';
export * from './minutas-worker';

export interface InfojudHandlers {
  onAbrir?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onJuntarCertidao?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Registra o card único do módulo Infojud no Bloco 2 (`bloco: 'modulo'`) do ModuleRegistry.
 */
export function registrarModuloInfojud(
  registry: ModuleRegistry,
  handlers: InfojudHandlers = {},
): void {
  registry.registrar({
    id: 'infojud',
    bloco: 'modulo',
    nome: '🏛️ Infojud',
    icone: '🏛️',
    descricao:
      'Pesquisa de endereços Decjuiz/e-CAC com deduplicação inteligente e juntada automática de certidão via API.',
    cor: '#1d4ed8',
    tags: ['infojud', 'decjuiz', 'ecac', 'endereco', 'receita', 'certidao', 'cpf', 'cnpj'],
    executar: (ctx) => handlers.onAbrir?.(ctx),
    acoesSecundarias: [
      {
        id: 'infojud_juntar_certidao',
        label: '📎 Juntar Certidão INFOJUD (API)',
        executar: (ctx) => handlers.onJuntarCertidao?.(ctx),
      },
    ],
  });
}
