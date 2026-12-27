import type { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { normalizarCompacto } from '@/core/utils/formatacao';

export interface ReferenciaAcaoFlexivel {
  /** Tipo operacional da ação (ex.: 'despacho', 'autogigs', 'anexar', 'comunicacao', 'movimento', 'ferramentas'). Independente da aba/categoria da UI! */
  tipoAcao?: string;
  /** Nome do botão no catálogo. */
  nome?: string;
  /** Código ou trecho do modelo do PJe (ex.: 'xp112', 'aos esclarecimentos'). Sobrevive a renomear botão e mover de aba! */
  modelo?: string;
  /** ID direto do botão (ex.: 'despacho_escl_perito', 'autogigs_lib0', 'pet-xp112'). */
  id?: string;
}

/**
 * Normaliza o tipo operacional de uma ação independentemente da aba/categoria da UI
 * (ex.: botões da aba `peticao` e da aba `despacho` possuem ambos tipo operacional `despacho`).
 */
export function normalizarTipoAcaoSemantico(tipoRaw?: string | null): string {
  const n = normalizarCompacto(tipoRaw ?? '');
  if (!n) return '';
  if (n === 'peticao' || n === 'despacho' || n === 'decisao' || n === 'sentenca') return 'despacho';
  if (n === 'gigs' || n === 'autogigs' || n === 'aaautogigs') return 'autogigs';
  if (n === 'pec' || n === 'comunicacao' || n === 'aacomunicacao') return 'comunicacao';
  if (n === 'anexar' || n === 'aanexar' || n === 'aaanexar') return 'anexar';
  if (n === 'movimento' || n === 'mov' || n === 'aamovimento') return 'movimento';
  if (n === 'variado' || n === 'variados' || n === 'ferramentas' || n === 'ferramenta') {
    return 'ferramentas';
  }
  return n;
}

/**
 * Resolve uma ação no catálogo do usuário **sem depender da aba/categoria da UI**:
 * busca em TODOS os grupos usando a cadeia resiliente:
 *   1) `id` exato do botão
 *   2) `tipoAcao` + `modelo` (permite mover de aba, renomear botão e desambiguar nomes iguais)
 *   3) `modelo` em qualquer aba
 *   4) `tipoAcao` + `nome` em qualquer aba
 *   5) `nome` em qualquer aba (fallback legado)
 */
export function resolverAcaoCatalogoFlexivel(
  grupos: readonly GrupoAcoes[],
  ref: ReferenciaAcaoFlexivel,
): AcaoBotaoItem | null {
  const todas: AcaoBotaoItem[] = [];
  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') todas.push(it);
    }
  }
  if (todas.length === 0) return null;

  const idAlvo = String(ref.id ?? '').trim();
  const idLimpo = idAlvo.includes('::') ? '' : idAlvo;
  const tipoAlvo = normalizarTipoAcaoSemantico(ref.tipoAcao);
  const nomeAlvo = normalizarCompacto(ref.nome ?? '');
  const modeloAlvo = normalizarCompacto(ref.modelo ?? '');

  const casaTipo = (a: AcaoBotaoItem): boolean => {
    if (!tipoAlvo) return true;
    const tAcao = normalizarTipoAcaoSemantico(
      typeof a.payload?.acaoTipo === 'string' ? a.payload.acaoTipo : a.categoria,
    );
    return tAcao === tipoAlvo;
  };

  const modeloDe = (a: AcaoBotaoItem): string =>
    normalizarCompacto(String(a.payload?.modelo ?? ''));

  const casaModelo = (a: AcaoBotaoItem): boolean => {
    if (!modeloAlvo) return false;
    const m = modeloDe(a);
    if (!m) return false;
    return m === modeloAlvo || m.includes(modeloAlvo) || modeloAlvo.includes(m);
  };

  // 1) ID exato do botão (ignora prefixos legados com "::")
  if (idLimpo) {
    const porId = todas.find((a) => a.id === idLimpo);
    if (porId) return porId;
  }

  // 2) Tipo operacional + modelo (exact match primeiro, depois includes)
  if (modeloAlvo && tipoAlvo) {
    const exato = todas.find((a) => casaTipo(a) && modeloDe(a) === modeloAlvo);
    if (exato) return exato;
    const parcial = todas.find((a) => casaTipo(a) && casaModelo(a));
    if (parcial) return parcial;
  }

  // 3) Modelo em qualquer aba
  if (modeloAlvo) {
    const exato = todas.find((a) => modeloDe(a) === modeloAlvo);
    if (exato) return exato;
    const parcial = todas.find((a) => casaModelo(a));
    if (parcial) return parcial;
  }

  // 4) Tipo operacional + nome do botão em qualquer aba
  if (nomeAlvo && tipoAlvo) {
    const hit = todas.find((a) => casaTipo(a) && normalizarCompacto(a.nome) === nomeAlvo);
    if (hit) return hit;
  }

  // 5) Nome do botão em qualquer aba (fallback legado)
  if (nomeAlvo) {
    const hit = todas.find((a) => normalizarCompacto(a.nome) === nomeAlvo);
    if (hit) return hit;
  }

  return null;
}
