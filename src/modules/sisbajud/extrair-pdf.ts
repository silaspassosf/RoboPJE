import { buscarPdfDownloadsBridge } from '@/core/bridge/companion-client';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  obterXsrfToken,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { obterDadosProcesso } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { copiarHtmlSisbajud } from './tab-bridge';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;

export interface EstadoExtracaoPdfSisbajud {
  qtdExtraida: number;
  protocolos: Set<string>;
  documentosExtraidos: Set<string>;
  bloqueios: Record<string, number>;
}

export interface ResultadoProcessarTextoSisbajud {
  ok: boolean;
  motivo?: 'sem_texto' | 'nao_sisbajud' | 'sem_doc' | 'ja_extraido' | 'erro_api';
  protocolo?: string;
  protocolosEncontrados?: string[];
  protocolosComTransferencia?: string[];
}

export interface ExecutarExtrairPdfOpcoes {
  idProcesso?: number | null;
  docId?: string | null;
  client?: PjeApiClient;
}

const estadoGlobal: EstadoExtracaoPdfSisbajud = {
  qtdExtraida: 0,
  protocolos: new Set<string>(),
  documentosExtraidos: new Set<string>(),
  bloqueios: {},
};

export function obterEstadoExtracaoPdfSisbajud(): EstadoExtracaoPdfSisbajud {
  return estadoGlobal;
}

export function limparEstadoExtracaoPdfSisbajud(): void {
  estadoGlobal.qtdExtraida = 0;
  estadoGlobal.protocolos.clear();
  estadoGlobal.documentosExtraidos.clear();
  estadoGlobal.bloqueios = {};
}

interface PdfJsLike {
  getDocument: (params: { data: Uint8Array; disableWorker?: boolean }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{ items?: Array<{ str?: string }> }>;
      }>;
    }>;
  };
}

function obterPdfJs(): PdfJsLike | null {
  const g = globalThis as unknown as Record<string, unknown>;
  const pageWin = (
    typeof unsafeWindow !== 'undefined' ? unsafeWindow : g
  ) as Record<string, unknown>;
  const lib = (g.pdfjsLib ?? pageWin.pdfjsLib) as PdfJsLike | undefined;
  return lib && typeof lib.getDocument === 'function' ? lib : null;
}

export function detectarDocIdAtivoSisbajud(): { id: string; origem: string } | null {
  if (typeof document === 'undefined') return null;

  // 1. Cabeçalho do documento ativo no viewer do PJe
  const titulosCabecalho = document.querySelectorAll(
    'pje-cabecalho-documento mat-card-title, .cabecalho-conteudo .mat-card-title, mat-card-title, .mat-card-title',
  );
  for (const el of Array.from(titulosCabecalho)) {
    const txt = (el.textContent ?? '').trim();
    const m = txt.match(/Id\s+([A-Za-z0-9]+)\s*[-–—]/i);
    if (m?.[1]) return { id: m[1].trim(), origem: 'mat-card-title' };
  }

  // 2. Item selecionado/destacado na timeline
  const highlighted =
    document.querySelector('li.tl-item-container[style*="rgb(255, 247, 214)"]') ||
    document.querySelector('li.tl-item-container.pjetools-destaque') ||
    document.querySelector('li.tl-item-container.active') ||
    document.querySelector('li.tl-item-container[class*="selecionado"]');
  if (highlighted) {
    const link = highlighted.querySelector('a.tl-documento:not([target="_blank"])');
    if (link) {
      const ml = (link.textContent ?? '').trim().match(/\s-\s([A-Za-z0-9]+)$/);
      if (ml?.[1]) return { id: ml[1].trim(), origem: 'timeline-highlighted' };
    }
  }

  // 3. Query string (?documentoId=... / ?docId=...)
  const params = new URLSearchParams(window.location.search);
  const porUrl = params.get('documentoId') || params.get('docId');
  if (porUrl) return { id: porUrl.trim(), origem: 'url' };

  // 4. Span com "Número do documento:"
  const spans = document.querySelectorAll('span');
  for (const sp of Array.from(spans)) {
    const txt = sp.textContent ?? '';
    if (txt.includes('Número do documento:')) {
      const ms = txt.match(/Número do documento:\s*(\d+)/i);
      if (ms?.[1]) return { id: ms[1].trim(), origem: 'span-numero' };
    }
  }

  return null;
}

