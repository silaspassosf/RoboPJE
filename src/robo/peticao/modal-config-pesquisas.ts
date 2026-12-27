import {
  carregarConfigPesquisas,
  resetarConfigPesquisas,
  salvarConfigPesquisas,
  type ConfigPesquisaMonitorada,
  type PoliticaPrazoPesquisa,
} from './auditoria-pesquisas';
import { criarOverlayModal } from '../ui-helpers';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export const MODAL_CONFIG_PESQ_ID = 'pjeactions-robo-peticao-pesquisas-modal';

/**
 * Sub-modal editável para configurar quais pesquisas patrimoniais são auditadas na timeline
 * e o prazo de reiteração de cada uma (em dias, ex.: 365 / 180, ou "Única vez").
 */
export function abrirSubModalConfigPesquisas(opts: {
  raiz: ParentNode;
  onSalvar?: (lista: ConfigPesquisaMonitorada[]) => void;
}): void {
  if (typeof document === 'undefined') return;
  const itensState: ConfigPesquisaMonitorada[] = carregarConfigPesquisas().map((c) => ({
    ...c,
    termosPeticao: [...c.termosPeticao],
    termosTimeline: [...c.termosTimeline],
  }));

  const { overlay, fechar } = criarOverlayModal({
    id: MODAL_CONFIG_PESQ_ID,
    raiz: opts.raiz,
    zIndex: 2147483647,
    backgroundAlpha: '.62',
  });

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:780px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const tit = document.createElement('div');
  tit.textContent = '🔍 Auditoria de Pesquisas Patrimoniais — Pesquisas & Prazos';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const infoTopo = document.createElement('div');
  infoTopo.style.cssText =
    'padding:8px 16px;background:#f0f9ff;border-bottom:1px solid #bae6fd;font:11.5px system-ui;color:#0c4a6e;';
  infoTopo.textContent =
    'Defina quais pesquisas são checadas na timeline e o prazo mínimo para reiteração (em dias) ou "Única vez" (cai em Expedientes já realizados). O relatório inserido após a conclusão é tagueado e complementado automaticamente em futuras análises sem repetir o histórico.';

  const listaEl = document.createElement('div');
  listaEl.style.cssText =
    'padding:10px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;flex:1;font:12px system-ui;';

  function renderItens(): void {
    listaEl.replaceChildren();
    itensState.forEach((item, idx) => {
      const card = document.createElement('div');
      card.style.cssText =
        'border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;background:#f8fafc;display:flex;flex-direction:column;gap:6px;';

      const row1 = document.createElement('div');
      row1.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;';

      const cbAtiva = document.createElement('input');
      cbAtiva.type = 'checkbox';
      cbAtiva.checked = item.ativa;
      cbAtiva.title = 'Ativar/desativar esta pesquisa na auditoria';
      cbAtiva.onchange = () => {
        item.ativa = cbAtiva.checked;
      };

      const inpNome = document.createElement('input');
      inpNome.type = 'text';
      inpNome.value = item.nome;
      inpNome.placeholder = 'Nome (ex.: INFOJUD)';
      inpNome.style.cssText =
        'flex:1;min-width:150px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font:700 11.5px system-ui;';
      inpNome.oninput = () => {
        item.nome = inpNome.value;
        if (!item.id || item.id.startsWith('pesq_')) {
          const slug = inpNome.value
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '');
          if (slug) item.id = slug;
        }
      };

      const selPol = document.createElement('select');
      selPol.style.cssText =
        'padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font:600 11px system-ui;background:#fff;';
      const oPrazo = document.createElement('option');
      oPrazo.value = 'prazo_dias';
      oPrazo.textContent = '⏱️ Prazo (dias)';
      const oUnica = document.createElement('option');
      oUnica.value = 'unica_vez';
      oUnica.textContent = '1️⃣ Única vez';
      selPol.append(oPrazo, oUnica);
      selPol.value = item.politica;

      const inpPrazo = document.createElement('input');
      inpPrazo.type = 'number';
      inpPrazo.min = '1';
      inpPrazo.max = '3650';
      inpPrazo.placeholder = 'Dias';
      inpPrazo.value = item.politica === 'prazo_dias' ? String(item.prazoDias ?? 365) : '';
      inpPrazo.disabled = item.politica !== 'prazo_dias';
      inpPrazo.style.cssText =
        'width:76px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;font:11.5px system-ui;';
      inpPrazo.oninput = () => {
        const n = Number(inpPrazo.value);
        item.prazoDias = Number.isFinite(n) && n > 0 ? Math.round(n) : 365;
      };

      selPol.onchange = () => {
        item.politica = selPol.value as PoliticaPrazoPesquisa;
        if (item.politica === 'prazo_dias') {
          item.prazoDias = item.prazoDias && item.prazoDias > 0 ? item.prazoDias : 365;
          inpPrazo.value = String(item.prazoDias);
          inpPrazo.disabled = false;
        } else {
          item.prazoDias = null;
          inpPrazo.value = '';
          inpPrazo.disabled = true;
        }
      };

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '🗑️';
      btnDel.title = 'Remover pesquisa';
      btnDel.style.cssText =
        'padding:4px 7px;border:1px solid #fecaca;border-radius:5px;background:#fef2f2;color:#b91c1c;cursor:pointer;font-size:11px;';
      btnDel.onclick = () => {
        itensState.splice(idx, 1);
        renderItens();
      };

      row1.append(cbAtiva, inpNome, selPol, inpPrazo, btnDel);

      const row2 = document.createElement('div');
      row2.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;';

      const inpPet = document.createElement('input');
      inpPet.type = 'text';
      inpPet.value = item.termosPeticao.join('; ');
      inpPet.placeholder = 'Termos na petição (separados por ;)';
      inpPet.title = 'Termos buscados na seção de pedidos da petição (separados por ponto e vírgula)';
      inpPet.style.cssText =
        'padding:4px 7px;border:1px solid #e2e8f0;border-radius:5px;font:11px system-ui;background:#fff;';
      inpPet.oninput = () => {
        item.termosPeticao = inpPet.value
          .split(/[;\n]+/)
          .map((x) => x.trim())
          .filter(Boolean);
      };

      const inpTl = document.createElement('input');
      inpTl.type = 'text';
      inpTl.value = item.termosTimeline.join('; ');
      inpTl.placeholder = 'Termos na timeline/certidões (separados por ;)';
      inpTl.title = 'Termos buscados nos documentos, anexos e certidões da timeline (separados por ponto e vírgula)';
      inpTl.style.cssText =
        'padding:4px 7px;border:1px solid #e2e8f0;border-radius:5px;font:11px system-ui;background:#fff;';
      inpTl.oninput = () => {
        item.termosTimeline = inpTl.value
          .split(/[;\n]+/)
          .map((x) => x.trim())
          .filter(Boolean);
      };

      row2.append(inpPet, inpTl);
      card.append(row1, row2);
      listaEl.appendChild(card);
    });
  }

  const ftr = document.createElement('div');
  ftr.style.cssText =
    'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';

  const ftrEsq = document.createElement('div');
  ftrEsq.style.cssText = 'display:flex;gap:6px;';
  const btnAdd = document.createElement('button');
  btnAdd.type = 'button';
  btnAdd.textContent = '➕ Nova pesquisa';
  btnAdd.style.cssText =
    'padding:6px 10px;border:1px solid #0284c7;border-radius:6px;background:#e0f2fe;color:#0369a1;font:700 11.5px system-ui;cursor:pointer;';
  btnAdd.onclick = () => {
    itensState.push({
      id: `pesq_${Date.now().toString(36)}`,
      nome: '',
      politica: 'unica_vez',
      prazoDias: null,
      termosPeticao: [],
      termosTimeline: [],
      ativa: true,
    });
    renderItens();
    listaEl.scrollTop = listaEl.scrollHeight;
  };

  const btnRestaurar = document.createElement('button');
  btnRestaurar.type = 'button';
  btnRestaurar.textContent = '↺ Restaurar padrão';
  btnRestaurar.style.cssText =
    'padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11.5px system-ui;cursor:pointer;';
  btnRestaurar.onclick = () => {
    const padrao = resetarConfigPesquisas();
    itensState.splice(0, itensState.length, ...padrao);
    renderItens();
    mostrarToast('↺ Configuração padrão de pesquisas & prazos restaurada.', {
      tipo: 'info',
      duracaoMs: 2600,
    });
  };
  ftrEsq.append(btnAdd, btnRestaurar);

  const ftrDir = document.createElement('div');
  ftrDir.style.cssText = 'display:flex;gap:6px;';
  const btnCancel = document.createElement('button');
  btnCancel.type = 'button';
  btnCancel.textContent = 'Cancelar';
  btnCancel.style.cssText =
    'padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  btnCancel.onclick = fechar;

  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.textContent = '💾 Salvar pesquisas';
  btnSalvar.style.cssText =
    'padding:6px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
  btnSalvar.onclick = () => {
    const salva = salvarConfigPesquisas(itensState);
    fechar();
    opts.onSalvar?.(salva);
    mostrarToast(`✅ ${salva.length} pesquisa(s) patrimonial(is) salva(s).`, {
      tipo: 'sucesso',
      duracaoMs: 2600,
    });
  };
  ftrDir.append(btnCancel, btnSalvar);
  ftr.append(ftrEsq, ftrDir);

  btnX.onclick = fechar;
  renderItens();
  dlg.append(hdr, infoTopo, listaEl, ftr);
  overlay.appendChild(dlg);
  opts.raiz.appendChild(overlay);
}
