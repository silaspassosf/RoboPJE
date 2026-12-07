import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
  type FetchLike,
} from '@/core/http/pje-client';
import { obterDadosProcesso } from '@/pje-api/processo';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import {
  copiarHtmlSisbajud,
  ehHostSisbajud,
  obterTokenSisbajudValido,
  pedirTokenParaAbaSisbajud,
  requisitarApiSisbajud,
  requisitarSeriesViaAbaSisbajud,
} from './tab-bridge';

export const URL_BASE_SISBAJUD_PADRAO = 'https://sisbajud.pdpj.jus.br';
export const TIPO_SITUACAO_SERIE_ATIVA = 1;
export const TIPO_SITUACAO_SERIE_ENCERRADA = 2;
export const DIAS_CORTE_SERIES_PADRAO = 30;
export const LIMITE_IRRISORIO_PADRAO = 100.0;
export const LIMITE_BLOQUEIO_IRRISORIO_PADRAO = 1000.0;
export const VALOR_EXECUCAO_FALLBACK_PADRAO = 1003.0;

export type SituacaoSerieSisbajud = 'Ativa' | 'Encerrada';
export type TipoFluxoSisbajud = 'POSITIVO' | 'DESBLOQUEIO' | 'NEGATIVO' | 'SEM_SERIES';
export type TipoEstrategiaTransferencia = 'TRANSFERIR_TUDO' | 'TRANSFERIR_PARCIAL';

export interface SerieSisbajudApiItem {
  codSerie?: string | number;
  tipoSituacaoSerie?: number;
  dataLimite?: number | string | null;
  valorBloqueioRealizado?: number | string | null;
  valorBloqueioTotal?: number | string | null;
  ordemOriginal?: {
    protocolo?: string | number | null;
    descricaoTipoOrdem?: string | null;
  } | null;
  [chave: string]: unknown;
}

export interface SerieSisbajud {
  idSerie: string;
  protocolo: string;
  acao: string;
  dataLimiteMs: number;
  situacao: SituacaoSerieSisbajud;
  valorBloqueado: number;
  valorBloquear: number;
  valorBloqueadoTexto: string;
  valorBloquearTexto: string;
}

export interface EstrategiaTransferenciaSisbajud {
  tipo: TipoEstrategiaTransferencia;
  valorExecucao: number;
  totalBloqueado: number;
  excedente: number;
}

export interface ClassificacaoSeriesSisbajud {
  tipoFluxo: TipoFluxoSisbajud;
  totalBloqueado: number;
  totalBloquear: number;
  valorABloquear: number;
  estrategia: EstrategiaTransferenciaSisbajud | null;
}

export interface ConsultaSeriesResultado {
  numeroProcesso: string;
  codProcesso: string;
  series: SerieSisbajud[];
  totalBruto: number;
  classificacao: ClassificacaoSeriesSisbajud;
}

export interface OrdemSerieSisbajud {
  idOrdem: string;
  protocolo: string;
  sequencial: number | null;
  situacao: string;
  valorBloqueado: number;
  valorBloquear: number;
  dataProtocoloMs: number | null;
  bruto: Record<string, unknown>;
}

export interface DetalhesSerieSisbajud {
  idSerie: string;
  situacao: string;
  valorBloqueado: number;
  valorBloquear: number;
  ordens: OrdemSerieSisbajud[];
  bruto: Record<string, unknown>;
}

export interface ConsultarSeriesOpcoes {
  baseUrl?: string;
  diasCorte?: number;
  dataReferencia?: Date;
  limiteIrrisorio?: number;
  limiteBloqueio?: number;
  valorExecucaoFallback?: number;
  signal?: AbortSignal;
}

export interface ConsultarDetalhesSerieOpcoes {
  baseUrl?: string;
  signal?: AbortSignal;
}

export interface ClassificarSeriesOpcoes {
  limiteIrrisorio?: number;
  limiteBloqueio?: number;
  valorExecucaoFallback?: number;
}

export interface FormatarRelatorioSeriesOpcoes {
  diasCorte?: number;
  geradoEm?: Date;
}

export class SisbajudApiError extends Error {
  readonly status: number;
  readonly url: string;
  readonly detalhe: string;

