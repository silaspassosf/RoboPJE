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
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { ResultadoPesquisaF1, pesquisarProcessosF1 } from '@/modules/pesquisa-f1';
import {
  ParteProcesso,
  PoloParte,
  buscarOuCadastrarPessoaFisica,
  buscarOuCadastrarPessoaJuridica,
  excluirOuInativarParte,
  incluirParteNoProcesso,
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
  onSelecionar?: (item: ResultadoPesquisaF1) => void;
  onFechar?: () => void;
  termoInicial?: string;
  debounceMs?: number;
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
  const slug = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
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
        return;
      }
      opts.onDuplicar?.({
        ...r.item,
        id: gerarIdItem(r.item.categoria, `${r.item.nome}_copia`),
        nome: `${r.item.nome} (cópia)`,
      } as AcaoBotaoItem);
      fechar();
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
    '🔎 Pesquisa Rápida de Processos (F1)',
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

  const statusEl = document.createElement('div');
  statusEl.className = 'rp-status';
  statusEl.textContent = 'Digite para pesquisar processos.';

  const listaEl = document.createElement('div');
  listaEl.className = 'rp-list';

  body.append(buscaRow, statusEl, listaEl);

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

  function renderResultados(itens: ResultadoPesquisaF1[]) {
    listaEl.replaceChildren();
    if (itens.length === 0) {
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Nenhum processo encontrado.';
      return;
    }
    statusEl.className = 'rp-status ok';
    statusEl.textContent = `${itens.length} processo(s) encontrado(s).`;

    for (const item of itens) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rp-item';
      btn.dataset.f1ResultId = String(item.id ?? item.numero);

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
        opts.onSelecionar?.(item);
        fechar();
      });
      listaEl.appendChild(btn);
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
  if (opts.termoInicial?.trim()) {
    void buscarAgora(opts.termoInicial);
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
  ];

  function renderTabs() {
    tabsBar.replaceChildren();
    const modoAbaAtiva =
      modoAtual === 'incluir_uniao' || modoAtual === 'incluir_mpt' ? 'incluir_pj' : modoAtual;
    for (const aba of abas) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rp-tab';
      b.dataset.retifTab = aba.id;
      b.setAttribute('aria-selected', String(modoAbaAtiva === aba.id));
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
              const res = await excluirOuInativarParte(opts.idProcesso, parte.id, {}, client);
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

          row.append(info, btnDel);
          conteudo.appendChild(row);
        }
      }

      statusEl.className = 'rp-status';
      statusEl.textContent =
        total > 0 ? `${total} parte(s) localizada(s).` : 'Nenhuma parte localizada.';
    } catch (err) {
      statusEl.className = 'rp-status erro';
      statusEl.textContent = (err as Error).message || 'Erro ao listar partes do processo.';
    }
  }

  function renderFormularioInclusao(tipo: 'pf' | 'pj') {
    conteudo.replaceChildren();
    statusEl.className = 'rp-status';
    statusEl.textContent =
      modoAtual === 'incluir_uniao'
        ? 'Informe o CNPJ para incluir União / INSS como terceiro no processo.'
        : modoAtual === 'incluir_mpt'
          ? 'Informe o CNPJ para incluir o MPT como terceiro no processo.'
          : tipo === 'pf'
            ? 'Informe o CPF e o polo para incluir Pessoa Física.'
            : 'Informe o CNPJ e o polo para incluir Pessoa Jurídica.';

    const campoDoc = document.createElement('div');
    campoDoc.className = 'rp-field';
    const lblDoc = document.createElement('label');
    lblDoc.textContent = tipo === 'pf' ? 'CPF (11 dígitos)' : 'CNPJ (14 dígitos)';
    const inpDoc = document.createElement('input');
    inpDoc.type = 'text';
    inpDoc.className = 'rp-input';
    inpDoc.name = tipo === 'pf' ? 'cpf' : 'cnpj';
    inpDoc.placeholder = tipo === 'pf' ? '000.000.000-00' : '00.000.000/0001-00';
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
    const poloPadrao: PoloParte =
      modoAtual === 'incluir_uniao' || modoAtual === 'incluir_mpt' ? 'outros' : 'passivo';
    const polos: Array<{ value: PoloParte; label: string }> = [
      { value: 'passivo', label: 'Polo Passivo' },
      { value: 'ativo', label: 'Polo Ativo' },
      { value: 'outros', label: 'Outros / Terceiro Interessado' },
    ];
    for (const p of polos) {
      const o = document.createElement('option');
      o.value = p.value;
      o.textContent = p.label;
      o.selected = p.value === poloPadrao;
      selPolo.appendChild(o);
    }
    campoPolo.append(lblPolo, selPolo);

    const btnIncluir = document.createElement('button');
    btnIncluir.type = 'button';
    btnIncluir.className = 'rp-btn ok';
    btnIncluir.dataset.retifSubmit = tipo;
    btnIncluir.textContent = tipo === 'pf' ? 'Incluir Pessoa Física' : 'Incluir Pessoa Jurídica';

    btnIncluir.addEventListener('click', async () => {
      btnIncluir.disabled = true;
      statusEl.className = 'rp-status';
      statusEl.textContent = 'Consultando cadastro e vinculando parte...';
      try {
        const pessoa =
          tipo === 'pf'
            ? await buscarOuCadastrarPessoaFisica(inpDoc.value, client)
            : await buscarOuCadastrarPessoaJuridica(inpDoc.value, client);
        const polo = selPolo.value as PoloParte;
        await incluirParteNoProcesso(opts.idProcesso, { idPessoa: pessoa.id, polo }, client);
        const resumo = `${pessoa.nome || `Pessoa #${pessoa.id}`} incluída no polo ${polo}.`;
        statusEl.className = 'rp-status ok';
        statusEl.textContent = resumo;
        opts.onConcluido?.(resumo);
      } catch (err) {
        statusEl.className = 'rp-status erro';
        statusEl.textContent = (err as Error).message || 'Erro ao incluir parte.';
      } finally {
        btnIncluir.disabled = false;
      }
    });

    conteudo.append(campoDoc, campoPolo, btnIncluir);
    inpDoc.focus();
  }

  function renderConteudo() {
    renderTabs();
    if (modoAtual === 'excluir') {
      void recarregarPartes();
    } else if (modoAtual === 'incluir_pf') {
      renderFormularioInclusao('pf');
    } else {
      renderFormularioInclusao('pj');
    }
  }

  renderConteudo();

  return { overlay, shadow, fechar, recarregarPartes };
}
