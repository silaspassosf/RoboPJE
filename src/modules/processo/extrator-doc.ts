import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';

export interface ExtracaoDocumentoResultado {
  sucesso: boolean;
  tipo?:
    | 'selecao'
    | 'ckeditor'
    | 'html-editor'
    | 'html'
    | 'pdf'
    | 'api-pdf'
    | 'api-html'
    | 'api-text'
    | 'api-json'
    | 'api-json-raw'
    | 'meta-only'
    | 'meta-sem-conteudo';
  conteudo?: string;
  conteudo_bruto?: string;
  chars?: number;
  meta?: Record<string, unknown>;
  aviso?: string;
  erro?: string;
}

export interface ExtrairDomOptions {
  containerDocument?: Document;
  forcePdf?: boolean;
  timeout?: number;
  incluirSelecao?: boolean;
  incluirCkeditor?: boolean;
}

export interface ExtrairApiOptions {
  idProcesso?: number | string | null;
  incluirAnexos?: boolean;
  incluirAssinatura?: boolean;
  somenteMetadados?: boolean;
  client?: PjeApiClient;
  habilitarOcr?: boolean;
}

export interface ExtrairDocumentoAbertoOptions extends ExtrairDomOptions, ExtrairApiOptions {
  docId?: string | number | null;
  preferirApi?: boolean;
}

interface PdfTextItem {
  str?: string;
  transform: number[];
}

interface PdfPageLike {
  getTextContent: () => Promise<{ items: PdfTextItem[] }>;
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: { canvasContext: CanvasRenderingContext2D | null; viewport: unknown }) => {
    promise: Promise<void>;
  };
}

interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
}

interface PdfJsLibLike {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: string | { data: ArrayBuffer }) => { promise: Promise<PdfDocumentLike> };
}

interface TesseractWorkerLike {
  recognize: (dataUrl: string) => Promise<{ data?: { text?: string } }>;
  terminate: () => Promise<void>;
}

interface TesseractGlobalLike {
  createWorker: (
    lang: string,
    oem?: number,
    opts?: { logger?: () => void },
  ) => Promise<TesseractWorkerLike>;
}

