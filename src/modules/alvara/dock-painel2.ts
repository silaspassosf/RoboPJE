// Painel 2 — Dock flutuante no SISCONDJ (Alvará Eletrônico) e SIF + Consulta/Cópia de Saldo SISCONDJ.
// Portado de Script/alvara/dock_siscondj.js + extracao_siscondj.js (copiarSaldoProcesso).

import { detectarRegionalAtual } from '@/core/config/regionais';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterDadosProcesso } from '@/pje-api/processo';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import { type ItemAlvara, carregarEstadoAlvara } from './estado';
import {
  ehPaginaSif,
  executarPreenchimentoSif,
  registrarStatusDockSif,
} from './preenchimento-sif';
import {
  ehPaginaSiscondj,
  executarPreenchimentoSiscondj,
  iniciarAutomacaoSiscondj,
  registrarStatusDockSiscondj,
} from './preenchimento-siscondj';
import {
  type SiscondjHttpFn,
  SiscondjErro,
  consultarSaldoProcessoSiscondj,
  formatarResumoSaldoHtml,
} from './siscondj';

export const DOCK_ALVARA_ID = 'pje-alvara-siscondj-dock';

declare const GM_setClipboard: ((data: string, type?: string) => void) | undefined;

interface GmXhrDetails {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: (err: unknown) => void;
  ontimeout: () => void;
}
type GmXhrFn = (details: GmXhrDetails) => void;

