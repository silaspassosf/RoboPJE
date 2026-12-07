import { obterSenhaSisbBridge } from '@/core/bridge/companion-client';
import { normalizarTexto } from '@/core/http/pje-client';
import { secureStorage, storage } from '@/core/storage/store';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  CHAVE_SISB_ACAO,
  CHAVE_SISB_DADOS_BASICOS,
  abrirAbaCadastrarMinutaSisbajud,
  autoRunMinutaSisbajud,
  calcularProximoDiaUtilProtocolo,
  type ParteMinutaSisbajud,
} from './minuta-auto';
import {
  copiarHtmlSisbajud,
  ehHostSisbajud,
  instalarPonteAbaSisbajud,
  lerTokenSisbajudDoStorageDaPagina,
} from './tab-bridge';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;
declare const GM_openInTab:
  | ((url: string, opts?: { active?: boolean; insert?: boolean; setParent?: boolean }) => void)
  | undefined;
declare const GM_setClipboard:
  | ((data: string, info?: string | { type?: string; mimetype?: string }) => void)
  | undefined;

const CHAVE_SENHA_SISB = 'pjeplus_sisb_senha';
const CHAVE_DETALHAR_MAPA = 'sisb_detalhar_state';
const CHAVE_ORDENS_PROC = 'sisb_ordens_processadas';
const CHAVE_PROTO_ESPERADO = 'sisb_protocolo_esperado';
const CHAVE_ACUMULADOR = 'sisbajud_acumulador';
const TITULO_ORDEM_INFO = 'Dados da Ordem Judicial de Requisição de Informações';
const RE_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
const JUIZ_PREFERIDO = 'OTAVIO AUGUSTO MACHADO DE OLIVEIRA';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function getPageWin(): Window & Record<string, unknown> {
  return (
    typeof unsafeWindow !== 'undefined'
      ? unsafeWindow
      : (globalThis as unknown as Window & Record<string, unknown>)
  ) as Window & Record<string, unknown>;
}

function normCompact(s: unknown): string {
  return normalizarTexto(s).replace(/\s+/g, ' ').trim();
}

function digitos(s: unknown): string {
  return String(s ?? '').replace(/\D/g, '');
}

function visivel(el: Element | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  const htmlEl = el as HTMLElement;
  const st = window.getComputedStyle(htmlEl);
  if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
  const r = htmlEl.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

async function esperarAte<T>(
  fn: () => T | null | undefined | false,
  timeoutMs = 5000,
  intervaloMs = 120,
): Promise<T | null> {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    try {
      const r = fn();
      if (r) return r;
    } catch {
      // Ignora
    }
    await sleep(intervaloMs);
  }
  return null;
}

