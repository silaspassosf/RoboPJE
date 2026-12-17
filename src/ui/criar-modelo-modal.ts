import type { CategoriaAcao } from '@/core/config/acoes-schema';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  VARIAVEIS_NATIVAS_PJE,
  criarModeloDocumentoApi,
  criarSubpastaModeloApi,
  gerarTemplatePadraoModelo,
  listarArvoreModelosEditaveis,
  obterHtmlBrutoModelo,
  type ModeloBaseItem,
  type PastaModeloEditavel,
} from '@/pje-api/modelos-crud';
import { normalizarCompacto } from '@/pje-api/processo';
import { VARIAVEIS_MODELO_MAISPJE } from '@/pje-api/variaveis-modelo';
import { mostrarToast } from '@/ui/toasts-e-progresso';

const CHAVE_ULTIMA_PASTA_MODELO = 'robopje_ultima_pasta_modelo_v1';
const ID_HOST_MODAL_MODELO = 'robopje-criar-modelo-host';

export interface AbrirModalCriarModeloOptions {
  categoria: CategoriaAcao;
  tipoAto?: string;
  diretoNoEditor?: boolean;
  tituloSugerido?: string;
  client?: PjeApiClient;
  doc?: Document;
  onCriado: (res: { id: number; titulo: string }) => void;
  onFechar?: () => void;
}

export interface ModalCriarModeloHandle {
  fechar: () => void;
  shadow: ShadowRoot;
}

const MODAL_MODELO_CSS = `
.rpm-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, .62);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.rpm-dialog {
  width: min(880px, 96vw);
  max-height: 90vh;
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  box-shadow: 0 24px 64px rgba(15, 23, 42, .45);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.rpm-head {
  background: #0f172a;
  color: #f8fafc;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rpm-head h3 { margin: 0; font: 700 13.5px/1.2 system-ui; }
.rpm-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rpm-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}
.rpm-field { display: flex; flex-direction: column; gap: 4px; }
.rpm-field.full { grid-column: 1 / -1; }
.rpm-field label { font: 600 11.5px system-ui; color: #334155; }
.rpm-row-inline { display: flex; gap: 6px; align-items: center; }
.rpm-input, .rpm-select {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  padding: 6px 9px;
  font: 500 12.5px system-ui;
  color: #0f172a;
  background: #ffffff;
}
.rpm-base-box {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: 8px 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}
.rpm-base-box .rpm-input { flex: 1 1 160px; min-width: 140px; }
.rpm-base-box .rpm-select { flex: 2 1 240px; min-width: 180px; }
.rpm-base-preview {
  border: 1px solid #93c5fd;
  border-radius: 8px;
  background: #f8fafc;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.rpm-base-preview[hidden] { display: none; }
.rpm-base-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  background: #eff6ff;
  border-bottom: 1px solid #bfdbfe;
  font: 600 11.5px system-ui;
  color: #1e3a8a;
}
.rpm-base-preview-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rpm-base-preview-acoes { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.rpm-base-preview-body {
  padding: 10px 14px;
  max-height: 180px;
  overflow-y: auto;
  background: #ffffff;
  font-family: "Times New Roman", Georgia, serif;
  font-size: 11pt;
  line-height: 1.45;
  color: #0f172a;
}
.rpm-base-preview-body p { margin: 0 0 6px; }
.rpm-base-preview-empty {
  font: 500 12px system-ui;
  color: #64748b;
  font-style: italic;
}
.rpm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  background: #f1f5f9;
  border: 1px solid #cbd5e1;
  border-bottom: none;
  border-radius: 8px 8px 0 0;
}
.rpm-tb-btn {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  border-radius: 5px;
  padding: 3px 7px;
  font: 600 11.5px system-ui;
  cursor: pointer;
  line-height: 1.3;
}
.rpm-tb-btn:hover { background: #e2e8f0; }
.rpm-tb-btn.ativo { background: #1d4ed8; color: #ffffff; border-color: #1d4ed8; }
.rpm-tb-sep { width: 1px; height: 20px; background: #cbd5e1; margin: 0 3px; }
.rpm-tb-select {
  height: 26px;
  max-width: 215px;
  border: 1px solid #94a3b8;
  border-radius: 5px;
  background: #ffffff;
  color: #0f172a;
  font: 500 11.5px system-ui;
  padding: 0 6px;
  cursor: pointer;
}
.rpm-editor-wrap {
  border: 1px solid #cbd5e1;
  border-radius: 0 0 8px 8px;
  background: #ffffff;
  min-height: 270px;
  max-height: 44vh;
  overflow-y: auto;
}
.rpm-editor-visual {
  min-height: 254px;
  padding: 16px 20px;
  outline: none;
  font-family: "Times New Roman", Georgia, serif;
  font-size: 12pt;
  line-height: 1.5;
  color: #0f172a;
}
.rpm-editor-visual p { margin: 0 0 8px; }
.rpm-editor-html {
  width: 100%;
  min-height: 264px;
  box-sizing: border-box;
  border: none;
  padding: 10px 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 1.45;
  resize: vertical;
  outline: none;
}
.rpm-status { font: 500 12px/1.35 system-ui; color: #475569; min-height: 16px; }
.rpm-status.erro { color: #dc2626; font-weight: 600; }
.rpm-status.ok { color: #15803d; font-weight: 600; }
.rpm-status.aviso { color: #b45309; font-weight: 600; }
.rpm-foot {
  padding: 10px 14px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rpm-foot-acoes { display: flex; align-items: center; gap: 8px; }
.rpm-btn {
  border: none;
  border-radius: 7px;
  padding: 6px 12px;
  font: 600 12px system-ui;
  cursor: pointer;
  color: #ffffff;
  background: #0284c7;
  white-space: nowrap;
}
.rpm-btn.sec { background: #475569; }
.rpm-btn.ok { background: #15803d; }
.rpm-btn.mini { padding: 5px 9px; font-size: 11.5px; }
.rpm-btn:disabled { opacity: .6; cursor: not-allowed; }
`;

