import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { storage } from '@/core/storage/store';
import { obterDadosProcesso, obterPartes, obterTimeline } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;
declare const GM_getValue: (<T>(key: string, defaultValue?: T) => T) | undefined;
declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;

export const SIMBA_KEY_PROCESSO = 'simba_last_processo';
export const SIMBA_KEY_DATA_EXECUCAO = 'simba_last_data_execucao';
export const SIMBA_KEY_RECLAMADOS = 'simba_reclamados';
export const SIMBA_KEY_RECLAMADOS_INDEX = 'simba_reclamados_index';
export const SIMBA_KEY_AUTOMACAO_ATIVA = 'simba_automacao_ativa';
export const SIMBA_KEY_BCB_EMAIL = 'simba_bcb_email';
export const SIMBA_KEY_BCB_TELEFONE = 'simba_bcb_telefone';
export const SIMBA_KEY_BCB_DATA_FIM = 'simba_bcb_data_fim';
export const SIMBA_KEY_BCB_PARTE1 = 'simba_bcb_parte1_concluida';

export interface ReclamadoSimba {
  nome: string;
  documento: string;
}

export interface ResultadoExtracaoSimba {
  numeroProcesso: string;
  dataExecucao: string;
  reclamados: ReclamadoSimba[];
}

export interface ExecutarSimbaPjeOpcoes {
  idProcesso?: number | null;
  client?: PjeApiClient;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function getPageWin(): Window & Record<string, unknown> {
  return (
    typeof unsafeWindow !== 'undefined'
      ? unsafeWindow
      : (globalThis as unknown as Window & Record<string, unknown>)
  ) as Window & Record<string, unknown>;
}

function gmSetRaw(key: string, value: unknown): void {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
      return;
    }
  } catch {
    // Fallback
  }
  storage.set(key, value);
}

function gmGetRaw<T>(key: string, fallback: T): T {
  try {
    if (typeof GM_getValue === 'function') {
      const v = GM_getValue<T>(key, fallback);
      return v === undefined ? fallback : v;
    }
  } catch {
    // Fallback
  }
  return storage.get<T>(key, fallback);
}

function normalizarDataApi(dataStr: string): string {
  if (!dataStr) return '';
  const m = dataStr.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return dataStr;
}

