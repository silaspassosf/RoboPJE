import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';

/**
 * QUARENTENA DOM — Adaptador fino para sincronizar a UI Angular do PJe-KZ após gravações via REST.
 * Mantido estritamente fora de `src/pje-api/` para garantir 100% de testabilidade sem DOM no motor API.
 */
export type EscopoRefreshDom =
  | 'gigsAtividades'
  | 'gigsComentarios'
  | 'timeline'
  | 'cabecalho'
  | 'tarefa';

type NgElement = Element & { __ngContext__?: unknown[] };

function acharCompAngular<T extends string>(
  seletor: string,
  nomeMetodo: T,
): Record<T, () => void> | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(seletor) as NgElement | null;
  const ctx = el?.__ngContext__;
  if (!Array.isArray(ctx)) return null;
  for (const item of ctx) {
    if (
      item &&
      typeof item === 'object' &&
      nomeMetodo in item &&
      typeof (item as Record<string, unknown>)[nomeMetodo] === 'function'
    ) {
      return item as Record<T, () => void>;
    }
  }
  return null;
}

function acionarRefreshGigsAtividades(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const comp = acharCompAngular('pje-gigs-lista-atividades', 'carregarAtividades');
    if (comp) {
      comp.carregarAtividades();
      return true;
    }
    const btn = document.querySelector<HTMLButtonElement>(
      'pje-gigs-lista-atividades button[aria-label*="Atualizar" i], pje-gigs-lista-atividades button[mattooltip*="Atualizar" i]',
    );
    if (btn) {
      btn.click();
      return true;
    }
  } catch {
    // Falha silenciosa de refresh DOM
  }
  return false;
}

function acionarRefreshGigsComentarios(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const comp = acharCompAngular('pje-gigs-comentarios-lista', 'carregarComentarios');
    if (comp) {
      comp.carregarComentarios();
      return true;
    }
    const btn = document.querySelector<HTMLButtonElement>(
      'pje-gigs-comentarios-lista button[aria-label*="Atualizar" i], pje-gigs-comentarios-lista button[mattooltip*="Atualizar" i]',
    );
    if (btn) {
      btn.click();
      return true;
    }
  } catch {
    // Falha silenciosa de refresh DOM
  }
  return false;
}

function acionarRefreshTimeline(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const btnTl =
      document.querySelector<HTMLButtonElement>('button[aria-label*="Recarregar linha do tempo" i]') ||
      document.querySelector<HTMLButtonElement>('button[mattooltip*="Recarregar linha do tempo" i]') ||
      document.querySelector<HTMLButtonElement>('button[title*="Recarregar linha do tempo" i]');
    if (btnTl) {
      btnTl.click();
      return true;
    }
  } catch {
    // Falha silenciosa de refresh DOM
  }
  return false;
}

function acionarRefreshCabecalho(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const comp = acharCompAngular('pje-timeline', 'atualizarDados');
    if (comp) {
      comp.atualizarDados();
      return true;
    }
  } catch {
    // Falha silenciosa de refresh DOM
  }
  return false;
}

/**
 * Refresh parcial assíncrono completo do DOM Angular do PJe-KZ (sem F5),
 * portado integralmente de `88c540e:Script/pjeactions/api_engine.js:2563-2634`.
 */
