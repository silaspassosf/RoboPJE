import { extrairIdProcessoDaUrl } from '@/core/http/pje-client';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { extrairTextoDocumentoAberto } from './extrator-doc';

export const DEBITO_STORAGE_KEY = 'pje_registrar_debito';

export interface BlocoDebito {
  dataCalculo: string | null;
  credito: string | null;
  fgts: string | null;
  inss: string | null;
  inssDetalhes: { reclamante: string | null; reclamada: string | null };
  honAdv: string | null;
  honAdvDetalhes: { autor: string | null; reu: string | null };
  custas: string | null;
  honPericiais: string | null;
  honPericiaisDetalhes: string[] | null;
}

export interface EstadoDebitoPersistido {
  blocos: BlocoDebito[];
  blocoAtual: number;
  processoId: string;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function parseDinheiroBr(v: string | null | undefined): number {
  if (!v) return 0;
  return Number.parseFloat(v.replace(/[^\d,]/g, '').replace(',', '.')) || 0;
}

export function formatarDinheiroBr(n: number): string {
  if (!Number.isFinite(n)) return '0,00';
  return n
    .toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const RE = {
  dataCalculo: /atualizad[\s\S]{0,60}?(\d{2}\/\d{2}\/\d{4})/i,
  dataCalculoFallback:
    /inss[\s\S]{0,100}?(\d{2}\/\d{2}\/\d{4})|(\d{2}\/\d{2}\/\d{4})[\s\S]{0,100}?inss/i,
  credito: /crédito\s+do\s+(?:autor|reclamante|demandante)[\s\S]{0,30}?R\$\s*([\d.,]+)/i,
  creditoSimples: /fixando\s+o\s+crédito\s+em\s+R\$\s*([\d.,]+)/i,
  creditoUnico:
    /fix(?:ando|o|a|ados?)\s+(?:o\s+)?(?:valor\s+(?:d[oe]\s+)?)?crédito[^R]{0,60}R\$\s*([\d.,]+)/i,
  creditoFixado:
    /(?:fixando|fixo|fixa|fixados?)\s+(?:o\s+)?(?:valor\s+d[oe]\s+)?crédito[\s\S]{0,40}?R\$\s*([\d.,]+)/i,
  fgts: /R\$\s*([\d.,]+)[\s\S]{0,30}?FGTS|FGTS[\s\S]{0,60}?R\$\s*([\d.,]+)/i,
  inssReclamante: /\(cota\s+do\s+reclamante\)[\s\S]{0,100}?R\$\s*([\d.,]+)/i,
  inssReclamada: /cota[\s-]*parte\s+no\s+INSS[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  honAdvReclamada:
    /honorários\s+advocatícios\s+(?:sucumbenciais\s+)?pela\s+reclamada[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  honAdvReclamante:
    /honorários\s+sucumbenciais\s+pelo\s+(?:autor|reclamante)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  custas: /custas\s+de\s*(?:\|\s*)?R\$\s*([\d.,]+)(?:\s*\|)?/i,
  honTecnicos: /honorários\s+(?:periciais\s+)?técnicos[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  honMedicos: /honorários\s+médicos[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  honContabeis: /honorários\s+(?:periciais\s+)?contábeis[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  honConhecimento:
    /honorários\s+periciais\s+da\s+fase\s+de\s+conhecimento[\s\S]{0,200}?R\$\s*([\d.,]+)/i,
};

export function extrairDadosDebitoParte(txtRaw: string, isPrimeiro: boolean): BlocoDebito {
  const txt = String(txtRaw ?? '')
    .replace(/ \| /g, ' ')
    .replace(/[ \t]{2,}/g, ' ');

  const m = (re: RegExp): string | null => {
    const match = txt.match(re);
    if (!match) return null;
    for (let i = 1; i < match.length; i++) {
      if (match[i]) return match[i]!.trim();
    }
    return null;
  };

  const inssRec = m(RE.inssReclamante);
  const inssRcd = m(RE.inssReclamada);
  const inssTotal =
    inssRec || inssRcd
      ? formatarDinheiroBr(parseDinheiroBr(inssRec) + parseDinheiroBr(inssRcd))
      : null;

  const honAdvRcd = m(RE.honAdvReclamada);
  const honAdvRec = m(RE.honAdvReclamante);
  const honAdvTotal =
    honAdvRcd || honAdvRec
      ? formatarDinheiroBr(parseDinheiroBr(honAdvRcd) + parseDinheiroBr(honAdvRec))
      : null;

  const periciaisList: string[] = [];
  if (isPrimeiro) {
    const perRegexes = [RE.honTecnicos, RE.honMedicos, RE.honContabeis, RE.honConhecimento];
    for (const r of perRegexes) {
      const match = txt.match(r);
      if (!match) continue;
      let val: string | null = null;
      for (let i = 1; i < match.length; i++) {
        if (match[i]) {
          val = match[i]!.trim();
          break;
        }
      }
      if (!val) continue;
      const idx = txt.search(r);
      const ctx = txt.slice(Math.max(0, idx - 20), Math.max(0, idx - 20) + 140).toLowerCase();
      if (
        /pago[s]? pelo trt|pelo trt|pago[s]? pelo reclamante|pelo reclamante|somente o reclamante/i.test(
          ctx,
        )
      ) {
        continue;
      }
      periciaisList.push(val);
    }
  }

  const somaPericiais = periciaisList.reduce((acc, v) => acc + parseDinheiroBr(v), 0);
  const dataCalc = m(RE.dataCalculo) || m(RE.dataCalculoFallback);

  return {
    dataCalculo: dataCalc,
    credito:
      m(RE.credito) || m(RE.creditoSimples) || m(RE.creditoUnico) || m(RE.creditoFixado),
    fgts: m(RE.fgts),
    inss: inssTotal,
    inssDetalhes: { reclamante: inssRec, reclamada: inssRcd },
    honAdv: honAdvTotal,
    honAdvDetalhes: { autor: honAdvRcd, reu: honAdvRec },
    custas: isPrimeiro ? m(RE.custas) : null,
    honPericiais: somaPericiais > 0 ? formatarDinheiroBr(somaPericiais) : null,
    honPericiaisDetalhes: periciaisList.length ? periciaisList : null,
  };
}

/**
 * Extrai blocos separados por ocorrências de HOMOLOGO (primeiro bloco recebe custas e honorários periciais globais).
 */
export function extrairBlocosDebito(textoRaw: string): BlocoDebito[] {
  const txt = String(textoRaw ?? '')
    .replace(/ \| /g, ' ')
    .replace(/[ \t]{2,}/g, ' ');

  const partes = txt.split(/(?=HOMOLOGO)/i).filter((p) => /HOMOLOGO/i.test(p));
  if (partes.length === 0) return [extrairDadosDebitoParte(txt, true)];

  const blocos = partes.map((parte, idx) => extrairDadosDebitoParte(parte, idx === 0));
  const primeiroBloco = blocos[0];
  if (!primeiroBloco) return blocos;

  const custasMatch = txt.match(RE.custas);
  if (custasMatch?.[1]) {
    primeiroBloco.custas = custasMatch[1];
  }

  let periciaisTotal = 0;
  const periciaisDetalhes: string[] = [];

  const contabeisMatch = txt.match(RE.honContabeis);
  if (contabeisMatch?.[1]) {
    periciaisTotal += parseDinheiroBr(contabeisMatch[1]);
    periciaisDetalhes.push(contabeisMatch[1]);
  }

  const conhecimentoMatch = txt.match(RE.honConhecimento);
  if (conhecimentoMatch?.[1]) {
    periciaisTotal += parseDinheiroBr(conhecimentoMatch[1]);
    periciaisDetalhes.push(conhecimentoMatch[1]);
  }

  if (periciaisTotal > 0) {
    primeiroBloco.honPericiais = formatarDinheiroBr(periciaisTotal);
    primeiroBloco.honPericiaisDetalhes = periciaisDetalhes;
  }

  return blocos;
}

// ── Persistência ─────────────────────────────────────────────────────────────

export function salvarEstadoDebito(dados: EstadoDebitoPersistido): void {
  localStorage.setItem(DEBITO_STORAGE_KEY, JSON.stringify(dados));
}

export function carregarEstadoDebito(): EstadoDebitoPersistido | null {
  try {
    const raw = localStorage.getItem(DEBITO_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as EstadoDebitoPersistido) : null;
  } catch {
    return null;
  }
}

export function limparEstadoDebito(): void {
  localStorage.removeItem(DEBITO_STORAGE_KEY);
}

// ── Helpers DOM ───────────────────────────────────────────────────────────────

function aguardarElemento(seletor: string, timeout = 8000): Promise<Element> {
  return new Promise((resolve, reject) => {
    const el = document.querySelector(seletor);
    if (el) {
      resolve(el);
      return;
    }
    const obs = new MutationObserver(() => {
      const found = document.querySelector(seletor);
      if (found) {
        obs.disconnect();
        resolve(found);
      }
    });
    if (document.body) {
      obs.observe(document.body, { childList: true, subtree: true });
    }
    setTimeout(() => {
      obs.disconnect();
      reject(new Error(`Timeout: ${seletor}`));
    }, timeout);
  });
}

function preencherInputSimples(input: HTMLInputElement | null, valor: string): void {
  if (!input || valor === null || valor === undefined) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, valor);
  else input.value = valor;
  for (const evt of ['input', 'change', 'keyup']) {
    input.dispatchEvent(new Event(evt, { bubbles: true }));
  }
}

async function preencherMonetario(input: HTMLInputElement | null, valorBR: string): Promise<void> {
  if (!input || !valorBR) return;
  const apenasDigitos = valorBR.replace(/R\$\s*/g, '').replace(/\./g, '').replace(',', '').trim();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

  input.focus();
  await sleep(80);

  if (setter) setter.call(input, '');
  else input.value = '';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  await sleep(40);

  for (let i = 0; i < apenasDigitos.length; i++) {
    const ch = apenasDigitos[i]!;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }),
    );
    input.dispatchEvent(
      new KeyboardEvent('keypress', {
        key: ch,
        bubbles: true,
        cancelable: true,
        charCode: ch.charCodeAt(0),
      }),
    );
    input.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }),
    );
    input.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    await sleep(30);
  }

  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('blur', { bubbles: true }));
  await sleep(60);
}

