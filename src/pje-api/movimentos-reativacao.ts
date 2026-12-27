import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { resolverIdOrgaoJulgador } from '@/pje-api/gigs';
import { extrairLista, normalizarCompacto, obterTimeline } from '@/pje-api/processo';

export const GIGS_REATIVADO_FALTANTE_OBS = 'xs Abrir chamado - movimento reativado faltante';

export interface VerificacaoMovimentoReativado {
  verificado: boolean;
  encontrado: boolean;
  gigsCriado: boolean;
  idGigsCriado?: number;
}

interface TipoAtividadeGigs {
  id?: number;
  descricao?: string;
  nome?: string;
}

export function formatarDataLocalIso(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

async function criarAtividadeGigsPrazoHoje(
  idProcesso: number,
  observacao: string,
  dataReferencia: Date,
  client: PjeApiClient,
): Promise<number | undefined> {
  const idOrgaoJulgador = await resolverIdOrgaoJulgador(idProcesso, client);

  let tipoAtividadeId = 1;
  try {
    const rt = await client.request<unknown>('/pje-gigs-api/api/tiposatividades');
    const tiposAtiv = extrairLista<TipoAtividadeGigs>(rt.data);
    const alvo =
      tiposAtiv.find((t) => normalizarCompacto(t.descricao ?? t.nome) === 'prazo') ??
      tiposAtiv.find((t) => normalizarCompacto(t.descricao ?? t.nome).includes('prazo')) ??
      tiposAtiv[0];
    if (alvo?.id) {
      tipoAtividadeId = Number(alvo.id);
    }
  } catch {
    // Mantém fallback id = 1
  }

  const hojeIso = dataReferencia.toISOString().slice(0, 10);
  const res = await client.request<{ id?: number }>('/pje-gigs-api/api/atividade', {
    method: 'POST',
    body: {
      idProcesso: Number(idProcesso),
      tipoAtividade: { id: tipoAtividadeId },
      tipoDiaPrazo: 'U',
      observacao,
      destaque: false,
      reabrir: false,
      idOrgaoJulgador,
      dataPrazo: hojeIso,
      dataInicioPrazo: hojeIso,
    },
  });

  return res.data?.id;
}

export async function verificarMovimentoReativadoPosFimsob(
  idProcesso: number,
  opcoes: { atrasoReverificacaoMs?: number; dataReferencia?: Date } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<VerificacaoMovimentoReativado> {
  const agora = opcoes.dataReferencia ?? new Date();
  const atraso = opcoes.atrasoReverificacaoMs ?? 500;

  const checar = async (): Promise<boolean | null> => {
    const itens = await obterTimeline(
      idProcesso,
      { buscarDocumentos: false, buscarMovimentos: true },
      client,
    );
    const hojeLocal = formatarDataLocalIso(agora);
    const hojeUtc = agora.toISOString().slice(0, 10);

    for (let i = 0; i < itens.length; i++) {
      const it = itens[i];
      if (!it || typeof it !== 'object') continue;
      const txt = normalizarCompacto(it.titulo ?? it.descricao ?? it.texto ?? '');
      if (!txt.includes('reativado o processo')) continue;
      const dt = String(it.data ?? it.dataHora ?? it.dataInclusao ?? '').slice(0, 10);
      if (!dt) {
        if (i < 3) return true;
      } else if (dt === hojeLocal || dt === hojeUtc) {
        return true;
      }
    }
    return false;
  };

  try {
    let encontrado = await checar();
    if (encontrado === false) {
      if (atraso > 0) {
        await new Promise((resolve) => setTimeout(resolve, atraso));
      }
      encontrado = await checar();
    }
    if (encontrado === false) {
      const idGigsCriado = await criarAtividadeGigsPrazoHoje(
        idProcesso,
        GIGS_REATIVADO_FALTANTE_OBS,
        agora,
        client,
      );
      return { verificado: true, encontrado: false, gigsCriado: true, idGigsCriado };
    }
    return { verificado: encontrado !== null, encontrado: Boolean(encontrado), gigsCriado: false };
  } catch {
    return { verificado: false, encontrado: false, gigsCriado: false };
  }
}
