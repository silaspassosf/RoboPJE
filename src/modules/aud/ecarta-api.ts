import { normalizarTexto } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';

export const ECARTA_BASE = 'https://aplicacoes1.trt2.jus.br/eCarta-web/';

const RE_DEVOLUCAO =
  /objeto\s+(ser[áa]\s+devolvido|saiu\s+para\s+entrega\s+ao\s+remetente|entregue\s+ao\s+remetente)|devolvido\s+ao\s+remetente/i;
const RE_STATUS_ENTREGUE = /entregue\s+ao\s+destinat[áa]rio/i;
const RE_STATUS_DEVOLVIDO = /devolvid[oa]/i;
const RE_STATUS_REJEITADO = /rejeitad[oa]/i;

export interface EcartaHttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
}

export interface EcartaHttpResponse {
  status: number;
  responseText: string;
  finalUrl?: string;
}

export type EcartaHttpTransport = (req: EcartaHttpRequest) => Promise<EcartaHttpResponse>;

export interface LinhaTabelaEcarta {
  dataEnvio: string;
  dataEntrega: string;
  idPje: string;
  idPjeLink: string;
  objeto: string;
  objetoLink: string;
  status: string;
  destinatario: string;
  orgaoJulgador: string;
}

export interface EventoRastreioEcarta {
  dataEvento: string;
  descricao: string;
  cidadeUf: string;
}

export interface ItemEcartaCompilado {
  idPje: string;
  idPjeLink: string;
  destinatario: string;
  dataEnvio: string;
  dataEntrega: string;
  status: string;
  statusOriginal: string;
  falsoPositivo: boolean;
  evidencia: string;
  rastreamento: string;
  objetoCodigo: string;
  orgaoJulgador: string;
  eventos: EventoRastreioEcarta[];
  enderecoUsado?: string;
}

export interface ResultadoConsultaEcarta {
  ok: boolean;
  sessaoExpirada?: boolean;
  loginUrl?: string;
  motivo?: string;
  totalLinhasBrutas: number;
  itens: ItemEcartaCompilado[];
}

interface GmXhrEcartaDetails {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  anonymous?: boolean;
  onload: (res: { status: number; responseText: string; finalUrl?: string }) => void;
  onerror: (err?: unknown) => void;
  ontimeout: () => void;
}

type GmXhrEcartaFn = (details: GmXhrEcartaDetails) => void;

declare const GM_xmlhttpRequest: GmXhrEcartaFn | undefined;

function obterGmXhr(): GmXhrEcartaFn | null {
  // No sandbox do Tampermonkey / vite-plugin-monkey, GM_xmlhttpRequest é injetado
  // no escopo léxico e frequentemente NÃO existe em globalThis.
  if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest;
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrEcartaFn;
    GM?: { xmlHttpRequest?: GmXhrEcartaFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

export function validarUrlEcartaPermitida(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'aplicacoes1.trt2.jus.br' &&
      parsed.pathname.toLowerCase().startsWith('/ecarta-web/')
    );
  } catch {
    return false;
  }
}

