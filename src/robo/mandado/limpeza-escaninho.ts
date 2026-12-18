import { PjeApiClient, extrairIdProcessoDaUrl, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { storage, type StorageAdapter } from '@/core/storage/store';

export const CHAVE_LIMPEZA_MANDADOS_ATIVA = 'robopje_mandado_limpeza_escaninho_v1';
export const ROTA_ESCANINHO_MANDADOS = '/escaninho/documentos-internos';

export interface MandadoEscaninhoApi {
  idDocumento: number;
  idProcesso: number;
  numeroProcesso: string;
  tipoDocumento: string;
  descricao: string;
  tarefa: string;
  dataJuntada: string;
}

export interface ResultadoLimpezaMandados {
  ok: boolean;
  idProcesso: number;
  idsRemovidos: number[];
  totalEscaninho: number;
  jaLimpo: boolean;
  erro?: string;
}

export function estaLimpezaMandadosAtiva(store: StorageAdapter = storage): boolean {
  const val = store.get<boolean>(CHAVE_LIMPEZA_MANDADOS_ATIVA, false);
  if (val) return true;
  try {
    return globalThis.localStorage?.getItem(CHAVE_LIMPEZA_MANDADOS_ATIVA) === '1';
  } catch {
    return false;
  }
}

export function definirLimpezaMandadosAtiva(
  ativo: boolean,
  store: StorageAdapter = storage,
): boolean {
  store.set(CHAVE_LIMPEZA_MANDADOS_ATIVA, Boolean(ativo));
  try {
    if (ativo) globalThis.localStorage?.setItem(CHAVE_LIMPEZA_MANDADOS_ATIVA, '1');
    else globalThis.localStorage?.removeItem(CHAVE_LIMPEZA_MANDADOS_ATIVA);
  } catch {
    // ignora
  }
  return Boolean(ativo);
}

function extrairListaPagina(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) return obj.resultado as Array<Record<string, unknown>>;
    if (Array.isArray(obj.content)) return obj.content as Array<Record<string, unknown>>;
  }
  return [];
}

function normalizarMandadoEscaninho(raw: Record<string, unknown>): MandadoEscaninhoApi | null {
  const idProcesso = Number(raw.idProcesso ?? 0);
  const idDocumento = Number(raw.idDocumento ?? raw.id ?? 0);
  if (!Number.isFinite(idProcesso) || idProcesso <= 0 || !Number.isFinite(idDocumento) || idDocumento <= 0) {
    return null;
  }
  return {
    idDocumento,
    idProcesso,
    numeroProcesso: String(raw.numeroProcesso ?? ''),
    tipoDocumento: String(raw.nomeTipoProcessoDocumento ?? raw.tipoDocumento ?? ''),
    descricao: String(raw.descricaoDocumento ?? raw.descricao ?? ''),
    tarefa: String(raw.tarefa ?? ''),
    dataJuntada: String(raw.dataJuntada ?? ''),
  };
}

/**
 * Lista os mandados devolvidos no escaninho de documentos internos via
 * `GET /pje-comum-api/api/escaninhos/documentosinternos?mandadosDevolvidos=true`.
 */
