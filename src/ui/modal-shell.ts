import {
  FaseProcessual,
  GrupoAcoes,
  ItemAbaAcoes,
  filtrarItensPorFase,
} from '@/core/config/acoes-schema';
import { normalizarTexto } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry, ModuloRegistrado } from '@/core/registry/modules';
import { storage } from '@/core/storage/store';
import type { ItemRascunhoTimeline } from '@/robo/regras-extras';
import { abrirModalEditorItem } from '@/ui/editor-acoes';
import { detectarContextoNovaAcao } from '@/ui/editor-acao-form';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export type WorkspaceId = 'acoes' | 'modulos' | 'robo';

export const CHAVE_ROBO_ESTADO = 'robopje_robo_estado_v1';
export const CHAVE_FAB_POS = 'robopje_fab_pos_v1';

export interface PosicaoFabBar {
  left: number;
  top: number;
}

export interface EstadoRotinaRobo {
  ativo: boolean;
  ultimoStatus?: string;
  atualizadoEm?: string;
}

export type MapaEstadoRobo = Record<string, EstadoRotinaRobo>;

export function carregarEstadoRotinasRobo(): MapaEstadoRobo {
  const salvo = storage.get<unknown>(CHAVE_ROBO_ESTADO, null);
  if (!salvo || typeof salvo !== 'object' || Array.isArray(salvo)) {
    return {};
  }
  return { ...(salvo as MapaEstadoRobo) };
}

export function salvarEstadoRotinaRobo(
  rotinaId: string,
  patch: Partial<EstadoRotinaRobo>,
): EstadoRotinaRobo {
  const mapa = carregarEstadoRotinasRobo();
  const atual = mapa[rotinaId] ?? { ativo: false };
  const proximo: EstadoRotinaRobo = {
    ...atual,
    ...patch,
    atualizadoEm: patch.atualizadoEm ?? new Date().toISOString(),
  };
  mapa[rotinaId] = proximo;
  storage.set(CHAVE_ROBO_ESTADO, mapa);
  return proximo;
}

export interface ModalShellOptions {
  registry: ModuleRegistry;
  gruposAcoes: GrupoAcoes[];
  onExecutarAcao: (acaoId: string, ctx: ContextoExecucao) => void | Promise<unknown>;
  onCtrlClickAcao?: (acaoId: string, ctx: ContextoExecucao) => void | Promise<unknown>;
  obterContexto: () => ContextoExecucao;
  faseInicial?: FaseProcessual;
  onCatalogoAlterado?: (grupos: GrupoAcoes[]) => void;
  onResetarCatalogo?: () => void;
  onLimparRascunhos?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onAssinarRascunhos?: (
    ctx: ContextoExecucao,
    rascunhos: ItemRascunhoTimeline[],
  ) => void | Promise<unknown>;
  onAbrirPesquisaF1?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onAbrirImportador?: () => void;
  onExportarCatalogo?: (grupos: GrupoAcoes[]) => void;
  onToggleRotina?: (rotinaId: string, ativo: boolean) => void;
  statusInicialRobo?: Record<string, string>;
  versaoAtual?: string;
  onBuscarAtualizacao?: (opts?: {
    forcar?: boolean;
  }) => Promise<{ temAtualizacao?: boolean; versaoRemota?: string } | void>;
}

function estaEmEditorTexto(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.closest('[contenteditable="true"], .cke_editable, app-ata-editor, .area-conteudo')) {
    return true;
  }
  return false;
}

const HOST_ID = 'robopje-shadow-host';

