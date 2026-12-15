import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  obterXsrfToken,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { aguardarMs } from '@/core/utils/formatacao';
import { resolverIdOrgaoJulgador } from '@/pje-api/gigs';
import { extrairLista } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';

const CHAVE_BAIXAR_PAUTA_PENDENTE = 'robopje_baixar_pauta_pendente_v1';
const TTL_PENDENTE_MS = 90_000;

const DIAS_SEMANA_PT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

export interface DataPautaAlvo {
  date: Date;
  diasAvanco: number;
  iso: string;
  br: string;
  diaSemana: string;
}

interface PedidoBaixarPautaPendente {
  iso: string;
  br: string;
  diaSemana: string;
  diasAvanco: number;
  criadoEm: number;
}

/**
 * Calcula a data-alvo da pauta:
 * - Segunda a quinta: dia seguinte (+1 dia).
 * - Sexta: segunda-feira (+3 dias).
 * - Sábado: segunda-feira (+2 dias).
 * - Domingo: segunda-feira (+1 dia).
 */
export function calcularDataProximaPauta(agora: Date = new Date()): DataPautaAlvo {
  const base = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const dow = base.getDay(); // 0=dom, 1=seg, ..., 5=sex, 6=sab
  const diasAvanco = dow === 5 ? 3 : dow === 6 ? 2 : 1;
  const alvo = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diasAvanco);

  const dd = String(alvo.getDate()).padStart(2, '0');
  const mm = String(alvo.getMonth() + 1).padStart(2, '0');
  const yyyy = String(alvo.getFullYear());

  return {
    date: alvo,
    diasAvanco,
    iso: `${yyyy}-${mm}-${dd}`,
    br: `${dd}/${mm}/${yyyy}`,
    diaSemana: DIAS_SEMANA_PT[alvo.getDay()] ?? '',
  };
}

function norm(txt: unknown): string {
  return normalizarTexto(txt).replace(/\s+/g, ' ').trim();
}

async function aguardarElemento<T extends Element>(
  doc: Document,
  seletores: string[],
  timeoutMs = 15_000,
  raiz?: ParentNode,
): Promise<T | null> {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    const scope = raiz ?? doc;
    for (const sel of seletores) {
      const el = scope.querySelector<T>(sel);
      if (el) return el;
    }
    await aguardarMs(150);
  }
  return null;
}

function definirValorInputNativo(input: HTMLInputElement, valor: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (setter) setter.call(input, valor);
  else input.value = valor;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
  );
  input.dispatchEvent(new Event('blur', { bubbles: true }));
}

async function selecionarDataPautaNaPagina(
  doc: Document,
  alvo: DataPautaAlvo,
): Promise<boolean> {
  // 1) Tenta localizar campo de data da pauta (Angular Material datepicker / input DD/MM/AAAA)
  const seletoresInputData = [
    'input[matdatepicker]',
    'input[formcontrolname*="data" i]',
    'input[name*="data" i]',
    'input[aria-label*="data" i]',
    'input[placeholder*="data" i]',
  ];

  let inputData: HTMLInputElement | null = null;
  for (const sel of seletoresInputData) {
    const cand = doc.querySelector<HTMLInputElement>(sel);
    if (cand && !cand.disabled) {
      inputData = cand;
      break;
    }
  }
  if (!inputData) {
    const todosInputs = Array.from(doc.querySelectorAll<HTMLInputElement>('input'));
    inputData =
      todosInputs.find((inp) => !inp.disabled && /^\d{2}\/\d{2}\/\d{4}$/.test(inp.value.trim())) ??
      null;
  }

  if (inputData) {
    if (inputData.value.trim() === alvo.br) {
      return true;
    }
    if (!inputData.readOnly) {
      inputData.focus();
      definirValorInputNativo(inputData, alvo.br);
      await aguardarMs(900);
      if (inputData.value.trim() === alvo.br) {
        return true;
      }
    }
  }

  // 2) Fallback: botão de avançar dia na barra de navegação da pauta ("Próximo dia" / chevron_right)
  const localizarBotaoProximoDia = (): HTMLElement | null => {
    const diretos = [
      'button[mattooltip*="próximo" i]',
      'button[mattooltip*="proximo" i]',
      'button[aria-label*="próximo" i]',
      'button[aria-label*="proximo" i]',
      'a[mattooltip*="próximo" i]',
      'a[mattooltip*="proximo" i]',
    ];
    for (const sel of diretos) {
      const el = doc.querySelector<HTMLElement>(sel);
      if (el) return el;
    }
    const botoes = Array.from(doc.querySelectorAll<HTMLElement>('button, a'));
    for (const b of botoes) {
      const icon = norm(b.querySelector('mat-icon')?.textContent ?? '');
      if (icon === 'chevron_right' || icon === 'navigate_next' || icon === 'keyboard_arrow_right') {
        return b;
      }
    }
    return null;
  };

  const btnProx = localizarBotaoProximoDia();
  if (btnProx) {
    for (let i = 0; i < alvo.diasAvanco; i++) {
      btnProx.click();
      await aguardarMs(600);
    }
    return true;
  }

  return false;
}

