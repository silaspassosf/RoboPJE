import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { aguardarMs as sleep } from '@/core/utils/formatacao';
import { invalidarCacheTimeline, obterTimelineCacheada } from '@/pje-api/processo';

interface TimelineApiAnexo {
  id?: number | string;
  idUnicoDocumento?: string;
  titulo?: string;
  nomeDocumento?: string;
  descricao?: string;
  data?: string;
  atualizadoEm?: string;
}

interface TimelineApiItem extends TimelineApiAnexo {
  tipo?: string;
  tipoPolo?: string;
  papelUsuarioDocumento?: string;
  anexos?: TimelineApiAnexo[];
}

type TipoDocCheck =
  | 'Certidão devolução pesquisa'
  | 'Certidão de oficial de justiça'
  | 'MandadoPagamento'
  | 'Alvarás'
  | 'Decisao (Sobrestamento)'
  | 'SerasaAntigo'
  | 'Edital'
  | 'Serasa'
  | 'CNIB';

export interface DocCheckItem {
  tipo: TipoDocCheck | string;
  texto: string;
  id: string;
  idDoc: string | null;
  tipoTexto: string;
  desc?: string;
  elementoId: string | null;
  elementoSel: string | null;
  linkId: string | null;
  iconHref?: string | null;
  data: string;
  isAnexo: boolean;
  parentId?: string;
  _label?: string;
}

export interface LerTimelineCheckOptions {
  idProcesso?: number | string | null;
  forcarAtualizacao?: boolean;
  client?: PjeApiClient;
}

export interface ExecutarCheckOptions extends LerTimelineCheckOptions {
  autoSelecionarCnibSerasa?: boolean;
}

const CACHE_TTL = 5 * 60 * 1000;

const cacheLista: {
  docs: DocCheckItem[] | null;
  idProcesso: string | null;
  readAt: number;
} = {
  docs: null,
  idProcesso: null,
  readAt: 0,
};

export const checkVisitedIds = new Set<string>();

