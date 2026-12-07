import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { storage } from '@/core/storage/store';
import { obterDadosProcesso, obterPartes } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { ehHostSisbajud } from './tab-bridge';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;
declare const GM_openInTab: ((url: string, opts?: { active?: boolean; insert?: boolean; setParent?: boolean }) => void) | undefined;

export const CHAVE_SISB_DADOS_BASICOS = 'sisbajud_dados_basicos';
export const CHAVE_SISB_ACAO = 'sisbajud_acao';

export type AcaoMinutaSisbajud = 'aguardando_escolha' | 'teimosinha' | 'endereco' | 'ordem2';

export interface ParteMinutaSisbajud {
  nome: string;
  cpfcnpj: string;
}

export interface DadosBasicosMinutaSisbajud {
  numero: string;
  processo: string;
  partesPassivas: ParteMinutaSisbajud[];
  partesAtivas: ParteMinutaSisbajud[];
  valorExecucao: number;
  juiz: string;
  vara: string;
  diasTeimosinha: number;
  dataProtocolo?: string;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function waitEl<T extends Element = HTMLElement>(
  selectorOrFn: string | (() => T | null | undefined),
  timeoutMs = 10000,
): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let el: T | null | undefined = null;
    try {
      el = typeof selectorOrFn === 'function' ? selectorOrFn() : document.querySelector<T>(selectorOrFn);
    } catch {
      el = null;
    }
    if (el) return el;
    await sleep(200);
  }
  return null;
}