export async function listarMandadosEscaninhoApi(
  client: PjeApiClient = pjeClientPadrao,
  opts: { tamanhoPagina?: number; maxPaginas?: number } = {},
): Promise<{ itens: MandadoEscaninhoApi[]; qtdPaginas: number; totalRegistros: number }> {
  const tamanhoPagina = opts.tamanhoPagina ?? 200;
  const maxPaginas = opts.maxPaginas ?? 50;
  const itens: MandadoEscaninhoApi[] = [];
  const dataFiltro = Date.now();
  const paramsBase: Record<string, string | number | boolean> = {
    mandadosDevolvidos: 'true',
    ordenacaoCrescente: 'false',
    ordenacaoColuna: 'tarefa',
    data: dataFiltro,
  };

  const r1 = await client.request<Record<string, unknown>>(
    '/pje-comum-api/api/escaninhos/documentosinternos',
    { params: { ...paramsBase, pagina: 1, tamanhoPagina } },
  );
  for (const raw of extrairListaPagina(r1.data)) {
    const norm = normalizarMandadoEscaninho(raw);
    if (norm) itens.push(norm);
  }

  const d1 = (r1.data as Record<string, unknown> | null) ?? {};
  const totalRegistros = Number(d1.totalRegistros ?? d1.qtdRegistros ?? d1.totalElementos ?? itens.length);
  const qtdPaginasBruto = Number(
    d1.qtdPaginas ??
      d1.totalPaginas ??
      d1.quantidadePaginas ??
      d1.totalPages ??
      (totalRegistros > 0 ? Math.ceil(totalRegistros / tamanhoPagina) : 1),
  );
  const qtdPaginas = Number.isFinite(qtdPaginasBruto) && qtdPaginasBruto > 0 ? qtdPaginasBruto : 1;
  const limite = Math.min(Math.max(1, qtdPaginas), maxPaginas);

  if (limite > 1) {
    for (let pg = 2; pg <= limite; pg++) {
      try {
        const r = await client.request<Record<string, unknown>>(
          '/pje-comum-api/api/escaninhos/documentosinternos',
          { params: { ...paramsBase, pagina: pg, tamanhoPagina } },
        );
        const lista = extrairListaPagina(r.data);
        if (lista.length === 0) break;
        for (const raw of lista) {
          const norm = normalizarMandadoEscaninho(raw);
          if (norm) itens.push(norm);
        }
      } catch {
        break;
      }
    }
  }

  return { itens, qtdPaginas, totalRegistros };
}

/** Lista os mandados devolvidos de um processo específico. */
export async function listarMandadosEscaninhoDoProcessoApi(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { tamanhoPagina?: number; maxPaginas?: number } = {},
): Promise<{ mandados: MandadoEscaninhoApi[]; totalEscaninho: number }> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return { mandados: [], totalEscaninho: 0 };
  }
  const completo = await listarMandadosEscaninhoApi(client, {
    tamanhoPagina: opts.tamanhoPagina ?? 500,
    maxPaginas: opts.maxPaginas ?? 50,
  });
  return {
    mandados: completo.itens.filter((it) => it.idProcesso === pid),
    totalEscaninho: completo.totalRegistros || completo.itens.length,
  };
}

/**
 * Remove via API (`PATCH /pje-comum-api/api/escaninhos/documentos`) todos os
 * mandados devolvidos do processo que constam no escaninho de documentos internos.
 */
export async function limparMandadosDoProcessoNoEscaninho(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoLimpezaMandados> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return {
      ok: false,
      idProcesso: 0,
      idsRemovidos: [],
      totalEscaninho: 0,
      jaLimpo: false,
      erro: 'ID do processo inválido para limpeza de mandados no escaninho.',
    };
  }

  const { mandados, totalEscaninho } = await listarMandadosEscaninhoDoProcessoApi(pid, client);
  const idsDoProcesso = [...new Set(mandados.map((it) => it.idDocumento))];

  if (idsDoProcesso.length === 0) {
    return {
      ok: true,
      idProcesso: pid,
      idsRemovidos: [],
      totalEscaninho,
      jaLimpo: true,
    };
  }

  await client.request('/pje-comum-api/api/escaninhos/documentos', {
    method: 'PATCH',
    body: idsDoProcesso,
  });

  return {
    ok: true,
    idProcesso: pid,
    idsRemovidos: idsDoProcesso,
    totalEscaninho,
    jaLimpo: false,
  };
}