function normDataCurta(s: string | undefined): string {
  if (!s) return '';
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]!.slice(2)}` : s;
}

function cssEscapeSeguro(val: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(val);
  }
  return val.replace(/([^\w-])/g, '\\$1');
}

function classificarItemTimeline(item: TimelineApiItem): TipoDocCheck | null {
  const titulo = normalizarTexto(item.titulo);
  const desc = normalizarTexto(`${item.nomeDocumento ?? ''} ${item.descricao ?? ''}`);
  const low = `${titulo} ${desc}`;

  if (
    low.includes('devolucao de ordem') ||
    low.includes('devolucao de pesquisa') ||
    low.includes('ordem de pesquisa') ||
    low.includes('pesquisa patrimonial') ||
    low.includes('certidao de devolucao') ||
    /\bargos\b/.test(low) ||
    (low.includes('pesquisa') &&
      (titulo.includes('certidao') || desc.includes('certidao') || low.includes('devolucao')))
  ) {
    if (!/(expedicao|expedido)/.test(low)) {
      return 'Certidão devolução pesquisa';
    }
  }

  if (low.includes('certidao de oficial') || low.includes('oficial de justica')) {
    return 'Certidão de oficial de justiça';
  }

  if (
    titulo.includes('mandado de pagamento') ||
    normalizarTexto(item.tipo).includes('mandado de pagamento')
  ) {
    return 'MandadoPagamento';
  }

  if (low.includes('alvara')) {
    const tipoDoc = normalizarTexto(item.tipo);
    const tipoPolo = normalizarTexto(item.tipoPolo);
    const papelDoc = normalizarTexto(item.papelUsuarioDocumento);
    if (tipoPolo === 'ativo' || tipoPolo === 'passivo' || papelDoc === 'advogado') return null;
    if (/(expedicao|expedido)/.test(low)) return null;
    if (titulo.startsWith('manifestacao')) return null;
    if (
      /\b(entrega|envio|enviad[oa]|remessa|retirada|recebimento|devolucao|devolvid[oa])\b/.test(
        low,
      )
    ) {
      return null;
    }
    if (low.includes('planilha')) return null;

    const temAnexoAlvara =
      Array.isArray(item.anexos) &&
      item.anexos.some((ax) =>
        normalizarTexto(`${ax.titulo ?? ''} ${ax.nomeDocumento ?? ''}`).includes('alvara'),
      );
    if ((tipoDoc === 'certidao' || titulo.startsWith('certidao')) && !temAnexoAlvara) {
      if (/(cef|caixa|malote|banco|agencia|entrega|envio|cumprimento|mandado)/.test(low)) {
        return null;
      }
    }
    return 'Alvarás';
  }

  if (low.includes('sobrestamento')) return 'Decisao (Sobrestamento)';
  if (low.includes('serasa') || low.includes('apjur') || low.includes('carta acao')) {
    return 'SerasaAntigo';
  }
  if (low.includes('edital')) return 'Edital';
  return null;
}

export function encontrarElementoPorUid(
  uid?: string | null,
  idDoc?: string | null,
): HTMLLIElement | null {
  if (!uid && !idDoc) return null;
  const itens = document.querySelectorAll<HTMLLIElement>('li.tl-item-container');
  const uidLower = uid ? String(uid).toLowerCase() : '';
  const idDocStr = idDoc ? String(idDoc) : '';

  for (const item of itens) {
    const textLink = item.querySelector<HTMLAnchorElement>('a.tl-documento:not([target="_blank"])');
    if (textLink) {
      if (uidLower) {
        const m = (textLink.textContent ?? '').trim().match(/\s-\s([A-Za-z0-9]+)$/);
        if (m?.[1] && m[1].toLowerCase() === uidLower) return item;
      }
      if (
        idDocStr &&
        (textLink.id === `doc_${idDocStr}` || (textLink.id || '').endsWith(`_${idDocStr}`))
      ) {
        return item;
      }
    }
    if (uidLower) {
      const iconLink = item.querySelector<HTMLAnchorElement>('a.tl-documento[target="_blank"]');
      if (iconLink) {
        const href = (iconLink.getAttribute('href') ?? '').toLowerCase();
        if (href.includes(uidLower)) return item;
      }
    }
  }
  return null;
}

function safeDispatchMouse(
  el: Element,
  type: string,
  opts?: MouseEventInit,
): boolean {
  try {
    el.dispatchEvent(new MouseEvent(type, opts ?? {}));
    return true;
  } catch {
    try {
      const safeOpts = { ...(opts ?? {}) };
      delete (safeOpts as { view?: unknown }).view;
      el.dispatchEvent(new MouseEvent(type, safeOpts));
      return true;
    } catch {
      try {
        (el as HTMLElement).click?.();
        return true;
      } catch {
        return false;
      }
    }
  }
}

export async function aguardarCondicao<T>(
  fn: () => T,
  timeoutMs = 2000,
  intervaloMs = 100,
): Promise<T | null> {
  const limite = Date.now() + timeoutMs;
  while (Date.now() < limite) {
    try {
      const res = fn();
      if (res) return res;
    } catch {
      // ignore
    }
    await sleep(intervaloMs);
  }
  try {
    return fn();
  } catch {
    return null;
  }
}

export async function expandirAnexosTimeline(container: Element | null): Promise<boolean> {
  if (!container) return false;
  const temAnexos = () => container.querySelector('.tl-item-anexo, a.tl-documento[id^="anexo_"]');
  if (temAnexos()) return true;
  const toggle =
    container.querySelector<HTMLElement>('button.botao-anexos') ??
    container.querySelector<HTMLElement>('button[name="mostrarOuOcultarAnexos"]') ??
    container.querySelector<HTMLElement>('pje-timeline-anexos div[name="mostrarOuOcultarAnexos"]');
  if (!toggle) return false;
  try {
    toggle.click();
  } catch {
    safeDispatchMouse(toggle, 'click', { bubbles: true, cancelable: true });
  }
  return Boolean(await aguardarCondicao(temAnexos, 2000, 100));
}

export function invalidarCacheTimelineCheck(
  idProcesso?: number,
  client?: PjeApiClient,
): void {
  cacheLista.docs = null;
  cacheLista.idProcesso = null;
  cacheLista.readAt = 0;
  invalidarCacheTimeline(idProcesso, client);
}

export async function lerTimelineCheck(
  opts: LerTimelineCheckOptions = {},
): Promise<DocCheckItem[]> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcNum = opts.idProcesso ? Number(opts.idProcesso) : extrairIdProcessoDaUrl();
  if (!idProcNum || !Number.isFinite(idProcNum)) return [];
  const idProcesso = String(idProcNum);

  const agora = Date.now();
  if (
    !opts.forcarAtualizacao &&
    cacheLista.docs &&
    cacheLista.docs.length > 0 &&
    cacheLista.idProcesso === idProcesso &&
    agora - cacheLista.readAt < CACHE_TTL
  ) {
    return cacheLista.docs;
  }

  let itensApi: TimelineApiItem[] = [];
  try {
    const itens = await obterTimelineCacheada(
      idProcNum,
      {
        buscarMovimentos: false,
        buscarDocumentos: true,
        somenteDocumentosAssinados: false,
        forcarAtualizacao: opts.forcarAtualizacao,
      },
      client,
    );
    itensApi = itens as TimelineApiItem[];
  } catch {
    return [];
  }

  if (!itensApi.length) return [];

  const documentos: DocCheckItem[] = [];

  for (const item of itensApi) {
    if (!item.idUnicoDocumento) continue;
    const tipo = classificarItemTimeline(item);
    if (!tipo) continue;

    const uid = item.idUnicoDocumento;
    const idDoc = item.id ? String(item.id) : null;
    const data = normDataCurta(item.data || item.atualizadoEm || '');
    const elem = encontrarElementoPorUid(uid, idDoc);
    const iconLink = elem
      ? elem.querySelector<HTMLAnchorElement>('a.tl-documento[target="_blank"]')
      : null;
    const iconHref = iconLink ? iconLink.getAttribute('href') : null;

    if (tipo === 'Alvarás' && elem) {
      const icone = elem.querySelector('.tl-icon i');
      if (!icone || !icone.classList.contains('fa-gavel')) continue;
    }

    const anexosApi = Array.isArray(item.anexos) ? item.anexos : [];
    const ehCertidaoAlvara =
      tipo === 'Alvarás' &&
      (normalizarTexto(item.tipo) === 'certidao' ||
        normalizarTexto(item.titulo).startsWith('certidao'));
    const anexosAlvara = ehCertidaoAlvara
      ? anexosApi.filter((ax) =>
          normalizarTexto(`${ax.titulo ?? ''} ${ax.nomeDocumento ?? ''}`).includes('alvara'),
        )
      : [];

    if (!(ehCertidaoAlvara && anexosAlvara.length > 0)) {
      documentos.push({
        tipo,
        texto: item.titulo || '',
        id: uid,
        idDoc,
        tipoTexto: '',
        desc: `${item.nomeDocumento ?? ''} ${item.descricao ?? ''}`.trim(),
        elementoId: elem?.id || null,
        elementoSel: elem?.id ? `#${cssEscapeSeguro(elem.id)}` : null,
        linkId: iconLink?.id || null,
        iconHref,
        data,
        isAnexo: false,
      });
    }

    for (const anexo of anexosApi) {
      const t = normalizarTexto(
        `${anexo.titulo ?? ''} ${anexo.nomeDocumento ?? ''} ${anexo.descricao ?? ''}`,
      );
      let tipoAnexo: TipoDocCheck | null = null;
      if (anexosAlvara.includes(anexo)) tipoAnexo = 'Alvarás';
      else if (/serasa|serasajud/.test(t)) tipoAnexo = 'Serasa';
      else if (/cnib|indisp/.test(t)) tipoAnexo = 'CNIB';
      if (!tipoAnexo) continue;

      const uidAnexo = anexo.idUnicoDocumento || `anexo_${uid}_${tipoAnexo}`;
      const elemAnexo = encontrarElementoPorUid(uidAnexo);
      documentos.push({
        tipo: tipoAnexo,
        texto: anexo.titulo || '',
        id: uidAnexo,
        idDoc: anexo.id ? String(anexo.id) : null,
        tipoTexto: '',
        elementoId: elemAnexo?.id || null,
        elementoSel: elemAnexo?.id ? `#${cssEscapeSeguro(elemAnexo.id)}` : null,
        linkId: null,
        data: normDataCurta(anexo.data || anexo.atualizadoEm || '') || data,
        isAnexo: true,
        parentId: uid,
      });
    }
  }

  cacheLista.docs = documentos;
  cacheLista.idProcesso = idProcesso;
  cacheLista.readAt = agora;
  return documentos;
}

