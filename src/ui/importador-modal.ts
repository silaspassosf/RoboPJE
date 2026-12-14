import { AcaoBotaoItem, CategoriaAcao, GrupoAcoes } from '@/core/config/acoes-schema';
import { copiarParaClipboard } from '@/core/gm/sandbox';
import {
  EstrategiaImportacao,
  ModoSelecaoImportacao,
  PacoteExportacaoRoboPje,
  ResultadoParseImportacao,
  ResumoImportacao,
  SecaoDivisorGrupo,
  aplicarImportacaoSeletiva,
  detectarConfigLegadaLocal,
  exportarCatalogoJson,
  extrairSecoesPorGrupo,
  parsearConfigImportacao,
} from '@/core/config/importador';
import {
  MapaVinculosModulos,
  carregarVinculosModulos,
  mesclarVinculosModulos,
} from '@/core/config/vinculos-modulos';
import { normalizarTexto } from '@/core/http/pje-client';
import { resolverAcaoCatalogoFlexivel } from '@/pje-api/pipeline';

const IMPORTADOR_HOST_ID = 'robopje-importador-host';

type ModoUiImportador = 'montar' | ModoSelecaoImportacao;

interface ModalImportadorOptions {
  catalogoAtual: GrupoAcoes[];
  shadowRoot?: ShadowRoot;
  onImportar: (
    novosGrupos: GrupoAcoes[],
    resumo: ResumoImportacao,
    extras?: { vinculosImportados: number },
  ) => void;
  onFechar?: () => void;
}

interface ModalImportadorHandle {
  overlay: HTMLElement;
  shadow: ShadowRoot;
  carregarTextoJson: (jsonStr: string) => ResultadoParseImportacao;
  selecionarModo: (modo: ModoUiImportador) => void;
  obterIdsSelecionados: () => string[];
  gerarPacoteSelecionado: () => PacoteExportacaoRoboPje | null;
  fechar: () => void;
}

interface ModalExportadorOptions {
  catalogoAtual: GrupoAcoes[];
  shadowRoot?: ShadowRoot;
  onExportado?: (resumo: { totalBotoes: number; grupos: CategoriaAcao[]; copiado?: boolean }) => void;
  onFechar?: () => void;
}

interface ModalExportadorHandle {
  overlay: HTMLElement;
  shadow: ShadowRoot;
  obterIdsSelecionados: () => string[];
  gerarPacoteSelecionado: () => PacoteExportacaoRoboPje | null;
  fechar: () => void;
}

const IMPORTADOR_CSS = `
.imp-overlay {
  position: fixed; inset: 0; z-index: 2147483647; background: rgba(15, 23, 42, .58);
  display: flex; align-items: center; justify-content: center; padding: 14px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.imp-dlg {
  width: 960px; max-width: 97vw; max-height: 90vh; background: #ffffff; color: #0f172a;
  border: 1px solid #cbd5e1; border-radius: 14px; box-shadow: 0 24px 60px rgba(15, 23, 42, .42);
  display: flex; flex-direction: column; overflow: hidden;
}
.imp-head {
  background: #0f172a; color: #f8fafc; padding: 11px 14px; display: flex; align-items: center; gap: 8px;
}
.imp-head h3 { margin: 0; font: 700 14px system-ui; flex: 1; }
.imp-body { padding: 12px 14px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 10px; }
.imp-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.imp-btn {
  border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 10px; background: #f8fafc;
  color: #0f172a; font: 600 11.5px system-ui; cursor: pointer;
}
.imp-btn:hover { background: #e2e8f0; }
.imp-btn.prim { background: #15803d; color: #fff; border-color: #15803d; }
.imp-btn.prim:hover { background: #166534; }
.imp-btn.prim:disabled { opacity: .45; cursor: not-allowed; }
.imp-btn.azul { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
.imp-btn.azul:hover { background: #1e40af; }
.imp-btn.azul:disabled { opacity: .45; cursor: not-allowed; }
.imp-btn.sec { background: #334155; color: #fff; border-color: #334155; }
.imp-btn.sm { padding: 3px 8px; font-size: 11px; border-radius: 6px; }
.imp-btn.added { background: #dcfce7; color: #166534; border-color: #16a34a; }
.imp-textarea {
  width: 100%; min-height: 62px; box-sizing: border-box; border: 1px solid #cbd5e1;
  border-radius: 8px; padding: 8px; font: 400 11.5px/1.4 ui-monospace, Consolas, monospace; resize: vertical;
}
.imp-badge {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 999px;
  font: 700 11.5px system-ui; background: #dcfce7; color: #166534;
}
.imp-erro { color: #b91c1c; font: 600 12px system-ui; }
.imp-tabs {
  display: flex; flex-wrap: wrap; gap: 5px; background: #f1f5f9;
  padding: 5px; border-radius: 9px; border: 1px solid #e2e8f0;
}
.imp-tab {
  border: 1px solid transparent; border-radius: 7px; padding: 5px 10px; background: transparent;
  font: 700 11.5px system-ui; color: #475569; cursor: pointer;
}
.imp-tab[aria-selected="true"] { background: #fff; color: #0f172a; border-color: #cbd5e1; }
.imp-filtros {
  display: flex; flex-direction: column; gap: 7px; padding: 8px 10px;
  background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px;
}
.imp-cat-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.imp-cat-chip {
  border: 1px solid #cbd5e1; border-radius: 999px; padding: 3px 9px; background: #fff;
  color: #334155; font: 600 11px system-ui; cursor: pointer;
}
.imp-cat-chip.ativo { background: #0f172a; color: #fff; border-color: #0f172a; }
.imp-split {
  display: grid; grid-template-columns: 1.55fr 1fr; gap: 10px; min-height: 290px; max-height: 46vh;
}
@media (max-width: 720px) {
  .imp-split { grid-template-columns: 1fr; max-height: none; }
}
.imp-col {
  border: 1px solid #e2e8f0; border-radius: 9px; background: #f8fafc;
  display: flex; flex-direction: column; overflow: hidden;
}
.imp-col-hdr {
  padding: 7px 10px; background: #e2e8f0; font: 700 11.5px system-ui; color: #0f172a;
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
}
.imp-col-body {
  padding: 8px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 7px;
}
.imp-list {
  border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px; max-height: 310px;
  overflow-y: auto; display: flex; flex-direction: column; gap: 6px; background: #f8fafc;
}
.imp-card {
  background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px;
  display: flex; flex-direction: column; gap: 6px;
}
.imp-grp-top {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap;
  border-bottom: 1px solid #f1f5f9; padding-bottom: 5px;
}
.imp-sec-hdr {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font: 700 11px system-ui; color: #475569; margin-top: 2px;
}
.imp-item-row {
  display: flex; align-items: center; gap: 7px; padding: 4px 6px; border-radius: 6px;
  background: #f8fafc; border: 1px solid #e2e8f0;
}
.imp-item-row.sel { background: #f0fdf4; border-color: #86efac; }
.imp-item-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.imp-item-nome { font: 600 11.5px system-ui; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.imp-item-meta { font: 400 10.5px system-ui; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.imp-pill-mini {
  font: 700 9.5px system-ui; padding: 1px 6px; border-radius: 999px; background: #e0f2fe; color: #0369a1;
}
.imp-pill-mini.novo { background: #dcfce7; color: #166534; }
.imp-pill-mini.existe { background: #f1f5f9; color: #475569; }
.imp-check {
  display: flex; align-items: center; gap: 7px; font: 600 12px system-ui; cursor: pointer;
}
.imp-meta { font: 400 11px system-ui; color: #64748b; }
.imp-chips { display: flex; flex-wrap: wrap; gap: 5px; padding-left: 10px; }
.imp-chip {
  display: inline-flex; align-items: center; gap: 5px; border: 1px solid #cbd5e1;
  border-radius: 6px; padding: 3px 7px; background: #fff; font: 600 11.5px system-ui; cursor: pointer;
}
.imp-chip.checked { border-color: #15803d; background: #f0fdf4; color: #14532d; }
.imp-search {
  flex: 1; min-width: 200px; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 7px;
  padding: 6px 9px; font-size: 12px; background: #fff;
}
.imp-foot {
  border-top: 1px solid #e2e8f0; padding: 10px 14px; background: #f8fafc;
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between;
}
.imp-select {
  border: 1px solid #cbd5e1; border-radius: 7px; padding: 6px 8px; font: 600 12px system-ui; background: #fff;
}
.imp-empty { font: 11.5px/1.4 system-ui; color: #64748b; padding: 14px 6px; text-align: center; }
`;