function formatarBrl(valor: number): string {
  if (!Number.isFinite(valor)) return 'R$ 0,00';
  return valor.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function criarBotaoFlutuante(
  id: string,
  texto: string,
  cor: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = id;
  btn.type = 'button';
  btn.textContent = texto;
  btn.style.cssText =
    `background:${cor};color:#fff;border:none;border-radius:4px;padding:10px 16px;font-weight:700;` +
    'font-size:13px;cursor:pointer;box-shadow:0 3px 8px rgba(0,0,0,0.25);min-width:190px;text-align:left;';
  btn.addEventListener('click', onClick);
  return btn;
}

async function copiarTextoSimples(texto: string): Promise<boolean> {
  try {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(texto, 'text');
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function abrirNovaAbaBackground(url: string): void {
  try {
    if (typeof GM_openInTab === 'function') {
      GM_openInTab(url, { active: false, insert: true, setParent: true });
      return;
    }
  } catch {
    // Fallback
  }
  try {
    window.open(url, '_blank', 'noopener');
  } catch {
    // Ignora
  }
}

// ═══════════════════════════════════════════════════════════════════
// 1. Acumulador e Relatórios (core.js + relatorios.js)
// ═══════════════════════════════════════════════════════════════════

export interface ProtocoloBloqueioHost {
  numero: string;
  valor: number;
  valor_formatado: string;
  erro_bloqueio: string | null;
}

export interface ExecutadoAcumuladoHost {
  nome: string;
  documento: string;
  protocolos: ProtocoloBloqueioHost[];
  total: number;
}

export interface AcumuladorSisbHost {
  executados: Record<string, ExecutadoAcumuladoHost>;
  total_geral: number;
  ordens_com_erro_bloqueio: Array<{ protocolo: string; valor_esperado: number; mensagem: string }>;
}

const acumulador: AcumuladorSisbHost = storage.get<AcumuladorSisbHost>(CHAVE_ACUMULADOR, {
  executados: {},
  total_geral: 0,
  ordens_com_erro_bloqueio: [],
});

export function gerarRelatorioBloqueiosDetalhado(dados: AcumuladorSisbHost = acumulador): string {
  const keys = Object.keys(dados.executados ?? {});
  if (!keys.length) return 'Nenhum bloqueio processado encontrado.';
  const pS = 'style="margin:0;padding:0;text-indent:4.5cm;line-height:1.5;font-size:12pt;text-align:justify;"';
  let html = `<p ${pS}><strong>BLOQUEIOS TRANSFERIDOS - SISBAJUD</strong></p>`;
  for (const exec of Object.values(dados.executados)) {
    const docStr = exec.documento ? ` - ${exec.documento}` : '';
    html += `<p ${pS}><strong>Executado: ${exec.nome}${docStr}</strong></p>`;
    for (const prot of exec.protocolos) {
      if (prot.erro_bloqueio) {
        html += `<p ${pS}>Protocolo ${prot.numero} - <strong><u>ERRO: ${prot.erro_bloqueio}</u></strong></p>`;
      } else {
        html += `<p ${pS}>Protocolo ${prot.numero} - Valor: ${prot.valor_formatado}</p>`;
      }
    }
    html += `<p ${pS}><strong>Total do executado: ${formatarBrl(exec.total)}</strong></p>`;
  }
  html += `<p ${pS}><strong>Total efetivamente transferido à conta judicial do processo: ${formatarBrl(
    dados.total_geral,
  )}</strong></p>`;
  html += `<p ${pS}>Considerando os bloqueios realizados, as quantias localizadas foram <strong>TRANSFERIDAS</strong> à conta judicial do processo, ação que será efetivada em até 48h úteis.</p>`;
  return html;
}

export function gerarRelatorioBloqueiosConciso(dados: AcumuladorSisbHost = acumulador): string {
  const keys = Object.keys(dados.executados ?? {});
  if (!keys.length) return '';
  const pS = 'style="margin:0;padding:0;text-indent:4.5cm;line-height:1.5;font-size:12pt;text-align:justify;"';
  let html = `<p ${pS}><strong>Relatório de bloqueios discriminado por executado:</strong></p>`;
  for (const exec of Object.values(dados.executados)) {
    const docStr = exec.documento ? ` (${exec.documento})` : '';
    html += `<p ${pS}>- ${exec.nome}${docStr}:</p>`;
    const protStr = exec.protocolos
      .map((p) => (p.erro_bloqueio ? `<strong><u>${p.numero} (${p.erro_bloqueio})</u></strong>` : p.numero))
      .join(', ');
    html += `<p ${pS}>Ordens com bloqueios transferidos desta parte: [${protStr || 'N/A'}] - Total transferido do executado: ${formatarBrl(
      exec.total,
    )}</p>`;
  }
  return html;
}

function resetarAcumulador(): void {
  acumulador.executados = {};
  acumulador.total_geral = 0;
  acumulador.ordens_com_erro_bloqueio = [];
  storage.set(CHAVE_ACUMULADOR, acumulador);
}

// ═══════════════════════════════════════════════════════════════════
// 2. Detalhes da Ordem + Consolidação 1ª/2ª Ordem + Botão Ordem 2
// ═══════════════════════════════════════════════════════════════════

function getValueByLabel(labelText: string): string | null {
  const cleanTarget = labelText.replace(/[:\s]+/g, ' ').trim().toLowerCase();
  const labels = Array.from(document.querySelectorAll('.sisbajud-label'));
  const targetLabel = labels.find((l) =>
    (l.textContent ?? '').replace(/[:\s]+/g, ' ').trim().toLowerCase().includes(cleanTarget),
  );
  if (targetLabel) {
    const parentDiv = targetLabel.closest('.col-md-3') ?? targetLabel.parentElement;
    const valEl =
      parentDiv?.querySelector('.sisbajud-label-valor') ??
      targetLabel.parentElement?.querySelector('.sisbajud-label-valor') ??
      targetLabel.nextElementSibling;
    if (valEl) return (valEl.textContent ?? '').trim();
  }
  return null;
}

function extrairNumeroProcessoDetalhes(): string | null {
  const porLabel =
    getValueByLabel('Número do Processo') ??
    getValueByLabel('Nº do Processo') ??
    getValueByLabel('Processo');
  if (porLabel) {
    const m = porLabel.match(RE_CNJ);
    if (m?.[0]) return m[0];
    if (digitos(porLabel).length === 20) return porLabel.trim();
  }
  const mBody = (document.body?.innerText ?? '').match(RE_CNJ);
  return mBody?.[0] ?? (porLabel ? porLabel.trim() : null);
}

function extrairNumeroProtocoloDetalhes(): string | null {
  const porLabel =
    getValueByLabel('Número do Protocolo') ??
    getValueByLabel('Protocolo') ??
    getValueByLabel('Número da Ordem');
  if (porLabel) {
    const m = porLabel.match(/\d{8,25}/);
    if (m?.[0]) return m[0];
  }
  const elProto = document.querySelector(
    '.col-protocolo, [data-label*="protocolo"], [data-label*="Protocolo"]',
  );
  const mProto = (elProto?.textContent ?? '').match(/\d{8,25}/);
  return mProto?.[0] ?? null;
}

function extrairNomesExecutadosDetalhes(): { textos: string[]; partes: ParteMinutaSisbajud[] } {
  const textos: string[] = [];
  const partes: ParteMinutaSisbajud[] = [];
  document.querySelectorAll('tr.element-row').forEach((row) => {
    const nomeEl = row.querySelector('.col-reu-dados-nome-pessoa');
    const docEl = row.querySelector('.col-reu-dados a');
    if (nomeEl && docEl) {
      const nome = (nomeEl.textContent ?? '').trim();
      const doc = (docEl.textContent ?? '').trim();
      textos.push(`${nome} - [${doc}]`);
      partes.push({ nome, cpfcnpj: digitos(doc) });
    }
  });
  return { textos, partes };
}

function montarHtmlTeimosinhaProtocolada(
  numeroProcesso: string,
  protocolosStr: string,
  repeticao: string,
  limite: string,
  valorBloqueio: string,
  executados: string[],
): string {
  const pStyle =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;' +
    'text-align:justify !important;text-indent:4.5cm;"';
  let res = `<p ${pStyle}><strong>Dados da Teimosinha protocolada:</strong></p>`;
  res += `<p ${pStyle}>Número do processo: <strong>${numeroProcesso || 'Não encontrado'}</strong></p>`;
  res += `<p ${pStyle}>Número do protocolo: <strong>${protocolosStr || 'Não encontrado'}</strong></p>`;
  res += `<p ${pStyle}>Repetição programada? <strong>${repeticao || 'Não encontrado'}</strong></p>`;
  res += `<p ${pStyle}>Limite da repetição: <strong>${limite || 'Não encontrado'}</strong></p>`;
  res += `<p ${pStyle}>Valor do bloqueio: <strong>${valorBloqueio ? valorBloqueio.split('\n')[0] : 'Não encontrado'}</strong></p>`;
  res += `<p ${pStyle}><strong>Partes alvo do bloqueio:</strong></p>`;
  if (executados.length) {
    for (const ex of executados) res += `<p ${pStyle}><strong>${ex}</strong></p>`;
  } else {
    res += `<p ${pStyle}><strong>Nenhum executado encontrado</strong></p>`;
  }
  res += `<p ${pStyle}>Notas:</p>`;
  res += `<p ${pStyle}>-Por padrão é consultado CNPJ raiz.</p>`;
  res += `<p ${pStyle}>-Eventuais partes faltantes se referem a CPF ou CNPJ sem relacionamento bancário.</p>`;
  return res;
}

interface EstadoDetalharItem {
  processo: string;
  processoNorm: string;
  protocolo1: string;
  primeiroTextoHtml: string;
  repeticaoProgramada: string;
  limiteRepeticao: string;
  valorBloqueio: string;
  executados: string[];
  timestamp: number;
}

function obterMapaDetalhar(): Record<string, EstadoDetalharItem> {
  const raw = storage.get<Record<string, EstadoDetalharItem>>(CHAVE_DETALHAR_MAPA, {});
  const agora = Date.now();
  const limpo: Record<string, EstadoDetalharItem> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && (!v.timestamp || agora - v.timestamp < 24 * 60 * 60 * 1000)) {
      limpo[k] = v;
    }
  }
  return limpo;
}

function marcarOrdemProcessada(procNorm: string, proto: string): void {
  const mapa = storage.get<Record<string, number>>(CHAVE_ORDENS_PROC, {});
  mapa[`${procNorm}_${proto}`] = Date.now();
  storage.set(CHAVE_ORDENS_PROC, mapa);
}

function ordemJaProcessada(procNorm: string, proto: string): boolean {
  const mapa = storage.get<Record<string, number>>(CHAVE_ORDENS_PROC, {});
  return Boolean(mapa[`${procNorm}_${proto}`]);
}

let ultimoProtoVisto = '';
let tsDetalharPronto = 0;
let ultimoProtoProcessado = '';

function extrairOrdemDetalharAuto(): void {
  const numeroProcesso = extrairNumeroProcessoDetalhes();
  const numeroProtocolo = extrairNumeroProtocoloDetalhes();
  if (!numeroProcesso || !numeroProtocolo) return;

  const procNorm = digitos(numeroProcesso);
  if (ordemJaProcessada(procNorm, numeroProtocolo)) return;

  const protoEsperado = storage.get<string | null>(CHAVE_PROTO_ESPERADO, null);
  if (protoEsperado && protoEsperado !== numeroProtocolo) return;
  if (ultimoProtoProcessado === numeroProtocolo) return;

  if (ultimoProtoVisto !== numeroProtocolo) {
    tsDetalharPronto = Date.now();
    ultimoProtoVisto = numeroProtocolo;
    return;
  }
  if (Date.now() - tsDetalharPronto < 1000) return;

  const mapa = obterMapaDetalhar();
  const st = mapa[procNorm];
  const repeticao = getValueByLabel('Repetição programada?') ?? getValueByLabel('Repetição programada') ?? '';
  const limite = getValueByLabel('Data limite da repetição') ?? '';
  const valorBloqueio =
    document.querySelector('td[data-label*="valorBloquear"], td.cdk-column-valorBloquear')?.textContent?.trim() ??
    '';
  const { textos: executados } = extrairNomesExecutadosDetalhes();

  if (st && st.protocolo1 && st.protocolo1 !== numeroProtocolo) {
    const protocolosStr = `${st.protocolo1}, ${numeroProtocolo}`;
    let htmlFinal = st.primeiroTextoHtml || '';
    if (/(?:Número do(?:s)? protocolo(?:s)?:\s*<strong>)(.*?)(<\/strong>)/i.test(htmlFinal)) {
      htmlFinal = htmlFinal.replace(
        /(Número do(?:s)? protocolo(?:s)?:\s*<strong>)(.*?)(<\/strong>)/i,
        `Número dos protocolos: <strong>${protocolosStr}</strong>`,
      );
    } else {
      htmlFinal = montarHtmlTeimosinhaProtocolada(
        st.processo || numeroProcesso,
        protocolosStr,
        repeticao || st.repeticaoProgramada,
        limite || st.limiteRepeticao,
        valorBloqueio || st.valorBloqueio,
        executados.length ? executados : st.executados,
      );
    }
    void copiarHtmlSisbajud(htmlFinal).then((ok) => {
      if (ok) {
        mostrarToast(`2 ordens consolidadas e copiadas! Protocolos: ${protocolosStr}`, {
          tipo: 'sucesso',
        });
        ultimoProtoProcessado = numeroProtocolo;
        marcarOrdemProcessada(procNorm, st.protocolo1);
        marcarOrdemProcessada(procNorm, numeroProtocolo);
        storage.remove(CHAVE_PROTO_ESPERADO);
        delete mapa[procNorm];
        storage.set(CHAVE_DETALHAR_MAPA, mapa);
      }
    });
  } else if (!st) {
    const htmlBase = montarHtmlTeimosinhaProtocolada(
      numeroProcesso,
      numeroProtocolo,
      repeticao,
      limite,
      valorBloqueio,
      executados,
    );
    mapa[procNorm] = {
      processo: numeroProcesso,
      processoNorm: procNorm,
      protocolo1: numeroProtocolo,
      primeiroTextoHtml: htmlBase,
      repeticaoProgramada: repeticao,
      limiteRepeticao: limite,
      valorBloqueio,
      executados,
      timestamp: Date.now(),
    };
    storage.set(CHAVE_DETALHAR_MAPA, mapa);
    ultimoProtoProcessado = numeroProtocolo;
    marcarOrdemProcessada(procNorm, numeroProtocolo);
    storage.remove(CHAVE_PROTO_ESPERADO);
    mostrarToast(`1ª ordem guardada (${numeroProtocolo}). Aguardando 2ª ordem...`, {
      tipo: 'aviso',
    });
  }
}

function injetarBotaoOrdem2(): void {
  if (!window.location.href.includes('/detalhe')) return;
  if (document.getElementById('btn-sisb-ordem2')) return;

  let container = document.getElementById('pjetools-sisb-ordem2-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'pjetools-sisb-ordem2-container';
    container.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:999999;display:flex;flex-direction:column;gap:8px;';
    document.body.appendChild(container);
  }

  const btnOrdem2 = criarBotaoFlutuante('btn-sisb-ordem2', 'Ordem 2 (+1)', '#8e44ad', () => {
    const numeroProcesso = extrairNumeroProcessoDetalhes() ?? '';
    const numeroProtocolo = extrairNumeroProtocoloDetalhes() ?? '';
    const repeticao = getValueByLabel('Repetição programada?') ?? '';
    const limite = getValueByLabel('Data limite da repetição:') ?? '';
    const valorBloqueio =
      document.querySelector('td[data-label="valorBloquear:"], td[data-label*="valorBloquear"]')?.textContent?.trim() ??
      '';
    const { textos: executados, partes: partesPassivasObj } = extrairNomesExecutadosDetalhes();
    const htmlBase = montarHtmlTeimosinhaProtocolada(
      numeroProcesso,
      numeroProtocolo,
      repeticao,
      limite,
      valorBloqueio,
      executados,
    );

    const procNorm = digitos(numeroProcesso);
    if (procNorm) {
      const mapa = obterMapaDetalhar();
      mapa[procNorm] = {
        processo: numeroProcesso,
        processoNorm: procNorm,
        protocolo1: numeroProtocolo,
        primeiroTextoHtml: htmlBase,
        repeticaoProgramada: repeticao,
        limiteRepeticao: limite,
        valorBloqueio,
        executados,
        timestamp: Date.now(),
      };
      storage.set(CHAVE_DETALHAR_MAPA, mapa);
    }
    ultimoProtoProcessado = numeroProtocolo;
    mostrarToast(`1ª ordem guardada (${numeroProtocolo}). Abrindo 2ª ordem...`, { tipo: 'aviso' });

    const diasRepeticao = repeticao.includes('60') ? 60 : 30;
    let vlrNum = 0;
    if (valorBloqueio) {
      const vb = (valorBloqueio.split('\n')[0] ?? '')
        .replace('R$', '')
        .trim()
        .replace(/\./g, '')
        .replace(',', '.');
      vlrNum = parseFloat(vb) || 0;
    }

    storage.set(CHAVE_SISB_DADOS_BASICOS, {
      numero: numeroProcesso.replace(/[^0-9.-]/g, ''),
      processo: numeroProcesso.replace(/[^0-9.-]/g, ''),
      partesPassivas: partesPassivasObj,
      partesAtivas: [],
      valorExecucao: vlrNum,
      juiz: 'Otavio Augusto',
      vara: '30006',
      diasTeimosinha: diasRepeticao,
      dataProtocolo: calcularProximoDiaUtilProtocolo(),
    });
    storage.set(CHAVE_SISB_ACAO, 'ordem2');
    abrirAbaCadastrarMinutaSisbajud();
  });

  container.appendChild(btnOrdem2);
}

// ═══════════════════════════════════════════════════════════════════
// 3. Desbloquear automático (/ordem-judicial/*/desdobrar) com companion-client
// ═══════════════════════════════════════════════════════════════════

let desbloqueando = false;

async function obterSenhaDesbloqueio(): Promise<string> {
  try {
    const res = await obterSenhaSisbBridge();
    if (res.ok && res.senha) return res.senha;
  } catch {
    // Fallback
  }
  const salva = secureStorage.get<string>(CHAVE_SENHA_SISB, '');
  if (salva) return salva;
  const digitada = window.prompt(
    'Informe a senha do SISBAJUD para protocolar (ficará salva apenas localmente no Tampermonkey):',
  );
  if (!digitada) return '';
  secureStorage.set(CHAVE_SENHA_SISB, digitada);
  return digitada;
}

function ehTelaRequisicaoInfo(): boolean {
  const alvo = normCompact(TITULO_ORDEM_INFO);
  for (const el of Array.from(document.querySelectorAll('mat-card-title'))) {
    if (normCompact(el.textContent).includes(alvo)) return true;
  }
  return false;
}

function injetarBotaoDesbloquear(): void {
  const ID_BTN = 'pjetools-sisb-desbloquear-btn';
  const existente = document.getElementById(ID_BTN);
  const naRota = /^\/ordem-judicial\/[^/]+\/desdobrar\/?$/.test(window.location.pathname || '');
  const temControles = Boolean(
    document.querySelector('mat-select') || document.querySelector('mat-expansion-panel-header'),
  );

  if (!naRota || ehTelaRequisicaoInfo() || !temControles) {
    existente?.remove();
    return;
  }
  if (existente) return;

  const btn = document.createElement('button');
  btn.id = ID_BTN;
  btn.type = 'button';
  btn.textContent = 'Desbloquear';
  btn.title = 'Muda todos os dropdowns Transferir para Desbloquear, salva e protocola';
  btn.style.cssText =
    'position:fixed;bottom:20px;left:24px;z-index:999999;padding:12px 22px;border:none;border-radius:8px;' +
    'background:#c62828;color:#fff;font:bold 15px Arial,sans-serif;cursor:pointer;box-shadow:0 4px 15px rgba(0,0,0,0.3);';

  btn.addEventListener('click', async () => {
    if (desbloqueando) return;
    desbloqueando = true;
    btn.disabled = true;
    btn.style.opacity = '0.75';
    try {
      let alterados = 0;
      const visitados = new Set<Element>();
      for (let passo = 0; passo < 40; passo++) {
        const pendentes = Array.from(document.querySelectorAll('mat-select')).filter((sel) => {
          if (visitados.has(sel) || !visivel(sel)) return false;
          if (sel.getAttribute('aria-disabled') === 'true' || sel.classList.contains('mat-select-disabled')) {
            return false;
          }
          return normCompact(sel.textContent).includes('transferir');
        });
        const sel = pendentes[0] as HTMLElement | undefined;
        if (!sel) break;
        visitados.add(sel);
        btn.textContent = `Desbloqueando (${alterados + 1})...`;
        sel.scrollIntoView({ block: 'center' });
        await sleep(100);
        sel.click();

        const opcoes = await esperarAte(() => {
          const lista = Array.from(document.querySelectorAll('mat-option[role="option"]')).filter(visivel);
          return lista.length ? lista : null;
        }, 2500, 80);

        if (!opcoes) {
          document.querySelector<HTMLElement>('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing')?.click();
          await sleep(180);
          continue;
        }
        const alvo =
          opcoes.find((o) => normCompact(o.textContent) === 'desbloquear valor') ??
          opcoes.find((o) => normCompact(o.textContent).includes('desbloquear'));
        if (alvo) {
          alvo.click();
          alterados += 1;
          await esperarAte(() => !document.querySelector('mat-option[role="option"]'), 1500, 80);
          await sleep(180);
        } else {
          document.querySelector<HTMLElement>('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing')?.click();
          await sleep(180);
        }
      }

      // Salvar
      btn.textContent = 'Salvando...';
      const btnSalvar =
        Array.from(document.querySelectorAll<HTMLButtonElement>('button.mat-fab, button')).find((b) => {
          if (!visivel(b) || b.disabled) return false;
          const t = `${normCompact(b.textContent)} ${normCompact(b.title)} ${normCompact(b.getAttribute('aria-label'))}`;
          return t.includes('salvar');
        }) ?? null;

      if (!btnSalvar) {
        mostrarToast('Dropdowns alterados, mas botão Salvar não encontrado.', { tipo: 'aviso' });
        return;
      }
      btnSalvar.scrollIntoView({ block: 'center' });
      btnSalvar.click();

      btn.textContent = 'Aguardando Protocolar...';
      const btnProto = await esperarAte(() => {
        const snackOk = document.querySelector<HTMLElement>('button.snack-messenger-close-button');
        if (snackOk && visivel(snackOk)) snackOk.click();
        return (
          Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) => {
            if (!visivel(b) || b.disabled || b.id === ID_BTN) return false;
            const t = `${normCompact(b.textContent)} ${normCompact(b.title)} ${normCompact(b.getAttribute('aria-label'))}`;
            return t.includes('protocolar');
          }) ?? null
        );
      }, 8000, 150);

      if (!btnProto) {
        mostrarToast('Salvo! Botão Protocolar não apareceu na tela.', { tipo: 'aviso' });
        return;
      }
      btn.textContent = 'Protocolando...';
      btnProto.scrollIntoView({ block: 'center' });
      await sleep(150);
      btnProto.click();

      const campoSenha = await esperarAte(() => {
        const modal = document.querySelector('mat-dialog-container');
        if (!modal || !visivel(modal)) return null;
        return (
          modal.querySelector<HTMLInputElement>('input[type="password"]') ??
          modal.querySelector<HTMLInputElement>('input.mat-input-element[formcontrolname="senha"]') ??
          modal.querySelector<HTMLInputElement>('input.mat-input-element')
        );
      }, 6000, 120);

      if (!campoSenha) {
        mostrarToast('Modal de senha para protocolar não abriu.', { tipo: 'aviso' });
        return;
      }

      const senha = await obterSenhaDesbloqueio();
      if (!senha) {
        mostrarToast('Senha não informada — digite manualmente e confirme.', { tipo: 'aviso' });
        return;
      }

      const pageWin = getPageWin();
      const inpCtor =
        (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ??
        window.HTMLInputElement;
      const proto = inpCtor.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      campoSenha.focus();
      if (setter) setter.call(campoSenha, senha);
      else campoSenha.value = senha;
      campoSenha.dispatchEvent(new Event('input', { bubbles: true }));
      campoSenha.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(250);

      const btnConf = await esperarAte(() => {
        const modal = document.querySelector('mat-dialog-container');
        if (!modal) return null;
        return (
          Array.from(modal.querySelectorAll<HTMLButtonElement>('button')).find(
            (b) => visivel(b) && !b.disabled && normCompact(b.textContent).includes('confirmar'),
          ) ?? null
        );
      }, 3000, 100);

      if (btnConf) {
        btn.textContent = 'Confirmando...';
        btnConf.click();
        mostrarToast(`Desbloqueio salvo e protocolado (${alterados} alterado(s))!`, { tipo: 'sucesso' });
        btn.textContent = 'Protocolado!';
        setTimeout(() => {
          btn.textContent = 'Desbloquear';
          btn.disabled = false;
          btn.style.opacity = '1';
          desbloqueando = false;
        }, 2500);
        return;
      }
    } catch (err) {
      mostrarToast(`Erro ao desbloquear: ${err instanceof Error ? err.message : String(err)}`, {
        tipo: 'erro',
      });
    }
    btn.textContent = 'Desbloquear';
    btn.disabled = false;
    btn.style.opacity = '1';
    desbloqueando = false;
  });

  document.body.appendChild(btn);
}

