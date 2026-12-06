// Camada unificada de extração e consulta SISCONDJ (Alvará Eletrônico)
// 100% pura e testável em Node/Vitest sem DOM (recebe httpFn por injeção de dependência).

import { detectarRegionalAtual } from '@/core/config/regionais';
import { parseMoedaBrl } from './extracao';

export const MAX_PAGINAS_PARCELAS_SISCONDJ = 60;
const TOLERANCIA_CENTAVOS = 0.005;

export type CodigoErroSiscondj = 'SESSAO_EXPIRADA' | 'HTTP_ERRO' | 'PARAMETRO_INVALIDO';

export class SiscondjErro extends Error {
  readonly codigo: CodigoErroSiscondj;

  constructor(message: string, codigo: CodigoErroSiscondj) {
    super(message);
    this.name = 'SiscondjErro';
    this.codigo = codigo;
  }
}

export interface SiscondjHttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
}

export interface SiscondjHttpResponse {
  status: number;
  responseText: string;
}

export type SiscondjHttpFn = (req: SiscondjHttpRequest) => Promise<SiscondjHttpResponse>;

export interface ParcelaSiscondj {
  idParcela: string;
  numero: string;
  data: string;
  depositante: string;
  cpfCnpj: string;
  depositadoTexto: string;
  disponivelTexto: string;
  disponivelValor: number;
  fonte?: 'html' | 'api';
}

export type OrigemSaldoSiscondj = 'html' | 'api-conta' | 'api-parcelas' | 'indisponivel';

export interface ContaSiscondj {
  idConta: string;
  numeroConta: string;
  status: string;
  /** ATENÇÃO: `td_saldo_conta_*` é o VALOR DEPOSITADO acumulado — NUNCA é o saldo disponível. */
  depositadoTexto: string;
  depositadoValor: number;
  /** `td_saldo_corrigido_conta_*` é o VALOR DISPONÍVEL corrigido da conta. */
  disponivelTexto: string;
  temImgAtualizar: boolean;
  temValorNoHtml: boolean;
  valorHtmlExplicito: boolean;
  totalDisponivelValor: number;
  totalDisponivelTexto: string;
  origemSaldo: OrigemSaldoSiscondj;
  paginasLidas: number;
  parcelasFecharam: boolean;
  parcelas: ParcelaSiscondj[];
}

export interface ProgressoSiscondj {
  etapa: 'sessao' | 'contas' | 'saldos' | 'parcelas';
  status: 'andamento' | 'concluido' | 'pulado' | 'erro';
  detalhe: string;
}

export interface ConsultaSiscondjOpcoes {
  hostAlvara?: string;
  maxPaginasParcelas?: number;
}

export interface ResultadoSaldoSiscondj {
  numeroProcesso: string;
  contas: ContaSiscondj[];
  contasComSaldo: ContaSiscondj[];
  totalDisponivelGeral: number;
  totalDisponivelGeralTexto: string;
  chamadasHttp: number;
  sessao: 'ativa';
}

interface RespostaSaldoContaApi {
  codigoRetorno?: string | number;
  valorSaldoCorrigido?: number;
  valorSaldoCorrigidoFormatado?: string;
  valorCapitalAgendadoFormatado?: string;
  valorCapitalBloqueadoFormatado?: string;
  valorDepositoOriginalFormatado?: string;
}

interface ItemParcelaApi {
  idParcela?: string | number;
  numeroParcela?: string | number;
  dataDeposito?: string;
  nomeDepositante?: string;
  cpfCnpjDepositante?: string;
  valorSaldoCorrigido?: number;
  valorSaldoCorrigidoFormatado?: string;
  valorDepositoOriginalFormatado?: string;
  emptyList?: boolean;
}

export function formatarBrlSiscondj(valor: number): string {
  const num = Number.isFinite(valor) ? valor : 0;
  try {
    return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  } catch {
    return `R$ ${num.toFixed(2).replace('.', ',')}`;
  }
}

function decodificarEntidadesHtml(texto: string): string {
  return texto
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'");
}

