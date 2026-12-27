import {
  CondicaoAnalise,
  ContextoPeticao,
  GrupoPeticaoId,
  OpcoesCatalogoPeticao,
  RegraPeticao,
  ResultadoAvaliacaoPeticao,
  avaliarAnalise,
} from './regras-motor';
import type { ContextoConstrucaoCatalogo } from './catalogo/helpers';
import { criarRegrasPrecedenciaEApagar } from './catalogo/grupo-apagar';
import { criarRegrasPericias } from './catalogo/grupo-pericias';
import { criarRegrasRecurso } from './catalogo/grupo-recurso';
import { criarRegrasDiretos } from './catalogo/grupo-diretos';
import { criarRegrasAnalise } from './catalogo/grupo-analise';

export function criarRegrasProntasPeticao(opcoes: OpcoesCatalogoPeticao = {}): RegraPeticao[] {
  const acaoLiberacao = opcoes.acaoLiberacao?.trim() || 'Lib0';
  const acaoEsclLiquidacao = opcoes.acaoEsclLiquidacao?.trim() || 'escl Perito';
  const nomeExcluido = opcoes.nomeExcluidoImpugnacao?.trim() || '';

  const condicoesHabilitacaoCejusc: CondicaoAnalise[] = [
    { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
    { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
    { campo: 'fase', op: 'contem', valor: 'conhecimento' },
    { campo: 'partes_todos_reus_tem_adv', op: 'contem', valor: 'sim' },
    { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'ata; audiencia' },
    { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'interesse cejusc' },
    { campo: 'audiencia_designada_dias', op: 'gte', valor: 30 },
  ];

  const condicoesImpugnacaoLiq: CondicaoAnalise[] = [
    { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
    { campo: 'fase', op: 'contem', valor: 'liquidacao' },
    { campo: 'partes_qtd_reus', op: 'eq', valor: '1' },
    { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
    { campo: 'partes_terceiro_termo', op: 'nao_contem', valor: 'perito' },
  ];
  if (nomeExcluido) {
    condicoesImpugnacaoLiq.push({ campo: 'partes_nome_termo', op: 'nao_contem', valor: nomeExcluido });
  }

  const ctx: ContextoConstrucaoCatalogo = {
    acaoLiberacao,
    acaoEsclLiquidacao,
    condicoesHabilitacaoCejusc,
    condicoesImpugnacaoLiq,
  };

  return [
    ...criarRegrasPrecedenciaEApagar(),
    ...criarRegrasPericias(ctx),
    ...criarRegrasRecurso(),
    ...criarRegrasDiretos(ctx),
    ...criarRegrasAnalise(ctx),
  ];
}


let _regrasProntasCache: readonly RegraPeticao[] | null = null;

/** Retorna o catálogo padrão das 141 regras construído de forma lazy (cacheado). */
export function obterRegrasProntasPeticao(): readonly RegraPeticao[] {
  return (_regrasProntasCache ??= criarRegrasProntasPeticao());
}

/**
 * Alias retrocompatível 100% lazy (Proxy sobre array vazio): nenhuma das 141 regras
 * é instanciada no boot até que algum consumidor leia/itere o catálogo.
 */
export const REGRAS_PRONTAS_PETICAO: readonly RegraPeticao[] = new Proxy(
  [] as RegraPeticao[],
  {
    get(_target, prop) {
      const real = obterRegrasProntasPeticao();
      const val = Reflect.get(real, prop, real);
      return typeof val === 'function' ? val.bind(real) : val;
    },
    has(_target, prop) {
      return Reflect.has(obterRegrasProntasPeticao(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(obterRegrasProntasPeticao());
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(obterRegrasProntasPeticao(), prop);
    },
  },
);

export function obterRegrasDoGrupo(
  grupoId?: GrupoPeticaoId | 'todos',
  catalogo?: readonly RegraPeticao[],
): RegraPeticao[] {
  const base = catalogo ?? obterRegrasProntasPeticao();
  if (!grupoId || grupoId === 'todos') return [...base];
  return base.filter((r) => r.grupo === grupoId);
}

export function obterRegraPorId(
  id: string,
  catalogo?: readonly RegraPeticao[],
): RegraPeticao | null {
  const base = catalogo ?? obterRegrasProntasPeticao();
  return base.find((r) => r.id === id) ?? null;
}

export function avaliarGrupoPeticao(
  grupoId: GrupoPeticaoId | 'todos',
  ctx: ContextoPeticao,
  catalogo?: readonly RegraPeticao[],
): ResultadoAvaliacaoPeticao {
  const lista = obterRegrasDoGrupo(grupoId, catalogo);
  for (const regra of lista) {
    if (avaliarAnalise(ctx, regra.analise)) {
      return {
        casou: true,
        regra,
        acoes: regra.acoes.map((a) => ({ ...a })),
      };
    }
  }
  return { casou: false, regra: null, acoes: [] };
}

export function avaliarRegrasPeticao(
  ctx: ContextoPeticao,
  opts: { grupo?: GrupoPeticaoId | 'todos'; catalogo?: readonly RegraPeticao[] } = {},
): ResultadoAvaliacaoPeticao {
  return avaliarGrupoPeticao(opts.grupo ?? 'todos', ctx, opts.catalogo ?? obterRegrasProntasPeticao());
}