/** Remove via API somente um mandado devolvido pelo `idDocumento`. */
export async function limparMandadoIsoladoNoEscaninho(
  idProcesso: number,
  idDocumento: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoLimpezaMandados> {
  const pid = Number(idProcesso);
  const docId = Number(idDocumento);
  if (!Number.isFinite(pid) || pid <= 0 || !Number.isFinite(docId) || docId <= 0) {
    return {
      ok: false,
      idProcesso: Number.isFinite(pid) ? pid : 0,
      idsRemovidos: [],
      totalEscaninho: 0,
      jaLimpo: false,
      erro: 'ID do processo ou do mandado inválido para limpeza no escaninho.',
    };
  }

  await client.request('/pje-comum-api/api/escaninhos/documentos', {
    method: 'PATCH',
    body: [docId],
  });

  return {
    ok: true,
    idProcesso: pid,
    idsRemovidos: [docId],
    totalEscaninho: 1,
    jaLimpo: false,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// BOTÕES INDIVIDUAIS NA TIMELINE (/detalhe)
// ══════════════════════════════════════════════════════════════════════════════

const CLASSE_BTN_LIMPAR_MANDADO = 'robopje-btn-limpar-mandado';
let _cleanupTimelineLimpezaMandados: (() => void) | null = null;

export function pararSincronizacaoLimparMandadosTimeline(): void {
  _cleanupTimelineLimpezaMandados?.();
  _cleanupTimelineLimpezaMandados = null;
}

export function removerBotoesLimparMandadosTimeline(doc: Document = document): void {
  pararSincronizacaoLimparMandadosTimeline();
  doc.querySelectorAll(`.${CLASSE_BTN_LIMPAR_MANDADO}`).forEach((el) => el.remove());
  doc.querySelectorAll<HTMLElement>('li.tl-item-container[data-robopje-mandado-escaninho="1"]').forEach((li) => {
    li.removeAttribute('data-robopje-mandado-escaninho');
    li.style.boxShadow = '';
  });
}

function extrairIdDocItemTimeline(li: Element): number {
  const link = li.querySelector<HTMLElement>('a.tl-documento[id], [id^="doc_"]');
  const bruto = link?.id || li.id || '';
  const m = /(\d{4,})/.exec(bruto);
  return m ? Number(m[1]) : 0;
}

function encontrarMandadoDoEscaninhoParaItem(
  li: Element,
  mandadosProcesso: readonly MandadoEscaninhoApi[],
  idsJaVinculados: Set<number>,
): MandadoEscaninhoApi | null {
  if (mandadosProcesso.length === 0) return null;
  const idDoc = extrairIdDocItemTimeline(li);
  if (idDoc > 0) {
    const porId = mandadosProcesso.find((m) => m.idDocumento === idDoc);
    if (porId) return porId;
  }

  const textoItem = normalizarTexto(
    li.querySelector('a.tl-documento, .tl-item-desc, .tl-documento')?.textContent ?? li.textContent ?? '',
  );
  if (!textoItem) return null;

  return (
    mandadosProcesso.find((m) => {
      if (idsJaVinculados.has(m.idDocumento)) return false;
      const descNorm = normalizarTexto(m.descricao);
      const tipoNorm = normalizarTexto(m.tipoDocumento);
      return (
        (descNorm.length >= 4 && textoItem.includes(descNorm)) ||
        (tipoNorm.length >= 4 && textoItem.includes(tipoNorm))
      );
    }) ?? null
  );
}

export function injetarBotoesLimparMandadosNaTimelineDom(opts: {
  idProcesso: number;
  mandadosProcesso: readonly MandadoEscaninhoApi[];
  client?: PjeApiClient;
  doc?: Document;
  onLimpezaExecutada?: (res: ResultadoLimpezaMandados) => void;
}): number {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || opts.mandadosProcesso.length === 0) return 0;

  const client = opts.client ?? pjeClientPadrao;
  const itens = Array.from(doc.querySelectorAll<HTMLElement>('li.tl-item-container'));
  const idsJaVinculados = new Set<number>();
  doc.querySelectorAll<HTMLElement>(`.${CLASSE_BTN_LIMPAR_MANDADO}[data-id-documento]`).forEach((b) => {
    const n = Number(b.dataset.idDocumento ?? 0);
    if (n > 0) idsJaVinculados.add(n);
  });

  let injetados = 0;

  for (const li of itens) {
    if (li.querySelector(`.${CLASSE_BTN_LIMPAR_MANDADO}`)) continue;
    const mandado = encontrarMandadoDoEscaninhoParaItem(li, opts.mandadosProcesso, idsJaVinculados);
    if (!mandado) continue;
    idsJaVinculados.add(mandado.idDocumento);

    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = CLASSE_BTN_LIMPAR_MANDADO;
    btn.dataset.role = 'robopje-btn-limpar-mandado';
    btn.dataset.idDocumento = String(mandado.idDocumento);
    btn.title = `Remove SOMENTE este mandado devolvido (ID ${mandado.idDocumento}) do escaninho, sem afetar os demais`;
    btn.textContent = '🧹 Limpar Mandado';
    btn.style.cssText =
      'display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 8px;' +
      'border-radius:6px;border:1px solid #b45309;background:#fffbeb;color:#92400e;' +
      'font:700 11px/1.25 system-ui,-apple-system,sans-serif;cursor:pointer;vertical-align:middle;';

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '⏳ Limpando...';
      try {
        const res = await limparMandadoIsoladoNoEscaninho(opts.idProcesso, mandado.idDocumento, client);
        opts.onLimpezaExecutada?.(res);
        if (res.ok) {
          btn.textContent = '✅ Limpo';
          btn.style.borderColor = '#15803d';
          btn.style.background = '#f0fdf4';
          btn.style.color = '#166534';
          setTimeout(() => {
            btn.remove();
            li.removeAttribute('data-robopje-mandado-escaninho');
            li.style.boxShadow = '';
          }, 1200);
        } else {
          btn.disabled = false;
          btn.textContent = '🧹 Limpar Mandado';
        }
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '🧹 Limpar Mandado';
        opts.onLimpezaExecutada?.({
          ok: false,
          idProcesso: opts.idProcesso,
          idsRemovidos: [],
          totalEscaninho: opts.mandadosProcesso.length,
          jaLimpo: false,
          erro: err instanceof Error ? err.message : String(err),
        });
      }
    });

    li.dataset.robopjeMandadoEscaninho = '1';
    li.style.boxShadow = 'inset 3px 0 0 #b45309';
    const alvo = li.querySelector<HTMLElement>('a.tl-documento, .tl-item-desc');
    if (alvo?.parentElement) {
      alvo.insertAdjacentElement('afterend', btn);
    } else {
      li.appendChild(btn);
    }
    injetados += 1;
  }

  return injetados;
}

