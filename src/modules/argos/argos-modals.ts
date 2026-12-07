import { normalizarTexto } from '@/core/http/pje-client';
import { apenasDigitos, escapeHtml as escaparHtml } from '@/core/utils/formatacao';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import type {
  ConvenioArgos,
  ParteAlvoArgos,
  ResultadoReaproveitamentosArgos,
  TarefaAvaliadaArt131,
} from './index';
import type { GerarPdfsPorEmpresaResultado, TarefaPoupaPdf } from './poupa-pdf';

export interface ParteSelecaoArgos extends ParteAlvoArgos {
  polo: 'ATIVO' | 'PASSIVO';
}

export interface PartesPorPoloArgos {
  ativo: ParteAlvoArgos[];
  passivo: ParteAlvoArgos[];
}

export interface EscolhaPartesArgos {
  poloSelecionado: 'ATIVO' | 'PASSIVO';
  selecionadas: ParteSelecaoArgos[];
  ativo: ParteSelecaoArgos[];
  passivo: ParteSelecaoArgos[];
}

export interface OverlayProgressoPoupaHandle {
  atualizar: (texto: string, detalhe?: string) => void;
  concluir: (texto: string, corBorda?: string, linhasDetalhe?: string | string[]) => void;
  fechar: () => void;
}

export interface DadosModalRevisaoArgos {
  numero: string;
  valor: number | null;
  ativo: ParteAlvoArgos[];
  passivo: ParteAlvoArgos[];
  docsAlvo?: string[] | null;
  poloAlvo?: 'ATIVO' | 'PASSIVO';
  conveniosExcluidos?: string[];
  convenios: ConvenioArgos[];
  apiExpedicaoHabilitada?: boolean;
}

export interface ResultadoModalRevisaoArgos {
  modo: 'classico' | 'api';
  ativoEscolhido: ParteAlvoArgos | null;
  valor: number;
  executados: ParteAlvoArgos[];
  conveniosSelecionados: Array<{ id: number | null; nome: string }>;
  conveniosExcluidos: string[];
  sigilo: boolean;
  limparGigs: boolean;
}

export function formatarDocBrArgos(doc: unknown): string {
  const d = apenasDigitos(doc);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d || 'sem documento';
}

export function formatarMoedaBrArgos(n: number | null | undefined): string {
  if (!n || !Number.isFinite(Number(n))) return '';
  return Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function valorParaNumeroArgos(v: unknown): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v).trim().replace(/R\$\s*/g, '');
  if (!s) return 0;
  if (!s.includes(',') && /^\d+(\.\d+)?$/.test(s)) return parseFloat(s) || 0;
  const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function formatarDataCurtaIso(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('pt-BR');
}

const ARGOS_MODALS_CSS = `
#pjetools-argos-partes-overlay {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(0, 0, 0, .58);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 13px;
}
#pjetools-argos-poupa-status {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: 2147483647;
  width: 360px;
  max-width: 92vw;
  background: #0f172a;
  color: #e2e8f0;
  border: 1px solid #334155;
  border-left: 4px solid #7c3aed;
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, .45);
  padding: 12px 14px;
  font-family: system-ui, -apple-system, sans-serif;
  font-size: 12px;
  line-height: 1.4;
}
#pjetools-argos-poupa-modal {
  position: fixed;
  inset: 24px;
  z-index: 2147483647;
  background: #111827;
  color: #f3f4f6;
  border: 1px solid #374151;
  border-radius: 10px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, .6);
  display: flex;
  flex-direction: column;
  font-family: system-ui, sans-serif;
  font-size: 13px;
  overflow: hidden;
}
#pjetools-argos-revisao-modal {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, .62);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-family: system-ui, -apple-system, sans-serif;
}
`;

function resolverContainerMount(shadowRoot?: ShadowRoot | null): HTMLElement | ShadowRoot {
  return shadowRoot ?? document.body;
}

function garantirEstiloArgos(shadowRoot?: ShadowRoot | null): void {
  injetarEstiloUnico('rp-argos-modals', ARGOS_MODALS_CSS, shadowRoot ?? document);
}

/**
 * Abre modal para o usuário escolher as partes alvo da pesquisa com exclusão mútua entre polos:
 * marcar qualquer parte de um polo desmarca automaticamente todas as partes do outro polo.
 */