function inputPorPlaceholder(ph: string): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[data-placeholder="${ph}"]`);
}

let ultimosBlocosEmTela: BlocoDebito[] = [];

async function preencherCamposBloco(dados: BlocoDebito): Promise<void> {
  if (dados.dataCalculo) {
    const inputData = inputPorPlaceholder('Data do Cálculo');
    if (inputData) {
      preencherInputSimples(inputData, dados.dataCalculo);
      await sleep(150);
    }
  }

  const mapa: Array<[string, string | null]> = [
    ['Crédito do demandante', dados.credito],
    ['Outras Obrigações Pecuniárias', dados.fgts],
    ['Contribuição Previdenciária', dados.inss],
    ['Custas', dados.custas],
    ['Honorários Advocatícios', dados.honAdv],
    ['Honorários Periciais', dados.honPericiais],
  ];

  for (const [ph, val] of mapa) {
    if (!val) continue;
    const inp = inputPorPlaceholder(ph);
    if (inp) {
      await preencherMonetario(inp, val);
      await sleep(80);
    }
  }
}

function mostrarPainelResumoDebito(blocos: BlocoDebito[]): void {
  const id = 'pje-debito-painel-resumo';
  document.getElementById(id)?.remove();

  const temVarios = blocos.length > 1;
  const painel = document.createElement('div');
  painel.id = id;
  painel.style.cssText =
    'position:fixed;top:20px;right:30px;width:340px;background:#1e1e2e;color:#cdd6f4;' +
    'border-radius:8px;box-shadow:0 6px 28px rgba(0,0,0,.6);z-index:99999;font-family:sans-serif;' +
    'border:1px solid #313244;display:flex;flex-direction:column;max-height:90vh;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    `background:${temVarios ? '#fab387' : '#cba6f7'};color:#11111b;padding:12px 16px;` +
    'border-radius:7px 7px 0 0;display:flex;justify-content:space-between;align-items:center;';
  const titleSpan = document.createElement('span');
  titleSpan.style.cssText = 'font-weight:bold;font-size:14px;';
  titleSpan.textContent = temVarios
    ? `⚠️ ${blocos.length} Cálculos Detectados`
    : '📋 Débito Extraído';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'background:none;border:none;color:#11111b;cursor:pointer;font-size:16px;font-weight:bold;';
  closeBtn.addEventListener('click', () => painel.remove());
  hdr.append(titleSpan, closeBtn);

  const body = document.createElement('div');
  body.style.cssText = 'padding:14px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;';

  const appendRow = (
    card: HTMLElement,
    label: string,
    valor: string | null,
    detalhe?: string,
    prefixo = 'R$ ',
  ) => {
    if (!valor) return;
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;' +
      'border-bottom:1px solid #313244;padding-bottom:2px;';
    const l = document.createElement('span');
    l.style.color = '#a6adc8';
    l.textContent = label;
    const v = document.createElement('span');
    v.style.fontWeight = 'bold';
    v.textContent = `${prefixo}${valor}`;
    row.append(l, v);
    card.appendChild(row);

    if (detalhe) {
      const det = document.createElement('div');
      det.style.cssText = 'font-size:10px;color:#6c7086;text-align:right;margin-top:-2px;margin-bottom:6px;';
      det.textContent = detalhe;
      card.appendChild(det);
    }
  };

  blocos.forEach((dados, i) => {
    const card = document.createElement('div');
    card.style.cssText =
      'background:#181825;padding:12px;border-radius:6px;border:1px solid #45475a;';

    const cardTitle = document.createElement('div');
    cardTitle.style.cssText = 'font-weight:bold;font-size:13px;color:#89b4fa;margin-bottom:10px;';
    cardTitle.textContent = `Bloco ${i + 1}${i === 0 ? ' (Preenchido)' : ''}`;
    card.appendChild(cardTitle);

    const inssD =
      dados.inssDetalhes && (dados.inssDetalhes.reclamante || dados.inssDetalhes.reclamada)
        ? `Aut: ${dados.inssDetalhes.reclamante || '—'} | Réu: ${dados.inssDetalhes.reclamada || '—'}`
        : '';
    const honD =
      dados.honAdvDetalhes && (dados.honAdvDetalhes.autor || dados.honAdvDetalhes.reu)
        ? `Aut: ${dados.honAdvDetalhes.autor || '—'} | Réu: ${dados.honAdvDetalhes.reu || '—'}`
        : '';
    const pDetalhes = dados.honPericiaisDetalhes
      ? `[${dados.honPericiaisDetalhes.join(' + ')}]`
      : '';

    appendRow(card, 'Data', dados.dataCalculo, '', '');
    appendRow(card, 'Principal', dados.credito);
    appendRow(card, 'FGTS', dados.fgts);
    appendRow(card, 'INSS', dados.inss, inssD);
    appendRow(card, 'Honorários', dados.honAdv, honD);
    appendRow(card, 'Custas', dados.custas);
    appendRow(card, 'Periciais', dados.honPericiais, pDetalhes);

    if (i > 0) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.debitoBloco = String(i);
      btn.textContent = '⬇️ Inserir Valores na Tela';
      btn.style.cssText =
        'margin-top:10px;width:100%;padding:8px;background:#a6e3a1;color:#11111b;border:none;' +
        'border-radius:4px;font-weight:bold;cursor:pointer;font-size:12px;transition:0.2s;';
      btn.addEventListener('click', async () => {
        const blocoAlvo = ultimosBlocosEmTela[i];
        if (!blocoAlvo) return;
        btn.textContent = '⏳ Preenchendo...';
        btn.style.opacity = '0.7';
        btn.disabled = true;
        try {
          await preencherCamposBloco(blocoAlvo);
          btn.textContent = '✅ Valores Inseridos';
          btn.style.background = '#89b4fa';
        } catch {
          btn.textContent = '❌ Erro';
          btn.style.background = '#f38ba8';
          setTimeout(() => {
            btn.textContent = '⬇️ Tentar Novamente';
            btn.style.background = '#a6e3a1';
            btn.disabled = false;
            btn.style.opacity = '1';
          }, 2000);
        }
      });
      card.appendChild(btn);
    }

    body.appendChild(card);
  });

  painel.append(hdr, body);
  document.body.appendChild(painel);
}