/** Quando `estaLimpezaMandadosAtiva()` está ligado, injeta os botões individuais na timeline. */
export function sincronizarBotoesLimparMandadosTimeline(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  onLimpezaExecutada?: (res: ResultadoLimpezaMandados) => void,
  doc: Document = document,
): void {
  removerBotoesLimparMandadosTimeline(doc);

  const pid = Number(idProcesso);
  if (!estaLimpezaMandadosAtiva() || !Number.isFinite(pid) || pid <= 0) {
    return;
  }

  let cancelado = false;
  let observer: MutationObserver | null = null;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;
  let mandadosProcesso: MandadoEscaninhoApi[] = [];

  const aplicar = () => {
    if (cancelado || !estaLimpezaMandadosAtiva()) return;
    injetarBotoesLimparMandadosNaTimelineDom({
      idProcesso: pid,
      mandadosProcesso,
      client,
      doc,
      onLimpezaExecutada: (res) => {
        if (res.ok && res.idsRemovidos.length > 0) {
          const removidosSet = new Set(res.idsRemovidos);
          mandadosProcesso = mandadosProcesso.filter((m) => !removidosSet.has(m.idDocumento));
        }
        onLimpezaExecutada?.(res);
      },
    });
  };

  _cleanupTimelineLimpezaMandados = () => {
    cancelado = true;
    if (timerDebounce) clearTimeout(timerDebounce);
    observer?.disconnect();
  };

  void listarMandadosEscaninhoDoProcessoApi(pid, client)
    .then(({ mandados }) => {
      if (cancelado || !estaLimpezaMandadosAtiva()) return;
      mandadosProcesso = mandados;
      if (mandadosProcesso.length === 0) return;

      aplicar();

      if (typeof MutationObserver !== 'undefined') {
        const raizObs = doc.querySelector('pje-timeline') ?? doc.body;
        if (raizObs) {
          observer = new MutationObserver(() => {
            if (timerDebounce) clearTimeout(timerDebounce);
            timerDebounce = setTimeout(aplicar, 120);
          });
          observer.observe(raizObs, { childList: true, subtree: true });
        }
      }
    })
    .catch(() => {
      // silencioso
    });
}