  constructor(message: string, status: number, url: string, detalhe = '') {
    super(message);
    this.name = 'SisbajudApiError';
    this.status = status;
    this.url = url;
    this.detalhe = detalhe;
  }
}

const PARAGRAFO_STYLE =
  'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;' +
  'text-align:justify !important;text-indent:4.5cm;"';

function escaparHtml(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatarBrlSisbajud(valor: number): string {
  const num = Number.isFinite(valor) ? valor : 0;
  return (
    'R$ ' +
    num
      .toFixed(2)
      .replace('.', ',')
      .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  );
}

function formatarDataCurta(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function limparTokenJwt(token: string): string {
  return String(token ?? '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/^"+|"+$/g, '')
    .trim();
}

function obterFetchPadrao(fetchFn?: FetchLike): FetchLike {
  if (fetchFn) return fetchFn;
  if (typeof globalThis.fetch !== 'function') {
    throw new Error('fetch indisponível no ambiente atual; injete fetchFn explicitamente.');
  }
  return globalThis.fetch.bind(globalThis);
}

/**
 * Normaliza um número de processo CNJ (com ou sem máscara) para exatamente 20 dígitos numéricos.
 * Aceita números com 15 a 20 dígitos (completando zeros à esquerda até 20).
 */
export function normalizarNumeroProcesso20(numeroProcesso: string): string {
  const digitos = String(numeroProcesso ?? '').replace(/\D/g, '');
  if (digitos.length < 15 || digitos.length > 20) {
    throw new Error(
      `Número de processo inválido para SISBAJUD: "${numeroProcesso}" (esperados 15 a 20 dígitos, recebidos ${digitos.length}).`,
    );
  }
  return digitos.padStart(20, '0');
}

/**
 * Classifica o conjunto de séries válidas da Teimosinha segundo a regra de negócio do fluxo SISBAJUD:
 * - `SEM_SERIES`: nenhuma série válida encontrada no recorte.
 * - `NEGATIVO`: total bloqueado igual a zero.
 * - `DESBLOQUEIO`: bloqueio irrisório (< limiteIrrisorio) quando o total a bloquear >= limiteBloqueio.
 * - `POSITIVO`: bloqueio relevante, com estratégia `TRANSFERIR_TUDO` ou `TRANSFERIR_PARCIAL`.
 */
export function classificarSeriesTeimosinha(
  series: ReadonlyArray<Pick<SerieSisbajud, 'valorBloqueado' | 'valorBloquear'>>,
  opcoes: ClassificarSeriesOpcoes = {},
): ClassificacaoSeriesSisbajud {
  if (series.length === 0) {
    return {
      tipoFluxo: 'SEM_SERIES',
      totalBloqueado: 0,
      totalBloquear: 0,
      valorABloquear: 0,
      estrategia: null,
    };
  }

  const limiteIrrisorio = opcoes.limiteIrrisorio ?? LIMITE_IRRISORIO_PADRAO;
  const limiteBloqueio = opcoes.limiteBloqueio ?? LIMITE_BLOQUEIO_IRRISORIO_PADRAO;
  const valorExecucaoFallback = opcoes.valorExecucaoFallback ?? VALOR_EXECUCAO_FALLBACK_PADRAO;

  const totalBloqueado = series.reduce((acc, s) => acc + Number(s.valorBloqueado || 0), 0);
  const totalBloquear = series.reduce((acc, s) => acc + Number(s.valorBloquear || 0), 0);
  const maiorABloquear = Math.max(...series.map((s) => Number(s.valorBloquear || 0)));

  let tipoFluxo: TipoFluxoSisbajud;
  if (totalBloqueado <= 0) {
    tipoFluxo = 'NEGATIVO';
  } else if (totalBloqueado < limiteIrrisorio && totalBloquear >= limiteBloqueio) {
    tipoFluxo = 'DESBLOQUEIO';
  } else {
    tipoFluxo = 'POSITIVO';
  }

  let estrategia: EstrategiaTransferenciaSisbajud | null = null;
  if (tipoFluxo === 'POSITIVO') {
    const valorExecucao = maiorABloquear > 0 ? maiorABloquear : valorExecucaoFallback;
    const excedente = Math.max(0, Number((totalBloqueado - valorExecucao).toFixed(2)));
    estrategia = {
      tipo: totalBloqueado <= valorExecucao ? 'TRANSFERIR_TUDO' : 'TRANSFERIR_PARCIAL',
      valorExecucao,
      totalBloqueado,
      excedente,
    };
  }

  return {
    tipoFluxo,
    totalBloqueado,
    totalBloquear,
    valorABloquear: maiorABloquear,
    estrategia,
  };
}

async function requisitarJsonSisbajud(
  url: string,
  tokenJwt: string,
  fetchFn?: FetchLike,
  signal?: AbortSignal,
): Promise<unknown> {
  const http = obterFetchPadrao(fetchFn);
  const token = limparTokenJwt(tokenJwt);
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await http(url, {
    method: 'GET',
    headers,
    signal,
  });

  const texto = await resp.text();
  if (resp.status === 401 || resp.status === 403) {
    const detalhe = texto.replace(/\s+/g, ' ').trim().slice(0, 120);
    throw new SisbajudApiError(
      `API SISBAJUD recusou acesso (HTTP ${resp.status}${detalhe ? `: ${detalhe}` : ''}).`,
      resp.status,
      url,
      detalhe,
    );
  }
  if (!resp.ok) {
    const detalhe = texto.replace(/\s+/g, ' ').trim().slice(0, 120);
    throw new SisbajudApiError(
      `API SISBAJUD devolveu HTTP ${resp.status}${detalhe ? `: ${detalhe}` : ''}.`,
      resp.status,
      url,
      detalhe,
    );
  }

  try {
    return JSON.parse(texto);
  } catch {
    throw new SisbajudApiError(
      `Corpo não-JSON recebido da API SISBAJUD: ${texto.slice(0, 120)}`,
      resp.status,
      url,
      texto.slice(0, 120),
    );
  }
}

/**
 * Consulta as séries da Teimosinha no endpoint `GET /v1/serie?codProcesso={20digitos}` com Bearer JWT.
 * Filtra séries Ativas (1) e Encerradas (2) dentro da janela de corte (`diasCorte`, padrão 30 dias)
 * e retorna também a classificação consolidada (`POSITIVO` / `DESBLOQUEIO` / `NEGATIVO` / `SEM_SERIES`).
 */
export async function consultarSeriesSisbajud(
  numeroProcesso: string,
  tokenJwt: string,
  fetchFn?: FetchLike,
  opcoes: ConsultarSeriesOpcoes = {},
): Promise<ConsultaSeriesResultado> {
  const codProcesso = normalizarNumeroProcesso20(numeroProcesso);
  const baseUrl = (opcoes.baseUrl ?? URL_BASE_SISBAJUD_PADRAO).replace(/\/+$/, '');
  const url = `${baseUrl}/v1/serie?codProcesso=${encodeURIComponent(codProcesso)}`;

  const bruto = await requisitarJsonSisbajud(url, tokenJwt, fetchFn, opcoes.signal);
  if (!Array.isArray(bruto)) {
    throw new SisbajudApiError(
      `Corpo inesperado da API SISBAJUD (esperado array, recebido ${typeof bruto}).`,
      200,
      url,
    );
  }

  const diasCorte = opcoes.diasCorte ?? DIAS_CORTE_SERIES_PADRAO;
  const limite = new Date((opcoes.dataReferencia ?? new Date()).getTime());
  limite.setHours(0, 0, 0, 0);
  limite.setDate(limite.getDate() - diasCorte);

  const series: SerieSisbajud[] = [];
  for (const item of bruto as SerieSisbajudApiItem[]) {
    if (!item || typeof item !== 'object') continue;
    const sit = Number(item.tipoSituacaoSerie);
    if (sit !== TIPO_SITUACAO_SERIE_ATIVA && sit !== TIPO_SITUACAO_SERIE_ENCERRADA) continue;

    const fimNum = item.dataLimite !== null && item.dataLimite !== undefined ? Number(item.dataLimite) : 0;
    const temFimValido = Number.isFinite(fimNum) && fimNum > 0;
    if (!temFimValido && sit === TIPO_SITUACAO_SERIE_ENCERRADA) continue;
    if (temFimValido && new Date(fimNum) < limite) continue;

    const ordem = item.ordemOriginal ?? {};
    const valorBloqueado = Number(item.valorBloqueioRealizado ?? 0) || 0;
    const valorBloquear = Number(item.valorBloqueioTotal ?? 0) || 0;

    series.push({
      idSerie: String(item.codSerie ?? ''),
      protocolo: String(ordem.protocolo ?? ''),
      acao: String(ordem.descricaoTipoOrdem ?? ''),
      dataLimiteMs: temFimValido ? fimNum : 0,
      situacao: sit === TIPO_SITUACAO_SERIE_ATIVA ? 'Ativa' : 'Encerrada',
      valorBloqueado,
      valorBloquear,
      valorBloqueadoTexto: formatarBrlSisbajud(valorBloqueado),
      valorBloquearTexto: formatarBrlSisbajud(valorBloquear),
    });
  }

  const classificacao = classificarSeriesTeimosinha(series, {
    limiteIrrisorio: opcoes.limiteIrrisorio,
    limiteBloqueio: opcoes.limiteBloqueio,
    valorExecucaoFallback: opcoes.valorExecucaoFallback,
  });

  return {
    numeroProcesso: String(numeroProcesso).trim(),
    codProcesso,
    series,
    totalBruto: bruto.length,
    classificacao,
  };
}

function normalizarOrdemSerie(item: Record<string, unknown>): OrdemSerieSisbajud {
  const idOrdem = String(item.id ?? item.codOrdem ?? item.codigoOrdem ?? item.protocolo ?? '');
  const protocolo = String(item.protocolo ?? item.numeroProtocolo ?? '');
  const seqRaw = item.sequencial ?? item.numeroSequencial ?? item.ordemSequencial;
  const sequencial = seqRaw !== undefined && seqRaw !== null && Number.isFinite(Number(seqRaw)) ? Number(seqRaw) : null;
  const situacao = String(
    item.descricaoSituacao ?? item.situacao ?? item.status ?? item.tipoSituacaoOrdem ?? '',
  );
  const valorBloqueado =
    Number(item.valorBloqueioRealizado ?? item.valorBloqueado ?? item.valorEfetivado ?? 0) || 0;
  const valorBloquear =
    Number(item.valorBloqueioTotal ?? item.valorBloquear ?? item.valorSolicitado ?? 0) || 0;
  const dtRaw = item.dataProtocolo ?? item.dataCriacao ?? item.dataOrdem;
  const dtNum = dtRaw !== undefined && dtRaw !== null ? Number(dtRaw) : NaN;
  const dataProtocoloMs = Number.isFinite(dtNum) && dtNum > 0 ? dtNum : null;

  return {
    idOrdem,
    protocolo,
    sequencial,
    situacao,
    valorBloqueado,
    valorBloquear,
    dataProtocoloMs,
    bruto: item,
  };
}

/**
 * Consulta os detalhes e as ordens de uma série específica em `GET /v1/serie/{idSerie}`.
 * Normaliza variações de chave (`ordens`, `ordemList`, `ordensJudiciais`, `itens`) sem depender de DOM.
 */
export async function consultarDetalhesSerie(
  idSerie: string | number,
  tokenJwt: string,
  fetchFn?: FetchLike,
  opcoes: ConsultarDetalhesSerieOpcoes = {},
): Promise<DetalhesSerieSisbajud> {
  const idLimpo = String(idSerie ?? '').trim();
  if (!idLimpo) {
    throw new Error('idSerie obrigatório para consultar detalhes da série SISBAJUD.');
  }

  const baseUrl = (opcoes.baseUrl ?? URL_BASE_SISBAJUD_PADRAO).replace(/\/+$/, '');
  const url = `${baseUrl}/v1/serie/${encodeURIComponent(idLimpo)}`;
  const bruto = await requisitarJsonSisbajud(url, tokenJwt, fetchFn, opcoes.signal);

  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    throw new SisbajudApiError('Corpo inesperado em detalhes da série SISBAJUD (esperado objeto).', 200, url);
  }

  const obj = bruto as Record<string, unknown>;
  const listaBruta =
    (Array.isArray(obj.ordens) && obj.ordens) ||
    (Array.isArray(obj.ordemList) && obj.ordemList) ||
    (Array.isArray(obj.ordensJudiciais) && obj.ordensJudiciais) ||
    (Array.isArray(obj.itens) && obj.itens) ||
    [];

  const ordens = listaBruta
    .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
    .map(normalizarOrdemSerie);

  const situacaoRaw = obj.tipoSituacaoSerie;
  const situacao =
    typeof obj.descricaoSituacao === 'string' && obj.descricaoSituacao
      ? obj.descricaoSituacao
      : Number(situacaoRaw) === TIPO_SITUACAO_SERIE_ATIVA
        ? 'Ativa'
        : Number(situacaoRaw) === TIPO_SITUACAO_SERIE_ENCERRADA
          ? 'Encerrada'
          : String(obj.situacao ?? '');

  return {
    idSerie: String(obj.codSerie ?? obj.id ?? idLimpo),
    situacao,
    valorBloqueado: Number(obj.valorBloqueioRealizado ?? 0) || 0,
    valorBloquear: Number(obj.valorBloqueioTotal ?? 0) || 0,
    ordens,
    bruto: obj,
  };
}

/**
 * Formata o relatório HTML das séries executadas pronto para colagem no editor do PJe.
 */
export function formatarRelatorioSeries(
  resultado: Pick<ConsultaSeriesResultado, 'numeroProcesso' | 'series' | 'classificacao'>,
  opcoes: FormatarRelatorioSeriesOpcoes = {},
): string {
  const diasCorte = opcoes.diasCorte ?? DIAS_CORTE_SERIES_PADRAO;
  const geradoEm = opcoes.geradoEm ?? new Date();
  const { numeroProcesso, series, classificacao } = resultado;
  const linhas: string[] = [];

  linhas.push(`<p ${PARAGRAFO_STYLE}><strong>Relatório de séries executadas:</strong></p>`);

  if (series.length === 0) {
    linhas.push(
      `<p ${PARAGRAFO_STYLE}>Nenhuma série ativa ou encerrada localizada nos últimos ${diasCorte} dias.</p>`,
    );
  }

  for (const s of series) {
    const parteData =
      s.situacao === 'Ativa' ? '' : ` - Data da finalização: (${escaparHtml(formatarDataCurta(s.dataLimiteMs))})`;
    linhas.push(
      `<p ${PARAGRAFO_STYLE}>- (Série ${escaparHtml(s.idSerie)})${parteData} - Total bloqueado: (${escaparHtml(s.valorBloqueadoTexto)})</p>`,
    );
  }

  if (classificacao.estrategia) {
    const e = classificacao.estrategia;
    linhas.push(
      `<p ${PARAGRAFO_STYLE}><strong>Valor da execução:</strong> ${escaparHtml(formatarBrlSisbajud(e.valorExecucao))}</p>`,
    );
    linhas.push(
      `<p ${PARAGRAFO_STYLE}><strong>Total bloqueado nas séries:</strong> ${escaparHtml(formatarBrlSisbajud(e.totalBloqueado))}${
        e.tipo === 'TRANSFERIR_PARCIAL' ? ' (excede o valor da execução)' : ''
      }</p>`,
    );
  }

  if (classificacao.tipoFluxo === 'SEM_SERIES' || classificacao.tipoFluxo === 'NEGATIVO') {
    linhas.push(`<p ${PARAGRAFO_STYLE}>Não houve bloqueios realizados.</p>`);
  } else if (classificacao.tipoFluxo === 'DESBLOQUEIO') {
    linhas.push(
      `<p ${PARAGRAFO_STYLE}>Considerando as regras sobre bloqueios irrisórios, as quantias ` +
        `localizadas foram <strong>DESBLOQUEADAS</strong>, ação que será efetivada em até 48h úteis.</p>`,
    );
  } else if (classificacao.estrategia?.tipo === 'TRANSFERIR_PARCIAL') {
    const excedente = Math.max(0, classificacao.totalBloqueado - classificacao.estrategia.valorExecucao);
    linhas.push(
      `<p ${PARAGRAFO_STYLE}>Considerando os bloqueios realizados, as quantias localizadas foram ` +
        `<strong>TRANSFERIDAS</strong> à conta judicial do processo e os valores excedentes (` +
        `${escaparHtml(formatarBrlSisbajud(excedente))}) foram devidamente <strong>DESBLOQUEADOS</strong>, ` +
        `ações que serão efetivadas em até 48h úteis.</p>`,
    );
  } else {
    linhas.push(
      `<p ${PARAGRAFO_STYLE}>Considerando os bloqueios realizados, as quantias localizadas foram ` +
        `<strong>TRANSFERIDAS</strong> à conta judicial do processo, ação que será efetivada em até 48h úteis.</p>`,
    );
  }

  linhas.push(
    `<p ${PARAGRAFO_STYLE}>Processo: ${escaparHtml(numeroProcesso)} — gerado em ${escaparHtml(
      geradoEm.toLocaleString('pt-BR'),
    )}.</p>`,
  );

  return linhas.join('');
}

export interface ExecutarConsultaSeriesOpcoes {
  idProcesso?: number | null;
  numeroProcesso?: string | null;
  client?: PjeApiClient;
  diasCorte?: number;
}

export interface ExecutarConsultaSeriesRetorno {
  ok: boolean;
  resultado?: ConsultaSeriesResultado;
  html?: string;
  copiado?: boolean;
  erro?: string;
}

const RE_CNJ_SERIES = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

function detectarNumeroProcessoNaPagina(): string {
  if (typeof document !== 'undefined') {
    const doTitulo = String(document.title || '').match(RE_CNJ_SERIES);
    if (doTitulo?.[0]) return doTitulo[0];

    const el = document.querySelector('.texto-numero-processo');
    const doEl = String(el?.textContent || '').match(RE_CNJ_SERIES);
    if (doEl?.[0]) return doEl[0];

    const campo = document.querySelector<HTMLInputElement>('#numeroProcesso');
    const doCampo = String(campo?.value || '').match(RE_CNJ_SERIES);
    if (doCampo?.[0]) return doCampo[0];
  }
  if (typeof location !== 'undefined') {
    const doHref = String(location.href || '').match(RE_CNJ_SERIES);
    if (doHref?.[0]) return doHref[0];
  }
  return '';
}

/**
 * Fluxo completo de consulta de séries da Teimosinha no navegador:
 * lê CNJ do processo/página, obtém token/proxy via `tab-bridge.ts`, consulta
 * `GET /v1/serie?codProcesso={20d}`, gera HTML formatado e copia para o clipboard com card de progresso.
 */
export async function executarConsultaSeriesSisbajud(
  opcoes: ExecutarConsultaSeriesOpcoes = {},
): Promise<ExecutarConsultaSeriesRetorno> {
  const client = opcoes.client ?? pjeClientPadrao;
  const card = criarCardProgresso('💸 SISBAJUD — Consulta de Séries', [
    { id: 'proc', rotulo: 'Identificando processo CNJ', status: 'executando' },
    { id: 'token', rotulo: 'Obtendo sessão/token SISBAJUD', status: 'pendente' },
    { id: 'api', rotulo: 'Consultando séries (/v1/serie)', status: 'pendente' },
    { id: 'clip', rotulo: 'Gerando e copiando relatório HTML', status: 'pendente' },
  ]);

  try {
    let numero = String(opcoes.numeroProcesso ?? '').trim() || detectarNumeroProcessoNaPagina();
    const idProc = opcoes.idProcesso ?? extrairIdProcessoDaUrl();
    if (!numero && idProc) {
      try {
        const dados = await obterDadosProcesso(idProc, client);
        if (dados.numero) numero = String(dados.numero).trim();
      } catch {
        // Ignora
      }
    }

    if (!numero) {
      card.setEtapa('proc', 'erro', 'Número CNJ não localizado');
      card.finalizar(false, 'Processo não detectado na página.');
      mostrarToast('SISBAJUD Séries: processo não detectado na página.', { tipo: 'erro' });
      return { ok: false, erro: 'Processo não detectado na página.' };
    }

    const codProcesso = normalizarNumeroProcesso20(numero);
    card.setSubtitulo(numero);
    card.setEtapa('proc', 'concluido', numero);

    card.setEtapa('token', 'executando');
    let token = await obterTokenSisbajudValido(1800);
    card.setEtapa('token', 'concluido', token ? 'Token JWT ativo' : 'Sem token salvo (tentando aba)');

    card.setEtapa('api', 'executando');
    const url = `${URL_BASE_SISBAJUD_PADRAO}/v1/serie?codProcesso=${encodeURIComponent(codProcesso)}`;

    let resp = await requisitarApiSisbajud<unknown>({
      method: 'GET',
      url,
      token,
      timeoutMs: 20000,
    });

    if (resp.status === 403 && !ehHostSisbajud()) {
      const viaSeries = await requisitarSeriesViaAbaSisbajud(url, 8000);
      if (viaSeries && viaSeries.status > 0) resp = viaSeries;
    }

    if (resp.status === 401 || resp.status === 403) {
      const tokenAntigo = token;
      const recoletado = await pedirTokenParaAbaSisbajud(1800);
      if (recoletado && recoletado !== tokenAntigo) {
        token = recoletado;
        resp = await requisitarApiSisbajud<unknown>({
          method: 'GET',
          url,
          token,
          timeoutMs: 20000,
        });
        if (resp.status === 403 && !ehHostSisbajud()) {
          const viaSeries2 = await requisitarSeriesViaAbaSisbajud(url, 8000);
          if (viaSeries2 && viaSeries2.status > 0) resp = viaSeries2;
        }
      }
    }

    if (resp.status === 401 || resp.status === 403) {
      const detalhe = resp.text.replace(/\s+/g, ' ').trim().slice(0, 80);
      const ehCors = resp.status === 403 && /cors/i.test(detalhe);
      const erro =
        `API SISBAJUD recusou (HTTP ${resp.status}${detalhe ? `: ${detalhe}` : ''}). ` +
        (ehCors
          ? 'Mantenha uma aba logada do SISBAJUD aberta e atualizada (F5) para consulta same-origin.'
          : 'Atualize (F5) a aba do SISBAJUD logada; se persistir, refaça login para renovar o token.');
      card.setEtapa('api', 'erro', erro);
      card.finalizar(false, erro);
      mostrarToast(erro, { tipo: 'erro', duracaoMs: 5500 });
      return { ok: false, erro };
    }

    if (resp.status !== 200) {
      const erro = `API SISBAJUD devolveu HTTP ${resp.status}${resp.status <= 0 ? ' (rede/CORS)' : ''}.`;
      card.setEtapa('api', 'erro', erro);
      card.finalizar(false, erro);
      mostrarToast(erro, { tipo: 'erro', duracaoMs: 5000 });
      return { ok: false, erro };
    }

    // Reutiliza o parser/classificador puro via fetch sintético com o corpo já retornado pela ponte
    const resultado = await consultarSeriesSisbajud(
      numero,
      token,
      async () =>
        new Response(resp.text, {
          status: resp.status,
          headers: { 'content-type': 'application/json' },
        }),
      { diasCorte: opcoes.diasCorte },
    );

    card.setEtapa(
      'api',
      'concluido',
      `${resultado.series.length} válida(s) de ${resultado.totalBruto} (${resultado.classificacao.tipoFluxo})`,
    );

    card.setEtapa('clip', 'executando');
    const html = formatarRelatorioSeries(resultado, { diasCorte: opcoes.diasCorte });
    const copiado = await copiarHtmlSisbajud(html);

    if (copiado) {
      card.setEtapa('clip', 'concluido', 'Relatório HTML copiado');
      const msgOk = `Séries (${resultado.classificacao.tipoFluxo}, ${resultado.series.length}): relatório copiado para a área de transferência!`;
      card.finalizar(true, msgOk);
      mostrarToast(msgOk, { tipo: 'sucesso', duracaoMs: 4500 });
    } else {
      card.setEtapa('clip', 'erro', 'Não foi possível copiar');
      card.finalizar(false, 'Relatório gerado, mas não foi possível copiar para o clipboard.');
      mostrarToast('Relatório gerado, mas falha ao copiar para o clipboard.', { tipo: 'aviso' });
    }

    return { ok: true, resultado, html, copiado };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    card.finalizar(false, `Erro: ${msg}`);
    mostrarToast(`Erro ao consultar séries: ${msg}`, { tipo: 'erro', duracaoMs: 5000 });
    return { ok: false, erro: msg };
  }
}