export interface ExecutarBaixarPautaOptions {
  agora?: Date;
  idProcesso?: number | null;
  idOrgaoJulgador?: number;
  idSalaFisica?: number;
  client?: PjeApiClient;
  doc?: Document;
  abrirNovaAba?: (url: string) => void;
  notificar?: boolean;
}

export interface ResultadoBaixarPauta {
  ok: boolean;
  modo: 'api_pdf' | 'pagina_atual' | 'nova_aba';
  dataAlvo: DataPautaAlvo;
  nomeArquivo?: string;
  motivo?: string;
}

async function resolverOjESalaParaPauta(
  client: PjeApiClient,
  opts: { idProcesso?: number | null; idOrgaoJulgador?: number; idSalaFisica?: number },
): Promise<{ idOrgaoJulgador: number; idSalaFisica: number } | null> {
  let idOj = Number(opts.idOrgaoJulgador ?? 0);

  if (!idOj) {
    const idProc = opts.idProcesso ?? extrairIdProcessoDaUrl();
    if (idProc) {
      try {
        idOj = await resolverIdOrgaoJulgador(idProc, client);
      } catch {
        // segue para consulta de perfil/usuário
      }
    }
  }

  if (!idOj) {
    for (const ep of [
      '/pje-comum-api/api/pautasaudiencias/orgaosjulgadores',
      '/pje-seguranca/api/token/perfis',
      '/pje-comum-api/api/usuario/logado',
    ]) {
      try {
        const res = await client.request<unknown>(ep);
        const raw = res.data;
        if (Array.isArray(raw)) {
          const item = raw.find(
            (x) =>
              x &&
              typeof x === 'object' &&
              (Number((x as Record<string, unknown>).idOrgaoJulgador) > 0 ||
                Number((x as Record<string, unknown>).id) > 0),
          ) as Record<string, unknown> | undefined;
          const cand = Number(item?.idOrgaoJulgador ?? item?.id ?? 0);
          if (cand > 0) {
            idOj = cand;
            break;
          }
        } else if (raw && typeof raw === 'object') {
          const obj = raw as Record<string, unknown>;
          const ojObj = obj.orgaoJulgador as Record<string, unknown> | undefined;
          const cand = Number(obj.idOrgaoJulgador ?? ojObj?.id ?? 0);
          if (cand > 0) {
            idOj = cand;
            break;
          }
        }
      } catch {
        // tenta próximo endpoint
      }
    }
  }

  if (!idOj) return null;

  let idSala = Number(opts.idSalaFisica ?? 0);
  if (!idSala) {
    try {
      const resSalas = await client.request<unknown>('/pje-comum-api/api/salasaudiencias', {
        params: { idOrgaoJulgador: idOj },
      });
      const salas = extrairLista<{ id?: number; ativa?: boolean }>(resSalas.data);
      const escolhida = salas.find((s) => s.ativa !== false && Number(s.id) > 0) ?? salas[0];
      idSala = Number(escolhida?.id ?? 0);
    } catch {
      return null;
    }
  }

  if (!idSala) return null;
  return { idOrgaoJulgador: idOj, idSalaFisica: idSala };
}

function dispararDownloadBlobPdf(blob: Blob, nomeArquivo: string, doc: Document): void {
  const url = URL.createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  a.style.display = 'none';
  doc.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 5_000);
}

