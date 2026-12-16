import {
  AcaoBotaoItem,
  CategoriaAcao,
  DivisorItem,
  FaseProcessual,
  GrupoAcoes,
  ItemAbaAcoes,
} from '@/core/config/acoes-schema';
import {
  ContextoNovaAcao,
  corPadraoPorTipo,
  corPreview,
  montarFormularioAcao,
} from '@/ui/editor-acao-form';
import { copiarParaClipboard } from '@/core/gm/sandbox';
import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { ResultadoPesquisaF1, pesquisarProcessosF1 } from '@/modules/pesquisa-f1';
import { obterDadosProcesso } from '@/pje-api/processo';
import {
  ParteProcesso,
  PoloParte,
  buscarOuCadastrarPessoaFisica,
  buscarOuCadastrarPessoaJuridica,
  excluirOuInativarEmLote,
  excluirOuInativarParte,
  incluirMptTerceiro,
  incluirParteNoProcesso,
  incluirPartesEmLote,
  incluirUniaoInss,
  listarPartesProcesso,
} from '@/modules/retificar';

export const OVERLAY_HOST_ID = 'robopje-overlay-host';

export interface ModalOverlayHandle {
  overlay: HTMLElement;
  shadow: ShadowRoot;
  fechar: () => void;
}

export interface ModalEditorItemOptions {
  modo: 'acao' | 'divisor';
  /** Tipo de ação/aba detectado do local onde o modal foi acionado. */
  categoria: CategoriaAcao;
  item?: ItemAbaAcoes;
  /** Catálogo completo (para o seletor de vínculos). */
  grupos?: GrupoAcoes[];
  /** Cor/fase/parâmetros herdados do local de acionamento (aba + divisor). */
  contexto?: ContextoNovaAcao;
  onDuplicar?: (copia: AcaoBotaoItem) => void;
  shadowRoot?: ShadowRoot;
  onSalvar: (item: ItemAbaAcoes) => void;
  onExcluir?: (id: string) => void;
  onFechar?: () => void;
}

export interface ModalPesquisaF1Options {
  client?: PjeApiClient;
  pesquisarFn?: (termo: string, client?: PjeApiClient) => Promise<ResultadoPesquisaF1[]>;
  onSelecionar?: (item: ResultadoPesquisaF1, opcoes?: { novaAba: boolean }) => void;
  onFechar?: () => void;
  termoInicial?: string;
  debounceMs?: number;
  autoAbrirUnico?: boolean;
  validarSelecaoInicial?: boolean;
  shadowRoot?: ShadowRoot;
}

export interface ModalPesquisaF1Handle extends ModalOverlayHandle {
  input: HTMLInputElement;
  buscarAgora: (termo?: string) => Promise<ResultadoPesquisaF1[]>;
}

export type ModoRetificarModal =
  | 'excluir'
  | 'incluir_pf'
  | 'incluir_pj'
  | 'incluir_uniao'
  | 'incluir_mpt';

export interface ModalRetificarOptions {
  idProcesso: number;
  modoInicial?: ModoRetificarModal;
  cnpjInicial?: string;
  client?: PjeApiClient;
  shadowRoot?: ShadowRoot;
  onConcluido?: (resumo: string) => void;
  onFechar?: () => void;
}

export interface ModalRetificarHandle extends ModalOverlayHandle {
  recarregarPartes: () => Promise<void>;
}

const EDITOR_CSS = `
.rp-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, .52);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.rp-dialog.wide { width: 720px; }
.rp-preview { align-self: flex-start; padding: 6px 12px; border-radius: 6px; font: 700 12px system-ui; }
.rp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.rp-hint {
  grid-column: 1 / -1; font: 600 11.5px/1.35 system-ui; color: #0f766e;
  background: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 7px; padding: 6px 9px;
}
.rp-field.full, .rp-box.full, .rp-check.full { grid-column: 1 / -1; }
.rp-field-inner { display: flex; flex-direction: column; }
.rp-textarea.short { min-height: 56px; }
.rp-colorbox { display: flex; gap: 6px; align-items: center; }
.rp-colorbox input[type=color] { width: 36px; height: 30px; padding: 0; border: 1px solid #cbd5e1; border-radius: 6px; cursor: pointer; }
.rp-box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; background: #f8fafc; display: grid; gap: 8px; }
.rp-box-title { grid-column: 1 / -1; font: 700 11.5px system-ui; color: #1e293b; }
.rp-check { display: inline-flex; align-items: center; gap: 5px; font: 600 11.5px system-ui; color: #1e293b; cursor: pointer; }
.rp-flags { display: flex; flex-wrap: wrap; gap: 12px; }
.rp-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.rp-chip { display: inline-flex; align-items: center; gap: 6px; background: #dbeafe; color: #1e3a8a; border: 1px solid #93c5fd; padding: 4px 9px; border-radius: 7px; font: 700 11.5px system-ui; }
.rp-chip-x { border: none; background: transparent; color: #1e3a8a; cursor: pointer; font-weight: 700; font-size: 14px; line-height: 1; padding: 0 2px; }
.rp-vinc-painel { display: flex; flex-direction: column; gap: 6px; }
.rp-vinc-painel[hidden] { display: none; }
.rp-vinc-lista { display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow-y: auto; }
.rp-dialog {
  width: 500px;
  max-width: 94vw;
  max-height: 82vh;
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
  border-radius: 12px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, .38);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.rp-head {
  background: #0f172a;
  color: #f8fafc;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rp-head h3 { margin: 0; font: 700 13.5px/1.2 system-ui; }
.rp-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rp-field { display: flex; flex-direction: column; gap: 4px; }
.rp-field label { font: 600 11.5px system-ui; color: #334155; }
.rp-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rp-input, .rp-select, .rp-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  padding: 6px 9px;
  font: 500 12.5px system-ui;
  color: #0f172a;
  background: #ffffff;
}
.rp-textarea { min-height: 86px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
.rp-foot {
  padding: 10px 14px;
  border-top: 1px solid #e2e8f0;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.rp-btn {
  border: none;
  border-radius: 7px;
  padding: 6px 12px;
  font: 600 12px system-ui;
  cursor: pointer;
  color: #fff;
  background: #0284c7;
}
.rp-btn.sec { background: #475569; }
.rp-btn.danger { background: #dc2626; margin-right: auto; }
.rp-btn.ok { background: #15803d; }
.rp-btn:disabled { opacity: .6; cursor: not-allowed; }
.rp-status { font: 500 12px/1.35 system-ui; color: #475569; }
.rp-status.erro { color: #dc2626; font-weight: 600; }
.rp-status.ok { color: #15803d; font-weight: 600; }
.rp-list { display: flex; flex-direction: column; gap: 6px; }
.rp-item {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 8px 10px;
  background: #f8fafc;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rp-item:hover { background: #eff6ff; border-color: #93c5fd; }
.rp-item-title { font: 700 12.5px system-ui; color: #0f172a; }
.rp-item-sub { font: 400 11.5px system-ui; color: #475569; }
.rp-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.rp-tab {
  border: 1px solid #cbd5e1;
  background: #fff;
  color: #334155;
  border-radius: 6px;
  padding: 5px 9px;
  font: 600 11.5px system-ui;
  cursor: pointer;
}
.rp-tab[aria-selected="true"] { background: #0f172a; color: #fff; border-color: #0f172a; }
.rp-parte-row {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 7px 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: #f8fafc;
}
.rp-polo-title {
  font: 700 11px system-ui;
  text-transform: uppercase;
  letter-spacing: .04em;
  color: #64748b;
  margin-top: 6px;
}
`;