function limparHtmlCelula(fragmento: string): string {
  return decodificarEntidadesHtml(fragmento.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

interface CelulaTd {
  attrs: string;
  id: string;
  html: string;
  texto: string;
}

function extrairCelulasTd(linhaHtml: string): CelulaTd[] {
  const celulas: CelulaTd[] = [];
  const reTd = /<td\b([^>]*)>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = reTd.exec(linhaHtml)) !== null) {
    const attrs = m[1] ?? '';
    const html = m[2] ?? '';
    const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    celulas.push({
      attrs,
      id: idMatch?.[1] ?? '',
      html,
      texto: limparHtmlCelula(html),
    });
  }
  return celulas;
}

function resolverBaseUrlAlvara(hostAlvara?: string): string {
  const host = (hostAlvara ?? detectarRegionalAtual().hostAlvara).trim();
  if (!host) return 'https://alvaraeletronico.trt2.jus.br';
  if (/^https?:\/\//i.test(host)) return host.replace(/\/+$/, '');
  return `https://${host.replace(/\/+$/, '')}`;
}

/**
 * Faz o parse puro do HTML retornado por `POST /pages/movimentacao/conta/buscar` do SISCONDJ.
 *
 * Regras críticas preservadas da investigação real do SISCONDJ:
 * - Sem `#form_movimentacao_conta` nem `#table_contas` => lança `SiscondjErro(..., 'SESSAO_EXPIRADA')`.
 * - `td_saldo_conta_*` é o VALOR DEPOSITADO acumulado (NUNCA confundir com disponível).
 * - `td_saldo_corrigido_conta_*` é o VALOR DISPONÍVEL corrigido da conta.
 * - Presença de `<img>` dentro de `td_saldo_corrigido_conta_*` indica que o servidor exige
 *   consulta em tempo real via `obterSaldo/{idConta}`.
 */
export function parsearContasHtmlSiscondj(html: string): ContaSiscondj[] {
  const bruto = String(html ?? '');

  const temFormulario = /\bid\s*=\s*["']form_movimentacao_conta["']/i.test(bruto);
  const temTabela = /\bid\s*=\s*["']table_contas["']/i.test(bruto);

  if (!temFormulario && !temTabela) {
    throw new SiscondjErro(
      'Resposta sem o formulário de contas — sessão do Alvará expirada.',
      'SESSAO_EXPIRADA',
    );
  }

  // Primeiro coleta parcelas agrupadas por idConta
  const parcelasPorConta = new Map<string, ParcelaSiscondj[]>();
  const reParcela = /<tr\b[^>]*\bid\s*=\s*["']linhaParcela_(\d+)_(\d+)["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let mp: RegExpExecArray | null;
  while ((mp = reParcela.exec(bruto)) !== null) {
    const idConta = mp[1] ?? '';
    const idParcela = mp[2] ?? '';
    const conteudoTr = mp[3] ?? '';
    const tds = extrairCelulasTd(conteudoTr);
    if (tds.length < 6) continue;

    const tdDepositado = tds.find((c) => c.id.startsWith('td_saldo_parcela_depositado_'));
    const tdDisponivel = tds.find((c) => c.id.startsWith('td_saldo_parcela_saldo_'));

    const depositadoTexto = tdDepositado?.texto ?? '';
    const disponivelTexto = tdDisponivel?.texto ?? (tds.length >= 10 ? (tds[8]?.texto ?? '') : '');
    const disponivelValor = parseMoedaBrl(disponivelTexto);

    const lista = parcelasPorConta.get(idConta) ?? [];
    lista.push({
      idParcela,
      numero: tds[1]?.texto ?? '',
      data: tds[2]?.texto ?? '',
      depositante: tds[3]?.texto ?? '',
      cpfCnpj: tds[4]?.texto ?? '',
      depositadoTexto,
      disponivelTexto,
      disponivelValor,
      fonte: disponivelValor > 0 ? 'html' : undefined,
    });
    parcelasPorConta.set(idConta, lista);
  }

  // Depois coleta as linhas principais de conta
  const contas: ContaSiscondj[] = [];
  const reConta = /<tr\b[^>]*\bid\s*=\s*["']linhaConta_(\d+)["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let mc: RegExpExecArray | null;
  while ((mc = reConta.exec(bruto)) !== null) {
    const idConta = mc[1] ?? '';
    const conteudoTr = mc[2] ?? '';
    const tds = extrairCelulasTd(conteudoTr);

    const numeroConta = tds[1]?.texto ?? '';
    const tdStatus = tds.find((c) => c.id.startsWith('td_status'));
    const tdDepositado = tds.find((c) => c.id.startsWith('td_saldo_conta_'));
    const tdDisponivel = tds.find((c) => c.id.startsWith('td_saldo_corrigido_conta_'));

    const status = tdStatus?.texto ?? '';
    const depositadoTexto = tdDepositado?.texto ?? '';
    const depositadoValor = parseMoedaBrl(depositadoTexto);

    const temImgAtualizar = Boolean(tdDisponivel && /<img\b/i.test(tdDisponivel.html));
    const disponivelTexto = tdDisponivel?.texto ?? '';
    const valorHtmlExplicito = !temImgAtualizar && /\d/.test(disponivelTexto);
    const disponivelValorHtml = valorHtmlExplicito ? parseMoedaBrl(disponivelTexto) : 0;
    const temValorNoHtml = valorHtmlExplicito && disponivelValorHtml > 0;

    contas.push({
      idConta,
      numeroConta,
      status,
      depositadoTexto,
      depositadoValor,
      disponivelTexto,
      temImgAtualizar,
      temValorNoHtml,
      valorHtmlExplicito,
      totalDisponivelValor: disponivelValorHtml,
      totalDisponivelTexto: formatarBrlSiscondj(disponivelValorHtml),
      origemSaldo: valorHtmlExplicito ? 'html' : 'indisponivel',
      paginasLidas: 0,
      parcelasFecharam: false,
      parcelas: parcelasPorConta.get(idConta) ?? [],
    });
  }

  return contas;
}

async function consultarSaldoContaApi(
  baseUrl: string,
  idConta: string,
  httpFn: SiscondjHttpFn,
): Promise<{ valor: number; texto: string } | null> {
  const url = `${baseUrl}/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/${encodeURIComponent(idConta)}?_=${Date.now()}`;
  const res = await httpFn({
    method: 'GET',
    url,
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    timeout: 30000,
  });
  if (res.status !== 200) return null;

  let json: RespostaSaldoContaApi | null = null;
  try {
    json = JSON.parse(res.responseText) as RespostaSaldoContaApi;
  } catch {
    return null;
  }

  if (!json || String(json.codigoRetorno) !== '0') return null;

  const texto = json.valorSaldoCorrigidoFormatado ?? '';
  const valor =
    typeof json.valorSaldoCorrigido === 'number' && Number.isFinite(json.valorSaldoCorrigido)
      ? json.valorSaldoCorrigido
      : parseMoedaBrl(texto);

  return {
    valor,
    texto: texto || formatarBrlSiscondj(valor),
  };
}

export interface ResultadoPaginacaoParcelas {
  itens: ItemParcelaApi[];
  paginasLidas: number;
  chamadasHttp: number;
  encerradoPorEmptyList: boolean;
}

/**
 * Pagina `GET .../obterSaldo/{idConta}/parcelas/{pagina}/3` até receber `{ emptyList: true }`
 * ou atingir o limite seguro (padrão: 60 páginas).
 */
export async function buscarParcelasPaginadasSiscondj(
  idConta: string,
  httpFn: SiscondjHttpFn,
  opcoes: ConsultaSiscondjOpcoes = {},
): Promise<ResultadoPaginacaoParcelas> {
  const baseUrl = resolverBaseUrlAlvara(opcoes.hostAlvara);
  const maxPaginas = Math.min(
    Math.max(1, opcoes.maxPaginasParcelas ?? MAX_PAGINAS_PARCELAS_SISCONDJ),
    MAX_PAGINAS_PARCELAS_SISCONDJ,
  );

  const itens: ItemParcelaApi[] = [];
  let paginasLidas = 0;
  let chamadasHttp = 0;
  let encerradoPorEmptyList = false;

  for (let pagina = 0; pagina < maxPaginas; pagina++) {
    const url = `${baseUrl}/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/${encodeURIComponent(idConta)}/parcelas/${pagina}/3?_=${Date.now()}`;
    const res = await httpFn({
      method: 'GET',
      url,
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      timeout: 30000,
    });
    chamadasHttp++;

    if (res.status !== 200) break;

    let json: unknown;
    try {
      json = JSON.parse(res.responseText);
    } catch {
      break;
    }

    if (!json || typeof json !== 'object') break;

    if (!Array.isArray(json) && 'emptyList' in json && (json as { emptyList?: unknown }).emptyList !== undefined) {
      encerradoPorEmptyList = true;
      break;
    }

    const arr = Array.isArray(json) ? (json as ItemParcelaApi[]) : [json as ItemParcelaApi];
    if (arr.length === 0) break;

    paginasLidas++;
    itens.push(...arr);
  }

  return {
    itens,
    paginasLidas,
    chamadasHttp,
    encerradoPorEmptyList,
  };
}

function aplicarParcelasApiNaConta(conta: ContaSiscondj, itensApi: ItemParcelaApi[]): number {
  let somaParcelas = 0;

  for (const reg of itensApi) {
    if (!reg) continue;
    const textoSaldo = reg.valorSaldoCorrigidoFormatado ?? '';
    const valorSaldo =
      typeof reg.valorSaldoCorrigido === 'number' && Number.isFinite(reg.valorSaldoCorrigido)
        ? reg.valorSaldoCorrigido
        : parseMoedaBrl(textoSaldo);

    const idParcelaStr = reg.idParcela !== undefined ? String(reg.idParcela) : '';
    const existente = idParcelaStr
      ? conta.parcelas.find((p) => String(p.idParcela) === idParcelaStr)
      : undefined;

    if (existente) {
      existente.disponivelTexto = textoSaldo || formatarBrlSiscondj(valorSaldo);
      existente.disponivelValor = valorSaldo;
      existente.fonte = 'api';
    } else if (idParcelaStr || valorSaldo > 0) {
      conta.parcelas.push({
        idParcela: idParcelaStr,
        numero: reg.numeroParcela !== undefined ? String(reg.numeroParcela) : '',
        data: reg.dataDeposito ?? '',
        depositante: reg.nomeDepositante ?? '',
        cpfCnpj: reg.cpfCnpjDepositante ?? '',
        depositadoTexto: reg.valorDepositoOriginalFormatado ?? '',
        disponivelTexto: textoSaldo || formatarBrlSiscondj(valorSaldo),
        disponivelValor: valorSaldo,
        fonte: 'api',
      });
    }

    somaParcelas += valorSaldo;
  }

  return somaParcelas;
}

/**
 * Consulta o saldo completo das contas judiciais de um processo no SISCONDJ em 3 níveis:
 * 1) POST `/pages/movimentacao/conta/buscar` -> parse do HTML (`td_saldo_corrigido_conta_*`)
 * 2) GET `/pages/relatorios/extrato/conta/obterSaldo/{idConta}` -> saldo da conta quando HTML veio com `<img>` ou vazio
 * 3) GET `/pages/relatorios/extrato/conta/obterSaldo/{idConta}/parcelas/{n}/3` -> paginação até `emptyList: true` (limite 60)
 *    tanto como fallback se `obterSaldo/{idConta}` falhar quanto para discriminar depósitos das contas com saldo.
 */
export async function consultarSaldoProcessoSiscondj(
  numeroProcesso: string,
  httpFn: SiscondjHttpFn,
  onProgresso?: (evento: ProgressoSiscondj) => void,
  opcoes: ConsultaSiscondjOpcoes = {},
): Promise<ResultadoSaldoSiscondj> {
  const processo = String(numeroProcesso ?? '').trim();
  if (!processo) {
    throw new SiscondjErro('Número do processo vazio.', 'PARAMETRO_INVALIDO');
  }

  const emitir = onProgresso ?? (() => undefined);
  const baseUrl = resolverBaseUrlAlvara(opcoes.hostAlvara);
  let chamadasHttp = 0;

  emitir({ etapa: 'sessao', status: 'andamento', detalhe: 'verificando a sessão no Alvará…' });

  const corpo =
    `contaSelecionada=&exibirTJSP=false` +
    `&numeroProcesso=${encodeURIComponent(processo)}` +
    `&idProcesso=&numeroConta=`;

  let contas: ContaSiscondj[];
  try {
    const resBuscar = await httpFn({
      method: 'POST',
      url: `${baseUrl}/portaltrtsp/pages/movimentacao/conta/buscar`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: corpo,
      timeout: 45000,
    });
    chamadasHttp++;

    if (resBuscar.status !== 200) {
      throw new SiscondjErro(`POST /buscar devolveu HTTP ${resBuscar.status}`, 'HTTP_ERRO');
    }

    contas = parsearContasHtmlSiscondj(resBuscar.responseText);
  } catch (err) {
    const expirada = err instanceof SiscondjErro && err.codigo === 'SESSAO_EXPIRADA';
    emitir({
      etapa: 'sessao',
      status: 'erro',
      detalhe: expirada
        ? `expirada — autentique em ${baseUrl}`
        : `falha ao consultar o Alvará: ${err instanceof Error ? err.message : String(err)}`,
    });
    throw err;
  }

  emitir({ etapa: 'sessao', status: 'concluido', detalhe: 'ativa — usando a sessão do navegador' });
  emitir({
    etapa: 'contas',
    status: 'concluido',
    detalhe: contas.length
      ? `${contas.length} conta(s) judicial(is)`
      : 'nenhuma conta judicial encontrada para o processo',
  });

  for (let idx = 0; idx < contas.length; idx++) {
    const conta = contas[idx]!;
    emitir({
      etapa: 'saldos',
      status: 'andamento',
      detalhe: `conta ${idx + 1}/${contas.length} — ${conta.numeroConta || 'sem número'}`,
    });

    let precisaFallbackParcelas = false;

    // Nível 1: HTML já trouxe valor explícito sem <img>
    if (conta.valorHtmlExplicito) {
      conta.origemSaldo = 'html';
    } else {
      // Nível 2: GET obterSaldo/{idConta}
      chamadasHttp++;
      const saldoApi = await consultarSaldoContaApi(baseUrl, conta.idConta, httpFn);
      if (saldoApi) {
        conta.totalDisponivelValor = saldoApi.valor;
        conta.totalDisponivelTexto = saldoApi.texto;
        conta.origemSaldo = 'api-conta';
      } else {
        precisaFallbackParcelas = true;
      }
    }

    // Nível 3: Paginação de parcelas (fallback quando Nível 2 falhou OU enriquecimento de contas com saldo)
    const precisaEnriquecerParcelas =
      conta.totalDisponivelValor > 0 &&
      (conta.parcelas.length === 0 || conta.parcelas.some((p) => p.disponivelValor <= 0));

    if (precisaFallbackParcelas || precisaEnriquecerParcelas) {
      const paginacao = await buscarParcelasPaginadasSiscondj(conta.idConta, httpFn, opcoes);
      chamadasHttp += paginacao.chamadasHttp;
      conta.paginasLidas = paginacao.paginasLidas;

      const somaParcelas = aplicarParcelasApiNaConta(conta, paginacao.itens);

      if (precisaFallbackParcelas) {
        if (paginacao.paginasLidas > 0 || paginacao.encerradoPorEmptyList) {
          conta.totalDisponivelValor = somaParcelas;
          conta.totalDisponivelTexto = formatarBrlSiscondj(somaParcelas);
          conta.origemSaldo = 'api-parcelas';
          conta.parcelasFecharam = true;
        } else {
          conta.origemSaldo = 'indisponivel';
        }
      } else {
        const somaAtual = conta.parcelas.reduce((acc, p) => acc + p.disponivelValor, 0);
        conta.parcelasFecharam = Math.abs(somaAtual - conta.totalDisponivelValor) < TOLERANCIA_CENTAVOS;
      }
    } else if (conta.totalDisponivelValor > 0) {
      const somaAtual = conta.parcelas.reduce((acc, p) => acc + p.disponivelValor, 0);
      conta.parcelasFecharam = Math.abs(somaAtual - conta.totalDisponivelValor) < TOLERANCIA_CENTAVOS;
    }

    emitir({
      etapa: 'parcelas',
      status: 'andamento',
      detalhe:
        `${conta.numeroConta || 'conta'}: ${conta.totalDisponivelTexto}` +
        (conta.paginasLidas ? ` | ${conta.paginasLidas} página(s) de parcela` : ''),
    });
  }

  const contasComSaldo = contas.filter((c) => c.totalDisponivelValor > 0);
  const totalDisponivelGeral = contasComSaldo.reduce((acc, c) => acc + c.totalDisponivelValor, 0);

  if (contas.length > 0) {
    emitir({
      etapa: 'saldos',
      status: 'concluido',
      detalhe: `${contas.length} conta(s) consultada(s)`,
    });
    emitir({
      etapa: 'parcelas',
      status: contasComSaldo.length > 0 ? 'concluido' : 'pulado',
      detalhe:
        contasComSaldo.length > 0
          ? 'discriminação de depósitos pronta'
          : 'sem saldo — nada a discriminar',
    });
  } else {
    emitir({ etapa: 'saldos', status: 'pulado', detalhe: 'sem contas' });
    emitir({ etapa: 'parcelas', status: 'pulado', detalhe: 'sem contas' });
  }

  return {
    numeroProcesso: processo,
    contas,
    contasComSaldo,
    totalDisponivelGeral,
    totalDisponivelGeralTexto: formatarBrlSiscondj(totalDisponivelGeral),
    chamadasHttp,
    sessao: 'ativa',
  };
}

/**
 * Formata o resumo do saldo SISCONDJ em HTML estilizado pronto para colagem no CKEditor do PJe.
 */
export function formatarResumoSaldoHtml(
  entrada: ResultadoSaldoSiscondj | ContaSiscondj[],
  dataReferencia: Date = new Date(),
): string {
  const contas = Array.isArray(entrada) ? entrada : entrada.contas;
  const comSaldo = contas.filter((c) => c.totalDisponivelValor > 0);

  const pStyle =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:justify !important;text-indent:4.5cm;"';
  const itemStyle =
    'class="corpo" style="font-size:12pt;line-height:1.5;margin-left:1cm;text-align:justify !important;text-indent:4.5cm;"';

  if (comSaldo.length === 0) {
    return `<p ${pStyle}>Nenhuma conta com valor disponível encontrada.</p>`;
  }

  const dia = String(dataReferencia.getDate()).padStart(2, '0');
  const mes = String(dataReferencia.getMonth() + 1).padStart(2, '0');
  const ano = dataReferencia.getFullYear();
  const dataConferencia = `${dia}/${mes}/${ano}`;

  const partes: string[] = [`<p ${pStyle}>Data da conferência: ${dataConferencia}</p>`];

  comSaldo.forEach((conta, index) => {
    partes.push(`<p ${pStyle}>Conta judicial: ${escaparHtml(conta.numeroConta)}</p>`);
    partes.push(
      `<p ${pStyle}>Total disponível: ${escaparHtml(formatarBrlSiscondj(conta.totalDisponivelValor))}</p>`,
    );

    const depositos = conta.parcelas.filter(
      (p) => p.disponivelValor > 0 && p.data && p.depositante,
    );
    if (depositos.length > 0) {
      partes.push(`<p ${pStyle}>Discriminação de depósitos disponíveis:</p>`);
      for (const dep of depositos) {
        partes.push(
          `<p ${itemStyle}>• ${escaparHtml(dep.data)} - ${escaparHtml(dep.depositante)} - ${escaparHtml(formatarBrlSiscondj(dep.disponivelValor))}</p>`,
        );
      }
    } else {
      partes.push(
        `<p ${pStyle}>(Consultar parcelas individuais - expandir detalhes na tela)</p>`,
      );
    }

    if (index < comSaldo.length - 1) {
      partes.push(`<p ${pStyle}><br data-cke-filler="true"></p>`);
    }
  });

  return partes.join('');
}
