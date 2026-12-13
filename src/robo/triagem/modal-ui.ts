import { mostrarToast } from '@/ui/toasts-e-progresso';
import { criarSecaoVinculosModulo } from '@/ui/vinculos-modulo-ui';
import { criarOverlayModal, listarGruposCatalogoParaSelect } from '../ui-helpers';
import {
  type ConfigCitacaoTriagemUsuario,
  type FluxoTriagemConfig,
  type TipoEstagioTriagem,
  carregarCfgCitacaoTriagem,
  carregarCfgTriagem,
  copiarRelatorioTriagem,
  resetarCfgTriagem,
  salvarCfgCitacaoTriagem,
  salvarCfgTriagem,
} from './coletor-executor';

const MODAL_CONFIG_TRIAGEM_ID = 'pjeactions-triagem-config-modal';

const ETAPAS_NATIVAS_TRIAGEM: ReadonlyArray<{ tipo: Exclude<TipoEstagioTriagem, 'pjeaction'>; label: string }> = [
  { tipo: 'tri_comentario', label: '📋 Gravar comentário GIGS (Relatório da Triagem)' },
  { tipo: 'tri_marcar_aud', label: '📅 Checagem 100% + Marcação de Audiência (PjeMarcarAud)' },
  {
    tipo: 'tri_citacao',
    label: '📨 Citação / GIGS (Domicílio→PEC+assinar | Misto→PEC+correio | Correio→Citação)',
  },
  { tipo: 'tri_despacho_auto', label: '⚖️ Despacho automático (ato_v100 / ato_vpp / ato_100 / ato_unap)' },
  { tipo: 'tri_mov_aud', label: '➡️ Movimento Ag Aud (Aguardando Audiência)' },
];

export interface AbrirModalConfigTriagemOptions {
  shadowRoot?: ShadowRoot;
  onChanged?: (fluxos: FluxoTriagemConfig[]) => void;
}

function listarAcoesCatalogoTriagem(): Array<{ grupo: string; itens: Array<{ nome: string; label: string }> }> {
  return listarGruposCatalogoParaSelect((it) => ({
    nome: it.nome,
    label: `${it.nome} [${it.categoria}]`,
  }));
}

/**
 * Modal de configuração discriminada dos fluxos da Triagem (paridade com `triagem_rotina.js`).
 */
