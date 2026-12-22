import { AcaoBotaoItem } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { PjeApiClient } from '@/core/http/pje-client';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { criarOverlayModal, listarGruposCatalogoParaSelect } from '../ui-helpers';
import {
  ExecutorAcaoNome,
  GrupoPeticaoEditavel,
  RegraPeticaoUsuario,
  carregarRegrasPeticaoUsuario,
  executarRotinaPeticaoCompleta,
  resetarRegrasPeticaoUsuario,
  salvarRegrasPeticaoUsuario,
  verificarVinculosRegraPeticao,
} from './coletor-executor';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  CAMPOS_ALVO,
  CampoAlvoPeticao,
  CombinadorLogico,
  CondicaoAnalise,
  CondicaoSimples,
  GRUPOS_PETICAO,
  OPERADORES_NUM,
  OPERADORES_TEXTO,
  OperadorCondicao,
  REGRAS_PRONTAS_PETICAO,
  descreverAnalise,
  obterRegraPorId,
} from './regras';

import {
  ConfigPesquisaMonitorada,
  PoliticaPrazoPesquisa,
  carregarConfigPesquisas,
  resetarConfigPesquisas,
  salvarConfigPesquisas,
} from './auditoria-pesquisas';

const MODAL_GERENCIAR_PET_ID = 'pjeactions-robo-peticao-modal';
const MODAL_EDITAR_PET_ID = 'pjeactions-robo-peticao-editor-modal';
const MODAL_CONFIG_PESQ_ID = 'pjeactions-robo-peticao-pesquisas-modal';

export interface AbrirModalGerenciarPeticaoOptions {
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onChanged?: (regras: RegraPeticaoUsuario[]) => void;
}

function listarAcoesCatalogoParaSelect(): Array<{ grupo: string; itens: AcaoRegraPeticao[] }> {
  const grupos = listarGruposCatalogoParaSelect<AcaoRegraPeticao>((it, g) => ({
    origem: 'actions' as const,
    id: `${g.id}::${it.nome}`,
    nome: it.nome,
  }));
  grupos.push({
    grupo: 'Módulos / API',
    itens: [
      { origem: 'modulo', id: 'mod_finalizar_pericia', nome: 'Finalizar Perícia' },
      {
        origem: 'modulo',
        id: 'mod_solicitar_esclarecimentos_perito',
        nome: 'Solicitar Esclarecimentos ao Perito (5 dias)',
      },
      {
        origem: 'modulo',
        id: 'mod_auditoria_pesquisas_patrimoniais',
        nome: 'Auditoria Pesquisas Patrimoniais (Timeline)',
      },
      { origem: 'modulo', id: 'mod_despacho_ag_oficio30', nome: 'Despacho Aguarda Ofício 30d' },
      {
        origem: 'modulo',
        id: 'mod_despacho_inicialsub',
        nome: 'Despacho Inicial Substitutiva (aditamento - a)',
      },
      {
        origem: 'modulo',
        id: 'mod_despacho_idpjsusp',
        nome: 'Despacho IDPJ Suspende Execução (idpjsusp)',
      },
      {
        origem: 'modulo',
        id: 'mod_provgarantia',
        nome: 'Provgarantia',
      },
      { origem: 'modulo', id: 'mod_sentenca_de_hte', nome: 'Sentença HTE (de hte)' },
      { origem: 'modulo', id: 'mod_gigs_xs_sob_6', nome: 'GIGS xs sob 6' },
    ],
  });
  return grupos;
}

