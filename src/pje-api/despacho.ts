import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  aguardarAssinatura,
  criarSinalizadorAutoAssinatura,
  ehBotaoNavegacaoOuTarefa,
  type OpcoesAutoAssinatura,
} from './assinatura-espera';
import { domTemSnackbarSucessoAssinatura } from '@/pje-api/fechar-aba';
import {
  nomeTransicaoDe,
  obterTarefaMaisRecente,
  transitarParaDestino,
  type TarefaProcesso,
  type TransicaoItemApi,
} from '@/pje-api/movimentos';
import {
  aplicarColarNoMarcador,
  buscarModeloPorNome,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  type LeitorClipboardFn,
  type TopicoMinuta,
} from '@/pje-api/processo';
import { atribuirVisibilidadePolo } from '@/pje-api/variados';

export interface DecisaoConferenciaInput {
  enviadoParaAssinatura: boolean;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
}

export interface TarefaVistaResposta {
  idTarefa?: number;
  nomeTarefa?: string;
  caminhoRecursoTarefa?: string;
}

export interface DefinicaoMovimento {
  id?: number;
  codigo?: number | string;
  codEvento?: number | string;
  codigoEvento?: number | string;
  descricao?: string;
  nome?: string;
  textoFinal?: string;
  agrupamento?: boolean;
  possuiComplemento?: boolean;
  temComplemento?: boolean;
  exigeComplemento?: boolean;
  complementos?: unknown[];
  filhos?: DefinicaoMovimento[];
  movimentos?: DefinicaoMovimento[];
}

export interface ComplementoMovimentoPayload {
  id: number;
  idOpcao?: number;
  valor?: string;
  tipoComplemento?: string;
  tipoComplementoDinamico?: string;
}

export interface MovimentoLancamentoItem {
  id: number;
  complementos?: ComplementoMovimentoPayload[];
}

export interface LancamentoMovimentoBody {
  idProcessoDocumento: number;
  assinar: boolean;
  movimentos: MovimentoLancamentoItem[];
}

export interface LancarMovimentosMinutaInput {
  idProcesso: number;
  idDoc: number;
  movimentosPossiveis?: unknown[];
  movimentoRaw?: string;
  tipoConfig?: string;
  tipoDocumento?: { id?: number; nomeTipoProcessoDocumento?: string };
  tarefa?: Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>;
  querAssinar: boolean;
}

export interface LancarMovimentosMinutaResultado {
  movsLancados: Array<number | string>;
  movBodyEnviado: LancamentoMovimentoBody | null;
}

export type EscolhaModoModeloDespacho = 'com_conclusao' | 'sem_conclusao' | null;

export interface ExecutarDespachoInput {
  idProcesso: number;
  tipo?: string;
  modelo?: string;
  htmlConteudo?: string;
  descricao?: string;
  sigilo?: string | boolean;
  darVisibilidade?: string | boolean;
  visibilidadePolo?: 'ativo' | 'passivo' | 'todos' | string;
  assinar?: string | boolean;
  semConclusao?: string | boolean;
  /** Quando true, anexa o 2o+ ato no corpo pos-conclusao sem cabecalho, numerando sequencialmente e preservando intimacoes. */
  anexarNaMinuta?: boolean;
  /** Bloco HTML opcional inserido logo após o cabeçalho/conclusão/Vistos do despacho (ex.: relatório de pesquisas). */
  inserirAposVistosHtml?: string;
  /** Quando preenchido, preserva o cabeçalho oficial (CONCLUSÃO + DESPACHO + Vistos) e substitui o corpo posterior. */
  substituirCorpoAposVistosHtml?: string;
  /** Mapa opcional de termos a substituir no HTML do modelo (ex.: `{ XXXXXXX: 'e323ab0' }`). */
  substituirTermos?: Record<string, string>;
  /** Quando `'sim'` / `true`, adiciona apenas o conteúdo do modelo (sem conclusão) na sequência do editor/minuta já pronta, sem alterar conclusão, sigilo, intimações ou movimentos. */
  diretoNoEditor?: string | boolean;
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
  comandosEspeciais?: string;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
  nomeBotao?: string;
  escolherModoModelo?: (titulo: string) => Promise<EscolhaModoModeloDespacho>;
  origin?: string;
}

export interface ExecutarDespachoResultado {
  ok: true;
  idDoc: number;
  idTarefa: number;
  tarefa: string;
  modelo: string;
  movimentos: Array<number | string>;
  assinarPendente: boolean;
  enviadoParaAssinatura: boolean;
  urlConferencia: string | null;
  urlConferenciaDisponivel: string;
  visibilidadesAplicadas?: number;
  diretoNoEditor?: 'dom' | 'api';
}

interface ConclusaoTipoItem {
  nomeBotao?: string;
  titulo?: string;
  descricao?: string;
  nome?: string;
}

interface ConclusaoMagistradosResposta {
  idMagistradoSugerido?: number;
  magistrados?: Array<{ id?: number }>;
  tipos?: ConclusaoTipoItem[];
}

interface ParametrosMinutaM {
  estruturasDocumento?: Array<{ id?: number; padraoFuncionalidade?: boolean; [k: string]: unknown }>;
  tiposDocumentoProcessoRecurso?: Array<{
    tipo?: { id: number; nomeTipoProcessoDocumento: string };
  }>;
  movimentosPossiveis?: unknown[];
  exibirCamposQuantidadesPericias?: boolean;
}

interface MetadadosMinutaM {
  id: number;
  version?: number;
  idBin?: number;
  md5?: string;
  idProcesso?: number;
  estruturaDocumento?: { id?: number; [k: string]: unknown };
}

interface IntimacaoItemApi {
  idTipoDestinatario?: number;
  tipoDestinatario?: string;
  descricaoTipoDestinatario?: string;
  parte?: boolean;
  domicilioEletronico?: boolean;
  ehDomicilioEletronico?: boolean;
  meioExpedicao?: string | { descricao?: string; sigla?: string } | null;
  descricaoMeioExpedicao?: string;
  tipoExpedicao?: string;
  marcado?: boolean;
  prazo?: number;
  [k: string]: unknown;
}

interface IntimacoesRespostaApi {
  enviarPEC?: boolean;
  intimacoes?: IntimacaoItemApi[];
  [k: string]: unknown;
}

interface ComplementoOpcaoApi {
  id?: number;
  codigo?: string | number;
  valor?: string;
}

interface ComplementoDefinicaoApi {
  id?: number;
  descricao?: string;
  nomeParametrizado?: string;
  parExcludente?: string;
  tipoComplemento?: string;
  tipoComplementoDinamico?: string;
  opcoes?: ComplementoOpcaoApi[];
}

interface MovimentoRespostaApi {
  id?: number;
  idEvento?: number;
  codigo?: number | string;
  codEvento?: number | string;
}

const MOVIMENTOS_TEXTO: Record<string, number> = {
  frustrada: 276,
  'execucao frustrada': 276,
  'sobrestamento frustrada': 276,
  bloqueio: 11382,
  'mero expediente': 11010,
};

/**
 * Regra pura de abertura de aba pós-salvo no despacho:
 * - Abre a aba de conferência por padrão (tanto ao minutar quanto ao enviar para assinatura),
 *   salvo quando `abrirConferencia` for explicitamente `'nao'` / `false`.
 */