async function clickEl(
  selectorOrEl: string | HTMLElement | (() => HTMLElement | null | undefined),
  timeoutMs = 5000,
): Promise<boolean> {
  const el =
    typeof selectorOrEl === 'string' || typeof selectorOrEl === 'function'
      ? await waitEl<HTMLElement>(selectorOrEl, timeoutMs)
      : selectorOrEl;
  if (!el) return false;
  try {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  } catch {
    // Ignora
  }
  await sleep(250);
  let target: HTMLElement = el;
  if (el.tagName.toLowerCase() === 'mat-radio-button') {
    target = el.querySelector<HTMLElement>('label') ?? el.querySelector<HTMLElement>('input') ?? el;
  }
  if (typeof target.click === 'function') {
    target.click();
  } else {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  return true;
}

export function preencherInputSisbajud(el: HTMLInputElement | null, valor: unknown): void {
  if (!el || valor === undefined || valor === null) return;
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  el.focus();
  try {
    el.select?.();
  } catch {
    // Ignora
  }
  const valStr = String(valor);
  let ok = false;
  try {
    ok = document.execCommand('insertText', false, valStr);
  } catch {
    ok = false;
  }
  if (!ok || el.value !== valStr) {
    try {
      const inpCtor =
        (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ??
        window.HTMLInputElement;
      const proto = inpCtor.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, valStr);
      else el.value = valStr;
    } catch {
      el.value = valStr;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
}

export function calcularProximoDiaUtilProtocolo(agora = new Date()): string {
  const diaSemana = agora.getDay();
  const hora = agora.getHours();
  const proxima = new Date(agora.getTime());

  if (diaSemana >= 1 && diaSemana <= 4) {
    if (hora < 19) proxima.setDate(agora.getDate() + 1);
    else proxima.setDate(agora.getDate() + (diaSemana === 4 ? 4 : 2));
  } else if (diaSemana === 5) {
    proxima.setDate(agora.getDate() + (hora < 19 ? 3 : 4));
  } else if (diaSemana === 6) {
    proxima.setDate(agora.getDate() + 3);
  } else {
    proxima.setDate(agora.getDate() + 2);
  }

  const d = String(proxima.getDate()).padStart(2, '0');
  const m = String(proxima.getMonth() + 1).padStart(2, '0');
  const a = proxima.getFullYear();
  return `${d}/${m}/${a}`;
}

export async function extrairDadosEssenciaisProcessoParaMinuta(
  idProcesso?: number | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<DadosBasicosMinutaSisbajud> {
  const dados: DadosBasicosMinutaSisbajud = {
    numero: '',
    processo: '',
    partesPassivas: [],
    partesAtivas: [],
    valorExecucao: 0,
    juiz: 'Otavio Augusto',
    vara: '30006',
    diasTeimosinha: 30,
  };

  const reCnj = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
  if (typeof document !== 'undefined') {
    const mTitle = (document.title || '').match(reCnj);
    if (mTitle?.[0]) dados.numero = mTitle[0];

    if (!dados.numero) {
      const seletores = [
        '.texto-numero-processo',
        '.title-case-number',
        'span.processo-numero',
        'a.numero-processo',
        'pje-cabecalho-processo',
        '[id*="numeroProcesso"]',
        'span[title*="Processo"]',
      ];
      for (const sel of seletores) {
        const el = document.querySelector(sel);
        const m = (el?.textContent || '').match(reCnj);
        if (m?.[0]) {
          dados.numero = m[0];
          break;
        }
      }
    }
    if (!dados.numero && document.body) {
      const mBody = (document.body.innerText || '').match(reCnj);
      if (mBody?.[0]) dados.numero = mBody[0];
    }
  }

  const pid = idProcesso ?? extrairIdProcessoDaUrl();
  if (pid) {
    try {
      if (!dados.numero) {
        const proc = await obterDadosProcesso(pid, client);
        dados.numero = String(proc.numero ?? (proc.numeroProcesso as string | undefined) ?? '');
      }
      const partes = await obterPartes(pid, client);
      const mapear = (lista?: Array<{ nome?: string; documento?: string; cpf?: string; cnpj?: string }>) =>
        (lista ?? []).map((p) => ({
          nome: String(p.nome ?? '').trim(),
          cpfcnpj: String(p.documento ?? p.cpf ?? p.cnpj ?? '').replace(/\D/g, ''),
        }));
      dados.partesAtivas = mapear(partes.ATIVO);
      dados.partesPassivas = mapear(partes.PASSIVO);

      try {
        const rGigs = await client.request<Record<string, unknown>>(
          `/pje-gigs-api/api/execucao/processo/${pid}`,
        );
        const rawVal = rGigs.data?.valor ?? rGigs.data?.valorExecucao ?? rGigs.data?.total;
        const numVal = Number(rawVal ?? 0);
        if (Number.isFinite(numVal) && numVal > 0) dados.valorExecucao = numVal;
      } catch {
        // Fallback PJeCalc
      }

      if (!dados.valorExecucao || dados.valorExecucao <= 0) {
        try {
          const rCalc = await client.request<{ resultado?: Array<Record<string, unknown>> }>(
            '/pje-comum-api/api/calculos/processo',
            {
              params: {
                idProcesso: pid,
                pagina: 1,
                tamanhoPagina: 10,
                ordenacaoCrescente: true,
                mostrarCalculosHomologados: true,
                incluirCalculosHomologados: true,
              },
            },
          );
          const lista = Array.isArray(rCalc.data?.resultado) ? rCalc.data.resultado : [];
          if (lista.length > 0) {
            const ultimo = lista.reduce((prev, curr) =>
              new Date(String(prev.dataHoraImportacao ?? '')) >
              new Date(String(curr.dataHoraImportacao ?? ''))
                ? prev
                : curr,
            );
            const v = Number(ultimo.total ?? ultimo.valor ?? ultimo.valorExecucao ?? 0);
            if (Number.isFinite(v) && v > 0) dados.valorExecucao = v;
          }
        } catch {
          // Sem cálculo
        }
      }
    } catch {
      // Mantém dados parciais coletados do DOM
    }
  }

  dados.processo = dados.numero;
  return dados;
}

export function abrirAbaCadastrarMinutaSisbajud(): void {
  const baseUrl =
    typeof window !== 'undefined' && window.location.href.includes('cnj.jus.br')
      ? 'https://sisbajud.cnj.jus.br'
      : 'https://sisbajud.pdpj.jus.br';
  const url = `${baseUrl}/minuta/cadastrar`;
  setTimeout(() => {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(url, { active: true });
    } else {
      window.open(url, '_blank');
    }
  }, 500);
}

/**
 * Fluxo no PJe `/detalhe`: coleta dados do processo, partes e valor da execução,
 * salva em storage (`GM_setValue`) e abre a aba SISBAJUD `/minuta/cadastrar`.
 */
export async function iniciarMinutaSisbajudDoPje(opcoes: {
  idProcesso?: number | null;
  acao?: AcaoMinutaSisbajud;
  abrirAba?: boolean;
  client?: PjeApiClient;
} = {}): Promise<DadosBasicosMinutaSisbajud> {
  const btnGuardar = document.querySelector<HTMLElement>('#maisPJe_bt_detalhes_guardarDados');
  btnGuardar?.click();

  const dados = await extrairDadosEssenciaisProcessoParaMinuta(
    opcoes.idProcesso,
    opcoes.client ?? pjeClientPadrao,
  );
  storage.set(CHAVE_SISB_DADOS_BASICOS, dados);
  storage.set(CHAVE_SISB_ACAO, opcoes.acao ?? 'aguardando_escolha');

  mostrarToast(
    dados.numero
      ? `Dados do processo ${dados.numero} salvos para Minuta SISBAJUD!`
      : 'Dados do processo extraídos para Minuta SISBAJUD!',
    { tipo: 'sucesso' },
  );

  if (opcoes.abrirAba !== false) {
    abrirAbaCadastrarMinutaSisbajud();
  }
  return dados;
}

export function mostrarDialogoExecutadosMinuta(
  partes: ParteMinutaSisbajud[],
  onContinuar: (filtradas: ParteMinutaSisbajud[]) => void,
): void {
  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:2147483645;display:flex;align-items:center;justify-content:center;';

  const container = document.createElement('div');
  container.style.cssText =
    'min-width:35vw;max-height:80vh;display:inline-grid;background:#fff;padding:15px;border-radius:6px;' +
    'box-shadow:0 12px 32px rgba(0,0,0,0.3);overflow-y:auto;font-family:system-ui,sans-serif;';

  const title = document.createElement('span');
  title.style.cssText =
    'color:#475569;border-bottom:1px solid #cbd5e1;margin-bottom:10px;font-weight:700;padding-bottom:6px;';
  title.textContent = 'Lista de Executados — clique para EXCLUIR';
  container.appendChild(title);

  const partesAtivas = [...partes];

  const btnContinuar = document.createElement('button');
  btnContinuar.type = 'button';
  btnContinuar.textContent = 'Continuar';
  btnContinuar.style.cssText =
    'margin-top:16px;padding:10px;background:#1976d2;color:#fff;border:none;border-radius:4px;font-size:15px;cursor:pointer;font-weight:700;';
  btnContinuar.onclick = () => {
    overlay.remove();
    onContinuar(partesAtivas);
  };

  const btnCancelar = document.createElement('button');
  btnCancelar.type = 'button';
  btnCancelar.textContent = 'Cancelar';
  btnCancelar.style.cssText =
    'margin-top:8px;padding:9px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:4px;font-size:14px;cursor:pointer;';
  btnCancelar.onclick = () => overlay.remove();

  const renderizarLista = () => {
    container.querySelectorAll('.sisb-parte-item').forEach((s) => s.remove());
    partesAtivas.forEach((p, idx) => {
      const pSpan = document.createElement('span');
      pSpan.className = 'sisb-parte-item';
      pSpan.style.cssText =
        'cursor:pointer;margin-top:8px;padding:10px;font-weight:700;font-size:14px;background:#fff;' +
        'color:#334155;border-radius:4px;border:1px solid #e2e8f0;';
      pSpan.textContent = `${p.nome} (${p.cpfcnpj})`;
      pSpan.onmouseover = () => { pSpan.style.background = '#fee2e2'; };
      pSpan.onmouseout = () => { pSpan.style.background = '#fff'; };
      pSpan.onclick = () => {
        partesAtivas.splice(idx, 1);
        renderizarLista();
      };
      container.insertBefore(pSpan, btnContinuar);
    });
  };

  container.append(btnContinuar, btnCancelar);
  overlay.appendChild(container);
  document.body.appendChild(overlay);
  renderizarLista();
}

async function selecionarDataNoCalendario(
  ancoraInput: HTMLInputElement | null,
  offsetDias: number,
): Promise<boolean> {
  try {
    if (!ancoraInput) return false;
    const pai = ancoraInput.closest('mat-form-field') ?? ancoraInput.parentElement?.parentElement;
    const btnCal =
      pai?.querySelector<HTMLButtonElement>('button[aria-label="Open calendar"]') ??
      document.querySelector<HTMLButtonElement>('button[aria-label="Open calendar"]');
    if (!btnCal) return false;

    btnCal.click();
    await sleep(800);

    const btnMesAno = await waitEl<HTMLButtonElement>(
      'mat-calendar button[aria-label="Choose month and year"]',
      3000,
    );
    if (!btnMesAno) return false;
    btnMesAno.click();
    await sleep(800);

    const hoje = new Date();
    const dataAlvo = new Date(hoje.getTime());
    dataAlvo.setDate(hoje.getDate() + offsetDias);

    const anoStr = String(dataAlvo.getFullYear());
    const anoCell = await waitEl<HTMLElement>(`mat-calendar td[aria-label="${anoStr}"]`, 3000);
    if (anoCell) {
      anoCell.click();
      await sleep(800);
    }

    const meses = [
      'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
    ];
    let mesAlvo = dataAlvo.getMonth();
    let diaAlvo = dataAlvo.getDate();

    while (mesAlvo >= 0) {
      const mesStr = `${meses[mesAlvo]} de ${anoStr}`;
      const elMes = document.querySelector<HTMLElement>(`mat-calendar td[aria-label="${mesStr}"]`);
      if (elMes && !elMes.hasAttribute('aria-disabled')) {
        elMes.click();
        break;
      }
      mesAlvo -= 1;
      diaAlvo = 31;
    }
    await sleep(800);

    const mesFinalStr = `${meses[Math.max(0, mesAlvo)]} de ${anoStr}`;
    while (diaAlvo > 0) {
      const diaStr = `${diaAlvo} de ${mesFinalStr}`;
      const elDia = document.querySelector<HTMLElement>(`mat-calendar td[aria-label="${diaStr}"]`);
      if (elDia && !elDia.hasAttribute('aria-disabled')) {
        elDia.click();
        return true;
      }
      diaAlvo -= 1;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Preenche automaticamente o formulário Angular em `/minuta/cadastrar` no SISBAJUD
 * para `teimosinha`, `ordem2` ou `endereco`.
 */
export async function preencherFormularioMinutaSisbajud(
  acao: 'teimosinha' | 'ordem2' | 'endereco',
  dados: Partial<DadosBasicosMinutaSisbajud>,
): Promise<void> {
  const nomeAcao = acao === 'endereco' ? 'Endereço' : acao === 'ordem2' ? 'Ordem 2' : 'Teimosinha';
  mostrarToast(`Preenchendo ${nomeAcao}...`, { tipo: 'info' });

  const elProc = await waitEl<HTMLInputElement>(
    'input[placeholder*="Processo"], input[formcontrolname*="processo"], input[formcontrolname*="Processo"], input#numeroProcesso',
    10000,
  );
  if (!elProc) {
    mostrarToast('Erro: campo de processo não encontrado na minuta.', { tipo: 'erro' });
    return;
  }
  await sleep(500);

  // 1. Juiz
  const juizNome = dados.juiz || 'Otavio Augusto';
  const elJuiz = await waitEl<HTMLInputElement>('input[placeholder*="Juiz"]', 4000);
  if (elJuiz) {
    preencherInputSisbajud(elJuiz, juizNome);
    await sleep(600);
    const primeiroTermo = (juizNome.toLowerCase().split(' ')[0] ?? '').trim();
    const optJuiz = await waitEl<HTMLElement>(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>('mat-option[role="option"]')).find((e) =>
          (e.textContent ?? '').toLowerCase().includes(primeiroTermo),
        ),
      3000,
    );
    if (optJuiz) await clickEl(optJuiz, 2000);
    await sleep(600);
  }

  // 2. Vara
  const varaCod = dados.vara || '30006';
  const selectVara = await waitEl<HTMLElement>(
    'mat-select[name*="varaJuizoSelect"], mat-select[aria-label*="Selecione a Vara"]',
    3000,
  );
  if (selectVara) {
    await clickEl(selectVara, 2000);
    await sleep(800);
    const campoPesquisaVara = await waitEl<HTMLInputElement>(
      '.mat-select-panel input[placeholder*="Pesquisar Vara"]',
      3000,
    );
    if (campoPesquisaVara) {
      await sleep(700);
      campoPesquisaVara.focus();
      campoPesquisaVara.value = '';
      for (const ch of String(varaCod)) {
        campoPesquisaVara.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
        campoPesquisaVara.value += ch;
        campoPesquisaVara.dispatchEvent(new Event('input', { bubbles: true }));
        campoPesquisaVara.dispatchEvent(new Event('change', { bubbles: true }));
        campoPesquisaVara.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await sleep(90);
      }
      await sleep(700);
      const optVara = await waitEl<HTMLElement>(
        () =>
          Array.from(document.querySelectorAll<HTMLElement>('mat-option[role="option"]')).find(
            (e) => {
              const txt = (e.textContent ?? '').trim();
              return txt.startsWith(varaCod) || (txt.split(' - ')[0]?.trim() ?? '') === varaCod;
            },
          ),
        3000,
      );
      if (optVara) await clickEl(optVara, 2000);
      await sleep(600);
    }
  }

  // 3. Número do processo
  let numProc = dados.numero || dados.processo || '';
  if (!numProc) {
    const salvo = storage.get<Partial<DadosBasicosMinutaSisbajud>>(CHAVE_SISB_DADOS_BASICOS, {});
    numProc = salvo.numero || salvo.processo || '';
  }
  if (numProc) {
    const numLimpo = String(numProc).replace(/\D/g, '');
    elProc.focus();
    elProc.click();
    await sleep(200);
    preencherInputSisbajud(elProc, numProc);
    await sleep(400);
    if ((elProc.value || '').replace(/\D/g, '').length < 15 && numLimpo.length >= 15) {
      elProc.value = '';
      elProc.focus();
      for (const ch of numLimpo) {
        elProc.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
        let okCmd = false;
        try {
          okCmd = document.execCommand('insertText', false, ch);
        } catch {
          okCmd = false;
        }
        if (!okCmd) elProc.value += ch;
        elProc.dispatchEvent(new Event('input', { bubbles: true }));
        elProc.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
        await sleep(25);
      }
      elProc.dispatchEvent(new Event('change', { bubbles: true }));
      elProc.blur();
      await sleep(300);
    }
  }

  // 4. Tipo de Ação
  const selectAcao = await waitEl<HTMLElement>(
    'mat-select[name*="acao"], mat-select[formcontrolname*="acao"]',
    3000,
  );
  if (selectAcao) {
    await clickEl(selectAcao, 2000);
    await sleep(500);
    const optAcao = await waitEl<HTMLElement>(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>('mat-option')).find((e) => {
          const txt = (e.textContent ?? '').trim();
          return (
            txt.includes('Ação Trabalhista') ||
            txt.includes('Execução Trabalhista') ||
            txt.includes('Acao Trabalhista') ||
            txt.includes('Execucao Trabalhista')
          );
        }),
      3000,
    );
    if (optAcao) await clickEl(optAcao, 2000);
    await sleep(500);
  }

  // 5. Autor / Reclamante
  const autor = dados.partesAtivas?.[0];
  if (autor) {
    const docLimpo = (autor.cpfcnpj || '').replace(/\D/g, '');
    const elAutorDoc =
      document.querySelector<HTMLInputElement>('input[placeholder*="CPF/CNPJ do autor"]') ??
      document.querySelectorAll<HTMLInputElement>('input[placeholder*="CPF"]')[0] ??
      null;
    if (elAutorDoc && docLimpo) {
      preencherInputSisbajud(elAutorDoc, docLimpo);
      await sleep(300);
    }
    const elAutorNome =
      document.querySelector<HTMLInputElement>('input[placeholder*="Nome do autor"]') ??
      document.querySelector<HTMLInputElement>('input[placeholder="Nome do autor/exequente da ação"]');
    if (elAutorNome && autor.nome) {
      preencherInputSisbajud(elAutorNome, autor.nome);
      await sleep(300);
    }
  }

  // 6. Requisição de informações (Endereço)
  if (acao === 'endereco') {
    const btnReq = await waitEl<HTMLElement>(
      () =>
        Array.from(document.querySelectorAll<HTMLElement>('mat-radio-button')).find((e) =>
          (e.textContent ?? '').includes('Requisição de informações'),
        ),
      5000,
    );
    if (btnReq) await clickEl(btnReq, 3000);
    else await clickEl('mat-radio-button[value="REQUISICAO_INFORMACAO"]', 3000);
    await sleep(800);
  }

  // 7. Bloqueio / Teimosinha / Ordem 2
  if (acao === 'teimosinha' || acao === 'ordem2') {
    const elValor =
      document.querySelector<HTMLInputElement>('input[placeholder*="Valor a bloquear"]') ??
      document.querySelector<HTMLInputElement>('input[placeholder*="Valor aplicado a todos"]');
    if (elValor && dados.valorExecucao && Number(dados.valorExecucao) > 0) {
      const valorFmt = Number(dados.valorExecucao).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      preencherInputSisbajud(elValor, valorFmt);
      await sleep(300);
      const btnAplicar =
        document.querySelector<HTMLElement>('span#maisPJe_valor_execucao') ??
        document.querySelector<HTMLElement>('sisbajud-cadastro-minuta mat-icon[class*="fa-check-square"]');
      if (btnAplicar) {
        const target = btnAplicar.closest<HTMLElement>('button') ?? btnAplicar;
        await clickEl(target, 2000);
      }
    }

    const checkRepetir = Array.from(document.querySelectorAll<HTMLElement>('mat-radio-button')).find(
      (el) => (el.textContent ?? '').includes('Repetir a ordem'),
    );
    if (checkRepetir) {
      await clickEl(checkRepetir, 3000);
      await sleep(600);
    }

    const diasRepeticao = dados.diasTeimosinha || 30;
    const elDias = document.querySelector<HTMLInputElement>('input[formcontrolname="qtdeDiasRepeticao"]');
    if (elDias) {
      preencherInputSisbajud(elDias, diasRepeticao);
      await sleep(400);
    } else {
      const inputDataLimite = document.querySelector<HTMLInputElement>('input[placeholder="Data limite:"]');
      if (inputDataLimite) {
        await selecionarDataNoCalendario(inputDataLimite, Number(diasRepeticao) + 2);
        await sleep(600);
      }
    }

    const agora = new Date();
    const hora = agora.getHours();
    const diaSemana = agora.getDay();
    let precisaAgendar = acao === 'ordem2' && Boolean(dados.dataProtocolo);
    if (hora >= 19 || diaSemana === 0 || diaSemana === 6 || (diaSemana === 5 && hora >= 19)) {
      precisaAgendar = true;
    }

    if (precisaAgendar) {
      let dataAgendamento = dados.dataProtocolo;
      let offsetDias = 1;
      if (!dataAgendamento) {
        const dataAlvo = new Date(agora.getTime());
        if (diaSemana === 5 && hora >= 19) offsetDias = 3;
        else if (diaSemana === 6) offsetDias = 2;
        else offsetDias = 1;
        dataAlvo.setDate(agora.getDate() + offsetDias);
        dataAgendamento = `${String(dataAlvo.getDate()).padStart(2, '0')}/${String(
          dataAlvo.getMonth() + 1,
        ).padStart(2, '0')}/${dataAlvo.getFullYear()}`;
      }

      const checkAgendar = document.querySelector<HTMLInputElement>(
        'mat-checkbox[formcontrolname="agendarProtocolo"] input',
      );
      if (checkAgendar && !checkAgendar.checked) {
        checkAgendar.click();
        await sleep(600);
      } else {
        const rows = Array.from(document.querySelectorAll('div.row, sisbajud-cadastro-minuta .row'));
        for (const rw of rows) {
          if ((rw.textContent ?? '').includes('Agendar protocolo')) {
            const rads = rw.parentElement?.querySelectorAll<HTMLElement>('mat-radio-button') ?? [];
            for (const r of Array.from(rads)) {
              if ((r.innerText ?? '').includes('Sim')) {
                (r.querySelector<HTMLElement>('label') ?? r).click();
                await sleep(600);
                break;
              }
            }
            break;
          }
        }
      }

      const elDataAgend =
        document.querySelector<HTMLInputElement>('input[placeholder="Data do protocolo:"]') ??
        document.querySelector<HTMLInputElement>('input[placeholder="DD/MM/AAAA"]');
      if (elDataAgend && dataAgendamento) {
        preencherInputSisbajud(elDataAgend, dataAgendamento);
        await sleep(500);
        if (elDataAgend.value !== dataAgendamento) {
          await selecionarDataNoCalendario(elDataAgend, offsetDias);
        }
      }
    }
  }

  // 8. Réus / Executadas (CNPJ raiz 8 dígitos + remoção 0 contas / Recuperação Judicial)
  if (dados.partesPassivas && dados.partesPassivas.length > 0) {
    for (const p of dados.partesPassivas) {
      let docReu = (p.cpfcnpj || '').replace(/\D/g, '');
      if (docReu.length === 14) docReu = docReu.slice(0, 8);
      if (!docReu) continue;

      let elReuDoc =
        document.querySelector<HTMLInputElement>('input[placeholder*="CPF/CNPJ do réu"]') ??
        document.querySelector<HTMLInputElement>('input[placeholder*="Adicionar Réu/Executado CPF/CNPJ"]') ??
        document.querySelector<HTMLInputElement>('input.mat-input-element[cpfcnpjmask]');
      if (!elReuDoc) {
        const todosCpfs = document.querySelectorAll<HTMLInputElement>('input[placeholder*="CPF"]');
        if (todosCpfs.length > 1) elReuDoc = todosCpfs[todosCpfs.length - 1] ?? null;
        else if (todosCpfs.length === 1) elReuDoc = todosCpfs[0] ?? null;
      }

      if (!elReuDoc) continue;
      preencherInputSisbajud(elReuDoc, docReu);
      await sleep(400);

      const btnAdd =
        document.querySelector<HTMLElement>('button.btn-adicionar.mat-mini-fab') ??
        document.querySelector<HTMLElement>('button mat-icon.fa-plus-square') ??
        document.querySelector<HTMLElement>('button[mattooltip="Adicionar Réu/Executado"]');
      if (!btnAdd) continue;

      (btnAdd.closest<HTMLElement>('button') ?? btnAdd).click();
      await sleep(2800);

      if (acao === 'teimosinha' || acao === 'ordem2') {
        const linhasTabela = document.querySelectorAll('tbody tr.mat-row, tbody tr');
        const ultimaLinha = linhasTabela[linhasTabela.length - 1];
        if (!ultimaLinha) continue;
        const celulaRelac = ultimaLinha.querySelector('td.mat-column-qtdeRelacionamentos');
        const celulaIdent = ultimaLinha.querySelector('td.mat-column-identificacao');
        const nomeNaTabela = (celulaIdent?.textContent ?? '').toUpperCase();
        const emRecuperacao =
          nomeNaTabela.includes('RECUPERAÇÃO JUDICIAL') ||
          nomeNaTabela.includes('RECUPERACAO JUDICIAL') ||
          nomeNaTabela.includes('RECUPERCAO JUDICIAL');

        let qtde = '1';
        if (celulaRelac) {
          const btnRelac = celulaRelac.querySelector('button .mat-button-wrapper') ?? celulaRelac;
          qtde = (btnRelac.textContent ?? '0').trim();
        }
        if (qtde === '0' || emRecuperacao) {
          const motivo = emRecuperacao ? 'Recuperação Judicial' : '0 contas';
          const btnMenu = ultimaLinha.querySelector<HTMLElement>('button.mat-menu-trigger');
          if (btnMenu) {
            btnMenu.click();
            await sleep(500);
            const btnExcluir =
              document.querySelector<HTMLElement>('button.mat-menu-item mat-icon.fa-trash-alt') ??
              document.querySelector<HTMLElement>('button.mat-menu-item');
            if (btnExcluir) {
              (btnExcluir.closest<HTMLElement>('button') ?? btnExcluir).click();
              await sleep(800);
              mostrarToast(`Réu removido (${motivo})`, { tipo: 'aviso' });
            }
          }
        }
      }
    }
  }

  mostrarToast(`Preenchimento concluído (${nomeAcao})!`, { tipo: 'sucesso' });
}

export function injetarBotoesMinutaSisbajud(dados: DadosBasicosMinutaSisbajud): void {
  let container = document.getElementById('pje-botoes-minuta-container');
  if (container) {
    container.style.display = 'flex';
    return;
  }
  container = document.createElement('div');
  container.id = 'pje-botoes-minuta-container';
  container.style.cssText =
    'position:fixed;bottom:20px;right:20px;z-index:999999;display:flex;flex-direction:column;gap:8px;';

  const mkBtn = (id: string, texto: string, cor: string, onClick: () => void) => {
    const btn = document.createElement('button');
    btn.id = id;
    btn.type = 'button';
    btn.textContent = texto;
    btn.style.cssText =
      `background:${cor};color:#fff;border:none;border-radius:4px;padding:10px 16px;font-weight:700;` +
      'font-size:13px;cursor:pointer;box-shadow:0 3px 8px rgba(0,0,0,0.25);min-width:190px;text-align:left;';
    btn.onclick = onClick;
    return btn;
  };

  const btnEnd = mkBtn('btn-minuta-endereco', '📍 Endereço', '#17a2b8', () => {
    mostrarDialogoExecutadosMinuta(dados.partesPassivas ?? [], (partesFiltradas) => {
      dados.partesPassivas = partesFiltradas;
      storage.set(CHAVE_SISB_DADOS_BASICOS, dados);
      container!.style.display = 'none';
      void preencherFormularioMinutaSisbajud('endereco', dados);
    });
  });

  const btnTeim = mkBtn('btn-minuta-teimosinha', '⚡ Teimosinha', '#28a745', () => {
    container!.style.display = 'none';
    void preencherFormularioMinutaSisbajud('teimosinha', dados);
  });

  container.append(btnEnd, btnTeim);
  document.body.appendChild(container);
}

export async function autoRunMinutaSisbajud(): Promise<void> {
  if (!ehHostSisbajud()) return;
  if (!window.location.href.includes('/minuta/cadastrar')) return;

  const acao = storage.get<AcaoMinutaSisbajud | null>(CHAVE_SISB_ACAO, null);
  const dados = storage.get<DadosBasicosMinutaSisbajud | null>(CHAVE_SISB_DADOS_BASICOS, null);
  if (!dados) return;

  if (acao === 'ordem2' || acao === 'teimosinha' || acao === 'endereco') {
    storage.remove(CHAVE_SISB_ACAO);
    await preencherFormularioMinutaSisbajud(acao, dados);
  } else {
    injetarBotoesMinutaSisbajud(dados);
  }
}