// ══════════════════════════════════════════════════════════════════════════════
// BOTÕES INDIVIDUAIS NA PÁGINA /pjekz/escaninho/documentos-internos
// ══════════════════════════════════════════════════════════════════════════════

const CLASSE_BTN_LIMPAR_MANDADO_PAGINA = 'robopje-btn-limpar-mandado-pagina';
let _cleanupPaginaEscaninhoMandados: (() => void) | null = null;

export function pararSincronizacaoLimparMandadosEscaninhoPagina(): void {
  _cleanupPaginaEscaninhoMandados?.();
  _cleanupPaginaEscaninhoMandados = null;
}

export function removerBotoesLimparMandadosEscaninhoPagina(doc: Document = document): void {
  pararSincronizacaoLimparMandadosEscaninhoPagina();
  doc.querySelectorAll(`.${CLASSE_BTN_LIMPAR_MANDADO_PAGINA}`).forEach((el) => el.remove());
  doc.querySelectorAll<HTMLElement>('tr[data-robopje-mandado-limpo="1"]').forEach((tr) => {
    tr.removeAttribute('data-robopje-mandado-limpo');
    tr.style.opacity = '';
  });
}

function extrairDadosLinhaEscaninho(
  tr: Element,
): { numeroProcesso: string; descricao: string; idProcesso: number } | null {
  const removerBtn = tr.querySelector<HTMLElement>(
    'button[mattooltip="Remover documento"], button[name^="Remover documento do processo"]',
  );
  const aria = removerBtn?.getAttribute('aria-label') ?? '';
  const m = /^Remover documento\s+(.+?)\s+do escaninho do processo\s+(.+)$/.exec(aria);
  let numeroProcesso = m?.[2]?.trim() ?? '';
  let descricao = m?.[1]?.trim() ?? '';

  if (!numeroProcesso) {
    const texto = tr.textContent ?? '';
    const c = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/.exec(texto);
    numeroProcesso = c?.[0] ?? '';
  }
  if (!descricao) {
    const linkDoc = tr.querySelector<HTMLElement>(
      'a[mattooltip="Visualizar documento"], a[aria-label*="Visualiza documento"]',
    );
    descricao = (linkDoc?.textContent ?? '').trim();
  }
  if (!numeroProcesso) return null;

  const idProcesso =
    Number(tr.closest<HTMLElement>('[data-id-processo]')?.dataset.idProcesso ?? 0) ||
    Number(removerBtn?.dataset.idProcesso ?? 0);
  return { numeroProcesso, descricao, idProcesso };
}