// ═══════════════════════════════════════════════════════════════════
// 4. Extração de Dados de Requisição de Informações (extrair.js + dados.js)
// ═══════════════════════════════════════════════════════════════════

function similaridadeLevenshtein(aRaw: string, bRaw: string): number {
  const a = normCompact(aRaw).toUpperCase();
  const b = normCompact(bRaw).toUpperCase();
  if (a === b) return 1;
  const sinonimos: Record<string, string> = {
    JARDIM: 'JD',
    PARQUE: 'PQ',
    VILA: 'VL',
    AVENIDA: 'AV',
    RUA: 'R',
  };
  for (const [k, v] of Object.entries(sinonimos)) {
    if ((a === k && b === v) || (a === v && b === k)) return 0.95;
  }
  const la = a.length;
  const lb = b.length;
  if (!la && !lb) return 1;
  const dp: number[][] = Array.from({ length: la + 1 }, () => new Array<number>(lb + 1).fill(0));
  for (let i = 0; i <= la; i++) dp[i]![0] = i;
  for (let j = 0; j <= lb; j++) dp[0]![j] = j;
  for (let i = 1; i <= la; i++) {
    for (let j = 1; j <= lb; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + custo);
    }
  }
  const maior = Math.max(la, lb);
  return (maior - dp[la]![lb]!) / maior;
}