export const gmEcartaTransport: EcartaHttpTransport = (req) => {
  if (!validarUrlEcartaPermitida(req.url)) {
    return Promise.reject(new Error(`URL não permitida no cliente eCarta: ${req.url}`));
  }
  const gmXhr = obterGmXhr();
  if (!gmXhr) {
    return Promise.reject(
      new Error('GM_xmlhttpRequest indisponível. Atualize o script no Tampermonkey para consultar o eCarta via API.'),
    );
  }
  return new Promise<EcartaHttpResponse>((resolve, reject) => {
    try {
      gmXhr({
        method: req.method,
        url: req.url,
        headers: req.headers,
        data: req.data,
        timeout: req.timeout ?? 25_000,
        anonymous: false,
        onload: (res) =>
          resolve({
            status: Number(res.status ?? 0),
            responseText: String(res.responseText ?? ''),
            finalUrl: res.finalUrl,
          }),
        onerror: (err) =>
          reject(
            new Error(
              `Falha de rede ao consultar o eCarta${err ? `: ${String(err)}` : '.'}`,
            ),
          ),
        ontimeout: () => reject(new Error('Tempo esgotado ao consultar o eCarta.')),
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
};

export function ehHtmlLoginEcarta(html: string): boolean {
  if (!html) return false;
  return (
    html.includes('input_user') ||
    html.includes('j_security_check') ||
    html.toLowerCase().includes('login-box')
  );
}

/**
 * Realiza login HTTP direto no eCarta-web via POST em `j_security_check`
 * (idêntico ao formulário de login de `aplicacoes1.trt2.jus.br/eCarta-web/`).
 */
export async function autenticarEcartaHttp(
  usuario: string,
  senha: string,
  transport: EcartaHttpTransport = gmEcartaTransport,
): Promise<boolean> {
  const user = String(usuario ?? '').trim();
  const pwd = String(senha ?? '');
  if (!user || !pwd) return false;

  // Garante cookie JSESSIONID antes do POST j_security_check
  await transport({
    method: 'GET',
    url: `${ECARTA_BASE}consultarProcesso.xhtml`,
  });

  const body = new URLSearchParams({
    j_username: user,
    j_password: pwd,
    submit: 'Prosseguir',
  }).toString();

  const resp = await transport({
    method: 'POST',
    url: `${ECARTA_BASE}j_security_check`,
    data: body,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
    },
  });

  if (resp.status < 200 || resp.status >= 400) return false;
  if (ehHtmlLoginEcarta(resp.responseText)) return false;
  return true;
}

export function parseDataEcartaMs(texto: string): number {
  const s = String(texto ?? '').trim();
  if (!s) return 0;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (br) {
    const dt = new Date(
      Number(br[3]),
      Number(br[2]) - 1,
      Number(br[1]),
      Number(br[4] ?? 0),
      Number(br[5] ?? 0),
      Number(br[6] ?? 0),
    );
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }
  return 0;
}

export function extrairViewState(html: string): string {
  const m = /name="javax\.faces\.ViewState"[^>]+value="([^"]+)"/i.exec(html);
  return m?.[1] ?? '';
}

function extrairViewStateAjax(xml: string): string {
  const m = /id="javax\.faces\.ViewState"><!\[CDATA\[([\s\S]*?)\]\]>/i.exec(xml);
  return m?.[1] ?? '';
}

export function parsearTabelaEcartaHtml(html: string): LinhaTabelaEcarta[] {
  if (!html || typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const tbody =
    doc.querySelector('#main\\:tabDoc_data') ??
    doc.querySelector('tbody[id$="tabDoc_data"]') ??
    doc.querySelector('.ui-datatable-data');
  if (!tbody) return [];

  const rows: LinhaTabelaEcarta[] = [];
  for (const tr of [...tbody.children].filter((el) => el.tagName === 'TR')) {
    const tds = [...tr.querySelectorAll('td')];
    if (tds.length < 4) continue;
    const getText = (i: number) => (tds[i]?.textContent ?? '').replace(/\s+/g, ' ').trim();

    const objetoTd = tds[4];
    let rastreio = '';
    let rastreioLink = '';
    if (objetoTd) {
      const span = [...objetoTd.querySelectorAll('span')].find((sp) => /:rastreamento$/.test(sp.id));
      if (span) {
        rastreio = (span.textContent ?? '').trim();
        const linkEl = span.closest('a');
        const href = linkEl?.getAttribute('href') ?? '';
        if (href) {
          rastreioLink = href.startsWith('http') ? href : `https://aplicacoes1.trt2.jus.br${href}`;
        }
      } else {
        const link = objetoTd.querySelector<HTMLAnchorElement>('a[href*="consultarObjeto"]');
        const href = link?.getAttribute('href') ?? '';
        if (href) {
          const m = /codigo=([^&]+)/.exec(href);
          if (m?.[1]) {
            rastreio = m[1];
            rastreioLink = href.startsWith('http') ? href : `https://aplicacoes1.trt2.jus.br${href}`;
          }
        }
      }
    }

    if (!rastreio) {
      const textoObj = getText(4);
      const m = /([A-Z]{2}\d{9}BR)/.exec(textoObj);
      if (m?.[1]) {
        rastreio = m[1];
        rastreioLink = `${ECARTA_BASE}consultarObjeto.xhtml?codigo=${rastreio}`;
      }
    }

    const idPje = getText(3);
    const idPjeLink = /^\d{10,}$/.test(idPje)
      ? `https://pje.trt2.jus.br/pjekz/processo/documento/${idPje}/conteudo`
      : '';

    rows.push({
      dataEnvio: getText(0),
      dataEntrega: getText(1),
      idPje,
      idPjeLink,
      objeto: rastreio || getText(4),
      objetoLink: rastreioLink,
      status: getText(5),
      destinatario: getText(6),
      orgaoJulgador: getText(7),
    });
  }
  return rows;
}

function assinaturaLinhas(rows: readonly LinhaTabelaEcarta[]): string {
  return rows.map((r) => `${r.idPje}|${r.dataEnvio}|${r.objeto}`).join(';;');
}

export function parsearPartialResponseEcarta(xmlText: string): {
  eventos: EventoRastreioEcarta[];
  evidencias: string[];
} {
  if (!xmlText || typeof DOMParser === 'undefined') {
    return { eventos: [], evidencias: [] };
  }
  const updates: string[] = [];
  const reUpdate = /<update[^>]*id="detalhesObjeto"[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/update>/gi;
  let m: RegExpExecArray | null;
  while ((m = reUpdate.exec(xmlText)) !== null) {
    if (m[1]) updates.push(m[1]);
  }
  if (updates.length === 0) return { eventos: [], evidencias: [] };

  const eventos: EventoRastreioEcarta[] = [];
  const evidencias: string[] = [];

  for (const innerHtml of updates) {
    const doc = new DOMParser().parseFromString(innerHtml, 'text/html');
    const tbody =
      doc.querySelector('#tabDetalhesObjeto_data') ??
      doc.querySelector('tbody[id$="tabDetalhesObjeto_data"]') ??
      doc.querySelector('tbody[id*="tabDetalhesObjeto"]');
    if (!tbody) continue;

    for (const tr of [...tbody.children].filter((el) => el.tagName === 'TR')) {
      const tds = [...tr.querySelectorAll('td')];
      if (tds.length < 2) continue;
      const dataEvento = (tds[0]?.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!dataEvento || /Nenhum resultado/i.test(dataEvento)) continue;

      const partes: string[] = [];
      for (const node of [...tds[1]!.childNodes]) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'BR') {
          partes.push(' | ');
        } else {
          const t = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
          if (t) partes.push(t);
        }
      }
      const descricao = partes
        .join(' ')
        .replace(/\s+\|\s+/g, ' | ')
        .replace(/\s+/g, ' ')
        .trim();
      const cidadeUf = (tds[2]?.textContent ?? '').replace(/\s+/g, ' ').trim();

      eventos.push({ dataEvento, descricao, cidadeUf });
      if (RE_DEVOLUCAO.test(descricao)) {
        evidencias.push(`${dataEvento} — ${descricao}`);
      }
    }
  }

  return { eventos, evidencias };
}

export function classificarStatusEcarta(
  statusOriginal: string,
  evidencias: readonly string[],
): { status: string; evidencia: string; falsoPositivo: boolean } {
  const orig = String(statusOriginal ?? '').trim();
  const ehDevolvidoOrig = RE_STATUS_DEVOLVIDO.test(orig);

  if (evidencias.length > 0) {
    return {
      status: 'DEVOLVIDO',
      evidencia: evidencias[0] ?? '',
      falsoPositivo: !ehDevolvidoOrig,
    };
  }
  if (ehDevolvidoOrig) {
    return { status: 'DEVOLVIDO', evidencia: '', falsoPositivo: false };
  }
  if (RE_STATUS_ENTREGUE.test(orig)) {
    return { status: 'ENTREGUE', evidencia: '', falsoPositivo: false };
  }
  return { status: orig || 'INDETERMINADO', evidencia: '', falsoPositivo: false };
}

/**
 * Deduplica linhas por destinatário, mantendo apenas a carta mais recente de cada parte.
 */
export function selecionarMaisRecentePorParte(
  linhas: readonly LinhaTabelaEcarta[],
): LinhaTabelaEcarta[] {
  const porParte = new Map<string, { linha: LinhaTabelaEcarta; tsEnvio: number; tsEntrega: number }>();
  linhas.forEach((linha, idx) => {
    const chave = normalizarTexto(linha.destinatario) || `__sem_dest_${linha.objeto || idx}`;
    const tsEnvio = parseDataEcartaMs(linha.dataEnvio);
    const tsEntrega = parseDataEcartaMs(linha.dataEntrega);
    const atual = porParte.get(chave);
    if (
      !atual ||
      tsEnvio > atual.tsEnvio ||
      (tsEnvio === atual.tsEnvio && tsEntrega > atual.tsEntrega)
    ) {
      porParte.set(chave, { linha, tsEnvio, tsEntrega });
    }
  });
  return [...porParte.values()].map((v) => v.linha);
}

async function auditarRastreioObjeto(
  target: string,
  transport: EcartaHttpTransport,
): Promise<{ eventos: EventoRastreioEcarta[]; evidencias: string[] }> {
  const limpo = String(target ?? '').trim();
  if (!limpo) return { eventos: [], evidencias: [] };
  const url = limpo.startsWith('http')
    ? limpo
    : `${ECARTA_BASE}consultarObjeto.xhtml?codigo=${encodeURIComponent(limpo)}`;

  try {
    const resp = await transport({ method: 'GET', url });
    if (resp.status < 200 || resp.status >= 300) return { eventos: [], evidencias: [] };
    const html = resp.responseText;
    const viewstate = extrairViewState(html);
    if (!viewstate) return { eventos: [], evidencias: [] };

    const indices: number[] = [];
    const reIdx = /id="main:tabDoc:(\d+):rastreamento"/g;
    let m: RegExpExecArray | null;
    while ((m = reIdx.exec(html)) !== null) {
      if (m[1]) indices.push(Number(m[1]));
    }
    if (indices.length === 0) return { eventos: [], evidencias: [] };

    const todosEventos: EventoRastreioEcarta[] = [];
    const todasEvidencias: string[] = [];

    for (const idx of indices) {
      const source = `main:tabDoc:${idx}:rastreamento`;
      const body = new URLSearchParams({
        'javax.faces.partial.ajax': 'true',
        'javax.faces.source': source,
        'javax.faces.partial.execute': source,
        'javax.faces.partial.render': 'detalhesObjeto',
        [source]: source,
        main: 'main',
        'javax.faces.ViewState': viewstate,
      }).toString();

      const postResp = await transport({
        method: 'POST',
        url: `${ECARTA_BASE}consultarObjeto.xhtml`,
        data: body,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'Faces-Request': 'partial/ajax',
        },
      });
      const { eventos, evidencias } = parsearPartialResponseEcarta(postResp.responseText);
      todosEventos.push(...eventos);
      todasEvidencias.push(...evidencias);
    }

    return { eventos: todosEventos, evidencias: todasEvidencias };
  } catch {
    return { eventos: [], evidencias: [] };
  }
}

function parseDataDiaMs(texto: string): number {
  const s = String(texto ?? '').trim();
  if (!s) return 0;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  if (br) {
    const dt = new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
  }
  return 0;
}

/**
 * Seleciona as linhas alvo da tabela eCarta seguindo a mesma lógica do `carta_ecarta_api.py` (PEC):
 * - Quando `dataReferencia` ou `intimationIds` são informados: seleciona todas as linhas com
 *   `dataEnvio >= dataReferencia` OU match em `intimationIds` (com fallback para a data de envio
 *   mais recente se nenhuma linha atingir `dataReferencia`).
 * - Quando não informados: mantém o comportamento padrão (mais recente por destinatário + todas as
 *   cartas enviadas na mesma data mais recente da parte, evitando descartar múltiplos endereços).
 */
export function selecionarLinhasAlvoEcarta(
  todasLinhas: readonly LinhaTabelaEcarta[],
  opts: {
    dataReferencia?: string;
    intimationIds?: readonly string[];
  } = {},
): LinhaTabelaEcarta[] {
  if (!todasLinhas || todasLinhas.length === 0) return [];

  const idsLimpos = (opts.intimationIds ?? [])
    .map((id) => String(id ?? '').trim())
    .filter(Boolean);

  const matchIdPje = (row: LinhaTabelaEcarta): boolean => {
    const idPje = (row.idPje || '').trim();
    if (!idPje || idsLimpos.length === 0) return false;
    return idsLimpos.some((iid) => iid.includes(idPje) || idPje.includes(iid));
  };

  const dataRefMs = opts.dataReferencia ? parseDataDiaMs(opts.dataReferencia) : 0;

  if (dataRefMs > 0) {
    const selecionadas: LinhaTabelaEcarta[] = [];
    const vistos = new Set<LinhaTabelaEcarta>();
    for (const row of todasLinhas) {
      const rowMs = parseDataDiaMs(row.dataEnvio);
      if ((rowMs > 0 && rowMs >= dataRefMs) || matchIdPje(row)) {
        if (!vistos.has(row)) {
          vistos.add(row);
          selecionadas.push(row);
        }
      }
    }
    if (selecionadas.length > 0) return selecionadas;

    // Fallback: data de envio mais recente da tabela (igual ao carta_ecarta_api.py)
    let maxDia = 0;
    for (const row of todasLinhas) {
      const d = parseDataDiaMs(row.dataEnvio);
      if (d > maxDia) maxDia = d;
    }
    if (maxDia > 0) {
      return todasLinhas.filter((r) => parseDataDiaMs(r.dataEnvio) === maxDia).slice(0, 10);
    }
  } else if (idsLimpos.length > 0) {
    const porId = todasLinhas.filter(matchIdPje);
    if (porId.length > 0) {
      const datasCorr = new Set(
        porId.map((r) => (r.dataEnvio || '').trim()).filter((d) => parseDataDiaMs(d) > 0),
      );
      return todasLinhas.filter(
        (r) => matchIdPje(r) || (datasCorr.size > 0 && datasCorr.has((r.dataEnvio || '').trim())),
      );
    }
  }

  return selecionarMaisRecentePorParte(todasLinhas);
}

/**
 * Consulta direto no eCarta todas as cartas do processo via HTTP/JSF (paridade com `carta_ecarta_api.py`),
 * com login automático opcional (`j_security_check`), paginação PrimeFaces completa, seleção por
 * `dataReferencia`/`intimationIds` (ou mais recente por parte) e auditoria de falsos positivos.
 */
export async function consultarEcartaProcesso(
  numeroCnj: string,
  opts: {
    transport?: EcartaHttpTransport;
    auditarRastreio?: boolean;
    maxPaginas?: number;
    dataReferencia?: string;
    intimationIds?: readonly string[];
    credenciais?: { usuario: string; senha: string } | null;
    onProgresso?: (etapa: string, detalhe: string) => void;
  } = {},
): Promise<ResultadoConsultaEcarta> {
  const transport = opts.transport ?? gmEcartaTransport;
  const url = `${ECARTA_BASE}consultarProcesso.xhtml?codigo=${encodeURIComponent(numeroCnj.trim())}`;

  opts.onProgresso?.('consulta', `Consultando ${numeroCnj.trim()} no eCarta...`);
  let resp = await transport({ method: 'GET', url });

  if (resp.status < 200 || resp.status >= 300) {
    return {
      ok: false,
      motivo: `HTTP ${resp.status} ao consultar eCarta.`,
      totalLinhasBrutas: 0,
      itens: [],
    };
  }

  let html = resp.responseText;
  if (ehHtmlLoginEcarta(html) && opts.credenciais?.usuario && opts.credenciais?.senha) {
    opts.onProgresso?.('sessao', 'Sessão expirada — autenticando no eCarta via API...');
    const logou = await autenticarEcartaHttp(
      opts.credenciais.usuario,
      opts.credenciais.senha,
      transport,
    );
    if (logou) {
      resp = await transport({ method: 'GET', url });
      if (resp.status >= 200 && resp.status < 300) {
        html = resp.responseText;
      }
    }
  }

  if (ehHtmlLoginEcarta(html)) {
    return {
      ok: false,
      sessaoExpirada: true,
      loginUrl: `${ECARTA_BASE}consultarProcesso.xhtml`,
      motivo: 'Sessão do eCarta expirada. Faça login no eCarta e tente novamente.',
      totalLinhasBrutas: 0,
      itens: [],
    };
  }

  const todasLinhas = parsearTabelaEcartaHtml(html);
  let viewstate = extrairViewState(html);
  const maxPaginas = opts.maxPaginas ?? 30;

  if (todasLinhas.length >= 20 && viewstate) {
    let assinatura = assinaturaLinhas(todasLinhas);
    let first = todasLinhas.length;
    const tid = 'main:tabDoc';

    for (let pag = 2; pag <= maxPaginas; pag++) {
      opts.onProgresso?.('consulta', `Paginando tabela eCarta (página ${pag})...`);
      const body = new URLSearchParams({
        'javax.faces.partial.ajax': 'true',
        'javax.faces.source': tid,
        'javax.faces.partial.execute': tid,
        'javax.faces.partial.render': tid,
        [tid]: tid,
        'javax.faces.ViewState': viewstate,
        [`${tid}_pagination`]: 'true',
        [`${tid}_first`]: String(first),
        [`${tid}_rows`]: '20',
        [`${tid}_skipChildren`]: 'true',
        [`${tid}_encodeFeature`]: 'true',
      }).toString();

      try {
        const postResp = await transport({
          method: 'POST',
          url,
          data: body,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'Faces-Request': 'partial/ajax',
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
        if (postResp.status < 200 || postResp.status >= 300) break;

        const cdataMatches = [...postResp.responseText.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)]
          .map((x) => x[1] ?? '')
          .join('');
        const novas = parsearTabelaEcartaHtml(`<table><tbody id="main:tabDoc_data">${cdataMatches}</tbody></table>`);
        if (novas.length === 0) break;

        const novaAssinatura = assinaturaLinhas(novas);
        if (novaAssinatura === assinatura) break;
        assinatura = novaAssinatura;
        todasLinhas.push(...novas);
        first += novas.length;

        const vsNovo = extrairViewStateAjax(postResp.responseText);
        if (vsNovo) viewstate = vsNovo;
      } catch {
        break;
      }
    }
  }

  if (todasLinhas.length === 0) {
    return {
      ok: true,
      totalLinhasBrutas: 0,
      itens: [],
      motivo: 'Nenhuma carta encontrada no eCarta para este processo.',
    };
  }

  const linhasAlvo = selecionarLinhasAlvoEcarta(todasLinhas, {
    dataReferencia: opts.dataReferencia,
    intimationIds: opts.intimationIds,
  });
  const deveAuditar = opts.auditarRastreio !== false;
  const itens: ItemEcartaCompilado[] = [];

  for (let i = 0; i < linhasAlvo.length; i++) {
    const row = linhasAlvo[i]!;
    const rastreioUrl = row.objetoLink || row.objeto;
    if (deveAuditar && rastreioUrl) {
      opts.onProgresso?.(
        'auditoria',
        `Auditando rastreio ${i + 1}/${linhasAlvo.length} (${row.objeto || row.destinatario})...`,
      );
    }
    const { eventos, evidencias } =
      deveAuditar && rastreioUrl
        ? await auditarRastreioObjeto(rastreioUrl, transport)
        : { eventos: [], evidencias: [] };

    const { status, evidencia, falsoPositivo } = classificarStatusEcarta(row.status, evidencias);
    const ehDevolvido =
      RE_STATUS_DEVOLVIDO.test(status) || RE_STATUS_REJEITADO.test(status) || falsoPositivo;

    itens.push({
      idPje: row.idPje,
      idPjeLink: row.idPjeLink,
      destinatario: row.destinatario,
      dataEnvio: row.dataEnvio,
      dataEntrega: ehDevolvido ? '' : row.dataEntrega,
      status,
      statusOriginal: row.status,
      falsoPositivo,
      evidencia,
      rastreamento: row.objetoLink || row.objeto,
      objetoCodigo: row.objeto,
      orgaoJulgador: row.orgaoJulgador,
      eventos,
    });
  }

  return {
    ok: true,
    totalLinhasBrutas: todasLinhas.length,
    itens,
  };
}

export function ehItemEcartaNegativo(item: Pick<ItemEcartaCompilado, 'status' | 'falsoPositivo'>): boolean {
  return (
    RE_STATUS_DEVOLVIDO.test(item.status || '') ||
    RE_STATUS_REJEITADO.test(item.status || '') ||
    Boolean(item.falsoPositivo)
  );
}

/**
 * Ordena itens do eCarta: positivos (entregues) primeiro, depois demais não-negativos, por fim negativos.
 */
export function ordenarItensEcarta<T extends Pick<ItemEcartaCompilado, 'status' | 'falsoPositivo' | 'dataEntrega'>>(
  itens: readonly T[],
): T[] {
  const peso = (item: T): number => {
    if (ehItemEcartaNegativo(item)) return 2;
    if (item.dataEntrega || /entregue/i.test(item.status || '')) return 0;
    return 1;
  };
  return [...itens].sort((a, b) => peso(a) - peso(b));
}

// ── Contagem de prazos em dias úteis (paridade com cartapython / Fix/calendario.py TRT-2) ──

function calcularPascoa(ano: number): Date {
  // Algoritmo de Meeus/Jones/Butcher
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

function chaveDataIso(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatarDataBr(dt: Date): string {
  const d = String(dt.getDate()).padStart(2, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}/${dt.getFullYear()}`;
}

function deslocarDias(dt: Date, delta: number): Date {
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + delta);
}

const _cacheFeriadosAno = new Map<number, Set<string>>();

function obterFeriadosTrt2Ano(ano: number): Set<string> {
  const cached = _cacheFeriadosAno.get(ano);
  if (cached) return cached;

  const set = new Set<string>([
    // Feriados nacionais fixos + SP / Justiça do Trabalho TRT-2
    `${ano}-01-01`,
    `${ano}-01-25`, // Aniversário SP
    `${ano}-04-21`, // Tiradentes
    `${ano}-05-01`, // Dia do Trabalho
    `${ano}-07-09`, // Revolução Constitucionalista (SP)
    `${ano}-08-11`, // Dia do Advogado / Pendura (Justiça do Trabalho)
    `${ano}-09-07`, // Independência
    `${ano}-10-12`, // Nossa Sra. Aparecida
    `${ano}-10-28`, // Dia do Servidor Público
    `${ano}-11-02`, // Finados
    `${ano}-11-15`, // Proclamação da República
    `${ano}-11-20`, // Consciência Negra
    `${ano}-12-08`, // Dia da Justiça
    `${ano}-12-25`, // Natal
  ]);

  // Feriados móveis vinculados à Páscoa (Carnaval seg/ter, Quarta Cinzas?, Sexta Santa, Corpus Christi)
  const pascoa = calcularPascoa(ano);
  for (const offset of [-48, -47, -2, 60]) {
    set.add(chaveDataIso(deslocarDias(pascoa, offset)));
  }

  _cacheFeriadosAno.set(ano, set);
  return set;
}

export function ehDiaUtilEcarta(dt: Date): boolean {
  const dow = dt.getDay();
  if (dow === 0 || dow === 6) return false;
  const mes = dt.getMonth() + 1;
  const dia = dt.getDate();
  // Recesso forense / suspensão de prazos processuais (art. 775-A CLT: 20/12 a 20/01)
  if ((mes === 12 && dia >= 20) || (mes === 1 && dia <= 20)) return false;
  return !obterFeriadosTrt2Ano(dt.getFullYear()).has(chaveDataIso(dt));
}

export function parseDataLocalEcarta(texto: string): Date | null {
  const s = String(texto ?? '').trim();
  if (!s) return null;
  const parte = s.split(/[\sT]/)[0] ?? '';
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(parte);
  if (br) {
    const dt = new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const br2 = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(parte);
  if (br2) {
    const dt = new Date(2000 + Number(br2[3]), Number(br2[2]) - 1, Number(br2[1]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parte);
  if (iso) {
    const dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

/**
 * Soma `quantidade` dias úteis a `dataBase` (espelho de `Fix/calendario.py` `somar_dias_uteis`),
 * iniciando no dia seguinte à data base e pulando sábados, domingos, feriados TRT-2 e recesso 20/12–20/01.
 */
export function somarDiasUteisEcarta(dataBase: Date | null, quantidade: number): Date | null {
  if (!dataBase || Number.isNaN(dataBase.getTime())) return null;
  if (quantidade <= 0) return new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate());
  let atual = new Date(dataBase.getFullYear(), dataBase.getMonth(), dataBase.getDate());
  let acumulado = 0;
  for (let i = 0; i < 1000; i++) {
    atual = deslocarDias(atual, 1);
    if (ehDiaUtilEcarta(atual)) {
      acumulado += 1;
      if (acumulado >= quantidade) return atual;
    }
  }
  return null;
}

export interface ResumoPrazosEcarta {
  dataBase: string;
  prazo8: string;
  prazo15: string;
  texto: string;
}

/**
 * Calcula a contagem de prazos (8 e 15 dias úteis) seguindo a lógica do `cartapython` (`formatar_dados_ecarta`):
 * - Usa a maior data de entrega entre os itens positivos (não-negativos).
 * - Se não houver entregas válidas e houver devolução/negativa, não gera contagem de prazo.
 * - Caso contrário (em trânsito sem devolução), usa a primeira data de envio válida.
 */
export function calcularResumoPrazosEcarta(
  itens: readonly ItemEcartaCompilado[],
  opts: { temDesconsideracao?: boolean } = {},
): ResumoPrazosEcarta | null {
  if (!itens.length) return null;
  const ordenados = ordenarItensEcarta(itens);
  const datasEntregaValidas: Date[] = [];
  for (const item of ordenados) {
    if (ehItemEcartaNegativo(item)) continue;
    const dt = parseDataLocalEcarta(item.dataEntrega);
    if (dt) datasEntregaValidas.push(dt);
  }

  let dataBase: Date | null = null;
  if (datasEntregaValidas.length > 0) {
    dataBase = datasEntregaValidas.reduce((max, cur) => (cur.getTime() > max.getTime() ? cur : max));
  } else {
    const temDevolvido = ordenados.some((it) => ehItemEcartaNegativo(it));
    if (temDevolvido) return null;
    for (const item of ordenados) {
      const dt = parseDataLocalEcarta(item.dataEnvio);
      if (dt) {
        dataBase = dt;
        break;
      }
    }
  }

  if (!dataBase) return null;
  const p8 = somarDiasUteisEcarta(dataBase, 8);
  const p15 = somarDiasUteisEcarta(dataBase, 15);
  if (!p8 || !p15) return null;

  const p8Br = formatarDataBr(p8);
  const p15Br = formatarDataBr(p15);
  const texto =
    opts.temDesconsideracao === true
      ? `Prazo: 15 dias (${p15Br})`
      : opts.temDesconsideracao === false
        ? `Prazo: 8 dias (${p8Br})`
        : `Prazos: 15 (${p15Br}) - 08 (${p8Br})`;

  return {
    dataBase: formatarDataBr(dataBase),
    prazo8: p8Br,
    prazo15: p15Br,
    texto,
  };
}

/**
 * Extrai o texto após `ENDEREÇO:` (preferencialmente logo abaixo de `DESTINATÁRIO:`)
 * de HTML ou texto de PDF de intimação do PJe.
 */
export function extrairEnderecoIntimacao(conteudo: string): string {
  if (!conteudo || typeof conteudo !== 'string') return '';

  let texto = conteudo;
  if (texto.includes('<') && texto.includes('>')) {
    texto = texto
      .replace(/<\s*br\s*\/?\s*>/gi, '\n')
      .replace(/<\/\s*(?:p|div|tr|li|h[1-6])\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
  }

  const linhas = texto
    .replace(/\u00a0/g, ' ')
    .split(/[\r\n]+/)
    .map((ln) => ln.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);

  const reDest = /DESTINAT[ÁA]RIO\s*:/i;
  const reEnd = /ENDERE[ÇC]O\s*:\s*(.*)/i;
  const reCepFim = /CEP\s*:?\s*\d{5}-?\d{3}\b/i;
  const reProximaSecao =
    /^(?:INTIMA[ÇC][ÃA]O|NOTIFICA[ÇC][ÃA]O|CITA[ÇC][ÃA]O|DESTINAT[ÁA]RIO\s*:|FICA\s+V\.?\s*SA\.?|PELO\s+PRESENTE|N[ÃA]O\s+APAGAR|PODER\s+JUDICI[ÁA]RIO|AUTOR\s*:|R[ÉE]U\s*:|PROCESSO\b|DATA\b|ASSUNTO\b)/i;

  const coletarAPartir = (idxEnd: number, restoInicial: string): string => {
    const partes: string[] = [];
    if (restoInicial.trim()) partes.push(restoInicial.trim());
    let j = idxEnd + 1;
    while (j < linhas.length && partes.length < 4) {
      const acumulado = partes.join(' ');
      if (acumulado && reCepFim.test(acumulado)) break;
      const prox = linhas[j] ?? '';
      if (reProximaSecao.test(prox)) break;
      partes.push(prox);
      j += 1;
    }
    const bruto = partes
      .join(' ')
      .split(/\s+(?:INTIMA[ÇC][ÃA]O|NOTIFICA[ÇC][ÃA]O|CITA[ÇC][ÃA]O)\b/i)[0] ?? '';
    return bruto.replace(/\s+/g, ' ').replace(/^[\s;.-]+|[\s;.-]+$/g, '');
  };

  for (let i = 0; i < linhas.length; i++) {
    if (reDest.test(linhas[i] ?? '')) {
      for (let off = 1; off <= 3 && i + off < linhas.length; off++) {
        const m = reEnd.exec(linhas[i + off] ?? '');
        if (m) return coletarAPartir(i + off, m[1] ?? '');
      }
    }
  }

  for (let i = 0; i < linhas.length; i++) {
    const m = reEnd.exec(linhas[i] ?? '');
    if (m) return coletarAPartir(i, m[1] ?? '');
  }

  return '';
}

export interface GerarRelatorioEcartaOptions {
  /** Inclui contagem de prazo em dias úteis (padrão: true). */
  incluirPrazos?: boolean;
  /** Quando definido, exibe apenas o prazo principal (15 dias se true, 8 dias se false); quando indefinido, exibe ambos (`Prazos: 15 (...) - 08 (...)`). */
  temDesconsideracao?: boolean;
}

/**
 * Gera o HTML de juntada no formato idêntico ao `gerar_html_carta_para_juntada` + `formatar_dados_ecarta` do PEC (`xs carta`).
 * Ordena positivos primeiro e negativos depois, inclui `Endereço usado:` nas positivas e contagem de prazos ao final.
 */
export function gerarHtmlCartaParaJuntada(
  itens: readonly ItemEcartaCompilado[],
  opts: GerarRelatorioEcartaOptions = {},
): string {
  const ordenados = ordenarItensEcarta(itens);
  const blocos: string[] = [];
  for (const item of ordenados) {
    let html =
      '<p class="corpo" style="font-size: 12pt; line-height: normal; ' +
      'margin-left: 0px !important; text-align: justify !important; ' +
      'text-indent: 4.5cm;">&nbsp; &nbsp; ';

    if (item.idPje) {
      if (item.idPjeLink && /^https:\/\//i.test(item.idPjeLink)) {
        html += `ID: <a href="${escapeHtml(item.idPjeLink)}" target="_blank">${escapeHtml(item.idPje)}</a><br>`;
      } else {
        html += `ID: ${escapeHtml(item.idPje)}<br>`;
      }
    }

    if (item.destinatario) {
      html += `DESTINATÁRIO: ${escapeHtml(item.destinatario)}<br>`;
    }

    if (item.dataEnvio) {
      html += `DATA DO ENVIO: ${escapeHtml(item.dataEnvio)}<br>`;
    }

    const ehDevolvido = ehItemEcartaNegativo(item);

    if (!ehDevolvido && item.dataEntrega) {
      html += `DATA DE ENTREGA: ${escapeHtml(item.dataEntrega)}<br>`;
    }

    if (item.status) {
      html += `RESULTADO: ${escapeHtml(item.status)}`;
      if (item.falsoPositivo) {
        html += ' ⚠️ FALSO POSITIVO CORRIGIDO (era "Entregue", mas houve devolução)';
      }
      html += '<br>';
    }

    if (item.evidencia) {
      html += `└ Evidência: ${escapeHtml(item.evidencia)}<br>`;
    }

    if (item.rastreamento) {
      if (/^https:\/\//i.test(item.rastreamento)) {
        const codigoMatch = /codigo=([A-Z0-9]+)/i.exec(item.rastreamento);
        const display = codigoMatch?.[1] ?? item.objetoCodigo ?? item.rastreamento;
        html += `OBJETO: <a target="_blank" rel="noopener noreferrer" href="${escapeHtml(item.rastreamento)}">${escapeHtml(display)}</a><br>`;
      } else {
        html += `OBJETO: ${escapeHtml(item.rastreamento)}<br>`;
      }
    }

    if (!ehDevolvido && item.enderecoUsado) {
      html += `Endereço usado: ${escapeHtml(item.enderecoUsado)}<br>`;
    }

    html += '</p>';
    blocos.push(html);
  }

  if (opts.incluirPrazos !== false) {
    const prazos = calcularResumoPrazosEcarta(ordenados, {
      temDesconsideracao: opts.temDesconsideracao,
    });
    if (prazos?.texto) {
      blocos.push(
        '<p class="corpo" style="font-size: 12pt; line-height: normal; ' +
          'margin-left: 0px !important; text-align: justify !important; ' +
          `text-indent: 4.5cm;">&nbsp; &nbsp; ${escapeHtml(prazos.texto)}</p>`,
      );
    }
  }

  return blocos.join('\n');
}

/**
 * Gera versão texto plano do relatório eCarta (positivos primeiro, depois negativos,
 * com contagem de prazo em dias úteis e Endereço usado nas positivas).
 */
export function gerarTextoCartaParaClipboard(
  itens: readonly ItemEcartaCompilado[],
  opts: GerarRelatorioEcartaOptions = {},
): string {
  const ordenados = ordenarItensEcarta(itens);
  const incluirPrazos = opts.incluirPrazos !== false;
  const blocos = ordenados.map((item) => {
    const linhas: string[] = [];
    linhas.push(`    Id Pje: ${item.idPje}`);
    linhas.push(`    Rastreamento: ${item.rastreamento || 'Indisponivel'}`);
    linhas.push(`    Destinatario: ${item.destinatario}`);
    linhas.push(`    Data do envio: ${item.dataEnvio || 'Indisponivel'}`);
    const ehDevolvido = ehItemEcartaNegativo(item);
    if (!ehDevolvido && item.dataEntrega) {
      linhas.push(`    Data da entrega: ${item.dataEntrega}`);
    }
    const statusMostrar = item.falsoPositivo
      ? `${item.status} ⚠️ FALSO POSITIVO CORRIGIDO`
      : item.status;
    linhas.push(`    Status: ${statusMostrar}`);
    if (item.evidencia) {
      linhas.push(`    └ Evidência: ${item.evidencia}`);
    }
    if (incluirPrazos && !ehDevolvido && item.dataEntrega) {
      const dtEnt = parseDataLocalEcarta(item.dataEntrega);
      const p8 = somarDiasUteisEcarta(dtEnt, 8);
      const p15 = somarDiasUteisEcarta(dtEnt, 15);
      if (p8 && p15) {
        linhas.push(`    Prazo: 08 dias=${formatarDataBr(p8)} / 15 dias=${formatarDataBr(p15)}`);
      }
    }
    if (!ehDevolvido && item.enderecoUsado) {
      linhas.push(`    Endereço usado: ${item.enderecoUsado}`);
    }
    return linhas.join('\n');
  });

  const corpo = blocos.join(`\n${'-'.repeat(50)}\n\n`);
  if (!incluirPrazos) return corpo;

  const resumoPrazo = calcularResumoPrazosEcarta(ordenados, {
    temDesconsideracao: opts.temDesconsideracao,
  });
  return resumoPrazo?.texto ? `${corpo}\n\n${resumoPrazo.texto}` : corpo;
}
