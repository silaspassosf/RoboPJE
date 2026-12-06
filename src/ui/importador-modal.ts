import { CategoriaAcao, GrupoAcoes } from '@/core/config/acoes-schema';
import {
  EstrategiaImportacao,
  ModoSelecaoImportacao,
  ResultadoParseImportacao,
  ResumoImportacao,
  SecaoDivisorGrupo,
  aplicarImportacaoSeletiva,
  detectarConfigLegadaLocal,
  exportarCatalogoJson,
  extrairSecoesPorGrupo,
  parsearConfigImportacao,
} from '@/core/config/importador';
import { normalizarTexto } from '@/core/http/pje-client';

export const IMPORTADOR_HOST_ID = 'robopje-importador-host';

export interface ModalImportadorOptions {
  catalogoAtual: GrupoAcoes[];
  shadowRoot?: ShadowRoot;
  onImportar: (novosGrupos: GrupoAcoes[], resumo: ResumoImportacao) => void;
  onFechar?: () => void;
}

export interface ModalImportadorHandle {
  overlay: HTMLElement;
  shadow: ShadowRoot;
  carregarTextoJson: (jsonStr: string) => ResultadoParseImportacao;
  selecionarModo: (modo: ModoSelecaoImportacao) => void;
  fechar: () => void;
}

const IMPORTADOR_CSS = `
.imp-overlay {
  position: fixed; inset: 0; z-index: 2147483647; background: rgba(15, 23, 42, .56);
  display: flex; align-items: center; justify-content: center; padding: 16px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
.imp-dlg {
  width: 680px; max-width: 96vw; max-height: 86vh; background: #ffffff; color: #0f172a;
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
  border: 1px solid #cbd5e1; border-radius: 7px; padding: 6px 10px; background: #f8fafc;
  color: #0f172a; font: 600 12px system-ui; cursor: pointer;
}
.imp-btn:hover { background: #e2e8f0; }
.imp-btn.prim { background: #15803d; color: #fff; border-color: #15803d; }
.imp-btn.prim:disabled { opacity: .45; cursor: not-allowed; }
.imp-btn.sec { background: #334155; color: #fff; border-color: #334155; }
.imp-textarea {
  width: 100%; min-height: 74px; box-sizing: border-box; border: 1px solid #cbd5e1;
  border-radius: 8px; padding: 8px; font: 400 11.5px/1.4 ui-monospace, Consolas, monospace; resize: vertical;
}
.imp-badge {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 999px;
  font: 700 11.5px system-ui; background: #dcfce7; color: #166534;
}
.imp-erro { color: #b91c1c; font: 600 12px system-ui; }
.imp-tabs {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: #f1f5f9;
  padding: 5px; border-radius: 9px; border: 1px solid #e2e8f0;
}
.imp-tab {
  border: 1px solid transparent; border-radius: 7px; padding: 6px 8px; background: transparent;
  font: 700 12px system-ui; color: #475569; cursor: pointer;
}
.imp-tab[aria-selected="true"] { background: #fff; color: #0f172a; border-color: #cbd5e1; }
.imp-list {
  border: 1px solid #e2e8f0; border-radius: 9px; padding: 8px; max-height: 300px;
  overflow-y: auto; display: flex; flex-direction: column; gap: 6px; background: #f8fafc;
}
.imp-card {
  background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px;
  display: flex; flex-direction: column; gap: 5px;
}
.imp-check {
  display: flex; align-items: center; gap: 7px; font: 600 12px system-ui; cursor: pointer;
}
.imp-meta { font: 400 11px system-ui; color: #64748b; }
.imp-chips { display: flex; flex-wrap: wrap; gap: 5px; padding-left: 20px; }
.imp-chip {
  display: inline-flex; align-items: center; gap: 5px; border: 1px solid #cbd5e1;
  border-radius: 6px; padding: 3px 7px; background: #fff; font: 600 11.5px system-ui; cursor: pointer;
}
.imp-chip.checked { border-color: #15803d; background: #f0fdf4; color: #14532d; }
.imp-search {
  width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 7px;
  padding: 6px 9px; font-size: 12px;
}
.imp-foot {
  border-top: 1px solid #e2e8f0; padding: 10px 14px; background: #f8fafc;
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between;
}
.imp-select {
  border: 1px solid #cbd5e1; border-radius: 7px; padding: 6px 8px; font: 600 12px system-ui; background: #fff;
}
`;