export function injetarBotoesLimparMandadosNaPaginaDom(opts: {
  mandados: readonly MandadoEscaninhoApi[];
  client?: PjeApiClient;
  doc?: Document;
  onLimpezaExecutada?: (res: ResultadoLimpezaMandados) => void;
}): number {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || opts.mandados.length === 0) return 0;

  const client = opts.client ?? pjeClientPadrao;
  const linhas = Array.from(doc.querySelectorAll<HTMLElement>('table tbody tr.tr-class, table tbody tr'));
  const usados = new Set<number>();
  doc.querySelectorAll<HTMLElement>(`.${CLASSE_BTN_LIMPAR_MANDADO_PAGINA}[data-id-documento]`).forEach((b) => {
    const n = Number(b.dataset.idDocumento ?? 0);
    if (n > 0) usados.add(n);
  });
  let injetados = 0;

  for (const tr of linhas) {
    if (tr.querySelector(`.${CLASSE_BTN_LIMPAR_MANDADO_PAGINA}`)) continue;
    const dados = extrairDadosLinhaEscaninho(tr);
    if (!dados) continue;

    const candidatos = opts.mandados.filter(
      (m) =>
        !usados.has(m.idDocumento) &&
        (m.numeroProcesso === dados.numeroProcesso ||
          (dados.idProcesso > 0 && m.idProcesso === dados.idProcesso)),
    );
    if (candidatos.length === 0) continue;

    const descLinha = normalizarTexto(dados.descricao);
    const porDescricao = candidatos.find((m) => {
      const d = normalizarTexto(m.descricao);
      const t = normalizarTexto(m.tipoDocumento);
      return (
        (d.length >= 4 && (descLinha.includes(d) || d.includes(descLinha))) ||
        (t.length >= 4 && descLinha.includes(t))
      );
    });
    const mandado = porDescricao ?? candidatos[0];
    if (!mandado) continue;
    usados.add(mandado.idDocumento);

    const removerBtn = tr.querySelector<HTMLElement>(
      'button[mattooltip="Remover documento"], button[name^="Remover documento do processo"]',
    );

    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = CLASSE_BTN_LIMPAR_MANDADO_PAGINA;
    btn.dataset.role = 'robopje-btn-limpar-mandado-pagina';
    btn.dataset.idDocumento = String(mandado.idDocumento);
    btn.title = `Limpar este mandado devolvido do escaninho via API (ID ${mandado.idDocumento})`;
    btn.setAttribute('aria-label', `Limpar mandado ${mandado.descricao || mandado.idDocumento} do escaninho`);
    btn.textContent = '🧹';
    btn.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin-left:2px;' +
      'padding:0;border-radius:50%;border:1px solid #b45309;background:#fffbeb;color:#92400e;' +
      'font:700 15px/1 system-ui,-apple-system,sans-serif;cursor:pointer;vertical-align:middle;';

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '⏳';
      try {
        const res = await limparMandadoIsoladoNoEscaninho(
          mandado.idProcesso,
          mandado.idDocumento,
          client,
        );
        opts.onLimpezaExecutada?.(res);
        if (res.ok) {
          btn.textContent = '✅';
          tr.dataset.robopjeMandadoLimpo = '1';
          tr.style.opacity = '0.45';
          setTimeout(() => tr.remove(), 500);
        } else {
          btn.disabled = false;
          btn.textContent = '🧹';
        }
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '🧹';
        opts.onLimpezaExecutada?.({
          ok: false,
          idProcesso: mandado.idProcesso,
          idsRemovidos: [],
          totalEscaninho: opts.mandados.length,
          jaLimpo: false,
          erro: err instanceof Error ? err.message : String(err),
        });
      }
    });

    if (removerBtn?.parentElement) {
      removerBtn.insertAdjacentElement('afterend', btn);
    } else {
      const ultimaCelula = tr.querySelector<HTMLElement>('td:last-child');
      (ultimaCelula ?? tr).appendChild(btn);
    }
    injetados += 1;
  }

  return injetados;
}

