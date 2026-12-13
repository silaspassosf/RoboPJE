import {
  PDFJS_WORKER_FALLBACK_URL,
  garantirPdfJsLib,
  garantirPdfLibGlobal,
  obterPdfJsLib,
  obterPdfLibGlobal,
} from '@/core/docs/leitor-pdf-doc';
import { injetarEstiloUnico } from '@/ui/dialog-kit';

const MAX_BYTES_PADRAO = Math.floor(9.5 * 1024 * 1024);
const MAX_CANVAS_AREA = 12_000_000;

export interface NivelQualidadePdf {
  dpi: number;
  quality: number;
  label: string;
}

export const NIVEIS_QUALIDADE_PDF: ReadonlyArray<NivelQualidadePdf> = [
  { dpi: 150, quality: 0.82, label: 'Alta (150 DPI / Q82)' },
  { dpi: 130, quality: 0.72, label: 'Média-Alta (130 DPI / Q72)' },
  { dpi: 110, quality: 0.62, label: 'Média (110 DPI / Q62)' },
  { dpi: 96, quality: 0.52, label: 'Baixa (96 DPI / Q52)' },
  { dpi: 80, quality: 0.42, label: 'Mínima (80 DPI / Q42)' },
];

interface PdfJsPageLike {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
    promise: Promise<void>;
  };
  cleanup?: () => void;
}

interface PdfJsDocLike {
  numPages: number;
  getPage: (n: number) => Promise<PdfJsPageLike>;
  destroy?: () => Promise<void> | void;
}

interface PdfJsLibLike {
  GlobalWorkerOptions?: { workerSrc: string };
  getDocument: (params: { data: Uint8Array; disableWorker?: boolean }) => {
    promise: Promise<PdfJsDocLike>;
    destroy?: () => Promise<void> | void;
  };
}

interface PdfLibDocLike {
  getPageCount: () => number;
  embedJpg: (bytes: Uint8Array) => Promise<unknown>;
  addPage: (pageOrSize?: unknown) => {
    drawImage: (img: unknown, opts: { x: number; y: number; width: number; height: number }) => void;
  };
  copyPages: (src: PdfLibDocLike, indices: number[]) => Promise<unknown[]>;
  save: (opts?: Record<string, unknown>) => Promise<Uint8Array>;
}

interface PdfLibLike {
  PDFDocument: {
    create: () => Promise<PdfLibDocLike>;
    load: (bytes: Uint8Array, opts?: { ignoreEncryption?: boolean }) => Promise<PdfLibDocLike>;
  };
}

async function getPdfLib(): Promise<PdfLibLike> {
  const lib = obterPdfLibGlobal<PdfLibLike>() ?? (await garantirPdfLibGlobal<PdfLibLike>());
  if (!lib?.PDFDocument) {
    throw new Error('pdf-lib (PDFLib) não carregado neste ambiente.');
  }
  return lib;
}

async function getPdfJsLib(): Promise<PdfJsLibLike> {
  const lib = obterPdfJsLib<PdfJsLibLike>() ?? (await garantirPdfJsLib<PdfJsLibLike>());
  if (!lib || typeof lib.getDocument !== 'function') {
    throw new Error('pdf.js (pdfjsLib) não carregado neste ambiente.');
  }
  return lib;
}

function yieldUI(): Promise<void> {
  return new Promise((r) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => r());
    else setTimeout(r, 0);
  });
}

async function canvasParaJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('canvas.toBlob retornou null'))),
      'image/jpeg',
      quality,
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function renderPaginaJpeg(
  srcPdf: PdfJsDocLike,
  pageNum: number,
  dpi: number,
  quality: number,
): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const page = await srcPdf.getPage(pageNum);
  const scale = dpi / 72;
  let viewport = page.getViewport({ scale });

  if (viewport.width * viewport.height > MAX_CANVAS_AREA) {
    const areaOriginal = viewport.width * viewport.height;
    const novoScale = scale * Math.sqrt(MAX_CANVAS_AREA / areaOriginal);
    viewport = page.getViewport({ scale: novoScale });
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexto 2D indisponível no canvas.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const bytes = await canvasParaJpegBytes(canvas, quality);

  const w = canvas.width;
  const h = canvas.height;
  canvas.width = 0;
  canvas.height = 0;
  page.cleanup?.();

  return { bytes, w, h };
}

export interface ProgressoCompressaoCallback {
  (msg: string, sub?: string, pct?: number): void;
}

/**
 * Comprime um PDF via rasterização canvas+JPEG com amostragem inteligente em 5 níveis.
 */
