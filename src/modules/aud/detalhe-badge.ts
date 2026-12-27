// Marcador do dia da semana da audiência no cabeçalho de /detalhe.
// Portado de 88c540e:Script/modules/Aud/Aud.detalhe.js.

import { obterDiaSemanaAudiencia } from '@/pje-api/audiencias';

export const MARCA_DIA_AUD_ATTR = 'data-robopje-dia-aud';
const SELECTOR_DD = 'dd.campo-informacao-icone';

export interface ControleMarcadorDiaAud {
  atualizar: () => boolean;
  desconectar: () => void;
}

export function ehRotaDetalheAud(href: string = typeof window !== 'undefined' ? window.location.href : ''): boolean {
  return String(href || '').includes('/detalhe');
}

export function encontrarDdAudienciaCabecalho(doc: Document = document): HTMLElement | null {
  const dds = doc.querySelectorAll<HTMLElement>(SELECTOR_DD);
  for (const dd of Array.from(dds)) {
    const texto = dd.textContent || '';
    if (/Dia\s+\d{1,2}\/\d{1,2}\/\d{4}/i.test(texto) || /\d{1,2}\/\d{1,2}\/\d{4}.*(?:una|instru|julgamento|inicial|concilia|audi)/i.test(texto)) {
      return dd;
    }
  }
  return null;
}

function removerMarcadoresAntigos(doc: Document): void {
  doc.querySelectorAll(`[${MARCA_DIA_AUD_ATTR}]`).forEach((el) => {
    try {
      el.remove();
    } catch {
      // Silencioso
    }
  });
}

function inserirMarcadorDia(doc: Document, dd: HTMLElement, nomeDia: string): HTMLElement {
  const marca = doc.createElement('dd');
  marca.setAttribute(MARCA_DIA_AUD_ATTR, '1');
  marca.className = 'campo-informacao-icone';
  marca.style.cssText = 'color:#1e40af;font-weight:bold;';
  marca.textContent = `📅 ${nomeDia}`;

  if (dd.parentNode) {
    if (dd.nextSibling) {
      dd.parentNode.insertBefore(marca, dd.nextSibling);
    } else {
      dd.parentNode.appendChild(marca);
    }
  }
  return marca;
}

export function atualizarMarcadorDiaAudienciaDetalhe(doc: Document = document): boolean {
  const dd = encontrarDdAudienciaCabecalho(doc);
  if (!dd) {
    removerMarcadoresAntigos(doc);
    return false;
  }

  const texto = (dd.textContent || '').replace(/\s+/g, ' ').trim();
  const info = obterDiaSemanaAudiencia(texto);
  if (!info) {
    removerMarcadoresAntigos(doc);
    return false;
  }

  const textoEsperado = `📅 ${info.nome}`;
  const atual = doc.querySelector<HTMLElement>(`[${MARCA_DIA_AUD_ATTR}]`);
  if (atual && (atual.textContent || '').trim() === textoEsperado && atual.previousSibling === dd) {
    return true;
  }

  removerMarcadoresAntigos(doc);
  inserirMarcadorDia(doc, dd, info.nome);
  return true;
}

let controleGlobal: ControleMarcadorDiaAud | null = null;

/**
 * Observa o cabeçalho de `/detalhe` (`dd.campo-informacao-icone`) via `MutationObserver`,
 * extrai a data da próxima audiência com `obterDiaSemanaAudiencia()` e injeta
 * `<dd data-robopje-dia-aud="1">📅 <Dia></dd>`.
 */
export function instalarMarcadorDiaAudienciaDetalhe(opts: {
  doc?: Document;
  forcarRota?: boolean;
} = {}): ControleMarcadorDiaAud {
  const doc = opts.doc ?? document;

  if (!opts.doc && controleGlobal) {
    controleGlobal.atualizar();
    return controleGlobal;
  }

  let observador: MutationObserver | null = null;
  let timerTentativas: number | null = null;
  let timerMutacao: number | null = null;
  let mutandoInterno = false;

  const atualizar = (): boolean => {
    if (!opts.forcarRota && typeof window !== 'undefined' && !ehRotaDetalheAud(window.location.href)) {
      return false;
    }
    mutandoInterno = true;
    try {
      return atualizarMarcadorDiaAudienciaDetalhe(doc);
    } finally {
      observador?.takeRecords?.();
      mutandoInterno = false;
    }
  };

  const pararTentativas = () => {
    if (timerTentativas !== null) {
      clearInterval(timerTentativas);
      timerTentativas = null;
    }
  };

  if (opts.forcarRota || ehRotaDetalheAud()) {
    const okInicial = atualizar();

    if (!okInicial) {
      let tentativas = 0;
      timerTentativas = window.setInterval(() => {
        tentativas++;
        const ok = atualizar();
        if (ok || tentativas >= 4) {
          pararTentativas();
        }
      }, 500);
    }

    if (typeof MutationObserver !== 'undefined') {
      const alvoObs =
        doc.querySelector('pje-cabecalho-processo') ??
        doc.querySelector('pje-detalhe-processo') ??
        doc.body;
      if (alvoObs) {
        observador = new MutationObserver(() => {
          if (mutandoInterno || timerMutacao !== null || (!opts.forcarRota && !ehRotaDetalheAud())) return;
          // Janela fixa: mutações contínuas não adiam a atualização indefinidamente.
          timerMutacao = window.setTimeout(() => {
            timerMutacao = null;
            atualizar();
          }, 50);
        });
        try {
          observador.observe(alvoObs, { childList: true, subtree: true });
        } catch {
          // Silencioso
        }
      }
    }
  }

  const controle: ControleMarcadorDiaAud = {
    atualizar,
    desconectar: () => {
      pararTentativas();
      if (timerMutacao !== null) window.clearTimeout(timerMutacao);
      timerMutacao = null;
      observador?.disconnect();
      observador = null;
      if (!opts.doc && controleGlobal === controle) {
        controleGlobal = null;
      }
    },
  };

  if (!opts.doc) {
    controleGlobal = controle;
  }
  return controle;
}
