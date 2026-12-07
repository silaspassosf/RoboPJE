// Extração do texto da decisão aberta na tela /detalhe do PJe.
// Suporta:
// 1) window.pjeExtrair (se presente)
// 2) Editor HTML direto (mat-card.container-html / .conteudo-html)
// 3) Visualizador PDF embarcado (object.conteudo-pdf / iframe.conteudo-pdf via pdfjsLib ou #viewer)
// 4) Iframes HTML acessíveis + seleção atual do usuário
// 5) Fallback via API REST para o documento selecionado na timeline (se HTML)

import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';

function limparTextoExtraido(texto: unknown): string {
  return String(texto ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textoVisivelDoElemento(el: Element | null | undefined): string {
  if (!el) return '';
  const htmlEl = el as HTMLElement;
  return limparTextoExtraido(htmlEl.innerText || htmlEl.textContent || '');
}

function extrairEditorHtmlDireto(doc: Document): string {
  const gruposSeletores = [
    'div#documento pje-historico-scroll-documento mat-card.container-html mat-card-content.conteudo-html',
    'mat-card.container-html mat-card-content.conteudo-html',
    'mat-card.container-html',
    '.visualizador-html',
    '.conteudo-html',
    '.documento-html',
    '[class*="container-html"]',
    '[class*="visualizador-html"]',
    '[class*="documento-html"]',
  ];

  for (const sel of gruposSeletores) {
    const candidatos = Array.from(doc.querySelectorAll(sel));
    let melhor = '';
    for (const el of candidatos) {
      const t = textoVisivelDoElemento(el);
      if (t.length > melhor.length) melhor = t;
    }
    if (melhor.length > 40) {
      const idx = melhor.search(/CONCLUS[AÃ]O/i);
      const fatiado = idx !== -1 && melhor.length - idx > 50 ? melhor.slice(idx) : melhor;
      return fatiado;
    }
  }
  return '';
}

interface PdfJsTextItem {
  str: string;
  transform: number[];
}

interface PdfJsLibLike {
  GlobalWorkerOptions?: { workerSrc?: string };
  getDocument: (src: string) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getTextContent: () => Promise<{ items: PdfJsTextItem[] }>;
      }>;
    }>;
  };
}

async function extrairPdfOuHtmlDoObjeto(doc: Document): Promise<string> {
  const el = doc.querySelector(
    'object.conteudo-pdf, iframe.conteudo-pdf, object[type="application/pdf"]',
  ) as HTMLObjectElement | HTMLIFrameElement | null;

  if (!el) return '';

  let inner: Document | null = null;
  const lerInner = (): Document | null => {
    try {
      return el.contentDocument || el.contentWindow?.document || null;
    } catch {
      return null;
    }
  };

  inner = lerInner();
  if (!inner) {
    for (let i = 0; i < 15 && !inner; i++) {
      await new Promise((r) => setTimeout(r, 100));
      inner = lerInner();
    }
  }

  if (!inner) {
    return textoVisivelDoElemento(el);
  }

  const view = inner.defaultView as (Window & { pdfjsLib?: PdfJsLibLike }) | null;
  if (view?.pdfjsLib) {
    try {
      const blobUrl = new URLSearchParams(view.location.search).get('file');
      if (blobUrl) {
        if (view.pdfjsLib.GlobalWorkerOptions) {
          view.pdfjsLib.GlobalWorkerOptions.workerSrc = '/pjekz/assets/pdf/build/pdf.worker.js';
        }
        const pdf = await view.pdfjsLib.getDocument(blobUrl).promise;
        const paginas: string[] = [];

        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const content = await page.getTextContent();
          const linhas: Record<string, Array<{ str: string; x: number }>> = {};

          for (const it of content.items) {
            if (!it.str || !it.str.trim()) continue;
            const y = Math.round(it.transform[5] ?? 0);
            const x = Math.round(it.transform[4] ?? 0);
            const chaveExistente = Object.keys(linhas).find(
              (k) => Math.abs(Number.parseInt(k, 10) - y) <= 4,
            );
            const chave = chaveExistente ?? String(y);
            if (!linhas[chave]) linhas[chave] = [];
            linhas[chave]!.push({ str: it.str, x });
          }

          const pagTexto = Object.keys(linhas)
            .map(Number)
            .sort((a, b) => b - a)
            .map((y) =>
              (linhas[String(y)] ?? [])
                .sort((a, b) => a.x - b.x)
                .map((it) => it.str.trim())
                .filter(Boolean)
                .join(' '),
            )
            .join('\n');

          paginas.push(pagTexto);
        }

        const bruto = limparTextoExtraido(paginas.join('\n\n'));
        if (bruto.length > 40) return bruto;
      }
    } catch (err) {
      console.warn('[RoboPJE][alvara] falha ao extrair PDF via pdfjsLib:', err);
    }
  }

  const viewer = inner.querySelector('#viewer') || inner.body;
  const textoViewer = textoVisivelDoElemento(viewer);
  if (textoViewer.length > 40) return textoViewer;

  return '';
}

