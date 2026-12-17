import {
  AcaoBotaoItem,
  FaseProcessual,
  GrupoAcoes,
  ItemAbaAcoes,
} from '@/core/config/acoes-schema';
import { normalizarTexto } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry, ModuloRegistrado } from '@/core/registry/modules';
import { storage } from '@/core/storage/store';
import type { ItemRascunhoTimeline } from '@/robo/regras-extras';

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

export type EstadoRotinaRoboSalvo = EstadoRotinaRobo;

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

export function estaEmEditorTexto(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.closest('[contenteditable="true"], .cke_editable, app-ata-editor, .area-conteudo')) {
    return true;
  }
  return false;
}

export function filtrarRascunhosAssinaveis(
  itens: ItemRascunhoTimeline[],
): ItemRascunhoTimeline[] {
  if (!Array.isArray(itens)) return [];
  return itens.filter(
    (it) =>
      it &&
      (it.categoria !== 'ato_judicial' ||
        (!it.jaEmAssinatura && !String(it.url ?? '').toLowerCase().includes('/assinar'))),
  );
}

export function extrairResumoExecucaoRobo(
  res: unknown,
): { ok?: boolean; mensagem?: string } {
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

export interface AcaoMatchPalette {
  grupo: GrupoAcoes;
  item: AcaoBotaoItem;
}

export function filtrarAcoesPalette(
  grupos: readonly GrupoAcoes[],
  query: string,
): AcaoMatchPalette[] {
  const termos = normalizarTexto(query).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return [];

  const resultados: AcaoMatchPalette[] = [];
  for (const g of grupos) {
    let divisorAtual = '';
    for (const it of g.itens) {
      if (it.tipo === 'divisor') {
        divisorAtual = it.rotulo;
        continue;
      }
      const p = it.payload ?? {};
      const textoAlvo = normalizarTexto(
        [
          it.nome,
          g.nome,
          g.id,
          divisorAtual,
          it.id,
          String(p.id ?? ''),
          String(p.modelo ?? ''),
          String(p.descricao ?? ''),
          String(p.destino ?? ''),
          String(p.observacao ?? ''),
          String(p.tipo ?? ''),
        ].join(' '),
      );
      if (termos.every((t) => textoAlvo.includes(t))) {
        resultados.push({ grupo: g, item: it });
      }
    }
  }
  return resultados;
}

export interface RenderBuscaPaletteParams {
  query: string;
  gruposAtuais: readonly GrupoAcoes[];
  registry: ModuleRegistry;
  body: HTMLElement;
  subtabsBar: HTMLElement;
  acoesToolbar: HTMLElement;
  obterContexto: () => ContextoExecucao;
  onExecutarAcao: (acaoId: string, ctx: ContextoExecucao) => void | Promise<unknown>;
  onCtrlClickAcao?: (acaoId: string, ctx: ContextoExecucao) => void | Promise<unknown>;
  onEditarAcao: (grupo: GrupoAcoes, item: ItemAbaAcoes) => void;
  criarCardModulo: (m: ModuloRegistrado) => HTMLElement;
  criarCardRobo: (m: ModuloRegistrado) => HTMLElement;
}

export function renderizarBuscaGlobalPalette(params: RenderBuscaPaletteParams): void {
  const {
    query,
    gruposAtuais,
    registry,
    body,
    subtabsBar,
    acoesToolbar,
    obterContexto,
    onExecutarAcao,
    onCtrlClickAcao,
    onEditarAcao,
    criarCardModulo,
    criarCardRobo,
  } = params;

  subtabsBar.hidden = true;
  acoesToolbar.hidden = true;
  body.replaceChildren();
  let encontrou = 0;

  const acoesCasadas = filtrarAcoesPalette(gruposAtuais, query);
  if (acoesCasadas.length > 0) {
    encontrou += acoesCasadas.length;
    const div = document.createElement('div');
    div.className = 'divider';
    div.textContent = `Ações (${acoesCasadas.length})`;
    const grid = document.createElement('div');
    grid.className = 'btn-grid';
    for (const { grupo, item } of acoesCasadas) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'action-btn';
      btn.dataset.actionId = item.id;
      btn.style.background = item.cor;
      btn.textContent = item.nome;
      btn.title = `${item.nome} (${grupo.nome}) — clique direito para editar`;
      btn.addEventListener('click', (ev) => {
        if ((ev.ctrlKey || ev.metaKey) && onCtrlClickAcao) {
          ev.preventDefault();
          void onCtrlClickAcao(item.id, obterContexto());
          return;
        }
        void onExecutarAcao(item.id, obterContexto());
      });
      btn.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        onEditarAcao(grupo, item);
      });
      grid.appendChild(btn);
    }
    body.append(div, grid);
  }

  const mods = registry.buscar(query);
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
    empty.textContent = `Nenhum resultado para "${query}".`;
    body.appendChild(empty);
  }
}

