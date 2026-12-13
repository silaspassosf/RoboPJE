import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { AcaoBotaoItem } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  iniciarAutoAssinaturaAnexarNaPagina,
  localizarBotaoAssinarAnexar,
  marcarAutoAssinaturaAnexar,
} from '@/pje-api/anexar';
import { enviarMinutaParaAssinatura } from '@/pje-api/despacho';
import { obterTarefaMaisRecente, TarefaProcesso } from '@/pje-api/movimentos';
import {
  assinarMinutasComunicacaoApi,
  iniciarAutoAssinaturaPecNaPagina,
  localizarBotaoAssinarMinutasPec,
  marcarAutoAssinaturaPec,
} from '@/pje-api/pec';
import { TimelineItem, obterFaseProcesso, obterTimeline } from '@/pje-api/processo';
import { carregarEstadoRotinasRobo } from '@/ui/modal-shell';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  ExecutorPecDom,
  criarExecutorPecDomPadrao,
  executarDomicilio,
} from './domicilio/rotina';
import {
  ExecutorAcaoNome,
  LeituraUltimaPeticao,
  _enriquecerContextoPeticao,
  combinarMetasAnalise,
  criarExecutorAcaoCatalogo,
  executarRotinaPeticaoCompleta,
  lerUltimaPeticao,
} from './peticao/coletor-executor';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  GrupoPeticaoId,
  REGRAS_PRONTAS_PETICAO,
  analisePrecisaMeta,
  avaliarAnalise,
  avaliarGrupoPeticao,
  descreverAnalise,
  normPeticao,
  oTextoContemQualquer,
  obterRegrasDoGrupo,
} from './peticao/regras';
import {
  ExecutorMarcarAudiencia,
  executarFluxoPosTriagem,
} from './triagem/coletor-executor';

export const CHAVE_REGRAS_EXTRAS = 'robopje_robo_regras_extras_v1';
export const CHAVE_REGRAS_EXTRAS_LEGADA = 'pjeactions_robo_regras_v1';

const MODAL_REGRA_EXTRA_ID = 'pjeactions-robo-regra-extra-modal';
const MODAL_LISTA_EXTRAS_ID = 'pjeactions-robo-regras-extras-lista-modal';

export type TipoEtapa2RegraExtra =
  | 'ler_gigs'
  | 'ler_tarefa'
  | 'ler_ultima_peticao'
  | 'ler_rascunho_timeline'
  | 'executar_rotina';

export interface Etapa2RegraExtra {
  tipo: TipoEtapa2RegraExtra;
  filtro?: string;
  rotinaId?: 'resumo_processo' | 'reconhecer_rascunho_timeline' | string;
  modoPeticao?: 'simples' | 'analise' | 'grupo';
  grupoPeticao?: GrupoPeticaoId | 'todos';
  analise?: BlocoAnalise;
}

export interface RegraExtraRobo {
  id: string;
  nome: string;
  ativa: boolean;
  gatilho: 'ao_abrir_processo';
  etapa2: Etapa2RegraExtra;
  acoes: AcaoRegraPeticao[];
}

export interface LeituraGigsAtivos {
  total: number;
  itens: Array<Record<string, unknown>>;
  texto: string;
  resumo: string;
}

export interface LeituraTarefaProcesso {
  idTarefa: number | '';
  nomeTarefa: string;
  fase: string;
  raw: TarefaProcesso | null;
  texto: string;
  resumo: string;
}

export interface ItemRascunhoTimeline {
  id: number;
  tipo: string;
  titulo: string;
  categoria: 'comunicacao' | 'ato_judicial' | 'documento';
  labelCategoria: string;
  url: string;
  texto: string;
  /** True quando ato judicial (despacho/decisão/sentença) já está na tarefa "Assinar ..." (aguardando magistrado — não conta para assinar novamente). */
  jaEmAssinatura?: boolean;
  raw: TimelineItem;
}

export interface ResultadoRascunhoTimeline {
  ok: boolean;
  casou: boolean;
  encontrado: boolean;
  total: number;
  itens: ItemRascunhoTimeline[];
  principal: ItemRascunhoTimeline | null;
  url: string;
  texto: string;
  resumo: string;
}

export interface ResultadoResumoProcesso {
  ok: boolean;
  casou: boolean;
  resumo: string;
  dados: {
    gigs: LeituraGigsAtivos;
    tarefa: LeituraTarefaProcesso;
    pet: LeituraUltimaPeticao;
  };
}

export interface ResultadoExecucaoRegraExtra {
  id: string;
  nome: string;
  ok: boolean;
  executada: boolean;
  motivo?: string;
  erro?: string;
  resumo: string;
  acoes: Array<{ acao: string; ok: boolean; resultado?: unknown; erro?: string }>;
}

export interface AvaliarRegrasExtrasOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  manual?: boolean;
}

export interface ExecutarRegrasAoAbrirOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  executarPecDom?: ExecutorPecDom;
  marcarAudiencia?: ExecutorMarcarAudiencia;
  onStatus?: (rotinaId: string, mensagem: string) => void;
  pathname?: string;
}

export interface ResultadoItemAoAbrir {
  id: string;
  nome: string;
  ok: boolean;
  executada?: boolean;
  resumo?: string;
  erro?: string;
}

export interface AbrirModalRegraExtraOptions {
  regraExistente?: RegraExtraRobo | null;
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onSaved?: (regra: RegraExtraRobo) => void;
}

export interface AbrirModalGerenciarRegrasExtrasOptions {
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onChanged?: (regras: RegraExtraRobo[]) => void;
}

export const OPCOES_ETAPA2_REGRAS_EXTRAS: ReadonlyArray<{
  value: TipoEtapa2RegraExtra;
  label: string;
  placeholder: string;
}> = [
  {
    value: 'ler_gigs',
    label: '📋 Ler os GIGS ativos',
    placeholder: 'Filtro opcional (ex.: xs; prazo; homolog) — vazio sempre passa',
  },
  {
    value: 'ler_tarefa',
    label: '📌 Ler tarefa do Processo',
    placeholder: 'Filtro opcional (ex.: Análise; Sobrestamento) — vazio sempre passa',
  },
  {
    value: 'ler_ultima_peticao',
    label: '📄 Ler última petição',
    placeholder: 'Filtro simples opcional (termos separados por ;)',
  },
  {
    value: 'ler_rascunho_timeline',
    label: '📝 Reconhecer rascunho na timeline',
    placeholder: 'Filtro opcional (ex.: comunicacao; intimacao; despacho) — vazio detecta qualquer rascunho',
  },
  {
    value: 'executar_rotina',
    label: '⚙️ Executar Rotina embutida',
    placeholder: 'Parâmetro opcional para a rotina',
  },
];

// ── Persistência (`robopje_robo_regras_extras_v1`, isolada do legado) ────────