const _closedOverlayShadows = new WeakMap<HTMLElement, ShadowRoot>();

function garantirRaizOverlay(shadowRoot?: ShadowRoot): {
  shadow: ShadowRoot;
  hostCriado: HTMLElement | null;
} {
  if (shadowRoot) {
    if (!shadowRoot.querySelector('style[data-robopje-editor-style]')) {
      const style = document.createElement('style');
      style.dataset.robopjeEditorStyle = 'true';
      style.textContent = EDITOR_CSS;
      shadowRoot.appendChild(style);
    }
    return { shadow: shadowRoot, hostCriado: null };
  }

  let host = document.getElementById(OVERLAY_HOST_ID);
  let hostCriado: HTMLElement | null = null;
  if (!host) {
    host = document.createElement('div');
    host.id = OVERLAY_HOST_ID;
    document.body.appendChild(host);
    hostCriado = host;
  }

  let shadow = _closedOverlayShadows.get(host) ?? host.shadowRoot;
  if (!shadow) {
    shadow = host.attachShadow({ mode: 'closed' });
    _closedOverlayShadows.set(host, shadow);
  }
  if (!shadow.querySelector('style[data-robopje-editor-style]')) {
    const style = document.createElement('style');
    style.dataset.robopjeEditorStyle = 'true';
    style.textContent = `:host { all: initial; }\n${EDITOR_CSS}`;
    shadow.appendChild(style);
  }
  return { shadow, hostCriado };
}

function criarBaseOverlay(
  titulo: string,
  shadowRoot: ShadowRoot | undefined,
  onFechar?: () => void,
) {
  const { shadow } = garantirRaizOverlay(shadowRoot);

  const overlay = document.createElement('div');
  overlay.className = 'rp-overlay';

  const dialog = document.createElement('section');
  dialog.className = 'rp-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', titulo);

  const head = document.createElement('div');
  head.className = 'rp-head';

  const h = document.createElement('h3');
  h.textContent = titulo;

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'rp-btn sec';
  btnFechar.textContent = '✕';
  btnFechar.setAttribute('aria-label', 'Fechar');

  head.append(h, btnFechar);

  const body = document.createElement('div');
  body.className = 'rp-body';

  const foot = document.createElement('div');
  foot.className = 'rp-foot';

  dialog.append(head, body, foot);
  overlay.appendChild(dialog);
  shadow.appendChild(overlay);

  let fechado = false;
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    overlay.remove();
    onFechar?.();
  };

  btnFechar.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  return { shadow, overlay, dialog, body, foot, fechar };
}

function criarSelectFase(valorAtual: FaseProcessual = 'todas'): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'rp-select';
  sel.name = 'fase';
  const opcoes: Array<{ value: FaseProcessual; label: string }> = [
    { value: 'todas', label: 'Todas as fases' },
    { value: 'conhecimento', label: 'Conhecimento' },
    { value: 'liquidacao', label: 'Liquidação' },
    { value: 'execucao', label: 'Execução' },
  ];
  for (const op of opcoes) {
    const opt = document.createElement('option');
    opt.value = op.value;
    opt.textContent = op.label;
    sel.appendChild(opt);
  }
  sel.value = valorAtual;
  return sel;
}

function gerarIdItem(prefixo: string, texto: string): string {
  const slug = normalizarTexto(texto)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  return `${prefixo}_${slug || 'item'}_${Date.now().toString(36)}`;
}

/**
 * Abre o modal em Shadow DOM para criar ou editar uma ação (`AcaoBotaoItem`)
 * ou divisor nomeado (`DivisorItem`).
 */
