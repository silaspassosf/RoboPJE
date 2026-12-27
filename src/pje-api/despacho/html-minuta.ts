import { interpretarSim, normalizarCompacto } from '@/pje-api/processo';
import type { DecisaoConferenciaInput } from './tipos';

export function resolverAberturaConferencia(input: DecisaoConferenciaInput): boolean {
  const temValorExplicito =
    input.abrirConferencia !== undefined && String(input.abrirConferencia).trim() !== '';

  return temValorExplicito ? interpretarSim(input.abrirConferencia) : true;
}


export function familiaEsperadaConclusao(conclusaoTipo?: string): 503 | 504 | 505 | null {
  const alvo = normalizarCompacto(conclusaoTipo || 'despacho');
  if (!alvo || alvo.includes('despacho') || alvo.includes('petic')) return 503;
  if (alvo.includes('sentenc')) return 505;
  if (
    /decis|sobrest|suspens|bacen|idpj|homolog|admiss|extin|embarg|impugn|agrav|liminar|tutela/.test(
      alvo,
    )
  ) {
    return 504;
  }
  return null;
}

function textoPlanoHtml(fragmento: string): string {
  return String(fragmento || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Separa (cabecalhoAteVistos, corpoPosConclusao) sem depender de DOM.
 */
export function separarCabecalhoECorpoMinuta(html: string): { cabecalho: string; corpo: string } {
  if (!html) return { cabecalho: '', corpo: '' };
  const reVistos = /^\s*vistos\b/i;
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blocoRegex.exec(html)) !== null) {
    const tag = match[1]!;
    const conteudoInterno = match[2] ?? '';
    const textoPlano = textoPlanoHtml(conteudoInterno);
    if (!textoPlano) continue;

    if (reVistos.test(textoPlano)) {
      const fimMatch = match.index + match[0].length;
      const restoHtml = html.slice(fimMatch).trim();
      if (/<br\s*\/?>/i.test(conteudoInterno)) {
        const partes = conteudoInterno.split(/<br\s*\/?>/i);
        const idxBr = partes.findIndex((p) => reVistos.test(textoPlanoHtml(p)));
        if (idxBr >= 0 && idxBr < partes.length - 1) {
          const antesDentro = partes.slice(0, idxBr + 1).join('<br>').trim();
          const restoDentro = partes.slice(idxBr + 1).join('<br>').trim();
          if (restoDentro) {
            const cab = `${html.slice(0, match.index)}<${tag}>${antesDentro}</${tag}>`.trim();
            const corpo = `<${tag}>${restoDentro}</${tag}>${restoHtml ? restoHtml : ''}`.trim();
            return { cabecalho: cab, corpo };
          }
        }
      }
      return { cabecalho: html.slice(0, fimMatch).trim(), corpo: restoHtml };
    }
  }
  return { cabecalho: '', corpo: html.trim() };
}

/**
 * Remove o cabeçalho "Vistos..." do HTML sem depender de DOM (`document`/`DOMParser`).
 */
export function cortarAposVistos(html: string): string {
  if (!html) return '';
  const { cabecalho, corpo } = separarCabecalhoECorpoMinuta(html);
  if (cabecalho && corpo) return corpo;

  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let corteIdx = 0;
  let vistosBlocos = 0;
  while ((match = blocoRegex.exec(html)) !== null && vistosBlocos < 3) {
    vistosBlocos++;
    const t = normalizarCompacto(textoPlanoHtml(match[2] ?? ''));
    if (!t) continue;
    if (t === 'conclusao' || t.includes('faco os presentes autos conclusos') || t.includes('autos conclusos')) {
      corteIdx = match.index + match[0].length;
    } else {
      break;
    }
  }
  if (corteIdx > 0) {
    const resto = html.slice(corteIdx).trim();
    if (resto) return resto;
  }
  return html.trim();
}

