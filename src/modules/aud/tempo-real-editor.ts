import { storage } from '@/core/storage/store';
import { sanitizarHtmlAud } from '@/modules/aud/aud-helpers';
import {
  ItemTextoAud,
  extrairNumeroProcessoDoTexto,
} from '@/modules/aud/tempo-real-motor';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export interface CKEditor5Like {
  data: {
    processor: { toView: (html: string) => unknown };
    toModel: (view: unknown) => unknown;
  };
  model: {
    document: {
      selection: { getRanges: () => Iterable<unknown> };
      getRoot?: () => unknown;
    };
    change: (cb: (writer: unknown) => void) => void;
    insertContent: (content: unknown, selectable?: unknown) => void;
    createPositionAt?: (item: unknown, offset: 'end' | number) => unknown;
  };
}

export interface EditorElementLike extends HTMLElement {
  ckeditorInstance?: CKEditor5Like;
}

export interface ResultadoInsercaoAud {
  ok: boolean;
  motivo?: string;
  usouFallbackFim?: boolean;
}

/**
 * Extrai o número CNJ do processo aberto no ambiente `/aud` (documento atual e `window.top`).
 */
export function extrairNumeroProcessoDaPaginaAud(doc: Document = document): string | null {
  const tentarDoc = (d: Document): string | null => {
    const porTitulo = extrairNumeroProcessoDoTexto(d.title ?? '');
    if (porTitulo) return porTitulo;
    const seletores = [
      'h1',
      'h2',
      'h3',
      '[class*="processo"]',
      '[class*="cabecalho"]',
      'header',
      'mat-toolbar',
    ];
    for (const sel of seletores) {
      for (const el of d.querySelectorAll(sel)) {
        const hit = extrairNumeroProcessoDoTexto(el.textContent ?? '');
        if (hit) return hit;
      }
    }
    return extrairNumeroProcessoDoTexto(d.body?.textContent ?? '');
  };

  const local = tentarDoc(doc);
  if (local) return local;

  try {
    if (window.top && window.top.document && window.top.document !== doc) {
      return tentarDoc(window.top.document);
    }
  } catch {
    // top cross-origin
  }
  return null;
}

/**
 * Localiza o CKEditor 5 ativo no documento atual ou em iframes same-origin sem disparar `alert()`.
 */
export function localizarEditorCKEditor(doc: Document = document): EditorElementLike | null {
  const acharNoDoc = (d: Document): EditorElementLike | null => {
    const ck = d.querySelector<EditorElementLike>('.ck-editor__editable[contenteditable="true"]');
    if (ck?.ckeditorInstance) return ck;
    const candidatos = d.querySelectorAll<EditorElementLike>('[contenteditable="true"]');
    for (const el of candidatos) {
      if (el.ckeditorInstance) return el;
    }
    return null;
  };

  const direto = acharNoDoc(doc);
  if (direto) return direto;

  const iframes = doc.querySelectorAll('iframe');
  for (const fr of iframes) {
    try {
      const fdoc = fr.contentDocument;
      if (fdoc) {
        const achado = acharNoDoc(fdoc);
        if (achado) return achado;
      }
    } catch {
      // iframe cross-origin ignorado
    }
  }
  return null;
}

/**
 * Insere HTML no CKEditor 5 sem nunca usar `alert()`.
 * Se a seleção tiver se perdido no clique, faz fallback para o último range conhecido
 * ou para o final do documento, garantindo zero travamento durante audiência ao vivo.
 */
