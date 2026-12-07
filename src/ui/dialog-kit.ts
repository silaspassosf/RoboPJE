/**
 * UI Kit unificado de modais, backdrops, estilos únicos e overlays laterais do RoboPJE.
 * Garante z-index consistente, fechamento por Esc/backdrop com limpeza de listeners
 * e injeção única de CSS por ShadowRoot ou document.head.
 */

const BASE_DIALOG_CSS = `
.rp-kit-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, 0.56);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-sizing: border-box;
}
.rp-kit-backdrop *, .rp-kit-backdrop *::before, .rp-kit-backdrop *::after {
  box-sizing: border-box;
}
.rp-kit-dialog {
  width: min(560px, 95vw);
  max-height: 90vh;
  background: #ffffff;
  color: #0f172a;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.4);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.rp-kit-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  background: #0f172a;
  color: #ffffff;
}
.rp-kit-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
}
.rp-kit-close {
  background: transparent;
  border: none;
  color: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 6px;
}
.rp-kit-close:hover {
  background: rgba(255, 255, 255, 0.16);
}
.rp-kit-body {
  padding: 14px 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12.5px;
}
.rp-kit-footer {
  padding: 10px 16px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
`;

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

export interface ModalBackdropOptions {
  id?: string;
  titulo: string;
  corCabecalho?: string;
  largura?: string;
  shadowRoot?: ShadowRoot | null;
  fecharNoBackdrop?: boolean;
  fecharNoEsc?: boolean;
  onFechar?: () => void;
}

export interface ModalBackdropHandle {
  backdrop: HTMLDivElement;
  dialog: HTMLDivElement;
  header: HTMLDivElement;
  body: HTMLDivElement;
  footer: HTMLDivElement;
  fechar: () => void;
}

/**
 * Cria um modal padronizado com backdrop, cabeçalho, corpo rolável, rodapé,
 * fechamento por Esc/backdrop e remoção automática de listeners.
 */
export function criarModalBackdrop(opts: ModalBackdropOptions): ModalBackdropHandle {
  const mount: ShadowRoot | HTMLElement = opts.shadowRoot ?? document.body;
  injetarEstiloUnico('rp-dialog-kit-base', BASE_DIALOG_CSS, opts.shadowRoot ?? document);

  if (opts.id) {
    mount.querySelector(`#${opts.id}`)?.remove();
  }

  const backdrop = document.createElement('div');
  backdrop.className = 'rp-kit-backdrop';
  if (opts.id) backdrop.id = opts.id;

  const dialog = document.createElement('div');
  dialog.className = 'rp-kit-dialog';
  if (opts.largura) {
    dialog.style.width = opts.largura;
  }

  const header = document.createElement('div');
  header.className = 'rp-kit-header';
  if (opts.corCabecalho) {
    header.style.background = opts.corCabecalho;
  }

  const titleEl = document.createElement('h3');
  titleEl.className = 'rp-kit-title';
  titleEl.textContent = opts.titulo;

  const btnClose = document.createElement('button');
  btnClose.type = 'button';
  btnClose.className = 'rp-kit-close';
  btnClose.setAttribute('aria-label', 'Fechar');
  btnClose.textContent = '✕';

  header.append(titleEl, btnClose);

  const body = document.createElement('div');
  body.className = 'rp-kit-body';

  const footer = document.createElement('div');
  footer.className = 'rp-kit-footer';

  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);
  mount.appendChild(backdrop);

  let fechado = false;
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      fechar();
    }
  };

  const fechar = () => {
    if (fechado) return;
    fechado = true;
    window.removeEventListener('keydown', onKeyDown, true);
    backdrop.remove();
    opts.onFechar?.();
  };

  btnClose.addEventListener('click', fechar);
  if (opts.fecharNoBackdrop !== false) {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) fechar();
    });
  }
  if (opts.fecharNoEsc !== false) {
    window.addEventListener('keydown', onKeyDown, true);
  }

  return { backdrop, dialog, header, body, footer, fechar };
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
