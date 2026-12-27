import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { extrairLista } from '@/pje-api/processo';

export const DIAS_SEMANA_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;

export type NomeDiaSemanaPt = (typeof DIAS_SEMANA_PT)[number];
export type SiglaDiaSemanaPt = 'dom' | 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab';
export type GrupoPautaAudiencia = 'seg/ter/sex' | 'qua/qui' | 'fim_de_semana';

const SIGLAS_DIA_SEMANA: readonly SiglaDiaSemanaPt[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

export interface InfoDiaSemanaAudiencia {
  diaNumero: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  nome: NomeDiaSemanaPt;
  sigla: SiglaDiaSemanaPt;
  dataIso: string;
  dataBr: string;
  grupoPauta: GrupoPautaAudiencia;
  ehSegTerSex: boolean;
  ehQuaQui: boolean;
}

export interface AudienciaProcesso {
  id: number;
  dataInicio: string;
  dataFim: string;
  tipo: string;
  status: string;
  sala: string;
  diaSemana: InfoDiaSemanaAudiencia | null;
  bruto: Record<string, unknown>;
}

/**
 * Extrai a data (de `Date`, `dd/mm/aaaa`, `dd/mm/aa`, `aaaa-mm-dd`, ISO ou texto de cabeçalho)
 * e retorna o dia da semana + classificação de pauta (`seg/ter/sex` vs `qua/qui` vs `fim_de_semana`).
 */
export function obterDiaSemanaAudiencia(
  dataOuTexto: string | Date | null | undefined,
): InfoDiaSemanaAudiencia | null {
  if (!dataOuTexto) return null;

  let ano = 0;
  let mes = 0;
  let dia = 0;

  if (dataOuTexto instanceof Date) {
    if (Number.isNaN(dataOuTexto.getTime())) return null;
    ano = dataOuTexto.getFullYear();
    mes = dataOuTexto.getMonth() + 1;
    dia = dataOuTexto.getDate();
  } else {
    const texto = String(dataOuTexto).trim();
    const hitIso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(texto);
    if (hitIso?.[1] && hitIso[2] && hitIso[3]) {
      ano = Number(hitIso[1]);
      mes = Number(hitIso[2]);
      dia = Number(hitIso[3]);
    } else {
      const hitBr = /(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/.exec(texto);
      if (hitBr?.[1] && hitBr[2] && hitBr[3]) {
        dia = Number(hitBr[1]);
        mes = Number(hitBr[2]);
        ano = hitBr[3].length === 2 ? Number(`20${hitBr[3]}`) : Number(hitBr[3]);
      }
    }
  }

  if (!ano || !mes || !dia) return null;

  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== ano ||
    dt.getUTCMonth() !== mes - 1 ||
    dt.getUTCDate() !== dia
  ) {
    return null;
  }

  const diaNumero = dt.getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  const nome = DIAS_SEMANA_PT[diaNumero];
  const sigla = SIGLAS_DIA_SEMANA[diaNumero] ?? 'dom';
  const ehSegTerSex = diaNumero === 1 || diaNumero === 2 || diaNumero === 5;
  const ehQuaQui = diaNumero === 3 || diaNumero === 4;
  const grupoPauta: GrupoPautaAudiencia = ehSegTerSex
    ? 'seg/ter/sex'
    : ehQuaQui
      ? 'qua/qui'
      : 'fim_de_semana';

  const dd = String(dia).padStart(2, '0');
  const mm = String(mes).padStart(2, '0');
  const yyyy = String(ano).padStart(4, '0');

  return {
    diaNumero,
    nome,
    sigla,
    dataIso: `${yyyy}-${mm}-${dd}`,
    dataBr: `${dd}/${mm}/${yyyy}`,
    grupoPauta,
    ehSegTerSex,
    ehQuaQui,
  };
}

function normalizarAudienciaItem(raw: Record<string, unknown>): AudienciaProcesso {
  const pautaHorario =
    raw.pautaAudienciaHorario && typeof raw.pautaAudienciaHorario === 'object'
      ? (raw.pautaAudienciaHorario as Record<string, unknown>)
      : {};
  const tipoObj =
    raw.tipo && typeof raw.tipo === 'object' ? (raw.tipo as Record<string, unknown>) : {};
  const salaObj =
    raw.salaAudiencia && typeof raw.salaAudiencia === 'object'
      ? (raw.salaAudiencia as Record<string, unknown>)
      : {};

  const dataInicio = String(
    raw.dataInicio ?? raw.dataHoraInicio ?? pautaHorario.horaInicial ?? raw.data ?? '',
  );
  const dataFim = String(raw.dataFim ?? raw.dataHoraFim ?? pautaHorario.horaFinal ?? '');
  const tipo = String(
    raw.descricaoTipoAudiencia ??
      tipoObj.descricao ??
      (typeof raw.tipo === 'string' ? raw.tipo : '') ??
      '',
  );
  const status = String(raw.status ?? raw.statusDescricao ?? raw.situacao ?? '');
  const sala = String(raw.nomeSala ?? salaObj.nome ?? salaObj.descricao ?? '');

  return {
    id: Number(raw.id ?? pautaHorario.id ?? 0),
    dataInicio,
    dataFim,
    tipo,
    status,
    sala,
    diaSemana: obterDiaSemanaAudiencia(dataInicio),
    bruto: raw,
  };
}

/**
 * Lista as audiências de um processo via API REST (`/pje-comum-api/api/processos/id/{id}/audiencias`),
 * com fallback para `/pje-comum-api/api/pautasaudiencias/audiencias?idProcesso={id}`.
 */
export async function listarAudienciasProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<AudienciaProcesso[]> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('idProcesso inválido para operação de audiência (AUD).');
  }

  let listaBruta: Record<string, unknown>[] = [];
  try {
    const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${pid}/audiencias`);
    listaBruta = extrairLista<Record<string, unknown>>(res.data);
  } catch {
    const resFallback = await client.request<unknown>('/pje-comum-api/api/pautasaudiencias/audiencias', {
      params: { idProcesso: pid },
    });
    listaBruta = extrairLista<Record<string, unknown>>(resFallback.data);
  }

  return listaBruta
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map(normalizarAudienciaItem);
}