// ── PASSO 1 — Extrair + abrir /cadastro em nova aba ──────────────────────────

export async function executarDebitoProcesso(opts?: {
  idProcesso?: number | string | null;
  textoDocumento?: string;
}): Promise<{ ok: boolean; blocos?: BlocoDebito[]; erro?: string }> {
  const processoIdNum = opts?.idProcesso ? Number(opts.idProcesso) : extrairIdProcessoDaUrl();
  if (!processoIdNum || !Number.isFinite(processoIdNum)) {
    mostrarToast('Execute Registrar Débito em /processo/[id]/detalhe.', { tipo: 'erro' });
    return { ok: false, erro: 'ID do processo não encontrado' };
  }
  const processoId = String(processoIdNum);

  let textoRaw = opts?.textoDocumento ?? '';
  if (!textoRaw) {
    const objPdf = document.querySelector('object.conteudo-pdf, iframe.conteudo-pdf');
    const objMinuta = document.querySelector('mat-card.container-html, .visualizador-html');
    if (!objPdf && !objMinuta) {
      mostrarToast(
        'Abra um documento (PDF ou Minuta) no visualizador antes de clicar em Débito.',
        { tipo: 'aviso' },
      );
      return { ok: false, erro: 'Nenhum documento aberto no visualizador' };
    }

    const res = await extrairTextoDocumentoAberto();
    if (!res.sucesso) {
      mostrarToast(`Falha na extração: ${res.erro ?? 'erro desconhecido'}`, { tipo: 'erro' });
      return { ok: false, erro: res.erro ?? 'Falha na extração' };
    }
    textoRaw = res.conteudo_bruto || res.conteudo || '';
  }

  const blocos = extrairBlocosDebito(textoRaw);
  const algumValor = blocos.some((b) =>
    Boolean(b.credito || b.fgts || b.inss || b.honAdv || b.honPericiais || b.custas),
  );
  if (!algumValor && typeof window.confirm === 'function') {
    const continuar = window.confirm(
      '⚠️ Nenhum valor extraído do documento.\n\nProsseguir mesmo assim?',
    );
    if (!continuar) {
      return { ok: false, erro: 'Cancelado pelo usuário (nenhum valor extraído)' };
    }
  }

  salvarEstadoDebito({ blocos, blocoAtual: 0, processoId });
  const origin = globalThis.location?.origin || 'https://pje.trt2.jus.br';
  window.open(`${origin}/pjekz/obrigacao-pagar/${processoId}/cadastro`, '_blank');
  return { ok: true, blocos };
}

