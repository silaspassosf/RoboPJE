import type { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { normalizarTexto } from '@/core/http/pje-client';

export type ResultadoDialogRascunhoAto =
  | { tipo: 'substituir'; acao: AcaoBotaoItem }
  | { tipo: 'cancelar_conclusao' }
  | { tipo: 'fechar' };

export interface OpcoesDialogRascunhoAto {
  grupos: readonly GrupoAcoes[];
  resumoRascunhos: string[];
  shadowRoot?: ShadowRoot | null;
}

interface CandidatoSubstituicao {
  acao: AcaoBotaoItem;
  grupoNome: string;
  subtitulo: string;
  buscaNorm: string;
}

const DIALOG_ID = 'robopje-rascunho-ato-dialog';
const STYLE_ID = 'robopje-rascunho-ato-dialog-style';

function coletarAcoesSubstituicao(grupos: readonly GrupoAcoes[]): CandidatoSubstituicao[] {
  const lista: CandidatoSubstituicao[] = [];
  const vistos = new Set<string>();
  for (const g of grupos) {
    for (const item of g.itens) {
      if (item.tipo !== 'acao') continue;
      if (item.categoria !== 'despacho' && item.categoria !== 'peticao') continue;
      if (vistos.has(item.id)) continue;
      vistos.add(item.id);
      const p = item.payload ?? {};
      const conclusao = String(p.conclusao ?? '').trim();
      const modelo = String(p.modelo ?? '').trim();
      const subtitulo = [conclusao, modelo].filter(Boolean).join(' • ');
      lista.push({
        acao: item,
        grupoNome: g.nome,
        subtitulo,
        buscaNorm: normalizarTexto(`${item.nome} ${g.nome} ${conclusao} ${modelo}`),
      });
    }
  }
  return lista;
}

function garantirEstilos(root: ShadowRoot | HTMLElement): void {
  const container = root instanceof ShadowRoot ? root : document.head;
  if (container.querySelector(`#${STYLE_ID}`)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    #${DIALOG_ID} {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      background: rgba(15, 23, 42, 0.56);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    #${DIALOG_ID} .rp-card {
      width: min(460px, 95vw);
      max-height: 82vh;
      background: #0f172a;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 12px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    #${DIALOG_ID} .rp-head {
      padding: 12px 14px 10px;
      border-bottom: 1px solid #1e293b;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    #${DIALOG_ID} .rp-title {
      font-size: 14px;
      font-weight: 700;
      color: #f8fafc;
      margin: 0;
    }
    #${DIALOG_ID} .rp-sub {
      font-size: 11.5px;
      color: #94a3b8;
      margin: 3px 0 0;
      line-height: 1.35;
    }
    #${DIALOG_ID} .rp-close {
      background: transparent;
      border: 1px solid #334155;
      color: #cbd5e1;
      border-radius: 6px;
      cursor: pointer;
      padding: 3px 8px;
      font-size: 12px;
    }
    #${DIALOG_ID} .rp-close:hover {
      background: #1e293b;
    }
    #${DIALOG_ID} .rp-body {
      padding: 10px 14px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow: hidden;
    }
    #${DIALOG_ID} .rp-cancel-btn {
      width: 100%;
      padding: 9px 12px;
      border-radius: 8px;
      border: 1px solid #b91c1c;
      background: #7f1d1d;
      color: #fef2f2;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    #${DIALOG_ID} .rp-cancel-btn:hover {
      background: #991b1b;
    }
    #${DIALOG_ID} .rp-search {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid #334155;
      background: #1e293b;
      color: #f8fafc;
      font-size: 13px;
      outline: none;
    }
    #${DIALOG_ID} .rp-search:focus {
      border-color: #38bdf8;
    }
    #${DIALOG_ID} .rp-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      overflow-y: auto;
      max-height: 300px;
      padding-right: 2px;
    }
    #${DIALOG_ID} .rp-item {
      width: 100%;
      text-align: left;
      background: #1e293b;
      border: 1px solid #334155;
      color: #f1f5f9;
      border-radius: 8px;
      padding: 7px 10px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    #${DIALOG_ID} .rp-item:hover,
    #${DIALOG_ID} .rp-item:focus-visible {
      background: #0c4a6e;
      border-color: #38bdf8;
      outline: none;
    }
    #${DIALOG_ID} .rp-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12.5px;
      font-weight: 600;
    }
    #${DIALOG_ID} .rp-badge {
      font-size: 10.5px;
      font-weight: 500;
      color: #93c5fd;
      background: rgba(30, 58, 138, 0.5);
      border-radius: 999px;
      padding: 1px 7px;
      white-space: nowrap;
    }
    #${DIALOG_ID} .rp-item-sub {
      font-size: 11px;
      color: #94a3b8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${DIALOG_ID} .rp-empty {
      padding: 14px 8px;
      text-align: center;
      font-size: 12px;
      color: #94a3b8;
    }
  `;
  container.appendChild(st);
}

/**
 * Abre uma pequena dialog para o usuário decidir o que fazer com um rascunho
 * de ato judicial (Despacho / Decisão / Sentença):
 * - Apenas Cancelar conclusão; ou
 * - Escolher uma ação de substituição (com busca em tempo real).
 */
export function abrirDialogSubstituirRascunhoAto(
  opts: OpcoesDialogRascunhoAto,
): Promise<ResultadoDialogRascunhoAto> {
  return new Promise((resolve) => {
    const mountRoot: ShadowRoot | HTMLElement = opts.shadowRoot ?? document.body;
    mountRoot.querySelector(`#${DIALOG_ID}`)?.remove();
    garantirEstilos(mountRoot);

    const candidatos = coletarAcoesSubstituicao(opts.grupos);

    const overlay = document.createElement('div');
    overlay.id = DIALOG_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Substituir rascunho ou cancelar conclusão');

    const card = document.createElement('div');
    card.className = 'rp-card';

    const head = document.createElement('div');
    head.className = 'rp-head';

    const headText = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'rp-title';
    title.textContent = '⚖️ Rascunho de Ato Judicial';

    const sub = document.createElement('p');
    sub.className = 'rp-sub';
    const resumo = opts.resumoRascunhos.filter(Boolean).join(', ') || 'Despacho / Decisão / Sentença';
    sub.textContent = `Detectado: ${resumo}. Escolha a ação de substituição ou apenas cancele a conclusão.`;

    headText.append(title, sub);

    const btnFechar = document.createElement('button');
    btnFechar.type = 'button';
    btnFechar.className = 'rp-close';
    btnFechar.textContent = '✕';
    btnFechar.title = 'Fechar (Esc)';

    head.append(headText, btnFechar);

    const body = document.createElement('div');
    body.className = 'rp-body';

    const btnCancelarConclusao = document.createElement('button');
    btnCancelarConclusao.type = 'button';
    btnCancelarConclusao.className = 'rp-cancel-btn';
    btnCancelarConclusao.dataset.role = 'apenas-cancelar-conclusao';
    btnCancelarConclusao.innerHTML =
      '<span>🚫 Apenas Cancelar conclusão</span><span style="font-size:11px;opacity:.85;">Voltar à Análise</span>';

    const inputBusca = document.createElement('input');
    inputBusca.type = 'search';
    inputBusca.className = 'rp-search';
    inputBusca.dataset.role = 'busca-substituicao';
    inputBusca.placeholder = '🔎 Buscar ação de substituição (Despacho, Decisão, Sentença...)';
    inputBusca.autocomplete = 'off';

    const listaEl = document.createElement('div');
    listaEl.className = 'rp-list';

    let filtrados: CandidatoSubstituicao[] = candidatos;

    let finalizado = false;
    function fechar(res: ResultadoDialogRascunhoAto): void {
      if (finalizado) return;
      finalizado = true;
      document.removeEventListener('keydown', onKeyDown, true);
      overlay.remove();
      resolve(res);
    }

    function renderLista(termo: string): void {
      const q = normalizarTexto(termo);
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      filtrados = tokens.length
        ? candidatos.filter((c) => tokens.every((tk) => c.buscaNorm.includes(tk)))
        : candidatos;

      listaEl.replaceChildren();
      if (filtrados.length === 0) {
        const vazio = document.createElement('div');
        vazio.className = 'rp-empty';
        vazio.textContent = 'Nenhuma ação de ato judicial encontrada para a busca.';
        listaEl.appendChild(vazio);
        return;
      }

      for (const item of filtrados.slice(0, 60)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rp-item';
        btn.dataset.acaoId = item.acao.id;

        const top = document.createElement('div');
        top.className = 'rp-item-top';
        const nomeSpan = document.createElement('span');
        nomeSpan.textContent = item.acao.nome;
        const badge = document.createElement('span');
        badge.className = 'rp-badge';
        badge.textContent = item.grupoNome;
        top.append(nomeSpan, badge);
        btn.appendChild(top);

        if (item.subtitulo) {
          const subEl = document.createElement('div');
          subEl.className = 'rp-item-sub';
          subEl.textContent = item.subtitulo;
          btn.appendChild(subEl);
        }

        btn.addEventListener('click', () => {
          fechar({ tipo: 'substituir', acao: item.acao });
        });
        listaEl.appendChild(btn);
      }
    }

    function onKeyDown(ev: KeyboardEvent): void {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        fechar({ tipo: 'fechar' });
      }
    }

    inputBusca.addEventListener('input', () => renderLista(inputBusca.value));
    inputBusca.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && filtrados.length > 0) {
        ev.preventDefault();
        fechar({ tipo: 'substituir', acao: filtrados[0]!.acao });
      }
    });

    btnCancelarConclusao.addEventListener('click', () => fechar({ tipo: 'cancelar_conclusao' }));
    btnFechar.addEventListener('click', () => fechar({ tipo: 'fechar' }));
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) fechar({ tipo: 'fechar' });
    });

    document.addEventListener('keydown', onKeyDown, true);

    renderLista('');
    body.append(btnCancelarConclusao, inputBusca, listaEl);
    card.append(head, body);
    overlay.appendChild(card);
    mountRoot.appendChild(overlay);

    setTimeout(() => inputBusca.focus(), 0);
  });
}