const ROTULO_FORMATO: Record<ResultadoParseImportacao['formato'], string> = {
  maispje: 'Backup +PJe (padronizado)',
  pjeactions_legado: 'PJeActions Legado',
  robopje: 'RoboPJE Nativo',
};

function montarHostShadow(shadowRoot?: ShadowRoot): {
  shadow: ShadowRoot;
  hostCriado: HTMLElement | null;
} {
  let hostCriado: HTMLElement | null = null;
  let shadow: ShadowRoot;

  if (shadowRoot) {
    shadow = shadowRoot;
    shadow.querySelector('.imp-overlay')?.remove();
  } else {
    document.getElementById(IMPORTADOR_HOST_ID)?.remove();
    hostCriado = document.createElement('div');
    hostCriado.id = IMPORTADOR_HOST_ID;
    shadow = hostCriado.attachShadow({ mode: 'closed' });
    document.body.appendChild(hostCriado);
  }

  if (!shadow.querySelector('style[data-robopje-importador]')) {
    const st = document.createElement('style');
    st.setAttribute('data-robopje-importador', '1');
    st.textContent = IMPORTADOR_CSS;
    shadow.appendChild(st);
  }

  return { shadow, hostCriado };
}

function extrairResumoItem(it: AcaoBotaoItem): string {
  const partes: string[] = [];
  const p = it.payload ?? {};
  if (typeof p.modelo === 'string' && p.modelo.trim()) partes.push(`modelo: ${p.modelo.trim()}`);
  if (typeof p.tipo === 'string' && p.tipo.trim()) partes.push(p.tipo.trim());
  if (typeof p.descricao === 'string' && p.descricao.trim()) partes.push(p.descricao.trim());
  if (typeof p.destino === 'string' && p.destino.trim()) partes.push(`→ ${p.destino.trim()}`);
  if (it.fase && it.fase !== 'todas') partes.push(it.fase);
  return partes.join(' · ');
}

function textoBuscaItem(it: AcaoBotaoItem, grupoNome: string, secaoRotulo: string): string {
  const p = it.payload ?? {};
  return normalizarTexto(
    [
      it.nome,
      it.id,
      it.categoria,
      it.fase ?? '',
      grupoNome,
      secaoRotulo,
      String(p.modelo ?? ''),
      String(p.tipo ?? ''),
      String(p.descricao ?? ''),
      String(p.observacao ?? ''),
      String(p.destino ?? ''),
    ].join(' '),
  );
}