const MODAL_CSS = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.fab-bar {
  position: fixed; top: 64px; right: 18px; z-index: 2147483645;
  background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 999px;
  padding: 4px 6px 4px 8px; box-shadow: 0 10px 25px rgba(15, 23, 42, .38);
  display: inline-flex; align-items: center; gap: 6px; user-select: none; touch-action: none;
}
.fab-bar.dragging { cursor: grabbing; opacity: .94; box-shadow: 0 14px 32px rgba(15, 23, 42, .52); }
.fab-drag-handle {
  color: #94a3b8; font: 700 13px/1 system-ui; padding: 4px 3px 4px 2px;
  cursor: grab; display: inline-flex; align-items: center; letter-spacing: -1px;
}
.fab-drag-handle:hover { color: #f8fafc; }
.fab-bar.dragging .fab-drag-handle { cursor: grabbing; }
.fab {
  background: transparent; color: #f8fafc; border: none; border-radius: 999px;
  padding: 5px 8px; font: 700 12.5px/1 system-ui; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px; white-space: nowrap;
}
.fab:hover { background: #1e293b; }
.fab-assinar {
  background: #059669; color: #ffffff; border: 1px solid #10b981;
  box-shadow: 0 2px 10px rgba(16, 185, 129, .38);
  padding: 5px 10px;
}
.fab-assinar:hover { background: #047857; }
.fab-assinar[disabled] { opacity: .65; cursor: wait; }
.fab-assinar[hidden] { display: none; }
.fab-update {
  padding: 5px 6px; font-size: 12px; color: #cbd5e1;
}
.fab-update:hover { color: #38bdf8; background: #1e293b; }
.fab-update.has-update {
  background: #0284c7; color: #ffffff; border: 1px solid #38bdf8;
  padding: 5px 8px;
}
.fab-update[disabled] { opacity: .65; cursor: wait; }
.fab-search {
  width: 210px; background: #1e293b; color: #f8fafc; border: 1px solid #334155;
  border-radius: 999px; padding: 5px 10px; font-size: 12px; outline: none;
  transition: width .15s ease, border-color .15s ease;
}
.fab-search:focus { width: 270px; border-color: #38bdf8; }
.fab-search::placeholder { color: #94a3b8; }
.fab-clear {
  background: #334155; color: #f8fafc; border: none; border-radius: 999px;
  width: 22px; height: 22px; font: 700 11px/1 system-ui; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.fab-clear[hidden] { display: none; }
.panel {
  position: fixed; top: 108px; right: 18px; width: 600px; max-width: 94vw; max-height: 80vh;
  z-index: 2147483644; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1;
  border-radius: 14px; box-shadow: 0 24px 60px rgba(15, 23, 42, .35);
  display: flex; flex-direction: column; overflow: hidden;
}
.panel[hidden] { display: none; }
.topbar {
  background: #0f172a; color: #f8fafc; padding: 10px 12px; display: flex; align-items: center; gap: 8px;
}
.search {
  flex: 1; background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 8px;
  padding: 7px 10px; font-size: 12.5px; outline: none;
}
.search::placeholder { color: #94a3b8; }
.workspaces {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; padding: 8px 10px;
  background: #f1f5f9; border-bottom: 1px solid #e2e8f0;
}
.ws-btn {
  border: 1px solid transparent; border-radius: 8px; padding: 7px 8px; background: transparent;
  font: 700 12px system-ui; color: #475569; cursor: pointer;
}
.ws-btn[aria-selected="true"] {
  background: #ffffff; color: #0f172a; border-color: #cbd5e1; box-shadow: 0 1px 3px rgba(0,0,0,.08);
}
.subtabs {
  display: flex; gap: 4px; flex-wrap: wrap; padding: 6px 10px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;
}
.subtab {
  border: 1px solid #e2e8f0; background: #fff; color: #334155; border-radius: 6px;
  padding: 4px 8px; font: 600 11.5px system-ui; cursor: pointer;
}
.subtab[aria-selected="true"] { background: #0f172a; color: #fff; border-color: #0f172a; }
.subtab[data-subtab-id="peticao"] {
  border-color: #ddd6fe; background: #f5f3ff; color: #5b21b6;
}
.subtab[data-subtab-id="peticao"][aria-selected="true"] {
  background: #6d28d9; color: #fff; border-color: #5b21b6;
}
.acoes-toolbar {
  display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;
  padding: 6px 10px; border-bottom: 1px solid #e2e8f0; background: #ffffff;
}
.acoes-toolbar[hidden] { display: none; }
.fase-group, .edit-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.chip-btn {
  border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 6px;
  padding: 3px 7px; font: 600 11px system-ui; cursor: pointer;
}
.chip-btn[aria-pressed="true"] { background: #0284c7; color: #fff; border-color: #0284c7; }
.chip-btn.add { background: #15803d; color: #fff; border-color: #15803d; }
.body { padding: 10px 12px; overflow-y: auto; flex: 1; }
.divider {
  display: flex; align-items: center; gap: 6px; margin: 12px 0 6px;
  font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .05em; color: #64748b;
}
.divider:first-child { margin-top: 2px; }
.divider-label {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: 999px; background: #f1f5f9; color: #334155;
  border-left: 3px solid #94a3b8;
}
.divider[data-fase="todas"] .divider-label {
  background: #eff6ff; color: #1d4ed8; border-left-color: #2563eb;
}
.divider[data-fase="conhecimento"] .divider-label {
  background: #f5f3ff; color: #6d28d9; border-left-color: #7c3aed;
}
.divider[data-fase="liquidacao"] .divider-label {
  background: #fffbeb; color: #b45309; border-left-color: #d97706;
}
.divider[data-fase="execucao"] .divider-label {
  background: #ecfdf5; color: #0f766e; border-left-color: #0f766e;
}
.divider-count {
  font: 700 10px system-ui; color: #64748b; background: #f8fafc;
  border: 1px solid #e2e8f0; border-radius: 999px; padding: 1px 6px;
}
.divider-line { flex: 1; height: 1px; background: #e2e8f0; }
.divider-actions {
  display: inline-flex; align-items: center; gap: 3px; opacity: .55; transition: opacity .15s ease;
}
.divider:hover .divider-actions, .divider:focus-within .divider-actions { opacity: 1; }
.div-mini {
  border: 1px solid #e2e8f0; background: #f8fafc; color: #475569; border-radius: 5px;
  padding: 1px 5px; font: 700 10px system-ui; cursor: pointer; line-height: 1.3;
}
.div-mini:hover { background: #e2e8f0; color: #0f172a; }
.divider-edit-row {
  display: flex; align-items: center; gap: 6px; margin: 10px 0 6px;
  padding: 4px 6px; border: 1px dashed #cbd5e1; border-radius: 7px; background: #f8fafc;
}
.divider-edit-label {
  flex: 1; font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .05em; color: #475569;
}
.btn-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.action-btn {
  border: none; border-radius: 7px; padding: 6px 10px; font: 600 12px system-ui;
  color: #fff; cursor: pointer;
}
.action-edit-wrap {
  display: inline-flex; align-items: center; gap: 3px; padding: 2px; border: 1px dashed #94a3b8;
  border-radius: 8px; background: #f8fafc;
}
.mini-ctrl {
  border: 1px solid #cbd5e1; background: #fff; color: #334155; border-radius: 5px;
  padding: 2px 5px; font: 700 10.5px system-ui; cursor: pointer; line-height: 1.2;
}
.mini-ctrl:hover { background: #e2e8f0; }
.action-btn[draggable="true"] { cursor: grab; }
.dragging { opacity: .4; cursor: grabbing; }
.drop-before { box-shadow: -3px 0 0 0 #0284c7; }
.drop-into { outline: 2px dashed #0284c7; outline-offset: 2px; background: #e0f2fe; }
.drop-tab { outline: 2px solid #0284c7; }
.btn-grid.drop-end { box-shadow: inset 0 -3px 0 0 #0284c7; }
.mod-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mod-card {
  border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; background: #f8fafc;
  display: flex; flex-direction: column; gap: 6px;
}
.mod-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.mod-card h4 { margin: 0; font: 700 13px system-ui; color: #0f172a; }
.mod-card p { margin: 0; font: 400 11.5px/1.35 system-ui; color: #475569; }
.mod-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
.pill {
  border: none; border-radius: 6px; padding: 5px 8px; font: 600 11.5px system-ui;
  color: #fff; cursor: pointer;
}
.pill.sec { background: #334155; }
.robo-toggle {
  display: inline-flex; align-items: center; gap: 5px; font: 700 11px system-ui; color: #334155; cursor: pointer;
}
.robo-badge {
  border-radius: 999px; padding: 2px 7px; font: 700 10px system-ui;
  background: #e2e8f0; color: #475569;
}
.robo-badge[data-ativo="true"] { background: #dcfce7; color: #166534; }
.robo-log {
  font: 500 11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #334155; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px;
  padding: 5px 7px; word-break: break-word;
}
.empty { text-align: center; color: #64748b; font-size: 12.5px; padding: 24px 8px; }
.mod-loose-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
`;

export interface ModalShellHandle {
  host: HTMLElement;
  shadow: ShadowRoot;
  abrir: () => void;
  fechar: () => void;
  alternar: () => void;
  selecionarWorkspace: (ws: WorkspaceId) => void;
  definirFaseAtual: (fase: FaseProcessual) => void;
  registrarStatusRobo: (rotinaId: string, mensagem: string) => void;
  atualizarRascunhosDetectados: (itens: ItemRascunhoTimeline[]) => void;
  obterGrupos: () => GrupoAcoes[];
  atualizarGrupos: (novosGrupos: GrupoAcoes[]) => void;
  destruir: () => void;
}

const FASES_DEF: Array<{ id: FaseProcessual; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'conhecimento', label: 'Conh.' },
  { id: 'liquidacao', label: 'Liq.' },
  { id: 'execucao', label: 'Exec.' },
];

/**
 * UI em Shadow DOM organizada nos 3 blocos centrais:
 * 1) Ações (+PJe) com divisores nomeados (incluindo Retificação de Autuação em Ferramentas), filtro por fase e modo edição
 * 2) Módulos Maiores em grid unificado (Alvará/SISCONDJ, HCalc, SISBAJUD, Argos, Infojud, AUD, Pesquisa F1...)
 * 3) Robô & Rotinas com toggles ON/OFF persistidos e último log por rotina
 * + Busca global unificada (Ctrl+K) e atalho F1
 */
export function montarModalShell(opts: ModalShellOptions): ModalShellHandle {
  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = MODAL_CSS;

  const fabBar = document.createElement('div');
  fabBar.className = 'fab-bar';
  fabBar.dataset.role = 'launcher-bar';

  const dragHandle = document.createElement('span');
  dragHandle.className = 'fab-drag-handle';
  dragHandle.dataset.role = 'fab-drag-handle';
  dragHandle.textContent = '⋮⋮';
  dragHandle.title = 'Arraste para mover a bandeja (duplo clique restaura posição padrão)';

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'fab';
  fab.textContent = '⚡ RoboPJE';
  fab.title = opts.versaoAtual
    ? `RoboPJE v${opts.versaoAtual} — clique para abrir/recolher ou arraste para mover`
    : 'Clique para abrir/recolher ou arraste para mover';

  let btnUpdate: HTMLButtonElement | null = null;
  if (opts.onBuscarAtualizacao) {
    btnUpdate = document.createElement('button');
    btnUpdate.type = 'button';
    btnUpdate.className = 'fab fab-update';
    btnUpdate.dataset.role = 'atualizar-robopje';
    btnUpdate.textContent = '🔄';
    const tituloBase = opts.versaoAtual
      ? `Buscar atualização e atualizar direto (atual: v${opts.versaoAtual} | Shift+clique força reinstalação)`
      : 'Buscar atualização e atualizar direto (Shift+clique força reinstalação)';
    btnUpdate.title = tituloBase;
    btnUpdate.addEventListener('click', (ev) => {
      if (!btnUpdate || btnUpdate.disabled) return;
      ev.stopPropagation();
      const forcar = ev.shiftKey;
      const antes = btnUpdate.textContent ?? '🔄';
      btnUpdate.disabled = true;
      btnUpdate.textContent = '⏳';
      void Promise.resolve(opts.onBuscarAtualizacao?.({ forcar }))
        .then((res) => {
          if (!btnUpdate) return;
          if (res && res.temAtualizacao && res.versaoRemota) {
            btnUpdate.classList.add('has-update');
            btnUpdate.textContent = `⬆️ v${res.versaoRemota}`;
            btnUpdate.title = `Nova versão v${res.versaoRemota} aberta no Tampermonkey — clique para abrir novamente`;
          } else {
            btnUpdate.classList.remove('has-update');
            btnUpdate.textContent = '🔄';
            btnUpdate.title = tituloBase;
          }
        })
        .catch(() => {
          if (btnUpdate) btnUpdate.textContent = antes;
        })
        .finally(() => {
          if (btnUpdate) btnUpdate.disabled = false;
        });
    });
  }

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'fab-search';
  search.dataset.role = 'busca-rapida';
  search.placeholder = 'Buscar ação, módulo ou rotina... (Ctrl+K)';

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'fab-clear';
  btnFechar.textContent = '✕';
  btnFechar.title = 'Limpar busca e fechar (Esc)';
  btnFechar.hidden = true;

  if (btnUpdate) {
    fabBar.append(dragHandle, fab, btnUpdate, search);
  } else {
    fabBar.append(dragHandle, fab, search);
  }

  let rascunhosAtuais: ItemRascunhoTimeline[] = [];
  let btnAssinarRasc: HTMLButtonElement | null = null;
  if (opts.onAssinarRascunhos) {
    btnAssinarRasc = document.createElement('button');
    btnAssinarRasc.type = 'button';
    btnAssinarRasc.className = 'fab fab-assinar';
    btnAssinarRasc.dataset.role = 'assinar-rascunhos';
    btnAssinarRasc.textContent = '✍️ Assinar Rascunhos';
    btnAssinarRasc.title = 'Assinar rascunhos não assinados detectados';
    btnAssinarRasc.hidden = true;
    btnAssinarRasc.addEventListener('click', () => {
      if (!btnAssinarRasc || btnAssinarRasc.disabled) return;
      const lista = [...rascunhosAtuais];
      const textoAntes = btnAssinarRasc.textContent ?? '✍️ Assinar Rascunhos';
      btnAssinarRasc.disabled = true;
      btnAssinarRasc.textContent = '⏳ Assinando...';
      void Promise.resolve(opts.onAssinarRascunhos?.(opts.obterContexto(), lista))
        .catch((err) => {
          mostrarToast(err instanceof Error ? err.message : String(err), { tipo: 'erro' });
        })
        .finally(() => {
          if (btnAssinarRasc) {
            btnAssinarRasc.disabled = false;
            if (!btnAssinarRasc.hidden) {
              btnAssinarRasc.textContent =
                rascunhosAtuais.length > 1
                  ? `✍️ Assinar (${rascunhosAtuais.length})`
                  : rascunhosAtuais.length === 1
                    ? '✍️ Assinar Rascunho'
                    : textoAntes;
            }
          }
        });
    });
    fabBar.appendChild(btnAssinarRasc);
  }

  function atualizarRascunhosDetectados(itens: ItemRascunhoTimeline[]): void {
    rascunhosAtuais = Array.isArray(itens)
      ? itens.filter(
          (it) =>
            it &&
            (it.categoria !== 'ato_judicial' ||
              (!it.jaEmAssinatura && !String(it.url ?? '').toLowerCase().includes('/assinar'))),
        )
      : [];
    if (!btnAssinarRasc) return;
    if (rascunhosAtuais.length === 0) {
      btnAssinarRasc.hidden = true;
      btnAssinarRasc.title = 'Assinar rascunhos não assinados detectados';
      return;
    }
    btnAssinarRasc.hidden = false;
    if (!btnAssinarRasc.disabled) {
      btnAssinarRasc.textContent =
        rascunhosAtuais.length > 1
          ? `✍️ Assinar (${rascunhosAtuais.length})`
          : '✍️ Assinar Rascunho';
    }
    const detalhes = rascunhosAtuais
      .map((it) => `• ${it.labelCategoria}${it.tipo ? ` (${it.tipo})` : ''}`)
      .join('\n');
    btnAssinarRasc.title = `Assinar ${rascunhosAtuais.length} rascunho(s) não assinado(s):\n${detalhes}`;
  }

  if (opts.onLimparRascunhos) {
    const btnLimparRasc = document.createElement('button');
    btnLimparRasc.type = 'button';
    btnLimparRasc.className = 'fab';
    btnLimparRasc.dataset.role = 'limpar-rascunhos';
    btnLimparRasc.textContent = '🧹';
    btnLimparRasc.title = 'Limpar rascunhos da timeline';
    btnLimparRasc.addEventListener('click', () => {
      void Promise.resolve(opts.onLimparRascunhos?.(opts.obterContexto())).catch((err) => {
        mostrarToast(err instanceof Error ? err.message : String(err), { tipo: 'erro' });
      });
    });
    fabBar.appendChild(btnLimparRasc);
  }

  fabBar.appendChild(btnFechar);

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'RoboPJE Painel Geral');

  const workspacesBar = document.createElement('div');
  workspacesBar.className = 'workspaces';
  workspacesBar.setAttribute('role', 'tablist');

  const subtabsBar = document.createElement('div');
  subtabsBar.className = 'subtabs';

  const acoesToolbar = document.createElement('div');
  acoesToolbar.className = 'acoes-toolbar';

  const body = document.createElement('div');
  body.className = 'body';

  panel.append(workspacesBar, subtabsBar, acoesToolbar, body);
  shadow.append(style, fabBar, panel);
  document.body.appendChild(host);

  // ── Movimentação livre da bandeja flutuante (.fab-bar) com persistência ──
  const MARGEM_VP = 8;
  let posCustomAtiva = false;
  let ignorarProximoClickFab = false;

  function clampPosicaoFab(left: number, top: number): PosicaoFabBar {
    const rect = fabBar.getBoundingClientRect();
    const w = rect.width > 0 ? rect.width : 340;
    const h = rect.height > 0 ? rect.height : 38;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const maxLeft = Math.max(MARGEM_VP, vw - w - MARGEM_VP);
    const maxTop = Math.max(MARGEM_VP, vh - h - MARGEM_VP);
    return {
      left: Math.round(Math.min(Math.max(MARGEM_VP, left), maxLeft)),
      top: Math.round(Math.min(Math.max(MARGEM_VP, top), maxTop)),
    };
  }

  function posicionarPanelPertoDaBandeja(): void {
    if (!posCustomAtiva) {
      panel.style.left = '';
      panel.style.top = '';
      panel.style.right = '';
      panel.style.bottom = '';
      return;
    }
    const rect = fabBar.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const panelW = Math.min(600, Math.round(vw * 0.94));
    const leftIdeal = Math.min(
      Math.max(MARGEM_VP, rect.right - panelW),
      Math.max(MARGEM_VP, vw - panelW - MARGEM_VP),
    );
    const espacoAbaixo = vh - rect.bottom - MARGEM_VP;
    const espacoAcima = rect.top - MARGEM_VP;

    panel.style.right = 'auto';
    panel.style.left = `${Math.round(leftIdeal)}px`;
    if (espacoAbaixo >= 260 || espacoAbaixo >= espacoAcima) {
      panel.style.bottom = 'auto';
      panel.style.top = `${Math.round(Math.min(rect.bottom + 8, vh - 120))}px`;
    } else {
      panel.style.top = 'auto';
      panel.style.bottom = `${Math.round(Math.max(MARGEM_VP, vh - rect.top + 8))}px`;
    }
  }

  function aplicarPosicaoFab(pos: PosicaoFabBar | null, persistir = false): void {
    if (!pos) {
      posCustomAtiva = false;
      fabBar.style.left = '';
      fabBar.style.top = '';
      fabBar.style.right = '';
      fabBar.style.bottom = '';
      if (persistir) storage.remove(CHAVE_FAB_POS);
      posicionarPanelPertoDaBandeja();
      return;
    }
    const clamped = clampPosicaoFab(pos.left, pos.top);
    posCustomAtiva = true;
    fabBar.style.right = 'auto';
    fabBar.style.bottom = 'auto';
    fabBar.style.left = `${clamped.left}px`;
    fabBar.style.top = `${clamped.top}px`;
    if (persistir) storage.set(CHAVE_FAB_POS, clamped);
    if (!panel.hidden) posicionarPanelPertoDaBandeja();
  }

  const posSalva = storage.get<unknown>(CHAVE_FAB_POS, null);
  if (
    posSalva &&
    typeof posSalva === 'object' &&
    typeof (posSalva as PosicaoFabBar).left === 'number' &&
    typeof (posSalva as PosicaoFabBar).top === 'number'
  ) {
    aplicarPosicaoFab(posSalva as PosicaoFabBar, false);
  }

  let dragFabAtivo = false;
  let dragFabMoveu = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let dragStartX = 0;
  let dragStartY = 0;

  const onMouseMoveFab = (ev: MouseEvent) => {
    if (!dragFabAtivo) return;
    const dx = ev.clientX - dragStartX;
    const dy = ev.clientY - dragStartY;
    if (!dragFabMoveu && Math.hypot(dx, dy) < 5) return;
    if (!dragFabMoveu) {
      dragFabMoveu = true;
      fabBar.classList.add('dragging');
    }
    ev.preventDefault();
    aplicarPosicaoFab({ left: ev.clientX - dragOffsetX, top: ev.clientY - dragOffsetY }, false);
  };

  const finalizarDragFab = () => {
    if (!dragFabAtivo) return;
    dragFabAtivo = false;
    window.removeEventListener('mousemove', onMouseMoveFab);
    window.removeEventListener('mouseup', finalizarDragFab);
    fabBar.classList.remove('dragging');
    if (dragFabMoveu) {
      ignorarProximoClickFab = true;
      setTimeout(() => {
        ignorarProximoClickFab = false;
      }, 60);
      const rect = fabBar.getBoundingClientRect();
      aplicarPosicaoFab({ left: rect.left, top: rect.top }, true);
    }
  };

  fabBar.addEventListener('mousedown', (ev) => {
    if (ev.button !== 0) return;
    const alvo = ev.target as HTMLElement | null;
    if (alvo && (alvo === search || alvo.closest('input, textarea, select'))) return;
    const rect = fabBar.getBoundingClientRect();
    dragFabAtivo = true;
    dragFabMoveu = false;
    dragStartX = ev.clientX;
    dragStartY = ev.clientY;
    dragOffsetX = ev.clientX - rect.left;
    dragOffsetY = ev.clientY - rect.top;
    window.addEventListener('mousemove', onMouseMoveFab);
    window.addEventListener('mouseup', finalizarDragFab);
  });

  dragHandle.addEventListener('dblclick', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    aplicarPosicaoFab(null, true);
  });

  window.addEventListener('resize', () => {
    if (!posCustomAtiva) return;
    const rect = fabBar.getBoundingClientRect();
    aplicarPosicaoFab({ left: rect.left, top: rect.top }, false);
  });

  const gruposAtuais: GrupoAcoes[] = opts.gruposAcoes.map((g) => ({
    ...g,
    itens: [...g.itens],
  }));

  let workspaceAtual: WorkspaceId = 'acoes';
  let subAbaAtual = gruposAtuais[0]?.id ?? 'despacho';
  let faseAtual: FaseProcessual = opts.faseInicial ?? 'todas';
  let modoEdicao = false;
  let termoBusca = '';

  const statusMemoriaRobo: Record<string, string> = { ...(opts.statusInicialRobo ?? {}) };

  const defsWs: Array<{ id: WorkspaceId; label: string }> = [
    { id: 'acoes', label: '⚡ Ações (+PJe)' },
    { id: 'modulos', label: '🧩 Módulos' },
    { id: 'robo', label: '🤖 Robô & Rotinas' },
  ];

  function notificarCatalogoAlterado() {
    opts.onCatalogoAlterado?.(
      gruposAtuais.map((g) => ({
        ...g,
        itens: [...g.itens],
      })),
    );
  }

  function renderWorkspaces() {
    workspacesBar.replaceChildren();
    for (const ws of defsWs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ws-btn';
      b.dataset.ws = ws.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(workspaceAtual === ws.id));
      b.textContent = ws.label;
      b.addEventListener('click', () => {
        workspaceAtual = ws.id;
        renderTudo();
      });
      workspacesBar.appendChild(b);
    }
  }

  function renderBuscaGlobal(q: string) {
    subtabsBar.hidden = true;
    acoesToolbar.hidden = true;
    body.replaceChildren();
    const qNorm = normalizarTexto(q);
    let encontrou = 0;

    const acoesCasadas = gruposAtuais.flatMap((g) =>
      g.itens
        .filter(
          (it) =>
            it.tipo === 'acao' &&
            normalizarTexto(
              `${it.nome} ${g.nome} ${String(it.payload.modelo ?? '')} ${String(it.payload.descricao ?? '')}`,
            ).includes(qNorm),
        )
        .map((it) => ({ grupo: g, item: it })),
    );

    if (acoesCasadas.length > 0) {
      encontrou += acoesCasadas.length;
      const div = document.createElement('div');
      div.className = 'divider';
      div.textContent = `Ações (${acoesCasadas.length})`;
      const grid = document.createElement('div');
      grid.className = 'btn-grid';
      for (const { grupo, item } of acoesCasadas) {
        if (item.tipo !== 'acao') continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn';
        btn.dataset.actionId = item.id;
        btn.style.background = item.cor;
        btn.textContent = item.nome;
        btn.title = `${item.nome} (${grupo.nome}) — clique direito para editar`;
        btn.addEventListener('click', (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && opts.onCtrlClickAcao) {
            ev.preventDefault();
            void opts.onCtrlClickAcao(item.id, opts.obterContexto());
            return;
          }
          void opts.onExecutarAcao(item.id, opts.obterContexto());
        });
        btn.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          abrirEditorParaGrupo(grupo, 'acao', item);
        });
        grid.appendChild(btn);
      }
      body.append(div, grid);
    }

    const mods = opts.registry.buscar(q);
    if (mods.length > 0) {
      encontrou += mods.length;
      const div = document.createElement('div');
      div.className = 'divider';
      div.textContent = `Módulos & Robô (${mods.length})`;
      const grid = document.createElement('div');
      grid.className = 'mod-grid';
      for (const m of mods) {
        grid.appendChild(m.bloco === 'robo' ? criarCardRobo(m) : criarCardModulo(m));
      }
      body.append(div, grid);
    }

    if (encontrou === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = `Nenhum resultado para "${q}".`;
      body.appendChild(empty);
    }
  }

  function extrairResumoExecucaoRobo(res: unknown): { ok?: boolean; mensagem?: string } {
    if (!res || typeof res !== 'object') return {};
    const obj = res as Record<string, unknown>;
    const ok = typeof obj.ok === 'boolean' ? obj.ok : undefined;
    const texto =
      (typeof obj.resumo === 'string' && obj.resumo.trim()) ||
      (typeof obj.mensagem === 'string' && obj.mensagem.trim()) ||
      (typeof obj.motivo === 'string' && obj.motivo.trim()) ||
      (typeof obj.erro === 'string' && obj.erro.trim()) ||
      '';
    return { ok, mensagem: texto || undefined };
  }

  function atualizarLogRoboInterno(rotinaId: string, mensagem: string): void {
    statusMemoriaRobo[rotinaId] = mensagem;
    salvarEstadoRotinaRobo(rotinaId, { ultimoStatus: mensagem });
    const idEscapado =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(rotinaId)
        : rotinaId.replace(/"/g, '\\"');
    const logEl = shadow.querySelector<HTMLElement>(`[data-robo-log="${idEscapado}"]`);
    if (logEl) {
      logEl.textContent = mensagem;
    }
  }

  function dispararExecucaoModulo(
    btn: HTMLButtonElement,
    rotulo: string,
    fn: (ctx: ContextoExecucao) => void | Promise<unknown>,
  ): void {
    btn.disabled = true;
    try {
      const ret = fn(opts.obterContexto());
      if (ret && typeof (ret as Promise<unknown>).then === 'function') {
        void (ret as Promise<unknown>)
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err);
            mostrarToast(`❌ ${rotulo}: ${msg}`, { tipo: 'erro', duracaoMs: 4200 });
          })
          .finally(() => {
            btn.disabled = false;
          });
      } else {
        btn.disabled = false;
      }
    } catch (err) {
      btn.disabled = false;
      const msg = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ ${rotulo}: ${msg}`, { tipo: 'erro', duracaoMs: 4200 });
    }
  }

  function dispararExecucaoRobo(
    btn: HTMLButtonElement,
    rotinaId: string,
    rotulo: string,
    fn: (ctx: ContextoExecucao) => void | Promise<unknown>,
  ): void {
    btn.disabled = true;
    atualizarLogRoboInterno(rotinaId, `⏳ Executando ${rotulo}...`);
    const tratarSucesso = (res: unknown) => {
      const info = extrairResumoExecucaoRobo(res);
      if (info.ok === false) {
        const msg = info.mensagem || 'Falha na execução.';
        atualizarLogRoboInterno(rotinaId, `⚠️ ${msg}`);
        mostrarToast(`⚠️ ${rotulo}: ${msg}`, { tipo: 'aviso', duracaoMs: 3600 });
      } else if (info.mensagem) {
        atualizarLogRoboInterno(rotinaId, `✅ ${info.mensagem}`);
        mostrarToast(`✅ ${rotulo}: ${info.mensagem}`, { tipo: 'sucesso', duracaoMs: 3200 });
      } else {
        atualizarLogRoboInterno(rotinaId, `✅ ${rotulo} concluído.`);
      }
    };
    const tratarErro = (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      atualizarLogRoboInterno(rotinaId, `❌ ${msg}`);
      mostrarToast(`❌ ${rotulo}: ${msg}`, { tipo: 'erro', duracaoMs: 4200 });
    };
    try {
      const ret = fn(opts.obterContexto());
      if (ret && typeof (ret as Promise<unknown>).then === 'function') {
        void (ret as Promise<unknown>)
          .then(tratarSucesso)
          .catch(tratarErro)
          .finally(() => {
            btn.disabled = false;
          });
      } else {
        tratarSucesso(ret);
        btn.disabled = false;
      }
    } catch (err) {
      tratarErro(err);
      btn.disabled = false;
    }
  }

  function criarCardModulo(m: ModuloRegistrado): HTMLElement {
    if (m.semCategoria) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.dataset.moduleId = m.id;
      btn.style.background = m.cor;
      btn.textContent = m.labelPrincipal ?? `${m.icone} ${m.nome}`;
      btn.addEventListener('click', () => dispararExecucaoModulo(btn, m.nome, m.executar));
      return btn;
    }

    const card = document.createElement('article');
    card.className = 'mod-card';
    card.dataset.moduleId = m.id;

    const h = document.createElement('h4');
    h.textContent = m.icone && !m.nome.startsWith(m.icone) ? `${m.icone} ${m.nome}` : m.nome;

    const acts = document.createElement('div');
    acts.className = 'mod-actions';

    if (!m.ocultarBotaoPrincipal) {
      const primary = document.createElement('button');
      primary.type = 'button';
      primary.className = 'pill';
      primary.style.background = m.cor;
      primary.textContent = m.labelPrincipal ?? 'Abrir';
      primary.addEventListener('click', () => dispararExecucaoModulo(primary, m.nome, m.executar));
      acts.appendChild(primary);
    }

    for (const sec of m.acoesSecundarias ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill sec';
      b.dataset.moduleActionId = sec.id;
      b.textContent = sec.label;
      b.addEventListener('click', () => dispararExecucaoModulo(b, sec.label, sec.executar));
      acts.appendChild(b);
    }

    card.append(h, acts);
    return card;
  }

  function criarCardRobo(m: ModuloRegistrado): HTMLElement {
    const estadoMapa = carregarEstadoRotinasRobo();
    const estado = estadoMapa[m.id] ?? { ativo: false };

    const card = document.createElement('article');
    card.className = 'mod-card';
    card.dataset.moduleId = m.id;

    const head = document.createElement('div');
    head.className = 'mod-head';

    const h = document.createElement('h4');
    h.textContent = `${m.icone} ${m.nome}`;

    const labelToggle = document.createElement('label');
    labelToggle.className = 'robo-toggle';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(estado.ativo);
    chk.dataset.roboToggle = m.id;

    const badge = document.createElement('span');
    badge.className = 'robo-badge';
    badge.dataset.roboBadge = m.id;
    badge.dataset.ativo = String(chk.checked);
    badge.textContent = chk.checked ? 'ON' : 'OFF';

    chk.addEventListener('change', () => {
      const ativo = chk.checked;
      salvarEstadoRotinaRobo(m.id, { ativo });
      badge.dataset.ativo = String(ativo);
      badge.textContent = ativo ? 'ON' : 'OFF';
      opts.onToggleRotina?.(m.id, ativo);
    });

    labelToggle.append(chk, badge);
    head.append(h, labelToggle);

    const p = document.createElement('p');
    p.textContent = m.descricao;

    const logEl = document.createElement('div');
    logEl.className = 'robo-log';
    logEl.dataset.roboLog = m.id;
    logEl.textContent =
      statusMemoriaRobo[m.id] ?? estado.ultimoStatus ?? 'Aguardando execução.';

    const acts = document.createElement('div');
    acts.className = 'mod-actions';

    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'pill';
    primary.style.background = m.cor;
    primary.textContent = 'Executar';
    primary.addEventListener('click', () => dispararExecucaoRobo(primary, m.id, m.nome, m.executar));
    acts.appendChild(primary);

    for (const sec of m.acoesSecundarias ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill sec';
      b.dataset.roboActionId = sec.id;
      b.textContent = sec.label;
      b.addEventListener('click', () => dispararExecucaoRobo(b, m.id, sec.label, sec.executar));
      acts.appendChild(b);
    }

    card.append(head, p, logEl, acts);
    return card;
  }

  // Arrastar (clicar e segurar) botões entre divisores e grupos
  let dragId: string | null = null;

  function moverItemDnD(
    itemId: string,
    destGrupo: GrupoAcoes,
    refId: string | null,
    pos: 'before' | 'after',
  ) {
    if (refId === itemId) return;
    let origem: GrupoAcoes | undefined;
    let item: ItemAbaAcoes | undefined;
    for (const g of gruposAtuais) {
      const f = g.itens.find((i) => i.id === itemId);
      if (f) {
        origem = g;
        item = f;
        break;
      }
    }
    if (!origem || !item) return;
    origem.itens = origem.itens.filter((i) => i.id !== itemId);
    const novo: ItemAbaAcoes =
      item.tipo === 'acao' && origem !== destGrupo ? { ...item, categoria: destGrupo.id } : item;
    let idx = destGrupo.itens.length;
    if (refId) {
      const r = destGrupo.itens.findIndex((i) => i.id === refId);
      if (r >= 0) idx = pos === 'before' ? r : r + 1;
    }
    destGrupo.itens.splice(idx, 0, novo);
    notificarCatalogoAlterado();
    renderWorkspaceAcoes();
  }

  function iniciarDrag(el: HTMLElement, itemId: string) {
    el.draggable = true;
    el.addEventListener('dragstart', (ev) => {
      dragId = itemId;
      el.classList.add('dragging');
      try {
        (ev as DragEvent).dataTransfer?.setData('text/plain', itemId);
        if ((ev as DragEvent).dataTransfer) (ev as DragEvent).dataTransfer!.effectAllowed = 'move';
      } catch {
        // ignorado
      }
    });
    el.addEventListener('dragend', () => {
      dragId = null;
      el.classList.remove('dragging');
    });
  }

  function aceitarDrop(
    el: HTMLElement,
    cls: string,
    onDrop: (id: string) => void,
  ) {
    el.addEventListener('dragover', (ev) => {
      if (!dragId) return;
      ev.preventDefault();
      ev.stopPropagation();
      el.classList.add(cls);
    });
    el.addEventListener('dragleave', () => el.classList.remove(cls));
    el.addEventListener('drop', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      el.classList.remove(cls);
      const id = dragId;
      dragId = null;
      if (id) onDrop(id);
    });
  }

  function moverItemNoGrupo(grupo: GrupoAcoes, itemId: string, direcao: -1 | 1) {
    const idx = grupo.itens.findIndex((i) => i.id === itemId);
    if (idx < 0) return;
    const novoIdx = idx + direcao;
    if (novoIdx < 0 || novoIdx >= grupo.itens.length) return;
    const atual = grupo.itens[idx];
    const destino = grupo.itens[novoIdx];
    if (!atual || !destino) return;
    grupo.itens[idx] = destino;
    grupo.itens[novoIdx] = atual;
    notificarCatalogoAlterado();
    renderWorkspaceAcoes();
  }

  function abrirEditorParaGrupo(
    grupo: GrupoAcoes,
    modo: "acao" | "divisor",
    itemExistente?: ItemAbaAcoes,
    inserirAposDivisorId?: string,
  ) {
    abrirModalEditorItem({
      modo,
      categoria: grupo.id,
      item: itemExistente,
      grupos: gruposAtuais,
      contexto:
        modo === "acao" && !itemExistente
          ? detectarContextoNovaAcao(grupo, inserirAposDivisorId, faseAtual)
          : undefined,
      shadowRoot: shadow,
      onSalvar: (itemSalvo) => {
        const destino =
          itemSalvo.tipo === "acao" && itemSalvo.categoria !== grupo.id
            ? gruposAtuais.find((g) => g.id === itemSalvo.categoria)
            : undefined;
        if (itemExistente) {
          if (destino) {
            grupo.itens = grupo.itens.filter((i) => i.id !== itemExistente.id);
            destino.itens.push(itemSalvo);
          } else {
            const idx = grupo.itens.findIndex((i) => i.id === itemExistente.id);
            if (idx >= 0) grupo.itens[idx] = itemSalvo;
          }
        } else if (destino) {
          destino.itens.push(itemSalvo);
        } else if (inserirAposDivisorId) {
          const idxDiv = grupo.itens.findIndex((i) => i.id === inserirAposDivisorId);
          if (idxDiv >= 0) {
            let posInsercao = grupo.itens.length;
            for (let k = idxDiv + 1; k < grupo.itens.length; k++) {
              if (grupo.itens[k]?.tipo === "divisor") {
                posInsercao = k;
                break;
              }
            }
            grupo.itens.splice(posInsercao, 0, itemSalvo);
          } else {
            grupo.itens.push(itemSalvo);
          }
        } else {
          grupo.itens.push(itemSalvo);
        }
        notificarCatalogoAlterado();
        renderWorkspaceAcoes();
      },
      onDuplicar: itemExistente
        ? (copia) => {
            const idx = grupo.itens.findIndex((i) => i.id === itemExistente.id);
            grupo.itens.splice(idx >= 0 ? idx + 1 : grupo.itens.length, 0, copia);
            notificarCatalogoAlterado();
            renderWorkspaceAcoes();
          }
        : undefined,
      onExcluir: itemExistente
        ? (idRemover) => {
            grupo.itens = grupo.itens.filter((i) => i.id !== idRemover);
            notificarCatalogoAlterado();
            renderWorkspaceAcoes();
          }
        : undefined,
    });
  }

  function criarControlesEdicao(grupo: GrupoAcoes, item: ItemAbaAcoes): HTMLElement[] {
    const btnEsq = document.createElement('button');
    btnEsq.type = 'button';
    btnEsq.className = 'mini-ctrl';
    btnEsq.dataset.move = 'left';
    btnEsq.dataset.moveTarget = item.id;
    btnEsq.title = 'Mover para esquerda / cima';
    btnEsq.textContent = '←';
    btnEsq.addEventListener('click', (ev) => {
      ev.stopPropagation();
      moverItemNoGrupo(grupo, item.id, -1);
    });

    const btnDir = document.createElement('button');
    btnDir.type = 'button';
    btnDir.className = 'mini-ctrl';
    btnDir.dataset.move = 'right';
    btnDir.dataset.moveTarget = item.id;
    btnDir.title = 'Mover para direita / baixo';
    btnDir.textContent = '→';
    btnDir.addEventListener('click', (ev) => {
      ev.stopPropagation();
      moverItemNoGrupo(grupo, item.id, 1);
    });

    const btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'mini-ctrl';
    btnEdit.dataset.editItem = item.id;
    btnEdit.title = 'Editar item';
    btnEdit.textContent = '✏️';
    btnEdit.addEventListener('click', (ev) => {
      ev.stopPropagation();
      abrirEditorParaGrupo(grupo, item.tipo === 'divisor' ? 'divisor' : 'acao', item);
    });

    return [btnEsq, btnDir, btnEdit];
  }

  function renderToolbarAcoes(grupo: GrupoAcoes) {
    acoesToolbar.hidden = false;
    acoesToolbar.replaceChildren();

    const faseGroup = document.createElement('div');
    faseGroup.className = 'fase-group';
    for (const f of FASES_DEF) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip-btn';
      b.dataset.fase = f.id;
      b.setAttribute('aria-pressed', String(faseAtual === f.id));
      b.textContent = f.label;
      b.addEventListener('click', () => {
        faseAtual = f.id;
        renderWorkspaceAcoes();
      });
      faseGroup.appendChild(b);
    }

    const editGroup = document.createElement('div');
    editGroup.className = 'edit-group';

    const btnAddAcao = document.createElement('button');
    btnAddAcao.type = 'button';
    btnAddAcao.className = 'chip-btn add';
    btnAddAcao.dataset.editAdd = 'acao';
    btnAddAcao.textContent = '➕ Ação';
    btnAddAcao.title = `Criar nova ação em ${grupo.nome}`;
    btnAddAcao.addEventListener('click', () => abrirEditorParaGrupo(grupo, 'acao'));

    const btnAddDiv = document.createElement('button');
    btnAddDiv.type = 'button';
    btnAddDiv.className = 'chip-btn add';
    btnAddDiv.dataset.editAdd = 'divisor';
    btnAddDiv.textContent = '➕ Divisor';
    btnAddDiv.title = `Criar novo divisor em ${grupo.nome}`;
    btnAddDiv.addEventListener('click', () => abrirEditorParaGrupo(grupo, 'divisor'));

    editGroup.append(btnAddAcao, btnAddDiv);

    if (opts.onAbrirImportador) {
      const btnImp = document.createElement('button');
      btnImp.type = 'button';
      btnImp.className = 'chip-btn';
      btnImp.dataset.role = 'abrir-importador';
      btnImp.textContent = '📥 Importar';
      btnImp.addEventListener('click', () => opts.onAbrirImportador?.());
      editGroup.appendChild(btnImp);
    }

    if (opts.onExportarCatalogo) {
      const btnExp = document.createElement('button');
      btnExp.type = 'button';
      btnExp.className = 'chip-btn';
      btnExp.dataset.role = 'exportar-catalogo';
      btnExp.textContent = '📤 Exportar';
      btnExp.addEventListener('click', () => opts.onExportarCatalogo?.(gruposAtuais));
      editGroup.appendChild(btnExp);
    }

    if (opts.onResetarCatalogo) {
      const btnReset = document.createElement('button');
      btnReset.type = 'button';
      btnReset.className = 'chip-btn';
      btnReset.dataset.role = 'resetar-catalogo';
      btnReset.textContent = '↺ Restaurar';
      btnReset.title = 'Restaurar catálogo padrão';
      btnReset.addEventListener('click', () => opts.onResetarCatalogo?.());
      editGroup.appendChild(btnReset);
    }

    const btnToggleEdit = document.createElement('button');
    btnToggleEdit.type = 'button';
    btnToggleEdit.className = 'chip-btn';
    btnToggleEdit.dataset.editToggle = 'true';
    btnToggleEdit.setAttribute('aria-pressed', String(modoEdicao));
    btnToggleEdit.textContent = modoEdicao ? '✓ Concluir' : '✏️ Editar';
    btnToggleEdit.addEventListener('click', () => {
      modoEdicao = !modoEdicao;
      renderWorkspaceAcoes();
    });
    editGroup.appendChild(btnToggleEdit);

    acoesToolbar.append(faseGroup, editGroup);
  }

  function renderSubtabsAcoes() {
    subtabsBar.hidden = gruposAtuais.length === 0;
    subtabsBar.replaceChildren();

    for (const g of gruposAtuais) {
      const st = document.createElement('button');
      st.type = 'button';
      st.className = 'subtab';
      st.dataset.subtabId = g.id;
      st.setAttribute('aria-selected', String(workspaceAtual === 'acoes' && g.id === subAbaAtual));
      st.textContent = `${g.icone} ${g.nome}`;
      st.addEventListener('click', () => {
        workspaceAtual = 'acoes';
        subAbaAtual = g.id;
        renderTudo();
      });
      aceitarDrop(st, 'drop-tab', (id) => moverItemDnD(id, g, null, 'after'));
      subtabsBar.appendChild(st);
    }
  }

  function renderWorkspaceAcoes() {
    renderSubtabsAcoes();

    body.replaceChildren();
    const grupo = gruposAtuais.find((g) => g.id === subAbaAtual) ?? gruposAtuais[0];
    if (!grupo) {
      acoesToolbar.hidden = true;
      return;
    }

    renderToolbarAcoes(grupo);

    const itens = modoEdicao
      ? grupo.itens.filter((it) => faseAtual === 'todas' || !it.fase || it.fase === 'todas' || it.fase === faseAtual)
      : filtrarItensPorFase(grupo.itens, faseAtual);

    let gridAtual: HTMLDivElement | null = null;
    body.dataset.grupoId = grupo.id;

    if (itens.length === 0) {
      const box = document.createElement('div');
      box.className = 'empty';
      box.dataset.role = 'empty-aba-acoes';
      box.style.cssText =
        'display:flex;flex-direction:column;align-items:center;gap:10px;padding:24px 16px;text-align:center;';

      const txt = document.createElement('div');
      txt.style.cssText = 'font:500 12.5px/1.5 system-ui;color:#475569;max-width:420px;';
      txt.textContent =
        grupo.itens.length === 0
          ? `A aba "${grupo.nome}" ainda não tem botões cadastrados. Importe seu backup do +PJe / RoboPJE ou crie seu primeiro botão.`
          : `Nenhum botão visível em "${grupo.nome}" para a fase selecionada.`;

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;';

      if (opts.onAbrirImportador) {
        const btnImp = document.createElement('button');
        btnImp.type = 'button';
        btnImp.className = 'chip-btn';
        btnImp.dataset.role = 'empty-importar';
        btnImp.style.cssText =
          'background:#0f766e;color:#fff;border-color:#0f766e;padding:6px 12px;font-weight:700;';
        btnImp.textContent = '📥 Importar do +PJe / JSON';
        btnImp.addEventListener('click', () => opts.onAbrirImportador?.());
        row.appendChild(btnImp);
      }

      const btnNovo = document.createElement('button');
      btnNovo.type = 'button';
      btnNovo.className = 'chip-btn';
      btnNovo.dataset.role = 'empty-criar-botao';
      btnNovo.style.cssText = 'padding:6px 12px;font-weight:700;';
      btnNovo.textContent = '➕ Criar primeiro botão';
      btnNovo.addEventListener('click', () => abrirEditorParaGrupo(grupo, 'acao'));
      row.appendChild(btnNovo);

      box.append(txt, row);
      body.appendChild(box);
      return;
    }

    for (let idxItem = 0; idxItem < itens.length; idxItem++) {
      const item = itens[idxItem]!;
      if (item.tipo === 'divisor') {
        let qtdSecao = 0;
        for (let k = idxItem + 1; k < itens.length; k++) {
          const prox = itens[k];
          if (!prox || prox.tipo === 'divisor') break;
          qtdSecao += 1;
        }
        if (modoEdicao) {
          const row = document.createElement('div');
          row.className = 'divider-edit-row';
          row.dataset.divisorId = item.id;
          if (item.fase) row.dataset.fase = item.fase;

          const lbl = document.createElement('span');
          lbl.className = 'divider-edit-label';
          lbl.textContent = item.rotulo;

          row.append(lbl, ...criarControlesEdicao(grupo, item));
          aceitarDrop(row, 'drop-into', (id) => moverItemDnD(id, grupo, item.id, 'after'));
          body.appendChild(row);
        } else {
          const div = document.createElement('div');
          div.className = 'divider';
          div.dataset.divisorId = item.id;
          if (item.fase) div.dataset.fase = item.fase;

          const lbl = document.createElement('span');
          lbl.className = 'divider-label';
          lbl.textContent = item.rotulo;

          const line = document.createElement('span');
          line.className = 'divider-line';

          const count = document.createElement('span');
          count.className = 'divider-count';
          count.textContent = String(qtdSecao);

          const acts = document.createElement('span');
          acts.className = 'divider-actions';

          const btnAddSec = document.createElement('button');
          btnAddSec.type = 'button';
          btnAddSec.className = 'div-mini';
          btnAddSec.dataset.addInDivisor = item.id;
          btnAddSec.title = `Criar nova ação em "${item.rotulo}"`;
          btnAddSec.textContent = '➕';
          btnAddSec.addEventListener('click', (ev) => {
            ev.stopPropagation();
            abrirEditorParaGrupo(grupo, 'acao', undefined, item.id);
          });

          const btnEditDiv = document.createElement('button');
          btnEditDiv.type = 'button';
          btnEditDiv.className = 'div-mini';
          btnEditDiv.dataset.editDivisor = item.id;
          btnEditDiv.title = `Editar ou excluir divisor "${item.rotulo}"`;
          btnEditDiv.textContent = '✏️';
          btnEditDiv.addEventListener('click', (ev) => {
            ev.stopPropagation();
            abrirEditorParaGrupo(grupo, 'divisor', item);
          });

          acts.append(btnAddSec, btnEditDiv);
          div.append(lbl, line, count, acts);
          aceitarDrop(div, 'drop-into', (id) => moverItemDnD(id, grupo, item.id, 'after'));
          body.appendChild(div);
        }
        gridAtual = null;
      } else {
        if (!gridAtual) {
          gridAtual = document.createElement('div');
          gridAtual.className = 'btn-grid';
          const gridRef = gridAtual;
          gridRef.dataset.lastId = item.id;
          aceitarDrop(gridRef, 'drop-end', (id) =>
            moverItemDnD(id, grupo, gridRef.dataset.lastId ?? null, 'after'),
          );
          body.appendChild(gridAtual);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn';
        btn.dataset.actionId = item.id;
        btn.style.background = item.cor;
        btn.textContent = item.nome;
        btn.addEventListener('click', (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && opts.onCtrlClickAcao) {
            ev.preventDefault();
            void opts.onCtrlClickAcao(item.id, opts.obterContexto());
            return;
          }
          void opts.onExecutarAcao(item.id, opts.obterContexto());
        });
        btn.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          abrirEditorParaGrupo(grupo, 'acao', item);
        });

        gridAtual.dataset.lastId = item.id;
        iniciarDrag(btn, item.id);
        aceitarDrop(btn, 'drop-before', (id) => moverItemDnD(id, grupo, item.id, 'before'));

        if (modoEdicao) {
          const wrap = document.createElement('div');
          wrap.className = 'action-edit-wrap';
          wrap.dataset.editWrapId = item.id;
          wrap.append(btn, ...criarControlesEdicao(grupo, item));
          gridAtual.appendChild(wrap);
        } else {
          gridAtual.appendChild(btn);
        }
      }
    }
  }

  function renderWorkspaceLista(bloco: 'modulo' | 'robo') {
    renderSubtabsAcoes();
    acoesToolbar.hidden = true;
    body.replaceChildren();
    const mods = opts.registry.listar(bloco);
    if (mods.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Nenhum item registrado neste bloco ainda.';
      body.appendChild(empty);
      return;
    }
    const agrupados = bloco === 'modulo' ? mods.filter((m) => !m.semCategoria) : mods;
    const soltos = bloco === 'modulo' ? mods.filter((m) => m.semCategoria) : [];

    if (agrupados.length > 0) {
      const grid = document.createElement('div');
      grid.className = 'mod-grid';
      for (const m of agrupados) {
        grid.appendChild(bloco === 'robo' ? criarCardRobo(m) : criarCardModulo(m));
      }
      body.appendChild(grid);
    }

    if (soltos.length > 0) {
      const looseRow = document.createElement('div');
      looseRow.className = 'mod-loose-row';
      looseRow.dataset.role = 'modulos-soltos';
      for (const m of soltos) {
        looseRow.appendChild(criarCardModulo(m));
      }
      body.appendChild(looseRow);
    }
  }

  function renderTudo() {
    const buscando = Boolean(termoBusca.trim());
    workspacesBar.hidden = buscando;
    btnFechar.hidden = panel.hidden && !buscando;
    if (buscando) {
      renderBuscaGlobal(termoBusca);
      return;
    }
    renderWorkspaces();
    if (workspaceAtual === 'acoes') renderWorkspaceAcoes();
    else if (workspaceAtual === 'modulos') renderWorkspaceLista('modulo');
    else renderWorkspaceLista('robo');
  }

  const abrir = () => {
    panel.hidden = false;
    posicionarPanelPertoDaBandeja();
    renderTudo();
    search.focus();
  };
  const fechar = () => {
    termoBusca = '';
    search.value = '';
    panel.hidden = true;
    btnFechar.hidden = true;
  };
  const alternar = () => {
    if (ignorarProximoClickFab) return;
    if (panel.hidden) abrir();
    else fechar();
  };

  fab.addEventListener('click', alternar);
  btnFechar.addEventListener('click', fechar);
  search.addEventListener('input', () => {
    termoBusca = search.value;
    if (termoBusca.trim()) {
      panel.hidden = false;
      posicionarPanelPertoDaBandeja();
    }
    renderTudo();
  });

  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && termoBusca.trim()) {
      const primeiroBtn = body.querySelector<HTMLButtonElement>('.action-btn, .pill');
      if (primeiroBtn) {
        ev.preventDefault();
        primeiroBtn.click();
      }
    }
  });

  const onKeyDown = (ev: KeyboardEvent) => {
    if ((ev.key === 'F1' || ev.key === 'F2') && opts.onAbrirPesquisaF1) {
      if (ev.key === 'F2' && estaEmEditorTexto(ev.target)) return;
      ev.preventDefault();
      void opts.onAbrirPesquisaF1(opts.obterContexto());
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      search.focus();
      search.select();
    } else if (ev.key === 'Escape' && (!panel.hidden || termoBusca.trim())) {
      fechar();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  renderTudo();

  return {
    host,
    shadow,
    abrir,
    fechar,
    alternar,
    selecionarWorkspace(ws: WorkspaceId) {
      workspaceAtual = ws;
      renderTudo();
    },
    definirFaseAtual(fase: FaseProcessual) {
      faseAtual = fase;
      if (!panel.hidden && workspaceAtual === 'acoes') {
        renderWorkspaceAcoes();
      }
    },
    registrarStatusRobo(rotinaId: string, mensagem: string) {
      atualizarLogRoboInterno(rotinaId, mensagem);
    },
    atualizarRascunhosDetectados,
    obterGrupos() {
      return gruposAtuais.map((g) => ({
        ...g,
        itens: [...g.itens],
      }));
    },
    atualizarGrupos(novosGrupos: GrupoAcoes[]) {
      gruposAtuais.splice(
        0,
        gruposAtuais.length,
        ...novosGrupos.map((g) => ({ ...g, itens: [...g.itens] })),
      );
      if (!gruposAtuais.some((g) => g.id === subAbaAtual) && gruposAtuais[0]) {
        subAbaAtual = gruposAtuais[0].id;
      }
      renderTudo();
    },
    destruir() {
      window.removeEventListener('keydown', onKeyDown);
      host.remove();
    },
  };
}