// ── PASSO 2 — /cadastro: marcar partes + avançar ──────────────────────────────

export async function onCadastroObrigacaoPagar(): Promise<boolean> {
  const dados = carregarEstadoDebito();
  if (!dados) return false;

  try {
    await aguardarElemento('table.t-class', 8000);
    await sleep(600);

    const linhas = Array.from(document.querySelectorAll<HTMLTableRowElement>('tbody tr.tr-class'));
    const posicaoLinha = (tr: HTMLTableRowElement): string => {
      const span = tr.querySelector('.mat-select-min-line');
      return span ? (span.textContent ?? '').trim() : '';
    };

    const credorRow = linhas.find((tr) => posicaoLinha(tr) === 'Credor');
    const devedorRow = linhas.find((tr) => posicaoLinha(tr) === 'Devedor');

    for (const tr of [credorRow, devedorRow]) {
      if (!tr) continue;
      const cb = tr.querySelector<HTMLInputElement>('input[type="checkbox"]');
      if (cb && !cb.checked) cb.click();
    }

    await sleep(300);

    const btnProximo = document.querySelector<HTMLButtonElement>('button[name="proximo"]');
    if (!btnProximo) return false;
    btnProximo.click();

    const started = Date.now();
    await new Promise<void>((resolve, reject) => {
      const iv = setInterval(() => {
        if (/\/obrigacao-pagar\/\d+\/inclusao/.test(window.location.href)) {
          clearInterval(iv);
          resolve();
        } else if (Date.now() - started > 10_000) {
          clearInterval(iv);
          reject(new Error('Timeout /inclusao'));
        }
      }, 200);
    });

    await sleep(600);
    await onInclusaoObrigacaoPagar();
    return true;
  } catch {
    return false;
  }
}

