import { copiarParaClipboard } from '@/core/gm/sandbox';
import { VARIAVEIS_MODELO_MAISPJE } from '@/pje-api/variaveis-modelo';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export const ROTA_MODELOS_DOCUMENTOS = '/configuracao/modelos-documentos';
export const ID_CONTAINER_VARIAVEIS_MODELO = 'robopje_barra_select_variaveis';
export const ID_SELECT_VARIAVEIS_MODELO = 'robopje_select_variaveis_modelo';
const ID_ESTILO_VARIAVEIS_MODELO = 'robopje-modelos-variaveis-css';

interface Ck5WriterLike {
  insertText: (text: string, position: unknown) => void;
  setSelection?: (position: unknown) => void;
  createPositionAt?: (item: unknown, offset: number | 'end') => unknown;
}

interface Ck5InstanceLike {
  model?: {
    document?: {
      selection?: {
        getFirstPosition?: () => unknown;
        isCollapsed?: boolean;
      };
      getRoot?: () => unknown;
    };
    change?: (cb: (writer: Ck5WriterLike) => void) => void;
    insertContent?: (content: unknown) => void;
  };
  editing?: {
    view?: {
      focus?: () => void;
    };
  };
  getData?: () => string;
  setData?: (html: string) => void;
}

interface Ck4InstanceLike {
  insertText?: (text: string) => void;
  insertHtml?: (html: string) => void;
  focus?: () => void;
}

export interface ControleBarraVariaveisModelos {
  atualizar: () => boolean;
  desconectar: () => void;
}

let controleAtivo: ControleBarraVariaveisModelos | null = null;

export function ehRotaEdicaoModelos(
  pathname: string = typeof window !== 'undefined' ? window.location.pathname : '',
): boolean {
  const p = String(pathname || '').toLowerCase();
  return p.includes(ROTA_MODELOS_DOCUMENTOS) || p.includes('/modelos-documentos');
}

function obterInstanciaCkeditor5(doc: Document): Ck5InstanceLike | null {
  const candidatos = Array.from(
    doc.querySelectorAll<HTMLElement>(
      'pje-modelos-documentos pje-editor .ck-editor__editable, pje-editor .ck-editor__editable, .ck-editor__editable',
    ),
  );
  for (const editable of candidatos) {
    const edCk = editable as HTMLElement & { ckeditorInstance?: Ck5InstanceLike };
    const parentCk = editable.closest('.ck-editor') as
      | (HTMLElement & { ckeditorInstance?: Ck5InstanceLike })
      | null;
    const inst = edCk.ckeditorInstance ?? parentCk?.ckeditorInstance;
    if (inst?.model?.change) return inst;
  }
  return null;
}

/**
 * Insere a variável `[maisPje:...]` na posição atual do cursor no editor da tela de modelos.
 */
export function inserirVariavelNoEditorModelos(
  variavel: string,
  doc: Document = document,
): boolean {
  const valor = String(variavel ?? '').trim();
  if (!valor) return false;

  // 1) CKEditor 5 (editor nativo da tela /configuracao/modelos-documentos no PJe-KZ)
  const ck5 = obterInstanciaCkeditor5(doc);
  if (ck5?.model?.change) {
    try {
      let inserido = false;
      ck5.model.change((writer) => {
        const sel = ck5.model?.document?.selection;
        let pos = sel?.getFirstPosition?.();
        if (!pos && ck5.model?.document?.getRoot && writer.createPositionAt) {
          pos = writer.createPositionAt(ck5.model.document.getRoot(), 'end');
        }
        if (pos) {
          writer.insertText(valor, pos);
          inserido = true;
        }
      });
      if (inserido) {
        ck5.editing?.view?.focus?.();
        return true;
      }
    } catch {
      // cai para fallbacks abaixo
    }
  }

  // 2) Fallback CKEditor 4 (caso algum regional use instância legada)
  const g = globalThis as unknown as {
    CKEDITOR?: { instances?: Record<string, Ck4InstanceLike> };
  };
  const ck4 = g.CKEDITOR?.instances ? Object.values(g.CKEDITOR.instances)[0] : undefined;
  if (ck4) {
    try {
      if (typeof ck4.insertText === 'function') {
        ck4.focus?.();
        ck4.insertText(valor);
        return true;
      }
      if (typeof ck4.insertHtml === 'function') {
        ck4.focus?.();
        ck4.insertHtml(valor);
        return true;
      }
    } catch {
      // cai para fallback DOM
    }
  }

  // 3) Fallback DOM direto no contenteditable
  const editable = doc.querySelector<HTMLElement>(
    'pje-editor .ck-editor__editable[contenteditable="true"], .ck-editor__editable[contenteditable="true"], [contenteditable="true"]',
  );
  if (editable) {
    try {
      editable.focus();
      if (typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, valor)) {
        return true;
      }
      editable.append(doc.createTextNode(valor));
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      editable.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch {
      // sem sucesso no DOM
    }
  }

  return false;
}

