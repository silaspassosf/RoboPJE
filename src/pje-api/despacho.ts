import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  obterTarefaMaisRecente,
  transitarParaDestino,
  type TarefaProcesso,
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
  assinar?: string | boolean;
  semConclusao?: string | boolean;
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
}

interface TransicaoApiItem {
  nomeTransicaoDestino?: string;
  nome?: string;
  descricao?: string;
  transicaoDisponivel?: boolean;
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

/**
 * Remove o cabeçalho "Vistos..." do HTML sem depender de DOM (`document`/`DOMParser`).
 */
export function cortarAposVistos(html: string): string {
  if (!html) return '';
  const reVistos = /^\s*vistos\b/i;

  const blocoRegex = /<(p|div|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blocoRegex.exec(html)) !== null) {
    const tag = match[1]!;
    const conteudoInterno = match[2] ?? '';
    const textoPlano = conteudoInterno
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|\u00a0/gi, ' ')
      .trim();
    if (!textoPlano) continue;

    if (reVistos.test(textoPlano)) {
      const fimMatch = match.index + match[0].length;
      const restoHtml = html.slice(fimMatch).trim();

      if (/<br\s*\/?>/i.test(conteudoInterno)) {
        const partes = conteudoInterno.split(/<br\s*\/?>/i);
        const idxBr = partes.findIndex((p) => {
          const t = p
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;|\u00a0/gi, ' ')
            .trim();
          return reVistos.test(t);
        });
        if (idxBr >= 0 && idxBr < partes.length - 1) {
          const restoDentro = partes.slice(idxBr + 1).join('<br>').trim();
          if (restoDentro) {
            return `<${tag}>${restoDentro}</${tag}>${restoHtml ? restoHtml : ''}`.trim();
          }
        }
      }

      return restoHtml || html;
    }
  }

  return html;
}

