import { normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import {
  DestinatarioPec,
  executarComunicacaoPec,
  listarDestinatariosProcesso,
} from '@/pje-api/pec';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  MODAL_CTRL_COM_ID,
  MO_BADGE_POLO_BASE_CSS,
  MO_BTN_CANCELAR_CSS,
  MO_BTN_CONFIRMAR_CSS,
  MO_BTN_FECHAR_CSS,
  MO_DLG_CARD_CSS,
  MO_FTR_BETWEEN_CSS,
  MO_HDR_CSS,
  MO_TABELA_CSS,
} from '../modais-operacionais-css';
import {
  AbrirCtrlComunicacaoOptions,
  AcaoCtrlComunicacao,
  BADGE_POLO,
  DestinatarioSelecionado,
  ItemLoteCtrlComunicacao,
  MEIOS_EXPEDICAO,
  MeioExpedicaoCodigo,
  acaoForcaCorreios,
  garantirEstiloModaisOperacionais,
  meioPadraoParte,
  obterRaizModal,
  poloDeDestinatario,
} from './shared';

interface EstadoCtrlComunicacaoGlobal {
  acoes: AcaoCtrlComunicacao[];
  atualizarAcoes: () => void;
  fechar: () => void;
  el: HTMLElement;
}

let _ctrlComState: EstadoCtrlComunicacaoGlobal | null = null;

function chaveAcaoCtrl(a: AcaoCtrlComunicacao): string {
  return `${a.nm_botao ?? a.nome ?? ''}|${a.modelo ?? ''}|${a.tipo ?? ''}|${a.subtipo ?? ''}`;
}

/**
 * Abre ou acumula múltiplas ações PEC em dialog não-bloqueante acionada via Ctrl+Clique.
 */