export async function comprimirPdfBytes(
  originalBytes: Uint8Array,
  opcoes: { maxBytes?: number; onStatus?: ProgressoCompressaoCallback } = {},
): Promise<{ bytes: Uint8Array; label: string }> {
  const pdfjs = await getPdfJsLib();
  const { PDFDocument } = await getPdfLib();
  const maxBytes = opcoes.maxBytes ?? MAX_BYTES_PADRAO;
  const setStatus = opcoes.onStatus ?? (() => undefined);

  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_FALLBACK_URL;
  }

  const loadingTask = pdfjs.getDocument({ data: originalBytes.slice() });
  let srcPdf: PdfJsDocLike | null = null;

  try {
    srcPdf = await loadingTask.promise;
    const totalPages = srcPdf.numPages;
    const t0 = performance.now();

    // Fase 1: Amostragem (0-8%)
    const idxAmostras = totalPages === 1 ? [1] : [1, Math.max(2, Math.ceil(totalPages / 2))];
    const estimativas: Array<{ bytesPorPag: number; estimativaMB: number }> = [];

    for (let i = 0; i < NIVEIS_QUALIDADE_PDF.length; i++) {
      const nivel = NIVEIS_QUALIDADE_PDF[i]!;
      const pct = (i / NIVEIS_QUALIDADE_PDF.length) * 8;
      setStatus(
        `Analisando: ${nivel.label}`,
        `Amostragem ${i + 1}/${NIVEIS_QUALIDADE_PDF.length} · ${idxAmostras.length} pág. de amostra`,
        pct,
      );

      let soma = 0;
      for (const nPg of idxAmostras) {
        const { bytes } = await renderPaginaJpeg(srcPdf, nPg, nivel.dpi, nivel.quality);
        soma += bytes.length;
      }
      const bytesPorPag = soma / idxAmostras.length;
      const estimativaMB = (bytesPorPag * totalPages) / 1024 / 1024;
      estimativas.push({ bytesPorPag, estimativaMB });
    }

    let nivelIdx = NIVEIS_QUALIDADE_PDF.length - 1;
    for (let i = 0; i < NIVEIS_QUALIDADE_PDF.length; i++) {
      if ((estimativas[i]?.estimativaMB ?? Infinity) * 1024 * 1024 <= maxBytes) {
        nivelIdx = i;
        break;
      }
    }

    // Fase 2: Pass completo de rasterização (8-88%)
    let melhorBytes: Uint8Array | null = null;
    let melhorLabel = '';
    let pctAtual = 8;

    while (nivelIdx < NIVEIS_QUALIDADE_PDF.length) {
      const nivel = NIVEIS_QUALIDADE_PDF[nivelIdx]!;
      const estMb = (estimativas[nivelIdx]?.estimativaMB ?? 0).toFixed(2);
      const primeiroTry = pctAtual === 8;
      const pctFim = primeiroTry
        ? 88
        : pctAtual + (89 - pctAtual) / (NIVEIS_QUALIDADE_PDF.length - nivelIdx);

      setStatus(`Comprimindo: ${nivel.label}`, `Estimativa ~${estMb} MB`, pctAtual);

      const newDoc = await PDFDocument.create();
      let concluidas = idxAmostras.length;
      let lastPct = pctAtual;

      for (let p = 1; p <= totalPages; p++) {
        const { bytes, w, h } = await renderPaginaJpeg(srcPdf, p, nivel.dpi, nivel.quality);
        const img = await newDoc.embedJpg(bytes);
        const page = newDoc.addPage([w, h]);
        page.drawImage(img, { x: 0, y: 0, width: w, height: h });

        concluidas++;
        const elapsed = (performance.now() - t0) / 1000;
        const pps = elapsed > 0 ? concluidas / elapsed : 0;
        const restantes = totalPages - p;
        const etaSeg = pps > 0 ? Math.round(restantes / pps) : null;
        const pct = Math.max(lastPct, pctAtual + ((p - 1) / totalPages) * (pctFim - pctAtual));
        lastPct = pct;

        setStatus(
          `Comprimindo página ${p}/${totalPages}`,
          `Nível ${nivel.label} · Estimativa ~${estMb} MB · ${pps.toFixed(1)} págs/s · ETA ~${
            etaSeg === null ? '—' : `${etaSeg}s`
          }`,
          pct,
        );
        await yieldUI();
      }

      const result = await newDoc.save({ useObjectStreams: true });
      pctAtual = pctFim;
      melhorBytes = result;
      melhorLabel = nivel.label;

      if (result.length <= maxBytes) break;
      nivelIdx++;
    }

    return { bytes: melhorBytes ?? originalBytes, label: melhorLabel || 'Original' };
  } finally {
    try {
      await srcPdf?.destroy?.();
    } catch {
      // Ignora
    }
    try {
      await loadingTask.destroy?.();
    } catch {
      // Ignora
    }
  }
}

