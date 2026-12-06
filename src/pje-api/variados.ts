import { detectarRegionalAtual } from '@/core/config/regionais';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { resolverIdOrgaoJulgador } from '@/pje-api/gigs';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import {
  extrairLista,
  normalizarCompacto,
  obterDadosProcesso,
  obterPartes,
  obterTimeline,
} from '@/pje-api/processo';

export const GIGS_REATIVADO_FALTANTE_OBS = 'xs Abrir chamado - movimento reativado faltante';

export interface JuizoDigitalResultado {
  ok: true;
  alterado: boolean;
  juizoDigital: boolean;
  aviso: string;
}

export interface IncluirBndtResultado {
  ok: true;
  incluidas: number;
  aviso: string;
}

export interface ExcluirBndtResultado {
  ok: true;
  excluidos: number;
  aviso: string;
}

export interface CancelarConclusaoResultado {
  ok: true;
  etapas: Array<{ de: string; para: string }>;
  tarefaAtual: string;
}

export interface VerificacaoMovimentoReativado {
  verificado: boolean;
  encontrado: boolean;
  gigsCriado: boolean;
  idGigsCriado?: number;
}

export interface EncerrarSobrestamentoResultado {
  ok: true;
  encerrado: boolean;
  movimentoReativadoEncontrado: boolean;
  gigsFallbackCriado: boolean;
  idGigsFallback?: number;
  escoposRefresh: Array<'tarefa' | 'timeline' | 'gigsAtividades'>;
  aviso: string;
}

export interface LimparGigsPorUsuarioResultado {
  ok: true;
  usuarioFiltro: string;
  respLimpo: boolean;
  removedAtiv: number;
  removedComent: number;
  removedChips: number;
  aviso: string;
}

export interface LimparGigsVencidosResultado {
  ok: true;
  removidas: number;
  aviso: string;
}

export interface FecharPrazosAbertosResultado {
  ok: true;
  fechados: number;
  ids: number[];
  aviso: string;
}

export interface RemoverChipPorNomeResultado {
  ok: true;
  removidas: string[];
  falhas: string[];
  total: number;
  aviso: string;
}

interface DebitoTrabalhistaItem {
  id?: number;
  idDebitoTrabalhista?: number;
  idParte?: number;
  parte?: { id?: number };
}

interface ParteAdimplenteItem {
  id?: number;
  idParte?: number;
}

interface TransicaoDisponivel {
  nomeTransicaoDestino?: string;
  nome?: string;
  descricao?: string;
  transicaoDisponivel?: boolean;
}

interface TipoAtividadeGigs {
  id?: number;
  descricao?: string;
  nome?: string;
}

interface AtividadeGigsItem {
  id?: number;
  descricao?: string;
  observacao?: string;
  dataPrazo?: string | null;
  statusAtividade?: string;
}

interface ComentarioGigsItem {
  id?: number;
  descricao?: string;
  observacao?: string;
}

interface EtiquetaItem {
  id?: number;
  idEtiqueta?: number;
  nome?: string;
  nomeEtiqueta?: string;
  etiqueta?: { id?: number; nome?: string };
}

interface ExpedienteItem {
  id?: number;
  fechado?: boolean;
  dataFechamento?: string | null;
  situacao?: string;
}

