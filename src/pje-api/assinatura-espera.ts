import { normalizarCompacto } from '@/pje-api/processo';
import { fecharAbaAposConfirmacao } from './fechar-aba';

export interface OpcoesAutoAssinatura {
  idProcesso: number;
  doc?: Document;
  search?: string;
  timeoutMs?: number;
  atrasoCliqueMs?: number;
  onDisparado?: (btn: HTMLButtonElement) => void;
  onTimeout?: () => void;
}

interface FluxoAssinatura {
  atrasoCliqueMs: number;
  timeoutMs: number;
  pronto?: (doc: Document) => boolean;
  localizar: (doc: Document) => HTMLButtonElement | null;
  confirmar: (doc: Document) => boolean;
}

const TTL_AUTO_ASSINAR_PADRAO_MS = 120_000;

export interface SinalizadorAutoAssinatura<TExtra extends object = Record<string, never>> {
  marcar: (idProcesso: number, extra?: TExtra) => void;
  consumir: (idProcesso: number, search?: string) => boolean;
}

export function criarSinalizadorAutoAssinatura<TExtra extends object = Record<string, never>>(
  chave: string,
  ttlMs: number = TTL_AUTO_ASSINAR_PADRAO_MS,
): SinalizadorAutoAssinatura<TExtra> {
  type PayloadSinal = { idProcesso: number; ts: number } & Partial<TExtra>;

  const lerDe = (bruto: unknown, pid: number): PayloadSinal | null => {
    if (!bruto || !Number.isFinite(pid) || pid <= 0) return null;
    try {
      const obj = (typeof bruto === 'string' ? JSON.parse(bruto) : bruto) as Partial<PayloadSinal>;
      const ts = Number(obj?.ts);
      if (
        obj &&
        typeof obj === 'object' &&
        Number(obj.idProcesso) === pid &&
        Number.isFinite(ts) &&
        ts > 0 &&
        Date.now() - ts <= ttlMs
      ) {
        return { ...obj, idProcesso: pid, ts } as PayloadSinal;
      }
    } catch {
      // ignora
    }
    return null;
  };

  return {
    marcar(idProcesso: number, extra?: TExtra): void {
      const pid = Number(idProcesso);
      if (!Number.isFinite(pid) || pid <= 0) return;
      const payload = extra
        ? { idProcesso: pid, ...extra, ts: Date.now() }
        : { idProcesso: pid, ts: Date.now() };
      const json = JSON.stringify(payload);
      try {
        const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
        if (typeof g.GM_setValue === 'function') g.GM_setValue(chave, json);
      } catch {
        // ignora
      }
      try {
        globalThis.localStorage?.setItem(chave, json);
      } catch {
        // ignora
      }
    },

    consumir(
      idProcesso: number,
      search: string = typeof location !== 'undefined' ? location.search : '',
    ): boolean {
      const pid = Number(idProcesso);
      const temQuery = /[?&]robopje_assinar=1\b/i.test(search || '');
      let sinalValido = false;

      try {
        const g = globalThis as unknown as {
          GM_getValue?: (k: string, fb?: unknown) => unknown;
          GM_setValue?: (k: string, v: string) => void;
        };
        if (typeof g.GM_getValue === 'function' && lerDe(g.GM_getValue(chave, null), pid)) {
          sinalValido = true;
          g.GM_setValue?.(chave, '');
        }
      } catch {
        // ignora
      }

      try {
        if (lerDe(globalThis.localStorage?.getItem(chave), pid)) {
          sinalValido = true;
        }
        if (sinalValido || temQuery) {
          globalThis.localStorage?.removeItem(chave);
        }
      } catch {
        // ignora
      }

      return temQuery || sinalValido;
    },
  };
}

export function ehBotaoNavegacaoOuTarefa(btn: HTMLButtonElement): boolean {
  if (btn.classList.contains('botao-detalhe')) return true;
  if ((btn.getAttribute('accesskey') ?? '').toLowerCase() === 't') return true;
  if (btn.closest('pje-cabecalho-processo, header, nav')) return true;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  return (
    txt.includes('abre a tarefa') ||
    txt.includes('abrir tarefa') ||
    txt.includes('cancelar') ||
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('limpar') ||
    txt.includes('voltar') ||
    txt.includes('fechar')
  );
}

/** Chamado apenas após consumir o sinal da tela. O cancelamento cobre a espera,
 * não a confirmação de uma assinatura já disparada. */
export function aguardarAssinatura(
  doc: Document,
  opts: OpcoesAutoAssinatura,
  fluxo: FluxoAssinatura,
): () => void {
  let encerrado = false;
  let timerClique: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;

  function limpar(): void {
    if (encerrado) return;
    encerrado = true;
    if (timerClique !== null) clearTimeout(timerClique);
    timerClique = null;
    clearInterval(intervalo);
    clearTimeout(timerMax);
    observer?.disconnect();
  }

  function tentar(): void {
    if (encerrado || timerClique !== null || fluxo.pronto?.(doc) === false) return;
    const btn = fluxo.localizar(doc);
    if (!btn) return;
    timerClique = setTimeout(() => {
      // O Angular pode substituir ou desabilitar o botão durante o atraso.
      const localizado = fluxo.localizar(doc);
      const atual =
        localizado ??
        (btn.isConnected && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true'
          ? btn
          : null);
      if (!atual) {
        timerClique = null;
        return;
      }
      limpar();
      atual.click();
      opts.onDisparado?.(atual);
      fecharAbaAposConfirmacao({ detectarConfirmacao: () => fluxo.confirmar(doc) });
    }, opts.atrasoCliqueMs ?? fluxo.atrasoCliqueMs);
  }

  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(tentar);
    observer.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'class'],
    });
  }
  const intervalo = setInterval(tentar, 250);
  const timerMax = setTimeout(() => {
    limpar();
    opts.onTimeout?.();
  }, opts.timeoutMs ?? fluxo.timeoutMs);
  tentar();
  return limpar;
}
