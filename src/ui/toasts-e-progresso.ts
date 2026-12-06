export const FEEDBACK_HOST_ID = 'robopje-feedback-host';

export type TipoToast = 'info' | 'sucesso' | 'aviso' | 'erro';

export interface ToastOptions {
  tipo?: TipoToast;
  duracaoMs?: number;
}

export interface ToastHandle {
  el: HTMLElement;
  shadow: ShadowRoot;
  fechar: () => void;
}

export type StatusEtapaProgresso = 'pendente' | 'executando' | 'concluido' | 'erro' | 'ignorado';

export interface EtapaProgressoDef {
  id: string;
  rotulo: string;
  status?: StatusEtapaProgresso;
  detalhe?: string;
}

export interface CardProgressoHandle {
  el: HTMLElement;
  shadow: ShadowRoot;
  setSubtitulo: (subtitulo: string) => void;
  setEtapa: (id: string, status: StatusEtapaProgresso, detalhe?: string) => void;
  finalizar: (ok: boolean, msg: string) => void;
  fechar: () => void;
}

const FEEDBACK_CSS = `
:host {
  all: initial;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.toast-stack {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 360px;
}
.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  color: #f8fafc;
  background: #0f172a;
  border: 1px solid #334155;
  box-shadow: 0 12px 28px rgba(15, 23, 42, .35);
  font: 600 12.5px/1.35 system-ui;
}
.toast[data-toast-tipo="sucesso"] { background: #14532d; border-color: #15803d; }
.toast[data-toast-tipo="aviso"] { background: #78350f; border-color: #d97706; }
.toast[data-toast-tipo="erro"] { background: #7f1d1d; border-color: #dc2626; }
.toast-msg { flex: 1; }
.close-btn {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: 700 12px system-ui;
  opacity: .8;
  padding: 2px 4px;
}
.close-btn:hover { opacity: 1; }

.progress-stack {
  position: fixed;
  left: 18px;
  bottom: 18px;
  z-index: 2147483646;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 360px;
  max-width: 92vw;
}
.prog-card {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  box-shadow: 0 18px 40px rgba(15, 23, 42, .28);
  overflow: hidden;
}
.prog-card[data-finalizado="ok"] { border-color: #15803d; }
.prog-card[data-finalizado="erro"] { border-color: #dc2626; }
.prog-head {
  background: #0f172a;
  color: #f8fafc;
  padding: 9px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.prog-head-text { flex: 1; min-width: 0; }
.prog-title { margin: 0; font: 700 13px/1.2 system-ui; }
.prog-subtitle { margin: 2px 0 0; font: 400 11.5px/1.25 system-ui; color: #cbd5e1; }
.prog-list {
  list-style: none;
  margin: 0;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.prog-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font: 500 12px/1.35 system-ui;
  color: #334155;
}
.prog-item[data-etapa-status="executando"] { color: #0369a1; font-weight: 600; }
.prog-item[data-etapa-status="concluido"] { color: #15803d; }
.prog-item[data-etapa-status="erro"] { color: #dc2626; font-weight: 600; }
.prog-item[data-etapa-status="ignorado"] { color: #64748b; }
.etapa-body { flex: 1; min-width: 0; }
.etapa-detalhe { display: block; font: 400 11px/1.3 system-ui; color: #64748b; margin-top: 1px; }
.prog-footer {
  padding: 8px 12px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  font: 600 12px/1.35 system-ui;
  color: #334155;
}
.prog-footer[hidden] { display: none; }
.prog-footer[data-final-ok="true"] { background: #f0fdf4; color: #166534; }
.prog-footer[data-final-ok="false"] { background: #fef2f2; color: #991b1b; }
`;

const ICONES_STATUS: Record<StatusEtapaProgresso, string> = {
  pendente: '⏳',
  executando: '🔄',
  concluido: '✅',
  erro: '❌',
  ignorado: '⏭️',
};

const ICONES_TOAST: Record<TipoToast, string> = {
  info: 'ℹ️',
  sucesso: '✅',
  aviso: '⚠️',
  erro: '❌',
};

interface FeedbackRoot {
  host: HTMLElement;
  shadow: ShadowRoot;
  toastStack: HTMLDivElement;
  progressStack: HTMLDivElement;
}

const _closedFeedbackShadows = new WeakMap<HTMLElement, ShadowRoot>();

function garantirHostFeedback(): FeedbackRoot {
  let host = document.getElementById(FEEDBACK_HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = FEEDBACK_HOST_ID;
    document.body.appendChild(host);
  }

  let shadow = _closedFeedbackShadows.get(host) ?? host.shadowRoot;
  if (!shadow) {
    shadow = host.attachShadow({ mode: 'closed' });
    _closedFeedbackShadows.set(host, shadow);
  }

  let toastStack = shadow.querySelector<HTMLDivElement>('.toast-stack');
  let progressStack = shadow.querySelector<HTMLDivElement>('.progress-stack');

  if (!toastStack || !progressStack) {
    shadow.replaceChildren();
    const style = document.createElement('style');
    style.textContent = FEEDBACK_CSS;

    progressStack = document.createElement('div');
    progressStack.className = 'progress-stack';

    toastStack = document.createElement('div');
    toastStack.className = 'toast-stack';

    shadow.append(style, progressStack, toastStack);
  }

  return { host, shadow, toastStack, progressStack };
}