function formatarDataLocalIso(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function nomeTransicaoDe(t: string | TransicaoDisponivel): string {
  if (typeof t === 'string') return t;
  return t.nomeTransicaoDestino ?? t.nome ?? t.descricao ?? '';
}

function nomeEtiquetaDe(e: EtiquetaItem): string {
  return String(e.nome ?? e.nomeEtiqueta ?? e.etiqueta?.nome ?? '');
}

function idEtiquetaDe(e: EtiquetaItem): number | null {
  const bruto = e.id ?? e.idEtiqueta ?? e.etiqueta?.id;
  const num = Number(bruto);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export async function alternarJuizoDigital(
  idProcesso: number,
  opcoes: { somenteAtivar?: boolean } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<JuizoDigitalResultado> {
  const proc = await obterDadosProcesso(idProcesso, client);
  if (!proc.id) {
    throw new Error(`Processo ${idProcesso} não encontrado na API`);
  }

  const atual = Boolean(proc.juizoDigital);
  const novoValor = opcoes.somenteAtivar ? true : !atual;

  if (atual === novoValor) {
    return {
      ok: true,
      alterado: false,
      juizoDigital: novoValor,
      aviso: `Já está ${novoValor ? 'ATIVO' : 'INATIVO'}`,
    };
  }

  const payload: Record<string, unknown> = { ...proc, juizoDigital: novoValor };
  if (proc.processoJT && typeof proc.processoJT === 'object') {
    payload.processoJT = { ...proc.processoJT, idProcesso: proc.id };
  }

  await client.request(`/pje-comum-api/api/processos/${proc.id}`, {
    method: 'PUT',
    params: { alteracaoParcial: 'true' },
    body: payload,
  });

  return {
    ok: true,
    alterado: true,
    juizoDigital: novoValor,
    aviso: novoValor ? 'Ativado via API' : 'Desativado via API',
  };
}

export async function incluirBndt(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<IncluirBndtResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas/adimplentes`,
    { params: { polo: 'PASSIVO' } },
  );
  const adimplentes = extrairLista<ParteAdimplenteItem>(res.data);
  if (adimplentes.length === 0) {
    return {
      ok: true,
      incluidas: 0,
      aviso: 'Nenhuma parte adimplente no polo passivo.',
    };
  }

  let incluidas = 0;
  for (const parte of adimplentes) {
    const idParte = parte.id ?? parte.idParte;
    if (!idParte) continue;
    await client.request(
      `/pje-comum-api/api/processos/id/${idProcesso}/partes/${idParte}/debitostrabalhistas`,
      {
        method: 'POST',
        body: { idSituacao: 1 },
      },
    );
    incluidas++;
  }

  return {
    ok: true,
    incluidas,
    aviso: `${incluidas} parte(s) incluída(s) no BNDT`,
  };
}

export async function excluirBndt(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExcluirBndtResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas`,
  );
  const regs = extrairLista<DebitoTrabalhistaItem>(res.data);
  if (regs.length === 0) {
    return {
      ok: true,
      excluidos: 0,
      aviso: 'Nenhum registro ativo no BNDT.',
    };
  }

  let excluidos = 0;
  for (const r of regs) {
    const idDeb = r.id ?? r.idDebitoTrabalhista;
    const idParte = r.idParte ?? r.parte?.id;
    let deletado = false;
    if (idDeb) {
      try {
        await client.request(
          `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas/${idDeb}`,
          { method: 'DELETE' },
        );
        excluidos++;
        deletado = true;
      } catch {
        deletado = false;
      }
    }
    if (!deletado && idParte) {
      await client.request(
        `/pje-comum-api/api/processos/id/${idProcesso}/partes/${idParte}/debitostrabalhistas`,
        {
          method: 'POST',
          body: { idSituacao: 3 },
        },
      );
      excluidos++;
    }
  }

  return {
    ok: true,
    excluidos,
    aviso: `${excluidos} registro(s) excluído(s)`,
  };
}

export async function atribuirVisibilidadePolo(
  idProcesso: number,
  idsDocumentos: number[],
  polo: 'ATIVO' | 'PASSIVO' = 'ATIVO',
  client: PjeApiClient = pjeClientPadrao,
): Promise<number> {
  const ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return 0;

  const partes = await obterPartes(idProcesso, client);
  const lista = partes[polo.toUpperCase()] ?? [];
  const pessoas = new Set<number>();

  for (const p of lista) {
    const idPessoa = Number(p.idPessoa ?? p.id);
    if (Number.isFinite(idPessoa) && idPessoa > 0) {
      pessoas.add(idPessoa);
    }
    for (const rep of p.representantes ?? []) {
      const idRep = Number(rep.idPessoa ?? rep.id);
      if (Number.isFinite(idRep) && idRep > 0) {
        pessoas.add(idRep);
      }
    }
  }

  if (pessoas.size === 0) return 0;

  const payload: Array<{
    terceiro: boolean;
    visibilidade: boolean;
    idPessoa: number;
    idDocumento: number;
  }> = [];

  for (const idDocumento of ids) {
    for (const idPessoa of pessoas) {
      payload.push({ terceiro: false, visibilidade: true, idPessoa, idDocumento });
    }
  }

  await client.request(
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo/0/visibilidadesigilo`,
    {
      method: 'POST',
      params: { apenasPessoaComParteENaoParte: 'true', armazenarHistorico: 'true' },
      body: payload,
    },
  );

  return payload.length;
}

export async function aplicarSigiloLote(
  idProcesso: number,
  idsDocumentos: number[],
  opcoes: { poloVisibilidade?: 'ATIVO' | 'PASSIVO' } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[]; visibilidadesAplicadas: number }> {
  const ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) {
    return { ok: true, ids: [], visibilidadesAplicadas: 0 };
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'POST',
    body: ids,
  });

  let visibilidadesAplicadas = 0;
  if (opcoes.poloVisibilidade) {
    visibilidadesAplicadas = await atribuirVisibilidadePolo(
      idProcesso,
      ids,
      opcoes.poloVisibilidade,
      client,
    );
  }

  return { ok: true, ids, visibilidadesAplicadas };
}

export async function removerSigiloLote(
  idProcesso: number,
  idsDocumentos: number[],
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[] }> {
  const ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) {
    return { ok: true, ids: [] };
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'PATCH',
    body: ids,
  });

  return { ok: true, ids };
}

export async function cancelarConclusao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<CancelarConclusaoResultado> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  let tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa) {
    throw new Error('Tarefa atual não encontrada');
  }

  const etapas: Array<{ de: string; para: string }> = [];
  for (let hop = 0; hop < 3 && Number(tarefa.idTarefa) !== 500; hop++) {
    const idT = Number(tarefa.idTarefa);
    const rTr = await client.request<Array<string | TransicaoDisponivel>>(
      `${base}/tarefas/${idT}/transicoes`,
    );
    const trs = (Array.isArray(rTr.data) ? rTr.data : []).filter(
      (t) => t && (typeof t === 'string' || t.transicaoDisponivel !== false),
    );
    const alvo =
      trs.find((t) => normalizarCompacto(nomeTransicaoDe(t)) === 'analise') ??
      trs.find((t) => /cancelar|retornar|devolver|analise/.test(normalizarCompacto(nomeTransicaoDe(t))));
    if (!alvo) {
      throw new Error(`Sem transição de retorno a partir de "${tarefa.nomeTarefa}"`);
    }

    const dest = nomeTransicaoDe(alvo);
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
        nomeTransicaoDestino: dest,
      },
    });
    etapas.push({ de: tarefa.nomeTarefa, para: dest });
    tarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!tarefa) break;
  }

  return {
    ok: true,
    etapas,
    tarefaAtual: tarefa?.nomeTarefa ?? '',
  };
}

async function criarAtividadeGigsPrazoHoje(
  idProcesso: number,
  observacao: string,
  dataReferencia: Date,
  client: PjeApiClient,
): Promise<number | undefined> {
  const idOrgaoJulgador = await resolverIdOrgaoJulgador(idProcesso, client);

  let tipoAtividadeId = 1;
  try {
    const rt = await client.request<unknown>('/pje-gigs-api/api/tiposatividades');
    const tiposAtiv = extrairLista<TipoAtividadeGigs>(rt.data);
    const alvo =
      tiposAtiv.find((t) => normalizarCompacto(t.descricao ?? t.nome) === 'prazo') ??
      tiposAtiv.find((t) => normalizarCompacto(t.descricao ?? t.nome).includes('prazo')) ??
      tiposAtiv[0];
    if (alvo?.id) {
      tipoAtividadeId = Number(alvo.id);
    }
  } catch {
    // Mantém fallback id = 1
  }

  const hojeIso = dataReferencia.toISOString().slice(0, 10);
  const res = await client.request<{ id?: number }>('/pje-gigs-api/api/atividade', {
    method: 'POST',
    body: {
      idProcesso: Number(idProcesso),
      tipoAtividade: { id: tipoAtividadeId },
      tipoDiaPrazo: 'U',
      observacao,
      destaque: false,
      reabrir: false,
      idOrgaoJulgador,
      dataPrazo: hojeIso,
      dataInicioPrazo: hojeIso,
    },
  });

  return res.data?.id;
}

export async function verificarMovimentoReativadoPosFimsob(
  idProcesso: number,
  opcoes: { atrasoReverificacaoMs?: number; dataReferencia?: Date } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<VerificacaoMovimentoReativado> {
  const agora = opcoes.dataReferencia ?? new Date();
  const atraso = opcoes.atrasoReverificacaoMs ?? 500;

  const checar = async (): Promise<boolean | null> => {
    const itens = await obterTimeline(
      idProcesso,
      { buscarDocumentos: false, buscarMovimentos: true },
      client,
    );
    const hojeLocal = formatarDataLocalIso(agora);
    const hojeUtc = agora.toISOString().slice(0, 10);

    for (let i = 0; i < itens.length; i++) {
      const it = itens[i];
      if (!it || typeof it !== 'object') continue;
      const txt = normalizarCompacto(it.titulo ?? it.descricao ?? it.texto ?? '');
      if (!txt.includes('reativado o processo')) continue;
      const dt = String(it.data ?? it.dataHora ?? it.dataInclusao ?? '').slice(0, 10);
      if (!dt) {
        if (i < 3) return true;
      } else if (dt === hojeLocal || dt === hojeUtc) {
        return true;
      }
    }
    return false;
  };

  try {
    let encontrado = await checar();
    if (encontrado === false) {
      if (atraso > 0) {
        await new Promise((resolve) => setTimeout(resolve, atraso));
      }
      encontrado = await checar();
    }
    if (encontrado === false) {
      const idGigsCriado = await criarAtividadeGigsPrazoHoje(
        idProcesso,
        GIGS_REATIVADO_FALTANTE_OBS,
        agora,
        client,
      );
      return { verificado: true, encontrado: false, gigsCriado: true, idGigsCriado };
    }
    return { verificado: encontrado !== null, encontrado: Boolean(encontrado), gigsCriado: false };
  } catch {
    return { verificado: false, encontrado: false, gigsCriado: false };
  }
}

export async function encerrarSobrestamento(
  idProcesso: number,
  opcoes: { atrasoReverificacaoMs?: number; dataReferencia?: Date } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<EncerrarSobrestamentoResultado> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  const tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa || Number(tarefa.idTarefa) !== 333) {
    return {
      ok: true,
      encerrado: false,
      movimentoReativadoEncontrado: false,
      gigsFallbackCriado: false,
      escoposRefresh: [],
      aviso: `Processo não está sobrestado (tarefa: ${tarefa?.nomeTarefa ?? '-'})`,
    };
  }

  await client
    .request(`${base}/tarefas/333/`, {
      method: 'PUT',
      body: { idProcesso: Number(idProcesso) },
    })
    .catch(() => undefined);

  await client.request(`${base}/sobrestamentos/tarefa/333/`, {
    method: 'POST',
    body: {},
  });

  const chk = await verificarMovimentoReativadoPosFimsob(idProcesso, opcoes, client);
  const escoposRefresh: Array<'tarefa' | 'timeline' | 'gigsAtividades'> = chk.gigsCriado
    ? ['tarefa', 'timeline', 'gigsAtividades']
    : ['tarefa', 'timeline'];

  return {
    ok: true,
    encerrado: true,
    movimentoReativadoEncontrado: chk.encontrado,
    gigsFallbackCriado: chk.gigsCriado,
    idGigsFallback: chk.idGigsCriado,
    escoposRefresh,
    aviso: chk.gigsCriado
      ? 'Sobrestamento encerrado → Análise (500) | Movimento "Reativado o processo" ausente — GIGS criado'
      : 'Sobrestamento encerrado → Análise (500)',
  };
}

export async function limparGigsPorUsuario(
  idProcesso: number,
  usuario?: string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { dataReferencia?: Date; prefixosExtras?: string[] } = {},
): Promise<LimparGigsPorUsuarioResultado> {
  const usuarioFiltro = (usuario ?? detectarRegionalAtual().usuarioPadrao ?? '').trim();
  const usuarioNorm = usuarioFiltro.toLowerCase();
  const extras = (opcoes.prefixosExtras ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const hojeIso = formatarDataLocalIso(opcoes.dataReferencia ?? new Date());

  const [respRes, atvsRes, comsRes, etsRes] = await Promise.all([
    client
      .request<unknown>(`/pje-comum-api/api/processos/usuariosresponsaveis/processo/${idProcesso}`)
      .catch(() => ({ data: null })),
    client
      .request<unknown>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`)
      .catch(() => ({ data: [] })),
    client
      .request<unknown>(`/pje-gigs-api/api/comentario/processo/${idProcesso}`)
      .catch(() => ({ data: [] })),
    client
      .request<unknown>(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`)
      .catch(() => ({ data: [] })),
  ]);

  let respLimpo = false;
  const respAtual = respRes.data;
  const respLista: Array<Record<string, unknown>> = Array.isArray(respAtual)
    ? respAtual.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    : respAtual &&
        typeof respAtual === 'object' &&
        ('id' in respAtual || 'idUsuario' in respAtual || 'usuario' in respAtual)
      ? [respAtual as Record<string, unknown>]
      : [];

  const limparRespProm = (async () => {
    if (respLista.length === 0) return;
    const idsResp = respLista.map((r) => r.id).filter(Boolean);
    const payloads: unknown[] = [
      respLista,
      ...(idsResp.length > 0 ? [idsResp] : []),
      { idProcesso: Number(idProcesso) },
      [Number(idProcesso)],
    ];
    for (const body of payloads) {
      try {
        await client.request('/pje-comum-api/api/processos/usuariosresponsaveis', {
          method: 'PATCH',
          body,
        });
        respLimpo = true;
        break;
      } catch {
        // Tenta próximo formato aceito pelo endpoint
      }
    }
  })();

  const casaUsuarioOuPrefixo = (textoLower: string): boolean => {
    if (textoLower.includes('xs')) return true;
    if (usuarioNorm && textoLower.includes(usuarioNorm)) return true;
    return extras.some((p) => textoLower.includes(p));
  };

  const atvs = extrairLista<AtividadeGigsItem>(atvsRes.data);
  const atvsAlvo = atvs.filter((a) => {
    if (!a || !a.id) return false;
    const desc = String(a.descricao ?? a.observacao ?? '').trim();
    if (!desc) return false;
    const dl = desc.toLowerCase();
    const isXs1 = dl.includes('xs1');
    const dp = String(a.dataPrazo ?? '').slice(0, 10);
    const isSemPrazo = !dp;
    const st = normalizarCompacto(a.statusAtividade ?? '');
    const isVencida = !isSemPrazo && (st.includes('vencid') || dp < hojeIso);
    const isVerde = !isSemPrazo && !isVencida;
    if (isVerde && !isXs1) return false;
    const hasMatch = casaUsuarioOuPrefixo(dl);
    const hasDomE = desc.includes('Dom.E');
    return isXs1 || (isVencida && hasMatch) || (isSemPrazo && (hasMatch || hasDomE));
  });

  const coms = extrairLista<ComentarioGigsItem>(comsRes.data);
  const comsAlvo = coms.filter((c) => {
    if (!c || !c.id) return false;
    const txt = String(c.descricao ?? c.observacao ?? '').trim().toLowerCase();
    return casaUsuarioOuPrefixo(txt) || txt.includes('[com');
  });

  const ets = extrairLista<EtiquetaItem>(etsRes.data);
  const etsAlvo = ets.filter((e) => {
    const nm = normalizarCompacto(nomeEtiquetaDe(e));
    return nm.includes('domicil') && nm.includes('eletr');
  });

  let removedAtiv = 0;
  let removedComent = 0;
  let removedChips = 0;

  await Promise.all([
    limparRespProm,
    ...atvsAlvo.map((a) =>
      client
        .request(`/pje-gigs-api/api/atividade/${a.id}`, { method: 'DELETE' })
        .then(() => {
          removedAtiv++;
        })
        .catch(() => undefined),
    ),
    ...comsAlvo.map((c) =>
      client
        .request(`/pje-gigs-api/api/comentario/${c.id}`, { method: 'DELETE' })
        .then(() => {
          removedComent++;
        })
        .catch(() => undefined),
    ),
    ...etsAlvo.map((e) => {
      const idEt = idEtiquetaDe(e);
      if (!idEt) return Promise.resolve();
      return client
        .request(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas/${idEt}`, {
          method: 'DELETE',
        })
        .then(() => {
          removedChips++;
        })
        .catch(() => undefined);
    }),
  ]);

  const partesAviso = [
    `GIGS: ${removedAtiv}`,
    `Coment: ${removedComent}`,
    `Chips DOM: ${removedChips}`,
  ];
  if (respLista.length > 0) {
    partesAviso.unshift(`Resp: ${respLimpo ? 'limpo' : 'falhou'}`);
  }

  return {
    ok: true,
    usuarioFiltro,
    respLimpo,
    removedAtiv,
    removedComent,
    removedChips,
    aviso: partesAviso.join(' · '),
  };
}

