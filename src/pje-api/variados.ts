import { detectarRegionalAtual } from '@/core/config/regionais';
import { abrirAbaSegura, copiarParaClipboard } from '@/core/gm/sandbox';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { resolverIdOrgaoJulgador } from '@/pje-api/gigs';
import {
  nomeTransicaoDe,
  obterTarefaMaisRecente,
  transitarParaDestino,
} from '@/pje-api/movimentos';
import {
  extrairLista,
  montarUrlConferencia,
  normalizarCompacto,
  obterAudiencias,
  obterDadosProcesso,
  obterPartes,
  obterTimeline,
  type ParteProcesso,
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
  descricao?: string;
  etiqueta?: { id?: number; nome?: string; descricao?: string };
  etiquetaInstancia?: {
    id?: number;
    nome?: string;
    descricao?: string;
    etiqueta?: { id?: number; nome?: string; descricao?: string };
  };
}

interface ExpedienteItem {
  id?: number;
  fechado?: boolean;
  dataFechamento?: string | null;
  situacao?: string;
}

interface AudienciaApiResumo {
  id?: number;
  idAudiencia?: number;
  status?: string;
  situacao?: string;
  descricaoStatus?: string;
  statusAudiencia?: string | { descricao?: string; codigo?: string };
}

export interface RemessaSegundoGrauResultado {
  ok: true;
  audienciasCanceladas: number;
  idsAudiencias: number[];
  expedientesFechados: number;
  idsExpedientes: number[];
  idTarefaRemessa: number;
  movimentado: boolean;
  urlConferencia: string;
  aviso: string;
}

function formatarDataLocalIso(data: Date): string {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function nomeEtiquetaDe(e: EtiquetaItem): string {
  return String(
    e.nome ??
      e.nomeEtiqueta ??
      e.descricao ??
      e.etiquetaInstancia?.nome ??
      e.etiquetaInstancia?.descricao ??
      e.etiquetaInstancia?.etiqueta?.nome ??
      e.etiqueta?.nome ??
      '',
  );
}

function idEtiquetaDe(e: EtiquetaItem): number | null {
  const bruto = e.id ?? e.idEtiqueta ?? e.etiquetaInstancia?.id ?? e.etiqueta?.id;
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
  polo: 'ATIVO' | 'PASSIVO' | 'TODOS' = 'ATIVO',
  client: PjeApiClient = pjeClientPadrao,
): Promise<number> {
  const ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return 0;

  const partes = await obterPartes(idProcesso, client);
  const poloKey = polo.toUpperCase();
  const lista =
    poloKey === 'TODOS'
      ? [...(partes.ATIVO ?? []), ...(partes.PASSIVO ?? []), ...(partes.OUTROS ?? [])]
      : (partes[poloKey] ?? []);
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

export interface ResumoParteSalva {
  nome: string;
  documento: string;
  tipo: string;
  email: string;
  representantes: Array<{
    nome: string;
    oab: string;
    cpf: string;
    email: string;
  }>;
}

export interface DadosPartesProcessoResumo {
  idProcesso: number;
  numero: string;
  classe: string;
  valorDaCausa?: number;
  juizoDigital: boolean;
  ATIVO: ResumoParteSalva[];
  PASSIVO: ResumoParteSalva[];
  TERCEIROS: ResumoParteSalva[];
  capturadoEm: string;
}

export interface GuardarDadosPartesResultado {
  ok: true;
  acao: 'Guardar Partes';
  aviso: string;
  dados: DadosPartesProcessoResumo;
  textoResumo: string;
}

export interface AbrirPjeCalcResultado {
  ok: true;
  acao: 'Abrir PJe-Calc' | 'Atualização Rápida';
  numero: string;
  url: string;
  aviso: string;
}

export interface AtualizacaoRapidaResultado {
  ok: true;
  acao: 'Atualização Rápida';
  via: 'dom' | 'pjecalc';
  url?: string;
  aviso: string;
}

export interface AbrirBndtResultado {
  ok: true;
  acao: 'Abrir BNDT';
  url: string;
}

export interface AbrirPautaResultado {
  ok: true;
  acao: 'Abrir Pauta';
  numero: string;
  rito: string;
  fase: string;
  url: string;
  aviso: string;
}

export interface ArgosPoupaResultado {
  ok: true;
  acao: 'Argos Poupa';
  docsConsultados: number;
  total: number;
  convenios: string[];
  aviso: string;
}

export async function aplicarSigiloLote(
  idProcesso: number,
  idsDocumentos?: number[],
  opcoes: { poloVisibilidade?: 'ATIVO' | 'PASSIVO' } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[]; idDoc?: number; visibilidadesAplicadas: number; aviso?: string }> {
  let ids: number[];
  let poloVisib = opcoes.poloVisibilidade;

  if (idsDocumentos === undefined) {
    const tl = await obterTimeline(
      idProcesso,
      { buscarDocumentos: true, buscarMovimentos: false },
      client,
    );
    const doc = tl[0];
    const idDoc = Number(doc?.id ?? doc?.idDocumento);
    if (!Number.isFinite(idDoc) || idDoc <= 0) {
      throw new Error('Nenhum documento na timeline');
    }
    ids = [idDoc];
    poloVisib = poloVisib ?? 'ATIVO';
  } else {
    ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      return { ok: true, ids: [], visibilidadesAplicadas: 0 };
    }
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'POST',
    body: ids,
  });

  let visibilidadesAplicadas = 0;
  if (poloVisib) {
    visibilidadesAplicadas = await atribuirVisibilidadePolo(idProcesso, ids, poloVisib, client);
  }

  return {
    ok: true,
    ids,
    idDoc: ids[0],
    visibilidadesAplicadas,
    ...(ids.length === 1 ? { aviso: `Sigilo aplicado no doc ${ids[0]}` } : {}),
  };
}

