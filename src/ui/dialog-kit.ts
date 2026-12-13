/**
 * UI Kit unificado de estilos únicos e overlays laterais do RoboPJE.
 * Garante z-index consistente e injeção única de CSS por ShadowRoot ou document.head.
 */

export function resolverRaizEstilo(alvo?: ShadowRoot | Document | null): ShadowRoot | HTMLHeadElement {
  if (alvo && 'host' in alvo) {
    return alvo;
  }
  return document.head ?? (document.documentElement as unknown as HTMLHeadElement);
}

/**
 * Injeta um bloco `<style>` uma única vez por `ShadowRoot` ou `document.head`,
 * evitando duplicação de CSS a cada abertura de modal.
 */
export function injetarEstiloUnico(
  idEstilo: string,
  css: string,
  alvo?: ShadowRoot | Document | null,
): HTMLStyleElement {
  const raiz = resolverRaizEstilo(alvo);
  const existente = raiz.querySelector<HTMLStyleElement>(`style[data-rp-style="${idEstilo}"]`);
  if (existente) return existente;
  const style = document.createElement('style');
  style.dataset.rpStyle = idEstilo;
  style.textContent = css;
  raiz.appendChild(style);
  return style;
}

export interface OverlayLateralOptions {
  id: string;
  largura?: string;
  zIndex?: number;
  tag?: 'div' | 'aside';
}

/**
 * Cria (substituindo eventual instância anterior) um painel lateral direito fixo
 * reutilizado por overlays de trabalho (Alvará, HCalc, SISCONDJ).
 */
export function criarOverlayLateral(opts: OverlayLateralOptions): HTMLElement {
  document.getElementById(opts.id)?.remove();
  const el = document.createElement(opts.tag ?? 'div');
  el.id = opts.id;
  el.style.cssText = [
    'position:fixed',
    'top:0',
    'right:0',
    `width:${opts.largura ?? 'min(560px, 96vw)'}`,
    'max-height:100vh',
    `z-index:${opts.zIndex ?? 2147483647}`,
    'background:#f8fafc',
    'border-left:1px solid #cbd5e1',
    'box-shadow:-8px 0 32px rgba(15,23,42,0.22)',
    'font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    'display:flex',
    'flex-direction:column',
    'overflow:hidden',
  ].join(';');
  document.body.appendChild(el);
  return el;
}
