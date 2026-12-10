// Painel 1 — Overlay lateral de Elaboração de Alvarás no PJe (/detalhe).
// Portado de Script/alvara/overlay.js + estilos.js + integração automática de siscon_consulta.js.

import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  buscarDadosProcessoAlvara,
  obterListaPeritosAlvara,
  obterProcessoIdAlvara,
} from './dados-processo';
import {
  ALVARA_OVERLAY_ID,
  type EstadoAlvara,
  type ItemAlvara,
  aplicarMascaraMonetariaInput,
  carregarEstadoAlvara,
  criarEstadoAlvara,
  criarItemManualAlvara,
  salvarEstadoAlvara,
} from './estado';
import { extrairValoresDecisao } from './extracao';
import { obterTextoDecisaoAtual } from './leitor-decisao';
import { iniciarFluxoSif, iniciarFluxoSiscondj } from './minuta';
import {
  type DadosBancariosSiscon,
  type ModoBuscaSiscon,
  type ResultadoConsultaSisconContas,
  type SisconContasHttpTransport,
  buildSearchLinkSiscon,
  consultarContasCadastradasSiscon,
  formatarDocumentoSiscon,
} from './siscon-contas';

function obterEstilosOverlay(): string {
  return `
      #${ALVARA_OVERLAY_ID} {
        position: fixed;
        top: 0;
        right: 0;
        height: auto;
        max-height: 100vh;
        width: min(560px, 96vw);
        z-index: 2147483647;
        background: #f8fafc;
        border-left: 1px solid #cbd5e1;
        box-shadow: -10px 0 26px rgba(15, 23, 42, .18);
        display: flex;
        flex-direction: column;
        font-family: Arial, sans-serif;
      }
      .pje-alvara-window {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        background: #f8fafc;
        color: #172033;
        overflow: hidden;
      }
      .pje-alvara-header {
        padding: 6px 10px;
        background: #172554;
        color: #fff;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
      }
      .pje-alvara-header h2 { margin: 0; font-size: 14px; }
      .pje-alvara-header small { display: block; margin-top: 2px; color: #bfdbfe; }
      .pje-alvara-close {
        border: 0; background: transparent; color: #fff;
        font-size: 18px; line-height: 1; cursor: pointer;
      }
      .pje-alvara-content {
        flex: 1; min-height: 0; padding: 6px 8px; overflow-y: auto;
      }
      .pje-alvara-alert {
        padding: 5px 8px; margin-bottom: 6px; border-radius: 5px;
        background: #fef3c7; border: 1px solid #f59e0b; color: #78350f;
        font-size: 10.5px; line-height: 1.25;
      }
      .pje-alvara-pendente {
        margin: 3px 0 4px; padding: 3px 6px; border: 1px solid #f59e0b;
        border-radius: 5px; background: #fffbeb; color: #92400e;
        font-size: 11px; line-height: 1.3;
      }
      .pje-alvara-empty {
        padding: 8px; border: 1px dashed #94a3b8; border-radius: 6px;
        background: #fff; color: #475569; font-size: 12px; line-height: 1.3; text-align: center;
      }
      .pje-alvara-card {
        margin-bottom: 6px; padding: 5px 7px; border: 1px solid #cbd5e1;
        border-radius: 7px; background: #fff;
      }
      .pje-alvara-card-header {
        display: flex; align-items: center; gap: 6px; margin-bottom: 3px;
      }
      .pje-alvara-index {
        width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center;
        border-radius: 50%; background: #2563eb; color: #fff; font-weight: bold; font-size: 11px; flex: none;
      }
      .pje-alvara-tipo {
        flex: 1; font-weight: bold; font-size: 12.5px; padding: 3px 6px !important; margin-top: 0 !important;
      }
      .pje-alvara-card label {
        display: block; margin: 2px 0; color: #334155; font-size: 11px; font-weight: bold;
      }
      .pje-alvara-card input, .pje-alvara-card select {
        box-sizing: border-box; width: 100%; margin-top: 2px; padding: 4px 7px;
        border: 1px solid #94a3b8; border-radius: 4px; background: #fff; color: #0f172a; font-size: 12px;
      }
      .pje-alvara-dados {
        margin-top: 4px; padding: 4px 6px; border-radius: 5px; background: #f1f5f9;
      }
      .pje-alvara-dados-grid {
        display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px;
      }
      .pje-alvara-subtitle {
        margin-bottom: 3px; color: #1e3a8a; font-size: 10.5px; font-weight: bold;
      }
      .pje-alvara-info {
        padding: 3px 5px; margin-top: 3px; border-radius: 4px;
        background: #e2e8f0; color: #475569; font-size: 10.5px; line-height: 1.3;
      }
      .pje-alvara-secondary {
        margin-top: 4px; padding: 3px 9px; border: 1px solid #64748b; border-radius: 5px;
        background: #fff; color: #334155; cursor: pointer; font-size: 11px;
      }
      .pje-alvara-secondary:hover { background: #e2e8f0; }
      .pje-alvara-consulta { margin-top: 3px; font-size: 11px; line-height: 1.3; }
      .pje-alvara-consulta [data-consulta-link] { margin-left: 6px; color: #2563eb; }
      .pje-alvara-consulta .muted { color: #64748b; }
      .pje-alvara-consulta .ok { color: #15803d; }
      .pje-alvara-consulta .warn { color: #b45309; }
      .pje-alvara-consulta .erro { color: #b91c1c; }
      .pje-alvara-footer {
        display: flex; flex-direction: column; align-items: stretch; gap: 4px;
        padding: 5px 8px; border-top: 1px solid #cbd5e1; background: #f1f5f9;
      }
      .pje-alvara-add-row { display: flex; gap: 6px; align-items: stretch; }
      .pje-alvara-add-select {
        flex: 1; padding: 5px 8px; border: 1px solid #94a3b8; border-radius: 5px;
        background: #fff; color: #0f172a; font-size: 12px; box-sizing: border-box;
      }
      .pje-alvara-add {
        padding: 5px 12px; border: 0; border-radius: 5px; background: #2563eb; color: #fff;
        font-weight: bold; cursor: pointer; font-size: 12px; flex: none;
      }
      .pje-alvara-add:hover { background: #1d4ed8; }
      .pje-alvara-status { color: #475569; font-size: 10.5px; text-align: center; }
      .pje-alvara-primary {
        width: 100%; padding: 7px 12px; border: 0; border-radius: 5px;
        background: #16a34a; color: #fff; font-weight: bold; cursor: pointer;
        box-sizing: border-box; font-size: 13px;
      }
      .pje-alvara-primary:hover { background: #15803d; }
      .pje-alvara-origem { margin: 0 0 4px; color: #64748b; font-size: 10px; font-style: italic; }
      .pje-alvara-remove {
        padding: 2px 7px; border: 1px solid #dc2626; border-radius: 4px;
        background: #fff; color: #b91c1c; cursor: pointer; font-size: 10.5px; flex: none;
      }
      .pje-alvara-remove:hover { background: #fee2e2; }
      @media (max-width: 700px) {
        .pje-alvara-dados-grid { grid-template-columns: 1fr; }
      }
  `;
}

