/**
 * QUARENTENA DOM — Adaptador fino para sincronizar a UI Angular do PJe-KZ após gravações via REST.
 * Mantido estritamente fora de `src/pje-api/` para garantir 100% de testabilidade sem DOM no motor API.
 */
export type EscopoRefreshDom = 'timeline' | 'cabecalho' | 'tarefa';

export function atualizarTelaParcial(escopos: EscopoRefreshDom[]): { acionados: EscopoRefreshDom[] } {
  const acionados: EscopoRefreshDom[] = [];

  if (escopos.includes('timeline')) {
    const btnRecarregar = document.querySelector<HTMLButtonElement>(
      'button[aria-label*="Recarregar linha do tempo" i], button[mattooltip*="Recarregar linha do tempo" i]',
    );
    if (btnRecarregar) {
      btnRecarregar.click();
      acionados.push('timeline');
    }
  }

  if (escopos.includes('cabecalho') || escopos.includes('tarefa')) {
    const timelineEl = document.querySelector('pje-timeline') as { __ngContext__?: unknown[] } | null;
    const ctx = timelineEl?.__ngContext__;
    if (Array.isArray(ctx)) {
      const comp = ctx.find(
        (item): item is { atualizarDados: () => void } =>
          typeof item === 'object' && item !== null && 'atualizarDados' in item && typeof item.atualizarDados === 'function',
      );
      if (comp) {
        comp.atualizarDados();
        acionados.push('cabecalho');
      }
    }
  }

  return { acionados };
}
