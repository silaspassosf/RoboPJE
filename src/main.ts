import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import {
  carregarCatalogoUsuario,
  salvarCatalogoUsuario,
} from '@/core/config/catalogo-padrao';
import * as companionBridge from '@/core/bridge/companion-client';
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
import * as argosMod from '@/modules/argos';
import * as audMod from '@/modules/aud';
import * as hcalcMod from '@/modules/hcalc';
import * as infojudMod from '@/modules/infojud';
import * as pesquisaF1Mod from '@/modules/pesquisa-f1';
import * as retificarMod from '@/modules/retificar';
import * as sisbajudMod from '@/modules/sisbajud';
import * as roboMod from '@/robo';
import {
  ModoRetificarModal,
  abrirModalPesquisaF1,
  abrirModalRetificar,
} from '@/ui/editor-acoes';
import {
  abrirModalImportador,
  baixarExportacaoCatalogo,
} from '@/ui/importador-modal';
import { montarModalShell } from '@/ui/modal-shell';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';

const MAPA_MODO_RETIFICAR: Record<string, ModoRetificarModal> = {
  retif_excluir_partes: 'excluir',
  retif_incluir_pf: 'incluir_pf',
  retif_incluir_pj: 'incluir_pj',
  retif_incluir_uniao: 'incluir_uniao',
  retif_incluir_mpt: 'incluir_mpt',
};

const montarCatalogoPipeline = pipelineApi.montarCatalogoPipeline;

function indexarAcoes(grupos: GrupoAcoes[]): Map<string, AcaoBotaoItem> {
  const mapa = new Map<string, AcaoBotaoItem>();
  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') {
        mapa.set(it.id, it);
      }
    }
  }
  return mapa;
}

function abrirUrlSegura(url: string): void {
  const limpa = String(url ?? '').trim();
  if (!limpa) return;
  const permitida = limpa.startsWith('/') || limpa.startsWith(`${location.origin}/`);
  if (!permitida) return;
  window.open(limpa, '_blank', 'noopener,noreferrer');
}

function abrirPesquisaF1Modal(shadowRoot?: ShadowRoot): void {
  const selecao = (window.getSelection?.()?.toString() ?? '').trim();
  abrirModalPesquisaF1({
    client: pjeClientPadrao,
    termoInicial: selecao,
    shadowRoot,
    onSelecionar: (item) => {
      if (item.id) {
        abrirUrlSegura(`${location.origin}/pjekz/processo/${item.id}/detalhe`);
      } else {
        mostrarToast(`Processo ${item.numero} sem ID interno disponível.`, { tipo: 'aviso' });
      }
    },
  });
}

