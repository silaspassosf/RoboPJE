import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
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
import { LeituraUltimaPeticao, lerUltimaPeticao } from '../peticao/coletor-executor';
import { normPeticao, oTextoContemQualquer } from '../peticao/regras';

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

export type ListenerRascunhosDetectados = (
  idProcesso: number,
  itens: ItemRascunhoTimeline[],
) => void;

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

// ── Helpers internos ─────────────────────────────────────────────────────────

function casarFiltroTexto(textoAlvo: string, filtro?: string): boolean {
  const f = String(filtro ?? '').trim();
  if (!f) return true;
  return oTextoContemQualquer(textoAlvo, f);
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
  const origin = obterOriginPje();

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

// ── Leitores e rotinas de rascunhos/resumo ───────────────────────────────────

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