function lerUltimaPastaSalva(): number | null {
  try {
    const raw = localStorage.getItem(CHAVE_ULTIMA_PASTA_MODELO);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function gravarUltimaPastaSalva(idPasta: number): void {
  try {
    localStorage.setItem(CHAVE_ULTIMA_PASTA_MODELO, String(idPasta));
  } catch {
    // silencioso
  }
}

function extrairOrgaoDaPasta(pasta?: PastaModeloEditavel | null): string {
  const loc = pasta?.localizacao;
  if (!loc || typeof loc !== 'object') return '';
  const desc = String(loc.descricao ?? loc.nome ?? loc.localizacao ?? '').trim();
  return desc;
}

function sanitizarHtmlPreview(htmlRaw: string): string {
  return String(htmlRaw ?? '')
    .replace(/<(script|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|iframe|object|embed)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

/**
 * Abre o sub-modal de criação de novo modelo no PJe via API, com editor HTML editável,
 * template padrão por categoria/tipo de ação, cópia de modelo base e seletor de variáveis.
 */
export function abrirModalCriarModeloPje(
  opts: AbrirModalCriarModeloOptions,
): ModalCriarModeloHandle {
  const doc = opts.doc ?? document;
  const client = opts.client ?? pjeClientPadrao;

  doc.getElementById(ID_HOST_MODAL_MODELO)?.remove();

  const host = doc.createElement('div');
  host.id = ID_HOST_MODAL_MODELO;
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = doc.createElement('style');
  style.textContent = MODAL_MODELO_CSS;
  shadow.appendChild(style);

  const overlay = doc.createElement('div');
  overlay.className = 'rpm-overlay';

  const dialog = doc.createElement('div');
  dialog.className = 'rpm-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Criar Novo Modelo no PJe');

  const head = doc.createElement('div');
  head.className = 'rpm-head';
  const h3 = doc.createElement('h3');
  h3.textContent = '✨ Criar Novo Modelo no PJe (API)';
  const btnX = doc.createElement('button');
  btnX.type = 'button';
  btnX.className = 'rpm-btn sec mini';
  btnX.textContent = '✕';
  head.append(h3, btnX);

  const body = doc.createElement('div');
  body.className = 'rpm-body';

  // Linha 1: Título + Pasta destino
  const gridMeta = doc.createElement('div');
  gridMeta.className = 'rpm-grid';

  const fTitulo = doc.createElement('div');
  fTitulo.className = 'rpm-field';
  const lblTitulo = doc.createElement('label');
  lblTitulo.textContent = 'Título do Modelo *';
  const inpTitulo = doc.createElement('input');
  inpTitulo.type = 'text';
  inpTitulo.className = 'rpm-input';
  inpTitulo.placeholder = 'Ex.: xdesp Intimação para contrarrazões';
  inpTitulo.value = (opts.tituloSugerido ?? '').trim();
  fTitulo.append(lblTitulo, inpTitulo);

  const fPasta = doc.createElement('div');
  fPasta.className = 'rpm-field';
  const lblPasta = doc.createElement('label');
  lblPasta.textContent = 'Pasta destino no PJe *';
  const pastaRow = doc.createElement('div');
  pastaRow.className = 'rpm-row-inline';
  const selPasta = doc.createElement('select');
  selPasta.className = 'rpm-select';
  selPasta.innerHTML = '<option value="">Carregando pastas do PJe...</option>';
  const btnNovaPasta = doc.createElement('button');
  btnNovaPasta.type = 'button';
  btnNovaPasta.className = 'rpm-btn sec mini';
  btnNovaPasta.textContent = '+ Pasta';
  btnNovaPasta.title = 'Criar nova subpasta dentro da pasta selecionada';
  btnNovaPasta.disabled = true;
  pastaRow.append(selPasta, btnNovaPasta);
  fPasta.append(lblPasta, pastaRow);

  gridMeta.append(fTitulo, fPasta);
  body.appendChild(gridMeta);

  // Linha 2: Ponto de partida (Padrão da ação ou copiar de modelo base)
  const baseBox = doc.createElement('div');
  baseBox.className = 'rpm-base-box';

  const btnPadrao = doc.createElement('button');
  btnPadrao.type = 'button';
  btnPadrao.className = 'rpm-btn mini';
  btnPadrao.textContent = '📄 Aplicar Padrão da Ação';

  const inpBuscaBase = doc.createElement('input');
  inpBuscaBase.type = 'text';
  inpBuscaBase.className = 'rpm-input';
  inpBuscaBase.placeholder = 'Filtrar modelo base...';

  const selModeloBase = doc.createElement('select');
  selModeloBase.className = 'rpm-select';
  selModeloBase.innerHTML = '<option value="">Copiar texto de um modelo base...</option>';

  const btnCarregarBase = doc.createElement('button');
  btnCarregarBase.type = 'button';
  btnCarregarBase.className = 'rpm-btn sec mini';
  btnCarregarBase.textContent = '⬇️ Carregar Base';
  btnCarregarBase.disabled = true;

  baseBox.append(btnPadrao, inpBuscaBase, selModeloBase, btnCarregarBase);
  body.appendChild(baseBox);

  // Preview somente leitura do modelo base selecionado antes de aplicar no editor
  const previewBox = doc.createElement('div');
  previewBox.className = 'rpm-base-preview';
  previewBox.hidden = true;
  previewBox.setAttribute('aria-label', 'Pré-visualização do modelo base');

  const previewHead = doc.createElement('div');
  previewHead.className = 'rpm-base-preview-head';
  const previewTitle = doc.createElement('span');
  previewTitle.className = 'rpm-base-preview-title';
  previewTitle.textContent = '👁️ Preview do modelo base';
  const previewAcoes = doc.createElement('div');
  previewAcoes.className = 'rpm-base-preview-acoes';
  const btnUsarPreview = doc.createElement('button');
  btnUsarPreview.type = 'button';
  btnUsarPreview.className = 'rpm-btn ok mini';
  btnUsarPreview.textContent = '✅ Usar no Editor';
  btnUsarPreview.disabled = true;
  const btnFecharPreview = doc.createElement('button');
  btnFecharPreview.type = 'button';
  btnFecharPreview.className = 'rpm-btn sec mini';
  btnFecharPreview.textContent = '✕';
  btnFecharPreview.title = 'Fechar preview';
  previewAcoes.append(btnUsarPreview, btnFecharPreview);
  previewHead.append(previewTitle, previewAcoes);

  const previewBody = doc.createElement('div');
  previewBody.className = 'rpm-base-preview-body';
  previewBox.append(previewHead, previewBody);
  body.appendChild(previewBox);

  // Barra de ferramentas + Editor HTML
  const editorBloco = doc.createElement('div');
  const toolbar = doc.createElement('div');
  toolbar.className = 'rpm-toolbar';

  let modoHtml = false;
  let rangeSalvo: Range | null = null;

  const editorWrap = doc.createElement('div');
  editorWrap.className = 'rpm-editor-wrap';

  const editorVisual = doc.createElement('div');
  editorVisual.className = 'rpm-editor-visual';
  editorVisual.contentEditable = 'true';
  editorVisual.setAttribute('aria-label', 'Editor HTML do modelo');

  const editorHtmlArea = doc.createElement('textarea');
  editorHtmlArea.className = 'rpm-editor-html';
  editorHtmlArea.style.display = 'none';
  editorHtmlArea.setAttribute('aria-label', 'Código HTML do modelo');

  editorWrap.append(editorVisual, editorHtmlArea);

  const obterHtmlAtual = (): string =>
    modoHtml ? editorHtmlArea.value : editorVisual.innerHTML;

  const definirHtmlAtual = (html: string): void => {
    editorVisual.innerHTML = html;
    editorHtmlArea.value = html;
  };

  const salvarSelecaoEditor = (): void => {
    if (modoHtml) return;
    try {
      const sel =
        (shadow as unknown as { getSelection?: () => Selection | null }).getSelection?.() ??
        doc.defaultView?.getSelection?.() ??
        window.getSelection?.();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editorVisual.contains(range.commonAncestorContainer)) {
          rangeSalvo = range.cloneRange();
        }
      }
    } catch {
      // ignora
    }
  };

  editorVisual.addEventListener('keyup', salvarSelecaoEditor);
  editorVisual.addEventListener('mouseup', salvarSelecaoEditor);
  editorVisual.addEventListener('blur', salvarSelecaoEditor);

  const inserirTextoNoEditor = (texto: string): void => {
    if (!texto) return;
    if (modoHtml) {
      const start = editorHtmlArea.selectionStart ?? editorHtmlArea.value.length;
      const end = editorHtmlArea.selectionEnd ?? start;
      const atual = editorHtmlArea.value;
      editorHtmlArea.value = `${atual.slice(0, start)}${texto}${atual.slice(end)}`;
      const novaPos = start + texto.length;
      editorHtmlArea.focus();
      editorHtmlArea.setSelectionRange(novaPos, novaPos);
      return;
    }

    editorVisual.focus();
    try {
      const sel =
        (shadow as unknown as { getSelection?: () => Selection | null }).getSelection?.() ??
        doc.defaultView?.getSelection?.() ??
        window.getSelection?.();
      if (sel && rangeSalvo && editorVisual.contains(rangeSalvo.commonAncestorContainer)) {
        sel.removeAllRanges();
        sel.addRange(rangeSalvo);
      }
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (editorVisual.contains(range.commonAncestorContainer)) {
          range.deleteContents();
          const textNode = doc.createTextNode(texto);
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          rangeSalvo = range.cloneRange();
          return;
        }
      }
    } catch {
      // fallback abaixo
    }

    const ultimoP = editorVisual.querySelector('p:last-of-type');
    if (ultimoP) {
      ultimoP.appendChild(doc.createTextNode(texto));
    } else {
      editorVisual.appendChild(doc.createTextNode(texto));
    }
  };

  const criarBotaoCmd = (rotulo: string, titulo: string, comando: string) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'rpm-tb-btn';
    b.textContent = rotulo;
    b.title = titulo;
    b.addEventListener('mousedown', (ev) => ev.preventDefault());
    b.addEventListener('click', () => {
      if (modoHtml) return;
      editorVisual.focus();
      try {
        doc.execCommand(comando, false);
      } catch {
        // silencioso
      }
    });
    return b;
  };

  const sep = () => {
    const s = doc.createElement('span');
    s.className = 'rpm-tb-sep';
    return s;
  };

  const btnModoHtml = doc.createElement('button');
  btnModoHtml.type = 'button';
  btnModoHtml.className = 'rpm-tb-btn';
  btnModoHtml.textContent = '</> HTML';
  btnModoHtml.title = 'Alternar entre editor visual e código HTML';
  btnModoHtml.addEventListener('click', () => {
    if (!modoHtml) {
      editorHtmlArea.value = editorVisual.innerHTML;
      editorVisual.style.display = 'none';
      editorHtmlArea.style.display = 'block';
      modoHtml = true;
      btnModoHtml.classList.add('ativo');
      editorHtmlArea.focus();
    } else {
      editorVisual.innerHTML = editorHtmlArea.value;
      editorHtmlArea.style.display = 'none';
      editorVisual.style.display = 'block';
      modoHtml = false;
      btnModoHtml.classList.remove('ativo');
      editorVisual.focus();
    }
  });

  // Seletor Variáveis via RoboPJE ([maisPje:...])
  const selVarsRobo = doc.createElement('select');
  selVarsRobo.className = 'rpm-tb-select';
  selVarsRobo.setAttribute('aria-label', 'Inserir variável via RoboPJE');
  const optRobo0 = doc.createElement('option');
  optRobo0.disabled = true;
  optRobo0.selected = true;
  optRobo0.value = '';
  optRobo0.textContent = '🤖 Variáveis via RoboPJE';
  selVarsRobo.appendChild(optRobo0);
  for (const v of VARIAVEIS_MODELO_MAISPJE) {
    const o = doc.createElement('option');
    o.value = v.valor;
    o.textContent = v.label;
    selVarsRobo.appendChild(o);
  }
  selVarsRobo.addEventListener('change', () => {
    const val = selVarsRobo.value;
    if (val) inserirTextoNoEditor(val);
    selVarsRobo.value = '';
    optRobo0.selected = true;
  });

  // Seletor Variáveis nativas PJe (#{...})
  const selVarsPje = doc.createElement('select');
  selVarsPje.className = 'rpm-tb-select';
  selVarsPje.setAttribute('aria-label', 'Inserir variável nativa PJe');
  const optPje0 = doc.createElement('option');
  optPje0.disabled = true;
  optPje0.selected = true;
  optPje0.value = '';
  optPje0.textContent = '⚙️ Variáveis PJe';
  selVarsPje.appendChild(optPje0);
  for (const v of VARIAVEIS_NATIVAS_PJE) {
    const o = doc.createElement('option');
    o.value = v.valor;
    o.textContent = v.label;
    selVarsPje.appendChild(o);
  }
  selVarsPje.addEventListener('change', () => {
    const val = selVarsPje.value;
    if (val) inserirTextoNoEditor(val);
    selVarsPje.value = '';
    optPje0.selected = true;
  });

  toolbar.append(
    criarBotaoCmd('B', 'Negrito', 'bold'),
    criarBotaoCmd('I', 'Itálico', 'italic'),
    criarBotaoCmd('U', 'Sublinhado', 'underline'),
    sep(),
    criarBotaoCmd('≡E', 'Alinhar à esquerda', 'justifyLeft'),
    criarBotaoCmd('≡C', 'Centralizar', 'justifyCenter'),
    criarBotaoCmd('≡J', 'Justificar', 'justifyFull'),
    criarBotaoCmd('•', 'Lista', 'insertUnorderedList'),
    sep(),
    btnModoHtml,
    sep(),
    selVarsRobo,
    selVarsPje,
  );

  editorBloco.append(toolbar, editorWrap);
  body.appendChild(editorBloco);

  // Rodapé
  const foot = doc.createElement('div');
  foot.className = 'rpm-foot';
  const statusEl = doc.createElement('div');
  statusEl.className = 'rpm-status';
  const footAcoes = doc.createElement('div');
  footAcoes.className = 'rpm-foot-acoes';

  const btnCancelar = doc.createElement('button');
  btnCancelar.type = 'button';
  btnCancelar.className = 'rpm-btn sec';
  btnCancelar.textContent = 'Cancelar';

  const btnSalvar = doc.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.className = 'rpm-btn ok';
  btnSalvar.textContent = '💾 Salvar Modelo no PJe';
  btnSalvar.disabled = true;

  footAcoes.append(btnCancelar, btnSalvar);
  foot.append(statusEl, footAcoes);

  dialog.append(head, body, foot);
  overlay.appendChild(dialog);
  shadow.appendChild(overlay);
  (doc.body || doc.documentElement).appendChild(host);

  const setStatus = (msg: string, tipo: '' | 'erro' | 'ok' | 'aviso' = '') => {
    statusEl.className = tipo ? `rpm-status ${tipo}` : 'rpm-status';
    statusEl.textContent = msg;
  };

  let pastasCarregadas: PastaModeloEditavel[] = [];
  let modelosCarregados: ModeloBaseItem[] = [];

  const obterPastaSelecionada = (): PastaModeloEditavel | null => {
    const idSel = Number(selPasta.value);
    return pastasCarregadas.find((p) => p.id === idSel) ?? null;
  };

  const checarDuplicidade = (): boolean => {
    const pasta = obterPastaSelecionada();
    const norm = normalizarCompacto(inpTitulo.value);
    if (!pasta || !norm) return false;
    const dup = pasta.modelosTitulosNorm.includes(norm);
    if (dup) {
      setStatus(`Já existe um modelo "${inpTitulo.value.trim()}" nesta pasta.`, 'aviso');
    } else if (statusEl.classList.contains('aviso')) {
      setStatus('');
    }
    return dup;
  };

  const renderSelectPastas = (idSelecionar?: number | null) => {
    selPasta.innerHTML = '';
    if (pastasCarregadas.length === 0) {
      const op = doc.createElement('option');
      op.value = '';
      op.textContent = 'Nenhuma pasta editável encontrada';
      selPasta.appendChild(op);
      btnSalvar.disabled = true;
      btnNovaPasta.disabled = true;
      return;
    }
    for (const p of pastasCarregadas) {
      const op = doc.createElement('option');
      op.value = String(p.id);
      op.textContent = p.caminho;
      selPasta.appendChild(op);
    }
    const alvoId =
      idSelecionar && pastasCarregadas.some((p) => p.id === idSelecionar)
        ? idSelecionar
        : lerUltimaPastaSalva();
    if (alvoId && pastasCarregadas.some((p) => p.id === alvoId)) {
      selPasta.value = String(alvoId);
    }
    btnSalvar.disabled = false;
    btnNovaPasta.disabled = false;
  };

  const renderSelectModelosBase = (filtro: string) => {
    const termo = normalizarCompacto(filtro);
    const filtrados = termo
      ? modelosCarregados.filter(
          (m) => m.norm.includes(termo) || normalizarCompacto(m.caminhoPasta).includes(termo),
        )
      : modelosCarregados;
    selModeloBase.innerHTML = '';
    const op0 = doc.createElement('option');
    op0.value = '';
    op0.textContent = filtrados.length
      ? `Copiar de modelo base (${filtrados.length})...`
      : 'Nenhum modelo encontrado para o filtro';
    selModeloBase.appendChild(op0);
    for (const m of filtrados.slice(0, 250)) {
      const op = doc.createElement('option');
      op.value = String(m.id);
      op.textContent = m.caminhoPasta ? `${m.titulo} — ${m.caminhoPasta}` : m.titulo;
      selModeloBase.appendChild(op);
    }
    btnCarregarBase.disabled = !selModeloBase.value;
  };

  const aplicarTemplatePadrao = () => {
    const pasta = obterPastaSelecionada();
    const htmlPadrao = gerarTemplatePadraoModelo({
      categoria: opts.categoria,
      tipoAto: opts.tipoAto,
      diretoNoEditor: opts.diretoNoEditor,
      orgaoJulgador: extrairOrgaoDaPasta(pasta),
    });
    definirHtmlAtual(htmlPadrao);
  };

  // Aplica imediatamente o template padrão da ação
  aplicarTemplatePadrao();

  // Carrega árvore de pastas e modelos do PJe via API
  setStatus('Carregando pastas e modelos do PJe...');
  void listarArvoreModelosEditaveis(client)
    .then(({ pastas, modelos }) => {
      pastasCarregadas = pastas;
      modelosCarregados = modelos;
      renderSelectPastas();
      renderSelectModelosBase('');
      // Atualiza cabeçalho de conclusão com o órgão julgador da pasta, se o usuário ainda não editou
      aplicarTemplatePadrao();
      setStatus(`${pastas.length} pasta(s) e ${modelos.length} modelo(s) carregados.`, 'ok');
      checarDuplicidade();
    })
    .catch((err) => {
      setStatus(
        `Erro ao carregar pastas do PJe: ${err instanceof Error ? err.message : String(err)}`,
        'erro',
      );
    });

  const cacheHtmlBase = new Map<number, string>();
  let seqPreview = 0;

  const obterHtmlBaseComCache = async (idBase: number): Promise<string> => {
    if (cacheHtmlBase.has(idBase)) {
      return cacheHtmlBase.get(idBase)!;
    }
    const htmlBase = await obterHtmlBrutoModelo(idBase, client);
    cacheHtmlBase.set(idBase, htmlBase);
    return htmlBase;
  };

  const abrirPreviewModeloBase = async (idBase: number): Promise<void> => {
    const seq = ++seqPreview;
    const item = modelosCarregados.find((m) => m.id === idBase);
    previewTitle.textContent = item
      ? `👁️ Preview: ${item.titulo}${item.caminhoPasta ? ` (${item.caminhoPasta})` : ''}`
      : `👁️ Preview do modelo #${idBase}`;
    previewBody.innerHTML = '<div class="rpm-base-preview-empty">Carregando pré-visualização...</div>';
    btnUsarPreview.disabled = true;
    previewBox.hidden = false;

    try {
      const htmlBase = await obterHtmlBaseComCache(idBase);
      if (seq !== seqPreview) return;
      if (!htmlBase.trim()) {
        previewBody.innerHTML =
          '<div class="rpm-base-preview-empty">Este modelo não possui conteúdo HTML.</div>';
        btnUsarPreview.disabled = true;
      } else {
        previewBody.innerHTML = sanitizarHtmlPreview(htmlBase);
        btnUsarPreview.disabled = false;
      }
    } catch (err) {
      if (seq !== seqPreview) return;
      previewBody.innerHTML = `<div class="rpm-base-preview-empty">Falha ao carregar preview: ${
        err instanceof Error ? err.message : String(err)
      }</div>`;
      btnUsarPreview.disabled = true;
    }
  };

  const aplicarModeloBaseNoEditor = async (): Promise<void> => {
    const idBase = Number(selModeloBase.value);
    if (!Number.isFinite(idBase) || idBase <= 0) return;
    btnCarregarBase.disabled = true;
    btnUsarPreview.disabled = true;
    setStatus('Carregando HTML do modelo base...');
    try {
      const htmlBase = await obterHtmlBaseComCache(idBase);
      if (!htmlBase.trim()) {
        setStatus('O modelo selecionado retornou conteúdo vazio.', 'aviso');
      } else {
        definirHtmlAtual(htmlBase);
        previewBox.hidden = true;
        setStatus('Texto do modelo base carregado no editor para edição.', 'ok');
      }
    } catch (err) {
      setStatus(
        `Falha ao carregar modelo base: ${err instanceof Error ? err.message : String(err)}`,
        'erro',
      );
    } finally {
      btnCarregarBase.disabled = !selModeloBase.value;
      btnUsarPreview.disabled = !selModeloBase.value;
    }
  };

  inpTitulo.addEventListener('input', () => {
    checarDuplicidade();
  });
  selPasta.addEventListener('change', () => {
    checarDuplicidade();
  });
  inpBuscaBase.addEventListener('input', () => {
    renderSelectModelosBase(inpBuscaBase.value);
    if (!selModeloBase.value) {
      previewBox.hidden = true;
    }
  });
  selModeloBase.addEventListener('change', () => {
    const idBase = Number(selModeloBase.value);
    btnCarregarBase.disabled = !Number.isFinite(idBase) || idBase <= 0;
    if (Number.isFinite(idBase) && idBase > 0) {
      void abrirPreviewModeloBase(idBase);
    } else {
      previewBox.hidden = true;
    }
  });

  btnFecharPreview.addEventListener('click', () => {
    previewBox.hidden = true;
  });
  btnUsarPreview.addEventListener('click', () => {
    void aplicarModeloBaseNoEditor();
  });

  btnPadrao.addEventListener('click', () => {
    aplicarTemplatePadrao();
    setStatus('Template padrão da ação aplicado.', 'ok');
  });

  btnCarregarBase.addEventListener('click', () => {
    void aplicarModeloBaseNoEditor();
  });

  btnNovaPasta.addEventListener('click', async () => {
    const pai = obterPastaSelecionada();
    if (!pai) return;
    const nome = window.prompt(`Nova subpasta dentro de "${pai.caminho}":`, '');
    if (!nome || !nome.trim()) return;
    btnNovaPasta.disabled = true;
    setStatus(`Criando pasta "${nome.trim()}"...`);
    try {
      const criada = await criarSubpastaModeloApi(pai, nome.trim(), client);
      pastasCarregadas.push(criada);
      renderSelectPastas(criada.id);
      setStatus(`Pasta "${criada.titulo}" criada.`, 'ok');
    } catch (err) {
      setStatus(
        `Falha ao criar pasta: ${err instanceof Error ? err.message : String(err)}`,
        'erro',
      );
    } finally {
      btnNovaPasta.disabled = pastasCarregadas.length === 0;
    }
  });

  const fechar = () => {
    doc.removeEventListener('keydown', onKeyDown);
    host.remove();
    opts.onFechar?.();
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      fechar();
    }
  };
  doc.addEventListener('keydown', onKeyDown);
  btnX.addEventListener('click', fechar);
  btnCancelar.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  btnSalvar.addEventListener('click', async () => {
    const titulo = inpTitulo.value.trim();
    if (!titulo) {
      setStatus('Informe o título do modelo.', 'erro');
      inpTitulo.focus();
      return;
    }
    const pasta = obterPastaSelecionada();
    if (!pasta) {
      setStatus('Selecione a pasta destino no PJe.', 'erro');
      selPasta.focus();
      return;
    }
    if (checarDuplicidade()) {
      return;
    }

    const corpoHtml = obterHtmlAtual().trim();
    if (!corpoHtml) {
      setStatus('O conteúdo do modelo não pode ficar vazio.', 'erro');
      return;
    }

    btnSalvar.disabled = true;
    setStatus('Salvando modelo no PJe via API...');
    try {
      const res = await criarModeloDocumentoApi({ pasta, titulo, corpoHtml }, client);
      gravarUltimaPastaSalva(pasta.id);
      mostrarToast(`✅ Modelo "${res.titulo}" criado no PJe (ID ${res.id}).`, {
        tipo: 'sucesso',
        duracaoMs: 3200,
      });
      opts.onCriado({ id: res.id, titulo: res.titulo });
      fechar();
    } catch (err) {
      setStatus(
        `Erro ao salvar modelo: ${err instanceof Error ? err.message : String(err)}`,
        'erro',
      );
      btnSalvar.disabled = false;
    }
  });

  inpTitulo.focus();
  return { fechar, shadow };
}