function criarChaveEndereco(raw: string): string {
  const b = normCompact(raw).toUpperCase();
  const mCep = b.match(/\b(\d{5})-?(\d{3})\b/) ?? b.match(/\b(\d{8})\b/);
  const cep = mCep ? (mCep[2] ? `${mCep[1]}${mCep[2]}` : mCep[1] ?? '') : '';
  const nums = b.replace(/\b\d{5}-?\d{3}\b|\b\d{8}\b/g, '').match(/\b(\d{1,5})\b/g) ?? [];
  const num = nums.find((n) => n !== '0' && n !== '00000') ?? '';
  const base = b
    .replace(/,/g, ' ')
    .replace(/ - /g, ' ')
    .replace(/\b\d{5}-?\d{3}\b|\b\d{8}\b|\b\d{7}\b|\b\d{1,5}\b/g, '')
    .replace(/\b(DA|DE|DO|DAS|DOS|EM|COM|PARA|CEP|BRASIL)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${cep ? `${cep}|` : ''}${base}${num ? `|${num}` : ''}`;
}

export function montarHtmlDadosRequisicaoInfo(): string {
  const protocolo = getValueByLabel('Número do Protocolo') ?? '';
  const processo = getValueByLabel('Número do Processo') ?? '';
  const varaJuizo = getValueByLabel('Vara/Juízo') ?? '';

  const estiloCorpo =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;' +
    'text-align:justify !important;text-indent:4.5cm;font-family:Arial,sans-serif;"';
  const estiloRecuo =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:4.5cm !important;' +
    'text-align:justify !important;font-family:Arial,sans-serif;"';

  const saida: string[] = [
    `<p ${estiloCorpo}>Certifico que, em consulta ao SISBAJUD, foram obtidos os seguintes dados:</p>`,
  ];
  if (processo) saida.push(`<p ${estiloCorpo}>Número do processo: <strong>${processo}</strong></p>`);
  if (protocolo) saida.push(`<p ${estiloCorpo}>Protocolo: <strong>${protocolo}</strong></p>`);
  if (varaJuizo) saida.push(`<p ${estiloCorpo}>Juízo: <strong>${varaJuizo}</strong></p>`);
  saida.push(`<p ${estiloCorpo}>&nbsp;</p>`);

  const paineis = Array.from(document.querySelectorAll('mat-expansion-panel')).filter((p) =>
    Boolean(p.querySelector('div.col-pessoa-pesquisada')),
  );
  if (!paineis.length) {
    saida.push(`<p ${estiloCorpo}>Nenhum pesquisado encontrado na tela.</p>`);
  }

  let contador = 1;
  for (const painel of paineis) {
    const elNome = painel.querySelector('span.col-pessoa-pesquisada-dados-nome-pessoa');
    if (!elNome) continue;
    const nome = (elNome.textContent ?? '').trim();
    const dadosTxt = painel.querySelector('.col-pessoa-pesquisada-dados')?.textContent ?? '';
    const mDoc = dadosTxt.match(/\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
    const documento = mDoc?.[0] ?? '';

    const contas: string[] = [];
    const enderecosRaw: string[] = [];
    const emailsRaw: string[] = [];

    painel.querySelectorAll('mat-expansion-panel').forEach((sub) => {
      const elInst = sub.querySelector(
        'div.div-title-instituicao span.col-pessoa-pesquisada-dados-nome-pessoa',
      );
      if (!elInst) return;
      const inst = (elInst.textContent ?? '').trim();

      sub.querySelectorAll('td.cdk-column-agenciasContas span').forEach((sp) => {
        const v = (sp.textContent ?? '').trim();
        if (v && v !== '-') contas.push(`${inst} - ${v.replace(/Ag\b/g, 'Agência')}`);
      });

      sub.querySelectorAll('tr.mat-row td.cdk-column-enderecos p').forEach((p) => {
        const t = (p.textContent ?? '').trim();
        if (!t || t === '-' || t.replace(/[\d\s\-,.]/g, '').length < 3) return;
        if (t.includes('@') || /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(t)) {
          emailsRaw.push(t);
        } else {
          enderecosRaw.push(t);
        }
      });
    });

    const vistosEmail = new Set<string>();
    const listaEmails: string[] = [];
    for (const em of emailsRaw) {
      const chave = normCompact(em);
      if (!vistosEmail.has(chave)) {
        vistosEmail.add(chave);
        listaEmails.push(em);
      }
    }

    const chavesEnd: Array<{ chave: string; semCep: string }> = [];
    const listaEnderecos: string[] = [];
    for (const end of enderecosRaw) {
      const chave = criarChaveEndereco(end);
      const semCep = chave.replace(/^\d{8}\|/, '');
      if (chavesEnd.some((c) => c.chave === chave)) continue;
      const dup = chavesEnd.some(
        (c) =>
          (semCep && c.semCep && semCep === c.semCep) ||
          (semCep.length > 8 && c.semCep.length > 8 && similaridadeLevenshtein(semCep, c.semCep) >= 0.82),
      );
      if (!dup) {
        chavesEnd.push({ chave, semCep });
        listaEnderecos.push(end);
      }
    }

    saida.push(
      `<p ${estiloCorpo}><strong>${contador++} - ${nome}${documento ? ` - ${documento}` : ''}</strong></p>`,
    );
    for (const c of contas) saida.push(`<p ${estiloCorpo}>${c}</p>`);
    if (listaEnderecos.length) {
      saida.push(`<p ${estiloCorpo}><strong>Endereços encontrados:</strong></p>`);
      for (const e of listaEnderecos) saida.push(`<p ${estiloRecuo}>${e}</p>`);
    }
    if (listaEmails.length) {
      saida.push(`<p ${estiloCorpo}><strong>E-mails encontrados:</strong></p>`);
      for (const em of listaEmails) saida.push(`<p ${estiloRecuo}>${em}</p>`);
    }
    if (!contas.length && !listaEnderecos.length && !listaEmails.length) {
      saida.push(`<p ${estiloCorpo}>Nenhum dado retornado para este pesquisado.</p>`);
    }
    saida.push(`<p ${estiloCorpo}>&nbsp;</p>`);
  }

  while (saida.length > 0 && saida[saida.length - 1]?.includes('&nbsp;')) saida.pop();
  return saida.join('\n');
}

function injetarBotaoExtrairDadosInfo(): void {
  const ID_BTN = 'pjetools-sisb-extrair-btn';
  const ID_PAINEL = 'pjetools-sisb-extrair-painel';
  const naRota = /^\/ordem-judicial\/[^/]+\/desdobrar\/?$/.test(window.location.pathname || '');

  if (!naRota || !ehTelaRequisicaoInfo()) {
    document.getElementById(ID_BTN)?.remove();
    document.getElementById(ID_PAINEL)?.remove();
    return;
  }
  if (document.getElementById(ID_BTN) || document.getElementById(ID_PAINEL)) return;

  const btn = document.createElement('button');
  btn.id = ID_BTN;
  btn.type = 'button';
  btn.textContent = 'Extrair dados';
  btn.style.cssText =
    'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:999999;' +
    'padding:12px 22px;border:none;border-radius:8px;background:#1976d2;color:#fff;' +
    'font:bold 15px Arial,sans-serif;cursor:pointer;box-shadow:0 4px 15px rgba(0,0,0,0.3);';

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    btn.textContent = 'Extraindo...';
    const html = montarHtmlDadosRequisicaoInfo();
    const textoPuro = html.replace(/<[^>]*>?/gm, '').replace(/&nbsp;/g, ' ');
    const copiou = await copiarHtmlSisbajud(html, textoPuro);
    btn.remove();

    const painel = document.createElement('div');
    painel.id = ID_PAINEL;
    painel.style.cssText =
      'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);width:min(760px,92vw);max-height:60vh;' +
      'display:flex;flex-direction:column;background:#fff;border:1px solid #bbb;border-radius:10px;z-index:999999;' +
      'box-shadow:0 6px 24px rgba(0,0,0,0.35);font-family:Arial,sans-serif;overflow:hidden;';

    const barra = document.createElement('div');
    barra.style.cssText =
      `display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;` +
      `font:bold 13px Arial,sans-serif;color:#fff;background:${copiou ? '#2e7d32' : '#c62828'};`;
    barra.textContent = copiou
      ? '✅ Dados extraídos — copiados para a área de transferência'
      : '⚠️ Dados extraídos — falha ao copiar (selecione o texto abaixo)';

    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.textContent = '✕';
    btnX.style.cssText =
      'background:transparent;border:none;color:#fff;font:bold 15px Arial;cursor:pointer;padding:2px 4px;';
    btnX.onclick = () => painel.remove();
    barra.appendChild(btnX);

    const corpo = document.createElement('div');
    corpo.style.cssText =
      'padding:12px 14px;overflow:auto;white-space:pre-wrap;font:12px/1.5 Arial,sans-serif;color:#222;';
    corpo.textContent = textoPuro;

    painel.append(barra, corpo);
    document.body.appendChild(painel);
  });

  document.body.appendChild(btn);
}