/**
 * Baixa o PDF da pauta diretamente via API REST (conforme probe):
 * `GET /pje-comum-api/api/pautasaudiencias/classificacoes/dia/relatorio`
 * com `exibirCpfCnpjDasPartes=true`, `exibirValorDaCausa=false`, `tipoExibirHorario=1` e `data=YYYY-MM-DD`.
 */
export async function baixarPautaPdfViaApi(
  alvo: DataPautaAlvo,
  opts: {
    idProcesso?: number | null;
    idOrgaoJulgador?: number;
    idSalaFisica?: number;
    client?: PjeApiClient;
    doc?: Document;
    notificar?: boolean;
  } = {},
): Promise<ResultadoBaixarPauta | null> {
  const client = opts.client ?? pjeClientPadrao;
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  const notificar = opts.notificar !== false;

  const ids = await resolverOjESalaParaPauta(client, opts);
  if (!ids) return null;

  const qs = new URLSearchParams({
    idOrgaoJulgador: String(ids.idOrgaoJulgador),
    idSalaFisica: String(ids.idSalaFisica),
    exibirValorDaCausa: 'false',
    exibirCpfCnpjDasPartes: 'true',
    tipoExibirHorario: '1',
    data: alvo.iso,
  });

  const origin = typeof location !== 'undefined' ? location.origin : 'https://pje.trt2.jus.br';
  const url = `${origin}/pje-comum-api/api/pautasaudiencias/classificacoes/dia/relatorio?${qs.toString()}`;
  const headers: Record<string, string> = { Accept: 'application/pdf' };
  const xsrf = obterXsrfToken();
  if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;

  try {
    const resp = await fetch(url, { method: 'GET', credentials: 'include', headers });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (!blob || blob.size === 0) return null;

    const nomeArquivo = `pauta-${alvo.iso}.pdf`;
    if (doc) {
      dispararDownloadBlobPdf(blob, nomeArquivo, doc);
    }

    if (notificar) {
      mostrarToast(
        `🖨️ Pauta de ${alvo.br} (${alvo.diaSemana}) baixada com CPF/CNPJ (${nomeArquivo}).`,
        { tipo: 'sucesso', duracaoMs: 4200 },
      );
    }

    return { ok: true, modo: 'api_pdf', dataAlvo: alvo, nomeArquivo };
  } catch {
    return null;
  }
}

/**
 * Executa o fluxo de impressão/download da pauta diretamente na tela `/pjekz/pauta-audiencias`
 * usando os seletores capturados pelo PJe Probe:
 * 1) Seleciona o dia seguinte (na sexta/fim de semana, segunda-feira)
 * 2) Clica em `a[mattooltip="Imprimir pauta"]`
 * 3) No `mat-dialog-container[role="dialog"]`:
 *    - Marca radio `input[name="tipoHorario"][type="radio"]` ("Apenas horários")
 *    - Marca checkbox `mat-checkbox[name="valorDaCausa"]` / `input[name="valorDaCausa"][type="checkbox"]`
 *    - Clica em `button[aria-label="Imprimir"]` (Confirmar)
 */