export async function removerSigiloLote(
  idProcesso: number,
  idsDocumentos?: number[],
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[]; idDoc?: number; aviso?: string }> {
  let ids: number[];

  if (idsDocumentos === undefined) {
    const tl = await obterTimeline(
      idProcesso,
      { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
      client,
    );
    const docSig =
      tl.find((d) => Boolean(d && (d.id || d.idDocumento) && (d.sigiloso || d.documentoSigiloso))) ??
      tl[0];
    const idDoc = Number(docSig?.id ?? docSig?.idDocumento);
    if (!Number.isFinite(idDoc) || idDoc <= 0) {
      return { ok: true, ids: [], aviso: 'Nenhum documento na timeline.' };
    }
    ids = [idDoc];
  } else {
    ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      return { ok: true, ids: [] };
    }
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'PATCH',
    body: ids,
  });

  return {
    ok: true,
    ids,
    idDoc: ids[0],
    ...(ids.length === 1 ? { aviso: `Sigilo removido do doc ${ids[0]}` } : {}),
  };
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

  // 1) Via direta oficial do PJe: POST /tarefas/{idTarefa}/conclusao/cancelar
  if (Number(tarefa.idTarefa) !== 500) {
    const idTInicial = Number(tarefa.idTarefa);
    const nomeOrigem = tarefa.nomeTarefa;
    try {
      const rCancel = await client.request<Record<string, unknown>>(
        `${base}/tarefas/${idTInicial}/conclusao/cancelar`,
        { method: 'POST' },
      );
      const nova = (rCancel.data && typeof rCancel.data === 'object' ? rCancel.data : null) as
        | Record<string, unknown>
        | null;
      const idDest = Number(nova?.idTarefa ?? 500) || 500;
      const nomeDest = String(nova?.nomeTarefa ?? 'Análise');

      await client
        .request(`${base}/tarefas/${idDest}/`, {
          method: 'PUT',
          body: { idProcesso: Number(idProcesso) },
        })
        .catch(() => undefined);

      etapas.push({ de: nomeOrigem, para: nomeDest });
      return {
        ok: true,
        etapas,
        tarefaAtual: nomeDest,
      };
    } catch {
      // Fallback para o fluxo genérico de transições abaixo
    }
  }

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