export function resolverElementoCheck(doc: DocCheckItem): HTMLElement | null {
  if (doc.elementoSel) {
    const el = document.querySelector<HTMLElement>(doc.elementoSel);
    if (el) return el;
  }
  if (doc.elementoId) {
    const el = document.getElementById(doc.elementoId);
    if (el) return el;
  }
  return null;
}

// ── Predicados ──────────────────────────────────────────────────

export const isCertDevolucao = (d: DocCheckItem): boolean => {
  const t = normalizarTexto(d.tipo);
  return t.includes('certidao devolucao') || t.includes('pesquisa');
};
export const isCertOficial = (d: DocCheckItem): boolean =>
  normalizarTexto(d.tipo).includes('certidao de oficial');
const isAlvara = (d: DocCheckItem): boolean => normalizarTexto(d.tipo) === 'alvaras';
const isSobrest = (d: DocCheckItem): boolean =>
  String(d.tipo || '')
    .toLowerCase()
    .includes('sobrestamento');
const isSerasaAntigo = (d: DocCheckItem): boolean => d.tipo === 'SerasaAntigo';

export const byDataDesc = (a: DocCheckItem, b: DocCheckItem): number => {
  const da = (a.data || '').split('/').reverse().join('').padEnd(8, '0');
  const db = (b.data || '').split('/').reverse().join('').padEnd(8, '0');
  return db.localeCompare(da);
};

