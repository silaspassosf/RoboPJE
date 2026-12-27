import {
  carregarCatalogoUsuario,
  resetarCatalogoUsuario,
  salvarCatalogoUsuario,
} from '@/core/config/catalogo-padrao';
import { extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { moduleRegistry } from '@/core/registry/modules';
import * as pipelineApi from '@/pje-api/pipeline';
import * as argosMod from '@/modules/argos';
import * as audMod from '@/modules/aud';
import * as probeMod from '@/modules/probe';
import * as roboMod from '@/robo';
import { iniciarBotaoTrocarJuizNaMinuta } from '@/modules/trocar-juiz';
import {
  abrirModalExportador,
  abrirModalImportador,
} from '@/ui/importador-modal';
import { montarModalShell } from '@/ui/modal-shell';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import { ehHostSuportado, ehRotaAud, rotearHostExterno } from '@/app/host-router';
import {
  abrirPesquisaF1Modal,
  criarExecutorAcoesApp,
  indexarAcoes,
} from '@/app/executor-acoes';
import { registrarTodosModulosERotinas } from '@/app/registrar-modulos';
import { iniciarMonitorSpaPje } from '@/app/spa-monitor';
import { verificarEAplicarAtualizacaoRoboPje } from '@/core/updater';
import pkg from '../package.json';

const APP_VERSION = pkg.version;

function boot(): void {
  const host = location.hostname.toLowerCase();
  const path = location.pathname.toLowerCase();
  const emAud = ehRotaAud();

  if (window.self !== window.top && !emAud) return;
  if (!ehHostSuportado(host)) return;
  if (document.documentElement.getAttribute('data-robopje-boot')) return;
  document.documentElement.setAttribute('data-robopje-boot', '1');

  console.info(
    `[RoboPJE] v${APP_VERSION} iniciado em`,
    location.hostname,
    emAud ? '(modo AUD Tempo Real)' : '',
  );

  // PJe Probe host sobe em TODOS os domínios suportados (inclusive Gov.br/Receita/eCarta/SSO)
  probeMod.instalarPjeProbeHost();

  // Roteador Multi-Host (SSO, eCarta, Receita/Gov, SISBAJUD, SIMBA/BCB, AUD, SISCONDJ/SIF, não-PJe)
  if (rotearHostExterno(APP_VERSION)) return;

  // Workers específicos de rotas dentro do PJe (fora ou dentro do SPA)
  roboMod.instalarReceptorRefreshEscaninho();
  roboMod.iniciarMonitorLimpezaMandados();
  if (path.includes('/argos/home-servidor/processos/')) {
    void argosMod.iniciarWorkerAbaArgos();
  }

  let gruposAcoes = carregarCatalogoUsuario();
  let catalogoPipeline = pipelineApi.montarCatalogoPipeline(gruposAcoes);
  let mapaAcoes = indexarAcoes(gruposAcoes);
  let shadowRef: ShadowRoot | undefined;
  let fecharModalRef: (() => void) | undefined;
  let registrarStatusRoboRef: ((rotinaId: string, msg: string) => void) | undefined;

  const atualizarEstadoCatalogo = (novosGrupos: typeof gruposAcoes): void => {
    gruposAcoes = novosGrupos;
    catalogoPipeline = pipelineApi.montarCatalogoPipeline(gruposAcoes);
    mapaAcoes = indexarAcoes(gruposAcoes);
  };

  const executor = criarExecutorAcoesApp({
    getCatalogoPipeline: () => catalogoPipeline,
    getMapaAcoes: () => mapaAcoes,
    getGruposAcoes: () => gruposAcoes,
    getShadow: () => shadowRef,
    getFecharModal: () => fecharModalRef,
  });

  registrarTodosModulosERotinas({
    getShadow: () => shadowRef,
    getFecharModal: () => fecharModalRef,
    getGrupos: () => gruposAcoes,
    getCatalogoPipeline: () => catalogoPipeline,
    executarAcaoPorId: executor.executarAcaoPorId,
    executarAcaoPorNomeOuChave: executor.executarAcaoPorNomeOuChave,
    executarRetificacaoDireta: executor.executarRetificacaoDireta,
    atualizarStatusRobo: (rotinaId, msg) => registrarStatusRoboRef?.(rotinaId, msg),
  });

  const modal = montarModalShell({
    registry: moduleRegistry,
    gruposAcoes,
    versaoAtual: APP_VERSION,
    onBuscarAtualizacao: (o) =>
      verificarEAplicarAtualizacaoRoboPje(APP_VERSION, { ...o, notificar: mostrarToast }),
    obterContexto: () => ({
      idProcesso: extrairIdProcessoDaUrl(),
      origem: 'modal',
    }),
    onCatalogoAlterado: (novosGrupos) => {
      atualizarEstadoCatalogo(novosGrupos);
      salvarCatalogoUsuario(gruposAcoes);
      mostrarToast('Catálogo salvo.', { tipo: 'sucesso', duracaoMs: 2200 });
    },
    onResetarCatalogo: () => {
      if (!confirm('Restaurar o catálogo padrão do RoboPJE?')) return;
      atualizarEstadoCatalogo(resetarCatalogoUsuario());
      modal.atualizarGrupos(gruposAcoes);
      mostrarToast('↺ Catálogo restaurado para o padrão.', { tipo: 'sucesso', duracaoMs: 2600 });
    },
    onLimparRascunhos: async (ctx) => {
      const status = await executor.limparRascunhosProcesso(ctx);
      if (status === 'limpo' || status === 'cancelado_conclusao') {
        modal.atualizarRascunhosDetectados([]);
      } else if (status === 'substituido' && ctx.idProcesso) {
        setTimeout(() => {
          if (ctx.idProcesso) revalidarRascunhos(ctx.idProcesso);
        }, 1200);
      }
    },
    onAssinarRascunhos: async (ctx, rascunhos) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo para assinar rascunhos.', { tipo: 'aviso' });
        return;
      }
      const res = await roboMod.assinarRascunhosDetectados(ctx.idProcesso, rascunhos, {
        client: pjeClientPadrao,
      });
      mostrarToast(res.resumo, {
        tipo: res.falhas.length > 0 ? 'aviso' : 'sucesso',
        duracaoMs: 4200,
      });
      // Remove imediatamente categorias já concluídas via API (ex.: ato judicial enviado para "Assinar")
      const categoriasConcluidasApi = new Set(
        res.executados.filter((e) => e.ok && e.modo === 'api').map((e) => e.categoria),
      );
      if (categoriasConcluidasApi.size > 0) {
        modal.atualizarRascunhosDetectados(
          roboMod
            .filtrarRascunhosAssinaveis(rascunhos)
            .filter((r) => !categoriasConcluidasApi.has(r.categoria)),
        );
      }
      // Revalida rascunhos restantes após 1.2s (para refletir envio via API/assinatura)
      setTimeout(() => {
        if (ctx.idProcesso) revalidarRascunhos(ctx.idProcesso);
      }, 1200);
    },
    onAbrirImportador: () => {
      abrirModalImportador({
        catalogoAtual: gruposAcoes,
        shadowRoot: shadowRef,
        onImportar: (novosGrupos, resumo, extras) => {
          atualizarEstadoCatalogo(novosGrupos);
          salvarCatalogoUsuario(gruposAcoes);
          modal.atualizarGrupos(gruposAcoes);
          const vincTxt =
            extras && extras.vinculosImportados > 0
              ? `, ${extras.vinculosImportados} vínculo(s) de módulos`
              : '';
          mostrarToast(
            `📥 Importação concluída: +${resumo.adicionados} adicionada(s), ${resumo.atualizados} atualizada(s), ${resumo.divisoresAdicionados} divisor(es)${vincTxt}.`,
            { tipo: 'sucesso', duracaoMs: 4200 },
          );
        },
      });
    },
    onExportarCatalogo: (atuais) => {
      abrirModalExportador({
        catalogoAtual: atuais,
        shadowRoot: shadowRef,
        onExportado: ({ totalBotoes, copiado }) => {
          mostrarToast(
            copiado
              ? `📋 JSON copiado (${totalBotoes} botão(ões) selecionados).`
              : `📤 JSON exportado (${totalBotoes} botão(ões) selecionados).`,
            { tipo: 'sucesso', duracaoMs: 2800 },
          );
        },
      });
    },
    onAbrirPesquisaF1: () => abrirPesquisaF1Modal(shadowRef),
    onToggleRotina: (rotinaId, ativo) => {
      mostrarToast(
        ativo
          ? `🤖 Rotina "${rotinaId}" LIGADA (executará automaticamente ao abrir processo).`
          : `🤖 Rotina "${rotinaId}" DESLIGADA.`,
        { tipo: ativo ? 'sucesso' : 'info', duracaoMs: 2600 },
      );
    },
    onCtrlClickAcao: executor.executarCtrlClickComunicacao,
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
      return executor.executarAcaoCatalogo(acao, ctx.idProcesso);
    },
  });

  shadowRef = modal.shadow;
  fecharModalRef = modal.fechar;
  registrarStatusRoboRef = modal.registrarStatusRobo;

  const revalidarRascunhos = iniciarMonitorSpaPje({
    modal,
    executarAcaoPorNomeOuChave: executor.executarAcaoPorNomeOuChave,
  });

  audMod.iniciarWorkerBaixarPautaNaPagina();
  iniciarBotaoTrocarJuizNaMinuta();

  // Exposição controlada no sandbox (não expõe `client` nem segredos)
  (window as unknown as Record<string, unknown>).RoboPJE = {
    version: APP_VERSION,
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
