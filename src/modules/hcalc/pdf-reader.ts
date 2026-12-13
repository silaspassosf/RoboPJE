// Leitor de planilhas PDF / documentos ativos no PJe para o módulo HCalc.
// Portado de 88c540e:Script/calc/BASE/hcalc-pdf.js.

import {
  PDFJS_WORKER_FALLBACK_URL,
  decodificarBase64ParaBytes,
  ehBufferPdf,
  garantirPdfJsLib as garantirPdfJsLibCore,
  garantirTesseractLib as garantirTesseractLibCore,
  limparHtmlParaTexto,
  obterPdfJsLib as obterPdfJsLibCore,
  obterTesseractLib as obterTesseractLibCore,
} from '@/core/docs/leitor-pdf-doc';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  obterXsrfToken,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { extrairLista } from '@/pje-api/processo';
import {
  type ContextoPartesHcalc,
  type ResumoPlanilhaHcalc,
  parseResumoPlanilhaHcalc,
} from './parser';

export interface PdfJsTextItem {
  str?: string;
  transform?: number[];
}

export interface PdfJsPageLike {
  getTextContent: () => Promise<{ items: PdfJsTextItem[] }>;
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void> };
  cleanup?: () => void;
}

export interface PdfJsDocumentLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  destroy?: () => Promise<void> | void;
}

export interface PdfJsLibLike {
  GlobalWorkerOptions?: { workerSrc: string };
  getDocument: (src: { data: Uint8Array; disableWorker?: boolean } | Uint8Array) => {
    promise: Promise<PdfJsDocumentLike>;
    destroy?: () => Promise<void> | void;
  };
}

export interface TesseractLike {
  recognize: (
    image: HTMLCanvasElement | Blob | string,
    lang?: string,
  ) => Promise<{ data?: { text?: string } }>;
}

export interface ResultadoExtracaoPlanilhaPdf {
  texto: string;
  resumo: ResumoPlanilhaHcalc;
  viaOcr: boolean;
  paginas: number;
  idArquivo: string;
  idDocumento?: string;
  origem: 'api-pdf' | 'api-html' | 'upload-pdf' | 'texto';
}

export function obterPdfJsLib(): PdfJsLibLike | null {
  const lib = obterPdfJsLibCore<PdfJsLibLike>();
  if (lib && typeof lib.getDocument === 'function') {
    if (lib.GlobalWorkerOptions) {
      // Sempre re-afirma workerSrc: o PJe nativo carrega pdf.js próprio (ex.: 2.9.x) e pode
      // sobrescrever workerSrc, causando "API version does not match Worker version".
      lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_FALLBACK_URL;
    }
    return lib;
  }
  return null;
}

export function obterTesseractLib(): TesseractLike | null {
  const lib = obterTesseractLibCore<TesseractLike>();
  return lib && typeof lib.recognize === 'function' ? lib : null;
}

function extrairIdDeNomeArquivo(nomeArquivo?: string): string {
  if (!nomeArquivo) return '';
  const m =
    nomeArquivo.match(/Documento_([a-zA-Z0-9]+)/i) ||
    nomeArquivo.match(/([a-f0-9]{7,})/i);
  return m?.[1] ?? '';
}

function reconstruirLinhasPdf(items: PdfJsTextItem[]): string {
  const linhas: Array<{ y: number; partes: Array<{ x: number; str: string }> }> = [];

  for (const item of items) {
    const str = String(item.str ?? '').trim();
    if (!str) continue;
    const x = Array.isArray(item.transform) ? Number(item.transform[4] ?? 0) : 0;
    const y = Array.isArray(item.transform) ? Number(item.transform[5] ?? 0) : 0;

    let linha = linhas.find((l) => Math.abs(l.y - y) <= 3.5);
    if (!linha) {
      linha = { y, partes: [] };
      linhas.push(linha);
    }
    linha.partes.push({ x, str });
  }

  linhas.sort((a, b) => b.y - a.y);
  return linhas
    .map((l) =>
      l.partes
        .sort((a, b) => a.x - b.x)
        .map((p) => p.str)
        .join(' '),
    )
    .join('\n');
}

