/**
 * Utilitários leves e seguros para manipulação pontual de DOM (quarentena/infraestrutura).
 * Evita duplicação de injeção de `<style>` e tempestades de CPU em `MutationObserver`.
 */

export interface OpcoesObserverDebounced {
  /** Atraso mínimo em ms para agrupar rajadas de mutações Angular/Material. Padrão: 80ms. */
  debounceMs?: number;
  /** Configuração passada ao `MutationObserver.observe`. Padrão: `{ childList: true, subtree: true }`. */
  observerInit?: MutationObserverInit;
  /** Se true, dispara `callback` uma vez logo após registrar o observer. Padrão: false. */
  executarInicial?: boolean;
}

/**
 * Injeta (ou atualiza) uma folha `<style>` única por `id` no `Document` ou `ShadowRoot`.
 * Idempotente: múltiplas chamadas com o mesmo `id` reutilizam o elemento existente.
 */
export function injetarEstiloUnico(
  id: string,
  css: string,
  root: Document | ShadowRoot = document,
): HTMLStyleElement {
  const existente = root.getElementById(id) as HTMLStyleElement | null;
  if (existente) {
    if (existente.textContent !== css) {
      existente.textContent = css;
    }
    return existente;
  }

  const doc = 'createElement' in root ? root : root.ownerDocument ?? document;
  const style = doc.createElement('style');
  style.id = id;
  style.textContent = css;

  if ('head' in root) {
    (root.head ?? root.documentElement).appendChild(style);
  } else {
    root.appendChild(style);
  }
  return style;
}

/**
 * Cria um `MutationObserver` com debounce embutido e retorna uma função `desconectar()`
 * que limpa tanto o observer quanto o timer pendente (sem vazamento de memória).
 */
export function observarMutacoesDebounced(
  alvo: Node,
  callback: () => void,
  opcoes: OpcoesObserverDebounced = {},
): () => void {
  const debounceMs = Math.max(0, opcoes.debounceMs ?? 80);
  const observerInit: MutationObserverInit = opcoes.observerInit ?? {
    childList: true,
    subtree: true,
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  let desconectado = false;

  const agendar = (): void => {
    if (desconectado) return;
    if (debounceMs === 0) {
      callback();
      return;
    }
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!desconectado) callback();
    }, debounceMs);
  };

  const observer = new MutationObserver(agendar);
  observer.observe(alvo, observerInit);

  if (opcoes.executarInicial) {
    callback();
  }

  return () => {
    desconectado = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    observer.disconnect();
  };
}
