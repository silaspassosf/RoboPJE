import type { TarefaReaproveitavelArgos } from './index';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;

const IMG_MIN_BYTES_OTIMIZAR = 18 * 1024;
const PDF_MIN_BYTES_OTIMIZAR = 120 * 1024;
const IMG_MAX_LADO_PX = 1350;
const IMG_JPEG_QUALIDADE = 0.52;
export const MAX_PDF_BYTES_PADRAO = Math.floor(9.5 * 1024 * 1024);

export interface ArquivoTarefaArgos {
  id: number;
  nomeArquivo?: string;
  [chave: string]: unknown;
}

export interface BaixarAnexoResultado {
  bytes: Uint8Array;
  contentType: string;
  contentDisposition: string;
}

export interface PoupaPdfApiBridge {
  obterCertidaoReaproveitamentoPdf: (numeroProcesso: string, idsTarefas: number[]) => Promise<Uint8Array>;
  listarArquivosTarefa: (idTarefa: number, idResultado: number) => Promise<ArquivoTarefaArgos[]>;
  baixarArquivoAnexo: (
    idTarefa: number,
    idResultado: number,
    idArquivo: number,
  ) => Promise<BaixarAnexoResultado>;
}

export interface TarefaPoupaPdf extends TarefaReaproveitavelArgos {
  descricaoResultado?: string;
  observacao?: string;
}

export interface ItemFilaDownloadPoupa {
  tarefa: TarefaPoupaPdf;
  arquivo: ArquivoTarefaArgos;
}

export interface PartePdfGerado {
  nomeArquivo: string;
  totalPaginas: number;
  bytesFinal: number;
  parte: number;
  totalPartes: number;
}

export interface ResumoArquivoMesclado {
  origem: 'certidao' | 'anexo';
  nome: string;
  paginas: number;
  bytes: number;
  idTarefa?: number | null;
  rotuloTarefa?: string;
  resultadoPositivo?: boolean;
  idArquivo?: number;
}

export interface GerarPdfUnicoOpcoes {
  nomeArquivo?: string;
  nomeCurtoEmpresa?: string;
  enriquecerNomeArisp?: boolean;
  dedupConteudoArisp?: boolean;
  matriculasEmitidasGlobal?: Set<string>;
  arquivosPreFiltrados?: ItemFilaDownloadPoupa[];
  incluirCertidao?: boolean;
  download?: boolean;
  maxBytes?: number;
  onStatus?: (msg: string) => void;
}

export interface GerarPdfUnicoResultado {
  nomeArquivo: string;
  totalPaginas: number;
  bytesFinal: number;
  partes: PartePdfGerado[];
  tarefasProcessadas: number;
  anexosMesclados: number;
  resumoArquivos: ResumoArquivoMesclado[];
  avisos: string[];
}

export interface ArquivoEmpresaGerado {
  documento: string;
  nomeEmpresa: string;
  tipoLote: string;
  nomeArquivo: string;
  totalPaginas: number;
  bytesFinal: number;
  parte: number;
  totalPartes: number;
  avisos: string[];
}

export interface GerarPdfsPorEmpresaOpcoes {
  separarPositivasNegativas?: boolean;
  incluirCertidao?: boolean;
  download?: boolean;
  maxBytes?: number;
  onStatus?: (msg: string) => void;
}

export interface GerarPdfsPorEmpresaResultado {
  numeroProcesso: string;
  modo: string;
  totalArquivos: number;
  arquivos: ArquivoEmpresaGerado[];
}

interface PdfLibPageLike {
  drawImage: (
    img: PdfLibImageLike,
    opts: { x: number; y: number; width: number; height: number },
  ) => void;
}

interface PdfLibImageLike {
  width: number;
  height: number;
}

interface PdfLibDocLike {
  context?: {
    lookup: (obj: unknown) => unknown;
    enumerateIndirectObjects: () => Iterable<[unknown, unknown]>;
    delete: (ref: unknown) => void;
  };
  getPageIndices: () => number[];
  getPageCount: () => number;
  copyPages: (src: PdfLibDocLike, indices: number[]) => Promise<unknown[]>;
  addPage: (pageOrSize?: unknown) => PdfLibPageLike;
  embedPng: (bytes: Uint8Array) => Promise<PdfLibImageLike>;
  embedJpg: (bytes: Uint8Array) => Promise<PdfLibImageLike>;
  save: (opts?: Record<string, unknown>) => Promise<Uint8Array>;
}

interface PdfLibLike {
  PDFDocument: {
    create: () => Promise<PdfLibDocLike>;
    load: (bytes: Uint8Array, opts?: { ignoreEncryption?: boolean }) => Promise<PdfLibDocLike>;
  };
  PDFName?: { of: (name: string) => unknown };
  PDFNumber?: { of: (n: number) => unknown };
  PDFArray?: new (...args: unknown[]) => {
    size: () => number;
    get: (i: number) => unknown;
    set: (i: number, v: unknown) => void;
  };
  PDFDict?: new (...args: unknown[]) => {
    get: (k: unknown) => unknown;
    set: (k: unknown, v: unknown) => void;
    delete: (k: unknown) => void;
    entries: () => Iterable<[unknown, unknown]>;
    toString: () => string;
  };
  PDFRef?: new (...args: unknown[]) => { toString: () => string };
  PDFRawStream?: new (...args: unknown[]) => {
    contents: Uint8Array;
    dict: {
      get: (k: unknown) => unknown;
      set: (k: unknown, v: unknown) => void;
      delete: (k: unknown) => void;
      toString: () => string;
    };
  };
}

interface PdfJsLibLike {
  getDocument: (params: {
    data: Uint8Array;
    disableWorker?: boolean;
    verbosity?: number;
  }) => {
    promise: Promise<{
      numPages?: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{ items?: Array<{ str?: string }> }>;
      }>;
      destroy?: () => Promise<void> | void;
    }>;
  };
}

interface ImagemOtimizada {
  bytes: Uint8Array;
  width: number;
  height: number;
  bpc: number;
  flate1Bit: boolean;
}

function getPageWindow(): Window & Record<string, unknown> {
  return (
    typeof unsafeWindow !== 'undefined'
      ? unsafeWindow
      : (globalThis as unknown as Window & Record<string, unknown>)
  ) as Window & Record<string, unknown>;
}

export function obterPdfLib(): PdfLibLike | null {
  const g = globalThis as unknown as Record<string, unknown>;
  const pw = getPageWindow();
  const cand = (g.PDFLib ?? pw.PDFLib) as PdfLibLike | undefined;
  return cand && cand.PDFDocument ? cand : null;
}

export function obterPdfJsLib(): PdfJsLibLike | null {
  const g = globalThis as unknown as Record<string, unknown>;
  const pw = getPageWindow();
  const cand = (g.pdfjsLib ?? pw.pdfjsLib) as PdfJsLibLike | undefined;
  return cand && typeof cand.getDocument === 'function' ? cand : null;
}

export function isPdfBytes(u8: Uint8Array | null | undefined): boolean {
  return Boolean(
    u8 &&
      u8.length >= 5 &&
      u8[0] === 0x25 &&
      u8[1] === 0x50 &&
      u8[2] === 0x44 &&
      u8[3] === 0x46 &&
      u8[4] === 0x2d,
  );
}

