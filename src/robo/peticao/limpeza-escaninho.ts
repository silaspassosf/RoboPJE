import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { storage, type StorageAdapter } from '@/core/storage/store';
import { obterDadosProcesso } from '@/pje-api/processo';

export const CHAVE_LIMPEZA_ESCANINHO_ATIVA = 'robopje_peticao_limpeza_escaninho_v1';
export const CHAVE_ESCANINHO_REFRESH = 'robopje_escaninho_refresh_signal_v1';

export interface PeticaoEscaninhoApi {
  idDocumento: number;
  idProcesso: number;
  numeroProcesso: string;
  tipoPeticao: string;
  descricao: string;
}

export interface ResultadoLimpezaEscaninho {
  ok: boolean;
  idProcesso: number;
  idsRemovidos: number[];
  totalEscaninho: number;
  jaLimpo: boolean;
  erro?: string;
}

export interface SinalRefreshEscaninho {
  ts: number;
  idProcesso: number;
  idsRemovidos: number[];
}

export function estaLimpezaEscaninhoAtiva(store: StorageAdapter = storage): boolean {
  const val = store.get<boolean>(CHAVE_LIMPEZA_ESCANINHO_ATIVA, false);
  if (val) return true;
  try {
    return globalThis.localStorage?.getItem(CHAVE_LIMPEZA_ESCANINHO_ATIVA) === '1';
  } catch {
    return false;
  }
}

export function definirLimpezaEscaninhoAtiva(
  ativo: boolean,
  store: StorageAdapter = storage,
): boolean {
  store.set(CHAVE_LIMPEZA_ESCANINHO_ATIVA, Boolean(ativo));
  try {
    if (ativo) globalThis.localStorage?.setItem(CHAVE_LIMPEZA_ESCANINHO_ATIVA, '1');
    else globalThis.localStorage?.removeItem(CHAVE_LIMPEZA_ESCANINHO_ATIVA);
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

function normalizarItemEscaninho(raw: Record<string, unknown>): PeticaoEscaninhoApi | null {
  const proc = (raw.processo ?? raw.processoJudicial ?? {}) as Record<string, unknown>;
  const idProcesso = Number(raw.idProcesso ?? proc.id ?? proc.idProcesso ?? 0);
  const idDocumento = Number(raw.idDocumento ?? raw.idPeticao ?? raw.id ?? 0);
  if (!Number.isFinite(idProcesso) || idProcesso <= 0 || !Number.isFinite(idDocumento) || idDocumento <= 0) {
    return null;
  }
  return {
    idDocumento,
    idProcesso,
    numeroProcesso: String(raw.numeroProcesso ?? proc.numero ?? proc.numeroProcesso ?? ''),
    tipoPeticao: String(raw.nomeTipoProcessoDocumento ?? raw.nomeTipoPeticao ?? raw.tipoPeticao ?? ''),
    descricao: String(raw.descricao ?? raw.descricaoPeticao ?? ''),
  };
}

/**
 * Lista todas as petições atualmente no escaninho via API (`/pje-comum-api/api/escaninhos/peticoesjuntadas`).
 * Suporta páginas maiores (padrão 500 itens x até 50 páginas = 25.000 petições) para varas com escaninho cheio.
 */
export async function listarPeticoesEscaninhoApi(
  client: PjeApiClient = pjeClientPadrao,
  opts: { tamanhoPagina?: number; maxPaginas?: number; numeroProcesso?: string } = {},
): Promise<{ itens: PeticaoEscaninhoApi[]; qtdPaginas: number; totalRegistros: number }> {
  const tamanhoPagina = opts.tamanhoPagina ?? 500;
  const maxPaginas = opts.maxPaginas ?? 50;
  const itens: PeticaoEscaninhoApi[] = [];

  const paramsBase: Record<string, string | number | boolean> = {
    pagina: 1,
    tamanhoPagina,
    ordenacaoCrescente: true,
  };
  if (opts.numeroProcesso) {
    paramsBase.numeroProcesso = opts.numeroProcesso;
  }

  const r1 = await client.request<Record<string, unknown>>('/pje-comum-api/api/escaninhos/peticoesjuntadas', {
    params: paramsBase,
  });
  for (const raw of extrairListaPagina(r1.data)) {
    const norm = normalizarItemEscaninho(raw);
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
        const r = await client.request<Record<string, unknown>>('/pje-comum-api/api/escaninhos/peticoesjuntadas', {
          params: { ...paramsBase, pagina: pg },
        });
        const lista = extrairListaPagina(r.data);
        if (lista.length === 0) break;
        for (const raw of lista) {
          const norm = normalizarItemEscaninho(raw);
          if (norm) itens.push(norm);
        }
      } catch {
        break;
      }
    }
  } else if (itens.length >= tamanhoPagina) {
    for (let pg = 2; pg <= maxPaginas; pg++) {
      try {
        const r = await client.request<Record<string, unknown>>('/pje-comum-api/api/escaninhos/peticoesjuntadas', {
          params: { ...paramsBase, pagina: pg },
        });
        const lista = extrairListaPagina(r.data);
        if (lista.length === 0) break;
        for (const raw of lista) {
          const norm = normalizarItemEscaninho(raw);
          if (norm) itens.push(norm);
        }
        if (lista.length < tamanhoPagina) break;
      } catch {
        break;
      }
    }
  }

  return { itens, qtdPaginas, totalRegistros };
}

