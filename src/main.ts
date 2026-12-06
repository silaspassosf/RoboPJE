import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { criarCatalogoPadrao } from '@/core/config/catalogo-padrao';
import { extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { moduleRegistry } from '@/core/registry/modules';
import { EscopoRefreshDom, atualizarTelaParcial } from '@/adapters/dom/pje-refresh';
import * as processoApi from '@/pje-api/processo';
import * as gigsApi from '@/pje-api/gigs';
import * as despachoApi from '@/pje-api/despacho';
import * as anexarApi from '@/pje-api/anexar';
import * as pecApi from '@/pje-api/pec';
import * as movimentosApi from '@/pje-api/movimentos';
import * as variadosApi from '@/pje-api/variados';
import * as pipelineApi from '@/pje-api/pipeline';
import * as alvaraMod from '@/modules/alvara';
import * as retificarMod from '@/modules/retificar';
import * as pesquisaF1Mod from '@/modules/pesquisa-f1';
import * as roboMod from '@/robo';
import { montarModalShell } from '@/ui/modal-shell';

function montarCatalogoPipeline(grupos: GrupoAcoes[]): pipelineApi.CatalogoPipeline {
  return {
    grupos: grupos.map((g) => ({
      id: g.id,
      nome: g.nome,
      itens: g.itens
        .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
        .map((it) => ({
          id: it.id,
          nm_botao: it.nome,
          nome: it.nome,
          acaoTipo: it.categoria,
          abrirConferencia: it.abrirConferencia,
          vinculo: it.vinculo,
          ...it.payload,
        })),
    })),
  };
}

function registrarTodosModulos(): void {
  alvaraMod.registrarModuloAlvara(moduleRegistry, {
    onElaborarAlvara: (ctx) => {
      console.info('[RoboPJE][Alvará] Elaborar acionado para processo:', ctx.idProcesso);
    },
    onConsultarSaldoSiscondj: (ctx) => {
      console.info('[RoboPJE][Alvará] Saldo SISCONDJ acionado para processo:', ctx.idProcesso);
    },
  });

  retificarMod.registrarModuloRetificar(moduleRegistry, {
    onAbrir: (ctx) => {
      console.info('[RoboPJE][Retificar] Aberto para processo:', ctx.idProcesso);
    },
  });

  pesquisaF1Mod.registrarModuloPesquisaF1(moduleRegistry, {
    onAbrirPesquisa: (ctx) => {
      console.info('[RoboPJE][Pesquisa F1] Aberta:', ctx);
    },
  });

  roboMod.registrarRotinasRobo(moduleRegistry, {
    client: pjeClientPadrao,
    executarPecDom: async ({ idProcesso, config, client }) => {
      return pecApi.executarComunicacaoPec(
        {
          idProcesso,
          tipo: config.tipo,
          subtipo: config.subtipo,
          tipoPrazo: config.tipo_prazo,
          prazo: config.prazo,
          descricao: config.descricao,
          sigilo: config.sigilo,
          modelo: config.modelo,
          nomeBotao: config.nm_botao,
        },
        client,
      );
    },
  });
}

function boot(): void {
  if (document.documentElement.getAttribute('data-robopje-boot')) return;
  document.documentElement.setAttribute('data-robopje-boot', '1');

  const gruposAcoes = criarCatalogoPadrao();
  const catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
  const mapaAcoes = new Map<string, AcaoBotaoItem>();
  for (const g of gruposAcoes) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') {
        mapaAcoes.set(it.id, it);
      }
    }
  }

  registrarTodosModulos();

  const modal = montarModalShell({
    registry: moduleRegistry,
    gruposAcoes,
    obterContexto: () => ({
      idProcesso: extrairIdProcessoDaUrl(),
      origem: 'modal',
    }),
    onExecutarAcao: async (acaoId, ctx) => {
      const acao = mapaAcoes.get(acaoId);
      if (!acao || !ctx.idProcesso) {
        console.warn('[RoboPJE] Ação ou processo indisponível:', acaoId, ctx);
        return;
      }

      const cfg: pipelineApi.ConfigAcaoPipeline = {
        id: acao.id,
        nm_botao: acao.nome,
        nome: acao.nome,
        acaoTipo: acao.categoria,
        abrirConferencia: acao.abrirConferencia,
        vinculo: acao.vinculo,
        ...acao.payload,
      };

      const res = await pipelineApi.executarPipelineOndas({
        idProcesso: ctx.idProcesso,
        categoria: acao.categoria,
        cfg,
        catalogo: catalogoPipeline,
        client: pjeClientPadrao,
      });

      const escoposDom = res.escoposRefresh.filter(
        (e): e is EscopoRefreshDom => e === 'timeline' || e === 'cabecalho' || e === 'tarefa',
      );
      if (escoposDom.length > 0) {
        atualizarTelaParcial(escoposDom);
      }
      if (res.urlConferenciaFinal) {
        window.open(res.urlConferenciaFinal, '_blank');
      }
      return res;
    },
  });

  (window as unknown as Record<string, unknown>).RoboPJE = {
    version: '2.0.0-alpha.2',
    client: pjeClientPadrao,
    registry: moduleRegistry,
    catalogo: gruposAcoes,
    api: {
      processo: processoApi,
      gigs: gigsApi,
      despacho: despachoApi,
      anexar: anexarApi,
      pec: pecApi,
      movimentos: movimentosApi,
      variados: variadosApi,
      pipeline: pipelineApi,
    },
    modules: {
      alvara: alvaraMod,
      retificar: retificarMod,
      pesquisaF1: pesquisaF1Mod,
    },
    robo: roboMod,
    modal,
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}
