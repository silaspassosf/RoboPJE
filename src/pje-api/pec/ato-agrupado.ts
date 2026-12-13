import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { extrairLista, type TopicoMinuta } from '@/pje-api/processo';
import type {
  MinutaTemporariaApi,
  ParametrosMinutaP,
  RascunhoAtoAgrupadoPec,
} from './tipos';

// ── Hidratação do bloco "Elaboração de ato agrupado" em /comunicacoesprocessuais/minutas ──
// Portado integralmente de `88c540e:Script/pjeactions/api_engine.js:2178-2489`.

const ATO_AGRUPADO_PREFIX = 'pjeactions_ato_agrupado_';
const ATO_AGRUPADO_TTL_MS = 6 * 60 * 60 * 1000;
const MINUTA_RECENTE_MS = 12 * 60 * 60 * 1000;

let vigiaAtoAgrupadoTimer: ReturnType<typeof setInterval> | null = null;

export interface RascunhoAtoAgrupadoPersistido extends RascunhoAtoAgrupadoPec {
  ts: number;
  idProc: string;
}

export interface ResultadoHidratacaoAtoAgrupado {
  ok: boolean;
  hidratado?: boolean;
  jaConfeccionado?: boolean;
  titulo?: string;
  motivo?: string;
}

interface AtoAgrupadoAngular {
  situacao?: number;
  constructor?: { PENDENTE?: number; ELABORADO?: number };
  tipoExpediente?: Record<string, unknown>;
  tipoPrazo?: Record<string, unknown>;
  prazoDiasUteis?: number;
  tipoDocumento?: Record<string, unknown>;
  documento?: Record<string, unknown>;
  documentoMinuta?: Record<string, unknown>;
  anexosPdf?: unknown[];
}

interface CompAtoAgrupadoAngular {
  atoAgrupado?: {
    ato?: AtoAgrupadoAngular;
    tiposExpedienteAtoAgrupado?: Array<Record<string, unknown>>;
    tiposPrazoAtoAgrupado?: Array<Record<string, unknown>>;
  };
  pecViewService?: {
    confirmarAtoAgrupado?: (atoAgrupado: unknown) => unknown;
    __pjeActionsConfirmarHooked?: boolean;
  };
  limparExcluirAtoAgrupado?: (...args: unknown[]) => unknown;
  __pjeActionsLimparHooked?: boolean;
}

interface InfoCompAtoAgrupado {
  el: Element;
  comp: CompAtoAgrupadoAngular;
}

function limparAtosAgrupadosExpirados(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const agora = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(ATO_AGRUPADO_PREFIX)) continue;
      try {
        const obj = JSON.parse(localStorage.getItem(k) || 'null') as { ts?: number } | null;
        if (!obj || !obj.ts || agora - obj.ts > ATO_AGRUPADO_TTL_MS) {
          localStorage.removeItem(k);
        }
      } catch {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Storage indisponível
  }
}

function normalizarRascunhoParaStorage(
  idProcesso: number | string,
  ato: RascunhoAtoAgrupadoPec | Record<string, unknown>,
): RascunhoAtoAgrupadoPersistido {
  const raw = ato as Record<string, unknown>;
  const doc = { ...((raw.documento as Record<string, unknown> | undefined) ?? {}) };
  delete doc.id;
  delete doc.version;

  const tipoPrazoObj = raw.tipoPrazo as { id?: string; codigo?: string } | undefined;
  const tipoExpObj = raw.tipoExpediente as { codigo?: string } | undefined;
  const codigoTipoExpediente = String(
    raw.codigoTipoExpediente ?? tipoExpObj?.codigo ?? 'I',
  ).toUpperCase();
  const codigoTipoPrazo = String(
    raw.codigoTipoPrazo ?? tipoPrazoObj?.id ?? tipoPrazoObj?.codigo ?? 'D',
  ).toUpperCase();

  return {
    ts: Date.now(),
    idProc: String(idProcesso),
    codigoTipoExpediente,
    codigoTipoPrazo,
    prazoDiasUteis:
      typeof raw.prazoDiasUteis === 'number' ? raw.prazoDiasUteis : undefined,
    tipoDocumento: { ...((raw.tipoDocumento as Record<string, unknown> | undefined) ?? {}) },
    documento: doc,
    documentoMinuta: raw.documentoMinuta as RascunhoAtoAgrupadoPec['documentoMinuta'],
  };
}