function filtrarVinculosCompatíveisComGrupos(
  vinculos: MapaVinculosModulos | undefined,
  gruposSelecionados: readonly GrupoAcoes[],
): MapaVinculosModulos | undefined {
  if (!vinculos || Object.keys(vinculos).length === 0) return undefined;
  const out: MapaVinculosModulos = {};
  for (const [slotId, cfg] of Object.entries(vinculos) as Array<
    [keyof MapaVinculosModulos, MapaVinculosModulos[keyof MapaVinculosModulos]]
  >) {
    if (!cfg) continue;
    if (cfg.modo === 'botao') {
      const hit = resolverAcaoCatalogoFlexivel(gruposSelecionados, cfg);
      if (hit) out[slotId] = cfg;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function serializarJsonSeguro(valor: unknown): string {
  // Páginas com Prototype.js (ex.: PJe-Calc) definem Array.prototype.toJSON,
  // o que faz JSON.stringify transformar arrays em strings JSON escapadas.
  const arrayProto = Array.prototype as unknown as { toJSON?: unknown };
  const hadArrayToJson = Object.prototype.hasOwnProperty.call(arrayProto, 'toJSON');
  const prevArrayToJson = arrayProto.toJSON;
  if (hadArrayToJson) {
    delete arrayProto.toJSON;
  }
  try {
    return JSON.stringify(valor, null, 2);
  } finally {
    if (hadArrayToJson) {
      arrayProto.toJSON = prevArrayToJson;
    }
  }
}

function baixarPacoteJson(pacote: PacoteExportacaoRoboPje, prefixo = 'robopje-selecao'): void {
  const blob = new Blob([serializarJsonSeguro(pacote)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefixo}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface ConstrutorSeletivoOptions {
  gruposOrigem: GrupoAcoes[];
  catalogoExistente?: GrupoAcoes[];
  mostrarStatusNovo?: boolean;
  vinculosDisponiveis?: MapaVinculosModulos;
  itensSelecionados: Set<string>;
  onSelecaoMudou: () => void;
}

/**
 * Componente visual de 2 colunas ("Catálogo filtrável" -> "Cesta JSON em construção"):
 * permite buscar por nome/modelo/fase, filtrar por grupo, adicionar grupos inteiros,
 * seções/divisores inteiros ou botões isolados clicando em `+ Adicionar`.
 */
function criarConstrutorSeletivo(opts: ConstrutorSeletivoOptions): {
  root: HTMLElement;
  render: () => void;
  incluirVinculos: () => boolean;
} {
  const root = document.createElement('div');
  root.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  const secoes = extrairSecoesPorGrupo(opts.gruposOrigem);
  const secoesPorGrupo = new Map<CategoriaAcao, SecaoDivisorGrupo[]>();
  for (const s of secoes) {
    const arr = secoesPorGrupo.get(s.grupoId) ?? [];
    arr.push(s);
    secoesPorGrupo.set(s.grupoId, arr);
  }

  const mapaItemPorId = new Map<string, { item: AcaoBotaoItem; grupo: GrupoAcoes }>();
  for (const g of opts.gruposOrigem) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') mapaItemPorId.set(it.id, { item: it, grupo: g });
    }
  }

  const idsJaNoUsuario = new Set<string>();
  const nomesJaNoUsuario = new Set<string>();
  for (const g of opts.catalogoExistente ?? []) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') {
        idsJaNoUsuario.add(it.id);
        nomesJaNoUsuario.add(`${g.id}::${normalizarTexto(it.nome)}`);
      }
    }
  }
  const itemJaExiste = (it: AcaoBotaoItem, grpId: CategoriaAcao): boolean =>
    idsJaNoUsuario.has(it.id) || nomesJaNoUsuario.has(`${grpId}::${normalizarTexto(it.nome)}`);

  let filtroTexto = '';
  let filtroGrupo: CategoriaAcao | 'todos' = 'todos';
  let somenteNovos = false;
  let incluirVinculosState = Boolean(
    opts.vinculosDisponiveis && Object.keys(opts.vinculosDisponiveis).length > 0,
  );

  // Barra de filtros
  const filtrosBox = document.createElement('div');
  filtrosBox.className = 'imp-filtros';

  const rowBusca = document.createElement('div');
  rowBusca.className = 'imp-row';

  const inpBusca = document.createElement('input');
  inpBusca.type = 'search';
  inpBusca.className = 'imp-search';
  inpBusca.dataset.role = 'busca-construtor';
  inpBusca.placeholder = '🔎 Filtrar por nome do botão, modelo (ex.: xp112), fase ou descrição...';

  const btnAddTudo = document.createElement('button');
  btnAddTudo.type = 'button';
  btnAddTudo.className = 'imp-btn sm';
  btnAddTudo.dataset.role = 'adicionar-tudo';
  btnAddTudo.textContent = '+ Adicionar tudo';

  const btnLimpar = document.createElement('button');
  btnLimpar.type = 'button';
  btnLimpar.className = 'imp-btn sm';
  btnLimpar.dataset.role = 'limpar-selecao';
  btnLimpar.textContent = 'Limpar seleção';

  rowBusca.append(inpBusca);

  if (opts.mostrarStatusNovo && (opts.catalogoExistente?.length ?? 0) > 0) {
    const lblNovos = document.createElement('label');
    lblNovos.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font:600 11px system-ui;cursor:pointer;';
    const cbNovos = document.createElement('input');
    cbNovos.type = 'checkbox';
    cbNovos.dataset.role = 'filtro-so-novos';
    cbNovos.addEventListener('change', () => {
      somenteNovos = cbNovos.checked;
      render();
    });
    lblNovos.append(cbNovos, document.createTextNode('Só novos'));
    rowBusca.appendChild(lblNovos);
  }

  rowBusca.append(btnAddTudo, btnLimpar);

  const catChipsEl = document.createElement('div');
  catChipsEl.className = 'imp-cat-chips';

  filtrosBox.append(rowBusca, catChipsEl);

  // Grid de 2 colunas
  const split = document.createElement('div');
  split.className = 'imp-split';

  const colEsq = document.createElement('div');
  colEsq.className = 'imp-col';
  const hdrEsq = document.createElement('div');
  hdrEsq.className = 'imp-col-hdr';
  const titEsq = document.createElement('span');
  titEsq.textContent = '📚 Disponíveis (clique em + Adicionar)';
  const metaEsq = document.createElement('span');
  metaEsq.className = 'imp-meta';
  hdrEsq.append(titEsq, metaEsq);
  const bodyEsq = document.createElement('div');
  bodyEsq.className = 'imp-col-body';
  bodyEsq.dataset.role = 'lista-origem';
  colEsq.append(hdrEsq, bodyEsq);

  const colDir = document.createElement('div');
  colDir.className = 'imp-col';
  const hdrDir = document.createElement('div');
  hdrDir.className = 'imp-col-hdr';
  const titDir = document.createElement('span');
  titDir.dataset.role = 'titulo-cesta';
  titDir.textContent = '📦 Sua seleção (0)';
  hdrDir.appendChild(titDir);
  const bodyDir = document.createElement('div');
  bodyDir.className = 'imp-col-body';
  bodyDir.dataset.role = 'lista-cesta';
  colDir.append(hdrDir, bodyDir);

  if (opts.vinculosDisponiveis && Object.keys(opts.vinculosDisponiveis).length > 0) {
    const vincBar = document.createElement('label');
    vincBar.style.cssText =
      'padding:6px 9px;background:#eff6ff;border-top:1px solid #bfdbfe;display:flex;align-items:center;gap:6px;font:600 11px system-ui;color:#1e3a8a;cursor:pointer;';
    const cbVinc = document.createElement('input');
    cbVinc.type = 'checkbox';
    cbVinc.checked = incluirVinculosState;
    cbVinc.dataset.role = 'incluir-vinculos';
    cbVinc.addEventListener('change', () => {
      incluirVinculosState = cbVinc.checked;
    });
    vincBar.append(
      cbVinc,
      document.createTextNode('🔗 Incluir vínculos de módulos compatíveis (AUD/DOM/Triagem)'),
    );
    colDir.appendChild(vincBar);
  }

  split.append(colEsq, colDir);
  root.append(filtrosBox, split);

  inpBusca.addEventListener('input', () => {
    filtroTexto = inpBusca.value;
    render();
  });

  btnAddTudo.addEventListener('click', () => {
    for (const id of mapaItemPorId.keys()) opts.itensSelecionados.add(id);
    render();
    opts.onSelecaoMudou();
  });

  btnLimpar.addEventListener('click', () => {
    opts.itensSelecionados.clear();
    render();
    opts.onSelecaoMudou();
  });

  function renderChipsGrupo(): void {
    catChipsEl.replaceChildren();
    const totalAcoes = mapaItemPorId.size;
    const defs: Array<{ id: CategoriaAcao | 'todos'; label: string }> = [
      { id: 'todos', label: `Todos (${totalAcoes})` },
      ...opts.gruposOrigem.map((g) => ({
        id: g.id,
        label: `${g.icone} ${g.nome} (${g.itens.filter((i) => i.tipo === 'acao').length})`,
      })),
    ];
    for (const d of defs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `imp-cat-chip${filtroGrupo === d.id ? ' ativo' : ''}`;
      b.dataset.filtroGrupo = d.id;
      b.textContent = d.label;
      b.addEventListener('click', () => {
        filtroGrupo = d.id;
        render();
      });
      catChipsEl.appendChild(b);
    }
  }

  function renderColunaEsquerda(): void {
    bodyEsq.replaceChildren();
    const q = normalizarTexto(filtroTexto);
    let totalVisiveis = 0;

    for (const g of opts.gruposOrigem) {
      if (filtroGrupo !== 'todos' && g.id !== filtroGrupo) continue;
      const secsGrupo = secoesPorGrupo.get(g.id) ?? [];
      const secoesFiltradas: Array<{ sec: SecaoDivisorGrupo; itens: AcaoBotaoItem[] }> = [];

      for (const sec of secsGrupo) {
        const itens = sec.itens.filter((it) => {
          if (somenteNovos && itemJaExiste(it, g.id)) return false;
          if (q && !textoBuscaItem(it, g.nome, sec.rotulo).includes(q)) return false;
          return true;
        });
        if (itens.length > 0) secoesFiltradas.push({ sec, itens });
      }

      if (secoesFiltradas.length === 0) continue;

      const todosAcoesGrupo = g.itens.filter((i): i is AcaoBotaoItem => i.tipo === 'acao');
      const qtdVisGrupo = secoesFiltradas.reduce((acc, s) => acc + s.itens.length, 0);
      totalVisiveis += qtdVisGrupo;

      const todosNoGrupoSelecionados =
        todosAcoesGrupo.length > 0 && todosAcoesGrupo.every((i) => opts.itensSelecionados.has(i.id));

      const card = document.createElement('div');
      card.className = 'imp-card';
      card.dataset.grupoCard = g.id;

      const top = document.createElement('div');
      top.className = 'imp-grp-top';

      const tit = document.createElement('strong');
      tit.style.fontSize = '12px';
      tit.textContent = `${g.icone} ${g.nome} (${qtdVisGrupo})`;

      const btnGrupo = document.createElement('button');
      btnGrupo.type = 'button';
      btnGrupo.className = `imp-btn sm${todosNoGrupoSelecionados ? ' added' : ''}`;
      btnGrupo.dataset.addGrupo = g.id;
      btnGrupo.textContent = todosNoGrupoSelecionados
        ? `✓ Grupo ${g.nome} adicionado`
        : `+ Adicionar grupo inteiro (${todosAcoesGrupo.length})`;
      btnGrupo.addEventListener('click', () => {
        if (todosNoGrupoSelecionados) {
          todosAcoesGrupo.forEach((i) => opts.itensSelecionados.delete(i.id));
        } else {
          todosAcoesGrupo.forEach((i) => opts.itensSelecionados.add(i.id));
        }
        render();
        opts.onSelecaoMudou();
      });

      top.append(tit, btnGrupo);
      card.appendChild(top);

      for (const { sec, itens } of secoesFiltradas) {
        if (secsGrupo.length > 1 || sec.divisor) {
          const secRow = document.createElement('div');
          secRow.className = 'imp-sec-hdr';
          const lblSec = document.createElement('span');
          lblSec.textContent = `── ${sec.rotulo} (${itens.length})`;
          const todosSecSel = itens.every((i) => opts.itensSelecionados.has(i.id));
          const btnSec = document.createElement('button');
          btnSec.type = 'button';
          btnSec.className = `imp-btn sm${todosSecSel ? ' added' : ''}`;
          btnSec.dataset.addSecao = sec.secaoId;
          btnSec.textContent = todosSecSel ? '✓ Seção adicionada' : `+ Seção (${itens.length})`;
          btnSec.addEventListener('click', () => {
            if (todosSecSel) itens.forEach((i) => opts.itensSelecionados.delete(i.id));
            else itens.forEach((i) => opts.itensSelecionados.add(i.id));
            render();
            opts.onSelecaoMudou();
          });
          secRow.append(lblSec, btnSec);
          card.appendChild(secRow);
        }

        for (const it of itens) {
          const selecionado = opts.itensSelecionados.has(it.id);
          const row = document.createElement('div');
          row.className = `imp-item-row${selecionado ? ' sel' : ''}`;

          const info = document.createElement('div');
          info.className = 'imp-item-info';

          const nmLine = document.createElement('div');
          nmLine.style.cssText = 'display:flex;align-items:center;gap:5px;';
          const nm = document.createElement('span');
          nm.className = 'imp-item-nome';
          nm.textContent = it.nome;
          nmLine.appendChild(nm);

          if (opts.mostrarStatusNovo && (opts.catalogoExistente?.length ?? 0) > 0) {
            const pill = document.createElement('span');
            const ex = itemJaExiste(it, g.id);
            pill.className = `imp-pill-mini ${ex ? 'existe' : 'novo'}`;
            pill.textContent = ex ? 'Já existe' : 'Novo';
            nmLine.appendChild(pill);
          }

          const meta = document.createElement('span');
          meta.className = 'imp-item-meta';
          meta.textContent = extrairResumoItem(it) || it.categoria;
          info.append(nmLine, meta);

          const btnAdd = document.createElement('button');
          btnAdd.type = 'button';
          btnAdd.className = `imp-btn sm${selecionado ? ' added' : ''}`;
          btnAdd.dataset.addItem = it.id;
          btnAdd.textContent = selecionado ? '✓ Adicionado' : '+ Adicionar';
          btnAdd.addEventListener('click', () => {
            if (selecionado) opts.itensSelecionados.delete(it.id);
            else opts.itensSelecionados.add(it.id);
            render();
            opts.onSelecaoMudou();
          });

          row.append(info, btnAdd);
          card.appendChild(row);
        }
      }

      bodyEsq.appendChild(card);
    }

    metaEsq.textContent = `${totalVisiveis} exibido(s)`;
    if (totalVisiveis === 0) {
      const vz = document.createElement('div');
      vz.className = 'imp-empty';
      vz.textContent = 'Nenhum botão encontrado com os filtros atuais.';
      bodyEsq.appendChild(vz);
    }
  }

  function renderColunaDireita(): void {
    bodyDir.replaceChildren();
    const totalSel = opts.itensSelecionados.size;
    titDir.textContent = `📦 Sua seleção (${totalSel} botão(ões))`;

    if (totalSel === 0) {
      const vz = document.createElement('div');
      vz.className = 'imp-empty';
      vz.textContent =
        'Nenhum item adicionado ainda. Use "+ Adicionar grupo inteiro" ou "+ Adicionar" à esquerda para ir montando sua seleção.';
      bodyDir.appendChild(vz);
      return;
    }

    for (const g of opts.gruposOrigem) {
      const itensSelGrupo = g.itens.filter(
        (it): it is AcaoBotaoItem => it.tipo === 'acao' && opts.itensSelecionados.has(it.id),
      );
      if (itensSelGrupo.length === 0) continue;

      const card = document.createElement('div');
      card.className = 'imp-card';

      const top = document.createElement('div');
      top.className = 'imp-grp-top';
      const tit = document.createElement('strong');
      tit.style.fontSize = '11.5px';
      tit.textContent = `${g.icone} ${g.nome} (${itensSelGrupo.length})`;
      const btnRemGrp = document.createElement('button');
      btnRemGrp.type = 'button';
      btnRemGrp.className = 'imp-btn sm';
      btnRemGrp.textContent = '✕ Grupo';
      btnRemGrp.addEventListener('click', () => {
        itensSelGrupo.forEach((i) => opts.itensSelecionados.delete(i.id));
        render();
        opts.onSelecaoMudou();
      });
      top.append(tit, btnRemGrp);
      card.appendChild(top);

      for (const it of itensSelGrupo) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;font:500 11.5px system-ui;';
        const sp = document.createElement('span');
        sp.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
        sp.textContent = it.nome;
        const btnRem = document.createElement('button');
        btnRem.type = 'button';
        btnRem.className = 'imp-btn sm';
        btnRem.dataset.removeItem = it.id;
        btnRem.textContent = '✕';
        btnRem.addEventListener('click', () => {
          opts.itensSelecionados.delete(it.id);
          render();
          opts.onSelecaoMudou();
        });
        row.append(sp, btnRem);
        card.appendChild(row);
      }

      bodyDir.appendChild(card);
    }
  }

  function render(): void {
    renderChipsGrupo();
    renderColunaEsquerda();
    renderColunaDireita();
  }

  render();
  return {
    root,
    render,
    incluirVinculos: () => incluirVinculosState,
  };
}

