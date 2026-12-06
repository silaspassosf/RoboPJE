import { GrupoAcoes, FaseProcessual, filtrarItensPorFase } from '@/core/config/acoes-schema';
import { normalizarTexto } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export type WorkspaceId = 'acoes' | 'modulos' | 'robo';

export interface ModalShellOptions {
  registry: ModuleRegistry;
  gruposAcoes: GrupoAcoes[];
  onExecutarAcao: (acaoId: string, ctx: ContextoExecucao) => void | Promise<unknown>;
  obterContexto: () => ContextoExecucao;
  faseInicial?: FaseProcessual;
}

const HOST_ID = 'robopje-shadow-host';

const MODAL_CSS = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.fab {
  position: fixed; top: 64px; right: 18px; z-index: 2147483644;
  background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 999px;
  padding: 8px 14px; font: 700 12.5px/1 system-ui; cursor: pointer;
  box-shadow: 0 10px 25px rgba(15, 23, 42, .35); display: inline-flex; align-items: center; gap: 6px;
}
.fab:hover { background: #1e293b; }
.panel {
  position: fixed; top: 108px; right: 18px; width: 560px; max-width: 94vw; max-height: 78vh;
  z-index: 2147483645; background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1;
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
.body { padding: 10px 12px; overflow-y: auto; flex: 1; }
.divider {
  display: flex; align-items: center; gap: 8px; margin: 10px 0 6px;
  font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .05em; color: #64748b;
}
.divider::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; }
.btn-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.action-btn {
  border: none; border-radius: 7px; padding: 6px 10px; font: 600 12px system-ui;
  color: #fff; cursor: pointer;
}
.mod-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mod-card {
  border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; background: #f8fafc;
  display: flex; flex-direction: column; gap: 6px;
}
.mod-card h4 { margin: 0; font: 700 13px system-ui; color: #0f172a; }
.mod-card p { margin: 0; font: 400 11.5px/1.35 system-ui; color: #475569; }
.mod-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: auto; }
.pill {
  border: none; border-radius: 6px; padding: 5px 8px; font: 600 11.5px system-ui;
  color: #fff; cursor: pointer;
}
.pill.sec { background: #334155; }
.empty { text-align: center; color: #64748b; font-size: 12.5px; padding: 24px 8px; }
`;

export interface ModalShellHandle {
  host: HTMLElement;
  shadow: ShadowRoot;
  abrir: () => void;
  fechar: () => void;
  alternar: () => void;
  selecionarWorkspace: (ws: WorkspaceId) => void;
  destruir: () => void;
}

/**
 * Nova UI em Shadow DOM organizada nos 3 blocos centrais:
 * 1) Ações (+PJe) com divisores nomeados de seção
 * 2) Módulos Maiores em grid unificado (Alvará, HCalc, SISBAJUD, Argos, Infojud, AUD, Retificar...)
 * 3) Robô & Rotinas em workspace dedicado
 * + Busca global unificada (Ctrl+K)
 */
export function montarModalShell(opts: ModalShellOptions): ModalShellHandle {
  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = MODAL_CSS;

  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'fab';
  fab.textContent = '⚡ RoboPJE';

  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'RoboPJE Painel Geral');

  const topbar = document.createElement('div');
  topbar.className = 'topbar';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'search';
  search.placeholder = 'Buscar ação, módulo ou rotina... (Ctrl+K)';

  const btnFechar = document.createElement('button');
  btnFechar.type = 'button';
  btnFechar.className = 'pill sec';
  btnFechar.textContent = '✕';
  btnFechar.title = 'Fechar (Esc)';
  topbar.append(search, btnFechar);

  const workspacesBar = document.createElement('div');
  workspacesBar.className = 'workspaces';
  workspacesBar.setAttribute('role', 'tablist');

  const subtabsBar = document.createElement('div');
  subtabsBar.className = 'subtabs';

  const body = document.createElement('div');
  body.className = 'body';

  panel.append(topbar, workspacesBar, subtabsBar, body);
  shadow.append(style, fab, panel);
  document.body.appendChild(host);

  let workspaceAtual: WorkspaceId = 'acoes';
  let subAbaAtual = opts.gruposAcoes[0]?.id ?? 'despacho';
  let faseAtual: FaseProcessual = opts.faseInicial ?? 'todas';
  let termoBusca = '';

  const defsWs: Array<{ id: WorkspaceId; label: string }> = [
    { id: 'acoes', label: '⚡ Ações (+PJe)' },
    { id: 'modulos', label: '🧩 Módulos' },
    { id: 'robo', label: '🤖 Robô & Rotinas' },
  ];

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
    body.replaceChildren();
    const qNorm = normalizarTexto(q);
    let encontrou = 0;

    const acoesCasadas = opts.gruposAcoes.flatMap((g) =>
      g.itens
        .filter((it) => it.tipo === 'acao' && normalizarTexto(`${it.nome} ${g.nome}`).includes(qNorm))
        .map((it) => ({ grupo: g.nome, item: it })),
    );

    if (acoesCasadas.length > 0) {
      encontrou += acoesCasadas.length;
      const div = document.createElement('div');
      div.className = 'divider';
      div.textContent = `Ações (${acoesCasadas.length})`;
      const grid = document.createElement('div');
      grid.className = 'btn-grid';
      for (const { item } of acoesCasadas) {
        if (item.tipo !== 'acao') continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn';
        btn.style.background = item.cor;
        btn.textContent = item.nome;
        btn.addEventListener('click', () => opts.onExecutarAcao(item.id, opts.obterContexto()));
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
        grid.appendChild(criarCardModulo(m));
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

  function criarCardModulo(m: ReturnType<ModuleRegistry['listar']>[number]): HTMLElement {
    const card = document.createElement('article');
    card.className = 'mod-card';
    card.dataset.moduleId = m.id;

    const h = document.createElement('h4');
    h.textContent = `${m.icone} ${m.nome}`;
    const p = document.createElement('p');
    p.textContent = m.descricao;

    const acts = document.createElement('div');
    acts.className = 'mod-actions';

    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'pill';
    primary.style.background = m.cor;
    primary.textContent = 'Abrir';
    primary.addEventListener('click', () => m.executar(opts.obterContexto()));
    acts.appendChild(primary);

    for (const sec of m.acoesSecundarias ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill sec';
      b.textContent = sec.label;
      b.addEventListener('click', () => sec.executar(opts.obterContexto()));
      acts.appendChild(b);
    }

    card.append(h, p, acts);
    return card;
  }

  function renderWorkspaceAcoes() {
    subtabsBar.hidden = false;
    subtabsBar.replaceChildren();

    for (const g of opts.gruposAcoes) {
      const st = document.createElement('button');
      st.type = 'button';
      st.className = 'subtab';
      st.setAttribute('aria-selected', String(g.id === subAbaAtual));
      st.textContent = `${g.icone} ${g.nome}`;
      st.addEventListener('click', () => {
        subAbaAtual = g.id;
        renderTudo();
      });
      subtabsBar.appendChild(st);
    }

    body.replaceChildren();
    const grupo = opts.gruposAcoes.find((g) => g.id === subAbaAtual) ?? opts.gruposAcoes[0];
    if (!grupo) return;

    const itens = filtrarItensPorFase(grupo.itens, faseAtual);
    let gridAtual: HTMLDivElement | null = null;

    for (const item of itens) {
      if (item.tipo === 'divisor') {
        const div = document.createElement('div');
        div.className = 'divider';
        div.dataset.divisorId = item.id;
        div.textContent = item.rotulo;
        body.appendChild(div);
        gridAtual = null;
      } else {
        if (!gridAtual) {
          gridAtual = document.createElement('div');
          gridAtual.className = 'btn-grid';
          body.appendChild(gridAtual);
        }
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'action-btn';
        btn.dataset.actionId = item.id;
        btn.style.background = item.cor;
        btn.textContent = item.nome;
        btn.addEventListener('click', () => opts.onExecutarAcao(item.id, opts.obterContexto()));
        gridAtual.appendChild(btn);
      }
    }
  }

  function renderWorkspaceLista(bloco: 'modulo' | 'robo') {
    subtabsBar.hidden = true;
    body.replaceChildren();
    const mods = opts.registry.listar(bloco);
    if (mods.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Nenhum item registrado neste bloco ainda.';
      body.appendChild(empty);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'mod-grid';
    for (const m of mods) {
      grid.appendChild(criarCardModulo(m));
    }
    body.appendChild(grid);
  }

  function renderTudo() {
    renderWorkspaces();
    if (termoBusca.trim()) {
      renderBuscaGlobal(termoBusca);
      return;
    }
    if (workspaceAtual === 'acoes') renderWorkspaceAcoes();
    else if (workspaceAtual === 'modulos') renderWorkspaceLista('modulo');
    else renderWorkspaceLista('robo');
  }

  const abrir = () => {
    panel.hidden = false;
    renderTudo();
    search.focus();
  };
  const fechar = () => {
    panel.hidden = true;
  };
  const alternar = () => (panel.hidden ? abrir() : fechar());

  fab.addEventListener('click', alternar);
  btnFechar.addEventListener('click', fechar);
  search.addEventListener('input', () => {
    termoBusca = search.value;
    renderTudo();
  });

  const onKeyDown = (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      abrir();
    } else if (ev.key === 'Escape' && !panel.hidden) {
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
    destruir() {
      window.removeEventListener('keydown', onKeyDown);
      host.remove();
    },
  };
}