const ROTULO_FORMATO: Record<ResultadoParseImportacao['formato'], string> = {
  maispje: 'Backup +PJe (padronizado)',
  pjeactions_legado: 'PJeActions Legado',
  robopje: 'RoboPJE Nativo',
};

export function abrirModalImportador(opts: ModalImportadorOptions): ModalImportadorHandle {
  let hostCriado: HTMLElement | null = null;
  let shadow: ShadowRoot;

  if (opts.shadowRoot) {
    shadow = opts.shadowRoot;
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

  const overlay = document.createElement('div');
  overlay.className = 'imp-overlay';

  const dlg = document.createElement('div');
  dlg.className = 'imp-dlg';

  const head = document.createElement('div');
  head.className = 'imp-head';
  const titulo = document.createElement('h3');
  titulo.textContent = '📥 Importar Botões (+PJe / PJeActions / RoboPJE)';
  const btnFecharHead = document.createElement('button');
  btnFecharHead.type = 'button';
  btnFecharHead.className = 'imp-btn sec';
  btnFecharHead.textContent = '✕';
  head.append(titulo, btnFecharHead);

  const body = document.createElement('div');
  body.className = 'imp-body';

  // Passo 1: Fonte do JSON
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

  // Passo 2: Abas dos 3 modos de seleção
  const tabsModos = document.createElement('div');
  tabsModos.className = 'imp-tabs';
  tabsModos.hidden = true;

  const buscaInd = document.createElement('input');
  buscaInd.type = 'search';
  buscaInd.className = 'imp-search';
  buscaInd.placeholder = 'Filtrar botões por nome...';
  buscaInd.hidden = true;

  const listaBox = document.createElement('div');
  listaBox.className = 'imp-list';
  listaBox.hidden = true;

  body.append(rowFontes, txtJson, statusBox, tabsModos, buscaInd, listaBox);

  // Rodapé
  const foot = document.createElement('div');
  foot.className = 'imp-foot';

  const selEstrategia = document.createElement('select');
  selEstrategia.className = 'imp-select';
  selEstrategia.dataset.role = 'estrategia';
  for (const op of [
    { value: 'mesclar_manter', label: 'Mesclar (manter existentes)' },
    { value: 'mesclar_sobrescrever', label: 'Mesclar (sobrescrever duplicados)' },
    { value: 'substituir_grupos', label: 'Substituir grupos selecionados' },
  ] as const) {
    const o = document.createElement('option');
    o.value = op.value;
    o.textContent = op.label;
    selEstrategia.appendChild(o);
  }

  const btnConfirmar = document.createElement('button');
  btnConfirmar.type = 'button';
  btnConfirmar.className = 'imp-btn prim';
  btnConfirmar.dataset.role = 'confirmar-importacao';
  btnConfirmar.disabled = true;
  btnConfirmar.textContent = 'Importar selecionados';

  foot.append(selEstrategia, btnConfirmar);
  dlg.append(head, body, foot);
  overlay.appendChild(dlg);
  shadow.appendChild(overlay);

  let parsedAtual: ResultadoParseImportacao | null = null;
  let secoesAtuais: SecaoDivisorGrupo[] = [];
  let modoAtual: ModoSelecaoImportacao = 'por_grupo';
  let filtroTexto = '';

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

  function atualizarBotaoConfirmar() {
    if (!parsedAtual) {
      btnConfirmar.disabled = true;
      btnConfirmar.textContent = 'Importar selecionados';
      return;
    }
    let qtd = 0;
    if (modoAtual === 'por_grupo') {
      for (const g of parsedAtual.grupos) {
        if (gruposMarcados.has(g.id)) {
          qtd += g.itens.filter((i) => i.tipo === 'acao').length;
        }
      }
    } else if (modoAtual === 'por_divisor') {
      for (const s of secoesAtuais) {
        if (secoesMarcadas.has(s.secaoId)) qtd += s.itens.length;
      }
    } else {
      qtd = itensMarcados.size;
    }

    btnConfirmar.disabled = qtd === 0;
    btnConfirmar.textContent = qtd > 0 ? `📥 Importar (${qtd} item(ns))` : 'Selecione ao menos 1 item';
  }

  function renderTabsModos() {
    tabsModos.replaceChildren();
    const defs: Array<{ id: ModoSelecaoImportacao; label: string }> = [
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

  function renderSelecao() {
    if (!parsedAtual) return;
    tabsModos.hidden = false;
    listaBox.hidden = false;
    buscaInd.hidden = modoAtual !== 'individual';

    renderTabsModos();
    listaBox.replaceChildren();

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
          atualizarBotaoConfirmar();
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
          atualizarBotaoConfirmar();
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
      const q = normalizarTexto(filtroTexto);
      for (const sec of secoesAtuais) {
        const itensVisiveis = sec.itens.filter(
          (it) => !q || normalizarTexto(`${it.nome} ${sec.rotulo} ${sec.grupoNome}`).includes(q),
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
        btnAll.className = 'imp-btn';
        btnAll.style.padding = '2px 6px';
        btnAll.textContent = 'Todos';
        btnAll.addEventListener('click', () => {
          itensVisiveis.forEach((i) => itensMarcados.add(i.id));
          renderSelecao();
        });
        const btnNone = document.createElement('button');
        btnNone.type = 'button';
        btnNone.className = 'imp-btn';
        btnNone.style.padding = '2px 6px';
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
            atualizarBotaoConfirmar();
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

    atualizarBotaoConfirmar();
  }

  function aplicarParse(res: ResultadoParseImportacao): ResultadoParseImportacao {
    parsedAtual = res;
    secoesAtuais = extrairSecoesPorGrupo(res.grupos);
    gruposMarcados.clear();
    secoesMarcadas.clear();
    itensMarcados.clear();

    for (const g of res.grupos) gruposMarcados.add(g.id);
    for (const s of secoesAtuais) secoesMarcadas.add(s.secaoId);

    statusBox.replaceChildren();
    const badge = document.createElement('span');
    badge.className = 'imp-badge';
    badge.dataset.formato = res.formato;
    badge.textContent = `✓ ${ROTULO_FORMATO[res.formato]} · ${res.grupos.length} grupo(s), ${res.totalAcoes} ação(ões), ${res.totalDivisores} divisor(es)`;
    statusBox.appendChild(badge);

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

  btnAnalisarTexto.addEventListener('click', () => {
    try {
      carregarTextoJson(txtJson.value);
    } catch {
      // Erro já exibido em statusBox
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
    filtroTexto = buscaInd.value;
    renderSelecao();
  });

  btnConfirmar.addEventListener('click', () => {
    if (!parsedAtual) return;
    const estrategia = selEstrategia.value as EstrategiaImportacao;
    const { grupos, resumo } = aplicarImportacaoSeletiva(
      opts.catalogoAtual,
      parsedAtual.grupos,
      {
        modo: modoAtual,
        gruposIds: [...gruposMarcados],
        secoesIds: [...secoesMarcadas],
        itensIds: [...itensMarcados],
        incluirDivisorPaiNoIndividual: true,
      },
      estrategia,
    );
    opts.onImportar(grupos, resumo);
    fechar();
  });

  return {
    overlay,
    shadow,
    carregarTextoJson,
    selecionarModo(modo: ModoSelecaoImportacao) {
      modoAtual = modo;
      renderSelecao();
    },
    fechar,
  };
}

export function baixarExportacaoCatalogo(grupos: GrupoAcoes[]): void {
  const pacote = exportarCatalogoJson(grupos);
  const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `robopje-catalogo-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