export function resolverAberturaConferencia(input: DecisaoConferenciaInput): boolean {
  const temValorExplicito =
    input.abrirConferencia !== undefined && String(input.abrirConferencia).trim() !== '';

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

export function familiaEsperadaConclusao(conclusaoTipo?: string): 503 | 504 | 505 | null {
  const alvo = normalizarCompacto(conclusaoTipo || 'despacho');
  if (!alvo || alvo.includes('despacho')) return 503;
  if (alvo.includes('sentenc')) return 505;
  if (
    /decis|sobrest|suspens|bacen|idpj|homolog|admiss|extin|embarg|impugn|agrav|liminar|tutela/.test(
      alvo,
    )
  ) {
    return 504;
  }
  return null;
}

function textoPlanoHtml(fragmento: string): string {
  return String(fragmento || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Separa (cabecalhoAteVistos, corpoPosConclusao) sem depender de DOM.
 */
export function separarCabecalhoECorpoMinuta(html: string): { cabecalho: string; corpo: string } {
  if (!html) return { cabecalho: '', corpo: '' };
  const reVistos = /^\s*vistos\b/i;
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blocoRegex.exec(html)) !== null) {
    const tag = match[1]!;
    const conteudoInterno = match[2] ?? '';
    const textoPlano = textoPlanoHtml(conteudoInterno);
    if (!textoPlano) continue;

    if (reVistos.test(textoPlano)) {
      const fimMatch = match.index + match[0].length;
      const restoHtml = html.slice(fimMatch).trim();
      if (/<br\s*\/?>/i.test(conteudoInterno)) {
        const partes = conteudoInterno.split(/<br\s*\/?>/i);
        const idxBr = partes.findIndex((p) => reVistos.test(textoPlanoHtml(p)));
        if (idxBr >= 0 && idxBr < partes.length - 1) {
          const antesDentro = partes.slice(0, idxBr + 1).join('<br>').trim();
          const restoDentro = partes.slice(idxBr + 1).join('<br>').trim();
          if (restoDentro) {
            const cab = `${html.slice(0, match.index)}<${tag}>${antesDentro}</${tag}>`.trim();
            const corpo = `<${tag}>${restoDentro}</${tag}>${restoHtml ? restoHtml : ''}`.trim();
            return { cabecalho: cab, corpo };
          }
        }
      }
      return { cabecalho: html.slice(0, fimMatch).trim(), corpo: restoHtml };
    }
  }
  return { cabecalho: '', corpo: html.trim() };
}

/**
 * Remove o cabeçalho "Vistos..." do HTML sem depender de DOM (`document`/`DOMParser`).
 */
export function cortarAposVistos(html: string): string {
  if (!html) return '';
  const { cabecalho, corpo } = separarCabecalhoECorpoMinuta(html);
  if (cabecalho && corpo) return corpo;

  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let corteIdx = 0;
  let vistosBlocos = 0;
  while ((match = blocoRegex.exec(html)) !== null && vistosBlocos < 3) {
    vistosBlocos++;
    const t = normalizarCompacto(textoPlanoHtml(match[2] ?? ''));
    if (!t) continue;
    if (t === 'conclusao' || t.includes('faco os presentes autos conclusos') || t.includes('autos conclusos')) {
      corteIdx = match.index + match[0].length;
    } else {
      break;
    }
  }
  if (corteIdx > 0) {
    const resto = html.slice(corteIdx).trim();
    if (resto) return resto;
  }
  return html.trim();
}

function prefixarPrimeiroBlocoHtml(html: string, prefixo: string): string {
  if (!html || !prefixo) return html || '';
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blocoRegex.exec(html)) !== null) {
    const completo = match[0]!;
    const interno = match[2] ?? '';
    const texto = textoPlanoHtml(interno);
    if (!texto) continue;
    if (/^\s*\d+\.\s+/.test(texto)) return html;

    const mInline = /^(\s*(?:<(?:strong|b|span|em|i|u|font)\b[^>]*>\s*)*)/i.exec(interno);
    const posIn = mInline ? mInline[0].length : 0;
    const novoInterno = `${interno.slice(0, posIn)}${prefixo}${interno.slice(posIn)}`;
    const idxInterno = completo.indexOf(interno);
    const novoBloco =
      idxInterno >= 0
        ? `${completo.slice(0, idxInterno)}${novoInterno}${completo.slice(idxInterno + interno.length)}`
        : completo;
    return `${html.slice(0, match.index)}${novoBloco}${html.slice(match.index + completo.length)}`;
  }
  return `<p>${prefixo}${html}</p>`;
}

function proximoNumeroAto(corpoExistente: string): { proximo: number; jaNumerado: boolean } {
  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  let maxNum = 0;
  while ((match = blocoRegex.exec(corpoExistente || '')) !== null) {
    const texto = textoPlanoHtml(match[2] ?? '');
    const mNum = /^\s*(\d+)\.\s+/.exec(texto);
    if (mNum) {
      const n = Number(mNum[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  if (maxNum >= 1) return { proximo: maxNum + 1, jaNumerado: true };
  return { proximo: 2, jaNumerado: false };
}

export function injetarHtmlAposVistos(html: string, blocoHtml: string): string {
  if (!blocoHtml || !textoPlanoHtml(blocoHtml)) return html || '';
  if (!textoPlanoHtml(html)) return blocoHtml;
  const { cabecalho, corpo } = separarCabecalhoECorpoMinuta(html);
  return [cabecalho, blocoHtml.trim(), corpo].filter(Boolean).join('\n');
}

export function substituirCorpoHtmlAposVistos(html: string, novoCorpoHtml: string): string {
  if (!novoCorpoHtml || !textoPlanoHtml(novoCorpoHtml)) return html || '';
  if (!textoPlanoHtml(html)) return novoCorpoHtml.trim();
  const { cabecalho } = separarCabecalhoECorpoMinuta(html);
  return [cabecalho, novoCorpoHtml.trim()].filter(Boolean).join('\n');
}

/**
 * Mescla um 2o+ ato no corpo pos-conclusao da minuta existente, removendo o trecho
 * de conclusao do novo ato e numerando os atos sequencialmente (1., 2., 3. ...).
 */
export function mesclarHtmlAtosMinuta(htmlExistente: string, htmlNovo: string): string {
  if (!textoPlanoHtml(htmlExistente)) return htmlNovo || '';
  if (!textoPlanoHtml(htmlNovo)) return htmlExistente || '';

  const { cabecalho, corpo: corpoExistenteBruto } = separarCabecalhoECorpoMinuta(htmlExistente);
  if (!textoPlanoHtml(corpoExistenteBruto)) return htmlNovo || '';

  const corpoNovoBruto = cortarAposVistos(htmlNovo);
  if (!textoPlanoHtml(corpoNovoBruto)) return htmlExistente || '';

  const { proximo, jaNumerado } = proximoNumeroAto(corpoExistenteBruto);
  const corpoExistente = jaNumerado
    ? corpoExistenteBruto
    : prefixarPrimeiroBlocoHtml(corpoExistenteBruto, '1. ');
  const corpoNovo = prefixarPrimeiroBlocoHtml(corpoNovoBruto, `${proximo}. `);

  return [cabecalho, corpoExistente, corpoNovo].filter(Boolean).join('\n');
}

/**
 * Conduz o processo até a tarefa de elaboração correta (`500 -> 502 -> 503/504/505`),
 * usando o motor robusto `transitarParaDestino` (com auto-cancelamento de expedientes e
 * auto-encerramento de sobrestamento 333), `application/x-www-form-urlencoded` em
 * `POST /tarefas/502/conclusao` e lock da tarefa final.
 */
export async function concluirParaMinutar(
  idProcesso: number,
  conclusaoTipo = 'Despacho',
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaProcesso> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  let tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa) {
    throw new Error('Tarefa atual não encontrada');
  }

  const ehElaborar = (nome: string): boolean => {
    const n = normalizarCompacto(nome);
    return (
      n.includes('elaborar despacho') ||
      n.includes('elaborar decisao') ||
      n.includes('elaborar sentenca')
    );
  };
  const ehAssinar = (nome: string): boolean => {
    const n = normalizarCompacto(nome);
    return (
      n.includes('assinar despacho') ||
      n.includes('assinar decisao') ||
      n.includes('assinar sentenca')
    );
  };

  let jaElaborar = ehElaborar(tarefa.nomeTarefa);

  if (ehAssinar(tarefa.nomeTarefa)) {
    const pos = await transitarParaDestino(idProcesso, 'Voltar para elaboração', client);
    const atualizada = pos.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
    if (atualizada) {
      tarefa = atualizada;
      jaElaborar = ehElaborar(tarefa.nomeTarefa);
    }
  }

  const famEsp = familiaEsperadaConclusao(conclusaoTipo);
  if (
    jaElaborar &&
    famEsp &&
    [503, 504, 505].includes(Number(tarefa.idTarefa)) &&
    Number(tarefa.idTarefa) !== famEsp
  ) {
    const idT = Number(tarefa.idTarefa);
    const rTr = await client
      .request<TransicaoItemApi[]>(`${base}/tarefas/${idT}/transicoes`)
      .catch(() => ({ data: [] as TransicaoItemApi[] }));
    const trs = (Array.isArray(rTr.data) ? rTr.data : []).filter(
      (t) => t && (typeof t === 'string' || t.transicaoDisponivel !== false),
    );
    const canc = trs.find((t) => /cancelar|analise|retornar/.test(normalizarCompacto(nomeTransicaoDe(t))));
    if (canc) {
      await client
        .request(`${base}/tarefas/${idT}/`, {
          method: 'PUT',
          body: { idProcesso: Number(idProcesso) },
        })
        .catch(() => undefined);
      await client.request(`${base}/tarefas/${idT}/transicoes`, {
        method: 'POST',
        body: {
          idProcesso: Number(idProcesso),
          idTarefaOrigem: idT,
          nomeTransicaoDestino: nomeTransicaoDe(canc),
        },
      });
      const atualizada = await obterTarefaMaisRecente(idProcesso, client);
      if (atualizada) tarefa = atualizada;
      jaElaborar = false;
    }
  }

  if (!jaElaborar) {
    for (let hop = 0; hop < 3 && Number(tarefa.idTarefa) !== 502; hop++) {
      await client
        .request(`${base}/tarefas/${tarefa.idTarefa}/`, {
          method: 'PUT',
          body: { idProcesso: Number(idProcesso) },
        })
        .catch(() => undefined);

      try {
        const resConc = await transitarParaDestino(idProcesso, 'Conclusão ao magistrado', client);
        const prox = resConc.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
        if (prox) tarefa = prox;
      } catch (errConc) {
        if (hop === 0 && Number(tarefa.idTarefa) !== 500) {
          const resAnalise = await transitarParaDestino(idProcesso, 'Análise', client);
          const viaAnalise =
            resAnalise.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
          if (viaAnalise) tarefa = viaAnalise;
        } else {
          throw errConc;
        }
      }
    }

    const magsRes = await client.request<ConclusaoMagistradosResposta>(
      `${base}/tarefas/502/conclusao/magistrados`,
    );
    const mags = magsRes.data ?? {};
    let tipos = Array.isArray(mags.tipos) ? mags.tipos : [];
    if (tipos.length === 0) {
      const rt = await client.request<ConclusaoTipoItem[]>(`${base}/tarefas/502/conclusao/tipos`);
      if (Array.isArray(rt.data)) tipos = rt.data;
    }

    const alvo = normalizarCompacto(conclusaoTipo || 'Despacho');
    const nomeTipo = (t: ConclusaoTipoItem): string =>
      t.nomeBotao ?? t.titulo ?? t.descricao ?? t.nome ?? '';

    const tipoObj =
      tipos.find((t) => normalizarCompacto(nomeTipo(t)) === alvo) ??
      tipos.find((t) => normalizarCompacto(nomeTipo(t)).startsWith(alvo)) ??
      tipos.find((t) => normalizarCompacto(nomeTipo(t)).includes(alvo)) ??
      tipos.find((t) => alvo !== '' && alvo.includes(normalizarCompacto(nomeTipo(t)))) ??
      tipos.find((t) => normalizarCompacto(nomeTipo(t)) === 'despacho') ??
      tipos[0];

    if (!tipoObj) {
      throw new Error(`Tipo de conclusão "${conclusaoTipo}" não encontrado`);
    }

    const idMag = mags.idMagistradoSugerido ?? mags.magistrados?.[0]?.id ?? '';
    const form = new URLSearchParams({
      tituloConclusao: nomeTipo(tipoObj),
      idMagistrado: String(idMag),
    }).toString();

    await client.request(`${base}/tarefas/502/conclusao`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: form,
    });

    const novaTarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!novaTarefa) {
      throw new Error('Tarefa de elaboração não encontrada após conclusão');
    }
    tarefa = novaTarefa;
  }

  await client.request(`${base}/tarefas/${tarefa.idTarefa}/`, {
    method: 'PUT',
    body: { idProcesso: Number(idProcesso) },
  });

  return tarefa;
}

function achatarDefinicoesMovimento(
  lista: unknown,
  out: DefinicaoMovimento[] = [],
): DefinicaoMovimento[] {
  if (!Array.isArray(lista)) return out;
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const def = item as DefinicaoMovimento;
    if (def.id && !def.agrupamento) {
      out.push(def);
    }
    if (Array.isArray(def.filhos) && def.filhos.length > 0) {
      achatarDefinicoesMovimento(def.filhos, out);
    }
    if (Array.isArray(def.movimentos) && def.movimentos.length > 0) {
      achatarDefinicoesMovimento(def.movimentos, out);
    }
  }
  return out;
}