export function filtrarDocsCheck(docs: DocCheckItem[]): DocCheckItem[] {
  return docs.filter((d) => {
    const tipo = (d.tipo || '').toLowerCase();
    const texto = (d.texto || '').toLowerCase();
    if (tipo === 'edital') return false;
    if (tipo === 'mandadopagamento') return false;
    if (/expedi[cç][aã]o/.test(tipo) && /ordem/.test(tipo)) return false;
    if (/expedi[cç][aã]o/.test(texto) && /ordem/.test(texto)) return false;
    if (
      tipo === 'alvarás' &&
      /(expedi[cç][aã]o|expedid[ao]s?|devolvid[ao]s?|entrega|envio|enviad[ao]s?|remessa|retirada)/.test(
        texto,
      )
    ) {
      return false;
    }
    return true;
  });
}

export function construirOrdemCheck(docs: DocCheckItem[]): DocCheckItem[] {
  const usados = new Set<string>();
  const saida: DocCheckItem[] = [];
  const certsDev = docs.filter((d) => isCertDevolucao(d) || isCertOficial(d)).sort(byDataDesc);

  for (const cert of certsDev) {
    const anexos = docs
      .filter((x) => x.parentId === cert.id && (x.tipo === 'Serasa' || x.tipo === 'CNIB'))
      .sort(byDataDesc);
    if (isCertOficial(cert) && !anexos.length) continue;
    usados.add(cert.id);
    saida.push({ ...cert, _label: 'Pesquisa' });
    for (const ax of anexos) {
      usados.add(ax.id);
      saida.push({ ...ax, _label: ax.tipo });
    }
  }
  docs
    .filter(isSerasaAntigo)
    .sort(byDataDesc)
    .forEach((s) => {
      if (usados.has(s.id)) return;
      usados.add(s.id);
      saida.push({ ...s, _label: 'SerasaAntigo' });
    });
  docs
    .filter(isAlvara)
    .sort(byDataDesc)
    .forEach((a) => {
      if (usados.has(a.id)) return;
      usados.add(a.id);
      saida.push({ ...a, _label: 'Alvarás' });
    });
  docs
    .filter(isSobrest)
    .sort(byDataDesc)
    .forEach((s) => {
      if (usados.has(s.id)) return;
      usados.add(s.id);
      saida.push({ ...s, _label: 'Sobrestamento' });
    });
  docs
    .filter((d) => !usados.has(d.id))
    .sort(byDataDesc)
    .forEach((o) => {
      saida.push({ ...o, _label: o.tipo || 'Documento' });
    });
  return saida;
}

// ── Scroll isolado e seleção na timeline ────────────────────────

function encontrarContainerScrollTimeline(elem: Element | null): HTMLElement | null {
  let cur = elem?.parentElement ?? null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const oy = style.overflowY;
    const rolavel =
      (oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
      cur.scrollHeight > cur.clientHeight + 2;
    if (rolavel) return cur;
    cur = cur.parentElement;
  }
  return null;
}

export function scrollElementoNaTimeline(elem: Element | null, smooth = true): boolean {
  if (!elem) return false;
  const container = encontrarContainerScrollTimeline(elem);
  if (!container) return false;
  const cRect = container.getBoundingClientRect();
  const eRect = elem.getBoundingClientRect();
  const targetTop = Math.max(
    0,
    container.scrollTop + (eRect.top - cRect.top) - container.clientHeight / 2 + eRect.height / 2,
  );
  if (typeof container.scrollTo === 'function') {
    container.scrollTo({ top: targetTop, behavior: smooth ? 'smooth' : 'auto' });
  } else {
    container.scrollTop = targetTop;
  }
  return true;
}