export async function limparGigsVencidos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { dataReferencia?: Date } = {},
): Promise<LimparGigsVencidosResultado> {
  const res = await client.request<unknown>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`);
  const atvs = extrairLista<AtividadeGigsItem>(res.data);
  const hojeIso = (opcoes.dataReferencia ?? new Date()).toISOString().slice(0, 10);

  const vencidas = atvs.filter((a) => {
    if (!a || !a.id) return false;
    const st = normalizarCompacto(a.statusAtividade ?? '');
    const dp = String(a.dataPrazo ?? '').slice(0, 10);
    return st.includes('vencid') || (Boolean(dp) && dp <= hojeIso);
  });

  let removidas = 0;
  for (const a of vencidas) {
    try {
      await client.request(`/pje-gigs-api/api/atividade/${a.id}`, { method: 'DELETE' });
      removidas++;
    } catch {
      // Continua para as demais atividades
    }
  }

  return {
    ok: true,
    removidas,
    aviso: `${removidas} atividade(s) vencida(s) excluída(s)`,
  };
}

export async function fecharPrazosAbertos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<FecharPrazosAbertosResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/expedientes`,
    { params: { pagina: 1, tamanhoPagina: 50, instancia: 1 } },
  );
  const lista = extrairLista<ExpedienteItem>(res.data);
  const abertos = lista.filter(
    (e) =>
      Boolean(e && e.id) &&
      !e.fechado &&
      !e.dataFechamento &&
      String(e.situacao ?? '').toUpperCase() !== 'FECHADO',
  );

  if (abertos.length === 0) {
    return {
      ok: true,
      fechados: 0,
      ids: [],
      aviso: 'Nenhum expediente em aberto.',
    };
  }

  const ids = abertos.map((e) => Number(e.id));
  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/expedientes/fechamentos`, {
    method: 'PATCH',
    body: ids,
  });

  return {
    ok: true,
    fechados: ids.length,
    ids,
    aviso: `${ids.length} expediente(s) fechado(s) via API`,
  };
}

export async function removerChipPorNome(
  idProcesso: number,
  nomesAlvo: string | string[],
  opcoes: { correspondencia?: 'exata' | 'contem' } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<RemoverChipPorNomeResultado> {
  const listaAlvos = (Array.isArray(nomesAlvo) ? nomesAlvo : [nomesAlvo])
    .map((n) => normalizarCompacto(n))
    .filter(Boolean);
  const modo = opcoes.correspondencia ?? 'exata';

  const res = await client.request<unknown>(
    `/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`,
  );
  const lista = extrairLista<EtiquetaItem>(res.data);

  const removidas: string[] = [];
  const falhas: string[] = [];

  for (const e of lista) {
    const nm = nomeEtiquetaDe(e);
    const nmNorm = normalizarCompacto(nm);
    const idEt = idEtiquetaDe(e);
    if (!idEt || !nmNorm) continue;

    const corresponde =
      modo === 'contem'
        ? listaAlvos.some((a) => nmNorm.includes(a))
        : listaAlvos.includes(nmNorm);

    if (!corresponde) continue;

    try {
      await client.request(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas/${idEt}`, {
        method: 'DELETE',
      });
      removidas.push(nm);
    } catch {
      falhas.push(nm);
    }
  }

  return {
    ok: true,
    removidas,
    falhas,
    total: lista.length,
    aviso:
      removidas.length > 0
        ? `${removidas.length} chip(s) removido(s): ${removidas.join(', ')}`
        : `Nenhum chip correspondente (${lista.length} etiqueta(s) no processo)`,
  };
}
