import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { storage, type StorageAdapter } from '@/core/storage/store';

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
 * Usado como filtro estrito: a limpeza só remove documentos presentes no escaninho.
 */
export async function listarPeticoesEscaninhoApi(
  client: PjeApiClient = pjeClientPadrao,
  opts: { tamanhoPagina?: number; maxPaginas?: number } = {},
): Promise<PeticaoEscaninhoApi[]> {
  const tamanhoPagina = opts.tamanhoPagina ?? 100;
  const maxPaginas = opts.maxPaginas ?? 10;
  const itens: PeticaoEscaninhoApi[] = [];

  const r1 = await client.request<Record<string, unknown>>('/pje-comum-api/api/escaninhos/peticoesjuntadas', {
    params: { pagina: 1, tamanhoPagina, ordenacaoCrescente: true },
  });
  for (const raw of extrairListaPagina(r1.data)) {
    const norm = normalizarItemEscaninho(raw);
    if (norm) itens.push(norm);
  }

  const qtdPaginas = Number(
    (r1.data as Record<string, unknown> | null)?.qtdPaginas ??
      (r1.data as Record<string, unknown> | null)?.totalPaginas ??
      (r1.data as Record<string, unknown> | null)?.quantidadePaginas ??
      1,
  );
  const limite = Math.min(Math.max(1, qtdPaginas), maxPaginas);

  for (let pg = 2; pg <= limite; pg++) {
    try {
      const r = await client.request<Record<string, unknown>>('/pje-comum-api/api/escaninhos/peticoesjuntadas', {
        params: { pagina: pg, tamanhoPagina, ordenacaoCrescente: true },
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

  return itens;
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

  const todas = await listarPeticoesEscaninhoApi(client);
  const idsDoProcesso = [
    ...new Set(todas.filter((it) => it.idProcesso === pid).map((it) => it.idDocumento)),
  ];

  if (idsDoProcesso.length === 0) {
    return {
      ok: true,
      idProcesso: pid,
      idsRemovidos: [],
      totalEscaninho: todas.length,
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
    totalEscaninho: todas.length,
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