export function abrirModalEditorItem(opts: ModalEditorItemOptions): ModalOverlayHandle {
  const editando = Boolean(opts.item);
  const ehDivisor = opts.modo === 'divisor' || opts.item?.tipo === 'divisor';
  const titulo = ehDivisor
    ? editando
      ? 'Editar Divisor de Seção'
      : 'Novo Divisor de Seção'
    : editando
      ? 'Editar Ação'
      : 'Nova Ação';

  const { shadow, overlay, body, foot, fechar } = criarBaseOverlay(
    titulo,
    opts.shadowRoot,
    opts.onFechar,
  );
  overlay.dataset.modalTipo = ehDivisor ? 'editor-divisor' : 'editor-acao';

  const erroEl = document.createElement('div');
  erroEl.className = 'rp-status erro';
  erroEl.hidden = true;

  if (ehDivisor) {
    const divAtual = opts.item?.tipo === 'divisor' ? opts.item : undefined;

    const campoRotulo = document.createElement('div');
    campoRotulo.className = 'rp-field';
    const lblRotulo = document.createElement('label');
    lblRotulo.textContent = 'Rótulo do divisor';
    const inpRotulo = document.createElement('input');
    inpRotulo.type = 'text';
    inpRotulo.className = 'rp-input';
    inpRotulo.name = 'rotulo';
    inpRotulo.placeholder = 'Ex.: Audiência / Perícia';
    inpRotulo.value = divAtual?.rotulo ?? '';
    campoRotulo.append(lblRotulo, inpRotulo);

    const campoFase = document.createElement('div');
    campoFase.className = 'rp-field';
    const lblFase = document.createElement('label');
    lblFase.textContent = 'Fase processual';
    const selFase = criarSelectFase(divAtual?.fase ?? 'todas');
    campoFase.append(lblFase, selFase);

    body.append(campoRotulo, campoFase, erroEl);

    if (divAtual && opts.onExcluir) {
      const btnExcluir = document.createElement('button');
      btnExcluir.type = 'button';
      btnExcluir.className = 'rp-btn danger';
      btnExcluir.dataset.editorAction = 'excluir';
      btnExcluir.textContent = 'Excluir';
      btnExcluir.addEventListener('click', () => {
        opts.onExcluir?.(divAtual.id);
        fechar();
      });
      foot.appendChild(btnExcluir);
    }

    const btnCancelar = document.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.className = 'rp-btn sec';
    btnCancelar.textContent = 'Cancelar';
    btnCancelar.addEventListener('click', fechar);

    const btnSalvar = document.createElement('button');
    btnSalvar.type = 'button';
    btnSalvar.className = 'rp-btn ok';
    btnSalvar.dataset.editorAction = 'salvar';
    btnSalvar.textContent = 'Salvar';
    btnSalvar.addEventListener('click', () => {
      const rotulo = inpRotulo.value.trim();
      if (!rotulo) {
        erroEl.textContent = 'Informe o rótulo do divisor.';
        erroEl.hidden = false;
        return;
      }
      const fase = selFase.value as FaseProcessual;
      const resultado: DivisorItem = {
        tipo: 'divisor',
        id: divAtual?.id ?? gerarIdItem(`div_${opts.categoria}`, rotulo),
        rotulo,
        ...(fase !== 'todas' ? { fase } : {}),
      };
      opts.onSalvar(resultado);
      fechar();
    });

    foot.append(btnCancelar, btnSalvar);
    inpRotulo.focus();

    return { overlay, shadow, fechar };
  }

  // Modo Ação — formulário completo (porte do PJeActions)
  const acaoAtual = opts.item?.tipo === "acao" ? opts.item : undefined;
  overlay.querySelector<HTMLElement>(".rp-dialog")?.classList.add("wide");

  const preview = document.createElement("span");
  preview.className = "rp-preview";
  const pintarPreview = (nome: string, cor: string) => {
    const { bg, fg } = corPreview(cor);
    preview.textContent = nome.trim() || "(sem nome)";
    preview.style.background = bg;
    preview.style.color = fg;
  };
  pintarPreview(acaoAtual?.nome ?? "", acaoAtual?.cor ?? opts.contexto?.cor ?? corPadraoPorTipo(opts.categoria));

  const formBox = document.createElement("div");
  body.append(preview, formBox, erroEl);

  const form = montarFormularioAcao({
    container: formBox,
    tipoInicial: opts.categoria,
    item: acaoAtual,
    grupos: opts.grupos ?? [],
    contexto: opts.contexto,
    onNomeCorAlterados: pintarPreview,
  });

  if (acaoAtual && opts.onExcluir) {
    const btnExcluir = document.createElement("button");
    btnExcluir.type = "button";
    btnExcluir.className = "rp-btn danger";
    btnExcluir.dataset.editorAction = "excluir";
    btnExcluir.textContent = "🗑️ Excluir";
    btnExcluir.addEventListener("click", () => {
      opts.onExcluir?.(acaoAtual.id);
      fechar();
    });
    foot.appendChild(btnExcluir);
  }

  if (acaoAtual && opts.onDuplicar) {
    const btnDup = document.createElement("button");
    btnDup.type = "button";
    btnDup.className = "rp-btn sec";
    btnDup.dataset.editorAction = "duplicar";
    btnDup.textContent = "⧉ Duplicar";
    btnDup.addEventListener("click", () => {
      const r = form.coletar();
      if (!r.ok) {
        erroEl.textContent = r.erro;
        erroEl.hidden = false;
        erroEl.scrollIntoView?.({ block: "nearest" });
        return;
      }

      // Remove eventual dialog anterior
      shadow.querySelector('[data-dialog="duplicar-botao"]')?.remove();

      const backdrop = document.createElement("div");
      backdrop.dataset.dialog = "duplicar-botao";
      backdrop.style.cssText =
        "position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.55);" +
        "display:flex;align-items:center;justify-content:center;padding:16px;";

      const card = document.createElement("div");
      card.style.cssText =
        "width:min(400px,94vw);background:#fff;border-radius:10px;padding:14px 16px;" +
        "box-shadow:0 20px 50px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px;color:#0f172a;font:12.5px system-ui;";

      const titDup = document.createElement("div");
      titDup.textContent = "⧉ Duplicar botão";
      titDup.style.cssText = "font:700 14px system-ui;color:#0f172a;";

      const lblDup = document.createElement("label");
      lblDup.textContent = "Nome do novo botão:";
      lblDup.style.cssText = "font:600 12px system-ui;color:#334155;";

      const inpDup = document.createElement("input");
      inpDup.type = "text";
      inpDup.name = "nomeDuplicado";
      inpDup.className = "rp-input";
      inpDup.value = `${r.item.nome} (cópia)`;
      inpDup.style.cssText =
        "width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #cbd5e1;border-radius:6px;font:12.5px system-ui;";

      const errDup = document.createElement("div");
      errDup.className = "rp-status erro";
      errDup.hidden = true;

      const rodape = document.createElement("div");
      rodape.style.cssText = "display:flex;justify-content:flex-end;gap:8px;margin-top:2px;";

      const btnCancDup = document.createElement("button");
      btnCancDup.type = "button";
      btnCancDup.className = "rp-btn sec";
      btnCancDup.dataset.dialogAction = "cancelar-duplicar";
      btnCancDup.textContent = "Cancelar";

      const btnConfDup = document.createElement("button");
      btnConfDup.type = "button";
      btnConfDup.className = "rp-btn ok";
      btnConfDup.dataset.dialogAction = "confirmar-duplicar";
      btnConfDup.textContent = "⧉ Duplicar e Editar";

      const fecharDialog = () => backdrop.remove();
      const confirmar = () => {
        const novoNome = inpDup.value.trim();
        if (!novoNome) {
          errDup.textContent = "Informe o nome do botão duplicado.";
          errDup.hidden = false;
          inpDup.focus();
          return;
        }
        const copia = {
          ...r.item,
          id: gerarIdItem(r.item.categoria, novoNome),
          nome: novoNome,
          payload: JSON.parse(JSON.stringify(r.item.payload ?? {})) as Record<string, unknown>,
        } as AcaoBotaoItem;
        fecharDialog();
        fechar();
        opts.onDuplicar?.(copia);
      };

      btnCancDup.addEventListener("click", fecharDialog);
      btnConfDup.addEventListener("click", confirmar);
      backdrop.addEventListener("click", (ev) => {
        if (ev.target === backdrop) fecharDialog();
      });
      inpDup.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          confirmar();
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          fecharDialog();
        }
      });

      rodape.append(btnCancDup, btnConfDup);
      card.append(titDup, lblDup, inpDup, errDup, rodape);
      backdrop.appendChild(card);
      shadow.appendChild(backdrop);
      inpDup.focus();
      inpDup.select();
    });
    foot.appendChild(btnDup);
  }

  const btnCancelar = document.createElement("button");
  btnCancelar.type = "button";
  btnCancelar.className = "rp-btn sec";
  btnCancelar.textContent = "Cancelar";
  btnCancelar.addEventListener("click", fechar);

  const btnSalvar = document.createElement("button");
  btnSalvar.type = "button";
  btnSalvar.className = "rp-btn ok";
  btnSalvar.dataset.editorAction = "salvar";
  btnSalvar.textContent = "💾 Salvar Ação";
  btnSalvar.addEventListener("click", () => {
    const r = form.coletar();
    if (!r.ok) {
      erroEl.textContent = r.erro;
      erroEl.hidden = false;
      return;
    }
    const novaAcao = {
      ...r.item,
      id: r.item.id ?? gerarIdItem(r.item.categoria, r.item.nome),
    } as AcaoBotaoItem;
    opts.onSalvar(novaAcao);
    fechar();
  });

  foot.append(btnCancelar, btnSalvar);

  return { overlay, shadow, fechar };
}