// ═══════════════════════════════════════════════════════════════════
// 5. Listagem de Minutas (/minuta) — Abrir Minutas + Copiar Protocolos
// ═══════════════════════════════════════════════════════════════════

interface MinutaApiItem {
  idMinuta?: string | number;
  codigo?: string | number;
  id?: string | number;
  numeroProcesso?: string;
  dataMinuta?: string;
}

let ultimosItensMinuta: MinutaApiItem[] = [];
let ultimaUrlMinutaApi = '';
const idsMinutasAbertas = new Set<string>();
const procsMinutasAbertos = new Set<string>();
let abrirMinutasExecutando = false;

function instalarInterceptadorMinutas(): void {
  const win = getPageWin();
  if (win.__robopjeMinutaHooked) return;
  win.__robopjeMinutaHooked = true;

  const registrar = (url: string, texto: string) => {
    if (!url.includes('/v2/ordem/minuta')) return;
    try {
      const json = JSON.parse(texto) as MinutaApiItem[] | { content?: MinutaApiItem[] };
      const lista = Array.isArray(json) ? json : Array.isArray(json?.content) ? json.content : null;
      if (lista) {
        ultimosItensMinuta = lista;
        ultimaUrlMinutaApi = url;
      }
    } catch {
      // Ignora não-JSON
    }
  };

  try {
    const XHR = win.XMLHttpRequest as typeof XMLHttpRequest | undefined;
    if (XHR?.prototype) {
      const origOpen = XHR.prototype.open;
      const origSend = XHR.prototype.send;
      XHR.prototype.open = function (
        this: XMLHttpRequest & { __pjeUrl?: string },
        method: string,
        url: string | URL,
      ) {
        this.__pjeUrl = String(url);
        return origOpen.apply(this, arguments as unknown as Parameters<typeof origOpen>);
      };
      XHR.prototype.send = function (this: XMLHttpRequest & { __pjeUrl?: string }) {
        if (this.__pjeUrl?.includes('/v2/ordem/minuta')) {
          this.addEventListener('load', () => {
            if (this.status === 200) registrar(this.__pjeUrl ?? '', this.responseText || '');
          });
        }
        return origSend.apply(this, arguments as unknown as Parameters<typeof origSend>);
      };
    }
  } catch {
    // Ignora
  }
}