export function carregarRegrasExtras(): RegraExtraRobo[] {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return [];
    const rawNovo = ls.getItem(CHAVE_REGRAS_EXTRAS);
    if (rawNovo !== null) {
      const arr = JSON.parse(rawNovo) as unknown;
      if (!Array.isArray(arr)) return [];
      return (arr as RegraExtraRobo[]).filter((r) => r && !ehRegraTriagemLegada(r));
    }

    // Migração única da chave antiga `pjeactions_robo_regras_v1`, expurgando todos os presets órfãos de Triagem
    const rawLegado = ls.getItem(CHAVE_REGRAS_EXTRAS_LEGADA);
    if (!rawLegado) return [];
    const arrLegado = JSON.parse(rawLegado) as unknown;
    const migradas = Array.isArray(arrLegado)
      ? (arrLegado as RegraExtraRobo[]).filter((r) => r && !ehRegraTriagemLegada(r))
      : [];
    ls.setItem(CHAVE_REGRAS_EXTRAS, JSON.stringify(migradas));
    return migradas;
  } catch {
    return [];
  }
}

export function salvarRegrasExtras(lista: readonly RegraExtraRobo[]): void {
  try {
    globalThis.localStorage?.setItem(
      CHAVE_REGRAS_EXTRAS,
      JSON.stringify(Array.isArray(lista) ? lista : []),
    );
  } catch {
    // silencioso
  }
}

// ── Leitores e rotinas embutidas ─────────────────────────────────────────────

function casarFiltroTexto(textoAlvo: string, filtro?: string): boolean {
  const f = String(filtro ?? '').trim();
  if (!f) return true;
  return oTextoContemQualquer(textoAlvo, f);
}