/**
 * Abre o modal de Pesquisa Rápida F1 em Shadow DOM com busca live via `pesquisarProcessosF1`.
 */
export function abrirModalPesquisaF1(opts: ModalPesquisaF1Options = {}): ModalPesquisaF1Handle {
  const { shadow, overlay, body, foot, fechar } = criarBaseOverlay(
    '🔎 Pesquisa Rápida de Processos (F2)',
    opts.shadowRoot,
    opts.onFechar,
  );
  overlay.dataset.modalTipo = 'pesquisa-f1';

  const buscaRow = document.createElement('div');
  buscaRow.style.display = 'flex';
  buscaRow.style.gap = '6px';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'rp-input';
  input.name = 'termoF1';
  input.placeholder = 'Número CNJ, parcial, CPF, CNPJ ou nome da parte...';
  input.value = opts.termoInicial ?? '';

  const btnBuscar = document.createElement('button');
  btnBuscar.type = 'button';
  btnBuscar.className = 'rp-btn';
  btnBuscar.dataset.f1Action = 'buscar';
  btnBuscar.textContent = 'Buscar';

  buscaRow.append(input, btnBuscar);

  const CHAVE_F1_NOVA_ABA = 'pjeactions_f1_nova_aba_v1';
  let abrirNovaAba = true;
  try {
    const salvo = localStorage.getItem(CHAVE_F1_NOVA_ABA);
    if (salvo === '0' || salvo === 'false') abrirNovaAba = false;
  } catch {
    // ignorado
  }

  const opcoesRow = document.createElement('div');
  opcoesRow.style.display = 'flex';
  opcoesRow.style.alignItems = 'center';
  opcoesRow.style.justifyContent = 'space-between';
  opcoesRow.style.gap = '8px';

  const lblNovaAba = document.createElement('label');
  lblNovaAba.className = 'rp-check';
  const chkNovaAba = document.createElement('input');
  chkNovaAba.type = 'checkbox';
  chkNovaAba.checked = abrirNovaAba;
  chkNovaAba.addEventListener('change', () => {
    abrirNovaAba = chkNovaAba.checked;
    try {
      localStorage.setItem(CHAVE_F1_NOVA_ABA, abrirNovaAba ? '1' : '0');
    } catch {
      // ignorado
    }
  });
  lblNovaAba.append(chkNovaAba, document.createTextNode('Abrir em nova aba'));

  const btnCopiarLista = document.createElement('button');
  btnCopiarLista.type = 'button';
  btnCopiarLista.className = 'rp-btn sec';
  btnCopiarLista.style.padding = '4px 10px';
  btnCopiarLista.style.fontSize = '11.5px';
  btnCopiarLista.textContent = '📋 Copiar lista';
  btnCopiarLista.hidden = true;

  opcoesRow.append(lblNovaAba, btnCopiarLista);

  const statusEl = document.createElement('div');
  statusEl.className = 'rp-status';
  statusEl.textContent = 'Digite para pesquisar processos.';

  const listaEl = document.createElement('div');
  listaEl.className = 'rp-list';

  body.append(buscaRow, opcoesRow, statusEl, listaEl);

  const btnFecharRodape = document.createElement('button');
  btnFecharRodape.type = 'button';
  btnFecharRodape.className = 'rp-btn sec';
  btnFecharRodape.textContent = 'Fechar';
  btnFecharRodape.addEventListener('click', fechar);
  foot.appendChild(btnFecharRodape);

  const pesquisar = opts.pesquisarFn ?? pesquisarProcessosF1;
  const debounceMs = opts.debounceMs ?? 250;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seqBusca = 0;
  let ultimosResultados: ResultadoPesquisaF1[] = [];

  btnCopiarLista.addEventListener('click', async () => {
    const linhas = ultimosResultados.map((r) => r.numero).filter(Boolean).join('\n');
    if (!linhas) return;
    const copiado = await copiarParaClipboard(linhas);
    if (copiado) {
      statusEl.className = 'rp-status ok';
      statusEl.textContent = `📋 ${ultimosResultados.length} número(s) copiado(s).`;
    } else {
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Não foi possível copiar automaticamente.';
    }
  });

  function estiloPorFaseF1(fase?: string): { border: string; bg: string; badgeBg: string; badgeColor: string } | null {
    const n = normalizarTexto(fase ?? '');
    if (!n) return null;
    if (n.includes('conhec')) return { border: '#3b82f6', bg: '#eff6ff', badgeBg: '#dbeafe', badgeColor: '#1d4ed8' };
    if (n.includes('liquid')) return { border: '#10b981', bg: '#ecfdf5', badgeBg: '#d1fae5', badgeColor: '#047857' };
    if (n.includes('exec')) return { border: '#64748b', bg: '#f8fafc', badgeBg: '#e2e8f0', badgeColor: '#334155' };
    if (n.includes('arquiv')) return { border: '#8b5cf6', bg: '#f5f3ff', badgeBg: '#ede9fe', badgeColor: '#6d28d9' };
    return null;
  }

  function renderResultados(itens: ResultadoPesquisaF1[]) {
    ultimosResultados = itens;
    btnCopiarLista.hidden = itens.length === 0;
    listaEl.replaceChildren();
    if (itens.length === 0) {
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Nenhum processo encontrado.';
      return;
    }
    const notificarSelecao = (item: ResultadoPesquisaF1) => {
      if (!opts.onSelecionar) return;
      if (opts.onSelecionar.length >= 2) {
        opts.onSelecionar(item, { novaAba: abrirNovaAba });
      } else {
        opts.onSelecionar(item);
      }
    };
    if (opts.autoAbrirUnico && itens.length === 1 && itens[0]?.id) {
      notificarSelecao(itens[0]);
      fechar();
      return;
    }
    statusEl.className = 'rp-status ok';
    statusEl.textContent = `${itens.length} processo(s) encontrado(s).`;

    for (const item of itens) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-item';
      btn.dataset.f1ResultId = String(item.id ?? item.numero);

      const aplicarEstiloFase = (faseTexto?: string) => {
        const est = estiloPorFaseF1(faseTexto);
        if (!est) return;
        btn.style.borderLeft = `4px solid ${est.border}`;
        btn.style.background = est.bg;
      };
      aplicarEstiloFase(item.fase);

      const titulo = document.createElement('span');
      titulo.className = 'rp-item-title';
      titulo.textContent = item.numero || `ID ${item.id ?? ''}`;

      const partes = [item.autor, item.reu].filter(Boolean).join(' × ');
      const meta = [item.fase, item.tarefa, item.orgao].filter(Boolean).join(' • ');

      const sub = document.createElement('span');
      sub.className = 'rp-item-sub';
      sub.textContent = [partes, meta].filter(Boolean).join(' — ');

      btn.append(titulo, sub);
      btn.addEventListener('click', () => {
        notificarSelecao(item);
        fechar();
      });
      listaEl.appendChild(btn);

      if (!item.fase && item.id && !opts.pesquisarFn) {
        void obterDadosProcesso(item.id, opts.client ?? pjeClientPadrao)
          .then((dados) => {
            const faseHidratada = dados?.labelFaseProcessual ?? dados?.faseProcessual ?? '';
            if (faseHidratada) {
              item.fase = faseHidratada;
              aplicarEstiloFase(faseHidratada);
              const metaAtual = [item.fase, item.tarefa, item.orgao].filter(Boolean).join(' • ');
              sub.textContent = [partes, metaAtual].filter(Boolean).join(' — ');
            }
          })
          .catch(() => {
            // hidratação silenciosa
          });
      }
    }
  }

  async function buscarAgora(termoOverride?: string): Promise<ResultadoPesquisaF1[]> {
    const termo = (termoOverride ?? input.value).trim();
    if (termoOverride !== undefined) {
      input.value = termoOverride;
    }
    if (!termo) {
      listaEl.replaceChildren();
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Digite para pesquisar processos.';
      return [];
    }

    const reqId = ++seqBusca;
    statusEl.className = 'rp-status';
    statusEl.textContent = 'Buscando...';

    try {
      const resultados = await pesquisar(termo, opts.client ?? pjeClientPadrao);
      if (reqId !== seqBusca) return resultados;
      renderResultados(resultados);
      return resultados;
    } catch (err) {
      if (reqId !== seqBusca) return [];
      listaEl.replaceChildren();
      statusEl.className = 'rp-status erro';
      statusEl.textContent = (err as Error).message || 'Erro ao pesquisar processos.';
      return [];
    }
  }

  input.addEventListener('input', () => {
    if (timer !== null) clearTimeout(timer);
    if (debounceMs <= 0) {
      void buscarAgora();
      return;
    }
    timer = setTimeout(() => {
      void buscarAgora();
    }, debounceMs);
  });

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (timer !== null) clearTimeout(timer);
      void buscarAgora();
    } else if (ev.key === 'Escape') {
      fechar();
    }
  });

  btnBuscar.addEventListener('click', () => {
    if (timer !== null) clearTimeout(timer);
    void buscarAgora();
  });

  input.focus();
  const inicial = opts.termoInicial?.trim() ?? '';
  if (inicial) {
    const digitos = inicial.replace(/\D/g, '');
    const selecaoValida =
      !opts.validarSelecaoInicial ||
      (inicial.length <= 200 &&
        (/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/.test(inicial) ||
          (digitos.length >= 4 && digitos.length <= 20)));
    if (selecaoValida) {
      void buscarAgora(inicial);
    }
  }

  return { overlay, shadow, fechar, input, buscarAgora };
}

