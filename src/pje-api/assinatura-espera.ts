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
    clearInterval(intervalo);
    clearTimeout(timerMax);
    observer?.disconnect();
  }

  function tentar(): void {
    if (encerrado || timerClique !== null || fluxo.pronto?.(doc) === false) return;
    const btn = fluxo.localizar(doc);
    if (!btn) return;
    timerClique = setTimeout(() => {
      // O Angular pode substituir o botão durante o atraso.
      const atual = fluxo.localizar(doc) ?? btn;
      limpar();
      atual.click();
      opts.onDisparado?.(atual);
      fecharAbaAposConfirmacao({ detectarConfirmacao: () => fluxo.confirmar(doc) });
    }, opts.atrasoCliqueMs ?? fluxo.atrasoCliqueMs);
  }

  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(tentar);
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
  }
  const intervalo = setInterval(tentar, 250);
  const timerMax = setTimeout(() => {
    limpar();
    opts.onTimeout?.();
  }, opts.timeoutMs ?? fluxo.timeoutMs);
  tentar();
  return limpar;
}