function codigoDefinicaoMov(d: DefinicaoMovimento): string {
  const v = d.codigo ?? d.codEvento ?? d.codigoEvento;
  return v !== undefined && v !== null ? String(v).trim() : '';
}

function temComplementoObrigatorio(d: DefinicaoMovimento): boolean {
  if (d.possuiComplemento === true || d.temComplemento === true || d.exigeComplemento === true) {
    return true;
  }
  return Array.isArray(d.complementos) && d.complementos.length > 0;
}

function ehErroQuantidadePericias(err: unknown): boolean {
  let texto = '';
  if (err instanceof Error) {
    texto = err.message;
  } else if (typeof err === 'string') {
    texto = err;
  } else if (err && typeof err === 'object') {
    try {
      texto = JSON.stringify(err);
    } catch {
      texto = String(err);
    }
  }
  const n = normalizarCompacto(texto);
  return n.includes('quantidade de pericia') || (n.includes('pericia') && n.includes('erro ao salvar'));
}

export function parsearEspecificacaoMovimentos(raw: string): string[][] {
  const s = String(raw ?? '').trim().replace(/\)\s*-\s*/g, '),');
  if (!s) return [];
  const gruposRaw: string[] = [];
  for (const blocoPv of s.split(';').map((x) => x.trim()).filter(Boolean)) {
    let buf = '';
    let nivelParen = 0;
    for (let i = 0; i < blocoPv.length; i++) {
      const ch = blocoPv[i]!;
      if (ch === '(') {
        nivelParen++;
        buf += ch;
        continue;
      }
      if (ch === ')') {
        nivelParen = Math.max(0, nivelParen - 1);
        buf += ch;
        continue;
      }
      if (ch === '-' && nivelParen === 0) {
        const depois = blocoPv.slice(i + 1);
        const ehCnj = /\d{7}$/.test(buf);
        const ehArtigoLetra = /^[A-Za-z]\b/.test(depois);
        const ehCodDesc = /^\s*\d+\s*$/.test(buf) && /^\s*[A-Za-zÀ-ÿ]/.test(depois);
        if (!ehCnj && !ehArtigoLetra && !ehCodDesc && buf.trim() && depois.trim()) {
          gruposRaw.push(buf.trim());
          buf = '';
          continue;
        }
      }
      buf += ch;
    }
    if (buf.trim()) gruposRaw.push(buf.trim());
  }

  return gruposRaw
    .map((g) => g.split(/[+,/]/).map((x) => x.trim()).filter(Boolean))
    .filter((arr) => arr.length > 0);
}

async function resolverComplementosMovimento(
  idProcesso: number,
  idMov: number,
  termos: string[],
  client: PjeApiClient,
): Promise<ComplementoMovimentoPayload[]> {
  if (termos.length === 0) return [];
  let defsComp: ComplementoDefinicaoApi[] = [];
  try {
    const rc = await client.request<ComplementoDefinicaoApi[]>(
      `/pje-comum-api/api/lancadormovimentos/${idProcesso}/${idMov}/complementos`,
      { params: { filtrarLancamentoManual: 'true' } },
    );
    if (Array.isArray(rc.data)) defsComp = rc.data;
  } catch {
    defsComp = [];
  }

  const out: ComplementoMovimentoPayload[] = [];
  const usados = new Set<number>();
  const excluidos = new Set<string>();

  for (const termo of termos) {
    const limpo = termo.replace(/[()]+/g, '').trim();
    if (!limpo) continue;
    const tNorm = normalizarCompacto(limpo);
    const mCodPuro = limpo.match(/^(\d+)$/);
    const mCodPref = limpo.match(/^(\d+)\s*[-–:]\s*(.+)$/);
    const tCod = mCodPuro ? mCodPuro[1]! : mCodPref ? mCodPref[1]! : '';
    const tTxtNorm = mCodPref ? normalizarCompacto(mCodPref[2]!) : tNorm;
    const palavrasT = tTxtNorm.split(' ').filter(Boolean);

    const buscarMatch = (
      modo: 'exato' | 'substr' | 'palavras',
    ): { cdef: ComplementoDefinicaoApi; op: ComplementoOpcaoApi } | null => {
      for (const cdef of defsComp) {
        if (!cdef || typeof cdef.id !== 'number' || usados.has(cdef.id)) continue;
        const cdesc = normalizarCompacto(cdef.descricao ?? cdef.nomeParametrizado ?? '');
        if (cdesc && excluidos.has(cdesc)) continue;
        for (const op of cdef.opcoes ?? []) {
          if (!op) continue;
          const opCod = String(op.codigo ?? '').trim();
          const opId = String(op.id ?? '').trim();
          const opValRaw = String(op.valor ?? '');
          const opVal = normalizarCompacto(opValRaw);
          const opValSp = normalizarCompacto(opValRaw.replace(/[()]+/g, ' '));
          if (modo === 'exato') {
            if (tCod && (opCod === tCod || opId === tCod)) {
              return { cdef, op };
            }
            if (tTxtNorm && (opVal === tTxtNorm || opValSp === tTxtNorm)) {
              return { cdef, op };
            }
          } else if (modo === 'substr') {
            if (tTxtNorm && (opVal.includes(tTxtNorm) || opValSp.includes(tTxtNorm))) {
              return { cdef, op };
            }
          } else if (palavrasT.length > 1 && palavrasT.every((w) => opValSp.includes(w))) {
            return { cdef, op };
          }
        }
      }
      return null;
    };

    const match = buscarMatch('exato') ?? buscarMatch('substr') ?? buscarMatch('palavras');
    if (match && typeof match.cdef.id === 'number') {
      usados.add(match.cdef.id);
      const pe = normalizarCompacto(match.cdef.parExcludente ?? '');
      if (pe) excluidos.add(pe);
      const compItem: ComplementoMovimentoPayload = {
        id: match.cdef.id,
        idOpcao: match.op.id,
        tipoComplemento: match.cdef.tipoComplemento,
      };
      // Obrigatório pelo PJe para complementos DINAMICO (sem ele ocorre HTTP 500 PJE-115)
      if (match.cdef.tipoComplementoDinamico) {
        compItem.tipoComplementoDinamico = match.cdef.tipoComplementoDinamico;
      }
      out.push(compItem);
    } else {
      const livre = defsComp.find((c) => {
        if (typeof c.id !== 'number' || usados.has(c.id)) return false;
        const cdesc = normalizarCompacto(c.descricao ?? c.nomeParametrizado ?? '');
        if (cdesc && excluidos.has(cdesc)) return false;
        return String(c.tipoComplemento ?? '').toUpperCase() === 'LIVRE';
      });
      if (livre && typeof livre.id === 'number') {
        usados.add(livre.id);
        const peL = normalizarCompacto(livre.parExcludente ?? '');
        if (peL) excluidos.add(peL);
        out.push({
          id: livre.id,
          valor: limpo,
          tipoComplemento: livre.tipoComplemento,
        });
      }
    }
  }

  return out;
}

