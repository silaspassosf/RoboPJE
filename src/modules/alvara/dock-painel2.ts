// Painel 2 — Dock flutuante no SISCONDJ (Alvará Eletrônico) e SIF + Consulta/Cópia de Saldo SISCONDJ.
// Portado de Script/alvara/dock_siscondj.js + extracao_siscondj.js (copiarSaldoProcesso).

import { detectarRegionalAtual } from '@/core/config/regionais';
import { limparHtmlParaTexto } from '@/core/docs/leitor-pdf-doc';
import { copiarParaClipboard } from '@/core/gm/sandbox';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml, parseMoedaBr } from '@/core/utils/formatacao';
import { obterDadosProcesso } from '@/pje-api/processo';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import {
  ALVARA_ESTADO_TTL_MS,
  ALVARA_GM_ESTADO_KEY,
  type EstadoAlvara,
  type ItemAlvara,
  carregarEstadoAlvara,
  limparEstadoAlvara,
  normalizarNumeroProcessoAlvara,
} from './estado';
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
export const BTN_EXTRAIR_SALDO_ID = 'btnAlvaraExtrairSaldo';
const URL_BUSCA_CONTAS_SISCONDJ = '/portaltrtsp/pages/movimentacao/conta/buscar';

declare const GM_addValueChangeListener:
  | ((
      name: string,
      callback: (name: string, oldValue: unknown, newValue: unknown, remote: boolean) => void,
    ) => number)
  | undefined;

let timerExpiracaoDock: number | null = null;

function cancelarTimerExpiracaoDock(): void {
  if (timerExpiracaoDock !== null) {
    window.clearTimeout(timerExpiracaoDock);
    timerExpiracaoDock = null;
  }
}

export function desmontarDockAlvara(opts: { limparMemoria?: boolean } = {}): void {
  cancelarTimerExpiracaoDock();
  if (opts.limparMemoria) {
    limparEstadoAlvara();
  }
  const existente = document.getElementById(DOCK_ALVARA_ID);
  if (existente) {
    existente.remove();
  }
}

function extrairProcessoDaUrlAtual(): string {
  try {
    const param = new URLSearchParams(window.location.search).get('numeroDoProcesso');
    if (!param) return '';
    return decodeURIComponent(param).replace(/^avjtSiscondjConsultarAlvaras/i, '').trim();
  } catch {
    return '';
  }
}

function agendarExpiracaoDock(estado: EstadoAlvara): void {
  cancelarTimerExpiracaoDock();
  const salvoMs = Date.parse(estado.salvoEm || '');
  const restanteMs = Number.isFinite(salvoMs)
    ? Math.max(0, ALVARA_ESTADO_TTL_MS - (Date.now() - salvoMs))
    : 0;

  timerExpiracaoDock = window.setTimeout(() => {
    timerExpiracaoDock = null;
    desmontarDockAlvara({ limparMemoria: true });
    console.info('[RoboPJE][alvara-dock] Estado expirado — memória limpa e Painel 2 removido.');
  }, restanteMs);
}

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

export function atualizarStatusDock(msg: string, tipo?: 'info' | 'ok' | 'warn'): void {
  console.info('[RoboPJE][alvara-dock]', msg);
  const el = document.getElementById('pje-siscondj-status-msg');
  if (el) {
    el.textContent = msg;
    el.style.color = tipo === 'ok' ? '#166534' : tipo === 'warn' ? '#854d0e' : '#0369a1';
  }
}

