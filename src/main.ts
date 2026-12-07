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
import * as audMod from '@/modules/aud';
import * as hcalcMod from '@/modules/hcalc';
import * as infojudMod from '@/modules/infojud';
import * as probeMod from '@/modules/probe';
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

function registrarModulosERotinas(
  getShadow: () => ShadowRoot | undefined,
  getFecharModal: () => (() => void) | undefined,
): void {
  // Bloco 2 — Módulos (apenas nome do grupo + botões, sem descrições)
  // 1) Processo: Check / Débito / Infojud
  moduleRegistry.registrar({
    id: 'processo',
    bloco: 'modulo',
    nome: 'Processo',
    icone: '📋',
    descricao: '',
    cor: '#1d4ed8',
    ocultarBotaoPrincipal: true,
    tags: ['processo', 'check', 'debito', 'infojud', 'decjuiz', 'ecac', 'endereco'],
    executar: (ctx) => {
      infojudMod.abrirModalInfojud({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
        onCertidaoJuntada: () => {
          void atualizarTelaParcial(['timeline']);
        },
      });
    },
    acoesSecundarias: [
      {
        id: 'processo_check',
        label: '🔎 Check',
        executar: (ctx) => {
          const w = window as unknown as { executarCheck?: () => void };
          if (typeof w.executarCheck === 'function') {
            w.executarCheck();
          } else {
            mostrarToast(
              ctx.idProcesso
                ? `Check pronto para o processo #${ctx.idProcesso}.`
                : 'Abra um processo em /detalhe para executar Check.',
              { tipo: ctx.idProcesso ? 'info' : 'aviso' },
            );
          }
        },
      },
      {
        id: 'processo_debito',
        label: '💰 Débito',
        executar: (ctx) => {
          const w = window as unknown as { PjeRegistrarDebito?: { executar?: () => void } };
          if (typeof w.PjeRegistrarDebito?.executar === 'function') {
            w.PjeRegistrarDebito.executar();
          } else {
            mostrarToast(
              ctx.idProcesso
                ? `Registro de débito pronto para o processo #${ctx.idProcesso}.`
                : 'Abra um processo em /detalhe para registrar débito.',
              { tipo: ctx.idProcesso ? 'info' : 'aviso' },
            );
          }
        },
      },
      {
        id: 'processo_infojud',
        label: '🏛️ Infojud',
        executar: (ctx) => {
          infojudMod.abrirModalInfojud({
            idProcesso: ctx.idProcesso,
            shadowRoot: getShadow(),
            onCertidaoJuntada: () => {
              void atualizarTelaParcial(['timeline']);
            },
          });
        },
      },
    ],
  });

  // 2) Alvará (Elaboração completa: coleta + Painel 1 + SISCON + SISCONDJ/SIF + Painel 2)
  alvaraMod.registrarModuloAlvara(moduleRegistry, {
    onElaborarAlvara: (ctx) =>
      alvaraMod.elaborarAlvaraNoPje({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
        fecharModalPrincipal: getFecharModal(),
      }),
    onConsultarContasSiscon: (ctx) => {
      alvaraMod.abrirModalSisconContas({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
      });
    },
    onConsultarSaldoSiscondj: (ctx) =>
      alvaraMod.consultarECopiarSaldoSiscondj({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
      }),
  });
  const modAlvara = moduleRegistry.obter('alvara');
  if (modAlvara) {
    modAlvara.nome = 'Alvará';
    modAlvara.labelPrincipal = '⚖️ Elaborar Alvará';
  }

  // 3) Cálculos (apenas botão Homologação)
  hcalcMod.registrarModuloHcalc(moduleRegistry, {
    onAbrir: (ctx) => {
      mostrarToast(
        ctx.idProcesso
          ? `Homologação de Cálculos pronta para o processo #${ctx.idProcesso}.`
          : 'Abra um processo para iniciar a homologação de cálculos.',
        { tipo: ctx.idProcesso ? 'info' : 'aviso' },
      );
    },
  });
  const modHcalc = moduleRegistry.obter('hcalc');
  if (modHcalc) {
    modHcalc.nome = 'Cálculos';
    modHcalc.labelPrincipal = '🧮 Homologação';
  }

  // 4) Argos (Novo e Poupa)
  moduleRegistry.registrar({
    id: 'argos',
    bloco: 'modulo',
    nome: 'Argos',
    icone: '🔍',
    descricao: '',
    cor: '#6d28d9',
    ocultarBotaoPrincipal: true,
    tags: ['argos', 'novo', 'poupa', 'convenios', 'renajud', 'infojud', 'arisp', 'patrimonial'],
    executar: (ctx) => {
      mostrarToast(
        ctx.idProcesso ? `Argos Poupa acionado (#${ctx.idProcesso}).` : 'Abra um processo para consultar Argos.',
        { tipo: 'info' },
      );
    },
    acoesSecundarias: [
      {
        id: 'argos_novo',
        label: '⚖️ Novo',
        executar: (ctx) => {
          const w = window as unknown as { executarArgos?: () => void };
          if (typeof w.executarArgos === 'function') {
            w.executarArgos();
          } else {
            mostrarToast(
              ctx.idProcesso ? `Argos Novo acionado (#${ctx.idProcesso}).` : 'Abra um processo para nova ordem Argos.',
              { tipo: ctx.idProcesso ? 'info' : 'aviso' },
            );
          }
        },
      },
      {
        id: 'argos_poupa',
        label: '♻️ Poupa',
        executar: (ctx) => {
          const w = window as unknown as { executarArgosPoupa?: () => void };
          if (typeof w.executarArgosPoupa === 'function') {
            w.executarArgosPoupa();
          } else {
            mostrarToast(
              ctx.idProcesso ? `Argos Poupa acionado (#${ctx.idProcesso}).` : 'Abra um processo para consultar Argos Poupa.',
              { tipo: ctx.idProcesso ? 'info' : 'aviso' },
            );
          }
        },
      },
    ],
  });

  // 5) Probe no final de Módulos, sem categoria
  probeMod.registrarModuloProbe(moduleRegistry, {
    onAtivar: () => {
      probeMod.ativarPjeProbe();
      mostrarToast('📡 PJe Probe ativado (botão flutuante disponível).', {
        tipo: 'sucesso',
        duracaoMs: 2400,
      });
    },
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
    onLimpezaAlterada: (ativo) => {
      mostrarToast(
        ativo
          ? '🧹 Limpeza automática do escaninho HABILITADA (apaga petições do processo e atualiza o escaninho).'
          : '🧹 Limpeza automática do escaninho DESABILITADA.',
        { tipo: ativo ? 'sucesso' : 'info', duracaoMs: 3200 },
      );
    },
    onLimpezaExecutada: (res) => {
      if (!res.ok) {
        mostrarToast(`⚠️ Limpeza escaninho: ${res.erro ?? 'falha'}`, { tipo: 'aviso' });
      } else if (res.idsRemovidos.length > 0) {
        mostrarToast(
          `🧹 ${res.idsRemovidos.length} petição(ões) removida(s) do escaninho (aba atualizada).`,
          { tipo: 'sucesso', duracaoMs: 3000 },
        );
      } else {
        mostrarToast('🧹 Nenhuma petição deste processo no escaninho.', { tipo: 'info', duracaoMs: 2200 });
      }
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
  console.info('[RoboPJE] v2.0.0-alpha.29 iniciado em', location.hostname, emAud ? '(modo AUD Tempo Real)' : '');
  probeMod.instalarPjeProbeHost();
  roboMod.instalarReceptorRefreshEscaninho();

  // Ambiente /aud (audiência ao vivo): sobe apenas o assistente dedicado em Shadow DOM
  if (emAud) {
    const painelAud = audMod.montarPainelAudTempoReal();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: '2.0.0-alpha.29',
      modo: 'aud',
      ui: { painelAud, mostrarToast },
    };
    return;
  }

  // Ambiente SISCONDJ (alvaraeletronico/siscondj) ou SIF (/sif): sobe o Painel 2 (dock + automação)
  if (alvaraMod.ehPaginaSiscondj() || alvaraMod.ehPaginaSif()) {
    alvaraMod.iniciarModoAlvaraExterno();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: '2.0.0-alpha.29',
      modo: alvaraMod.ehPaginaSif() ? 'sif' : 'siscondj',
      alvara: {
        montarDock: alvaraMod.montarDockAlvara,
        executarPreenchimentoSiscondj: alvaraMod.executarPreenchimentoSiscondj,
        executarPreenchimentoSif: alvaraMod.executarPreenchimentoSif,
        carregarEstado: alvaraMod.carregarEstadoAlvara,
      },
      ui: { mostrarToast },
    };
    return;
  }

  let gruposAcoes = carregarCatalogoUsuario();
  let catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
  let mapaAcoes = indexarAcoes(gruposAcoes);
  let shadowRef: ShadowRoot | undefined;
  let fecharModalRef: (() => void) | undefined;

  registrarModulosERotinas(
    () => shadowRef,
    () => fecharModalRef,
  );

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

        if (roboMod.estaLimpezaEscaninhoAtiva()) {
          void roboMod
            .limparPeticoesDoProcessoNoEscaninho(ctx.idProcesso, pjeClientPadrao)
            .then((limp) => {
              if (limp.ok && limp.idsRemovidos.length > 0) {
                mostrarToast(
                  `🧹 ${limp.idsRemovidos.length} petição(ões) removida(s) do escaninho.`,
                  { tipo: 'sucesso', duracaoMs: 2600 },
                );
              }
            })
            .catch(() => {
              // não interrompe a ação principal
            });
        }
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
  fecharModalRef = modal.fechar;

  // Exposição mínima no sandbox (não expõe `client` nem `bridge` para evitar acesso indevido a segredos/XSRF)
  (window as unknown as Record<string, unknown>).RoboPJE = {
    version: '2.0.0-alpha.29',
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
