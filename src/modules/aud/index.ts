import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { extrairLista, normalizarCompacto } from '@/pje-api/processo';

import {
  instalarMarcadorDiaAudienciaDetalhe,
} from './detalhe-badge';
import {
  abrirDialogAudAta,
  abrirDialogCancelarAud,
  alternarJuizoDigitalAud,
  executarAudNova,
} from './marcar-modal';
import { executarBaixarPauta } from './baixar-pauta';

export * from './tempo-real-motor';
export * from './tempo-real-ui';
export * from './detalhe-badge';
export * from './marcar-modal';
export * from './baixar-pauta';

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

export interface SalaAudienciaApi {
  id: number;
  nome?: string;
  descricao?: string;
  [chave: string]: unknown;
}

export interface HorarioVagoAudienciaApi {
  diaUtil?: string;
  horarioInicial?: string;
  horarioFinal?: string;
  idTipoAudiencia?: number;
  descricaoTipoAudiencia?: string;
  [chave: string]: unknown;
}

export interface ResultadoJuizoDigitalAud {
  ok: true;
  alterado: boolean;
  juizoDigital: boolean;
  idProcesso: number;
  processo: Record<string, unknown>;
}

export interface ResultadoCancelarAudiencia {
  ok: true;
  idsCancelados: number[];
  data: unknown;
}

export interface MarcarAudienciaOpcoes {
  idOrgaoJulgador?: number;
  idSalaFisica?: number;
  tipoAudiencia?: string;
  fallbackOrgaoJulgador?: number;
}

export interface ResultadoMarcarAudiencia {
  ok: boolean;
  motivo?: string;
  idAudiencia: number | null;
  is100Original: boolean;
  idSalaFisica: number;
  slot: HorarioVagoAudienciaApi;
  diaIso: string;
  diaBr: string;
  horarioInicial: string;
  horarioFinal: string;
  diaSemana: InfoDiaSemanaAudiencia | null;
  designacao: Record<string, unknown>;
}

export interface DadosAtaAudiencia {
  data: string;
  hora: string;
  tipo: 'Una' | 'Instrução' | 'Julgamento';
  diaSemana: InfoDiaSemanaAudiencia | null;
}

export interface AudHandlers {
  onAbrirAud?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onMarcarAudiencia?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onMarcarViaAta?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onCancelarAudiencia?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onAlternarJuizoDigital?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

interface ProcessoAudApi {
  id?: number;
  juizoDigital?: boolean;
  classeJudicial?: { sigla?: string } | string;
  orgaoJulgador?: { id?: number };
  idOrgaoJulgador?: number;
  processoJT?: Record<string, unknown>;
  [chave: string]: unknown;
}

function validarIdProcessoAud(idProcesso: number): number {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('idProcesso inválido para operação de audiência (AUD).');
  }
  return pid;
}

/**
 * Extrai a data (de `Date`, `dd/mm/aaaa`, `dd/mm/aa`, `aaaa-mm-dd`, ISO ou texto de cabeçalho)
 * e retorna o dia da semana + classificação de pauta (`seg/ter/sex` vs `qua/qui` vs `fim_de_semana`).
 */
