import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PDFLIB_LIB_URL,
  PDFJS_LIB_URL,
  PDFJS_WORKER_FALLBACK_URL,
  TESSERACT_LIB_URL,
  carregarLibExternaSobDemanda,
  extrairTextoPdfBytes,
  garantirPdfJsLib,
  garantirPdfLibGlobal,
  garantirTesseractLib,
  type PdfJsLibLike,
} from '@/core/docs/leitor-pdf-doc';
import { HCALC_OVERLAY_CSS, HCALC_OVERLAY_ID } from '@/modules/hcalc/overlay-css';
import { extrairTextoDePdfBuffer } from '@/modules/hcalc/pdf-reader';
import { extrairTextoPdfBuffer } from '@/modules/processo/extrator-doc';
import { extrairTextoPdfBytesSisbajud } from '@/modules/sisbajud/extrair-pdf';
import { transformarCssInlineEmCodigo } from '../vite.config';

function limparGlobaisPdf(): void {
  const g = globalThis as Record<string, unknown>;
  delete g.pdfjsLib;
  delete g.PDFLib;
  delete g.Tesseract;
  delete g.GM_xmlhttpRequest;
  if (typeof window !== 'undefined') {
    const w = window as unknown as Record<string, unknown>;
    delete w.pdfjsLib;
    delete w.PDFLib;
    delete w.Tesseract;
  }
}