export async function executarBaixarPautaNaPagina(
  alvo: DataPautaAlvo = calcularDataProximaPauta(),
  opts: { doc?: Document; notificar?: boolean } = {},
): Promise<ResultadoBaixarPauta> {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  const notificar = opts.notificar !== false;
  if (!doc) {
    return { ok: false, modo: 'pagina_atual', dataAlvo: alvo, motivo: 'document_indisponivel' };
  }

  const btnImprimirPauta = await aguardarElemento<HTMLElement>(
    doc,
    ['a[mattooltip="Imprimir pauta"]', 'button[mattooltip="Imprimir pauta"]'],
    18_000,
  );
  if (!btnImprimirPauta) {
    if (notificar) {
      mostrarToast('Botão "Imprimir pauta" não encontrado na tela de Pauta de Audiências.', {
        tipo: 'erro',
      });
    }
    return { ok: false, modo: 'pagina_atual', dataAlvo: alvo, motivo: 'botao_imprimir_ausente' };
  }

  await selecionarDataPautaNaPagina(doc, alvo);
  await aguardarMs(500);

  // Re-localiza após possível re-renderização ao mudar data
  const btnImprimirAtual =
    doc.querySelector<HTMLElement>('a[mattooltip="Imprimir pauta"]') ??
    doc.querySelector<HTMLElement>('button[mattooltip="Imprimir pauta"]') ??
    btnImprimirPauta;
  btnImprimirAtual.click();

  const dialog = await aguardarElemento<HTMLElement>(
    doc,
    ['mat-dialog-container[role="dialog"].mat-dialog-container', 'mat-dialog-container[role="dialog"]'],
    10_000,
  );
  if (!dialog) {
    if (notificar) {
      mostrarToast('Modal de impressão da pauta não abriu.', { tipo: 'erro' });
    }
    return { ok: false, modo: 'pagina_atual', dataAlvo: alvo, motivo: 'dialog_nao_abriu' };
  }

  // Aguarda os radios `tipoHorario` carregarem (GET /classificacoes/dia/tiposhorarios)
  await aguardarElemento<HTMLInputElement>(
    doc,
    ['input[name="tipoHorario"][type="radio"]'],
    8_000,
    dialog,
  );

  const radios = Array.from(
    dialog.querySelectorAll<HTMLInputElement>('input[name="tipoHorario"][type="radio"]'),
  );
  if (radios.length > 0) {
    const radioAlvo =
      radios.find((r) => {
        const container = r.closest('mat-radio-button, label') ?? r.parentElement;
        const txt = norm(container?.textContent ?? '');
        return txt.includes('apenas horarios');
      }) ?? radios[0]!;

    if (!radioAlvo.checked) {
      const alvoClique =
        radioAlvo.closest('mat-radio-button')?.querySelector<HTMLElement>('label') ?? radioAlvo;
      alvoClique.click();
      if (!radioAlvo.checked) {
        radioAlvo.click();
      }
      await aguardarMs(150);
    }
  }

  // Garantir checkbox `valorDaCausa` DESMARCADO (exibirValorDaCausa=false)
  const chkValorInput = dialog.querySelector<HTMLInputElement>(
    'input[name="valorDaCausa"][type="checkbox"]',
  );
  const chkValorMat = dialog.querySelector<HTMLElement>('mat-checkbox[name="valorDaCausa"]');
  if (chkValorInput && chkValorInput.checked) {
    const labelVal = chkValorMat?.querySelector<HTMLElement>('label') ?? chkValorInput;
    labelVal.click();
    if (chkValorInput.checked) {
      chkValorInput.click();
    }
    await aguardarMs(150);
  }

  // Marcar checkbox `cpfCnpjPartes` (exibirCpfCnpjDasPartes=true)
  const chkCpfInput = dialog.querySelector<HTMLInputElement>(
    'input[name="cpfCnpjPartes"][type="checkbox"]',
  );
  const chkCpfMat = dialog.querySelector<HTMLElement>('mat-checkbox[name="cpfCnpjPartes"]');
  if (chkCpfInput && !chkCpfInput.checked) {
    const labelCpf = chkCpfMat?.querySelector<HTMLElement>('label') ?? chkCpfInput;
    labelCpf.click();
    if (!chkCpfInput.checked) {
      chkCpfInput.click();
    }
    await aguardarMs(150);
  } else if (!chkCpfInput && chkCpfMat) {
    chkCpfMat.click();
    await aguardarMs(150);
  }

  // Clicar no botão Confirmar (`button[aria-label="Imprimir"]`)
  const btnConfirmar = await aguardarElemento<HTMLButtonElement>(
    doc,
    ['button[aria-label="Imprimir"]'],
    6_000,
    dialog,
  );
  if (!btnConfirmar) {
    if (notificar) {
      mostrarToast('Botão "Confirmar" (Imprimir) não encontrado no modal da pauta.', {
        tipo: 'erro',
      });
    }
    return { ok: false, modo: 'pagina_atual', dataAlvo: alvo, motivo: 'botao_confirmar_ausente' };
  }

  btnConfirmar.click();

  if (notificar) {
    mostrarToast(`🖨️ Pauta de ${alvo.br} (${alvo.diaSemana}) enviada para impressão/download.`, {
      tipo: 'sucesso',
      duracaoMs: 4200,
    });
  }

  return { ok: true, modo: 'pagina_atual', dataAlvo: alvo };
}