export async function lancarMovimentosMinuta(
  input: LancarMovimentosMinutaInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LancarMovimentosMinutaResultado> {
  const { idProcesso, idDoc, querAssinar } = input;
  const rawMov = String(input.movimentoRaw ?? '').trim();
  const temMovExplicito = Boolean(rawMov) && normalizarCompacto(rawMov) !== 'nenhum';
  if (!temMovExplicito && !querAssinar) {
    return { movsLancados: [], movBodyEnviado: null };
  }

  let defsPossiveisCache: DefinicaoMovimento[] | null = null;
  const carregarDefsPossiveis = async (): Promise<DefinicaoMovimento[]> => {
    if (defsPossiveisCache !== null) return defsPossiveisCache;
    const rawPoss = Array.isArray(input.movimentosPossiveis) ? input.movimentosPossiveis : [];
    if (rawPoss.length === 0) {
      defsPossiveisCache = [];
      return defsPossiveisCache;
    }
    try {
      const rPoss = await client.request<DefinicaoMovimento[]>(
        '/pje-comum-api/api/definicaomovimentos',
        {
          method: 'POST',
          params: { agrupamento: 'true' },
          body: rawPoss,
        },
      );
      const dados = Array.isArray(rPoss.data) ? rPoss.data : [];
      const achatados = achatarDefinicoesMovimento(dados, []);
      defsPossiveisCache =
        achatados.length > 0 ? achatados : dados.filter((d) => Boolean(d && Number(d.id)));
    } catch {
      defsPossiveisCache = [];
    }
    return defsPossiveisCache;
  };

  const resolverIdPorCodigo = async (codMov: number): Promise<number | null> => {
    if (!codMov) return null;
    try {
      const rDef = await client.request<DefinicaoMovimento[]>(
        '/pje-comum-api/api/definicaomovimentos',
        {
          method: 'POST',
          params: { agrupamento: 'false' },
          body: [codMov],
        },
      );
      const defs = Array.isArray(rDef.data) ? rDef.data : [];
      if (defs.length > 0) {
        const exact =
          defs.find((d) => codigoDefinicaoMov(d) === String(codMov) || Number(d.id) === codMov) ??
          defs[0];
        if (exact && Number(exact.id)) return Number(exact.id);
      }
    } catch {
      // Tenta fallback nos movimentos possíveis da minuta
    }
    const poss = await carregarDefsPossiveis();
    const foundPoss = poss.find(
      (d) => codigoDefinicaoMov(d) === String(codMov) || Number(d.id) === codMov,
    );
    return foundPoss && Number(foundPoss.id) ? Number(foundPoss.id) : null;
  };

  const normMovTexto = (t: string): string =>
    normalizarCompacto(String(t ?? '').replace(/\(s\)/gi, '').replace(/[()]+/g, ' '));
  const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const resolverIdPorTexto = async (texto: string): Promise<number | null> => {
    const movNorm = normMovTexto(texto);
    if (!movNorm) return null;
    const poss = await carregarDefsPossiveis();
    if (poss.length > 0) {
      const palavrasAlvo = movNorm.split(' ').filter(Boolean);
      const reFrase = new RegExp(`\\b${escRe(movNorm)}\\b`);
      const rePalavras = palavrasAlvo.map((w) => new RegExp(`\\b${escRe(w)}`));
      let melhor: DefinicaoMovimento | null = null;
      let melhorPrio = 99;
      let melhorLen = Number.POSITIVE_INFINITY;
      for (const item of poss) {
        if (!Number(item.id)) continue;
        const descRaw = item.descricao ?? item.nome ?? item.textoFinal ?? '';
        const descNorm = normMovTexto(descRaw);
        if (!descNorm) continue;
        let prio = 99;
        if (descNorm === movNorm) prio = 1;
        else if (reFrase.test(descNorm)) prio = 2;
        else if (rePalavras.length > 0 && rePalavras.every((rx) => rx.test(descNorm))) prio = 3;
        else if (descNorm.includes(movNorm)) prio = 4;
        else if (palavrasAlvo.length > 0 && palavrasAlvo.every((w) => descNorm.includes(w))) {
          prio = 5;
        }
        if (prio < melhorPrio || (prio === melhorPrio && prio < 99 && descNorm.length < melhorLen)) {
          melhorPrio = prio;
          melhorLen = descNorm.length;
          melhor = item;
          if (prio === 1) break;
        }
      }
      if (melhor?.id) return Number(melhor.id);
    }
    for (const [kTxt, vCod] of Object.entries(MOVIMENTOS_TEXTO)) {
      if (movNorm.includes(kTxt)) {
        return resolverIdPorCodigo(vCod);
      }
    }
    const mFallback = texto.match(/\b(\d+)\b/);
    if (mFallback?.[1]) {
      return resolverIdPorCodigo(Number(mFallback[1]));
    }
    return null;
  };

  const resolverIdMovimento = async (tok: string): Promise<number | null> => {
    const limpo = tok.trim();
    if (!limpo) return null;
    const mPuro = limpo.match(/^(\d+)$/);
    const mPref = limpo.match(/^(\d+)\s*[-–:]\s+/);
    if (mPuro?.[1] || mPref?.[1]) {
      return resolverIdPorCodigo(Number(mPuro?.[1] ?? mPref?.[1]));
    }
    return resolverIdPorTexto(limpo);
  };

  const movs: MovimentoLancamentoItem[] = [];
  if (temMovExplicito) {
    const grupos = parsearEspecificacaoMovimentos(rawMov);
    for (const partesMov of grupos) {
      const primeiroTok = partesMov[0] ?? '';
      const termosComp = partesMov.slice(1);
      const idMov = await resolverIdMovimento(primeiroTok);
      if (idMov) {
        const comps =
          termosComp.length > 0
            ? await resolverComplementosMovimento(idProcesso, idMov, termosComp, client)
            : [];
        const itemMov: MovimentoLancamentoItem = { id: idMov };
        if (comps.length > 0) itemMov.complementos = comps;
        movs.push(itemMov);
      }
    }
  }

  if (movs.length === 0 && querAssinar) {
    try {
      const rTemp = await client.request<MovimentoRespostaApi[]>(
        `/pje-comum-api/api/processos/id/${idProcesso}/movimentos/temporario/documento/${idDoc}`,
      );
      if (Array.isArray(rTemp.data) && rTemp.data.length > 0) {
        const existentes = rTemp.data
          .map((m) => m.codEvento ?? m.codigo ?? m.idEvento ?? m.id)
          .filter((v): v is number | string => v !== undefined && v !== null);
        return { movsLancados: existentes, movBodyEnviado: null };
      }
    } catch {
      // Sem movimentos temporários existentes
    }

    const poss = await carregarDefsPossiveis();
    const ehDespacho =
      Number(input.tipoDocumento?.id) === 63 ||
      Number(input.tarefa?.idTarefa) === 503 ||
      normalizarCompacto(
        input.tipoConfig ?? input.tipoDocumento?.nomeTipoProcessoDocumento ?? '',
      ).includes('despach');

    let idPadrao: number | null = null;
    if (ehDespacho) {
      const m11010 = poss.find(
        (d) =>
          codigoDefinicaoMov(d) === '11010' ||
          Number(d.id) === 11010 ||
          normalizarCompacto(d.descricao ?? d.nome ?? '').includes('mero expediente'),
      );
      idPadrao = (m11010?.id ? Number(m11010.id) : null) ?? (await resolverIdPorCodigo(11010));
    }
    if (!idPadrao && poss.length > 0) {
      const semComp = poss.find((d) => Number(d.id) && !temComplementoObrigatorio(d));
      const primeiroValido = semComp ?? poss.find((d) => Number(d.id));
      if (primeiroValido?.id) idPadrao = Number(primeiroValido.id);
    }
    if (idPadrao) {
      movs.push({ id: idPadrao });
    }
  }

  if (movs.length === 0) {
    return { movsLancados: [], movBodyEnviado: null };
  }

  const movBodyEnviado: LancamentoMovimentoBody = {
    idProcessoDocumento: Number(idDoc),
    assinar: true,
    movimentos: movs,
  };

  let rMovData: MovimentoRespostaApi[] | undefined;
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const rMov = await client.request<MovimentoRespostaApi[]>(
        `/pje-comum-api/api/lancadormovimentos/${idProcesso}`,
        {
          method: 'POST',
          body: movBodyEnviado,
        },
      );
      rMovData = rMov.data;
      break;
    } catch (err) {
      if (tentativa === 1 && ehErroQuantidadePericias(err)) {
        try {
          await client.request(
            `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
          );
        } catch {
          // Segue para nova tentativa do POST
        }
        continue;
      }
      throw err;
    }
  }

  const movsLancados: Array<number | string> = Array.isArray(rMovData)
    ? rMovData
        .map((m) => m.codEvento ?? m.codigo ?? m.id)
        .filter((v): v is number | string => v !== undefined && v !== null)
    : movs.map((m) => m.id);

  return { movsLancados, movBodyEnviado };
}

function ehIntimacaoPerito(item: IntimacaoItemApi): boolean {
  if (Number(item.idTipoDestinatario) === 7) return true;
  const td = normalizarCompacto(item.tipoDestinatario ?? item.descricaoTipoDestinatario ?? '');
  if (td.includes('perito')) return true;
  return item.parte === false && !Number(item.idTipoDestinatario);
}

function ehIntimacaoDomicilio(item: IntimacaoItemApi): boolean {
  if (item.domicilioEletronico === true || item.ehDomicilioEletronico === true) return true;
  const meioRaw =
    item.meioExpedicao && typeof item.meioExpedicao === 'object'
      ? (item.meioExpedicao.descricao ?? item.meioExpedicao.sigla ?? '')
      : (item.meioExpedicao ?? '');
  const meio = normalizarCompacto(
    meioRaw || item.descricaoMeioExpedicao || item.tipoExpedicao || '',
  );
  if (
    meio === 't' ||
    meio === 'domicilio' ||
    meio.includes('domicilio') ||
    meio.includes('domic.')
  ) {
    return true;
  }
  const td = normalizarCompacto(item.tipoDestinatario ?? item.descricaoTipoDestinatario ?? '');
  return td.includes('domicilio');
}

function parseComandosInterno(raw?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  const inner = String(raw).trim().replace(/^\[|\]$/g, '');
  for (const part of inner.split(';')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const k = normalizarCompacto(part.slice(0, idx));
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function escreverHtmlNoEditorDom(
  html: string,
  modo: 'anexar' | 'substituir' = 'anexar',
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): boolean {
  if (!rootDoc) return false;

  const combinar = (atual: string): string => {
    if (modo === 'substituir') return html;
    return atual.trim() ? `${atual}\n${html}` : html;
  };

  const tentarEmDoc = (doc: Document): boolean => {
    try {
      const editable = doc.querySelector<HTMLElement>(
        '.ck-editor__editable[contenteditable="true"], .ck-editor__editable, [contenteditable="true"].cke_editable',
      );
      if (editable) {
        const edCk = editable as HTMLElement & {
          ckeditorInstance?: { getData?: () => string; setData?: (d: string) => void };
        };
        const parentCk = editable.closest('.ck-editor') as
          | (HTMLElement & {
              ckeditorInstance?: { getData?: () => string; setData?: (d: string) => void };
            })
          | null;
        const inst = edCk.ckeditorInstance ?? parentCk?.ckeditorInstance;
        if (inst && typeof inst.setData === 'function') {
          const atual = typeof inst.getData === 'function' ? String(inst.getData() ?? '') : '';
          inst.setData(combinar(atual));
          return true;
        }
        editable.focus();
        const atual = editable.innerHTML ?? '';
        editable.innerHTML = combinar(atual);
        editable.dispatchEvent(new Event('input', { bubbles: true }));
        editable.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      const win = doc.defaultView as unknown as {
        CKEDITOR?: {
          instances?: Record<
            string,
            { getData?: () => string; setData?: (h: string) => void; insertHtml?: (h: string) => void }
          >;
        };
      } | null;
      const ck =
        win?.CKEDITOR ??
        (globalThis as unknown as {
          CKEDITOR?: {
            instances?: Record<
              string,
              { getData?: () => string; setData?: (h: string) => void; insertHtml?: (h: string) => void }
            >;
          };
        }).CKEDITOR;
      if (ck?.instances) {
        const inst = Object.values(ck.instances)[0];
        if (inst) {
          if (typeof inst.setData === 'function') {
            const atual = typeof inst.getData === 'function' ? String(inst.getData() ?? '') : '';
            inst.setData(combinar(atual));
            return true;
          }
          if (modo === 'anexar' && typeof inst.insertHtml === 'function') {
            inst.insertHtml(html);
            return true;
          }
        }
      }
    } catch {
      // ignora erro de acesso em iframe/editor
    }
    return false;
  };

  if (tentarEmDoc(rootDoc)) return true;

  try {
    const iframes = rootDoc.querySelectorAll<HTMLIFrameElement>(
      'iframe.cke_wysiwyg_frame, iframe[title*="Editor"], iframe',
    );
    for (const ifr of Array.from(iframes)) {
      try {
        const idoc = ifr.contentDocument;
        if (idoc && tentarEmDoc(idoc)) return true;
      } catch {
        // cross-origin
      }
    }
  } catch {
    // sem iframes acessíveis
  }
  return false;
}

function anexarHtmlNaSequenciaEditorDom(
  htmlSemConclusao: string,
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): boolean {
  return escreverHtmlNoEditorDom(htmlSemConclusao, 'anexar', rootDoc);
}

export interface ContextoEditorMinutar {
  idProcesso: number;
  idTarefaUrl: number;
  familia: 503 | 504 | 505;
  nomeTarefa: string;
  url: string;
}

function familiaDeNomeTarefaMinutar(texto?: string | null): 503 | 504 | 505 | null {
  const norm = normalizarCompacto(texto || '');
  if (!norm) return null;
  if (norm.includes('elaborar despacho') || norm.includes('minutar despacho')) return 503;
  if (norm.includes('elaborar sentenca') || norm.includes('minutar sentenca')) return 505;
  if (norm.includes('elaborar decisao') || norm.includes('minutar decisao')) return 504;
  return null;
}

function nomePadraoFamiliaConclusao(fam: 503 | 504 | 505): string {
  if (fam === 505) return 'Elaborar sentença';
  if (fam === 504) return 'Elaborar decisão';
  return 'Elaborar despacho';
}

function detectarFamiliaEditorDom(doc?: Document): 503 | 504 | 505 | null {
  if (!doc) return null;
  try {
    const seletores = [
      'h1',
      'h2',
      'h3',
      '.titulo-tarefa',
      '.nome-tarefa',
      '[class*="titulo-tarefa"]',
      '[class*="nome-tarefa"]',
      'mat-toolbar',
    ];
    for (const sel of seletores) {
      const els = doc.querySelectorAll(sel);
      for (const el of Array.from(els)) {
        const fam = familiaDeNomeTarefaMinutar(el.textContent);
        if (fam) return fam;
      }
    }
    const famTitle = familiaDeNomeTarefaMinutar(doc.title);
    if (famTitle) return famTitle;
  } catch {
    // ignora falha de leitura de DOM
  }
  return null;
}

/**
 * Verifica se a janela atual já está em `/processo/{idProcesso}/tarefa/{id}/minutar`
 * para o mesmo processo e com a conclusão (503 Despacho / 504 Decisão / 505 Sentença)
 * compatível com a ação solicitada.
 */
export async function detectarEditorMinutarCompativel(
  idProcesso: number,
  conclusaoTipo: string | undefined,
  client: PjeApiClient = pjeClientPadrao,
  urlAtual: string = typeof location !== 'undefined' ? location.href : '',
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): Promise<ContextoEditorMinutar | null> {
  if (!urlAtual) return null;
  const m = /\/processo\/(\d+)\/tarefa\/(\d+)\/minutar(?:[/?#]|$)/i.exec(urlAtual);
  if (!m) return null;

  const idProcUrl = Number(m[1]);
  const idTarefaUrl = Number(m[2]);
  if (!Number.isFinite(idProcUrl) || idProcUrl !== Number(idProcesso)) return null;

  const famEsperada = familiaEsperadaConclusao(conclusaoTipo || 'Despacho');
  if (!famEsperada) return null;

  // 1) Se o segmento /tarefa/{id}/minutar já for 503/504/505, valida direto
  if (idTarefaUrl === 503 || idTarefaUrl === 504 || idTarefaUrl === 505) {
    if (idTarefaUrl !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: idTarefaUrl,
      nomeTarefa: nomePadraoFamiliaConclusao(idTarefaUrl),
      url: urlAtual,
    };
  }

  // 2) Tenta identificar a tarefa pelo cabeçalho/título da página /minutar no DOM
  const famDom = detectarFamiliaEditorDom(rootDoc);
  if (famDom) {
    if (famDom !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: famDom,
      nomeTarefa: nomePadraoFamiliaConclusao(famDom),
      url: urlAtual,
    };
  }

  // 3) Fallback leve (somente leitura): consulta a tarefa atual do processo via API
  try {
    const tarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!tarefa) return null;
    const idT = Number(tarefa.idTarefa);
    const famApi: 503 | 504 | 505 | null =
      idT === 503 || idT === 504 || idT === 505
        ? idT
        : familiaDeNomeTarefaMinutar(tarefa.nomeTarefa);
    if (!famApi || famApi !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: famApi,
      nomeTarefa: tarefa.nomeTarefa || nomePadraoFamiliaConclusao(famApi),
      url: urlAtual,
    };
  } catch {
    return null;
  }
}

/**
 * Modo "Direto no editor": busca apenas o modelo, remove a conclusão (após "Vistos")
 * e adiciona o conteúdo na sequência do editor aberto (DOM) ou da minuta M já pronta (API),
 * sem alterar conclusão, sigilo, intimações, prazos, movimentos ou assinatura.
 */
export async function executarDespachoDiretoNoEditor(
  input: ExecutarDespachoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExecutarDespachoResultado> {
  const { idProcesso } = input;
  let htmlBruto = '';
  let modeloTitulo = '';
  if (input.modelo && input.modelo.trim()) {
    const modelo = await buscarModeloPorNome(input.modelo, client);
    if (!modelo) {
      throw new Error(`Modelo "${input.modelo}" não encontrado`);
    }
    modeloTitulo = modelo.titulo;
    htmlBruto = await obterCorpoModelo(modelo.id, idProcesso, client);
  } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
    htmlBruto = input.htmlConteudo;
    modeloTitulo = (input.descricao || 'Despacho').trim();
  } else {
    throw new Error('Informe o nome do modelo PJe para a ação "Direto no editor".');
  }

  const htmlSemConclusao = cortarAposVistos(htmlBruto).trim();
  if (!htmlSemConclusao) {
    throw new Error(`Modelo "${modeloTitulo}" não retornou conteúdo após a conclusão.`);
  }

  // 1) Prioridade: inserir diretamente na sequência do editor já aberto no DOM
  if (anexarHtmlNaSequenciaEditorDom(htmlSemConclusao)) {
    return {
      ok: true,
      idDoc: 0,
      idTarefa: 0,
      tarefa: 'Editor aberto',
      modelo: modeloTitulo,
      movimentos: [],
      assinarPendente: false,
      enviadoParaAssinatura: false,
      urlConferencia: null,
      urlConferenciaDisponivel: '',
      diretoNoEditor: 'dom',
    };
  }

  // 2) Fallback API: adiciona na sequência da minuta M já pronta sem alterar metadados/intimações/movimentos
  let existing: MetadadosMinutaM | null = null;
  try {
    const rEx = await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
    );
    if (rEx.data && rEx.data.id) {
      existing = rEx.data;
    }
  } catch {
    // Sem minuta M existente
  }

  if (!existing?.id) {
    throw new Error('Nenhuma minuta pronta encontrada no editor aberto ou no processo.');
  }

  const idEstruturaEfetiva = existing.estruturaDocumento?.id;
  const tmpl = await obterTemplateMinuta(idProcesso, 'M', idEstruturaEfetiva, existing.id, client);
  const topicos: TopicoMinuta[] = tmpl.topicos.map((t) => ({
    ...t,
    ...(!t.somenteLeitura && t.conteudo === undefined ? { conteudo: '' } : {}),
  }));
  if (topicos.length === 0) {
    topicos.push({
      tipo: 'TEXTO',
      titulo: 'Fundamentação',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  const alvoTopico = topicos.find((t) => !t.somenteLeitura) ?? topicos[0]!;
  const atual = String(alvoTopico.conteudo ?? '');
  const atualTxt = atual.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ').trim();
  alvoTopico.conteudo = atualTxt ? `${atual}\n${htmlSemConclusao}` : htmlSemConclusao;

  const putBody: Record<string, unknown> = { topicos };
  const ver = tmpl.version !== undefined ? tmpl.version : existing.version;
  const md5 = tmpl.md5 || existing.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${existing.id}`, {
    method: 'PUT',
    body: putBody,
  });

  return {
    ok: true,
    idDoc: existing.id,
    idTarefa: 0,
    tarefa: 'Minuta existente',
    modelo: modeloTitulo,
    movimentos: [],
    assinarPendente: false,
    enviadoParaAssinatura: false,
    urlConferencia: null,
    urlConferenciaDisponivel: '',
    diretoNoEditor: 'api',
  };
}

export async function executarDespacho(
  input: ExecutarDespachoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExecutarDespachoResultado> {
  if (interpretarSim(input.diretoNoEditor)) {
    return executarDespachoDiretoNoEditor(input, client);
  }
  const { idProcesso } = input;
  const cmd = parseComandosInterno(input.comandosEspeciais);
  const anexarNaMinuta = Boolean(input.anexarNaMinuta);
  let modoSemConclusao = anexarNaMinuta;
  if (!anexarNaMinuta && (interpretarSim(cmd.semconclusao) || interpretarSim(input.semConclusao))) {
    if (typeof input.escolherModoModelo === 'function') {
      const escolha = await input.escolherModoModelo(
        input.nomeBotao || input.modelo || input.descricao || 'Despacho',
      );
      if (!escolha) {
        const errCanc = new Error('Cancelado pelo usuário') as Error & { cancelado?: boolean };
        errCanc.cancelado = true;
        throw errCanc;
      }
      modoSemConclusao = escolha === 'sem_conclusao';
    } else {
      modoSemConclusao = true;
    }
  }

  // Se já estamos na tela `/processo/{id}/tarefa/*/minutar` com a conclusão correta,
  // não lança novo ato via API — apenas busca o modelo e preenche diretamente no editor aberto.
  if (!anexarNaMinuta && typeof document !== 'undefined') {
    const ctxEditor = await detectarEditorMinutarCompativel(
      idProcesso,
      input.tipo || 'Despacho',
      client,
    );
    if (ctxEditor) {
      let htmlEditor = '';
      let modeloTituloEditor = '';
      if (input.modelo && input.modelo.trim()) {
        const modelo = await buscarModeloPorNome(input.modelo, client);
        if (!modelo) {
          throw new Error(`Modelo "${input.modelo}" não encontrado`);
        }
        modeloTituloEditor = modelo.titulo;
        htmlEditor = await obterCorpoModelo(modelo.id, idProcesso, client);
      } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
        htmlEditor = input.htmlConteudo;
        modeloTituloEditor = (input.descricao || 'Despacho').trim();
      }

      if (htmlEditor) {
        const querColarMarcador =
          input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
        const colado = await aplicarColarNoMarcador(htmlEditor, querColarMarcador, {
          leitorClipboard: input.leitorClipboard,
        });
        htmlEditor = colado.html;
        const conteudoFinal = modoSemConclusao ? cortarAposVistos(htmlEditor).trim() : htmlEditor;
        const modoEscrita = modoSemConclusao ? 'anexar' : 'substituir';
        if (conteudoFinal && escreverHtmlNoEditorDom(conteudoFinal, modoEscrita)) {
          return {
            ok: true,
            idDoc: 0,
            idTarefa: ctxEditor.familia,
            tarefa: ctxEditor.nomeTarefa,
            modelo: modeloTituloEditor,
            movimentos: [],
            assinarPendente: false,
            enviadoParaAssinatura: false,
            urlConferencia: null,
            urlConferenciaDisponivel: ctxEditor.url,
            diretoNoEditor: 'dom',
          };
        }
      }
    }
  }

  const tarefa = await concluirParaMinutar(idProcesso, input.tipo || 'Despacho', client);

  const paramsRes = await client.request<ParametrosMinutaM>(
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/parametros`,
  );
  const params = paramsRes.data ?? {};
  const estruturas = params.estruturasDocumento ?? [];
  const estrutura = estruturas.find((e) => e.padraoFuncionalidade) ?? estruturas[0];
  const tipoObj = params.tiposDocumentoProcessoRecurso?.[0]?.tipo ?? {
    id: 63,
    nomeTipoProcessoDocumento: 'Despacho',
  };

  let existing: MetadadosMinutaM | null = null;
  try {
    const rEx = await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
    );
    if (rEx.data && rEx.data.id) {
      existing = rEx.data;
    }
  } catch {
    // Sem minuta M existente
  }

  let htmlBruto = '';
  let modeloTitulo = '';
  if (input.modelo && input.modelo.trim()) {
    const modelo = await buscarModeloPorNome(input.modelo, client);
    if (!modelo) {
      throw new Error(`Modelo "${input.modelo}" não encontrado`);
    }
    modeloTitulo = modelo.titulo;
    htmlBruto = await obterCorpoModelo(modelo.id, idProcesso, client);
  } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
    htmlBruto = input.htmlConteudo;
    modeloTitulo = (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Despacho').trim();
  } else {
    htmlBruto = '<p></p>';
    modeloTitulo = '(sem modelo)';
  }

  const querColarMarcador =
    input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
  const colado = await aplicarColarNoMarcador(htmlBruto, querColarMarcador, {
    leitorClipboard: input.leitorClipboard,
  });
  let htmlProcessado = colado.html;
  if (input.substituirTermos && typeof input.substituirTermos === 'object') {
    for (const [de, para] of Object.entries(input.substituirTermos)) {
      if (de) {
        htmlProcessado = htmlProcessado.split(de).join(String(para ?? ''));
      }
    }
  }
  if (
    typeof input.substituirCorpoAposVistosHtml === 'string' &&
    input.substituirCorpoAposVistosHtml.trim()
  ) {
    htmlProcessado = substituirCorpoHtmlAposVistos(
      htmlProcessado,
      input.substituirCorpoAposVistosHtml,
    );
  } else if (typeof input.inserirAposVistosHtml === 'string' && input.inserirAposVistosHtml.trim()) {
    htmlProcessado = injetarHtmlAposVistos(htmlProcessado, input.inserirAposVistosHtml);
  }
  const html = modoSemConclusao ? cortarAposVistos(htmlProcessado) : htmlProcessado;
  const sigiloOn = interpretarSim(input.sigilo);

  const metaPayload: Record<string, unknown> = {
    responder: true,
    estruturaDocumento: estrutura,
    numComentariosNaoLidos: 0,
    tipoArquivo: 'HTML',
    tipo: tipoObj.nomeTipoProcessoDocumento,
    anexos: [],
    idTipo: Number(tipoObj.id),
    titulo: (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Despacho').trim(),
    sigiloso: sigiloOn,
  };
  if (existing) {
    for (const chave of ['id', 'version', 'idBin', 'md5', 'idProcesso'] as const) {
      const val = existing[chave];
      if (val !== undefined && val !== null) {
        metaPayload[chave] = val;
      }
    }
  }

  const metaRes = (
    await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
      {
        method: 'POST',
        body: metaPayload,
      },
    )
  ).data;

  const idEstruturaEfetiva = metaRes.estruturaDocumento?.id ?? estrutura?.id;
  const tmpl = await obterTemplateMinuta(idProcesso, 'M', idEstruturaEfetiva, metaRes.id, client);
  const topicos: TopicoMinuta[] = tmpl.topicos.map((t) => {
    const copia: TopicoMinuta = { ...t };
    if (!copia.somenteLeitura && copia.conteudo === undefined) {
      copia.conteudo = '';
    }
    return copia;
  });
  if (topicos.length === 0) {
    topicos.push({
      tipo: 'TEXTO',
      titulo: 'Fundamentação',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  const alvoTopico = topicos.find((t) => !t.somenteLeitura) ?? topicos[0]!;
  const conteudoAtualTxt = String(alvoTopico.conteudo ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();

  if (anexarNaMinuta && conteudoAtualTxt) {
    alvoTopico.conteudo = mesclarHtmlAtosMinuta(String(alvoTopico.conteudo ?? ''), htmlProcessado);
  } else if (modoSemConclusao && conteudoAtualTxt) {
    alvoTopico.conteudo = `${String(alvoTopico.conteudo ?? '')}${html || ''}`;
  } else {
    alvoTopico.conteudo = html || '<p></p>';
  }

  const putBody: Record<string, unknown> = { topicos };
  const ver = tmpl.version !== undefined ? tmpl.version : metaRes.version;
  const md5 = tmpl.md5 || metaRes.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${metaRes.id}`, {
    method: 'PUT',
    body: putBody,
  });

  // Intimações / Prazos / PEC / Perito / Domicílio Eletrônico
  try {
    const intRes = await client.request<IntimacoesRespostaApi>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/${metaRes.id}/intimacoes/`,
    );
    const intData = intRes.data;
    if (intData && Array.isArray(intData.intimacoes)) {
      intData.enviarPEC = interpretarSim(cmd.enviarpec);
      const intimarOn = cmd.intimar === undefined ? true : interpretarSim(cmd.intimar);
      const prazoNum = cmd.prazo && /^\d+$/.test(cmd.prazo.trim()) ? Number(cmd.prazo.trim()) : null;
      const destNorm = normalizarCompacto(cmd.destinatario ?? '');
      const querPeritoFlag = interpretarSim(cmd.perito) || destNorm.includes('perito');
      const querDomicilioFlag = interpretarSim(cmd.domicilio);

      let primeiroSelecionado = false;
      for (const item of intData.intimacoes) {
        const ehPerito = ehIntimacaoPerito(item);
        const ehDomicilio = ehIntimacaoDomicilio(item);
        const jaMarcado = anexarNaMinuta ? Boolean(item.marcado) : false;

        if (!intimarOn) {
          item.marcado = jaMarcado;
        } else if (ehPerito) {
          item.marcado = jaMarcado || querPeritoFlag;
        } else if (destNorm) {
          if (destNorm === 'todos') {
            item.marcado = jaMarcado || Boolean(item.parte);
          } else if (destNorm.includes('primeiro')) {
            const querAtivo = destNorm.includes('ativo');
            const querPassivo = destNorm.includes('passivo');
            const casaPolo =
              querAtivo || querPassivo
                ? (querAtivo && Number(item.idTipoDestinatario) === 1) ||
                  (querPassivo && Number(item.idTipoDestinatario) === 2)
                : Boolean(item.parte) ||
                  Number(item.idTipoDestinatario) === 1 ||
                  Number(item.idTipoDestinatario) === 2;
            const elegivelDom = !ehDomicilio || querDomicilioFlag;
            if (!primeiroSelecionado && casaPolo && elegivelDom) {
              item.marcado = true;
              primeiroSelecionado = true;
            } else {
              item.marcado = jaMarcado;
            }
          } else {
            const querAtivo = destNorm.includes('ativo');
            const querPassivo = destNorm.includes('passivo');
            item.marcado =
              jaMarcado ||
              (querAtivo && Number(item.idTipoDestinatario) === 1) ||
              (querPassivo && Number(item.idTipoDestinatario) === 2);
          }
        }

        if (intimarOn && ehDomicilio && !querDomicilioFlag && !jaMarcado) {
          item.marcado = false;
        }

        if (prazoNum !== null && item.marcado) {
          const prazoAtual = typeof item.prazo === 'number' ? item.prazo : null;
          if (!anexarNaMinuta || prazoAtual === null || prazoNum > prazoAtual) {
            item.prazo = prazoNum;
          }
        }
      }

      await client.request(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/${metaRes.id}/intimacoes/`,
        {
          method: 'POST',
          body: intData,
        },
      );
    }
  } catch {
    // Intimações são opcionais e não devem interromper a gravação da minuta
  }

  const querAssinar = interpretarSim(input.assinar !== undefined ? input.assinar : cmd.assinar);
  let { movsLancados, movBodyEnviado } = await lancarMovimentosMinuta(
    {
      idProcesso,
      idDoc: metaRes.id,
      movimentosPossiveis: params.movimentosPossiveis,
      movimentoRaw: cmd.movimento,
      tipoConfig: input.tipo,
      tipoDocumento: tipoObj,
      tarefa,
      querAssinar,
    },
    client,
  );

  // Sentença (tarefa 505 / conclusão Sentença), minutas com campos de quantidade de perícias,
  // ou falha de persistência verificada em /movimentos/temporario: recarrega metadados,
  // regrava movimentos e ressalva minuta (com retry se ocorrer "erro ao salvar quantidade de pericias").
  const ehSentenca =
    Number(tarefa.idTarefa) === 505 ||
    normalizarCompacto(input.tipo).includes('sentenc') ||
    normalizarCompacto(tarefa.nomeTarefa).includes('sentenc');

  let precisaCicloReload =
    Boolean(movBodyEnviado) &&
    movsLancados.length > 0 &&
    (ehSentenca || Boolean(params.exibirCamposQuantidadesPericias));

  if (!precisaCicloReload && movBodyEnviado && movsLancados.length > 0) {
    const temComplementos = movBodyEnviado.movimentos.some(
      (m) => Array.isArray(m.complementos) && m.complementos.length > 0,
    );
    if (temComplementos) {
      try {
        const rVerif = await client.request<
          Array<{ id?: number; complementos?: unknown[] }>
        >(
          `/pje-comum-api/api/processos/id/${idProcesso}/movimentos/temporario/documento/${metaRes.id}`,
        );
        const salvos = Array.isArray(rVerif.data) ? rVerif.data : [];
        for (const mEsp of movBodyEnviado.movimentos) {
          const mSalvo = salvos.find((x) => Number(x.id) === Number(mEsp.id));
          const qtdEsp = mEsp.complementos?.length ?? 0;
          if (!mSalvo || (qtdEsp > 0 && (mSalvo.complementos?.length ?? 0) < qtdEsp)) {
            precisaCicloReload = true;
            break;
          }
        }
      } catch {
        // Segue sem forçar reload quando endpoint de conferência não responde
      }
    }
  }

  if (precisaCicloReload && movBodyEnviado) {
    for (let tentativaRe = 1; tentativaRe <= 2; tentativaRe++) {
      try {
        const rMetaRe = await client.request<MetadadosMinutaM>(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
        );
        const metaRe = rMetaRe.data ?? ({} as Partial<MetadadosMinutaM>);
        const rMov2 = await client.request<MovimentoRespostaApi[]>(
          `/pje-comum-api/api/lancadormovimentos/${idProcesso}`,
          {
            method: 'POST',
            body: movBodyEnviado,
          },
        );
        if (Array.isArray(rMov2.data)) {
          movsLancados = rMov2.data
            .map((m) => m.codEvento ?? m.codigo ?? m.id)
            .filter((v): v is number | string => v !== undefined && v !== null);
        }
        const putRe: Record<string, unknown> = { topicos };
        if (metaRe.version !== undefined) putRe.version = metaRe.version;
        if (metaRe.md5) putRe.md5 = metaRe.md5;
        await client.request(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${metaRes.id}`,
          {
            method: 'PUT',
            body: putRe,
          },
        );
        break;
      } catch (err) {
        if (tentativaRe === 1 && ehErroQuantidadePericias(err)) {
          continue;
        }
        // Aviso não fatal no ciclo extra de persistência
        break;
      }
    }
  }

  let tarefaFinal: TarefaProcesso = tarefa;
  let enviadoParaAssinatura = false;
  if (
    querAssinar &&
    tarefa.idTarefa &&
    !normalizarCompacto(tarefa.nomeTarefa).includes('assinar')
  ) {
    const rVista = await enviarMinutaParaAssinatura(idProcesso, tarefa.idTarefa, client);
    if (rVista.idTarefa) {
      tarefaFinal = {
        idTarefa: rVista.idTarefa,
        nomeTarefa: rVista.nomeTarefa ?? tarefa.nomeTarefa,
        caminhoRecursoTarefa: rVista.caminhoRecursoTarefa ?? tarefa.caminhoRecursoTarefa,
      };
    }
    enviadoParaAssinatura = true;
  }

  // Atribuir visibilidade quando Sigilo = Sim (sempre após finalizar o despacho/decisão/sentença)
  let visibilidadesAplicadas: number | undefined;
  if (sigiloOn && Number(metaRes.id) > 0) {
    const darVisib =
      input.darVisibilidade === undefined || String(input.darVisibilidade).trim() === ''
        ? true
        : interpretarSim(input.darVisibilidade);
    if (darVisib) {
      const poloNorm = normalizarCompacto(input.visibilidadePolo ?? 'ativo');
      const poloAlvo: 'ATIVO' | 'PASSIVO' | 'TODOS' = poloNorm.includes('todo')
        ? 'TODOS'
        : poloNorm.includes('passiv')
          ? 'PASSIVO'
          : 'ATIVO';
      try {
        visibilidadesAplicadas = await atribuirVisibilidadePolo(
          idProcesso,
          [Number(metaRes.id)],
          poloAlvo,
          client,
        );
      } catch {
        // Visibilidade de sigilo não deve invalidar a minuta já salva
        visibilidadesAplicadas = 0;
      }
    }
  }

  const rotaConferencia = enviadoParaAssinatura
    ? (tarefaFinal.caminhoRecursoTarefa || 'assinar')
    : 'minutar';
  const urlConferenciaDisponivel = montarUrlConferencia(
    `/pjekz/processo/${idProcesso}/tarefa/${tarefaFinal.idTarefa}/${rotaConferencia}`,
    input.origin,
  );

  const abrirConfRaw =
    input.abrirConferencia !== undefined && String(input.abrirConferencia).trim() !== ''
      ? input.abrirConferencia
      : (cmd.abrirconferencia as '' | 'sim' | 'nao' | undefined);

  const deveAbrirConferencia = resolverAberturaConferencia({
    enviadoParaAssinatura,
    abrirConferencia: abrirConfRaw,
  });

  return {
    ok: true,
    idDoc: metaRes.id,
    idTarefa: tarefaFinal.idTarefa,
    tarefa: tarefaFinal.nomeTarefa,
    modelo: modeloTitulo,
    movimentos: movsLancados,
    assinarPendente: querAssinar,
    enviadoParaAssinatura,
    urlConferencia: deveAbrirConferencia ? urlConferenciaDisponivel : null,
    urlConferenciaDisponivel,
    ...(visibilidadesAplicadas !== undefined ? { visibilidadesAplicadas } : {}),
  };
}

// ── Auto-assinatura na tela /tarefa/{idTarefa}/assinar (PJeOffice / Shodo) ──

export const CHAVE_AUTO_ASSINAR_ATO_JUDICIAL = 'robopje_auto_assinar_ato_judicial_v1';

const sinalAutoAssinarAtoJudicial = criarSinalizadorAutoAssinatura<{ idTarefa?: number }>(
  CHAVE_AUTO_ASSINAR_ATO_JUDICIAL,
);

export function consumirAutoAssinaturaAtoJudicial(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  return sinalAutoAssinarAtoJudicial.consumir(idProcesso, search);
}

export function localizarBotaoAssinarAtoJudicial(doc: Document = document): HTMLButtonElement | null {
  const seletoresDiretos = [
    'pje-assinador button:not([disabled])',
    'button[aria-label*="Assinar ato"]:not([disabled])',
    'button[mattooltip*="Assinar ato"]:not([disabled])',
    'button[aria-label*="Assinar documento"]:not([disabled])',
    'button[mat-fab][aria-label*="Assinar"]:not([disabled])',
  ];
  for (const sel of seletoresDiretos) {
    const candidatos = Array.from(doc.querySelectorAll<HTMLButtonElement>(sel));
    for (const btn of candidatos) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      if (ehBotaoNavegacaoOuTarefa(btn)) continue;
      return btn;
    }
  }
  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    if (ehBotaoNavegacaoOuTarefa(b)) continue;
    const txt = normalizarCompacto(
      `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('mattooltip') ?? ''}`,
    );
    if (!txt) continue;
    if (
      txt.includes('assinar ato') ||
      txt.includes('assinar documento') ||
      txt.includes('assinar despacho') ||
      txt.includes('assinar decisao') ||
      txt.includes('assinar sentenca') ||
      txt === 'assinar'
    ) {
      return b;
    }
  }
  return null;
}

export function iniciarAutoAssinaturaAtoJudicialNaPagina(opts: OpcoesAutoAssinatura): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaAtoJudicial(opts.idProcesso, opts.search)) {
    return () => {};
  }

  return aguardarAssinatura(doc, opts, {
    atrasoCliqueMs: 400,
    timeoutMs: 20_000,
    localizar: localizarBotaoAssinarAtoJudicial,
    confirmar: (doc) =>
      domTemSnackbarSucessoAssinatura(doc) || !/\/assinar/i.test(location.pathname),
  });
}