function normCmp(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function hashBytesRapido(u8: Uint8Array | null | undefined): string {
  if (!u8 || !u8.byteLength) return '0:0';
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(u8.byteLength / 4096));
  for (let i = 0; i < u8.byteLength; i += step) {
    h ^= u8[i] ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${u8.byteLength}:${h.toString(16)}`;
}

async function comprimirZlib(u8: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const cs = new CompressionStream('deflate');
    const w = cs.writable.getWriter();
    await w.write(new Uint8Array(u8));
    await w.close();
    const resp = new Response(cs.readable);
    return new Uint8Array(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

async function descomprimirZlib(u8: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const ds = new DecompressionStream('deflate');
    const w = ds.writable.getWriter();
    await w.write(new Uint8Array(u8));
    await w.close();
    const resp = new Response(ds.readable);
    return new Uint8Array(await resp.arrayBuffer());
  } catch {
    return null;
  }
}

function desfazerPngPredictor(
  raw: Uint8Array,
  columns: number,
  colors: number,
  bpc: number,
): Uint8Array | null {
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowBytes = Math.ceil((columns * colors * bpc) / 8);
  const stride = rowBytes + 1;
  const rows = Math.floor(raw.byteLength / stride);
  if (rows <= 0) return null;
  const out = new Uint8Array(rows * rowBytes);
  for (let r = 0; r < rows; r++) {
    const srcOff = r * stride;
    const dstOff = r * rowBytes;
    const prevOff = (r - 1) * rowBytes;
    const tipo = raw[srcOff] ?? 0;
    for (let i = 0; i < rowBytes; i++) {
      const x = raw[srcOff + 1 + i] ?? 0;
      const left = i >= bpp ? (out[dstOff + i - bpp] ?? 0) : 0;
      const up = r > 0 ? (out[prevOff + i] ?? 0) : 0;
      const upLeft = r > 0 && i >= bpp ? (out[prevOff + i - bpp] ?? 0) : 0;
      let val = x;
      if (tipo === 1) val = (x + left) & 0xff;
      else if (tipo === 2) val = (x + up) & 0xff;
      else if (tipo === 3) val = (x + ((left + up) >> 1)) & 0xff;
      else if (tipo === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        val = (x + pr) & 0xff;
      }
      out[dstOff + i] = val;
    }
  }
  return out;
}

type CanvasLike = OffscreenCanvas | HTMLCanvasElement;

function criarCanvas(w: number, h: number): CanvasLike {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function canvasPara1BitFlate(
  canvas: CanvasLike,
  w: number,
  h: number,
  limiar = 185,
): Promise<ImagemOtimizada | null> {
  const ctx = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) return null;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const rowBytes = (w + 7) >> 3;
  const packed = new Uint8Array(rowBytes * h);
  for (let y = 0; y < h; y++) {
    const rowOff = y * rowBytes;
    const pixRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const p = pixRow + (x << 2);
      const lum = ((d[p] ?? 0) * 77 + (d[p + 1] ?? 0) * 150 + (d[p + 2] ?? 0) * 29) >> 8;
      if (lum > limiar) {
        const idx = rowOff + (x >> 3);
        packed[idx] = (packed[idx] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }
  const comp = await comprimirZlib(packed);
  if (!comp) return null;
  return { bytes: comp, width: w, height: h, bpc: 1, flate1Bit: true };
}

async function otimizarImagemBytesGrayscale(
  bytes: Uint8Array,
  mime: string,
  maxLado = IMG_MAX_LADO_PX,
  qualidade = IMG_JPEG_QUALIDADE,
  modo1Bit = false,
): Promise<ImagemOtimizada | null> {
  if (!bytes || bytes.byteLength < IMG_MIN_BYTES_OTIMIZAR) return null;
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const blobIn = new Blob([new Uint8Array(bytes)], { type: mime || 'image/jpeg' });
    const bmp = await createImageBitmap(blobIn);
    try {
      const origW = bmp.width;
      const origH = bmp.height;
      if (!origW || !origH) return null;
      const escala = Math.min(1, maxLado / Math.max(origW, origH));
      const w = Math.max(1, Math.round(origW * escala));
      const h = Math.max(1, Math.round(origH * escala));

      const canvas = criarCanvas(w, h);
      const ctx = canvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null;
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      if ('filter' in ctx) ctx.filter = 'grayscale(100%)';
      ctx.drawImage(bmp, 0, 0, w, h);

      if (modo1Bit) {
        const r1 = await canvasPara1BitFlate(canvas, w, h, 185);
        if (r1 && r1.bytes.byteLength < bytes.byteLength) return r1;
      }

      let blobOut: Blob;
      if ('convertToBlob' in canvas && typeof canvas.convertToBlob === 'function') {
        blobOut = await canvas.convertToBlob({ type: 'image/jpeg', quality: qualidade });
      } else {
        const htmlCanvas = canvas as HTMLCanvasElement;
        blobOut = await new Promise<Blob>((res, rej) =>
          htmlCanvas.toBlob(
            (b) => (b ? res(b) : rej(new Error('toBlob null'))),
            'image/jpeg',
            qualidade,
          ),
        );
      }
      const outBytes = new Uint8Array(await blobOut.arrayBuffer());
      if (outBytes.byteLength >= bytes.byteLength) return null;
      return { bytes: outBytes, width: w, height: h, bpc: 8, flate1Bit: false };
    } finally {
      if (typeof bmp.close === 'function') bmp.close();
    }
  } catch {
    return null;
  }
}

async function otimizarFlateImage1Bit(
  rawDeflate: Uint8Array,
  origW: number,
  origH: number,
  canais: number,
  predictor: number,
  maxLado = IMG_MAX_LADO_PX,
): Promise<ImagemOtimizada | null> {
  if (!origW || !origH || (canais !== 1 && canais !== 3)) return null;
  if (origW * origH > 16000000) return null;
  let pixels = await descomprimirZlib(rawDeflate);
  if (!pixels) return null;
  if (predictor >= 10) {
    pixels = desfazerPngPredictor(pixels, origW, canais, 8);
    if (!pixels) return null;
  }
  const esperado = origW * origH * canais;
  if (pixels.byteLength < esperado) return null;

  try {
    const rgba = new Uint8ClampedArray(origW * origH * 4);
    if (canais === 1) {
      for (let i = 0, j = 0; i < origW * origH; i++, j += 4) {
        const g = pixels[i] ?? 0;
        rgba[j] = g;
        rgba[j + 1] = g;
        rgba[j + 2] = g;
        rgba[j + 3] = 255;
      }
    } else {
      for (let i = 0, j = 0; i < esperado; i += 3, j += 4) {
        const g = ((pixels[i] ?? 0) * 77 + (pixels[i + 1] ?? 0) * 150 + (pixels[i + 2] ?? 0) * 29) >> 8;
        rgba[j] = g;
        rgba[j + 1] = g;
        rgba[j + 2] = g;
        rgba[j + 3] = 255;
      }
    }

    const escala = Math.min(1, maxLado / Math.max(origW, origH));
    const w = Math.max(1, Math.round(origW * escala));
    const h = Math.max(1, Math.round(origH * escala));

    const srcCanvas = criarCanvas(origW, origH);
    const srcCtx = srcCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!srcCtx) return null;
    srcCtx.putImageData(new ImageData(rgba, origW, origH), 0, 0);

    const dstCanvas = criarCanvas(w, h);
    const dstCtx = dstCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!dstCtx) return null;
    dstCtx.fillStyle = '#ffffff';
    dstCtx.fillRect(0, 0, w, h);
    dstCtx.drawImage(srcCanvas as CanvasImageSource, 0, 0, w, h);

    const r1 = await canvasPara1BitFlate(dstCanvas, w, h, 185);
    if (r1 && r1.bytes.byteLength < rawDeflate.byteLength) return r1;
    return null;
  } catch {
    return null;
  }
}

async function otimizarPdfAnexoAntesDeMesclar(
  srcDoc: PdfLibDocLike,
  rawLen: number,
  maxLadoPagina?: number,
): Promise<number> {
  if (!rawLen || rawLen < PDF_MIN_BYTES_OTIMIZAR) return 0;
  const lib = obterPdfLib();
  if (!lib || !lib.PDFName || !lib.PDFNumber || !lib.PDFRawStream || !srcDoc.context) return 0;

  const { PDFName, PDFNumber, PDFArray, PDFRawStream } = lib;
  let otimizadas = 0;
  const ctx = srcDoc.context;
  const ctxLookup = (obj: unknown) => (obj ? ctx.lookup(obj) : undefined);

  const kSubtype = PDFName.of('Subtype');
  const kImage = PDFName.of('Image');
  const kFilter = PDFName.of('Filter');
  const kDct = PDFName.of('DCTDecode');
  const kFlate = PDFName.of('FlateDecode');
  const kWidth = PDFName.of('Width');
  const kHeight = PDFName.of('Height');
  const kColorSpace = PDFName.of('ColorSpace');
  const kDeviceRGB = PDFName.of('DeviceRGB');
  const kDeviceGray = PDFName.of('DeviceGray');
  const kBpc = PDFName.of('BitsPerComponent');
  const kLength = PDFName.of('Length');
  const kDecodeParms = PDFName.of('DecodeParms');
  const kPredictor = PDFName.of('Predictor');
  const kSmask = PDFName.of('SMask');

  for (const [, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    if (!dict || ctxLookup(dict.get(kSubtype)) !== kImage) continue;
    const contents = obj.contents;
    if (!contents || contents.byteLength < IMG_MIN_BYTES_OTIMIZAR) continue;

    let flt = ctxLookup(dict.get(kFilter));
    if (PDFArray && flt instanceof PDFArray && flt.size() === 1) {
      flt = ctxLookup(flt.get(0));
    }
    const temSmask = Boolean(dict.get(kSmask));
    let ot: ImagemOtimizada | null = null;

    if (flt === kDct) {
      if (temSmask) {
        ot = await otimizarImagemBytesGrayscale(contents, 'image/jpeg', 450, 0.35, false);
      } else {
        ot = await otimizarImagemBytesGrayscale(
          contents,
          'image/jpeg',
          maxLadoPagina || IMG_MAX_LADO_PX,
          0.5,
          true,
        );
      }
    } else if (flt === kFlate && !temSmask) {
      const parms = ctxLookup(dict.get(kDecodeParms)) as { get?: (k: unknown) => unknown } | undefined;
      let predictor = 1;
      if (parms && typeof parms.get === 'function') {
        const pObj = ctxLookup(parms.get(kPredictor)) as { asNumber?: () => number } | undefined;
        if (pObj && typeof pObj.asNumber === 'function') predictor = pObj.asNumber();
      }
      if (predictor === 1 || (predictor >= 10 && predictor <= 15)) {
        const bpcObj = ctxLookup(dict.get(kBpc)) as { asNumber?: () => number } | undefined;
        const wObj = ctxLookup(dict.get(kWidth)) as { asNumber?: () => number } | undefined;
        const hObj = ctxLookup(dict.get(kHeight)) as { asNumber?: () => number } | undefined;
        const csObj = ctxLookup(dict.get(kColorSpace));
        const bpc = bpcObj && typeof bpcObj.asNumber === 'function' ? bpcObj.asNumber() : 8;
        const ow = wObj && typeof wObj.asNumber === 'function' ? wObj.asNumber() : 0;
        const oh = hObj && typeof hObj.asNumber === 'function' ? hObj.asNumber() : 0;
        const canais = csObj === kDeviceGray ? 1 : csObj === kDeviceRGB ? 3 : 0;
        if (bpc === 8 && canais && ow && oh) {
          ot = await otimizarFlateImage1Bit(
            contents,
            ow,
            oh,
            canais,
            predictor,
            maxLadoPagina || IMG_MAX_LADO_PX,
          );
        }
      }
    }
    if (!ot) continue;

    obj.contents = ot.bytes;
    dict.set(kFilter, ot.flate1Bit ? kFlate : kDct);
    dict.set(kWidth, PDFNumber.of(ot.width));
    dict.set(kHeight, PDFNumber.of(ot.height));
    dict.set(kColorSpace, ot.flate1Bit ? kDeviceGray : kDeviceRGB);
    dict.set(kBpc, PDFNumber.of(ot.bpc || 8));
    dict.set(kLength, PDFNumber.of(ot.bytes.byteLength));
    dict.delete(kDecodeParms);
    otimizadas += 1;
  }
  return otimizadas;
}

function bytesIguais(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function deduplicarStreamsIdenticosPdfLib(pdfDoc: PdfLibDocLike): number {
  const lib = obterPdfLib();
  if (!lib || !lib.PDFRawStream || !lib.PDFDict || !lib.PDFArray || !lib.PDFRef || !pdfDoc.context) {
    return 0;
  }
  const { PDFRawStream, PDFDict, PDFArray, PDFRef } = lib;
  const ctx = pdfDoc.context;
  let totalRemovidos = 0;

  for (let rodada = 0; rodada < 2; rodada++) {
    const buckets = new Map<string, Array<{ ref: unknown; bytes: Uint8Array }>>();
    const remap = new Map<string, { oldRef: unknown; newRef: unknown }>();

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const c = obj.contents;
      if (!c || c.byteLength < 1024) continue;
      const sig = `${hashBytesRapido(c)}|${obj.dict.toString()}`;
      let lista = buckets.get(sig);
      if (!lista) {
        lista = [];
        buckets.set(sig, lista);
      }
      let canonRef: unknown = null;
      for (const cand of lista) {
        if (bytesIguais(cand.bytes, c)) {
          canonRef = cand.ref;
          break;
        }
      }
      if (canonRef) {
        remap.set(String(ref), { oldRef: ref, newRef: canonRef });
      } else {
        lista.push({ ref, bytes: c });
      }
    }

    if (!remap.size) break;

    const substituirEmEstrutura = (node: unknown): void => {
      if (!node) return;
      if (node instanceof PDFDict) {
        for (const [k, v] of node.entries()) {
          if (v instanceof PDFRef) {
            const m = remap.get(v.toString());
            if (m) node.set(k, m.newRef);
          } else if (v instanceof PDFDict || v instanceof PDFArray) {
            substituirEmEstrutura(v);
          }
        }
      } else if (node instanceof PDFArray) {
        const sz = node.size();
        for (let i = 0; i < sz; i++) {
          const v = node.get(i);
          if (v instanceof PDFRef) {
            const m = remap.get(v.toString());
            if (m) node.set(i, m.newRef);
          } else if (v instanceof PDFDict || v instanceof PDFArray) {
            substituirEmEstrutura(v);
          }
        }
      }
    };

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (remap.has(String(ref))) continue;
      if (obj instanceof PDFRawStream) substituirEmEstrutura(obj.dict);
      else if (obj instanceof PDFDict || obj instanceof PDFArray) substituirEmEstrutura(obj);
    }

    for (const { oldRef } of remap.values()) {
      ctx.delete(oldRef);
      totalRemovidos += 1;
    }
  }
  return totalRemovidos;
}

async function anexarBytesAoPdf(
  pdfDestino: PdfLibDocLike,
  bytes: Uint8Array,
  contentType: string,
  nomeArquivo: string,
  avisos: string[],
  maxLadoPagina?: number,
): Promise<number> {
  const lib = obterPdfLib();
  if (!lib) {
    throw new Error('PDFLib não disponível no ambiente atual.');
  }
  const { PDFDocument } = lib;
  if (isPdfBytes(bytes) || contentType.includes('pdf')) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    await otimizarPdfAnexoAntesDeMesclar(src, bytes.byteLength, maxLadoPagina);
    const paginas = await pdfDestino.copyPages(src, src.getPageIndices());
    for (const p of paginas) pdfDestino.addPage(p);
    return paginas.length;
  }
  if (contentType.includes('png') || /\.png$/i.test(nomeArquivo || '')) {
    const ot = await otimizarImagemBytesGrayscale(
      bytes,
      'image/png',
      maxLadoPagina || IMG_MAX_LADO_PX,
      0.5,
      false,
    );
    const img = ot ? await pdfDestino.embedJpg(ot.bytes) : await pdfDestino.embedPng(bytes);
    const page = pdfDestino.addPage([img.width, img.height]);
    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    return 1;
  }
  if (
    contentType.includes('jpeg') ||
    contentType.includes('jpg') ||
    /\.jpe?g$/i.test(nomeArquivo || '')
  ) {
    const ot = await otimizarImagemBytesGrayscale(
      bytes,
      'image/jpeg',
      maxLadoPagina || IMG_MAX_LADO_PX,
      0.5,
      false,
    );
    const img = await pdfDestino.embedJpg(ot ? ot.bytes : bytes);
    const page = pdfDestino.addPage([img.width, img.height]);
    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    return 1;
  }
  avisos.push(`Ignorado (não-PDF/imagem): ${nomeArquivo || 'sem nome'} [${contentType}]`);
  return 0;
}

export function dispararDownloadPdfBlob(bytes: Uint8Array, nomeArquivo: string): void {
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function siglaPesquisaArgos(
  t: Pick<TarefaPoupaPdf, 'tipoTarefa' | 'nomeTarefa' | 'rotuloTarefa' | 'anoDocumentoInfojud'>,
  incluirAno = false,
): string {
  const tipo = String(t.tipoTarefa || '').toUpperCase();
  const mapa: Record<string, string> = {
    ARISP_CONSULTA: 'ARISP',
    RENAJUD_CONSULTA: 'Renajud',
    INFOJUD_CONSULTA_DOI: 'DOI',
    INFOJUD_CONSULTA_DIMOB: 'DIMOB',
    INFOJUD_CONSULTA_ECF: 'ECF',
    INFOJUD_CONSULTA_E_FINANCEIRA: 'e-Financeira',
    INFOJUD_CONSULTA_DECRED: 'DECRED',
    INFOJUD_CONSULTA_DIRPF: 'DIRPF',
    INFOJUD_CONSULTA_DIRPJ: 'DIRPJ',
    INFOJUD_CONSULTA_DITR: 'DITR',
    SISBAJUD_BLOQUEIO: 'Sisbajud',
    CNIB_INDISPONIBILIDADE: 'CNIB',
    SERASAJUD_INCLUSAO: 'Serasajud',
  };
  let base = mapa[tipo];
  if (!base) {
    base = String(t.nomeTarefa || t.rotuloTarefa || tipo)
      .replace(/^Consulta\s+/i, '')
      .replace(/\s+(no|na)\s+(INFOJUD|ARISP|RENAJUD|SISBAJUD)$/i, '')
      .replace(/\s*\(Consulta\)$/i, '')
      .trim();
  }
  if (incluirAno && t.anoDocumentoInfojud) return `${base} ${t.anoDocumentoInfojud}`;
  return base;
}

export function sanitizarNomeArquivoPoupa(nome: string): string {
  let limpo = String(nome || 'documento')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '');
  if (limpo.length > 180) limpo = `${limpo.slice(0, 177).trim()}...`;
  return limpo;
}

export function ordenarPositivasDepoisNegativas<T extends TarefaPoupaPdf>(tarefas: ReadonlyArray<T>): T[] {
  return tarefas.slice().sort((a, b) => {
    if (a.resultadoPositivo !== b.resultadoPositivo) return a.resultadoPositivo ? -1 : 1;
    return siglaPesquisaArgos(a, true).localeCompare(siglaPesquisaArgos(b, true));
  });
}

function abreviarNomesEmpresas(
  grupos: Array<{ documento: string; nomeEmpresa: string }>,
): Map<string, string> {
  const entries = grupos.map((g) => {
    const tokens = String(g.nomeEmpresa || g.documento || 'Executado')
      .replace(/[,.;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
    return { doc: g.documento, tokens, len: 1 };
  });

  let houveColisao = true;
  while (houveColisao) {
    houveColisao = false;
    const contagem = new Map<string, number>();
    for (const e of entries) {
      const chave = normCmp(e.tokens.slice(0, e.len).join(' '));
      contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
    }
    for (const e of entries) {
      const chave = normCmp(e.tokens.slice(0, e.len).join(' '));
      if ((contagem.get(chave) ?? 0) > 1 && e.len < e.tokens.length) {
        e.len += 1;
        houveColisao = true;
      }
    }
  }

  const mapa = new Map<string, string>();
  const usados = new Map<string, number>();
  for (const e of entries) {
    const curto = e.tokens.slice(0, e.len).join(' ') || e.doc;
    const chave = normCmp(curto);
    usados.set(chave, (usados.get(chave) ?? 0) + 1);
    mapa.set(e.doc, curto);
  }
  for (const e of entries) {
    const curto = mapa.get(e.doc) ?? e.doc;
    if ((usados.get(normCmp(curto)) ?? 0) > 1 && e.doc && e.doc !== 'SEM_DOC') {
      mapa.set(e.doc, `${curto} ${e.doc.slice(-4)}`);
    }
  }
  return mapa;
}

export function extrairMatriculaECartorioTexto(
  texto: string,
  opts: { deNomeArquivo?: boolean } = {},
): { matriculas: string[]; cartorio: string } {
  const deNomeArquivo = Boolean(opts.deNomeArquivo);
  const s = String(texto || '')
    .replace(/\.pdf$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return { matriculas: [], cartorio: '' };

  const matSet = new Set<string>();
  let m: RegExpExecArray | null;

  const reCnm = /\b\d{6}\.\d\.(\d{7})-\d{2}\b/g;
  while ((m = reCnm.exec(s)) !== null) {
    const limpa = String(parseInt(m[1] ?? '', 10));
    if (limpa && limpa !== 'NaN' && limpa.length >= 2 && limpa.length <= 10) matSet.add(limpa);
  }

  const reMat =
    /(?:matr[ií]cula|matr\.?|mat\.?)\s*(?:n[º°o.]*)?\s*[:-]?\s*(\d{1,3}(?:\.\s*\d{3})+|\d{2,10})/gi;
  while ((m = reMat.exec(s)) !== null) {
    const limpa = (m[1] ?? '').replace(/[.\s]+/g, '');
    if (limpa.length >= 2 && limpa.length <= 10) matSet.add(limpa);
  }

  if (deNomeArquivo && matSet.size === 0) {
    const reShort = /(?:^|[\s-])m[\s.-]?(\d{3,10})(?=[\s-]|$)/gi;
    while ((m = reShort.exec(s)) !== null) {
      const limpa = m[1] ?? '';
      if (limpa.length >= 3 && limpa.length <= 10) matSet.add(limpa);
    }
  }

  let cartorio = '';
  const mCri = s.match(
    /\b(\d{1,2}\s*(?:[º°ª]\s*)?(?:oficial\s+de\s+)?(?:registro\s+de\s+im[oó]veis|c\.?\s*r\.?\s*i\.?)|\d{1,2}\s*[º°ª]\s*r\.?\s*i\.?|\d{1,2}\s+r\.?\s*i\.?)\b(?:\s+(?:de|da|do)\s+[A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+){0,2})?/i,
  );
  if (mCri) {
    cartorio = mCri[0]
      .replace(/oficial\s+de\s+registro\s+de\s+im[oó]veis/i, 'CRI')
      .replace(/registro\s+de\s+im[oó]veis/i, 'CRI')
      .replace(/c\.?\s*r\.?\s*i\.?/i, 'CRI')
      .replace(/\s+/g, ' ')
      .trim();
  } else {
    const mCart = s.match(
      /\b((?:\d{1,2}\s*[º°ª]\s*)?cart[oó]rio\s+[A-Za-zÀ-ÿ0-9º°ª]+(?:\s+[A-Za-zÀ-ÿ0-9º°ª]+){0,3})/i,
    );
    if (mCart?.[1]) {
      cartorio = mCart[1].replace(/\s+/g, ' ').trim();
    } else if (deNomeArquivo) {
      const mSeg = s.match(
        /(?:matr[ií]cula|matr\.?|mat\.?)\s*[\d.\s]+\s*[-–]\s*([A-Za-zÀ-ÿ0-9º°ª\s]{2,24}?)(?:\s*[-–]\s*(?:proc|peeq|otim|$)|$)/i,
      );
      if (mSeg?.[1]) cartorio = mSeg[1].replace(/\s+/g, ' ').trim();
    }
  }
  return { matriculas: Array.from(matSet), cartorio };
}

function extrairInfoArispDeFontes(
  fontesTexto: ReadonlyArray<string>,
  opts: { deNomeArquivo?: boolean } = {},
): string {
  const matSet = new Set<string>();
  let cartorio = '';
  for (const f of fontesTexto) {
    const info = extrairMatriculaECartorioTexto(f, opts);
    for (const mat of info.matriculas) matSet.add(mat);
    if (!cartorio && info.cartorio) cartorio = info.cartorio;
  }
  if (matSet.size > 1) return '';
  const partes: string[] = [];
  if (matSet.size === 1) partes.push(`Mat ${Array.from(matSet)[0]}`);
  if (cartorio) partes.push(cartorio);
  return partes.join(' - ');
}

export async function extrairTextoPdfSeguro(u8: Uint8Array): Promise<string> {
  if (!u8 || !u8.byteLength) return '';
  const lib = obterPdfJsLib();
  if (!lib) return '';
  let doc: {
    numPages?: number;
    getPage: (n: number) => Promise<{
      getTextContent: () => Promise<{ items?: Array<{ str?: string }> }>;
    }>;
    destroy?: () => Promise<void> | void;
  } | null = null;
  try {
    const task = lib.getDocument({ data: u8.slice(), disableWorker: true, verbosity: 0 });
    doc = await task.promise;
    const total = doc.numPages || 0;
    if (!total) return '';
    const idxs = Array.from(new Set([1, Math.min(2, total), total]));
    const partes: string[] = [];
    for (const pno of idxs) {
      try {
        const page = await doc.getPage(pno);
        const tc = await page.getTextContent();
        const txt = Array.isArray(tc?.items)
          ? tc.items.map((it) => (it && it.str ? it.str : '')).join(' ')
          : '';
        if (txt.trim()) partes.push(txt);
      } catch {
        // Ignora erro de página isolada
      }
    }
    return partes.join('\n').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  } finally {
    if (doc && typeof doc.destroy === 'function') {
      try {
        await doc.destroy();
      } catch {
        // Ignora
      }
    }
  }
}

function chaveConteudoPdfArisp(textoPdf: string, numPaginas: number): string {
  const s = String(textoPdf || '');
  if (!s) return '';
  const mCnm = s.match(/\b(\d{6}\.\d\.\d{7}-\d{2})\b/);
  if (mCnm?.[1]) return `CNM:${mCnm[1]}|${numPaginas || 0}`;
  const mPed = s.match(/pedido\s*n[º°o.]*\s*[:-]?\s*(\d{1,3}(?:\.\d{3})+|\d{4,12})/i);
  if (mPed?.[1]) return `PED:${mPed[1].replace(/\D/g, '')}|${numPaginas || 0}`;
  return '';
}

function ehNomeGenericoArisp(nomeArq: string): boolean {
  const norm = normCmp(nomeArq || '');
  if (!norm) return true;
  if (norm.startsWith('CONSULTA NA ARISP')) return true;
  const info = extrairMatriculaECartorioTexto(nomeArq, { deNomeArquivo: true });
  if (!info.matriculas.length && /^(?:ARISP|ANEXO|CERTIDAO|DOCUMENTO)\b/.test(norm)) return true;
  return false;
}

function montarNomeArquivoEmpresa(
  nomeEmpresa: string,
  tarefasOrdenadas: ReadonlyArray<TarefaPoupaPdf>,
): string {
  const contagemTipo: Record<string, number> = {};
  for (const t of tarefasOrdenadas) {
    const k = t.tipoTarefa || t.nomeTarefa || '';
    contagemTipo[k] = (contagemTipo[k] ?? 0) + 1;
  }
  const itensRotulo: string[] = [];
  const vistos = new Set<string>();
  for (const t of tarefasOrdenadas) {
    const k = t.tipoTarefa || t.nomeTarefa || '';
    const sigla = siglaPesquisaArgos(t, (contagemTipo[k] ?? 0) > 1);
    const tag = `${sigla} ${t.resultadoPositivo ? 'OK' : 'NEG'}`;
    if (!vistos.has(tag)) {
      vistos.add(tag);
      itensRotulo.push(tag);
    }
  }
  const empresaLimpa = String(nomeEmpresa || 'Executado').replace(/\s+/g, ' ').trim();
  return `${sanitizarNomeArquivoPoupa(`${empresaLimpa} (${itensRotulo.join(', ')})`)}.pdf`;
}

function nomePartePdf(nomeBase: string, parteIdx: number, totalPartes: number): string {
  if (totalPartes <= 1) return nomeBase;
  const semExt = String(nomeBase || 'documento.pdf').replace(/\.pdf$/i, '');
  return `${sanitizarNomeArquivoPoupa(`${semExt} - Parte ${parteIdx} de ${totalPartes}`)}.pdf`;
}

export async function gerarPdfUnicoPoupa(
  numeroProcesso: string,
  tarefasSelecionadas: ReadonlyArray<TarefaPoupaPdf>,
  api: PoupaPdfApiBridge,
  opts: GerarPdfUnicoOpcoes = {},
): Promise<GerarPdfUnicoResultado> {
  if (!numeroProcesso) throw new Error('Número do processo não informado.');
  if (!tarefasSelecionadas || tarefasSelecionadas.length === 0) {
    throw new Error('Selecione ao menos uma pesquisa para gerar o PDF.');
  }

  const lib = obterPdfLib();
  const tarefasOrdenadas = ordenarPositivasDepoisNegativas(tarefasSelecionadas);
  const incluirCertidao = opts.incluirCertidao !== false;
  const baixarArquivo = opts.download !== false;
  const onStatus = opts.onStatus ?? (() => undefined);

  // Fallback seguro caso PDFLib não esteja carregada no ambiente: baixa certidão avulsa direta
  if (!lib) {
    const ids = Array.from(
      new Set(tarefasOrdenadas.map((t) => t.idTarefa).filter((v): v is number => Boolean(v))),
    );
    onStatus('PDFLib indisponível — baixando certidão avulsa diretamente...');
    const certBytes = await api.obterCertidaoReaproveitamentoPdf(numeroProcesso, ids);
    const nomeFallback = opts.nomeArquivo || `Poupa Convenios - ${numeroProcesso}.pdf`;
    if (baixarArquivo) {
      dispararDownloadPdfBlob(certBytes, nomeFallback);
    }
    return {
      nomeArquivo: nomeFallback,
      totalPaginas: 1,
      bytesFinal: certBytes.byteLength,
      partes: [
        {
          nomeArquivo: nomeFallback,
          totalPaginas: 1,
          bytesFinal: certBytes.byteLength,
          parte: 1,
          totalPartes: 1,
        },
      ],
      tarefasProcessadas: tarefasOrdenadas.length,
      anexosMesclados: 0,
      resumoArquivos: [
        {
          origem: 'certidao',
          nome: 'Certidão de Reaproveitamento (fallback sem PDFLib)',
          paginas: 1,
          bytes: certBytes.byteLength,
        },
      ],
      avisos: ['PDFLib não carregada — anexos não puderam ser mesclados; apenas certidão baixada.'],
    };
  }

  const { PDFDocument } = lib;
  const pdfFinal = await PDFDocument.create();
  const avisos: string[] = [];
  const resumoArquivos: ResumoArquivoMesclado[] = [];
  let totalPaginas = 0;

  const fontesArisp: string[] = [];
  if (opts.enriquecerNomeArisp) {
    for (const t of tarefasOrdenadas) {
      fontesArisp.push(
        t.rotuloTarefa || '',
        t.nomeTarefa || '',
        t.descricaoResultado || '',
        t.observacao || '',
      );
    }
  }

  if (incluirCertidao) {
    onStatus('Gerando certidão/sumário no Argos...');
    const ids = Array.from(
      new Set(tarefasOrdenadas.map((t) => t.idTarefa).filter((v): v is number => Boolean(v))),
    );
    const certBytes = await api.obterCertidaoReaproveitamentoPdf(numeroProcesso, ids);
    if (opts.enriquecerNomeArisp) {
      const txtCert = await extrairTextoPdfSeguro(certBytes);
      if (txtCert) fontesArisp.push(txtCert);
    }
    const pagsCert = await anexarBytesAoPdf(
      pdfFinal,
      certBytes,
      'application/pdf',
      'Certidao_Reaproveitamento.pdf',
      avisos,
    );
    totalPaginas += pagsCert;
    resumoArquivos.push({
      origem: 'certidao',
      nome: 'Certidão de Reaproveitamento',
      paginas: pagsCert,
      bytes: certBytes.byteLength,
    });
  }

  const filaDownloads: ItemFilaDownloadPoupa[] = [];
  if (Array.isArray(opts.arquivosPreFiltrados)) {
    for (const item of opts.arquivosPreFiltrados) {
      if (
        opts.enriquecerNomeArisp &&
        item.arquivo?.nomeArquivo &&
        !ehNomeGenericoArisp(item.arquivo.nomeArquivo)
      ) {
        fontesArisp.push(item.arquivo.nomeArquivo);
      }
      filaDownloads.push(item);
    }
  } else {
    const tarefasComAnexo = tarefasOrdenadas.filter((t) => t.possuiAnexo && t.idTarefa && t.idResultado);
    for (let i = 0; i < tarefasComAnexo.length; i++) {
      const t = tarefasComAnexo[i]!;
      onStatus(`Listando anexos (${i + 1}/${tarefasComAnexo.length}) — ${t.rotuloTarefa}...`);
      try {
        const arqs = await api.listarArquivosTarefa(t.idTarefa!, t.idResultado!);
        for (const arq of arqs) {
          if (opts.enriquecerNomeArisp && arq?.nomeArquivo && !ehNomeGenericoArisp(arq.nomeArquivo)) {
            fontesArisp.push(arq.nomeArquivo);
          }
          filaDownloads.push({ tarefa: t, arquivo: arq });
        }
      } catch (err) {
        avisos.push(
          `Falha ao listar anexos tarefa ${t.idTarefa}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  const maxLadoLote = filaDownloads.length >= 4 ? 1020 : IMG_MAX_LADO_PX;
  const hashesInseridos = new Set<string>();
  const chavesConteudoInseridas = new Set<string>();
  const matsJaEmitidas = opts.matriculasEmitidasGlobal ?? null;

  for (let i = 0; i < filaDownloads.length; i++) {
    const { tarefa, arquivo } = filaDownloads[i]!;
    const nomeArq = arquivo.nomeArquivo || `anexo_${arquivo.id}.pdf`;
    onStatus(`Baixando e comprimindo anexo ${i + 1}/${filaDownloads.length}: ${nomeArq}`);
    try {
      const { bytes, contentType } = await api.baixarArquivoAnexo(
        tarefa.idTarefa!,
        tarefa.idResultado!,
        arquivo.id,
      );
      const sigHash = hashBytesRapido(bytes);
      if (hashesInseridos.has(sigHash)) {
        avisos.push(`Anexo duplicado ignorado (bytes): ${nomeArq}`);
        continue;
      }
      hashesInseridos.add(sigHash);

      const ehPdf = isPdfBytes(bytes) || contentType.includes('pdf');
      if (ehPdf && (opts.dedupConteudoArisp || opts.enriquecerNomeArisp)) {
        const txtPdf = await extrairTextoPdfSeguro(bytes);
        if (txtPdf) {
          if (opts.enriquecerNomeArisp) fontesArisp.push(txtPdf);
          if (opts.dedupConteudoArisp) {
            let numPagsPdf = 0;
            try {
              const tmpDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
              numPagsPdf = tmpDoc.getPageCount();
            } catch {
              // Ignora
            }
            const chaveCont = chaveConteudoPdfArisp(txtPdf, numPagsPdf);
            if (chaveCont && chavesConteudoInseridas.has(chaveCont)) {
              avisos.push(`Anexo duplicado ignorado (${chaveCont}): ${nomeArq}`);
              continue;
            }
            if (chaveCont) chavesConteudoInseridas.add(chaveCont);
            if (matsJaEmitidas) {
              const infoTxt = extrairMatriculaECartorioTexto(txtPdf, { deNomeArquivo: false });
              const matUnica = infoTxt.matriculas[0];
              if (infoTxt.matriculas.length === 1 && matUnica && matsJaEmitidas.has(matUnica)) {
                avisos.push(`Matrícula já emitida ignorada (Mat ${matUnica}): ${nomeArq}`);
                continue;
              }
            }
          }
        }
      }

      const pags = await anexarBytesAoPdf(pdfFinal, bytes, contentType, nomeArq, avisos, maxLadoLote);
      totalPaginas += pags;
      resumoArquivos.push({
        origem: 'anexo',
        idTarefa: tarefa.idTarefa,
        rotuloTarefa: tarefa.rotuloTarefa,
        resultadoPositivo: tarefa.resultadoPositivo,
        idArquivo: arquivo.id,
        nome: nomeArq,
        paginas: pags,
        bytes: bytes.byteLength,
      });
    } catch (err) {
      avisos.push(
        `Falha ao mesclar "${nomeArq}" (tarefa ${tarefa.idTarefa}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const SAVE_OPTS_COMPRIMIDO = { useObjectStreams: true, addDefaultPage: false };

  const salvarFatia = async (pdfOrigem: PdfLibDocLike, inicio: number, fim: number): Promise<Uint8Array> => {
    const sub = await PDFDocument.create();
    const indices: number[] = [];
    for (let p = inicio; p < fim; p++) indices.push(p);
    const copiadas = await sub.copyPages(pdfOrigem, indices);
    for (const pg of copiadas) sub.addPage(pg);
    return sub.save(SAVE_OPTS_COMPRIMIDO);
  };

  const dividirPdfAteLimite = async (
    pdfOrigem: PdfLibDocLike,
    bytesIniciais: Uint8Array,
    maxBytes: number,
  ): Promise<Array<{ bytes: Uint8Array; paginas: number }>> => {
    const totalPgs = pdfOrigem.getPageCount();
    if (bytesIniciais.byteLength <= maxBytes || totalPgs <= 1) {
      return [{ bytes: bytesIniciais, paginas: totalPgs }];
    }

    const partes: Array<{ bytes: Uint8Array; paginas: number }> = [];
    const mediaPorPag = Math.max(1, bytesIniciais.byteLength / totalPgs);
    let cursor = 0;

    while (cursor < totalPgs) {
      const restantes = totalPgs - cursor;
      let qtd = Math.max(1, Math.min(restantes, Math.floor((maxBytes * 0.92) / mediaPorPag)));
      onStatus(
        `Compactando e dividindo parte ${partes.length + 1} (págs ${cursor + 1}-${cursor + qtd}/${totalPgs})...`,
      );
      let sliceBytes = await salvarFatia(pdfOrigem, cursor, cursor + qtd);

      if (sliceBytes.byteLength > maxBytes && qtd > 1) {
        let lo = 1;
        let hi = qtd - 1;
        let melhorQtd = 1;
        let melhorBytes: Uint8Array | null = null;
        while (lo <= hi) {
          const mid = Math.floor((lo + hi) / 2);
          const cand = await salvarFatia(pdfOrigem, cursor, cursor + mid);
          if (cand.byteLength <= maxBytes) {
            melhorQtd = mid;
            melhorBytes = cand;
            lo = mid + 1;
          } else {
            hi = mid - 1;
          }
        }
        qtd = melhorQtd;
        sliceBytes = melhorBytes ?? (await salvarFatia(pdfOrigem, cursor, cursor + 1));
      } else if (sliceBytes.byteLength < maxBytes * 0.72 && cursor + qtd < totalPgs) {
        for (let step = 0; step < 2 && cursor + qtd < totalPgs; step++) {
          const fator = Math.min(1.6, (maxBytes * 0.92) / Math.max(1, sliceBytes.byteLength));
          const novaQtd = Math.min(totalPgs - cursor, Math.max(qtd + 1, Math.floor(qtd * fator)));
          if (novaQtd <= qtd) break;
          const cand = await salvarFatia(pdfOrigem, cursor, cursor + novaQtd);
          if (cand.byteLength <= maxBytes) {
            qtd = novaQtd;
            sliceBytes = cand;
          } else {
            break;
          }
        }
      }

      partes.push({ bytes: sliceBytes, paginas: qtd });
      cursor += qtd;
    }
    return partes;
  };

  onStatus(`Otimizando e salvando PDF (${totalPaginas} páginas)...`);
  deduplicarStreamsIdenticosPdfLib(pdfFinal);
  const pdfBytes = await pdfFinal.save(SAVE_OPTS_COMPRIMIDO);

  let nomeSaida = opts.nomeArquivo || `Poupa Convenios - ${numeroProcesso}.pdf`;
  if (opts.enriquecerNomeArisp) {
    const detalheArisp = extrairInfoArispDeFontes(fontesArisp);
    if (detalheArisp) {
      const baseEmp = opts.nomeCurtoEmpresa || 'Executado';
      nomeSaida = `${sanitizarNomeArquivoPoupa(`${baseEmp} (ARISP OK - ${detalheArisp})`)}.pdf`;
    }
  }

  const limiteBytes = opts.maxBytes ?? MAX_PDF_BYTES_PADRAO;
  const partes = await dividirPdfAteLimite(pdfFinal, pdfBytes, limiteBytes);

  const arquivosGerados: PartePdfGerado[] = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i]!;
    const nomeParte = nomePartePdf(nomeSaida, i + 1, partes.length);
    if (baixarArquivo) {
      dispararDownloadPdfBlob(p.bytes, nomeParte);
      if (i < partes.length - 1) await new Promise((r) => setTimeout(r, 400));
    }
    arquivosGerados.push({
      nomeArquivo: nomeParte,
      totalPaginas: p.paginas,
      bytesFinal: p.bytes.byteLength,
      parte: i + 1,
      totalPartes: partes.length,
    });
  }

  return {
    nomeArquivo: arquivosGerados[0]?.nomeArquivo ?? nomeSaida,
    totalPaginas,
    bytesFinal: arquivosGerados.reduce((acc, a) => acc + a.bytesFinal, 0),
    partes: arquivosGerados,
    tarefasProcessadas: tarefasOrdenadas.length,
    anexosMesclados: resumoArquivos.filter((x) => x.origem === 'anexo').length,
    resumoArquivos,
    avisos,
  };
}

export async function gerarPdfsPorEmpresaPoupa(
  numeroProcesso: string,
  tarefasSelecionadas: ReadonlyArray<TarefaPoupaPdf>,
  api: PoupaPdfApiBridge,
  opts: GerarPdfsPorEmpresaOpcoes = {},
): Promise<GerarPdfsPorEmpresaResultado> {
  if (!numeroProcesso) throw new Error('Número do processo não informado.');
  if (!tarefasSelecionadas || tarefasSelecionadas.length === 0) {
    throw new Error('Selecione ao menos uma pesquisa.');
  }

  const onStatus = opts.onStatus ?? (() => undefined);
  const separarPosNeg = opts.separarPositivasNegativas !== false;

  const gruposMap = new Map<
    string,
    { documento: string; nomeEmpresa: string; tarefas: TarefaPoupaPdf[] }
  >();
  for (const t of tarefasSelecionadas) {
    const doc = t.documentoExecutado || 'SEM_DOC';
    let grp = gruposMap.get(doc);
    if (!grp) {
      grp = { documento: doc, nomeEmpresa: t.nomeExecutado || doc, tarefas: [] };
      gruposMap.set(doc, grp);
    }
    grp.tarefas.push(t);
  }

  const grupos = Array.from(gruposMap.values());
  const nomesCurtos = abreviarNomesEmpresas(grupos);

  const ehArisp = (t: TarefaPoupaPdf) =>
    String(t.tipoTarefa || t.nomeTarefa || '').toUpperCase().includes('ARISP');
  const ehRenajud = (t: TarefaPoupaPdf) =>
    String(t.tipoTarefa || t.nomeTarefa || '').toUpperCase().includes('RENAJUD');

  const extrairIndiceParteArisp = (nomeArq: string): number => {
    const s = String(nomeArq || '')
      .replace(/\.pdf$/i, '')
      .trim();
    const m = s.match(/(?:[-_\s](?:otimizado|parte|pt|pag)[-_. \s]*|_)(\d{1,3})$/i);
    return m?.[1] ? parseInt(m[1], 10) : 0;
  };

  const chaveImovelCanonica = (matricula: string, cartorio: string): string => {
    if (!matricula) return '';
    const cNorm = normCmp(cartorio || '');
    const mOficio =
      cNorm.match(/\b(\d{1,2})\s*(?:O|º|°)?\s*(?:CRI|CARTORIO|SP|OFICIO|RI)\b/) ||
      cNorm.match(/^(\d{1,2})SP$/);
    const sufixo = mOficio?.[1]
      ? `CRI${mOficio[1]}`
      : cNorm.replace(/[^A-Z0-9]/g, '').slice(0, 12);
    return `${matricula}|${sufixo}`;
  };

  interface LotePoupa {
    documento: string;
    nomeEmpresa: string;
    nomeCurto: string;
    tipoLote: string;
    tarefas: TarefaPoupaPdf[];
    arquivosPreFiltrados?: ItemFilaDownloadPoupa[];
    enriquecerNoMerge?: boolean;
    nomeArquivo: string;
  }

  const lotes: LotePoupa[] = [];
  const matriculasEmitidasGlobal = new Set<string>();

  for (const g of grupos) {
    const nomeCurto = nomesCurtos.get(g.documento) ?? g.nomeEmpresa;
    const ordenadas = ordenarPositivasDepoisNegativas(g.tarefas);

    if (!separarPosNeg) {
      lotes.push({
        documento: g.documento,
        nomeEmpresa: g.nomeEmpresa,
        nomeCurto,
        tipoLote: 'UNICO_EMPRESA',
        tarefas: ordenadas,
        nomeArquivo: montarNomeArquivoEmpresa(nomeCurto, ordenadas),
      });
      continue;
    }

    const pos = ordenadas.filter((t) => t.resultadoPositivo);
    const neg = ordenadas.filter((t) => !t.resultadoPositivo);

    const posArisp = pos.filter(ehArisp);
    const posRenajud = pos.filter((t) => !ehArisp(t) && ehRenajud(t));
    const posDemais = pos.filter((t) => !ehArisp(t) && !ehRenajud(t));

    for (let idx = 0; idx < posArisp.length; idx++) {
      const tArisp = posArisp[idx]!;
      let arqsArisp: ArquivoTarefaArgos[] = [];
      if (tArisp.possuiAnexo && tArisp.idTarefa && tArisp.idResultado) {
        onStatus(`Listando anexos ARISP de ${nomeCurto}...`);
        try {
          arqsArisp = await api.listarArquivosTarefa(tArisp.idTarefa, tArisp.idResultado);
        } catch {
          arqsArisp = [];
        }
      }
      if (!arqsArisp.length) {
        const sufixo = posArisp.length > 1 ? ` ${idx + 1}` : '';
        lotes.push({
          documento: g.documento,
          nomeEmpresa: g.nomeEmpresa,
          nomeCurto,
          tipoLote: 'ARISP_OK',
          tarefas: [tArisp],
          arquivosPreFiltrados: [],
          nomeArquivo: `${sanitizarNomeArquivoPoupa(`${nomeCurto} (ARISP OK${sufixo})`)}.pdf`,
        });
      } else {
        const nomesVistosTarefa = new Set<string>();
        const gruposMat = new Map<
          string,
          {
            kImovel: string;
            detalhe: string;
            itens: Array<{ arq: ArquivoTarefaArgos; parteNum: number }>;
          }
        >();
        const avulsos: Array<{ arq: ArquivoTarefaArgos; detalhe: string }> = [];

        for (const arq of arqsArisp) {
          const nomeRaw = String(arq?.nomeArquivo || '');
          const chaveNome = normCmp(nomeRaw);
          if (chaveNome && nomesVistosTarefa.has(chaveNome)) continue;
          if (chaveNome) nomesVistosTarefa.add(chaveNome);

          const info = extrairMatriculaECartorioTexto(nomeRaw, { deNomeArquivo: true });
          const detalhe = extrairInfoArispDeFontes([nomeRaw], { deNomeArquivo: true });
          const parteNum = extrairIndiceParteArisp(nomeRaw);

          const matUnica = info.matriculas[0];
          if (info.matriculas.length === 1 && matUnica) {
            const kImovel = chaveImovelCanonica(matUnica, info.cartorio);
            let gm = gruposMat.get(kImovel);
            if (!gm) {
              gm = { kImovel, detalhe: detalhe || `Mat ${matUnica}`, itens: [] };
              gruposMat.set(kImovel, gm);
            }
            gm.itens.push({ arq, parteNum });
          } else {
            avulsos.push({ arq, detalhe });
          }
        }

        for (const grp of gruposMat.values()) {
          if (grp.kImovel && matriculasEmitidasGlobal.has(grp.kImovel)) continue;
          if (grp.kImovel) matriculasEmitidasGlobal.add(grp.kImovel);
          grp.itens.sort((a, b) => a.parteNum - b.parteNum);
          const baseNome = `${nomeCurto} (ARISP OK - ${grp.detalhe})`;
          lotes.push({
            documento: g.documento,
            nomeEmpresa: g.nomeEmpresa,
            nomeCurto,
            tipoLote: 'ARISP_OK',
            tarefas: [tArisp],
            arquivosPreFiltrados: grp.itens.map((x) => ({ tarefa: tArisp, arquivo: x.arq })),
            enriquecerNoMerge: false,
            nomeArquivo: `${sanitizarNomeArquivoPoupa(baseNome)}.pdf`,
          });
        }

        for (let ai = 0; ai < avulsos.length; ai++) {
          const av = avulsos[ai]!;
          const baseNome = av.detalhe
            ? `${nomeCurto} (ARISP OK - ${av.detalhe})`
            : `${nomeCurto} (ARISP OK ${ai + 1})`;
          lotes.push({
            documento: g.documento,
            nomeEmpresa: g.nomeEmpresa,
            nomeCurto,
            tipoLote: 'ARISP_OK',
            tarefas: [tArisp],
            arquivosPreFiltrados: [{ tarefa: tArisp, arquivo: av.arq }],
            enriquecerNoMerge: !av.detalhe,
            nomeArquivo: `${sanitizarNomeArquivoPoupa(baseNome)}.pdf`,
          });
        }
      }
    }

    if (posRenajud.length) {
      lotes.push({
        documento: g.documento,
        nomeEmpresa: g.nomeEmpresa,
        nomeCurto,
        tipoLote: 'RENAJUD_OK',
        tarefas: posRenajud,
        nomeArquivo: montarNomeArquivoEmpresa(nomeCurto, posRenajud),
      });
    }
    if (posDemais.length) {
      lotes.push({
        documento: g.documento,
        nomeEmpresa: g.nomeEmpresa,
        nomeCurto,
        tipoLote: 'DEMAIS_OK',
        tarefas: posDemais,
        nomeArquivo: montarNomeArquivoEmpresa(nomeCurto, posDemais),
      });
    }
    if (neg.length) {
      lotes.push({
        documento: g.documento,
        nomeEmpresa: g.nomeEmpresa,
        nomeCurto,
        tipoLote: 'NEGATIVAS',
        tarefas: neg,
        nomeArquivo: montarNomeArquivoEmpresa(nomeCurto, neg),
      });
    }
  }

  const gerados: ArquivoEmpresaGerado[] = [];
  for (let i = 0; i < lotes.length; i++) {
    const lote = lotes[i]!;
    const prefixo = `[${i + 1}/${lotes.length} ${lote.tipoLote}] `;
    const res = await gerarPdfUnicoPoupa(numeroProcesso, lote.tarefas, api, {
      nomeArquivo: lote.nomeArquivo,
      nomeCurtoEmpresa: lote.nomeCurto,
      enriquecerNomeArisp: lote.tipoLote === 'ARISP_OK' && lote.enriquecerNoMerge !== false,
      dedupConteudoArisp: lote.tipoLote === 'ARISP_OK',
      matriculasEmitidasGlobal,
      arquivosPreFiltrados: lote.arquivosPreFiltrados,
      incluirCertidao: opts.incluirCertidao,
      download: opts.download,
      maxBytes: opts.maxBytes,
      onStatus: (msg) => onStatus(`${prefixo}${msg}`),
    });
    const partesLote = res.partes.length
      ? res.partes
      : [
          {
            nomeArquivo: res.nomeArquivo,
            totalPaginas: res.totalPaginas,
            bytesFinal: res.bytesFinal,
            parte: 1,
            totalPartes: 1,
          },
        ];
    for (const pt of partesLote) {
      gerados.push({
        documento: lote.documento,
        nomeEmpresa: lote.nomeEmpresa,
        tipoLote: lote.tipoLote,
        nomeArquivo: pt.nomeArquivo,
        totalPaginas: pt.totalPaginas,
        bytesFinal: pt.bytesFinal,
        parte: pt.parte,
        totalPartes: pt.totalPartes,
        avisos: res.avisos,
      });
    }
    if (opts.download !== false && i < lotes.length - 1) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  return {
    numeroProcesso,
    modo: separarPosNeg ? '2_por_empresa_pos_neg' : '1_por_empresa',
    totalArquivos: gerados.length,
    arquivos: gerados,
  };
}
