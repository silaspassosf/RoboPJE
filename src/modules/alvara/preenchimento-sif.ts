// Motor de preenchimento no SIF (CEF) — Fase 2 (Angular Material).
// Portado de Script/alvara/preenchimento_sif.js.

import type { ItemAlvara } from './estado';
import type { StatusDockCallback } from './preenchimento-siscondj';

let statusCallback: StatusDockCallback = (msg) => {
  console.info('[RoboPJE][sif]', msg);
};

export function registrarStatusDockSif(cb: StatusDockCallback): void {
  statusCallback = cb;
}

function emitirStatus(msg: string, tipo?: 'info' | 'ok' | 'warn'): void {
  statusCallback(msg, tipo);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ehPaginaSif(loc: Pick<Location, 'href' | 'pathname'> = window.location): boolean {
  const href = (loc.href || '').toLowerCase();
  const path = (loc.pathname || '').toLowerCase();
  return href.includes('.jus.br/sif') || path.startsWith('/sif');
}

function normalizar(str: unknown): string {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function limparValorMonetario(valor: unknown): string {
  return String(valor ?? '').replace(/[^\d,]/g, '').trim();
}

function hojeDDMMYYYY(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function hojeMMYYYY(): string {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}${d.getFullYear()}`;
}

function vencimentoDiasDDMMYYYY(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function ultimoDiaMesDDMMYYYY(): string {
  const agora = new Date();
  const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
  return `${String(ultimoDia.getDate()).padStart(2, '0')}/${String(ultimoDia.getMonth() + 1).padStart(2, '0')}/${ultimoDia.getFullYear()}`;
}

function esperarElemento(seletor: string, timeoutMs = 4000): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const imediato = document.querySelector<HTMLElement>(seletor);
    if (imediato) {
      resolve(imediato);
      return;
    }
    const inicio = Date.now();
    const iv = window.setInterval(() => {
      const el = document.querySelector<HTMLElement>(seletor);
      if (el) {
        window.clearInterval(iv);
        resolve(el);
      } else if (Date.now() - inicio >= timeoutMs) {
        window.clearInterval(iv);
        resolve(null);
      }
    }, 120);
  });
}

function setInputAngular(
  seletorOuEl: string | HTMLInputElement | HTMLTextAreaElement | null,
  valor: string,
): boolean {
  const el =
    typeof seletorOuEl === 'string'
      ? document.querySelector<HTMLInputElement | HTMLTextAreaElement>(seletorOuEl)
      : seletorOuEl;
  if (!el || !valor) return false;

  try {
    el.focus();
    const proto =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, String(valor));
    } else {
      el.value = String(valor);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  } catch (err) {
    console.warn('[RoboPJE][sif] erro ao preencher input:', err);
    return false;
  }
}

async function selecionarMatSelect(
  seletorOuEl: string | HTMLElement | null,
  textoOuRegex: string | RegExp,
): Promise<boolean> {
  const el =
    typeof seletorOuEl === 'string' ? document.querySelector<HTMLElement>(seletorOuEl) : seletorOuEl;
  if (!el || !textoOuRegex) return false;

  el.click();
  await sleep(250);

  const opcoes = await new Promise<HTMLElement[]>((resolve) => {
    const inicio = Date.now();
    const iv = window.setInterval(() => {
      const list = document.querySelectorAll<HTMLElement>('.cdk-overlay-pane mat-option, mat-option');
      if (list.length > 0 || Date.now() - inicio >= 2500) {
        window.clearInterval(iv);
        resolve(Array.from(list));
      }
    }, 100);
  });

  if (opcoes.length === 0) return false;

  const alvoNorm = textoOuRegex instanceof RegExp ? null : normalizar(textoOuRegex);
  let escolhida: HTMLElement | null = null;

  for (const opt of opcoes) {
    const txt = (opt.textContent ?? '').trim();
    if (textoOuRegex instanceof RegExp) {
      if (textoOuRegex.test(txt)) {
        escolhida = opt;
        break;
      }
    } else if (normalizar(txt) === alvoNorm) {
      escolhida = opt;
      break;
    }
  }

  if (!escolhida && alvoNorm) {
    for (const opt of opcoes) {
      const txtNorm = normalizar(opt.textContent ?? '');
      if (txtNorm.includes(alvoNorm) || alvoNorm.includes(txtNorm)) {
        escolhida = opt;
        break;
      }
    }
  }

  if (!escolhida && alvoNorm) {
    const partes = alvoNorm.split(' ').filter((p) => p.length > 2);
    if (partes.length >= 2) {
      const primeiro = partes[0]!;
      const ultimo = partes[partes.length - 1]!;
      escolhida =
        opcoes.find((opt) => {
          const t = normalizar(opt.textContent ?? '');
          return t.includes(primeiro) && t.includes(ultimo);
        }) ?? null;
    }
  }

  if (escolhida) {
    escolhida.click();
    await sleep(250);
    return true;
  }

  const backdrop = document.querySelector<HTMLElement>('.cdk-overlay-backdrop');
  backdrop?.click();
  return false;
}

async function selecionarAutocomplete(
  seletorOuEl: string | HTMLInputElement | null,
  textoOuCodigo: string,
): Promise<boolean> {
  const el =
    typeof seletorOuEl === 'string'
      ? document.querySelector<HTMLInputElement>(seletorOuEl)
      : seletorOuEl;
  if (!el || !textoOuCodigo) return false;

  setInputAngular(el, String(textoOuCodigo));
  await sleep(350);

  const opcoes = Array.from(
    document.querySelectorAll<HTMLElement>('.cdk-overlay-pane mat-option, mat-option'),
  );
  if (opcoes.length === 0) return true;

  const alvoNorm = normalizar(textoOuCodigo);
  const escolhida = opcoes.find((o) => normalizar(o.textContent).includes(alvoNorm)) ?? opcoes[0];
  if (escolhida) {
    escolhida.click();
    await sleep(250);
    return true;
  }
  return false;
}

function encontrarCampoPorRotulo(palavrasChave: string[], tipo: 'input' | 'select' = 'input'): HTMLElement | null {
  const root = document.querySelector('pje-form-alvara') || document;
  const termos = palavrasChave.map(normalizar);
  const seletores =
    tipo === 'select'
      ? 'mat-select, select'
      : 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"])';

  const candidatos = Array.from(root.querySelectorAll<HTMLElement>(seletores));
  for (const el of candidatos) {
    const meta = normalizar(
      [
        el.getAttribute('formcontrolname'),
        el.getAttribute('data-placeholder'),
        el.getAttribute('placeholder'),
        el.getAttribute('aria-label'),
        el.getAttribute('name'),
        el.id,
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (termos.some((t) => meta.includes(t))) return el;
  }

  const fields = Array.from(root.querySelectorAll('mat-form-field'));
  for (const field of fields) {
    const label = normalizar(field.querySelector('mat-label, label')?.textContent ?? '');
    if (!label) continue;
    if (termos.some((t) => label.includes(t))) {
      const ctrl = field.querySelector<HTMLElement>(seletores);
      if (ctrl) return ctrl;
    }
  }
  return null;
}

function extrairNumeroProcessoDaTelaSif(): string {
  const card = document.querySelector<HTMLElement>('pje-dado-processo mat-card-title');
  const mCard = card?.innerText?.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/);
  if (mCard?.[0]) return mCard[0];
  const mUrl = window.location.href.match(/\/(\d{20})\//);
  return mUrl?.[1] ?? '';
}

function extrairContaJudicialDaTelaSif(): string {
  const mUrl = window.location.href.match(/\/104\/(\d+)/);
  if (mUrl?.[1]) return mUrl[1];
  const card = document.querySelector<HTMLElement>('pje-dado-conta mat-card-title[class*="dados-conta"]');
  if (card) {
    const digitos = (card.innerText || '').replace(/\D/g, '');
    if (digitos.length >= 10) return digitos;
  }
  return '';
}

export async function buscarContasSif(numeroProcesso: string): Promise<Array<Record<string, unknown>>> {
  const num20 = String(numeroProcesso || '').replace(/\D/g, '');
  if (num20.length !== 20) return [];
  try {
    const resp = await fetch(`${window.location.origin}/sif-financeiro-api/api/listas/contas/${num20}`, {
      credentials: 'include',
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as
      | Array<Record<string, unknown>>
      | { resultado?: Array<Record<string, unknown>> };
    return Array.isArray(data) ? data : Array.isArray(data?.resultado) ? data.resultado : [];
  } catch {
    return [];
  }
}

async function obterDataAtualizacaoSif(item: ItemAlvara): Promise<string> {
  if (item.dataApuracao) return item.dataApuracao;
  try {
    const num20 = extrairNumeroProcessoDaTelaSif().replace(/\D/g, '');
    const conta = extrairContaJudicialDaTelaSif();
    if (num20.length === 20 && conta) {
      const resp = await fetch(
        `${window.location.origin}/sif-financeiro-api/api/contas/${num20}/104/${conta}/detalhes`,
        { credentials: 'include' },
      );
      if (resp.ok) {
        const dados = (await resp.json()) as { dtDeposito?: string };
        if (dados?.dtDeposito) {
          const dt = new Date(dados.dtDeposito);
          if (!Number.isNaN(dt.getTime())) {
            return dt.toLocaleDateString('pt-BR');
          }
        }
      }
    }
  } catch {
    // Fallback hoje
  }
  return hojeDDMMYYYY();
}

async function selecionarTipoAlvaraSif(textoTipo: string): Promise<boolean> {
  const sel =
    (await esperarElemento('pje-form-alvara mat-select[placeholder="Confeccionar Alvará"]', 3000)) ||
    encontrarCampoPorRotulo(['confeccionar alvara', 'tipo de alvara', 'tipo alvara'], 'select');
  if (!sel) {
    emitirStatus('Campo "Confeccionar Alvará" não encontrado na tela SIF.', 'warn');
    return false;
  }
  if (normalizar(sel.textContent).includes(normalizar(textoTipo))) {
    return true;
  }
  const ok = await selecionarMatSelect(sel, textoTipo);
  await sleep(400);
  return ok;
}

async function configurarBeneficiarioSif(
  item: ItemAlvara,
  opcoes: { usarAdvogado?: boolean } = {},
): Promise<void> {
  const nomeAlvo = (item.destinatarioNome || item.perito || item.dados?.advogadoNome || '').trim();
  const docAlvo = String(
    item.dados?.contaJuridica && item.dados?.cnpj
      ? item.dados.cnpj
      : item.destinatarioDocumento || item.dados?.cnpj || '',
  ).replace(/\D/g, '');

  const selBenef = document.querySelector<HTMLElement>('pje-form-alvara mat-select[formcontrolname="beneficiario"]');
  if (selBenef && nomeAlvo) {
    await selecionarMatSelect(selBenef, nomeAlvo);
    await sleep(300);
  }

  const selRep = document.querySelector<HTMLElement>('pje-form-alvara mat-select[formcontrolname="representacaoForm"]');
  if (selRep) {
    if (opcoes.usarAdvogado && item.dados?.advogadoNome) {
      const okAdv = await selecionarMatSelect(selRep, item.dados.advogadoNome);
      if (!okAdv) await selecionarMatSelect(selRep, 'Jus Postulandi');
    } else {
      await selecionarMatSelect(selRep, 'Jus Postulandi');
    }
    await sleep(300);
  }

  if (docAlvo) {
    const ehPj = docAlvo.length >= 12 || Boolean(item.dados?.contaJuridica);
    const radio = document.querySelector<HTMLInputElement>(
      ehPj ? 'pje-form-alvara input[value="juridica"]' : 'pje-form-alvara input[value="fisica"]',
    );
    if (radio) {
      radio.click();
      await sleep(200);
    }

    const inputDoc =
      document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname="numeroDocumento"]') ||
      (encontrarCampoPorRotulo(['cpf', 'cnpj', 'documento'], 'input') as HTMLInputElement | null);
    if (inputDoc) {
      setInputAngular(inputDoc, docAlvo);
      await sleep(200);
    }

    const btnPesquisar = document.querySelector<HTMLButtonElement>(
      ehPj
        ? 'pje-form-alvara button[aria-label="Pesquisar CNPJ"], pje-form-alvara button[aria-label="Pesquisar"]'
        : 'pje-form-alvara button[aria-label="Pesquisar CPF"], pje-form-alvara button[aria-label="Pesquisar"]',
    );
    if (btnPesquisar) {
      btnPesquisar.click();
      await sleep(450);
    }
  }

  const inputTitular =
    document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname="titular"]') ||
    (encontrarCampoPorRotulo(['nome do titular', 'titular'], 'input') as HTMLInputElement | null);
  if (inputTitular && !inputTitular.value.trim()) {
    const titularNome = item.dados?.contaJuridica ? item.dados?.razaoSocial || nomeAlvo : nomeAlvo;
    if (titularNome) setInputAngular(inputTitular, titularNome);
  }
}

function separarNumeroEDv(str: string): { numero: string; dv: string } {
  const limpo = String(str || '').trim();
  if (!limpo) return { numero: '', dv: '' };
  const m = limpo.match(/^(.+?)[/\s-]+([0-9Xx])$/);
  if (m?.[1] && m[2]) {
    return { numero: m[1].replace(/\D/g, ''), dv: m[2].toUpperCase() };
  }
  return { numero: limpo.replace(/\D/g, ''), dv: '' };
}

async function configurarContaBancariaSif(item: ItemAlvara): Promise<void> {
  const bancoStr = String(item.dados?.banco || item.banco || '').trim();
  const codBanco = (item.dados?.codigoBanco || bancoStr.match(/\b(\d{3})\b/)?.[1] || '').trim();
  const nomeBanco = bancoStr.replace(/^\d+\s*[-—–]\s*/, '').trim();
  const agRaw = String(item.dados?.agencia || '').trim();
  const ccRaw = String(item.dados?.conta || '').trim();
  const tipoConta = String(item.dados?.tipoConta || '').trim();
  const ehPoupanca = /poup/i.test(tipoConta);

  if (codBanco || nomeBanco) {
    const termoBanco = codBanco || nomeBanco;
    const selBanco =
      document.querySelector<HTMLElement>('pje-form-alvara mat-select[formcontrolname*="banco" i]') ||
      encontrarCampoPorRotulo(['banco', 'instituicao financeira'], 'select');
    if (selBanco) {
      const okCod = codBanco ? await selecionarMatSelect(selBanco, new RegExp(`\\b${codBanco}\\b`)) : false;
      if (!okCod && nomeBanco) {
        await selecionarMatSelect(selBanco, nomeBanco);
      }
    } else {
      const inpBanco =
        document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname*="banco" i]') ||
        (encontrarCampoPorRotulo(['banco', 'instituicao financeira'], 'input') as HTMLInputElement | null);
      if (inpBanco) {
        await selecionarAutocomplete(inpBanco, termoBanco);
      }
    }
    await sleep(250);
  }

  const selTipoConta =
    document.querySelector<HTMLElement>(
      'pje-form-alvara mat-select[formcontrolname*="tipoConta" i], pje-form-alvara mat-select[formcontrolname*="tipo_conta" i]',
    ) || encontrarCampoPorRotulo(['tipo de conta', 'tipo conta'], 'select');
  if (selTipoConta) {
    await selecionarMatSelect(selTipoConta, ehPoupanca ? 'Poupança' : 'Corrente');
    await sleep(200);
  }

  if (agRaw) {
    const agSep = separarNumeroEDv(agRaw);
    const inpAgDv = encontrarCampoPorRotulo(
      ['digito agencia', 'dv agencia', 'digito verificador agencia'],
      'input',
    ) as HTMLInputElement | null;
    const inpAg =
      document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname*="agencia" i]') ||
      (encontrarCampoPorRotulo(['agencia'], 'input') as HTMLInputElement | null);
    if (inpAg) {
      setInputAngular(inpAg, inpAgDv ? agSep.numero : agRaw.replace(/[^0-9Xx-]/g, ''));
    }
    if (inpAgDv && agSep.dv) {
      setInputAngular(inpAgDv, agSep.dv);
    }
  }

  if (ccRaw) {
    const ccSep = separarNumeroEDv(ccRaw);
    const inpCcDv =
      document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname*="digito" i]') ||
      (encontrarCampoPorRotulo(
        ['digito conta', 'dv conta', 'digito verificador', 'digito'],
        'input',
      ) as HTMLInputElement | null);
    const inpCc =
      document.querySelector<HTMLInputElement>('pje-form-alvara input[data-placeholder="Número da Conta"]') ||
      document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname*="conta" i]') ||
      (encontrarCampoPorRotulo(['numero da conta', 'conta'], 'input') as HTMLInputElement | null);
    if (inpCc) {
      setInputAngular(inpCc, inpCcDv ? ccSep.numero : ccRaw.replace(/[^0-9Xx-]/g, ''));
    }
    if (inpCcDv && ccSep.dv) {
      setInputAngular(inpCcDv, ccSep.dv);
    }
  }
}

async function configurarValorEDataSif(item: ItemAlvara): Promise<void> {
  const valLimpo = limparValorMonetario(item.valor);
  if (valLimpo) {
    const inpValor =
      document.querySelector<HTMLInputElement>('pje-form-alvara input[formcontrolname="valor"]') ||
      (encontrarCampoPorRotulo(['valor'], 'input') as HTMLInputElement | null);
    if (inpValor) setInputAngular(inpValor, valLimpo);
  }

  const dtAtualizacao = await obterDataAtualizacaoSif(item);
  const inpData = document.querySelector<HTMLInputElement>(
    'pje-form-alvara input[formcontrolname="dataAtualizacao"]',
  );
  if (inpData && dtAtualizacao) {
    setInputAngular(inpData, dtAtualizacao);
  }
}

async function configurarDarfSif(item: ItemAlvara, codigoPadrao: string): Promise<void> {
  const codigo = item.codigoReceita || codigoPadrao || '1889';
  await selecionarAutocomplete('pje-form-alvara input[formcontrolname="recolhimento"]', codigo);

  const cpfRef = String(item.destinatarioDocumento || '').replace(/\D/g, '');
  const numProc = extrairNumeroProcessoDaTelaSif().replace(/\D/g, '');
  const referencia =
    codigo === '1889' && cpfRef
      ? cpfRef
      : numProc.length === 20
        ? numProc.slice(0, 13)
        : cpfRef || numProc;

  if (referencia) {
    setInputAngular('pje-form-alvara input[formcontrolname="numeroReferencia"]', referencia);
  }

  const dtVenc = codigo === '1889' ? ultimoDiaMesDDMMYYYY() : vencimentoDiasDDMMYYYY(60);
  setInputAngular('pje-form-alvara input[formcontrolname="dataVencimento"]', dtVenc);
  setInputAngular('pje-form-alvara input[formcontrolname="dataApuracao"]', item.dataApuracao || hojeMMYYYY());

  const nomeContrib = (item.destinatarioNome || '').trim();
  if (nomeContrib) {
    await selecionarMatSelect('pje-form-alvara mat-select[formcontrolname="contribuinte"]', nomeContrib);
  }

  await configurarValorEDataSif(item);
}

async function configurarGruSif(item: ItemAlvara): Promise<void> {
  await selecionarAutocomplete(
    'pje-form-alvara input[formcontrolname="recolhimento"]',
    item.codigoReceita || '18740-2',
  );
  setInputAngular('pje-form-alvara input[formcontrolname="competencia"]', hojeMMYYYY());
  setInputAngular('pje-form-alvara input[formcontrolname="dataVencimento"]', vencimentoDiasDDMMYYYY(60));

  const nomeContrib = (item.destinatarioNome || '').trim();
  if (nomeContrib) {
    await selecionarMatSelect('pje-form-alvara mat-select[formcontrolname="contribuinte"]', nomeContrib);
  }

  await configurarValorEDataSif(item);
}

async function preencherTransferenciaSif(
  item: ItemAlvara,
  rotulo: string,
  opcoesBenef: { usarAdvogado?: boolean } = {},
): Promise<void> {
  emitirStatus(`SIF: Preenchendo ${rotulo}...`);
  await selecionarTipoAlvaraSif('Transferência ao Beneficiário');
  await configurarBeneficiarioSif(item, opcoesBenef);
  await configurarContaBancariaSif(item);
  await configurarValorEDataSif(item);
  emitirStatus(`SIF: ${rotulo} preenchido!`, 'ok');
}

export async function executarPreenchimentoSif(tipo: string, item: ItemAlvara): Promise<boolean> {
  if (!document.querySelector('pje-form-alvara')) {
    emitirStatus('Abra o formulário de Novo Alvará no SIF antes de clicar em Preencher.', 'warn');
    return false;
  }

  switch (tipo) {
    case 'Crédito do exequente':
      await preencherTransferenciaSif(item, 'Crédito do Exequente');
      break;
    case 'FGTS':
      emitirStatus('FGTS: em regra expedido via ofício CEF.', 'warn');
      window.alert('FGTS: O pagamento é expedido via ofício bancário à CEF. Utilize o botão "Gerar Ofício".');
      break;
    case 'Contribuições previdenciárias — INSS':
    case 'INSS':
      emitirStatus('SIF: Preenchendo INSS (DARF 6092)...');
      await selecionarTipoAlvaraSif('Documento de Arrecadação de Receitas Federais DARF');
      await configurarDarfSif(item, '6092');
      emitirStatus('SIF: INSS (DARF) preenchido!', 'ok');
      break;
    case 'Custas':
      emitirStatus('SIF: Preenchendo Custas (GRU Judicial)...');
      await selecionarTipoAlvaraSif('Guia de Recolhimento da União - GRU JUDICIAL');
      await configurarGruSif(item);
      emitirStatus('SIF: Custas (GRU) preenchidas!', 'ok');
      break;
    case 'Imposto de Renda':
    case 'IRPF':
    case 'DARF':
      emitirStatus('SIF: Preenchendo Imposto de Renda (DARF 1889)...');
      await selecionarTipoAlvaraSif('Documento de Arrecadação de Receitas Federais DARF');
      await configurarDarfSif(item, '1889');
      emitirStatus('SIF: Imposto de Renda (DARF 1889) preenchido!', 'ok');
      break;
    case 'Honorários advocatícios (autor)':
    case 'Honorários advocatícios':
      await preencherTransferenciaSif(item, 'Honorários Advocatícios (Autor)', { usarAdvogado: true });
      break;
    case 'Honorários advocatícios (reclamada)':
      await preencherTransferenciaSif(item, 'Honorários Advocatícios (Ré)', { usarAdvogado: true });
      break;
    case 'Honorários periciais':
      await preencherTransferenciaSif(item, `Honorários Periciais (${item.perito || ''})`);
      break;
    case 'Devolução à reclamada':
      await preencherTransferenciaSif(item, 'Devolução à Reclamada');
      break;
    default:
      await preencherTransferenciaSif(item, tipo || 'Verba');
  }
  return true;
}