async function buscarMinutasFallbackApi(): Promise<MinutaApiItem[]> {
  const token = lerTokenSisbajudDoStorageDaPagina();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  if (ultimaUrlMinutaApi) {
    const u = /^https?:/.test(ultimaUrlMinutaApi)
      ? ultimaUrlMinutaApi
      : `${location.origin}${ultimaUrlMinutaApi}`;
    const r = await fetch(u, { headers, credentials: 'include' });
    if (r.ok) {
      const j = (await r.json()) as MinutaApiItem[] | { content?: MinutaApiItem[] };
      const l = Array.isArray(j) ? j : j?.content ?? [];
      if (l.length) {
        ultimosItensMinuta = l;
        return l;
      }
    }
  }
  return ultimosItensMinuta;
}

function injetarBotoesListagemMinutas(): void {
  const path = window.location.pathname || '';
  const naRotaMinuta = path === '/minuta' || path === '/minuta/';
  const btnAbrirId = 'pjetools-sisb-abrir-minutas-btn';
  const btnProtoId = 'pjetools-sisb-protocolos';

  if (!naRotaMinuta) {
    document.getElementById(btnAbrirId)?.remove();
    document.getElementById(btnProtoId)?.remove();
    return;
  }

  instalarInterceptadorMinutas();

  // Botão "Abrir minutas"
  if (!document.getElementById(btnAbrirId)) {
    const btnAbrir = document.createElement('button');
    btnAbrir.id = btnAbrirId;
    btnAbrir.type = 'button';
    btnAbrir.textContent = 'Abrir minutas';
    btnAbrir.style.cssText =
      'position:fixed;top:14px;right:20px;z-index:999999;padding:10px 18px;border:none;border-radius:8px;' +
      'background:#2e7d32;color:#fff;font:bold 14px Arial,sans-serif;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,0.3);';

    btnAbrir.addEventListener('click', async () => {
      if (abrirMinutasExecutando) return;
      abrirMinutasExecutando = true;
      btnAbrir.disabled = true;
      try {
        const rows = Array.from(document.querySelectorAll<HTMLTableRowElement>('table.mat-table tbody tr.mat-row'));
        if (!rows.length) {
          mostrarToast('Tabela vazia — clique em "Consultar" primeiro.', { tipo: 'aviso' });
          return;
        }
        if (!ultimosItensMinuta.length) await buscarMinutasFallbackApi();
        if (!ultimosItensMinuta.length) {
          mostrarToast('Clique em "Consultar" para capturar os IDs das minutas.', { tipo: 'aviso' });
          return;
        }

        const usadas = new Set<number>();
        const mapeadas = rows.map((tr, idx) => {
          const procTxt = tr.querySelector('td.cdk-column-numeroProcesso')?.textContent ?? '';
          const proc = procTxt.match(RE_CNJ)?.[0] ?? procTxt.trim();
          const procDig = digitos(proc);
          let item: MinutaApiItem | null = null;
          if (ultimosItensMinuta[idx] && !usadas.has(idx) && digitos(ultimosItensMinuta[idx]?.numeroProcesso) === procDig) {
            item = ultimosItensMinuta[idx]!;
            usadas.add(idx);
          } else {
            for (let i = 0; i < ultimosItensMinuta.length; i++) {
              if (!usadas.has(i) && digitos(ultimosItensMinuta[i]?.numeroProcesso) === procDig) {
                item = ultimosItensMinuta[i]!;
                usadas.add(i);
                break;
              }
            }
          }
          const idMinuta = item ? String(item.idMinuta ?? item.codigo ?? item.id ?? '') : '';
          return { tr, proc, procDig, idMinuta };
        });

        const primeiro = mapeadas.find(
          (m) => m.procDig && m.idMinuta && !procsMinutasAbertos.has(m.procDig) && !idsMinutasAbertas.has(m.idMinuta),
        );
        if (!primeiro) {
          mostrarToast('Todos os processos desta página já foram abertos!', { tipo: 'aviso' });
          return;
        }
        const grupo = mapeadas
          .filter((m) => m.procDig === primeiro.procDig && m.idMinuta && !idsMinutasAbertas.has(m.idMinuta))
          .slice(0, 2);

        const ordemAbertura = grupo.slice().reverse();
        for (const item of ordemAbertura) {
          abrirNovaAbaBackground(`${location.origin}/minuta/${encodeURIComponent(item.idMinuta)}/alterar`);
          idsMinutasAbertas.add(item.idMinuta);
          item.tr.style.backgroundColor = '#c8e6c9';
          item.tr.style.borderLeft = '5px solid #1b5e20';
          await sleep(200);
        }
        procsMinutasAbertos.add(primeiro.procDig);
        mostrarToast(`Abertas ${ordemAbertura.length} minuta(s): ${primeiro.proc}`, { tipo: 'sucesso' });
      } finally {
        btnAbrir.disabled = false;
        abrirMinutasExecutando = false;
      }
    });
    document.body.appendChild(btnAbrir);
  }

  // Botão "Copiar protocolo" (dialog Relação de protocolos + reaplicar filtro juiz)
  if (!document.getElementById(btnProtoId)) {
    const btnProto = document.createElement('button');
    btnProto.id = btnProtoId;
    btnProto.type = 'button';
    btnProto.textContent = 'Copiar protocolo';
    btnProto.style.cssText =
      'position:fixed;bottom:20px;right:20px;z-index:999999;padding:10px 18px;border:none;border-radius:8px;' +
      'background:#1976d2;color:#fff;font:bold 14px Arial,sans-serif;cursor:pointer;box-shadow:0 4px 15px rgba(0,0,0,0.3);';

    btnProto.addEventListener('click', async () => {
      const spans = Array.from(document.querySelectorAll('.span-protocolo'));
      const nums = spans.map((s) => digitos(s.textContent)).filter(Boolean);
      if (!nums.length) {
        mostrarToast('Nenhum protocolo na dialog atual.', { tipo: 'aviso' });
        return;
      }
      const ok = await copiarTextoSimples(nums.join(';'));
      if (!ok) {
        mostrarToast('Falha ao copiar protocolos.', { tipo: 'erro' });
        return;
      }
      mostrarToast(`Protocolos copiados (${nums.length})!`, { tipo: 'sucesso' });

      // Fecha dialog clicando Voltar e reaplica filtro
      const btnVoltar = Array.from(document.querySelectorAll<HTMLButtonElement>('.mat-dialog-actions button, button'))
        .find((b) => normCompact(b.textContent) === 'voltar');
      btnVoltar?.click();
      await sleep(900);

      const radioJuiz = document.querySelector<HTMLElement>('mat-radio-button.mat-radio-juiz');
      if (radioJuiz && !radioJuiz.classList.contains('mat-radio-checked')) {
        (radioJuiz.querySelector<HTMLElement>('label, input') ?? radioJuiz).click();
        await sleep(400);
      }
      const selJuiz = document.querySelector<HTMLElement>('mat-select');
      if (selJuiz) {
        selJuiz.click();
        await sleep(400);
        const opcoes = Array.from(document.querySelectorAll<HTMLElement>('mat-option')).filter(visivel);
        const alvo =
          opcoes.find((o) => normCompact(o.textContent).includes(normCompact(JUIZ_PREFERIDO))) ??
          opcoes[0];
        alvo?.click();
        await sleep(300);
      }
      const btnConsultar = Array.from(document.querySelectorAll<HTMLButtonElement>('button.mat-fab')).find(
        (b) => visivel(b) && normCompact(b.textContent).includes('consultar'),
      );
      btnConsultar?.click();
    });
    document.body.appendChild(btnProto);
  }
}

