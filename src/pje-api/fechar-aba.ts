/**
 * Fecha a aba atual (aberta pelo próprio RoboPJE via window.open) depois que `detectarConfirmacao`
 * retornar true. Se o navegador impedir o fechamento, apenas desiste em silêncio.
 */
export function fecharAbaAposConfirmacao(opts: {
  detectarConfirmacao: () => boolean;
  timeoutMs?: number;
  intervaloMs?: number;
  atrasoFecharMs?: number;
  onFechando?: () => void;
}): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const timeoutMs = opts.timeoutMs ?? 180_000;
  const intervaloMs = opts.intervaloMs ?? 400;
  const inicio = Date.now();
  let encerrado = false;

  const timer = setInterval(() => {
    if (encerrado) return;
    if (Date.now() - inicio > timeoutMs) {
      encerrado = true;
      clearInterval(timer);
      return;
    }
    let ok = false;
    try {
      ok = opts.detectarConfirmacao();
    } catch {
      ok = false;
    }
    if (!ok) return;
    encerrado = true;
    clearInterval(timer);
    opts.onFechando?.();
    setTimeout(() => {
      try {
        window.close();
      } catch {
        // navegador não permitiu fechar
      }
    }, opts.atrasoFecharMs ?? 1200);
  }, intervaloMs);

  return () => {
    encerrado = true;
    clearInterval(timer);
  };
}

/** Snackbar de sucesso de assinatura/juntada do PJe (texto normalizado). */
export function domTemSnackbarSucessoAssinatura(doc: Document = document): boolean {
  const nos = Array.from(
    doc.querySelectorAll(
      'snack-bar-container, simple-snack-bar, mat-snack-bar-container, .mat-mdc-snack-bar-container, [role="status"]',
    ),
  );
  return nos.some((n) => {
    const t = (n.textContent ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    return (
      (t.includes('assinad') || t.includes('juntad') || t.includes('sucesso')) &&
      !t.includes('erro') &&
      !t.includes('falha')
    );
  });
}