export async function extrairTextoPdfBytesSisbajud(uint8: Uint8Array): Promise<string> {
  const pdfLib = obterPdfJs();
  if (!pdfLib) {
    throw new Error('pdf.js (pdfjsLib) indisponível para leitura de PDF.');
  }
  const pdf = await pdfLib.getDocument({ data: uint8, disableWorker: true }).promise;
  const paginas: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const txt = (tc.items ?? []).map((it) => (it && it.str ? it.str : '')).join(' ');
    paginas.push(txt);
  }
  return paginas.join('\n');
}

function base64ParaUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

async function lerTextoDocumentoPjeApi(idProcesso: number, idDoc: string): Promise<string> {
  const origin = window.location.origin;
  const headers: Record<string, string> = {
    Accept: 'application/json, application/pdf, text/html, */*',
    'X-Grau-Instancia': '1',
  };
  const xsrf = obterXsrfToken();
  if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;

  const endpoints = [
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${encodeURIComponent(idDoc)}/conteudo`,
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${encodeURIComponent(idDoc)}/html`,
  ];

  for (const ep of endpoints) {
    try {
      const resp = await fetch(`${origin}${ep}`, {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      if (!resp.ok) continue;
      const contentType = (resp.headers.get('content-type') ?? '').toLowerCase();
      if (contentType.includes('application/pdf')) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        return extrairTextoPdfBytesSisbajud(buf);
      }
      const rawBuf = new Uint8Array(await resp.arrayBuffer());
      if (
        rawBuf.length >= 5 &&
        rawBuf[0] === 0x25 &&
        rawBuf[1] === 0x50 &&
        rawBuf[2] === 0x44 &&
        rawBuf[3] === 0x46
      ) {
        return extrairTextoPdfBytesSisbajud(rawBuf);
      }
      const text = new TextDecoder('utf-8').decode(rawBuf).trim();
      if (text.length < 10) continue;
      if (contentType.includes('application/json') || text.startsWith('{')) {
        try {
          const data = JSON.parse(text) as Record<string, unknown>;
          const c = data.conteudo ?? data.conteudoHtml ?? data.html ?? data.texto;
          if (typeof c === 'string' && c.trim()) {
            const tmp = document.createElement('div');
            tmp.innerHTML = c;
            return (tmp.innerText || tmp.textContent || c).trim();
          }
        } catch {
          // Segue como texto
        }
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = text;
      return (tmp.innerText || tmp.textContent || text).trim();
    } catch {
      // Tenta próximo endpoint
    }
  }
  return '';
}

/**
 * Processa o texto extraído de um relatório SISBAJUD:
 * segmenta por protocolo e por réu, somando APENAS valores de `Transferência de Valor(es)`.
 */
export function processarTextoRelatorioSisbajud(
  textoDocumento: string,
  docId?: string,
  estado: EstadoExtracaoPdfSisbajud = estadoGlobal,
): ResultadoProcessarTextoSisbajud {
  const textoFlat = String(textoDocumento ?? '')
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!textoFlat) return { ok: false, motivo: 'sem_texto' };

  const protoMatches = Array.from(textoFlat.matchAll(/N[uú]mero do protocolo\s*:\s*(\d+)/gi));
  const segmentos: Array<{ protocolo: string; trecho: string }> = [];
  if (protoMatches.length > 0) {
    for (let i = 0; i < protoMatches.length; i++) {
      const mAtual = protoMatches[i]!;
      const start = mAtual.index ?? 0;
      const end = i + 1 < protoMatches.length ? (protoMatches[i + 1]?.index ?? textoFlat.length) : textoFlat.length;
      segmentos.push({
        protocolo: mAtual[1] ?? '',
        trecho: textoFlat.slice(start, end),
      });
    }
  } else {
    const avulso = textoFlat.match(/protocolo\s*[:#]?\s*(\d{10,20})/i);
    segmentos.push({
      protocolo: avulso?.[1] ?? avulso?.[0] ?? '',
      trecho: textoFlat,
    });
  }

  const protocolosEncontrados: string[] = [];
  const protocolosComTransferencia: string[] = [];
  const blockRegex = /(\d[\d\s.\-/]{9,20}\d)\s*:\s*(.{3,100}?)\s*\|?\s*R\$\s*([\d.,]+)/gim;
  const transfRegex =
    /Transfer[eê]ncia\s+de\s+Valor(?:es)?\b(?:(?!(?:Desbloqueio|Bloqueio|Transfer[eê]ncia)\s+de\s+Valor)[\s\S]){0,350}?R\$\s*([\d.,]+)/gi;

  const temAssinaturaSisbajud =
    protoMatches.length > 0 ||
    /sisbajud|ordem\s+judicial\s+de\s+bloqueio|detalhamento\s+de\s+ordem|transfer[eê]ncia\s+de\s+valor(?:es)?/i.test(
      textoFlat,
    );

  let encontrouBloco = false;
  const novosBloqueios: Record<string, number> = {};
  const novosProtocolos = new Set<string>();

  for (const seg of segmentos) {
    if (seg.protocolo && !protocolosEncontrados.includes(seg.protocolo)) {
      protocolosEncontrados.push(seg.protocolo);
    }

    const reus: Array<{ nome: string; start: number; contentStart: number }> = [];
    let match: RegExpExecArray | null;
    blockRegex.lastIndex = 0;
    while ((match = blockRegex.exec(seg.trecho)) !== null) {
      const docDigitos = (match[1] ?? '').replace(/\D/g, '');
      if (docDigitos.length !== 11 && docDigitos.length !== 14) continue;
      encontrouBloco = true;
      reus.push({
        nome: (match[2] ?? '').trim().replace(/\s+/g, ' '),
        start: match.index,
        contentStart: match.index + match[0].length,
      });
    }

    let segTeveTransferencia = false;
    for (let i = 0; i < reus.length; i++) {
      const reu = reus[i]!;
      const endIdx = i + 1 < reus.length ? reus[i + 1]!.start : seg.trecho.length;
      const secaoReu = seg.trecho.slice(reu.contentStart, endIdx);

      let somaReu = 0;
      let tMatch: RegExpExecArray | null;
      transfRegex.lastIndex = 0;
      while ((tMatch = transfRegex.exec(secaoReu)) !== null) {
        const valorStr = (tMatch[1] ?? '').trim();
        if (valorStr === '0' || valorStr === '0,00' || valorStr === '0.00') continue;
        const valorNum = parseFloat(valorStr.replace(/\./g, '').replace(',', '.'));
        if (!Number.isNaN(valorNum) && valorNum > 0) {
          somaReu = Math.round((somaReu + valorNum) * 100) / 100;
        }
      }

      if (somaReu > 0) {
        segTeveTransferencia = true;
        const atual = novosBloqueios[reu.nome] ?? 0;
        novosBloqueios[reu.nome] = Math.round((atual + somaReu) * 100) / 100;
      }
    }

    if (segTeveTransferencia && seg.protocolo) {
      novosProtocolos.add(seg.protocolo);
      if (!protocolosComTransferencia.includes(seg.protocolo)) {
        protocolosComTransferencia.push(seg.protocolo);
      }
    }
  }

  if (!temAssinaturaSisbajud && !encontrouBloco) {
    return { ok: false, motivo: 'nao_sisbajud' };
  }

  for (const [nomeReu, val] of Object.entries(novosBloqueios)) {
    const atual = estado.bloqueios[nomeReu] ?? 0;
    estado.bloqueios[nomeReu] = Math.round((atual + val) * 100) / 100;
  }
  novosProtocolos.forEach((p) => estado.protocolos.add(p));
  estado.qtdExtraida += 1;
  if (docId) estado.documentosExtraidos.add(docId);

  return {
    ok: true,
    protocolo: protocolosComTransferencia.join(', '),
    protocolosEncontrados,
    protocolosComTransferencia,
  };
}

export function gerarHtmlResumoPdfSisbajud(
  estado: EstadoExtracaoPdfSisbajud = estadoGlobal,
): string {
  const protocolosStr = Array.from(estado.protocolos).join(', ');
  const pStyle =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;' +
    'text-align:justify !important;text-indent:4.5cm;"';

  let saida = '';
  saida += `<p ${pStyle}>Ordens com bloqueio: <strong>${protocolosStr || 'Nenhuma'}</strong></p>`;
  saida += `<p ${pStyle}>Discriminação de partes e respectivos valores totais<u> já transferidos à conta do juízo</u>:</p>`;

  let somaTotal = 0;
  for (const [nome, num] of Object.entries(estado.bloqueios)) {
    somaTotal += num;
    const valFormatado = num.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    saida += `<p ${pStyle}>-${nome} - R$ ${valFormatado}</p>`;
  }

  const totalFormatado = somaTotal.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  saida += `<p ${pStyle}>(total de bloqueios esperado na conta judicial, sem considerar atualizações = R$ <strong>${totalFormatado}</strong>)</p>`;

  return saida
    .replace(/^(\s|<br\s*\/?>|&nbsp;|<p[^>]*>\s*<\/p>)+/i, '')
    .replace(/(\s|<br\s*\/?>|&nbsp;|<p[^>]*>\s*<\/p>)+$/i, '');
}

async function detectarNumeroProcessoCnj(
  idProcesso: number | null,
  client: PjeApiClient,
): Promise<string> {
  const reCnj = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;
  if (typeof document !== 'undefined') {
    const fontes = [
      document.title || '',
      document.querySelector('pje-cabecalho-processo, .cabecalho-processo, .numero-processo, h1, h2')
        ?.textContent || '',
      document.body?.innerText?.slice(0, 4000) || '',
    ];
    for (const f of fontes) {
      const m = f.match(reCnj);
      if (m?.[0]) return m[0];
    }
  }
  if (idProcesso) {
    try {
      const proc = await obterDadosProcesso(idProcesso, client);
      const num = String(proc.numero ?? (proc.numeroProcesso as string | undefined) ?? '');
      const m = num.match(reCnj);
      if (m?.[0]) return m[0];
    } catch {
      // Ignora
    }
  }
  return '';
}

function criarCardProgressoPdf() {
  document.getElementById('sisbajud-progresso-card')?.remove();
  const card = document.createElement('div');
  card.id = 'sisbajud-progresso-card';
  card.style.cssText =
    'position:fixed;right:20px;bottom:24px;width:360px;max-width:92vw;background:#0f172a;color:#f8fafc;' +
    'border:1px solid #334155;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.4);z-index:2147483647;' +
    'font-family:system-ui,-apple-system,sans-serif;overflow:hidden;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:10px 14px;background:#1e293b;display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #334155;';
  const tit = document.createElement('div');
  tit.textContent = '💸 Extrair SISBAJUD (PDF)';
  tit.style.cssText = 'font:700 13px system-ui;color:#f8fafc;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText =
    'background:transparent;border:none;color:#94a3b8;font-size:14px;cursor:pointer;padding:0 4px;';
  btnX.onclick = () => card.remove();
  hdr.append(tit, btnX);

  const body = document.createElement('div');
  body.style.cssText = 'padding:12px 14px;display:flex;flex-direction:column;gap:8px;';

  const statusEl = document.createElement('div');
  statusEl.style.cssText = 'font:600 12.5px system-ui;color:#e2e8f0;line-height:1.35;';

  const detalheEl = document.createElement('div');
  detalheEl.style.cssText = 'font:500 11.5px system-ui;color:#94a3b8;word-break:break-word;';

  const track = document.createElement('div');
  track.style.cssText =
    'width:100%;height:7px;background:#1e293b;border-radius:999px;overflow:hidden;border:1px solid #334155;';
  const bar = document.createElement('div');
  bar.style.cssText =
    'width:10%;height:100%;background:#38bdf8;border-radius:999px;transition:width .25s ease,background .2s ease;';
  track.appendChild(bar);

  body.append(statusEl, detalheEl, track);
  card.append(hdr, body);
  document.body.appendChild(card);

  return {
    atualizar(statusTxt: string, detalheTxt: string, pct: number, corBarra?: string) {
      statusEl.textContent = statusTxt;
      detalheEl.textContent = detalheTxt;
      bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      if (corBarra) bar.style.background = corBarra;
    },
    fecharEm(ms = 3500) {
      setTimeout(() => card.remove(), ms);
    },
    remover() {
      card.remove();
    },
  };
}

function selecionarPdfsLocais(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,application/pdf';
    input.multiple = true;
    input.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
    let resolvido = false;
    const finalizar = (arquivos: File[]) => {
      if (resolvido) return;
      resolvido = true;
      window.removeEventListener('focus', onFocusRetorno, true);
      input.remove();
      resolve(arquivos);
    };
    const onFocusRetorno = () => {
      setTimeout(() => {
        if (!resolvido) finalizar(Array.from(input.files ?? []));
      }, 400);
    };
    input.addEventListener('change', () => finalizar(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finalizar([]));
    window.addEventListener('focus', onFocusRetorno, true);
    document.body.appendChild(input);
    input.click();
  });
}

async function extrairDocumentoAtivoPje(
  idProcesso: number | null,
  docIdExplicito?: string | null,
): Promise<ResultadoProcessarTextoSisbajud> {
  const det = docIdExplicito ? { id: docIdExplicito, origem: 'explicito' } : detectarDocIdAtivoSisbajud();
  if (!det?.id || !idProcesso) {
    return { ok: false, motivo: 'sem_doc' };
  }
  if (estadoGlobal.documentosExtraidos.has(det.id)) {
    mostrarToast(
      `Documento Id ${det.id} já foi extraído nesta sessão. Selecione outro na timeline.`,
      { tipo: 'aviso' },
    );
    return { ok: false, motivo: 'ja_extraido' };
  }
  const texto = await lerTextoDocumentoPjeApi(idProcesso, det.id);
  if (!texto) return { ok: false, motivo: 'nao_sisbajud' };
  return processarTextoRelatorioSisbajud(texto, det.id);
}

async function finalizarECopiarResumo(containerEx?: HTMLElement | null): Promise<boolean> {
  const html = gerarHtmlResumoPdfSisbajud();
  const ok = await copiarHtmlSisbajud(html);
  if (ok) {
    limparEstadoExtracaoPdfSisbajud();
    mostrarToast('✅ Resumo SISBAJUD extraído e copiado para a área de transferência!', {
      tipo: 'sucesso',
    });
    if (containerEx) setTimeout(() => containerEx.remove(), 1800);
    return true;
  }
  mostrarToast('Falha ao copiar resumo HTML SISBAJUD.', { tipo: 'erro' });
  return false;
}

function mostrarBotoesAcumuladorFlutuante(idProcesso: number | null): void {
  let containerEx = document.getElementById('sisbajud-botoes-extras');
  if (!containerEx) {
    containerEx = document.createElement('div');
    containerEx.id = 'sisbajud-botoes-extras';
    containerEx.style.cssText =
      'position:fixed;bottom:170px;right:24px;z-index:2147483640;display:flex;flex-direction:column;gap:6px;';
    document.body.appendChild(containerEx);

    const btnExtrairProx = document.createElement('button');
    btnExtrairProx.id = 'btnSisbajudExtrairProx';
    btnExtrairProx.type = 'button';
    btnExtrairProx.textContent = 'Extrair próxima';
    btnExtrairProx.style.cssText =
      'padding:10px 15px;background:#f39c12;color:#fff;border:2px solid #333;border-radius:6px;' +
      'cursor:pointer;font-weight:bold;font-size:12px;box-shadow:0 8px 32px rgba(0,0,0,.25);';

    const btnFinalizar = document.createElement('button');
    btnFinalizar.id = 'btnSisbajudFinalizar';
    btnFinalizar.type = 'button';
    btnFinalizar.textContent = `✅ Finalizar (${estadoGlobal.qtdExtraida})`;
    btnFinalizar.style.cssText =
      'padding:10px 15px;background:#27ae60;color:#fff;border:2px solid #333;border-radius:6px;' +
      'cursor:pointer;font-weight:bold;font-size:12px;box-shadow:0 8px 32px rgba(0,0,0,.25);';

    btnExtrairProx.addEventListener('click', async () => {
      btnExtrairProx.disabled = true;
      btnExtrairProx.textContent = 'Extraindo...';
      try {
        const res = await extrairDocumentoAtivoPje(idProcesso);
        if (res.ok) {
          btnExtrairProx.textContent = 'Extrair próxima';
          btnFinalizar.textContent = `✅ Finalizar (${estadoGlobal.qtdExtraida})`;
        } else {
          btnExtrairProx.textContent = 'Falhou (tente novamente)';
          setTimeout(() => {
            btnExtrairProx.textContent = 'Extrair próxima';
          }, 2200);
        }
      } finally {
        btnExtrairProx.disabled = false;
      }
    });

    btnFinalizar.addEventListener('click', () => {
      btnFinalizar.textContent = 'Copiando...';
      void finalizarECopiarResumo(containerEx);
    });

    containerEx.append(btnExtrairProx, btnFinalizar);
  } else {
    const btnFin = document.getElementById('btnSisbajudFinalizar');
    if (btnFin) btnFin.textContent = `✅ Finalizar (${estadoGlobal.qtdExtraida})`;
  }
}

/**
 * Fluxo completo "Extrair PDF" do módulo SISBAJUD:
 * 1) Tenta ler o documento ativo no viewer do PJe via API `/documentos/id/{id}/conteudo` + `pdfjsLib`.
 * 2) Se não for relatório SISBAJUD, busca automaticamente em `~/Downloads` via `buscarPdfDownloadsBridge`.
 * 3) Se indisponível ou não localizado, abre seletor multi-PDF local.
 * 4) Acumula valores transferidos por réu, gera HTML formatado e copia para o clipboard.
 */
export async function executarExtrairPdfSisbajud(
  opcoes: ExecutarExtrairPdfOpcoes = {},
): Promise<boolean> {
  const client = opcoes.client ?? pjeClientPadrao;
  const idProcesso = opcoes.idProcesso ?? extrairIdProcessoDaUrl();

  const resExt = await extrairDocumentoAtivoPje(idProcesso, opcoes.docId);
  if (resExt.ok) {
    mostrarBotoesAcumuladorFlutuante(idProcesso);
    mostrarToast(`Ordem SISBAJUD extraída (${estadoGlobal.qtdExtraida} acumulada(s)).`, {
      tipo: 'sucesso',
    });
    return true;
  }

  if (resExt.motivo === 'ja_extraido') return false;

  // Fallback: ~/Downloads via companion bridge -> upload local multi-PDF
  const card = criarCardProgressoPdf();
  card.atualizar(
    '🔍 Identificando número do processo...',
    'Documento atual não é SISBAJUD; buscando PDF mais recente em /Downloads.',
    15,
    '#38bdf8',
  );

  const numProc = await detectarNumeroProcessoCnj(idProcesso, client);
  if (numProc) {
    card.atualizar('📂 Buscando em /Downloads...', `Processo: ${numProc}`, 35, '#38bdf8');
    const resDl = await buscarPdfDownloadsBridge(numProc);
    if (resDl.ok && resDl.encontrado && resDl.arquivo?.base64) {
      const arqDl = resDl.arquivo;
      card.atualizar('📄 Extraindo PDF de /Downloads...', arqDl.nome, 68, '#f59e0b');
      try {
        const textoDl = await extrairTextoPdfBytesSisbajud(base64ParaUint8(arqDl.base64));
        const rDl = processarTextoRelatorioSisbajud(
          textoDl,
          `downloads:${arqDl.nome}:${arqDl.mtime}`,
        );
        if (rDl.ok) {
          const copiou = await finalizarECopiarResumo(
            document.getElementById('sisbajud-botoes-extras'),
          );
          if (copiou) {
            card.atualizar('✅ Extraído e copiado!', `Origem: /Downloads/${arqDl.nome}`, 100, '#22c55e');
            card.fecharEm(4200);
          } else {
            card.atualizar('⚠️ Extraído, mas falha ao copiar', arqDl.nome, 100, '#f59e0b');
            card.fecharEm(5000);
          }
          return true;
        }
        card.atualizar(
          '⚠️ PDF em /Downloads não é SISBAJUD',
          `${arqDl.nome} — abrindo seletor do PC...`,
          45,
          '#f59e0b',
        );
      } catch {
        card.atualizar(
          '⚠️ Erro ao ler PDF em /Downloads',
          'Abrindo seletor de arquivos do PC...',
          45,
          '#f59e0b',
        );
      }
    } else {
      const motivo = resDl.offline
        ? 'Bridge local indisponível — abrindo seletor do PC...'
        : `Nenhum PDF de ${numProc} em /Downloads — selecione no PC...`;
      card.atualizar('📁 Selecione o PDF do SISBAJUD', motivo, 45, '#38bdf8');
    }
  } else {
    card.atualizar(
      '📁 Selecione o PDF do SISBAJUD',
      'Número do processo não detectado — abrindo seletor do PC...',
      45,
      '#38bdf8',
    );
  }

  const arquivos = await selecionarPdfsLocais();
  if (!arquivos.length) {
    card.atualizar('Operação cancelada', 'Nenhum arquivo selecionado.', 100, '#64748b');
    card.fecharEm(1800);
    return false;
  }

  let extraidos = 0;
  const nomesLidos: string[] = [];
  for (let i = 0; i < arquivos.length; i++) {
    const arq = arquivos[i]!;
    const pct = 50 + Math.round(((i + 1) / arquivos.length) * 40);
    card.atualizar(`📄 Lendo PDF (${i + 1}/${arquivos.length})...`, arq.name, pct, '#f59e0b');
    try {
      const buf = new Uint8Array(await arq.arrayBuffer());
      const texto = await extrairTextoPdfBytesSisbajud(buf);
      const rPdf = processarTextoRelatorioSisbajud(
        texto,
        `pdf_local:${arq.name}:${arq.lastModified}`,
      );
      if (rPdf.ok) {
        extraidos += 1;
        nomesLidos.push(arq.name);
      }
    } catch {
      // Ignora arquivo corrompido
    }
  }

  if (extraidos > 0) {
    const copiou = await finalizarECopiarResumo(document.getElementById('sisbajud-botoes-extras'));
    if (copiou) {
      card.atualizar('✅ Extraído e copiado!', nomesLidos.join(', '), 100, '#22c55e');
      card.fecharEm(4200);
    } else {
      card.atualizar('⚠️ Extraído, mas falha ao copiar', nomesLidos.join(', '), 100, '#f59e0b');
      card.fecharEm(5000);
    }
    return true;
  }

  card.atualizar(
    '⚠️ Nenhum dado SISBAJUD reconhecido',
    'Verifique se o PDF escolhido é relatório do SISBAJUD.',
    100,
    '#ef4444',
  );
  card.fecharEm(4500);
  return false;
}
