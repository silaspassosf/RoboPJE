import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { pjeClientPadrao } from '@/core/http/pje-client';
import * as audMod from '@/modules/aud';
import { criarExecutorAcaoCatalogo } from '@/robo/peticao/coletor-executor';
import type { AcaoRegraPeticao, ExecutorAcaoNome, ExecutorMarcarAudiencia } from '@/robo';
import { resolverChaveAcaoRobo } from '@/app/executor-acoes';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export interface ResultadoLimpezaEscaninhoToast {
  ok: boolean;
  erro?: string;
  idsRemovidos: unknown[];
}

/**
 * Exibe feedback padronizado para limpeza de petições ou mandados no escaninho.
 */
export function notificarResultadoLimpezaEscaninho(
  res: ResultadoLimpezaEscaninhoToast,
  tipo: 'peticao' | 'mandado',
  sufixoSucesso = '',
): void {
  const rotuloErro = tipo === 'peticao' ? 'Limpeza escaninho' : 'Limpeza de mandados no escaninho';
  const rotuloItem = tipo === 'peticao' ? 'petição(ões)' : 'mandado(s)';
  const rotuloVazio =
    tipo === 'peticao'
      ? 'Nenhuma petição deste processo no escaninho.'
      : 'Nenhum mandado deste processo no escaninho.';

  if (!res.ok) {
    mostrarToast(`⚠️ ${rotuloErro}: ${res.erro ?? 'falha'}`, { tipo: 'aviso' });
  } else if (res.idsRemovidos.length > 0) {
    mostrarToast(
      `🧹 ${res.idsRemovidos.length} ${rotuloItem} removida(s) do escaninho${sufixoSucesso}.`,
      { tipo: 'sucesso', duracaoMs: 3000 },
    );
  } else {
    mostrarToast(`🧹 ${rotuloVazio}`, { tipo: 'info', duracaoMs: 2200 });
  }
}

/**
 * Cria o executor unificado de ações chamadas pelo Robô (módulo direto ou ação do catálogo),
 * evitando duplicação entre `registrar-modulos.ts` e `spa-monitor.ts`.
 */
export function criarExecutorAcaoRoboCompartilhado(
  executarAcaoPorNomeOuChave: (chave: string, idProcesso: number) => Promise<unknown>,
): ExecutorAcaoNome {
  return async (acaoRef, ctxExec) => {
    if (
      acaoRef &&
      typeof acaoRef === 'object' &&
      'origem' in acaoRef &&
      (acaoRef as AcaoRegraPeticao).origem === 'modulo'
    ) {
      const resMod = await criarExecutorAcaoCatalogo(pjeClientPadrao)(
        acaoRef as AcaoRegraPeticao,
        ctxExec,
      );
      void atualizarDomParcial(
        ['timeline', 'gigsAtividades', 'gigsComentarios', 'cabecalho', 'tarefa', 'postits'],
        ctxExec.idProcesso,
        pjeClientPadrao,
      ).catch(() => undefined);
      return resMod;
    }
    const chave = resolverChaveAcaoRobo(acaoRef);
    return executarAcaoPorNomeOuChave(chave, ctxExec.idProcesso);
  };
}

/**
 * Adaptador compartilhado para marcação de audiência invocada por rotinas automáticas do Robô.
 */
export const marcarAudienciaRoboPadrao: ExecutorMarcarAudiencia = async (idProcesso) => {
  const res = await audMod.marcarAudienciaApi(idProcesso, {}, pjeClientPadrao);
  const dataIso = res?.diaIso ? `${res.diaIso}T${res.horarioInicial || '09:00'}:00` : undefined;
  return {
    dataInicio: dataIso,
    data: res?.diaBr ?? dataIso,
    dataAudiencia: dataIso,
  };
};
