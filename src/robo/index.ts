import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { abrirModalConfigDom } from './domicilio/modal-ui';
import {
  ExecutorPecDom,
  ResultadoExecucaoDom,
  ResultadoLoteDom,
  criarExecutorPecDomPadrao,
  executarDomicilio,
  executarLoteDomicilio,
} from './domicilio/rotina';
import {
  ExecutorAcaoNome,
  ResultadoRotinaPeticaoCompleta,
  criarExecutorAcaoCatalogo,
  executarRotinaPeticaoCompleta,
} from './peticao/coletor-executor';
import { abrirModalGerenciarPeticao } from './peticao/modal-ui';
import {
  ResultadoLimpezaEscaninho,
  definirLimpezaEscaninhoAtiva,
  estaLimpezaEscaninhoAtiva,
  limparPeticoesDoProcessoNoEscaninho,
} from './peticao/limpeza-escaninho';
import {
  ResultadoLimpezaMandados,
  definirLimpezaMandadosAtiva,
  estaLimpezaMandadosAtiva,
  iniciarMonitorLimpezaMandados,
  limparMandadosDoProcessoNoEscaninho,
  pararMonitorLimpezaMandados,
} from './mandado/limpeza-escaninho';
import {
  ContextoPeticao,
  GRUPOS_PETICAO,
  GrupoPeticaoId,
  REGRAS_PRONTAS_PETICAO,
  RegraPeticao,
  ResultadoAvaliacaoPeticao,
  avaliarRegrasPeticao,
  extrairPoloPeticao,
} from './peticao/regras';
import {
  ResultadoRascunhoTimeline,
  ResultadoResumoProcesso,
  abrirModalGerenciarRegrasExtras,
  executarReconhecerRascunhoTimeline,
  executarResumoProcesso,
} from './regras-extras';
import {
  EntradaTriagemInicial,
  ResultadoTriagemInicial,
  analisarTriagemInicial,
} from './triagem/analise';
import {
  ExecutorMarcarAudiencia,
  ResultadoFluxoPosTriagem,
  copiarRelatorioTriagem,
  executarFluxoPosTriagem,
} from './triagem/coletor-executor';
import { abrirModalConfigTriagem } from './triagem/modal-ui';

export * from './domicilio/regras';
export * from './domicilio/rotina';
export * from './domicilio/modal-ui';
export * from './peticao/botao-atalho-timeline';
export * from './peticao/coletor-executor';
export * from './peticao/modal-ui';
export * from './peticao/limpeza-escaninho';
export * from './mandado/limpeza-escaninho';
export * from './peticao/regras';
export * from './regras-extras';
export * from './triagem/analise';
export * from './triagem/coletor-executor';
export * from './triagem/modal-ui';

export interface DependenciasRotinasRobo {
  client?: PjeApiClient;
  shadowRoot?: ShadowRoot | (() => ShadowRoot | undefined);
  executarPecDom?: ExecutorPecDom;
  executarAcaoNome?: ExecutorAcaoNome;
  marcarAudiencia?: ExecutorMarcarAudiencia;
  coletarContextoPeticao?: (idProcesso: number, client: PjeApiClient) => Promise<ContextoPeticao>;
  catalogoPeticao?: readonly RegraPeticao[];
  grupoPeticao?: GrupoPeticaoId | 'todos';
  coletarEntradaTriagem?: (idProcesso: number, client: PjeApiClient) => Promise<EntradaTriagemInicial>;
  onStatus?: (rotinaId: string, mensagem: string) => void;
  onLimpezaAlterada?: (ativo: boolean) => void;
  onLimpezaExecutada?: (res: ResultadoLimpezaEscaninho) => void;
  onLimpezaMandadosAlterada?: (ativo: boolean) => void;
  onLimpezaMandadosExecutada?: (res: ResultadoLimpezaMandados) => void;
}

function resolverShadowRoot(
  ref?: ShadowRoot | (() => ShadowRoot | undefined),
): ShadowRoot | undefined {
  if (!ref) return undefined;
  return typeof ref === 'function' ? ref() : ref;
}

/**
 * Registra as 3 rotinas do Robô (Domicílio Eletrônico, Análise de Petições e Triagem Inicial)
 * no bloco `'robo'` do `ModuleRegistry`, conectando coletores e executores reais por padrão.
 */