/**
 * Exibe um toast discreto dentro de um Shadow DOM dedicado (`#robopje-feedback-host`).
 */
export function mostrarToast(msg: string, opts: ToastOptions = {}): ToastHandle {
  const { shadow, toastStack } = garantirHostFeedback();
  const tipo: TipoToast = opts.tipo ?? 'info';
  const duracaoMs = opts.duracaoMs ?? 3800;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');
  toast.dataset.toastTipo = tipo;

  const icone = document.createElement('span');
  icone.textContent = ICONES_TOAST[tipo];

  const texto = document.createElement('span');
  texto.className = 'toast-msg';
  texto.textContent = msg;

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'close-btn';
  btnFechar.textContent = '✕';
  btnFechar.setAttribute('aria-label', 'Fechar notificação');

  let timer: ReturnType<typeof setTimeout> | null = null;
  const fechar = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    toast.remove();
  };

  btnFechar.addEventListener('click', fechar);
  toast.append(icone, texto, btnFechar);
  toastStack.appendChild(toast);

  if (duracaoMs > 0) {
    timer = setTimeout(fechar, duracaoMs);
  }

  return { el: toast, shadow, fechar };
}

/**
 * Cria um card de progresso com etapas atualizáveis em tempo real dentro de `#robopje-feedback-host`.
 */
export function criarCardProgresso(
  titulo: string,
  etapas: EtapaProgressoDef[],
): CardProgressoHandle {
  const { shadow, progressStack } = garantirHostFeedback();

  const card = document.createElement('section');
  card.className = 'prog-card';
  card.setAttribute('aria-label', titulo);

  const head = document.createElement('div');
  head.className = 'prog-head';

  const headText = document.createElement('div');
  headText.className = 'prog-head-text';

  const h = document.createElement('h4');
  h.className = 'prog-title';
  h.textContent = titulo;

  const sub = document.createElement('p');
  sub.className = 'prog-subtitle';
  sub.hidden = true;

  headText.append(h, sub);

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'close-btn';
  btnFechar.textContent = '✕';
  btnFechar.setAttribute('aria-label', 'Fechar progresso');

  head.append(headText, btnFechar);

  const lista = document.createElement('ul');
  lista.className = 'prog-list';

  const mapaEtapas = new Map<
    string,
    {
      li: HTMLLIElement;
      iconeEl: HTMLSpanElement;
      rotuloEl: HTMLSpanElement;
      detalheEl: HTMLSpanElement;
    }
  >();

  function adicionarItemEtapa(def: EtapaProgressoDef) {
    const status: StatusEtapaProgresso = def.status ?? 'pendente';
    const li = document.createElement('li');
    li.className = 'prog-item';
    li.dataset.etapaId = def.id;
    li.dataset.etapaStatus = status;

    const iconeEl = document.createElement('span');
    iconeEl.className = 'etapa-icone';
    iconeEl.textContent = ICONES_STATUS[status];

    const body = document.createElement('div');
    body.className = 'etapa-body';

    const rotuloEl = document.createElement('span');
    rotuloEl.className = 'etapa-rotulo';
    rotuloEl.textContent = def.rotulo;

    const detalheEl = document.createElement('span');
    detalheEl.className = 'etapa-detalhe';
    detalheEl.textContent = def.detalhe ?? '';
    detalheEl.hidden = !def.detalhe;

    body.append(rotuloEl, detalheEl);
    li.append(iconeEl, body);
    lista.appendChild(li);

    const refs = { li, iconeEl, rotuloEl, detalheEl };
    mapaEtapas.set(def.id, refs);
    return refs;
  }

  for (const etapa of etapas) {
    adicionarItemEtapa(etapa);
  }

  const footer = document.createElement('div');
  footer.className = 'prog-footer';
  footer.hidden = true;

  const fechar = () => {
    card.remove();
  };

  btnFechar.addEventListener('click', fechar);
  card.append(head, lista, footer);
  progressStack.appendChild(card);

  return {
    el: card,
    shadow,
    setSubtitulo(texto: string) {
      sub.textContent = texto;
      sub.hidden = !texto.trim();
    },
    setEtapa(id: string, status: StatusEtapaProgresso, detalhe?: string) {
      const refs = mapaEtapas.get(id) ?? adicionarItemEtapa({ id, rotulo: id, status, detalhe });
      refs.li.dataset.etapaStatus = status;
      refs.iconeEl.textContent = ICONES_STATUS[status];
      if (detalhe !== undefined) {
        refs.detalheEl.textContent = detalhe;
        refs.detalheEl.hidden = !detalhe.trim();
      }
    },
    finalizar(ok: boolean, msg: string) {
      card.dataset.finalizado = ok ? 'ok' : 'erro';
      footer.dataset.finalOk = String(ok);
      footer.textContent = msg;
      footer.hidden = false;
    },
    fechar,
  };
}
