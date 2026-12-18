import { normPeticao } from '@/robo/peticao/regras';
import { filtrarRascunhosAssinaveis, type ItemRascunhoTimeline } from './rascunhos';

export const CLASSE_BTN_ASSINAR_RASC_TL = 'robopje-btn-assinar-rascunho-tl';

let rascunhosAtivos: ItemRascunhoTimeline[] = [];
let onAssinarAtivo: ((item: ItemRascunhoTimeline) => Promise<void>) | null = null;
let observerTl: MutationObserver | null = null;
let timerDebounce: ReturnType<typeof setTimeout> | null = null;

function aplicarEstiloBotaoInline(btn: HTMLButtonElement): void {
  btn.style.cssText =
    'display:inline-flex;align-items:center;gap:4px;margin-left:8px;' +
    'padding:2px 8px;border-radius:12px;border:1px solid #059669;' +
    'background:#10b981;color:#ffffff;font:600 11px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'cursor:pointer;vertical-align:middle;white-space:nowrap;' +
    'box-shadow:0 1px 2px rgba(15,23,42,.18);transition:background-color .15s ease,opacity .15s ease;';
}

function extrairIdentificadoresItem(item: ItemRascunhoTimeline): {
  idNum: string;
  idUnico: string;
  tipoNorm: string;
  tituloNorm: string;
} {
  const raw = (item.raw ?? {}) as Record<string, unknown>;
  const idNum = item.id ? String(item.id) : '';
  const idUnico = String(raw.idUnicoDocumento ?? raw.identificadorUnico ?? '').trim().toLowerCase();
  const tipoNorm = normPeticao(item.tipo ?? '');
  const tituloNorm = normPeticao(item.titulo ?? '');
  return { idNum, idUnico, tipoNorm, tituloNorm };
}

function localizarLinkRascunhoNaTimeline(
  item: ItemRascunhoTimeline,
  doc: Document,
  usados: Set<Element>,
): HTMLAnchorElement | null {
  const { idNum, idUnico, tipoNorm, tituloNorm } = extrairIdentificadoresItem(item);
  const links = Array.from(
    doc.querySelectorAll<HTMLAnchorElement>(
      'pje-timeline a.tl-documento:not([target="_blank"]):not([id^="anexo_"]), ' +
        'li.tl-item-container a.tl-documento:not([target="_blank"]):not([id^="anexo_"]), ' +
        'a.tl-documento:not([target="_blank"]):not([id^="anexo_"])',
    ),
  );
  if (links.length === 0) return null;

  // 1) Match exato por idUnicoDocumento ou id numérico no id/href/texto do link ou container
  for (const link of links) {
    if (usados.has(link)) continue;
    const container = link.closest('li.tl-item-container') ?? link.parentElement;
    const idAttr = `${link.id ?? ''} ${container?.id ?? ''}`.toLowerCase();
    const href = (link.getAttribute('href') ?? '').toLowerCase();
    const txt = (link.textContent ?? '').toLowerCase();

    if (idUnico && idUnico.length >= 5) {
      if (idAttr.includes(idUnico) || href.includes(idUnico) || txt.includes(idUnico)) {
        return link;
      }
    }
    if (idNum && idNum.length >= 5) {
      if (idAttr.includes(idNum) || href.includes(idNum)) {
        return link;
      }
    }
  }

  // 2) Fallback: match por título/tipo em item sem data de assinatura (ou no topo da timeline)
  const alvoTexto = tituloNorm || tipoNorm;
  if (!alvoTexto) return null;
  for (const link of links) {
    if (usados.has(link)) continue;
    const txtNorm = normPeticao(link.textContent ?? '');
    if (!txtNorm) continue;
    if (
      (tituloNorm && txtNorm.includes(tituloNorm)) ||
      (tipoNorm && txtNorm.includes(tipoNorm))
    ) {
      return link;
    }
  }

  return null;
}

export function removerBotoesAssinarRascunhoTimeline(doc: Document = document): void {
  doc.querySelectorAll(`.${CLASSE_BTN_ASSINAR_RASC_TL}`).forEach((el) => el.remove());
}