function clicarSelecionarTimelineSemColapsar(
  linkAlvo: HTMLElement | null,
  elemTimeline: HTMLElement | null,
): boolean {
  if (!linkAlvo) return false;
  const tlContainer = encontrarContainerScrollTimeline(elemTimeline || linkAlvo);
  const tlScrollAntes = tlContainer ? tlContainer.scrollTop : 0;

  const externos: Array<{ el: HTMLElement; top: number; left: number }> = [];
  let cur = tlContainer ? tlContainer.parentElement : (elemTimeline?.parentElement ?? null);
  while (cur && cur !== document.documentElement) {
    externos.push({ el: cur, top: cur.scrollTop, left: cur.scrollLeft });
    cur = cur.parentElement;
  }
  const winX = window.scrollX || 0;
  const winY = window.scrollY || 0;

  const restaurarExternos = () => {
    if ((window.scrollX || 0) !== winX || (window.scrollY || 0) !== winY) {
      window.scrollTo(winX, winY);
    }
    for (const item of externos) {
      if (item.el.scrollTop !== item.top) item.el.scrollTop = item.top;
      if (item.el.scrollLeft !== item.left) item.el.scrollLeft = item.left;
    }
    if (
      elemTimeline &&
      tlContainer &&
      Math.abs(tlContainer.scrollTop - tlScrollAntes) > tlContainer.clientHeight
    ) {
      scrollElementoNaTimeline(elemTimeline, false);
    }
  };

  try {
    linkAlvo.focus?.({ preventScroll: true });
  } catch {
    // ignore
  }

  try {
    linkAlvo.click();
  } catch {
    safeDispatchMouse(linkAlvo, 'click', { bubbles: true, cancelable: true });
  }

  restaurarExternos();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(restaurarExternos);
  }
  setTimeout(restaurarExternos, 80);
  setTimeout(restaurarExternos, 250);
  return true;
}

function destacarItemTimeline(elem: HTMLElement | null, docId?: string): void {
  if (!elem) return;
  document
    .querySelectorAll<HTMLElement>('li.tl-item-container[data-pje-checked="active"]')
    .forEach((prev) => {
      if (prev !== elem) {
        prev.dataset.pjeChecked = 'visited';
        prev.style.border = '1px solid #fcd34d';
        prev.style.background = '#fffbeb';
      }
    });
  elem.style.transition = 'border-color 0.2s ease, background-color 0.2s ease';
  elem.style.border = '2px solid #f59e0b';
  elem.style.background = '#fef3c7';
  elem.dataset.pjeChecked = 'active';
  if (docId) checkVisitedIds.add(docId);
}

export async function selecionarDocTimeline(doc: DocCheckItem): Promise<void> {
  if (!doc.isAnexo) {
    const elem = resolverElementoCheck(doc) || encontrarElementoPorUid(doc.id, doc.idDoc);
    if (elem) {
      scrollElementoNaTimeline(elem, false);
      destacarItemTimeline(elem, doc.id);
      const textLink = elem.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
      if (textLink) clicarSelecionarTimelineSemColapsar(textLink, elem);
      setTimeout(() => {
        void expandirAnexosTimeline(elem);
      }, 350);
    }
    return;
  }

  if (doc.isAnexo && doc.parentId) {
    const parentItem = encontrarElementoPorUid(doc.parentId);
    if (!parentItem) return;

    scrollElementoNaTimeline(parentItem, false);
    await expandirAnexosTimeline(parentItem);
    await sleep(300);

    const anexoLinks = parentItem.querySelectorAll<HTMLElement>(
      '.tl-item-anexo a.tl-documento:not([target="_blank"]), a.tl-documento[id^="anexo_"]:not([target="_blank"]), .tl-item-anexo a.tl-documento, a.tl-documento[id^="anexo_"]',
    );
    let alvo: HTMLElement | null = null;
    if (doc.id) {
      const uidLower = doc.id.toLowerCase();
      alvo =
        Array.from(anexoLinks).find(
          (l) =>
            (l.getAttribute('href') ?? '').toLowerCase().includes(uidLower) ||
            (l.textContent ?? '').toLowerCase().includes(uidLower),
        ) ?? null;
    }
    alvo = alvo ?? anexoLinks[0] ?? null;
    if (!alvo) return;

    scrollElementoNaTimeline(alvo, false);
    destacarItemTimeline(parentItem, doc.id);
    clicarSelecionarTimelineSemColapsar(alvo, parentItem);
    return;
  }

  const elem = resolverElementoCheck(doc) || encontrarElementoPorUid(doc.id, doc.idDoc);
  if (!elem) return;
  scrollElementoNaTimeline(elem, false);
  destacarItemTimeline(elem, doc.id);
  const textLink = elem.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
  if (textLink) clicarSelecionarTimelineSemColapsar(textLink, elem);
  setTimeout(() => {
    void expandirAnexosTimeline(elem);
  }, 350);
}