function gravarPedidoPendente(alvo: DataPautaAlvo): void {
  try {
    const payload: PedidoBaixarPautaPendente = {
      iso: alvo.iso,
      br: alvo.br,
      diaSemana: alvo.diaSemana,
      diasAvanco: alvo.diasAvanco,
      criadoEm: Date.now(),
    };
    localStorage.setItem(CHAVE_BAIXAR_PAUTA_PENDENTE, JSON.stringify(payload));
  } catch {
    // Storage indisponível
  }
}

function consumirPedidoPendente(): DataPautaAlvo | null {
  try {
    const raw = localStorage.getItem(CHAVE_BAIXAR_PAUTA_PENDENTE);
    if (!raw) return null;
    localStorage.removeItem(CHAVE_BAIXAR_PAUTA_PENDENTE);
    const parsed = JSON.parse(raw) as Partial<PedidoBaixarPautaPendente>;
    if (!parsed || typeof parsed.criadoEm !== 'number' || Date.now() - parsed.criadoEm > TTL_PENDENTE_MS) {
      return null;
    }
    if (!parsed.iso || !parsed.br) return null;
    const [yyyy, mm, dd] = parsed.iso.split('-').map(Number);
    if (!yyyy || !mm || !dd) return null;
    return {
      date: new Date(yyyy, mm - 1, dd),
      diasAvanco: typeof parsed.diasAvanco === 'number' ? parsed.diasAvanco : 1,
      iso: parsed.iso,
      br: parsed.br,
      diaSemana: parsed.diaSemana ?? '',
    };
  } catch {
    return null;
  }
}

/**
 * Acionamento principal do botão "Baixar Pauta" no módulo AUD:
 * - Se já estiver em `/pjekz/pauta-audiencias`, executa na própria aba.
 * - Caso contrário, grava o pedido efêmero e abre `/pjekz/pauta-audiencias?rpBaixarPauta=1` em nova aba.
 */
export async function executarBaixarPauta(
  opts: ExecutarBaixarPautaOptions = {},
): Promise<ResultadoBaixarPauta> {
  const alvo = calcularDataProximaPauta(opts.agora);
  const notificar = opts.notificar !== false;

  // 1) Tenta download direto 100% API-first (sem precisar abrir /pauta-audiencias)
  const resApi = await baixarPautaPdfViaApi(alvo, {
    idProcesso: opts.idProcesso,
    idOrgaoJulgador: opts.idOrgaoJulgador,
    idSalaFisica: opts.idSalaFisica,
    client: opts.client,
    doc: opts.doc,
    notificar,
  });
  if (resApi?.ok) {
    return resApi;
  }

  // 2) Fallback DOM na tela /pjekz/pauta-audiencias
  const pathname = typeof location !== 'undefined' ? location.pathname : '';

  if (pathname.includes('/pauta-audiencias')) {
    return executarBaixarPautaNaPagina(alvo, { doc: opts.doc, notificar });
  }

  gravarPedidoPendente(alvo);
  const origin = typeof location !== 'undefined' ? location.origin : 'https://pje.trt2.jus.br';
  const url = `${origin}/pjekz/pauta-audiencias?rpBaixarPauta=1`;

  if (opts.abrirNovaAba) {
    opts.abrirNovaAba(url);
  } else {
    const gmOpen = (globalThis as Record<string, unknown>).GM_openInTab as
      | ((u: string, opts?: { active?: boolean }) => void)
      | undefined;
    if (typeof gmOpen === 'function') {
      gmOpen(url, { active: true });
    } else if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener');
    }
  }

  if (notificar) {
    mostrarToast(`🖨️ Abrindo Pauta de Audiências para baixar ${alvo.br} (${alvo.diaSemana})...`, {
      tipo: 'info',
      duracaoMs: 3600,
    });
  }

  return { ok: true, modo: 'nova_aba', dataAlvo: alvo };
}

/**
 * Worker de boot para a aba `/pjekz/pauta-audiencias?rpBaixarPauta=1`.
 */
export function iniciarWorkerBaixarPautaNaPagina(): void {
  if (typeof location === 'undefined' || !location.pathname.includes('/pauta-audiencias')) {
    return;
  }
  const params = new URLSearchParams(location.search || '');
  const pedido = consumirPedidoPendente();
  const temParam = params.get('rpBaixarPauta') === '1';
  if (!pedido && !temParam) return;

  const alvo = pedido ?? calcularDataProximaPauta();
  void executarBaixarPautaNaPagina(alvo);
}