function campoDadosHtml(item: ItemAlvara): string {
  if (['inss', 'custas', 'imposto-renda'].includes(item.id) ||
      ['INSS', 'Contribuições previdenciárias — INSS', 'Custas', 'Imposto de Renda'].includes(item.tipo)) {
    return `<div class="pje-alvara-info">Dados bancários não aplicáveis nesta fase.</div>`;
  }

  if (
    item.id === 'transferencia-outro-processo' ||
    item.tipo === 'Transferência para outro processo'
  ) {
    return `
      <label>
        Número do processo de destino
        <input data-field="processoDestino" placeholder="0000000-00.0000.0.00.0000" value="${escapeHtml(item.transferencia?.processoDestino || '')}">
      </label>
      <label>
        Tribunal de destino
        <input data-field="tribunalDestino" placeholder="Tribunal de destino" value="${escapeHtml(item.transferencia?.tribunalDestino || '')}">
      </label>
      <label>
        Unidade judicial de destino
        <input data-field="unidadeDestino" placeholder="Vara ou unidade de destino" value="${escapeHtml(item.transferencia?.unidadeDestino || '')}">
      </label>
      <div class="pje-alvara-info">A transferência será conduzida no SISCONDJ.</div>
    `;
  }

  if (item.id === 'honorarios-periciais' || item.tipo === 'Honorários periciais') {
    const peritosCadastrados = obterListaPeritosAlvara();
    const peritoAtual = (item.perito || '').trim();
    const nomesPeritos = Object.keys(peritosCadastrados);

    if (peritoAtual && !nomesPeritos.some((n) => n.toLowerCase() === peritoAtual.toLowerCase())) {
      nomesPeritos.unshift(peritoAtual);
    }

    const optionsPeritos = nomesPeritos
      .map((nome) => {
        const sel = peritoAtual && nome.toLowerCase() === peritoAtual.toLowerCase() ? 'selected' : '';
        return `<option value="${escapeHtml(nome)}" ${sel}>${escapeHtml(nome)}</option>`;
      })
      .join('');

    return `
      <label>
        Perito
        <select data-field="perito">
          <option value="">Selecione o perito</option>
          ${optionsPeritos}
        </select>
      </label>
      <label>
        CPF do perito
        <input data-field="destinatarioDocumento" placeholder="CPF" value="${escapeHtml(item.destinatarioDocumento || '')}">
      </label>
      <div class="pje-alvara-dados-grid">
        <label>Banco<input data-field="banco" placeholder="Banco" value="${escapeHtml(item.dados?.banco || '')}"></label>
        <label>Agência<input data-field="agencia" placeholder="Agência" value="${escapeHtml(item.dados?.agencia || '')}"></label>
        <label>Conta<input data-field="conta" placeholder="Conta" value="${escapeHtml(item.dados?.conta || '')}"></label>
        <label>Tipo de conta<input data-field="tipoConta" placeholder="Corrente ou poupança" value="${escapeHtml(item.dados?.tipoConta || '')}"></label>
      </div>
    `;
  }

  if (item.tipo === 'FGTS') {
    return `
      <div class="pje-alvara-dados-grid">
        <label>
          Banco para Ofício
          <input data-field="banco" placeholder="Banco (ex: Banco do Brasil ou CEF)" value="${escapeHtml(item.banco || 'Banco do Brasil')}">
        </label>
        <label style="display:flex;align-items:flex-end;">
          <button type="button" class="pje-alvara-secondary" data-gerar-oficio-btn style="width:100%;font-weight:bold;height:34px;background:#0369a1;color:#fff;border:none;border-radius:4px;cursor:pointer;">
            📄 Gerar Ofício
          </button>
        </label>
      </div>
    `;
  }

  return `
    <div data-conta-juridica style="display:${item.dados?.contaJuridica ? 'block' : 'none'};font-weight:700;color:#7c2d12;background:#ffedd5;border:1px solid #fdba74;padding:6px 8px;margin-bottom:8px;border-radius:4px;">
      CONTA JURÍDICA - ${escapeHtml(item.dados?.razaoSocial || '')}${item.dados?.cnpj ? ` - ${escapeHtml(item.dados.cnpj)}` : ''}
    </div>
    <div class="pje-alvara-dados-grid">
      <label>Nome do destinatário<input data-field="destinatarioNome" placeholder="Nome" value="${escapeHtml(item.destinatarioNome || '')}"></label>
      <label>CPF ou CNPJ<input data-field="destinatarioDocumento" placeholder="CPF ou CNPJ" value="${escapeHtml(item.destinatarioDocumento || '')}"></label>
      <label>Agência<input data-field="agencia" placeholder="Agência" value="${escapeHtml(item.dados?.agencia || '')}"></label>
      <label>Conta<input data-field="conta" placeholder="Conta" value="${escapeHtml(item.dados?.conta || '')}"></label>
      <label>Banco<input data-field="banco" placeholder="Banco" value="${escapeHtml(item.dados?.banco || '')}"></label>
      <label>Tipo de conta<input data-field="tipoConta" placeholder="Corrente ou poupança" value="${escapeHtml(item.dados?.tipoConta || '')}"></label>
    </div>
    <button type="button" class="pje-alvara-secondary" data-siscon-button>Puxar do SISCON</button>
  `;
}