function nomeTransicaoDe(item: string | TransicaoApiItem): string {
  if (typeof item === 'string') return item;
  return item.nomeTransicaoDestino ?? item.nome ?? item.descricao ?? '';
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
      .request<Array<string | TransicaoApiItem>>(`${base}/tarefas/${idT}/transicoes`)
      .catch(() => ({ data: [] as Array<string | TransicaoApiItem> }));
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
    const tDig = limpo.replace(/\D+/g, '');

    const buscarMatch = (
      modoExato: boolean,
    ): { cdef: ComplementoDefinicaoApi; op: ComplementoOpcaoApi } | null => {
      for (const cdef of defsComp) {
        if (!cdef || typeof cdef.id !== 'number' || usados.has(cdef.id)) continue;
        const cdesc = normalizarCompacto(cdef.descricao ?? cdef.nomeParametrizado ?? '');
        if (cdesc && excluidos.has(cdesc)) continue;
        for (const op of cdef.opcoes ?? []) {
          if (!op) continue;
          const opCod = String(op.codigo ?? '').trim();
          const opId = String(op.id ?? '').trim();
          const opVal = normalizarCompacto(op.valor ?? '');
          if (modoExato) {
            if ((tDig && (opCod === tDig || opId === tDig)) || (tNorm && opVal === tNorm)) {
              return { cdef, op };
            }
          } else if (tNorm && opVal.includes(tNorm)) {
            return { cdef, op };
          }
        }
      }
      return null;
    };

    const match = buscarMatch(true) ?? buscarMatch(false);
    if (match && typeof match.cdef.id === 'number') {
      usados.add(match.cdef.id);
      const pe = normalizarCompacto(match.cdef.parExcludente ?? '');
      if (pe) excluidos.add(pe);
      out.push({
        id: match.cdef.id,
        idOpcao: match.op.id,
        tipoComplemento: match.cdef.tipoComplemento,
      });
    } else {
      const livre = defsComp.find(
        (c) =>
          typeof c.id === 'number' &&
          !usados.has(c.id) &&
          String(c.tipoComplemento ?? '').toUpperCase() === 'LIVRE',
      );
      if (livre && typeof livre.id === 'number') {
        usados.add(livre.id);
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

  const resolverIdPorTexto = async (texto: string): Promise<number | null> => {
    const movNorm = normalizarCompacto(texto);
    if (!movNorm) return null;
    const poss = await carregarDefsPossiveis();
    if (poss.length > 0) {
      const palavrasAlvo = movNorm.split(' ').filter(Boolean);
      let melhor: DefinicaoMovimento | null = null;
      let melhorPrio = 99;
      for (const item of poss) {
        if (!Number(item.id)) continue;
        const descNorm = normalizarCompacto(item.descricao ?? item.nome ?? item.textoFinal ?? '');
        if (!descNorm) continue;
        let prio = 99;
        if (descNorm === movNorm) prio = 1;
        else if (descNorm.includes(movNorm)) prio = 2;
        else if (palavrasAlvo.length > 0 && palavrasAlvo.every((w) => descNorm.includes(w))) {
          prio = 3;
        }
        if (prio < melhorPrio) {
          melhorPrio = prio;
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
    return null;
  };

  const movs: MovimentoLancamentoItem[] = [];
  if (temMovExplicito) {
    const partesMov = rawMov
      .replace(/\)\s*-\s*/g, '),')
      .split(/[/,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const primeiroTok = partesMov[0] ?? rawMov;
    const termosComp = partesMov.slice(1);
    const mCod = primeiroTok.match(/(\d+)/);
    const idMov = mCod?.[1]
      ? await resolverIdPorCodigo(Number(mCod[1]))
      : await resolverIdPorTexto(primeiroTok);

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

  const rMov = await client.request<MovimentoRespostaApi[]>(
    `/pje-comum-api/api/lancadormovimentos/${idProcesso}`,
    {
      method: 'POST',
      body: movBodyEnviado,
    },
  );
  const movsLancados: Array<number | string> = Array.isArray(rMov.data)
    ? rMov.data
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

export async function executarDespacho(
  input: ExecutarDespachoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExecutarDespachoResultado> {
  const { idProcesso } = input;
  const cmd = parseComandosInterno(input.comandosEspeciais);
  let modoSemConclusao = false;
  if (interpretarSim(cmd.semconclusao) || interpretarSim(input.semConclusao)) {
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
    throw new Error('Modelo ou conteúdo HTML não informado para despacho');
  }

  const querColarMarcador =
    input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
  const colado = await aplicarColarNoMarcador(htmlBruto, querColarMarcador, {
    leitorClipboard: input.leitorClipboard,
  });
  const htmlProcessado = colado.html;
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

  if (modoSemConclusao && conteudoAtualTxt) {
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

        if (!intimarOn) {
          item.marcado = false;
        } else if (ehPerito) {
          item.marcado = querPeritoFlag;
        } else if (destNorm) {
          if (destNorm === 'todos') {
            item.marcado = Boolean(item.parte);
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
              item.marcado = false;
            }
          } else {
            const querAtivo = destNorm.includes('ativo');
            const querPassivo = destNorm.includes('passivo');
            item.marcado =
              (querAtivo && Number(item.idTipoDestinatario) === 1) ||
              (querPassivo && Number(item.idTipoDestinatario) === 2);
          }
        }

        if (intimarOn && ehDomicilio && !querDomicilioFlag) {
          item.marcado = false;
        }

        if (prazoNum !== null && item.marcado) {
          item.prazo = prazoNum;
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

  // Sentença (tarefa 505 / conclusão Sentença): recarrega metadados, regrava movimento e ressalva minuta
  const ehSentenca =
    Number(tarefa.idTarefa) === 505 ||
    normalizarCompacto(input.tipo).includes('sentenc') ||
    normalizarCompacto(tarefa.nomeTarefa).includes('sentenc');

  if (ehSentenca && movBodyEnviado && movsLancados.length > 0) {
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
    } catch {
      // Aviso não fatal no ciclo extra de sentença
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
  };
}

// ── Auto-assinatura na tela /tarefa/{idTarefa}/assinar (PJeOffice / Shodo) ──

export const CHAVE_AUTO_ASSINAR_ATO_JUDICIAL = 'robopje_auto_assinar_ato_judicial_v1';
const TTL_AUTO_ASSINAR_ATO_MS = 120_000;

interface SinalAutoAssinarAtoJudicial {
  idProcesso: number;
  idTarefa?: number;
  ts: number;
}

export function marcarAutoAssinaturaAtoJudicial(idProcesso: number, idTarefa?: number): void {
  const pid = Number(idProcesso);
  if (!pid) return;
  const payload: SinalAutoAssinarAtoJudicial = { idProcesso: pid, idTarefa, ts: Date.now() };
  const json = JSON.stringify(payload);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL, json);
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL, json);
  } catch {
    // ignora
  }
}

export function consumirAutoAssinaturaAtoJudicial(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  const pid = Number(idProcesso);
  const temQuery = /[?&]robopje_assinar=1\b/i.test(search || '');
  let sinalValido = false;

  const lerDe = (bruto: unknown): SinalAutoAssinarAtoJudicial | null => {
    if (!bruto) return null;
    try {
      const obj = (typeof bruto === 'string' ? JSON.parse(bruto) : bruto) as Partial<SinalAutoAssinarAtoJudicial>;
      if (
        obj &&
        Number(obj.idProcesso) === pid &&
        Number.isFinite(Number(obj.ts)) &&
        Date.now() - Number(obj.ts) <= TTL_AUTO_ASSINAR_ATO_MS
      ) {
        return { idProcesso: pid, idTarefa: obj.idTarefa, ts: Number(obj.ts) };
      }
    } catch {
      // ignora
    }
    return null;
  };

  try {
    const g = globalThis as unknown as {
      GM_getValue?: (k: string, d?: unknown) => unknown;
      GM_setValue?: (k: string, v: string) => void;
    };
    if (
      typeof g.GM_getValue === 'function' &&
      lerDe(g.GM_getValue(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL, null))
    ) {
      sinalValido = true;
      g.GM_setValue?.(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL, '');
    }
  } catch {
    // ignora
  }

  try {
    if (lerDe(globalThis.localStorage?.getItem(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL))) {
      sinalValido = true;
    }
    if (sinalValido || temQuery) {
      globalThis.localStorage?.removeItem(CHAVE_AUTO_ASSINAR_ATO_JUDICIAL);
    }
  } catch {
    // ignora
  }

  return temQuery || sinalValido;
}

export function localizarBotaoAssinarAtoJudicial(doc: Document = document): HTMLButtonElement | null {
  const ehTarefaOuCabecalho = (b: HTMLButtonElement): boolean => {
    if (b.classList.contains('botao-detalhe')) return true;
    if ((b.getAttribute('accesskey') ?? '').toLowerCase() === 't') return true;
    if (b.closest('pje-cabecalho-processo, header, nav')) return true;
    const t = normalizarCompacto(
      `${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('mattooltip') ?? ''} ${b.textContent ?? ''}`,
    );
    return t.includes('abre a tarefa') || t.includes('abrir tarefa');
  };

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
      if (ehTarefaOuCabecalho(btn)) continue;
      return btn;
    }
  }
  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    if (ehTarefaOuCabecalho(b)) continue;
    const txt = normalizarCompacto(
      `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('mattooltip') ?? ''}`,
    );
    if (
      !txt ||
      txt.includes('cancelar') ||
      txt.includes('excluir') ||
      txt.includes('remover') ||
      txt.includes('voltar')
    ) {
      continue;
    }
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

export function iniciarAutoAssinaturaAtoJudicialNaPagina(opts: {
  idProcesso: number;
  doc?: Document;
  search?: string;
  timeoutMs?: number;
  atrasoCliqueMs?: number;
  onDisparado?: (btn: HTMLButtonElement) => void;
  onTimeout?: () => void;
}): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaAtoJudicial(opts.idProcesso, opts.search)) {
    return () => {};
  }

  let encerrado = false;
  let timerClique: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;
  let intervalo: ReturnType<typeof setInterval> | null = null;
  let timerMax: ReturnType<typeof setTimeout> | null = null;

  const limpar = () => {
    encerrado = true;
    if (timerClique) clearTimeout(timerClique);
    if (intervalo) clearInterval(intervalo);
    if (timerMax) clearTimeout(timerMax);
    observer?.disconnect();
  };

  const tentar = () => {
    if (encerrado || timerClique) return;
    const btn = localizarBotaoAssinarAtoJudicial(doc);
    if (!btn) return;
    const atraso = opts.atrasoCliqueMs ?? 400;
    timerClique = setTimeout(() => {
      const btnAtual = localizarBotaoAssinarAtoJudicial(doc) ?? btn;
      limpar();
      btnAtual.click();
      opts.onDisparado?.(btnAtual);
    }, atraso);
  };

  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(tentar);
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
  }
  intervalo = setInterval(tentar, 250);
  timerMax = setTimeout(() => {
    if (!encerrado) {
      limpar();
      opts.onTimeout?.();
    }
  }, opts.timeoutMs ?? 20_000);

  tentar();
  return limpar;
}