/**
 * Divide um PDF em partes de até `maxBytes` via busca binária usando `PDFLib`.
 */
export async function dividirPdfBytes(
  sourceBytes: Uint8Array,
  maxBytes = MAX_BYTES_PADRAO,
  onStatus?: ProgressoCompressaoCallback,
): Promise<Uint8Array[]> {
  const { PDFDocument } = await getPdfLib();
  const sourceDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const totalPages = sourceDoc.getPageCount();
  const partes: Uint8Array[] = [];
  let pageIdx = 0;

  onStatus?.(`Dividindo em partes (${totalPages} págs.)...`, '', 89);

  while (pageIdx < totalPages) {
    let lo = 1;
    let hi = totalPages - pageIdx;
    let melhorBytes: Uint8Array | null = null;
    let melhorCount = 0;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const cpIdx = Array.from({ length: mid }, (_, k) => pageIdx + k);
      const chunk = await PDFDocument.create();
      const pages = await chunk.copyPages(sourceDoc, cpIdx);
      pages.forEach((p) => chunk.addPage(p));
      const bytes = await chunk.save({ useObjectStreams: true });

      if (bytes.length <= maxBytes) {
        melhorBytes = bytes;
        melhorCount = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (!melhorBytes) {
      const chunk = await PDFDocument.create();
      const [p] = await chunk.copyPages(sourceDoc, [pageIdx]);
      if (p) chunk.addPage(p);
      melhorBytes = await chunk.save({ useObjectStreams: true });
      melhorCount = 1;
    }

    partes.push(melhorBytes);
    onStatus?.(
      `Parte ${partes.length}: ${(melhorBytes.length / (1024 * 1024)).toFixed(2)} MB (${melhorCount} págs.)`,
      '',
      89 + Math.round(((pageIdx + melhorCount) / totalPages) * 6),
    );
    pageIdx += melhorCount;
  }

  return partes;
}

const MODAL_CSS = `
#pjepdf-overlay {
  position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2147483640;
  display:flex;align-items:center;justify-content:center;
  font-family:'Segoe UI',system-ui,sans-serif;
}
#pjepdf-box {
  background:#fff;border-radius:10px;padding:28px 32px;min-width:340px;max-width:520px;
  box-shadow:0 12px 40px rgba(0,0,0,.35);position:relative;color:#212529;
}
#pjepdf-box h2 {
  margin:0 0 16px;font-size:16px;color:#212529;
  border-bottom:2px solid #007bff;padding-bottom:8px;
}
#pjepdf-status { font-size:13px;color:#495057;margin-bottom:8px;min-height:20px;word-break:break-word; }
#pjepdf-substatus { font-size:11px;color:#868e96;margin-bottom:10px;min-height:16px; }
#pjepdf-progress-bar { height:8px;border-radius:4px;background:#e9ecef;overflow:hidden;margin-bottom:14px; }
#pjepdf-progress-inner { height:100%;border-radius:4px;background:#007bff;width:0%;transition:width .25s ease; }
#pjepdf-links { display:flex;flex-direction:column;gap:8px;margin-bottom:14px; }
.pjepdf-link-btn {
  display:flex;align-items:center;gap:8px;padding:8px 14px;
  background:#007bff;color:#fff;border-radius:6px;text-decoration:none;
  font-size:13px;font-weight:600;transition:background .2s;
}
.pjepdf-link-btn:hover { background:#0056b3;color:#fff; }
.pjepdf-link-btn .sz { font-weight:400;opacity:.85;font-size:11px;margin-left:auto; }
#pjepdf-close {
  position:absolute;top:12px;right:14px;background:none;border:none;
  font-size:20px;cursor:pointer;color:#666;line-height:1;
}
#pjepdf-close:hover { color:#dc3545; }
#pjepdf-info-box {
  background:#f8f9fa;border:1px solid #dee2e6;border-radius:6px;
  padding:10px 14px;font-size:12px;color:#495057;margin-bottom:14px;line-height:1.6;
}
`;

/**
 * Abre o modal de seleção de PDF local, comprime por rasterização (canvas+JPEG)
 * e divide automaticamente em partes de até 9,5 MB para upload no PJe.
 */
export function executarAjustarPDF(shadowRoot?: ShadowRoot | null): void {
  const mount: HTMLElement | ShadowRoot = shadowRoot ?? document.body;
  mount.querySelector('#pjepdf-overlay')?.remove();

  injetarEstiloUnico('rp-pdf-compress', MODAL_CSS, shadowRoot ?? document);

  const overlay = document.createElement('div');
  overlay.id = 'pjepdf-overlay';
  overlay.innerHTML = `
    <div id="pjepdf-box">
      <button id="pjepdf-close" type="button" title="Fechar">✕</button>
      <h2>📎 Ajustar PDF</h2>
      <div id="pjepdf-status">Selecione um arquivo PDF...</div>
      <div id="pjepdf-substatus"></div>
      <div id="pjepdf-progress-bar"><div id="pjepdf-progress-inner"></div></div>
      <div id="pjepdf-info-box" style="display:none"></div>
      <div id="pjepdf-links"></div>
    </div>
  `;
  mount.appendChild(overlay);

  const statusEl = overlay.querySelector<HTMLDivElement>('#pjepdf-status')!;
  const subEl = overlay.querySelector<HTMLDivElement>('#pjepdf-substatus')!;
  const barEl = overlay.querySelector<HTMLDivElement>('#pjepdf-progress-inner')!;
  const infoEl = overlay.querySelector<HTMLDivElement>('#pjepdf-info-box')!;
  const linksEl = overlay.querySelector<HTMLDivElement>('#pjepdf-links')!;

  const setStatus: ProgressoCompressaoCallback = (msg, sub, pct) => {
    statusEl.textContent = msg;
    subEl.textContent = sub ?? '';
    if (pct !== undefined) {
      barEl.style.width = `${Math.min(100, Math.max(0, pct))}%`;
    }
  };

  const addLink = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const size = `${(blob.size / (1024 * 1024)).toFixed(2)} MB`;
    const a = document.createElement('a');
    a.className = 'pjepdf-link-btn';
    a.href = url;
    a.download = filename;
    a.innerHTML = `📄 ${filename} <span class="sz">${size}</span>`;
    linksEl.appendChild(a);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!overlay.isConnected) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    if (e.key === 'Escape') fecharOverlay();
  };
  const fecharOverlay = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  document.addEventListener('keydown', onKey);
  overlay.querySelector('#pjepdf-close')?.addEventListener('click', fecharOverlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) fecharOverlay();
  });

  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/pdf,.pdf';
  input.style.display = 'none';
  document.body.appendChild(input);

  // Inicia carregamento sob demanda enquanto o usuário seleciona o PDF
  void garantirPdfJsLib();
  void garantirPdfLibGlobal();

  input.onchange = async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) {
      setStatus('Nenhum arquivo selecionado.', '', 0);
      return;
    }

    const originalBytes = new Uint8Array(await file.arrayBuffer());
    const originalMB = file.size / 1024 / 1024;
    const baseName = file.name.replace(/\.pdf$/i, '');

    setStatus(`Lendo "${file.name}" (${originalMB.toFixed(2)} MB)...`, '', 5);

    try {
      setStatus('Carregando bibliotecas PDF...', `Preparando "${file.name}" (${originalMB.toFixed(2)} MB)...`, 3);
      await Promise.all([getPdfJsLib(), getPdfLib()]);
      const { bytes: compressedBytes, label: usedLevel } = await comprimirPdfBytes(originalBytes, {
        maxBytes: MAX_BYTES_PADRAO,
        onStatus: setStatus,
      });
      const compressedMB = compressedBytes.length / 1024 / 1024;
      const reducao = Math.round((1 - compressedBytes.length / originalBytes.length) * 100);

      infoEl.style.display = '';
      infoEl.innerHTML =
        `<strong>Original:</strong> ${originalMB.toFixed(2)} MB &nbsp;→&nbsp; ` +
        `<strong>Comprimido:</strong> ${compressedMB.toFixed(2)} MB ` +
        `<strong style="color:${reducao > 0 ? '#28a745' : '#dc3545'}">(${reducao > 0 ? '-' : '+'}${Math.abs(reducao)}%)</strong><br>` +
        `<small>Nível usado: ${usedLevel}</small>`;

      if (compressedBytes.length <= MAX_BYTES_PADRAO) {
        setStatus('✅ Compressão concluída! Arquivo dentro do limite.', '', 100);
        addLink(new Blob([new Uint8Array(compressedBytes)], { type: 'application/pdf' }), `${baseName}_comprimido.pdf`);
        return;
      }

      setStatus(`Ainda ${compressedMB.toFixed(2)} MB após compressão. Dividindo...`, '', 88);
      const partes = await dividirPdfBytes(compressedBytes, MAX_BYTES_PADRAO, setStatus);
      setStatus(`✅ Dividido em ${partes.length} parte(s). Clique para baixar:`, '', 100);
      partes.forEach((partBytes, i) => {
        const fname = `${baseName}_parte${String(i + 1).padStart(2, '0')}.pdf`;
        addLink(new Blob([new Uint8Array(partBytes)], { type: 'application/pdf' }), fname);
      });
    } catch (err) {
      setStatus(`❌ Erro: ${err instanceof Error ? err.message : String(err)}`, '', 0);
    }
  };

  input.click();
}