function opcoesDestino(item: ItemAlvara): string {
  if (item.id === 'credito' || item.tipo === 'Crédito do exequente') {
    return `
      <option value="Transferência para conta do advogado">Transferência para conta do advogado</option>
      <option value="Conta escritório">Conta escritório</option>
      <option value="Conta reclamante">Conta reclamante</option>
    `;
  }
  if (
    item.id === 'honorarios-advocaticios-reclamada' ||
    item.tipo === 'Honorários advocatícios (reclamada)'
  ) {
    return `
      <option value="Conta do advogado da reclamada">Conta do advogado da reclamada</option>
      <option value="Conta escritório da reclamada">Conta escritório da reclamada</option>
    `;
  }
  if (
    item.id === 'honorarios-advocaticios' ||
    item.id === 'honorarios-advocaticios-autor' ||
    item.tipo === 'Honorários advocatícios' ||
    item.tipo === 'Honorários advocatícios (autor)'
  ) {
    return `
      <option value="Conta do advogado autor">Conta do advogado autor</option>
      <option value="Conta escritório">Conta escritório</option>
    `;
  }
  if (item.id === 'fgts' || item.tipo === 'FGTS') {
    return `<option value="Ofício de transferência">Ofício de transferência</option>`;
  }
  if (
    item.id === 'inss' ||
    item.tipo === 'INSS' ||
    item.tipo === 'Contribuições previdenciárias — INSS'
  ) {
    return `<option value="DARF">DARF</option>`;
  }
  if (item.id === 'imposto-renda' || item.tipo === 'Imposto de Renda') {
    return `<option value="DARF">DARF</option>`;
  }
  if (item.id === 'custas' || item.tipo === 'Custas') {
    return `<option value="GRU">GRU</option>`;
  }
  if (item.id === 'honorarios-periciais' || item.tipo === 'Honorários periciais') {
    return `<option value="Conta do perito">Conta do perito</option>`;
  }
  if (item.id === 'devolucao-reclamada' || item.tipo === 'Devolução à reclamada') {
    return `
      <option value="Conta da reclamada">Conta da reclamada</option>
      <option value="Conta do procurador da reclamada">Conta do procurador da reclamada</option>
      <option value="Conta escritório da reclamada">Conta escritório da reclamada</option>
    `;
  }
  if (
    item.id === 'transferencia-outro-processo' ||
    item.tipo === 'Transferência para outro processo'
  ) {
    return `<option value="Novo depósito em outro processo">Novo depósito em outro processo</option>`;
  }
  return `<option value="">Selecione o tipo</option>`;
}