function renderizarBotoesNoDom(doc: Document = document): void {
  const assinaveis = filtrarRascunhosAssinaveis(rascunhosAtivos);
  if (assinaveis.length === 0 || !onAssinarAtivo) {
    removerBotoesAssinarRascunhoTimeline(doc);
    return;
  }

  const idsEsperados = new Set(assinaveis.map((it) => String(it.id)));
  doc.querySelectorAll<HTMLButtonElement>(`.${CLASSE_BTN_ASSINAR_RASC_TL}`).forEach((btn) => {
    const bid = btn.dataset.rascunhoId ?? '';
    if (!idsEsperados.has(bid)) btn.remove();
  });

  const usados = new Set<Element>();
  for (const item of assinaveis) {
    const link = localizarLinkRascunhoNaTimeline(item, doc, usados);
    if (!link || !link.parentElement) continue;
    usados.add(link);

    const existente = link.parentElement.querySelector<HTMLButtonElement>(
      `.${CLASSE_BTN_ASSINAR_RASC_TL}[data-rascunho-id="${CSS.escape(String(item.id))}"]`,
    );
    if (existente) continue;

    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = CLASSE_BTN_ASSINAR_RASC_TL;
    btn.dataset.role = CLASSE_BTN_ASSINAR_RASC_TL;
    btn.dataset.rascunhoId = String(item.id);
    btn.textContent = '✍️ Assinar';
    btn.title = `Assinar ${item.labelCategoria}${item.tipo ? ` (${item.tipo})` : ''}`;
    aplicarEstiloBotaoInline(btn);

    btn.addEventListener('mouseenter', () => {
      if (!btn.disabled) btn.style.background = '#059669';
    });
    btn.addEventListener('mouseleave', () => {
      if (!btn.disabled) btn.style.background = '#10b981';
    });

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.disabled || !onAssinarAtivo) return;

      btn.disabled = true;
      btn.style.opacity = '0.78';
      btn.style.cursor = 'wait';
      btn.textContent = '⏳ Assinando...';

      try {
        await onAssinarAtivo(item);
        if (btn.isConnected) {
          btn.textContent = '✅ Assinado';
          btn.style.background = '#15803d';
          btn.style.borderColor = '#166534';
        }
      } catch {
        if (btn.isConnected) {
          btn.disabled = false;
          btn.style.opacity = '1';
          btn.style.cursor = 'pointer';
          btn.textContent = '✍️ Assinar';
          aplicarEstiloBotaoInline(btn);
        }
      }
    });

    link.insertAdjacentElement('afterend', btn);
  }
}

function desconectarObserver(): void {
  if (timerDebounce) {
    clearTimeout(timerDebounce);
    timerDebounce = null;
  }
  observerTl?.disconnect();
  observerTl = null;
}

/**
 * Sincroniza botões inline "✍️ Assinar" ao lado de cada rascunho não assinado na timeline do PJe.
 */
export function sincronizarBotoesAssinarRascunhoTimeline(
  itens: ItemRascunhoTimeline[],
  onAssinar: ((item: ItemRascunhoTimeline) => Promise<void>) | null,
  doc: Document = document,
): void {
  rascunhosAtivos = filtrarRascunhosAssinaveis(itens);
  onAssinarAtivo = onAssinar;

  if (rascunhosAtivos.length === 0 || !onAssinarAtivo) {
    desconectarObserver();
    removerBotoesAssinarRascunhoTimeline(doc);
    return;
  }

  renderizarBotoesNoDom(doc);

  if (!observerTl && typeof MutationObserver !== 'undefined') {
    const raiz = doc.querySelector('pje-timeline') ?? doc.body;
    if (raiz) {
      observerTl = new MutationObserver(() => {
        if (rascunhosAtivos.length === 0) return;
        if (timerDebounce) clearTimeout(timerDebounce);
        timerDebounce = setTimeout(() => {
          timerDebounce = null;
          renderizarBotoesNoDom(doc);
        }, 150);
      });
      observerTl.observe(raiz, { childList: true, subtree: true });
    }
  }
}

export function destruirBotoesAssinarRascunhoTimeline(doc: Document = document): void {
  rascunhosAtivos = [];
  onAssinarAtivo = null;
  desconectarObserver();
  removerBotoesAssinarRascunhoTimeline(doc);
}