function statusAudienciaNormalizado(a: AudienciaApiResumo): string {
  const bruto =
    typeof a.statusAudiencia === 'object' && a.statusAudiencia
      ? (a.statusAudiencia.descricao ?? a.statusAudiencia.codigo ?? '')
      : (a.status ?? a.situacao ?? a.descricaoStatus ?? a.statusAudiencia ?? '');
  return normalizarCompacto(String(bruto));
}

function extrairIdsAudienciasMarcadas(lista: ReadonlyArray<AudienciaApiResumo>): number[] {
  const ids: number[] = [];
  for (const a of lista) {
    if (!a || typeof a !== 'object') continue;
    const id = Number(a.id ?? a.idAudiencia ?? 0);
    if (!Number.isFinite(id) || id <= 0) continue;
    const st = statusAudienciaNormalizado(a);
    if (
      st.includes('cancelad') ||
      st.includes('realizad') ||
      st.includes('convertid') ||
      st.includes('redistribu') ||
      st.includes('prejudicad')
    ) {
      continue;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Ferramenta "Remessa 2º Grau" (100% API-first):
 * 1) Exclui/cancela qualquer audiência marcada via API;
 * 2) Fecha qualquer expediente em aberto via API (`PATCH .../expedientes/fechamentos`);
 * 3) Movimenta o processo para "Remeter ao 2o Grau" via API e retorna a URL da tarefa
 *    (`/pjekz/processo/{id}/tarefa/{idTarefa}/remessa`) para abertura automática.
 */