export function inserirHtmlNoEditor(
  editor: EditorElementLike | null,
  html: string,
  ultimoRange?: unknown,
): ResultadoInsercaoAud {
  if (!editor?.ckeditorInstance) {
    return { ok: false, motivo: 'Editor CKEditor 5 não encontrado. Abra a ata primeiro.' };
  }

  const ck = editor.ckeditorInstance;
  let range: unknown = null;
  let usouFallbackFim = false;

  try {
    const ranges = [...ck.model.document.selection.getRanges()];
    range = ranges[0] ?? ultimoRange ?? null;
  } catch {
    range = ultimoRange ?? null;
  }

  if (
    !range &&
    typeof ck.model.document.getRoot === 'function' &&
    typeof ck.model.createPositionAt === 'function'
  ) {
    const root = ck.model.document.getRoot();
    if (root) {
      range = ck.model.createPositionAt(root, 'end');
      usouFallbackFim = true;
    }
  }

  if (!range) {
    return { ok: false, motivo: 'Posicione o cursor na ata antes de inserir.' };
  }

  try {
    const view = ck.data.processor.toView(html);
    const model = ck.data.toModel(view);
    ck.model.change(() => {
      ck.model.insertContent(model, range);
    });
    editor.focus?.();
    return { ok: true, usouFallbackFim };
  } catch (err) {
    return { ok: false, motivo: err instanceof Error ? err.message : String(err) };
  }
}

export function lerRangeSelecionadoCKEditor(editor: EditorElementLike | null): unknown {
  if (!editor?.ckeditorInstance) return null;
  try {
    return [...editor.ckeditorInstance.model.document.selection.getRanges()][0] ?? null;
  } catch {
    return null;
  }
}

export function instalarMonitorSelecaoCKEditor(
  localizarEditor: () => EditorElementLike | null,
  onRange: (range: unknown) => void,
): () => void {
  const onSelectionChange = () => {
    const range = lerRangeSelecionadoCKEditor(localizarEditor());
    if (range) onRange(range);
  };
  document.addEventListener('selectionchange', onSelectionChange, { passive: true });
  return () => {
    document.removeEventListener('selectionchange', onSelectionChange);
  };
}

export const CHAVE_LAYOUT_AUD = 'robopje_aud_layout_v1';

