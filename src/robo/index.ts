import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import {
  ExecutorPecDom,
  ResultadoExecucaoDom,
  ResultadoLoteDom,
  executarDomicilio,
  executarLoteDomicilio,
} from './domicilio/rotina';
import {
  ContextoPeticao,
  GRUPOS_PETICAO,
  GrupoPeticaoId,
  REGRAS_PRONTAS_PETICAO,
  RegraPeticao,
  ResultadoAvaliacaoPeticao,
  avaliarRegrasPeticao,
} from './peticao/regras';
import {
  EntradaTriagemInicial,
  ResultadoTriagemInicial,
  analisarTriagemInicial,
} from './triagem/analise';

export * from './domicilio/regras';
export * from './domicilio/rotina';
export * from './peticao/regras';
export * from './triagem/analise';

export interface DependenciasRotinasRobo {
  client?: PjeApiClient;
  executarPecDom?: ExecutorPecDom;
  coletarContextoPeticao?: (idProcesso: number, client: PjeApiClient) => Promise<ContextoPeticao>;
  catalogoPeticao?: readonly RegraPeticao[];
  grupoPeticao?: GrupoPeticaoId | 'todos';
  coletarEntradaTriagem?: (idProcesso: number, client: PjeApiClient) => Promise<EntradaTriagemInicial>;
}

/**
 * Registra as 3 rotinas do Robô (Domicílio Eletrônico, Análise de Petições e Triagem Inicial)
 * no bloco `'robo'` do `ModuleRegistry`.
 */
export function registrarRotinasRobo(
  registry: ModuleRegistry,
  deps: DependenciasRotinasRobo = {},
): void {
  const client = deps.client ?? pjeClientPadrao;

  registry.registrar({
    id: 'robo_domicilio',
    bloco: 'robo',
    nome: 'Domicílio Eletrônico (DOM)',
    icone: '📮',
    descricao:
      'Coleta expedientes, partes e post-its via API, classifica fluxos (d0_ata/d1_sem_alvo/d2_lembrete/d3_citar) e executa remoção de chips, comentário GIGS, lembrete e PEC AR.',
    cor: '#1d4ed8',
    tags: ['dom', 'domicilio', 'eletronico', 'citacao', 'correios', 'lote', 'robo'],
    executar: async (ctx: ContextoExecucao): Promise<ResultadoExecucaoDom> => {
      if (!ctx.idProcesso) {
        return {
          ok: false,
          executada: false,
          simulado: false,
          idProcesso: 0,
          motivo: 'Processo não identificado no contexto',
          erro: 'Processo não identificado no contexto',
          acoes: [],
          resumo: '[DOM erro] Processo não identificado no contexto',
        };
      }
      return executarDomicilio(ctx.idProcesso, { executarPec: deps.executarPecDom }, client);
    },
    acoesSecundarias: [
      {
        id: 'robo_domicilio_simular',
        label: 'Simular plano (sem gravar)',
        executar: async (ctx: ContextoExecucao): Promise<ResultadoExecucaoDom> => {
          if (!ctx.idProcesso) {
            return {
              ok: false,
              executada: false,
              simulado: true,
              idProcesso: 0,
              motivo: 'Processo não identificado no contexto',
              erro: 'Processo não identificado no contexto',
              acoes: [],
              resumo: '[DOM erro] Processo não identificado no contexto',
            };
          }
          return executarDomicilio(ctx.idProcesso, { simular: true }, client);
        },
      },
      {
        id: 'robo_domicilio_lote',
        label: 'Executar lote (Conhecimento + chips DOM)',
        executar: async (): Promise<ResultadoLoteDom> =>
          executarLoteDomicilio({ executarPec: deps.executarPecDom }, client),
      },
    ],
  });

  registry.registrar({
    id: 'robo_peticao',
    bloco: 'robo',
    nome: 'Análise de Petições (5 Grupos)',
    icone: '📑',
    descricao:
      'Motor de análise textual, partes e timeline nos 5 grupos (Apagar, Perícias, Recurso, Diretos, Padrão Análise).',
    cor: '#7c3aed',
    tags: ['peticao', 'peticoes', 'regras', 'pericia', 'recurso', 'agravo', 'habilitacao', 'robo'],
    executar: async (
      ctx: ContextoExecucao,
    ): Promise<ResultadoAvaliacaoPeticao | { ok: false; motivo: string; grupos: number; regras: number }> => {
      if (!ctx.idProcesso || !deps.coletarContextoPeticao) {
        return {
          ok: false,
          motivo: ctx.idProcesso
            ? 'Coletor de contexto de petição não configurado'
            : 'Processo não identificado no contexto',
          grupos: GRUPOS_PETICAO.length,
          regras: (deps.catalogoPeticao ?? REGRAS_PRONTAS_PETICAO).length,
        };
      }
      const contextoPet = await deps.coletarContextoPeticao(ctx.idProcesso, client);
      return avaliarRegrasPeticao(contextoPet, {
        grupo: deps.grupoPeticao ?? 'todos',
        catalogo: deps.catalogoPeticao ?? REGRAS_PRONTAS_PETICAO,
      });
    },
  });

  registry.registrar({
    id: 'robo_triagem',
    bloco: 'robo',
    nome: 'Triagem Inicial (B1–B14)',
    icone: '🧭',
    descricao:
      'Análise pura dos blocos B1–B14 (CEP, documentos, menor/PJDP, tutela, pedidos liquidados, rito), relatório GIGS, bucket de prioridade e decisão de citação.',
    cor: '#0f766e',
    tags: ['triagem', 'inicial', 'cep', 'rito', 'sumarissimo', 'citacao', 'bucket', 'robo'],
    executar: async (
      ctx: ContextoExecucao,
    ): Promise<ResultadoTriagemInicial | { ok: false; motivo: string }> => {
      if (!ctx.idProcesso || !deps.coletarEntradaTriagem) {
        return {
          ok: false,
          motivo: ctx.idProcesso
            ? 'Coletor de entrada de triagem não configurado'
            : 'Processo não identificado no contexto',
        };
      }
      const entrada = await deps.coletarEntradaTriagem(ctx.idProcesso, client);
      return analisarTriagemInicial(entrada);
    },
  });
}
