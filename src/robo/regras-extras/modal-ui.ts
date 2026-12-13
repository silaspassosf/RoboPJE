import { AcaoBotaoItem } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { PjeApiClient } from '@/core/http/pje-client';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { ExecutorAcaoNome } from '../peticao/coletor-executor';
import { AcaoRegraPeticao } from '../peticao/regras';
import {
  OPCOES_ETAPA2_REGRAS_EXTRAS,
  RegraExtraRobo,
  TipoEtapa2RegraExtra,
  carregarRegrasExtras,
  descreverRegraExtra,
  executarRegraExtra,
  salvarRegrasExtras,
} from './motor';

const MODAL_REGRA_EXTRA_ID = 'pjeactions-robo-regra-extra-modal';
const MODAL_LISTA_EXTRAS_ID = 'pjeactions-robo-regras-extras-lista-modal';

export interface AbrirModalRegraExtraOptions {
  regraExistente?: RegraExtraRobo | null;
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onSaved?: (regra: RegraExtraRobo) => void;
}

export interface AbrirModalGerenciarRegrasExtrasOptions {
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onChanged?: (regras: RegraExtraRobo[]) => void;
}

function listarAcoesParaSelectExtras(): Array<{ grupo: string; itens: AcaoRegraPeticao[] }> {
  const grupos = carregarCatalogoUsuario();
  const out: Array<{ grupo: string; itens: AcaoRegraPeticao[] }> = [];
  for (const g of grupos) {
    const itens = g.itens
      .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
      .map((it) => ({
        origem: 'actions' as const,
        id: `${g.id}::${it.nome}`,
        nome: it.nome,
      }));
    if (itens.length) out.push({ grupo: `${g.icone} ${g.nome}`, itens });
  }
  return out;
}

/**
 * Abre o modal de criação/edição de uma Regra Extra do Robô (`pjeactions_robo_regras_v1`).
 */
