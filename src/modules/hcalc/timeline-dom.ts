// Helpers de interação com timeline, processo relacionado, documentos e editor no DOM do PJe para HCalc.

import { limparHtmlParaTexto } from '@/core/docs/leitor-pdf-doc';
import { copiarParaClipboard, obterPageWin } from '@/core/gm/sandbox';
import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import { extrairLista, obterDadosProcesso } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import type { DocumentoTimelineHcalc } from './prep';

export interface ProcessoRelacionadoHcalc {
  id: string;
  numero: string;
  descricaoAssunto: string;
  autuadoEm: string;
  faseProcessual: string;
  descricaoOrgaoJulgador: string;
}

export interface AnexoRecursoHcalc {
  id: string;
  uid: string;
  tipo: 'Depósito' | 'Garantia' | 'Custas' | 'Anexo';
  texto: string;
}

const CNJ_REGEX = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

function formatarDataSimples(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso?.[1] && mIso[2] && mIso[3]) return `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
  const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) return mBr[0];
  return s;
}

export async function copiarMinutaHtml(html: string): Promise<boolean> {
  if (!html) return false;
  return copiarParaClipboard({ texto: limparHtmlParaTexto(html), html });
}

export function inserirHtmlNoEditorPje(html: string): boolean {
  const pageWin = obterPageWin<
    Window & {
      CKEDITOR?: {
        instances?: Record<
          string,
          { insertHtml?: (h: string) => void; setData?: (h: string) => void }
        >;
      };
    }
  >();

  // 1. CKEditor 4 (PJe clássico)
  const instances = pageWin.CKEDITOR?.instances;
  if (instances) {
    const primeira = Object.values(instances)[0];
    if (primeira?.insertHtml) {
      primeira.insertHtml(html);
      return true;
    }
    if (primeira?.setData) {
      primeira.setData(html);
      return true;
    }
  }

  // 2. CKEditor 5 / contenteditable no documento ou iframe
  const editavel = document.querySelector<HTMLElement>(
    '.ck-editor__editable[contenteditable="true"], [contenteditable="true"].cke_editable, [contenteditable="true"]',
  );
  if (editavel) {
    editavel.focus();
    const ok = document.execCommand('insertHTML', false, html);
    if (!ok) {
      editavel.innerHTML = `${editavel.innerHTML}${html}`;
      editavel.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  }

  const iframe = document.querySelector<HTMLIFrameElement>(
    'iframe.cke_wysiwyg_frame, iframe[title*="Editor"]',
  );
  if (iframe?.contentDocument?.body) {
    iframe.contentDocument.body.innerHTML = `${iframe.contentDocument.body.innerHTML}${html}`;
    return true;
  }

  return false;
}

export function baixarHtmlMinuta(html: string, idProc: string): void {
  const completo = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Homologação #${escapeHtml(idProc)}</title></head><body>${html}</body></html>`;
  const blob = new Blob([completo], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `homologacao_${idProc || 'calculos'}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==========================================
// HELPERS DE ATALHOS (SENTENÇA / ACÓRDÃO / RECURSOS) E TIMELINE
// ==========================================

export function montarUrlDocumentoPje(
  idProcesso: string | number,
  uid?: string | null,
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pje.trt2.jus.br';
  const base = `${origin}/pjekz/processo/${encodeURIComponent(String(idProcesso))}/detalhe`;
  const docId = String(uid || '').trim();
  return docId ? `${base}?documentoId=${encodeURIComponent(docId)}` : base;
}

export function encontrarItemTimelineDom(uid: string): HTMLElement | null {
  if (typeof document === 'undefined' || !uid) return null;
  const alvo = String(uid).trim();
  if (!alvo) return null;

  const direto = document.querySelector<HTMLElement>(
    `[data-id-documento="${alvo}"], [data-uid-documento="${alvo}"]`,
  );
  if (direto) {
    return (
      direto.closest<HTMLElement>('li.tl-item-container, .tl-item-container, mat-list-item') ??
      direto
    );
  }

  const itens = document.querySelectorAll<HTMLElement>(
    'li.tl-item-container, .tl-item-container, pje-timeline-item, mat-list-item',
  );
  for (const item of itens) {
    const link = item.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
    const txt = (link?.textContent || item.textContent || '').trim();
    const m = txt.match(/\s-\s([A-Za-z0-9]+)$/);
    if (m?.[1] === alvo || (link && txt.includes(alvo))) {
      return item;
    }
  }
  return null;
}

export async function expandirAnexosTimelineDom(container: HTMLElement): Promise<boolean> {
  try {
    const anexosRoot = container.querySelector('pje-timeline-anexos');
    if (!anexosRoot) return false;
    const toggle = anexosRoot.querySelector<HTMLElement>('div[name="mostrarOuOcultarAnexos"]');
    if (!toggle) return false;
    if (toggle.getAttribute('aria-pressed') === 'true') return true;
    toggle.click();
    await new Promise((r) => window.setTimeout(r, 400));
    return true;
  } catch {
    return false;
  }
}

export async function destacarElementoNaTimelineDom(
  uid: string,
  opts: {
    idProcessoFallback?: string | number;
    clicarDocumento?: boolean;
    clicarAnexoUid?: string;
    clicarAnexoIdx?: number;
  } = {},
): Promise<boolean> {
  const container = encontrarItemTimelineDom(uid);
  if (!container) {
    if (opts.idProcessoFallback) {
      const targetUid = opts.clicarAnexoUid || uid;
      const url = montarUrlDocumentoPje(opts.idProcessoFallback, targetUid);
      window.open(url, '_blank', 'noopener');
      mostrarToast('ℹ️ Documento não visível na timeline atual — aberto em nova aba.', {
        tipo: 'info',
      });
    }
    return false;
  }

  try {
    container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const orig = {
      border: container.style.border,
      background: container.style.background,
      transition: container.style.transition,
    };
    container.style.transition = 'all 0.3s ease';
    container.style.border = '2px solid #fbbf24';
    container.style.background = '#fffbeb';

    window.setTimeout(() => {
      container.style.transition = 'all 0.5s ease';
      container.style.border = orig.border;
      container.style.background = orig.background;
      window.setTimeout(() => {
        container.style.transition = orig.transition;
      }, 500);
    }, 3000);

    if (opts.clicarAnexoUid || opts.clicarAnexoIdx !== undefined) {
      await expandirAnexosTimelineDom(container);
      const links = Array.from(
        container.querySelectorAll<HTMLElement>('a.tl-documento[id^="anexo_"]'),
      );
      const alvo =
        (opts.clicarAnexoUid
          ? links.find((l) => (l.textContent || '').includes(opts.clicarAnexoUid!))
          : undefined) ||
        (opts.clicarAnexoIdx !== undefined ? links[opts.clicarAnexoIdx] : undefined) ||
        links[0];
      if (alvo) {
        alvo.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    } else if (opts.clicarDocumento) {
      const docLink = container.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
      if (docLink) {
        docLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
      window.setTimeout(() => {
        void expandirAnexosTimelineDom(container);
      }, 450);
    } else {
      window.setTimeout(() => {
        void expandirAnexosTimelineDom(container);
      }, 450);
    }
    return true;
  } catch {
    return false;
  }
}

export function extrairAnexosDeDocumento(doc: DocumentoTimelineHcalc): AnexoRecursoHcalc[] {
  const rawAnexos =
    ((doc as unknown as { anexos?: unknown[] }).anexos ??
      (doc.bruto?.anexos as unknown[] | undefined)) ||
    [];
  if (!Array.isArray(rawAnexos)) return [];

  return rawAnexos
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a) => {
      const id = String(a.id ?? a.idDocumento ?? '').trim();
      const uid = String(a.idUnicoDocumento ?? a.codigoDocumento ?? a.uid ?? id).trim();
      const texto = String(a.titulo ?? a.descricao ?? a.tipo ?? a.nome ?? '').trim();
      const norm = normalizarTexto(`${texto} ${String(a.tipo ?? '')}`);
      let tipo: AnexoRecursoHcalc['tipo'] = 'Anexo';
      if (norm.includes('seguro garantia') || norm.includes('apolice') || norm.includes('garantia')) {
        tipo = 'Garantia';
      } else if (
        norm.includes('deposito') ||
        norm.includes('guia') ||
        norm.includes('siscondj') ||
        norm.includes('comprovante')
      ) {
        tipo = 'Depósito';
      } else if (norm.includes('custa') || norm.includes('gru') || norm.includes('darf')) {
        tipo = 'Custas';
      }
      return { id: id || uid, uid: uid || id, tipo, texto: texto || tipo };
    });
}

// ==========================================
// HELPERS DE PROCESSO PRINCIPAL RELACIONADO (CUMPRIMENTO DE SENTENÇA)
// ==========================================

export function extrairNumeroCnjDoDom(): string | null {
  if (typeof document === 'undefined') return null;
  const fontes = [
    document.querySelector('pje-cabecalho')?.textContent,
    document.querySelector('h1, .numero-processo, [class*="numero-processo"]')?.textContent,
    document.title,
  ];
  for (const txt of fontes) {
    const m = String(txt || '').match(CNJ_REGEX);
    if (m) return m[0];
  }
  return null;
}

export async function obterNumeroProcessoHcalc(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string | null> {
  if (Number.isFinite(idProcesso) && idProcesso > 0) {
    try {
      const dados = await obterDadosProcesso(idProcesso, client);
      const dadosBasicos = dados.dadosBasicos as Record<string, unknown> | undefined;
      const candidatos = [
        dados.numero,
        dados.numeroProcesso,
        dados.numeroFormatado,
        dadosBasicos?.numero,
      ];
      for (const c of candidatos) {
        const s = String(c ?? '').trim();
        const m = s.match(CNJ_REGEX);
        if (m) return m[0];
        if (s.length >= 20) return s;
      }
    } catch {
      // Fallback DOM abaixo
    }
  }
  return extrairNumeroCnjDoDom();
}

export async function buscarProcessosRelacionadosHcalc(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{
  idAtivo: string;
  numeroAtivo: string;
  relacionados: ProcessoRelacionadoHcalc[];
}> {
  const idAtivo = String(idProcesso);
  const numeroAtivo = await obterNumeroProcessoHcalc(idProcesso, client);
  if (!numeroAtivo) {
    throw new Error('Número do processo ativo não encontrado para buscar relacionados.');
  }

  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/numero/${encodeURIComponent(numeroAtivo)}/relacionados`,
    { params: { pagina: '1', tamanhoPagina: '10' } },
  );
  const rawList = extrairLista<Record<string, unknown>>(res.data);
  const relacionados: ProcessoRelacionadoHcalc[] = rawList
    .map((item) => ({
      id: item?.id != null ? String(item.id) : '',
      numero: String(item?.numero ?? item?.numeroProcesso ?? '').trim(),
      descricaoAssunto: String(item?.descricaoAssunto ?? '').trim(),
      autuadoEm: formatarDataSimples(item?.autuadoEm ?? ''),
      faseProcessual: String(item?.faseProcessual ?? '').trim(),
      descricaoOrgaoJulgador: String(item?.descricaoOrgaoJulgador ?? '').trim(),
    }))
    .filter((item) => Boolean(item.id) && item.id !== idAtivo);

  return { idAtivo, numeroAtivo, relacionados };
}
