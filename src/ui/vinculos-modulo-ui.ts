import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import {
  DefinicaoSlotVinculo,
  ModuloComVinculosId,
  ResultadoResolucaoSlot,
  criarConfigBotaoParaSlot,
  definirVinculoSlot,
  listarAcoesCandidatasParaSlot,
  listarSlotsDoModulo,
  resolverSlotModulo,
} from '@/core/config/vinculos-modulos';

export interface OpcoesSecaoVinculosModulo {
  moduloId: ModuloComVinculosId;
  titulo?: string;
  descricao?: string;
  grupos?: readonly GrupoAcoes[];
  onAlterar?: (slot: DefinicaoSlotVinculo) => void;
}

const VALOR_AUTO = '__auto__';
const VALOR_DESATIVADO = '__desativado__';

function rotuloOpcaoBotao(acao: AcaoBotaoItem): string {
  const modelo =
    typeof acao.payload?.modelo === 'string' && acao.payload.modelo.trim()
      ? ` [${acao.payload.modelo.trim()}]`
      : '';
  return `${acao.nome}${modelo} (${acao.categoria})`;
}

function textoStatusSlot(res: ResultadoResolucaoSlot): { texto: string; cor: string; bg: string } {
  switch (res.status) {
    case 'vinculado':
      return {
        texto: `✅ ${res.acao?.nome ?? 'Vinculado'}`,
        cor: '#166534',
        bg: '#dcfce7',
      };
    case 'auto':
      return {
        texto: `🔗 Auto: ${res.acao?.nome ?? ''}`,
        cor: '#1d4ed8',
        bg: '#dbeafe',
      };
    case 'herdado':
      return {
        texto: `↳ Usa: ${res.acao?.nome ?? ''}`,
        cor: '#0f766e',
        bg: '#ccfbf1',
      };
    case 'desativado':
      return {
        texto: '⏭️ Desativado (pular)',
        cor: '#475569',
        bg: '#e2e8f0',
      };
    case 'quebrado':
      return {
        texto: `⚠️ Botão removido ("${res.refSalva?.nome ?? '?'}") — escolha outro`,
        cor: '#b91c1c',
        bg: '#fee2e2',
      };
    default:
      return {
        texto: res.slot.opcional
          ? 'ℹ️ Opcional (não configurado)'
          : '⚠️ Não configurado — escolha um botão',
        cor: res.slot.opcional ? '#475569' : '#b45309',
        bg: res.slot.opcional ? '#f1f5f9' : '#fef3c7',
      };
  }
}

/**
 * Renderiza uma seção limpa e interativa de vínculos de botões do catálogo do usuário
 * para ser embutida nas telas `⚙️ Config` de AUD, Domicílio Eletrônico e Triagem.
 */