/**
 * Abre o dialog interativo de **Importação Seletiva**:
 * o usuário carrega/cola um JSON e vai clicando em "+ Adicionar grupo inteiro",
 * "+ Seção" ou "+ Adicionar" em botões isolados para montar exatamente o que deseja importar
 * (ou baixar como um JSON reduzido).
 */
export function abrirModalImportador(opts: ModalImportadorOptions): ModalImportadorHandle {
  const { shadow, hostCriado } = montarHostShadow(opts.shadowRoot);

  const overlay = document.createElement('div');
  overlay.className = 'imp-overlay';

  const dlg = document.createElement('div');
  dlg.className = 'imp-dlg';

  const head = document.createElement('div');
  head.className = 'imp-head';
  const titulo = document.createElement('h3');
  titulo.textContent = '📥 Importar Botões — Seleção Personalizada (+PJe / PJeActions / RoboPJE)';
  const btnFecharHead = document.createElement('button');
  btnFecharHead.type = 'button';
  btnFecharHead.className = 'imp-btn sec';
  btnFecharHead.textContent = '✕';
  head.append(titulo, btnFecharHead);

  const body = document.createElement('div');
  body.className = 'imp-body';

  const rowFontes = document.createElement('div');
  rowFontes.className = 'imp-row';

  const inpFile = document.createElement('input');
  inpFile.type = 'file';
  inpFile.accept = '.json,application/json';
  inpFile.style.display = 'none';

  const btnArquivo = document.createElement('button');
  btnArquivo.type = 'button';
  btnArquivo.className = 'imp-btn';
  btnArquivo.textContent = '📂 Carregar .json';
  btnArquivo.addEventListener('click', () => inpFile.click());

  const btnDetectarLegado = document.createElement('button');
  btnDetectarLegado.type = 'button';
  btnDetectarLegado.className = 'imp-btn';
  btnDetectarLegado.textContent = '⚡ Ler PJeActions salvo';

  const btnAnalisarTexto = document.createElement('button');
  btnAnalisarTexto.type = 'button';
  btnAnalisarTexto.className = 'imp-btn';
  btnAnalisarTexto.textContent = '🔎 Analisar JSON colado';

  rowFontes.append(inpFile, btnArquivo, btnDetectarLegado, btnAnalisarTexto);

  const txtJson = document.createElement('textarea');
  txtJson.className = 'imp-textarea';
  txtJson.placeholder = 'Cole aqui o JSON exportado do +PJe, do PJeActions antigo ou do RoboPJE...';

  const statusBox = document.createElement('div');
  statusBox.className = 'imp-row';

  const tabsModos = document.createElement('div');
  tabsModos.className = 'imp-tabs';
  tabsModos.hidden = true;

  const buscaInd = document.createElement('input');
  buscaInd.type = 'search';
  buscaInd.className = 'imp-search';
  buscaInd.placeholder = 'Filtrar botões por nome...';
  buscaInd.hidden = true;

  const areaSelecao = document.createElement('div');
  areaSelecao.hidden = true;

  body.append(rowFontes, txtJson, statusBox, tabsModos, buscaInd, areaSelecao);

  const foot = document.createElement('div');
  foot.className = 'imp-foot';

  const selEstrategia = document.createElement('select');
  selEstrategia.className = 'imp-select';
  selEstrategia.dataset.role = 'estrategia';
  for (const op of [
    { value: 'mesclar_manter', label: 'Mesclar (manter existentes)' },
    { value: 'mesclar_sobrescrever', label: 'Mesclar (sobrescrever duplicados)' },
    { value: 'substituir_grupos', label: 'Substituir grupos selecionados' },
    { value: 'substituir_tudo', label: 'Substituir TODO o catálogo pelas ações importadas' },
  ] as const) {
    const o = document.createElement('option');
    o.value = op.value;
    o.textContent = op.label;
    selEstrategia.appendChild(o);
  }

  const acoesFoot = document.createElement('div');
  acoesFoot.className = 'imp-row';

  const btnBaixarSelecao = document.createElement('button');
  btnBaixarSelecao.type = 'button';
  btnBaixarSelecao.className = 'imp-btn azul';
  btnBaixarSelecao.dataset.role = 'baixar-selecao-json';
  btnBaixarSelecao.disabled = true;
  btnBaixarSelecao.textContent = '💾 Baixar JSON da seleção';

  const btnConfirmar = document.createElement('button');
  btnConfirmar.type = 'button';
  btnConfirmar.className = 'imp-btn prim';
  btnConfirmar.dataset.role = 'confirmar-importacao';
  btnConfirmar.disabled = true;
  btnConfirmar.textContent = 'Selecione os itens para importar';

  acoesFoot.append(btnBaixarSelecao, btnConfirmar);
  foot.append(selEstrategia, acoesFoot);
  dlg.append(head, body, foot);
  overlay.appendChild(dlg);
  shadow.appendChild(overlay);

  let parsedAtual: ResultadoParseImportacao | null = null;
  let secoesAtuais: SecaoDivisorGrupo[] = [];
  let modoAtual: ModoUiImportador = 'montar';
  let filtroTextoLegado = '';
  let construtorAtivo: ReturnType<typeof criarConstrutorSeletivo> | null = null;

  const gruposMarcados = new Set<CategoriaAcao>();
  const secoesMarcadas = new Set<string>();
  const itensMarcados = new Set<string>();

  const fechar = () => {
    overlay.remove();
    hostCriado?.remove();
    opts.onFechar?.();
  };

  btnFecharHead.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  function obterSelecaoEfetiva(): {
    modo: ModoSelecaoImportacao;
    gruposIds: CategoriaAcao[];
    secoesIds: string[];
    itensIds: string[];
    incluirDivisorPaiNoIndividual: boolean;
  } {
    const modoEfetivo: ModoSelecaoImportacao = modoAtual === 'montar' ? 'individual' : modoAtual;
    return {
      modo: modoEfetivo,
      gruposIds: [...gruposMarcados],
      secoesIds: [...secoesMarcadas],
      itensIds: [...itensMarcados],
      incluirDivisorPaiNoIndividual: true,
    };
  }

  function contarSelecionados(): number {
    if (!parsedAtual) return 0;
    if (modoAtual === 'por_grupo') {
      let qtd = 0;
      for (const g of parsedAtual.grupos) {
        if (gruposMarcados.has(g.id)) qtd += g.itens.filter((i) => i.tipo === 'acao').length;
      }
      return qtd;
    }
    if (modoAtual === 'por_divisor') {
      let qtd = 0;
      for (const s of secoesAtuais) {
        if (secoesMarcadas.has(s.secaoId)) qtd += s.itens.length;
      }
      return qtd;
    }
    return itensMarcados.size;
  }

  function atualizarBotoesRodape(): void {
    const qtd = contarSelecionados();
    btnConfirmar.disabled = qtd === 0;
    btnBaixarSelecao.disabled = qtd === 0;
    btnConfirmar.textContent = qtd > 0 ? `📥 Importar (${qtd} item(ns))` : 'Selecione ao menos 1 item';
    btnBaixarSelecao.textContent = qtd > 0 ? `💾 Baixar JSON (${qtd})` : '💾 Baixar JSON da seleção';
  }

  function gerarPacoteSelecionado(): PacoteExportacaoRoboPje | null {
    if (!parsedAtual || contarSelecionados() === 0) return null;
    const pacoteBase = exportarCatalogoJson(parsedAtual.grupos, obterSelecaoEfetiva());
    const vinculos = construtorAtivo?.incluirVinculos()
      ? filtrarVinculosCompatíveisComGrupos(parsedAtual.vinculosModulos, pacoteBase.grupos)
      : undefined;
    return exportarCatalogoJson(parsedAtual.grupos, obterSelecaoEfetiva(), vinculos);
  }

  function renderTabsModos(): void {
    tabsModos.replaceChildren();
    const defs: Array<{ id: ModoUiImportador; label: string }> = [
      { id: 'montar', label: '🧩 Montar Seleção (Grupo + Botões)' },
      { id: 'por_grupo', label: '📁 Por Grupo' },
      { id: 'por_divisor', label: '➖ Por Divisor' },
      { id: 'individual', label: '☑️ Individual' },
    ];
    for (const d of defs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'imp-tab';
      b.dataset.modo = d.id;
      b.setAttribute('aria-selected', String(modoAtual === d.id));
      b.textContent = d.label;
      b.addEventListener('click', () => {
        modoAtual = d.id;
        renderSelecao();
      });
      tabsModos.appendChild(b);
    }
  }

  function renderSelecao(): void {
    if (!parsedAtual) return;
    tabsModos.hidden = false;
    areaSelecao.hidden = false;
    buscaInd.hidden = modoAtual !== 'individual';

    renderTabsModos();
    areaSelecao.replaceChildren();

    if (modoAtual === 'montar') {
      construtorAtivo = criarConstrutorSeletivo({
        gruposOrigem: parsedAtual.grupos,
        catalogoExistente: opts.catalogoAtual,
        mostrarStatusNovo: true,
        vinculosDisponiveis: parsedAtual.vinculosModulos,
        itensSelecionados: itensMarcados,
        onSelecaoMudou: atualizarBotoesRodape,
      });
      areaSelecao.appendChild(construtorAtivo.root);
      atualizarBotoesRodape();
      return;
    }

    construtorAtivo = null;
    const listaBox = document.createElement('div');
    listaBox.className = 'imp-list';

    if (modoAtual === 'por_grupo') {
      for (const g of parsedAtual.grupos) {
        const card = document.createElement('div');
        card.className = 'imp-card';
        const lbl = document.createElement('label');
        lbl.className = 'imp-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.dataset.grupoCheck = g.id;
        cb.checked = gruposMarcados.has(g.id);
        cb.addEventListener('change', () => {
          if (cb.checked) gruposMarcados.add(g.id);
          else gruposMarcados.delete(g.id);
          atualizarBotoesRodape();
        });
        const qtdAcoes = g.itens.filter((i) => i.tipo === 'acao').length;
        const qtdDivs = g.itens.filter((i) => i.tipo === 'divisor').length;
        const txt = document.createElement('span');
        txt.textContent = `${g.icone} ${g.nome}`;
        const meta = document.createElement('span');
        meta.className = 'imp-meta';
        meta.textContent = `(${qtdAcoes} ações${qtdDivs > 0 ? `, ${qtdDivs} divisores` : ''})`;
        lbl.append(cb, txt, meta);
        card.appendChild(lbl);
        listaBox.appendChild(card);
      }
    } else if (modoAtual === 'por_divisor') {
      for (const sec of secoesAtuais) {
        const card = document.createElement('div');
        card.className = 'imp-card';
        const lbl = document.createElement('label');
        lbl.className = 'imp-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.dataset.secaoCheck = sec.secaoId;
        cb.checked = secoesMarcadas.has(sec.secaoId);
        cb.addEventListener('change', () => {
          if (cb.checked) secoesMarcadas.add(sec.secaoId);
          else secoesMarcadas.delete(sec.secaoId);
          atualizarBotoesRodape();
        });
        const txt = document.createElement('span');
        txt.textContent = `[${sec.grupoNome}] ${sec.rotulo}`;
        const meta = document.createElement('span');
        meta.className = 'imp-meta';
        meta.textContent = `(${sec.itens.length} botão(ões))`;
        lbl.append(cb, txt, meta);
        card.appendChild(lbl);
        listaBox.appendChild(card);
      }
    } else {
      const q = normalizarTexto(filtroTextoLegado);
      for (const sec of secoesAtuais) {
        const itensVisiveis = sec.itens.filter(
          (it) => !q || textoBuscaItem(it, sec.grupoNome, sec.rotulo).includes(q),
        );
        if (itensVisiveis.length === 0) continue;

        const card = document.createElement('div');
        card.className = 'imp-card';

        const top = document.createElement('div');
        top.className = 'imp-row';
        const tit = document.createElement('strong');
        tit.style.fontSize = '12px';
        tit.textContent = `${sec.grupoNome} › ${sec.rotulo}`;
        const btnAll = document.createElement('button');
        btnAll.type = 'button';
        btnAll.className = 'imp-btn sm';
        btnAll.textContent = 'Todos';
        btnAll.addEventListener('click', () => {
          itensVisiveis.forEach((i) => itensMarcados.add(i.id));
          renderSelecao();
        });
        const btnNone = document.createElement('button');
        btnNone.type = 'button';
        btnNone.className = 'imp-btn sm';
        btnNone.textContent = 'Nenhum';
        btnNone.addEventListener('click', () => {
          itensVisiveis.forEach((i) => itensMarcados.delete(i.id));
          renderSelecao();
        });
        top.append(tit, btnAll, btnNone);

        const chips = document.createElement('div');
        chips.className = 'imp-chips';
        for (const it of itensVisiveis) {
          const chip = document.createElement('label');
          const marcado = itensMarcados.has(it.id);
          chip.className = `imp-chip${marcado ? ' checked' : ''}`;
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.dataset.itemCheck = it.id;
          cb.checked = marcado;
          cb.addEventListener('change', () => {
            if (cb.checked) itensMarcados.add(it.id);
            else itensMarcados.delete(it.id);
            chip.className = `imp-chip${cb.checked ? ' checked' : ''}`;
            atualizarBotoesRodape();
          });
          const sp = document.createElement('span');
          sp.textContent = it.nome;
          chip.append(cb, sp);
          chips.appendChild(chip);
        }

        card.append(top, chips);
        listaBox.appendChild(card);
      }
    }

    areaSelecao.appendChild(listaBox);
    atualizarBotoesRodape();
  }

  function aplicarParse(res: ResultadoParseImportacao): ResultadoParseImportacao {
    parsedAtual = res;
    secoesAtuais = extrairSecoesPorGrupo(res.grupos);
    gruposMarcados.clear();
    secoesMarcadas.clear();
    itensMarcados.clear();

    // Em `montar`, inicia vazio para o usuário escolher conscientemente grupos ou botões isolados.
    // Nos modos de abas legados (`por_grupo`/`por_divisor`), mantém o pré-preenchimento esperado.
    for (const g of res.grupos) gruposMarcados.add(g.id);
    for (const s of secoesAtuais) secoesMarcadas.add(s.secaoId);

    statusBox.replaceChildren();
    const badge = document.createElement('span');
    badge.className = 'imp-badge';
    badge.dataset.formato = res.formato;
    badge.textContent = `✓ ${ROTULO_FORMATO[res.formato]} · ${res.grupos.length} grupo(s), ${res.totalAcoes} ação(ões), ${res.totalDivisores} divisor(es)`;

    const btnSubstituirTudoRapido = document.createElement('button');
    btnSubstituirTudoRapido.type = 'button';
    btnSubstituirTudoRapido.className = 'imp-btn sm azul';
    btnSubstituirTudoRapido.dataset.role = 'substituir-tudo-rapido';
    btnSubstituirTudoRapido.title =
      'Seleciona todas as ações detectadas neste JSON e prepara para substituir TODO o catálogo atual';
    btnSubstituirTudoRapido.textContent = '⚡ Selecionar tudo e Substituir catálogo';
    btnSubstituirTudoRapido.addEventListener('click', () => {
      for (const g of res.grupos) {
        gruposMarcados.add(g.id);
        for (const it of g.itens) {
          if (it.tipo === 'acao') itensMarcados.add(it.id);
        }
      }
      for (const s of secoesAtuais) secoesMarcadas.add(s.secaoId);
      selEstrategia.value = 'substituir_tudo';
      renderSelecao();
    });

    statusBox.append(badge, btnSubstituirTudoRapido);

    renderSelecao();
    return res;
  }

  function carregarTextoJson(jsonStr: string): ResultadoParseImportacao {
    txtJson.value = jsonStr;
    try {
      return aplicarParse(parsearConfigImportacao(jsonStr));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      statusBox.replaceChildren();
      const erroEl = document.createElement('span');
      erroEl.className = 'imp-erro';
      erroEl.textContent = `❌ ${msg}`;
      statusBox.appendChild(erroEl);
      throw err;
    }
  }

  let autoParseTimer: ReturnType<typeof setTimeout> | null = null;
  const tentarAutoAnalisarTexto = (silencioso: boolean): void => {
    const bruto = txtJson.value.trim();
    if (!bruto) return;
    if (silencioso && !((bruto.startsWith('{') && bruto.endsWith('}')) || (bruto.startsWith('[') && bruto.endsWith(']')))) {
      return;
    }
    try {
      carregarTextoJson(bruto);
    } catch {
      // Erro já exibido no statusBox
    }
  };

  txtJson.addEventListener('paste', () => {
    if (autoParseTimer) clearTimeout(autoParseTimer);
    autoParseTimer = setTimeout(() => tentarAutoAnalisarTexto(false), 15);
  });

  txtJson.addEventListener('input', () => {
    if (autoParseTimer) clearTimeout(autoParseTimer);
    autoParseTimer = setTimeout(() => tentarAutoAnalisarTexto(true), 220);
  });

  btnAnalisarTexto.addEventListener('click', () => {
    try {
      carregarTextoJson(txtJson.value);
    } catch {
      // Erro exibido
    }
  });

  btnDetectarLegado.addEventListener('click', () => {
    const leg = detectarConfigLegadaLocal();
    if (!leg) {
      statusBox.replaceChildren();
      const erroEl = document.createElement('span');
      erroEl.className = 'imp-erro';
      erroEl.textContent = 'Nenhuma configuração salva do PJeActions antigo encontrada neste domínio.';
      statusBox.appendChild(erroEl);
      return;
    }
    aplicarParse(leg);
  });

  inpFile.addEventListener('change', async () => {
    const arq = inpFile.files?.[0];
    if (!arq) return;
    const texto = await arq.text();
    try {
      carregarTextoJson(texto);
    } catch {
      // Erro exibido
    }
  });

  buscaInd.addEventListener('input', () => {
    filtroTextoLegado = buscaInd.value;
    renderSelecao();
  });

  btnBaixarSelecao.addEventListener('click', () => {
    const pacote = gerarPacoteSelecionado();
    if (!pacote) return;
    baixarPacoteJson(pacote, 'robopje-selecao');
  });

  btnConfirmar.addEventListener('click', () => {
    if (!parsedAtual) return;
    const estrategia = selEstrategia.value as EstrategiaImportacao;
    const { grupos, resumo } = aplicarImportacaoSeletiva(
      opts.catalogoAtual,
      parsedAtual.grupos,
      obterSelecaoEfetiva(),
      estrategia,
    );
    let vinculosImportados = 0;
    if (parsedAtual.vinculosModulos && (construtorAtivo?.incluirVinculos() ?? true)) {
      const m = mesclarVinculosModulos(
        parsedAtual.vinculosModulos,
        grupos,
        estrategia === 'mesclar_sobrescrever' || estrategia === 'substituir_tudo',
      );
      vinculosImportados = m.atualizados;
    }
    opts.onImportar(grupos, resumo, { vinculosImportados });
    fechar();
  });

  return {
    overlay,
    shadow,
    carregarTextoJson,
    selecionarModo(modo: ModoUiImportador) {
      modoAtual = modo;
      renderSelecao();
    },
    obterIdsSelecionados: () => [...itensMarcados],
    gerarPacoteSelecionado,
    fechar,
  };
}

