import { obterGlobalExterno } from '@/core/gm/sandbox';
import { PjeApiClient, obterXsrfToken, pjeClientPadrao } from '@/core/http/pje-client';

export interface PdfJsLibLike {
  GlobalWorkerOptions?: { workerSrc?: string };
  getDocument: (src: { data: Uint8Array; disableWorker?: boolean } | Uint8Array) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{
          items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>;
        }>;
      }>;
    }>;
  };
}

export interface ExtrairPdfBytesOpcoes {
  maxPaginas?: number;
  ordenarPorCoordenadas?: boolean;
}

export function obterPdfJsLib<T = PdfJsLibLike>(): T | null {
  return obterGlobalExterno<T>('pdfjsLib');
}

export function obterPdfLibGlobal<T = unknown>(): T | null {
  return obterGlobalExterno<T>('PDFLib');
}

export function obterTesseractLib<T = unknown>(): T | null {
  return obterGlobalExterno<T>('Tesseract');
}

export function ehBufferPdf(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  );
}

export function decodificarBase64ParaBytes(b64: string): Uint8Array {
  const limpo = b64.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  const bin = atob(limpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function limparHtmlParaTexto(html: string): string {
  if (!html) return '';
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style').forEach((el) => el.remove());
    return (doc.body?.textContent ?? '')
      .replace(/\u00A0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

export const PDFJS_WORKER_FALLBACK_URL =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

/**
 * Extrai texto de um PDF binário usando `pdfjsLib` (do `@require` ou da página).
 * Garante `GlobalWorkerOptions.workerSrc` (exigido pelo pdf.js 2.16 mesmo com `disableWorker: true`)
 * e, quando `numPages > maxPaginas`, lê primeiras + últimas páginas para não perder os pedidos finais.
 */
export async function extrairTextoPdfBytes(
  dados: Uint8Array | ArrayBuffer,
  opcoes: ExtrairPdfBytesOpcoes = {},
): Promise<string> {
  const pdfjs = obterPdfJsLib();
  if (!pdfjs?.getDocument) return '';

  const bytes = dados instanceof Uint8Array ? dados : new Uint8Array(dados);
  if (!bytes.length) return '';

  try {
    if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_FALLBACK_URL;
    }
    const doc = await pdfjs.getDocument({ data: bytes.slice(), disableWorker: true }).promise;
    const numPages = doc.numPages || 0;
    const limite = opcoes.maxPaginas && opcoes.maxPaginas > 0 ? Math.min(numPages, opcoes.maxPaginas) : numPages;

    const indicesPaginas: number[] = [];
    if (limite >= numPages) {
      for (let i = 1; i <= numPages; i++) indicesPaginas.push(i);
    } else {
      const inicio = Math.ceil(limite / 2);
      const fim = limite - inicio;
      for (let i = 1; i <= inicio; i++) indicesPaginas.push(i);
      for (let i = Math.max(inicio + 1, numPages - fim + 1); i <= numPages; i++) indicesPaginas.push(i);
    }

    const paginas: string[] = [];

    for (const i of indicesPaginas) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const itens = tc.items ?? [];

      if (opcoes.ordenarPorCoordenadas) {
        const ordenados = [...itens].sort((a, b) => {
          const ya = a.transform?.[5] ?? 0;
          const yb = b.transform?.[5] ?? 0;
          if (Math.abs(yb - ya) > 2.5) return yb - ya;
          const xa = a.transform?.[4] ?? 0;
          const xb = b.transform?.[4] ?? 0;
          return xa - xb;
        });
        let linhaAtual = '';
        let yAnterior: number | null = null;
        const linhas: string[] = [];
        for (const it of ordenados) {
          const str = it.str ?? '';
          const y = it.transform?.[5] ?? null;
          if (yAnterior !== null && y !== null && Math.abs(y - yAnterior) > 2.5) {
            if (linhaAtual.trim()) linhas.push(linhaAtual.trim());
            linhaAtual = str;
          } else {
            linhaAtual += (linhaAtual && str ? ' ' : '') + str;
          }
          if (y !== null) yAnterior = y;
        }
        if (linhaAtual.trim()) linhas.push(linhaAtual.trim());
        paginas.push(linhas.join('\n'));
      } else {
        const partes: string[] = [];
        for (const it of itens) {
          if (it.str) partes.push(it.str);
          if (it.hasEOL) partes.push('\n');
        }
        paginas.push(partes.join(' ').replace(/ *\n */g, '\n').trim());
      }
    }

    return paginas.filter(Boolean).join('\n\n').trim();
  } catch (err) {
    console.warn('[RoboPJE][pdf] Falha ao extrair texto do PDF:', err);
    return '';
  }
}

export interface ResultadoLeituraDocApi {
  texto: string;
  html?: string;
  pdfBytes?: Uint8Array;
  tipo: 'html' | 'pdf' | 'texto' | 'vazio';
}

/**
 * Lê o conteúdo de um documento do PJe via API (`/documentos/id/{idDoc}/conteudo`),
 * suportando resposta HTML, JSON (`conteudo` / `conteudoBase64`) ou binário PDF.
 */
export async function lerConteudoDocumentoPjeApi(
  idProcesso: number,
  idDocumento: number | string,
  opcoes: { maxPaginas?: number; client?: PjeApiClient; ordenarPorCoordenadas?: boolean } = {},
): Promise<ResultadoLeituraDocApi> {
  const client = opcoes.client ?? pjeClientPadrao;
  const url = `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDocumento}/conteudo`;

  try {
    const hdrs: Record<string, string> = { Accept: 'application/pdf, application/json, text/html, */*' };
    const xsrf = obterXsrfToken();
    if (xsrf) hdrs['X-XSRF-TOKEN'] = xsrf;
    const rawResp = await fetch(url, { method: 'GET', credentials: 'include', headers: hdrs });
    if (rawResp.ok) {
      const raw = await rawResp.arrayBuffer();
      if (raw.byteLength > 0) {
        const bytes = new Uint8Array(raw);
        if (ehBufferPdf(bytes)) {
          const texto = await extrairTextoPdfBytes(bytes, {
            maxPaginas: opcoes.maxPaginas,
            ordenarPorCoordenadas: opcoes.ordenarPorCoordenadas,
          });
          return { texto, pdfBytes: bytes, tipo: 'pdf' };
        }
        const txtBruto = new TextDecoder('utf-8').decode(bytes).trim();
        if (!txtBruto) return { texto: '', tipo: 'vazio' };

        if (txtBruto.startsWith('{')) {
          try {
            const obj = JSON.parse(txtBruto) as Record<string, unknown>;
            const b64 = typeof obj.conteudoBase64 === 'string' ? obj.conteudoBase64 : '';
            if (b64) {
              const pdfBytes = decodificarBase64ParaBytes(b64);
              if (ehBufferPdf(pdfBytes)) {
                const texto = await extrairTextoPdfBytes(pdfBytes, {
                  maxPaginas: opcoes.maxPaginas,
                  ordenarPorCoordenadas: opcoes.ordenarPorCoordenadas,
                });
                return { texto, pdfBytes, tipo: 'pdf' };
              }
            }
            const html = typeof obj.conteudo === 'string' ? obj.conteudo : '';
            if (html) {
              return { texto: limparHtmlParaTexto(html), html, tipo: 'html' };
            }
          } catch {
            // segue como HTML/texto puro
          }
        }

        if (/<[a-z][\s\S]*>/i.test(txtBruto)) {
          return { texto: limparHtmlParaTexto(txtBruto), html: txtBruto, tipo: 'html' };
        }
        return { texto: txtBruto, tipo: 'texto' };
      }
    }
  } catch {
    // tenta fallback via client.request
  }

  try {
    const respTxt = await client.request<unknown>(url, { method: 'GET' });
    const d = respTxt.data;
    if (typeof d === 'string' && d.trim()) {
      return /<[a-z][\s\S]*>/i.test(d)
        ? { texto: limparHtmlParaTexto(d), html: d, tipo: 'html' }
        : { texto: d.trim(), tipo: 'texto' };
    }
    if (d && typeof d === 'object') {
      const obj = d as Record<string, unknown>;
      if (typeof obj.conteudoBase64 === 'string' && obj.conteudoBase64) {
        const pdfBytes = decodificarBase64ParaBytes(obj.conteudoBase64);
        const texto = await extrairTextoPdfBytes(pdfBytes, {
          maxPaginas: opcoes.maxPaginas,
          ordenarPorCoordenadas: opcoes.ordenarPorCoordenadas,
        });
        return { texto, pdfBytes, tipo: 'pdf' };
      }
      if (typeof obj.conteudo === 'string' && obj.conteudo) {
        return { texto: limparHtmlParaTexto(obj.conteudo), html: obj.conteudo, tipo: 'html' };
      }
    }
  } catch {
    // silencioso
  }

  return { texto: '', tipo: 'vazio' };
}