export function criarSecaoVinculosModulo(opts: OpcoesSecaoVinculosModulo): HTMLElement {
  const box = document.createElement('section');
  box.dataset.vinculosModulo = opts.moduloId;
  box.style.cssText =
    'border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;background:#f8fafc;' +
    'display:flex;flex-direction:column;gap:8px;';

  const cab = document.createElement('div');
  cab.style.cssText = 'display:flex;flex-direction:column;gap:2px;';

  const h = document.createElement('div');
  h.style.cssText = 'font:700 12.5px system-ui;color:#0f172a;';
  h.textContent = opts.titulo ?? '🔗 Botões do seu catálogo usados por este módulo';

  const sub = document.createElement('div');
  sub.style.cssText = 'font:400 11.5px/1.35 system-ui;color:#475569;';
  sub.textContent =
    opts.descricao ??
    'Escolha exatamente qual botão do seu catálogo será executado em cada etapa (nada roda escondido).';

  cab.append(h, sub);
  box.appendChild(cab);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'display:flex;flex-direction:column;gap:7px;';
  box.appendChild(listaEl);

  const slots = listarSlotsDoModulo(opts.moduloId);

  function renderLista(): void {
    const grupos = opts.grupos ?? carregarCatalogoUsuario();
    listaEl.replaceChildren();

    for (const slot of slots) {
      const res = resolverSlotModulo(slot.id, grupos);
      const { recomendadas, outras } = listarAcoesCandidatasParaSlot(slot, grupos);
      const mapaAcoes = new Map<string, AcaoBotaoItem>(
        [...recomendadas, ...outras].map((a) => [a.id, a]),
      );

      const item = document.createElement('div');
      item.dataset.slotVinculo = slot.id;
      item.style.cssText =
        'background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;' +
        'display:flex;flex-direction:column;gap:5px;';

      const top = document.createElement('div');
      top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

      const lbl = document.createElement('strong');
      lbl.style.cssText = 'font:700 12px system-ui;color:#0f172a;';
      lbl.textContent = slot.rotulo;

      const stInfo = textoStatusSlot(res);
      const badge = document.createElement('span');
      badge.dataset.slotStatus = res.status;
      badge.style.cssText =
        `font:700 10.5px system-ui;padding:2px 7px;border-radius:999px;color:${stInfo.cor};background:${stInfo.bg};`;
      badge.textContent = stInfo.texto;

      top.append(lbl, badge);

      const desc = document.createElement('div');
      desc.style.cssText = 'font:400 11px/1.35 system-ui;color:#64748b;';
      desc.textContent = slot.descricao;

      const sel = document.createElement('select');
      sel.dataset.slotSelect = slot.id;
      sel.style.cssText =
        'width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:6px;' +
        'padding:5px 8px;font:500 12px system-ui;background:#fff;color:#0f172a;';

      const optAuto = document.createElement('option');
      optAuto.value = VALOR_AUTO;
      optAuto.textContent = slot.fallbackSlot
        ? '— Automático / herdar padrão principal —'
        : '— Automático (usar botão correspondente do catálogo, se existir) —';
      sel.appendChild(optAuto);

      const optOff = document.createElement('option');
      optOff.value = VALOR_DESATIVADO;
      optOff.textContent = '⏭️ Nenhum (desativar esta ação)';
      sel.appendChild(optOff);

      if (recomendadas.length > 0) {
        const og = document.createElement('optgroup');
        og.label = `Recomendados (${slot.tipoEsperado})`;
        for (const a of recomendadas) {
          const op = document.createElement('option');
          op.value = a.id;
          op.textContent = rotuloOpcaoBotao(a);
          og.appendChild(op);
        }
        sel.appendChild(og);
      }

      if (outras.length > 0) {
        const ogOutras = document.createElement('optgroup');
        ogOutras.label = 'Outros botões do seu catálogo';
        for (const a of outras) {
          const op = document.createElement('option');
          op.value = a.id;
          op.textContent = rotuloOpcaoBotao(a);
          ogOutras.appendChild(op);
        }
        sel.appendChild(ogOutras);
      }

      if (res.status === 'desativado' && !res.herdadoDe) {
        sel.value = VALOR_DESATIVADO;
      } else if (res.status === 'vinculado' && res.acao) {
        sel.value = res.acao.id;
      } else {
        sel.value = VALOR_AUTO;
      }

      sel.addEventListener('change', () => {
        const val = sel.value;
        if (val === VALOR_AUTO) {
          definirVinculoSlot(slot.id, null);
        } else if (val === VALOR_DESATIVADO) {
          definirVinculoSlot(slot.id, { modo: 'desativado' });
        } else {
          const acao = mapaAcoes.get(val);
          if (acao) {
            definirVinculoSlot(slot.id, criarConfigBotaoParaSlot(acao));
          }
        }
        renderLista();
        opts.onAlterar?.(slot);
      });

      item.append(top, desc, sel);
      listaEl.appendChild(item);
    }
  }

  renderLista();
  return box;
}

export interface OpcoesModalConfigVinculos extends OpcoesSecaoVinculosModulo {
  tituloModal?: string;
  shadowRoot?: ShadowRoot;
}

/**
 * Abre um modal simples de configuração de vínculos de botões para módulos que não possuem
 * tela de configuração própria (ex.: AUD Tempo Real).
 */
export function abrirModalConfigVinculosModulo(opts: OpcoesModalConfigVinculos): void {
  if (typeof document === 'undefined') return;
  const modalId = `robopje-vinculos-modal-${opts.moduloId}`;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente = opts.shadowRoot?.getElementById(modalId) ?? document.getElementById(modalId);
  if (existente) existente.remove();

  const overlay = document.createElement('div');
  overlay.id = modalId;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.58);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:560px;max-width:96vw;max-height:88vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;font:700 13.5px system-ui;display:flex;justify-content:space-between;align-items:center;';
  const tit = document.createElement('span');
  tit.textContent = opts.tituloModal ?? '⚙️ Configurar botões do módulo';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const corpo = document.createElement('div');
  corpo.style.cssText = 'padding:14px 16px;overflow-y:auto;';
  corpo.appendChild(criarSecaoVinculosModulo(opts));

  const rodape = document.createElement('div');
  rodape.style.cssText =
    'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;';
  const btnOk = document.createElement('button');
  btnOk.type = 'button';
  btnOk.textContent = 'Concluir';
  btnOk.style.cssText =
    'padding:6px 14px;border:none;border-radius:7px;background:#0f172a;color:#fff;font:600 12px system-ui;cursor:pointer;';
  rodape.appendChild(btnOk);

  const fechar = () => overlay.remove();
  btnX.addEventListener('click', fechar);
  btnOk.addEventListener('click', fechar);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  dlg.append(hdr, corpo, rodape);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