/**
 * Abre o modal enxuto de Retificação de Autuação em Shadow DOM acionado pelo Bloco 1
 * (Ferramentas -> Retificação de Autuação).
 */
export function abrirModalRetificar(opts: ModalRetificarOptions): ModalRetificarHandle {
  const client = opts.client ?? pjeClientPadrao;
  let modoAtual: ModoRetificarModal = opts.modoInicial ?? 'excluir';

  const titulosModo: Record<ModoRetificarModal, string> = {
    excluir: '👥 Retificar Autuação — Excluir / Inativar Partes',
    incluir_pf: '👤 Retificar Autuação — Incluir Pessoa Física',
    incluir_pj: '🏢 Retificar Autuação — Incluir Pessoa Jurídica',
    incluir_uniao: '🏛️ Retificar Autuação — Incluir União / INSS',
    incluir_mpt: '⚖️ Retificar Autuação — Incluir MPT',
  };

  const { shadow, overlay, body, foot, fechar } = criarBaseOverlay(
    titulosModo[modoAtual],
    opts.shadowRoot,
    opts.onFechar,
  );
  overlay.dataset.modalTipo = 'retificar-autuacao';

  const tabsBar = document.createElement('div');
  tabsBar.className = 'rp-tabs';

  const conteudo = document.createElement('div');
  conteudo.style.display = 'flex';
  conteudo.style.flexDirection = 'column';
  conteudo.style.gap = '8px';

  const statusEl = document.createElement('div');
  statusEl.className = 'rp-status';

  body.append(tabsBar, statusEl, conteudo);

  const btnFecharRodape = document.createElement('button');
  btnFecharRodape.type = 'button';
  btnFecharRodape.className = 'rp-btn sec';
  btnFecharRodape.textContent = 'Fechar';
  btnFecharRodape.addEventListener('click', fechar);
  foot.appendChild(btnFecharRodape);

  const abas: Array<{ id: ModoRetificarModal; label: string }> = [
    { id: 'excluir', label: '🗑️ Excluir Partes' },
    { id: 'incluir_pf', label: '👤 Incluir PF' },
    { id: 'incluir_pj', label: '🏢 Incluir PJ' },
    { id: 'incluir_uniao', label: '🏛️ União / INSS' },
    { id: 'incluir_mpt', label: '⚖️ MPT' },
  ];

  function renderTabs() {
    tabsBar.replaceChildren();
    for (const aba of abas) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rp-tab';
      b.dataset.retifTab = aba.id;
      b.setAttribute('aria-selected', String(modoAtual === aba.id));
      b.textContent = aba.label;
      b.addEventListener('click', () => {
        modoAtual = aba.id;
        renderConteudo();
      });
      tabsBar.appendChild(b);
    }
  }

  async function recarregarPartes(): Promise<void> {
    conteudo.replaceChildren();
    statusEl.className = 'rp-status';
    statusEl.textContent = 'Carregando partes do processo...';

    try {
      const partes = await listarPartesProcesso(opts.idProcesso, client);
      const grupos: Array<{ titulo: string; lista: ParteProcesso[] }> = [
        { titulo: 'Polo Ativo', lista: partes.ativo },
        { titulo: 'Polo Passivo', lista: partes.passivo },
        { titulo: 'Outros / Terceiros', lista: partes.outros },
      ];

      const barraLote = document.createElement('div');
      barraLote.style.display = 'flex';
      barraLote.style.alignItems = 'center';
      barraLote.style.justifyContent = 'space-between';
      barraLote.style.gap = '8px';
      barraLote.style.flexWrap = 'wrap';

      const lblInativar = document.createElement('label');
      lblInativar.className = 'rp-check';
      const chkApenasInativar = document.createElement('input');
      chkApenasInativar.type = 'checkbox';
      chkApenasInativar.dataset.retifApenasInativar = '1';
      lblInativar.append(chkApenasInativar, document.createTextNode('Apenas inativar (não excluir)'));

      const btnLote = document.createElement('button');
      btnLote.type = 'button';
      btnLote.className = 'rp-btn danger';
      btnLote.dataset.retifBatchExcluir = '1';
      btnLote.textContent = 'Excluir / Inativar selecionadas (0)';
      btnLote.disabled = true;

      barraLote.append(lblInativar, btnLote);
      conteudo.appendChild(barraLote);

      const selecionadas = new Map<number, ParteProcesso>();
      const atualizarBtnLote = () => {
        btnLote.textContent = `Excluir / Inativar selecionadas (${selecionadas.size})`;
        btnLote.disabled = selecionadas.size === 0;
      };

      const logLoteEl = document.createElement('div');
      logLoteEl.style.fontSize = '11.5px';
      logLoteEl.style.whiteSpace = 'pre-wrap';

      btnLote.addEventListener('click', async () => {
        if (selecionadas.size === 0) return;
        btnLote.disabled = true;
        statusEl.className = 'rp-status';
        statusEl.textContent = `Processando ${selecionadas.size} parte(s)...`;
        const linhas: string[] = [];
        try {
          const resLote = await excluirOuInativarEmLote({
            idProcesso: opts.idProcesso,
            partes: [...selecionadas.values()],
            forcarInativar: chkApenasInativar.checked,
            client,
            onProgresso: (item) => {
              linhas.push(
                item.ok
                  ? `✅ ${item.nome || `#${item.idParte}`}: ${item.modo}`
                  : `❌ ${item.nome || `#${item.idParte}`}: ${item.erro}`,
              );
              logLoteEl.textContent = linhas.join('\n');
            },
          });
          const totalOk = resLote.excluidas + resLote.inativadas;
          const resumo = `Lote concluído: ${totalOk} sucesso(s) (${resLote.excluidas} excluída(s), ${resLote.inativadas} inativada(s)), ${resLote.falhas} falha(s).`;
          statusEl.className = resLote.falhas > 0 ? 'rp-status erro' : 'rp-status ok';
          statusEl.textContent = resumo;
          opts.onConcluido?.(resumo);
          await recarregarPartes();
        } catch (err) {
          btnLote.disabled = false;
          statusEl.className = 'rp-status erro';
          statusEl.textContent = (err as Error).message || 'Erro no lote de exclusão.';
        }
      });

      let total = 0;
      for (const g of grupos) {
        if (g.lista.length === 0) continue;
        total += g.lista.length;
        const h = document.createElement('div');
        h.className = 'rp-polo-title';
        h.textContent = g.titulo;
        conteudo.appendChild(h);

        for (const parte of g.lista) {
          const row = document.createElement('div');
          row.className = 'rp-parte-row';
          row.dataset.parteId = String(parte.id);

          const left = document.createElement('div');
          left.style.display = 'flex';
          left.style.alignItems = 'center';
          left.style.gap = '8px';

          const chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.dataset.retifCheckParte = String(parte.id);
          chk.addEventListener('change', () => {
            if (chk.checked) selecionadas.set(parte.id, parte);
            else selecionadas.delete(parte.id);
            atualizarBtnLote();
          });

          const info = document.createElement('div');
          const nome = document.createElement('div');
          nome.className = 'rp-item-title';
          nome.textContent = parte.nome || `Parte #${parte.id}`;
          const meta = document.createElement('div');
          meta.className = 'rp-item-sub';
          meta.textContent = [parte.tipo, parte.documento, parte.situacao]
            .filter(Boolean)
            .join(' • ');
          info.append(nome, meta);
          left.append(chk, info);

          const btnDel = document.createElement('button');
          btnDel.type = 'button';
          btnDel.className = 'rp-btn danger';
          btnDel.style.marginRight = '0';
          btnDel.dataset.excluirParteId = String(parte.id);
          btnDel.textContent = 'Excluir / Inativar';
          btnDel.addEventListener('click', async () => {
            btnDel.disabled = true;
            statusEl.className = 'rp-status';
            statusEl.textContent = `Processando ${parte.nome || `#${parte.id}`}...`;
            try {
              const res = await excluirOuInativarParte(
                opts.idProcesso,
                parte.id,
                { forcarInativar: chkApenasInativar.checked },
                client,
              );
              const resumo = `Parte #${res.idParte} ${res.modo} com sucesso.`;
              statusEl.className = 'rp-status ok';
              statusEl.textContent = resumo;
              row.dataset.parteStatus = res.modo;
              btnDel.textContent = res.modo === 'excluida' ? 'Excluída' : 'Inativada';
              opts.onConcluido?.(resumo);
            } catch (err) {
              btnDel.disabled = false;
              statusEl.className = 'rp-status erro';
              statusEl.textContent = (err as Error).message || 'Erro ao excluir/inativar parte.';
            }
          });

          row.append(left, btnDel);
          conteudo.appendChild(row);
        }
      }

      conteudo.appendChild(logLoteEl);
      statusEl.className = 'rp-status';
      statusEl.textContent =
        total > 0 ? `${total} parte(s) localizada(s).` : 'Nenhuma parte localizada.';
    } catch (err) {
      statusEl.className = 'rp-status erro';
      statusEl.textContent = (err as Error).message || 'Erro ao listar partes do processo.';
    }
  }

  function renderAtalhoOrgaoPublico(orgao: 'uniao' | 'mpt') {
    conteudo.replaceChildren();
    const rotulo = orgao === 'uniao' ? 'UNIÃO FEDERAL (PGF) / INSS' : 'Ministério Público do Trabalho (MPT)';
    statusEl.className = 'rp-status';
    statusEl.textContent = `Inclusão direta em 1 clique de ${rotulo} como Terceiro Interessado.`;

    const btnDireto = document.createElement('button');
    btnDireto.type = 'button';
    btnDireto.className = 'rp-btn ok';
    btnDireto.dataset.retifOrgao = orgao;
    btnDireto.textContent =
      orgao === 'uniao' ? '🏛️ Incluir União / INSS (1 clique)' : '⚖️ Incluir MPT (1 clique)';

    btnDireto.addEventListener('click', async () => {
      btnDireto.disabled = true;
      statusEl.className = 'rp-status';
      statusEl.textContent = `Verificando duplicidade e incluindo ${rotulo}...`;
      try {
        const res =
          orgao === 'uniao'
            ? await incluirUniaoInss(opts.idProcesso, client)
            : await incluirMptTerceiro(opts.idProcesso, client);
        const resumo = res.jaExistia
          ? `${res.nome} já constava na autuação do processo.`
          : `${res.nome} incluído(a) como Terceiro Interessado.`;
        statusEl.className = 'rp-status ok';
        statusEl.textContent = resumo;
        opts.onConcluido?.(resumo);
      } catch (err) {
        statusEl.className = 'rp-status erro';
        statusEl.textContent = (err as Error).message || `Erro ao incluir ${rotulo}.`;
      } finally {
        btnDireto.disabled = false;
      }
    });

    conteudo.appendChild(btnDireto);
  }

  function renderFormularioInclusao(tipo: 'pf' | 'pj') {
    conteudo.replaceChildren();
    statusEl.className = 'rp-status';
    statusEl.textContent =
      tipo === 'pf'
        ? 'Informe um ou mais CPFs (por linha, vírgula ou ponto-e-vírgula) e o polo.'
        : 'Informe um ou mais CNPJs (por linha, vírgula ou ponto-e-vírgula) e o polo.';

    const campoDoc = document.createElement('div');
    campoDoc.className = 'rp-field';
    const lblDoc = document.createElement('label');
    lblDoc.textContent =
      tipo === 'pf' ? 'CPF(s) — 11 dígitos (aceita lote)' : 'CNPJ(s) — 14 dígitos (aceita lote)';
    const inpDoc = document.createElement('textarea');
    inpDoc.className = 'rp-textarea short';
    inpDoc.name = tipo === 'pf' ? 'cpf' : 'cnpj';
    inpDoc.placeholder =
      tipo === 'pf' ? '000.000.000-00\n(um por linha ou separados por vírgula)' : '00.000.000/0001-00\n(um por linha ou separados por vírgula)';
    if (tipo === 'pj' && opts.cnpjInicial) {
      inpDoc.value = opts.cnpjInicial;
    }
    campoDoc.append(lblDoc, inpDoc);

    const campoPolo = document.createElement('div');
    campoPolo.className = 'rp-field';
    const lblPolo = document.createElement('label');
    lblPolo.textContent = 'Polo';
    const selPolo = document.createElement('select');
    selPolo.className = 'rp-select';
    selPolo.name = 'polo';
    const polos: Array<{ value: PoloParte; label: string }> = [
      { value: 'passivo', label: 'Polo Passivo' },
      { value: 'ativo', label: 'Polo Ativo' },
      { value: 'outros', label: 'Outros / Terceiro Interessado' },
    ];
    for (const p of polos) {
      const o = document.createElement('option');
      o.value = p.value;
      o.textContent = p.label;
      o.selected = p.value === 'passivo';
      selPolo.appendChild(o);
    }
    campoPolo.append(lblPolo, selPolo);

    const lblEnd = document.createElement('label');
    lblEnd.className = 'rp-check';
    const chkUsarEndereco = document.createElement('input');
    chkUsarEndereco.type = 'checkbox';
    chkUsarEndereco.checked = true;
    lblEnd.append(
      chkUsarEndereco,
      document.createTextNode('Usar 1º endereço cadastrado (se não houver, marca Endereço Desconhecido)'),
    );

    const logEl = document.createElement('div');
    logEl.style.fontSize = '11.5px';
    logEl.style.whiteSpace = 'pre-wrap';

    const btnIncluir = document.createElement('button');
    btnIncluir.type = 'button';
    btnIncluir.className = 'rp-btn ok';
    btnIncluir.dataset.retifSubmit = tipo;
    btnIncluir.textContent = tipo === 'pf' ? 'Incluir Pessoa Física' : 'Incluir Pessoa Jurídica';

    btnIncluir.addEventListener('click', async () => {
      const docs = inpDoc.value
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (docs.length === 0) {
        statusEl.className = 'rp-status erro';
        statusEl.textContent = `Informe ao menos um ${tipo === 'pf' ? 'CPF' : 'CNPJ'}.`;
        return;
      }

      btnIncluir.disabled = true;
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Consultando cadastro e vinculando parte(s)...';
      logEl.textContent = '';

      try {
        const polo = selPolo.value as PoloParte;
        if (docs.length === 1) {
          const doc = docs[0]!;
          const pessoa =
            tipo === 'pf'
              ? await buscarOuCadastrarPessoaFisica(doc, client)
              : await buscarOuCadastrarPessoaJuridica(doc, client);
          await incluirParteNoProcesso(
            opts.idProcesso,
            { idPessoa: pessoa.id, polo, usarEndereco: chkUsarEndereco.checked },
            client,
          );
          const resumo = `${pessoa.nome || `Pessoa #${pessoa.id}`} incluída no polo ${polo}.`;
          statusEl.className = 'rp-status ok';
          statusEl.textContent = resumo;
          opts.onConcluido?.(resumo);
        } else {
          const linhas: string[] = [];
          const resLote = await incluirPartesEmLote({
            idProcesso: opts.idProcesso,
            tipo: tipo === 'pf' ? 'PF' : 'PJ',
            documentos: docs,
            polo,
            usarEndereco: chkUsarEndereco.checked,
            client,
            onProgresso: (it) => {
              linhas.push(
                it.ok
                  ? `✅ ${it.documento}${it.nome ? ` (${it.nome})` : ''}`
                  : `❌ ${it.documento}: ${it.erro}`,
              );
              logEl.textContent = linhas.join('\n');
            },
          });
          const resumo = `Lote concluído: ${resLote.sucessos} incluída(s), ${resLote.falhas} falha(s).`;
          statusEl.className = resLote.falhas > 0 ? 'rp-status erro' : 'rp-status ok';
          statusEl.textContent = resumo;
          opts.onConcluido?.(resumo);
        }
      } catch (err) {
        statusEl.className = 'rp-status erro';
        statusEl.textContent = (err as Error).message || 'Erro ao incluir parte.';
      } finally {
        btnIncluir.disabled = false;
      }
    });

    conteudo.append(campoDoc, campoPolo, lblEnd, btnIncluir, logEl);
    inpDoc.focus();
  }

  function renderConteudo() {
    renderTabs();
    if (modoAtual === 'excluir') {
      void recarregarPartes();
    } else if (modoAtual === 'incluir_pf') {
      renderFormularioInclusao('pf');
    } else if (modoAtual === 'incluir_uniao') {
      renderAtalhoOrgaoPublico('uniao');
    } else if (modoAtual === 'incluir_mpt') {
      renderAtalhoOrgaoPublico('mpt');
    } else {
      renderFormularioInclusao('pj');
    }
  }

  renderConteudo();

  return { overlay, shadow, fechar, recarregarPartes };
}