interface TimelineDocApiItem {
  id?: number | string;
  idDocumento?: number | string;
  idUnicoDocumento?: string;
  numeroDocumento?: string;
  anexos?: TimelineDocApiItem[];
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════
// FORMATAÇÃO
// ═══════════════════════════════════════════════════════════

export function formatarHtmlDocumento(texto: string): string {
  const saida: string[] = [];
  texto
    .split('\n')
    .map((l) => l.trim())
    .forEach((l) => {
      if (!l) {
        if (saida[saida.length - 1] !== '') saida.push('');
        return;
      }
      const up = l.toUpperCase();
      if (l.length < 80 && (l === up || /DECISÃO|DESPACHO|SENTENÇA|CONCLUSÃO|VISTOS|ACÓRDÃO/.test(up))) {
        saida.push(`\n=== ${l} ===`);
        return;
      }
      if (/^(DEFIRO|INDEFIRO|DETERMINO|HOMOLOGO|CONDENO|JULGO)/.test(up)) {
        saida.push(`\n>>> ${l}`);
        return;
      }
      if (/Juiz|Magistrado|Servidor Responsável/.test(l)) {
        saida.push(`\n--- ${l} ---`);
        return;
      }
      saida.push(l);
    });
  return saida.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function formatarPdfDocumento(texto: string): string {
  return texto
    .split('--- PÁGINA ---')
    .map((pag, numPag) => {
      const colWidths: number[] = [];
      let emTabela = false;
      const linhas = pag
        .trim()
        .split('\n')
        .reduce<string[]>((acc, linha) => {
          const celulas = linha.split(' | ');
          const ehTabelar = celulas.length >= 3;

          if (ehTabelar) {
            celulas.forEach((c, i) => {
              colWidths[i] = Math.max(colWidths[i] ?? 0, c.trim().length);
            });
            if (!emTabela) {
              acc.push('\n=== TABELA ===');
              emTabela = true;
            }
            const pad = celulas.map((c, i) => c.trim().padEnd(colWidths[i] ?? 0)).join(' | ');
            const total = /total|subtotal|líquido|bruto|devido/i.test(linha);
            acc.push(total ? `** ${pad} **` : pad);
          } else {
            if (emTabela) {
              acc.push('');
              emTabela = false;
            }
            if (!linha.trim()) {
              if (acc[acc.length - 1] !== '') acc.push('');
              return acc;
            }
            const up = linha.toUpperCase();
            if (linha.length < 100 && /PLANILHA|DEMONSTRATIVO|RESUMO|CRÉDITO|DÉBITO/.test(up)) {
              acc.push(`\n=== ${linha.trim()} ===`);
              return acc;
            }
            acc.push(linha.trim());
          }
          return acc;
        }, []);
      return `══ Página ${numPag + 1} ══\n${linhas.join('\n')}`;
    })
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatarTextoDocumento(texto: string, tipo: 'pdf' | 'html'): string {
  if (!texto) return texto;
  const t = texto.replace(/\r\n|\r/g, '\n').replace(/[ \t]+/g, ' ');
  return tipo === 'pdf' ? formatarPdfDocumento(t) : formatarHtmlDocumento(t);
}

export function stripHtmlParaTexto(html: string): string {
  const comQuebras = String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|td|th)>/gi, '\n</$1>');
  const tmp = document.createElement('div');
  tmp.innerHTML = comQuebras;
  tmp.querySelectorAll('style, script').forEach((n) => n.remove());
  return (tmp.innerText || tmp.textContent || '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ═══════════════════════════════════════════════════════════
// EXTRAÇÃO VIA DOM (Seleção / CKEditor / HTML-Editor / PDF Viewer)
// ═══════════════════════════════════════════════════════════

export function extrairTextoSelecaoAtual(rootDoc: Document = document): string {
  try {
    const sel = rootDoc.defaultView?.getSelection?.() ?? window.getSelection?.();
    return String(sel?.toString() ?? '').trim();
  } catch {
    return '';
  }
}

export function extrairTextoCkeditor(rootDoc: Document = document): string {
  try {
    const editable = rootDoc.querySelector<HTMLElement>(
      '.ck-editor__editable[contenteditable="true"], .ck-editor__editable',
    );
    if (editable) {
      const ckOwner = editable as HTMLElement & {
        ckeditorInstance?: { getData?: () => string };
      };
      const parentEditor = editable.closest('.ck-editor') as
        | (HTMLElement & { ckeditorInstance?: { getData?: () => string } })
        | null;
      const inst = ckOwner.ckeditorInstance ?? parentEditor?.ckeditorInstance;
      if (inst && typeof inst.getData === 'function') {
        const html = inst.getData();
        const txt = stripHtmlParaTexto(html);
        if (txt.length >= 20) return txt;
      }
      const txtDom = (editable.innerText || editable.textContent || '').trim();
      if (txtDom.length >= 20) return txtDom;
    }

    const winCk = (
      globalThis as unknown as {
        CKEDITOR?: { instances?: Record<string, { getData?: () => string }> };
      }
    ).CKEDITOR;
    if (winCk?.instances) {
      for (const inst of Object.values(winCk.instances)) {
        if (typeof inst?.getData === 'function') {
          const txt = stripHtmlParaTexto(inst.getData());
          if (txt.length >= 20) return txt;
        }
      }
    }
  } catch {
    // Sem CKEditor acessível
  }
  return '';
}

export async function extrairDocumentoDom(
  opts: ExtrairDomOptions = {},
): Promise<ExtracaoDocumentoResultado> {
  const rootDoc =
    opts.containerDocument && opts.containerDocument.nodeType === 9
      ? opts.containerDocument
      : document;

  // 1) Seleção explícita do usuário (quando solicitada)
  if (opts.incluirSelecao) {
    const selTxt = extrairTextoSelecaoAtual(rootDoc);
    if (selTxt.length >= 20) {
      const conteudo = formatarTextoDocumento(selTxt, 'html');
      return {
        sucesso: true,
        tipo: 'selecao',
        conteudo,
        conteudo_bruto: selTxt,
        chars: conteudo.length,
      };
    }
  }

  // 2) Editor HTML direto (documento não assinado / minuta no /detalhe)
  let candidatos: Element[] = Array.from(
    rootDoc.querySelectorAll(
      'div#documento pje-historico-scroll-documento mat-card.container-html mat-card-content.conteudo-html',
    ),
  );
  if (!candidatos.length) {
    candidatos = Array.from(
      rootDoc.querySelectorAll('mat-card.container-html mat-card-content.conteudo-html'),
    );
  }
  if (!candidatos.length) {
    candidatos = Array.from(rootDoc.querySelectorAll('mat-card.container-html, .visualizador-html'));
  }

  const editorHtml = candidatos.reduce<HTMLElement | null>((best, el) => {
    const hEl = el as HTMLElement;
    if (!best) return hEl;
    const lenEl = (hEl.innerText || hEl.textContent || '').length;
    const lenBest = (best.innerText || best.textContent || '').length;
    return lenEl > lenBest ? hEl : best;
  }, null);

  if (editorHtml && !opts.forcePdf) {
    const bruto = (editorHtml.innerText || editorHtml.textContent || '').trim();
    const idx = bruto.search(/CONCLUS[AÃ]O/i);
    const fatiado = idx !== -1 ? bruto.slice(idx) : bruto;

    if (fatiado.length >= 50) {
      const conteudo = formatarTextoDocumento(fatiado, 'html');
      return {
        sucesso: true,
        tipo: 'html-editor',
        conteudo,
        conteudo_bruto: fatiado,
        chars: conteudo.length,
      };
    }
    if (!rootDoc.querySelector('object.conteudo-pdf, iframe.conteudo-pdf')) {
      return { sucesso: false, tipo: 'html-editor', erro: 'conteúdo vazio ou muito curto' };
    }
  }

  // 3) Visualizador PDF / HTML em <object class="conteudo-pdf"> ou <iframe class="conteudo-pdf">
  const el = rootDoc.querySelector<HTMLObjectElement | HTMLIFrameElement>(
    'object.conteudo-pdf, iframe.conteudo-pdf',
  );

  if (!el) {
    if (opts.incluirCkeditor !== false) {
      const ckTxt = extrairTextoCkeditor(rootDoc);
      if (ckTxt.length >= 20) {
        const conteudo = formatarTextoDocumento(ckTxt, 'html');
        return {
          sucesso: true,
          tipo: 'ckeditor',
          conteudo,
          conteudo_bruto: ckTxt,
          chars: conteudo.length,
        };
      }
    }
    return {
      sucesso: false,
      erro: 'elemento de visualização (object.conteudo-pdf) não encontrado',
    };
  }

  let inner: Document | null =
    el.contentDocument ?? (el.contentWindow ? el.contentWindow.document : null);
  if (!inner) {
    let waited = 0;
    const timeout = opts.timeout ?? 1500;
    while (waited < timeout) {
      await sleep(100);
      waited += 100;
      inner = el.contentDocument ?? (el.contentWindow ? el.contentWindow.document : null);
      if (inner) break;
    }
  }
  if (!inner) {
    return { sucesso: false, erro: 'contentDocument inacessível ou não inicializado' };
  }

  const view = inner.defaultView as (Window & { pdfjsLib?: PdfJsLibLike }) | null;

  // ── PDF via pdfjsLib do viewer ─────────────────────────
  if (view && typeof view.pdfjsLib !== 'undefined') {
    try {
      const pdfjsLib = view.pdfjsLib;
      const blobUrl = new URLSearchParams(view.location.search).get('file');
      if (!blobUrl) {
        return { sucesso: false, tipo: 'pdf', erro: 'blob URL não encontrada' };
      }

      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pjekz/assets/pdf/build/pdf.worker.js';
      const pdf = await pdfjsLib.getDocument(blobUrl).promise;

      const paginas: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const linhas: Record<string, Array<{ str: string; x: number }>> = {};
        content.items
          .filter((it) => Boolean(it.str && it.str.trim()))
          .forEach((it) => {
            const y = Math.round(it.transform[5] ?? 0);
            const k =
              Object.keys(linhas).find((key) => Math.abs(Number.parseInt(key, 10) - y) <= 4) ??
              String(y);
            if (!linhas[k]) linhas[k] = [];
            linhas[k]!.push({ str: it.str ?? '', x: Math.round(it.transform[4] ?? 0) });
          });

        paginas.push(
          Object.keys(linhas)
            .map(Number)
            .sort((a, b) => b - a)
            .map((y) =>
              (linhas[String(y)] ?? [])
                .sort((a, b) => a.x - b.x)
                .map((it) => it.str.trim())
                .filter(Boolean)
                .join(' | '),
            )
            .join('\n'),
        );
      }

      const bruto = paginas.join('\n\n--- PÁGINA ---\n\n');
      const conteudo = formatarTextoDocumento(bruto, 'pdf');
      return {
        sucesso: true,
        tipo: 'pdf',
        conteudo,
        conteudo_bruto: bruto,
        chars: conteudo.length,
      };
    } catch (e) {
      return {
        sucesso: false,
        tipo: 'pdf',
        erro: e instanceof Error ? e.message : String(e),
      };
    }
  }

  // ── HTML dentro do iframe/object (#viewer) ─────────────
  const viewer = inner.querySelector<HTMLElement>('#viewer');
  if (!viewer) {
    return { sucesso: false, tipo: 'html', erro: '#viewer não encontrado' };
  }
  const bruto = (viewer.innerText || viewer.textContent || '').trim();
  if (bruto.length < 50) {
    return { sucesso: false, tipo: 'html', erro: 'conteúdo vazio' };
  }
  const conteudo = formatarTextoDocumento(bruto, 'html');
  return {
    sucesso: true,
    tipo: 'html',
    conteudo,
    conteudo_bruto: bruto,
    chars: conteudo.length,
  };
}

// ═══════════════════════════════════════════════════════════
// EXTRAÇÃO VIA API — extrairDocumentoApi(docId?, opts?)
// ═══════════════════════════════════════════════════════════

let timelineCacheApi: { idProcesso: string; ts: number; docs: TimelineDocApiItem[] } | null = null;

export function invalidarCacheExtratorApi(): void {
  timelineCacheApi = null;
}

export function detectarDocIdNaTela(rootDoc: Document = document): string | null {
  const highlighted =
    rootDoc.querySelector('li.tl-item-container[style*="rgb(255, 247, 214)"]') ??
    rootDoc.querySelector('li.tl-item-container.pjetools-destaque') ??
    rootDoc.querySelector('li.tl-item-container[data-pje-checked="active"]');
  if (highlighted) {
    const link = highlighted.querySelector('a.tl-documento:not([target="_blank"])');
    if (link) {
      const m = (link.textContent ?? '').trim().match(/\s-\s([A-Za-z0-9]+)$/);
      if (m?.[1]) return m[1];
    }
  }
  try {
    const params = new URLSearchParams(globalThis.location?.search ?? '');
    const porUrl = params.get('documentoId') ?? params.get('docId');
    if (porUrl) return porUrl;
  } catch {
    // ignore
  }
  const titulos = rootDoc.querySelectorAll('mat-card-title, .mat-card-title');
  for (let i = 0; i < titulos.length; i++) {
    const t = (titulos[i]?.textContent ?? '').trim();
    const mt = t.match(/Id\s+([A-Za-z0-9]+)\s*[-–—]/i);
    if (mt?.[1]) return mt[1].trim();
  }
  return null;
}

function extrairXsrfCookie(): string {
  const raw = globalThis.document?.cookie ?? '';
  const found = raw
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.toLowerCase().startsWith('xsrf-token='));
  return found ? decodeURIComponent(found.split('=').slice(1).join('=')) : '';
}

function montarHeadersApi(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Grau-Instancia': '1',
  };
  const xsrf = extrairXsrfCookie();
  if (xsrf) h['X-XSRF-TOKEN'] = xsrf;
  return h;
}

