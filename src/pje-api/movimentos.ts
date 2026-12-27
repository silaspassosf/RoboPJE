import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { montarUrlConferencia, normalizarCompacto } from '@/pje-api/processo';
import { verificarMovimentoReativadoPosFimsob } from '@/pje-api/movimentos-reativacao';

export interface TarefaProcesso {
  idTarefa: number;
  nomeTarefa: string;
  caminhoRecursoTarefa?: string;
}

export interface SobrestamentoItem {
  id: number;
  idTipoSobrestamento?: number;
  descricao?: string;
  dataFim?: string | null;
}

export interface TransicaoDisponivelApi {
  nomeTransicaoDestino?: string;
  nome?: string;
  descricao?: string;
  transicaoDisponivel?: boolean;
}

export type TransicaoItemApi = string | TransicaoDisponivelApi;

export interface EtapaTransicao {
  de: string;
  para: string;
}

export interface ResultadoTransicaoDestino {
  de: string;
  para: string;
  etapas?: EtapaTransicao[];
  aviso?: string;
  urlConferencia?: string;
  tarefaFinal?: TarefaProcesso | null;
  escoposRefresh?: Array<'tarefa' | 'timeline' | 'gigsAtividades'>;
}

export interface TransitarParaDestinoOpcoes {
  origin?: string;
  atrasoReverificacaoMs?: number;
  dataReferencia?: Date;
  /** Nome parcial (ex.: "OTAVIO", "VICTOR") ou ID do magistrado para pós-etapa da tarefa 502 (Conclusão). Vazio = sugerido pelo PJe. */
  juiz?: string;
}

export interface ConclusaoMagistradoItem {
  id?: number;
  nome?: string;
}

export interface ConclusaoTipoItem {
  id?: number;
  nomeBotao?: string;
  titulo?: string;
  descricao?: string;
  nome?: string;
  habilitado?: boolean;
}

export interface ConclusaoMagistradosResposta {
  idMagistradoSugerido?: number;
  magistrados?: ConclusaoMagistradoItem[];
  tipos?: ConclusaoTipoItem[];
}

export interface EfetivarConclusaoOpcoes {
  juiz?: string;
  /** Quando true (fluxo de despacho), faz fallback para "Despacho"/primeiro tipo se o título não for encontrado. */
  fallbackDespacho?: boolean;
}

export interface ResultadoConclusaoMagistrado {
  tarefaFinal: TarefaProcesso;
  tituloConclusao: string;
  idMagistrado: string;
  nomeMagistrado?: string;
}

/**
 * Efetiva a conclusão na tarefa 502 (`Conclusão ao magistrado`):
 * 1) `PUT /tarefas/502/` (lock)
 * 2) `GET /tarefas/502/conclusao/magistrados` (fallback `/tipos`)
 * 3) Resolve `idMagistrado` (sugerido do PJe ou match normalizado por nome/ID)
 * 4) `POST /ocorrenciasimpedimentomagistrado/` (`acao: 2`, best-effort)
 * 5) `POST /tarefas/502/conclusao` (`application/x-www-form-urlencoded`)
 * 6) Lock da tarefa resultante (`PUT /tarefas/{idFinal}/`)
 */