function calcularUltimoDiaMesAnterior(): string {
  const now = new Date();
  now.setDate(0);
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${now.getFullYear()}`;
}

function detectarNumeroProcessoDom(): string {
  const re = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
  if (typeof document === 'undefined') return '';
  const mTitle = (document.title || '').match(re);
  if (mTitle?.[0]) return mTitle[0];
  const el = document.querySelector('.texto-numero-processo');
  const mEl = (el?.textContent || '').match(re);
  return mEl?.[0] ?? '';
}

/**
 * Executa extração no PJe `/detalhe` para SIMBA/BCB:
 * coleta número do processo, data de "Iniciada a execução" (via timeline) e partes do polo PASSIVO,
 * salvando tudo em `GM_setValue` para preenchimento no SIMBA ou BCB SAJ.
 */
export async function executarExtracaoSimbaNoPje(
  opcoes: ExecutarSimbaPjeOpcoes = {},
): Promise<ResultadoExtracaoSimba> {
  const client = opcoes.client ?? pjeClientPadrao;
  mostrarToast('Extraindo dados para SIMBA...', { tipo: 'info' });

  document.getElementById('maisPJe_bt_detalhes_guardarDados')?.click();

  const idProcesso = opcoes.idProcesso ?? extrairIdProcessoDaUrl();
  let numeroProcesso = detectarNumeroProcessoDom();

  if (!numeroProcesso && idProcesso) {
    try {
      const dados = await obterDadosProcesso(idProcesso, client);
      numeroProcesso = String(dados.numero ?? (dados.numeroProcesso as string | undefined) ?? '').trim();
    } catch {
      // Ignora
    }
  }

  if (numeroProcesso) {
    gmSetRaw(SIMBA_KEY_PROCESSO, numeroProcesso);
  }

  let dataExecucao = '';
  const reclamados: ReclamadoSimba[] = [];

  if (idProcesso) {
    try {
      const itens = await obterTimeline(
        idProcesso,
        { buscarMovimentos: true, buscarDocumentos: false, somenteDocumentosAssinados: false },
        client,
      );
      const movExec = itens.find((it) => String(it.titulo ?? '').includes('Iniciada a execução'));
      if (movExec) {
        dataExecucao = normalizarDataApi(
          String(movExec.data ?? (movExec.atualizadoEm as string | undefined) ?? ''),
        );
        if (dataExecucao) gmSetRaw(SIMBA_KEY_DATA_EXECUCAO, dataExecucao);
      }
    } catch {
      // Ignora erro timeline
    }

    try {
      const partes = await obterPartes(idProcesso, client);
      const passivos = Array.isArray(partes.PASSIVO) ? partes.PASSIVO : [];
      for (const p of passivos) {
        const nome = String(p.nome ?? '').trim();
        const doc = String(p.documento ?? p.cpf ?? p.cnpj ?? '').trim();
        if (nome && doc) reclamados.push({ nome, documento: doc });
      }
      if (reclamados.length > 0) {
        gmSetRaw(SIMBA_KEY_RECLAMADOS, JSON.stringify(reclamados));
        gmSetRaw(SIMBA_KEY_RECLAMADOS_INDEX, 0);
      }
    } catch {
      // Ignora erro partes
    }
  }

  gmSetRaw(SIMBA_KEY_BCB_PARTE1, false);
  mostrarToast(
    `SIMBA: dados salvos (${reclamados.length} investigado(s)${dataExecucao ? ` · exec. ${dataExecucao}` : ''}).`,
    { tipo: 'sucesso' },
  );

  return { numeroProcesso, dataExecucao, reclamados };
}

// ── Preenchimento em simba-novo.redejt (/simba/php/) ──────────────────

async function digitarCampoSimba(id: string, val: string): Promise<void> {
  const el = document.getElementById(id) as HTMLInputElement | null;
  if (!el || !val) return;
  el.focus();
  await sleep(100);
  el.value = '';
  for (let i = 0; i < val.length; i++) {
    el.value += val[i];
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(20);
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(50);
  if (typeof el.onblur === 'function') {
    el.onblur(new FocusEvent('blur'));
  } else {
    el.blur();
  }
  await sleep(300);
}

function criarBotaoOrdemSimba(): void {
  if (document.getElementById('btnSimbaCriarOrdem')) return;

  const btn = document.createElement('button');
  btn.id = 'btnSimbaCriarOrdem';
  btn.type = 'button';
  btn.textContent = '🦁 Criar Ordem';
  btn.style.cssText =
    'position:fixed;bottom:20px;right:20px;z-index:999999;padding:10px 15px;background:#ff9800;color:#fff;' +
    'border:none;border-radius:4px;font-weight:700;cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.3);';

  btn.onclick = async () => {
    btn.textContent = 'Processando...';
    btn.disabled = true;
    try {
      document.getElementById('incluir')?.click();

      await new Promise<void>((resolve) => {
        const t = setInterval(() => {
          const tab = document.getElementById('tab_container_tab0');
          if (tab?.classList.contains('activeTab')) {
            clearInterval(t);
            resolve();
          }
        }, 400);
        setTimeout(() => {
          clearInterval(t);
          resolve();
        }, 15000);
      });

      const numProcesso = String(gmGetRaw<string>(SIMBA_KEY_PROCESSO, '') || '');
      const dataExecucao = String(gmGetRaw<string>(SIMBA_KEY_DATA_EXECUCAO, '') || '');
      const dataFimAfastamento = calcularUltimoDiaMesAnterior();

      if (!dataExecucao) {
        mostrarToast('SIMBA: data "Iniciada a execução" não capturada no PJe.', { tipo: 'aviso' });
      }

      await digitarCampoSimba('telefone_contato', '1137388145');
      await digitarCampoSimba('nome_caso', numProcesso);
      await digitarCampoSimba('numero_processo', numProcesso);
      await digitarCampoSimba('juiz_relator', 'OTAVIO AUGUSTO MACHADO DE OLIVEIRA');
      await digitarCampoSimba('vara_tribunal', '3A VARA DO TRABALHO DA ZONA SUL DE SAO PAULO');
      await digitarCampoSimba('data_ini_afastamento', dataExecucao);
      await digitarCampoSimba('data_fim_afastamento', dataFimAfastamento);

      await sleep(1500);

      gmSetRaw(SIMBA_KEY_RECLAMADOS_INDEX, 0);
      gmSetRaw(SIMBA_KEY_AUTOMACAO_ATIVA, true);

      const btnAvancar = document.getElementById('avancar_formulario');
      if (btnAvancar) btnAvancar.click();
      else mostrarToast('Botão "Avançar" não encontrado no SIMBA.', { tipo: 'erro' });
    } catch (err) {
      mostrarToast(`Erro SIMBA: ${err instanceof Error ? err.message : String(err)}`, {
        tipo: 'erro',
      });
    } finally {
      btn.textContent = '🦁 Criar Ordem';
      btn.disabled = false;
    }
  };

  (document.querySelector('.titulo_funcionalidade') ?? document.body).appendChild(btn);
}

let simbaAutomacaoRodando = false;

async function retomarAutomacaoInvestigadosSimba(): Promise<void> {
  const automacaoAtiva = Boolean(gmGetRaw<boolean>(SIMBA_KEY_AUTOMACAO_ATIVA, false));
  if (!automacaoAtiva || simbaAutomacaoRodando) return;

  const tab1 = document.getElementById('tab_container_tab1');
  if (!tab1?.classList.contains('activeTab')) return;

  simbaAutomacaoRodando = true;
  try {
    const rawRec = gmGetRaw<string | ReclamadoSimba[]>(SIMBA_KEY_RECLAMADOS, '[]');
    const reclamados: ReclamadoSimba[] = Array.isArray(rawRec)
      ? rawRec
      : (JSON.parse(String(rawRec || '[]')) as ReclamadoSimba[]);
    if (!reclamados.length) return;

    const idxInicial = Number(gmGetRaw<number>(SIMBA_KEY_RECLAMADOS_INDEX, 0)) || 0;
    const dataExecucao = String(gmGetRaw<string>(SIMBA_KEY_DATA_EXECUCAO, '') || '');
    const now = new Date();
    const dataFim = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(
      2,
      '0',
    )}/${now.getFullYear()}`;

    for (let i = idxInicial; i < reclamados.length; i++) {
      const r = reclamados[i]!;
      await new Promise<void>((resolve) => {
        const chk = setInterval(() => {
          if (document.getElementById('botao_grava_investigado')) {
            clearInterval(chk);
            resolve();
          }
        }, 400);
        setTimeout(() => {
          clearInterval(chk);
          resolve();
        }, 12000);
      });

      await digitarCampoSimba('cpf_cnpj_investigado', r.documento.replace(/\D/g, ''));
      await digitarCampoSimba('nome_investigado', r.nome);
      await digitarCampoSimba('data_ini_afastamento_investigado', dataExecucao);
      await digitarCampoSimba('data_fim_afastamento_investigado', dataFim);

      const contarLinhas = () => document.querySelectorAll('table.paginacao_corpo tbody tr').length;
      const antes = contarLinhas();
      document.getElementById('botao_grava_investigado')?.click();

      for (let w = 0; w < 20 && contarLinhas() <= antes; w++) {
        await sleep(500);
      }
      await sleep(500);
      gmSetRaw(SIMBA_KEY_RECLAMADOS_INDEX, i + 1);
    }

    gmSetRaw(SIMBA_KEY_AUTOMACAO_ATIVA, false);
    mostrarToast(`✅ SIMBA concluído: ${reclamados.length} investigado(s) inserido(s).`, {
      tipo: 'sucesso',
      duracaoMs: 5500,
    });
  } finally {
    simbaAutomacaoRodando = false;
  }
}