function prefixarPrimeiroBlocoHtml(html: string, prefixo: string): string {
  if (!html || !prefixo) return html || '';
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blocoRegex.exec(html)) !== null) {
    const completo = match[0]!;
    const interno = match[2] ?? '';
    const texto = textoPlanoHtml(interno);
    if (!texto) continue;
    if (/^\s*\d+\.\s+/.test(texto)) return html;

    const mInline = /^(\s*(?:<(?:strong|b|span|em|i|u|font)\b[^>]*>\s*)*)/i.exec(interno);
    const posIn = mInline ? mInline[0].length : 0;
    const novoInterno = `${interno.slice(0, posIn)}${prefixo}${interno.slice(posIn)}`;
    const idxInterno = completo.indexOf(interno);
    const novoBloco =
      idxInterno >= 0
        ? `${completo.slice(0, idxInterno)}${novoInterno}${completo.slice(idxInterno + interno.length)}`
        : completo;
    return `${html.slice(0, match.index)}${novoBloco}${html.slice(match.index + completo.length)}`;
  }
  return `<p>${prefixo}${html}</p>`;
}

function proximoNumeroAto(corpoExistente: string): { proximo: number; jaNumerado: boolean } {
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let maxNum = 0;
  while ((match = blocoRegex.exec(corpoExistente || '')) !== null) {
    const texto = textoPlanoHtml(match[2] ?? '');
    const mNum = /^\s*(\d+)\.\s+/.exec(texto);
    if (mNum) {
      const n = Number(mNum[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  if (maxNum >= 1) return { proximo: maxNum + 1, jaNumerado: true };
  return { proximo: 2, jaNumerado: false };
}

export function injetarHtmlAposVistos(html: string, blocoHtml: string): string {
  if (!blocoHtml || !textoPlanoHtml(blocoHtml)) return html || '';
  if (!textoPlanoHtml(html)) return blocoHtml;
  const { cabecalho, corpo } = separarCabecalhoECorpoMinuta(html);
  return [cabecalho, blocoHtml.trim(), corpo].filter(Boolean).join('\n');
}

export function substituirCorpoHtmlAposVistos(html: string, novoCorpoHtml: string): string {
  if (!novoCorpoHtml || !textoPlanoHtml(novoCorpoHtml)) return html || '';
  if (!textoPlanoHtml(html)) return novoCorpoHtml.trim();
  const { cabecalho } = separarCabecalhoECorpoMinuta(html);
  return [cabecalho, novoCorpoHtml.trim()].filter(Boolean).join('\n');
}

/**
 * Mescla um 2o+ ato no corpo pos-conclusao da minuta existente, removendo o trecho
 * de conclusao do novo ato e numerando os atos sequencialmente (1., 2., 3. ...).
 */
export function mesclarHtmlAtosMinuta(htmlExistente: string, htmlNovo: string): string {
  if (!textoPlanoHtml(htmlExistente)) return htmlNovo || '';
  if (!textoPlanoHtml(htmlNovo)) return htmlExistente || '';

  const { cabecalho, corpo: corpoExistenteBruto } = separarCabecalhoECorpoMinuta(htmlExistente);
  if (!textoPlanoHtml(corpoExistenteBruto)) {
    const { cabecalho: cabNovo } = separarCabecalhoECorpoMinuta(htmlNovo);
    if (cabecalho && !cabNovo) {
      const corpoNovoSemCab = cortarAposVistos(htmlNovo);
      return [cabecalho, corpoNovoSemCab || htmlNovo].filter(Boolean).join('\n');
    }
    return htmlNovo || '';
  }

  const corpoNovoBruto = cortarAposVistos(htmlNovo);
  if (!textoPlanoHtml(corpoNovoBruto)) return htmlExistente || '';

  const { proximo, jaNumerado } = proximoNumeroAto(corpoExistenteBruto);
  const corpoExistente = jaNumerado
    ? corpoExistenteBruto
    : prefixarPrimeiroBlocoHtml(corpoExistenteBruto, '1. ');
  const corpoNovo = prefixarPrimeiroBlocoHtml(corpoNovoBruto, `${proximo}. `);

  return [cabecalho, corpoExistente, corpoNovo].filter(Boolean).join('\n');
}

/**
 * Conduz o processo até a tarefa de elaboração correta (`500 -> 502 -> 503/504/505`),
 * usando o motor robusto `transitarParaDestino` (com auto-cancelamento de expedientes e
 * auto-encerramento de sobrestamento 333), `application/x-www-form-urlencoded` em
 * `POST /tarefas/502/conclusao` e lock da tarefa final.
 */