export function abrirSubModalEditarRegraPeticao(opts: {
  regra?: RegraPeticaoUsuario | null;
  raiz: ParentNode;
  onSalvar: (salva: RegraPeticaoUsuario) => void;
}): void {
  const editando = Boolean(opts.regra);
  const base: RegraPeticaoUsuario = opts.regra
    ? (JSON.parse(JSON.stringify(opts.regra)) as RegraPeticaoUsuario)
    : {
        id: `pet_${Date.now().toString(36)}`,
        grupo: 'personalizada',
        nome: '',
        ativa: true,
        analise: { combinador: 'E', condicoes: [{ campo: 'texto', op: 'contem', valor: '' }] },
        acoes: [],
      };

  const condicoesState: CondicaoAnalise[] = base.analise.condicoes.length
    ? [...base.analise.condicoes]
    : [{ campo: 'texto', op: 'contem', valor: '' }];
  let combinadorState: CombinadorLogico = base.analise.combinador ?? 'E';
  const acoesState: AcaoRegraPeticao[] = base.acoes.map((a) => ({ ...a }));
  const catalogo = listarAcoesCatalogoParaSelect();

  const { overlay, fechar } = criarOverlayModal({
    id: MODAL_EDITAR_PET_ID,
    raiz: opts.raiz,
    zIndex: 2147483647,
    backgroundAlpha: '.62',
  });

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:660px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = editando ? '📑 Editar Regra de Petição' : '📑 Nova Regra de Petição';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const body = document.createElement('div');
  body.style.cssText =
    'padding:12px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;flex:1;font:12px system-ui;';

  // Nome + Grupo + Ativa
  const rowTopo = document.createElement('div');
  rowTopo.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
  const inpNome = document.createElement('input');
  inpNome.type = 'text';
  inpNome.placeholder = 'Nome da regra (ex.: Análise: CENSEC sem CCS → Def CENSEC)';
  inpNome.value = base.nome;
  inpNome.style.cssText = 'flex:1;min-width:220px;padding:6px 9px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;';

  const selGrupo = document.createElement('select');
  selGrupo.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const g of GRUPOS_PETICAO) {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = `${g.icone} ${g.nome}`;
    if (base.grupo === g.id) o.selected = true;
    selGrupo.appendChild(o);
  }
  const oPers = document.createElement('option');
  oPers.value = 'personalizada';
  oPers.textContent = '✨ Personalizada';
  if (base.grupo === 'personalizada') oPers.selected = true;
  selGrupo.appendChild(oPers);

  const lblAtiva = document.createElement('label');
  lblAtiva.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font:600 12px system-ui;cursor:pointer;';
  const cbAtiva = document.createElement('input');
  cbAtiva.type = 'checkbox';
  cbAtiva.checked = base.ativa !== false;
  lblAtiva.append(cbAtiva, 'Ativa');
  rowTopo.append(inpNome, selGrupo, lblAtiva);

  // Tooltip explicativo da regra
  const inpTooltip = document.createElement('input');
  inpTooltip.type = 'text';
  inpTooltip.placeholder = 'Tooltip (explicação clara e sucinta do que esta regra identifica e executa)';
  inpTooltip.value = base.tooltip ?? '';
  inpTooltip.style.cssText =
    'width:100%;box-sizing:border-box;padding:6px 9px;border:1px solid #cbd5e1;border-radius:6px;font-size:11.5px;color:#334155;';

  // Preset pronto
  const rowPreset = document.createElement('div');
  rowPreset.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selPreset = document.createElement('select');
  selPreset.style.cssText =
    'flex:1;padding:6px 8px;border:1px solid #93c5fd;border-radius:6px;font-size:11.5px;background:#eff6ff;color:#1e3a8a;';
  const oVazio = document.createElement('option');
  oVazio.value = '';
  oVazio.textContent = '✨ Carregar regra pronta como base (opcional)...';
  selPreset.appendChild(oVazio);
  for (const g of GRUPOS_PETICAO) {
    const og = document.createElement('optgroup');
    og.label = `${g.icone} ${g.nome}`;
    for (const rg of REGRAS_PRONTAS_PETICAO.filter((x) => x.grupo === g.id)) {
      const o = document.createElement('option');
      o.value = rg.id;
      o.textContent = rg.nome;
      og.appendChild(o);
    }
    selPreset.appendChild(og);
  }
  const btnPreset = document.createElement('button');
  btnPreset.type = 'button';
  btnPreset.textContent = 'Aplicar';
  btnPreset.style.cssText =
    'padding:6px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowPreset.append(selPreset, btnPreset);

  // Condições
  const rowComb = document.createElement('div');
  rowComb.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
  const selComb = document.createElement('select');
  selComb.style.cssText = 'padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font:700 11.5px system-ui;background:#fff;';
  for (const [v, l] of [
    ['E', 'Combinar com: E (todas)'],
    ['OU', 'Combinar com: OU (qualquer)'],
  ] as const) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    if (combinadorState === v) o.selected = true;
    selComb.appendChild(o);
  }
  const btnAddCond = document.createElement('button');
  btnAddCond.type = 'button';
  btnAddCond.textContent = '➕ Condição';
  btnAddCond.style.cssText =
    'padding:5px 9px;border:none;border-radius:6px;background:#0f766e;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowComb.append(selComb, btnAddCond);

  const listaCondsEl = document.createElement('div');
  listaCondsEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  const previewEl = document.createElement('div');
  previewEl.style.cssText =
    'font:11px ui-monospace,Consolas,monospace;color:#334155;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;';

  function atualizarPreview(): void {
    previewEl.textContent = `Regra: ${descreverAnalise({ combinador: combinadorState, condicoes: condicoesState })}`;
  }

  function renderCondicoes(): void {
    listaCondsEl.replaceChildren();
    condicoesState.forEach((cond, idx) => {
      if ('condicoes' in cond && Array.isArray(cond.condicoes)) {
        const rowSub = document.createElement('div');
        rowSub.style.cssText =
          'display:flex;align-items:center;gap:6px;padding:6px 8px;background:#f8fafc;border:1px dashed #94a3b8;border-radius:6px;';
        const txt = document.createElement('span');
        txt.style.cssText = 'flex:1;font:11.5px system-ui;';
        txt.textContent = `Subgrupo (${cond.combinador ?? 'OU'}): ${descreverAnalise(cond)}`;
        const bRem = document.createElement('button');
        bRem.type = 'button';
        bRem.textContent = '✕';
        bRem.style.cssText =
          'padding:2px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
        bRem.onclick = () => {
          condicoesState.splice(idx, 1);
          renderCondicoes();
        };
        rowSub.append(txt, bRem);
        listaCondsEl.appendChild(rowSub);
        return;
      }

      const cs = cond as CondicaoSimples;
      const card = document.createElement('div');
      card.style.cssText =
        'display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:7px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;';

      const selCampo = document.createElement('select');
      selCampo.style.cssText = 'padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';
      for (const c of CAMPOS_ALVO) {
        const o = document.createElement('option');
        o.value = c.value;
        o.textContent = c.label;
        if ((cs.campo ?? 'texto') === c.value) o.selected = true;
        selCampo.appendChild(o);
      }

      const selOp = document.createElement('select');
      selOp.style.cssText = 'padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

      const inpVal = document.createElement('input');
      inpVal.type = 'text';
      inpVal.value = String(cs.valor ?? '');
      inpVal.placeholder = 'Valor / termos separados por ;';
      inpVal.style.cssText =
        'flex:1;min-width:130px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

      const inpVal2 = document.createElement('input');
      inpVal2.type = 'text';
      inpVal2.value = String(cs.valor2 ?? '');
      inpVal2.placeholder = '2º termo';
      inpVal2.style.cssText =
        'width:120px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;display:none;';

      // Controles parametrizáveis extras (Ponto 3: timeline de atos, quórum de partes, dias de doc)
      const rowExtra = document.createElement('div');
      rowExtra.style.cssText =
        'width:100%;display:none;flex-wrap:wrap;gap:6px;align-items:center;padding-top:4px;border-top:1px dashed #e2e8f0;font:11px system-ui;color:#475569;';

      const selAtoTipo = document.createElement('select');
      selAtoTipo.style.cssText =
        'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';
      for (const t of ['despacho', 'decisao', 'sentenca', 'ata', 'qualquer']) {
        const o = document.createElement('option');
        o.value = t;
        o.textContent = `Ato: ${t}`;
        selAtoTipo.appendChild(o);
      }
      const inpAtoQtd = document.createElement('input');
      inpAtoQtd.type = 'number';
      inpAtoQtd.min = '1';
      inpAtoQtd.max = '20';
      inpAtoQtd.placeholder = 'Qtd atos';
      inpAtoQtd.title = 'Quantidade de últimos atos a consultar (1–20)';
      inpAtoQtd.style.cssText =
        'width:68px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';

      const inpTrecho = document.createElement('input');
      inpTrecho.type = 'number';
      inpTrecho.min = '0';
      inpTrecho.placeholder = 'Chars (0=tudo)';
      inpTrecho.title = 'Opcional: limitar aos primeiros N caracteres do ato (ex.: 2000 para cabeçalho)';
      inpTrecho.style.cssText =
        'width:96px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';

      const inpMarcoTermos = document.createElement('input');
      inpMarcoTermos.type = 'text';
      inpMarcoTermos.placeholder = 'Termos do marco (ex.: ciencia do laudo; contestar calculos)';
      inpMarcoTermos.style.cssText =
        'flex:1;min-width:170px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';

      const selQuorumPub = document.createElement('select');
      selQuorumPub.style.cssText =
        'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';
      for (const [val, lbl] of [
        ['todas_habilitadas', 'Público: Todas partes (adv/PJDP)'],
        ['polo_passivo_todas', 'Público: Todas reclamadas (adv/PJDP)'],
        ['polo_ativo', 'Público: Polo ativo'],
        ['polo_oposto', 'Público: Polo oposto'],
      ] as const) {
        const o = document.createElement('option');
        o.value = val;
        o.textContent = lbl;
        selQuorumPub.appendChild(o);
      }

      const inpQuorumFiltro = document.createElement('input');
      inpQuorumFiltro.type = 'text';
      inpQuorumFiltro.placeholder = 'Filtro petição pós-marco (opcional, sep. por ;)';
      inpQuorumFiltro.style.cssText =
        'flex:1;min-width:150px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11px;background:#fff;';

      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText =
        'padding:3px 7px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;font:700 11px system-ui;cursor:pointer;';
      bRem.onclick = () => {
        condicoesState.splice(idx, 1);
        if (!condicoesState.length) condicoesState.push({ campo: 'texto', op: 'contem', valor: '' });
        renderCondicoes();
      };

      const renderExtraParams = (meta: (typeof CAMPOS_ALVO)[number]) => {
        rowExtra.replaceChildren();
        if (meta.tipoUi === 'ato_timeline') {
          selAtoTipo.value = cs.atoTipo ?? meta.defaultAtoTipo ?? 'despacho';
          inpAtoQtd.value = String(cs.atoQtd ?? meta.defaultAtoQtd ?? 1);
          inpTrecho.value = cs.atoTrechoChars ? String(cs.atoTrechoChars) : '';
          rowExtra.append(selAtoTipo, inpAtoQtd, inpTrecho);
          rowExtra.style.display = 'flex';
        } else if (meta.tipoUi === 'quorum_partes') {
          selAtoTipo.value = cs.marcoTipo ?? meta.defaultMarcoTipo ?? 'despacho';
          inpAtoQtd.value = String(cs.marcoQtd ?? 15);
          inpMarcoTermos.value = String(cs.marcoTermos ?? meta.defaultMarcoTermos ?? '');
          selQuorumPub.value = cs.quorumPublico ?? meta.defaultQuorumPublico ?? 'todas_habilitadas';
          inpQuorumFiltro.value = String(cs.quorumFiltro ?? '');
          rowExtra.append(selAtoTipo, inpAtoQtd, inpMarcoTermos, selQuorumPub, inpQuorumFiltro);
          rowExtra.style.display = 'flex';
        } else if (meta.value === 'tl_despacho_indicacao_meios') {
          inpAtoQtd.value = String(cs.atoQtd ?? meta.defaultAtoQtd ?? 2);
          const lblQtd = document.createElement('span');
          lblQtd.textContent = 'Últimos despachos/decisões:';
          rowExtra.append(lblQtd, inpAtoQtd);
          rowExtra.style.display = 'flex';
        } else {
          rowExtra.style.display = 'none';
        }
      };

      const popularOps = () => {
        const meta = CAMPOS_ALVO.find((c) => c.value === selCampo.value) ?? CAMPOS_ALVO[0]!;
        selOp.replaceChildren();
        if (meta.tipoUi === 'numero' || meta.tipoUi === 'doc_dias') {
          for (const op of OPERADORES_NUM) {
            const o = document.createElement('option');
            o.value = op.value;
            o.textContent = op.label;
            if (cs.op === op.value) o.selected = true;
            selOp.appendChild(o);
          }
          if (!OPERADORES_NUM.some((o) => o.value === cs.op)) {
            cs.op = meta.tipoUi === 'doc_dias' ? 'lte' : 'eq';
          }
          selOp.value = cs.op ?? 'lte';
          if (meta.tipoUi === 'doc_dias') {
            inpVal.placeholder = 'Termos do doc (ex.: sisbajud; infojud)';
            inpVal2.placeholder = 'Dias (ex.: 180)';
            if (!cs.valor2 && meta.defaultValor2) {
              cs.valor2 = meta.defaultValor2;
              inpVal2.value = cs.valor2;
            }
            inpVal2.style.display = '';
          } else {
            inpVal.placeholder = 'Valor numérico';
            inpVal2.style.display = 'none';
          }
        } else {
          for (const op of OPERADORES_TEXTO) {
            const o = document.createElement('option');
            o.value = op.value;
            o.textContent = op.label;
            if ((cs.op ?? 'contem') === op.value) o.selected = true;
            selOp.appendChild(o);
          }
          if (!OPERADORES_TEXTO.some((o) => o.value === cs.op)) cs.op = 'contem';
          selOp.value = cs.op ?? 'contem';
          const opMeta = OPERADORES_TEXTO.find((o) => o.value === selOp.value);
          inpVal.placeholder = meta.tipoUi === 'quorum_partes' ? 'completo ou incompleto' : 'Termo / valor';
          inpVal2.placeholder = '2º termo';
          inpVal2.style.display = opMeta?.precisaSegundo ? '' : 'none';
        }
        renderExtraParams(meta);
        atualizarPreview();
      };

      selCampo.onchange = () => {
        cs.campo = selCampo.value as CampoAlvoPeticao;
        const meta = CAMPOS_ALVO.find((c) => c.value === selCampo.value);
        if (meta && !cs.valor) {
          cs.valor = meta.defaultValor;
          inpVal.value = meta.defaultValor;
        }
        popularOps();
      };
      selOp.onchange = () => {
        cs.op = selOp.value as OperadorCondicao;
        popularOps();
      };
      inpVal.oninput = () => {
        cs.valor = inpVal.value;
        atualizarPreview();
      };
      inpVal2.oninput = () => {
        cs.valor2 = inpVal2.value;
        atualizarPreview();
      };
      selAtoTipo.onchange = () => {
        if (cs.campo === 'tl_quorum_partes') cs.marcoTipo = selAtoTipo.value;
        else cs.atoTipo = selAtoTipo.value;
        atualizarPreview();
      };
      inpAtoQtd.oninput = () => {
        const n = Math.max(1, Math.min(20, Number(inpAtoQtd.value) || 1));
        if (cs.campo === 'tl_quorum_partes') cs.marcoQtd = n;
        else cs.atoQtd = n;
        atualizarPreview();
      };
      inpTrecho.oninput = () => {
        const n = Number(inpTrecho.value) || 0;
        if (n > 0) cs.atoTrechoChars = n;
        else delete cs.atoTrechoChars;
        atualizarPreview();
      };
      inpMarcoTermos.oninput = () => {
        cs.marcoTermos = inpMarcoTermos.value;
        atualizarPreview();
      };
      selQuorumPub.onchange = () => {
        cs.quorumPublico = selQuorumPub.value as NonNullable<CondicaoSimples['quorumPublico']>;
        atualizarPreview();
      };
      inpQuorumFiltro.oninput = () => {
        cs.quorumFiltro = inpQuorumFiltro.value;
        atualizarPreview();
      };

      popularOps();
      card.append(selCampo, selOp, inpVal, inpVal2, bRem, rowExtra);
      listaCondsEl.appendChild(card);
    });
    atualizarPreview();
  }

  selComb.onchange = () => {
    combinadorState = selComb.value as CombinadorLogico;
    atualizarPreview();
  };
  btnAddCond.onclick = () => {
    condicoesState.push({ campo: 'texto', op: 'contem', valor: '' });
    renderCondicoes();
  };

  // Ações
  const secAcoes = document.createElement('div');
  secAcoes.style.cssText =
    'padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;display:flex;flex-direction:column;gap:6px;';
  const rowAddAcao = document.createElement('div');
  rowAddAcao.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selAcaoAdd = document.createElement('select');
  selAcaoAdd.style.cssText =
    'flex:1;padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:11.5px;background:#fff;';
  for (const g of catalogo) {
    const og = document.createElement('optgroup');
    og.label = g.grupo;
    for (const it of g.itens) {
      const o = document.createElement('option');
      o.value = JSON.stringify(it);
      o.textContent = it.nome;
      og.appendChild(o);
    }
    selAcaoAdd.appendChild(og);
  }
  const btnAddAcao = document.createElement('button');
  btnAddAcao.type = 'button';
  btnAddAcao.textContent = '➕ Ação';
  btnAddAcao.style.cssText =
    'padding:5px 9px;border:none;border-radius:6px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowAddAcao.append(selAcaoAdd, btnAddAcao);

  const listaAcoesEl = document.createElement('div');
  listaAcoesEl.style.cssText = 'display:flex;flex-direction:column;gap:4px;';

  function renderAcoes(): void {
    listaAcoesEl.replaceChildren();
    if (!acoesState.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma ação adicionada.';
      vz.style.cssText = 'font:11px system-ui;color:#64748b;';
      listaAcoesEl.appendChild(vz);
      return;
    }
    acoesState.forEach((ac, idx) => {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;align-items:center;gap:6px;padding:4px 8px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;';
      const lbl = document.createElement('span');
      lbl.textContent = `#${idx + 1} ${ac.nome} (${ac.id})`;
      lbl.style.cssText = 'flex:1;font:600 11.5px system-ui;';
      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText =
        'padding:2px 6px;border:1px solid #fecaca;border-radius:4px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
      bRem.onclick = () => {
        acoesState.splice(idx, 1);
        renderAcoes();
      };
      row.append(lbl, bRem);
      listaAcoesEl.appendChild(row);
    });
  }

  btnAddAcao.onclick = () => {
    if (!selAcaoAdd.value) return;
    try {
      const parsed = JSON.parse(selAcaoAdd.value) as AcaoRegraPeticao;
      acoesState.push(parsed);
      renderAcoes();
    } catch {
      // ignorado
    }
  };

  btnPreset.onclick = () => {
    if (!selPreset.value) return;
    const rg = obterRegraPorId(selPreset.value);
    if (!rg) return;
    inpNome.value = rg.nome;
    inpTooltip.value = rg.tooltip ?? '';
    selGrupo.value = rg.grupo;
    combinadorState = rg.analise.combinador ?? 'E';
    selComb.value = combinadorState;
    condicoesState.length = 0;
    condicoesState.push(...(JSON.parse(JSON.stringify(rg.analise.condicoes)) as CondicaoAnalise[]));
    acoesState.length = 0;
    acoesState.push(...rg.acoes.map((a) => ({ ...a })));
    renderCondicoes();
    renderAcoes();
  };

  secAcoes.append(rowAddAcao, listaAcoesEl);
  body.append(rowTopo, inpTooltip, rowPreset, rowComb, listaCondsEl, previewEl, secAcoes);

  const ftr = document.createElement('div');
  ftr.style.cssText =
    'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText =
    'padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.textContent = '💾 Salvar';
  btnSalvar.style.cssText =
    'padding:6px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
  ftr.append(btnCanc, btnSalvar);

  btnX.onclick = fechar;
  btnCanc.onclick = fechar;

  btnSalvar.onclick = () => {
    const condsLimpas = condicoesState.filter((c) => {
      if ('condicoes' in c && Array.isArray(c.condicoes)) return true;
      const cs = c as CondicaoSimples;
      return (
        Boolean(String(cs.valor ?? '').trim()) ||
        cs.campo === 'eh_perito' ||
        cs.campo === 'partes_reu_tem_adv' ||
        cs.campo === 'pet_assinante_eh_adv'
      );
    });
    const analiseFinal: BlocoAnalise = { combinador: combinadorState, condicoes: condsLimpas };
    const tooltipFinal = inpTooltip.value.trim();
    const salva: RegraPeticaoUsuario = {
      id: base.id,
      grupo: (selGrupo.value as GrupoPeticaoEditavel) || 'personalizada',
      nome: inpNome.value.trim() || `Análise: ${descreverAnalise(analiseFinal).slice(0, 55)}`,
      ...(tooltipFinal ? { tooltip: tooltipFinal } : {}),
      ativa: cbAtiva.checked,
      analise: analiseFinal,
      acoes: acoesState.map((a) => ({ ...a })),
    };
    fechar();
    opts.onSalvar(salva);
  };

  renderCondicoes();
  renderAcoes();
  dlg.append(hdr, body, ftr);
  overlay.appendChild(dlg);
  opts.raiz.appendChild(overlay);
}