async function tentarOcrPagina(
  page: PdfJsPageLike,
  tesseract: TesseractLike,
): Promise<string> {
  if (typeof document === 'undefined') return '';
  const viewport = page.getViewport({ scale: 2.0 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  await page.render({ canvasContext: ctx, viewport }).promise;
  const res = await tesseract.recognize(canvas, 'por');
  return String(res?.data?.text ?? '').trim();
}

/**
 * Extrai texto estruturado de um buffer PDF usando `pdfjsLib` (com fallback OCR via `Tesseract`
 * quando o PDF for digitalizado/sem camada de texto e `Tesseract` estiver disponível).
 */
export async function extrairTextoDePdfBuffer(
  buffer: ArrayBuffer | Uint8Array,
  opts: {
    maxPaginas?: number;
    permitirOcr?: boolean;
    pdfjsLib?: PdfJsLibLike | null;
    tesseract?: TesseractLike | null;
  } = {},
): Promise<{ texto: string; viaOcr: boolean; paginas: number }> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const pdfjsCand =
    opts.pdfjsLib ??
    obterPdfJsLib() ??
    (await garantirPdfJsLibCore<PdfJsLibLike>());
  const pdfjs = pdfjsCand && typeof pdfjsCand.getDocument === 'function' ? pdfjsCand : null;
  if (!pdfjs) {
    // Fallback mínimo: tenta ler strings legíveis se não for binário comprimido
    if (!ehBufferPdf(bytes)) {
      return { texto: new TextDecoder('latin1').decode(bytes), viaOcr: false, paginas: 1 };
    }
    throw new Error(
      'pdfjsLib não encontrado no ambiente (window/unsafeWindow). Carregue a planilha manualmente ou verifique o @require do pdf.js.',
    );
  }

  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_FALLBACK_URL;
  }

  let loadingTask: ReturnType<PdfJsLibLike['getDocument']> | null = null;
  let pdf: PdfJsDocumentLike | null = null;
  const paginasTexto: string[] = [];
  let viaOcr = false;

  try {
    try {
      loadingTask = pdfjs.getDocument({ data: bytes.slice(), disableWorker: true });
      pdf = await loadingTask.promise;
    } catch {
      if (loadingTask?.destroy) {
        try {
          await loadingTask.destroy();
        } catch {
          // Silencioso
        }
      }
      loadingTask = pdfjs.getDocument({ data: bytes.slice() });
      pdf = await loadingTask.promise;
    }
    const numPages = pdf.numPages || 1;
    const limite = Math.min(numPages, opts.maxPaginas ?? 15);
    const indices: number[] = [];
    for (let num = 1; num <= limite; num++) indices.push(num);
    if (numPages > limite) indices.push(numPages);

    for (const num of indices) {
      let page: PdfJsPageLike | null = null;
      try {
        page = await pdf.getPage(num);
        const content = await page.getTextContent();
        const textoPag = reconstruirLinhasPdf(content.items || []);
        paginasTexto.push(textoPag);
      } finally {
        try {
          page?.cleanup?.();
        } catch {
          // Silencioso
        }
      }
    }

    let textoFinal = paginasTexto.join('\n\n').trim();

    // Fallback OCR quando texto nativo está ausente ou incompleto
    if (
      opts.permitirOcr !== false &&
      (textoFinal.length < 80 || !/\d+,\d{2}/.test(textoFinal))
    ) {
      const tessCand =
        opts.tesseract ??
        obterTesseractLib() ??
        (await garantirTesseractLibCore<TesseractLike>());
      const tesseract = tessCand && typeof tessCand.recognize === 'function' ? tessCand : null;
      if (tesseract) {
        const ocrPaginas: string[] = [];
        const limiteOcr = Math.min(pdf.numPages || 1, 3);
        for (let num = 1; num <= limiteOcr; num++) {
          let page: PdfJsPageLike | null = null;
          try {
            page = await pdf.getPage(num);
            const ocrTxt = await tentarOcrPagina(page, tesseract);
            if (ocrTxt) ocrPaginas.push(ocrTxt);
          } catch (errOcr) {
            console.warn('[RoboPJE][hcalc] OCR na página falhou:', num, errOcr);
          } finally {
            try {
              page?.cleanup?.();
            } catch {
              // Silencioso
            }
          }
        }
        if (ocrPaginas.length > 0) {
          textoFinal = ocrPaginas.join('\n\n').trim();
          viaOcr = true;
        }
      }
    }

    return {
      texto: textoFinal,
      viaOcr,
      paginas: pdf.numPages || paginasTexto.length,
    };
  } finally {
    if (pdf?.destroy) {
      try {
        await pdf.destroy();
      } catch {
        // Silencioso
      }
    }
    if (loadingTask?.destroy) {
      try {
        await loadingTask.destroy();
      } catch {
        // Silencioso
      }
    }
  }
}

/**
 * Extrai e parseia uma planilha a partir de `File`, `Blob`, `ArrayBuffer`, `Uint8Array` ou texto bruto.
 */
export async function extrairTextoPlanilhaPdf(
  fonte: File | Blob | ArrayBuffer | Uint8Array | string,
  opts: {
    idArquivo?: string;
    peritosConhecidos?: ReadonlyArray<string>;
    contextoPartes?: ContextoPartesHcalc;
    pdfjsLib?: PdfJsLibLike | null;
    tesseract?: TesseractLike | null;
  } = {},
): Promise<ResultadoExtracaoPlanilhaPdf> {
  if (typeof fonte === 'string') {
    const resumo = parseResumoPlanilhaHcalc(fonte, {
      idArquivo: opts.idArquivo,
      peritosConhecidos: opts.peritosConhecidos,
      contextoPartes: opts.contextoPartes,
    });
    return {
      texto: fonte,
      resumo,
      viaOcr: false,
      paginas: 1,
      idArquivo: opts.idArquivo || resumo.idPlanilha || '',
      origem: 'texto',
    };
  }

  let nomeArquivo = '';
  let buffer: ArrayBuffer | Uint8Array;
  if (fonte instanceof ArrayBuffer || fonte instanceof Uint8Array) {
    buffer = fonte;
  } else {
    if ('name' in fonte && typeof fonte.name === 'string') {
      nomeArquivo = fonte.name;
    }
    buffer = await fonte.arrayBuffer();
  }

  const idArquivo = opts.idArquivo || extrairIdDeNomeArquivo(nomeArquivo);
  const { texto, viaOcr, paginas } = await extrairTextoDePdfBuffer(buffer, {
    pdfjsLib: opts.pdfjsLib,
    tesseract: opts.tesseract,
  });
  const resumo = parseResumoPlanilhaHcalc(texto, {
    idArquivo,
    peritosConhecidos: opts.peritosConhecidos,
    contextoPartes: opts.contextoPartes,
  });

  return {
    texto,
    resumo,
    viaOcr,
    paginas,
    idArquivo: idArquivo || resumo.idPlanilha || '',
    origem: 'upload-pdf',
  };
}

