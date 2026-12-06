import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';

export interface DecisaoConferenciaInput {
  enviadoParaAssinatura: boolean;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
}

export interface TarefaVistaResposta {
  idTarefa?: number;
  nomeTarefa?: string;
  caminhoRecursoTarefa?: string;
}

function interpretarSim(valor: unknown): boolean {
  if (typeof valor === 'boolean') return valor;
  const s = String(valor ?? '').trim().toLowerCase();
  return s === 'sim' || s === 'true' || s === '1' || s === 's';
}

/**
 * Regra pura de abertura de aba pós-salvo no despacho:
 * - Quando já enviado para assinatura via POST /conclusao/vista, NÃO abre aba DOM por padrão
 *   (só abre se `abrirConferencia` for explicitamente verdadeiro/'sim').
 * - Quando apenas minutado (sem envio p/ assinatura), abre por padrão salvo se `abrirConferencia` for false/'nao'.
 */
export function resolverAberturaConferencia(input: DecisaoConferenciaInput): boolean {
  const temValorExplicito =
    input.abrirConferencia !== undefined && String(input.abrirConferencia).trim() !== '';

  if (input.enviadoParaAssinatura) {
    return temValorExplicito ? interpretarSim(input.abrirConferencia) : false;
  }
  return temValorExplicito ? interpretarSim(input.abrirConferencia) : true;
}

export async function enviarMinutaParaAssinatura(
  idProcesso: number,
  idTarefa: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaVistaResposta> {
  const res = await client.request<TarefaVistaResposta>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas/${idTarefa}/conclusao/vista`,
    { method: 'POST' },
  );
  return res.data ?? {};
}
