import { AcaoBotaoItem, FaseProcessual, GrupoAcoes } from '@/core/config/acoes-schema';
import {
  carregarCatalogoUsuario,
  resetarCatalogoUsuario,
  salvarCatalogoUsuario,
} from '@/core/config/catalogo-padrao';
import { extrairIdProcessoDaUrl, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { moduleRegistry } from '@/core/registry/modules';
import {
  EscopoRefreshDom,
  armarRefreshAoVoltarFoco,
  atualizarDomParcial,
} from '@/adapters/dom/pje-refresh';
import * as processoApi from '@/pje-api/processo';
import * as pecApi from '@/pje-api/pec';
import * as pipelineApi from '@/pje-api/pipeline';
import * as alvaraMod from '@/modules/alvara';
import * as argosMod from '@/modules/argos';
import * as atalhosMod from '@/modules/atalhos';
import * as audMod from '@/modules/aud';
import * as cartaMod from '@/modules/carta';
import * as hcalcMod from '@/modules/hcalc';
import * as infojudMod from '@/modules/infojud';
import * as pdfMod from '@/modules/pdf/compress';
import * as pesquisaF1Mod from '@/modules/pesquisa-f1';
import * as probeMod from '@/modules/probe';
import * as processoMod from '@/modules/processo';
import * as retificarMod from '@/modules/retificar';
import * as simbaMod from '@/modules/simba';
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
import {
  abrirModalAnexarPdf,
  abrirModalEscolherDestinatarios,
  abrirModalEscolherModoModelo,
  abrirOuAdicionarCtrlComunicacao,
} from '@/ui/modais-operacionais';
import { montarModalShell } from '@/ui/modal-shell';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';

const APP_VERSION = '2.0.0-alpha.30';

const MAPA_MODO_RETIFICAR: Record<string, ModoRetificarModal> = {
  retif_excluir_partes: 'excluir',
  retif_incluir_pf: 'incluir_pf',
  retif_incluir_pj: 'incluir_pj',
  retif_incluir_uniao: 'incluir_uniao',
  retif_incluir_mpt: 'incluir_mpt',
};

const ESCOPOS_REFRESH_VALIDOS = new Set<EscopoRefreshDom>([
  'timeline',
  'cabecalho',
  'tarefa',
  'gigsAtividades',
  'gigsComentarios',
]);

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

function abrirUrlSegura(url: string, novaAba = true): void {
  const limpa = String(url ?? '').trim();
  if (!limpa) return;
  const permitida = limpa.startsWith('/') || limpa.startsWith(`${location.origin}/`);
  if (!permitida) return;
  if (novaAba) {
    window.open(limpa, '_blank', 'noopener,noreferrer');
  } else {
    location.href = limpa;
  }
}

function abrirPesquisaF1Modal(shadowRoot?: ShadowRoot): void {
  const selecao = (window.getSelection?.()?.toString() ?? '').trim();
  abrirModalPesquisaF1({
    client: pjeClientPadrao,
    termoInicial: selecao,
    autoAbrirUnico: true,
    validarSelecaoInicial: true,
    shadowRoot,
    onSelecionar: (item, opcoes) => {
      if (item.id) {
        abrirUrlSegura(
          `${location.origin}/pjekz/processo/${item.id}/detalhe`,
          opcoes?.novaAba ?? true,
        );
      } else {
        mostrarToast(`Processo ${item.numero} sem ID interno disponível.`, { tipo: 'aviso' });
      }
    },
  });
}

function normalizarFasePje(labelFase?: string | null): FaseProcessual {
  const n = normalizarTexto(labelFase ?? '');
  if (!n) return 'todas';
  if (n.includes('conhec')) return 'conhecimento';
  if (n.includes('liquid')) return 'liquidacao';
  if (n.includes('exec')) return 'execucao';
  return 'todas';
}

function filtrarEscoposRefresh(escopos: readonly string[]): EscopoRefreshDom[] {
  const unicos = new Set<EscopoRefreshDom>();
  for (const e of escopos) {
    if (ESCOPOS_REFRESH_VALIDOS.has(e as EscopoRefreshDom)) {
      unicos.add(e as EscopoRefreshDom);
    }
  }
  return [...unicos];
}

function ehHostSuportado(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h.endsWith('.jus.br')) return true;
  if (h === 'cav.receita.fazenda.gov.br' || h.endsWith('.receita.fazenda.gov.br')) return true;
  if (h.endsWith('.acesso.gov.br')) return true;
  if (h === 'simba-novo.redejt' || h === 'www3.bcb.gov.br') return true;
  return false;
}

