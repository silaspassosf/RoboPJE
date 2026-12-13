import { mostrarToast } from '@/ui/toasts-e-progresso';
import { criarSecaoVinculosModulo } from '@/ui/vinculos-modulo-ui';
import { criarOverlayModal } from '../ui-helpers';
import {
  AcaoAtaDom,
  DestinatariosPecDom,
  DomConfig,
  DomConfigParcial,
} from './regras';
import {
  carregarCfgDom,
  lerProgressoDomHoje,
  limparProgressoDom,
  resetarCfgDom,
  salvarCfgDom,
} from './rotina';

const MODAL_CONFIG_DOM_ID = 'pjeactions-dom-config-modal';

export interface AbrirModalConfigDomOptions {
  shadowRoot?: ShadowRoot;
  onChanged?: (cfg: DomConfig) => void;
}

/**
 * Abre o modal de configuração das regras da rotina Domicílio Eletrônico (paridade com `dom_rotina.js`).
 */
export function abrirModalConfigDom(opts: AbrirModalConfigDomOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;

  const cfg = carregarCfgDom();

  const { overlay, fechar } = criarOverlayModal({
    id: MODAL_CONFIG_DOM_ID,
    raiz,
    zIndex: 2147483647,
    backgroundAlpha: '.58',
  });

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:640px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;font:700 13.5px system-ui;display:flex;justify-content:space-between;align-items:center;';
  const tit = document.createElement('span');
  tit.textContent = '📮 Rotina Domicílio Eletrônico — Regras';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const corpo = document.createElement('div');
  corpo.style.cssText =
    'padding:12px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:9px;font:12px system-ui;';

  const mk = <T extends HTMLElement>(rotulo: string, el: T, dica?: string): T => {
    const w = document.createElement('label');
    w.style.cssText = 'display:flex;flex-direction:column;gap:3px;';
    const t = document.createElement('span');
    t.textContent = rotulo;
    t.style.cssText = 'font:700 11px system-ui;color:#334155;';
    w.append(t, el);
    if (dica) {
      const d = document.createElement('span');
      d.textContent = dica;
      d.style.cssText = 'font:10.5px system-ui;color:#64748b;';
      w.appendChild(d);
    }
    corpo.appendChild(w);
    return el;
  };
  const inp = (v: string): HTMLInputElement => {
    const e = document.createElement('input');
    e.type = 'text';
    e.value = v;
    e.style.cssText = 'padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font:12px system-ui;';
    return e;
  };
  const area = (v: string): HTMLTextAreaElement => {
    const e = document.createElement('textarea');
    e.rows = 3;
    e.value = v;
    e.style.cssText = 'padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font:12px system-ui;';
    return e;
  };
  const sel = (v: string, opcoes: Array<[string, string]>): HTMLSelectElement => {
    const e = document.createElement('select');
    for (const [val, lbl] of opcoes) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = lbl;
      e.appendChild(o);
    }
    e.value = v;
    e.style.cssText = 'padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font:12px system-ui;background:#fff;';
    return e;
  };
  const chk = (rotulo: string, v: boolean): HTMLInputElement => {
    const w = document.createElement('label');
    w.style.cssText = 'display:flex;align-items:center;gap:6px;font:12px system-ui;cursor:pointer;';
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = Boolean(v);
    w.append(c, document.createTextNode(rotulo));
    corpo.appendChild(w);
    return c;
  };
  const sec = (txt: string): void => {
    const s = document.createElement('div');
    s.textContent = txt;
    s.style.cssText =
      'font:700 10.5px system-ui;color:#64748b;text-transform:uppercase;letter-spacing:.4px;margin-top:6px;';
    corpo.appendChild(s);
  };

  sec('Botões de PEC AR do seu catálogo');
  corpo.appendChild(
    criarSecaoVinculosModulo({
      moduloId: 'robo_domicilio',
      titulo: '🔗 Botões de comunicação usados no fluxo d3 (Citar via Correios)',
      descricao:
        'Escolha os botões do seu catálogo para cada rito. As variantes de seg/ter/sex são opcionais e herdam o botão principal se deixadas em Automático.',
    }),
  );

  sec('d0 — Ata de audiência na timeline');
  const acaoAta = mk(
    'Ação',
    sel(cfg.acaoAta, [
      ['ignorar', 'Ignorar processo (padrão)'],
      ['remover_chips', 'Remover chips DOM (bucket1)'],
    ]),
  );

  sec('Chips DOM');
  const chipsLote = mk('IDs de chip do lote (vírgula)', inp(cfg.chipsLote.join(', ')));
  const chipsB2 = mk('Chips removidos antes de comentário/lembrete (um por linha)', area(cfg.chipsRemoverB2.join('\n')));
  const chipsB1 = mk('Chips removidos no bucket1 (um por linha)', area(cfg.chipsRemoverB1.join('\n')));

  sec('d3 — Citar (sem lembrete): etapas');
  const d3chips = chk('Remover chips', cfg.fluxos.d3_citar.chips);
  const d3com = chk('Comentário GIGS', cfg.fluxos.d3_citar.comentario);
  const d3lem = chk('Lembrete DomElet', cfg.fluxos.d3_citar.lembrete);
  const d3pec = chk('PEC AR (correios)', cfg.fluxos.d3_citar.pec);
  const pecDest = mk(
    'Destinatários da PEC AR',
    sel(cfg.pecDestinatarios, [
      ['passivo', 'Todo o polo passivo (paridade pec_arord)'],
      ['alvos', 'Apenas partes-alvo DOM'],
    ]),
  );

  sec('d2 — Lembrete já existente: etapas');
  const d2chips = chk('Remover chips', cfg.fluxos.d2_lembrete.chips);
  const d2com = chk('Comentário GIGS', cfg.fluxos.d2_lembrete.comentario);

  sec('Textos');
  const comPadrao = mk('Comentário GIGS', inp(cfg.comentario.padrao));
  const comPjdp = mk('Comentário GIGS (com PJDP detectado)', inp(cfg.comentario.comPjdp));
  const lemTitulo = mk('Título do lembrete', inp(cfg.lembrete.titulo));
  const lemCab = mk('Cabeçalho do conteúdo do lembrete', inp(cfg.lembrete.cabecalho));
  const diasV = mk('Dias com modelo “V” (0=seg … 6=dom, vírgula)', inp(cfg.diasModeloV.join(', ')));

  const progHoje = lerProgressoDomHoje();
  if (progHoje) {
    sec(`Cache diário (${progHoje.data})`);
    const infoCache = document.createElement('div');
    infoCache.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font:11.5px system-ui;';
    const txtCache = document.createElement('span');
    txtCache.textContent = `${progHoje.ok.length} OK · ${progHoje.erro.length} erro(s) · ${progHoje.pendentes.length} na fila`;
    const btnLimparCache = document.createElement('button');
    btnLimparCache.type = 'button';
    btnLimparCache.textContent = '🗑️ Limpar cache de hoje';
    btnLimparCache.style.cssText =
      'padding:4px 8px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;font:600 11px system-ui;cursor:pointer;';
    btnLimparCache.onclick = () => {
      limparProgressoDom();
      infoCache.remove();
      mostrarToast('🗑️ Cache diário do DOM limpo.', { tipo: 'info', duracaoMs: 2400 });
    };
    infoCache.append(txtCache, btnLimparCache);
    corpo.appendChild(infoCache);
  }

  const rodape = document.createElement('div');
  rodape.style.cssText =
    'padding:10px 16px;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;background:#f8fafc;';
  const mkBtn = (txt: string, bg: string, fg: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = txt;
    b.style.cssText = `padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:${bg};color:${fg};font:600 12px system-ui;cursor:pointer;`;
    b.onclick = fn;
    return b;
  };

  const linhas = (v: string): string[] =>
    v
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  const nums = (v: string): number[] =>
    v
      .split(/[;,\s]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));

  const bSalvar = mkBtn('Salvar', '#15803d', '#fff', () => {
    const nova: DomConfigParcial = {
      acaoAta: (acaoAta.value as AcaoAtaDom) || 'ignorar',
      chipsLote: nums(chipsLote.value),
      chipsRemoverB2: linhas(chipsB2.value),
      chipsRemoverB1: linhas(chipsB1.value),
      pecDestinatarios: (pecDest.value as DestinatariosPecDom) || 'passivo',
      comentario: { padrao: comPadrao.value.trim(), comPjdp: comPjdp.value.trim() },
      lembrete: { titulo: lemTitulo.value.trim(), cabecalho: lemCab.value },
      diasModeloV: nums(diasV.value),
      fluxos: {
        d3_citar: {
          chips: d3chips.checked,
          comentario: d3com.checked,
          lembrete: d3lem.checked,
          pec: d3pec.checked,
        },
        d2_lembrete: {
          chips: d2chips.checked,
          comentario: d2com.checked,
        },
      },
    };
    const salva = salvarCfgDom(nova);
    mostrarToast('✅ Regras do DOM salvas.', { tipo: 'sucesso', duracaoMs: 2500 });
    fechar();
    opts.onChanged?.(salva);
  });

  const bReset = mkBtn('↺ Restaurar padrão', '#fff', '#334155', () => {
    const padrao = resetarCfgDom();
    mostrarToast('↺ Regras padrão do DOM restauradas.', { tipo: 'info', duracaoMs: 2500 });
    fechar();
    opts.onChanged?.(padrao);
  });
  const bCancel = mkBtn('Cancelar', '#fff', '#334155', fechar);

  rodape.append(bReset, bCancel, bSalvar);
  btnX.onclick = fechar;
  dlg.append(hdr, corpo, rodape);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