export interface LayoutAud {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function instalarArrastoDockAud(dock: HTMLElement, head: HTMLElement): () => void {
  const layoutSalvo = storage.get<LayoutAud | null>(CHAVE_LAYOUT_AUD, null);
  if (layoutSalvo) {
    dock.style.left = `${Math.max(0, layoutSalvo.left)}px`;
    dock.style.top = `${Math.max(0, layoutSalvo.top)}px`;
    dock.style.right = 'auto';
    dock.style.width = `${Math.max(240, layoutSalvo.width)}px`;
    dock.style.height = `${Math.max(200, layoutSalvo.height)}px`;
    dock.style.maxHeight = 'none';
  }
  const salvarLayoutAud = () => {
    const r = dock.getBoundingClientRect();
    storage.set<LayoutAud>(CHAVE_LAYOUT_AUD, {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    });
  };
  let arrastandoAud = false;
  let offXAud = 0;
  let offYAud = 0;
  head.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement | null)?.closest('button')) return;
    const r = dock.getBoundingClientRect();
    arrastandoAud = true;
    offXAud = ev.clientX - r.left;
    offYAud = ev.clientY - r.top;
    head.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  });
  head.addEventListener('pointermove', (ev) => {
    if (!arrastandoAud) return;
    dock.style.right = 'auto';
    dock.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - offXAud))}px`;
    dock.style.top = `${Math.max(0, Math.min(window.innerHeight - 60, ev.clientY - offYAud))}px`;
  });
  const encerrarArrastoAud = () => {
    if (!arrastandoAud) return;
    arrastandoAud = false;
    salvarLayoutAud();
  };
  head.addEventListener('pointerup', encerrarArrastoAud);
  head.addEventListener('pointercancel', encerrarArrastoAud);
  window.addEventListener('resize', salvarLayoutAud, { passive: true });
  return () => {
    window.removeEventListener('resize', salvarLayoutAud);
  };
}

export function abrirModalEditorHtmlAud(params: {
  shadow: ShadowRoot;
  item: ItemTextoAud;
  onSalvarHtml: (htmlSanitizado: string) => void;
}): void {
  const { shadow, item, onSalvarHtml } = params;
  const overlay = document.createElement('div');
  overlay.className = 'aud-modal-overlay';
  overlay.dataset.role = 'aud-editor-html';

  const dlg = document.createElement('section');
  dlg.className = 'aud-modal';

  const headM = document.createElement('div');
  headM.className = 'aud-modal-head';
  const titulo = document.createElement('h3');
  titulo.textContent = `✏️ Editar HTML — ${item.titulo}`;
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.className = 'aud-icon-btn';
  btnX.textContent = '✕';
  btnX.title = 'Fechar';
  headM.append(titulo, btnX);

  const corpo = document.createElement('div');
  corpo.className = 'aud-modal-body';

  const toolbar = document.createElement('div');
  toolbar.className = 'aud-toolbar';
  toolbar.dataset.role = 'aud-editor-toolbar';

  const editor = document.createElement('div');
  editor.className = 'aud-html-editor';
  editor.dataset.role = 'aud-editor-conteudo';
  editor.contentEditable = 'true';
  editor.spellcheck = false;
  editor.innerHTML = sanitizarHtmlAud(item.html);

  const obterParagrafoAtual = (): HTMLElement | null => {
    const sel =
      (shadow as unknown as { getSelection?: () => Selection | null }).getSelection?.() ??
      window.getSelection();
    let node: Node | null = sel?.anchorNode ?? null;
    while (node && node !== editor) {
      if (node.nodeType === Node.ELEMENT_NODE && /^(P|DIV)$/i.test((node as HTMLElement).tagName)) {
        return node as HTMLElement;
      }
      node = node.parentNode;
    }
    return editor.querySelector('p');
  };

  const addTb = (rotulo: string, dica: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = rotulo;
    b.title = dica;
    b.addEventListener('mousedown', (ev) => ev.preventDefault());
    b.addEventListener('click', () => {
      editor.focus();
      fn();
    });
    toolbar.appendChild(b);
  };
  addTb('B', 'Negrito (Ctrl+B)', () => document.execCommand('bold'));
  addTb('I', 'Itálico (Ctrl+I)', () => document.execCommand('italic'));
  addTb('U', 'Sublinhado (Ctrl+U)', () => document.execCommand('underline'));
  addTb('≡', 'Justificar (Ctrl+J)', () => {
    const p = obterParagrafoAtual();
    if (p) p.style.textAlign = 'justify';
    else document.execCommand('justifyFull');
  });
  addTb('→|', 'Recuo 3cm', () => {
    const p = obterParagrafoAtual();
    if (p) p.style.textIndent = '3cm';
    else document.execCommand('indent');
  });
  addTb('←|', 'Remover recuo', () => {
    const p = obterParagrafoAtual();
    if (p) {
      p.style.textIndent = '';
      p.style.marginLeft = '';
    } else {
      document.execCommand('outdent');
    }
  });
  addTb('¶', 'Parágrafo', () => document.execCommand('formatBlock', false, 'p'));
  addTb('Tx', 'Remover formatação', () => document.execCommand('removeFormat'));

  const dica = document.createElement('div');
  dica.className = 'aud-hint';
  dica.textContent =
    'Mesmo HTML do CKEditor do PJe. O texto é inserido exatamente como estiver aqui.';

  corpo.append(toolbar, dica, editor);

  const foot = document.createElement('div');
  foot.className = 'aud-modal-foot';
  const btnCancelar = document.createElement('button');
  btnCancelar.type = 'button';
  btnCancelar.className = 'sec';
  btnCancelar.textContent = 'Cancelar';
  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.className = 'ok';
  btnSalvar.dataset.role = 'aud-editor-salvar';
  btnSalvar.textContent = '💾 Salvar texto';

  const fechar = () => overlay.remove();
  btnX.addEventListener('click', fechar);
  btnCancelar.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });
  btnSalvar.addEventListener('click', () => {
    const html = sanitizarHtmlAud(editor.innerHTML);
    if (!html) {
      mostrarToast('O texto não pode ficar vazio.', { tipo: 'aviso' });
      return;
    }
    onSalvarHtml(html);
    fechar();
  });

  foot.append(btnCancelar, btnSalvar);
  dlg.append(headM, corpo, foot);
  overlay.appendChild(dlg);
  shadow.appendChild(overlay);
  editor.focus();
}