// ═══════════════════════════════════════════════════════════════════
// 6. Ordens Teimosinha (SISBAJUD-DETALHES-TEIMOSINHA)
// ═══════════════════════════════════════════════════════════════════

let containerOrdens: HTMLElement | null = null;
let fluxoOrdensAtivo = false;
let resetClickTs = 0;

function injetarBotoesTeimosinhaLista(): void {
  const hostLista = document.querySelector('SISBAJUD-DETALHES-TEIMOSINHA');
  if (!hostLista) {
    containerOrdens?.remove();
    containerOrdens = null;
    return;
  }
  if (document.getElementById('btn-sisb-transferir')) return;

  containerOrdens = document.createElement('div');
  containerOrdens.id = 'pjetools-sisb-container';
  containerOrdens.style.cssText =
    'position:fixed;bottom:20px;right:20px;z-index:999999;display:flex;flex-direction:column;gap:8px;';

  const executarTipo = async (tipo: 'transferir' | 'desbloquear') => {
    if (fluxoOrdensAtivo) {
      mostrarToast('Fluxo já em andamento!', { tipo: 'aviso' });
      return;
    }
    const rows = Array.from(hostLista.querySelectorAll('tbody tr')).filter((r) =>
      Boolean(r.querySelector('button.mat-menu-trigger')),
    );
    const respondidas = rows.filter((r) => {
      const t = r.textContent ?? '';
      return t.includes('Respondida') && !t.includes('Respondida com minuta');
    });
    if (!respondidas.length) {
      mostrarToast(`Nenhuma ordem respondida pendente para ${tipo}.`, { tipo: 'aviso' });
      return;
    }
    fluxoOrdensAtivo = true;
    try {
      mostrarToast(`Iniciando ${tipo} em ${respondidas.length} ordem(ns)...`, { tipo: 'info' });
      const primeira = respondidas[0]!;
      const btnMenu = primeira.querySelector<HTMLElement>('button.mat-menu-trigger');
      btnMenu?.click();
      await sleep(400);
      const detBtn = await esperarAte(() => {
        const items = Array.from(document.querySelectorAll<HTMLElement>('.cdk-overlay-pane button.mat-menu-item'));
        return items.find((it) => (it.textContent ?? '').includes('Detalhar')) ?? null;
      }, 3000);
      detBtn?.click();
    } finally {
      fluxoOrdensAtivo = false;
    }
  };

  containerOrdens.append(
    criarBotaoFlutuante('btn-sisb-transferir', '🏦 Transferir', '#1565c0', () => void executarTipo('transferir')),
    criarBotaoFlutuante('btn-sisb-desbloquear', '🔓 Desbloquear', '#d32f2f', () => void executarTipo('desbloquear')),
    criarBotaoFlutuante('btn-sisb-relatorio', '📋 Copiar Relatório', '#2e7d32', () => {
      const html = gerarRelatorioBloqueiosDetalhado();
      void copiarHtmlSisbajud(html).then((ok) =>
        mostrarToast(ok ? 'Relatório detalhado copiado!' : 'Sem dados acumulados.', {
          tipo: ok ? 'sucesso' : 'aviso',
        }),
      );
    }),
    criarBotaoFlutuante('btn-sisb-reset', '🗑 Reset', '#546e7a', () => {
      const agora = Date.now();
      if (agora - resetClickTs > 1500) {
        resetClickTs = agora;
        mostrarToast('Clique novamente em Reset para confirmar', { tipo: 'aviso' });
        return;
      }
      resetClickTs = 0;
      resetarAcumulador();
      mostrarToast('Acumulador SISBAJUD resetado!', { tipo: 'sucesso' });
    }),
  );

  document.body.appendChild(containerOrdens);
}