function abrirUrlTarefaSegura(url: string): boolean {
  if (!url || typeof globalThis.window === 'undefined') return false;
  const g = globalThis as unknown as {
    GM_openInTab?: (u: string, opts: { active?: boolean; insert?: boolean }) => void;
  };
  try {
    if (typeof g.GM_openInTab === 'function') {
      g.GM_openInTab(url, { active: false, insert: true });
      return true;
    }
  } catch {
    // fallback para window.open
  }
  const origin = globalThis.location?.origin ?? '';
  if (url.startsWith('/') || (origin && url.startsWith(`${origin}/`))) {
    globalThis.window.open(url, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}

export async function lerGigsAtivos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LeituraGigsAtivos> {
  const res = await client
    .request<unknown>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`)
    .catch(() => ({ data: [] as unknown[] }));
  const todas = Array.isArray(res.data) ? (res.data as Array<Record<string, unknown>>) : [];
  const ativos = todas.filter((a) => {
    if (!a || typeof a !== 'object') return false;
    const st = normPeticao(a.statusAtividade ?? a.situacao ?? '');
    return !st.includes('concluid') && !st.includes('cancelad') && !st.includes('excluid');
  });

  const linhas = ativos.map((a) => {
    const tipoObj = a.tipoAtividade as { descricao?: string; nome?: string } | undefined;
    const tipo = tipoObj?.descricao ?? tipoObj?.nome ?? String(a.tipo ?? '');
    const desc = String(a.descricao ?? a.observacao ?? '');
    const prazo = a.dataPrazo ? String(a.dataPrazo).slice(0, 10) : 'sem prazo';
    const respObj = a.usuarioResponsavel as { nome?: string; login?: string } | undefined;
    const resp = respObj?.nome ?? respObj?.login ?? String(a.nomeResponsavel ?? '');
    return `[${tipo || 'GIGS'} | ${prazo}${resp ? ` | ${resp}` : ''}] ${desc}`.trim();
  });

  return {
    total: ativos.length,
    itens: ativos,
    texto: linhas.join('\n'),
    resumo: ativos.length
      ? `${ativos.length} GIGS ativo(s): ${(linhas[0] ?? '').slice(0, 90)}`
      : 'Nenhum GIGS ativo',
  };
}

export async function lerTarefaProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  signal?: AbortSignal,
  opcoes: { incluirFase?: boolean } = {},
): Promise<LeituraTarefaProcesso> {
  const incluirFase = opcoes.incluirFase !== false;
  const [tarefa, fase] = await Promise.all([
    obterTarefaMaisRecente(idProcesso, client, signal).catch(() => null),
    incluirFase
      ? obterFaseProcesso(idProcesso, client, signal).catch(() => 'todas' as const)
      : Promise.resolve('todas' as const),
  ]);
  signal?.throwIfAborted();
  const nomeTarefa = tarefa?.nomeTarefa ?? '';
  const idTarefa = tarefa?.idTarefa ?? '';
  const faseStr = fase === 'todas' ? '' : fase;
  return {
    idTarefa,
    nomeTarefa,
    fase: faseStr,
    raw: tarefa,
    texto: `${nomeTarefa} ${idTarefa} ${faseStr}`.trim(),
    resumo: nomeTarefa
      ? `Tarefa: ${nomeTarefa}${idTarefa ? ` (#${idTarefa})` : ''}`
      : 'Tarefa não identificada',
  };
}

function tarefaEstaEmAssinaturaAtoJudicial(tarefaAtual: LeituraTarefaProcesso | null): boolean {
  if (!tarefaAtual) return false;
  const nomeT = normPeticao(tarefaAtual.nomeTarefa);
  const rotaRaw = String(tarefaAtual.raw?.caminhoRecursoTarefa ?? '').toLowerCase();
  return nomeT.includes('assinar') || rotaRaw.includes('assinar');
}

function classificarRascunhoTimeline(
  doc: TimelineItem,
  idProcesso: number,
  tarefaAtual: LeituraTarefaProcesso | null,
): {
  categoria: ItemRascunhoTimeline['categoria'];
  labelCategoria: string;
  url: string;
  jaEmAssinatura?: boolean;
} {
  const raw = doc as Record<string, unknown>;
  const codTipoMinuta = String(raw.codTipoMinuta ?? '').trim().toUpperCase();
  const tipoNorm = normPeticao(doc.tipo ?? '');
  const tituloNorm = normPeticao(doc.titulo ?? '');
  const origin =
    typeof globalThis.location !== 'undefined' && /^https?:/i.test(globalThis.location.origin)
      ? globalThis.location.origin
      : '';

  // 1) Minuta explícita de Anexar Documento (codTipoMinuta = 'A') é sempre documento
  if (codTipoMinuta === 'A') {
    return {
      categoria: 'documento',
      labelCategoria: `Rascunho de ${doc.tipo || 'Documento'}`,
      url: `${origin}/pjekz/processo/${idProcesso}/documento/anexar`,
    };
  }

  // 2) Ato judicial (Despacho / Decisão / Sentença) pelo tipo oficial (mesmo que o título mencione "Edital", "Mandado", "Carta")
  const ehAtoJudicial =
    codTipoMinuta === 'M' ||
    ['despacho', 'decisao', 'sentenca'].some((k) => tipoNorm.includes(k));
  const jaEmAssinatura = ehAtoJudicial && tarefaEstaEmAssinaturaAtoJudicial(tarefaAtual);
  if (ehAtoJudicial) {
    const rota =
      tarefaAtual?.raw?.caminhoRecursoTarefa ?? (jaEmAssinatura ? 'assinar' : 'minutar');
    return {
      categoria: 'ato_judicial',
      labelCategoria: `Minuta de ${doc.tipo || 'Ato Judicial'}`,
      url: tarefaAtual?.idTarefa
        ? `${origin}/pjekz/processo/${idProcesso}/tarefa/${tarefaAtual.idTarefa}/${rota}`
        : '',
      jaEmAssinatura,
    };
  }

  // 3) Certidão / Documento anexado pelo tipo oficial (evita classificar "Certidão" com título "Rastreamentos e-Carta" como comunicação)
  const ehDocumentoAnexadoPorTipo = [
    'certidao',
    'peticao',
    'manifestacao',
    'ata',
    'termo',
    'planilha',
    'calculo',
    'laudo',
    'documento',
    'anexo',
    'relatorio',
    'comprovante',
    'extrato',
    'procuracao',
    'substabelecimento',
  ].some((k) => tipoNorm.includes(k));

  if (ehDocumentoAnexadoPorTipo && raw.expediente !== true) {
    return {
      categoria: 'documento',
      labelCategoria: `Rascunho de ${doc.tipo || 'Documento'}`,
      url: `${origin}/pjekz/processo/${idProcesso}/documento/anexar`,
    };
  }

  // 4) Comunicação processual (PEC): avalia doc.expediente ou doc.tipo; só recorre ao título quando doc.tipo vier vazio
  const termosComunicacao = [
    'intimacao',
    'notificacao',
    'edital',
    'mandado',
    'oficio',
    'carta',
    'citacao',
    'comunicacao',
    'expediente',
    'requisicao',
  ];
  const ehComunicacao =
    raw.expediente === true ||
    termosComunicacao.some((k) => tipoNorm.includes(k)) ||
    (!tipoNorm && termosComunicacao.some((k) => tituloNorm.includes(k)));

  if (ehComunicacao) {
    return {
      categoria: 'comunicacao',
      labelCategoria: 'Minuta de Comunicação',
      url: `${origin}/pjekz/processo/${idProcesso}/comunicacoesprocessuais/minutas`,
    };
  }

  return {
    categoria: 'documento',
    labelCategoria: `Rascunho de ${doc.tipo || 'Documento'}`,
    url: `${origin}/pjekz/processo/${idProcesso}/documento/anexar`,
  };
}

/**
 * Filtra rascunhos realmente pendentes de assinatura pelo servidor.
 * Excepciona atos judiciais (despacho/decisão/sentença) cuja tarefa já mudou para "Assinar ..."
 * (pois permanecem como rascunho na timeline aguardando o magistrado e não contam para assinar).
 */
export function filtrarRascunhosAssinaveis(
  itens: ReadonlyArray<ItemRascunhoTimeline>,
): ItemRascunhoTimeline[] {
  return (itens ?? []).filter((it) => {
    if (!it) return false;
    if (it.categoria === 'ato_judicial') {
      if (it.jaEmAssinatura) return false;
      if (String(it.url ?? '').toLowerCase().includes('/assinar')) return false;
    }
    return true;
  });
}

/**
 * Rotina embutida: lê GIGS ativos, tarefa atual e última petição em paralelo e monta resumo completo.
 */
export async function executarResumoProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoResumoProcesso> {
  const [gigs, tarefa, pet] = await Promise.all([
    lerGigsAtivos(idProcesso, client),
    lerTarefaProcesso(idProcesso, client),
    lerUltimaPeticao(idProcesso, client),
  ]);
  const resumo = `Tarefa: ${tarefa.nomeTarefa || '-'} | GIGS ativos: ${gigs.total} | Últ. petição: ${
    pet.encontrada ? `${pet.tipo} (${pet.idUnicoDocumento ?? pet.idDoc ?? '-'})` : 'nenhuma'
  }`;
  return {
    ok: true,
    casou: true,
    resumo,
    dados: { gigs, tarefa, pet },
  };
}

/**
 * Rotina embutida: reconhece rascunhos/minutas não assinados na timeline e abre a tarefa respectiva se existir.
 */
export async function executarReconhecerRascunhoTimeline(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opts: { filtro?: string; abrirAba?: boolean; podeNotificar?: () => boolean; signal?: AbortSignal } = {},
): Promise<ResultadoRascunhoTimeline> {
  const [tl, minARes] = await Promise.all([
    obterTimeline(
      idProcesso,
      { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false, signal: opts.signal },
      client,
    ).catch(() => [] as TimelineItem[]),
    client
      .request<Record<string, unknown>>(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/A/metadados`,
        { signal: opts.signal },
      )
      .then((r) => (r?.data && typeof r.data === 'object' ? r.data : null))
      .catch(() => null),
  ]);

  // Os fallbacks acima não devem converter cancelamento em uma lista vazia.
  opts.signal?.throwIfAborted();
  const brutos = tl.filter((x) => Boolean(x && x.id && !x.idSignatario && !x.data));

  // Garante que a minuta A (Anexar Documento / Certidão no topo visual da timeline)
  // fique na 1ª posição e marcada com codTipoMinuta='A', mesmo se recém-salva via API.
  const idMinA = Number(minARes?.id ?? 0);
  if (idMinA > 0 && minARes?.assinado === false && minARes?.ativo !== false) {
    const idxExistente = brutos.findIndex((b) => Number(b.id) === idMinA);
    if (idxExistente >= 0) {
      const existente = {
        ...brutos[idxExistente]!,
        codTipoMinuta: 'A',
      } as TimelineItem;
      brutos.splice(idxExistente, 1);
      brutos.unshift(existente);
    } else {
      brutos.unshift({
        id: idMinA,
        idUnicoDocumento: String(minARes?.idUnicoDocumento ?? ''),
        tipo: String(minARes?.tipo ?? 'Certidão'),
        titulo: String(minARes?.titulo ?? ''),
        codTipoMinuta: 'A',
      } as TimelineItem);
    }
  }
  if (!brutos.length) {
    if (!opts.filtro && opts.podeNotificar?.() !== false) {
      notificarRascunhosDetectados(idProcesso, []);
    }
    return {
      ok: true,
      casou: false,
      encontrado: false,
      total: 0,
      itens: [],
      principal: null,
      url: '',
      texto: '',
      resumo: 'Nenhum rascunho não assinado na timeline',
    };
  }

  const precisaTarefa = brutos.some((d) =>
    ['despacho', 'decisao', 'sentenca'].some((k) => normPeticao(d.tipo ?? '').includes(k)),
  );
  const tarefaAtual = precisaTarefa
    ? await lerTarefaProcesso(idProcesso, client, opts.signal, { incluirFase: false }).catch(
        () => null,
      )
    : null;
  opts.signal?.throwIfAborted();

  const classificados: ItemRascunhoTimeline[] = brutos.map((doc) => {
    const cls = classificarRascunhoTimeline(doc, idProcesso, tarefaAtual);
    return {
      id: Number(doc.id),
      tipo: String(doc.tipo ?? ''),
      titulo: String(doc.titulo ?? ''),
      categoria: cls.categoria,
      labelCategoria: cls.labelCategoria,
      url: cls.url,
      texto: `${doc.tipo ?? ''} ${doc.titulo ?? ''} ${cls.categoria} ${cls.labelCategoria}`.trim(),
      ...(cls.jaEmAssinatura ? { jaEmAssinatura: true } : {}),
      raw: doc,
    };
  });

  const filtrados = opts.filtro
    ? classificados.filter((it) => casarFiltroTexto(it.texto, opts.filtro))
    : classificados;

  if (!filtrados.length) {
    return {
      ok: true,
      casou: false,
      encontrado: false,
      total: 0,
      itens: [],
      principal: null,
      url: '',
      texto: classificados.map((i) => i.texto).join('\n'),
      resumo: `Nenhum rascunho casou com "${opts.filtro}"`,
    };
  }

  const principal = filtrados[0]!;
  if (opts.podeNotificar?.() !== false) notificarRascunhosDetectados(idProcesso, filtrados);
  if (opts.abrirAba !== false && principal.url) {
    abrirUrlTarefaSegura(principal.url);
  }

  return {
    ok: true,
    casou: true,
    encontrado: true,
    total: filtrados.length,
    itens: filtrados,
    principal,
    url: principal.url,
    texto: filtrados.map((i) => i.texto).join('\n'),
    resumo: `${filtrados.length} rascunho(s): ${principal.tipo || principal.titulo || principal.labelCategoria} (${principal.labelCategoria})`,
  };
}