export function abrirDialogoPartesArgos(
  partes: PartesPorPoloArgos,
  titulo = 'Argos — Selecionar Partes',
  shadowRoot?: ShadowRoot | null,
): Promise<EscolhaPartesArgos | null> {
  return new Promise((resolve) => {
    garantirEstiloArgos(shadowRoot);
    const mount = resolverContainerMount(shadowRoot);
    const prev = mount.querySelector('#pjetools-argos-partes-overlay');
    if (prev) prev.remove();

    const passivo: ParteSelecaoArgos[] = (partes.passivo ?? []).map((p) => ({
      nome: String(p.nome || '').trim(),
      documento: apenasDigitos(p.documento),
      polo: 'PASSIVO',
    }));
    const ativo: ParteSelecaoArgos[] = (partes.ativo ?? []).map((p) => ({
      nome: String(p.nome || '').trim(),
      documento: apenasDigitos(p.documento),
      polo: 'ATIVO',
    }));

    const overlay = document.createElement('div');
    overlay.id = 'pjetools-argos-partes-overlay';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.58);display:flex;' +
      'align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;font-size:13px;';

    const card = document.createElement('div');
    card.style.cssText =
      'width:min(560px,92vw);max-height:85vh;background:#111827;color:#f3f4f6;' +
      'border:1px solid #374151;border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.6);' +
      'display:flex;flex-direction:column;overflow:hidden;';

    const renderGrupo = (lista: ParteSelecaoArgos[], polo: 'ATIVO' | 'PASSIVO', checkedDefault: boolean) => {
      if (!lista.length) {
        return '<div style="color:#9ca3af;font-size:12px;padding:4px 0;">Nenhuma parte encontrada neste polo.</div>';
      }
      return lista
        .map(
          (p, idx) => `
          <label style="display:flex;align-items:flex-start;gap:8px;padding:6px 8px;border-radius:6px;cursor:pointer;background:#1f2937;margin-bottom:5px;">
            <input type="checkbox" class="ap-chk-parte" data-polo="${polo}" data-idx="${idx}" ${checkedDefault ? 'checked' : ''} style="margin-top:2px;" />
            <div style="flex:1;min-width:0;">
              <div style="font-weight:600;word-break:break-word;">${escaparHtml(p.nome || '(Sem nome)')}</div>
              <div style="color:#9ca3af;font-size:11px;">${escaparHtml(formatarDocBrArgos(p.documento))}</div>
            </div>
          </label>`,
        )
        .join('');
    };

    card.innerHTML = `
      <div style="padding:12px 16px;background:#1f2937;border-bottom:1px solid #374151;display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:14px;">${escaparHtml(titulo)}</strong>
        <button id="ap-btn-x" type="button" style="background:transparent;border:none;color:#9ca3af;font-size:18px;cursor:pointer;line-height:1;">&times;</button>
      </div>
      <div style="padding:10px 16px;background:#182030;border-bottom:1px solid #374151;color:#fbbf24;font-size:12px;">
        Selecione apenas um polo por vez. Marcar o Reclamante desmarca automaticamente as Reclamadas (e vice-versa).
      </div>
      <div style="padding:12px 16px;overflow:auto;flex:1;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#60a5fa;font-weight:700;margin-bottom:6px;">
          Polo Passivo — Reclamadas (${passivo.length})
        </div>
        ${renderGrupo(passivo, 'PASSIVO', true)}
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#34d399;font-weight:700;margin:12px 0 6px;">
          Polo Ativo — Reclamantes (${ativo.length})
        </div>
        ${renderGrupo(ativo, 'ATIVO', false)}
      </div>
      <div style="padding:12px 16px;background:#1f2937;border-top:1px solid #374151;display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <span id="ap-resumo-sel" style="color:#9ca3af;font-size:12px;"></span>
        <div style="display:flex;gap:8px;">
          <button id="ap-btn-cancel" type="button" style="padding:6px 12px;background:#374151;color:#f3f4f6;border:none;border-radius:6px;cursor:pointer;">Cancelar</button>
          <button id="ap-btn-ok" type="button" style="padding:6px 14px;background:#6f42c1;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Confirmar</button>
        </div>
      </div>
    `;

    overlay.appendChild(card);
    mount.appendChild(overlay);

    const chks = Array.from(card.querySelectorAll<HTMLInputElement>('.ap-chk-parte'));
    const btnOk = card.querySelector<HTMLButtonElement>('#ap-btn-ok')!;
    const resumoEl = card.querySelector<HTMLSpanElement>('#ap-resumo-sel')!;

    const atualizarEstado = () => {
      const marcados = chks.filter((c) => c.checked);
      const polo = marcados[0]?.dataset.polo ?? null;
      btnOk.disabled = marcados.length === 0;
      btnOk.style.opacity = marcados.length ? '1' : '0.45';
      resumoEl.textContent = marcados.length
        ? `${marcados.length} parte(s) — Polo ${polo}`
        : 'Nenhuma parte selecionada';
    };

    for (const chk of chks) {
      chk.addEventListener('change', () => {
        if (chk.checked) {
          const meuPolo = chk.dataset.polo;
          for (const outro of chks) {
            if (outro.dataset.polo !== meuPolo) {
              outro.checked = false;
            }
          }
        }
        atualizarEstado();
      });
    }

    let fechado = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar(null);
    };
    const fechar = (resultado: EscolhaPartesArgos | null) => {
      if (fechado) return;
      fechado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(resultado);
    };

    document.addEventListener('keydown', onKey);
    card.querySelector('#ap-btn-x')?.addEventListener('click', () => fechar(null));
    card.querySelector('#ap-btn-cancel')?.addEventListener('click', () => fechar(null));
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) fechar(null);
    });

    btnOk.addEventListener('click', () => {
      const marcados = chks.filter((c) => c.checked);
      if (!marcados.length) return;
      const poloSelecionado = (marcados[0]?.dataset.polo === 'ATIVO' ? 'ATIVO' : 'PASSIVO') as
        | 'ATIVO'
        | 'PASSIVO';
      const selecionadas = marcados
        .map((c) => {
          const idx = Number(c.dataset.idx);
          return poloSelecionado === 'PASSIVO' ? passivo[idx] : ativo[idx];
        })
        .filter((p): p is ParteSelecaoArgos => Boolean(p));
      fechar({ poloSelecionado, selecionadas, ativo, passivo });
    });

    atualizarEstado();
  });
}