async function fetchComRetry(
  url: string,
  init: RequestInit,
  tentativas = 3,
): Promise<Response> {
  let ultimoErro: unknown = null;
  for (let i = 0; i < tentativas; i++) {
    if (i > 0) {
      await sleep(1000 * i);
    }
    try {
      const resp = await fetch(url, init);
      if (resp.status >= 500 && resp.status <= 599 && i < tentativas - 1) {
        ultimoErro = new Error(`HTTP ${resp.status} (transitório)`);
        continue;
      }
      return resp;
    } catch (e) {
      ultimoErro = e;
      if (i >= tentativas - 1) throw e;
    }
  }
  throw ultimoErro instanceof Error ? ultimoErro : new Error('fetch falhou sem resposta');
}

async function obterDocsTimelineApi(
  idProcesso: string,
  forcarAtualizacao: boolean,
  client: PjeApiClient,
): Promise<TimelineDocApiItem[]> {
  const agora = Date.now();
  if (
    !forcarAtualizacao &&
    timelineCacheApi &&
    timelineCacheApi.idProcesso === idProcesso &&
    agora - timelineCacheApi.ts < 30_000
  ) {
    return timelineCacheApi.docs;
  }

  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/timeline`,
    {
      params: {
        somenteDocumentosAssinados: 'false',
        buscarMovimentos: 'false',
        buscarDocumentos: 'true',
      },
    },
  );

  const data = Array.isArray(res.data) ? (res.data as TimelineDocApiItem[]) : [];
  const allDocs: TimelineDocApiItem[] = [];
  for (const item of data) {
    if (!item) continue;
    allDocs.push(item);
    if (Array.isArray(item.anexos)) {
      allDocs.push(...item.anexos);
    }
  }

  timelineCacheApi = { idProcesso, ts: agora, docs: allDocs };
  return allDocs;
}

function buscarDocNaLista(docs: TimelineDocApiItem[], uid: string): TimelineDocApiItem | null {
  if (!Array.isArray(docs) || !uid) return null;
  const uidStr = String(uid).trim();
  const uidLower = uidStr.toLowerCase();

  const exato = docs.find(
    (item) =>
      item?.idUnicoDocumento && String(item.idUnicoDocumento).trim().toLowerCase() === uidLower,
  );
  if (exato) return exato;

  const porNumero = docs.find(
    (item) =>
      item?.numeroDocumento &&
      (String(item.numeroDocumento).trim() === uidStr ||
        String(item.numeroDocumento).includes(uidStr)),
  );
  if (porNumero) return porNumero;

  const porId = docs.find(
    (item) => item && (String(item.id) === uidStr || String(item.idDocumento) === uidStr),
  );
  if (porId) return porId;

  const parcial = docs.find(
    (item) =>
      item?.idUnicoDocumento &&
      String(item.idUnicoDocumento).toLowerCase().includes(uidLower),
  );
  return parcial ?? null;
}

async function resolverIdNumericoDocumento(
  idProcesso: string,
  uid: string,
  client: PjeApiClient,
): Promise<string> {
  const uidStr = String(uid ?? '').trim();
  if (!uidStr) throw new Error('UID do documento não fornecido');

  let allDocs = await obterDocsTimelineApi(idProcesso, false, client);
  let docItem = buscarDocNaLista(allDocs, uidStr);
  if (!docItem) {
    allDocs = await obterDocsTimelineApi(idProcesso, true, client);
    docItem = buscarDocNaLista(allDocs, uidStr);
  }

  if (docItem) {
    const idDoc = docItem.id ?? docItem.idDocumento;
    if (idDoc) return String(idDoc);
  }

  if (/^\d{8,}$/.test(uidStr)) {
    return uidStr;
  }

  throw new Error(`Documento "${uidStr}" não encontrado na timeline`);
}

type ConteudoBrutoApi =
  | { tipo: 'pdf-buffer'; conteudo: ArrayBuffer }
  | { tipo: 'html' | 'text' | 'json' | 'json-raw'; conteudo: string };

async function fetchConteudoDocumentoApi(
  idProcesso: string,
  idDoc: string,
): Promise<ConteudoBrutoApi> {
  const origin = globalThis.location?.origin ?? 'https://pje.trt2.jus.br';
  const endpoints = [
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDoc}/conteudo`,
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDoc}/html`,
  ];

  for (const endpoint of endpoints) {
    const url = `${origin}${endpoint}`;
    try {
      const resp = await fetchComRetry(url, {
        method: 'GET',
        credentials: 'include',
        headers: montarHeadersApi(),
      });
      if (!resp.ok) continue;

      const contentType = (resp.headers.get('content-type') ?? '').toLowerCase();
      const buffer = await resp.arrayBuffer();
      const primeiros = new Uint8Array(buffer.slice(0, 5));
      const assinaturaPdf =
        primeiros[0] === 0x25 &&
        primeiros[1] === 0x50 &&
        primeiros[2] === 0x44 &&
        primeiros[3] === 0x46;

      if (contentType.includes('application/pdf') || assinaturaPdf) {
        return { tipo: 'pdf-buffer', conteudo: buffer };
      }

      const texto = new TextDecoder('utf-8').decode(buffer);
      if (!texto || texto.trim().length < 10) continue;

      if (contentType.includes('application/json')) {
        let dados: Record<string, unknown> | null = null;
        try {
          dados = JSON.parse(texto) as Record<string, unknown>;
        } catch {
          dados = null;
        }
        if (dados) {
          if (
            typeof dados.conteudoBase64 === 'string' &&
            dados.conteudoBase64.trim().length > 10
          ) {
            try {
              const binStr = atob(dados.conteudoBase64.replace(/\s+/g, ''));
              const bytes = new Uint8Array(binStr.length);
              for (let bi = 0; bi < binStr.length; bi++) {
                bytes[bi] = binStr.charCodeAt(bi);
              }
              if (
                bytes.length >= 4 &&
                bytes[0] === 0x25 &&
                bytes[1] === 0x50 &&
                bytes[2] === 0x44 &&
                bytes[3] === 0x46
              ) {
                return { tipo: 'pdf-buffer', conteudo: bytes.buffer };
              }
              let dec = '';
              try {
                dec = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
              } catch {
                dec = new TextDecoder('iso-8859-1').decode(bytes);
              }
              if (/<(?:html|body|div|p|table|style|span)[\s>]/i.test(dec)) {
                return { tipo: 'html', conteudo: dec };
              }
              return { tipo: 'text', conteudo: dec };
            } catch {
              // Falha ao decodificar base64
            }
          }

          const conteudo =
            dados.conteudo ??
            dados.conteudoHtml ??
            dados.html ??
            dados.texto ??
            dados.conteudoTexto ??
            dados.documento ??
            null;
          if (conteudo !== null && conteudo !== undefined) {
            const s = String(conteudo);
            if (/<(?:html|body|div|p|table)[\s>]/i.test(s)) {
              return { tipo: 'html', conteudo: s };
            }
            return { tipo: 'json', conteudo: s };
          }
          return { tipo: 'json-raw', conteudo: texto };
        }
      }

      if (/<(?:html|body|div|p|table)[\s>]/i.test(texto)) {
        return { tipo: 'html', conteudo: texto };
      }
      return { tipo: 'text', conteudo: texto };
    } catch {
      // Tenta próximo endpoint
    }
  }

  throw new Error(`Nenhum endpoint retornou conteúdo para docId=${idDoc}`);
}

async function carregarScriptExterno(src: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Falha ao carregar script: ${src}`));
    (document.head ?? document.documentElement).appendChild(s);
  });
}