export async function efetivarConclusaoMagistrado(
  idProcesso: number,
  conclusaoTipo: string,
  opcoes: EfetivarConclusaoOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoConclusaoMagistrado> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;

  await client
    .request(`${base}/tarefas/502/`, {
      method: 'PUT',
      body: { idProcesso: Number(idProcesso) },
    })
    .catch(() => undefined);

  const magsRes = await client.request<ConclusaoMagistradosResposta>(
    `${base}/tarefas/502/conclusao/magistrados`,
  );
  const mags = magsRes.data ?? {};
  let tipos = Array.isArray(mags.tipos) ? mags.tipos : [];
  if (tipos.length === 0) {
    const rt = await client.request<ConclusaoTipoItem[]>(`${base}/tarefas/502/conclusao/tipos`);
    if (Array.isArray(rt.data)) tipos = rt.data;
  }

  const alvo = normalizarCompacto(conclusaoTipo || (opcoes.fallbackDespacho ? 'Despacho' : ''));
  const nomeTipo = (t: ConclusaoTipoItem): string =>
    t.nomeBotao ?? t.titulo ?? t.descricao ?? t.nome ?? '';

  const habilitados = tipos.filter((t) => t.habilitado !== false);
  const pool = habilitados.length > 0 ? habilitados : tipos;

  let tipoObj =
    pool.find((t) => normalizarCompacto(nomeTipo(t)) === alvo) ??
    pool.find((t) => normalizarCompacto(nomeTipo(t)).startsWith(alvo)) ??
    pool.find((t) => normalizarCompacto(nomeTipo(t)).includes(alvo)) ??
    pool.find((t) => alvo !== '' && alvo.includes(normalizarCompacto(nomeTipo(t))));

  if (!tipoObj && opcoes.fallbackDespacho) {
    tipoObj =
      pool.find((t) => normalizarCompacto(nomeTipo(t)) === 'despacho') ??
      pool[0];
  }

  if (!tipoObj) {
    throw new Error(`Tipo de conclusão "${conclusaoTipo}" não encontrado na tarefa 502`);
  }

  const listaMags = Array.isArray(mags.magistrados) ? mags.magistrados : [];
  const juizRaw = String(opcoes.juiz ?? '').trim();
  const juizNorm = normalizarCompacto(juizRaw);

  let idMag: string | number | undefined;
  let nomeMagistrado: string | undefined;

  if (!juizNorm || juizNorm === 'padrao' || juizNorm === 'seguir padrao') {
    idMag = mags.idMagistradoSugerido ?? listaMags[0]?.id;
    nomeMagistrado = listaMags.find((m) => String(m.id) === String(idMag))?.nome;
  } else if (/^\d+$/.test(juizRaw)) {
    idMag = juizRaw;
    nomeMagistrado = listaMags.find((m) => String(m.id) === juizRaw)?.nome;
  } else {
    const encontrado =
      listaMags.find((m) => normalizarCompacto(m.nome ?? '') === juizNorm) ??
      listaMags.find((m) => normalizarCompacto(m.nome ?? '').startsWith(juizNorm)) ??
      listaMags.find((m) => normalizarCompacto(m.nome ?? '').includes(juizNorm));
    if (!encontrado?.id) {
      throw new Error(`Magistrado "${juizRaw}" não encontrado na lista de conclusão do processo`);
    }
    idMag = encontrado.id;
    nomeMagistrado = encontrado.nome;
  }

  const idMagStr = idMag != null ? String(idMag) : '';

  if (idMagStr && /^\d+$/.test(idMagStr)) {
    await client
      .request('/pje-comum-api/api/ocorrenciasimpedimentomagistrado/', {
        method: 'POST',
        body: {
          listaIdsRegrasConfirmadas: [],
          idProcesso: Number(idProcesso),
          idMagistrado: Number(idMagStr),
          acao: 2,
        },
      })
      .catch(() => undefined);
  }

  const tituloConclusao = nomeTipo(tipoObj);
  const form = new URLSearchParams({
    tituloConclusao,
    idMagistrado: idMagStr,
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

  await client
    .request(`${base}/tarefas/${novaTarefa.idTarefa}/`, {
      method: 'PUT',
      body: { idProcesso: Number(idProcesso) },
    })
    .catch(() => undefined);

  return {
    tarefaFinal: novaTarefa,
    tituloConclusao,
    idMagistrado: idMagStr,
    nomeMagistrado,
  };
}

export function nomeTransicaoDe(item: TransicaoItemApi): string {
  if (typeof item === 'string') return item;
  return item.nomeTransicaoDestino ?? item.nome ?? item.descricao ?? '';
}

function filtrarTransicoesDisponiveis(lista: unknown): TransicaoItemApi[] {
  if (!Array.isArray(lista)) return [];
  return (lista as TransicaoItemApi[]).filter(
    (t) => Boolean(t) && (typeof t === 'string' || t.transicaoDisponivel !== false),
  );
}

function localizarTransicao(
  transicoes: TransicaoItemApi[],
  texto: string,
): TransicaoItemApi | undefined {
  const alvo = normalizarCompacto(String(texto ?? '').replace(/\[.*?\]/g, ''));
  if (!alvo) return undefined;
  return (
    transicoes.find((t) => normalizarCompacto(nomeTransicaoDe(t)) === alvo) ??
    transicoes.find((t) => normalizarCompacto(nomeTransicaoDe(t)).startsWith(alvo)) ??
    transicoes.find((t) => normalizarCompacto(nomeTransicaoDe(t)).includes(alvo)) ??
    transicoes.find((t) => {
      const nm = normalizarCompacto(nomeTransicaoDe(t));
      return Boolean(nm) && alvo.includes(nm);
    })
  );
}

export async function obterTarefaMaisRecente(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  signal?: AbortSignal,
): Promise<TarefaProcesso | null> {
  const res = await client.request<TarefaProcesso[] | { resultado?: TarefaProcesso[] }>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas`,
    { params: { maisRecente: true }, signal },
  );
  const lista = Array.isArray(res.data) ? res.data : res.data?.resultado ?? [];
  return lista[0] ?? null;
}

/**
 * Executa uma transição única a partir de uma tarefa conhecida, com lock prévio (`PUT /tarefas/{id}/`),
 * leitura de `nomeTransicaoDestino` (ignorando `[subAcao]` e `transicaoDisponivel === false`) e
 * payload completo `{ idProcesso, idTarefaOrigem, nomeTransicaoDestino }`.
 */
export async function transitarTarefa(
  idProcesso: number,
  idTarefa: number,
  nomeTransicaoAlvo: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaProcesso | null> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  const resLista = await client.request<TransicaoItemApi[]>(
    `${base}/tarefas/${idTarefa}/transicoes`,
  );
  const opcoes = filtrarTransicoesDisponiveis(resLista.data);
  const encontrada = localizarTransicao(opcoes, nomeTransicaoAlvo);

  if (!encontrada) {
    throw new Error(`Transição "${nomeTransicaoAlvo}" não disponível na tarefa ${idTarefa}`);
  }

  const nomeTransicaoDestino = nomeTransicaoDe(encontrada);

  await client
    .request(`${base}/tarefas/${idTarefa}/`, {
      method: 'PUT',
      body: { idProcesso: Number(idProcesso) },
    })
    .catch(() => undefined);

  const resPost = await client.request<TarefaProcesso>(
    `${base}/tarefas/${idTarefa}/transicoes`,
    {
      method: 'POST',
      body: {
        idProcesso: Number(idProcesso),
        idTarefaOrigem: Number(idTarefa),
        nomeTransicaoDestino,
      },
    },
  );
  return resPost.data ?? (await obterTarefaMaisRecente(idProcesso, client));
}

/**
 * Motor completo de movimentação jBPM portado de `88c540e:Script/pjeactions/api_engine.js:289-433`:
 * - Suporta sub-ação `[...]` (ex.: `Arquivar [Arquivar carta]`, `Sobrestamento[Execução Frustada ...]`)
 * - Auto-cancela expedientes se estiver em "Preparar expedientes e comunicações"
 * - Auto-encerra sobrestamento (tarefa 333) + verifica movimento "Reativado o processo"
 * - Auto-desarquiva sem reativação a partir de Arquivo (tarefa 499) → Análise (500)
 * - Roteia via Análise (500) quando o destino não está direto na tarefa atual
 * - Efetiva pós-etapa na tarefa 277 (`'C'` carta / `'P'` provisório / aviso para definitivo `'D'`)
 * - Retorna `urlConferencia` na tarefa 332 (Escolher tipo de sobrestamento)
 */
export async function transitarParaDestino(
  idProcesso: number,
  destinoTexto: string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: TransitarParaDestinoOpcoes = {},
): Promise<ResultadoTransicaoDestino> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;

  const obterTransicoes = async (
    tarefa: TarefaProcesso,
  ): Promise<{ idTarefa: number; transicoes: TransicaoItemApi[] }> => {
    const idTarefa = Number(tarefa.idTarefa);
    const r = await client.request<TransicaoItemApi[]>(`${base}/tarefas/${idTarefa}/transicoes`);
    return { idTarefa, transicoes: filtrarTransicoesDisponiveis(r.data) };
  };

  const reservarTarefa = async (idTarefa: number): Promise<void> => {
    await client
      .request(`${base}/tarefas/${idTarefa}/`, {
        method: 'PUT',
        body: { idProcesso: Number(idProcesso) },
      })
      .catch(() => undefined);
  };

  const executarTransicao = async (idTarefa: number, nomeTransicaoDestino: string): Promise<void> => {
    await client.request(`${base}/tarefas/${idTarefa}/transicoes`, {
      method: 'POST',
      body: {
        idProcesso: Number(idProcesso),
        idTarefaOrigem: Number(idTarefa),
        nomeTransicaoDestino,
      },
    });
  };

  const subMatch = String(destinoTexto ?? '').match(/\[([^\]]+)\]/);
  const subAcao = subMatch?.[1] ? normalizarCompacto(subMatch[1]) : '';
  const alvoBase = normalizarCompacto(String(destinoTexto ?? '').replace(/\[.*?\]/g, ''));

  let tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa) {
    throw new Error('Tarefa atual não encontrada');
  }

  let { idTarefa, transicoes } = await obterTransicoes(tarefa);
  const etapas: EtapaTransicao[] = [];
  const escoposRefresh = new Set<'tarefa' | 'timeline' | 'gigsAtividades'>(['tarefa']);

  // Na tarefa de preparação, a movimentação exige cancelar primeiro os expedientes.
  if (normalizarCompacto(tarefa.nomeTarefa).includes('preparar expedientes e comunicacoes')) {
    const cancelamento = localizarTransicao(transicoes, 'Cancelar expedientes e comunicações');
    if (!cancelamento) {
      throw new Error(
        `A tarefa "${tarefa.nomeTarefa}" não disponibilizou a transição "Cancelar expedientes e comunicações"`,
      );
    }
    const nomeCancelamento = nomeTransicaoDe(cancelamento);
    await reservarTarefa(idTarefa);
    await executarTransicao(idTarefa, nomeCancelamento);
    etapas.push({ de: tarefa.nomeTarefa, para: nomeCancelamento });

    const idAnterior = idTarefa;
    tarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!tarefa) {
      throw new Error('Tarefa atual não encontrada após cancelar expedientes e comunicações');
    }
    if (Number(tarefa.idTarefa) === idAnterior) {
      throw new Error('O cancelamento dos expedientes não alterou a tarefa; destino não executado');
    }
    ({ idTarefa, transicoes } = await obterTransicoes(tarefa));
  }

  // Se já está em Escolher tipo de arquivamento (277) e o destino é Arquivar, ou já em Conclusão (502), não precisa transitar antes.
  const jaEmEscolherArq = idTarefa === 277 && alvoBase.includes('arquivar');
  const jaEmConclusao = idTarefa === 502 && alvoBase.includes('conclusao');
  const pularTransicaoPrincipal = jaEmEscolherArq || jaEmConclusao;
  let match = pularTransicaoPrincipal ? undefined : localizarTransicao(transicoes, destinoTexto);

  // Roteamento automático via Análise (500) quando o destino não está disponível na tarefa atual.
  if (!pularTransicaoPrincipal && !match) {
    if (idTarefa === 333) {
      await reservarTarefa(idTarefa);
      await client.request(`${base}/sobrestamentos/tarefa/333/`, {
        method: 'POST',
        body: {},
      });
      const chk = await verificarMovimentoReativadoPosFimsob(
        idProcesso,
        {
          atrasoReverificacaoMs: opcoes.atrasoReverificacaoMs,
          dataReferencia: opcoes.dataReferencia,
        },
        client,
      );
      escoposRefresh.add('timeline');
      if (chk.gigsCriado) {
        escoposRefresh.add('gigsAtividades');
      }
      etapas.push({ de: tarefa.nomeTarefa, para: 'Análise (encerrar sobrestamento)' });
      tarefa = await obterTarefaMaisRecente(idProcesso, client);
      if (!tarefa) {
        throw new Error('Tarefa atual não encontrada após encerrar sobrestamento');
      }
      ({ idTarefa, transicoes } = await obterTransicoes(tarefa));
      match = localizarTransicao(transicoes, destinoTexto);
    }

    if (!match && idTarefa !== 500) {
      const viaAnalise =
        localizarTransicao(transicoes, 'Análise') ??
        (!alvoBase.includes('arquiv')
          ? localizarTransicao(transicoes, 'Desarquivar sem reativação')
          : undefined);
      if (viaAnalise) {
        const nomeAnalise = nomeTransicaoDe(viaAnalise);
        await reservarTarefa(idTarefa);
        await executarTransicao(idTarefa, nomeAnalise);
        etapas.push({ de: tarefa.nomeTarefa, para: nomeAnalise });
        tarefa = await obterTarefaMaisRecente(idProcesso, client);
        if (!tarefa) {
          throw new Error('Tarefa atual não encontrada após transitar para Análise');
        }
        ({ idTarefa, transicoes } = await obterTransicoes(tarefa));
        match = localizarTransicao(transicoes, destinoTexto);
      }
    }
  }

  const jaNoDestinoAnalise =
    !match && idTarefa === 500 && alvoBase === 'analise' && etapas.length > 0;

  if (!pularTransicaoPrincipal && !jaNoDestinoAnalise) {
    if (!match) {
      throw new Error(`Transição "${destinoTexto}" não disponível a partir de "${tarefa.nomeTarefa}"`);
    }
    const nomeTransicao = nomeTransicaoDe(match);
    await reservarTarefa(idTarefa);
    await executarTransicao(idTarefa, nomeTransicao);
    etapas.push({ de: tarefa.nomeTarefa, para: nomeTransicao });
    tarefa = await obterTarefaMaisRecente(idProcesso, client);
  }

  // Pós-etapa para tarefa 502 (Conclusão ao magistrado):
  // Ex.: "Conclusão ao magistrado [Embargos de Declaração]" com seleção opcional de magistrado.
  if (tarefa && Number(tarefa.idTarefa) === 502 && subAcao) {
    const resConc = await efetivarConclusaoMagistrado(
      idProcesso,
      subMatch?.[1] ?? subAcao,
      { juiz: opcoes.juiz, fallbackDespacho: false },
      client,
    );
    const rotuloConc = resConc.nomeMagistrado
      ? `${resConc.tituloConclusao} (${resConc.nomeMagistrado})`
      : resConc.tituloConclusao;
    etapas.push({ de: 'Conclusão ao magistrado', para: rotuloConc });
    escoposRefresh.add('timeline');
    tarefa = resConc.tarefaFinal;
  }

  // Pós-etapa para tarefa 277 (Escolher tipo de arquivamento):
  // 'C' (Arquivar carta) e 'P' (Arquivo provisório) efetivam direto via POST /arquivamento;
  // 'D' (Arquivo definitivo) em 1º grau exige assinatura de certidão na tela 277.
  if (tarefa && Number(tarefa.idTarefa) === 277 && subAcao) {
    if (subAcao.includes('carta')) {
      await client.request(`${base}/arquivamento`, { method: 'POST', body: 'C' });
      etapas.push({ de: 'Escolher tipo de arquivamento', para: 'Arquivar carta' });
      tarefa = await obterTarefaMaisRecente(idProcesso, client).catch(() => tarefa);
    } else if (subAcao.includes('provisorio')) {
      await client.request(`${base}/arquivamento`, { method: 'POST', body: 'P' });
      etapas.push({ de: 'Escolher tipo de arquivamento', para: 'Arquivo provisório' });
      tarefa = await obterTarefaMaisRecente(idProcesso, client).catch(() => tarefa);
    } else if (subAcao.includes('arquivo') || subAcao.includes('definitivo')) {
      const paraFinal =
        etapas.length > 0 ? etapas[etapas.length - 1]!.para : 'Escolher tipo de arquivamento';
      return {
        de: etapas.length > 0 ? etapas[0]!.de : tarefa.nomeTarefa,
        para: paraFinal,
        ...(etapas.length > 1 ? { etapas } : {}),
        aviso:
          'Processo em Escolher tipo de arquivamento (277) — arquivo definitivo exige assinatura de certidão na tarefa.',
        tarefaFinal: tarefa,
        escoposRefresh: Array.from(escoposRefresh),
      };
    }
  }

  // Pós-etapa para tarefa 332 (Escolher tipo de sobrestamento-suspensão):
  if (tarefa && Number(tarefa.idTarefa) === 332 && subAcao) {
    const paraFinal = etapas.length > 0 ? etapas[etapas.length - 1]!.para : 'Sobrestamento';
    return {
      de: etapas.length > 0 ? etapas[0]!.de : tarefa.nomeTarefa,
      para: paraFinal,
      ...(etapas.length > 1 ? { etapas } : {}),
      aviso: `Processo em Escolher tipo de sobrestamento (332) — selecione o motivo "${subMatch?.[1] ?? subAcao}".`,
      urlConferencia: montarUrlConferencia(
        `/pjekz/processo/${idProcesso}/tarefa/332/sobrestamento/escolhertipo`,
        opcoes.origin,
      ),
      tarefaFinal: tarefa,
      escoposRefresh: Array.from(escoposRefresh),
    };
  }

  const deInicial = etapas.length > 0 ? etapas[0]!.de : tarefa?.nomeTarefa ?? '';
  const paraFinal =
    etapas.length > 0 ? etapas[etapas.length - 1]!.para : tarefa?.nomeTarefa ?? destinoTexto;

  return {
    de: deInicial,
    para: paraFinal,
    ...(etapas.length > 1 ? { etapas } : {}),
    tarefaFinal: tarefa,
    escoposRefresh: Array.from(escoposRefresh),
  };
}

/**
 * Define prazo de sobrestamento 100% via API (espelha `sobrestar_prazo_api` de `atos/api_fluxos.py`):
 * 1) GET /sobrestamentos → identifica sobrestamento ativo
 * 2) PUT /tarefas/333/ → adquire lock da tarefa de prazo
 * 3) POST /sobrestamentos/prazo → grava data limite sem abrir tela DOM
 */
export async function definirPrazoSobrestamento(
  idProcesso: number,
  dataLimiteIso: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ idSobrestamento: number; dataLimite: string }> {
  const resLista = await client.request<SobrestamentoItem[]>(
    `/pje-comum-api/api/processos/id/${idProcesso}/sobrestamentos`,
  );
  const ativos = (Array.isArray(resLista.data) ? resLista.data : []).filter((s) => !s.dataFim);
  const alvo = ativos[0];
  if (!alvo?.id) {
    throw new Error(`Nenhum sobrestamento ativo encontrado para o processo ${idProcesso}`);
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/tarefas/333/`, {
    method: 'PUT',
    body: {},
  });

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/sobrestamentos/prazo`, {
    method: 'POST',
    body: {
      idSobrestamento: alvo.id,
      dataPrazo: dataLimiteIso,
    },
  });

  return { idSobrestamento: alvo.id, dataLimite: dataLimiteIso };
}