/**
 * Abre o modal gerenciador da Rotina Petição: filtro por grupo, toggle ON/OFF por regra,
 * alerta + troca rápida para regras cujo botão não existe no catálogo do usuário,
 * criar/editar/excluir regra, testar regra individual e restaurar padrão.
 */
export function abrirModalGerenciarPeticao(opts: AbrirModalGerenciarPeticaoOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;

  let filtroGrupo: GrupoPeticaoEditavel | 'todos' | 'sem_botao' = 'todos';

  const { overlay, fechar } = criarOverlayModal({
    id: MODAL_GERENCIAR_PET_ID,
    raiz,
    zIndex: 2147483646,
    backgroundAlpha: '.58',
    podeFecharEsc: () =>
      !(opts.shadowRoot?.getElementById(MODAL_EDITAR_PET_ID) ?? document.getElementById(MODAL_EDITAR_PET_ID)) &&
      !(opts.shadowRoot?.getElementById(MODAL_CONFIG_PESQ_ID) ?? document.getElementById(MODAL_CONFIG_PESQ_ID)),
  });

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:720px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const tit = document.createElement('div');
  tit.textContent = '📄 Rotina Petição — Regras Automáticas';
  tit.style.cssText = 'font:700 14px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

  const tabsGrp = document.createElement('div');
  tabsGrp.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;';

  const acoesBarra = document.createElement('div');
  acoesBarra.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const btnNova = document.createElement('button');
  btnNova.type = 'button';
  btnNova.textContent = '➕ Nova regra';
  btnNova.style.cssText =
    'padding:5px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11px system-ui;cursor:pointer;';
  const btnPesquisas = document.createElement('button');
  btnPesquisas.type = 'button';
  btnPesquisas.textContent = '🔍 Pesquisas & Prazos';
  btnPesquisas.title =
    'Configurar quais pesquisas patrimoniais são auditadas na timeline e o prazo de reiteração de cada uma (ou única vez)';
  btnPesquisas.style.cssText =
    'padding:5px 9px;border:1px solid #0284c7;border-radius:6px;background:#e0f2fe;color:#0369a1;font:700 11px system-ui;cursor:pointer;';
  btnPesquisas.onclick = () => {
    abrirSubModalConfigPesquisas({ raiz });
  };
  const btnReset = document.createElement('button');
  btnReset.type = 'button';
  btnReset.textContent = '↺ Restaurar padrão';
  btnReset.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
  acoesBarra.append(btnPesquisas, btnNova, btnReset);
  barra.append(tabsGrp, acoesBarra);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:10px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;';

  function renderLista(): void {
    const todas = carregarRegrasPeticaoUsuario();
    const catalogoAtual = carregarCatalogoUsuario();
    const mapaAusentes = new Map<string, AcaoRegraPeticao[]>();
    for (const r of todas) {
      const v = verificarVinculosRegraPeticao(r, catalogoAtual);
      if (!v.ok) mapaAusentes.set(r.id, v.ausentes);
    }
    const qtdSemBotao = mapaAusentes.size;

    const gruposDef: Array<{ id: GrupoPeticaoEditavel | 'todos' | 'sem_botao'; label: string }> = [
      { id: 'todos', label: `Todos (${todas.length})` },
      ...GRUPOS_PETICAO.map((g) => ({
        id: g.id as GrupoPeticaoEditavel,
        label: `${g.icone} ${g.nome} (${todas.filter((x) => x.grupo === g.id).length})`,
      })),
      {
        id: 'personalizada',
        label: `✨ Novas (${todas.filter((x) => !x.grupo || x.grupo === 'personalizada').length})`,
      },
      ...(qtdSemBotao > 0
        ? [{ id: 'sem_botao' as const, label: `⚠️ Sem botão (${qtdSemBotao})` }]
        : []),
    ];

    tabsGrp.replaceChildren();
    for (const g of gruposDef) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = g.label;
      const ativo = filtroGrupo === g.id;
      const corBorda = g.id === 'sem_botao' ? '#d97706' : ativo ? '#1d4ed8' : '#cbd5e1';
      const corBg = ativo ? (g.id === 'sem_botao' ? '#d97706' : '#1d4ed8') : g.id === 'sem_botao' ? '#fffbeb' : '#fff';
      const corTxt = ativo ? '#fff' : g.id === 'sem_botao' ? '#b45309' : '#334155';
      b.style.cssText =
        `padding:4px 8px;border:1px solid ${corBorda};border-radius:6px;` +
        `background:${corBg};color:${corTxt};font:700 11px system-ui;cursor:pointer;`;
      b.onclick = () => {
        filtroGrupo = g.id;
        renderLista();
      };
      tabsGrp.appendChild(b);
    }

    const filtradas =
      filtroGrupo === 'todos'
        ? todas
        : filtroGrupo === 'sem_botao'
          ? todas.filter((x) => mapaAusentes.has(x.id))
          : filtroGrupo === 'personalizada'
            ? todas.filter((x) => !x.grupo || x.grupo === 'personalizada')
            : todas.filter((x) => x.grupo === filtroGrupo);

    listaEl.replaceChildren();
    if (!filtradas.length) {
      const vz = document.createElement('div');
      vz.textContent =
        filtroGrupo === 'sem_botao'
          ? '✅ Todas as regras estão vinculadas a botões existentes no seu catálogo!'
          : 'Nenhuma regra neste grupo. Clique em "➕ Nova regra" para adicionar.';
      vz.style.cssText = 'font:12px system-ui;color:#64748b;padding:12px 4px;';
      listaEl.appendChild(vz);
      return;
    }

    const botoesCatalogo: AcaoBotaoItem[] = [];
    for (const grpCat of catalogoAtual) {
      for (const it of grpCat.itens) {
        if (it.tipo === 'acao') botoesCatalogo.push(it);
      }
    }

    for (const reg of filtradas) {
      const ausentes = mapaAusentes.get(reg.id) ?? [];
      const row = document.createElement('div');
      row.dataset.regraPeticaoId = reg.id;
      row.style.cssText =
        `display:flex;align-items:center;gap:7px;padding:6px 8px;background:${ausentes.length ? '#fffbeb' : '#fff'};` +
        `border:1px solid ${ausentes.length ? '#fcd34d' : '#e2e8f0'};border-radius:7px;flex-wrap:wrap;`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = reg.ativa !== false;
      cb.title = 'Ativar/desativar esta regra na Rotina Petição';
      cb.style.cssText = 'cursor:pointer;';
      cb.onchange = () => {
        const arr = carregarRegrasPeticaoUsuario();
        const alvo = arr.find((x) => x.id === reg.id);
        if (alvo) {
          alvo.ativa = cb.checked;
          salvarRegrasPeticaoUsuario(arr);
          opts.onChanged?.(arr);
        }
      };

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:200px;';
      const tooltipRegra = reg.tooltip?.trim() || obterRegraPorId(reg.id)?.tooltip?.trim() || '';
      const nm = document.createElement('div');
      nm.textContent = tooltipRegra ? `${reg.nome || reg.id} ℹ️` : reg.nome || reg.id;
      nm.style.cssText =
        'font:700 11.5px system-ui;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      const sub = document.createElement('div');
      const acs = (reg.acoes ?? []).map((a) => a.nome).join(' + ');
      sub.textContent = `${descreverAnalise(reg.analise)}${acs ? `  →  [${acs}]` : ''}`;
      if (tooltipRegra) {
        row.title = tooltipRegra;
        nm.title = tooltipRegra;
        sub.title = `${tooltipRegra}\n\nCritério: ${sub.textContent}`;
      } else {
        sub.title = sub.textContent;
      }
      sub.style.cssText =
        'font:10.5px system-ui;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      info.append(nm, sub);

      if (ausentes.length > 0) {
        const avisoBox = document.createElement('div');
        avisoBox.dataset.alertaSemBotao = '1';
        avisoBox.style.cssText =
          'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;';

        const badge = document.createElement('span');
        badge.style.cssText =
          'font:700 10px system-ui;padding:2px 6px;border-radius:999px;background:#fef3c7;color:#b45309;border:1px solid #f59e0b;';
        badge.textContent = `⚠️ Sem botão no catálogo: ${ausentes.map((a) => a.nome).join(', ')}`;

        const selTroca = document.createElement('select');
        selTroca.dataset.trocarBotaoRegra = reg.id;
        selTroca.style.cssText =
          'padding:2px 6px;border:1px solid #d97706;border-radius:5px;background:#fff;font:600 10.5px system-ui;color:#0f172a;max-width:230px;';
        const op0 = document.createElement('option');
        op0.value = '';
        op0.textContent = '🔗 Vincular a um botão seu…';
        selTroca.appendChild(op0);
        for (const bCat of botoesCatalogo) {
          const op = document.createElement('option');
          op.value = bCat.id;
          const modTxt =
            typeof bCat.payload?.modelo === 'string' && bCat.payload.modelo.trim()
              ? ` [${bCat.payload.modelo.trim()}]`
              : '';
          op.textContent = `${bCat.nome}${modTxt} (${bCat.categoria})`;
          selTroca.appendChild(op);
        }
        selTroca.onchange = () => {
          const escolhido = botoesCatalogo.find((b) => b.id === selTroca.value);
          if (!escolhido) return;
          const arr = carregarRegrasPeticaoUsuario();
          const alvo = arr.find((x) => x.id === reg.id);
          if (!alvo) return;
          const tipoAcaoRaw =
            typeof escolhido.payload?.acaoTipo === 'string' && escolhido.payload.acaoTipo.trim()
              ? escolhido.payload.acaoTipo.trim()
              : escolhido.categoria;
          const tipoAcao = (
            tipoAcaoRaw === 'peticao' ? 'despacho' : tipoAcaoRaw
          ) as AcaoRegraPeticao['tipoAcao'];
          const modelo =
            typeof escolhido.payload?.modelo === 'string' && escolhido.payload.modelo.trim()
              ? escolhido.payload.modelo.trim()
              : undefined;
          const novaRef: AcaoRegraPeticao = {
            origem: 'actions',
            id: escolhido.id,
            nome: escolhido.nome,
            tipoAcao,
            ...(modelo ? { modelo } : {}),
          };
          // Substitui a primeira ação ausente (ou define a lista se havia apenas 1)
          const nomesAusentes = new Set(ausentes.map((a) => a.nome));
          alvo.acoes = (alvo.acoes ?? []).map((a) => (nomesAusentes.has(a.nome) ? novaRef : a));
          if (!alvo.acoes.length) alvo.acoes = [novaRef];
          salvarRegrasPeticaoUsuario(arr);
          opts.onChanged?.(arr);
          renderLista();
        };

        avisoBox.append(badge, selTroca);
        info.appendChild(avisoBox);
      }

      const btnRun = document.createElement('button');
      btnRun.type = 'button';
      btnRun.textContent = '▶';
      btnRun.title = 'Testar esta regra agora neste processo';
      btnRun.style.cssText =
        'padding:3px 7px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
      btnRun.onclick = async () => {
        if (!opts.idProcesso) {
          mostrarToast('⚠️ Abra um processo em /detalhe para testar a regra.', { tipo: 'aviso' });
          return;
        }
        btnRun.disabled = true;
        try {
          await executarRotinaPeticaoCompleta({
            idProcesso: opts.idProcesso,
            client: opts.client,
            executarAcaoNome: opts.executarAcaoNome,
            catalogo: [{ ...reg, ativa: true }],
            manual: true,
          });
        } finally {
          btnRun.disabled = false;
        }
      };

      const btnEd = document.createElement('button');
      btnEd.type = 'button';
      btnEd.textContent = '✏️';
      btnEd.title = 'Editar filtros e ações desta regra';
      btnEd.style.cssText =
        'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;background:#fff;font:11px system-ui;cursor:pointer;';
      btnEd.onclick = () => {
        abrirSubModalEditarRegraPeticao({
          regra: reg,
          raiz,
          onSalvar: (salva) => {
            const arr = carregarRegrasPeticaoUsuario();
            const idx = arr.findIndex((x) => x.id === salva.id);
            if (idx >= 0) arr[idx] = salva;
            else arr.push(salva);
            salvarRegrasPeticaoUsuario(arr);
            renderLista();
            opts.onChanged?.(arr);
            mostrarToast(`✅ Regra "${salva.nome}" salva.`, { tipo: 'sucesso', duracaoMs: 2600 });
          },
        });
      };

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '🗑️';
      btnDel.title = 'Excluir regra';
      btnDel.style.cssText =
        'padding:3px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;font:11px system-ui;cursor:pointer;';
      btnDel.onclick = () => {
        if (typeof globalThis.confirm === 'function' && !globalThis.confirm(`Excluir "${reg.nome}" da Rotina Petição?`)) {
          return;
        }
        const arr = carregarRegrasPeticaoUsuario().filter((x) => x.id !== reg.id);
        salvarRegrasPeticaoUsuario(arr);
        renderLista();
        opts.onChanged?.(arr);
      };

      row.append(cb, info, btnRun, btnEd, btnDel);
      listaEl.appendChild(row);
    }
  }

  btnNova.onclick = () => {
    abrirSubModalEditarRegraPeticao({
      regra: null,
      raiz,
      onSalvar: (salva) => {
        const arr = carregarRegrasPeticaoUsuario();
        arr.push(salva);
        salvarRegrasPeticaoUsuario(arr);
        renderLista();
        opts.onChanged?.(arr);
        mostrarToast(`✅ Regra "${salva.nome}" criada.`, { tipo: 'sucesso', duracaoMs: 2600 });
      },
    });
  };

  btnReset.onclick = () => {
    if (
      typeof globalThis.confirm === 'function' &&
      !globalThis.confirm('Restaurar todas as regras padrão do módulo Petição?')
    ) {
      return;
    }
    const padrao = resetarRegrasPeticaoUsuario();
    renderLista();
    opts.onChanged?.(padrao);
    mostrarToast('↺ Regras padrão da Rotina Petição restauradas.', { tipo: 'info', duracaoMs: 3000 });
  };

  btnX.onclick = fechar;

  renderLista();
  dlg.append(hdr, barra, listaEl);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}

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
    mostrarToast('↺ Configuração padrão de pesquisas & prazos restaurada.', { tipo: 'info', duracaoMs: 2600 });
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
    mostrarToast(`✅ ${salva.length} pesquisa(s) patrimonial(is) salva(s).`, { tipo: 'sucesso', duracaoMs: 2600 });
  };
  ftrDir.append(btnCancel, btnSalvar);
  ftr.append(ftrEsq, ftrDir);

  btnX.onclick = fechar;
  renderItens();
  dlg.append(hdr, infoTopo, listaEl, ftr);
  overlay.appendChild(dlg);
  opts.raiz.appendChild(overlay);
}