function injetarEstilosBarraVariaveis(doc: Document): void {
  injetarEstiloUnico(
    ID_ESTILO_VARIAVEIS_MODELO,
    `
#${ID_CONTAINER_VARIAVEIS_MODELO} {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  margin: 4px 6px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font-family: "Open Sans", system-ui, -apple-system, sans-serif;
  font-size: 12px;
}
#${ID_CONTAINER_VARIAVEIS_MODELO} .rp-var-rotulo {
  font-weight: 600;
  color: #1e3a8a;
  white-space: nowrap;
  user-select: none;
}
#${ID_SELECT_VARIAVEIS_MODELO} {
  height: 28px;
  min-width: 240px;
  max-width: 320px;
  padding: 2px 8px;
  border: 1px solid #94a3b8;
  border-radius: 4px;
  background: #ffffff;
  color: #0f172a;
  font-size: 12px;
  cursor: pointer;
}
#${ID_SELECT_VARIAVEIS_MODELO}:focus {
  outline: none;
  border-color: #1d4ed8;
  box-shadow: 0 0 0 2px rgba(29, 78, 216, 0.18);
}
`,
    doc,
  );
}

export function criarBarraVariaveisModelos(doc: Document = document): HTMLDivElement {
  const container = doc.createElement('div');
  container.id = ID_CONTAINER_VARIAVEIS_MODELO;
  container.style.backgroundColor = 'revert';

  const rotulo = doc.createElement('span');
  rotulo.className = 'rp-var-rotulo';
  rotulo.textContent = '🤖 Variáveis via RoboPJE';

  const select = doc.createElement('select');
  select.id = ID_SELECT_VARIAVEIS_MODELO;
  select.setAttribute('aria-label', 'Variáveis via RoboPJE');

  const optPadrao = doc.createElement('option');
  optPadrao.disabled = true;
  optPadrao.selected = true;
  optPadrao.value = '';
  optPadrao.textContent = 'Variáveis via RoboPJE';
  select.appendChild(optPadrao);

  for (const item of VARIAVEIS_MODELO_MAISPJE) {
    const opt = doc.createElement('option');
    opt.value = item.valor;
    opt.textContent = item.label;
    select.appendChild(opt);
  }

  select.addEventListener('change', () => {
    const escolhida = select.value;
    if (!escolhida) return;

    const inserido = inserirVariavelNoEditorModelos(escolhida, doc);
    if (inserido) {
      mostrarToast(`Variável ${escolhida} inserida no editor.`, {
        tipo: 'sucesso',
        duracaoMs: 2200,
      });
    } else {
      void copiarParaClipboard(escolhida).then((copiado) => {
        mostrarToast(
          copiado
            ? `Variável ${escolhida} copiada (posicione o cursor no editor e cole).`
            : `Selecione o editor do modelo antes de inserir ${escolhida}.`,
          { tipo: 'aviso', duracaoMs: 2800 },
        );
      });
    }

    select.value = '';
    optPadrao.selected = true;
  });

  container.append(rotulo, select);
  return container;
}

function localizarPontoDeInjecao(doc: Document): Element | null {
  return (
    doc.querySelector('pje-modelos-documentos pje-editor .topo-fixo-editor') ??
    doc.querySelector('pje-editor .topo-fixo-editor') ??
    doc.querySelector('pje-modelos-documentos .editor-form-container') ??
    doc.querySelector('pje-modelos-documentos .editor-main-container')
  );
}

export function sincronizarBarraVariaveisModelos(doc: Document = document): boolean {
  if (!ehRotaEdicaoModelos(doc.defaultView?.location?.pathname ?? globalThis.location?.pathname)) {
    return false;
  }
  if (doc.getElementById(ID_CONTAINER_VARIAVEIS_MODELO)) {
    return true;
  }

  const alvo = localizarPontoDeInjecao(doc);
  if (!alvo) return false;

  injetarEstilosBarraVariaveis(doc);
  const barra = criarBarraVariaveisModelos(doc);
  alvo.appendChild(barra);
  return true;
}

export function iniciarBarraVariaveisModelos(
  doc: Document = document,
): ControleBarraVariaveisModelos {
  controleAtivo?.desconectar();

  sincronizarBarraVariaveisModelos(doc);

  let obs: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined' && doc.body) {
    obs = new MutationObserver(() => {
      if (!doc.getElementById(ID_CONTAINER_VARIAVEIS_MODELO)) {
        sincronizarBarraVariaveisModelos(doc);
      }
    });
    obs.observe(doc.body, { childList: true, subtree: true });
  }

  const controle: ControleBarraVariaveisModelos = {
    atualizar: () => sincronizarBarraVariaveisModelos(doc),
    desconectar: () => {
      obs?.disconnect();
      obs = null;
      doc.getElementById(ID_CONTAINER_VARIAVEIS_MODELO)?.remove();
      if (controleAtivo === controle) {
        controleAtivo = null;
      }
    },
  };
  controleAtivo = controle;
  return controle;
}

export function pararBarraVariaveisModelos(): void {
  controleAtivo?.desconectar();
  controleAtivo = null;
}