function extrairIdDeUrlOuPath(valor: string): string | null {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return null;

  // pdf.js viewer: viewer.html?file=<encoded-url-com-/documentos/id/123>
  if (/[?&]file=/i.test(bruto)) {
    try {
      const u = new URL(bruto, 'https://pje.local');
      const fileParam = u.searchParams.get('file');
      if (fileParam) {
        const inner = extrairIdDeUrlOuPath(decodeURIComponent(fileParam));
        if (inner) return inner;
      }
    } catch {
      // Segue para regex direta
    }
  }

  const mDoc =
    bruto.match(/\/documentos\/id\/([A-Za-z0-9]+)/i) ||
    bruto.match(/\/documento\/([A-Za-z0-9]+)/i) ||
    bruto.match(/[?&](?:documentoId|idDocumento|docId)=([A-Za-z0-9]+)/i);
  return mDoc?.[1]?.trim() || null;
}

function extrairIdDeAtributosElemento(el: Element | null): string | null {
  if (!el) return null;

  const dataAttr =
    el.getAttribute('data-id-documento') ||
    el.getAttribute('data-documento-id') ||
    el.getAttribute('data-id');
  if (dataAttr && /^[A-Za-z0-9]{4,}$/.test(dataAttr.trim())) {
    return dataAttr.trim();
  }

  const elId = (el.getAttribute('id') || '').trim();
  const mIdAttr = elId.match(/^(?:anexo|doc)_([A-Za-z0-9]+)$/i);
  if (mIdAttr?.[1]) return mIdAttr[1].trim();

  const href = el.getAttribute('href') || el.getAttribute('src') || el.getAttribute('data') || '';
  const porHref = extrairIdDeUrlOuPath(href);
  if (porHref) return porHref;

  return null;
}

