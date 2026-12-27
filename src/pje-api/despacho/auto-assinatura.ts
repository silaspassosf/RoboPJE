import {
  aguardarAssinatura,
  criarSinalizadorAutoAssinatura,
  ehBotaoNavegacaoOuTarefa,
  type OpcoesAutoAssinatura,
} from '../assinatura-espera';
import { domTemSnackbarSucessoAssinatura } from '@/pje-api/fechar-aba';
import { normalizarCompacto } from '@/pje-api/processo';

export const CHAVE_AUTO_ASSINAR_ATO_JUDICIAL = 'robopje_auto_assinar_ato_judicial_v1';

export const sinalAutoAssinarAtoJudicial = criarSinalizadorAutoAssinatura<{ idTarefa?: number }>(
  CHAVE_AUTO_ASSINAR_ATO_JUDICIAL,
);

export function consumirAutoAssinaturaAtoJudicial(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  return sinalAutoAssinarAtoJudicial.consumir(idProcesso, search);
}

export function localizarBotaoAssinarAtoJudicial(doc: Document = document): HTMLButtonElement | null {
  const seletoresDiretos = [
    'pje-assinador button:not([disabled])',
    'button[aria-label*="Assinar ato"]:not([disabled])',
    'button[mattooltip*="Assinar ato"]:not([disabled])',
    'button[aria-label*="Assinar documento"]:not([disabled])',
    'button[mat-fab][aria-label*="Assinar"]:not([disabled])',
  ];
  for (const sel of seletoresDiretos) {
    const candidatos = Array.from(doc.querySelectorAll<HTMLButtonElement>(sel));
    for (const btn of candidatos) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      if (ehBotaoNavegacaoOuTarefa(btn)) continue;
      return btn;
    }
  }
  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    if (ehBotaoNavegacaoOuTarefa(b)) continue;
    const txt = normalizarCompacto(
      `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('mattooltip') ?? ''}`,
    );
    if (!txt) continue;
    if (
      txt.includes('assinar ato') ||
      txt.includes('assinar documento') ||
      txt.includes('assinar despacho') ||
      txt.includes('assinar decisao') ||
      txt.includes('assinar sentenca') ||
      txt === 'assinar'
    ) {
      return b;
    }
  }
  return null;
}

export function iniciarAutoAssinaturaAtoJudicialNaPagina(opts: OpcoesAutoAssinatura): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaAtoJudicial(opts.idProcesso, opts.search)) {
    return () => {};
  }

  return aguardarAssinatura(doc, opts, {
    atrasoCliqueMs: 400,
    timeoutMs: 20_000,
    localizar: localizarBotaoAssinarAtoJudicial,
    confirmar: (doc) =>
      domTemSnackbarSucessoAssinatura(doc) || !/\/assinar/i.test(location.pathname),
  });
}