function obterGmXhr(): GmXhrFn | null {
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrFn;
    GM?: { xmlHttpRequest?: GmXhrFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

export const gmSiscondjHttpFn: SiscondjHttpFn = (req) => {
  const gmXhr = obterGmXhr();
  if (!gmXhr) {
    return Promise.reject(
      new SiscondjErro('GM_xmlhttpRequest indisponível no Tampermonkey.', 'HTTP_ERRO'),
    );
  }
  return new Promise((resolve, reject) => {
    gmXhr({
      method: req.method,
      url: req.url,
      headers: req.headers,
      data: req.data,
      timeout: req.timeout ?? 45_000,
      onload: (res) =>
        resolve({
          status: Number(res.status ?? 0),
          responseText: String(res.responseText ?? ''),
        }),
      onerror: () => reject(new SiscondjErro('Falha de rede ao consultar SISCONDJ.', 'HTTP_ERRO')),
      ontimeout: () => reject(new SiscondjErro('Tempo esgotado ao consultar SISCONDJ.', 'HTTP_ERRO')),
    });
  });
};

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function atualizarStatusDock(msg: string, tipo?: 'info' | 'ok' | 'warn'): void {
  console.info('[RoboPJE][alvara-dock]', msg);
  const el = document.getElementById('pje-siscondj-status-msg');
  if (el) {
    el.textContent = msg;
    el.style.color = tipo === 'ok' ? '#166534' : tipo === 'warn' ? '#854d0e' : '#0369a1';
  }
}

function renderizarCardDock(item: ItemAlvara, idx: number): string {
  const id = item.id || `verba-${idx}`;
  const tipo = item.tipo || 'Verba';
  const valor = item.valor || 'R$ 0,00';
  const nome = item.destinatarioNome || item.perito || '';
  const doc = item.destinatarioDocumento || '';
  const banco = item.dados?.banco || item.banco || '';
  const agencia = item.dados?.agencia || '';
  const conta = item.dados?.conta || '';
  const tipoConta = item.dados?.tipoConta || '';

  const ehFgts = tipo === 'FGTS';
  const semBeneficiario = ['INSS', 'Contribuições previdenciárias — INSS', 'Custas'].includes(tipo);
  const temDadosBancarios = !semBeneficiario && !ehFgts;
  const itemJsonStr = JSON.stringify(item);

  return `
    <div class="pje-siscondj-card" data-card-id="${escapeHtml(id)}" data-item-json="${escapeHtml(itemJsonStr)}" style="background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-weight:bold;font-size:12px;color:#0369a1;background:#e0f2fe;padding:2px 6px;border-radius:4px;">${escapeHtml(tipo)}</span>
        <span style="font-size:11px;color:#64748b;">#${idx + 1}</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:5px;font-size:12px;">
        ${
          !semBeneficiario
            ? `
          <div>
            <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Beneficiário</label>
            <input type="text" data-campo="destinatarioNome" value="${escapeHtml(nome)}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
          </div>
          <div>
            <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">CPF / CNPJ</label>
            <input type="text" data-campo="destinatarioDocumento" value="${escapeHtml(doc)}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
          </div>
        `
            : ''
        }

        <div>
          <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Valor</label>
          <input type="text" data-campo="valor" value="${escapeHtml(valor)}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;font-weight:bold;color:#166534;">
        </div>

        ${
          temDadosBancarios
            ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Banco</label>
              <input type="text" data-campo="banco" value="${escapeHtml(banco)}" placeholder="Banco" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Agência</label>
              <input type="text" data-campo="agencia" value="${escapeHtml(agencia)}" placeholder="Agência" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Conta</label>
              <input type="text" data-campo="conta" value="${escapeHtml(conta)}" placeholder="Conta" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Tipo Conta</label>
              <input type="text" data-campo="tipoConta" value="${escapeHtml(tipoConta)}" placeholder="Corrente/Poupança" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
          </div>
        `
            : ''
        }

        ${
          ehFgts
            ? `
          <div>
            <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Banco do FGTS</label>
            <input type="text" data-campo="banco" value="${escapeHtml(banco || 'Banco do Brasil')}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
          </div>
          <button type="button" data-gerar-oficio-btn style="margin-top:2px;padding:5px;background:#0284c7;color:#fff;border:none;border-radius:4px;font-size:11px;font-weight:bold;cursor:pointer;">📄 Gerar Ofício</button>
        `
            : ''
        }
      </div>

      <button type="button" class="btn-preencher-verba" data-tipo="${escapeHtml(tipo)}" style="width:100%;margin-top:8px;padding:6px;background:#16a34a;color:#ffffff;border:none;border-radius:4px;font-weight:bold;font-size:12px;cursor:pointer;">
        ⚡ Preencher
      </button>
    </div>
  `;
}

/**
 * Monta o Painel 2 (dock lateral direito) nas páginas do SISCONDJ (`alvaraeletronico.trt2.jus.br` / `siscondj.*`)
 * ou do SIF (`/sif/*`), carregando as verbas salvas pelo Painel 1 no PJe.
 */
export function montarDockAlvara(): HTMLElement | null {
  const ehSiscon = ehPaginaSiscondj();
  const ehSif = ehPaginaSif();
  if (!ehSiscon && !ehSif) return null;

  const existente = document.getElementById(DOCK_ALVARA_ID);
  if (existente) return existente;

  registrarStatusDockSiscondj(atualizarStatusDock);
  registrarStatusDockSif(atualizarStatusDock);

  const estado = carregarEstadoAlvara();
  if (!estado || !Array.isArray(estado.itens) || estado.itens.length === 0) {
    return null;
  }

  const dock = document.createElement('div');
  dock.id = DOCK_ALVARA_ID;
  dock.style.cssText = `
    position: fixed;
    top: 10px;
    right: 10px;
    width: 360px;
    max-height: 90vh;
    z-index: 2147483646;
    background: #f8fafc;
    border: 2px solid ${ehSif ? '#0f766e' : '#0284c7'};
    border-radius: 8px;
    box-shadow: 0 10px 25px rgba(0,0,0,0.25);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  `;

  const numProc = estado.processo?.numero || estado.processoId || '';
  const rotuloSistema = ehSif ? 'SIF' : 'SISCONDJ';
  const corHeader = ehSif ? '#0f766e' : '#0284c7';

  dock.innerHTML = `
    <div style="background:${corHeader};color:#ffffff;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <strong style="font-size:13px;display:block;">PJe Alvará — Verbas (${rotuloSistema})</strong>
        <span style="font-size:11px;opacity:0.9;">Processo: ${escapeHtml(numProc)}</span>
      </div>
      <button type="button" id="pje-siscondj-btn-toggle" style="background:transparent;border:none;color:#fff;font-size:16px;cursor:pointer;padding:0 4px;" title="Minimizar / Expandir">−</button>
    </div>
    <div id="pje-siscondj-status-bar" style="background:#e0f2fe;border-bottom:1px solid #bae6fd;padding:6px 10px;font-size:11px;font-weight:600;display:flex;align-items:center;gap:6px;">
      <span>⚡</span>
      <span id="pje-siscondj-status-msg" style="color:#0369a1;">PJe Alvará (${rotuloSistema}) ativo</span>
    </div>
    <div id="pje-siscondj-body" style="padding:10px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;max-height:calc(90vh - 85px);">
      ${estado.itens.map(renderizarCardDock).join('')}
    </div>
  `;

  document.body.appendChild(dock);

  const btnToggle = dock.querySelector<HTMLButtonElement>('#pje-siscondj-btn-toggle');
  const bodyEl = dock.querySelector<HTMLElement>('#pje-siscondj-body');
  const statusBar = dock.querySelector<HTMLElement>('#pje-siscondj-status-bar');
  btnToggle?.addEventListener('click', () => {
    if (!bodyEl) return;
    if (bodyEl.style.display === 'none') {
      bodyEl.style.display = 'flex';
      if (statusBar) statusBar.style.display = 'flex';
      btnToggle.textContent = '−';
    } else {
      bodyEl.style.display = 'none';
      if (statusBar) statusBar.style.display = 'none';
      btnToggle.textContent = '+';
    }
  });

  dock.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-gerar-oficio-btn]')) {
      event.preventDefault();
      window.alert('Gerar Ofício FGTS: use o modelo de ofício no editor do PJe.');
      return;
    }

    const btnPreencher = target.closest<HTMLButtonElement>('.btn-preencher-verba');
    if (!btnPreencher) return;

    event.preventDefault();
    const card = btnPreencher.closest<HTMLElement>('.pje-siscondj-card');
    if (!card) return;

    const tipo = btnPreencher.getAttribute('data-tipo') || '';
    const dadosForm: Record<string, string> = {};
    card.querySelectorAll<HTMLInputElement>('[data-campo]').forEach((input) => {
      const k = input.getAttribute('data-campo');
      if (k) dadosForm[k] = input.value.trim();
    });

    let itemCompleto: Partial<ItemAlvara> = {};
    try {
      const rawJson = card.getAttribute('data-item-json');
      if (rawJson) itemCompleto = JSON.parse(rawJson) as Partial<ItemAlvara>;
    } catch {
      // Silencioso
    }

    const itemFinal: ItemAlvara = {
      id: itemCompleto.id || '',
      tipo: itemCompleto.tipo || tipo,
      valor: dadosForm.valor ?? itemCompleto.valor ?? 'R$ 0,00',
      destinoTipo: itemCompleto.destinoTipo || '',
      destinatarioNome: dadosForm.destinatarioNome ?? itemCompleto.destinatarioNome ?? '',
      destinatarioDocumento: dadosForm.destinatarioDocumento ?? itemCompleto.destinatarioDocumento ?? '',
      perito: itemCompleto.perito,
      banco: dadosForm.banco ?? itemCompleto.banco,
      codigoReceita: itemCompleto.codigoReceita,
      dataApuracao: itemCompleto.dataApuracao,
      dados:
        dadosForm.banco !== undefined ||
        dadosForm.agencia !== undefined ||
        dadosForm.conta !== undefined ||
        dadosForm.tipoConta !== undefined
          ? {
              ...(itemCompleto.dados ?? { banco: '', agencia: '', conta: '', tipoConta: '' }),
              banco: dadosForm.banco ?? itemCompleto.dados?.banco ?? '',
              agencia: dadosForm.agencia ?? itemCompleto.dados?.agencia ?? '',
              conta: dadosForm.conta ?? itemCompleto.dados?.conta ?? '',
              tipoConta: dadosForm.tipoConta ?? itemCompleto.dados?.tipoConta ?? '',
            }
          : itemCompleto.dados ?? null,
    };

    if (ehSif) {
      void executarPreenchimentoSif(tipo, itemFinal);
    } else {
      void executarPreenchimentoSiscondj(tipo, itemFinal);
    }
  });

  if (ehSiscon) {
    iniciarAutomacaoSiscondj();
  }

  console.info(`[RoboPJE][alvara-dock] Painel 2 injetado (${rotuloSistema}): ${estado.itens.length} verba(s).`);
  return dock;
}