/** Instala os botões 🧹 individuais nas linhas do escaninho de documentos internos. */
export function sincronizarBotoesLimparMandadosEscaninhoPagina(
  client: PjeApiClient = pjeClientPadrao,
  onLimpezaExecutada?: (res: ResultadoLimpezaMandados) => void,
  doc: Document = document,
): void {
  removerBotoesLimparMandadosEscaninhoPagina(doc);

  if (!estaLimpezaMandadosAtiva()) return;
  if (!location.pathname.toLowerCase().includes(ROTA_ESCANINHO_MANDADOS)) return;

  let cancelado = false;
  let observer: MutationObserver | null = null;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;
  let mandados: MandadoEscaninhoApi[] = [];

  const aplicar = () => {
    if (cancelado || !estaLimpezaMandadosAtiva()) return;
    injetarBotoesLimparMandadosNaPaginaDom({
      mandados,
      client,
      doc,
      onLimpezaExecutada,
    });
  };

  _cleanupPaginaEscaninhoMandados = () => {
    cancelado = true;
    if (timerDebounce) clearTimeout(timerDebounce);
    observer?.disconnect();
  };

  void listarMandadosEscaninhoApi(client, { tamanhoPagina: 500, maxPaginas: 50 })
    .then(({ itens }) => {
      if (cancelado || !estaLimpezaMandadosAtiva()) return;
      mandados = itens;
      if (mandados.length === 0) return;

      aplicar();

      if (typeof MutationObserver !== 'undefined') {
        const raizObs = doc.querySelector('table') ?? doc.body;
        if (raizObs) {
          observer = new MutationObserver(() => {
            if (timerDebounce) clearTimeout(timerDebounce);
            timerDebounce = setTimeout(aplicar, 200);
          });
          observer.observe(raizObs, { childList: true, subtree: true });
        }
      }
    })
    .catch(() => {
      // silencioso
    });
}

// ══════════════════════════════════════════════════════════════════════════════
// MONITOR DE ROTA (detalhe e escaninho de mandados)
// ══════════════════════════════════════════════════════════════════════════════

let _monitorMandadosTimer: ReturnType<typeof setInterval> | null = null;
let _monitorMandadosRota = '';
let _monitorMandadosPid = 0;

function reavaliarMonitorMandados(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (!estaLimpezaMandadosAtiva()) {
    removerBotoesLimparMandadosTimeline();
    removerBotoesLimparMandadosEscaninhoPagina();
    _monitorMandadosRota = '';
    _monitorMandadosPid = 0;
    return;
  }

  const path = location.pathname.toLowerCase();
  const pid = extrairIdProcessoDaUrl() || 0;

  if (path.includes('/processo/') && pid > 0) {
    removerBotoesLimparMandadosEscaninhoPagina();
    if (_monitorMandadosRota !== 'detalhe' || _monitorMandadosPid !== pid) {
      _monitorMandadosRota = 'detalhe';
      _monitorMandadosPid = pid;
      sincronizarBotoesLimparMandadosTimeline(pid, pjeClientPadrao);
    }
    return;
  }

  if (path.includes(ROTA_ESCANINHO_MANDADOS)) {
    removerBotoesLimparMandadosTimeline();
    if (_monitorMandadosRota !== 'escaninho') {
      _monitorMandadosRota = 'escaninho';
      _monitorMandadosPid = 0;
      sincronizarBotoesLimparMandadosEscaninhoPagina(pjeClientPadrao);
    }
    return;
  }

  removerBotoesLimparMandadosTimeline();
  removerBotoesLimparMandadosEscaninhoPagina();
  _monitorMandadosRota = '';
  _monitorMandadosPid = 0;
}

/** Inicia o acompanhamento das rotas para injetar/remover os botões enquanto a limpeza está ativa. */
export function iniciarMonitorLimpezaMandados(): void {
  if (typeof window === 'undefined' || _monitorMandadosTimer) return;
  if (!estaLimpezaMandadosAtiva()) return;
  reavaliarMonitorMandados();
  _monitorMandadosTimer = setInterval(reavaliarMonitorMandados, 1000);
  window.addEventListener('popstate', reavaliarMonitorMandados);
}

export function pararMonitorLimpezaMandados(): void {
  if (_monitorMandadosTimer) {
    clearInterval(_monitorMandadosTimer);
    _monitorMandadosTimer = null;
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('popstate', reavaliarMonitorMandados);
  }
  removerBotoesLimparMandadosTimeline();
  removerBotoesLimparMandadosEscaninhoPagina();
  _monitorMandadosRota = '';
  _monitorMandadosPid = 0;
}