function renderCard(item: ItemAlvara, index: number): string {
  const temDados =
    !['inss', 'custas', 'imposto-renda', 'transferencia-outro-processo'].includes(item.id) &&
    !['INSS', 'Contribuições previdenciárias — INSS', 'Custas', 'Imposto de Renda', 'Transferência para outro processo'].includes(item.tipo);

  const avisoValorPendente =
    item.valorPendente === true
      ? `
        <div class="pje-alvara-pendente">
          Valor não localizado na decisão.<br>
          Depósito identificado: ${item.deposito?.id ? `#id:${escapeHtml(item.deposito.id)}` : 'ID não identificado'}${item.deposito?.banco ? ` — ${escapeHtml(item.deposito.banco)}` : ''}
        </div>
      `
      : '';

  return `
    <section class="pje-alvara-card" data-alvara-card data-item-id="${escapeHtml(item.id)}" data-origem="${escapeHtml(item.origem || 'extraído da decisão')}">
      <div class="pje-alvara-card-header">
        <span class="pje-alvara-index">${index + 1}</span>
        <input class="pje-alvara-tipo" data-field="tipo" value="${escapeHtml(item.tipo)}">
        <button type="button" class="pje-alvara-remove" data-remove-card title="Remover este tipo">Remover</button>
      </div>
      <div class="pje-alvara-origem">${escapeHtml(item.origem || 'extraído da decisão')}</div>
      ${avisoValorPendente}
      <label>
        Valor
        <input data-field="valor" ${item.valorFixo === true ? 'data-fixo="true" readonly' : 'data-money-input="true"'} value="${escapeHtml(item.valor)}">
      </label>
      <label>
        Destinatário / tipo
        <select data-field="destinoTipo">${opcoesDestino(item)}</select>
      </label>
      <div class="pje-alvara-dados">
        ${temDados ? `<div class="pje-alvara-subtitle">Dados do destinatário</div>` : ''}
        ${campoDadosHtml(item)}
      </div>
    </section>
  `;
}

function obterDadosDoCard(card: HTMLElement, estadoExistente: EstadoAlvara | null): ItemAlvara {
  const itemId = card.dataset.itemId || '';
  const itemExistente = estadoExistente?.itens?.find((i) => i.id === itemId);

  const val = (campo: string): string =>
    (card.querySelector(`[data-field="${campo}"]`) as HTMLInputElement | HTMLSelectElement | null)
      ?.value || '';

  const tipo = val('tipo');
  const valor = val('valor');
  const item: ItemAlvara = {
    id: itemId,
    tipo,
    valor,
    valorFixo: Boolean(card.querySelector('[data-field="valor"][data-fixo="true"]')),
    destinoTipo: val('destinoTipo'),
    destinatarioNome: val('destinatarioNome'),
    destinatarioDocumento: val('destinatarioDocumento'),
    perito: val('perito'),
    origem: card.dataset.origem || 'extraído da decisão',
    dados: null,
  };

  if (tipo === 'FGTS') {
    item.banco = val('banco') || 'Banco do Brasil';
  }

  const bancoEl = card.querySelector('[data-field="banco"]') as HTMLInputElement | null;
  const agenciaEl = card.querySelector('[data-field="agencia"]') as HTMLInputElement | null;
  const contaEl = card.querySelector('[data-field="conta"]') as HTMLInputElement | null;
  const tipoContaEl = card.querySelector('[data-field="tipoConta"]') as HTMLInputElement | null;
  const ehContaJuridica =
    card.dataset.contaJuridica !== undefined
      ? card.dataset.contaJuridica === 'true'
      : Boolean(itemExistente?.dados?.contaJuridica);

  if (tipo !== 'FGTS' && (bancoEl || agenciaEl || contaEl || tipoContaEl || ehContaJuridica)) {
    item.dados = {
      banco: bancoEl?.value || '',
      agencia: agenciaEl?.value || '',
      conta: contaEl?.value || '',
      tipoConta: tipoContaEl?.value || '',
      codigoBanco: card.dataset.codigoBanco || itemExistente?.dados?.codigoBanco || '',
      contaJuridica: ehContaJuridica,
      razaoSocial: card.dataset.razaoSocial || itemExistente?.dados?.razaoSocial || '',
      cnpj: card.dataset.cnpj || itemExistente?.dados?.cnpj || '',
      advogadoNome: card.dataset.advogadoNome || itemExistente?.dados?.advogadoNome || '',
      advogadoCpf: card.dataset.advogadoCpf || itemExistente?.dados?.advogadoCpf || '',
      alternativas: itemExistente?.dados?.alternativas || [],
    };
  }

  const procDest = card.querySelector('[data-field="processoDestino"]') as HTMLInputElement | null;
  const tribDest = card.querySelector('[data-field="tribunalDestino"]') as HTMLInputElement | null;
  const unidDest = card.querySelector('[data-field="unidadeDestino"]') as HTMLInputElement | null;
  if (procDest || tribDest || unidDest) {
    item.transferencia = {
      processoDestino: procDest?.value || '',
      tribunalDestino: tribDest?.value || '',
      unidadeDestino: unidDest?.value || '',
    };
  }

  if (item.tipo === 'Devolução à reclamada' || item.id === 'devolucao-reclamada') {
    item.valorPendente = !item.valor || item.valor === 'R$ 0,00';
    item.deposito = itemExistente?.deposito ?? {
      detectado: false,
      id: '',
      banco: '',
      valor: '',
      pendenteConsulta: false,
    };
  }

  if (item.tipo === 'Transferência para outro processo' || item.id === 'transferencia-outro-processo') {
    item.valorPendente = !item.valor || item.valor === 'R$ 0,00';
    item.transferencia = item.transferencia ?? {
      processoDestino: '',
      tribunalDestino: '',
      unidadeDestino: '',
    };
  }

  return item;
}

function atualizarEstadoPeloOverlay(overlay: HTMLElement): EstadoAlvara {
  const processoIdAtual = obterProcessoIdAlvara();
  const salvo = carregarEstadoAlvara();
  const mesmoProcesso =
    salvo && (!processoIdAtual || !salvo.processoId || salvo.processoId === processoIdAtual);

  const estado: EstadoAlvara = mesmoProcesso
    ? salvo
    : {
        versao: 1,
        processoId: processoIdAtual,
        processo: null,
        url: typeof window !== 'undefined' ? window.location.href : '',
        salvoEm: new Date().toISOString(),
        itens: [],
      };

  estado.itens = Array.from(overlay.querySelectorAll<HTMLElement>('[data-alvara-card]')).map(
    (card) => obterDadosDoCard(card, estado),
  );

  salvarEstadoAlvara(estado);

  const status = overlay.querySelector('[data-status-salvamento]');
  if (status) {
    status.textContent = `Salvo para conferência às ${new Date().toLocaleTimeString('pt-BR')}`;
  }
  return estado;
}

// ─────────────────────────────────────────────────────────────────
// Integração automática SISCON por card (reutiliza siscon-contas.ts)
// ─────────────────────────────────────────────────────────────────

const memoSisconCards = new Map<string, ResultadoConsultaSisconContas>();

function garantirLinhaConsulta(card: HTMLElement): HTMLElement {
  let row = card.querySelector<HTMLElement>('[data-consulta]');
  if (row) return row;

  row = document.createElement('div');
  row.className = 'pje-alvara-consulta';
  row.setAttribute('data-consulta', 'true');
  row.innerHTML = `
    <span data-consulta-status class="muted">Dados bancários: aguardando consulta…</span>
    <span data-consulta-links>
      <a data-consulta-link href="#" target="_blank" rel="noopener noreferrer" style="display:none">link dos dados</a>
    </span>
  `;

  const dados = card.querySelector('.pje-alvara-dados');
  (dados ?? card).appendChild(row);
  return row;
}

function setStatusCard(card: HTMLElement, texto: string, cls: 'muted' | 'ok' | 'warn' | 'erro'): void {
  const row = garantirLinhaConsulta(card);
  const el = row.querySelector('[data-consulta-status]');
  if (el) {
    el.className = cls;
    el.textContent = texto;
  }
}

function setLinkCard(card: HTMLElement, url: string | undefined, texto: string): void {
  const row = garantirLinhaConsulta(card);
  const a = row.querySelector<HTMLAnchorElement>('[data-consulta-link]');
  if (!a) return;
  if (url) {
    a.href = url;
    a.textContent = texto;
    a.style.display = 'inline';
  } else {
    a.style.display = 'none';
  }
}

function setLinksAlternativosCard(
  card: HTMLElement,
  alternativas: DadosBancariosSiscon['alternativas'] | undefined,
): void {
  const row = garantirLinhaConsulta(card);
  const container = row.querySelector('[data-consulta-links]');
  if (!container) return;
  row.querySelectorAll('[data-link-alternativo]').forEach((el) => el.remove());
  (alternativas ?? []).forEach((item, index) => {
    if (!item.detailUrl) return;
    const link = document.createElement('a');
    link.href = item.detailUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('data-link-alternativo', 'true');
    link.textContent = item.titulo || `outros dados bancários ${index + 1}`;
    link.style.cssText = 'display:inline;margin-left:6px;color:#2563eb;';
    container.appendChild(link);
  });
}

function modoDoCard(card: HTMLElement): { modo: ModoBuscaSiscon; raw: string; kind: 'cpf' | 'cnpj' | 'invalid' } {
  const destino =
    (card.querySelector('[data-field="destinoTipo"]') as HTMLSelectElement | null)?.value || '';
  const docVal =
    (card.querySelector('[data-field="destinatarioDocumento"]') as HTMLInputElement | null)?.value || '';
  const norm = formatarDocumentoSiscon(docVal);

  if (/escrit[oó]rio/i.test(destino)) {
    return { modo: 'cnpj', raw: norm.raw, kind: norm.kind };
  }
  if (/advogado|procurador/i.test(destino)) {
    return { modo: 'advogado', raw: norm.raw, kind: norm.kind };
  }
  return { modo: 'parte', raw: norm.raw, kind: norm.kind };
}

function preencherCamposDoCardSiscon(card: HTMLElement, data: DadosBancariosSiscon): void {
  const selectDestino = card.querySelector<HTMLSelectElement>('[data-field="destinoTipo"]');
  const inputNome = card.querySelector<HTMLInputElement>('[data-field="destinatarioNome"]');
  const inputDoc = card.querySelector<HTMLInputElement>('[data-field="destinatarioDocumento"]');
  const inputBanco = card.querySelector<HTMLInputElement>('[data-field="banco"]');
  const inputAgencia = card.querySelector<HTMLInputElement>('[data-field="agencia"]');
  const inputConta = card.querySelector<HTMLInputElement>('[data-field="conta"]');
  const inputTipoConta = card.querySelector<HTMLInputElement>('[data-field="tipoConta"]');
  const marker = card.querySelector<HTMLElement>('[data-conta-juridica]');

  if (data.contaJuridica) {
    if (selectDestino) {
      const optEscritorio = Array.from(selectDestino.options).find((o) =>
        /conta escrit[oó]rio/i.test(o.value),
      );
      if (optEscritorio) selectDestino.value = optEscritorio.value;
    }
    const nomeEscritorio = data.razaoSocial || data.nome || '';
    const cnpjEscritorio = data.cnpj || data.documento || '';
    if (inputNome && nomeEscritorio) inputNome.value = nomeEscritorio;
    if (inputDoc && cnpjEscritorio) inputDoc.value = cnpjEscritorio;

    if (marker) {
      marker.textContent = `CONTA JURÍDICA - ${data.razaoSocial || ''}${data.cnpj ? ` - ${data.cnpj}` : ''}`;
      marker.style.display = 'block';
      marker.hidden = false;
    }

    card.dataset.contaJuridica = 'true';
    card.dataset.razaoSocial = data.razaoSocial || '';
    card.dataset.cnpj = data.cnpj || '';
    if (data.advogadoNome) card.dataset.advogadoNome = data.advogadoNome;
    if (data.advogadoCpf) card.dataset.advogadoCpf = data.advogadoCpf;
  } else {
    if (selectDestino && /escrit[oó]rio/i.test(selectDestino.value)) {
      const optAdv = Array.from(selectDestino.options).find((o) =>
        /conta (?:do )?advogado|transfer[eê]ncia para conta do advogado/i.test(o.value),
      );
      if (optAdv) selectDestino.value = optAdv.value;
    }
    const nomeAdv = data.advogadoNome || data.nome || '';
    const cpfAdv = data.advogadoCpf || data.documento || '';
    if (inputNome && nomeAdv) inputNome.value = nomeAdv;
    if (inputDoc && cpfAdv) inputDoc.value = cpfAdv;

    if (marker) {
      marker.style.display = 'none';
      marker.hidden = true;
    }

    card.dataset.contaJuridica = 'false';
    card.dataset.razaoSocial = '';
    card.dataset.cnpj = '';
    if (data.advogadoNome) card.dataset.advogadoNome = data.advogadoNome;
    if (data.advogadoCpf) card.dataset.advogadoCpf = data.advogadoCpf;
  }

  if (data.codigoBanco) card.dataset.codigoBanco = data.codigoBanco;
  if (inputBanco && data.banco) inputBanco.value = data.banco;
  if (inputAgencia && data.agencia) inputAgencia.value = data.agencia;
  if (inputConta && data.conta) inputConta.value = data.conta;
  if (inputTipoConta && data.tipo) inputTipoConta.value = data.tipo;
}

async function consultarSisconNoCard(
  card: HTMLElement,
  overlay: HTMLElement,
  forcar: boolean,
  transport?: SisconContasHttpTransport,
): Promise<void> {
  const { modo, raw, kind } = modoDoCard(card);
  const chave = `${card.dataset.itemId ?? ''}|${modo}|${raw}`;

  if (kind === 'invalid') {
    setStatusCard(
      card,
      modo === 'cnpj'
        ? 'CNPJ do escritório não disponível — preencha manualmente ou use a busca.'
        : 'Documento do destinatário ausente ou inválido para a consulta.',
      'erro',
    );
    setLinkCard(card, buildSearchLinkSiscon('cpf-adv', ''), 'abrir busca');
    return;
  }

  const aplicar = (resultado: ResultadoConsultaSisconContas): void => {
    if (resultado.status === 'found' && resultado.data) {
      preencherCamposDoCardSiscon(card, resultado.data);
      atualizarEstadoPeloOverlay(overlay);
      setStatusCard(
        card,
        `Dados carregados — origem: ${resultado.origem}${resultado.atencao ? ` — ATENÇÃO: ${resultado.atencao}` : ''}`,
        'ok',
      );
      setLinkCard(card, resultado.detailUrl, 'link dos dados');
      setLinksAlternativosCard(card, resultado.data.alternativas);
      return;
    }

    setStatusCard(card, `Nenhum dado cadastrado no SISCON (${resultado.origem}).`, 'warn');
    setLinkCard(card, resultado.searchLink, 'abrir busca com o documento preenchido');
  };

  if (!forcar && memoSisconCards.has(chave)) {
    aplicar(memoSisconCards.get(chave)!);
    return;
  }

  setStatusCard(card, 'Consultando dados bancários…', 'muted');

  try {
    // Regra fiel ao original: todo CPF consulta advogado primeiro e cai em PF
    const modoEfetivo: ModoBuscaSiscon = kind === 'cpf' ? 'advogado' : 'cnpj';
    const resultado = await consultarContasCadastradasSiscon(raw, {
      modo: modoEfetivo,
      transport,
    });
    memoSisconCards.set(chave, resultado);
    aplicar(resultado);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatusCard(
      card,
      `Falha na consulta automática — use "Puxar do SISCON" ou o link: ${msg}`,
      'erro',
    );
    setLinkCard(card, buildSearchLinkSiscon('cpf-adv', raw), 'abrir busca');
  }
}

function aplicarValoresDosSelects(overlay: HTMLElement, estado: EstadoAlvara): void {
  for (const item of estado.itens) {
    const card = overlay.querySelector<HTMLElement>(
      `[data-item-id="${CSS.escape(item.id)}"]`,
    );
    if (!card) continue;

    const destino = card.querySelector<HTMLSelectElement>('[data-field="destinoTipo"]');
    if (destino && item.destinoTipo) destino.value = item.destinoTipo;

    const perito = card.querySelector<HTMLSelectElement>('[data-field="perito"]');
    if (perito && item.perito) perito.value = item.perito;

    if (item.dados) {
      for (const campo of ['banco', 'agencia', 'conta', 'tipoConta'] as const) {
        const input = card.querySelector<HTMLInputElement>(`[data-field="${campo}"]`);
        if (input) input.value = item.dados[campo] || '';
      }
    }

    if (item.transferencia) {
      const pDest = card.querySelector<HTMLInputElement>('[data-field="processoDestino"]');
      const tDest = card.querySelector<HTMLInputElement>('[data-field="tribunalDestino"]');
      const uDest = card.querySelector<HTMLInputElement>('[data-field="unidadeDestino"]');
      if (pDest) pDest.value = item.transferencia.processoDestino || '';
      if (tDest) tDest.value = item.transferencia.tribunalDestino || '';
      if (uDest) uDest.value = item.transferencia.unidadeDestino || '';
    }
  }
}

function aplicarMascaraCampos(overlay: HTMLElement): void {
  overlay.querySelectorAll<HTMLInputElement>('[data-money-input="true"]').forEach((input) => {
    if (input.dataset.maskBound === 'true') return;
    input.dataset.maskBound = 'true';

    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      aplicarMascaraMonetariaInput(input);
      atualizarEstadoPeloOverlay(overlay);
    });
    input.addEventListener('blur', () => {
      aplicarMascaraMonetariaInput(input);
      atualizarEstadoPeloOverlay(overlay);
    });
  });
}

function instalarEventosRemocao(overlay: HTMLElement): void {
  overlay.querySelectorAll<HTMLButtonElement>('[data-remove-card]').forEach((btn) => {
    if (btn.dataset.bound === 'true') return;
    btn.dataset.bound = 'true';

    btn.addEventListener('click', () => {
      const card = btn.closest<HTMLElement>('[data-alvara-card]');
      if (!card) return;
      const tipo =
        (card.querySelector('[data-field="tipo"]') as HTMLInputElement | null)?.value || 'este item';
      if (!window.confirm(`Remover "${tipo}"?`)) return;
      card.remove();
      atualizarEstadoPeloOverlay(overlay);
    });
  });
}

export interface AbrirOverlayAlvaraOptions {
  sisconTransport?: SisconContasHttpTransport;
}

export function abrirOverlayAlvara(
  estado: EstadoAlvara,
  opts: AbrirOverlayAlvaraOptions = {},
): HTMLElement {
  document.getElementById(ALVARA_OVERLAY_ID)?.remove();
  injetarEstiloUnico('rp-alvara-painel1', obterEstilosOverlay());

  const overlay = document.createElement('div');
  overlay.id = ALVARA_OVERLAY_ID;

  const tituloProc = estado.processo?.numero
    ? `Processo ${escapeHtml(estado.processo.numero)}`
    : `Processo ${escapeHtml(estado.processoId || 'não identificado')}`;

  overlay.innerHTML = `
    <div class="pje-alvara-window">
      <header class="pje-alvara-header">
        <div>
          <h2>Elaboração de alvarás</h2>
          <small>${tituloProc}</small>
        </div>
        <button type="button" class="pje-alvara-close" data-close title="Fechar">×</button>
      </header>

      <main class="pje-alvara-content">
        <div class="pje-alvara-alert">
          Confira valores e destinatários antes de criar os alvarás.
        </div>
        <div data-cards>
          ${
            estado.itens.length > 0
              ? estado.itens.map(renderCard).join('')
              : `<div class="pje-alvara-empty">Nenhum tipo de verba detectado na decisão. Use "Adicionar Verba" abaixo se desejar incluir manualmente.</div>`
          }
        </div>
      </main>

      <footer class="pje-alvara-footer">
        <span class="pje-alvara-status" data-status-salvamento>Dados carregados para conferência</span>

        <div class="pje-alvara-add-row">
          <select class="pje-alvara-add-select" data-novo-tipo>
            <option value="">Selecione a verba…</option>
            <option>Crédito do exequente</option>
            <option>INSS</option>
            <option>Imposto de Renda</option>
            <option>Custas</option>
            <option>Honorários advocatícios (autor)</option>
            <option>Honorários advocatícios (reclamada)</option>
            <option>Honorários periciais</option>
            <option>FGTS</option>
            <option>Devolução à reclamada</option>
            <option>Transferência para outro processo</option>
          </select>
          <button type="button" class="pje-alvara-add" data-adicionar-tipo>Adicionar Verba</button>
        </div>

        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="pje-alvara-primary" data-criar-alvaras>
            Criar alvarás (SISCONDJ)
          </button>
          <button type="button" class="pje-alvara-primary" style="background:#0f766e;border-color:#115e59;" data-criar-alvaras-sif>
            Criar alvarás (SIF)
          </button>
        </div>
      </footer>
    </div>
  `;

  document.body.appendChild(overlay);

  aplicarValoresDosSelects(overlay, estado);
  aplicarMascaraCampos(overlay);
  instalarEventosRemocao(overlay);

  // Fechar
  overlay.querySelector('[data-close]')?.addEventListener('click', () => {
    atualizarEstadoPeloOverlay(overlay);
    overlay.remove();
  });

  // Alterações em inputs/selects
  overlay.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || !target.matches('input, select, textarea')) return;

    atualizarEstadoPeloOverlay(overlay);

    if (target.matches('select[data-field="destinoTipo"]')) {
      const card = target.closest<HTMLElement>('[data-alvara-card]');
      if (card) {
        const novoDestino = (target as HTMLSelectElement).value;
        const inputNome = card.querySelector<HTMLInputElement>('[data-field="destinatarioNome"]');
        const inputDoc = card.querySelector<HTMLInputElement>('[data-field="destinatarioDocumento"]');
        const marker = card.querySelector<HTMLElement>('[data-conta-juridica]');

        if (/escrit[oó]rio/i.test(novoDestino)) {
          if (card.dataset.razaoSocial && inputNome) inputNome.value = card.dataset.razaoSocial;
          if (card.dataset.cnpj && inputDoc) inputDoc.value = card.dataset.cnpj;
          if (marker && card.dataset.razaoSocial) {
            marker.textContent = `CONTA JURÍDICA - ${card.dataset.razaoSocial}${card.dataset.cnpj ? ` - ${card.dataset.cnpj}` : ''}`;
            marker.style.display = 'block';
            marker.hidden = false;
          }
        } else if (/advogado|procurador/i.test(novoDestino)) {
          if (card.dataset.advogadoNome && inputNome) inputNome.value = card.dataset.advogadoNome;
          if (card.dataset.advogadoCpf && inputDoc) inputDoc.value = card.dataset.advogadoCpf;
          if (marker) {
            marker.style.display = 'none';
            marker.hidden = true;
          }
        }

        atualizarEstadoPeloOverlay(overlay);
        void consultarSisconNoCard(card, overlay, true, opts.sisconTransport);
      }
    }

    if (target.matches('select[data-field="perito"]')) {
      const card = target.closest<HTMLElement>('[data-alvara-card]');
      if (card) {
        const peritoNome = (target as HTMLSelectElement).value.trim();
        const peritosMap = obterListaPeritosAlvara();
        const peritoKey = Object.keys(peritosMap).find(
          (k) => k.toLowerCase() === peritoNome.toLowerCase(),
        );
        const dadosBancarios = peritoKey ? peritosMap[peritoKey] : null;
        if (dadosBancarios) {
          const inpBanco = card.querySelector<HTMLInputElement>('[data-field="banco"]');
          const inpAg = card.querySelector<HTMLInputElement>('[data-field="agencia"]');
          const inpCc = card.querySelector<HTMLInputElement>('[data-field="conta"]');
          const inpTipo = card.querySelector<HTMLInputElement>('[data-field="tipoConta"]');
          if (inpBanco) inpBanco.value = dadosBancarios.banco || '';
          if (inpAg) inpAg.value = dadosBancarios.agencia || '';
          if (inpCc) inpCc.value = dadosBancarios.conta || '';
          if (inpTipo) inpTipo.value = dadosBancarios.tipoConta || (dadosBancarios.conta ? 'Corrente' : '');
        }
        atualizarEstadoPeloOverlay(overlay);
      }
    }
  });

  overlay.addEventListener('input', (event) => {
    const target = event.target as HTMLElement | null;
    if (target && target.matches('input, select, textarea')) {
      atualizarEstadoPeloOverlay(overlay);
    }
  });

  // Delegação de clique (Puxar do SISCON e Gerar Ofício — cobre cards novos também)
  overlay.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const btnSiscon = target.closest<HTMLButtonElement>('[data-siscon-button]');
    if (btnSiscon) {
      const card = btnSiscon.closest<HTMLElement>('[data-alvara-card]');
      if (card) {
        void consultarSisconNoCard(card, overlay, true, opts.sisconTransport);
      }
      return;
    }

    if (target.closest('[data-gerar-oficio-btn]')) {
      event.preventDefault();
      mostrarToast('Gerar Ofício FGTS: use o modelo de ofício no editor do PJe.', { tipo: 'info' });
    }
  });

  // Adicionar verba manualmente
  overlay.querySelector('[data-adicionar-tipo]')?.addEventListener('click', () => {
    const select = overlay.querySelector<HTMLSelectElement>('[data-novo-tipo]');
    const tipo = select?.value;
    if (!tipo) {
      mostrarToast('Selecione a verba antes de adicionar.', { tipo: 'aviso' });
      return;
    }

    const novoItem = criarItemManualAlvara(tipo);
    const estAtual = atualizarEstadoPeloOverlay(overlay);
    estAtual.itens.push(novoItem);
    salvarEstadoAlvara(estAtual);

    const cards = overlay.querySelector('[data-cards]');
    if (cards) {
      cards.querySelector('.pje-alvara-empty')?.remove();
      cards.insertAdjacentHTML('beforeend', renderCard(novoItem, estAtual.itens.length - 1));
    }

    if (select) select.value = '';
    aplicarMascaraCampos(overlay);
    instalarEventosRemocao(overlay);

    const novoCard = cards?.querySelector<HTMLElement>(
      `[data-item-id="${CSS.escape(novoItem.id)}"]`,
    );
    if (novoCard) {
      const destino =
        (novoCard.querySelector('[data-field="destinoTipo"]') as HTMLSelectElement | null)?.value ||
        '';
      if (/advogado|procurador|escrit[oó]rio|reclamante|reclamada/i.test(destino)) {
        void consultarSisconNoCard(novoCard, overlay, true, opts.sisconTransport);
      }
    }

    atualizarEstadoPeloOverlay(overlay);
  });

  // Criar alvarás (SISCONDJ) -> abre alvaraeletronico.trt2.jus.br
  overlay.querySelector('[data-criar-alvaras]')?.addEventListener('click', () => {
    const estAtual = atualizarEstadoPeloOverlay(overlay);
    const res = iniciarFluxoSiscondj(estAtual);
    if (!res.iniciado) {
      mostrarToast(`Não foi possível abrir o SISCONDJ: ${res.motivo ?? 'verifique as verbas.'}`, {
        tipo: 'aviso',
      });
    } else {
      mostrarToast('SISCONDJ aberto com as verbas salvas para preenchimento.', { tipo: 'sucesso' });
    }
  });

  // Criar alvarás (SIF) -> abre /sif/...
  overlay.querySelector('[data-criar-alvaras-sif]')?.addEventListener('click', async () => {
    const estAtual = atualizarEstadoPeloOverlay(overlay);
    const res = await iniciarFluxoSif(estAtual);
    if (!res.iniciado) {
      mostrarToast(`Não foi possível abrir o SIF: ${res.motivo ?? 'verifique as verbas.'}`, {
        tipo: 'aviso',
      });
    } else {
      mostrarToast('SIF aberto com as verbas salvas para preenchimento.', { tipo: 'sucesso' });
    }
  });

  salvarEstadoAlvara(estado);

  // Consulta automática SISCON nos cards aplicáveis ao abrir
  overlay.querySelectorAll<HTMLElement>('[data-alvara-card]').forEach((card) => {
    const destino =
      (card.querySelector('[data-field="destinoTipo"]') as HTMLSelectElement | null)?.value || '';
    if (/advogado|procurador|escrit[oó]rio|reclamante|reclamada/i.test(destino)) {
      void consultarSisconNoCard(card, overlay, false, opts.sisconTransport);
    }
  });

  return overlay;
}

export interface ElaborarAlvaraOptions {
  idProcesso?: number | null;
  client?: PjeApiClient;
  sisconTransport?: SisconContasHttpTransport;
  fecharModalPrincipal?: () => void;
}

/**
 * Fluxo principal do botão `⚖️ Elaborar Alvará` (equivalente ao antigo analisarDecisao()):
 * 1) Identifica o processo
 * 2) Extrai o texto da decisão aberta no visualizador (HTML / PDF / API / seleção)
 * 3) Extrai verbas e valores via `extrairValoresDecisao`
 * 4) Busca dados do processo (número, partes, advogados, peritos) via API REST
 * 5) Cria o estado, persiste em GM_setValue/localStorage e abre o Painel 1 lateral
 */
export async function elaborarAlvaraNoPje(
  opts: ElaborarAlvaraOptions = {},
): Promise<EstadoAlvara | null> {
  const idStr = opts.idProcesso ? String(opts.idProcesso) : obterProcessoIdAlvara();
  const idNum = Number(idStr);
  if (!Number.isFinite(idNum) || idNum <= 0) {
    mostrarToast('Abra um processo em /detalhe para elaborar alvará.', { tipo: 'aviso' });
    return null;
  }

  const client = opts.client ?? pjeClientPadrao;

  // Fecha o modal principal do RoboPJE se aberto, para não cobrir o Painel 1 lateral
  opts.fecharModalPrincipal?.();

  mostrarToast('Analisando decisão e dados do processo…', { tipo: 'info', duracaoMs: 2200 });

  try {
    const [texto, dadosProcesso] = await Promise.all([
      obterTextoDecisaoAtual({ idProcesso: idNum, client }),
      buscarDadosProcessoAlvara(idNum, client),
    ]);

    const valores = extrairValoresDecisao(texto);
    const estado = criarEstadoAlvara(valores, dadosProcesso);

    console.info('[RoboPJE][alvara] Itens detectados na decisão:', estado.itens.length, {
      textoChars: texto.length,
      processo: estado.processo?.numero,
    });

    if (!texto) {
      mostrarToast(
        'Nenhum texto localizado no visualizador. Painel aberto para inclusão manual (ou abra a decisão na timeline e clique novamente).',
        { tipo: 'aviso', duracaoMs: 4200 },
      );
    }

    abrirOverlayAlvara(estado, { sisconTransport: opts.sisconTransport });
    return estado;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[RoboPJE][alvara] Erro ao elaborar alvará:', err);
    mostrarToast(`Não foi possível analisar a decisão: ${msg}`, { tipo: 'erro' });
    return null;
  }
}