function extrairCnjDaPagina(doc?: Document | null): string {
  const reCnj = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;
  try {
    const t = doc?.title ?? (typeof document !== 'undefined' ? document.title : '');
    const mTitle = reCnj.exec(t);
    if (mTitle) return mTitle[0];
    const cab = doc?.querySelector('pje-cabecalho-processo, .numero-processo, h1, header')?.textContent ?? '';
    const mCab = reCnj.exec(cab);
    if (mCab) return mCab[0];
  } catch {
    // ignora
  }
  return '';
}

async function resolverNumeroCnjProcesso(
  idProcesso: number,
  client: PjeApiClient,
  numeroProcessoHint?: string,
  doc?: Document | null,
): Promise<string> {
  const reCnj = /\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/;
  if (numeroProcessoHint && reCnj.test(numeroProcessoHint)) {
    return reCnj.exec(numeroProcessoHint)![0];
  }
  const doDom = extrairCnjDaPagina(doc);
  if (doDom) return doDom;
  try {
    const proc = await obterDadosProcesso(idProcesso, client);
    const num = String(proc?.numero ?? proc?.numeroProcesso ?? '');
    if (reCnj.test(num)) return reCnj.exec(num)![0];
  } catch {
    // ignora
  }
  return '';
}

/**
 * Busca as petições no escaninho **para um processo específico**:
 * 1) Tenta consulta filtrada por `numeroProcesso` (1 única requisição, funciona com 10.000+ petições).
 * 2) Valida se o backend realmente aplicou o filtro; caso o regional ignore o query param,
 *    faz fallback paginado ampliado (`tamanhoPagina=500`, até 50 páginas = 25.000 petições).
 */
export async function listarPeticoesEscaninhoDoProcessoApi(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { numeroProcesso?: string; doc?: Document | null } = {},
): Promise<{ peticoes: PeticaoEscaninhoApi[]; totalEscaninho: number; usouFiltroServidor: boolean }> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return { peticoes: [], totalEscaninho: 0, usouFiltroServidor: false };
  }

  const cnj = await resolverNumeroCnjProcesso(pid, client, opts.numeroProcesso, opts.doc);

  if (cnj) {
    try {
      const rFiltrado = await listarPeticoesEscaninhoApi(client, {
        tamanhoPagina: 100,
        maxPaginas: 1,
        numeroProcesso: cnj,
      });
      const outrosProcessos = rFiltrado.itens.some((it) => it.idProcesso !== pid);
      if (!outrosProcessos) {
        return {
          peticoes: rFiltrado.itens.filter((it) => it.idProcesso === pid),
          totalEscaninho: rFiltrado.totalRegistros,
          usouFiltroServidor: true,
        };
      }
    } catch {
      // fallback para paginação completa
    }
  }

  const completo = await listarPeticoesEscaninhoApi(client, {
    tamanhoPagina: 500,
    maxPaginas: 50,
  });
  return {
    peticoes: completo.itens.filter((it) => it.idProcesso === pid),
    totalEscaninho: completo.totalRegistros || completo.itens.length,
    usouFiltroServidor: false,
  };
}

