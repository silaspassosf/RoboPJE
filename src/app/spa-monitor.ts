import { instalarBotaoAtualizarTarefaDetalhe } from '@/adapters/dom/botao-atualizar-tarefa';
import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { criarExecutorAcaoCatalogo } from '@/robo/peticao/coletor-executor';
import { FaseProcessual } from '@/core/config/acoes-schema';
import { extrairIdProcessoDaUrl, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { moduleRegistry } from '@/core/registry/modules';
import * as anexarApi from '@/pje-api/anexar';
import * as despachoApi from '@/pje-api/despacho';
import * as processoApi from '@/pje-api/processo';
import * as pecApi from '@/pje-api/pec';
import * as atalhosMod from '@/modules/atalhos';
import * as audMod from '@/modules/aud';
import * as escaninhoMod from '@/modules/escaninho';
import * as infojudMod from '@/modules/infojud';
import * as modelosUiMod from '@/modules/modelos/variaveis-ui';
import * as processoMod from '@/modules/processo';
import { resolverChaveAcaoRobo } from '@/app/executor-acoes';
import * as roboMod from '@/robo';
import type { ItemRascunhoTimeline } from '@/robo/regras-extras';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export function normalizarFasePje(labelFase?: string | null): FaseProcessual {
  const n = normalizarTexto(labelFase ?? '');
  if (!n) return 'todas';
  if (n.includes('conhec')) return 'conhecimento';
  if (n.includes('liquid')) return 'liquidacao';
  if (n.includes('exec')) return 'execucao';
  return 'todas';
}

export interface SpaMonitorModalHandle {
  definirFaseAtual: (fase: FaseProcessual) => void;
  registrarStatusRobo: (rotinaId: string, msg: string) => void;
  atualizarRascunhosDetectados?: (itens: ItemRascunhoTimeline[]) => void;
}

export interface OpcoesMonitorSpaPje {
  modal: SpaMonitorModalHandle;
  executarAcaoPorNomeOuChave: (chave: string, idProcesso: number) => Promise<unknown>;
}

export function iniciarMonitorSpaPje({
  modal,
  executarAcaoPorNomeOuChave,
}: OpcoesMonitorSpaPje): (idProcesso: number) => void {
  const rota = () => `${location.pathname}${location.search}`;
  let ultimaRotaProcessada = '';
  let timerAutoRobo: ReturnType<typeof setTimeout> | null = null;
  let timerRota: ReturnType<typeof setTimeout> | null = null;
  let geracao = 0;
  let leituraFase: AbortController | undefined;
  let leituraRascunhos: AbortController | undefined;
  let limparAutoAssinatura: (() => void) | undefined;
  let controleMarcadorAud: audMod.ControleMarcadorDiaAud | undefined;
  let controleFiltrosEscaninho: escaninhoMod.ControleFiltrosEscaninho | undefined;
  let controleBotaoAnalisarPet: roboMod.ControleBotaoAnalisarPeticoes | undefined;
  let controleBotaoAtualizarTarefa: ReturnType<typeof instalarBotaoAtualizarTarefaDetalhe> | undefined;

  // Tanto a entrada na rota quanto a revalidação pós-assinatura publicam pelo listener.
  function revalidarRascunhos(id: number): void {
    if (extrairIdProcessoDaUrl() !== id || ultimaRotaProcessada !== rota()) return;
    leituraRascunhos?.abort();
    leituraRascunhos = new AbortController();
    const { signal } = leituraRascunhos;
    const vigente = () => !signal.aborted && ultimaRotaProcessada === rota() && extrairIdProcessoDaUrl() === id;
    void roboMod.executarReconhecerRascunhoTimeline(id, pjeClientPadrao, {
      abrirAba: false,
      signal,
      podeNotificar: vigente,
    }).catch(() => undefined);
  }

  // Mantém o botão flutuante "✍️ Assinar Rascunhos" sincronizado sempre que a regra detectar rascunhos
  roboMod.registrarListenerRascunhosDetectados((idProcEvento, itens) => {
    const idAtual = extrairIdProcessoDaUrl();
    if (idAtual && Number(idAtual) === Number(idProcEvento)) {
      modal.atualizarRascunhosDetectados?.(itens);
    }
  });

  function reagirRotaPje(): void {
    const rotaAtual = rota();
    if (rotaAtual === ultimaRotaProcessada) return;
    ultimaRotaProcessada = rotaAtual;
    const versao = ++geracao;
    leituraFase?.abort();
    leituraFase = undefined;
    leituraRascunhos?.abort();
    leituraRascunhos = undefined;
    limparAutoAssinatura?.();
    limparAutoAssinatura = undefined;
    if (timerAutoRobo !== null) clearTimeout(timerAutoRobo);
    timerAutoRobo = null;

    const p = location.pathname.toLowerCase();

    if (escaninhoMod.ehRotaEscaninhoPeticoes(p)) {
      controleFiltrosEscaninho = escaninhoMod.instalarFiltrosSalvosEscaninho();
    } else {
      controleFiltrosEscaninho?.desconectar();
      controleFiltrosEscaninho = undefined;
    }

    if (modelosUiMod.ehRotaEdicaoModelos(p)) {
      modelosUiMod.iniciarBarraVariaveisModelos();
    } else {
      modelosUiMod.pararBarraVariaveisModelos();
    }

    if (p.includes('/obrigacao-pagar/')) {
      void processoMod.iniciarAutomacaoObrigacaoPagar();
    }

    if (p.includes('/comunicacoesprocessuais/minutas')) {
      const idMinuta = extrairIdProcessoDaUrl();
      if (idMinuta) {
        limparAutoAssinatura = pecApi.iniciarAutoAssinaturaPecNaPagina({
          idProcesso: idMinuta,
          onDisparado: () => {
            mostrarToast('✍️ Assinatura das minutas PEC disparada automaticamente.', {
              tipo: 'sucesso',
              duracaoMs: 3000,
            });
          },
        });
        // Hidrata "Elaboração de ato agrupado" com o rascunho salvo (ou reconstruído das
        // minutas temporárias) — equivalente ao sincronizarRota do +pje. Sem isto abre vazio.
        void pecApi
          .hidratarAtoAgrupadoPec(idMinuta, pjeClientPadrao)
          .catch(() => undefined);
        pecApi.iniciarVigiaAtoAgrupadoPec(idMinuta);
        pecApi.iniciarListenerMovimentoPosAssinaturaPec({
          idProcesso: idMinuta,
          client: pjeClientPadrao,
          onAguardando: (pend) => {
            mostrarToast(
              `⏳ Após assinar, o processo será movido automaticamente para "${pend.destino}".`,
              { tipo: 'info', duracaoMs: 4500 },
            );
          },
          onMovido: (res, pend) => {
            mostrarToast(
              `✅ Assinatura detectada — processo movido para "${res.para || pend.destino}".`,
              { tipo: 'sucesso', duracaoMs: 4500 },
            );
          },
          onErro: (msg, pend) => {
            mostrarToast(
              `⚠️ Assinatura detectada, mas falhou ao mover para "${pend.destino}": ${msg}`,
              { tipo: 'erro', duracaoMs: 6000 },
            );
          },
        });
      }
      infojudMod.iniciarWorkerMinutasInfojud();
      atalhosMod.iniciarSeletorRapidoTribunal();
    } else {
      pecApi.pararListenerMovimentoPosAssinaturaPec();
      pecApi.pararVigiaAtoAgrupadoPec();
    }

    const idProc = extrairIdProcessoDaUrl();
    if (idProc && p.includes('/documento/anexar')) {
      limparAutoAssinatura = anexarApi.iniciarAutoAssinaturaAnexarNaPagina({
        idProcesso: idProc,
        onDisparado: () => {
          mostrarToast('✍️ Assinatura da certidão/documento disparada automaticamente.', {
            tipo: 'sucesso',
            duracaoMs: 3000,
          });
        },
      });
    }

    if (idProc && p.includes('/tarefa/') && p.includes('/assinar')) {
      limparAutoAssinatura = despachoApi.iniciarAutoAssinaturaAtoJudicialNaPagina({
        idProcesso: idProc,
        onDisparado: () => {
          mostrarToast('✍️ Assinatura do ato judicial disparada automaticamente.', {
            tipo: 'sucesso',
            duracaoMs: 3000,
          });
        },
      });
    }

    // Detecta rascunhos não assinados silenciosamente nas rotas do processo para exibir o botão flutuante
    const emRotaProcesso =
      Boolean(idProc) &&
      (p.includes('/detalhe') ||
        p.includes('/comunicacoesprocessuais/minutas') ||
        p.includes('/documento/anexar') ||
        p.includes('/tarefa/'));
    if (emRotaProcesso && idProc) {
      revalidarRascunhos(idProc);
    } else {
      modal.atualizarRascunhosDetectados?.([]);
    }

    if (idProc && p.includes('/detalhe')) {
      controleMarcadorAud = audMod.instalarMarcadorDiaAudienciaDetalhe();
      controleBotaoAnalisarPet?.desconectar();
      controleBotaoAtualizarTarefa?.desconectar();
      controleBotaoAtualizarTarefa = instalarBotaoAtualizarTarefaDetalhe({
        idProcesso: idProc,
        onExecutar: async (pid) => {
          const feitos = await atualizarDomParcial(['timeline', 'tarefa'], pid, pjeClientPadrao);
          if (!feitos.some((f) => f.startsWith('tarefa:'))) {
            throw new Error('Tarefa não atualizada');
          }
          return feitos;
        },
      });
      controleBotaoAnalisarPet = roboMod.instalarBotaoAnalisarPeticoesTimeline({
        idProcesso: idProc,
        onExecutar: async (pid) => {
          const modPet = moduleRegistry.obter('robo_peticao');
          if (!modPet) {
            mostrarToast('⚠️ Rotina de Petições indisponível no momento.', { tipo: 'aviso' });
            return { ok: false, motivo: 'modulo_indisponivel' };
          }
          const res = await modPet.executar({ idProcesso: pid, origem: 'atalho' });
          const executouAlgo =
            !res ||
            typeof res !== 'object' ||
            !('casou' in res) ||
            Boolean((res as { casou?: boolean; executada?: boolean }).casou) ||
            Boolean((res as { executada?: boolean }).executada);
          if (executouAlgo) {
            await atualizarDomParcial(
              ['timeline', 'gigsAtividades', 'gigsComentarios', 'cabecalho', 'tarefa'],
              pid,
              pjeClientPadrao,
            ).catch(() => undefined);
          }
          revalidarRascunhos(pid);
          return res;
        },
      });
      roboMod.sincronizarBotoesLimparPeticoesTimeline(idProc, pjeClientPadrao, (res) => {
        if (!res.ok) {
          mostrarToast(`⚠️ Limpeza escaninho: ${res.erro ?? 'falha'}`, { tipo: 'aviso' });
        } else if (res.idsRemovidos.length > 0) {
          mostrarToast(
            `🧹 ${res.idsRemovidos.length} petição(ões) removida(s) do escaninho.`,
            { tipo: 'sucesso', duracaoMs: 3000 },
          );
        } else {
          mostrarToast('🧹 Nenhuma petição deste processo no escaninho.', {
            tipo: 'info',
            duracaoMs: 2200,
          });
        }
      });

      const detalheVigente = () =>
        versao === geracao && rotaAtual === rota() && extrairIdProcessoDaUrl() === idProc;

      // Auto-detecta fase do processo para filtrar o Bloco 1 automaticamente
      leituraFase = new AbortController();
      void processoApi
        .obterDadosProcesso(idProc, pjeClientPadrao, leituraFase.signal, { cacheTtlMs: 3000 })
        .then((dados) => {
          if (!detalheVigente()) return;
          const fase = normalizarFasePje(dados?.labelFaseProcessual ?? dados?.faseProcessual);
          if (fase !== 'todas') {
            modal.definirFaseAtual(fase);
          }
        })
        .catch(() => {
          // silencioso
        });

      // Disparo automático do Robô (600ms após abrir /detalhe), respeitando toggles ON/OFF
      timerAutoRobo = setTimeout(() => {
        timerAutoRobo = null;
        if (!detalheVigente()) return;
        void roboMod.executarRegrasAoAbrir({
          idProcesso: idProc,
          client: pjeClientPadrao,
          executarAcaoNome: async (acaoRef, ctxExec) => {
            if (
              acaoRef &&
              typeof acaoRef === 'object' &&
              'origem' in acaoRef &&
              (acaoRef as roboMod.AcaoRegraPeticao).origem === 'modulo'
            ) {
              const res = await criarExecutorAcaoCatalogo(pjeClientPadrao)(
                acaoRef as roboMod.AcaoRegraPeticao,
                ctxExec,
              );
              void atualizarDomParcial(
                ['timeline', 'gigsAtividades', 'gigsComentarios', 'cabecalho', 'tarefa', 'postits'],
                ctxExec.idProcesso,
                pjeClientPadrao,
              ).catch(() => undefined);
              return res;
            }
            const chave = resolverChaveAcaoRobo(acaoRef);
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
    } else {
      controleMarcadorAud?.desconectar?.();
      controleMarcadorAud = undefined;
      controleBotaoAnalisarPet?.desconectar?.();
      controleBotaoAnalisarPet = undefined;
      controleBotaoAtualizarTarefa?.desconectar();
      controleBotaoAtualizarTarefa = undefined;
      roboMod.pararSincronizacaoLimparPeticoesTimeline?.();
    }
  }

  function agendarReacaoRota(): void {
    if (timerRota !== null) clearTimeout(timerRota);
    timerRota = setTimeout(() => {
      timerRota = null;
      reagirRotaPje();
    }, 80);
  }

  // Intercepta navegação SPA Angular
  const origPushState = history.pushState.bind(history);
  history.pushState = function (...args: Parameters<History['pushState']>) {
    const ret = origPushState(...args);
    agendarReacaoRota();
    return ret;
  };
  const origReplaceState = history.replaceState.bind(history);
  history.replaceState = function (...args: Parameters<History['replaceState']>) {
    const ret = origReplaceState(...args);
    agendarReacaoRota();
    return ret;
  };
  window.addEventListener('popstate', agendarReacaoRota);
  reagirRotaPje();
  return revalidarRascunhos;
}
