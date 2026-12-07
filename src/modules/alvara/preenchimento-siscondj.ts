// Motor de preenchimento e automação no SISCONDJ (Alvará Eletrônico) — Fase 2.
// Portado de Script/alvara/preenchimento_siscondj.js + leitores DOM de extracao_siscondj.js.

import { parseMoedaBrl } from './extracao';
import { type ItemAlvara, obterNumeroProcessoSalvoAlvara } from './estado';

export type StatusDockCallback = (msg: string, tipo?: 'info' | 'ok' | 'warn') => void;

export interface ContaJudicialDom {
  id: string;
  linhaEl: HTMLTableRowElement;
  saldoTexto: string;
  saldoValor: number;
  carregando: boolean;
}

export interface ParcelaContaDom {
  linhaEl: HTMLTableRowElement;
  saldoTexto: string;
  saldoValor: number;
  checkboxEl: HTMLInputElement | null;
  marcado: boolean;
}

declare const unsafeWindow: Window | undefined;

type SiscondjWindowGlobals = Window & {
  $?: (el: Element) => { trigger: (ev: string) => { trigger: (ev: string) => void } };
  abrirLinhasFinalidades?: () => void;
  cbTipoBeneficiarioChange?: () => void;
  validaCpfCnpj_solicitacaoTransiente_beneficiario_pessoa_cpfCnpj?: () => void;
  validaCpfCnpj_solicitacaoTransiente_representanteLegal_cpfCnpj?: () => void;
  verificarBeneficiarioSelecionado?: () => void;
  setarHiddens?: (val: string) => void;
  executarAcao_bt_emitir_mandato?: () => void;
  executarAcao_bt_buscar?: () => void;
  Mascara?: (el: HTMLInputElement, fn: unknown) => void;
  ProcessoNumero?: unknown;
  abrirParcelasEvent?: (contaId: string, ev: MouseEvent) => void;
};

export function obterPageWin(): SiscondjWindowGlobals {
  return (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window) as SiscondjWindowGlobals;
}

let statusCallback: StatusDockCallback = (msg) => {
  console.info('[RoboPJE][siscondj]', msg);
};

