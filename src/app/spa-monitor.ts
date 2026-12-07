import { FaseProcessual } from '@/core/config/acoes-schema';
import { extrairIdProcessoDaUrl, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import * as processoApi from '@/pje-api/processo';
import * as pecApi from '@/pje-api/pec';
import * as atalhosMod from '@/modules/atalhos';
import * as audMod from '@/modules/aud';
import * as infojudMod from '@/modules/infojud';
import * as processoMod from '@/modules/processo';
import * as roboMod from '@/robo';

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
}

export interface OpcoesMonitorSpaPje {
  modal: SpaMonitorModalHandle;
  executarAcaoPorNomeOuChave: (chave: string, idProcesso: number) => Promise<unknown>;
}

export function iniciarMonitorSpaPje({
  modal,
  executarAcaoPorNomeOuChave,
}: OpcoesMonitorSpaPje): void {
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
}
