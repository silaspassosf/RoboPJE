import { normalizarTexto } from '@/core/http/pje-client';
import { DestinatarioPec, PoloPecCodigo } from '@/pje-api/pec';
import {
  MODAL_DEST_ID,
  MO_BADGE_POLO_BASE_CSS,
  MO_BTN_CANCELAR_CSS,
  MO_BTN_CONFIRMAR_CSS,
  MO_BTN_FECHAR_CSS,
  MO_DLG_CARD_CSS,
  MO_FTR_BETWEEN_CSS,
  MO_HDR_CSS,
  MO_OVERLAY_MODAL_CSS,
  MO_TABELA_CSS,
} from '../modais-operacionais-css';
import {
  AbrirModalEscolherDestinatariosOptions,
  BADGE_POLO,
  DestinatarioSelecionado,
  MEIOS_EXPEDICAO,
  MeioExpedicaoCodigo,
  garantirEstiloModaisOperacionais,
  meioPadraoParte,
  obterRaizModal,
  poloDeDestinatario,
  removerExistente,
  temDomicilioParte,
} from './shared';

let _escolherDestSeq = 0;

/**
 * Abre o modal de seleção de destinatários (polos, meio de expedição e quantidade de cópias).
 */
export function abrirModalEscolherDestinatarios(
  opts: AbrirModalEscolherDestinatariosOptions,
): Promise<DestinatarioSelecionado[] | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    garantirEstiloModaisOperacionais(opts.shadowRoot);
    const raiz = obterRaizModal(opts.shadowRoot);
    const naoBloqueante = Boolean(opts.naoBloqueante);
    const permitirEscolhaMeio = opts.permitirEscolhaMeio !== false;
    const forcarCorreios = Boolean(opts.forcarCorreiosPadrao);
    const modalId = naoBloqueante ? `${MODAL_DEST_ID}-${++_escolherDestSeq}` : MODAL_DEST_ID;

    if (!naoBloqueante) {
      removerExistente(modalId, opts.shadowRoot);
    }

    const overlay = document.createElement('div');
    overlay.id = modalId;
    overlay.setAttribute('data-pjeactions-escolher-dest', '1');
    overlay.style.cssText = naoBloqueante
      ? 'position:fixed;top:56px;left:40px;z-index:2147483645;font-family:system-ui,-apple-system,sans-serif;pointer-events:auto;'
      : MO_OVERLAY_MODAL_CSS;

    const dlg = document.createElement('div');
    dlg.style.cssText = `width:780px;${MO_DLG_CARD_CSS}`;

    const hdr = document.createElement('div');
    hdr.style.cssText = MO_HDR_CSS + (naoBloqueante ? 'cursor:move;user-select:none;' : '');
    const tit = document.createElement('div');
    tit.textContent = `👥 Escolher destinatários — ${opts.titulo || 'Comunicação'}`;
    tit.style.cssText = 'font:700 13.5px system-ui;';
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText = MO_BTN_FECHAR_CSS;
    hdr.append(tit, btnX);

    const tools = document.createElement('div');
    tools.style.cssText =
      'padding:8px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
    const inpBusca = document.createElement('input');
    inpBusca.type = 'search';
    inpBusca.placeholder = 'Filtrar parte por nome, CPF/CNPJ ou polo...';
    inpBusca.style.cssText = 'flex:1;min-width:180px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;outline:none;';

    const poloBtns = new Map<PoloPecCodigo | 'TODOS', HTMLButtonElement>();
    let filtroPolo: PoloPecCodigo | 'TODOS' = 'TODOS';

    const criarChipPolo = (codigo: PoloPecCodigo | 'TODOS', label: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
      b.onclick = () => {
        filtroPolo = codigo;
        aplicarFiltros();
      };
      poloBtns.set(codigo, b);
      return b;
    };

    const lblTodos = document.createElement('label');
    lblTodos.style.cssText =
      'display:inline-flex;align-items:center;gap:4px;font:600 11.5px system-ui;color:#334155;cursor:pointer;white-space:nowrap;';
    const cbTodos = document.createElement('input');
    cbTodos.type = 'checkbox';
    lblTodos.append(cbTodos, 'Todos');

    tools.append(
      inpBusca,
      criarChipPolo('TODOS', 'Todos'),
      criarChipPolo('A', 'Ativo'),
      criarChipPolo('P', 'Passivo'),
      criarChipPolo('T', 'Terceiros'),
      lblTodos,
    );

    const wrap = document.createElement('div');
    wrap.style.cssText = 'flex:1;overflow-y:auto;';
    const tbl = document.createElement('table');
    tbl.style.cssText = MO_TABELA_CSS;
    const thead = document.createElement('thead');
    thead.innerHTML =
      '<tr style="background:#f1f5f9;border-bottom:1px solid #e2e8f0;position:sticky;top:0;z-index:1;">' +
      '<th style="padding:8px 10px;width:36px;text-align:center;">Sel.</th>' +
      '<th style="padding:8px 8px;text-align:left;">Parte do processo</th>' +
      (permitirEscolhaMeio ? '<th style="padding:8px 8px;width:205px;text-align:center;">Meio de expedição</th>' : '') +
      '<th style="padding:8px 10px;width:90px;text-align:center;">Cópias</th>' +
      '</tr>';
    const tbody = document.createElement('tbody');
    tbl.append(thead, tbody);
    wrap.appendChild(tbl);

    interface EstadoLinhaDest {
      dest: DestinatarioPec;
      polo: PoloPecCodigo;
      checked: boolean;
      qtd: number;
      meio: MeioExpedicaoCodigo | null;
    }

    const estado: EstadoLinhaDest[] = (opts.partes ?? []).map((dest) => ({
      dest,
      polo: poloDeDestinatario(dest),
      checked: false,
      qtd: 1,
      meio: permitirEscolhaMeio ? meioPadraoParte(dest, forcarCorreios) : null,
    }));

    const linhasDom: Array<{
      tr: HTMLTableRowElement;
      cb: HTMLInputElement;
      st: EstadoLinhaDest;
      textoBusca: string;
    }> = [];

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
    btnConf.textContent = 'Confirmar';
    btnConf.style.cssText = MO_BTN_CONFIRMAR_CSS;
    btnsFtr.append(btnCanc, btnConf);
    ftr.append(resumo, btnsFtr);

    function atualizarResumo(): void {
      const sels = estado.filter((e) => e.checked);
      const totalInt = sels.reduce((acc, e) => acc + Math.max(1, Number(e.qtd) || 1), 0);
      resumo.textContent = sels.length
        ? `${sels.length} parte(s) · ${totalInt} expedição(ões)`
        : 'Nenhuma parte selecionada';
      btnConf.disabled = !sels.length;
      btnConf.style.opacity = sels.length ? '1' : '.5';
      const visiveis = linhasDom.filter((l) => l.tr.style.display !== 'none');
      cbTodos.checked = visiveis.length > 0 && visiveis.every((l) => l.st.checked);
    }

    function aplicarFiltros(): void {
      const q = normalizarTexto(inpBusca.value);
      for (const [cod, btn] of poloBtns.entries()) {
        const ativo = filtroPolo === cod;
        btn.style.background = ativo ? '#0f172a' : '#fff';
        btn.style.color = ativo ? '#fff' : '#334155';
        btn.style.borderColor = ativo ? '#0f172a' : '#cbd5e1';
      }
      for (const l of linhasDom) {
        const okPolo = filtroPolo === 'TODOS' || l.st.polo === filtroPolo;
        const okTexto = !q || l.textoBusca.includes(q);
        l.tr.style.display = okPolo && okTexto ? '' : 'none';
      }
      atualizarResumo();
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
      const bp = BADGE_POLO[st.polo];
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
        docEl.textContent = `${docVal}${temDomicilioParte(d) ? ' · Domicílio Eletrônico' : ''}`;
        docEl.style.cssText = 'font:11px system-ui;color:#64748b;margin-top:2px;';
        tdNome.appendChild(docEl);
      }

      const syncRow = (forcarChecked?: boolean) => {
        if (typeof forcarChecked === 'boolean') cb.checked = forcarChecked;
        st.checked = cb.checked;
        tr.style.background = st.checked ? '#eff6ff' : '';
        atualizarResumo();
      };

      let tdMeio: HTMLTableCellElement | null = null;
      if (permitirEscolhaMeio) {
        tdMeio = document.createElement('td');
        tdMeio.style.cssText = 'padding:8px 6px;text-align:center;';
        const selMeio = document.createElement('select');
        selMeio.style.cssText =
          'width:100%;max-width:190px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 11.5px system-ui;background:#fff;color:#0f172a;';
        for (const m of MEIOS_EXPEDICAO) {
          const o = document.createElement('option');
          o.value = m.codigo;
          o.textContent = m.label;
          if (st.meio === m.codigo) o.selected = true;
          selMeio.appendChild(o);
        }
        selMeio.addEventListener('change', () => {
          st.meio = selMeio.value as MeioExpedicaoCodigo;
          if (!cb.checked) syncRow(true);
        });
        tdMeio.appendChild(selMeio);
      }

      const tdQtd = document.createElement('td');
      tdQtd.style.cssText = 'padding:8px 10px;text-align:center;';
      const inpQtd = document.createElement('input');
      inpQtd.type = 'number';
      inpQtd.min = '1';
      inpQtd.max = '10';
      inpQtd.value = '1';
      inpQtd.style.cssText =
        'width:56px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font:600 12px system-ui;text-align:center;';
      tdQtd.appendChild(inpQtd);

      cb.addEventListener('change', () => syncRow());
      tdNome.addEventListener('click', () => syncRow(!cb.checked));
      inpQtd.addEventListener('input', () => {
        st.qtd = Math.max(1, Math.min(10, Number.parseInt(inpQtd.value, 10) || 1));
        if (!cb.checked) syncRow(true);
        else atualizarResumo();
      });

      tr.append(tdCb, tdNome);
      if (tdMeio) tr.appendChild(tdMeio);
      tr.appendChild(tdQtd);
      tbody.appendChild(tr);

      linhasDom.push({
        tr,
        cb,
        st,
        textoBusca: normalizarTexto(`${d.nome ?? d.nomeParte ?? ''} ${docVal} ${bp.txt}`),
      });
    }

    inpBusca.addEventListener('input', aplicarFiltros);
    cbTodos.addEventListener('change', () => {
      const marcar = cbTodos.checked;
      for (const l of linhasDom) {
        if (l.tr.style.display === 'none') continue;
        l.cb.checked = marcar;
        l.st.checked = marcar;
        l.tr.style.background = marcar ? '#eff6ff' : '';
      }
      atualizarResumo();
    });

    let encerrado = false;
    const fechar = (resultado: DestinatarioSelecionado[] | null) => {
      if (encerrado) return;
      encerrado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(resultado);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !naoBloqueante) fechar(null);
    };
    document.addEventListener('keydown', onKey);
    btnX.onclick = () => fechar(null);
    btnCanc.onclick = () => fechar(null);
    if (!naoBloqueante) {
      overlay.addEventListener('click', (ev) => {
        if (ev.target === overlay) fechar(null);
      });
    }
    btnConf.onclick = () => {
      const sels: DestinatarioSelecionado[] = estado
        .filter((e) => e.checked)
        .map((e) => ({
          dest: e.dest,
          qtd: Math.max(1, Math.min(10, Number(e.qtd) || 1)),
          meio: e.meio ?? null,
        }));
      if (!sels.length) return;
      fechar(sels);
    };

    aplicarFiltros();
    dlg.append(hdr, tools, wrap, ftr);
    overlay.appendChild(dlg);
    raiz.appendChild(overlay);
    setTimeout(() => inpBusca.focus(), 20);
  });
}