/**
 * Abre o dialog interativo de **Exportação Seletiva**:
 * o usuário filtra seu catálogo e vai clicando em "+ Adicionar grupo inteiro" (ex.: Petição, Despacho),
 * "+ Seção" ou "+ Adicionar" em botões isolados para ir formando exatamente o JSON que deseja compartilhar.
 */
export function abrirModalExportador(opts: ModalExportadorOptions): ModalExportadorHandle {
  const { shadow, hostCriado } = montarHostShadow(opts.shadowRoot);

  const overlay = document.createElement('div');
  overlay.className = 'imp-overlay';

  const dlg = document.createElement('div');
  dlg.className = 'imp-dlg';

  const head = document.createElement('div');
  head.className = 'imp-head';
  const titulo = document.createElement('h3');
  titulo.textContent = '📤 Exportar JSON — Escolha Grupos ou Botões Específicos';
  const btnFecharHead = document.createElement('button');
  btnFecharHead.type = 'button';
  btnFecharHead.className = 'imp-btn sec';
  btnFecharHead.textContent = '✕';
  head.append(titulo, btnFecharHead);

  const body = document.createElement('div');
  body.className = 'imp-body';

  const dica = document.createElement('div');
  dica.style.cssText = 'font:12px system-ui;color:#475569;';
  dica.textContent =
    'Monte seu pacote JSON sob medida: adicione um grupo inteiro (ex.: Petição ou Despacho) ou botões isolados específicos e exporte somente a sua seleção.';

  const itensSelecionados = new Set<string>();
  const vinculosAtuais = carregarVinculosModulos();

  const foot = document.createElement('div');
  foot.className = 'imp-foot';

  const statusFoot = document.createElement('span');
  statusFoot.className = 'imp-meta';
  statusFoot.textContent = 'Nenhum botão selecionado.';

  const acoesFoot = document.createElement('div');
  acoesFoot.className = 'imp-row';

  const btnCopiar = document.createElement('button');
  btnCopiar.type = 'button';
  btnCopiar.className = 'imp-btn';
  btnCopiar.dataset.role = 'copiar-exportacao';
  btnCopiar.disabled = true;
  btnCopiar.textContent = '📋 Copiar JSON';

  const btnBaixar = document.createElement('button');
  btnBaixar.type = 'button';
  btnBaixar.className = 'imp-btn prim';
  btnBaixar.dataset.role = 'baixar-exportacao';
  btnBaixar.disabled = true;
  btnBaixar.textContent = '📤 Baixar JSON';

  acoesFoot.append(btnCopiar, btnBaixar);
  foot.append(statusFoot, acoesFoot);

  const atualizarRodape = () => {
    const n = itensSelecionados.size;
    btnCopiar.disabled = n === 0;
    btnBaixar.disabled = n === 0;
    btnBaixar.textContent = n > 0 ? `📤 Baixar JSON (${n} botão(ões))` : 'Selecione ao menos 1 botão';
    statusFoot.textContent =
      n > 0 ? `${n} botão(ões) prontos no pacote JSON.` : 'Clique em "+ Adicionar" para montar seu JSON.';
  };

  const construtor = criarConstrutorSeletivo({
    gruposOrigem: opts.catalogoAtual,
    vinculosDisponiveis: vinculosAtuais,
    itensSelecionados,
    onSelecaoMudou: atualizarRodape,
  });

  body.append(dica, construtor.root);
  dlg.append(head, body, foot);
  overlay.appendChild(dlg);
  shadow.appendChild(overlay);

  const fechar = () => {
    overlay.remove();
    hostCriado?.remove();
    opts.onFechar?.();
  };

  btnFecharHead.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  function gerarPacoteSelecionado(): PacoteExportacaoRoboPje | null {
    if (itensSelecionados.size === 0) return null;
    const selecao = {
      modo: 'individual' as const,
      itensIds: [...itensSelecionados],
      incluirDivisorPaiNoIndividual: true,
    };
    const base = exportarCatalogoJson(opts.catalogoAtual, selecao);
    const vinculos = construtor.incluirVinculos()
      ? filtrarVinculosCompatíveisComGrupos(vinculosAtuais, base.grupos)
      : undefined;
    return exportarCatalogoJson(opts.catalogoAtual, selecao, vinculos);
  }

  btnCopiar.addEventListener('click', async () => {
    const pacote = gerarPacoteSelecionado();
    if (!pacote) return;
    await copiarParaClipboard(JSON.stringify(pacote, null, 2));
    opts.onExportado?.({
      totalBotoes: itensSelecionados.size,
      grupos: pacote.grupos.map((g) => g.id),
      copiado: true,
    });
  });

  btnBaixar.addEventListener('click', () => {
    const pacote = gerarPacoteSelecionado();
    if (!pacote) return;
    baixarPacoteJson(pacote, 'robopje-catalogo');
    opts.onExportado?.({
      totalBotoes: itensSelecionados.size,
      grupos: pacote.grupos.map((g) => g.id),
      copiado: false,
    });
    fechar();
  });

  atualizarRodape();

  return {
    overlay,
    shadow,
    obterIdsSelecionados: () => [...itensSelecionados],
    gerarPacoteSelecionado,
    fechar,
  };
}