/**
 * Salva o rascunho limpo de Ato Agrupado no `localStorage` (TTL 6h) para hidratação automática
 * em `/comunicacoesprocessuais/minutas`.
 */
export function salvarRascunhoAtoAgrupado(
  idProcesso: number | string,
  ato: RascunhoAtoAgrupadoPec | Record<string, unknown>,
): boolean {
  if (typeof localStorage === 'undefined') return false;
  if (!ato || !(ato as Record<string, unknown>).documentoMinuta) return false;
  try {
    limparAtosAgrupadosExpirados();
    const payload = normalizarRascunhoParaStorage(idProcesso, ato);
    localStorage.setItem(`${ATO_AGRUPADO_PREFIX}${idProcesso}`, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function pararVigiaAtoAgrupadoPec(): void {
  if (vigiaAtoAgrupadoTimer !== null) {
    clearInterval(vigiaAtoAgrupadoTimer);
    vigiaAtoAgrupadoTimer = null;
  }
}

export function limparRascunhosLocaisAtoAgrupado(idProcesso?: number | string): number {
  let removidos = 0;
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(ATO_AGRUPADO_PREFIX)) continue;
        if (idProcesso !== undefined && k !== `${ATO_AGRUPADO_PREFIX}${idProcesso}`) continue;
        localStorage.removeItem(k);
        removidos++;
      }
    } catch {
      // Ignora erro de storage
    }
  }
  pararVigiaAtoAgrupadoPec();
  return removidos;
}

export async function listarMinutasTemporariasProcesso(
  idProcesso: number | string,
  client: PjeApiClient,
): Promise<MinutaTemporariaApi[]> {
  const res = await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais/minutas/', {
    params: {
      idProcesso: String(idProcesso),
      temporario: 'true',
      origemExpedientes: ['PEC_MENU', 'NOTIFICACAO_EXPRESSA'],
    },
  });
  return extrairLista<MinutaTemporariaApi>(res.data);
}

