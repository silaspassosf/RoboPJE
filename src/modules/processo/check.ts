import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { aguardarMs as sleep, parseMoedaBr } from '@/core/utils/formatacao';
import { invalidarCacheTimeline, obterTimelineCacheada } from '@/pje-api/processo';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { executarConferirAlvaras } from './pgto';

export interface TimelineApiAnexo {
  id?: number | string;
  idUnicoDocumento?: string;
  titulo?: string;
  nomeDocumento?: string;
  descricao?: string;
  data?: string;
  atualizadoEm?: string;
}

export interface TimelineApiItem extends TimelineApiAnexo {
  tipo?: string;
  tipoPolo?: string;
  papelUsuarioDocumento?: string;
  anexos?: TimelineApiAnexo[];
}

export type TipoDocCheck =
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

export interface GrupoAlvaraBeneficiario {
  nome: string;
  valorTotal: number;
  documentos: Array<DocCheckItem & { valorExtrato: number }>;
  dataMaisRecente: string | null;
  flags: {
    credito?: boolean;
    honorariosAdvocaticios?: boolean;
    honorariosPericiais?: boolean;
    inss?: boolean;
    custas?: boolean;
  };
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
let observerDestaquePesquisaAtivo = false;

export function normCheckTexto(t: unknown): string {
  return String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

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

export function classificarItemTimeline(item: TimelineApiItem): TipoDocCheck | null {
  const titulo = normCheckTexto(item.titulo);
  const desc = normCheckTexto(`${item.nomeDocumento ?? ''} ${item.descricao ?? ''}`);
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
    normCheckTexto(item.tipo).includes('mandado de pagamento')
  ) {
    return 'MandadoPagamento';
  }

  if (low.includes('alvara')) {
    const tipoDoc = normCheckTexto(item.tipo);
    const tipoPolo = normCheckTexto(item.tipoPolo);
    const papelDoc = normCheckTexto(item.papelUsuarioDocumento);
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
        normCheckTexto(`${ax.titulo ?? ''} ${ax.nomeDocumento ?? ''}`).includes('alvara'),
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

export function safeDispatchMouse(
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

async function aguardarCondicao<T>(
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
      (normCheckTexto(item.tipo) === 'certidao' ||
        normCheckTexto(item.titulo).startsWith('certidao'));
    const anexosAlvara = ehCertidaoAlvara
      ? anexosApi.filter((ax) =>
          normCheckTexto(`${ax.titulo ?? ''} ${ax.nomeDocumento ?? ''}`).includes('alvara'),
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
      const t = normCheckTexto(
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

export function resolverLinkCheck(doc: DocCheckItem): HTMLElement | null {
  if (doc.linkId) {
    return (
      document.getElementById(doc.linkId) ??
      document.querySelector<HTMLElement>(`a[id="${doc.linkId}"]`)
    );
  }
  return null;
}

// ── Predicados ──────────────────────────────────────────────────

export const isCertDevolucao = (d: DocCheckItem): boolean => {
  const t = normCheckTexto(d.tipo);
  return t.includes('certidao devolucao') || t.includes('pesquisa');
};
export const isCertOficial = (d: DocCheckItem): boolean =>
  normCheckTexto(d.tipo).includes('certidao de oficial');
export const isAlvara = (d: DocCheckItem): boolean => normCheckTexto(d.tipo) === 'alvaras';
export const isSobrest = (d: DocCheckItem): boolean =>
  String(d.tipo || '')
    .toLowerCase()
    .includes('sobrestamento');
export const isSerasaAntigo = (d: DocCheckItem): boolean => d.tipo === 'SerasaAntigo';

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

// ── Tabela flutuante persistente ────────────────────────────────

const CHECK_PANEL_CSS = `
#listaDocsExecucaoSimples[data-pjetools-panel="true"] {
  font-family: sans-serif;
  pointer-events: auto;
}
`;

export function renderTabelaFlutuante(
  id: string,
  titulo: string,
  corBorda: string,
  saida: DocCheckItem[],
  onRowClick: (doc: DocCheckItem) => void | Promise<void>,
): HTMLDivElement {
  injetarEstiloUnico('rp-processo-check', CHECK_PANEL_CSS, document);
  document.getElementById(id)?.remove();
  const c = document.createElement('div');
  c.id = id;
  c.setAttribute('data-pjetools-panel', 'true');
  c.style.cssText =
    `position:fixed;bottom:20px;right:20px;z-index:999999999;background:#fff;` +
    `border:2px solid ${corBorda};border-radius:8px;box-shadow:0 8px 32px rgba(0,0,0,.18);` +
    `min-width:360px;max-height:60vh;overflow:auto;font-family:sans-serif;` +
    `pointer-events:auto;contain:layout style paint;will-change:transform;`;

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'position:sticky;top:0;background:#fff;border-bottom:1px solid #eee;' +
    'display:flex;align-items:center;justify-content:space-between;padding:8px 12px;';

  const titleSpan = document.createElement('span');
  titleSpan.style.cssText = `font-weight:bold;color:${corBorda};font-size:13px`;
  titleSpan.textContent = titulo;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'background:#dc3545;color:#fff;border:none;border-radius:50%;' +
    'width:24px;height:24px;cursor:pointer;font-size:14px;line-height:1';
  closeBtn.onclick = (e) => {
    e.stopPropagation();
    c.remove();
  };
  hdr.append(titleSpan, closeBtn);
  c.appendChild(hdr);

  if (!saida.length) {
    const nd = document.createElement('div');
    nd.textContent = 'Nenhum item encontrado';
    nd.style.cssText = 'padding:20px;text-align:center;color:#666;font-style:italic;';
    c.appendChild(nd);
    (document.body || document.documentElement).appendChild(c);
    return c;
  }

  const tbl = document.createElement('table');
  tbl.id = `${id}_tbl`;
  tbl.style.width = '100%';
  tbl.innerHTML = `<thead><tr>${['Documento', 'Data', 'ID']
    .map(
      (h, i) =>
        `<th style="padding:6px;font-size:12px;text-align:${i === 0 ? 'left' : i === 1 ? 'center' : 'right'};` +
        `background:#f4f8ff;position:sticky;top:41px">${h}</th>`,
    )
    .join('')}</tr></thead><tbody></tbody>`;

  const tbody = tbl.querySelector('tbody')!;
  saida.forEach((d, idx) => {
    const tr = document.createElement('tr');
    tr.style.cssText = 'cursor:pointer;border-bottom:1px solid #eee;';
    tr.dataset.idx = String(idx);
    tr.dataset.docId = d.id;
    [d._label || d.tipo || 'Documento', d.data || '', d.id || ''].forEach((val, i) => {
      const td = document.createElement('td');
      td.textContent = val;
      td.style.cssText =
        `padding:5px 6px;font-size:12px;` +
        `text-align:${i === 0 ? 'left' : i === 1 ? 'center' : 'right'}`;
      tr.appendChild(td);
    });
    if (checkVisitedIds.has(d.id)) {
      tr.style.background = '#fff7d6';
    }
    tbody.appendChild(tr);
  });

  tbl.addEventListener('click', async (ev) => {
    const target = ev.target as Element | null;
    const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
    if (!tr) return;
    ev.stopPropagation();
    ev.preventDefault();

    const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
    if (!doc) return;

    tbody.querySelectorAll<HTMLTableRowElement>('tr').forEach((r) => {
      const d = saida[Number.parseInt(r.dataset.idx ?? '-1', 10)];
      r.style.background = d && checkVisitedIds.has(d.id) ? '#fff7d6' : '';
    });
    tr.style.background = '#fff7d6';

    try {
      await onRowClick(doc);
    } catch {
      // ignore
    }
  });

  tbl.addEventListener(
    'mouseenter',
    (ev) => {
      const target = ev.target as Element | null;
      const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
      if (!tr) return;
      const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
      const isVisited = Boolean(doc && checkVisitedIds.has(doc.id));
      if (tr.style.background !== 'rgb(255, 247, 214)' && !isVisited) {
        tr.style.background = '#f0f7ff';
      }
    },
    true,
  );
  tbl.addEventListener(
    'mouseleave',
    (ev) => {
      const target = ev.target as Element | null;
      const tr = target?.closest<HTMLTableRowElement>('tr[data-idx]');
      if (!tr) return;
      const doc = saida[Number.parseInt(tr.dataset.idx ?? '-1', 10)];
      const isVisited = Boolean(doc && checkVisitedIds.has(doc.id));
      if (tr.style.background !== 'rgb(255, 247, 214)') {
        tr.style.background = isVisited ? '#fff7d6' : '';
      }
    },
    true,
  );

  c.appendChild(tbl);
  document.body.appendChild(c);

  c.addEventListener('mousedown', (e) => e.stopPropagation());
  c.addEventListener('click', (e) => e.stopPropagation());

  c.dataset.userClosed = 'false';

  const observer = new MutationObserver(() => {
    if (c.dataset.userClosed === 'true') return;
    if (!document.body.contains(c)) {
      const restaurar = () => {
        if (!document.body.contains(c) && c.dataset.userClosed !== 'true') {
          document.body.appendChild(c);
        }
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restaurar);
      else restaurar();
    }
  });

  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  const watchdogTimer = setInterval(() => {
    if (c.dataset.userClosed === 'true') {
      clearInterval(watchdogTimer);
      observer.disconnect();
      return;
    }
    if (document.body && !document.body.contains(c)) {
      document.body.appendChild(c);
    }
  }, 600);

  const originalRemove = c.remove.bind(c);
  c.remove = () => {
    c.dataset.userClosed = 'true';
    clearInterval(watchdogTimer);
    observer.disconnect();
    originalRemove();
  };

  return c;
}

// ── Destaque colorido de certidões de pesquisa na timeline ──────

const PESQUISA_TIMELINE_CSS = `
  li.tl-item-container.pjetools-certidao-pesquisa,
  li.tl-item-container.pjetools-certidao-pesquisa mat-card {
    background: linear-gradient(90deg, #f3e8ff 0%, #ede9fe 100%) !important;
    border-left: 5px solid #7c3aed !important;
    box-shadow: inset 0 0 0 1px rgba(124, 58, 237, 0.28) !important;
    border-radius: 4px !important;
  }
  li.tl-item-container.pjetools-certidao-pesquisa a.tl-documento:not([target="_blank"]) {
    color: #5b21b6 !important;
    font-weight: 700 !important;
  }
`;

function injetarEstiloPesquisaTimeline(): void {
  const style = injetarEstiloUnico(
    'pjetools-pesquisa-timeline-style',
    PESQUISA_TIMELINE_CSS,
    document,
  );
  if (!style.id) style.id = 'pjetools-pesquisa-timeline-style';
}

function textoEhCertidaoPesquisa(texto: string): boolean {
  const low = normCheckTexto(texto);
  if (!low || /(expedicao|expedido)/.test(low)) return false;
  return (
    low.includes('devolucao de ordem') ||
    low.includes('devolucao de pesquisa') ||
    low.includes('ordem de pesquisa') ||
    low.includes('pesquisa patrimonial') ||
    low.includes('certidao de devolucao') ||
    /\bargos\b/.test(low) ||
    (low.includes('pesquisa') && (low.includes('certidao') || low.includes('devolucao')))
  );
}

export function destacarCertidoesPesquisaTimeline(docs?: DocCheckItem[]): number {
  injetarEstiloPesquisaTimeline();
  let destacados = 0;
  const marcados = new Set<HTMLElement>();

  const aplicar = (el: HTMLElement | null) => {
    if (!el || marcados.has(el)) return;
    marcados.add(el);
    el.classList.add('pjetools-certidao-pesquisa');
    el.dataset.pjePesquisaHighlight = 'true';
    destacados++;
  };

  if (Array.isArray(docs) && docs.length) {
    const paisComCnibSerasa = new Set(
      docs
        .filter((d) => d.isAnexo && (d.tipo === 'CNIB' || d.tipo === 'Serasa') && d.parentId)
        .map((d) => d.parentId!),
    );
    for (const d of docs) {
      if (d.isAnexo) continue;
      if (isCertDevolucao(d) || (isCertOficial(d) && paisComCnibSerasa.has(d.id))) {
        const el = resolverElementoCheck(d) || encontrarElementoPorUid(d.id, d.idDoc);
        aplicar(el);
      }
    }
  }

  document.querySelectorAll<HTMLElement>('li.tl-item-container').forEach((item) => {
    if (marcados.has(item)) return;
    const link = item.querySelector('a.tl-documento:not([target="_blank"])');
    if (link && textoEhCertidaoPesquisa(link.textContent ?? '')) {
      aplicar(item);
    }
  });

  return destacados;
}

export function iniciarObserverDestaquePesquisa(): void {
  if (observerDestaquePesquisaAtivo || typeof document === 'undefined') return;
  observerDestaquePesquisaAtivo = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const agendar = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (document.querySelector('li.tl-item-container')) {
        destacarCertidoesPesquisaTimeline();
      }
    }, 350);
  };
  const root = document.body || document.documentElement;
  if (root) {
    const obs = new MutationObserver(agendar);
    obs.observe(root, { childList: true, subtree: true });
  }
  agendar();
}

// ── Auto-seleção CNIB + Serasa ──────────────────────────────────

function encontrarRowAnexoComCheckbox(link: Element, paiEl: Element): Element | null {
  const itemAnexo = link.closest('.tl-item-anexo');
  if (itemAnexo && itemAnexo.querySelector('mat-checkbox, input[type="checkbox"]')) {
    return itemAnexo;
  }
  let cur = link.parentElement;
  while (cur && cur !== paiEl && cur !== document.body) {
    if (cur.querySelector('mat-checkbox, input[type="checkbox"]')) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return itemAnexo || link.closest('li') || link.parentElement;
}

function marcarCheckboxAnexo(row: Element | null): {
  encontrado: boolean;
  marcadoAgora: boolean;
  jaMarcado?: boolean;
} {
  if (!row) return { encontrado: false, marcadoAgora: false };
  const matCb = row.querySelector<HTMLElement>('mat-checkbox');
  const cb = row.querySelector<HTMLInputElement>(
    'mat-checkbox input[type="checkbox"], input[type="checkbox"]',
  );
  if (!cb && !matCb) return { encontrado: false, marcadoAgora: false };

  const estaMarcado = () =>
    Boolean(cb?.checked || matCb?.classList.contains('mat-checkbox-checked'));
  if (estaMarcado()) return { encontrado: true, marcadoAgora: false, jaMarcado: true };

  const clickAlvo =
    row.querySelector<HTMLElement>('mat-checkbox label, span.mat-checkbox-inner-container') ??
    matCb ??
    cb;
  clickAlvo?.click();
  if (!estaMarcado() && cb && clickAlvo !== cb) {
    cb.click();
  }
  return { encontrado: true, marcadoAgora: estaMarcado() };
}

async function ativarMultiplaSelecaoTimeline(): Promise<boolean> {
  const estaAtiva = () =>
    Boolean(
      document.querySelector('button[aria-label="Ocultar múltipla seleção."]') ||
        document.querySelector(
          'li.tl-item-container mat-checkbox, li.tl-item-container input[type="checkbox"]',
        ),
    );
  if (estaAtiva()) return true;

  const btnExibir = document.querySelector<HTMLElement>(
    'button[aria-label="Exibir múltipla seleção."]',
  );
  const icone = !btnExibir
    ? document.querySelector<HTMLElement>(
        'i.icone-sozinho.fa-check-square, i.far.fa-check-square, i.fa-check-square, .fa-check-square',
      )
    : null;
  const alvo = btnExibir ?? icone?.closest<HTMLElement>('button') ?? icone;
  if (!alvo) return false;

  alvo.click();
  return Boolean(await aguardarCondicao(estaAtiva, 2500, 100));
}

export async function autoSelecionarPesquisaCheck(
  docsPreCarregados?: DocCheckItem[],
): Promise<number> {
  const multiOk = await ativarMultiplaSelecaoTimeline();
  if (!multiOk) {
    mostrarToast('Ícone de múltipla seleção (check-square) não encontrado', { tipo: 'erro' });
    return 0;
  }

  const docs =
    Array.isArray(docsPreCarregados) && docsPreCarregados.length > 0
      ? docsPreCarregados
      : await lerTimelineCheck();

  destacarCertidoesPesquisaTimeline(docs);

  const pares: Array<{ pai: DocCheckItem; anexos: DocCheckItem[] }> = [];
  const pais = docs.filter(
    (d) =>
      !d.isAnexo &&
      (/pesquisa/i.test(d.tipo || d.texto || '') || isCertDevolucao(d) || isCertOficial(d)),
  );
  for (const pai of pais) {
    const anexos = docs.filter(
      (d) => d.isAnexo && d.parentId === pai.id && (d.tipo === 'CNIB' || d.tipo === 'Serasa'),
    );
    if (anexos.length) pares.push({ pai, anexos });
  }
  if (!pares.length) {
    mostrarToast('Nenhuma pesquisa com anexo CNIB ou Serasa encontrada', { tipo: 'info' });
    return 0;
  }

  let marcados = 0;
  let jaMarcados = 0;
  const rowsProcessadas = new Set<Element>();

  for (const { pai, anexos } of pares) {
    const paiEl = resolverElementoCheck(pai) || encontrarElementoPorUid(pai.id, pai.idDoc);
    if (!paiEl) continue;

    await expandirAnexosTimeline(paiEl);
    await aguardarCondicao(
      () =>
        paiEl.querySelector(
          '.tl-item-anexo mat-checkbox, .tl-item-anexo input[type="checkbox"], a.tl-documento[id^="anexo_"]',
        ),
      1200,
      100,
    );

    const rowsAnexo = Array.from(paiEl.querySelectorAll('.tl-item-anexo'));
    const anexoLinks = rowsAnexo.length
      ? []
      : Array.from(new Set(paiEl.querySelectorAll('a.tl-documento[id^="anexo_"]')));

    for (const anexo of anexos) {
      const uidLower = String(anexo.id || '').toLowerCase();
      const isUidSintetico = uidLower.startsWith('anexo_');
      const tipoEhCnib = anexo.tipo === 'CNIB';
      const matchTipoTexto = (txt: string) =>
        tipoEhCnib ? /cnib|indisp/.test(txt) : /serasa|serasajud/.test(txt);

      let row: Element | null = null;
      if (rowsAnexo.length) {
        const livres = rowsAnexo.filter((r) => !rowsProcessadas.has(r));
        if (uidLower && !isUidSintetico) {
          row =
            livres.find((r) => {
              const hrefs = Array.from(r.querySelectorAll('a'))
                .map((a) => (a.getAttribute('href') ?? '').toLowerCase())
                .join(' ');
              return hrefs.includes(uidLower) || (r.textContent ?? '').toLowerCase().includes(uidLower);
            }) ?? null;
        }
        if (!row) {
          row = livres.find((r) => matchTipoTexto(normCheckTexto(r.textContent))) ?? null;
        }
      } else {
        const candidatosNaoUsados = anexoLinks.filter((l) => {
          const r = encontrarRowAnexoComCheckbox(l, paiEl);
          return !r || !rowsProcessadas.has(r);
        });
        let link: Element | null = null;
        if (uidLower && !isUidSintetico) {
          link =
            candidatosNaoUsados.find(
              (l) =>
                (l.getAttribute('href') ?? '').toLowerCase().includes(uidLower) ||
                (l.textContent ?? '').toLowerCase().includes(uidLower),
            ) ?? null;
        }
        if (!link) {
          link =
            candidatosNaoUsados.find((l) => {
              const r = encontrarRowAnexoComCheckbox(l, paiEl);
              return matchTipoTexto(
                normCheckTexto(`${l.textContent ?? ''} ${r?.textContent ?? ''}`),
              );
            }) ?? null;
        }
        if (link) row = encontrarRowAnexoComCheckbox(link, paiEl);
      }

      if (!row || rowsProcessadas.has(row)) continue;
      rowsProcessadas.add(row);

      const resCb = marcarCheckboxAnexo(row);
      if (resCb.marcadoAgora) marcados++;
      else if (resCb.jaMarcado) jaMarcados++;
    }
  }

  const totalSel = marcados + jaMarcados;
  mostrarToast(
    marcados
      ? `AutoCheck: ${marcados} anexo(s) CNIB/Serasa marcado(s)`
      : jaMarcados
        ? `AutoCheck: ${jaMarcados} anexo(s) CNIB/Serasa já selecionado(s)`
        : 'AutoCheck: nenhum anexo CNIB/Serasa marcado',
    { tipo: totalSel > 0 ? 'sucesso' : 'aviso' },
  );
  return marcados;
}

// ── Agrupamento de alvarás por beneficiário ─────────────────────

function extrairNomeBeneficiarioTexto(texto: string): string | null {
  if (!texto) return null;
  const mBenef = texto.match(/benefici[áa]rio[.:]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/i);
  if (mBenef?.[1]) return mBenef[1].trim();
  const mAutor = texto.match(/autor[.:]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/i);
  if (mAutor?.[1]) return mAutor[1].trim();
  const mProc = texto.match(/procurador[.:]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/i);
  if (mProc?.[1]) return mProc[1].trim();
  return null;
}

function extrairValorDoAlvaraTexto(texto: string): number {
  if (!texto) return 0;
  const mVal = texto.match(
    /valor\s+(?:principal|total|de\s+pagamento)?[.:]?\s*(?:R\$\s*)?([\d.]+,\d{2})/i,
  );
  if (mVal?.[1]) {
    const v = parseMoedaBr(mVal[1]);
    if (v > 0) return v;
  }
  const mCalc = texto.match(/calculado\s+em[.:]?\s*(?:R\$\s*)?([\d.]+,\d{2})/i);
  if (mCalc?.[1]) {
    const v = parseMoedaBr(mCalc[1]);
    if (v > 0) return v;
  }
  return 0;
}

export function agruparAlvarasPorBeneficiario(docs: DocCheckItem[]): GrupoAlvaraBeneficiario[] {
  const alvaras = docs.filter((d) => d.tipo === 'Alvarás' && !d.isAnexo);
  if (!alvaras.length) return [];

  const grupos: Record<string, GrupoAlvaraBeneficiario> = {};
  for (const alv of alvaras) {
    const texto = `${alv.texto || ''} ${alv.desc || ''}`.trim();
    const nomeBenef = extrairNomeBeneficiarioTexto(texto);
    if (!nomeBenef) continue;
    if (!grupos[nomeBenef]) {
      grupos[nomeBenef] = {
        nome: nomeBenef,
        valorTotal: 0,
        documentos: [],
        dataMaisRecente: null,
        flags: {},
      };
    }
    const grupo = grupos[nomeBenef]!;
    const valor = extrairValorDoAlvaraTexto(texto);
    grupo.valorTotal += valor;
    grupo.documentos.push({ ...alv, valorExtrato: valor });
    if (!grupo.dataMaisRecente || alv.data > grupo.dataMaisRecente) {
      grupo.dataMaisRecente = alv.data;
    }
  }

  return Object.values(grupos).sort((a, b) => b.valorTotal - a.valorTotal);
}

// ── Execução Principal do Check ─────────────────────────────────

export async function executarCheckProcesso(
  opts: ExecutarCheckOptions = {},
): Promise<{ docs: DocCheckItem[]; saida: DocCheckItem[] }> {
  iniciarObserverDestaquePesquisa();
  const docs = await lerTimelineCheck(opts);
  destacarCertidoesPesquisaTimeline(docs);
  const filtrados = filtrarDocsCheck(docs);
  const saida = construirOrdemCheck(filtrados);

  const panel = renderTabelaFlutuante(
    'listaDocsExecucaoSimples',
    '📋 Relatório de Medidas',
    '#007bff',
    saida,
    selecionarDocTimeline,
  );

  if (opts.autoSelecionarCnibSerasa !== false) {
    setTimeout(() => {
      void autoSelecionarPesquisaCheck(docs);
    }, 300);
  }

  const hdr = panel.querySelector('div');
  if (hdr) {
    const closeBtn = hdr.querySelector('button');

    panel.querySelector('#maisPje_btn_autocheck')?.remove();
    const btnAuto = document.createElement('button');
    btnAuto.id = 'maisPje_btn_autocheck';
    btnAuto.type = 'button';
    btnAuto.textContent = '☑️ CNIB+Serasa';
    btnAuto.title = 'Selecionar automaticamente CNIB + Serasa de pesquisas';
    btnAuto.style.cssText =
      'margin-left:8px;padding:6px 10px;background:#17a2b8;color:#fff;border:none;cursor:pointer;' +
      'border-radius:4px;font-size:12px;pointer-events:auto;z-index:999999999;';
    btnAuto.onclick = async (e) => {
      e.stopPropagation();
      e.preventDefault();
      await autoSelecionarPesquisaCheck();
    };
    if (closeBtn) hdr.insertBefore(btnAuto, closeBtn);
    else hdr.appendChild(btnAuto);

    panel.querySelector('#maisPje_btn_conferir_alvaras')?.remove();
    const btnAlv = document.createElement('button');
    btnAlv.id = 'maisPje_btn_conferir_alvaras';
    btnAlv.type = 'button';
    btnAlv.textContent = 'Conferir alvarás';
    btnAlv.title = 'Conferir alvarás';
    btnAlv.style.cssText =
      'margin-left:8px;padding:6px 10px;background:#0078aa;color:#fff;border:none;cursor:pointer;' +
      'border-radius:4px;font-size:12px;pointer-events:auto;z-index:999999999;';
    btnAlv.onclick = async (e) => {
      e.stopPropagation();
      e.preventDefault();
      await executarConferirAlvaras({ idProcesso: opts.idProcesso, client: opts.client });
    };
    if (closeBtn) hdr.insertBefore(btnAlv, closeBtn);
    else hdr.appendChild(btnAlv);
  }

  return { docs, saida };
}

export async function executarBaixarAutomatico(saida: DocCheckItem[]): Promise<number> {
  const serasaCnib = (saida || []).filter(
    (d) => (d.tipo === 'Serasa' || d.tipo === 'CNIB') && d.isAnexo,
  );
  if (!serasaCnib.length) {
    mostrarToast('Nenhum Serasa/CNIB para baixar', { tipo: 'aviso' });
    return 0;
  }

  let baixados = 0;
  for (const item of serasaCnib) {
    try {
      const parentItem = encontrarElementoPorUid(item.parentId);
      if (parentItem) {
        await expandirAnexosTimeline(parentItem);
        await sleep(400);

        const anexoLinks = parentItem.querySelectorAll<HTMLAnchorElement>(
          'a.tl-documento[id^="anexo_"]',
        );
        let alvo: HTMLAnchorElement | null = null;
        if (item.id) {
          const uidLower = item.id.toLowerCase();
          alvo =
            Array.from(anexoLinks).find(
              (l) =>
                (l.getAttribute('href') ?? '').toLowerCase().includes(uidLower) ||
                (l.textContent ?? '').toLowerCase().includes(uidLower),
            ) ?? null;
        }
        alvo = alvo ?? anexoLinks[0] ?? null;
        if (alvo) {
          const anexoHref = alvo.getAttribute('href');
          if (anexoHref) window.open(anexoHref, '_blank');
        }
        await sleep(600);
      }

      const certSels = [
        'i.fa.fa-certificate.fa-lg',
        '.fa-certificate',
        'button[title*="certificado"]',
        'button[title*="Certificado"]',
      ];
      for (const sel of certSels) {
        const ic = document.querySelector(sel);
        if (ic) {
          const btn = ic.closest('button') || ic;
          safeDispatchMouse(btn, 'click', { bubbles: true });
          await sleep(600);
          break;
        }
      }

      const tbl = document.getElementById('listaDocsExecucaoSimples_tbl');
      if (tbl) {
        const row = tbl.querySelector<HTMLTableRowElement>(
          `tr[data-doc-id="${cssEscapeSeguro(item.id)}"]`,
        );
        if (row) row.style.background = '#ff4444';
      }
      baixados++;
      await sleep(400);
    } catch {
      // continua para o próximo anexo
    }
  }

  invalidarCacheTimelineCheck();
  return baixados;
}
