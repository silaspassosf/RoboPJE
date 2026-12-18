export const CLASSE_BTN_ATUALIZAR_TAREFA = 'robopje-btn-atualizar-tarefa';

export interface ControleBotaoAtualizarTarefa {
  desconectar: () => void;
}

export interface OpcoesBotaoAtualizarTarefa {
  idProcesso: number;
  onExecutar: (idProcesso: number) => Promise<unknown>;
  doc?: Document;
}

function aplicarEstiloBotao(btn: HTMLButtonElement): void {
  btn.style.cssText =
    'display:inline-flex;align-items:center;justify-content:center;gap:4px;' +
    'margin-left:8px;padding:0 8px;height:23px;border-radius:4px;' +
    'border:1px solid rgba(255,255,255,.55);background:rgba(255,255,255,.14);' +
    'color:inherit;font:600 12px/1 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;' +
    'cursor:pointer;white-space:nowrap;transition:background-color .15s ease,opacity .15s ease;';
}

export function removerBotaoAtualizarTarefa(doc: Document = document): void {
  doc.querySelectorAll(`.${CLASSE_BTN_ATUALIZAR_TAREFA}`).forEach((el) => el.remove());
}

/**
 * Injeta o botão "Atualizar tarefa" ao lado do texto da tarefa no cabeçalho de `/detalhe`.
 * O clique executa o mesmo refresh parcial usado após ações de despacho (sem F5).
 */
export function injetarBotaoAtualizarTarefaNoDom(
  opts: OpcoesBotaoAtualizarTarefa,
): HTMLButtonElement | null {
  const doc = opts.doc ?? document;
  const existente = doc.querySelector<HTMLButtonElement>(`.${CLASSE_BTN_ATUALIZAR_TAREFA}`);
  if (existente) {
    existente.dataset.idProcesso = String(opts.idProcesso);
    return existente;
  }

  const spanTarefa = doc.querySelector<HTMLElement>('.texto-tarefa-processo');
  if (!spanTarefa) return null;
  const ancora = spanTarefa.closest<HTMLElement>('button') ?? spanTarefa;
  if (!ancora.parentElement) return null;

  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = CLASSE_BTN_ATUALIZAR_TAREFA;
  btn.dataset.role = CLASSE_BTN_ATUALIZAR_TAREFA;
  btn.dataset.idProcesso = String(opts.idProcesso);
  btn.setAttribute('aria-label', 'Atualizar tarefa');
  btn.title = 'Atualiza a tarefa exibida no topo sem recarregar a página (F5)';
  btn.textContent = 'Atualizar tarefa';
  aplicarEstiloBotao(btn);

  btn.addEventListener('mouseenter', () => {
    if (!btn.disabled) btn.style.background = 'rgba(255,255,255,.24)';
  });
  btn.addEventListener('mouseleave', () => {
    if (!btn.disabled) btn.style.background = 'rgba(255,255,255,.14)';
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
    btn.textContent = '⏳ Atualizando...';

    try {
      await opts.onExecutar(pid);
      btn.textContent = '✅ Tarefa atualizada';
    } catch {
      btn.textContent = '⚠️ Falha ao atualizar';
    } finally {
      setTimeout(() => {
        if (!btn.isConnected) return;
        btn.disabled = false;
        btn.style.opacity = '';
        btn.style.cursor = 'pointer';
        btn.textContent = 'Atualizar tarefa';
      }, 2400);
    }
  });

  ancora.insertAdjacentElement('afterend', btn);
  return btn;
}

/**
 * Mantém o botão "Atualizar tarefa" sincronizado no cabeçalho de `/detalhe`,
 * reagindo a re-renderizações do Angular via MutationObserver.
 */
export function instalarBotaoAtualizarTarefaDetalhe(
  opts: OpcoesBotaoAtualizarTarefa,
): ControleBotaoAtualizarTarefa {
  const doc = opts.doc ?? document;
  removerBotaoAtualizarTarefa(doc);

  const pid = Number(opts.idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return { desconectar: () => undefined };
  }

  let cancelado = false;
  let observer: MutationObserver | null = null;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;

  const aplicar = () => {
    if (cancelado) return;
    injetarBotaoAtualizarTarefaNoDom({ ...opts, idProcesso: pid, doc });
  };

  aplicar();

  if (typeof MutationObserver !== 'undefined') {
    const raiz =
      doc.querySelector('pje-cabecalho-processo') ??
      doc.querySelector('.cabecalho.processo') ??
      doc.body;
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
      removerBotaoAtualizarTarefa(doc);
    },
  };
}