async function ocrPdfPaginas(
  pdf: PdfDocumentLike,
  paginasAlvo?: number[],
): Promise<string | Record<number, string>> {
  const g = globalThis as unknown as { Tesseract?: TesseractGlobalLike };
  if (!g.Tesseract) {
    await carregarScriptExterno('https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js');
  }
  if (!g.Tesseract?.createWorker) {
    throw new Error('tesseract.js não disponível');
  }

  const worker = await g.Tesseract.createWorker('por', 1, { logger: () => {} });
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const lista =
      Array.isArray(paginasAlvo) && paginasAlvo.length > 0
        ? paginasAlvo
        : Array.from({ length: pdf.numPages }, (_, idx) => idx + 1);
    const mapa: Record<number, string> = {};

    for (const p of lista) {
      try {
        const page = await pdf.getPage(p);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = Math.min(2.5, 2200 / Math.max(1, vp1.width));
        const viewport = page.getViewport({ scale });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/png');
        const res = await Promise.race([
          worker.recognize(dataUrl),
          new Promise<never>((_, rej) =>
            setTimeout(() => rej(new Error('OCR timeout (90s)')), 90_000),
          ),
        ]);
        const txt = res?.data?.text ?? '';
        if (txt.trim()) mapa[p] = txt.trim();
      } catch {
        // Ignora página com falha individual
      }
    }

    if (paginasAlvo) return mapa;
    const out: string[] = [];
    for (let q = 1; q <= pdf.numPages; q++) {
      out.push(mapa[q] ?? '');
    }
    return out.join('\n\n--- PÁGINA ---\n\n').trim();
  } finally {
    try {
      await worker.terminate();
    } catch {
      // ignore
    }
  }
}