// ── PASSO 3 — /inclusao: preencher campos ────────────────────────────────────

export async function onInclusaoObrigacaoPagar(): Promise<boolean> {
  const estado = carregarEstadoDebito();
  if (!estado || !Array.isArray(estado.blocos) || estado.blocos.length === 0) {
    return false;
  }

  ultimosBlocosEmTela = estado.blocos;

  try {
    await aguardarElemento('input[data-placeholder="Crédito do demandante"]', 8000);
    await sleep(400);

    if (estado.blocos[0]) {
      await preencherCamposBloco(estado.blocos[0]);
    }
    mostrarPainelResumoDebito(estado.blocos);
    limparEstadoDebito();
    return true;
  } catch {
    return false;
  }
}

/**
 * Auto-executa o fluxo nas rotas `/obrigacao-pagar/{id}/cadastro` e `/obrigacao-pagar/{id}/inclusao`.
 */
export function iniciarAutomacaoObrigacaoPagar(
  url = globalThis.location?.href ?? '',
  delayMs = 1500,
): 'cadastro' | 'inclusao' | null {
  if (/\/obrigacao-pagar\/\d+\/cadastro/.test(url)) {
    setTimeout(() => {
      void onCadastroObrigacaoPagar();
    }, delayMs);
    return 'cadastro';
  }
  if (/\/obrigacao-pagar\/\d+\/inclusao/.test(url)) {
    setTimeout(() => {
      void onInclusaoObrigacaoPagar();
    }, delayMs);
    return 'inclusao';
  }
  return null;
}
