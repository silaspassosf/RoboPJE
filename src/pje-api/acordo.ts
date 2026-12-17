import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterTarefaMaisRecente, transitarParaDestino } from '@/pje-api/movimentos';
import { normalizarCompacto } from '@/pje-api/processo';

export interface AcordoJudicialItem {
  idAcordoJudicial: number;
  dataAcordo?: string;
  dataVencimento?: string;
  valorTotal?: number;
  situacaoAcordo?: string;
  codigoAcordoJudicialTipo?: string;
}

export interface AcordoObrigacaoPagar {
  idAcordoObrigacaoPagar: number;
  dataVencimento?: string;
  tipoRubrica?: {
    id?: number;
    codigo?: number;
    descricao?: string;
    elementoDominio?: {
      id?: number;
      valor?: string;
      codigo?: string;
    };
    categoria?: string;
  };
  valor?: number;
  cumprida?: boolean;
  dispensada?: boolean;
  devedorObrigacaoPagar?: string;
  [k: string]: unknown;
}

export interface AcordoObrigacaoFazer {
  cumprida?: boolean;
  dispensada?: boolean;
  [k: string]: unknown;
}

export interface ResultadoRegistroCustasAcordo {
  temAcordo: boolean;
  idAcordo?: number;
  custasRegistradas: boolean;
  todasCumpridas: boolean;
  pendentes: number;
}

export function ehRubricaCustas(obrigacao: AcordoObrigacaoPagar): boolean {
  const rub = obrigacao.tipoRubrica;
  if (!rub) return false;
  if (Number(rub.codigo) === 45) return true;
  if (String(rub.elementoDominio?.codigo ?? '') === '7164') return true;
  const desc = normalizarCompacto(rub.descricao ?? rub.elementoDominio?.valor ?? '');
  return desc.includes('custas');
}

/**
 * Registra o cumprimento da(s) rubrica(s) de Custas no último acordo judicial via API:
 * 1) `GET /acordos?ultimoAcordo=true&calcularValorTotalAcordo=true&codigoAcordoJudicialTipo=A`
 * 2) `GET /acordos/id/{id}/obrigacoespagar` + `/obrigacoesfazer`
 * 3) Se houver Custas pendentes: transita para tarefa 462 (`Aguardando cumprimento de acordo`),
 *    adquire lock `PUT /tarefas/462/` e envia `PATCH .../obrigacoespagar/cumprimento` +
 *    `PATCH .../obrigacoesfazer/cumprimento` marcando `cumprida: true` apenas nas Custas.
 * 4) Retorna se todas as obrigações do acordo estão cumpridas/dispensadas.
 */
export async function registrarCustasAcordo(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoRegistroCustasAcordo> {
  const vazio: ResultadoRegistroCustasAcordo = {
    temAcordo: false,
    custasRegistradas: false,
    todasCumpridas: false,
    pendentes: 0,
  };
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;

  let acordos: AcordoJudicialItem[] = [];
  try {
    const rAc = await client.request<AcordoJudicialItem[]>(
      `${base}/acordos`,
      {
        params: {
          ultimoAcordo: true,
          calcularValorTotalAcordo: true,
          codigoAcordoJudicialTipo: 'A',
        },
      },
    );
    if (Array.isArray(rAc.data)) acordos = rAc.data;
  } catch {
    return vazio;
  }

  const acordo = acordos[0];
  if (!acordo?.idAcordoJudicial) return vazio;

  const idAcordo = Number(acordo.idAcordoJudicial);
  const codTipo = String(acordo.codigoAcordoJudicialTipo || 'A');

  const [rPag, rFaz] = await Promise.all([
    client
      .request<AcordoObrigacaoPagar[]>(`${base}/acordos/id/${idAcordo}/obrigacoespagar`)
      .catch(() => ({ data: [] as AcordoObrigacaoPagar[] })),
    client
      .request<AcordoObrigacaoFazer[]>(`${base}/acordos/id/${idAcordo}/obrigacoesfazer`)
      .catch(() => ({ data: [] as AcordoObrigacaoFazer[] })),
  ]);

  let obPagar = Array.isArray(rPag.data) ? rPag.data : [];
  const obFazer = Array.isArray(rFaz.data) ? rFaz.data : [];

  const temCustasPendentes = obPagar.some(
    (o) => ehRubricaCustas(o) && !o.cumprida && !o.dispensada,
  );
  let custasRegistradas = false;

  if (temCustasPendentes) {
    const tarefaAtual = await obterTarefaMaisRecente(idProcesso, client).catch(() => null);
    if (Number(tarefaAtual?.idTarefa ?? 0) !== 462) {
      await transitarParaDestino(idProcesso, 'Aguardando cumprimento de acordo', client).catch(
        () => undefined,
      );
    }

    await client
      .request(`${base}/tarefas/462/`, {
        method: 'PUT',
        body: { idProcesso: Number(idProcesso) },
      })
      .catch(() => undefined);

    const payloadPagar = obPagar.map((o) =>
      ehRubricaCustas(o) && !o.dispensada ? { ...o, cumprida: true } : { ...o },
    );

    await client.request(
      `${base}/acordos/id/${idAcordo}/obrigacoespagar/cumprimento`,
      {
        method: 'PATCH',
        params: { codigoAcordoJudicialTipo: codTipo },
        body: payloadPagar,
      },
    );

    await client
      .request(`${base}/acordos/id/${idAcordo}/obrigacoesfazer/cumprimento`, {
        method: 'PATCH',
        body: obFazer,
      })
      .catch(() => undefined);

    obPagar = payloadPagar;
    custasRegistradas = true;
  }

  const pendPagar = obPagar.filter((o) => !o.cumprida && !o.dispensada).length;
  const pendFazer = obFazer.filter((o) => !o.cumprida && !o.dispensada).length;
  const pendentes = pendPagar + pendFazer;

  return {
    temAcordo: true,
    idAcordo,
    custasRegistradas,
    todasCumpridas: pendentes === 0 && (obPagar.length > 0 || obFazer.length > 0),
    pendentes,
  };
}