// ── Preenchimento no BCB SAJ (www3.bcb.gov.br/saj/*) ──────────────────

function setInputNative(el: HTMLInputElement, valor: string): void {
  const pageWin = getPageWin();
  const inpCtor =
    (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ?? window.HTMLInputElement;
  const proto = inpCtor.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  el.focus();
  if (setter) setter.call(el, valor);
  else el.value = valor;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
}

export async function executarSimbaBcbParte1(): Promise<void> {
  mostrarToast('Preenchendo primeira página BCB SAJ...', { tipo: 'info' });
  const numProcesso = String(gmGetRaw<string>(SIMBA_KEY_PROCESSO, '') || '');
  const email = String(gmGetRaw<string>(SIMBA_KEY_BCB_EMAIL, 'vtsps03@trt2.jus.br') || 'vtsps03@trt2.jus.br');
  const telefone = String(gmGetRaw<string>(SIMBA_KEY_BCB_TELEFONE, '(11)3738-8145') || '(11)3738-8145');
  let dataFim = String(gmGetRaw<string>(SIMBA_KEY_BCB_DATA_FIM, '') || '');
  if (!dataFim) {
    dataFim = calcularUltimoDiaMesAnterior();
    gmSetRaw(SIMBA_KEY_BCB_DATA_FIM, dataFim);
  }

  const vara = '3ª VARA DO TRABALHO DA ZONA SUL DE SÃO PAULO';
  const juiz = 'OTAVIO AUGUSTO MACHADO DE OLIVEIRA';

  // Vara (dropdown angular app-input-select)
  const inputVara = document.querySelector<HTMLInputElement>('input.form-control.saj-input-select-form-input');
  if (inputVara) {
    const pageWin = getPageWin();
    const inpCtor =
      (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ?? window.HTMLInputElement;
    const proto = inpCtor.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    inputVara.focus();
    await sleep(100);
    if (setter) setter.call(inputVara, '3ª VARA DO TRABALHO DA ZONA S');
    else inputVara.value = '3ª VARA DO TRABALHO DA ZONA S';
    inputVara.dispatchEvent(new Event('input', { bubbles: true }));

    const normUp = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
    const alvo = normUp(vara);
    let opcaoVara: HTMLElement | null = null;
    let opcoes: HTMLElement[] = [];
    for (let i = 0; i < 30 && !opcaoVara; i++) {
      await sleep(100);
      opcoes = Array.from(document.querySelectorAll<HTMLElement>('div.saj-input-select-body-options-value'));
      opcaoVara = opcoes.find((o) => normUp(o.textContent) === alvo) ?? null;
    }
    if (!opcaoVara) {
      opcaoVara =
        opcoes.find((o) => normUp(o.textContent).startsWith('3ª VARA DO TRABALHO DA ZONA S')) ?? null;
    }
    if (opcaoVara) {
      opcaoVara.click();
      await sleep(400);
    }
  }

  // Juiz
  const selJuiz = document.querySelector<HTMLSelectElement>('select.form-control');
  if (selJuiz) {
    for (const opt of Array.from(selJuiz.options)) {
      if ((opt.textContent ?? '').includes(juiz)) {
        opt.selected = true;
        selJuiz.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(300);
        break;
      }
    }
  }

  // Código Processo e Prazo 60
  const inpProc = document.querySelector<HTMLInputElement>('#codigoProcesso');
  if (inpProc && numProcesso) {
    setInputNative(inpProc, numProcesso);
    await sleep(300);
  }
  const inpPrazo = document.querySelector<HTMLInputElement>('#prazo');
  if (inpPrazo) {
    setInputNative(inpPrazo, '60');
    await sleep(300);
  }

  // Extratos (2, 3, 4)
  const bMov = Array.from(document.querySelectorAll<HTMLElement>('b')).find((b) =>
    (b.textContent ?? '').includes('Extrato de movimentação - Carta-Circular 3454 (Simba)'),
  );
  if (bMov) {
    bMov.click();
    await sleep(300);
  }
  for (const idChk of ['3', '4']) {
    const chk = document.querySelector<HTMLInputElement>(`input[id="${idChk}"]`);
    if (chk && !chk.checked) {
      chk.click();
      chk.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(250);
    }
  }

  // E-mail e Telefone
  const inpEmail = document.querySelector<HTMLInputElement>('#email');
  if (inpEmail) {
    setInputNative(inpEmail, email);
    await sleep(250);
  }
  const inpTel = document.querySelector<HTMLInputElement>('#telefone');
  if (inpTel) {
    inpTel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setInputNative(inpTel, telefone.replace(/\D/g, ''));
    await sleep(300);
  }

  gmSetRaw(SIMBA_KEY_BCB_PARTE1, true);
  mostrarToast('Primeira página BCB preenchida! Clique em "BCB Investigados" na etapa seguinte.', {
    tipo: 'sucesso',
    duracaoMs: 4500,
  });
}

function dialogoInvestigadoBcbAberto(): boolean {
  const el = document.querySelector('#cpfCnpj, input[formcontrolname="item"]');
  if (el && el.getClientRects().length > 0) return true;
  return Array.from(document.querySelectorAll('.modal-title, .mat-dialog-title, h1, h2, h3, h4')).some(
    (e) => /adicionar\s+investigado/i.test(e.textContent ?? '') && e.getClientRects().length > 0,
  );
}

export async function executarSimbaBcbParte2(): Promise<boolean> {
  if (!dialogoInvestigadoBcbAberto()) {
    const btnAbrir = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      /adicionar\s+investigado/i.test(b.textContent ?? ''),
    );
    btnAbrir?.click();
    for (let t = 0; t < 25 && !dialogoInvestigadoBcbAberto(); t++) {
      await sleep(200);
    }
  }
  if (!dialogoInvestigadoBcbAberto()) {
    mostrarToast('Diálogo "Adicionar Investigado" não encontrado (Parte 1 pendente?).', {
      tipo: 'aviso',
    });
    return false;
  }

  const dataInicio = String(gmGetRaw<string>(SIMBA_KEY_DATA_EXECUCAO, '') || '');
  const dataFim = String(gmGetRaw<string>(SIMBA_KEY_BCB_DATA_FIM, '') || calcularUltimoDiaMesAnterior());
  const rawRec = gmGetRaw<string | ReclamadoSimba[]>(SIMBA_KEY_RECLAMADOS, '[]');
  const reclamados: ReclamadoSimba[] = Array.isArray(rawRec)
    ? rawRec
    : (JSON.parse(String(rawRec || '[]')) as ReclamadoSimba[]);

  if (!reclamados.length) {
    mostrarToast('Nenhum investigado salvo para adicionar no BCB.', { tipo: 'aviso' });
    return false;
  }

  for (const r of reclamados) {
    if (!dialogoInvestigadoBcbAberto()) {
      const btnAdd = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        /adicionar\s+investigado/i.test(b.textContent ?? ''),
      );
      btnAdd?.click();
      for (let t = 0; t < 25 && !dialogoInvestigadoBcbAberto(); t++) {
        await sleep(200);
      }
    }

    const inputItem = document.querySelector<HTMLInputElement>('input[formcontrolname="item"]');
    if (inputItem) {
      setInputNative(inputItem, r.documento.replace(/\D/g, ''));
      await sleep(300);
    }
    const inputIni = document.querySelector<HTMLInputElement>('input[formcontrolname="dataInicio"]');
    if (inputIni && dataInicio) {
      setInputNative(inputIni, dataInicio);
      await sleep(300);
    }
    const inputFim = document.querySelector<HTMLInputElement>('input[formcontrolname="dataFim"]');
    if (inputFim && dataFim) {
      setInputNative(inputFim, dataFim);
      await sleep(300);
    }
  }

  mostrarToast(`BCB: ${reclamados.length} investigado(s) preenchido(s).`, { tipo: 'sucesso' });
  return true;
}