export function obterDiaSemanaAudiencia(dataOuTexto: string | Date | null | undefined): InfoDiaSemanaAudiencia | null {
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

  // Constrói em UTC para evitar desvios de fuso horário ao calcular getUTCDay()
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
  const pid = validarIdProcessoAud(idProcesso);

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

/**
 * Altera o sinalizador de Juízo 100% Digital de um processo 100% via API REST
 * (`GET /processos/id/{id}` + `PUT /processos/{id}?alteracaoParcial=true`).
 */
export async function alterarJuizoDigitalAud(
  idProcesso: number,
  valor: boolean,
  opcoes: { lancaMovimento?: boolean } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoJuizoDigitalAud> {
  const pid = validarIdProcessoAud(idProcesso);
  const procRes = await client.request<ProcessoAudApi>(`/pje-comum-api/api/processos/id/${pid}`);
  const proc = procRes.data;
  if (!proc || !proc.id) {
    throw new Error(`Processo ${pid} não encontrado na API.`);
  }

  const desejado = Boolean(valor);
  if (Boolean(proc.juizoDigital) === desejado) {
    return {
      ok: true,
      alterado: false,
      juizoDigital: desejado,
      idProcesso: Number(proc.id),
      processo: proc,
    };
  }

  const payload: ProcessoAudApi = { ...proc, juizoDigital: desejado };
  if (payload.processoJT && typeof payload.processoJT === 'object') {
    payload.processoJT = { ...payload.processoJT, idProcesso: proc.id };
  }

  const params: Record<string, string> = { alteracaoParcial: 'true' };
  if (opcoes.lancaMovimento) {
    params.lancaMovimentoJuizoDigital = 'true';
  }

  await client.request(`/pje-comum-api/api/processos/${proc.id}`, {
    method: 'PUT',
    params,
    body: payload,
  });

  return {
    ok: true,
    alterado: true,
    juizoDigital: desejado,
    idProcesso: Number(proc.id),
    processo: payload,
  };
}

/**
 * Cancela uma ou mais audiências via API REST (`PATCH /pje-comum-api/api/pautasaudiencias/audiencias/cancelamento`).
 */
export async function cancelarAudienciaApi(
  ids: number | ReadonlyArray<number>,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoCancelarAudiencia> {
  const lista = (Array.isArray(ids) ? ids : [ids])
    .map(Number)
    .filter((id) => Number.isFinite(id) && id > 0);
  if (lista.length === 0) {
    throw new Error('Nenhum id de audiência válido informado para cancelamento.');
  }

  const res = await client.request<unknown>('/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento', {
    method: 'PATCH',
    body: lista,
  });

  return {
    ok: true,
    idsCancelados: lista,
    data: res.data,
  };
}

/**
 * Lista salas de audiência vinculadas a um Órgão Julgador via `GET /pje-comum-api/api/salasaudiencias`.
 */
export async function listarSalasAudienciaApi(
  idOrgaoJulgador: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<SalaAudienciaApi[]> {
  const res = await client.request<unknown>('/pje-comum-api/api/salasaudiencias', {
    params: { idOrgaoJulgador: Number(idOrgaoJulgador) },
  });
  return extrairLista<SalaAudienciaApi>(res.data);
}

/**
 * Lista os próximos horários vagos de uma sala de audiência via `GET /pje-comum-api/api/pautasaudiencias/horariosvagos`.
 */
export async function listarHorariosVagosApi(
  idSalaFisica: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<HorarioVagoAudienciaApi[]> {
  const res = await client.request<unknown>('/pje-comum-api/api/pautasaudiencias/horariosvagos', {
    params: { idSalaFisica: Number(idSalaFisica) },
  });
  return extrairLista<HorarioVagoAudienciaApi>(res.data);
}

/**
 * Marca a próxima audiência disponível (Una / Una rito sumaríssimo ou tipo customizado)
 * 100% via API REST, sem abrir `/retificar` nem `/pauta-audiencias`.
 */
export async function marcarAudienciaApi(
  idProcesso: number,
  opcoes: MarcarAudienciaOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoMarcarAudiencia> {
  const pid = validarIdProcessoAud(idProcesso);
  const procRes = await client.request<ProcessoAudApi>(`/pje-comum-api/api/processos/id/${pid}`);
  const proc = procRes.data;
  if (!proc || !proc.id) {
    throw new Error(`Processo ${pid} não encontrado na API.`);
  }

  const is100Original = Boolean(proc.juizoDigital);
  const siglaClasse =
    typeof proc.classeJudicial === 'string'
      ? proc.classeJudicial.toUpperCase()
      : String(proc.classeJudicial?.sigla ?? '').toUpperCase();
  const isAtsum = siglaClasse === 'ATSUM';
  const idOJ = Number(
    opcoes.idOrgaoJulgador ?? proc.orgaoJulgador?.id ?? proc.idOrgaoJulgador ?? opcoes.fallbackOrgaoJulgador ?? 187,
  );

  let idSalaFisica = opcoes.idSalaFisica ? Number(opcoes.idSalaFisica) : 0;
  if (!idSalaFisica) {
    const salas = await listarSalasAudienciaApi(idOJ, client);
    const primeiraSala = salas[0];
    if (!primeiraSala?.id) {
      throw new Error(`Nenhuma sala de audiência encontrada para o OJ ${idOJ}.`);
    }
    idSalaFisica = Number(primeiraSala.id);
  }

  const vagos = await listarHorariosVagosApi(idSalaFisica, client);
  const tipoDesejadoNorm = opcoes.tipoAudiencia ? normalizarTexto(opcoes.tipoAudiencia) : '';

  const slot = tipoDesejadoNorm
    ? vagos.find((v) => normalizarTexto(v.descricaoTipoAudiencia) === tipoDesejadoNorm) ??
      vagos.find((v) => normalizarTexto(v.descricaoTipoAudiencia).includes(tipoDesejadoNorm))
    : isAtsum
      ? vagos.find(
          (v) =>
            normalizarTexto(v.descricaoTipoAudiencia).includes('una') &&
            normalizarTexto(v.descricaoTipoAudiencia).includes('sumar'),
        )
      : vagos.find((v) => normalizarTexto(v.descricaoTipoAudiencia) === 'una');

  if (!slot) {
    throw new Error(
      `Sem horário vago de ${opcoes.tipoAudiencia ?? `Una (${isAtsum ? 'ATSum' : 'ATOrd'})`} na sala ${idSalaFisica}.`,
    );
  }

  const diaIso = String(slot.diaUtil ?? slot.horarioInicial ?? '').slice(0, 10);
  const horarioInicial = String(slot.horarioInicial ?? '').slice(11, 16);
  const horarioFinal = String(slot.horarioFinal ?? '').slice(11, 16);

  const payload = {
    idProcesso: pid,
    idSalaFisica,
    idTipoAudiencia: Number(slot.idTipoAudiencia),
    data: `${diaIso}T00:00:00`,
    horarioInicial,
    horarioFinal,
    buscarProximoHorarioVago: false,
    validarHorario: true,
  };

  const resDes = await client.request<Record<string, unknown>>('/pje-comum-api/api/pautasaudiencias/audiencias', {
    method: 'POST',
    body: payload,
  });
  const designacao = resDes.data && typeof resDes.data === 'object' ? resDes.data : {};
  const diaSemana = obterDiaSemanaAudiencia(diaIso);
  const diaBr = diaSemana?.dataBr ?? diaIso.split('-').reverse().join('/');

  if (designacao.designada || designacao.emAndamento) {
    const motivo = designacao.emAndamento
      ? 'Audiência já em andamento'
      : 'Já existe audiência designada';
    return {
      ok: false,
      motivo,
      idAudiencia: null,
      is100Original,
      idSalaFisica,
      slot,
      diaIso,
      diaBr,
      horarioInicial,
      horarioFinal,
      diaSemana,
      designacao,
    };
  }

  const pautaHorario =
    designacao.pautaAudienciaHorario && typeof designacao.pautaAudienciaHorario === 'object'
      ? (designacao.pautaAudienciaHorario as Record<string, unknown>)
      : {};
  const idAudRaw = designacao.id ?? pautaHorario.id;
  const idAudiencia = idAudRaw !== undefined && idAudRaw !== null && Number.isFinite(Number(idAudRaw))
    ? Number(idAudRaw)
    : null;

  return {
    ok: true,
    idAudiencia,
    is100Original,
    idSalaFisica,
    slot,
    diaIso,
    diaBr,
    horarioInicial,
    horarioFinal,
    diaSemana,
    designacao,
  };
}

/**
 * Extrai data, hora e tipo da próxima audiência designada no texto de uma ata.
 */
export function extrairDadosAtaAudiencia(
  textoRaw: string,
  dataReferencia: Date = new Date(),
): DadosAtaAudiencia | null {
  if (!textoRaw) return null;
  const segmentos = String(textoRaw)
    .split(/[.;]\s*|\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const padraoAlvo = /designa|julgamento|encerramento\s+da\s+instru/i;
  const alvos: number[] = [];
  segmentos.forEach((s, i) => {
    if (padraoAlvo.test(s)) alvos.push(i);
  });
  if (alvos.length === 0) return null;

  const regexData = /\b(\d{2})\/(\d{2})\/(\d{4}|\d{2})\b/;
  const regexHora = /\b(\d{1,2})\s*(?::|h)\s*(\d{2})(?:\s*min)?\b/i;
  const hoje = new Date(dataReferencia.getFullYear(), dataReferencia.getMonth(), dataReferencia.getDate());

  const candidatos: Array<{
    data: string;
    hora: string;
    posterior: boolean;
    seg: string;
  }> = [];

  for (const i of alvos) {
    const segAtual = segmentos[i] ?? '';
    const bloco = `${segAtual} ${segmentos[i + 1] ?? ''}`;
    const mD = bloco.match(regexData);
    const mH = bloco.match(regexHora);
    if (!mD?.[1] || !mD[2] || !mD[3] || !mH?.[1] || !mH[2]) continue;

    const yyyy = mD[3].length === 2 ? `20${mD[3]}` : mD[3];
    const data = `${mD[1]}/${mD[2]}/${yyyy}`;
    const dt = new Date(Number(yyyy), Number(mD[2]) - 1, Number(mD[1]));
    const hora = `${mH[1].padStart(2, '0')}:${mH[2]}`;
    candidatos.push({
      data,
      hora,
      posterior: dt >= hoje,
      seg: segAtual,
    });
  }

  if (candidatos.length === 0) return null;
  const escolhido = [...candidatos].reverse().find((c) => c.posterior) ?? candidatos[candidatos.length - 1];
  if (!escolhido) return null;

  const segNorm = normalizarCompacto(escolhido.seg);
  let tipo: DadosAtaAudiencia['tipo'] = 'Una';
  if (segNorm.includes('julgamento')) tipo = 'Julgamento';
  else if (segNorm.includes('instru')) tipo = 'Instrução';

  return {
    data: escolhido.data,
    hora: escolhido.hora,
    tipo,
    diaSemana: obterDiaSemanaAudiencia(escolhido.data),
  };
}

/**
 * Registra o card único do módulo AUD no Bloco 2 (`bloco: 'modulo'`).
 */
export function registrarModuloAud(
  registry: ModuleRegistry,
  handlers: AudHandlers = {},
): void {
  const defaultMarcarNova = (ctx: ContextoExecucao) =>
    executarAudNova({ idProcesso: ctx.idProcesso });
  const defaultMarcarAta = (ctx: ContextoExecucao): void => {
    abrirDialogAudAta({ idProcesso: ctx.idProcesso });
  };
  const defaultCancelar = (ctx: ContextoExecucao) =>
    abrirDialogCancelarAud({ idProcesso: ctx.idProcesso });
  const defaultJuizoDigital = (ctx: ContextoExecucao) =>
    alternarJuizoDigitalAud({ idProcesso: ctx.idProcesso });

  // Mantém referência ativa para garantir re-export utilizado no boot de /detalhe
  void instalarMarcadorDiaAudienciaDetalhe;

  registry.registrar({
    id: 'aud',
    bloco: 'modulo',
    nome: '🎙️ AUD',
    icone: '🎙️',
    descricao:
      'Consulta de audiências, cálculo de dia da semana (seg/ter/sex vs qua/qui), marcação, cancelamento e Juízo 100% Digital via API REST.',
    cor: '#1d4ed8',
    tags: ['aud', 'audiencia', 'pauta', 'marcar', 'cancelar', 'juizo digital', 'dia da semana', 'ata'],
    executar: (ctx) => (handlers.onAbrirAud ?? handlers.onMarcarAudiencia ?? defaultMarcarNova)(ctx),
    acoesSecundarias: [
      {
        id: 'aud_marcar_api',
        label: 'Marcar Audiência (API)',
        executar: (ctx) => (handlers.onMarcarAudiencia ?? defaultMarcarNova)(ctx),
      },
      {
        id: 'aud_marcar_ata',
        label: 'Marcar via Ata',
        executar: (ctx) => (handlers.onMarcarViaAta ?? defaultMarcarAta)(ctx),
      },
      {
        id: 'aud_cancelar_api',
        label: 'Cancelar Audiência',
        executar: (ctx) => (handlers.onCancelarAudiencia ?? defaultCancelar)(ctx),
      },
      {
        id: 'aud_juizo_digital',
        label: 'Juízo 100% Digital',
        executar: (ctx) => (handlers.onAlternarJuizoDigital ?? defaultJuizoDigital)(ctx),
      },
      {
        id: 'aud_baixar_pauta',
        label: 'Baixar Pauta',
        executar: (ctx) => executarBaixarPauta({ idProcesso: ctx.idProcesso }),
      },
    ],
  });
}