async function obterEstruturaDocumentoPadraoPec(
  idProcesso: number | string,
  client: PjeApiClient,
): Promise<Record<string, unknown> | null> {
  try {
    const r = await client.request<ParametrosMinutaP>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/P/parametros`,
    );
    const p = r.data ?? {};
    const lista = p.estruturasDocumento ?? [];
    return lista.find((e) => e.padraoFuncionalidade) ?? lista[0] ?? null;
  } catch {
    return null;
  }
}

async function reconstruirRascunhoDeMinuta(
  idProcesso: number | string,
  minutas: MinutaTemporariaApi[],
  client: PjeApiClient,
): Promise<RascunhoAtoAgrupadoPersistido | null> {
  const comMinuta = minutas
    .filter(
      (m) =>
        Boolean(m?.documentoMinuta && Array.isArray(m.documentoMinuta.topicos)) &&
        (m.documentoMinuta?.topicos ?? []).some(
          (t) => String(t.conteudo ?? '').replace(/<[^>]*>/g, '').trim().length > 0,
        ),
    )
    .filter((m) => {
      const criadoEm = String(
        (m.documentoProcessualPDF as Record<string, unknown> | undefined)?.criadoEm ?? '',
      );
      const t = Date.parse(criadoEm);
      return !Number.isNaN(t) && Date.now() - t <= MINUTA_RECENTE_MS;
    });

  if (comMinuta.length === 0) return null;

  comMinuta.sort(
    (a, b) =>
      Number(b.documentoProcessualPDF?.id ?? b.id ?? 0) -
      Number(a.documentoProcessualPDF?.id ?? a.id ?? 0),
  );

  const m = comMinuta[0]!;
  const pdf = (m.documentoProcessualPDF ?? {}) as Record<string, unknown>;
  const epp = (m.expedienteParteProcessual ?? {}) as Record<string, unknown>;
  const expMat = (m as unknown as Record<string, unknown>).expedienteMateria as
    | { expedienteMeioExpedicao?: { tipoExpediente?: { codigo?: string } } }
    | undefined;
  const te = expMat?.expedienteMeioExpedicao?.tipoExpediente ?? {};
  const td = (m.tipoDocumento ?? {}) as Record<string, unknown>;
  const codPrazo = String(epp.codigoTipoPrazo ?? 'D').toUpperCase();
  const est = await obterEstruturaDocumentoPadraoPec(idProcesso, client);

  const doc: Record<string, unknown> = {
    idProcesso: Number(idProcesso),
    tipoArquivo: pdf.tipoArquivo ?? 'HTML',
    sigiloso: Boolean(pdf.sigiloso),
    anexos: [],
    responder: true,
    numComentariosNaoLidos: 0,
    idTipoDocumento: Number(td.id ?? pdf.idTipoDocumento),
    idTipo: Number(td.id ?? pdf.idTipo),
    codigoTipoDocumento: td.codigoDocumento ?? pdf.codigoTipoDocumento,
    tipo: td.nomeTipoProcessoDocumento ?? pdf.tipo,
    titulo: pdf.titulo ?? td.nomeTipoProcessoDocumento ?? 'Expediente',
  };
  if (est) doc.estruturaDocumento = est;

  const docMin: RascunhoAtoAgrupadoPec['documentoMinuta'] = {
    topicos: JSON.parse(JSON.stringify(m.documentoMinuta?.topicos ?? [])) as TopicoMinuta[],
  };
  if (m.documentoMinuta?.conteudoCabecalho) {
    docMin.conteudoCabecalho = m.documentoMinuta.conteudoCabecalho;
  }

  return {
    ts: Date.now(),
    idProc: String(idProcesso),
    codigoTipoExpediente: te.codigo ?? 'I',
    codigoTipoPrazo: codPrazo,
    prazoDiasUteis:
      codPrazo === 'S' ? undefined : Number(epp.prazoLegal) || undefined,
    tipoDocumento: td,
    documento: doc,
    documentoMinuta: docMin,
  };
}

function acharCompAtoAgrupado(): InfoCompAtoAgrupado | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector('pje-pec-ato-agrupado') as
    | (Element & { __ngContext__?: unknown[] })
    | null;
  if (!el || !Array.isArray(el.__ngContext__)) return null;
  for (const item of el.__ngContext__) {
    if (
      item &&
      typeof item === 'object' &&
      'atoAgrupado' in item &&
      'pecViewService' in item &&
      (item as CompAtoAgrupadoAngular).atoAgrupado &&
      (item as CompAtoAgrupadoAngular).pecViewService
    ) {
      return { el, comp: item as CompAtoAgrupadoAngular };
    }
  }
  return null;
}

function compAtoAgrupadoPronto(info: InfoCompAtoAgrupado | null): boolean {
  const aa = info?.comp?.atoAgrupado;
  return Boolean(
    aa?.ato &&
      Array.isArray(aa.tiposExpedienteAtoAgrupado) &&
      aa.tiposExpedienteAtoAgrupado.length > 0 &&
      Array.isArray(aa.tiposPrazoAtoAgrupado) &&
      aa.tiposPrazoAtoAgrupado.length > 0,
  );
}

function instalarHooksAtoAgrupado(
  info: InfoCompAtoAgrupado,
  idProcesso: number | string,
  chave: string,
): void {
  const comp = info.comp;
  const svc = comp.pecViewService;

  if (svc && !svc.__pjeActionsConfirmarHooked && typeof svc.confirmarAtoAgrupado === 'function') {
    const origConfirmar = svc.confirmarAtoAgrupado.bind(svc);
    svc.confirmarAtoAgrupado = (atoAgrupado: unknown) => {
      try {
        const ato = (atoAgrupado as { ato?: AtoAgrupadoAngular } | null)?.ato;
        const ctor = ato?.constructor ?? {};
        const ELABORADO = ctor.ELABORADO !== undefined ? ctor.ELABORADO : 2;
        const topicos = (ato?.documentoMinuta as { topicos?: unknown[] } | undefined)?.topicos;
        if (ato && ato.situacao === ELABORADO && Array.isArray(topicos) && topicos.length > 0) {
          salvarRascunhoAtoAgrupado(idProcesso, ato as unknown as Record<string, unknown>);
        }
      } catch {
        // Ignora erro ao capturar rascunho
      }
      return origConfirmar(atoAgrupado);
    };
    svc.__pjeActionsConfirmarHooked = true;
  }

  if (!comp.__pjeActionsLimparHooked && typeof comp.limparExcluirAtoAgrupado === 'function') {
    const origLimpar = comp.limparExcluirAtoAgrupado.bind(comp);
    comp.limparExcluirAtoAgrupado = (...args: unknown[]) => {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(chave);
      } catch {
        // Ignora erro de storage
      }
      pararVigiaAtoAgrupadoPec();
      return origLimpar(...args);
    };
    comp.__pjeActionsLimparHooked = true;
  }
}

function aplicarAtoAgrupadoNoComp(
  info: InfoCompAtoAgrupado,
  salvo: RascunhoAtoAgrupadoPersistido,
): ResultadoHidratacaoAtoAgrupado {
  const comp = info.comp;
  const aa = comp.atoAgrupado!;
  const ato = aa.ato!;
  const ctor = ato.constructor ?? {};
  const PENDENTE = ctor.PENDENTE !== undefined ? ctor.PENDENTE : 1;
  const ELABORADO = ctor.ELABORADO !== undefined ? ctor.ELABORADO : 2;

  if (ato.situacao !== undefined && ato.situacao !== PENDENTE) {
    return { ok: true, jaConfeccionado: true };
  }

  const tiposExp = aa.tiposExpedienteAtoAgrupado ?? [];
  const tiposPrazo = aa.tiposPrazoAtoAgrupado ?? [];

  const te =
    tiposExp.find(
      (t) =>
        String(t.codigo ?? '').toUpperCase() ===
        String(salvo.codigoTipoExpediente || 'I').toUpperCase(),
    ) ?? tiposExp[0];

  const tp =
    tiposPrazo.find(
      (t) =>
        String(t.id ?? '').toUpperCase() === String(salvo.codigoTipoPrazo || 'D').toUpperCase(),
    ) ?? tiposPrazo[0];

  ato.tipoExpediente = te;
  ato.tipoPrazo = tp;
  if (
    salvo.codigoTipoPrazo !== 'S' &&
    salvo.prazoDiasUteis !== undefined &&
    salvo.prazoDiasUteis !== null
  ) {
    ato.prazoDiasUteis = Number(salvo.prazoDiasUteis);
  } else {
    ato.prazoDiasUteis = undefined;
  }
  ato.tipoDocumento = { ...salvo.tipoDocumento };
  ato.situacao = ELABORADO;
  ato.documento = { ...salvo.documento };
  delete ato.documento.id;
  delete ato.documento.version;
  ato.documentoMinuta = JSON.parse(JSON.stringify(salvo.documentoMinuta)) as Record<string, unknown>;
  ato.anexosPdf = [];

  comp.pecViewService?.confirmarAtoAgrupado?.(aa);

  try {
    const targetEv = info.el.querySelector('mat-select, mat-radio-group, input') ?? info.el;
    if (typeof FocusEvent !== 'undefined') {
      targetEv.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('resize'));
    }
  } catch {
    // Ignora falha de dispatch em ambiente sem DOM completo
  }

  return {
    ok: true,
    hidratado: true,
    titulo: typeof salvo.documento?.titulo === 'string' ? salvo.documento.titulo : undefined,
  };
}

/**
 * Vigia o componente `<pje-pec-ato-agrupado>` por até 2 minutos para reaplicar o rascunho
 * caso o Angular monte/remonte após a navegação SPA.
 */
export function iniciarVigiaAtoAgrupadoPec(
  idProcesso: number | string,
  chaveCustom?: string,
  opcoes: { intervaloMs?: number; timeoutMs?: number } = {},
): () => void {
  pararVigiaAtoAgrupadoPec();
  if (typeof document === 'undefined' || typeof localStorage === 'undefined') {
    return () => undefined;
  }

  const chave = chaveCustom ?? `${ATO_AGRUPADO_PREFIX}${idProcesso}`;
  const inicio = Date.now();
  const timeoutMs = opcoes.timeoutMs ?? 120000;
  const intervaloMs = opcoes.intervaloMs ?? 700;

  vigiaAtoAgrupadoTimer = setInterval(() => {
    if (Date.now() - inicio > timeoutMs) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    let salvo: RascunhoAtoAgrupadoPersistido | null = null;
    try {
      salvo = JSON.parse(localStorage.getItem(chave) || 'null') as RascunhoAtoAgrupadoPersistido | null;
    } catch {
      salvo = null;
    }
    if (!salvo || !salvo.documentoMinuta) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    const info = acharCompAtoAgrupado();
    if (!info || !compAtoAgrupadoPronto(info)) return;
    instalarHooksAtoAgrupado(info, idProcesso, chave);
    const ato = info.comp.atoAgrupado?.ato;
    const ctor = ato?.constructor ?? {};
    const PENDENTE = ctor.PENDENTE !== undefined ? ctor.PENDENTE : 1;
    if (!ato || (ato.situacao !== undefined && ato.situacao !== PENDENTE)) {
      pararVigiaAtoAgrupadoPec();
      return;
    }
    const res = aplicarAtoAgrupadoNoComp(info, salvo);
    if (res.hidratado || res.jaConfeccionado) {
      pararVigiaAtoAgrupadoPec();
    }
  }, intervaloMs);

  return pararVigiaAtoAgrupadoPec;
}

/**
 * Hidrata o bloco `<pje-pec-ato-agrupado>` na tela `/comunicacoesprocessuais/minutas`
 * usando rascunho salvo em `localStorage` ou reconstruindo-o a partir das minutas temporárias recentes.
 */
export async function hidratarAtoAgrupadoPec(
  idProcesso: number | string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { maxTentativas?: number; intervaloTentativaMs?: number } = {},
): Promise<ResultadoHidratacaoAtoAgrupado> {
  const idProc = String(idProcesso || '').trim();
  if (!idProc) return { ok: false, motivo: 'sem_id_processo' };

  const chave = `${ATO_AGRUPADO_PREFIX}${idProc}`;
  let salvo: RascunhoAtoAgrupadoPersistido | null = null;

  if (typeof localStorage !== 'undefined') {
    try {
      salvo = JSON.parse(localStorage.getItem(chave) || 'null') as RascunhoAtoAgrupadoPersistido | null;
    } catch {
      salvo = null;
    }
    if (
      salvo &&
      (!salvo.documentoMinuta || !salvo.ts || Date.now() - salvo.ts > ATO_AGRUPADO_TTL_MS)
    ) {
      try {
        localStorage.removeItem(chave);
      } catch {
        // Ignora
      }
      salvo = null;
    }
  }

  const minutas = await listarMinutasTemporariasProcesso(idProc, client).catch(() => []);
  if (minutas.length === 0) {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(chave);
      } catch {
        // Ignora
      }
    }
    return { ok: false, motivo: 'sem_minutas' };
  }

  if (!salvo) {
    salvo = await reconstruirRascunhoDeMinuta(idProc, minutas, client);
    if (!salvo) return { ok: false, motivo: 'sem_rascunho' };
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(chave, JSON.stringify(salvo));
      } catch {
        // Ignora
      }
    }
  }

  const maxTentativas = opcoes.maxTentativas ?? 100;
  const intervaloMs = opcoes.intervaloTentativaMs ?? 200;

  let info: InfoCompAtoAgrupado | null = null;
  for (let tent = 0; tent < maxTentativas; tent++) {
    info = acharCompAtoAgrupado();
    if (compAtoAgrupadoPronto(info)) break;
    info = null;
    if (intervaloMs > 0) {
      await new Promise((r) => setTimeout(r, intervaloMs));
    }
  }

  if (!info) {
    iniciarVigiaAtoAgrupadoPec(idProc, chave);
    return { ok: false, motivo: 'componente_indisponivel' };
  }

  instalarHooksAtoAgrupado(info, idProc, chave);
  const res = aplicarAtoAgrupadoNoComp(info, salvo);
  if (res.hidratado) {
    iniciarVigiaAtoAgrupadoPec(idProc, chave);
  }
  return res;
}