// ═══════════════════════════════════════════════════════════════════
// 7. Orquestrador Host UI (sisbajud.pdpj.jus.br / sisbajud.cnj.jus.br)
// ═══════════════════════════════════════════════════════════════════

let intervaloHostUi: ReturnType<typeof setInterval> | null = null;

function cicloInjecaoHostUi(): void {
  if (!ehHostSisbajud()) return;
  const url = window.location.href;

  if (url.includes('/detalhe') || (url.includes('/teimosinha/') && url.includes('/detalhes'))) {
    extrairOrdemDetalharAuto();
    injetarBotaoOrdem2();
  }

  injetarBotaoExtrairDadosInfo();
  injetarBotaoDesbloquear();
  injetarBotoesTeimosinhaLista();
  injetarBotoesListagemMinutas();

  if (url.includes('/minuta/cadastrar')) {
    void autoRunMinutaSisbajud();
  }
}

/**
 * Inicializa todos os recursos do SISBAJUD quando o usuário estiver em
 * `sisbajud.pdpj.jus.br` ou `sisbajud.cnj.jus.br` (ponte de token/API + UI completa).
 */
export function iniciarModoHostSisbajud(): boolean {
  if (!ehHostSisbajud()) return false;
  instalarPonteAbaSisbajud();
  instalarInterceptadorMinutas();

  if (intervaloHostUi === null) {
    cicloInjecaoHostUi();
    intervaloHostUi = setInterval(cicloInjecaoHostUi, 1500);
    setTimeout(() => void autoRunMinutaSisbajud(), 2000);
  }
  return true;
}