export function abrirModalRegraExtra(opts: AbrirModalRegraExtraOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_REGRA_EXTRA_ID) ??
    document.getElementById(MODAL_REGRA_EXTRA_ID);
  if (existente) existente.remove();

  const editando = Boolean(opts.regraExistente);
  const base: RegraExtraRobo = opts.regraExistente
    ? (JSON.parse(JSON.stringify(opts.regraExistente)) as RegraExtraRobo)
    : {
        id: `regra_${Date.now().toString(36)}`,
        nome: '',
        ativa: true,
        gatilho: 'ao_abrir_processo',
        etapa2: { tipo: 'ler_gigs', filtro: '', rotinaId: 'resumo_processo' },
        acoes: [],
      };

  const acoesState: AcaoRegraPeticao[] = base.acoes.map((a) => ({ ...a }));
  const catalogo = listarAcoesParaSelectExtras();

  const overlay = document.createElement('div');
  overlay.id = MODAL_REGRA_EXTRA_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.62);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:620px;max-width:96vw;max-height:90vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = editando ? '⚡ Robô — Editar Regra Extra' : '⚡ Robô — Nova Regra Extra';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const body = document.createElement('div');
  body.style.cssText = 'padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;font:12px system-ui;';

  // Nome + Ativa
  const rowTopo = document.createElement('div');
  rowTopo.style.cssText = 'display:flex;gap:8px;align-items:center;';
  const inpNome = document.createElement('input');
  inpNome.type = 'text';
  inpNome.placeholder = 'Nome da regra extra';
  inpNome.value = base.nome;
  inpNome.style.cssText = 'flex:1;padding:7px 9px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;';
  const lblAtiva = document.createElement('label');
  lblAtiva.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font:600 12px system-ui;cursor:pointer;';
  const cbAtiva = document.createElement('input');
  cbAtiva.type = 'checkbox';
  cbAtiva.checked = base.ativa !== false;
  lblAtiva.append(cbAtiva, 'Ativa');
  rowTopo.append(inpNome, lblAtiva);

  // Etapa 1 fixa
  const box1 = document.createElement('div');
  box1.style.cssText = 'padding:8px 10px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;font:600 11.5px system-ui;color:#1e40af;';
  box1.textContent = '1. Gatilho automático: Ao abrir processo (/processo/*/detalhe)';

  // Etapa 2
  const box2 = document.createElement('div');
  box2.style.cssText = 'padding:10px;border-radius:8px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;flex-direction:column;gap:7px;';
  const selEtapa2 = document.createElement('select');
  selEtapa2.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const op of OPCOES_ETAPA2_REGRAS_EXTRAS) {
    const o = document.createElement('option');
    o.value = op.value;
    o.textContent = op.label;
    if (base.etapa2.tipo === op.value) o.selected = true;
    selEtapa2.appendChild(o);
  }

  const selRotina = document.createElement('select');
  selRotina.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const [v, l] of [
    ['resumo_processo', '📋 Resumo Completo (GIGS + Tarefa + Última Petição)'],
    ['reconhecer_rascunho_timeline', '📝 Reconhecer rascunho na timeline e abrir tarefa'],
  ] as const) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    if (base.etapa2.rotinaId === v) o.selected = true;
    selRotina.appendChild(o);
  }

  const inpFiltro = document.createElement('input');
  inpFiltro.type = 'text';
  inpFiltro.value = base.etapa2.filtro ?? '';
  inpFiltro.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';

  const syncEtapa2 = () => {
    const op = OPCOES_ETAPA2_REGRAS_EXTRAS.find((x) => x.value === selEtapa2.value);
    inpFiltro.placeholder = op?.placeholder ?? 'Filtro opcional';
    selRotina.style.display = selEtapa2.value === 'executar_rotina' ? '' : 'none';
  };
  selEtapa2.onchange = syncEtapa2;
  syncEtapa2();
  box2.append(selEtapa2, selRotina, inpFiltro);

  // Etapa 3: Ações
  const box3 = document.createElement('div');
  box3.style.cssText = 'padding:10px;border-radius:8px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;flex-direction:column;gap:6px;';
  const rowAdd = document.createElement('div');
  rowAdd.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selAcao = document.createElement('select');
  selAcao.style.cssText = 'flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:11.5px;background:#fff;';
  for (const g of catalogo) {
    const og = document.createElement('optgroup');
    og.label = g.grupo;
    for (const it of g.itens) {
      const o = document.createElement('option');
      o.value = JSON.stringify(it);
      o.textContent = it.nome;
      og.appendChild(o);
    }
    selAcao.appendChild(og);
  }
  const btnAdd = document.createElement('button');
  btnAdd.type = 'button';
  btnAdd.textContent = '➕ Ação';
  btnAdd.style.cssText = 'padding:6px 10px;border:none;border-radius:6px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowAdd.append(selAcao, btnAdd);

  const listaAcoes = document.createElement('div');
  listaAcoes.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  function renderAcoes(): void {
    listaAcoes.replaceChildren();
    if (!acoesState.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma ação encadeada.';
      vz.style.cssText = 'font:11px system-ui;color:#64748b;';
      listaAcoes.appendChild(vz);
      return;
    }
    acoesState.forEach((ac, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 8px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;';
      const sp = document.createElement('span');
      sp.textContent = `#${idx + 1} ${ac.nome}`;
      sp.style.cssText = 'flex:1;font:600 11.5px system-ui;';
      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText = 'padding:2px 6px;border:1px solid #fecaca;border-radius:4px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
      bRem.onclick = () => {
        acoesState.splice(idx, 1);
        renderAcoes();
      };
      row.append(sp, bRem);
      listaAcoes.appendChild(row);
    });
  }
  btnAdd.onclick = () => {
    if (!selAcao.value) return;
    try {
      acoesState.push(JSON.parse(selAcao.value) as AcaoRegraPeticao);
      renderAcoes();
    } catch {
      // ignorado
    }
  };
  renderAcoes();
  box3.append(rowAdd, listaAcoes);

  body.append(rowTopo, box1, box2, box3);

  const ftr = document.createElement('div');
  ftr.style.cssText = 'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText = 'padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.textContent = '💾 Salvar Regra';
  btnSalvar.style.cssText = 'padding:6px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
  ftr.append(btnCanc, btnSalvar);

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') fechar();
  };
  document.addEventListener('keydown', onKey);
  btnX.onclick = fechar;
  btnCanc.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  btnSalvar.onclick = () => {
    const tipoEt = (selEtapa2.value as TipoEtapa2RegraExtra) || 'ler_gigs';
    const nova: RegraExtraRobo = {
      id: base.id,
      nome:
        inpNome.value.trim() ||
        `${tipoEt}${acoesState.length ? ` → ${acoesState[0]?.nome ?? ''}` : ''}`,
      ativa: cbAtiva.checked,
      gatilho: 'ao_abrir_processo',
      etapa2: {
        tipo: tipoEt,
        filtro: inpFiltro.value.trim(),
        rotinaId: selRotina.value || 'resumo_processo',
        modoPeticao: tipoEt === 'ler_ultima_peticao' ? 'simples' : undefined,
      },
      acoes: acoesState.map((a) => ({ ...a })),
    };
    const todas = carregarRegrasExtras();
    const idx = todas.findIndex((x) => x.id === nova.id);
    if (idx >= 0) todas[idx] = nova;
    else todas.push(nova);
    salvarRegrasExtras(todas);
    fechar();
    mostrarToast(`🤖 Regra extra "${nova.nome}" salva!`, { tipo: 'sucesso', duracaoMs: 2800 });
    opts.onSaved?.(nova);
  };

  dlg.append(hdr, body, ftr);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}

/**
 * Abre o modal gerenciador de todas as Regras Extras (listar, toggle ON/OFF, testar, criar, editar e excluir).
 */
