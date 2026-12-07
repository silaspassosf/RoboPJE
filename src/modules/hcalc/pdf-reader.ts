// Leitor de planilhas PDF / documentos ativos no PJe para o módulo HCalc.
// Portado de 88c540e:Script/calc/BASE/hcalc-pdf.js.

import { PjeApiClient, extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { extrairLista } from '@/pje-api/processo';
import { type ResumoPlanilhaHcalc, parseResumoPlanilhaHcalc } from './parser';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;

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
  getDocument: (src: { data: Uint8Array } | Uint8Array) => {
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

const PDFJS_WORKER_CDN =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

export function obterPdfJsLib(): PdfJsLibLike | null {
  const candidatos: Array<unknown> = [];
  if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
    candidatos.push(unsafeWindow.pdfjsLib);
  }
  if (typeof window !== 'undefined') {
    candidatos.push((window as unknown as Record<string, unknown>).pdfjsLib);
  }
  candidatos.push((globalThis as unknown as Record<string, unknown>).pdfjsLib);

  for (const cand of candidatos) {
    if (cand && typeof (cand as PdfJsLibLike).getDocument === 'function') {
      const lib = cand as PdfJsLibLike;
      if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_CDN;
      }
      return lib;
    }
  }
  return null;
}

export function obterTesseractLib(): TesseractLike | null {
  const candidatos: Array<unknown> = [];
  if (typeof unsafeWindow !== 'undefined' && unsafeWindow) {
    candidatos.push(unsafeWindow.Tesseract);
  }
  if (typeof window !== 'undefined') {
    candidatos.push((window as unknown as Record<string, unknown>).Tesseract);
  }
  candidatos.push((globalThis as unknown as Record<string, unknown>).Tesseract);

  for (const cand of candidatos) {
    if (cand && typeof (cand as TesseractLike).recognize === 'function') {
      return cand as TesseractLike;
    }
  }
  return null;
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

function stripHtmlParaTexto(html: string): string {
  if (typeof document !== 'undefined') {
    const div = document.createElement('div');
    div.innerHTML = html;
    return (div.innerText || div.textContent || '').trim();
  }
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  const pdfjs = opts.pdfjsLib ?? obterPdfJsLib();
  if (!pdfjs) {
    // Fallback mínimo: tenta ler strings legíveis se não for binário comprimido
    const decodificado = new TextDecoder('latin1').decode(bytes);
    if (!decodificado.startsWith('%PDF')) {
      return { texto: decodificado, viaOcr: false, paginas: 1 };
    }
    throw new Error(
      'pdfjsLib não encontrado no ambiente (window/unsafeWindow). Carregue a planilha manualmente ou verifique o @require do pdf.js.',
    );
  }

  let loadingTask: ReturnType<PdfJsLibLike['getDocument']> | null = null;
  let pdf: PdfJsDocumentLike | null = null;
  const paginasTexto: string[] = [];
  let viaOcr = false;

  try {
    loadingTask = pdfjs.getDocument({ data: bytes });
    pdf = await loadingTask.promise;
    const totalPaginas = Math.min(pdf.numPages || 1, opts.maxPaginas ?? 12);

    for (let num = 1; num <= totalPaginas; num++) {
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
    const tesseract = opts.permitirOcr === false ? null : (opts.tesseract ?? obterTesseractLib());

    // Fallback OCR quando texto nativo está ausente ou incompleto
    if (tesseract && (textoFinal.length < 80 || !/\d+,\d{2}/.test(textoFinal))) {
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
    pdfjsLib?: PdfJsLibLike | null;
    tesseract?: TesseractLike | null;
  } = {},
): Promise<ResultadoExtracaoPlanilhaPdf> {
  if (typeof fonte === 'string') {
    const resumo = parseResumoPlanilhaHcalc(fonte, {
      idArquivo: opts.idArquivo,
      peritosConhecidos: opts.peritosConhecidos,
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

export function detectarIdDocumentoAtivoDom(doc: Document = document): string | null {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const paramDoc = params.get('documentoId') || params.get('idDocumento');
    if (paramDoc && paramDoc.trim()) return paramDoc.trim();
  }

  const seletores = [
    '.timeline-item.selecionado [data-id-documento]',
    '.timeline-item.ativo [data-id-documento]',
    'pje-documento-visualizacao [data-id-documento]',
    'mat-card.selecionado [data-id-documento]',
    'iframe[src*="/documentos/id/"]',
    'embed[src*="/documentos/id/"]',
    'object[data*="/documentos/id/"]',
  ];

  for (const sel of seletores) {
    const el = doc.querySelector<HTMLElement>(sel);
    if (!el) continue;
    const attr = el.getAttribute('data-id-documento');
    if (attr && attr.trim()) return attr.trim();
    const src = el.getAttribute('src') || el.getAttribute('data') || '';
    const m = src.match(/\/documentos\/id\/([^/?#]+)/i);
    if (m?.[1]) return m[1];
  }

  // Tenta extrair ID do cabeçalho do visualizador (ex.: "ID a1b2c3d")
  const cabecalhoDoc = doc.querySelector<HTMLElement>(
    'pje-documento-detalhes, .cabecalho-documento, .documento-titulo, pje-visualizador-documento',
  );
  if (cabecalhoDoc?.textContent) {
    const m = cabecalhoDoc.textContent.match(/\bID\s*[:#]?\s*([a-f0-9]{7,}|\d{6,})\b/i);
    if (m?.[1]) return m[1];
  }

  return null;
}

function obterXsrfCookie(): string {
  if (typeof document === 'undefined') return '';
  const hit = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.toLowerCase().startsWith('xsrf-token='));
  return hit ? decodeURIComponent(hit.split('=').slice(1).join('=')) : '';
}

/**
 * Lê o documento ativo (ou `idDocumento` explícito) via API do PJe
 * (`/pje-comum-api/api/processos/id/{id}/documentos/id/{idDoc}/conteudo`),
 * suportando PDF binário (via `pdfjsLib` + fallback OCR) ou HTML/JSON.
 */
export async function lerDocumentoAtivoHcalcApi(opts: {
  idProcesso?: number | null;
  idDocumento?: string | number | null;
  client?: PjeApiClient;
  peritosConhecidos?: ReadonlyArray<string>;
  fetchFn?: typeof fetch;
}): Promise<ResultadoExtracaoPlanilhaPdf | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid =
    opts.idProcesso && Number.isFinite(Number(opts.idProcesso)) && Number(opts.idProcesso) > 0
      ? Number(opts.idProcesso)
      : extrairIdProcessoDaUrl();

  if (!pid) return null;

  let idDoc = opts.idDocumento ? String(opts.idDocumento).trim() : detectarIdDocumentoAtivoDom();

  // Se não há documento ativo explícito, tenta localizar a planilha mais recente na timeline
  if (!idDoc) {
    try {
      const tlRes = await client.request<unknown>(
        `/pje-comum-api/api/processos/id/${pid}/timeline`,
        { params: { somenteDocumentosAssinados: 'true' } },
      );
      const itens = extrairLista<Record<string, unknown>>(tlRes.data);
      const cand = itens.find((it) => {
        const tit = String(it.titulo ?? it.tipo ?? it.descricao ?? '').toLowerCase();
        return (
          tit.includes('planilha') ||
          tit.includes('calculo') ||
          tit.includes('cálculo') ||
          tit.includes('pjecalc') ||
          tit.includes('liquidac') ||
          tit.includes('liquidaç')
        );
      });
      if (cand) {
        idDoc = String(cand.id ?? cand.idDocumento ?? cand.idUnicoDocumento ?? '').trim() || null;
      }
    } catch {
      // Silencioso — cairá no fallback de upload manual
    }
  }

  if (!idDoc) return null;

  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pje.trt2.jus.br';
  const url = `${baseUrl}/pje-comum-api/api/processos/id/${pid}/documentos/id/${encodeURIComponent(idDoc)}/conteudo`;

  const headers: Record<string, string> = {
    Accept: 'application/pdf, application/json, text/html, */*',
    'X-Grau-Instancia': '1',
  };
  const xsrf = obterXsrfCookie();
  if (xsrf) headers['X-XSRF-TOKEN'] = xsrf;

  const fetcher = opts.fetchFn ?? fetch;
  const resp = await fetcher(url, {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (!resp.ok) {
    throw new Error(`Falha ao baixar documento #${idDoc} (HTTP ${resp.status}).`);
  }

  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/pdf') || ct.includes('octet-stream')) {
    const buf = await resp.arrayBuffer();
    const { texto, viaOcr, paginas } = await extrairTextoDePdfBuffer(buf);
    const resumo = parseResumoPlanilhaHcalc(texto, {
      idArquivo: idDoc,
      peritosConhecidos: opts.peritosConhecidos,
    });
    return {
      texto,
      resumo,
      viaOcr,
      paginas,
      idArquivo: idDoc,
      idDocumento: idDoc,
      origem: 'api-pdf',
    };
  }

  const rawText = await resp.text();
  if (rawText.startsWith('%PDF')) {
    const bytes = new TextEncoder().encode(rawText);
    const { texto, viaOcr, paginas } = await extrairTextoDePdfBuffer(bytes);
    const resumo = parseResumoPlanilhaHcalc(texto, {
      idArquivo: idDoc,
      peritosConhecidos: opts.peritosConhecidos,
    });
    return {
      texto,
      resumo,
      viaOcr,
      paginas,
      idArquivo: idDoc,
      idDocumento: idDoc,
      origem: 'api-pdf',
    };
  }

  let textoHtml = rawText;
  if (ct.includes('application/json')) {
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const conteudo = parsed.conteudo ?? parsed.conteudoHtml ?? parsed.html;
      if (typeof conteudo === 'string') {
        textoHtml = conteudo;
      }
    } catch {
      // Segue com texto bruto
    }
  }

  const textoLimpo = stripHtmlParaTexto(textoHtml);
  const resumo = parseResumoPlanilhaHcalc(textoLimpo, {
    idArquivo: idDoc,
    peritosConhecidos: opts.peritosConhecidos,
  });

  return {
    texto: textoLimpo,
    resumo,
    viaOcr: false,
    paginas: 1,
    idArquivo: idDoc,
    idDocumento: idDoc,
    origem: 'api-html',
  };
}

/**
 * Fallback interativo: abre diálogo para arrastar/selecionar um PDF local de planilha PJe-Calc
 * ou colar o texto da planilha diretamente.
 */
export function abrirDialogCarregarPlanilha(opts: {
  peritosConhecidos?: ReadonlyArray<string>;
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