export async function extrairTextoPdfBuffer(
  arrayBuffer: ArrayBuffer,
  habilitarOcr = true,
): Promise<string> {
  const g = globalThis as unknown as { pdfjsLib?: PdfJsLibLike };
  let pdfjsLib = g.pdfjsLib;
  if (!pdfjsLib) {
    await carregarScriptExterno(
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
    );
    pdfjsLib = g.pdfjsLib;
  }
  if (!pdfjsLib) throw new Error('pdf.js não disponível');

  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const paginas: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const linhas: Record<string, Array<{ str: string; x: number }>> = {};
    content.items
      .filter((it) => Boolean(it.str && it.str.trim()))
      .forEach((it) => {
        const y = Math.round(it.transform[5] ?? 0);
        const k =
          Object.keys(linhas).find((key) => Math.abs(Number.parseInt(key, 10) - y) <= 4) ??
          String(y);
        if (!linhas[k]) linhas[k] = [];
        linhas[k]!.push({ str: it.str ?? '', x: Math.round(it.transform[4] ?? 0) });
      });

    paginas.push(
      Object.keys(linhas)
        .map(Number)
        .sort((a, b) => b - a)
        .map((y) =>
          (linhas[String(y)] ?? [])
            .sort((a, b) => a.x - b.x)
            .map((it) => it.str.trim())
            .filter(Boolean)
            .join(' '),
        )
        .join('\n'),
    );
  }

  let texto = paginas.join('\n\n--- PÁGINA ---\n\n').trim();
  if (!habilitarOcr || pdf.numPages <= 0) return texto;

  const charsPorPagina = texto.length / pdf.numPages;
  const fracas: number[] = [];
  for (let f = 0; f < paginas.length; f++) {
    if ((paginas[f] ?? '').trim().length < 100) fracas.push(f + 1);
  }

  if (texto.length < 300 || charsPorPagina < 200) {
    try {
      const ocrTexto = await ocrPdfPaginas(pdf);
      if (typeof ocrTexto === 'string' && ocrTexto.length > texto.length) {
        texto = ocrTexto;
      }
    } catch {
      // OCR opcional
    }
  } else if (fracas.length > 0) {
    try {
      const mapa = await ocrPdfPaginas(pdf, fracas);
      if (mapa && typeof mapa === 'object') {
        for (const pNum of fracas) {
          const tOcr = mapa[pNum];
          const atual = paginas[pNum - 1] ?? '';
          if (tOcr && tOcr.trim().length > atual.trim().length) {
            paginas[pNum - 1] = tOcr;
          }
        }
        texto = paginas.join('\n\n--- PÁGINA ---\n\n').trim();
      }
    } catch {
      // OCR parcial opcional
    }
  }

  return texto;
}