export function abrirModalGerenciarRegrasExtras(
  opts: AbrirModalGerenciarRegrasExtrasOptions = {},
): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_LISTA_EXTRAS_ID) ??
    document.getElementById(MODAL_LISTA_EXTRAS_ID);
  if (existente) existente.remove();

  const overlay = document.createElement('div');
  overlay.id = MODAL_LISTA_EXTRAS_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483646;background:rgba(15,23,42,.58);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:660px;max-width:96vw;max-height:90vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = '⚡ Regras Extras Automáticas (Ao abrir processo)';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:9px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;';
  const sub = document.createElement('span');
  sub.textContent = 'Disparadas automaticamente ao abrir /processo/*/detalhe quando ativas.';
  sub.style.cssText = 'font:11.5px system-ui;color:#475569;';
  const btnNova = document.createElement('button');
  btnNova.type = 'button';
  btnNova.textContent = '➕ Nova regra extra';
  btnNova.style.cssText =
    'padding:5px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11.5px system-ui;cursor:pointer;';
  barra.append(sub, btnNova);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;';

  function renderLista(): void {
    const todas = carregarRegrasExtras();
    listaEl.replaceChildren();
    if (!todas.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma regra extra cadastrada. Clique em "➕ Nova regra extra" para criar.';
      vz.style.cssText = 'font:12px system-ui;color:#64748b;padding:14px 4px;text-align:center;';
      listaEl.appendChild(vz);
      return;
    }

    for (const reg of todas) {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;align-items:center;gap:7px;padding:7px 9px;background:#fff;border:1px solid #e2e8f0;border-radius:7px;';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = reg.ativa !== false;
      cb.style.cssText = 'cursor:pointer;';
      cb.onchange = () => {
        const arr = carregarRegrasExtras();
        const alvo = arr.find((x) => x.id === reg.id);
        if (alvo) {
          alvo.ativa = cb.checked;
          salvarRegrasExtras(arr);
          opts.onChanged?.(arr);
        }
      };

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0;';
      const nm = document.createElement('div');
      nm.textContent = reg.nome;
      nm.style.cssText = 'font:700 12px system-ui;color:#0f172a;';
      const desc = document.createElement('div');
      desc.textContent = descreverRegraExtra(reg);
      desc.style.cssText = 'font:10.5px system-ui;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      info.append(nm, desc);

      const btnRun = document.createElement('button');
      btnRun.type = 'button';
      btnRun.textContent = '▶';
      btnRun.title = 'Executar agora neste processo';
      btnRun.style.cssText = 'padding:3px 7px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
      btnRun.onclick = async () => {
        if (!opts.idProcesso) {
          mostrarToast('⚠️ Abra um processo em /detalhe para executar a regra.', { tipo: 'aviso' });
          return;
        }
        btnRun.disabled = true;
        try {
          await executarRegraExtra(reg, {
            idProcesso: opts.idProcesso,
            client: opts.client,
            executarAcaoNome: opts.executarAcaoNome,
            manual: true,
          });
        } finally {
          btnRun.disabled = false;
        }
      };

      const btnEd = document.createElement('button');
      btnEd.type = 'button';
      btnEd.textContent = '✏️';
      btnEd.style.cssText = 'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;background:#fff;cursor:pointer;';
      btnEd.onclick = () =>
        abrirModalRegraExtra({
          regraExistente: reg,
          shadowRoot: opts.shadowRoot,
          idProcesso: opts.idProcesso,
          client: opts.client,
          executarAcaoNome: opts.executarAcaoNome,
          onSaved: () => {
            renderLista();
            opts.onChanged?.(carregarRegrasExtras());
          },
        });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '🗑️';
      btnDel.style.cssText = 'padding:3px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;cursor:pointer;';
      btnDel.onclick = () => {
        const arr = carregarRegrasExtras().filter((x) => x.id !== reg.id);
        salvarRegrasExtras(arr);
        renderLista();
        opts.onChanged?.(arr);
      };

      row.append(cb, info, btnRun, btnEd, btnDel);
      listaEl.appendChild(row);
    }
  }

  btnNova.onclick = () =>
    abrirModalRegraExtra({
      shadowRoot: opts.shadowRoot,
      idProcesso: opts.idProcesso,
      client: opts.client,
      executarAcaoNome: opts.executarAcaoNome,
      onSaved: () => {
        renderLista();
        opts.onChanged?.(carregarRegrasExtras());
      },
    });

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    const subAberto =
      opts.shadowRoot?.getElementById(MODAL_REGRA_EXTRA_ID) ??
      document.getElementById(MODAL_REGRA_EXTRA_ID);
    if (ev.key === 'Escape' && !subAberto) fechar();
  };
  document.addEventListener('keydown', onKey);
  btnX.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  renderLista();
  dlg.append(hdr, barra, listaEl);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