afterEach(() => {
  limparGlobaisPdf();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Lazy loader de bibliotecas PDF/OCR sob demanda', () => {
  it('expõe URLs canônicas de CDN para pdf.js, worker, pdf-lib e tesseract.js', () => {
    expect(PDFJS_LIB_URL).toBe(
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
    );
    expect(PDFJS_WORKER_FALLBACK_URL).toBe(
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js',
    );
    expect(PDFLIB_LIB_URL).toBe('https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js');
    expect(TESSERACT_LIB_URL).toBe(
      'https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js',
    );
  });

  it('retorna imediatamente sem rede/loader quando global já está definido', async () => {
    const mockPdfJs: PdfJsLibLike = {
      GlobalWorkerOptions: { workerSrc: '/custom/worker.js' },
      getDocument: vi.fn(),
    };
    const mockPdfLib = { PDFDocument: { create: vi.fn() } };
    const mockTess = { recognize: vi.fn() };

    const g = globalThis as Record<string, unknown>;
    g.pdfjsLib = mockPdfJs;
    g.PDFLib = mockPdfLib;
    g.Tesseract = mockTess;

    const loaderSpy = vi.fn(async () => {});

    expect(await garantirPdfJsLib({ loader: loaderSpy })).toBe(mockPdfJs);
    expect(await garantirPdfLibGlobal({ loader: loaderSpy })).toBe(mockPdfLib);
    expect(await garantirTesseractLib({ loader: loaderSpy })).toBe(mockTess);
    expect(loaderSpy).not.toHaveBeenCalled();
  });

  it('carrega via loader injetável e deduplica 2 chamadas concorrentes pela mesma URL', async () => {
    const mockPdfLib = { PDFDocument: { create: vi.fn(), load: vi.fn() } };
    let liberarLoader!: () => void;
    const bloqueio = new Promise<void>((resolveLock) => {
      liberarLoader = resolveLock;
    });

    const loader = vi.fn(async () => {
      await bloqueio;
      (globalThis as Record<string, unknown>).PDFLib = mockPdfLib;
    });

    const p1 = garantirPdfLibGlobal({ loader });
    const p2 = garantirPdfLibGlobal({ loader });

    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader).toHaveBeenCalledWith(PDFLIB_LIB_URL);

    liberarLoader();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(mockPdfLib);
    expect(r2).toBe(mockPdfLib);
  });

  it('mantém cache após sucesso sem chamar loader novamente', async () => {
    const mockTess = { recognize: vi.fn(), createWorker: vi.fn() };
    const loader1 = vi.fn(async () => {
      (globalThis as Record<string, unknown>).Tesseract = mockTess;
    });
    const loader2 = vi.fn(async () => {});

    const first = await garantirTesseractLib({ loader: loader1 });
    const second = await garantirTesseractLib({ loader: loader2 });
    const third = await garantirTesseractLib();

    expect(first).toBe(mockTess);
    expect(second).toBe(mockTess);
    expect(third).toBe(mockTess);
    expect(loader1).toHaveBeenCalledTimes(1);
    expect(loader2).not.toHaveBeenCalled();
  });

  it('permite retry após rejeição ou retorno nulo do loader', async () => {
    const loaderErro = vi.fn(async () => {
      throw new Error('Falha de rede simulada');
    });
    await expect(garantirPdfJsLib({ loader: loaderErro })).rejects.toThrow(
      'Falha de rede simulada',
    );
    expect(loaderErro).toHaveBeenCalledTimes(1);

    const loaderVazio = vi.fn(async () => {
      // Simula script carregado sem expor o global esperado
    });
    expect(await garantirPdfJsLib({ loader: loaderVazio })).toBeNull();
    expect(loaderVazio).toHaveBeenCalledTimes(1);

    const mockPdfJs: PdfJsLibLike = {
      GlobalWorkerOptions: {},
      getDocument: vi.fn(),
    };
    const loaderSucesso = vi.fn(async () => {
      (globalThis as Record<string, unknown>).pdfjsLib = mockPdfJs;
    });

    const recuperado = await garantirPdfJsLib({ loader: loaderSucesso });
    expect(recuperado).toBe(mockPdfJs);
    expect(loaderSucesso).toHaveBeenCalledTimes(1);
  });

  it('configura GlobalWorkerOptions.workerSrc automaticamente ao garantir pdfjsLib', async () => {
    const mockSemWorker: PdfJsLibLike = {
      GlobalWorkerOptions: {},
      getDocument: vi.fn(),
    };

    const lib = await garantirPdfJsLib({
      loader: async () => {
        (globalThis as Record<string, unknown>).pdfjsLib = mockSemWorker;
      },
    });
    expect(lib?.GlobalWorkerOptions?.workerSrc).toBe(PDFJS_WORKER_FALLBACK_URL);

    limparGlobaisPdf();

    const mockComWorkerCustom: PdfJsLibLike = {
      GlobalWorkerOptions: { workerSrc: '/pjekz/assets/pdf/build/pdf.worker.js' },
      getDocument: vi.fn(),
    };
    const libCustom = await garantirPdfJsLib({
      loader: async () => {
        (globalThis as Record<string, unknown>).pdfjsLib = mockComWorkerCustom;
      },
    });
    expect(libCustom?.GlobalWorkerOptions?.workerSrc).toBe('/pjekz/assets/pdf/build/pdf.worker.js');
  });

  it('retorna null limpo em ambiente HappyDOM sem rede quando nenhum loader é passado', async () => {
    const appendSpy = vi.spyOn(document.head, 'appendChild');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    expect(await carregarLibExternaSobDemanda(PDFJS_LIB_URL, 'pdfjsLib')).toBeNull();
    expect(await garantirPdfJsLib()).toBeNull();
    expect(await garantirPdfLibGlobal()).toBeNull();
    expect(await garantirTesseractLib()).toBeNull();
    expect(await extrairTextoPdfBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe('');

    expect(appendSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('em navegador real faz fallback via gmRequest com <script> inline quando <script src> falha', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/125.0.0.0');

    const mockPdfLib = { PDFDocument: { create: vi.fn() } };
    const gmSpy = vi.fn((details: { url: string; onload?: (res: { status: number; responseText: string }) => void }) => {
      expect(details.url).toBe(PDFLIB_LIB_URL);
      details.onload?.({
        status: 200,
        responseText: '/* mock PDFLib inline bundle */',
      });
    });
    (globalThis as Record<string, unknown>).GM_xmlhttpRequest = gmSpy;

    const appendSpy = vi.spyOn(document.head, 'appendChild').mockImplementation((node: Node) => {
      const script = node as HTMLScriptElement;
      if (script.src) {
        queueMicrotask(() => script.onerror?.(new Event('error')));
      } else if (script.textContent?.includes('mock PDFLib')) {
        (globalThis as Record<string, unknown>).PDFLib = mockPdfLib;
      }
      return node;
    });

    const loaded = await garantirPdfLibGlobal();
    expect(loaded).toBe(mockPdfLib);
    expect(gmSpy).toHaveBeenCalledTimes(1);
    expect(appendSpy).toHaveBeenCalledTimes(2);
  });

  it('consumidores preservam erros esperados e respeitam opts.permitirOcr === false sem carregar Tesseract', async () => {
    await expect(extrairTextoPdfBuffer(new ArrayBuffer(8))).rejects.toThrow('pdf.js não disponível');
    await expect(extrairTextoPdfBytesSisbajud(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).rejects.toThrow(
      'pdf.js (pdfjsLib) indisponível para leitura de PDF.',
    );

    const mockDoc = {
      numPages: 1,
      getPage: vi.fn(async () => ({
        getTextContent: async () => ({ items: [{ str: 'SEM VALOR MONETARIO', transform: [1, 0, 0, 1, 10, 20] }] }),
        getViewport: () => ({ width: 100, height: 100 }),
        render: () => ({ promise: Promise.resolve() }),
      })),
    };
    const mockPdfjs = {
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: vi.fn(() => ({ promise: Promise.resolve(mockDoc) })),
    };

    const resSemOcr = await extrairTextoDePdfBuffer(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
      permitirOcr: false,
      pdfjsLib: mockPdfjs,
    });
    expect(resSemOcr.viaOcr).toBe(false);
    expect(resSemOcr.texto).toBe('SEM VALOR MONETARIO');
  });

  it('overlay-css.ts exporta HCALC_OVERLAY_CSS minificável pelo minifyInlineCssPlugin()', () => {
    expect(HCALC_OVERLAY_CSS).toContain(`#${HCALC_OVERLAY_ID}`);
    const srcCss = readFileSync(resolve(__dirname, '../src/modules/hcalc/overlay-css.ts'), 'utf8');
    const minificado = transformarCssInlineEmCodigo(srcCss);
    expect(minificado.length).toBeLessThan(srcCss.length);
  });
});