/**
 * Overlay compacto de progresso no canto inferior direito para o fluxo Poupa Convênios.
 */
export function criarOverlayProgressoPoupa(
  titulo = 'Argos Poupa (Art. 131 CNC)',
  shadowRoot?: ShadowRoot | null,
): OverlayProgressoPoupaHandle {
  garantirEstiloArgos(shadowRoot);
  const mount = resolverContainerMount(shadowRoot);
  const prev = mount.querySelector('#pjetools-argos-poupa-status');
  if (prev) prev.remove();

  const box = document.createElement('div');
  box.id = 'pjetools-argos-poupa-status';
  box.style.cssText =
    'position:fixed;bottom:24px;right:24px;z-index:2147483647;width:360px;max-width:92vw;' +
    'background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-left:4px solid #7c3aed;' +
    'border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.45);padding:12px 14px;' +
    'font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.4;';

  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
      <strong style="color:#c4b5fd;font-size:13px;">⚖️ ${escaparHtml(titulo)}</strong>
      <button id="ap-prog-close" type="button" style="display:none;padding:2px 8px;background:#334155;color:#e2e8f0;border:none;border-radius:4px;cursor:pointer;font-size:11px;">Fechar</button>
    </div>
    <div id="ap-prog-msg" style="color:#f8fafc;">⏳ Iniciando buscas...</div>
    <div id="ap-prog-detalhe" style="margin-top:6px;color:#94a3b8;font-size:11px;"></div>
  `;
  mount.appendChild(box);

  const msgEl = box.querySelector<HTMLDivElement>('#ap-prog-msg');
  const detEl = box.querySelector<HTMLDivElement>('#ap-prog-detalhe');
  const closeBtn = box.querySelector<HTMLButtonElement>('#ap-prog-close');
  closeBtn?.addEventListener('click', () => box.remove());

  return {
    atualizar(texto: string, detalhe?: string) {
      if (msgEl) msgEl.textContent = texto;
      if (detEl && detalhe !== undefined) detEl.textContent = detalhe;
    },
    concluir(texto: string, corBorda = '#10b981', linhasDetalhe?: string | string[]) {
      box.style.borderLeftColor = corBorda;
      if (msgEl) msgEl.textContent = texto;
      if (detEl) {
        if (Array.isArray(linhasDetalhe) && linhasDetalhe.length) {
          detEl.innerHTML = linhasDetalhe.map((l) => `<div>• ${escaparHtml(l)}</div>`).join('');
        } else if (typeof linhasDetalhe === 'string') {
          detEl.textContent = linhasDetalhe;
        }
      }
      if (closeBtn) closeBtn.style.display = 'inline-block';
    },
    fechar() {
      box.remove();
    },
  };
}

/**
 * Tabela interativa de revisão dos resultados do Poupa Convênios com filtros e geração de PDFs.
 */
export function renderizarModalResultadosPoupa(
  numeroProcesso: string,
  resultado: ResultadoReaproveitamentosArgos,
  onGerarPdfs: (
    selecionadas: TarefaPoupaPdf[],
    separarPosNeg: boolean,
    onStatus: (msg: string) => void,
  ) => Promise<GerarPdfsPorEmpresaResultado>,
  shadowRoot?: ShadowRoot | null,
): HTMLElement {
  garantirEstiloArgos(shadowRoot);
  const mount = resolverContainerMount(shadowRoot);
  const prev = mount.querySelector('#pjetools-argos-poupa-modal');
  if (prev) prev.remove();

  const modal = document.createElement('div');
  modal.id = 'pjetools-argos-poupa-modal';
  modal.style.cssText =
    'position:fixed;inset:24px;z-index:2147483647;background:#111827;color:#f3f4f6;' +
    'border:1px solid #374151;border-radius:10px;box-shadow:0 20px 60px rgba(0,0,0,.6);' +
    'display:flex;flex-direction:column;font-family:system-ui,sans-serif;font-size:13px;overflow:hidden;';

  const todasAvaliadas: TarefaAvaliadaArt131[] = [
    ...resultado.elegiveisArt131,
    ...resultado.expiradasOuExcluidas,
  ];
  const docsUnicos = Array.from(new Set(todasAvaliadas.map((x) => x.documentoExecutado)));
  const convUnicos = Array.from(new Set(todasAvaliadas.map((x) => x.rotuloTarefa))).sort();
  const selecionadasIds = new Set<number>(
    resultado.elegiveisArt131
      .map((x) => x.idTarefa)
      .filter((id): id is number => typeof id === 'number'),
  );

  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#1f2937;border-bottom:1px solid #374151;gap:12px;">
      <div>
        <strong style="font-size:14px;">Argos Poupa Convênios (Art. 131 CNC)</strong>
        <span style="margin-left:10px;color:#9ca3af;">Processo ${escaparHtml(numeroProcesso)}</span>
        <span style="margin-left:10px;color:#34d399;">Elegíveis: ${resultado.elegiveisArt131.length}</span>
        <span style="margin-left:10px;color:#60a5fa;">Total API: ${resultado.todos.length}/${resultado.totalRegistros}</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button id="ap-btn-pdf-sep" type="button" style="padding:6px 12px;background:#059669;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600;">PDFs por Empresa (Pos/Neg) (${selecionadasIds.size})</button>
        <button id="ap-btn-pdf-uni" type="button" style="padding:6px 10px;background:#0d9488;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600;">1 PDF/Empresa (${selecionadasIds.size})</button>
        <button id="ap-btn-close" type="button" style="padding:6px 10px;background:#dc2626;color:#fff;border:none;border-radius:5px;cursor:pointer;">Fechar</button>
      </div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:10px;padding:10px 16px;background:#182030;border-bottom:1px solid #374151;align-items:center;">
      <label>Modo:
        <select id="ap-f-modo" style="background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;padding:3px 6px;">
          <option value="art131">Elegíveis Art. 131 CNC (${resultado.elegiveisArt131.length})</option>
          <option value="todos">Todas (${todasAvaliadas.length})</option>
        </select>
      </label>
      <label>Parte:
        <select id="ap-f-doc" style="background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;padding:3px 6px;">
          <option value="">Todas (${docsUnicos.length})</option>
          ${docsUnicos.map((d) => `<option value="${escaparHtml(d)}">${escaparHtml(d)}</option>`).join('')}
        </select>
      </label>
      <label>Tarefa:
        <select id="ap-f-tarefa" style="background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;padding:3px 6px;">
          <option value="">Todas</option>
          ${convUnicos.map((c) => `<option value="${escaparHtml(c)}">${escaparHtml(c)}</option>`).join('')}
        </select>
      </label>
      <label>Resultado:
        <select id="ap-f-res" style="background:#111827;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;padding:3px 6px;">
          <option value="">Todos</option>
          <option value="pos">Positivo</option>
          <option value="neg">Negativo</option>
        </select>
      </label>
      <button id="ap-btn-sel-vis" type="button" style="padding:4px 8px;background:#374151;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;cursor:pointer;">Marcar visíveis</button>
      <button id="ap-btn-limpar-sel" type="button" style="padding:4px 8px;background:#374151;color:#f3f4f6;border:1px solid #4b5563;border-radius:4px;cursor:pointer;">Limpar</button>
      <span id="ap-f-count" style="margin-left:auto;color:#9ca3af;"></span>
    </div>
    <div id="ap-status-bar" style="display:none;padding:8px 16px;background:#0f172a;color:#93c5fd;border-bottom:1px solid #374151;font-size:12px;"></div>
    <div style="flex:1;overflow:auto;">
      <table style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead style="position:sticky;top:0;background:#1f2937;">
          <tr>
            <th style="text-align:center;padding:7px 8px;border-bottom:1px solid #374151;width:32px;">✓</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">ID</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Parte / Doc</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Tarefa</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Data</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Art. 131</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Resultado</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Anexo</th>
            <th style="text-align:left;padding:7px 8px;border-bottom:1px solid #374151;">Origem / Vara</th>
          </tr>
        </thead>
        <tbody id="ap-tbody"></tbody>
      </table>
    </div>
  `;

  mount.appendChild(modal);

  const selModo = modal.querySelector<HTMLSelectElement>('#ap-f-modo')!;
  const selDoc = modal.querySelector<HTMLSelectElement>('#ap-f-doc')!;
  const selTarefa = modal.querySelector<HTMLSelectElement>('#ap-f-tarefa')!;
  const selRes = modal.querySelector<HTMLSelectElement>('#ap-f-res')!;
  const tbody = modal.querySelector<HTMLTableSectionElement>('#ap-tbody')!;
  const countEl = modal.querySelector<HTMLSpanElement>('#ap-f-count')!;
  const btnPdfSep = modal.querySelector<HTMLButtonElement>('#ap-btn-pdf-sep')!;
  const btnPdfUni = modal.querySelector<HTMLButtonElement>('#ap-btn-pdf-uni')!;
  const statusBar = modal.querySelector<HTMLDivElement>('#ap-status-bar')!;

  let filtradosAtuais: TarefaAvaliadaArt131[] = [];

  const atualizarContadores = () => {
    btnPdfSep.textContent = `PDFs por Empresa (Pos/Neg) (${selecionadasIds.size})`;
    btnPdfUni.textContent = `1 PDF/Empresa (${selecionadasIds.size})`;
  };

  const atualizarTabela = () => {
    const base = selModo.value === 'art131' ? resultado.elegiveisArt131 : todasAvaliadas;
    filtradosAtuais = base.filter((it) => {
      if (selDoc.value && it.documentoExecutado !== selDoc.value) return false;
      if (selTarefa.value && it.rotuloTarefa !== selTarefa.value) return false;
      if (selRes.value === 'pos' && !it.resultadoPositivo) return false;
      if (selRes.value === 'neg' && it.resultadoPositivo) return false;
      return true;
    });

    countEl.textContent = `Exibindo ${filtradosAtuais.length} de ${base.length}`;
    tbody.innerHTML = filtradosAtuais
      .map((it) => {
        const av = it.art131;
        const checked = it.idTarefa !== null && selecionadasIds.has(it.idTarefa);
        return `
          <tr style="border-bottom:1px solid #1f2937;">
            <td style="text-align:center;padding:6px 8px;">
              <input type="checkbox" class="ap-row-chk" data-id="${escaparHtml(it.idTarefa ?? '')}" ${checked ? 'checked' : ''} />
            </td>
            <td style="padding:6px 8px;color:#9ca3af;">${escaparHtml(it.idTarefa ?? '')}</td>
            <td style="padding:6px 8px;">
              <div>${escaparHtml(it.nomeExecutado)}</div>
              <div style="color:#9ca3af;font-size:11px;">${escaparHtml(it.documentoExecutado)}</div>
            </td>
            <td style="padding:6px 8px;color:#93c5fd;">${escaparHtml(it.rotuloTarefa)}</td>
            <td style="padding:6px 8px;white-space:nowrap;">${escaparHtml(formatarDataCurtaIso(it.dataFinalizacao))}</td>
            <td style="padding:6px 8px;color:${av.elegivel ? '#34d399' : '#f59e0b'};font-size:11px;" title="${escaparHtml(av.motivo)}">
              ${av.elegivel ? '✓ ' : '✗ '}${escaparHtml(av.regra)}
            </td>
            <td style="padding:6px 8px;color:${it.resultadoPositivo ? '#34d399' : '#f87171'};font-weight:600;">
              ${it.resultadoPositivo ? 'Positivo' : 'Negativo'}
            </td>
            <td style="padding:6px 8px;">${it.possuiAnexo ? 'Sim' : 'Não'}</td>
            <td style="padding:6px 8px;">
              <div>${escaparHtml(it.numeroProcessoOrigem)}</div>
              <div style="color:#9ca3af;font-size:11px;">${escaparHtml(it.nomeOrgaoJulgador)}</div>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll<HTMLInputElement>('.ap-row-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = Number(chk.dataset.id);
        if (!Number.isFinite(id) || id <= 0) return;
        if (chk.checked) selecionadasIds.add(id);
        else selecionadasIds.delete(id);
        atualizarContadores();
      });
    });
    atualizarContadores();
  };

  [selModo, selDoc, selTarefa, selRes].forEach((el) => el.addEventListener('change', atualizarTabela));

  modal.querySelector('#ap-btn-sel-vis')?.addEventListener('click', () => {
    for (const it of filtradosAtuais) {
      if (typeof it.idTarefa === 'number') selecionadasIds.add(it.idTarefa);
    }
    atualizarTabela();
  });
  modal.querySelector('#ap-btn-limpar-sel')?.addEventListener('click', () => {
    selecionadasIds.clear();
    atualizarTabela();
  });

  const executarGeracao = async (separarPosNeg: boolean) => {
    const selecionadas = todasAvaliadas.filter(
      (t) => typeof t.idTarefa === 'number' && selecionadasIds.has(t.idTarefa),
    );
    if (!selecionadas.length) {
      mostrarToast('Poupa: marque ao menos uma pesquisa antes de gerar os PDFs', { tipo: 'aviso' });
      return;
    }
    btnPdfSep.disabled = true;
    btnPdfUni.disabled = true;
    statusBar.style.display = 'block';
    statusBar.style.color = '#93c5fd';
    try {
      const res = await onGerarPdfs(selecionadas, separarPosNeg, (msg) => {
        statusBar.textContent = msg;
      });
      const nomes = res.arquivos.map((a) => `${a.nomeArquivo} (${a.totalPaginas}p)`).join(' | ');
      statusBar.style.color = '#34d399';
      statusBar.textContent = `Pronto! ${res.totalArquivos} PDF(s): ${nomes}`;
      mostrarToast(`Poupa: ${res.totalArquivos} PDF(s) gerado(s)`, { tipo: 'sucesso' });
    } catch (err) {
      statusBar.style.color = '#f87171';
      statusBar.textContent = `Erro: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      btnPdfSep.disabled = false;
      btnPdfUni.disabled = false;
    }
  };

  btnPdfSep.addEventListener('click', () => void executarGeracao(true));
  btnPdfUni.addEventListener('click', () => void executarGeracao(false));

  let fechadoModal = false;
  const onKeyModal = (e: KeyboardEvent) => {
    if (!modal.isConnected) {
      document.removeEventListener('keydown', onKeyModal);
      return;
    }
    if (e.key === 'Escape') fecharModal();
  };
  const fecharModal = () => {
    if (fechadoModal) return;
    fechadoModal = true;
    document.removeEventListener('keydown', onKeyModal);
    modal.remove();
  };
  document.addEventListener('keydown', onKeyModal);
  modal.querySelector('#ap-btn-close')?.addEventListener('click', fecharModal);

  atualizarTabela();
  return modal;
}

/**
 * Modal de revisão Argos Nova (pré-preenchido via API com pré-checagem do Poupa).
 */
export function abrirModalRevisaoArgos(
  dados: DadosModalRevisaoArgos,
  shadowRoot?: ShadowRoot | null,
): Promise<ResultadoModalRevisaoArgos | null> {
  const excluidosSet = new Set((dados.conveniosExcluidos ?? []).map((c) => normalizarTexto(c)));
  const docsAlvoSet = new Set((dados.docsAlvo ?? []).map(apenasDigitos).filter(Boolean));
  const poloAlvo = dados.poloAlvo ?? 'PASSIVO';
  const partesAlvo = (poloAlvo === 'ATIVO' ? dados.ativo : dados.passivo) ?? [];
  const executados = docsAlvoSet.size
    ? partesAlvo.filter((p) => docsAlvoSet.has(apenasDigitos(p.documento)))
    : partesAlvo;
  const temCpf = executados.some((p) => apenasDigitos(p.documento).length === 11);
  const apiHabilitada = Boolean(dados.apiExpedicaoHabilitada);

  return new Promise((resolve) => {
    garantirEstiloArgos(shadowRoot);
    const mount = resolverContainerMount(shadowRoot);
    const prev = mount.querySelector('#pjetools-argos-revisao-modal');
    if (prev) prev.remove();

    const overlay = document.createElement('div');
    overlay.id = 'pjetools-argos-revisao-modal';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.62);' +
      'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

    const dlg = document.createElement('div');
    dlg.style.cssText =
      'width:580px;max-width:95vw;max-height:90vh;background:#fff;border-radius:12px;' +
      'box-shadow:0 24px 60px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

    const hdr = document.createElement('div');
    hdr.style.cssText =
      'padding:12px 16px;background:#4c1d95;color:#fff;display:flex;align-items:center;justify-content:space-between;';
    const tit = document.createElement('div');
    tit.textContent = `⚖️ Argos Nova — Revisão (${dados.numero})`;
    tit.style.cssText = 'font:700 14px system-ui;';
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText =
      'background:transparent;border:none;color:#e9d5ff;font-size:16px;cursor:pointer;padding:2px 6px;';
    hdr.append(tit, btnX);

    const body = document.createElement('div');
    body.style.cssText =
      'padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:11px;font-size:12.5px;';

    if (!apiHabilitada) {
      const av = document.createElement('div');
      av.id = 'argos-revisao-aviso-probe';
      av.style.cssText =
        'padding:8px 10px;border-radius:7px;background:#fffbeb;border:1px solid #fcd34d;color:#92400e;font-size:11.5px;line-height:1.4;';
      av.innerHTML =
        '<strong>ℹ️ Fluxo recomendado:</strong> use <strong>"↗️ Abrir no /argos"</strong> para preencher automaticamente o formulário Angular do Argos e concluir a finalização no /detalhe 100% via API.';
      body.appendChild(av);
    }

    const rowTop = document.createElement('div');
    rowTop.style.cssText = 'display:grid;grid-template-columns:1.3fr 1fr;gap:10px;';

    const boxAtivo = document.createElement('div');
    const lblAtivo = document.createElement('label');
    lblAtivo.textContent = 'Polo Ativo (Exequente)';
    lblAtivo.style.cssText = 'display:block;font:700 11px system-ui;color:#475569;margin-bottom:3px;';
    const selAtivo = document.createElement('select');
    selAtivo.id = 'argos-rev-ativo';
    selAtivo.style.cssText =
      'width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;color:#0f172a;';
    (dados.ativo ?? []).forEach((a, idx) => {
      const o = document.createElement('option');
      o.value = String(idx);
      o.textContent = `${a.nome} (${formatarDocBrArgos(a.documento)})`;
      selAtivo.appendChild(o);
    });
    boxAtivo.append(lblAtivo, selAtivo);

    const boxValor = document.createElement('div');
    const lblValor = document.createElement('label');
    lblValor.textContent = 'Valor da Execução (R$)';
    lblValor.style.cssText = 'display:block;font:700 11px system-ui;color:#475569;margin-bottom:3px;';
    const inpValor = document.createElement('input');
    inpValor.id = 'argos-rev-valor';
    inpValor.type = 'text';
    inpValor.placeholder = 'Ex.: 25.400,00';
    inpValor.value = formatarMoedaBrArgos(dados.valor);
    inpValor.style.cssText =
      'width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;color:#0f172a;';
    boxValor.append(lblValor, inpValor);
    rowTop.append(boxAtivo, boxValor);
    body.appendChild(rowTop);

    const boxPartes = document.createElement('div');
    boxPartes.style.cssText = 'padding:8px 10px;border-radius:7px;background:#f8fafc;border:1px solid #e2e8f0;';
    const titP = document.createElement('div');
    titP.textContent = `Partes alvo (${executados.length} — Polo ${poloAlvo})`;
    titP.style.cssText = 'font:700 11px system-ui;color:#334155;margin-bottom:4px;';
    const listP = document.createElement('div');
    listP.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;';
    for (const p of executados) {
      const chip = document.createElement('span');
      chip.textContent = `${p.nome} · ${formatarDocBrArgos(p.documento)}`;
      chip.style.cssText =
        'padding:3px 7px;border-radius:999px;background:#ede9fe;color:#5b21b6;font:600 11px system-ui;';
      listP.appendChild(chip);
    }
    boxPartes.append(titP, listP);
    body.appendChild(boxPartes);

    const boxConv = document.createElement('div');
    boxConv.style.cssText = 'padding:8px 10px;border-radius:7px;background:#f8fafc;border:1px solid #e2e8f0;';
    const titC = document.createElement('div');
    titC.textContent = 'Convênios para expedição';
    titC.style.cssText = 'font:700 11px system-ui;color:#334155;margin-bottom:6px;';
    const gridC = document.createElement('div');
    gridC.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px;';

    const convChecks: HTMLInputElement[] = [];
    for (const c of dados.convenios) {
      const nomeConv = String(c.sigla || c.nome || c.descricao || '').trim();
      if (!nomeConv) continue;
      const normC = normalizarTexto(nomeConv);
      const cobertoPoupa = excluidosSet.has(normC);
      const padraoMarcado =
        !cobertoPoupa &&
        (normC.includes('sisbajud') ||
          normC.includes('renajud') ||
          normC.includes('infojud') ||
          normC.includes('arisp') ||
          (temCpf && normC.includes('sniper')));
      const lbl = document.createElement('label');
      lbl.style.cssText =
        `display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;cursor:pointer;` +
        `border:1px solid ${cobertoPoupa ? '#99f6e4' : '#cbd5e1'};background:${cobertoPoupa ? '#f0fdfa' : '#fff'};font-size:11.5px;`;
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = padraoMarcado;
      cb.dataset.convId = String(c.id || '');
      cb.dataset.convNome = nomeConv;
      const sp = document.createElement('span');
      sp.textContent = nomeConv;
      sp.style.cssText = 'font-weight:600;flex:1;';
      lbl.append(cb, sp);
      if (cobertoPoupa) {
        const bg = document.createElement('span');
        bg.textContent = '✓ Poupa';
        bg.style.cssText = 'font:700 9.5px system-ui;color:#0f766e;';
        lbl.appendChild(bg);
      }
      gridC.appendChild(lbl);
      convChecks.push(cb);
    }
    boxConv.append(titC, gridC);
    body.appendChild(boxConv);

    const boxOpts = document.createElement('div');
    boxOpts.style.cssText = 'display:flex;flex-direction:column;gap:5px;padding:4px 2px;';
    const mkChkOpt = (id: string, label: string, checked: boolean) => {
      const l = document.createElement('label');
      l.style.cssText =
        'display:flex;align-items:center;gap:6px;font:600 12px system-ui;color:#334155;cursor:pointer;';
      const c = document.createElement('input');
      c.id = id;
      c.type = 'checkbox';
      c.checked = checked;
      l.append(c, document.createTextNode(label));
      return { l, c };
    };
    const optSigilo = mkChkOpt(
      'argos-rev-sigilo',
      'Atribuir sigilo aos documentos juntados (visível ao Polo Ativo)',
      true,
    );
    const optGigs = mkChkOpt(
      'argos-rev-gigs',
      'Limpar atividades GIGS (Argos / convênios) via API após expedir',
      true,
    );
    boxOpts.append(optSigilo.l, optGigs.l);
    body.appendChild(boxOpts);

    const ftr = document.createElement('div');
    ftr.style.cssText =
      'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;';
    const btnCanc = document.createElement('button');
    btnCanc.type = 'button';
    btnCanc.textContent = 'Cancelar';
    btnCanc.style.cssText =
      'padding:7px 13px;border:1px solid #cbd5e1;border-radius:7px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';

    const rightBtns = document.createElement('div');
    rightBtns.style.cssText = 'display:flex;gap:8px;';

    const btnClassico = document.createElement('button');
    btnClassico.id = 'argos-rev-btn-classico';
    btnClassico.type = 'button';
    btnClassico.textContent = '↗️ Abrir no /argos';
    btnClassico.style.cssText =
      'padding:7px 13px;border:1px solid #c4b5fd;border-radius:7px;background:#f5f3ff;color:#5b21b6;font:700 12px system-ui;cursor:pointer;';

    const btnApi = document.createElement('button');
    btnApi.id = 'argos-rev-btn-api';
    btnApi.type = 'button';
    btnApi.textContent = apiHabilitada ? '🚀 Confirmar e Expedir (API)' : '🚀 Expedir via API';
    btnApi.style.cssText = `padding:7px 14px;border:none;border-radius:7px;background:${
      apiHabilitada ? '#6f42c1' : '#64748b'
    };color:#fff;font:700 12px system-ui;cursor:pointer;`;

    rightBtns.append(btnClassico, btnApi);
    ftr.append(btnCanc, rightBtns);

    const coletarEscolha = (modo: 'classico' | 'api'): ResultadoModalRevisaoArgos => {
      const idxAtivo = Number(selAtivo.value) || 0;
      const convSelecionados = convChecks
        .filter((c) => c.checked)
        .map((c) => ({
          id: c.dataset.convId ? Number(c.dataset.convId) : null,
          nome: c.dataset.convNome ?? '',
        }))
        .filter((c) => Boolean(c.nome));
      const convExcluidosAtual = convChecks
        .filter((c) => !c.checked)
        .map((c) => c.dataset.convNome ?? '')
        .filter(Boolean);
      return {
        modo,
        ativoEscolhido: dados.ativo[idxAtivo] ?? null,
        valor: valorParaNumeroArgos(inpValor.value),
        executados,
        conveniosSelecionados: convSelecionados,
        conveniosExcluidos: convExcluidosAtual,
        sigilo: optSigilo.c.checked,
        limparGigs: optGigs.c.checked,
      };
    };

    let fechado = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar(null);
    };
    const fechar = (res: ResultadoModalRevisaoArgos | null) => {
      if (fechado) return;
      fechado = true;
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(res);
    };

    document.addEventListener('keydown', onKey);
    btnX.onclick = () => fechar(null);
    btnCanc.onclick = () => fechar(null);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) fechar(null);
    });
    btnClassico.onclick = () => fechar(coletarEscolha('classico'));
    btnApi.onclick = () => fechar(coletarEscolha('api'));

    dlg.append(hdr, body, ftr);
    overlay.appendChild(dlg);
    mount.appendChild(overlay);
  });
}