export interface ControladorPosicaoFab {
  posicionarPanelPertoDaBandeja: () => void;
  deveIgnorarClickFab: () => boolean;
  destruir: () => void;
}

export function criarControladorPosicaoFab(params: {
  fabBar: HTMLElement;
  dragHandle: HTMLElement;
  search: HTMLInputElement;
  panel: HTMLElement;
}): ControladorPosicaoFab {
  const { fabBar, dragHandle, search, panel } = params;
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

  const onMouseDownFab = (ev: MouseEvent) => {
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
  };

  const onDblClickHandle = (ev: MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
    aplicarPosicaoFab(null, true);
  };

  const onResizeWindow = () => {
    if (!posCustomAtiva) return;
    const rect = fabBar.getBoundingClientRect();
    aplicarPosicaoFab({ left: rect.left, top: rect.top }, false);
  };

  fabBar.addEventListener('mousedown', onMouseDownFab);
  dragHandle.addEventListener('dblclick', onDblClickHandle);
  window.addEventListener('resize', onResizeWindow);

  return {
    posicionarPanelPertoDaBandeja,
    deveIgnorarClickFab: () => ignorarProximoClickFab,
    destruir() {
      fabBar.removeEventListener('mousedown', onMouseDownFab);
      dragHandle.removeEventListener('dblclick', onDblClickHandle);
      window.removeEventListener('resize', onResizeWindow);
      window.removeEventListener('mousemove', onMouseMoveFab);
      window.removeEventListener('mouseup', finalizarDragFab);
    },
  };
}

export function moverItemCatalogoDnD(
  gruposAtuais: GrupoAcoes[],
  itemId: string,
  destGrupo: GrupoAcoes,
  refId: string | null,
  pos: 'before' | 'after',
): boolean {
  if (refId === itemId) return false;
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
  if (!origem || !item) return false;
  origem.itens = origem.itens.filter((i) => i.id !== itemId);
  const novo: ItemAbaAcoes =
    item.tipo === 'acao' && origem !== destGrupo ? { ...item, categoria: destGrupo.id } : item;
  let idx = destGrupo.itens.length;
  if (refId) {
    const r = destGrupo.itens.findIndex((i) => i.id === refId);
    if (r >= 0) idx = pos === 'before' ? r : r + 1;
  }
  destGrupo.itens.splice(idx, 0, novo);
  return true;
}

export function moverItemNoGrupo(
  grupo: GrupoAcoes,
  itemId: string,
  direcao: -1 | 1,
): boolean {
  const idx = grupo.itens.findIndex((i) => i.id === itemId);
  if (idx < 0) return false;
  const novoIdx = idx + direcao;
  if (novoIdx < 0 || novoIdx >= grupo.itens.length) return false;
  const atual = grupo.itens[idx];
  const destino = grupo.itens[novoIdx];
  if (!atual || !destino) return false;
  grupo.itens[idx] = destino;
  grupo.itens[novoIdx] = atual;
  return true;
}

export const FASES_DEF: Array<{ id: FaseProcessual; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'conhecimento', label: 'Conh.' },
  { id: 'liquidacao', label: 'Liq.' },
  { id: 'execucao', label: 'Exec.' },
];
