import { GrupoAcoes } from '@/core/config/acoes-schema';
import { extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { ModuloRegistrado, moduleRegistry } from '@/core/registry/modules';
import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import * as processoApi from '@/pje-api/processo';
import * as pecApi from '@/pje-api/pec';
import * as pipelineApi from '@/pje-api/pipeline';
import * as alvaraMod from '@/modules/alvara';
import * as argosMod from '@/modules/argos';
import * as audMod from '@/modules/aud';
import * as auditoriaExecucaoMod from '@/modules/auditoria-execucao';
import * as hcalcMod from '@/modules/hcalc';
import * as infojudMod from '@/modules/infojud';
import * as pdfMod from '@/modules/pdf/compress';
import * as pesquisaF1Mod from '@/modules/pesquisa-f1';
import * as probeMod from '@/modules/probe';
import * as processoMod from '@/modules/processo';
import * as simbaMod from '@/modules/simba';
import * as sisbajudMod from '@/modules/sisbajud';
import * as roboMod from '@/robo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { abrirModalConfigVinculosModulo } from '@/ui/vinculos-modulo-ui';
import { abrirPesquisaF1Modal, resolverChaveAcaoRobo } from '@/app/executor-acoes';

export interface HelpersRegistroModulos {
  getShadow: () => ShadowRoot | undefined;
  getFecharModal: () => (() => void) | undefined;
  getGrupos: () => GrupoAcoes[];
  getCatalogoPipeline: () => pipelineApi.CatalogoPipeline;
  executarAcaoPorId: (acaoId: string, idProcesso: number) => Promise<unknown>;
  executarAcaoPorNomeOuChave: (chave: string, idProcesso: number) => Promise<unknown>;
  executarRetificacaoDireta: (
    acaoId: string,
    idProcesso: number,
  ) => Promise<pipelineApi.ResultadoAcaoPipeline>;
  atualizarStatusRobo: (rotinaId: string, mensagem: string) => void;
}

function ajustarModulo(id: string, patch: Partial<ModuloRegistrado>): void {
  const mod = moduleRegistry.obter(id);
  if (!mod) return;
  Object.assign(mod, patch);
}

export function registrarTodosModulosERotinas(helpers: HelpersRegistroModulos): void {
  const { getShadow, getFecharModal } = helpers;

  // Bloco 2 — Módulos (100% funcionais, zero stubs)

  // 1) Processo: Check / Conferir Alvarás / Edital / Débito / Infojud / Simba / Ajustar PDF / Limpar Cache
  moduleRegistry.registrar({
    id: 'processo',
    bloco: 'modulo',
    nome: 'Processo',
    icone: '📋',
    descricao: '',
    cor: '#1d4ed8',
    ocultarBotaoPrincipal: true,
    tags: [
      'processo',
      'check',
      'alvaras',
      'pgto',
      'edital',
      'ecarta',
      'e-carta',
      'debito',
      'infojud',
      'decjuiz',
      'ecac',
      'endereco',
      'simba',
      'pdf',
      'cache',
    ],
    executar: (ctx) => {
      infojudMod.abrirModalInfojud({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
        onCertidaoJuntada: () => {
          void atualizarDomParcial(['timeline'], ctx.idProcesso ?? undefined, pjeClientPadrao);
        },
      });
    },
    acoesSecundarias: [
      {
        id: 'processo_check',
        label: '🔎 Check',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para executar Check.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await processoMod.executarCheckProcesso({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'processo_pgto',
        label: '💵 Conferir Alvarás',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para conferir alvarás.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await processoMod.executarConferirAlvaras({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'processo_edital',
        label: '📣 Edital',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para listar editais.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await processoMod.executarEditalProcesso({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'processo_ecarta',
        label: '✉️ E-Carta',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para consultar E-Carta.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await processoMod.executarEcartaProcesso({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'processo_debito',
        label: '💰 Débito',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para registrar débito.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await processoMod.executarDebitoProcesso({
            idProcesso: ctx.idProcesso,
          });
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
              void atualizarDomParcial(['timeline'], ctx.idProcesso ?? undefined, pjeClientPadrao);
            },
          });
        },
      },
      {
        id: 'processo_simba',
        label: '🦁 Simba',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para extrair dados do Simba.', {
              tipo: 'aviso',
            });
            return;
          }
          await simbaMod.executarExtracaoSimbaNoPje({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'processo_pdf',
        label: '📎 Ajustar PDF',
        executar: () => {
          pdfMod.executarAjustarPDF(getShadow());
        },
      },
      {
        id: 'processo_limpar_cache',
        label: '🔄 Limpar Cache',
        executar: () => {
          processoApi.limparCacheModelos(pjeClientPadrao);
          processoApi.invalidarCacheTimeline();
          processoMod.invalidarCacheTimelineCheck();
          mostrarToast('🔄 Cache da timeline e modelos invalidado.', {
            tipo: 'sucesso',
            duracaoMs: 2200,
          });
        },
      },
    ],
  });

  // 2) Alvará (Elaboração completa + SISCON + Saldo SISCONDJ com encadeamento Siscon/Parcela)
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
        onPosSaldo: async (statusSaldo) => {
          if (!ctx.idProcesso) return;
          const alvo = statusSaldo === 'com_saldo' ? 'Anexar|Siscon' : 'Despacho|Parcela';
          try {
            await helpers.executarAcaoPorNomeOuChave(alvo, ctx.idProcesso);
          } catch {
            // encadeamento opcional: só dispara se a ação existir no catálogo do usuário
          }
        },
      }),
  });
  ajustarModulo('alvara', {
    nome: 'Alvará',
    labelPrincipal: '⚖️ Elaborar Alvará',
  });

  // 3) Cálculos / HCalc (Homologação real com PDF/Prep/Overlay completo + Limpar Rascunho)
  hcalcMod.registrarModuloHcalc(moduleRegistry, {
    onAbrir: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para iniciar a homologação de cálculos.', {
          tipo: 'aviso',
        });
        return;
      }
      getFecharModal()?.();
      await hcalcMod.executarHcalcNoPje({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
      });
    },
  });
  ajustarModulo('hcalc', {
    nome: 'Cálculos',
    labelPrincipal: '🧮 Homologação',
    acoesSecundarias: [
      {
        id: 'hcalc_limpar_rascunho',
        label: '🗑️ Limpar Rascunho',
        executar: (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo para limpar o rascunho de cálculos.', { tipo: 'aviso' });
            return;
          }
          hcalcMod.limparRascunhoHcalc(ctx.idProcesso);
          mostrarToast(`🗑️ Rascunho HCalc limpo para o processo #${ctx.idProcesso}.`, {
            tipo: 'sucesso',
            duracaoMs: 2400,
          });
        },
      },
    ],
  });

  // 4) Argos (Novo + Poupa reais com endpoint /consulta-tarefas-reaproveitaveis + PDF/modais)
  argosMod.registrarModuloArgos(moduleRegistry, {
    onNovaOrdem: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para nova ordem Argos.', { tipo: 'aviso' });
        return;
      }
      getFecharModal()?.();
      await argosMod.executarArgosNovo({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
      });
    },
    onPoupaConvenios: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para consultar Argos Poupa.', { tipo: 'aviso' });
        return;
      }
      getFecharModal()?.();
      await argosMod.executarArgosPoupa({
        idProcesso: ctx.idProcesso,
        shadowRoot: getShadow(),
      });
    },
  });
  ajustarModulo('argos', {
    ocultarBotaoPrincipal: true,
    acoesSecundarias: [
      {
        id: 'argos_novo',
        label: '⚖️ Novo',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para nova ordem Argos.', { tipo: 'aviso' });
            return;
          }
          getFecharModal()?.();
          await argosMod.executarArgosNovo({
            idProcesso: ctx.idProcesso,
            shadowRoot: getShadow(),
          });
        },
      },
      {
        id: 'argos_poupa',
        label: '♻️ Poupa',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para consultar Argos Poupa.', {
              tipo: 'aviso',
            });
            return;
          }
          getFecharModal()?.();
          await argosMod.executarArgosPoupa({
            idProcesso: ctx.idProcesso,
            shadowRoot: getShadow(),
          });
        },
      },
    ],
  });

  // 4.1) Auditoria de Execução (pesquisas patrimoniais na timeline + GIGS + despacho)
  auditoriaExecucaoMod.registrarModuloAuditoriaExecucao(moduleRegistry, pjeClientPadrao);

  // 5) SISBAJUD (Extrair PDF, Minuta, Séries, Req. Dados — reais)
  sisbajudMod.registrarModuloSisbajud(moduleRegistry, {
    onExtrairPdf: async (ctx) => {
      getFecharModal()?.();
      await sisbajudMod.executarExtrairPdfSisbajud({
        idProcesso: ctx.idProcesso ?? undefined,
        client: pjeClientPadrao,
      });
    },
    onMinuta: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para iniciar minuta SISBAJUD.', {
          tipo: 'aviso',
        });
        return;
      }
      getFecharModal()?.();
      await sisbajudMod.iniciarMinutaSisbajudDoPje({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
      });
    },
    onConsultarSeries: async (ctx) => {
      await sisbajudMod.executarConsultaSeriesSisbajud({
        idProcesso: ctx.idProcesso ?? undefined,
        client: pjeClientPadrao,
      });
    },
    onRequisicaoDados: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para Requisição de Dados SISBAJUD.', {
          tipo: 'aviso',
        });
        return;
      }
      getFecharModal()?.();
      await sisbajudMod.abrirModalRequisicaoDadosSisbajud({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
        shadowRoot: getShadow(),
      });
    },
  });
  ajustarModulo('sisbajud', {
    labelPrincipal: '📊 Séries',
  });

  // 6) AUD (/detalhe: Nova, Ata, Cancelar, Juízo 100% Digital)
  audMod.registrarModuloAud(moduleRegistry, {
    onMarcarAudiencia: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para marcar audiência.', { tipo: 'aviso' });
        return;
      }
      await audMod.executarAudNova({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
      });
      await atualizarDomParcial(['cabecalho'], ctx.idProcesso, pjeClientPadrao);
    },
    onMarcarViaAta: (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para marcar audiência por ata.', {
          tipo: 'aviso',
        });
        return;
      }
      audMod.abrirDialogAudAta({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
        shadowRoot: getShadow(),
      });
    },
    onCancelarAudiencia: (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para cancelar audiência.', { tipo: 'aviso' });
        return;
      }
      audMod.abrirDialogCancelarAud({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
        shadowRoot: getShadow(),
      });
    },
    onAlternarJuizoDigital: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para alternar Juízo 100% Digital.', {
          tipo: 'aviso',
        });
        return;
      }
      await audMod.alternarJuizoDigitalAud({
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
      });
      await atualizarDomParcial(['cabecalho', 'timeline'], ctx.idProcesso, pjeClientPadrao);
    },
  });
  ajustarModulo('aud', {
    ocultarBotaoPrincipal: true,
    acoesSecundarias: [
      {
        id: 'aud_nova',
        label: '📅 Aud: Nova',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para marcar audiência.', { tipo: 'aviso' });
            return;
          }
          await audMod.executarAudNova({ idProcesso: ctx.idProcesso, client: pjeClientPadrao });
          await atualizarDomParcial(['cabecalho'], ctx.idProcesso, pjeClientPadrao);
        },
      },
      {
        id: 'aud_ata',
        label: '📝 Aud: Ata',
        executar: (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para marcar por ata.', { tipo: 'aviso' });
            return;
          }
          audMod.abrirDialogAudAta({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
            shadowRoot: getShadow(),
          });
        },
      },
      {
        id: 'aud_cancelar',
        label: '🚫 Cancelar Aud',
        executar: (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para cancelar audiência.', {
              tipo: 'aviso',
            });
            return;
          }
          audMod.abrirDialogCancelarAud({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
            shadowRoot: getShadow(),
          });
        },
      },
      {
        id: 'aud_juizo_digital',
        label: '💻 Juízo 100% Digital',
        executar: async (ctx) => {
          if (!ctx.idProcesso) {
            mostrarToast('Abra um processo em /detalhe para alternar Juízo 100% Digital.', {
              tipo: 'aviso',
            });
            return;
          }
          await audMod.alternarJuizoDigitalAud({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
          await atualizarDomParcial(['cabecalho', 'timeline'], ctx.idProcesso, pjeClientPadrao);
        },
      },
      {
        id: 'aud_baixar_pauta',
        label: '🖨️ Baixar Pauta',
        executar: async (ctx) => {
          await audMod.executarBaixarPauta({
            idProcesso: ctx.idProcesso,
            client: pjeClientPadrao,
          });
        },
      },
      {
        id: 'aud_config_botoes',
        label: '⚙️ Botões AUD',
        executar: () => {
          abrirModalConfigVinculosModulo({
            moduloId: 'aud',
            tituloModal: '⚙️ AUD — Botões de Gravação e Carta',
            shadowRoot: getShadow(),
          });
        },
      },
    ],
  });

  // 7) Pesquisa F1/F2 (registrada para Busca Global Ctrl+K + botão solto)
  pesquisaF1Mod.registrarModuloPesquisaF1(moduleRegistry, {
    onAbrirPesquisa: () => abrirPesquisaF1Modal(getShadow()),
  });
  ajustarModulo('pesquisa_f1', {
    semCategoria: true,
    labelPrincipal: '🔎 Pesquisa Rápida (F2)',
  });

  // 8) Probe no final de Módulos, sem categoria
  probeMod.registrarModuloProbe(moduleRegistry, {
    onAtivar: () => {
      probeMod.ativarPjeProbe();
      mostrarToast('📡 PJe Probe ativado (botão flutuante disponível).', {
        tipo: 'sucesso',
        duracaoMs: 2400,
      });
    },
  });

  // Bloco 3 — Robô & Rotinas (coletores e executores reais + PEC DOM completo)
  const executorModuloPeticao = roboMod.criarExecutorAcaoCatalogo(pjeClientPadrao);
  const executorAcaoRobo: roboMod.ExecutorAcaoNome = async (acaoRef, ctxExec) => {
    if (
      acaoRef &&
      typeof acaoRef === 'object' &&
      'origem' in acaoRef &&
      (acaoRef as roboMod.AcaoRegraPeticao).origem === 'modulo'
    ) {
      const resMod = await executorModuloPeticao(acaoRef as roboMod.AcaoRegraPeticao, ctxExec);
      void atualizarDomParcial(
        ['timeline', 'gigsAtividades', 'gigsComentarios', 'cabecalho', 'tarefa', 'postits'],
        ctxExec.idProcesso,
        pjeClientPadrao,
      ).catch(() => undefined);
      return resMod;
    }
    const chave = resolverChaveAcaoRobo(acaoRef);
    return helpers.executarAcaoPorNomeOuChave(chave, ctxExec.idProcesso);
  };

  const marcarAudienciaRobo: roboMod.ExecutorMarcarAudiencia = async (idProcesso) => {
    const res = await audMod.marcarAudienciaApi(idProcesso, {}, pjeClientPadrao);
    const dataIso = res?.diaIso ? `${res.diaIso}T${res.horarioInicial || '09:00'}:00` : undefined;
    return {
      dataInicio: dataIso,
      data: res?.diaBr ?? dataIso,
      dataAudiencia: dataIso,
    };
  };

  roboMod.registrarRotinasRobo(moduleRegistry, {
    client: pjeClientPadrao,
    shadowRoot: getShadow,
    executarAcaoNome: executorAcaoRobo,
    marcarAudiencia: marcarAudienciaRobo,
    onStatus: (rotinaId, msg) => helpers.atualizarStatusRobo(rotinaId, msg),
    executarPecDom: async ({ idProcesso, config, destinatariosPreSelecionados, client }) => {
      const cfgAny = config as unknown as Record<string, unknown>;
      const res = await pecApi.executarComunicacaoPec(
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
          comandosEspeciais:
            typeof cfgAny.comandosEspeciais === 'string'
              ? cfgAny.comandosEspeciais
              : typeof cfgAny.comandos_especiais === 'string'
                ? cfgAny.comandos_especiais
                : undefined,
          destinatariosPreSelecionados,
        },
        client,
      );
      await atualizarDomParcial(['gigsComentarios', 'cabecalho', 'timeline'], idProcesso, client);
      return res;
    },
    onLimpezaAlterada: (ativo) => {
      const idProc = extrairIdProcessoDaUrl();
      if (ativo && idProc) {
        roboMod.sincronizarBotoesLimparPeticoesTimeline(idProc, pjeClientPadrao, (res) => {
          if (!res.ok) {
            mostrarToast(`⚠️ Limpeza escaninho: ${res.erro ?? 'falha'}`, { tipo: 'aviso' });
          } else if (res.idsRemovidos.length > 0) {
            mostrarToast(
              `🧹 ${res.idsRemovidos.length} petição(ões) removida(s) do escaninho (aba atualizada).`,
              { tipo: 'sucesso', duracaoMs: 3000 },
            );
          } else {
            mostrarToast('🧹 Nenhuma petição deste processo no escaninho.', {
              tipo: 'info',
              duracaoMs: 2200,
            });
          }
        });
      } else {
        roboMod.removerBotoesLimparPeticoesTimeline();
      }
      mostrarToast(
        ativo
          ? '🧹 Botão "Limpar Petições" HABILITADO ao lado das petições na timeline.'
          : '🧹 Botão "Limpar Petições" DESABILITADO na timeline.',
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
        mostrarToast('🧹 Nenhuma petição deste processo no escaninho.', {
          tipo: 'info',
          duracaoMs: 2200,
        });
      }
    },
    onLimpezaMandadosAlterada: (ativo) => {
      mostrarToast(
        ativo
          ? '🧹 Botão "Limpar Mandado" HABILITADO na timeline e nas linhas do escaninho de mandados.'
          : '🧹 Botão "Limpar Mandado" DESABILITADO.',
        { tipo: ativo ? 'sucesso' : 'info', duracaoMs: 3200 },
      );
    },
    onLimpezaMandadosExecutada: (res) => {
      if (!res.ok) {
        mostrarToast(`⚠️ Limpeza de mandados no escaninho: ${res.erro ?? 'falha'}`, { tipo: 'aviso' });
      } else if (res.idsRemovidos.length > 0) {
        mostrarToast(
          `🧹 ${res.idsRemovidos.length} mandado(s) removido(s) do escaninho.`,
          { tipo: 'sucesso', duracaoMs: 3000 },
        );
      } else {
        mostrarToast('🧹 Nenhum mandado deste processo no escaninho.', {
          tipo: 'info',
          duracaoMs: 2200,
        });
      }
    },
  });
}