export async function prepararRemessaSegundoGrau(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<RemessaSegundoGrauResultado> {
  // 1) Excluir / cancelar qualquer audiência marcada via API
  let audienciasBrutas: AudienciaApiResumo[] = [];
  try {
    audienciasBrutas = await obterAudiencias<AudienciaApiResumo>(idProcesso, client);
  } catch {
    audienciasBrutas = [];
  }
  if (audienciasBrutas.length === 0) {
    try {
      const resFallback = await client.request<unknown>(
        `/pje-comum-api/api/pautasaudiencias/audiencias?idProcesso=${idProcesso}`,
      );
      audienciasBrutas = extrairLista<AudienciaApiResumo>(resFallback.data);
    } catch {
      audienciasBrutas = [];
    }
  }
  const idsAudiencias = extrairIdsAudienciasMarcadas(audienciasBrutas);
  if (idsAudiencias.length > 0) {
    await client.request('/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento', {
      method: 'PATCH',
      body: idsAudiencias,
    });
  }

  // 2) Fechar qualquer expediente em aberto via API
  const resExp = await fecharPrazosAbertos(idProcesso, client);

  // 3) Movimentar para "Remeter ao 2o Grau" via API e abrir a tarefa
  const tarefaAtual = await obterTarefaMaisRecente(idProcesso, client);
  const nomeAtualNorm = normalizarCompacto(String(tarefaAtual?.nomeTarefa ?? ''));
  const jaEstaEmRemessa =
    nomeAtualNorm.includes('remeter ao 2') ||
    nomeAtualNorm.includes('remessa ao 2') ||
    Number(tarefaAtual?.idTarefa ?? 0) === 199;

  let movimentado = false;
  let idTarefaRemessa = jaEstaEmRemessa ? Number(tarefaAtual?.idTarefa ?? 0) : 0;
  let caminhoRecurso = jaEstaEmRemessa
    ? String(
        (tarefaAtual as { caminhoRecursoTarefa?: string } | null)?.caminhoRecursoTarefa ?? '',
      ).trim()
    : '';

  if (!jaEstaEmRemessa) {
    const resTrans = await transitarParaDestino(idProcesso, 'Remeter ao 2o Grau', client);
    movimentado = true;
    const tf = resTrans.tarefaFinal as
      | ({ idTarefa?: number; caminhoRecursoTarefa?: string } & Record<string, unknown>)
      | null
      | undefined;
    if (tf?.idTarefa) idTarefaRemessa = Number(tf.idTarefa);
    if (tf?.caminhoRecursoTarefa) caminhoRecurso = String(tf.caminhoRecursoTarefa).trim();
    if (!idTarefaRemessa || idTarefaRemessa === Number(tarefaAtual?.idTarefa ?? 0)) {
      const tarefaPos = await obterTarefaMaisRecente(idProcesso, client).catch(() => null);
      if (tarefaPos?.idTarefa && Number(tarefaPos.idTarefa) !== Number(tarefaAtual?.idTarefa ?? 0)) {
        idTarefaRemessa = Number(tarefaPos.idTarefa);
      }
      const camPos = String(
        (tarefaPos as { caminhoRecursoTarefa?: string } | null)?.caminhoRecursoTarefa ?? '',
      ).trim();
      if (camPos) caminhoRecurso = camPos;
    }
  }

  if (!Number.isFinite(idTarefaRemessa) || idTarefaRemessa <= 0) {
    idTarefaRemessa = 199;
  }

  const caminhoTarefa =
    caminhoRecurso && caminhoRecurso.includes('/tarefa/')
      ? caminhoRecurso
      : `/pjekz/processo/${idProcesso}/tarefa/${idTarefaRemessa}/remessa`;
  const urlConferencia = montarUrlConferencia(caminhoTarefa, origin);

  const resumoPartes: string[] = [];
  if (idsAudiencias.length > 0) {
    resumoPartes.push(`${idsAudiencias.length} audiência(s) cancelada(s)`);
  }
  if (resExp.fechados > 0) {
    resumoPartes.push(`${resExp.fechados} expediente(s) fechado(s)`);
  }
  resumoPartes.push(
    movimentado ? 'movimentado para Remeter ao 2º Grau' : 'já em Remeter ao 2º Grau',
  );

  return {
    ok: true,
    audienciasCanceladas: idsAudiencias.length,
    idsAudiencias,
    expedientesFechados: resExp.fechados,
    idsExpedientes: resExp.ids,
    idTarefaRemessa,
    movimentado,
    urlConferencia,
    aviso: `Remessa 2º Grau: ${resumoPartes.join(' · ')}.`,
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

function formatarPoloResumo(lista?: ParteProcesso[]): ResumoParteSalva[] {
  if (!Array.isArray(lista)) return [];
  return lista.map((p) => ({
    nome: String(p.nome ?? ''),
    documento: String(p.documento ?? p.cpf ?? p.cnpj ?? ''),
    tipo: String(p.tipo ?? ''),
    email: String(p.email ?? ''),
    representantes: (p.representantes ?? []).map((r) => ({
      nome: String(r.nome ?? ''),
      oab: String(r.numeroOab ?? ''),
      cpf: String(r.cpf ?? r.documento ?? ''),
      email: String(r.email ?? ''),
    })),
  }));
}

async function tentarCopiarTexto(texto: string): Promise<void> {
  if (!texto) return;
  await copiarParaClipboard(texto).catch(() => false);
}

function resolverOriginAtual(origin?: string): string | undefined {
  if (origin) return origin;
  if (typeof globalThis.location?.origin === 'string' && globalThis.location.origin.startsWith('http')) {
    return globalThis.location.origin;
  }
  return undefined;
}

/**
 * Busca dados do processo + partes, salva resumo no `localStorage` e copia texto formatado ao clipboard.
 */
export async function guardarDadosPartes(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<GuardarDadosPartesResultado> {
  const [proc, partes] = await Promise.all([
    obterDadosProcesso(idProcesso, client),
    obterPartes(idProcesso, client),
  ]);

  const resumo: DadosPartesProcessoResumo = {
    idProcesso: Number(idProcesso),
    numero: String(proc.numero ?? ''),
    classe: String(proc.classeJudicial ?? ''),
    valorDaCausa: proc.valorDaCausa,
    juizoDigital: Boolean(proc.juizoDigital),
    ATIVO: formatarPoloResumo(partes.ATIVO),
    PASSIVO: formatarPoloResumo(partes.PASSIVO),
    TERCEIROS: formatarPoloResumo(partes.TERCEIROS),
    capturadoEm: new Date().toISOString(),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      const json = JSON.stringify(resumo);
      localStorage.setItem('pjeactions_dados_partes', json);
      localStorage.setItem('pjeplus_dados_processo', json);
    } catch {
      // Storage indisponível
    }
  }

  const linhas = [
    `Processo: ${resumo.numero} (ID ${idProcesso})`,
    `Classe: ${resumo.classe} | 100% Digital: ${resumo.juizoDigital ? 'Sim' : 'Não'}`,
    '',
    'POLO ATIVO:',
    ...resumo.ATIVO.map(
      (p) =>
        `- ${p.nome} (${p.documento || 'sem doc'})` +
        (p.representantes.length > 0
          ? ` | Adv: ${p.representantes.map((r) => `${r.nome} ${r.oab}`.trim()).join(', ')}`
          : ''),
    ),
    '',
    'POLO PASSIVO:',
    ...resumo.PASSIVO.map(
      (p) =>
        `- ${p.nome} (${p.documento || 'sem doc'})` +
        (p.representantes.length > 0
          ? ` | Adv: ${p.representantes.map((r) => `${r.nome} ${r.oab}`.trim()).join(', ')}`
          : ''),
    ),
  ];
  const textoResumo = linhas.join('\n');
  await tentarCopiarTexto(textoResumo);

  return {
    ok: true,
    acao: 'Guardar Partes',
    aviso: `${resumo.ATIVO.length} ativo(s), ${resumo.PASSIVO.length} passivo(s) — salvo e copiado`,
    dados: resumo,
    textoResumo,
  };
}

/**
 * Copia o CNJ do processo para o clipboard e abre o PJe-Calc em nova aba.
 */
export async function abrirPjeCalcProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirPjeCalcResultado> {
  const proc = await obterDadosProcesso(idProcesso, client);
  const numero = String(proc.numero ?? '');
  if (numero) {
    await tentarCopiarTexto(numero);
  }
  const url = montarUrlConferencia('/pjecalc/pages/principal.jsf', resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir PJe-Calc',
    numero,
    url,
    aviso: numero ? `CNJ ${numero} copiado` : 'Aba aberta',
  };
}

/**
 * Dispara o botão `#botao-atualizacao-rapida` se presente no DOM; caso contrário, abre o PJe-Calc com o CNJ copiado.
 */
export async function acionarAtualizacaoRapidaDom(
  idProcesso?: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AtualizacaoRapidaResultado> {
  if (typeof document !== 'undefined') {
    const btnAr = document.getElementById('botao-atualizacao-rapida');
    if (btnAr) {
      btnAr.click();
      return {
        ok: true,
        acao: 'Atualização Rápida',
        via: 'dom',
        aviso: 'Disparada via módulo Atualização Rápida',
      };
    }
  }

  if (idProcesso) {
    const resCalc = await abrirPjeCalcProcesso(idProcesso, client, origin);
    return {
      ok: true,
      acao: 'Atualização Rápida',
      via: 'pjecalc',
      url: resCalc.url,
      aviso: 'PJe-Calc aberto (CNJ copiado)',
    };
  }

  const url = montarUrlConferencia('/pjecalc/pages/principal.jsf', resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Atualização Rápida',
    via: 'pjecalc',
    url,
    aviso: 'PJe-Calc aberto',
  };
}

/**
 * Abre a página de BNDT do processo em nova aba.
 */
export async function abrirBndtProcesso(
  idProcesso: number,
  _client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirBndtResultado> {
  const url = montarUrlConferencia(
    `/pjekz/processo/${idProcesso}/bndt`,
    resolverOriginAtual(origin),
  );
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir BNDT',
    url,
  };
}

/**
 * Abre a Pauta de Audiências em nova aba já com o número do processo, rito e fase na URL
 * (mesmo comportamento de `a_maisPje_menuKaizen_itemmenu_abrir_pauta` da extensão +PJe).
 */
export async function abrirPautaProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirPautaResultado> {
  let numero = '';
  let rito = '';
  let fase = '';
  let sufixo = '/pjekz/pauta-audiencias';

  if (idProcesso && idProcesso > 0) {
    const proc = await obterDadosProcesso(idProcesso, client);
    numero = String(proc.numero ?? '').trim();
    const cj = proc.classeJudicial as unknown;
    if (cj && typeof cj === 'object') {
      rito = String((cj as { sigla?: unknown }).sigla ?? '').trim();
    } else if (typeof cj === 'string') {
      rito = cj.trim();
    }
    fase = String(proc.labelFaseProcessual ?? proc.faseProcessual ?? proc.fase ?? '').trim();

    if (numero) {
      sufixo =
        `/pjekz/pauta-audiencias?maisPje=true` +
        `&numero=${encodeURIComponent(numero)}` +
        `&rito=${encodeURIComponent(rito)}` +
        `&fase=${encodeURIComponent(fase)}`;
    }
  }

  const url = montarUrlConferencia(sufixo, resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir Pauta',
    numero,
    rito,
    fase,
    url,
    aviso: numero ? `Pauta aberta para ${numero}` : 'Pauta de audiências aberta',
  };
}

interface ArgosPoupaApiResposta {
  totalRegistros?: number;
  resultado?: Array<{
    tipoTarefa?: string;
    tipotarefa?: string;
    nomeTarefa?: string;
  }>;
}

/**
 * Consulta tarefas reaproveitáveis do Argos (convênios 2=RENAJUD, 3=INFOJUD, 4=ARISP)
 * para todos os CPF/CNPJ do polo passivo do processo.
 */
export async function consultarArgosPoupaRapido(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ArgosPoupaResultado> {
  const partes = await obterPartes(idProcesso, client);
  const passivo = Array.isArray(partes.PASSIVO) ? partes.PASSIVO : [];
  const docs = Array.from(
    new Set(
      passivo
        .map((p) => String(p.documento ?? p.cpf ?? p.cnpj ?? '').replace(/\D/g, ''))
        .filter(Boolean),
    ),
  );

  if (docs.length === 0) {
    return {
      ok: true,
      acao: 'Argos Poupa',
      docsConsultados: 0,
      total: 0,
      convenios: [],
      aviso: 'Polo passivo sem CPF/CNPJ para consulta Argos.',
    };
  }

  const res = await client.request<ArgosPoupaApiResposta>(
    '/pje-argos-api/api/consulta-tarefas-reaproveitaveis',
    {
      params: {
        pesquisarProcessos: 'true',
        pesquisasRealizadasNaLocalizacaoUsuarioLogado: 'false',
        pesquisaRapidaMultiplaTarefas: docs,
        convenio: ['2', '3', '4'],
        pagina: 1,
        tamanhoPagina: 50,
      },
    },
  );

  const data = res.data ?? {};
  const total = Number(data.totalRegistros ?? 0);
  const itens = Array.isArray(data.resultado) ? data.resultado : [];
  const convenios = Array.from(
    new Set(
      itens
        .map((x) => String(x.tipoTarefa ?? x.tipotarefa ?? x.nomeTarefa ?? '').trim())
        .filter(Boolean),
    ),
  );

  return {
    ok: true,
    acao: 'Argos Poupa',
    docsConsultados: docs.length,
    total,
    convenios,
    aviso:
      total > 0
        ? `${total} tarefa(s) reaproveitável(is) (${convenios.slice(0, 4).join(', ')})`
        : 'Nenhuma tarefa reaproveitável (RENAJUD/INFOJUD/ARISP).',
  };
}