export type ListenerRascunhosDetectados = (
  idProcesso: number,
  itens: ItemRascunhoTimeline[],
) => void;

const listenersRascunhosDetectados = new Set<ListenerRascunhosDetectados>();

export function registrarListenerRascunhosDetectados(
  listener: ListenerRascunhosDetectados,
): () => void {
  listenersRascunhosDetectados.add(listener);
  return () => {
    listenersRascunhosDetectados.delete(listener);
  };
}

export function notificarRascunhosDetectados(
  idProcesso: number,
  itens: ItemRascunhoTimeline[],
): void {
  const assinaveis = filtrarRascunhosAssinaveis(itens);
  for (const fn of listenersRascunhosDetectados) {
    try {
      fn(idProcesso, assinaveis);
    } catch {
      // silencioso
    }
  }
}

export interface ItemResultadoAssinarRascunho {
  categoria: ItemRascunhoTimeline['categoria'];
  label: string;
  ok: boolean;
  modo: 'api' | 'clique_direto' | 'aba_auto_assinar';
  detalhe: string;
  erro?: string;
}

export interface ResultadoAssinarRascunhos {
  ok: boolean;
  idProcesso: number;
  executados: ItemResultadoAssinarRascunho[];
  falhas: ItemResultadoAssinarRascunho[];
  resumo: string;
}

function obterOriginPje(): string {
  return typeof globalThis.location !== 'undefined' && /^https?:/i.test(globalThis.location.origin)
    ? globalThis.location.origin
    : '';
}

function obterPathnameAtual(): string {
  return typeof globalThis.location !== 'undefined'
    ? String(globalThis.location.pathname ?? '').toLowerCase()
    : '';
}

/**
 * Executa a ação de assinatura correspondente para cada categoria de rascunho não assinado:
 * - `comunicacao`: dispara assinatura em `/comunicacoesprocessuais/minutas` (direto na tela ou abrindo aba com auto-assinatura).
 * - `documento`: dispara assinatura em `/documento/anexar` (direto na tela ou abrindo aba com `marcarAutoAssinaturaAnexar`).
 * - `ato_judicial`: envia minuta de despacho/decisão/sentença para assinatura via API (`enviarMinutaParaAssinatura`) ou dispara assinatura em `/tarefa/{id}/assinar`.
 */