function criarBotoesBcbSaj(): void {
  if (document.getElementById('robopje-simba-bcb-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'robopje-simba-bcb-bar';
  bar.style.cssText =
    'position:fixed;bottom:20px;right:20px;z-index:999999;display:flex;flex-direction:column;gap:8px;';

  const mk = (texto: string, bg: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.style.cssText =
      `padding:10px 15px;background:${bg};color:#fff;border:none;border-radius:6px;font-weight:700;` +
      'font-size:13px;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,0.3);';
    b.onclick = fn;
    return b;
  };

  bar.append(
    mk('🦁 BCB Parte 1', '#f97316', () => void executarSimbaBcbParte1()),
    mk('👥 BCB Investigados', '#0284c7', () => void executarSimbaBcbParte2()),
  );
  document.body.appendChild(bar);
}

/**
 * Inicializa automação externa quando o usuário estiver em `simba-novo.redejt` (`/simba/php/`)
 * ou em `www3.bcb.gov.br/saj/*`.
 */
export function iniciarModoSimbaExterno(): boolean {
  if (typeof window === 'undefined') return false;
  const href = window.location.href;
  const host = window.location.hostname.toLowerCase();

  if (href.includes('simba/php/') || host.includes('simba-novo.redejt')) {
    criarBotaoOrdemSimba();
    setInterval(() => void retomarAutomacaoInvestigadosSimba(), 2000);
    return true;
  }

  if (host.includes('bcb.gov.br') && window.location.pathname.toLowerCase().includes('/saj')) {
    criarBotoesBcbSaj();
    return true;
  }

  return false;
}

export function registrarModuloSimba(
  registry: ModuleRegistry,
  onExecutar?: (ctx: ContextoExecucao) => void | Promise<unknown>,
): void {
  const exec = onExecutar ?? ((ctx) => executarExtracaoSimbaNoPje({ idProcesso: ctx.idProcesso }));
  registry.registrar({
    id: 'simba',
    bloco: 'modulo',
    nome: '🦁 SIMBA',
    icone: '🦁',
    descricao:
      'Extrai processo, data de início da execução e investigados (polo passivo) para preenchimento automático no SIMBA e BCB SAJ.',
    cor: '#ea580c',
    tags: ['simba', 'bcb', 'saj', 'quebra', 'sigilo', 'bancario'],
    executar: (ctx) => exec(ctx),
  });
}