export function registrarRotinasRobo(
  registry: ModuleRegistry,
  deps: DependenciasRotinasRobo = {},
): void {
  const client = deps.client ?? pjeClientPadrao;
  const executarPecDom = deps.executarPecDom ?? criarExecutorPecDomPadrao();
  const executarAcaoPadrao = deps.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);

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
      const res = await executarDomicilio(ctx.idProcesso, { executarPec: executarPecDom }, client);
      deps.onStatus?.('robo_domicilio', res.resumo);
      return res;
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
          const res = await executarDomicilio(ctx.idProcesso, { simular: true }, client);
          deps.onStatus?.('robo_domicilio', res.resumo);
          return res;
        },
      },
      {
        id: 'robo_domicilio_lote',
        label: 'Executar lote (Conhecimento + chips DOM)',
        executar: async (): Promise<ResultadoLoteDom> => {
          const res = await executarLoteDomicilio(
            { executarPec: executarPecDom, confirmar: true },
            client,
          );
          deps.onStatus?.('robo_domicilio', res.resumo);
          return res;
        },
      },
      {
        id: 'robo_domicilio_config',
        label: '⚙️ Config',
        executar: () => {
          abrirModalConfigDom({ shadowRoot: resolverShadowRoot(deps.shadowRoot) });
        },
      },
    ],
  });

  registry.registrar({
    id: 'robo_peticao',
    bloco: 'robo',
    nome: 'Análise de Petições (5 Grupos)',
    icone: '📑',
    descricao:
      'Motor de análise textual, partes e timeline nos 5 grupos (Apagar, Perícias, Recurso, Diretos, Padrão Análise) com execução automática das ações.',
    cor: '#7c3aed',
    tags: ['peticao', 'peticoes', 'regras', 'pericia', 'recurso', 'agravo', 'habilitacao', 'robo'],
    executar: async (
      ctx: ContextoExecucao,
    ): Promise<
      | ResultadoRotinaPeticaoCompleta
      | ResultadoAvaliacaoPeticao
      | { ok: false; motivo: string; grupos: number; regras: number }
    > => {
      if (!ctx.idProcesso) {
        return {
          ok: false,
          motivo: 'Processo não identificado no contexto',
          grupos: GRUPOS_PETICAO.length,
          regras: (deps.catalogoPeticao ?? REGRAS_PRONTAS_PETICAO).length,
        };
      }

      if (deps.coletarContextoPeticao) {
        const contextoBruto = await deps.coletarContextoPeticao(ctx.idProcesso, client);
        const poloResolvido = extrairPoloPeticao(contextoBruto);
        const contextoPet: ContextoPeticao = poloResolvido
          ? { ...contextoBruto, polo: poloResolvido }
          : contextoBruto;
        const aval = avaliarRegrasPeticao(contextoPet, {
          grupo: deps.grupoPeticao ?? 'todos',
          catalogo: deps.catalogoPeticao ?? REGRAS_PRONTAS_PETICAO,
        });
        if (aval.casou && deps.executarAcaoNome) {
          for (const acao of aval.acoes) {
            await deps.executarAcaoNome(acao, { idProcesso: ctx.idProcesso });
          }
        }
        return aval;
      }

      const res = await executarRotinaPeticaoCompleta({
        idProcesso: ctx.idProcesso,
        client,
        executarAcaoNome: executarAcaoPadrao,
        grupo: deps.grupoPeticao ?? 'todos',
        catalogo: deps.catalogoPeticao,
        manual: ctx.origem !== 'robo',
      });
      deps.onStatus?.('robo_peticao', res.resumo);
      return res;
    },
    acoesSecundarias: [
      {
        id: 'robo_peticao_config',
        label: '⚙️ Config',
        executar: (ctx: ContextoExecucao) => {
          abrirModalGerenciarPeticao({
            shadowRoot: resolverShadowRoot(deps.shadowRoot),
            idProcesso: ctx.idProcesso,
            client,
            executarAcaoNome: executarAcaoPadrao,
          });
        },
      },
      {
        id: 'robo_peticao_habilitar_limpeza',
        label: '🧹 Habilitar limpeza',
        executar: async (): Promise<{ ativo: boolean }> => {
          const proximo = definirLimpezaEscaninhoAtiva(!estaLimpezaEscaninhoAtiva());
          deps.onLimpezaAlterada?.(proximo);
          return { ativo: proximo };
        },
      },
      {
        id: 'robo_peticao_limpar_escaninho',
        label: '🗑️ Limpar processo (escaninho)',
        executar: async (ctx: ContextoExecucao): Promise<ResultadoLimpezaEscaninho> => {
          const res = await limparPeticoesDoProcessoNoEscaninho(ctx.idProcesso ?? 0, client);
          deps.onLimpezaExecutada?.(res);
          return res;
        },
      },
      {
        id: 'robo_mandado_habilitar_limpeza',
        label: '🧹 Habilitar limpeza (mandados)',
        executar: async (): Promise<{ ativo: boolean }> => {
          const proximo = definirLimpezaMandadosAtiva(!estaLimpezaMandadosAtiva());
          if (proximo) iniciarMonitorLimpezaMandados();
          else pararMonitorLimpezaMandados();
          deps.onLimpezaMandadosAlterada?.(proximo);
          return { ativo: proximo };
        },
      },
      {
        id: 'robo_mandado_limpar_escaninho',
        label: '🗑️ Limpar mandados (escaninho)',
        executar: async (ctx: ContextoExecucao): Promise<ResultadoLimpezaMandados> => {
          const res = await limparMandadosDoProcessoNoEscaninho(ctx.idProcesso ?? 0, client);
          deps.onLimpezaMandadosExecutada?.(res);
          return res;
        },
      },
      {
        id: 'robo_regras_extras',
        label: '⚡ Regras Extras',
        executar: (ctx: ContextoExecucao) => {
          abrirModalGerenciarRegrasExtras({
            shadowRoot: resolverShadowRoot(deps.shadowRoot),
            idProcesso: ctx.idProcesso,
            client,
            executarAcaoNome: executarAcaoPadrao,
          });
        },
      },
      {
        id: 'robo_resumo_processo',
        label: '📋 Resumo',
        executar: async (ctx: ContextoExecucao): Promise<ResultadoResumoProcesso | { ok: false; motivo: string }> => {
          if (!ctx.idProcesso) {
            if (typeof document !== 'undefined') {
              mostrarToast('⚠️ Abra um processo em /detalhe para gerar o resumo.', { tipo: 'aviso' });
            }
            return { ok: false, motivo: 'Processo não identificado no contexto' };
          }
          const res = await executarResumoProcesso(ctx.idProcesso, client);
          if (typeof document !== 'undefined') {
            mostrarToast(`📋 ${res.resumo}`, { tipo: 'info', duracaoMs: 6000 });
          }
          deps.onStatus?.('robo_peticao', res.resumo);
          return res;
        },
      },
      {
        id: 'robo_rascunho_timeline',
        label: '📝 Rascunho',
        executar: async (ctx: ContextoExecucao): Promise<ResultadoRascunhoTimeline | { ok: false; motivo: string }> => {
          if (!ctx.idProcesso) {
            if (typeof document !== 'undefined') {
              mostrarToast('⚠️ Abra um processo em /detalhe para verificar rascunhos.', { tipo: 'aviso' });
            }
            return { ok: false, motivo: 'Processo não identificado no contexto' };
          }
          const res = await executarReconhecerRascunhoTimeline(ctx.idProcesso, client);
          if (typeof document !== 'undefined') {
            mostrarToast(`📝 ${res.resumo}`, { tipo: res.encontrado ? 'sucesso' : 'info', duracaoMs: 4200 });
          }
          deps.onStatus?.('robo_peticao', res.resumo);
          return res;
        },
      },
    ],
  });

  registry.registrar({
    id: 'robo_triagem',
    bloco: 'robo',
    nome: 'Triagem Inicial (B1–B14)',
    icone: '🧭',
    descricao:
      'Análise dos blocos B1–B14 (CEP, documentos, menor/PJDP, tutela, pedidos liquidados, rito), relatório GIGS, bucket de prioridade e execução dos fluxos pós-triagem.',
    cor: '#0f766e',
    tags: ['triagem', 'inicial', 'cep', 'rito', 'sumarissimo', 'citacao', 'bucket', 'robo'],
    executar: async (
      ctx: ContextoExecucao,
    ): Promise<ResultadoFluxoPosTriagem | ResultadoTriagemInicial | { ok: false; motivo: string }> => {
      if (!ctx.idProcesso) {
        return {
          ok: false,
          motivo: 'Processo não identificado no contexto',
        };
      }
      if (deps.coletarEntradaTriagem) {
        const entrada = await deps.coletarEntradaTriagem(ctx.idProcesso, client);
        return analisarTriagemInicial(entrada);
      }
      const res = await executarFluxoPosTriagem({
        idProcesso: ctx.idProcesso,
        client,
        executarAcaoNome: executarAcaoPadrao,
        marcarAudiencia: deps.marcarAudiencia,
      });
      deps.onStatus?.('robo_triagem', res.resumo);
      return res;
    },
    acoesSecundarias: [
      {
        id: 'robo_triagem_config',
        label: '⚙️ Config',
        executar: () => {
          abrirModalConfigTriagem({ shadowRoot: resolverShadowRoot(deps.shadowRoot) });
        },
      },
      {
        id: 'robo_triagem_copiar_relatorio',
        label: '📋 Copiar relatório',
        executar: () => {
          copiarRelatorioTriagem();
        },
      },
    ],
  });
}