/**
 * Emite sinal cross-tab para a aba aberta em `/pjekz/escaninho/peticoes-juntadas`
 * recarregar a lista preservando os filtros ativos.
 */
export function notificarAtualizacaoEscaninho(sinal: Omit<SinalRefreshEscaninho, 'ts'>): void {
  const payload: SinalRefreshEscaninho = {
    ts: Date.now(),
    idProcesso: sinal.idProcesso,
    idsRemovidos: sinal.idsRemovidos,
  };
  const json = JSON.stringify(payload);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') {
      g.GM_setValue(CHAVE_ESCANINHO_REFRESH, json);
    }
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(CHAVE_ESCANINHO_REFRESH, json);
  } catch {
    // ignora
  }
}

/**
 * Remove via API (`PATCH /pje-comum-api/api/escaninhos/documentos`) todas as petições
 * do `idProcesso` que constam no escaninho e notifica a aba do escaninho para atualizar.
 */
export async function limparPeticoesDoProcessoNoEscaninho(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { notificar?: boolean } = {},
): Promise<ResultadoLimpezaEscaninho> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    return {
      ok: false,
      idProcesso: 0,
      idsRemovidos: [],
      totalEscaninho: 0,
      jaLimpo: false,
      erro: 'ID do processo inválido para limpeza no escaninho.',
    };
  }

  const { peticoes, totalEscaninho } = await listarPeticoesEscaninhoDoProcessoApi(pid, client);
  const idsDoProcesso = [...new Set(peticoes.map((it) => it.idDocumento))];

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

  if (opts.notificar !== false) {
    notificarAtualizacaoEscaninho({ idProcesso: pid, idsRemovidos: idsDoProcesso });
  }

  return {
    ok: true,
    idProcesso: pid,
    idsRemovidos: idsDoProcesso,
    totalEscaninho,
    jaLimpo: false,
  };
}