export async function extrairDocumentoApi(
  docId?: string | number | null,
  opts: ExtrairApiOptions = {},
): Promise<ExtracaoDocumentoResultado> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcNum = opts.idProcesso ? Number(opts.idProcesso) : extrairIdProcessoDaUrl();
  if (!idProcNum || !Number.isFinite(idProcNum)) {
    return { sucesso: false, erro: 'ID do processo não encontrado' };
  }
  const idProcesso = String(idProcNum);

  const rawDocId =
    docId !== undefined && docId !== null && String(docId).trim()
      ? String(docId).trim()
      : detectarDocIdNaTela();
  if (!rawDocId) {
    return { sucesso: false, erro: 'doc_id não fornecido e não detectado na tela' };
  }

  let idDocNumerico: string;
  try {
    idDocNumerico = await resolverIdNumericoDocumento(idProcesso, rawDocId, client);
  } catch (e) {
    return { sucesso: false, erro: e instanceof Error ? e.message : String(e) };
  }

  let meta: Record<string, unknown>;
  try {
    const params: Record<string, string> = {};
    if (opts.incluirAnexos) params.incluirAnexos = 'true';
    if (opts.incluirAssinatura) params.incluirAssinatura = 'true';
    const rMeta = await client.request<Record<string, unknown>>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDocNumerico}`,
      { params },
    );
    meta = rMeta.data ?? {};
  } catch (e) {
    return {
      sucesso: false,
      erro: `Erro ao buscar metadados: ${e instanceof Error ? e.message : String(e)}`,
    };
  }

  if (opts.somenteMetadados) {
    return {
      sucesso: true,
      tipo: 'meta-only',
      meta,
      conteudo: '',
      conteudo_bruto: '',
      chars: 0,
    };
  }

  let conteudoRes: ConteudoBrutoApi;
  try {
    conteudoRes = await fetchConteudoDocumentoApi(idProcesso, idDocNumerico);
  } catch (e) {
    return {
      sucesso: false,
      erro: `Erro ao buscar conteúdo: ${e instanceof Error ? e.message : String(e)}`,
    };
  }

  if (conteudoRes.tipo === 'pdf-buffer') {
    let bruto: string;
    try {
      bruto = await extrairTextoPdfBuffer(conteudoRes.conteudo, opts.habilitarOcr !== false);
    } catch (e) {
      return {
        sucesso: true,
        tipo: 'meta-sem-conteudo',
        meta,
        conteudo: '',
        conteudo_bruto: '',
        chars: 0,
        aviso: `PDF obtido mas extração falhou: ${e instanceof Error ? e.message : String(e)}`,
      };
    }
    if (!bruto || bruto.length < 10) {
      return {
        sucesso: true,
        tipo: 'meta-sem-conteudo',
        meta,
        conteudo: '',
        conteudo_bruto: '',
        chars: 0,
        aviso: 'PDF sem texto extraível (possivelmente escaneado/imagem)',
      };
    }
    const cpdf = formatarTextoDocumento(bruto, 'pdf');
    return {
      sucesso: true,
      tipo: 'api-pdf',
      meta,
      conteudo: cpdf,
      conteudo_bruto: bruto,
      chars: cpdf.length,
    };
  }

  const bruto2 =
    conteudoRes.tipo === 'html'
      ? stripHtmlParaTexto(conteudoRes.conteudo)
      : conteudoRes.conteudo;
  if (!bruto2 || bruto2.length < 10) {
    return { sucesso: false, erro: 'Conteúdo extraído está vazio' };
  }
  const c2 = formatarTextoDocumento(bruto2, 'html');
  return {
    sucesso: true,
    tipo: `api-${conteudoRes.tipo}`,
    meta,
    conteudo: c2,
    conteudo_bruto: bruto2,
    chars: c2.length,
  };
}

/**
 * Extração unificada do documento aberto no PJe `/detalhe`:
 * tenta seleção (se solicitada), DOM (HTML-editor / PDF viewer / CKEditor) e fallback via API REST.
 */
export async function extrairTextoDocumentoAberto(
  opts: ExtrairDocumentoAbertoOptions = {},
): Promise<ExtracaoDocumentoResultado> {
  if (opts.preferirApi || opts.docId) {
    const apiRes = await extrairDocumentoApi(opts.docId, opts);
    if (apiRes.sucesso && (apiRes.conteudo_bruto || apiRes.conteudo)) {
      return apiRes;
    }
    if (opts.docId) return apiRes;
  }

  const domRes = await extrairDocumentoDom(opts);
  if (domRes.sucesso) {
    return domRes;
  }

  const apiFallback = await extrairDocumentoApi(opts.docId, opts);
  if (apiFallback.sucesso) {
    return apiFallback;
  }

  return domRes.erro ? domRes : apiFallback;
}