function registrarModulosERotinas(getShadow: () => ShadowRoot | undefined): void {
  // Bloco 2 — Módulos Maiores (Retificar Autuação fica no Bloco 1 -> aba Ferramentas)
  alvaraMod.registrarModuloAlvara(moduleRegistry, {
    onElaborarAlvara: (ctx) => {
      mostrarToast(
        ctx.idProcesso
          ? `Alvará pronto para o processo #${ctx.idProcesso}.`
          : 'Abra um processo em /detalhe para elaborar alvará.',
        { tipo: ctx.idProcesso ? 'info' : 'aviso' },
      );
    },
    onConsultarContasSiscon: (ctx) => {
      alvaraMod.abrirModalSisconContas({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
      });
    },
    onConsultarSaldoSiscondj: (ctx) => {
      mostrarToast(
        ctx.idProcesso
          ? `Consulta de saldo SISCONDJ (#${ctx.idProcesso}) requer domínio alvaraeletronico.`
          : 'Abra um processo em /detalhe para consultar saldo.',
        { tipo: 'info' },
      );
    },
  });

  hcalcMod.registrarModuloHcalc(moduleRegistry, {
    onAbrir: (ctx) => {
      mostrarToast(
        ctx.idProcesso
          ? `HCalc pronto para o processo #${ctx.idProcesso}.`
          : 'Abra um processo para iniciar a homologação de cálculos.',
        { tipo: 'info' },
      );
    },
  });

  sisbajudMod.registrarModuloSisbajud(moduleRegistry, {
    onConsultarSeries: () => {
      mostrarToast('Módulo SISBAJUD Séries (API) pronto.', { tipo: 'info' });
    },
  });

  argosMod.registrarModuloArgos(moduleRegistry, {
    onPoupaConvenios: (ctx) => {
      mostrarToast(
        ctx.idProcesso ? `Argos Poupa acionado (#${ctx.idProcesso}).` : 'Abra um processo para consultar Argos.',
        { tipo: 'info' },
      );
    },
  });

  infojudMod.registrarModuloInfojud(moduleRegistry, {
    onAbrir: (ctx) => {
      infojudMod.abrirModalInfojud({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
        onCertidaoJuntada: () => {
          void atualizarTelaParcial(['timeline']);
        },
      });
    },
    onJuntarCertidao: (ctx) => {
      infojudMod.abrirModalInfojud({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
        onCertidaoJuntada: () => {
          void atualizarTelaParcial(['timeline']);
        },
      });
    },
  });

  audMod.registrarModuloAud(moduleRegistry, {
    onAbrirAud: (ctx) => {
      mostrarToast(
        ctx.idProcesso ? `AUD (API) pronto (#${ctx.idProcesso}).` : 'Abra um processo para gerenciar audiências.',
        { tipo: 'info' },
      );
    },
  });

  pesquisaF1Mod.registrarModuloPesquisaF1(moduleRegistry, {
    onAbrirPesquisa: () => abrirPesquisaF1Modal(getShadow()),
  });

  // Bloco 3 — Robô & Rotinas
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

function ehHostSuportado(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (/^(pje|pje1g|pje2g|aud|alvaraeletronico|siscondj)[a-z0-9.-]*\.jus\.br$/.test(h)) return true;
  if (h === 'sisbajud.pdpj.jus.br' || h === 'sisbajud.cnj.jus.br') return true;
  if (h === 'cav.receita.fazenda.gov.br' || h === 'simba-novo.redejt' || h === 'www3.bcb.gov.br') return true;
  return false;
}

function ehRotaAud(): boolean {
  const h = location.hostname.toLowerCase();
  const p = location.pathname.toLowerCase();
  return h.startsWith('aud.') || p === '/aud' || p.startsWith('/aud/');
}

function boot(): void {
  const emAud = ehRotaAud();
  if (window.self !== window.top && !emAud) return;
  if (!ehHostSuportado(location.hostname)) return;
  if (document.documentElement.getAttribute('data-robopje-boot')) return;
  document.documentElement.setAttribute('data-robopje-boot', '1');
  console.info('[RoboPJE] v2.0.0-alpha.18 iniciado em', location.hostname, emAud ? '(modo AUD Tempo Real)' : '');

  // Ambiente /aud (audiência ao vivo): sobe apenas o assistente dedicado em Shadow DOM
  if (emAud) {
    const gruposAud = carregarCatalogoUsuario();
    const painelAud = audMod.montarPainelAudTempoReal({
      catalogo: gruposAud,
      // Botão "Gravação (n)": executa o botão já existente no robô (catálogo), 100% API.
      executarAcaoDoCatalogo: async ({ idProcesso, numeroGravacao, observacaoGigs, acao }) => {
        const cfg: pipelineApi.ConfigAcaoPipeline = {
          id: acao.id,
          nm_botao: acao.nome,
          nome: acao.nome,
          acaoTipo: acao.categoria,
          abrirConferencia: acao.abrirConferencia,
          vinculo: acao.vinculo,
          numeroGravacao,
          observacaoGigs,
          ...acao.payload,
          // Texto do GIGS com o contador do dia (quando o botão é de GIGS/observação).
          ...(acao.payload && 'observacao' in acao.payload
            ? { observacao: observacaoGigs }
            : {}),
        };
        return pipelineApi.executarPipelineOndas({
          idProcesso,
          categoria: acao.categoria,
          cfg,
          catalogo: pipelineApi.montarCatalogoPipeline(gruposAud),
          client: pjeClientPadrao,
        });
      },
    });
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: '2.0.0-alpha.18',
      modo: 'aud',
      ui: { painelAud, mostrarToast },
    };
    return;
  }

  let gruposAcoes = carregarCatalogoUsuario();
  let catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
  let mapaAcoes = indexarAcoes(gruposAcoes);
  let shadowRef: ShadowRoot | undefined;

  registrarModulosERotinas(() => shadowRef);

  const modal = montarModalShell({
    registry: moduleRegistry,
    gruposAcoes,
    obterContexto: () => ({
      idProcesso: extrairIdProcessoDaUrl(),
      origem: 'modal',
    }),
    onCatalogoAlterado: (novosGrupos) => {
      gruposAcoes = novosGrupos;
      catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
      mapaAcoes = indexarAcoes(gruposAcoes);
      salvarCatalogoUsuario(gruposAcoes);
      mostrarToast('Catálogo salvo.', { tipo: 'sucesso', duracaoMs: 2200 });
    },
    onAbrirImportador: () => {
      abrirModalImportador({
        catalogoAtual: gruposAcoes,
        shadowRoot: shadowRef,
        onImportar: (novosGrupos, resumo) => {
          gruposAcoes = novosGrupos;
          catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
          mapaAcoes = indexarAcoes(gruposAcoes);
          salvarCatalogoUsuario(gruposAcoes);
          modal.atualizarGrupos(gruposAcoes);
          mostrarToast(
            `📥 Importação concluída: +${resumo.adicionados} adicionada(s), ${resumo.atualizados} atualizada(s), ${resumo.divisoresAdicionados} divisor(es).`,
            { tipo: 'sucesso', duracaoMs: 4200 },
          );
        },
      });
    },
    onExportarCatalogo: (atuais) => {
      baixarExportacaoCatalogo(atuais);
      mostrarToast('📤 Catálogo exportado em JSON (formato RoboPJE v3).', { tipo: 'sucesso', duracaoMs: 2600 });
    },
    onAbrirPesquisaF1: () => abrirPesquisaF1Modal(shadowRef),
    onExecutarAcao: async (acaoId, ctx) => {
      const acao = mapaAcoes.get(acaoId);
      if (!acao) {
        mostrarToast(`Ação "${acaoId}" não encontrada.`, { tipo: 'erro' });
        return;
      }

      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para executar esta ação.', { tipo: 'aviso' });
        return;
      }

      // Retificação de Autuação pertence ao Bloco 1 (Ferramentas)
      const modoRetif = MAPA_MODO_RETIFICAR[acao.id];
      if (modoRetif) {
        abrirModalRetificar({
          idProcesso: ctx.idProcesso,
          modoInicial: modoRetif,
          client: pjeClientPadrao,
          shadowRoot: shadowRef,
          onConcluido: (resumo) => {
            atualizarTelaParcial(['cabecalho']);
            mostrarToast(resumo, { tipo: 'sucesso' });
          },
        });
        return;
      }

      const card = criarCardProgresso(`⚡ ${acao.nome}`, [
        { id: 'exec', rotulo: `Executando ${acao.categoria} via API...` },
      ]);
      card.setEtapa('exec', 'executando');

      try {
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
          abrirUrlSegura(res.urlConferenciaFinal);
        }
        card.setEtapa('exec', 'concluido', `${res.resultados.length} passo(s)`);
        card.finalizar(true, `✅ ${acao.nome} concluída via API.`);
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        card.setEtapa('exec', 'erro', msg);
        card.finalizar(false, `❌ ${msg}`);
        throw err;
      }
    },
  });

  shadowRef = modal.shadow;

  // Exposição mínima no sandbox (não expõe `client` nem `bridge` para evitar acesso indevido a segredos/XSRF)
  (window as unknown as Record<string, unknown>).RoboPJE = {
    version: '2.0.0-alpha.18',
    registry: moduleRegistry,
    catalogo: gruposAcoes,
    ui: {
      modal,
      mostrarToast,
      criarCardProgresso,
      abrirPesquisaF1: () => abrirPesquisaF1Modal(shadowRef),
    },
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}