export function registrarStatusDockSiscondj(cb: StatusDockCallback): void {
  statusCallback = cb;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emitirStatus(msg: string, tipo?: 'info' | 'ok' | 'warn'): void {
  statusCallback(msg, tipo);
}

export function ehPaginaSiscondj(loc: Pick<Location, 'hostname' | 'href' | 'pathname'> = window.location): boolean {
  const host = (loc.hostname || '').toLowerCase();
  const href = (loc.href || '').toLowerCase();
  const path = (loc.pathname || '').toLowerCase();
  return (
    host.includes('alvaraeletronico') ||
    host.includes('siscondj') ||
    path.includes('/portaltrt') ||
    href.includes('portaltrtsp')
  );
}

// ─────────────────────────────────────────────────────────────────
// LEITURA DO DOM DO SISCONDJ
// ─────────────────────────────────────────────────────────────────

export function lerContasJudiciaisDom(doc: Document = document): ContaJudicialDom[] {
  const tabela = doc.getElementById('table_contas') || doc.querySelector('table.relatorio');
  if (!tabela) return [];

  const linhas = Array.from(tabela.querySelectorAll<HTMLTableRowElement>('tr[id^="linhaConta_"]'));
  return linhas.map((tr) => {
    const idMatch = tr.id.match(/linhaConta_(\d+)/);
    const contaId = idMatch?.[1] ?? '';
    const tdSaldo = tr.querySelector<HTMLElement>('[id^="td_saldo_corrigido_conta_"]');
    const saldoTexto = (tdSaldo?.innerText ?? tdSaldo?.textContent ?? '').trim();
    const carregando = Boolean(tr.querySelector('img.rotate'));

    return {
      id: contaId,
      linhaEl: tr,
      saldoTexto,
      saldoValor: parseMoedaBrl(saldoTexto),
      carregando,
    };
  });
}

export function lerParcelasContaDom(contaId: string, doc: Document = document): ParcelaContaDom[] {
  const subTabela = contaId
    ? doc.getElementById(`contaId_${contaId}`)
    : doc.querySelector('tr.subtabela');
  if (!subTabela) return [];

  const linhasParcelas = Array.from(
    subTabela.querySelectorAll<HTMLTableRowElement>('tr[id^="linhaParcela_"]'),
  );
  return linhasParcelas.map((tr) => {
    const tdSaldo = tr.querySelector<HTMLElement>('[id^="td_saldo_parcela_saldo_"]');
    const saldoTexto = (tdSaldo?.innerText ?? tdSaldo?.textContent ?? '').trim();
    const chk = tr.querySelector<HTMLInputElement>(
      'input[name="parcelasSelecionadas"], input[id^="parcelasSelecionadas_"], input[type="checkbox"]',
    );

    return {
      linhaEl: tr,
      saldoTexto,
      saldoValor: parseMoedaBrl(saldoTexto),
      checkboxEl: chk,
      marcado: Boolean(chk?.checked),
    };
  });
}

// ─────────────────────────────────────────────────────────────────
// PRIMITIVAS DE CONTROLE DO FORMULÁRIO SISCONDJ
// ─────────────────────────────────────────────────────────────────

function setValor(seletorOuEl: string | HTMLInputElement | HTMLSelectElement | null, valor: string): boolean {
  const el =
    typeof seletorOuEl === 'string'
      ? document.querySelector<HTMLInputElement | HTMLSelectElement>(seletorOuEl)
      : seletorOuEl;
  if (!el || valor === undefined || valor === null) return false;
  el.value = valor;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function setChosen(seletorOuEl: string | HTMLSelectElement | null, valor: string): boolean {
  const el =
    typeof seletorOuEl === 'string'
      ? document.querySelector<HTMLSelectElement>(seletorOuEl)
      : seletorOuEl;
  if (!el || valor === undefined || valor === null) return false;
  el.value = valor;
  el.dispatchEvent(new Event('change', { bubbles: true }));
  const w = obterPageWin();
  if (typeof w.$ === 'function') {
    try {
      w.$(el).trigger('chosen:updated').trigger('change');
    } catch {
      // Silencioso
    }
  }
  return true;
}

function marcarRadio(seletor: string): boolean {
  const radio = document.querySelector<HTMLInputElement>(seletor);
  if (!radio) return false;
  radio.checked = true;
  radio.dispatchEvent(new Event('click', { bubbles: true }));
  radio.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function marcarCheck(seletor: string, checked = true): boolean {
  const chk = document.querySelector<HTMLInputElement>(seletor);
  if (!chk) return false;
  if (chk.checked !== checked) {
    chk.click();
  }
  return true;
}

function selecionarOpcaoPorTexto(seletor: string, regexOuTexto: string | RegExp): HTMLOptionElement | null {
  const select = document.querySelector<HTMLSelectElement>(seletor);
  if (!select) return null;
  const re = typeof regexOuTexto === 'string' ? new RegExp(regexOuTexto, 'i') : regexOuTexto;
  for (const opt of Array.from(select.options)) {
    if (re.test(opt.text) || re.test(opt.value)) {
      setChosen(select, opt.value);
      return opt;
    }
  }
  return null;
}

function selecionarTipoFinalidade(tipoFinalidade: string): void {
  setChosen('#cb_tipoFinalidade', tipoFinalidade);
  const w = obterPageWin();
  if (typeof w.abrirLinhasFinalidades === 'function') {
    try {
      w.abrirLinhasFinalidades();
    } catch {
      // Silencioso
    }
  }
}

async function configurarBeneficiario(
  tipoBeneficiario: string,
  nomeOuDoc?: string,
  isPerito = false,
): Promise<void> {
  const w = obterPageWin();
  setChosen('#cb_tipoBeneficiario', tipoBeneficiario);
  if (typeof w.cbTipoBeneficiarioChange === 'function') {
    try {
      w.cbTipoBeneficiarioChange();
    } catch {
      // Silencioso
    }
  }
  await sleep(350);

  if (isPerito) {
    const docLimpo = String(nomeOuDoc || '').replace(/\D/g, '');
    if (docLimpo) {
      setValor('#solicitacaoTransiente_beneficiario_pessoa_cpfCnpj', docLimpo);
      if (typeof w.validaCpfCnpj_solicitacaoTransiente_beneficiario_pessoa_cpfCnpj === 'function') {
        try {
          w.validaCpfCnpj_solicitacaoTransiente_beneficiario_pessoa_cpfCnpj();
        } catch {
          // Silencioso
        }
      } else {
        document.getElementById('solicitacaoTransiente_beneficiario_pessoa_cpfCnpj_button')?.click();
      }
    }
  } else if (nomeOuDoc) {
    const docLimpo = String(nomeOuDoc).replace(/\D/g, '');
    const selBenef = document.getElementById('comboBeneficiario') as HTMLSelectElement | null;
    if (selBenef) {
      let optEncontrada: HTMLOptionElement | null = null;
      for (const opt of Array.from(selBenef.options)) {
        if (opt.value === '0') continue;
        if (docLimpo && opt.value.replace(/\D/g, '').includes(docLimpo)) {
          optEncontrada = opt;
          break;
        }
        if (opt.text.toLowerCase().includes(String(nomeOuDoc).toLowerCase())) {
          optEncontrada = opt;
          break;
        }
      }
      if (optEncontrada) {
        setChosen(selBenef, optEncontrada.value);
        if (typeof w.verificarBeneficiarioSelecionado === 'function') {
          try {
            w.verificarBeneficiarioSelecionado();
          } catch {
            // Silencioso
          }
        }
        if (typeof w.setarHiddens === 'function') {
          try {
            w.setarHiddens(optEncontrada.value);
          } catch {
            // Silencioso
          }
        }
      }
    }
  }
}

function configurarTitularConta(item: ItemAlvara): void {
  const w = obterPageWin();
  const ehCj = Boolean(item.dados?.contaJuridica || item.dados?.cnpj);
  if (ehCj) {
    marcarRadio('#rb_beneficiarioTitularContaFalse');
    marcarCheck('#rb_representanteLegal', true);
    const cnpjLimpo = String(item.dados?.cnpj || item.destinatarioDocumento || '').replace(/\D/g, '');
    if (cnpjLimpo) {
      setValor('#solicitacaoTransiente_representanteLegal_cpfCnpj', cnpjLimpo);
      if (typeof w.validaCpfCnpj_solicitacaoTransiente_representanteLegal_cpfCnpj === 'function') {
        try {
          w.validaCpfCnpj_solicitacaoTransiente_representanteLegal_cpfCnpj();
        } catch {
          // Silencioso
        }
      }
    }
  } else {
    marcarRadio('#rb_beneficiarioTitularContaTrue');
  }
}

function configurarContaBancaria(item: ItemAlvara, finalidade: string): void {
  const bancoStr = item.dados?.banco || item.banco || '';
  const ag = item.dados?.agencia || '';
  const cc = item.dados?.conta || '';
  const tipo = item.dados?.tipoConta || '';
  const ehPoupanca = /poup/i.test(tipo);

  if (finalidade === 'CREDITO_CONTA_BB') {
    setValor('[name="finalidadeCreditoEmContaBB.contaBancaria.agencia"]', ag);
    setValor('[name="finalidadeCreditoEmContaBB.contaBancaria.conta"]', cc);
    setChosen('#cb_tipoCredito', ehPoupanca ? 'POUPANCA' : 'CONTA_CORRENTE');
  } else if (finalidade === 'CREDITO_CONTA_OUTRO_BANCO') {
    const codBanco = (item.dados?.codigoBanco || bancoStr.match(/\b\d{3}\b/)?.[0] || '').trim();
    const nomeBanco = bancoStr.replace(/^\d+[\s—–-]+/, '').trim();

    if (codBanco) {
      selecionarOpcaoPorTexto('#cmb_banco', new RegExp(`^${codBanco}\\b`, 'i'));
    } else if (nomeBanco) {
      selecionarOpcaoPorTexto('#cmb_banco', new RegExp(nomeBanco.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    }

    setValor('[name="finalidadeCreditoOutrosBancos.contaBancaria.agencia"]', ag);
    setValor('[name="finalidadeCreditoOutrosBancos.contaBancaria.conta"]', cc);
    setChosen('#cb_tipoCreditoOutrosBancos', ehPoupanca ? 'POUPANCA' : 'CONTA_CORRENTE');
  }
}

function configurarDarf(item: ItemAlvara, calcularVencimento = true): void {
  setValor('[name="finalidadeDARF.codigo.id"]', item.codigoReceita || '1889');

  const cpfRef = String(item.destinatarioDocumento || '').replace(/\D/g, '');
  if (cpfRef) setValor('[name="finalidadeDARF.numeroReferencia"]', cpfRef);

  if (item.dataApuracao) {
    setValor('[name="finalidadeDARF.periodoApuracao"]', item.dataApuracao);
  }

  if (calcularVencimento) {
    const agora = new Date();
    const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
    const diaFmt = `${String(ultimoDia.getDate()).padStart(2, '0')}/${String(ultimoDia.getMonth() + 1).padStart(2, '0')}/${ultimoDia.getFullYear()}`;
    setValor('[name="finalidadeDARF.dataVencimento"]', diaFmt);
  }

  const valLimpo = String(item.valor || '').replace(/[^\d,.]/g, '').trim();
  if (valLimpo) setValor('[name="finalidadeDARF.valorPrincipal"]', valLimpo);
}

function configurarValorEResgate(item: ItemAlvara): void {
  setChosen('#cb_tipoResgate', 'RESGATE_PARCIAL');
  const valLimpo = String(item.valor || '').replace(/[^\d,.]/g, '').trim();
  if (valLimpo) {
    setValor('#valor_real', valLimpo);
    setValor('[name="solicitacaoTransiente.valorReal"]', valLimpo);
  }
  marcarRadio('#rb_comCorrecao');
}

function resolverFinalidadeBancaria(item: ItemAlvara): 'CREDITO_CONTA_BB' | 'CREDITO_CONTA_OUTRO_BANCO' {
  const bancoStr = item.dados?.banco || item.banco || '';
  const ehBB = /Banco do Brasil|^001\b/i.test(bancoStr);
  return ehBB ? 'CREDITO_CONTA_BB' : 'CREDITO_CONTA_OUTRO_BANCO';
}

export async function executarPreenchimentoSiscondj(tipo: string, item: ItemAlvara): Promise<void> {
  switch (tipo) {
    case 'Crédito do exequente': {
      emitirStatus('Preenchendo Crédito do Exequente...');
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('1', item.destinatarioDocumento || item.destinatarioNome);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus('Crédito do Exequente preenchido!', 'ok');
      break;
    }
    case 'FGTS': {
      emitirStatus('FGTS: em regra expedido via ofício CEF.', 'warn');
      window.alert('FGTS: O pagamento é expedido via ofício bancário à CEF. Utilize o botão "Gerar Ofício".');
      break;
    }
    case 'Contribuições previdenciárias — INSS':
    case 'INSS': {
      emitirStatus('Preenchendo INSS (DARF / GPS)...');
      selecionarTipoFinalidade('DARF');
      await sleep(300);
      await configurarBeneficiario('1', item.destinatarioDocumento || item.destinatarioNome);
      await sleep(300);
      configurarDarf(item);
      configurarValorEResgate(item);
      emitirStatus('INSS preenchido!', 'ok');
      break;
    }
    case 'Custas': {
      emitirStatus('Preenchendo Custas (GRU)...');
      selecionarTipoFinalidade('GRU');
      await sleep(300);
      await configurarBeneficiario('5', item.destinatarioNome);
      await sleep(300);
      configurarValorEResgate(item);
      emitirStatus('Custas (GRU) preenchidas!', 'ok');
      break;
    }
    case 'Imposto de Renda':
    case 'IRPF':
    case 'DARF': {
      emitirStatus('Preenchendo Imposto de Renda (DARF)...');
      selecionarTipoFinalidade('DARF');
      await sleep(300);
      await configurarBeneficiario('1', item.destinatarioDocumento || item.destinatarioNome);
      await sleep(300);
      configurarDarf(item, false);
      configurarValorEResgate(item);

      const pendencias: string[] = [];
      const valorCampo = (seletor: string) =>
        document.querySelector<HTMLInputElement | HTMLSelectElement>(seletor)?.value.trim() || '';
      if (valorCampo('#cb_tipoFinalidade') !== 'DARF') pendencias.push('finalidade DARF');
      if (valorCampo('#cb_tipoBeneficiario') !== '1') pendencias.push('tipo de beneficiário');
      const documento = String(item.destinatarioDocumento || '').replace(/\D/g, '');
      const nome = String(item.destinatarioNome || '').trim().toLowerCase();
      const beneficiario = document.querySelector<HTMLSelectElement>('#comboBeneficiario')?.selectedOptions[0];
      if (!beneficiario || beneficiario.value === '0' || !(
        (documento && beneficiario.value.replace(/\D/g, '').includes(documento)) ||
        (nome && beneficiario.text.toLowerCase().includes(nome))
      )) pendencias.push('beneficiário');
      if (!documento || !valorCampo('[name="finalidadeDARF.numeroReferencia"]')) pendencias.push('CPF/CNPJ de referência');
      if (!valorCampo('[name="finalidadeDARF.codigo.id"]')) pendencias.push('código de receita');
      if (!valorCampo('[name="finalidadeDARF.periodoApuracao"]')) pendencias.push('período de apuração');
      if (!valorCampo('[name="finalidadeDARF.dataVencimento"]')) pendencias.push('vencimento');
      if (parseMoedaBrl(item.valor) <= 0 || !valorCampo('[name="finalidadeDARF.valorPrincipal"]') ||
          !valorCampo('#valor_real')) pendencias.push('valor');
      if (valorCampo('#cb_tipoResgate') !== 'RESGATE_PARCIAL') pendencias.push('tipo de resgate');
      if (!document.querySelector<HTMLInputElement>('#rb_comCorrecao')?.checked) pendencias.push('correção');
      if (pendencias.length) {
        emitirStatus(`Imposto de Renda: confira/preencha ${pendencias.join(', ')}.`, 'warn');
      } else {
        emitirStatus('Imposto de Renda (DARF) preenchido; confira os dados antes de emitir.', 'ok');
      }
      break;
    }
    case 'Honorários advocatícios (autor)':
    case 'Honorários advocatícios': {
      emitirStatus('Preenchendo Honorários Advocatícios...');
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('9', item.destinatarioNome || item.dados?.advogadoNome);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus('Honorários Advocatícios preenchidos!', 'ok');
      break;
    }
    case 'Honorários advocatícios (reclamada)': {
      emitirStatus('Preenchendo Honorários Advocatícios (Ré)...');
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('10', item.destinatarioNome || item.dados?.advogadoNome);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus('Honorários da Ré preenchidos!', 'ok');
      break;
    }
    case 'Honorários periciais': {
      emitirStatus(`Preenchendo Honorários Periciais (${item.perito || ''})...`);
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('11', item.destinatarioDocumento, true);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus('Honorários Periciais preenchidos!', 'ok');
      break;
    }
    case 'Devolução à reclamada': {
      emitirStatus('Preenchendo Devolução à Reclamada...');
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('5', item.destinatarioDocumento || item.destinatarioNome);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus('Devolução à Reclamada preenchida!', 'ok');
      break;
    }
    default: {
      emitirStatus(`Preenchendo ${tipo}...`);
      const finalidade = resolverFinalidadeBancaria(item);
      selecionarTipoFinalidade(finalidade);
      await sleep(300);
      await configurarBeneficiario('1', item.destinatarioDocumento || item.destinatarioNome);
      await sleep(300);
      configurarTitularConta(item);
      configurarContaBancaria(item, finalidade);
      configurarValorEResgate(item);
      emitirStatus(`${tipo} preenchido!`, 'ok');
    }
  }
}

// ─────────────────────────────────────────────────────────────────
// AUTOMAÇÃO DE NAVEGAÇÃO ENTRE TELAS NO SISCONDJ
// ─────────────────────────────────────────────────────────────────

let consultaIniciada = false;
let mandatoClicado = false;
let parcelaExpandida = false;
let parcelaSelecionada = false;
let automacaoTimerId: number | null = null;

export function resetarFlagsAutomacaoSiscondj(): void {
  consultaIniciada = false;
  mandatoClicado = false;
  parcelaExpandida = false;
  parcelaSelecionada = false;
}

export function executarFluxoConsultaContasSiscondj(): void {
  if (mandatoClicado) return;

  const w = obterPageWin();
  const inputProc = document.getElementById('numeroProcesso') as HTMLInputElement | null;
  const btnBuscar = document.getElementById('bt_buscar') as HTMLElement | null;
  const tabelaContas = document.getElementById('table_contas');
  const btnEmitirMandato = document.getElementById('bt_emitir_mandato') as HTMLElement | null;

  if (tabelaContas) {
    const contas = lerContasJudiciaisDom();
    const contasComSaldo = contas.filter((c) => c.saldoValor > 0 && !c.carregando);

    if (contasComSaldo.length > 0) {
      const alvo = contasComSaldo[0]!;
      emitirStatus(`Contas localizadas! Valor disponível: ${alvo.saldoTexto}. Emitindo mandado...`, 'ok');

      if (btnEmitirMandato && !mandatoClicado) {
        mandatoClicado = true;
        setTimeout(() => {
          if (typeof w.executarAcao_bt_emitir_mandato === 'function') {
            try {
              w.executarAcao_bt_emitir_mandato();
            } catch {
              btnEmitirMandato.click();
            }
          } else {
            btnEmitirMandato.click();
          }
        }, 500);
      }
      return;
    }
  }

  if (inputProc && !consultaIniciada) {
    let numProc = obterNumeroProcessoSalvoAlvara();

    if (!numProc) {
      const param = new URLSearchParams(window.location.search).get('numeroDoProcesso');
      if (param) {
        numProc = decodeURIComponent(param).replace(/^avjtSiscondjConsultarAlvaras/i, '').trim();
      }
    }

    if (!numProc) {
      numProc = inputProc.value.trim();
    }

    if (numProc) {
      if (inputProc.value.trim() !== numProc) {
        inputProc.value = numProc;
        inputProc.dispatchEvent(new Event('input', { bubbles: true }));
        inputProc.dispatchEvent(new Event('change', { bubbles: true }));
        if (typeof w.Mascara === 'function' && w.ProcessoNumero) {
          try {
            w.Mascara(inputProc, w.ProcessoNumero);
          } catch {
            // Silencioso
          }
        }
      }

      emitirStatus(`Processo ${numProc} preenchido. Clicando em buscar...`);

      if (btnBuscar) {
        consultaIniciada = true;
        setTimeout(() => {
          if (typeof w.executarAcao_bt_buscar === 'function') {
            try {
              w.executarAcao_bt_buscar();
            } catch {
              btnBuscar.click();
            }
          } else {
            btnBuscar.click();
          }
        }, 400);
      }
    }
  }
}

export function executarFluxoNovoMandadoSiscondj(): void {
  if (parcelaSelecionada) return;

  const w = obterPageWin();
  const tabelaContas = document.getElementById('table_contas') || document.querySelector('table.relatorio');
  if (!tabelaContas) return;

  const contas = lerContasJudiciaisDom();
  if (contas.length === 0) return;

  const contasComSaldo = contas.filter((c) => c.saldoValor > 0 && !c.carregando);
  if (contasComSaldo.length === 0) {
    emitirStatus('Aguardando povoamento do valor disponível nas contas judiciais...');
    return;
  }

  const contaComSaldo = contasComSaldo[0]!;
  const contaId = contaComSaldo.id;

  const subTabela = contaId
    ? document.getElementById(`contaId_${contaId}`)
    : document.querySelector<HTMLElement>('tr.subtabela');
  const estaExpandida = Boolean(subTabela && subTabela.style.display !== 'none');

  if (!estaExpandida && !parcelaExpandida) {
    const btnSoma = contaComSaldo.linhaEl.querySelector<HTMLElement>(
      'img[onclick*="abrirParcelasEvent"], img[src*="soma-ico"], img#ico-img, img[alt="Parcelas"]',
    );
    if (btnSoma) {
      emitirStatus(`Expandindo parcelas da conta judicial ${contaId}...`);
      parcelaExpandida = true;
      setTimeout(() => {
        if (contaId && typeof w.abrirParcelasEvent === 'function') {
          try {
            w.abrirParcelasEvent(contaId, new MouseEvent('click'));
          } catch {
            btnSoma.click();
          }
        } else {
          btnSoma.click();
        }
      }, 300);
    }
    return;
  }

  if (subTabela) {
    const parcelas = lerParcelasContaDom(contaId);
    const aindaCarregando = subTabela.querySelector('img.rotate, img[src*="refresh"]');
    if (aindaCarregando) {
      emitirStatus('Aguardando atualização dos saldos das parcelas...');
      return;
    }

    const parcelaAlvo = parcelas.find((p) => p.saldoValor > 0);
    if (parcelaAlvo && !parcelaSelecionada) {
      const chk = parcelaAlvo.checkboxEl;
      if (chk) {
        parcelaSelecionada = true;
        emitirStatus(`Parcela com saldo encontrada (${parcelaAlvo.saldoTexto})! Selecionando...`, 'ok');
        setTimeout(() => {
          if (!chk.checked) chk.click();
          emitirStatus(`Parcela selecionada (${parcelaAlvo.saldoTexto})! Pronto para emissão de alvará.`, 'ok');
        }, 300);
      }
    } else if (!parcelaAlvo && parcelas.length > 0) {
      emitirStatus('Nenhuma parcela com saldo disponível positivo identificada.', 'warn');
    }
  }
}

export function iniciarAutomacaoSiscondj(): void {
  if (!ehPaginaSiscondj()) return;
  if (automacaoTimerId !== null) return;

  const executarPasso = () => {
    const url = window.location.href;
    if (url.includes('/pages/mandado/pagamento/new')) {
      executarFluxoNovoMandadoSiscondj();
    } else if (url.includes('/pages/movimentacao/conta/new') || document.getElementById('numeroProcesso')) {
      executarFluxoConsultaContasSiscondj();
    }
  };

  automacaoTimerId = window.setInterval(executarPasso, 800);
  executarPasso();
}