export async function atualizarDomParcial(
  escopos: EscopoRefreshDom | readonly EscopoRefreshDom[],
  idProcesso?: number | string | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string[]> {
  const set = new Set<EscopoRefreshDom>(Array.isArray(escopos) ? escopos : [escopos]);
  const feitos: string[] = [];

  if (set.has('gigsAtividades') && acionarRefreshGigsAtividades()) {
    feitos.push('gigsAtividades');
  }

  if (set.has('gigsComentarios') && acionarRefreshGigsComentarios()) {
    feitos.push('gigsComentarios');
  }

  if (set.has('timeline') && acionarRefreshTimeline()) {
    feitos.push('timeline');
  }

  if (set.has('tarefa') || set.has('cabecalho')) {
    if (acionarRefreshCabecalho()) {
      feitos.push('cabecalho');
    }
    const pid = idProcesso !== undefined && idProcesso !== null ? Number(idProcesso) : NaN;
    if (Number.isFinite(pid) && pid > 0 && typeof document !== 'undefined') {
      try {
        const t = await obterTarefaMaisRecente(pid, client);
        if (t && t.nomeTarefa) {
          const btnTarefa = document.querySelector<HTMLElement>(
            'button[mattooltip="Abre a tarefa do processo"], button[aria-label^="Abre a tarefa" i]',
          );
          if (btnTarefa) {
            const span = btnTarefa.querySelector('.mat-button-wrapper') ?? btnTarefa;
            if ((span.textContent ?? '').trim() !== t.nomeTarefa) {
              span.textContent = t.nomeTarefa;
            }
            btnTarefa.setAttribute('aria-label', `Abre a tarefa ${t.nomeTarefa} do processo `);
            feitos.push(`tarefa:${t.nomeTarefa}`);
          }
        }
      } catch {
        // Ignora erro de atualização otimista do botão de tarefa
      }
    }
  }

  return feitos;
}

/**
 * Wrapper síncrono retrocompatível para sincronização parcial imediata do DOM.
 * Quando `idProcesso` é informado e `tarefa` está nos escopos, dispara também a atualização assíncrona do botão de tarefa.
 */
export function atualizarTelaParcial(
  escopos: EscopoRefreshDom[],
  idProcesso?: number | string | null,
  client: PjeApiClient = pjeClientPadrao,
): { acionados: EscopoRefreshDom[] } {
  const set = new Set<EscopoRefreshDom>(escopos);
  const acionados: EscopoRefreshDom[] = [];

  if (set.has('gigsAtividades') && acionarRefreshGigsAtividades()) {
    acionados.push('gigsAtividades');
  }

  if (set.has('gigsComentarios') && acionarRefreshGigsComentarios()) {
    acionados.push('gigsComentarios');
  }

  if (set.has('timeline') && acionarRefreshTimeline()) {
    acionados.push('timeline');
  }

  if (set.has('cabecalho') || set.has('tarefa')) {
    if (acionarRefreshCabecalho()) {
      acionados.push('cabecalho');
    }
    const pid = idProcesso !== undefined && idProcesso !== null ? Number(idProcesso) : NaN;
    if (Number.isFinite(pid) && pid > 0) {
      void atualizarDomParcial(['tarefa'], pid, client).catch(() => undefined);
      acionados.push('tarefa');
    }
  }

  return { acionados };
}

/**
 * Arma um listener único (`focus` + `visibilitychange`) para atualizar parcialmente o DOM
 * quando o usuário retornar da aba de conferência/assinatura.
 * Retorna uma função de cancelamento do listener.
 */
export function armarRefreshAoVoltarFoco(
  escopos: readonly EscopoRefreshDom[],
  idProcesso?: number | string | null,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { atrasoArmarMs?: number; atrasoExecucaoMs?: number } = {},
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }

  const escoposRetorno: EscopoRefreshDom[] = escopos.length > 0 ? [...escopos] : ['timeline'];
  if (!escoposRetorno.includes('timeline')) {
    escoposRetorno.push('timeline');
  }

  const atrasoArmarMs = opcoes.atrasoArmarMs ?? 600;
  const atrasoExecucaoMs = opcoes.atrasoExecucaoMs ?? 350;
  let jaAtualizou = false;
  let cancelado = false;

  const limpar = (): void => {
    window.removeEventListener('focus', onVoltarAba);
    document.removeEventListener('visibilitychange', onVoltarAba);
  };

  const onVoltarAba = (): void => {
    if (jaAtualizou || cancelado) return;
    if (document.visibilityState && document.visibilityState !== 'visible') return;
    jaAtualizou = true;
    limpar();
    setTimeout(() => {
      if (!cancelado) {
        void atualizarDomParcial(escoposRetorno, idProcesso, client).catch(() => undefined);
      }
    }, atrasoExecucaoMs);
  };

  const timerArmar = setTimeout(() => {
    if (cancelado) return;
    window.addEventListener('focus', onVoltarAba);
    document.addEventListener('visibilitychange', onVoltarAba);
  }, atrasoArmarMs);

  return () => {
    cancelado = true;
    clearTimeout(timerArmar);
    limpar();
  };
}
