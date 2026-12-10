// Disparo da Fase 2 (abertura do SISCONDJ / Alvará Eletrônico e SIF)
// Portado de Script/alvara/minuta.js com persistência cross-domain via GM_setValue.

import {
  ALVARA_GM_ESTADO_KEY,
  ALVARA_GM_PROCESSO_KEY,
  type EstadoAlvara,
  salvarEstadoAlvara,
} from './estado';

declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare const GM_openInTab:
  | ((url: string, options?: { active?: boolean; insert?: boolean }) => void)
  | undefined;

export interface ResultadoDisparoAlvara {
  iniciado: boolean;
  url?: string;
  motivo?: string;
}

const RE_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

export function validarEstadoAlvara(estado: EstadoAlvara | null | undefined): string | null {
  if (!estado) return 'estado ausente';
  if (!Array.isArray(estado.itens) || estado.itens.length === 0) {
    return 'nenhuma verba no estado';
  }
  return null;
}

export function extrairNumeroProcessoAlvara(estado: EstadoAlvara | null | undefined): string {
  if (estado?.processo?.numero) {
    return estado.processo.numero;
  }
  if (typeof document !== 'undefined') {
    const titulo = document.title?.match(RE_CNJ);
    if (titulo?.[0]) return titulo[0];

    const elProc = document.querySelector('.texto-numero-processo');
    const matchEl = elProc?.textContent?.match(RE_CNJ);
    if (matchEl?.[0]) return matchEl[0];

    const matchCorpo = document.body?.innerText?.match(RE_CNJ);
    if (matchCorpo?.[0]) return matchCorpo[0];
  }
  return '';
}

export function obterUrlSiscondj(numeroProcesso: string, argConsulta: string): string {
  let tribunal = '2';
  const trtMatch = String(numeroProcesso || '').match(/\.5\.(\d{2})\./);
  if (trtMatch?.[1]) {
    tribunal = String(Number.parseInt(trtMatch[1], 10));
  }

  const param = encodeURIComponent(argConsulta);

  if (tribunal === '2') {
    return `https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/movimentacao/conta/new?numeroDoProcesso=${param}`;
  }
  if (tribunal === '4') {
    return `https://siscondj.trt4.jus.br/portaltrtrs/pages/movimentacao/conta/new?numeroDoProcesso=${param}`;
  }
  return `https://siscondj.trt${tribunal}.jus.br/portaltrt${tribunal}/pages/movimentacao/conta/new?numeroDoProcesso=${param}`;
}

export function obterUrlSif(numeroProcesso: string, contaJudicial = ''): string {
  let tribunal = '2';
  const trtMatch = String(numeroProcesso || '').match(/\.5\.(\d{2})\./);
  if (trtMatch?.[1]) {
    tribunal = String(Number.parseInt(trtMatch[1], 10));
  }

  const hostAtual = typeof window !== 'undefined' ? window.location.hostname || '' : '';
  const origin = hostAtual.includes('pje.')
    ? window.location.origin
    : `https://pje.trt${tribunal}.jus.br`;
  const num20 = String(numeroProcesso || '').replace(/\D/g, '');
  const conta = String(contaJudicial || '').replace(/\D/g, '');

  if (num20.length === 20 && conta) {
    return `${origin}/sif/alvara/incluir/${num20}/104/${conta}`;
  }
  if (num20.length === 20) {
    return `${origin}/sif/consultar-contas/${num20}`;
  }
  return `${origin}/sif/`;
}

function abrirAbaAlvara(url: string): void {
  if (typeof GM_openInTab === 'function') {
    try {
      GM_openInTab(url, { active: true, insert: true });
      return;
    } catch {
      // Fallback window.open
    }
  }
  window.open(url, '_blank');
}

function persistirCrossDomain(estado: EstadoAlvara, numeroProcesso: string): void {
  if (numeroProcesso && estado.processo && !estado.processo.numero) {
    estado.processo.numero = numeroProcesso;
  }
  salvarEstadoAlvara(estado);
  try {
    if (typeof GM_setValue === 'function' && numeroProcesso && !estado.processo?.numero) {
      GM_setValue(ALVARA_GM_PROCESSO_KEY, numeroProcesso);
    }
  } catch (err) {
    console.warn('[RoboPJE][alvara] falha ao gravar GM_setValue:', err);
  }
}

export function iniciarFluxoSiscondj(estado: EstadoAlvara | null | undefined): ResultadoDisparoAlvara {
  const erro = validarEstadoAlvara(estado);
  if (erro || !estado) {
    return { iniciado: false, motivo: erro ?? 'estado ausente' };
  }

  const numeroProcesso = extrairNumeroProcessoAlvara(estado);
  const argConsulta = `avjtSiscondjConsultarAlvaras${numeroProcesso}`;

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(argConsulta).catch(() => undefined);
    }
  } catch {
    // Silencioso
  }

  persistirCrossDomain(estado, numeroProcesso);

  const url = obterUrlSiscondj(numeroProcesso, argConsulta);
  abrirAbaAlvara(url);

  console.info('[RoboPJE][alvara] SISCONDJ aberto via:', url);
  return { iniciado: true, url };
}

export async function iniciarFluxoSif(
  estado: EstadoAlvara | null | undefined,
): Promise<ResultadoDisparoAlvara> {
  const erro = validarEstadoAlvara(estado);
  if (erro || !estado) {
    return { iniciado: false, motivo: erro ?? 'estado ausente' };
  }

  const numeroProcesso = extrairNumeroProcessoAlvara(estado);
  persistirCrossDomain(estado, numeroProcesso);

  let contaAlvo = '';
  try {
    const num20 = numeroProcesso.replace(/\D/g, '');
    if (
      num20.length === 20 &&
      typeof window !== 'undefined' &&
      (window.location.hostname || '').includes('pje.')
    ) {
      const resp = await fetch(`${window.location.origin}/sif-financeiro-api/api/listas/contas/${num20}`, {
        credentials: 'include',
      });
      if (resp.ok) {
        const data = (await resp.json()) as
          | Array<Record<string, unknown>>
          | { resultado?: Array<Record<string, unknown>> };
        const lista = Array.isArray(data) ? data : Array.isArray(data?.resultado) ? data.resultado : [];
        const comSaldo =
          lista.find((c) => Number(c.vlSaldo ?? c.saldo ?? c.saldoAtualizado ?? 0) > 0) ?? lista[0];
        if (comSaldo) {
          contaAlvo = String(
            comSaldo.nrContaJudicial ??
              comSaldo.numeroContaJudicial ??
              comSaldo.contaJudicial ??
              comSaldo.conta ??
              '',
          ).replace(/\D/g, '');
        }
      }
    }
  } catch (err) {
    console.warn('[RoboPJE][alvara] consulta prévia SIF indisponível, abrindo tela de contas:', err);
  }

  const url = obterUrlSif(numeroProcesso, contaAlvo);
  abrirAbaAlvara(url);

  console.info('[RoboPJE][alvara] SIF aberto via:', url);
  return { iniciado: true, url };
}