let modoExternoInstalado = false;

/**
 * Inicializa automaticamente o Painel 2 (dock) e a automação quando a aba atual
 * está no SISCONDJ (`alvaraeletronico.trt2.jus.br` / `siscondj.*`) ou no SIF (`/sif/*`).
 */
export function iniciarModoAlvaraExterno(): boolean {
  const ehSiscon = ehPaginaSiscondj();
  const ehSif = ehPaginaSif();
  if (!ehSiscon && !ehSif) return false;
  if (modoExternoInstalado) return true;
  modoExternoInstalado = true;

  const tentarMontar = () => {
    if (!document.body) {
      window.setTimeout(tentarMontar, 250);
      return;
    }
    if (ehPaginaSiscondj()) {
      montarDockAlvara();
      iniciarAutomacaoSiscondj();
    } else if (ehPaginaSif()) {
      montarDockAlvara();
    }
  };

  tentarMontar();

  const observer = new MutationObserver(() => {
    if (!document.body) return;
    if (ehPaginaSiscondj()) {
      montarDockAlvara();
      iniciarAutomacaoSiscondj();
    } else if (ehPaginaSif()) {
      montarDockAlvara();
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  let ultimaUrl = window.location.href;
  window.setInterval(() => {
    if (window.location.href === ultimaUrl) return;
    ultimaUrl = window.location.href;
    tentarMontar();
  }, 600);

  return true;
}

// ─────────────────────────────────────────────────────────────────
// CONSULTA E CÓPIA DE SALDO SISCONDJ DIRETO DO PJE (/detalhe)
// ─────────────────────────────────────────────────────────────────

function copiarHtmlParaClipboard(html: string): boolean {
  if (!html) return false;

  if (typeof GM_setClipboard === 'function') {
    try {
      GM_setClipboard(html, 'html');
      return true;
    } catch {
      try {
        const div = document.createElement('div');
        div.innerHTML = html;
        GM_setClipboard(div.innerText || div.textContent || '', 'text');
        return true;
      } catch {
        // Continua fallback
      }
    }
  }

  const div = document.createElement('div');
  div.innerHTML = html;
  div.style.cssText = 'position:absolute;left:-9999px;';
  document.body.appendChild(div);
  const range = document.createRange();
  range.selectNodeContents(div);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  div.remove();
  sel?.removeAllRanges();
  return ok;
}

export async function consultarECopiarSaldoSiscondj(opts: {
  idProcesso?: number | null;
  numeroProcesso?: string;
  client?: PjeApiClient;
  httpFn?: SiscondjHttpFn;
} = {}): Promise<void> {
  const client = opts.client ?? pjeClientPadrao;
  let numProc = (opts.numeroProcesso || '').trim();

  if (!numProc && typeof document !== 'undefined') {
    const re = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
    numProc =
      document.title.match(re)?.[0] ||
      document.querySelector('.texto-numero-processo')?.textContent?.match(re)?.[0] ||
      '';
  }

  if (!numProc && opts.idProcesso && opts.idProcesso > 0) {
    try {
      const meta = await obterDadosProcesso(opts.idProcesso, client);
      numProc = String(meta.numero ?? (meta as Record<string, unknown>).numeroProcesso ?? '').trim();
    } catch {
      // Silencioso
    }
  }

  if (!numProc) {
    mostrarToast('Abra um processo em /detalhe para consultar o saldo SISCONDJ.', { tipo: 'aviso' });
    return;
  }

  const card = criarCardProgresso(`💰 Saldo SISCONDJ (${numProc})`, [
    { id: 'sessao', rotulo: 'Sessão no Alvará Eletrônico' },
    { id: 'contas', rotulo: 'Contas judiciais' },
    { id: 'saldos', rotulo: 'Saldos disponíveis' },
    { id: 'parcelas', rotulo: 'Parcelas e depósitos' },
    { id: 'copia', rotulo: 'Copiar resumo formatado' },
  ]);

  try {
    const hostAlvara = detectarRegionalAtual().hostAlvara;
    const resultado = await consultarSaldoProcessoSiscondj(
      numProc,
      opts.httpFn ?? gmSiscondjHttpFn,
      (ev) => {
        const statusCard =
          ev.status === 'andamento'
            ? 'executando'
            : ev.status === 'concluido'
              ? 'concluido'
              : ev.status === 'erro'
                ? 'erro'
                : 'ignorado';
        card.setEtapa(ev.etapa, statusCard, ev.detalhe);
      },
      { hostAlvara },
    );

    if (resultado.contasComSaldo.length === 0) {
      card.setEtapa('copia', 'ignorado', 'nenhuma conta com saldo disponível');
      card.finalizar(true, 'Nenhuma conta judicial com valor disponível encontrada.');
      return;
    }

    const html = formatarResumoSaldoHtml(resultado);
    card.setEtapa('copia', 'executando', 'copiando para o clipboard...');
    const ok = copiarHtmlParaClipboard(html);
    card.setEtapa(
      'copia',
      ok ? 'concluido' : 'erro',
      ok ? 'resumo copiado (pronto para colar no editor)' : 'clipboard bloqueado',
    );
    card.finalizar(
      ok,
      ok
        ? `✅ Total disponível: ${resultado.totalDisponivelGeralTexto} (copiado!)`
        : `⚠️ Total disponível: ${resultado.totalDisponivelGeralTexto} (falha ao copiar)`,
    );
  } catch (err) {
    const expirada = err instanceof SiscondjErro && err.codigo === 'SESSAO_EXPIRADA';
    const msg = expirada
      ? 'Sessão do Alvará Eletrônico expirada. Autentique em alvaraeletronico.trt2.jus.br e tente novamente.'
      : err instanceof Error
        ? err.message
        : String(err);
    card.finalizar(false, `❌ ${msg}`);
  }
}