export async function assinarRascunhosDetectados(
  idProcesso: number,
  itensEntrada?: ItemRascunhoTimeline[],
  opts: {
    client?: PjeApiClient;
    abrirUrl?: (url: string) => void;
    doc?: Document;
    pathname?: string;
  } = {},
): Promise<ResultadoAssinarRascunhos> {
  const client = opts.client ?? pjeClientPadrao;
  const abrirUrl = opts.abrirUrl ?? abrirUrlTarefaSegura;
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  const pathAtual = (opts.pathname ?? obterPathnameAtual()).toLowerCase();
  const origin = obterOriginPje();

  let itens = Array.isArray(itensEntrada) ? itensEntrada : [];
  if (itens.length === 0) {
    const det = await executarReconhecerRascunhoTimeline(idProcesso, client, { abrirAba: false });
    itens = det.itens;
  }
  itens = filtrarRascunhosAssinaveis(itens);

  if (itens.length === 0) {
    return {
      ok: true,
      idProcesso,
      executados: [],
      falhas: [],
      resumo: 'Nenhum rascunho pendente de assinatura encontrado.',
    };
  }

  // Agrupa por categoria para disparar apenas 1 ação por tipo de tela/expediente
  const porCategoria = new Map<ItemRascunhoTimeline['categoria'], ItemRascunhoTimeline[]>();
  for (const it of itens) {
    const arr = porCategoria.get(it.categoria) ?? [];
    arr.push(it);
    porCategoria.set(it.categoria, arr);
  }

  const executados: ItemResultadoAssinarRascunho[] = [];
  const falhas: ItemResultadoAssinarRascunho[] = [];
  const mesmoProcessoNaRota = pathAtual.includes(`/processo/${idProcesso}/`);

  for (const [categoria, grupo] of porCategoria.entries()) {
    const principal = grupo[0]!;
    const labelGrupo = `${principal.labelCategoria}${grupo.length > 1 ? ` (${grupo.length})` : ''}`;

    try {
      if (categoria === 'comunicacao') {
        if (mesmoProcessoNaRota && pathAtual.includes('/comunicacoesprocessuais/minutas') && doc) {
          const btn = localizarBotaoAssinarMinutasPec(doc);
          if (btn) {
            btn.click();
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'clique_direto',
              detalhe: 'Clique de assinatura disparado em Minutas PEC.',
            });
          } else {
            marcarAutoAssinaturaPec(idProcesso);
            iniciarAutoAssinaturaPecNaPagina({ idProcesso, doc });
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'clique_direto',
              detalhe: 'Aguardando botão de assinatura em Minutas PEC.',
            });
          }
        } else {
          const idsGrupo = grupo
            .map((g) => Number(g.id ?? 0))
            .filter((n) => Number.isFinite(n) && n > 0);
          const resAssApi = await assinarMinutasComunicacaoApi(idProcesso, {
            client,
            idsDocumentos: idsGrupo,
          });
          if (resAssApi.ok) {
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'api',
              detalhe: `${resAssApi.quantidade} comunicação(ões) assinada(s) via API.`,
            });
          } else {
            marcarAutoAssinaturaPec(idProcesso);
            const btnMaisPje =
              !opts.abrirUrl && mesmoProcessoNaRota && doc
                ? doc.querySelector<HTMLButtonElement>('#maisPJe_bt_detalhes_intimacaoEExpediente')
                : null;
            if (btnMaisPje) {
              btnMaisPje.click();
            } else {
              abrirUrl(`${origin}/pjekz/processo/${idProcesso}/comunicacoesprocessuais/minutas`);
            }
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'aba_auto_assinar',
              detalhe: 'Minutas PEC aberta com auto-assinatura (fallback da API).',
            });
          }
        }
      } else if (categoria === 'documento') {
        if (mesmoProcessoNaRota && pathAtual.includes('/documento/anexar') && doc) {
          const btn = localizarBotaoAssinarAnexar(doc);
          if (btn) {
            btn.click();
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'clique_direto',
              detalhe: 'Clique de assinatura disparado em Anexar Documento.',
            });
          } else {
            marcarAutoAssinaturaAnexar(idProcesso, principal.id);
            iniciarAutoAssinaturaAnexarNaPagina({ idProcesso, doc });
            executados.push({
              categoria,
              label: labelGrupo,
              ok: true,
              modo: 'clique_direto',
              detalhe: 'Aguardando botão de assinatura em Anexar Documento.',
            });
          }
        } else {
          marcarAutoAssinaturaAnexar(idProcesso, principal.id);
          abrirUrl(`${origin}/pjekz/processo/${idProcesso}/documento/anexar?robopje_assinar=1`);
          executados.push({
            categoria,
            label: labelGrupo,
            ok: true,
            modo: 'aba_auto_assinar',
            detalhe: 'Aba Anexar Documento aberta com auto-assinatura.',
          });
        }
      } else if (categoria === 'ato_judicial') {
        const tarefa = await lerTarefaProcesso(idProcesso, client);
        const idTarefaNum = Number(tarefa.idTarefa || 0);
        const jaEmAssinar = tarefaEstaEmAssinaturaAtoJudicial(tarefa);

        if (jaEmAssinar) {
          // Minuta de despacho/decisão/sentença já foi enviada para a tarefa "Assinar ..." — não conta para assinar de novo
          continue;
        }
        if (!idTarefaNum) {
          throw new Error('Tarefa do ato judicial não identificada.');
        }

        await enviarMinutaParaAssinatura(idProcesso, idTarefaNum, client);
        await atualizarDomParcial(['timeline', 'cabecalho'], idProcesso, client).catch(() => undefined);
        executados.push({
          categoria,
          label: labelGrupo,
          ok: true,
          modo: 'api',
          detalhe: `Minuta de ${principal.tipo || 'Ato Judicial'} enviada para assinatura via API.`,
        });
      }
    } catch (err) {
      falhas.push({
        categoria,
        label: labelGrupo,
        ok: false,
        modo: categoria === 'ato_judicial' ? 'api' : 'aba_auto_assinar',
        detalhe: '',
        erro: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const ok = falhas.length === 0 && executados.length > 0;
  const resumoPartes = [
    ...executados.map((e) => `✅ ${e.label}: ${e.detalhe}`),
    ...falhas.map((f) => `⚠️ ${f.label}: ${f.erro ?? 'falha'}`),
  ];
  return {
    ok,
    idProcesso,
    executados,
    falhas,
    resumo: resumoPartes.join(' | ') || 'Nenhuma ação de assinatura executada.',
  };
}

export function descreverRegraExtra(reg: RegraExtraRobo): string {
  const et2 = reg.etapa2;
  const op = OPCOES_ETAPA2_REGRAS_EXTRAS.find((o) => o.value === et2.tipo);
  const base = op ? op.label : 'Leitura';
  let detalhe = '';
  if (et2.tipo === 'ler_ultima_peticao') {
    if (et2.modoPeticao === 'grupo') {
      detalhe = ` [Grupo ${et2.grupoPeticao || 'todos'}]`;
    } else if (et2.modoPeticao === 'analise' && et2.analise) {
      detalhe = ` [${descreverAnalise(et2.analise)}]`;
    }
  } else if (et2.filtro) {
    detalhe = ` ["${et2.filtro}"]`;
  }
  const acs = reg.acoes.length ? ` → ${reg.acoes.map((a) => a.nome).join(' + ')}` : '';
  return `Ao abrir → ${base}${detalhe}${acs}`;
}

export async function executarRegraExtra(
  regra: RegraExtraRobo,
  opts: AvaliarRegrasExtrasOptions,
): Promise<ResultadoExecucaoRegraExtra> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  const etapa2 = regra.etapa2 ?? { tipo: 'ler_tarefa', filtro: '' };

  let casou = false;
  let resumoLeitura = '';
  let leituraPet: LeituraUltimaPeticao | undefined;
  let acoesDinamicas: AcaoRegraPeticao[] = [];

  if (etapa2.tipo === 'ler_gigs') {
    const gigs = await lerGigsAtivos(idProcesso, client);
    resumoLeitura = gigs.resumo;
    casou = etapa2.filtro ? casarFiltroTexto(gigs.texto, etapa2.filtro) : gigs.total > 0 || !etapa2.filtro;
  } else if (etapa2.tipo === 'ler_tarefa') {
    const tarefa = await lerTarefaProcesso(idProcesso, client);
    resumoLeitura = tarefa.resumo;
    casou = casarFiltroTexto(tarefa.texto, etapa2.filtro);
  } else if (etapa2.tipo === 'ler_ultima_peticao') {
    const pet = await lerUltimaPeticao(idProcesso, client);
    leituraPet = pet;
    resumoLeitura = pet.resumo;
    if (!pet.encontrada) {
      casou = false;
    } else if (etapa2.modoPeticao === 'grupo') {
      const grp = etapa2.grupoPeticao ?? 'todos';
      const meta = combinarMetasAnalise(obterRegrasDoGrupo(grp, REGRAS_PRONTAS_PETICAO));
      const ctxPet = await _enriquecerContextoPeticao(idProcesso, pet, client, meta);
      const rGrp = avaliarGrupoPeticao(grp, ctxPet);
      casou = rGrp.casou;
      if (rGrp.casou && rGrp.regra) {
        resumoLeitura = `${pet.resumo} → casou [${rGrp.regra.grupo.toUpperCase()}] ${rGrp.regra.nome}`;
        acoesDinamicas = rGrp.acoes;
      }
    } else if (etapa2.modoPeticao === 'analise' && etapa2.analise) {
      const meta = analisePrecisaMeta(etapa2.analise);
      const ctxPet = await _enriquecerContextoPeticao(idProcesso, pet, client, meta);
      casou = avaliarAnalise(ctxPet, etapa2.analise);
      if (casou && etapa2.filtro) {
        casou = casarFiltroTexto(pet.texto ?? '', etapa2.filtro);
      }
    } else {
      casou = casarFiltroTexto(pet.texto ?? '', etapa2.filtro);
    }
  } else if (etapa2.tipo === 'ler_rascunho_timeline') {
    const rRasc = await executarReconhecerRascunhoTimeline(idProcesso, client, {
      filtro: etapa2.filtro,
      abrirAba: regra.acoes.length === 0,
    });
    resumoLeitura = rRasc.resumo;
    casou = rRasc.encontrado;
  } else if (etapa2.tipo === 'executar_rotina') {
    if (etapa2.rotinaId === 'reconhecer_rascunho_timeline') {
      const rRasc = await executarReconhecerRascunhoTimeline(idProcesso, client, {
        filtro: etapa2.filtro,
        abrirAba: true,
      });
      resumoLeitura = rRasc.resumo;
      casou = rRasc.casou;
    } else if (!etapa2.rotinaId || etapa2.rotinaId === 'resumo_processo') {
      const rRes = await executarResumoProcesso(idProcesso, client);
      resumoLeitura = rRes.resumo;
      casou = rRes.casou;
    } else {
      resumoLeitura = `Rotina "${etapa2.rotinaId}" não aplicável em Regras Extras`;
      casou = false;
    }
  }

  if (!casou) {
    const msg = `🤖 [${regra.nome}] Condição não satisfeita (${resumoLeitura || '-'})`;
    if (opts.manual && typeof document !== 'undefined') {
      mostrarToast(msg, { tipo: 'aviso', duracaoMs: 4200 });
    }
    return {
      id: regra.id,
      nome: regra.nome,
      ok: true,
      executada: false,
      motivo: 'condicao_nao_satisfeita',
      resumo: msg,
      acoes: [],
    };
  }

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const todasAcoes = [...acoesDinamicas, ...(regra.acoes ?? [])];
  const resultadosAcoes: ResultadoExecucaoRegraExtra['acoes'] = [];

  for (const acao of todasAcoes) {
    try {
      const r = await executarAcao(acao, { idProcesso, leitura: leituraPet });
      resultadosAcoes.push({ acao: acao.nome, ok: true, resultado: r });
    } catch (err) {
      resultadosAcoes.push({
        acao: acao.nome,
        ok: false,
        erro: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const okGeral = resultadosAcoes.every((r) => r.ok);
  const resumoFinal =
    `🤖 [${regra.nome}] ${resumoLeitura}` +
    (todasAcoes.length
      ? ` | Ações (${resultadosAcoes.filter((r) => r.ok).length}/${todasAcoes.length}): ${todasAcoes.map((a) => a.nome).join(' → ')}`
      : '');

  const deveExibirToast =
    Boolean(opts.manual) ||
    todasAcoes.length > 0 ||
    etapa2.tipo === 'ler_rascunho_timeline' ||
    etapa2.rotinaId === 'reconhecer_rascunho_timeline';
  if (deveExibirToast && typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: okGeral ? 'sucesso' : 'aviso', duracaoMs: 5000 });
  }

  return {
    id: regra.id,
    nome: regra.nome,
    ok: okGeral,
    executada: true,
    erro: okGeral ? undefined : resultadosAcoes.find((r) => !r.ok)?.erro,
    resumo: resumoFinal,
    acoes: resultadosAcoes,
  };
}

/**
 * Identifica regras preset legadas de Triagem salvas em `pjeactions_robo_regras_v1`,
 * que pertenciam ao antigo `triagem_rotina.js` e nunca devem rodar em Regras Extras.
 */
export function ehRegraTriagemLegada(
  reg: Partial<RegraExtraRobo> | null | undefined,
): boolean {
  if (!reg) return false;
  if (typeof reg.nome === 'string' && /^triagem\b/i.test(reg.nome.trim())) return true;
  if (typeof reg.id === 'string' && /triagem/i.test(reg.id)) return true;
  if (typeof reg.etapa2?.rotinaId === 'string' && /triagem/i.test(reg.etapa2.rotinaId)) {
    return true;
  }
  if (
    Array.isArray(reg.acoes) &&
    reg.acoes.some((a) => {
      const raw = a as unknown as Record<string, unknown> | null;
      const id = String(raw?.id ?? '');
      const nome = String(raw?.nome ?? '');
      return /^mod_triagem_/i.test(id) || /^triagem\s*:/i.test(nome.trim());
    })
  ) {
    return true;
  }
  return false;
}

export async function avaliarEExecutarRegrasExtras(
  opts: AvaliarRegrasExtrasOptions,
): Promise<ResultadoExecucaoRegraExtra[]> {
  const ativas = carregarRegrasExtras().filter(
    (r) => r && r.ativa !== false && (opts.manual || !ehRegraTriagemLegada(r)),
  );
  const saida: ResultadoExecucaoRegraExtra[] = [];
  for (const reg of ativas) {
    try {
      saida.push(await executarRegraExtra(reg, opts));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      saida.push({
        id: reg.id,
        nome: reg.nome,
        ok: false,
        executada: false,
        erro: msg,
        resumo: `[${reg.nome}] Erro: ${msg}`,
        acoes: [],
      });
    }
  }
  return saida;
}

// ── Disparo automático SPA ao abrir processo (`executarRegrasAoAbrir`) ───────

let _executandoAuto = false;
let _ultimoProcAuto = '';

export function resetarExecucaoAuto(): void {
  _ultimoProcAuto = '';
}

/**
 * Dispara automaticamente as rotinas ligadas em `robopje_robo_estado_v1` (Petição, Triagem, DOM)
 * e as Regras Extras ativas quando um processo é aberto na SPA, com lock por processo.
 */
export async function executarRegrasAoAbrir(
  opts: ExecutarRegrasAoAbrirOptions,
): Promise<ResultadoItemAoAbrir[]> {
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0 || _executandoAuto) return [];

  const path =
    opts.pathname ??
    (typeof globalThis.location !== 'undefined' ? globalThis.location.pathname : '');
  const chave = `${idProcesso}:${path}`;
  if (_ultimoProcAuto === chave) return [];

  const estadoMapa = carregarEstadoRotinasRobo();
  const rotPetOn = Boolean(estadoMapa.robo_peticao?.ativo || estadoMapa.peticao?.ativo);
  const rotTriOn = Boolean(estadoMapa.robo_triagem?.ativo || estadoMapa.triagem?.ativo);
  const rotDomOn = Boolean(
    estadoMapa.robo_domicilio?.ativo || estadoMapa.robo_dom?.ativo || estadoMapa.dom?.ativo,
  );
  const ativasExtras = carregarRegrasExtras().filter(
    (r) => r && r.ativa && !ehRegraTriagemLegada(r),
  );

  if (!rotPetOn && !rotTriOn && !rotDomOn && !ativasExtras.length) return [];

  const client = opts.client ?? pjeClientPadrao;
  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const executarPecDom = opts.executarPecDom ?? criarExecutorPecDomPadrao();

  _ultimoProcAuto = chave;
  _executandoAuto = true;
  const saida: ResultadoItemAoAbrir[] = [];

  try {
    if (rotPetOn) {
      try {
        const rPet = await executarRotinaPeticaoCompleta({
          idProcesso,
          client,
          executarAcaoNome: executarAcao,
          manual: false,
        });
        opts.onStatus?.('robo_peticao', rPet.resumo);
        saida.push({
          id: 'robo_peticao',
          nome: 'Rotina Petição',
          ok: rPet.ok,
          executada: rPet.executada,
          resumo: rPet.resumo,
          erro: rPet.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_peticao', `Erro: ${msg}`);
        saida.push({ id: 'robo_peticao', nome: 'Rotina Petição', ok: false, erro: msg });
      }
    }

    if (rotTriOn) {
      try {
        const rTri = await executarFluxoPosTriagem({
          idProcesso,
          client,
          executarAcaoNome: executarAcao,
          marcarAudiencia: opts.marcarAudiencia,
          exigirTarefaTriagem: true,
        });
        opts.onStatus?.('robo_triagem', rTri.resumo);
        saida.push({
          id: 'robo_triagem',
          nome: 'Rotina Triagem',
          ok: rTri.ok,
          executada: rTri.executada,
          resumo: rTri.resumo,
          erro: rTri.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_triagem', `Erro: ${msg}`);
        saida.push({ id: 'robo_triagem', nome: 'Rotina Triagem', ok: false, erro: msg });
      }
    }

    if (rotDomOn) {
      try {
        const rDom = await executarDomicilio(
          idProcesso,
          { exigirChip: true, executarPec: executarPecDom },
          client,
        );
        opts.onStatus?.('robo_domicilio', rDom.resumo);
        saida.push({
          id: 'robo_domicilio',
          nome: 'Rotina Domicílio Eletrônico',
          ok: rDom.ok,
          executada: rDom.executada,
          resumo: rDom.resumo,
          erro: rDom.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_domicilio', `Erro: ${msg}`);
        saida.push({ id: 'robo_domicilio', nome: 'Rotina Domicílio Eletrônico', ok: false, erro: msg });
      }
    }

    if (ativasExtras.length) {
      const resExtras = await avaliarEExecutarRegrasExtras({
        idProcesso,
        client,
        executarAcaoNome: executarAcao,
        manual: false,
      });
      for (const re of resExtras) {
        saida.push({
          id: re.id,
          nome: re.nome,
          ok: re.ok,
          executada: re.executada,
          resumo: re.resumo,
          erro: re.erro,
        });
      }
    }
  } finally {
    _executandoAuto = false;
  }

  return saida;
}

// ── Modais de Regras Extras ──────────────────────────────────────────────────

function listarAcoesParaSelectExtras(): Array<{ grupo: string; itens: AcaoRegraPeticao[] }> {
  const grupos = carregarCatalogoUsuario();
  const out: Array<{ grupo: string; itens: AcaoRegraPeticao[] }> = [];
  for (const g of grupos) {
    const itens = g.itens
      .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
      .map((it) => ({
        origem: 'actions' as const,
        id: `${g.id}::${it.nome}`,
        nome: it.nome,
      }));
    if (itens.length) out.push({ grupo: `${g.icone} ${g.nome}`, itens });
  }
  return out;
}

/**
 * Abre o modal de criação/edição de uma Regra Extra do Robô (`pjeactions_robo_regras_v1`).
 */
export function abrirModalRegraExtra(opts: AbrirModalRegraExtraOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_REGRA_EXTRA_ID) ??
    document.getElementById(MODAL_REGRA_EXTRA_ID);
  if (existente) existente.remove();

  const editando = Boolean(opts.regraExistente);
  const base: RegraExtraRobo = opts.regraExistente
    ? (JSON.parse(JSON.stringify(opts.regraExistente)) as RegraExtraRobo)
    : {
        id: `regra_${Date.now().toString(36)}`,
        nome: '',
        ativa: true,
        gatilho: 'ao_abrir_processo',
        etapa2: { tipo: 'ler_gigs', filtro: '', rotinaId: 'resumo_processo' },
        acoes: [],
      };

  const acoesState: AcaoRegraPeticao[] = base.acoes.map((a) => ({ ...a }));
  const catalogo = listarAcoesParaSelectExtras();

  const overlay = document.createElement('div');
  overlay.id = MODAL_REGRA_EXTRA_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.62);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:620px;max-width:96vw;max-height:90vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = editando ? '⚡ Robô — Editar Regra Extra' : '⚡ Robô — Nova Regra Extra';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const body = document.createElement('div');
  body.style.cssText = 'padding:14px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;font:12px system-ui;';

  // Nome + Ativa
  const rowTopo = document.createElement('div');
  rowTopo.style.cssText = 'display:flex;gap:8px;align-items:center;';
  const inpNome = document.createElement('input');
  inpNome.type = 'text';
  inpNome.placeholder = 'Nome da regra extra';
  inpNome.value = base.nome;
  inpNome.style.cssText = 'flex:1;padding:7px 9px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;';
  const lblAtiva = document.createElement('label');
  lblAtiva.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font:600 12px system-ui;cursor:pointer;';
  const cbAtiva = document.createElement('input');
  cbAtiva.type = 'checkbox';
  cbAtiva.checked = base.ativa !== false;
  lblAtiva.append(cbAtiva, 'Ativa');
  rowTopo.append(inpNome, lblAtiva);

  // Etapa 1 fixa
  const box1 = document.createElement('div');
  box1.style.cssText = 'padding:8px 10px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;font:600 11.5px system-ui;color:#1e40af;';
  box1.textContent = '1. Gatilho automático: Ao abrir processo (/processo/*/detalhe)';

  // Etapa 2
  const box2 = document.createElement('div');
  box2.style.cssText = 'padding:10px;border-radius:8px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;flex-direction:column;gap:7px;';
  const selEtapa2 = document.createElement('select');
  selEtapa2.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const op of OPCOES_ETAPA2_REGRAS_EXTRAS) {
    const o = document.createElement('option');
    o.value = op.value;
    o.textContent = op.label;
    if (base.etapa2.tipo === op.value) o.selected = true;
    selEtapa2.appendChild(o);
  }

  const selRotina = document.createElement('select');
  selRotina.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const [v, l] of [
    ['resumo_processo', '📋 Resumo Completo (GIGS + Tarefa + Última Petição)'],
    ['reconhecer_rascunho_timeline', '📝 Reconhecer rascunho na timeline e abrir tarefa'],
  ] as const) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    if (base.etapa2.rotinaId === v) o.selected = true;
    selRotina.appendChild(o);
  }

  const inpFiltro = document.createElement('input');
  inpFiltro.type = 'text';
  inpFiltro.value = base.etapa2.filtro ?? '';
  inpFiltro.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';

  const syncEtapa2 = () => {
    const op = OPCOES_ETAPA2_REGRAS_EXTRAS.find((x) => x.value === selEtapa2.value);
    inpFiltro.placeholder = op?.placeholder ?? 'Filtro opcional';
    selRotina.style.display = selEtapa2.value === 'executar_rotina' ? '' : 'none';
  };
  selEtapa2.onchange = syncEtapa2;
  syncEtapa2();
  box2.append(selEtapa2, selRotina, inpFiltro);

  // Etapa 3: Ações
  const box3 = document.createElement('div');
  box3.style.cssText = 'padding:10px;border-radius:8px;background:#f8fafc;border:1px solid #cbd5e1;display:flex;flex-direction:column;gap:6px;';
  const rowAdd = document.createElement('div');
  rowAdd.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selAcao = document.createElement('select');
  selAcao.style.cssText = 'flex:1;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:11.5px;background:#fff;';
  for (const g of catalogo) {
    const og = document.createElement('optgroup');
    og.label = g.grupo;
    for (const it of g.itens) {
      const o = document.createElement('option');
      o.value = JSON.stringify(it);
      o.textContent = it.nome;
      og.appendChild(o);
    }
    selAcao.appendChild(og);
  }
  const btnAdd = document.createElement('button');
  btnAdd.type = 'button';
  btnAdd.textContent = '➕ Ação';
  btnAdd.style.cssText = 'padding:6px 10px;border:none;border-radius:6px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowAdd.append(selAcao, btnAdd);

  const listaAcoes = document.createElement('div');
  listaAcoes.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  function renderAcoes(): void {
    listaAcoes.replaceChildren();
    if (!acoesState.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma ação encadeada.';
      vz.style.cssText = 'font:11px system-ui;color:#64748b;';
      listaAcoes.appendChild(vz);
      return;
    }
    acoesState.forEach((ac, idx) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 8px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;';
      const sp = document.createElement('span');
      sp.textContent = `#${idx + 1} ${ac.nome}`;
      sp.style.cssText = 'flex:1;font:600 11.5px system-ui;';
      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText = 'padding:2px 6px;border:1px solid #fecaca;border-radius:4px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
      bRem.onclick = () => {
        acoesState.splice(idx, 1);
        renderAcoes();
      };
      row.append(sp, bRem);
      listaAcoes.appendChild(row);
    });
  }
  btnAdd.onclick = () => {
    if (!selAcao.value) return;
    try {
      acoesState.push(JSON.parse(selAcao.value) as AcaoRegraPeticao);
      renderAcoes();
    } catch {
      // ignorado
    }
  };
  renderAcoes();
  box3.append(rowAdd, listaAcoes);

  body.append(rowTopo, box1, box2, box3);

  const ftr = document.createElement('div');
  ftr.style.cssText = 'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText = 'padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.textContent = '💾 Salvar Regra';
  btnSalvar.style.cssText = 'padding:6px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
  ftr.append(btnCanc, btnSalvar);

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') fechar();
  };
  document.addEventListener('keydown', onKey);
  btnX.onclick = fechar;
  btnCanc.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  btnSalvar.onclick = () => {
    const tipoEt = (selEtapa2.value as TipoEtapa2RegraExtra) || 'ler_gigs';
    const nova: RegraExtraRobo = {
      id: base.id,
      nome:
        inpNome.value.trim() ||
        `${tipoEt}${acoesState.length ? ` → ${acoesState[0]?.nome ?? ''}` : ''}`,
      ativa: cbAtiva.checked,
      gatilho: 'ao_abrir_processo',
      etapa2: {
        tipo: tipoEt,
        filtro: inpFiltro.value.trim(),
        rotinaId: selRotina.value || 'resumo_processo',
        modoPeticao: tipoEt === 'ler_ultima_peticao' ? 'simples' : undefined,
      },
      acoes: acoesState.map((a) => ({ ...a })),
    };
    const todas = carregarRegrasExtras();
    const idx = todas.findIndex((x) => x.id === nova.id);
    if (idx >= 0) todas[idx] = nova;
    else todas.push(nova);
    salvarRegrasExtras(todas);
    fechar();
    mostrarToast(`🤖 Regra extra "${nova.nome}" salva!`, { tipo: 'sucesso', duracaoMs: 2800 });
    opts.onSaved?.(nova);
  };

  dlg.append(hdr, body, ftr);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}

/**
 * Abre o modal gerenciador de todas as Regras Extras (listar, toggle ON/OFF, testar, criar, editar e excluir).
 */
export function abrirModalGerenciarRegrasExtras(
  opts: AbrirModalGerenciarRegrasExtrasOptions = {},
): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_LISTA_EXTRAS_ID) ??
    document.getElementById(MODAL_LISTA_EXTRAS_ID);
  if (existente) existente.remove();

  const overlay = document.createElement('div');
  overlay.id = MODAL_LISTA_EXTRAS_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483646;background:rgba(15,23,42,.58);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:660px;max-width:96vw;max-height:90vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = '⚡ Regras Extras Automáticas (Ao abrir processo)';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:9px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;';
  const sub = document.createElement('span');
  sub.textContent = 'Disparadas automaticamente ao abrir /processo/*/detalhe quando ativas.';
  sub.style.cssText = 'font:11.5px system-ui;color:#475569;';
  const btnNova = document.createElement('button');
  btnNova.type = 'button';
  btnNova.textContent = '➕ Nova regra extra';
  btnNova.style.cssText =
    'padding:5px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11.5px system-ui;cursor:pointer;';
  barra.append(sub, btnNova);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;';

  function renderLista(): void {
    const todas = carregarRegrasExtras();
    listaEl.replaceChildren();
    if (!todas.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma regra extra cadastrada. Clique em "➕ Nova regra extra" para criar.';
      vz.style.cssText = 'font:12px system-ui;color:#64748b;padding:14px 4px;text-align:center;';
      listaEl.appendChild(vz);
      return;
    }

    for (const reg of todas) {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;align-items:center;gap:7px;padding:7px 9px;background:#fff;border:1px solid #e2e8f0;border-radius:7px;';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = reg.ativa !== false;
      cb.style.cssText = 'cursor:pointer;';
      cb.onchange = () => {
        const arr = carregarRegrasExtras();
        const alvo = arr.find((x) => x.id === reg.id);
        if (alvo) {
          alvo.ativa = cb.checked;
          salvarRegrasExtras(arr);
          opts.onChanged?.(arr);
        }
      };

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0;';
      const nm = document.createElement('div');
      nm.textContent = reg.nome;
      nm.style.cssText = 'font:700 12px system-ui;color:#0f172a;';
      const desc = document.createElement('div');
      desc.textContent = descreverRegraExtra(reg);
      desc.style.cssText = 'font:10.5px system-ui;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      info.append(nm, desc);

      const btnRun = document.createElement('button');
      btnRun.type = 'button';
      btnRun.textContent = '▶';
      btnRun.title = 'Executar agora neste processo';
      btnRun.style.cssText = 'padding:3px 7px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
      btnRun.onclick = async () => {
        if (!opts.idProcesso) {
          mostrarToast('⚠️ Abra um processo em /detalhe para executar a regra.', { tipo: 'aviso' });
          return;
        }
        btnRun.disabled = true;
        try {
          await executarRegraExtra(reg, {
            idProcesso: opts.idProcesso,
            client: opts.client,
            executarAcaoNome: opts.executarAcaoNome,
            manual: true,
          });
        } finally {
          btnRun.disabled = false;
        }
      };

      const btnEd = document.createElement('button');
      btnEd.type = 'button';
      btnEd.textContent = '✏️';
      btnEd.style.cssText = 'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;background:#fff;cursor:pointer;';
      btnEd.onclick = () =>
        abrirModalRegraExtra({
          regraExistente: reg,
          shadowRoot: opts.shadowRoot,
          idProcesso: opts.idProcesso,
          client: opts.client,
          executarAcaoNome: opts.executarAcaoNome,
          onSaved: () => {
            renderLista();
            opts.onChanged?.(carregarRegrasExtras());
          },
        });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '🗑️';
      btnDel.style.cssText = 'padding:3px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;cursor:pointer;';
      btnDel.onclick = () => {
        const arr = carregarRegrasExtras().filter((x) => x.id !== reg.id);
        salvarRegrasExtras(arr);
        renderLista();
        opts.onChanged?.(arr);
      };

      row.append(cb, info, btnRun, btnEd, btnDel);
      listaEl.appendChild(row);
    }
  }

  btnNova.onclick = () =>
    abrirModalRegraExtra({
      shadowRoot: opts.shadowRoot,
      idProcesso: opts.idProcesso,
      client: opts.client,
      executarAcaoNome: opts.executarAcaoNome,
      onSaved: () => {
        renderLista();
        opts.onChanged?.(carregarRegrasExtras());
      },
    });

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    const subAberto =
      opts.shadowRoot?.getElementById(MODAL_REGRA_EXTRA_ID) ??
      document.getElementById(MODAL_REGRA_EXTRA_ID);
    if (ev.key === 'Escape' && !subAberto) fechar();
  };
  document.addEventListener('keydown', onKey);
  btnX.onclick = fechar;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  renderLista();
  dlg.append(hdr, barra, listaEl);
  overlay.appendChild(dlg);
  raiz.appendChild(overlay);
}