export function lerFiltrosTipoPeticaoAtivos(doc: Document = document): string[] {
  const sel = doc.querySelector<HTMLElement>('mat-select[name="FiltroTipo de petição"]');
  if (!sel) return [];
  const valText = (sel.querySelector('.mat-select-value-text')?.textContent ?? '').trim();
  if (!valText) return [];
  return valText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Atualiza a lista do escaninho na aba `/pjekz/escaninho/peticoes-juntadas` clicando em
 * `button[mattooltip="Filtrar"]` sem perder os filtros. Caso o filtro de tipo de petição
 * tenha sido limpo pelo PJe, reaplica as opções previamente selecionadas e filtra novamente.
 */
export async function atualizarListaEscaninhoPreservandoFiltros(
  doc: Document = document,
): Promise<{ atualizado: boolean; filtrosPreservados: string[]; reaplicouFiltros: boolean }> {
  const filtrosAntes = lerFiltrosTipoPeticaoAtivos(doc);
  const btnFiltrar = doc.querySelector<HTMLButtonElement>('button[mattooltip="Filtrar"]');
  if (!btnFiltrar) {
    return { atualizado: false, filtrosPreservados: filtrosAntes, reaplicouFiltros: false };
  }

  btnFiltrar.click();

  // Verifica se algum filtro foi perdido após o clique em Filtrar
  if (filtrosAntes.length === 0) {
    return { atualizado: true, filtrosPreservados: filtrosAntes, reaplicouFiltros: false };
  }

  const filtrosDepois = lerFiltrosTipoPeticaoAtivos(doc);
  if (filtrosDepois.length >= filtrosAntes.length) {
    return { atualizado: true, filtrosPreservados: filtrosDepois, reaplicouFiltros: false };
  }

  // Fallback: reaplicar os filtros no mat-select e clicar em Filtrar novamente
  const sel = doc.querySelector<HTMLElement>('mat-select[name="FiltroTipo de petição"]');
  if (!sel) {
    return { atualizado: true, filtrosPreservados: filtrosAntes, reaplicouFiltros: false };
  }
  sel.click();
  for (const nome of filtrosAntes) {
    const opt = doc.querySelector<HTMLElement>(`mat-option[name="${CSS.escape(nome)}"]`);
    if (opt && opt.getAttribute('aria-selected') !== 'true') {
      opt.click();
    }
  }
  const backdrop = doc.querySelector<HTMLElement>('.cdk-overlay-backdrop');
  backdrop?.click();
  doc.querySelector<HTMLButtonElement>('button[mattooltip="Filtrar"]')?.click();

  return { atualizado: true, filtrosPreservados: filtrosAntes, reaplicouFiltros: true };
}

let _receptorEscaninhoInstalado = false;

/**
 * Instala na aba `/pjekz/escaninho/peticoes-juntadas` o listener cross-tab que atualiza
 * a lista automaticamente sempre que outra aba limpar petições do escaninho via API.
 */
export function instalarReceptorRefreshEscaninho(): void {
  if (_receptorEscaninhoInstalado || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  if (!location.pathname.toLowerCase().includes('/escaninho/peticoes-juntadas')) {
    return;
  }
  _receptorEscaninhoInstalado = true;

  let ultimoTs = 0;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;

  const processarSinal = (raw: unknown) => {
    if (!raw) return;
    try {
      const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<SinalRefreshEscaninho>;
      const ts = Number(parsed?.ts ?? 0);
      if (!ts || ts <= ultimoTs) return;
      ultimoTs = ts;
      if (timerDebounce) clearTimeout(timerDebounce);
      timerDebounce = setTimeout(() => {
        void atualizarListaEscaninhoPreservandoFiltros(document);
      }, 250);
    } catch {
      // ignora payload inválido
    }
  };

  try {
    const g = globalThis as unknown as {
      GM_addValueChangeListener?: (
        k: string,
        cb: (name: string, oldVal: unknown, newVal: unknown, remote: boolean) => void,
      ) => void;
    };
    if (typeof g.GM_addValueChangeListener === 'function') {
      g.GM_addValueChangeListener(CHAVE_ESCANINHO_REFRESH, (_n, _o, newVal) => {
        processarSinal(newVal);
      });
    }
  } catch {
    // ignora
  }

  try {
    window.addEventListener('storage', (ev) => {
      if (ev.key === CHAVE_ESCANINHO_REFRESH) {
        processarSinal(ev.newValue);
      }
    });
  } catch {
    // ignora
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// BOTÃO SEPARADO "Limpar Petições" AO LADO DA PETIÇÃO NA TIMELINE (/detalhe)
// ══════════════════════════════════════════════════════════════════════════════

const CLASSE_BTN_LIMPAR_TIMELINE = 'robopje-btn-limpar-peticao';
let _cleanupTimelineLimpeza: (() => void) | null = null;

export function pararSincronizacaoLimparPeticoesTimeline(): void {
  _cleanupTimelineLimpeza?.();
  _cleanupTimelineLimpeza = null;
}

export function removerBotoesLimparPeticoesTimeline(doc: Document = document): void {
  pararSincronizacaoLimparPeticoesTimeline();
  doc.querySelectorAll(`.${CLASSE_BTN_LIMPAR_TIMELINE}`).forEach((el) => el.remove());
  doc.querySelectorAll<HTMLElement>('li.tl-item-container[data-robopje-escaninho="1"]').forEach((li) => {
    li.removeAttribute('data-robopje-escaninho');
    li.style.boxShadow = '';
  });
}

function extrairIdDocItemTimeline(li: Element): number {
  const link = li.querySelector<HTMLElement>('a.tl-documento[id], [id^="doc_"]');
  const bruto = link?.id || li.id || '';
  const m = /(\d{4,})/.exec(bruto);
  return m ? Number(m[1]) : 0;
}

/**
 * Remove via API (`PATCH /pje-comum-api/api/escaninhos/documentos`) **exclusivamente**
 * uma única petição (`idDocumento`) do escaninho, sem tocar em nenhuma outra petição do processo.
 */
export async function limparPeticaoIsoladaNoEscaninho(
  idProcesso: number,
  idDocumento: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { notificar?: boolean } = {},
): Promise<ResultadoLimpezaEscaninho> {
  const pid = Number(idProcesso);
  const docId = Number(idDocumento);
  if (!Number.isFinite(pid) || pid <= 0 || !Number.isFinite(docId) || docId <= 0) {
    return {
      ok: false,
      idProcesso: Number.isFinite(pid) ? pid : 0,
      idsRemovidos: [],
      totalEscaninho: 0,
      jaLimpo: false,
      erro: 'ID do processo ou da petição inválido para limpeza isolada no escaninho.',
    };
  }

  await client.request('/pje-comum-api/api/escaninhos/documentos', {
    method: 'PATCH',
    body: [docId],
  });

  if (opts.notificar !== false) {
    notificarAtualizacaoEscaninho({ idProcesso: pid, idsRemovidos: [docId] });
  }

  return {
    ok: true,
    idProcesso: pid,
    idsRemovidos: [docId],
    totalEscaninho: 1,
    jaLimpo: false,
  };
}

function encontrarPeticaoDoEscaninhoParaItem(
  li: Element,
  peticoesProcesso: readonly PeticaoEscaninhoApi[],
  idsJaVinculados: Set<number>,
): PeticaoEscaninhoApi | null {
  if (peticoesProcesso.length === 0) return null;
  const idDoc = extrairIdDocItemTimeline(li);
  if (idDoc > 0) {
    const porId = peticoesProcesso.find((p) => p.idDocumento === idDoc);
    if (porId) return porId;
  }

  const textoItem = normalizarTexto(
    li.querySelector('a.tl-documento, .tl-item-desc, .tl-documento')?.textContent ?? li.textContent ?? '',
  );
  if (!textoItem) return null;

  return (
    peticoesProcesso.find((p) => {
      if (idsJaVinculados.has(p.idDocumento)) return false;
      const tipoNorm = normalizarTexto(p.tipoPeticao);
      const descNorm = normalizarTexto(p.descricao);
      return (
        (descNorm.length >= 4 && textoItem.includes(descNorm)) ||
        (tipoNorm.length >= 4 && textoItem.includes(tipoNorm))
      );
    }) ?? null
  );
}

export function injetarBotoesLimparPeticoesNaTimelineDom(opts: {
  idProcesso: number;
  peticoesProcesso: readonly PeticaoEscaninhoApi[];
  client?: PjeApiClient;
  doc?: Document;
  onLimpezaExecutada?: (res: ResultadoLimpezaEscaninho) => void;
}): number {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc || opts.peticoesProcesso.length === 0) return 0;

  const client = opts.client ?? pjeClientPadrao;
  const itens = Array.from(doc.querySelectorAll<HTMLElement>('li.tl-item-container'));
  const idsJaVinculados = new Set<number>();
  doc.querySelectorAll<HTMLElement>(`.${CLASSE_BTN_LIMPAR_TIMELINE}[data-id-documento]`).forEach((b) => {
    const n = Number(b.dataset.idDocumento ?? 0);
    if (n > 0) idsJaVinculados.add(n);
  });

  let injetados = 0;

  for (const li of itens) {
    if (li.querySelector(`.${CLASSE_BTN_LIMPAR_TIMELINE}`)) continue;
    const pet = encontrarPeticaoDoEscaninhoParaItem(li, opts.peticoesProcesso, idsJaVinculados);
    if (!pet) continue;
    idsJaVinculados.add(pet.idDocumento);

    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = CLASSE_BTN_LIMPAR_TIMELINE;
    btn.dataset.role = 'robopje-btn-limpar-peticao';
    btn.dataset.idDocumento = String(pet.idDocumento);
    btn.title = `Remove SOMENTE esta petição (ID ${pet.idDocumento}) do escaninho, sem afetar outras petições do processo`;
    btn.textContent = '🧹 Limpar Petição';
    btn.style.cssText =
      'display:inline-flex;align-items:center;gap:4px;margin-left:6px;padding:2px 8px;' +
      'border-radius:6px;border:1px solid #dc2626;background:#fef2f2;color:#b91c1c;' +
      'font:700 11px/1.25 system-ui,-apple-system,sans-serif;cursor:pointer;vertical-align:middle;';

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '⏳ Limpando...';
      try {
        const res = await limparPeticaoIsoladaNoEscaninho(opts.idProcesso, pet.idDocumento, client);
        opts.onLimpezaExecutada?.(res);
        if (res.ok) {
          btn.textContent = '✅ Limpa';
          btn.style.borderColor = '#15803d';
          btn.style.background = '#f0fdf4';
          btn.style.color = '#166534';
          setTimeout(() => {
            btn.remove();
            li.removeAttribute('data-robopje-escaninho');
            li.style.boxShadow = '';
          }, 1200);
        } else {
          btn.disabled = false;
          btn.textContent = '🧹 Limpar Petição';
        }
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '🧹 Limpar Petição';
        opts.onLimpezaExecutada?.({
          ok: false,
          idProcesso: opts.idProcesso,
          idsRemovidos: [],
          totalEscaninho: opts.peticoesProcesso.length,
          jaLimpo: false,
          erro: err instanceof Error ? err.message : String(err),
        });
      }
    });

    li.dataset.robopjeEscaninho = '1';
    li.style.boxShadow = 'inset 3px 0 0 #dc2626';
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

/**
 * Quando `estaLimpezaEscaninhoAtiva()` está ligado, injeta o botão separado
 * `🧹 Limpar Petições` ao lado das petições do processo na timeline (`/detalhe`)
 * e observa re-renderizações do Angular. Quando desligado, remove os botões.
 */
export function sincronizarBotoesLimparPeticoesTimeline(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  onLimpezaExecutada?: (res: ResultadoLimpezaEscaninho) => void,
  doc: Document = document,
): void {
  removerBotoesLimparPeticoesTimeline(doc);

  const pid = Number(idProcesso);
  if (!estaLimpezaEscaninhoAtiva() || !Number.isFinite(pid) || pid <= 0) {
    return;
  }

  let cancelado = false;
  let observer: MutationObserver | null = null;
  let timerDebounce: ReturnType<typeof setTimeout> | null = null;
  let peticoesProcesso: PeticaoEscaninhoApi[] = [];

  const aplicar = () => {
    if (cancelado || !estaLimpezaEscaninhoAtiva()) return;
    injetarBotoesLimparPeticoesNaTimelineDom({
      idProcesso: pid,
      peticoesProcesso,
      client,
      doc,
      onLimpezaExecutada: (res) => {
        if (res.ok && res.idsRemovidos.length > 0) {
          const removidosSet = new Set(res.idsRemovidos);
          peticoesProcesso = peticoesProcesso.filter((p) => !removidosSet.has(p.idDocumento));
        }
        onLimpezaExecutada?.(res);
      },
    });
  };

  _cleanupTimelineLimpeza = () => {
    cancelado = true;
    if (timerDebounce) clearTimeout(timerDebounce);
    observer?.disconnect();
  };

  void listarPeticoesEscaninhoDoProcessoApi(pid, client, { doc })
    .then(({ peticoes }) => {
      if (cancelado || !estaLimpezaEscaninhoAtiva()) return;
      peticoesProcesso = peticoes;
      if (peticoesProcesso.length === 0) return;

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