function extrairIdDeElementoTimeline(el: Element | null): string | null {
  if (!el) return null;

  const porAttr = extrairIdDeAtributosElemento(el);
  if (porAttr) return porAttr;

  const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) {
    // Ex.: "Planilha de Cálculos - 0015c20" ou "Id 0015c20 - Planilha"
    const mFim = txt.match(/\s[-–—]\s([A-Za-z0-9]{6,16})\s*$/);
    if (mFim?.[1] && /\d/.test(mFim[1])) return mFim[1].trim();

    const mInicio = txt.match(/\bId\s*[:#]?\s*([A-Za-z0-9]{5,16})\s*[-–—]/i);
    if (mInicio?.[1]) return mInicio[1].trim();
  }

  return null;
}

function extrairIdDeContainerTimeline(container: Element): string | null {
  // 1. Se existe um anexo explicitamente selecionado dentro deste item, priorize o anexo!
  const anexoSel = container.querySelector(
    'a.tl-documento[id^="anexo_"].selecionado, ' +
      'a.tl-documento[id^="anexo_"].active, ' +
      'a.tl-documento[id^="anexo_"].tl-item-selecionado, ' +
      'a.tl-documento[id^="anexo_"][class*="selecionado"], ' +
      'a.tl-documento[id^="anexo_"][aria-selected="true"], ' +
      'a.tl-documento[id^="anexo_"][aria-current="true"], ' +
      '.tl-item-anexo.selecionado a.tl-documento, ' +
      '.tl-item-anexo.active a.tl-documento, ' +
      '.tl-item-anexo[class*="selecionado"] a.tl-documento, ' +
      '.tl-item-anexo.selecionado, ' +
      '.tl-item-anexo.active, ' +
      '.tl-item-anexo[class*="selecionado"]',
  );
  if (anexoSel) {
    const idAnexo =
      extrairIdDeAtributosElemento(anexoSel) ||
      extrairIdDeElementoTimeline(anexoSel.querySelector('a.tl-documento')) ||
      extrairIdDeElementoTimeline(anexoSel);
    if (idAnexo) return idAnexo;
  }

  // 2. Atributos diretos do container (sem cair em textContent antes de inspecionar o link principal)
  const porAttrContainer = extrairIdDeAtributosElemento(container);
  if (porAttrContainer) return porAttrContainer;

  // 3. Filhos diretos de identificação do documento principal
  const candidatos = container.querySelectorAll(
    '[data-id-documento], ' +
      'a.tl-documento:not([target="_blank"]):not([id^="anexo_"]), ' +
      'a.tl-documento:not([id^="anexo_"]), ' +
      'a.tl-documento, ' +
      '[id^="doc_"], ' +
      'mat-checkbox[id^="doc_"]',
  );
  for (const cand of Array.from(candidatos)) {
    const id = extrairIdDeElementoTimeline(cand);
    if (id) return id;
  }

  return extrairIdDeElementoTimeline(container);
}

export function detectarIdDocumentoAtivoDom(doc: Document = document): string | null {
  // 1. Anexo explicitamente selecionado na timeline (prioridade alta: no PJe o pai também fica ativo)
  const seletoresAnexoSel = [
    'a.tl-documento[id^="anexo_"].tl-item-selecionado',
    'a.tl-documento[id^="anexo_"].selecionado',
    'a.tl-documento[id^="anexo_"].active',
    'a.tl-documento[id^="anexo_"][class*="selecionado"]',
    'a.tl-documento[id^="anexo_"][aria-selected="true"]',
    'a.tl-documento[id^="anexo_"][aria-current="true"]',
    '.tl-item-anexo.tl-item-selecionado a.tl-documento',
    '.tl-item-anexo.selecionado a.tl-documento',
    '.tl-item-anexo.active a.tl-documento',
    '.tl-item-anexo[class*="selecionado"] a.tl-documento',
    '.tl-item-anexo[aria-selected="true"] a.tl-documento',
    '.tl-item-anexo[style*="rgb(255, 247, 214)"] a.tl-documento',
    '.tl-item-anexo[style*="#fff7d6" i] a.tl-documento',
    '.tl-item-anexo.tl-item-selecionado',
    '.tl-item-anexo.selecionado',
    '.tl-item-anexo.active',
    '.tl-item-anexo[class*="selecionado"]',
    '.tl-item-anexo[aria-selected="true"]',
    '.tl-item-anexo[style*="rgb(255, 247, 214)"]',
    '.tl-item-anexo[style*="#fff7d6" i]',
  ];
  for (const sel of seletoresAnexoSel) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    const id =
      extrairIdDeAtributosElemento(el) ||
      extrairIdDeElementoTimeline(el.querySelector('a.tl-documento')) ||
      extrairIdDeElementoTimeline(el);
    if (id) return id;
  }

  // 2. Cabeçalho do visualizador do documento aberto no PJe-KZ
  //    Ex.: <mat-card-title>Id 0015c20 - Planilha de Cálculos</mat-card-title>
  const titulosCabecalho = doc.querySelectorAll<HTMLElement>(
    'pje-cabecalho-documento mat-card-title, ' +
      '.cabecalho-conteudo .mat-card-title, ' +
      'pje-documento-html mat-card-title, ' +
      'pje-visualizador-documento mat-card-title, ' +
      'mat-card-title, ' +
      '.mat-card-title, ' +
      'pje-documento-detalhes, ' +
      '.cabecalho-documento, ' +
      '.documento-titulo, ' +
      'pje-visualizador-documento',
  );
  for (const t of Array.from(titulosCabecalho)) {
    const txt = (t.textContent || '').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    const mTitulo =
      txt.match(/\bId\s*[:#]?\s*([A-Za-z0-9]{5,16})\s*[-–—]/i) ||
      txt.match(/N[úu]mero\s+do\s+documento\s*[:#]?\s*([A-Za-z0-9]{5,16})/i) ||
      txt.match(/\bID\s*[:#]?\s*([a-f0-9]{7,}|\d{6,})\b/i);
    if (mTitulo?.[1]) return mTitulo[1].trim();
  }

  // 3. Item selecionado/destacado na timeline (PJe-KZ Angular + PJeTools + legado)
  const seletoresItemTimeline = [
    'li.tl-item-container.tl-item-selecionado',
    'li.tl-item-container.selecionado',
    'li.tl-item-container.active',
    'li.tl-item-container[class*="selecionado"]',
    'li.tl-item-container.pjetools-destaque',
    'li.tl-item-container[aria-selected="true"]',
    'li.tl-item-container[aria-current="true"]',
    'li.tl-item-container[style*="rgb(255, 247, 214)"]',
    'li.tl-item-container[style*="#fff7d6" i]',
    'li.tl-item-container mat-card.selecionado',
    'li.tl-item-container mat-card.active',
    'li.tl-item-container mat-card[class*="selecionado"]',
    'a.tl-documento.tl-item-selecionado',
    'a.tl-documento.selecionado',
    'a.tl-documento.active',
    'a.tl-documento[class*="selecionado"]',
    '.timeline-item.selecionado',
    '.timeline-item.ativo',
    'mat-card.selecionado',
  ];
  for (const sel of seletoresItemTimeline) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    const container = el.closest('li.tl-item-container, .timeline-item') ?? el;
    const id = extrairIdDeContainerTimeline(container);
    if (id) return id;
  }

  // 4. Visualizador embarcado (iframe / embed / object / pje-documento-html / pdf.js viewer)
  const seletoresViewer = [
    'pje-documento-visualizacao [data-id-documento]',
    'pje-documento-html [data-id-documento]',
    'pje-documento-visualizacao[data-id-documento]',
    'pje-documento-html[data-id-documento]',
    'iframe[src*="/documentos/id/"]',
    'iframe[src*="/documento/"]',
    'iframe[src*="viewer.html"]',
    'embed[src*="/documentos/id/"]',
    'embed[src*="/documento/"]',
    'object[data*="/documentos/id/"]',
    'object[data*="/documento/"]',
  ];
  for (const sel of seletoresViewer) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const id = extrairIdDeElementoTimeline(el);
    if (id) return id;
  }

  // 5. Parâmetro ou caminho na URL (?documentoId=, ?idDocumento=, ?docId=, /documento/{id})
  if (typeof window !== 'undefined' && window.location) {
    const porUrl = extrairIdDeUrlOuPath(window.location.href);
    if (porUrl) return porUrl;
  }

  // 6. Fallback: span "Número do documento: 123456" no corpo/visualizador
  const spans = doc.querySelectorAll<HTMLElement>(
    'pje-documento-html span, pje-cabecalho-documento span, span',
  );
  for (const sp of Array.from(spans)) {
    const txt = sp.textContent || '';
    if (!txt.includes('Número do documento:') && !txt.includes('Numero do documento:')) continue;
    const m = txt.match(/N[úu]mero\s+do\s+documento\s*:\s*([A-Za-z0-9]{5,16})/i);
    if (m?.[1]) return m[1].trim();
  }

  return null;
}

function limparHtmlPreservandoLinhas(html: string): string {
  if (!html) return '';
  // Preserva separação de células e quebras de linha em tabelas PJe-Calc HTML
  const comQuebras = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/(?:td|th)>\s*<(?:td|th)\b[^>]*>/gi, ' | ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:tr|p|div|li|h[1-6]|section|article|header|footer|table)>/gi, '\n');

  const texto = limparHtmlParaTexto(comQuebras);
  return texto
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function achatarTimelineComAnexos(itens: ReadonlyArray<Record<string, unknown>>): Record<string, unknown>[] {
  const saida: Record<string, unknown>[] = [];
  const visitar = (lista: ReadonlyArray<unknown>): void => {
    for (const raw of lista) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      saida.push(item);
      if (Array.isArray(item.anexos) && item.anexos.length > 0) {
        visitar(item.anexos);
      }
      if (Array.isArray(item.documentosAnexos) && item.documentosAnexos.length > 0) {
        visitar(item.documentosAnexos);
      }
    }
  };
  visitar(itens);
  return saida;
}

function itemEhCandidatoPlanilha(it: Record<string, unknown>): boolean {
  const texto = normalizarTexto(
    `${it.titulo ?? ''} ${it.tipo ?? ''} ${it.descricao ?? ''} ${it.nome ?? ''}`,
  );
  return (
    texto.includes('planilha') ||
    texto.includes('calculo') ||
    texto.includes('pjecalc') ||
    texto.includes('liquidac') ||
    (texto.includes('laudo') && texto.includes('contab'))
  );
}

interface DocumentoTimelineResolvido {
  idNumerico: string;
  uid: string;
}

async function buscarTimelineFlatApi(
  pid: number,
  client: PjeApiClient,
): Promise<Record<string, unknown>[]> {
  try {
    const tlRes = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${pid}/timeline`,
      {
        params: {
          somenteDocumentosAssinados: 'false',
          buscarMovimentos: 'false',
          buscarDocumentos: 'true',
        },
      },
    );
    const lista = extrairLista<Record<string, unknown>>(tlRes.data);
    if (lista.length > 0) return achatarTimelineComAnexos(lista);
  } catch {
    // Tenta fallback com somenteDocumentosAssinados=true
  }

  try {
    const tlRes = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${pid}/timeline`,
      { params: { somenteDocumentosAssinados: 'true' } },
    );
    return achatarTimelineComAnexos(extrairLista<Record<string, unknown>>(tlRes.data));
  } catch {
    return [];
  }
}

async function resolverDocumentoNaTimelineApi(
  pid: number,
  idOuUid: string | null,
  client: PjeApiClient,
): Promise<DocumentoTimelineResolvido | null> {
  const alvo = (idOuUid ?? '').trim();
  const alvoLower = alvo.toLowerCase();

  const allDocs = await buscarTimelineFlatApi(pid, client);

  if (alvo) {
    const match = allDocs.find((d) => {
      const id = String(d.id ?? '').trim();
      const idDoc = String(d.idDocumento ?? '').trim();
      const uid = String(d.idUnicoDocumento ?? '').trim().toLowerCase();
      const cod = String(d.codigoDocumento ?? '').trim().toLowerCase();
      const num = String(d.numeroDocumento ?? '').trim().toLowerCase();
      return (
        id === alvo ||
        idDoc === alvo ||
        uid === alvoLower ||
        cod === alvoLower ||
        num === alvoLower ||
        (alvoLower.length >= 6 && (uid.includes(alvoLower) || num.includes(alvoLower)))
      );
    });

    if (match) {
      const idNumerico = String(match.id ?? match.idDocumento ?? alvo).trim();
      const uid = String(match.idUnicoDocumento ?? match.codigoDocumento ?? alvo).trim();
      return { idNumerico, uid };
    }

    // Se já é numérico (ou a timeline não pôde ser carregada), tenta usar diretamente
    return { idNumerico: alvo, uid: alvo };
  }

  // Sem documento selecionado no DOM: procura a planilha mais recente (incluindo anexos!)
  const candidatos = allDocs.filter(itemEhCandidatoPlanilha);
  const cand =
    candidatos.find((c) => {
      const ext = String(c.extensao ?? c.mimeType ?? c.tipoArquivo ?? '').toLowerCase();
      return ext.includes('pdf');
    }) ?? candidatos[0];

  if (!cand) return null;
  const idNumerico = String(cand.id ?? cand.idDocumento ?? cand.idUnicoDocumento ?? '').trim();
  if (!idNumerico) return null;
  const uid = String(cand.idUnicoDocumento ?? cand.codigoDocumento ?? idNumerico).trim();
  return { idNumerico, uid };
}

/**
 * Lê o documento ativo (ou `idDocumento` explícito — aceitando tanto `id` numérico quanto
 * `idUnicoDocumento` hexadecimal de 7 chars, inclusive anexos) via API do PJe
 * (`/pje-comum-api/api/processos/id/{id}/documentos/id/{idDoc}/conteudo` com fallback `/binario`),
 * suportando PDF binário (via `pdfjsLib` + fallback OCR), JSON com `conteudoBase64` ou HTML.
 */
export async function lerDocumentoAtivoHcalcApi(opts: {
  idProcesso?: number | null;
  idDocumento?: string | number | null;
  client?: PjeApiClient;
  peritosConhecidos?: ReadonlyArray<string>;
  contextoPartes?: ContextoPartesHcalc;
  fetchFn?: typeof fetch;
  doc?: Document;
  pdfjsLib?: PdfJsLibLike | null;
  tesseract?: TesseractLike | null;
}): Promise<ResultadoExtracaoPlanilhaPdf | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid =
    opts.idProcesso && Number.isFinite(Number(opts.idProcesso)) && Number(opts.idProcesso) > 0
      ? Number(opts.idProcesso)
      : extrairIdProcessoDaUrl();

  if (!pid) return null;

  const idDetectado =
    opts.idDocumento !== undefined && opts.idDocumento !== null && String(opts.idDocumento).trim()
      ? String(opts.idDocumento).trim()
      : detectarIdDocumentoAtivoDom(opts.doc ?? (typeof document !== 'undefined' ? document : undefined));

  const resolvido = await resolverDocumentoNaTimelineApi(pid, idDetectado, client);
  if (!resolvido || !resolvido.idNumerico) return null;

  const { idNumerico, uid } = resolvido;
  const idArquivoFinal = uid || idNumerico;

  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pje.trt2.jus.br';

  const headers: Record<string, string> = {
    Accept: 'application/pdf, application/json, text/html, */*',
    'X-Grau-Instancia': '1',
  };
  const xsrf = obterXsrfToken();
  if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;

  const fetcher = opts.fetchFn ?? fetch;
  const endpoints = [
    `${baseUrl}/pje-comum-api/api/processos/id/${pid}/documentos/id/${encodeURIComponent(idNumerico)}/conteudo`,
    `${baseUrl}/pje-comum-api/api/processos/id/${pid}/documentos/id/${encodeURIComponent(idNumerico)}/binario`,
  ];

  let respOk: Response | null = null;
  let bytes: Uint8Array | null = null;
  let ultimoStatus = 0;

  for (const url of endpoints) {
    try {
      const resp = await fetcher(url, {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      ultimoStatus = resp.status;
      if (!resp.ok) continue;
      const buf = await resp.arrayBuffer();
      if (buf && buf.byteLength > 0) {
        respOk = resp;
        bytes = new Uint8Array(buf);
        break;
      }
    } catch {
      // Tenta próximo endpoint
    }
  }

  if (!respOk || !bytes) {
    throw new Error(
      `Falha ao baixar documento #${idArquivoFinal} (id=${idNumerico}, HTTP ${ultimoStatus || 'erro de rede'}).`,
    );
  }

  const ct = (respOk.headers.get('content-type') || '').toLowerCase();

  // 1. PDF binário direto (validado pelos magic bytes %PDF ou Content-Type)
  if (ehBufferPdf(bytes) || ct.includes('application/pdf')) {
    const { texto, viaOcr, paginas } = await extrairTextoDePdfBuffer(bytes, {
      pdfjsLib: opts.pdfjsLib,
      tesseract: opts.tesseract,
    });
    const resumo = parseResumoPlanilhaHcalc(texto, {
      idArquivo: idArquivoFinal,
      peritosConhecidos: opts.peritosConhecidos,
      contextoPartes: opts.contextoPartes,
    });
    return {
      texto,
      resumo,
      viaOcr,
      paginas,
      idArquivo: idArquivoFinal,
      idDocumento: idNumerico,
      origem: 'api-pdf',
    };
  }

  // 2. Decodifica como texto para inspeção JSON (base64 PDF / HTML) ou HTML direto
  const rawText = new TextDecoder('utf-8').decode(bytes);
  let textoHtml = rawText;

  if (ct.includes('application/json') || rawText.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const b64 =
        (typeof parsed.conteudoBase64 === 'string' && parsed.conteudoBase64) ||
        (typeof parsed.arquivoBase64 === 'string' && parsed.arquivoBase64) ||
        (typeof parsed.binario === 'string' && parsed.binario) ||
        '';
      if (b64) {
        const pdfBytes = decodificarBase64ParaBytes(b64);
        if (ehBufferPdf(pdfBytes)) {
          const { texto, viaOcr, paginas } = await extrairTextoDePdfBuffer(pdfBytes, {
            pdfjsLib: opts.pdfjsLib,
            tesseract: opts.tesseract,
          });
          const resumo = parseResumoPlanilhaHcalc(texto, {
            idArquivo: idArquivoFinal,
            peritosConhecidos: opts.peritosConhecidos,
            contextoPartes: opts.contextoPartes,
          });
          return {
            texto,
            resumo,
            viaOcr,
            paginas,
            idArquivo: idArquivoFinal,
            idDocumento: idNumerico,
            origem: 'api-pdf',
          };
        }
      }

      const conteudo = parsed.conteudo ?? parsed.conteudoHtml ?? parsed.html;
      if (typeof conteudo === 'string') {
        textoHtml = conteudo;
      }
    } catch {
      // Segue com texto bruto
    }
  }

  const textoLimpo = /<[a-z][\s\S]*>/i.test(textoHtml)
    ? limparHtmlPreservandoLinhas(textoHtml)
    : textoHtml.trim();
  const resumo = parseResumoPlanilhaHcalc(textoLimpo, {
    idArquivo: idArquivoFinal,
    peritosConhecidos: opts.peritosConhecidos,
    contextoPartes: opts.contextoPartes,
  });

  return {
    texto: textoLimpo,
    resumo,
    viaOcr: false,
    paginas: 1,
    idArquivo: idArquivoFinal,
    idDocumento: idNumerico,
    origem: 'api-html',
  };
}

/**
 * Baixa um documento do PJe (`/conteudo` com fallback `/binario`) e extrai o texto
 * (PDF via `pdfjsLib` sem OCR, ou HTML/JSON), com limite opcional de páginas.
 */
export async function lerTextoDocumentoHcalcApi(
  idProcesso: number,
  idDocumento: string | number,
  opts: {
    maxPaginas?: number;
    fetchFn?: typeof fetch;
    pdfjsLib?: PdfJsLibLike | null;
  } = {},
): Promise<string> {
  const pid = Number(idProcesso);
  const idDocStr = String(idDocumento ?? '').trim();
  if (!Number.isFinite(pid) || pid <= 0 || !idDocStr) return '';

  const baseUrl =
    typeof window !== 'undefined' &&
    window.location?.origin &&
    /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : 'https://pje.trt2.jus.br';

  const headers: Record<string, string> = {
    Accept: 'application/pdf, application/json, text/html, */*',
    'X-Grau-Instancia': '1',
  };
  const xsrf = obterXsrfToken();
  if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;

  const fetcher = opts.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetcher) return '';

  const endpoints = [
    `${baseUrl}/pje-comum-api/api/processos/id/${pid}/documentos/id/${encodeURIComponent(idDocStr)}/conteudo`,
    `${baseUrl}/pje-comum-api/api/processos/id/${pid}/documentos/id/${encodeURIComponent(idDocStr)}/binario`,
  ];

  let respOk: Response | null = null;
  let bytes: Uint8Array | null = null;

  for (const url of endpoints) {
    try {
      const resp = await fetcher(url, {
        method: 'GET',
        credentials: 'include',
        headers,
      });
      if (!resp.ok) continue;
      const buf = await resp.arrayBuffer();
      if (buf && buf.byteLength > 0) {
        respOk = resp;
        bytes = new Uint8Array(buf);
        break;
      }
    } catch {
      // Tenta próximo endpoint
    }
  }

  if (!respOk || !bytes) return '';

  try {
    const contentType = String(respOk.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/pdf') || ehBufferPdf(bytes)) {
      const res = await extrairTextoDePdfBuffer(bytes, {
        maxPaginas: opts.maxPaginas,
        permitirOcr: false,
        pdfjsLib: opts.pdfjsLib,
      });
      return res.texto || '';
    }

    const textoBruto = new TextDecoder('utf-8').decode(bytes);
    if (contentType.includes('application/json') || textoBruto.trim().startsWith('{')) {
      try {
        const json = JSON.parse(textoBruto) as Record<string, unknown>;
        const b64 = String(
          json.conteudoBase64 ?? json.binario ?? json.pdfBase64 ?? json.arquivoBase64 ?? '',
        ).trim();
        if (b64) {
          const decoded = decodificarBase64ParaBytes(b64);
          if (ehBufferPdf(decoded)) {
            const res = await extrairTextoDePdfBuffer(decoded, {
              maxPaginas: opts.maxPaginas,
              permitirOcr: false,
              pdfjsLib: opts.pdfjsLib,
            });
            return res.texto || '';
          }
          return limparHtmlParaTexto(new TextDecoder('utf-8').decode(decoded));
        }
        const conteudoTexto = String(json.conteudo ?? json.texto ?? json.html ?? '').trim();
        if (conteudoTexto) return limparHtmlParaTexto(conteudoTexto);
      } catch {
        // Fallback texto bruto
      }
    }

    return limparHtmlParaTexto(textoBruto);
  } catch {
    return '';
  }
}

/**
 * Baixa um documento do PJe (`/conteudo` com fallback `/binario`) e extrai apenas o texto
 * da 1ª página (PDF via `pdfjsLib` sem OCR, ou HTML/JSON), para inspeção rápida de contexto
 * (ex.: identificar qual parte está interpondo um recurso quando a timeline vem com `tipoPolo: "Advogado"`).
 */
export async function lerPrimeiraPaginaDocumentoHcalcApi(
  idProcesso: number,
  idDocumento: string | number,
  opts: {
    fetchFn?: typeof fetch;
    pdfjsLib?: PdfJsLibLike | null;
  } = {},
): Promise<string> {
  return lerTextoDocumentoHcalcApi(idProcesso, idDocumento, {
    ...opts,
    maxPaginas: 1,
  });
}

/**
 * Fallback interativo: abre diálogo para arrastar/selecionar um PDF local de planilha PJe-Calc
 * ou colar o texto da planilha diretamente.
 */
export function abrirDialogCarregarPlanilha(opts: {
  peritosConhecidos?: ReadonlyArray<string>;
  contextoPartes?: ContextoPartesHcalc;
  titulo?: string;
} = {}): Promise<ResultadoExtracaoPlanilhaPdf | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);

  return new Promise((resolve) => {
    const DIALOG_ID = 'robopje-hcalc-upload-dialog';
    document.getElementById(DIALOG_ID)?.remove();

    const backdrop = document.createElement('div');
    backdrop.id = DIALOG_ID;
    backdrop.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(15,23,42,0.62)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px',
      'font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif',
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'width:500px',
      'max-width:95vw',
      'background:#ffffff',
      'color:#0f172a',
      'border-radius:12px',
      'box-shadow:0 24px 60px rgba(15,23,42,0.45)',
      'overflow:hidden',
      'border:1px solid #cbd5e1',
    ].join(';');

    card.innerHTML = `
      <div style="background:#6d28d9;color:#fff;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;">
        <strong style="font-size:14px;">🧮 ${opts.titulo || 'Carregar Planilha PJe-Calc (PDF ou Texto)'}</strong>
        <button type="button" data-close style="background:transparent;border:none;color:#fff;font-size:16px;cursor:pointer;">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:12px;font-size:12.5px;">
        <div data-dropzone style="border:2px dashed #8b5cf6;border-radius:10px;padding:22px 14px;text-align:center;background:#f5f3ff;cursor:pointer;transition:background .15s ease;">
          <div style="font-size:24px;margin-bottom:6px;">📄</div>
          <div style="font-weight:700;color:#4c1d95;">Arraste a planilha PDF aqui ou clique para selecionar</div>
          <div style="font-size:11px;color:#6d28d9;margin-top:4px;">Suporta PDF PJe-Calc (com fallback OCR via Tesseract se digitalizado)</div>
          <input type="file" data-file-input accept=".pdf,.txt" style="display:none;">
        </div>
        <div style="display:flex;align-items:center;gap:8px;color:#64748b;font-size:11px;">
          <span style="flex:1;height:1px;background:#e2e8f0;"></span>
          <span>ou cole o texto da planilha</span>
          <span style="flex:1;height:1px;background:#e2e8f0;"></span>
        </div>
        <textarea data-texto-manual rows="5" placeholder="Cole aqui o resumo da planilha (VERBAS, FGTS, INSS, CUSTAS, Data Liquidação...)" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #cbd5e1;border-radius:6px;font:12px/1.4 monospace;resize:vertical;"></textarea>
        <div data-status style="display:none;padding:8px 10px;border-radius:6px;font-size:12px;"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" data-cancel style="padding:7px 12px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:6px;font-weight:600;cursor:pointer;">Cancelar</button>
          <button type="button" data-usar-texto style="padding:7px 14px;background:#6d28d9;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">Processar Texto</button>
        </div>
      </div>
    `;

    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    const dropzone = card.querySelector<HTMLElement>('[data-dropzone]')!;
    const fileInput = card.querySelector<HTMLInputElement>('[data-file-input]')!;
    const textoManual = card.querySelector<HTMLTextAreaElement>('[data-texto-manual]')!;
    const statusEl = card.querySelector<HTMLElement>('[data-status]')!;
    const btnTexto = card.querySelector<HTMLButtonElement>('[data-usar-texto]')!;

    const finalizar = (res: ResultadoExtracaoPlanilhaPdf | null) => {
      backdrop.remove();
      resolve(res);
    };

    const setStatus = (msg: string, erro = false) => {
      statusEl.textContent = msg;
      statusEl.style.display = msg ? 'block' : 'none';
      statusEl.style.background = erro ? '#fef2f2' : '#eff6ff';
      statusEl.style.color = erro ? '#b91c1c' : '#1d4ed8';
      statusEl.style.border = erro ? '1px solid #fecaca' : '1px solid #bfdbfe';
    };

    const processarArquivo = async (file: File) => {
      setStatus(`Lendo "${file.name}"...`);
      try {
        const res = await extrairTextoPlanilhaPdf(file, {
          peritosConhecidos: opts.peritosConhecidos,
          contextoPartes: opts.contextoPartes,
        });
        finalizar(res);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err), true);
      }
    };

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      dropzone.style.background = '#ede9fe';
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.style.background = '#f5f3ff';
    });
    dropzone.addEventListener('drop', (ev) => {
      ev.preventDefault();
      dropzone.style.background = '#f5f3ff';
      const file = ev.dataTransfer?.files?.[0];
      if (file) void processarArquivo(file);
    });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) void processarArquivo(file);
    });

    btnTexto.addEventListener('click', async () => {
      const txt = textoManual.value.trim();
      if (!txt) {
        setStatus('Selecione um PDF ou cole o texto da planilha.', true);
        return;
      }
      const res = await extrairTextoPlanilhaPdf(txt, {
        peritosConhecidos: opts.peritosConhecidos,
        contextoPartes: opts.contextoPartes,
      });
      finalizar(res);
    });

    card.querySelector('[data-close]')?.addEventListener('click', () => finalizar(null));
    card.querySelector('[data-cancel]')?.addEventListener('click', () => finalizar(null));
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) finalizar(null);
    });
  });
}
