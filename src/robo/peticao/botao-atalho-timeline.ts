export const CLASSE_WRAP_ANALISAR_PETICOES = 'robopje-atalho-peticoes-wrap';
export const CLASSE_BTN_ANALISAR_PETICOES = 'robopje-btn-analisar-peticoes';
export const SELETOR_BOTAO_FILTRAR_TIMELINE =
  'button[name="Mostrar ou Esconder Filtros"], button[aria-label="Filtrar"].botao-menu';

export interface ControleBotaoAnalisarPeticoes {
  desconectar: () => void;
}

export interface OpcoesBotaoAnalisarPeticoes {
  idProcesso: number;
  onExecutar: (idProcesso: number) => Promise<unknown>;
  doc?: Document;
}

function aplicarEstiloBotaoPadrao(btn: HTMLButtonElement): void {
  btn.style.cssText =
    'display:inline-flex;align-items:center;justify-content:center;gap:6px;' +
    'padding:5px 12px;border-radius:18px;border:1px solid #6d28d9;' +
    'background:#7c3aed;color:#ffffff;box-shadow:0 1px 3px rgba(15,23,42,.22);' +
    'font:600 12px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'cursor:pointer;transition:background-color .15s ease,opacity .15s ease;';
}

export function removerBotaoAnalisarPeticoesTimeline(doc: Document = document): void {
  doc.querySelectorAll(`.${CLASSE_WRAP_ANALISAR_PETICOES}`).forEach((el) => el.remove());
}

/**
 * Injeta o botão "Analisar petições" logo abaixo do botão "Filtrar" na barra de busca da timeline (`/detalhe`),
 * funcionando como atalho direto para o Executar da rotina de petições (`robo_peticao`).
 */
export function injetarBotaoAnalisarPeticoesNoDom(opts: OpcoesBotaoAnalisarPeticoes): HTMLButtonElement | null {
  const doc = opts.doc ?? document;
  const existente = doc.querySelector<HTMLButtonElement>(`.${CLASSE_BTN_ANALISAR_PETICOES}`);
  if (existente) {
    existente.dataset.idProcesso = String(opts.idProcesso);
    return existente;
  }

  const btnFiltrar = doc.querySelector<HTMLButtonElement>(SELETOR_BOTAO_FILTRAR_TIMELINE);
  if (!btnFiltrar) return null;

  const ancora =
    btnFiltrar.closest<HTMLElement>('.tl-grupo-busca-textual') ?? btnFiltrar.parentElement;
  if (!ancora || !ancora.parentElement) return null;

  const wrap = doc.createElement('div');
  wrap.className = CLASSE_WRAP_ANALISAR_PETICOES;
  wrap.dataset.role = CLASSE_WRAP_ANALISAR_PETICOES;
  wrap.style.cssText = 'display:flex;justify-content:flex-end;align-items:center;width:100%;margin-top:6px;';

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = CLASSE_BTN_ANALISAR_PETICOES;
  btn.dataset.role = CLASSE_BTN_ANALISAR_PETICOES;
  btn.dataset.idProcesso = String(opts.idProcesso);
  btn.setAttribute('aria-label', 'Analisar petições');
  btn.title = 'Atalho RoboPJE: executa a rotina de análise de petições neste processo';
  btn.textContent = '📑 Analisar petições';
  aplicarEstiloBotaoPadrao(btn);

  btn.addEventListener('mouseenter', () => {
    if (!btn.disabled) btn.style.background = '#6d28d9';
  });
  btn.addEventListener('mouseleave', () => {
    if (!btn.disabled) btn.style.background = '#7c3aed';
  });

  btn.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (btn.disabled) return;
    const pid = Number(btn.dataset.idProcesso || opts.idProcesso);
    if (!Number.isFinite(pid) || pid <= 0) return;

    btn.disabled = true;
    btn.style.opacity = '0.82';
    btn.style.cursor = 'wait';
    btn.textContent = '⏳ Analisando...';

    try {
      const res = (await opts.onExecutar(pid)) as
        | { ok?: boolean; executada?: boolean; casou?: boolean }
        | undefined;
      if (res && res.ok === false) {
        btn.textContent = '⚠️ Falha ao analisar';
        btn.style.background = '#b91c1c';
        btn.style.borderColor = '#991b1b';
      } else if (res && res.casou === false) {
        btn.textContent = '📄 Sem regra casada';
        btn.style.background = '#475569';
        btn.style.borderColor = '#334155';
      } else {
        btn.textContent = '✅ Petições analisadas';
        btn.style.background = '#15803d';
        btn.style.borderColor = '#166534';
      }
    } catch {
      btn.textContent = '⚠️ Erro na análise';
      btn.style.background = '#b91c1c';
      btn.style.borderColor = '#991b1b';
    } finally {
      setTimeout(() => {
        if (!btn.isConnected) return;
        btn.disabled = false;
        btn.textContent = '📑 Analisar petições';
        aplicarEstiloBotaoPadrao(btn);
      }, 2400);
    }
  });

  wrap.appendChild(btn);
  ancora.insertAdjacentElement('afterend', wrap);
  return btn;
}

/**
 * Mantém o botão "Analisar petições" sincronizado abaixo do botão "Filtrar" na rota `/detalhe`,
 * reagindo a re-renderizações do Angular via MutationObserver.
 */
export function instalarBotaoAnalisarPeticoesTimeline(
  opts: OpcoesBotaoAnalisarPeticoes,
): ControleBotaoAnalisarPeticoes {
  const doc = opts.doc ?? document;
  removerBotaoAnalisarPeticoesTimeline(doc);

  const pid = Number(opts.idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return { desconectar: () => undefined };
  }

  let cancelado = false;
  let observer: MutationObserver | null = null;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;

  const aplicar = () => {
    if (cancelado) return;
    injetarBotaoAnalisarPeticoesNoDom({ ...opts, idProcesso: pid, doc });
  };

  aplicar();

  if (typeof MutationObserver !== 'undefined') {
    const raiz = doc.querySelector('pje-timeline') ?? doc.body;
    if (raiz) {
      observer = new MutationObserver(() => {
        if (cancelado) return;
        if (timerDebounce) clearTimeout(timerDebounce);
        timerDebounce = setTimeout(aplicar, 120);
      });
      observer.observe(raiz, { childList: true, subtree: true });
    }
  }

  return {
    desconectar: () => {
      cancelado = true;
      if (timerDebounce) clearTimeout(timerDebounce);
      observer?.disconnect();
      observer = null;
      removerBotaoAnalisarPeticoesTimeline(doc);
    },
  };
}