function renderizarCardDock(item: ItemAlvara, idx: number, ehSif: boolean): string {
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
  const ehImpostoRenda = ['Imposto de Renda', 'IRPF', 'DARF'].includes(tipo);
  const semBeneficiario = ['INSS', 'Contribuições previdenciárias — INSS', 'Custas'].includes(tipo);
  const temDadosBancarios = !semBeneficiario && !ehFgts && !ehImpostoRenda;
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
          ehImpostoRenda
            ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Código de receita</label>
              <input type="text" data-campo="codigoReceita" value="${escapeHtml(item.codigoReceita || '1889')}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
            <div>
              <label style="display:block;font-size:10px;color:#475569;font-weight:600;margin-bottom:1px;">Período de apuração</label>
              <input type="text" data-campo="dataApuracao" value="${escapeHtml(item.dataApuracao || '')}" placeholder="${ehSif ? 'MM/AAAA' : 'DD/MM/AAAA'}" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #cbd5e1;border-radius:3px;font-size:11px;">
            </div>
          </div>
        `
            : ''
        }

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

  registrarStatusDockSiscondj(atualizarStatusDock);
  registrarStatusDockSif(atualizarStatusDock);

  const existente = document.getElementById(DOCK_ALVARA_ID);
  const estado = carregarEstadoAlvara();

  if (!estado || !Array.isArray(estado.itens) || estado.itens.length === 0) {
    if (existente && existente.getAttribute('data-concluido') === '1') {
      return existente;
    }
    if (existente) {
      desmontarDockAlvara({ limparMemoria: false });
    }
    return null;
  }

  // Se a URL traz explicitamente outro número de processo diferente do salvo,
  // purga o estado residual do processo anterior e não monta dados trocados.
  const procUrl = normalizarNumeroProcessoAlvara(extrairProcessoDaUrlAtual());
  const procEstado = normalizarNumeroProcessoAlvara(estado.processo?.numero || '');
  if (procUrl && procEstado && procUrl !== procEstado) {
    console.info(
      `[RoboPJE][alvara-dock] Processo na URL (${procUrl}) difere do estado salvo (${procEstado}) — limpando memória residual.`,
    );
    desmontarDockAlvara({ limparMemoria: true });
    return null;
  }

  const numProc = estado.processo?.numero || estado.processoId || '';
  const estadoKey = `${numProc}|${estado.salvoEm || ''}|${estado.itens.length}`;
  if (existente) {
    if (existente.getAttribute('data-estado-key') === estadoKey) {
      return existente;
    }
    existente.remove();
  }

  const dock = document.createElement('div');
  dock.id = DOCK_ALVARA_ID;
  dock.setAttribute('data-estado-key', estadoKey);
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

  const rotuloSistema = ehSif ? 'SIF' : 'SISCONDJ';
  const corHeader = ehSif ? '#0f766e' : '#0284c7';

  dock.innerHTML = `
    <div style="background:${corHeader};color:#ffffff;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <div style="min-width:0;">
        <strong style="font-size:13px;display:block;">PJe Alvará — Verbas (${rotuloSistema})</strong>
        <span style="font-size:11px;opacity:0.9;">Processo: ${escapeHtml(numProc)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
        <button type="button" id="pje-siscondj-btn-toggle" style="background:transparent;border:none;color:#fff;font-size:16px;cursor:pointer;padding:0 4px;" title="Minimizar / Expandir">−</button>
        <button type="button" id="pje-siscondj-btn-limpar" style="background:transparent;border:none;color:#fff;font-size:14px;cursor:pointer;padding:0 4px;" title="Fechar e limpar memória do processo">✕</button>
      </div>
    </div>
    <div id="pje-siscondj-status-bar" style="background:#e0f2fe;border-bottom:1px solid #bae6fd;padding:6px 10px;font-size:11px;font-weight:600;display:flex;align-items:center;gap:6px;">
      <span>⚡</span>
      <span id="pje-siscondj-status-msg" style="color:#0369a1;">PJe Alvará (${rotuloSistema}) ativo</span>
    </div>
    <div id="pje-siscondj-body" style="padding:10px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;max-height:calc(90vh - 85px);">
      ${estado.itens.map((item, idx) => renderizarCardDock(item, idx, ehSif)).join('')}
    </div>
  `;

  document.body.appendChild(dock);
  agendarExpiracaoDock(estado);

  const btnToggle = dock.querySelector<HTMLButtonElement>('#pje-siscondj-btn-toggle');
  const btnLimpar = dock.querySelector<HTMLButtonElement>('#pje-siscondj-btn-limpar');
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

  btnLimpar?.addEventListener('click', () => {
    desmontarDockAlvara({ limparMemoria: true });
    console.info('[RoboPJE][alvara-dock] Memória limpa manualmente pelo usuário.');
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
      codigoReceita: dadosForm.codigoReceita ?? itemCompleto.codigoReceita,
      dataApuracao: dadosForm.dataApuracao ?? itemCompleto.dataApuracao,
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

    const promessaPreenchimento = ehSif
      ? executarPreenchimentoSif(tipo, itemFinal)
      : executarPreenchimentoSiscondj(tipo, itemFinal);

    void Promise.resolve(promessaPreenchimento).finally(() => {
      card.setAttribute('data-preenchido', '1');
      btnPreencher.textContent = '✓ Preenchido (repreencher)';
      btnPreencher.style.background = '#15803d';

      const todosCards = Array.from(dock.querySelectorAll<HTMLElement>('.pje-siscondj-card'));
      const todosPreenchidos =
        todosCards.length > 0 && todosCards.every((c) => c.getAttribute('data-preenchido') === '1');
      if (todosPreenchidos) {
        dock.setAttribute('data-concluido', '1');
        cancelarTimerExpiracaoDock();
        limparEstadoAlvara();
        atualizarStatusDock('Verbas preenchidas — memória limpa automaticamente.', 'ok');
      }
    });
  });

  if (ehSiscon) {
    iniciarAutomacaoSiscondj();
  }

  console.info(`[RoboPJE][alvara-dock] Painel 2 injetado (${rotuloSistema}): ${estado.itens.length} verba(s).`);
  return dock;
}

function formatarMoedaBrl(n: number): string {
  try {
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  } catch {
    return `R$ ${(Number(n) || 0).toFixed(2).replace('.', ',')}`;
  }
}

function expandirContasComValorDom(doc: Document = document): number {
  const linhasContas = doc.querySelectorAll('tr[id^="linhaConta_"]');
  let contasExpandidas = 0;
  linhasContas.forEach((linha) => {
    const celulaValorDisponivel = linha.querySelector('td[id^="td_saldo_corrigido_conta_"]');
    const valorDisponivel = parseMoedaBr(celulaValorDisponivel?.textContent?.trim() || '');
    if (valorDisponivel > 0) {
      const iconeSoma = linha.querySelector<HTMLElement>(
        'img#ico-img[src*="soma-ico.png"], img[onclick*="abrirParcelasEvent"], img[src*="soma-ico"]',
      );
      if (iconeSoma) {
        iconeSoma.click();
        contasExpandidas++;
      }
    }
  });
  return contasExpandidas;
}

export function extrairHtmlSaldosTabelaSiscondj(doc: Document = document): {
  html: string;
  contasComSaldo: number;
} | null {
  const tabelaContas = doc.getElementById('table_contas');
  if (!tabelaContas) return null;

  const linhasContas = tabelaContas.querySelectorAll('tr[id^="linhaConta_"]');
  const resultados: Array<{
    numeroConta: string;
    valorDisponivel: number;
    depositos: Array<{ data: string; depositante: string; valor: number }>;
  }> = [];

  linhasContas.forEach((linha) => {
    const idConta = linha.id.replace('linhaConta_', '');
    const numeroConta = linha.querySelector('td:nth-child(2)')?.textContent?.trim() || '';
    const celulaValorDisponivel = linha.querySelector('td[id^="td_saldo_corrigido_conta_"]');
    const valorDisponivel = parseMoedaBr(celulaValorDisponivel?.textContent?.trim() || '');
    if (valorDisponivel <= 0) return;

    const tabelaParcelas = doc.getElementById(`tabela_parcelas_conta_${idConta}`);
    const depositos: Array<{ data: string; depositante: string; valor: number }> = [];
    if (tabelaParcelas) {
      const linhasParcelas = tabelaParcelas.querySelectorAll('tbody > tr:not(:first-child)');
      linhasParcelas.forEach((tr) => {
        const tds = tr.querySelectorAll('td');
        if (tds.length >= 10) {
          const dataDeposito = tds[2]?.textContent?.trim() || '';
          const nomeDepositante = tds[3]?.textContent?.trim() || '';
          const celulaSaldo = tr.querySelector('td[id^="td_saldo_parcela_saldo_"]');
          const valorDisponivelTxt = celulaSaldo
            ? celulaSaldo.textContent?.trim() || ''
            : tds[8]?.textContent?.trim() || '';
          const valorDisponivelParcela = parseMoedaBr(valorDisponivelTxt);
          if (valorDisponivelParcela > 0 && dataDeposito && nomeDepositante) {
            depositos.push({
              data: dataDeposito,
              depositante: nomeDepositante,
              valor: valorDisponivelParcela,
            });
          }
        }
      });
    }
    resultados.push({ numeroConta, valorDisponivel, depositos });
  });

  const hoje = new Date();
  const dataConferencia = `${String(hoje.getDate()).padStart(2, '0')}/${String(hoje.getMonth() + 1).padStart(2, '0')}/${hoje.getFullYear()}`;
  const pStyle =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:justify !important;text-indent:4.5cm;"';

  let htmlFinal = '';
  if (resultados.length === 0) {
    htmlFinal += `<p ${pStyle}>Nenhuma conta com valor disponível encontrada.</p>`;
  } else {
    htmlFinal += `<p ${pStyle}>Data da conferência: ${dataConferencia}</p>`;
    resultados.forEach((conta, index) => {
      htmlFinal += `<p ${pStyle}>Conta judicial: ${escapeHtml(conta.numeroConta)}</p>`;
      htmlFinal += `<p ${pStyle}>Total disponível: ${formatarMoedaBrl(conta.valorDisponivel)}</p>`;
      if (conta.depositos.length > 0) {
        htmlFinal += `<p ${pStyle}>Discriminação de depósitos disponíveis:</p>`;
        conta.depositos.forEach((dep) => {
          htmlFinal += `<p class="corpo" style="font-size:12pt;line-height:1.5;margin-left:1cm;text-align:justify !important;text-indent:4.5cm;">• ${escapeHtml(dep.data)} - ${escapeHtml(dep.depositante)} - ${formatarMoedaBrl(dep.valor)}</p>`;
        });
      } else {
        htmlFinal += `<p ${pStyle}>(Consultar parcelas individuais - expandir detalhes na tela)</p>`;
      }
      if (index < resultados.length - 1) {
        htmlFinal += `<p ${pStyle}><br data-cke-filler="true"></p>`;
      }
    });
  }

  return { html: htmlFinal, contasComSaldo: resultados.length };
}

export function executarExtracaoSaldoDom(aoFinalizar?: () => void): void {
  const terminar = typeof aoFinalizar === 'function' ? aoFinalizar : () => {};
  const card = criarCardProgresso('🏦 Extrair saldo — Alvará Eletrônico', [
    { id: 'sessao', rotulo: 'Sessão do Alvará (SISCONDJ)' },
    { id: 'expandir', rotulo: 'Expandir contas com saldo' },
    { id: 'ler', rotulo: 'Ler saldos e depósitos' },
    { id: 'copiar', rotulo: 'Copiar bloco para o editor' },
  ]);

  card.setEtapa('sessao', 'concluido', 'ativa — página autenticada do Alvará (SISCONDJ)');
  mostrarToast('🔐 Sessão do Alvará ativa — extraindo saldo…', { tipo: 'info' });

  const contasExpandidas = expandirContasComValorDom();
  card.setEtapa(
    'expandir',
    contasExpandidas > 0 ? 'concluido' : 'ignorado',
    contasExpandidas > 0
      ? `${contasExpandidas} conta(s) expandida(s)`
      : 'nenhuma conta com saldo para expandir',
  );

  const finalizarLeitura = async () => {
    try {
      const dados = extrairHtmlSaldosTabelaSiscondj();
      if (!dados) {
        card.setEtapa('ler', 'erro', 'tabela de contas não encontrada');
        card.finalizar(false, '❌ Tabela de contas não encontrada na página.');
        mostrarToast('Tabela de contas não encontrada!', { tipo: 'erro' });
        return;
      }

      card.setEtapa(
        'ler',
        'concluido',
        dados.contasComSaldo > 0
          ? `${dados.contasComSaldo} conta(s) com saldo disponível`
          : 'nenhuma conta com saldo disponível',
      );
      card.setEtapa('copiar', 'executando', 'copiando o bloco…');

      const ok = await copiarParaClipboard({ texto: limparHtmlParaTexto(dados.html), html: dados.html });
      if (ok) {
        card.setEtapa('copiar', 'concluido', 'bloco copiado para o clipboard');
        card.finalizar(true, '✅ Bloco copiado — cole no editor com Ctrl+V.');
        mostrarToast('Conteúdo copiado!', { tipo: 'sucesso' });
      } else {
        card.setEtapa('copiar', 'erro', 'clipboard bloqueado');
        card.finalizar(false, '❌ Não foi possível copiar — dados exibidos no console.');
        console.info('[RoboPJE][alvara-saldo]', dados.html.replace(/<[^>]*>/g, ''));
      }
    } finally {
      terminar();
    }
  };

  if (contasExpandidas > 0) {
    window.setTimeout(() => {
      void finalizarLeitura();
    }, 2000);
  } else {
    void finalizarLeitura();
  }
}

export function injetarBotaoExtrairSaldoSiscondj(): HTMLButtonElement | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (window.self !== window.top) return null;
  if (!window.location.pathname.includes(URL_BUSCA_CONTAS_SISCONDJ)) return null;

  const existente = document.getElementById(BTN_EXTRAIR_SALDO_ID) as HTMLButtonElement | null;
  if (existente) return existente;
  if (!document.body) return null;

  const btn = document.createElement('button');
  btn.id = BTN_EXTRAIR_SALDO_ID;
  btn.type = 'button';
  btn.textContent = 'Extrair saldo';
  btn.title = 'Extrai o saldo disponível das contas judiciais e copia o bloco formatado para o clipboard';
  btn.style.cssText = [
    'position:fixed',
    'bottom:20px',
    'right:20px',
    'z-index:2147483645',
    'padding:10px 15px',
    'background-color:#1a7f37',
    'color:#ffffff',
    'border:none',
    'border-radius:4px',
    'font-weight:bold',
    'cursor:pointer',
    'box-shadow:0 2px 8px rgba(0,0,0,0.3)',
    'font-size:14px',
    'text-shadow:0 1px 2px rgba(0,0,0,0.3)',
  ].join(';');

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'Extraindo...';
    try {
      executarExtracaoSaldoDom(() => {
        btn.textContent = 'Extrair saldo';
        btn.disabled = false;
      });
    } catch (err) {
      console.error('[RoboPJE][alvara-saldo] Erro ao extrair saldo:', err);
      btn.textContent = 'Extrair saldo';
      btn.disabled = false;
    }
  });

  document.body.appendChild(btn);
  return btn;
}

let modoExternoInstalado = false;

/**
 * Inicializa automaticamente o Painel 2 (dock), o botão fixo "Extrair saldo" em
 * `/portaltrtsp/pages/movimentacao/conta/buscar` e a automação quando a aba atual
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
      if (window.location.pathname.includes(URL_BUSCA_CONTAS_SISCONDJ)) {
        injetarBotaoExtrairSaldoSiscondj();
      }
    } else if (ehPaginaSif()) {
      montarDockAlvara();
    }
  };

  // Agrupa rajadas do DOM sem adiar indefinidamente a recuperação do painel.
  // Um timer também funciona em abas em segundo plano, ao contrário de rAF.
  let montagemPendente = false;
  const observer = new MutationObserver(() => {
    if (!document.body || montagemPendente) return;
    montagemPendente = true;
    window.setTimeout(() => {
      montagemPendente = false;
      if (document.body) {
        tentarMontar();
        if (typeof observer.takeRecords === 'function') {
          observer.takeRecords();
        }
      }
    }, 50);
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  tentarMontar();
  if (typeof observer.takeRecords === 'function') {
    observer.takeRecords();
  }

  let ultimaUrl = window.location.href;
  window.setInterval(() => {
    if (window.location.href === ultimaUrl) return;
    ultimaUrl = window.location.href;
    const dockAtual = document.getElementById(DOCK_ALVARA_ID);
    if (dockAtual?.getAttribute('data-concluido') === '1') {
      desmontarDockAlvara({ limparMemoria: false });
    }
    tentarMontar();
  }, 600);

  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(ALVARA_GM_ESTADO_KEY, () => {
        tentarMontar();
      });
    }
  } catch {
    // Silencioso
  }

  return true;
}

// ─────────────────────────────────────────────────────────────────
// CONSULTA E CÓPIA DE SALDO SISCONDJ DIRETO DO PJE (/detalhe)
// ─────────────────────────────────────────────────────────────────

export async function consultarECopiarSaldoSiscondj(opts: {
  idProcesso?: number | null;
  numeroProcesso?: string;
  client?: PjeApiClient;
  httpFn?: SiscondjHttpFn;
  onPosSaldo?: (resultado: 'com_saldo' | 'sem_saldo') => void | Promise<void>;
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
      if (typeof opts.onPosSaldo === 'function') {
        try {
          await opts.onPosSaldo('sem_saldo');
        } catch (errPos) {
          console.warn('[RoboPJE][alvara-saldo] Falha no encadeamento pós-saldo (sem_saldo):', errPos);
        }
      }
      return;
    }

    const html = formatarResumoSaldoHtml(resultado);
    card.setEtapa('copia', 'executando', 'copiando para o clipboard...');
    const ok = await copiarParaClipboard({ texto: limparHtmlParaTexto(html), html });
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
    if (typeof opts.onPosSaldo === 'function') {
      try {
        await opts.onPosSaldo('com_saldo');
      } catch (errPos) {
        console.warn('[RoboPJE][alvara-saldo] Falha no encadeamento pós-saldo (com_saldo):', errPos);
      }
    }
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