export function abrirModalConfigTriagem(opts: AbrirModalConfigTriagemOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;

  let fluxosState = carregarCfgTriagem();
  const catalogoActions = listarAcoesCatalogoTriagem();

  const { overlay, fechar } = criarOverlayModal({
    id: MODAL_CONFIG_TRIAGEM_ID,
    raiz,
    zIndex: 2147483647,
    backgroundAlpha: '.58',
  });

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:720px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const tit = document.createElement('div');
  tit.textContent = '🧭 Rotina Triagem — Fluxos e Ações Configuráveis';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:9px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
  const infoTop = document.createElement('div');
  infoTop.textContent =
    'Etapa 1 (Leitura da Petição Inicial + Geração do Relatório) é sempre automática. Configure abaixo os estágios de cada fluxo.';
  infoTop.style.cssText = 'font:11px system-ui;color:#475569;flex:1;';
  const btnCopiar = document.createElement('button');
  btnCopiar.type = 'button';
  btnCopiar.textContent = '📋 Copiar último relatório';
  btnCopiar.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#0f172a;font:600 11px system-ui;cursor:pointer;';
  btnCopiar.onclick = () => copiarRelatorioTriagem();
  const btnReset = document.createElement('button');
  btnReset.type = 'button';
  btnReset.textContent = '↺ Restaurar padrão';
  btnReset.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
  barra.append(infoTop, btnCopiar, btnReset);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;flex:1;';

  function persistir(): void {
    salvarCfgTriagem(fluxosState);
    opts.onChanged?.(fluxosState);
  }

  function renderFluxos(): void {
    listaEl.replaceChildren();

    const detVinculos = document.createElement('details');
    detVinculos.open = true;
    detVinculos.style.cssText = 'border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;padding:8px 10px;';
    const sumVinculos = document.createElement('summary');
    sumVinculos.textContent = '🔗 Botões do seu catálogo usados nas etapas automáticas (Despacho, PEC e Movimento)';
    sumVinculos.style.cssText = 'cursor:pointer;font:700 12px system-ui;color:#0f172a;margin-bottom:6px;';
    detVinculos.append(
      sumVinculos,
      criarSecaoVinculosModulo({
        moduloId: 'robo_triagem',
        titulo: 'Escolha os botões da Triagem',
        descricao:
          'Variantes de seg/ter/sex são opcionais e herdam automaticamente o botão principal se deixadas em Automático.',
      }),
    );
    listaEl.appendChild(detVinculos);

    // Textos editáveis dos comentários GIGS extras da citação (todos domicílio / misto / todos correio)
    const detCitTxt = document.createElement('details');
    detCitTxt.style.cssText = 'border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;padding:8px 10px;';
    const sumCitTxt = document.createElement('summary');
    sumCitTxt.textContent = '💬 Comentários GIGS da Citação (Domicílio / Misto / Correio)';
    sumCitTxt.style.cssText = 'cursor:pointer;font:700 12px system-ui;color:#0f172a;';
    const citCfgAtual = carregarCfgCitacaoTriagem();
    const gridCit = document.createElement('div');
    gridCit.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-top:8px;';
    const mkInpCit = (rotulo: string, chave: keyof ConfigCitacaoTriagemUsuario, placeholder: string) => {
      const wrap = document.createElement('label');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:3px;font:600 11px system-ui;color:#334155;';
      const sp = document.createElement('span');
      sp.textContent = rotulo;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = citCfgAtual[chave];
      inp.placeholder = placeholder;
      inp.style.cssText = 'padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font:12px system-ui;background:#fff;';
      inp.addEventListener('change', () => {
        citCfgAtual[chave] = inp.value;
        salvarCfgCitacaoTriagem(citCfgAtual);
      });
      wrap.append(sp, inp);
      return wrap;
    };
    gridCit.append(
      mkInpCit('Todos Domicílio', 'todosDomicilio', 'Padrão: assinar'),
      mkInpCit('Misto (Domicílio + Correio)', 'mistoDomicilioCorreio', 'Ex.: Responsável - citação'),
      mkInpCit('Todos Correio', 'todosCorreio', 'Padrão: Citação'),
    );
    detCitTxt.append(sumCitTxt, gridCit);
    listaEl.appendChild(detCitTxt);

    for (const fl of fluxosState) {
      const card = document.createElement('div');
      card.style.cssText = `border:1px solid #cbd5e1;border-left:5px solid ${fl.cor || '#1d4ed8'};border-radius:8px;background:#fff;padding:9px 11px;display:flex;flex-direction:column;gap:7px;`;

      const top = document.createElement('div');
      top.style.cssText = 'display:flex;align-items:center;gap:7px;flex-wrap:wrap;';

      const cbFl = document.createElement('input');
      cbFl.type = 'checkbox';
      cbFl.checked = fl.ativo !== false;
      cbFl.title = 'Ativar/desativar execução automática deste fluxo';
      cbFl.style.cssText = 'cursor:pointer;';
      cbFl.onchange = () => {
        fl.ativo = cbFl.checked;
        persistir();
      };

      const nmFl = document.createElement('div');
      nmFl.textContent = fl.titulo;
      nmFl.style.cssText = 'font:700 12.5px system-ui;color:#0f172a;';

      const badgeDif = document.createElement('span');
      badgeDif.textContent = fl.diferencial;
      badgeDif.style.cssText = `font:600 10.5px system-ui;padding:2px 7px;border-radius:999px;background:#f1f5f9;color:${fl.cor || '#334155'};border:1px solid #e2e8f0;`;

      const btnAdd = document.createElement('button');
      btnAdd.type = 'button';
      btnAdd.textContent = '➕ Ação';
      btnAdd.style.cssText =
        'margin-left:auto;padding:3px 8px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 10.5px system-ui;cursor:pointer;';
      btnAdd.onclick = () => {
        fl.estagios.push({ tipo: 'tri_comentario', ativo: true });
        persistir();
        renderFluxos();
      };

      top.append(cbFl, nmFl, badgeDif, btnAdd);

      const fixo = document.createElement('div');
      fixo.textContent = '🔒 1. Leitura da Petição Inicial + Geração do Relatório (sempre automático)';
      fixo.style.cssText =
        'font:600 11px system-ui;color:#1d4ed8;background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:5px 8px;';

      const caixa = document.createElement('div');
      caixa.style.cssText =
        'display:flex;flex-direction:column;gap:5px;padding:6px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;';

      fl.estagios.forEach((est, eIdx) => {
        const rowE = document.createElement('div');
        rowE.style.cssText = 'display:flex;align-items:center;gap:6px;';

        const cbE = document.createElement('input');
        cbE.type = 'checkbox';
        cbE.checked = est.ativo !== false;
        cbE.style.cssText = 'cursor:pointer;';
        cbE.onchange = () => {
          est.ativo = cbE.checked;
          persistir();
        };

        const num = document.createElement('span');
        num.textContent = `${eIdx + 2}.`;
        num.style.cssText = 'font:700 11px system-ui;color:#64748b;min-width:16px;';

        const sel = document.createElement('select');
        sel.style.cssText = 'flex:1;padding:5px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

        const ogNat = document.createElement('optgroup');
        ogNat.label = '🧭 Etapas Nativas da Triagem';
        for (const nat of ETAPAS_NATIVAS_TRIAGEM) {
          const o = document.createElement('option');
          o.value = JSON.stringify({ tipo: nat.tipo });
          o.textContent = nat.label;
          if (est.tipo === nat.tipo) o.selected = true;
          ogNat.appendChild(o);
        }
        sel.appendChild(ogNat);

        for (const g of catalogoActions) {
          const og = document.createElement('optgroup');
          og.label = g.grupo;
          for (const it of g.itens) {
            const o = document.createElement('option');
            o.value = JSON.stringify({ tipo: 'pjeaction', acaoNome: it.nome });
            o.textContent = it.label;
            if (est.tipo === 'pjeaction' && est.acaoNome === it.nome) o.selected = true;
            og.appendChild(o);
          }
          sel.appendChild(og);
        }

        sel.onchange = () => {
          try {
            const parsed = JSON.parse(sel.value) as { tipo: TipoEstagioTriagem; acaoNome?: string };
            est.tipo = parsed.tipo;
            if (parsed.acaoNome) est.acaoNome = parsed.acaoNome;
            else delete est.acaoNome;
            persistir();
          } catch {
            // ignorado
          }
        };

        const btnRem = document.createElement('button');
        btnRem.type = 'button';
        btnRem.textContent = '✕';
        btnRem.title = 'Remover estágio';
        btnRem.style.cssText =
          'padding:3px 7px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;font:700 11px system-ui;cursor:pointer;';
        btnRem.onclick = () => {
          fl.estagios.splice(eIdx, 1);
          persistir();
          renderFluxos();
        };

        rowE.append(cbE, num, sel, btnRem);
        caixa.appendChild(rowE);
      });

      card.append(top, fixo, caixa);
      listaEl.appendChild(card);
    }
  }

  btnReset.onclick = () => {
    if (
      typeof globalThis.confirm === 'function' &&
      !globalThis.confirm('Restaurar todos os fluxos e estágios padrão da Triagem?')
    ) {
      return;
    }
    fluxosState = resetarCfgTriagem();
    renderFluxos();
    opts.onChanged?.(fluxosState);
    mostrarToast('↺ Fluxos padrão da Triagem restaurados.', { tipo: 'info', duracaoMs: 2800 });
  };

  btnX.onclick = fechar;

  renderFluxos();
  dlg.append(hdr, barra, listaEl);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