function ehRotaAud(): boolean {
  const h = location.hostname.toLowerCase();
  const p = location.pathname.toLowerCase();
  return h.startsWith('aud.') || p === '/aud' || p.startsWith('/aud/');
}

function ehHostSisbajud(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'sisbajud.pdpj.jus.br' || h === 'sisbajud.cnj.jus.br';
}

function ehHostSimbaOuBcb(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'simba-novo.redejt' || h === 'www3.bcb.gov.br';
}

function ehHostEcarta(hostname: string, pathname: string): boolean {
  return (
    hostname.toLowerCase().includes('aplicacoes1.trt') &&
    pathname.toLowerCase().includes('/ecarta-web/')
  );
}

function ehHostSsoOtp(hostname: string, pathname: string): boolean {
  return hostname.toLowerCase() === 'sso.cloud.pje.jus.br' && pathname.toLowerCase().startsWith('/auth');
}

function ehHostReceitaOuGov(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.endsWith('.receita.fazenda.gov.br') || h.endsWith('.acesso.gov.br');
}

function ehHostPjePrincipal(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return /^(pje|pje1g|pje2g)[a-z0-9.-]*\.jus\.br$/.test(h);
}

interface HelpersExecucaoMain {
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

function registrarModulosERotinas(helpers: HelpersExecucaoMain): void {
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
  const modAlvara = moduleRegistry.obter('alvara');
  if (modAlvara) {
    modAlvara.nome = 'Alvará';
    modAlvara.labelPrincipal = '⚖️ Elaborar Alvará';
  }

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
  const modHcalc = moduleRegistry.obter('hcalc');
  if (modHcalc) {
    modHcalc.nome = 'Cálculos';
    modHcalc.labelPrincipal = '🧮 Homologação';
    modHcalc.acoesSecundarias = [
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
    ];
  }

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
  const modArgos = moduleRegistry.obter('argos');
  if (modArgos) {
    modArgos.ocultarBotaoPrincipal = true;
    modArgos.acoesSecundarias = [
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
    ];
  }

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
  const modSisb = moduleRegistry.obter('sisbajud');
  if (modSisb) {
    modSisb.labelPrincipal = '📊 Séries';
  }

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
  const modAud = moduleRegistry.obter('aud');
  if (modAud) {
    modAud.ocultarBotaoPrincipal = true;
    modAud.acoesSecundarias = [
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
    ];
  }

  // 7) Pesquisa F1/F2 (registrada para Busca Global Ctrl+K + botão solto)
  pesquisaF1Mod.registrarModuloPesquisaF1(moduleRegistry, {
    onAbrirPesquisa: () => abrirPesquisaF1Modal(getShadow()),
  });
  const modF1 = moduleRegistry.obter('pesquisa_f1');
  if (modF1) {
    modF1.semCategoria = true;
    modF1.labelPrincipal = '🔎 Pesquisa Rápida (F2)';
  }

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
  const executorAcaoRobo: roboMod.ExecutorAcaoNome = async (acaoRef, ctxExec) => {
    const refObj = acaoRef as unknown as Record<string, unknown>;
    const chave =
      typeof acaoRef === 'string'
        ? acaoRef
        : refObj.categoria && refObj.nome
          ? `${String(refObj.categoria)}|${String(refObj.nome)}`
          : refObj.aba && refObj.nome
            ? `${String(refObj.aba)}|${String(refObj.nome)}`
            : String(refObj.nome ?? refObj.acao ?? refObj.id ?? '');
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
        mostrarToast('🧹 Nenhuma petição deste processo no escaninho.', {
          tipo: 'info',
          duracaoMs: 2200,
        });
      }
    },
  });
}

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

  // ── Roteador Multi-Host ─────────────────────────────────────────────────────
  if (ehHostSsoOtp(host, path)) {
    atalhosMod.iniciarBarraOtpSso();
    return;
  }

  if (ehHostEcarta(host, path)) {
    cartaMod.iniciarModuloEcarta();
    return;
  }

  if (ehHostReceitaOuGov(host)) {
    if (host === 'cav.receita.fazenda.gov.br' && path.includes('/decjuiz/')) {
      void infojudMod.executarWorkerAbaEcac();
    }
    return;
  }

  if (ehHostSisbajud(host)) {
    sisbajudMod.iniciarModoHostSisbajud();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: APP_VERSION,
      modo: 'sisbajud',
      ui: { mostrarToast },
    };
    return;
  }

  if (ehHostSimbaOuBcb(host)) {
    simbaMod.iniciarModoSimbaExterno();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: APP_VERSION,
      modo: 'simba',
      ui: { mostrarToast },
    };
    return;
  }

  // Ambiente /aud (audiência ao vivo): sobe apenas o assistente dedicado em Shadow DOM
  if (emAud) {
    const painelAud = audMod.montarPainelAudTempoReal();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: APP_VERSION,
      modo: 'aud',
      ui: { painelAud, mostrarToast },
    };
    return;
  }

  // Ambiente SISCONDJ (alvaraeletronico/siscondj) ou SIF (/sif): sobe o Painel 2 (dock + automação)
  if (alvaraMod.ehPaginaSiscondj() || alvaraMod.ehPaginaSif()) {
    alvaraMod.iniciarModoAlvaraExterno();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: APP_VERSION,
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

  // Se for subdomínio .jus.br desconhecido que não é PJe principal, não monta o shell PJe
  if (!ehHostPjePrincipal(host)) {
    return;
  }

  // Workers específicos de rotas dentro do PJe (fora ou dentro do SPA)
  roboMod.instalarReceptorRefreshEscaninho();
  if (path.includes('/argos/home-servidor/processos/')) {
    void argosMod.iniciarWorkerAbaArgos();
  }

  let gruposAcoes = carregarCatalogoUsuario();
  let catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
  let mapaAcoes = indexarAcoes(gruposAcoes);
  let shadowRef: ShadowRoot | undefined;
  let fecharModalRef: (() => void) | undefined;
  let registrarStatusRoboRef: ((rotinaId: string, msg: string) => void) | undefined;

  async function executarRetificacaoDireta(
    acaoId: string,
    idProcesso: number,
  ): Promise<pipelineApi.ResultadoAcaoPipeline> {
    if (acaoId === 'retif_incluir_uniao') {
      const res = await retificarMod.incluirUniaoInss(idProcesso, pjeClientPadrao);
      const msg = res.jaExistia
        ? `${res.nome} já constava na autuação.`
        : `${res.nome} incluído(a) como Terceiro Interessado.`;
      await atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
      mostrarToast(`🏛️ ${msg}`, { tipo: 'sucesso' });
      return { ok: true, acao: 'incluir_uniao', aviso: msg };
    }

    if (acaoId === 'retif_incluir_mpt') {
      const res = await retificarMod.incluirMptTerceiro(idProcesso, pjeClientPadrao);
      const msg = res.jaExistia
        ? `${res.nome} já constava na autuação.`
        : `${res.nome} incluído(a) como Terceiro Interessado.`;
      await atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
      mostrarToast(`⚖️ ${msg}`, { tipo: 'sucesso' });
      return { ok: true, acao: 'incluir_mpt', aviso: msg };
    }

    const modoRetif = MAPA_MODO_RETIFICAR[acaoId];
    if (!modoRetif) {
      throw new Error(`Ação de retificação desconhecida: ${acaoId}`);
    }

    abrirModalRetificar({
      idProcesso,
      modoInicial: modoRetif,
      client: pjeClientPadrao,
      shadowRoot: shadowRef,
      onConcluido: (resumo) => {
        void atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
        mostrarToast(resumo, { tipo: 'sucesso' });
      },
    });
    return { ok: true, acao: acaoId };
  }

  function construirCallbacksPipeline(): pipelineApi.CallbacksPipelineOndas {
    return {
      selecionarPdf: async (ctx) => {
        const res = await abrirModalAnexarPdf({
          titulo: ctx.tituloAcao,
          tipo: ctx.tipo,
          descricao: ctx.descricao,
          sigilo:
            typeof ctx.sigilo === 'boolean'
              ? ctx.sigilo
                ? 'sim'
                : 'nao'
              : ctx.sigilo,
          shadowRoot: shadowRef,
        });
        if (!res) return { cancelado: true };
        return {
          conteudoBase64: res.conteudoBase64,
          nomeArquivo: res.nomeArquivo,
          tamanho: res.tamanho,
          tipo: ctx.tipo,
          descricao: ctx.descricao,
          sigilo: ctx.sigilo,
        };
      },
      selecionarDestinatarios: async (partes, ctx) => {
        const lista = await abrirModalEscolherDestinatarios({
          partes,
          titulo: ctx.titulo || 'Escolher Destinatários',
          permitirEscolhaMeio: ctx.permitirEscolhaMeio,
          forcarCorreiosPadrao: ctx.forcarCorreiosPadrao,
          shadowRoot: shadowRef,
        });
        if (!lista) return null;
        return lista;
      },
      escolherModoModelo: async (titulo) => {
        const modo = await abrirModalEscolherModoModelo({
          titulo,
          shadowRoot: shadowRef,
        });
        if (!modo) return null;
        if (modo === 'anexar_final') return 'com_conclusao';
        return 'sem_conclusao';
      },
      executarRetificar: async (acaoRetif, idProcesso) =>
        executarRetificacaoDireta(acaoRetif, idProcesso),
      executarModulo: async (moduloId, idProcesso) => {
        const n = normalizarTexto(moduloId);
        if (n.includes('argos') && n.includes('poupa')) {
          await argosMod.executarArgosPoupa({ idProcesso, shadowRoot: shadowRef });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('argos')) {
          await argosMod.executarArgosNovo({ idProcesso, shadowRoot: shadowRef });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('infojud')) {
          infojudMod.abrirModalInfojud({ idProcesso, shadowRoot: shadowRef });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('check')) {
          await processoMod.executarCheckProcesso({ idProcesso, client: pjeClientPadrao });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('alvara')) {
          await alvaraMod.elaborarAlvaraNoPje({
            idProcesso,
            client: pjeClientPadrao,
            fecharModalPrincipal: fecharModalRef,
          });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('hcalc') || n.includes('calculo')) {
          await hcalcMod.executarHcalcNoPje({ idProcesso, client: pjeClientPadrao });
          return { ok: true, acao: moduloId };
        }
        const mod = moduleRegistry.obter(moduloId);
        if (!mod) {
          throw new Error(`Módulo "${moduloId}" não encontrado para execução via vínculo.`);
        }
        await mod.executar({ idProcesso, origem: 'robo' });
        return { ok: true, acao: moduloId };
      },
    };
  }

  async function executarAcaoCatalogo(acao: AcaoBotaoItem, idProcesso: number): Promise<unknown> {
    if (acao.id in MAPA_MODO_RETIFICAR) {
      return executarRetificacaoDireta(acao.id, idProcesso);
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
        idProcesso,
        categoria: acao.categoria,
        cfg,
        catalogo: catalogoPipeline,
        client: pjeClientPadrao,
        ...construirCallbacksPipeline(),
      });

      const escoposDom = filtrarEscoposRefresh(res.escoposRefresh);

      if (res.temFecharPagina) {
        card.setEtapa('exec', 'concluido', 'Fechando aba...');
        card.finalizar(true, `✅ ${acao.nome} concluída.`);
        setTimeout(() => window.close(), 350);
        return res;
      }

      if (res.jaAtualizouTudo) {
        card.setEtapa('exec', 'concluido', 'Recarregando página...');
        card.finalizar(true, `✅ ${acao.nome} concluída.`);
        setTimeout(() => location.reload(), 300);
        return res;
      }

      if (escoposDom.length > 0) {
        void atualizarDomParcial(escoposDom, idProcesso, pjeClientPadrao);
      }

      if (res.urlConferenciaFinal) {
        abrirUrlSegura(res.urlConferenciaFinal, true);
        armarRefreshAoVoltarFoco(
          escoposDom.length > 0 ? escoposDom : ['timeline', 'cabecalho', 'tarefa'],
          idProcesso,
          pjeClientPadrao,
        );
      }

      card.setEtapa('exec', 'concluido', `${res.resultados.length} passo(s)`);
      card.finalizar(true, `✅ ${acao.nome} concluída via API.`);

      if (roboMod.estaLimpezaEscaninhoAtiva()) {
        void roboMod
          .limparPeticoesDoProcessoNoEscaninho(idProcesso, pjeClientPadrao)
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
  }

  async function executarAcaoPorNomeOuChave(chave: string, idProcesso: number): Promise<unknown> {
    const partesChave = chave.includes('|') ? chave.split('|') : ['', chave];
    const tipoVinculo = (partesChave[0] ?? '').trim();
    const nomeAlvo = (partesChave.slice(1).join('|') || chave).trim();
    const passo = tipoVinculo
      ? pipelineApi.acharAcaoNoCatalogo(catalogoPipeline, tipoVinculo, nomeAlvo)
      : null;
    if (passo) {
      const acaoPorId =
        typeof passo.cfg.id === 'string' ? mapaAcoes.get(passo.cfg.id) : undefined;
      if (acaoPorId) {
        return executarAcaoCatalogo(acaoPorId, idProcesso);
      }
      return pipelineApi.executarPipelineOndas({
        idProcesso,
        categoria: passo.categoria,
        cfg: passo.cfg,
        catalogo: catalogoPipeline,
        client: pjeClientPadrao,
        ...construirCallbacksPipeline(),
      });
    }

    const alvoNorm = normalizarTexto(chave);
    for (const acao of mapaAcoes.values()) {
      if (normalizarTexto(acao.nome) === alvoNorm || normalizarTexto(acao.id) === alvoNorm) {
        return executarAcaoCatalogo(acao, idProcesso);
      }
    }

    throw new Error(`Ação "${chave}" não encontrada no catálogo.`);
  }

  const helpersMain: HelpersExecucaoMain = {
    getShadow: () => shadowRef,
    getFecharModal: () => fecharModalRef,
    getGrupos: () => gruposAcoes,
    getCatalogoPipeline: () => catalogoPipeline,
    executarAcaoPorId: async (acaoId, idProcesso) => {
      const acao = mapaAcoes.get(acaoId);
      if (!acao) throw new Error(`Ação "${acaoId}" não encontrada.`);
      return executarAcaoCatalogo(acao, idProcesso);
    },
    executarAcaoPorNomeOuChave,
    executarRetificacaoDireta,
    atualizarStatusRobo: (rotinaId, msg) => registrarStatusRoboRef?.(rotinaId, msg),
  };

  registrarModulosERotinas(helpersMain);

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
    onResetarCatalogo: () => {
      if (!confirm('Restaurar o catálogo padrão do RoboPJE?')) return;
      gruposAcoes = resetarCatalogoUsuario();
      catalogoPipeline = montarCatalogoPipeline(gruposAcoes);
      mapaAcoes = indexarAcoes(gruposAcoes);
      modal.atualizarGrupos(gruposAcoes);
      mostrarToast('↺ Catálogo restaurado para o padrão.', { tipo: 'sucesso', duracaoMs: 2600 });
    },
    onLimparRascunhos: async (ctx) => {
      if (!ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para limpar rascunhos.', { tipo: 'aviso' });
        return;
      }
      if (!confirm('Remover rascunhos/minutas pendentes da timeline deste processo?')) return;
      const res = await processoApi.limparRascunhosTimeline(ctx.idProcesso, pjeClientPadrao);
      pecApi.limparRascunhosLocaisAtoAgrupado(ctx.idProcesso);
      await atualizarDomParcial(['timeline'], ctx.idProcesso, pjeClientPadrao);
      const qtdFalhas = res.falhas.length;
      mostrarToast(
        `🧹 ${res.removidos} rascunho(s) removido(s)${qtdFalhas > 0 ? ` (${qtdFalhas} falha(s))` : ''}.`,
        { tipo: qtdFalhas > 0 ? 'aviso' : 'sucesso', duracaoMs: 3200 },
      );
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
      mostrarToast('📤 Catálogo exportado em JSON (formato RoboPJE v3).', {
        tipo: 'sucesso',
        duracaoMs: 2600,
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
    onCtrlClickAcao: async (acaoId, ctx) => {
      const acao = mapaAcoes.get(acaoId);
      if (!acao || !ctx.idProcesso) {
        mostrarToast('Abra um processo em /detalhe para usar Ctrl+Clique em comunicação.', {
          tipo: 'aviso',
        });
        return;
      }
      if (acao.categoria !== 'comunicacao') {
        await executarAcaoCatalogo(acao, ctx.idProcesso);
        return;
      }
      await abrirOuAdicionarCtrlComunicacao({
        acao: {
          id: acao.id,
          nome: acao.nome,
          cor: acao.cor,
          payload: acao.payload,
        },
        idProcesso: ctx.idProcesso,
        client: pjeClientPadrao,
        shadowRoot: shadowRef,
        onExecutarLote: async (itens) => {
          const card = criarCardProgresso(`📨 Lote Ctrl+Clique (${itens.length})`, [
            { id: 'lote', rotulo: 'Expedindo comunicações via API...' },
          ]);
          card.setEtapa('lote', 'executando');
          try {
            for (const it of itens) {
              const ac = it.acao.id ? mapaAcoes.get(it.acao.id) : undefined;
              if (!ac) continue;
              const cfg: pipelineApi.ConfigAcaoPipeline = {
                id: ac.id,
                nm_botao: ac.nome,
                nome: ac.nome,
                acaoTipo: ac.categoria,
                ...ac.payload,
                destinatariosPreSelecionados: it.destinatarios,
              };
              await pipelineApi.executarPipelineOndas({
                idProcesso: ctx.idProcesso!,
                categoria: ac.categoria,
                cfg,
                catalogo: catalogoPipeline,
                client: pjeClientPadrao,
                ...construirCallbacksPipeline(),
              });
            }
            await atualizarDomParcial(
              ['timeline', 'cabecalho', 'gigsAtividades'],
              ctx.idProcesso!,
              pjeClientPadrao,
            );
            card.setEtapa('lote', 'concluido', `${itens.length} ação(ões)`);
            card.finalizar(true, `✅ Lote Ctrl+Clique concluído (${itens.length}).`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            card.setEtapa('lote', 'erro', msg);
            card.finalizar(false, `❌ ${msg}`);
            throw err;
          }
        },
      });
    },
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
      return executarAcaoCatalogo(acao, ctx.idProcesso);
    },
  });

  shadowRef = modal.shadow;
  fecharModalRef = modal.fechar;
  registrarStatusRoboRef = modal.registrarStatusRobo;

  // ── Monitor SPA: rotas auxiliares + detecção automática de fase + Robô ao abrir ──
  let ultimaRotaProcessada = '';
  let timerAutoRobo: ReturnType<typeof setTimeout> | null = null;

  function reagirRotaPje(): void {
    const rotaAtual = `${location.pathname}${location.search}`;
    if (rotaAtual === ultimaRotaProcessada) return;
    ultimaRotaProcessada = rotaAtual;

    const p = location.pathname.toLowerCase();

    if (p.includes('/obrigacao-pagar/')) {
      void processoMod.iniciarAutomacaoObrigacaoPagar();
    }

    if (p.includes('/comunicacoesprocessuais/minutas')) {
      const idMinuta = extrairIdProcessoDaUrl();
      if (idMinuta) {
        pecApi.iniciarVigiaAtoAgrupadoPec(idMinuta);
      }
      infojudMod.iniciarWorkerMinutasInfojud();
      atalhosMod.iniciarSeletorRapidoTribunal();
    }

    if (p.includes('/painel/global')) {
      atalhosMod.injetarBotaoLivresPainelGlobal();
    }

    const idProc = extrairIdProcessoDaUrl();
    if (idProc && p.includes('/detalhe')) {
      audMod.instalarMarcadorDiaAudienciaDetalhe();

      // Auto-detecta fase do processo para filtrar o Bloco 1 automaticamente
      void processoApi
        .obterDadosProcesso(idProc, pjeClientPadrao)
        .then((dados) => {
          const fase = normalizarFasePje(dados?.labelFaseProcessual ?? dados?.faseProcessual);
          if (fase !== 'todas') {
            modal.definirFaseAtual(fase);
          }
        })
        .catch(() => {
          // silencioso
        });

      // Disparo automático do Robô (600ms após abrir /detalhe), respeitando toggles ON/OFF
      if (timerAutoRobo) clearTimeout(timerAutoRobo);
      timerAutoRobo = setTimeout(() => {
        void roboMod.executarRegrasAoAbrir({
          idProcesso: idProc,
          client: pjeClientPadrao,
          executarAcaoNome: async (acaoRef, ctxExec) => {
            const refObj = acaoRef as unknown as Record<string, unknown>;
            const chave =
              typeof acaoRef === 'string'
                ? acaoRef
                : refObj.categoria && refObj.nome
                  ? `${String(refObj.categoria)}|${String(refObj.nome)}`
                  : refObj.aba && refObj.nome
                    ? `${String(refObj.aba)}|${String(refObj.nome)}`
                    : String(refObj.nome ?? refObj.acao ?? refObj.id ?? '');
            return executarAcaoPorNomeOuChave(chave, ctxExec.idProcesso);
          },
          marcarAudiencia: async (idP) => {
            const res = await audMod.marcarAudienciaApi(idP, {}, pjeClientPadrao);
            const dataIso = res?.diaIso
              ? `${res.diaIso}T${res.horarioInicial || '09:00'}:00`
              : undefined;
            return {
              dataInicio: dataIso,
              data: res?.diaBr ?? dataIso,
              dataAudiencia: dataIso,
            };
          },
          onStatus: (rotinaId, msg) => modal.registrarStatusRobo(rotinaId, msg),
          pathname: location.pathname,
        });
      }, 600);
    }
  }

  // Intercepta navegação SPA Angular
  const origPushState = history.pushState.bind(history);
  history.pushState = function (...args: Parameters<History['pushState']>) {
    const ret = origPushState(...args);
    setTimeout(reagirRotaPje, 80);
    return ret;
  };
  const origReplaceState = history.replaceState.bind(history);
  history.replaceState = function (...args: Parameters<History['replaceState']>) {
    const ret = origReplaceState(...args);
    setTimeout(reagirRotaPje, 80);
    return ret;
  };
  window.addEventListener('popstate', () => setTimeout(reagirRotaPje, 80));
  reagirRotaPje();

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