function extrairIframesGenericos(doc: Document): string {
  const iframes = Array.from(doc.querySelectorAll('iframe'));
  for (const iframe of iframes) {
    try {
      const inner = iframe.contentDocument || iframe.contentWindow?.document;
      if (!inner?.body) continue;
      const texto = textoVisivelDoElemento(inner.body);
      if (texto.length > 40) return texto;
    } catch {
      // Cross-origin iframe ignorado
    }
  }
  return '';
}

function extrairEmbeds(doc: Document): string {
  const embeds = Array.from(doc.querySelectorAll('embed[type="application/pdf"], embed'));
  for (const embed of embeds) {
    const t = textoVisivelDoElemento(embed);
    if (t.length > 40) return t;
  }
  return '';
}

function extrairSelecaoAtual(): string {
  try {
    return limparTextoExtraido(window.getSelection?.()?.toString() ?? '');
  } catch {
    return '';
  }
}

function detectarIdDocumentoSelecionado(doc: Document): string | null {
  const destacado =
    doc.querySelector('li.tl-item-container.item-selecionado') ||
    doc.querySelector('li.tl-item-container.ativo') ||
    doc.querySelector('li.tl-item-container[style*="rgb(255, 247, 214)"]') ||
    doc.querySelector('li.tl-item-container.pjetools-destaque');

  if (destacado) {
    const link = destacado.querySelector('a.tl-documento:not([target="_blank"])');
    const txt = (link?.textContent ?? '').trim();
    const m = txt.match(/\s-\s([A-Za-z0-9]+)$/);
    if (m?.[1]) return m[1];
  }

  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('idDocumento') || params.get('documento');
  return fromQuery ? fromQuery.trim() : null;
}

async function tentarExtrairViaApiDocumento(
  idProcesso: number,
  doc: Document,
  client: PjeApiClient,
): Promise<string> {
  const idDoc = detectarIdDocumentoSelecionado(doc);
  if (!idDoc) return '';
  try {
    const res = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${encodeURIComponent(idDoc)}/conteudo`,
    );
    const bruto = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    if (!bruto || bruto.length < 40) return '';
    if (/<[a-z][\s\S]*>/i.test(bruto)) {
      const parsed = new DOMParser().parseFromString(bruto, 'text/html');
      return limparTextoExtraido(parsed.body?.textContent ?? '');
    }
    return limparTextoExtraido(bruto);
  } catch {
    return '';
  }
}

export async function obterTextoDecisaoAtual(
  opts: {
    idProcesso?: number | null;
    client?: PjeApiClient;
    doc?: Document;
    timeoutMs?: number;
  } = {},
): Promise<string> {
  const doc = opts.doc ?? document;
  const client = opts.client ?? pjeClientPadrao;

  // 1) Extrator global externo, se existir (ex.: Script/core/extrair.js ainda carregado)
  const w = window as unknown as {
    pjeExtrair?: () => Promise<{ sucesso?: boolean; conteudo_bruto?: string; conteudo?: string }>;
    PjeExtrair?: () => Promise<{ sucesso?: boolean; conteudo_bruto?: string; conteudo?: string }>;
  };
  const extratorExterno = w.pjeExtrair ?? w.PjeExtrair;
  if (typeof extratorExterno === 'function') {
    try {
      const res = await extratorExterno();
      const txt = limparTextoExtraido(res?.conteudo_bruto || res?.conteudo || '');
      if (res?.sucesso !== false && txt.length > 40) {
        return txt;
      }
    } catch {
      // Cai para extrator embutido
    }
  }

  // 2) Tentativa com polling curto (caso o visualizador esteja terminando de renderizar)
  const timeout = opts.timeoutMs ?? 2500;
  const inicio = Date.now();

  while (Date.now() - inicio < timeout) {
    const htmlDireto = extrairEditorHtmlDireto(doc);
    if (htmlDireto.length > 40) return htmlDireto;

    const doObjeto = await extrairPdfOuHtmlDoObjeto(doc);
    if (doObjeto.length > 40) return doObjeto;

    const deIframe = extrairIframesGenericos(doc);
    if (deIframe.length > 40) return deIframe;

    const deEmbed = extrairEmbeds(doc);
    if (deEmbed.length > 40) return deEmbed;

    const selecao = extrairSelecaoAtual();
    if (selecao.length > 40) return selecao;

    if (opts.idProcesso && opts.idProcesso > 0) {
      const viaApi = await tentarExtrairViaApiDocumento(opts.idProcesso, doc, client);
      if (viaApi.length > 40) return viaApi;
    }

    await new Promise((r) => setTimeout(r, 250));
  }

  // Último fallback: seleção curta se o usuário selecionou texto manualmente
  const selecaoFinal = extrairSelecaoAtual();
  if (selecaoFinal.length > 10) return selecaoFinal;

  return '';
}