export async function abrirOuAdicionarCtrlComunicacao(
  opts: AbrirCtrlComunicacaoOptions,
): Promise<void> {
  if (typeof document === 'undefined') return;
  garantirEstiloModaisOperacionais(opts.shadowRoot);
  const raiz = obterRaizModal(opts.shadowRoot);
  const nomeNova = String(opts.acao.nm_botao ?? opts.acao.nome ?? 'Comunicação');

  // Se a dialog não-bloqueante já está aberta, apenas acumula a ação
  if (_ctrlComState && _ctrlComState.el.isConnected) {
    const kNova = chaveAcaoCtrl(opts.acao);
    const existe = _ctrlComState.acoes.some((a) => chaveAcaoCtrl(a) === kNova);
    if (!existe) {
      _ctrlComState.acoes.push(opts.acao);
      mostrarToast(`➕ Ação "${nomeNova}" adicionada à dialog de Comunicação.`, {
        tipo: 'info',
        duracaoMs: 2500,
      });
    } else {
      mostrarToast(`ℹ️ Ação "${nomeNova}" já está disponível no dropdown.`, {
        tipo: 'info',
        duracaoMs: 2000,
      });
    }
    _ctrlComState.atualizarAcoes();
    return;
  }

  let destLista: DestinatarioPec[] = Array.isArray(opts.partes) ? [...opts.partes] : [];
  if (!destLista.length && opts.idProcesso) {
    try {
      destLista = await listarDestinatariosProcesso(
        opts.idProcesso,
        ['A', 'P', 'T'],
        opts.client ?? pjeClientPadrao,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ Erro ao carregar partes: ${msg}`, { tipo: 'erro', duracaoMs: 4500 });
      return;
    }
  }
  if (!destLista.length) {
    mostrarToast('⚠️ Nenhuma parte encontrada no processo.', { tipo: 'aviso', duracaoMs: 3600 });
    return;
  }

  const acoes: AcaoCtrlComunicacao[] = [opts.acao];

  const overlay = document.createElement('div');
  overlay.id = MODAL_CTRL_COM_ID;
  overlay.setAttribute('data-pjeactions-escolher-dest', '1');
  overlay.style.cssText =
    'position:fixed;top:56px;left:36px;z-index:2147483645;font-family:system-ui,-apple-system,sans-serif;pointer-events:auto;';

  const dlg = document.createElement('div');
  dlg.style.cssText = `width:900px;${MO_DLG_CARD_CSS}`;

  const hdr = document.createElement('div');
  hdr.style.cssText = `${MO_HDR_CSS}cursor:move;user-select:none;`;
  const tit = document.createElement('div');
  tit.textContent = '👥 Escolher Destinatário — Comunicação (Ctrl+Clique)';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = MO_BTN_FECHAR_CSS;
  hdr.append(tit, btnX);

  hdr.addEventListener('pointerdown', (ev) => {
    if (ev.target === btnX) return;
    const rect = overlay.getBoundingClientRect();
    const dx = ev.clientX - rect.left;
    const dy = ev.clientY - rect.top;
    const onMove = (mv: PointerEvent) => {
      overlay.style.left = `${Math.max(4, mv.clientX - dx)}px`;
      overlay.style.top = `${Math.max(4, mv.clientY - dy)}px`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  const banner = document.createElement('div');
  banner.style.cssText =
    'padding:7px 14px;background:#eff6ff;border-bottom:1px solid #bfdbfe;color:#1e40af;font:500 11.5px/1.35 system-ui;';

  const tools = document.createElement('div');
  tools.style.cssText =
    'padding:8px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:8px;';
  const inpBusca = document.createElement('input');
  inpBusca.type = 'search';
  inpBusca.placeholder = 'Filtrar parte por nome, CPF/CNPJ ou polo...';
  inpBusca.style.cssText = 'flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;outline:none;';
  const lblTodos = document.createElement('label');
  lblTodos.style.cssText =
    'display:inline-flex;align-items:center;gap:5px;font:600 11.5px system-ui;color:#334155;cursor:pointer;white-space:nowrap;';
  const cbTodos = document.createElement('input');
  cbTodos.type = 'checkbox';
  lblTodos.append(cbTodos, 'Todos');
  tools.append(inpBusca, lblTodos);

  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1;overflow-y:auto;';
  const tbl = document.createElement('table');
  tbl.style.cssText = MO_TABELA_CSS;
  const thead = document.createElement('thead');
  thead.innerHTML =
    '<tr style="background:#f1f5f9;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:1;">' +
    '<th style="padding:8px 10px;width:36px;text-align:center;">Sel.</th>' +
    '<th style="padding:8px 8px;text-align:left;">Parte do processo</th>' +
    '<th style="padding:8px 8px;width:210px;text-align:center;">Ação</th>' +
    '<th style="padding:8px 6px;width:190px;text-align:center;">Meio</th>' +
    '<th style="padding:8px 10px;width:85px;text-align:center;">Cópias</th>' +
    '</tr>';
  const tbody = document.createElement('tbody');
  tbl.append(thead, tbody);
  wrap.appendChild(tbl);

  interface EstadoLinhaCtrl {
    dest: DestinatarioPec;
    checked: boolean;
    acaoIdx: number;
    qtd: number;
    meio: MeioExpedicaoCodigo;
  }

  const estado: EstadoLinhaCtrl[] = destLista.map((dest) => ({
    dest,
    checked: false,
    acaoIdx: 0,
    qtd: 1,
    meio: meioPadraoParte(dest, acaoForcaCorreios(acoes[0]!)),
  }));

  const ftr = document.createElement('div');
  ftr.style.cssText = MO_FTR_BETWEEN_CSS;
  const resumo = document.createElement('div');
  resumo.style.cssText = 'font:600 12px system-ui;color:#475569;';
  const btnsFtr = document.createElement('div');
  btnsFtr.style.cssText = 'display:flex;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText = MO_BTN_CANCELAR_CSS;
  const btnConf = document.createElement('button');
  btnConf.type = 'button';
  btnConf.textContent = 'Confirmar Lote';
  btnConf.style.cssText = MO_BTN_CONFIRMAR_CSS;
  btnsFtr.append(btnCanc, btnConf);
  ftr.append(resumo, btnsFtr);

  const linhasDom: Array<{
    tr: HTMLTableRowElement;
    st: EstadoLinhaCtrl;
    tdAcao: HTMLTableCellElement;
    tdMeio: HTMLTableCellElement;
    syncRow: (forcar?: boolean) => void;
    textoBusca: string;
  }> = [];

  function atualizarResumo(): void {
    const sels = estado.filter((e) => e.checked);
    const totalInt = sels.reduce((acc, e) => acc + Math.max(1, Number(e.qtd) || 1), 0);
    const acoesUsadas = new Set(sels.map((e) => e.acaoIdx)).size;
    resumo.textContent = sels.length
      ? `${sels.length} parte(s) · ${totalInt} expedição(ões) · ${acoesUsadas} comunicação(ões)`
      : 'Nenhuma parte selecionada';
    btnConf.disabled = !sels.length;
    btnConf.style.opacity = sels.length ? '1' : '.5';
    const visiveis = linhasDom.filter((l) => l.tr.style.display !== 'none');
    cbTodos.checked = visiveis.length > 0 && visiveis.every((l) => l.st.checked);
  }

  function renderMeioCelula(
    tdMeio: HTMLTableCellElement,
    st: EstadoLinhaCtrl,
    syncRow: (forcar?: boolean) => void,
  ): void {
    tdMeio.replaceChildren();
    const selMeio = document.createElement('select');
    selMeio.style.cssText =
      'width:100%;max-width:180px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 11px system-ui;background:#fff;color:#0f172a;';
    for (const m of MEIOS_EXPEDICAO) {
      const o = document.createElement('option');
      o.value = m.codigo;
      o.textContent = m.label;
      if (st.meio === m.codigo) o.selected = true;
      selMeio.appendChild(o);
    }
    selMeio.addEventListener('change', () => {
      st.meio = selMeio.value as MeioExpedicaoCodigo;
      if (!st.checked) syncRow(true);
    });
    tdMeio.appendChild(selMeio);
  }

  function renderAcaoCelula(
    tdAcao: HTMLTableCellElement,
    tdMeio: HTMLTableCellElement,
    st: EstadoLinhaCtrl,
    syncRow: (forcar?: boolean) => void,
  ): void {
    tdAcao.replaceChildren();
    if (acoes.length <= 1) {
      const sp = document.createElement('span');
      sp.textContent = String(acoes[0]?.nm_botao ?? acoes[0]?.nome ?? 'Comunicação');
      sp.style.cssText =
        'display:inline-block;padding:3px 9px;border-radius:6px;background:#f1f5f9;border:1px solid #cbd5e1;color:#0f172a;font:600 11.5px system-ui;';
      tdAcao.appendChild(sp);
    } else {
      const sel = document.createElement('select');
      sel.style.cssText =
        'width:100%;max-width:200px;padding:4px 6px;border:1px solid #93c5fd;border-radius:6px;background:#fff;color:#0f172a;font:600 11.5px system-ui;cursor:pointer;';
      acoes.forEach((a, i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = String(a.nm_botao ?? a.nome ?? `Comunicação ${i + 1}`);
        if (i === st.acaoIdx) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        st.acaoIdx = Number.parseInt(sel.value, 10) || 0;
        const acaoNova = acoes[st.acaoIdx] ?? acoes[0]!;
        st.meio = meioPadraoParte(st.dest, acaoForcaCorreios(acaoNova));
        renderMeioCelula(tdMeio, st, syncRow);
        if (!st.checked) syncRow(true);
        else atualizarResumo();
      });
      tdAcao.appendChild(sel);
    }
    renderMeioCelula(tdMeio, st, syncRow);
  }

  function atualizarBanner(): void {
    if (acoes.length <= 1) {
      banner.textContent =
        'ℹ️ Painel livre: clique em outra ação de comunicação para adicioná-la aqui — a coluna "Ação" virará um dropdown para escolher qual comunicação enviar para cada parte.';
    } else {
      banner.textContent = `ℹ️ ${acoes.length} comunicações carregadas (${acoes
        .map((a) => String(a.nm_botao ?? a.nome ?? 'PEC'))
        .join(' · ')}) — escolha no dropdown qual ação enviar para cada parte.`;
    }
  }

  for (const st of estado) {
    const d = st.dest;
    const tr = document.createElement('tr');
    tr.style.cssText = 'border-bottom:1px solid #f1f5f9;';

    const tdCb = document.createElement('td');
    tdCb.style.cssText = 'padding:8px 10px;text-align:center;';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = false;
    cb.style.cssText = 'width:15px;height:15px;cursor:pointer;';
    tdCb.appendChild(cb);

    const tdNome = document.createElement('td');
    tdNome.style.cssText = 'padding:8px 8px;cursor:pointer;';
    const bp = BADGE_POLO[poloDeDestinatario(d)];
    const badge = document.createElement('span');
    badge.textContent = bp.txt;
    badge.style.cssText = `${MO_BADGE_POLO_BASE_CSS}background:${bp.bg};color:${bp.fg};`;
    const nomeEl = document.createElement('span');
    nomeEl.textContent = String(d.nome ?? d.nomeParte ?? '(sem nome)');
    nomeEl.style.cssText = 'font-weight:600;';
    tdNome.append(badge, nomeEl);
    const docVal = String(d.documento ?? d.cpf ?? d.cnpj ?? '').trim();
    if (docVal) {
      const docEl = document.createElement('div');
      docEl.textContent = docVal;
      docEl.style.cssText = 'font:11px system-ui;color:#64748b;margin-top:2px;';
      tdNome.appendChild(docEl);
    }

    const tdAcao = document.createElement('td');
    tdAcao.style.cssText = 'padding:8px 8px;text-align:center;';
    const tdMeio = document.createElement('td');
    tdMeio.style.cssText = 'padding:8px 6px;text-align:center;';

    const tdQtd = document.createElement('td');
    tdQtd.style.cssText = 'padding:8px 10px;text-align:center;';
    const inpQtd = document.createElement('input');
    inpQtd.type = 'number';
    inpQtd.min = '1';
    inpQtd.max = '10';
    inpQtd.value = '1';
    inpQtd.style.cssText =
      'width:54px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 12px system-ui;text-align:center;';
    tdQtd.appendChild(inpQtd);

    const syncRow = (forcarChecked?: boolean) => {
      if (typeof forcarChecked === 'boolean') cb.checked = forcarChecked;
      st.checked = cb.checked;
      tr.style.background = st.checked ? '#eff6ff' : '';
      atualizarResumo();
    };

    cb.addEventListener('change', () => syncRow());
    tdNome.addEventListener('click', () => syncRow(!cb.checked));
    inpQtd.addEventListener('input', () => {
      st.qtd = Math.max(1, Math.min(10, Number.parseInt(inpQtd.value, 10) || 1));
      if (!cb.checked) syncRow(true);
      else atualizarResumo();
    });

    renderAcaoCelula(tdAcao, tdMeio, st, syncRow);
    tr.append(tdCb, tdNome, tdAcao, tdMeio, tdQtd);
    tbody.appendChild(tr);

    linhasDom.push({
      tr,
      st,
      tdAcao,
      tdMeio,
      syncRow,
      textoBusca: normalizarTexto(`${d.nome ?? d.nomeParte ?? ''} ${docVal} ${bp.txt}`),
    });
  }

  function atualizarAcoes(): void {
    atualizarBanner();
    for (const l of linhasDom) {
      renderAcaoCelula(l.tdAcao, l.tdMeio, l.st, l.syncRow);
    }
    atualizarResumo();
  }

  inpBusca.addEventListener('input', () => {
    const q = normalizarTexto(inpBusca.value);
    for (const l of linhasDom) {
      l.tr.style.display = !q || l.textoBusca.includes(q) ? '' : 'none';
    }
    atualizarResumo();
  });

  cbTodos.addEventListener('change', () => {
    const marcar = cbTodos.checked;
    for (const l of linhasDom) {
      if (l.tr.style.display === 'none') continue;
      l.syncRow(marcar);
    }
  });

  const fechar = () => {
    overlay.remove();
    if (_ctrlComState?.el === overlay) {
      _ctrlComState = null;
    }
  };
  btnX.onclick = fechar;
  btnCanc.onclick = fechar;

  btnConf.onclick = async () => {
    const gruposPorAcao = new Map<number, DestinatarioSelecionado[]>();
    for (const st of estado) {
      if (!st.checked) continue;
      const lista = gruposPorAcao.get(st.acaoIdx) ?? [];
      lista.push({
        dest: st.dest,
        qtd: Math.max(1, Math.min(10, Number(st.qtd) || 1)),
        meio: st.meio,
      });
      gruposPorAcao.set(st.acaoIdx, lista);
    }
    if (!gruposPorAcao.size) return;

    const itensLote: ItemLoteCtrlComunicacao[] = Array.from(gruposPorAcao.entries()).map(
      ([aIdx, destinatarios]) => ({
        acao: acoes[aIdx] ?? acoes[0]!,
        destinatarios,
      }),
    );

    fechar();

    if (typeof opts.onExecutarLote === 'function') {
      await opts.onExecutarLote(itensLote);
      return;
    }

    if (!opts.idProcesso) {
      mostrarToast('⚠️ Processo não identificado para disparar lote PEC.', { tipo: 'aviso' });
      return;
    }

    const client = opts.client ?? pjeClientPadrao;
    const okLogs: string[] = [];
    const erros: string[] = [];

    await Promise.all(
      itensLote.map(async ({ acao, destinatarios }) => {
        const nm = String(acao.nm_botao ?? acao.nome ?? acao.modelo ?? 'PEC');
        try {
          await executarComunicacaoPec(
            {
              idProcesso: opts.idProcesso!,
              modelo: String(acao.modelo ?? ''),
              tipo: typeof acao.tipo === 'string' ? acao.tipo : undefined,
              subtipo: typeof acao.subtipo === 'string' ? acao.subtipo : undefined,
              tipoPrazo: typeof acao.tipo_prazo === 'string' ? acao.tipo_prazo : undefined,
              prazo: acao.prazo,
              descricao: typeof acao.descricao === 'string' ? acao.descricao : undefined,
              sigilo: acao.sigilo,
              colarMarcador: acao.colarMarcador as string | boolean | undefined,
              comandosEspeciais:
                typeof acao.comandosEspeciais === 'string' ? acao.comandosEspeciais : undefined,
              nomeBotao: nm,
              destinatariosPreSelecionados: destinatarios,
            },
            client,
          );
          okLogs.push(`${nm} ✓ (${destinatarios.length})`);
        } catch (err) {
          erros.push(`${nm}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }),
    );

    if (erros.length && okLogs.length) {
      mostrarToast(`⚠️ Parcial: ${okLogs.join(', ')} | ❌ ${erros.join('; ')}`, {
        tipo: 'aviso',
        duracaoMs: 6500,
      });
    } else if (erros.length) {
      mostrarToast(`❌ Erro no lote PEC: ${erros.join('; ')}`, { tipo: 'erro', duracaoMs: 6500 });
    } else {
      mostrarToast(`✅ Lote PEC concluído: ${okLogs.join(', ')}`, {
        tipo: 'sucesso',
        duracaoMs: 5000,
      });
    }
  };

  atualizarBanner();
  atualizarResumo();
  dlg.append(hdr, banner, tools, wrap, ftr);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
  _ctrlComState = { acoes, atualizarAcoes, fechar, el: overlay };
  setTimeout(() => inpBusca.focus(), 20);
}
