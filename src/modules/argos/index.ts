import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  obterXsrfToken,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { extrairLista, obterDadosProcesso, obterPartes, obterTimeline } from '@/pje-api/processo';
import { atribuirVisibilidadePolo } from '@/pje-api/variados';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  abrirDialogoPartesArgos,
  abrirModalRevisaoArgos,
  criarOverlayProgressoPoupa,
  valorParaNumeroArgos,
} from './argos-modals';
import {
  ARGOS_FLAG_CPF_KEY,
  ARGOS_SESSION_KEY,
  type PayloadAbaArgos,
} from './argos-tab-worker';
import {
  type ArquivoTarefaArgos,
  type BaixarAnexoResultado,
  type PoupaPdfApiBridge,
  gerarPdfsPorEmpresaPoupa,
} from './poupa-pdf';

export * from './poupa-pdf';
export * from './argos-modals';
export * from './argos-tab-worker';

export interface ConvenioArgos {
  id: number;
  sigla: string;
  nome: string;
  descricao?: string;
}

export const CONVENIOS_ARGOS_FALLBACK: ReadonlyArray<ConvenioArgos> = [
  { id: 1, sigla: 'SISBAJUD', nome: 'SISBAJUD' },
  { id: 2, sigla: 'RENAJUD', nome: 'RENAJUD' },
  { id: 3, sigla: 'INFOJUD', nome: 'INFOJUD' },
  { id: 4, sigla: 'ARISP', nome: 'ARISP' },
  { id: 5, sigla: 'SNIPER', nome: 'SNIPER' },
  { id: 6, sigla: 'CNIB', nome: 'CNIB' },
  { id: 7, sigla: 'SERASAJUD', nome: 'SERASAJUD' },
  { id: 8, sigla: 'CENSEC', nome: 'CENSEC' },
  { id: 9, sigla: 'CCS', nome: 'CCS' },
];

export const CONVENIOS_REAPROVEITAVEIS_IDS_PADRAO: readonly number[] = [2, 3, 4]; // RENAJUD, INFOJUD, ARISP
export const DEFAULT_MESES_JANELA_ARGOS = 12;
export const DEFAULT_TAMANHO_PAGINA_ARGOS = 500;
export const MAX_PAGINAS_ARGOS_PADRAO = 10;
export const MAX_ANOS_INFOJUD_PADRAO = 3;

const TIPOS_CONSTRICAO_ARGOS = new Set([
  'SISBAJUD_BLOQUEIO',
  'CNIB_INDISPONIBILIDADE',
  'SERASAJUD_INCLUSAO',
]);

const MAPA_TIPO_PARA_CONVENIO: Record<string, string> = {
  RENAJUD_CONSULTA: 'RENAJUD',
  ARISP_CONSULTA: 'ARISP',
  INFOJUD_CONSULTA_DIRPF: 'DIRPF',
  INFOJUD_CONSULTA_DECRED: 'DECRED',
  INFOJUD_CONSULTA_DOI: 'DOI',
  INFOJUD_CONSULTA_DIMOB: 'DIMOB',
};

export interface TarefaReaproveitavelArgos {
  idTarefa: number | null;
  idResultado: number | null;
  idConvenio: number | null;
  documentoExecutado: string;
  nomeExecutado: string;
  executadoPessoaFisica: boolean;
  numeroProcessoOrigem: string;
  nomeOrgaoJulgador: string;
  tipoTarefa: string;
  nomeTarefa: string;
  rotuloTarefa: string;
  anoDocumentoInfojud: number | null;
  dataFinalizacao: string;
  resultadoPositivo: boolean;
  possuiAnexo: boolean;
  reaproveitamento: boolean;
  sempreReaproveitavel: boolean;
  diasReaproveitamento: number | null;
  ocultaAnoNaExibicao: boolean;
  statusTarefa: string;
}

export interface AvaliacaoArt131 {
  elegivel: boolean;
  regra: string;
  motivo: string;
  prazoMeses: number | null;
  diasDecorridos: number | null;
}

export interface TarefaAvaliadaArt131 extends TarefaReaproveitavelArgos {
  art131: AvaliacaoArt131;
}

export interface ConsultarReaproveitamentosOpcoes {
  endpoint?: string;
  tamanhoPagina?: number;
  apenasLocalizacaoUsuario?: boolean;
  mesesLimite?: number | null;
  conveniosIds?: readonly number[];
  maxPaginas?: number;
  maxAnosInfojud?: number;
  dataReferencia?: Date;
}

export interface ResultadoReaproveitamentosArgos {
  documentos: string[];
  totalRegistros: number;
  qtdPaginas: number;
  paginasLidas: number;
  todos: TarefaReaproveitavelArgos[];
  elegiveisArt131: TarefaAvaliadaArt131[];
  expiradasOuExcluidas: TarefaAvaliadaArt131[];
  conveniosCobertos: string[];
}

export interface ParteAlvoArgos {
  nome: string;
  documento: string;
}

export interface CriarOrdemArgosInput {
  numeroProcesso: string;
  idProcesso?: number;
  valorExecucao?: number | null;
  poloAtivo?: ParteAlvoArgos | null;
  executados: ParteAlvoArgos[];
  convenios: Array<{ id?: number | null; nome: string }>;
  sigilo?: boolean;
  limparGigs?: boolean;
}

export interface CriarOrdemArgosOpcoes {
  endpoint?: string;
  method?: 'POST' | 'PUT';
  buildPayload?: (req: CriarOrdemArgosInput) => Record<string, unknown>;
}

export interface ResultadoCriarOrdemArgos {
  ok: true;
  endpoint: string;
  payload: Record<string, unknown>;
  data: unknown;
}

export interface ResultadoLimparGigsArgos {
  ok: true;
  idProcesso: number;
  encontradas: number;
  removidas: number;
  idsRemovidos: number[];
  falhas: Array<{ id: number; erro: string }>;
}

export interface ResultadoFinalizarDetalheArgos {
  ok: true;
  idProcesso: number;
  idDocumento: number | null;
  visibilidadesAplicadas: number;
  gigsRemovidas: number;
}

export interface ArgosHandlers {
  onPoupaConvenios?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onNovaOrdem?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

interface AtividadeGigsArgosItem {
  id?: number;
  descricao?: string;
  observacao?: string;
}

function apenasDigitos(valor: unknown): string {
  return String(valor ?? '').replace(/\D/g, '');
}

function subtrairMeses(dataRef: Date, meses: number): Date {
  const d = new Date(dataRef.getTime());
  const diaOriginal = d.getDate();
  d.setMonth(d.getMonth() - meses);
  if (d.getDate() < diaOriginal) {
    d.setDate(0);
  }
  return d;
}

function normalizarTarefaArgos(raw: Record<string, unknown>): TarefaReaproveitavelArgos {
  const anoRaw = raw.anoDocumentoInfojud ?? raw.anodocumentoinfojud ?? null;
  const anoNum = anoRaw !== null && anoRaw !== undefined && Number.isFinite(Number(anoRaw)) ? Number(anoRaw) : null;
  const ocultaAno = Boolean(raw.ocultaAnoNaExibicao ?? raw.ocultaanonaexibicao);
  const nomeBase = String(raw.nomeTarefa ?? raw.nometarefa ?? raw.tipoTarefa ?? raw.tipotarefa ?? '');
  const rotuloTarefa = anoNum && !ocultaAno ? `${nomeBase} (${anoNum})` : nomeBase;
  const idTarefaRaw = raw.idTarefa ?? raw.idtarefa;
  const idResRaw = raw.idResultado ?? raw.idresultado;
  const idConvRaw = raw.idConvenio ?? raw.idconvenio;
  const diasRaw = raw.quantidadediasreaproveitamentotarefa ?? raw.diasReaproveitamento;

  return {
    idTarefa: idTarefaRaw !== undefined && idTarefaRaw !== null ? Number(idTarefaRaw) : null,
    idResultado: idResRaw !== undefined && idResRaw !== null ? Number(idResRaw) : null,
    idConvenio: idConvRaw !== undefined && idConvRaw !== null ? Number(idConvRaw) : null,
    documentoExecutado: apenasDigitos(raw.documentoExecutado ?? raw.documentoexecutado),
    nomeExecutado: String(raw.nomeExecutado ?? raw.nomeexecutado ?? '').trim(),
    executadoPessoaFisica: Boolean(raw.executadoPessoaFisica ?? raw.executadopessoafisica),
    numeroProcessoOrigem: String(raw.numeroProcesso ?? raw.numeroprocesso ?? ''),
    nomeOrgaoJulgador: String(raw.nomeOrgaoJulgador ?? raw.nomeorgaojulgador ?? ''),
    tipoTarefa: String(raw.tipoTarefa ?? raw.tipotarefa ?? ''),
    nomeTarefa: nomeBase,
    rotuloTarefa,
    anoDocumentoInfojud: anoNum,
    dataFinalizacao: String(raw.dataFinalizacao ?? raw.datafinalizacao ?? ''),
    resultadoPositivo: Boolean(raw.resultadoPositivo ?? raw.resultadopositivo),
    possuiAnexo: Boolean(raw.possuiAnexo ?? raw.possuianexo),
    reaproveitamento: Boolean(raw.reaproveitamento),
    sempreReaproveitavel: Boolean(raw.sempreReaproveitavel ?? raw.semprereaproveitavel),
    diasReaproveitamento:
      diasRaw !== undefined && diasRaw !== null && Number.isFinite(Number(diasRaw)) ? Number(diasRaw) : null,
    ocultaAnoNaExibicao: ocultaAno,
    statusTarefa: String(raw.statusTarefa ?? raw.statustarefa ?? ''),
  };
}

/**
 * Avalia elegibilidade de reaproveitamento segundo Art. 131 CNC (Ofício Circular CR 124/2026):
 * - Constrições (SISBAJUD/CNIB/SERASAJUD): nunca reaproveitáveis.
 * - INFOJUD: válida a qualquer tempo (mantidos os 3 anos mais recentes).
 * - RENAJUD: 6 meses.
 * - ARISP / Demais: 12 meses.
 */
export function avaliarElegibilidadeArt131Argos(
  tarefa: TarefaReaproveitavelArgos,
  dataReferencia: Date = new Date(),
): AvaliacaoArt131 {
  const tipo = String(tarefa.tipoTarefa || '').toUpperCase();

  if (TIPOS_CONSTRICAO_ARGOS.has(tipo)) {
    return {
      elegivel: false,
      regra: 'Constrição (§ 4º)',
      motivo: 'Ato de constrição não reaproveitável',
      prazoMeses: 0,
      diasDecorridos: null,
    };
  }

  const dtFin = tarefa.dataFinalizacao ? new Date(tarefa.dataFinalizacao) : null;
  const dtValida = Boolean(dtFin && !Number.isNaN(dtFin.getTime()));
  const diasDecorridos =
    dtValida && dtFin
      ? Math.floor((dataReferencia.getTime() - dtFin.getTime()) / (24 * 60 * 60 * 1000))
      : null;

  if (tipo.startsWith('INFOJUD_') || tarefa.idConvenio === 3 || tarefa.sempreReaproveitavel) {
    return {
      elegivel: true,
      regra: 'INFOJUD (3 anos)',
      motivo: 'Válida a qualquer tempo (art. 131, c)',
      prazoMeses: null,
      diasDecorridos,
    };
  }

  let prazoMeses = 12;
  let rotuloRegra = 'Demais (12 meses)';
  if (tipo.startsWith('ARISP_') || tarefa.idConvenio === 4) {
    prazoMeses = 12;
    rotuloRegra = 'ARISP (12 meses)';
  } else if (tipo.startsWith('RENAJUD_') || tarefa.idConvenio === 2) {
    prazoMeses = 6;
    rotuloRegra = 'RENAJUD (6 meses)';
  }

  if (!dtValida || !dtFin) {
    return {
      elegivel: false,
      regra: rotuloRegra,
      motivo: 'Sem data de finalização',
      prazoMeses,
      diasDecorridos: null,
    };
  }

  const limite = subtrairMeses(dataReferencia, prazoMeses);
  const dentroDoPrazo = dtFin.getTime() >= limite.getTime();
  return {
    elegivel: dentroDoPrazo,
    regra: rotuloRegra,
    motivo: dentroDoPrazo
      ? `Válida — realizada há ${diasDecorridos}d`
      : `Expirada — realizada há ${diasDecorridos}d (limite ${prazoMeses}m)`,
    prazoMeses,
    diasDecorridos,
  };
}

/**
 * Calcula quais convênios já estão cobertos por pesquisas reaproveitáveis válidas
 * para TODAS as partes alvo informadas.
 */
export function calcularConveniosCobertosArgos(
  docsAlvo: ReadonlyArray<string>,
  elegiveis: ReadonlyArray<TarefaReaproveitavelArgos>,
): string[] {
  const docs = Array.from(new Set(docsAlvo.map(apenasDigitos).filter(Boolean)));
  if (docs.length === 0 || elegiveis.length === 0) return [];

  const cobertosPorDoc = new Map<string, Set<string>>();
  for (const d of docs) {
    cobertosPorDoc.set(d, new Set());
  }

  for (const t of elegiveis) {
    const doc = apenasDigitos(t.documentoExecutado);
    const set = cobertosPorDoc.get(doc);
    if (!set) continue;
    const conv = MAPA_TIPO_PARA_CONVENIO[String(t.tipoTarefa || '').toUpperCase()];
    if (conv) set.add(conv);
  }

  const candidatos = ['RENAJUD', 'ARISP', 'DIRPF', 'DECRED', 'DOI', 'DIMOB'];
  const excluidos = candidatos.filter((cb) => docs.every((d) => cobertosPorDoc.get(d)?.has(cb)));

  const temCpf = docs.some((d) => d.length === 11);
  const subInfojud = temCpf ? ['DIRPF', 'DECRED', 'DOI', 'DIMOB'] : ['DECRED', 'DOI', 'DIMOB'];
  if (subInfojud.every((sub) => excluidos.includes(sub))) {
    excluidos.push('INFOJUD');
  }
  return excluidos;
}

function selecionarElegiveisArt131(
  itens: TarefaReaproveitavelArgos[],
  dataReferencia: Date,
  maxAnosInfojud: number,
): { elegiveis: TarefaAvaliadaArt131[]; expiradasOuExcluidas: TarefaAvaliadaArt131[] } {
  const avaliadas: TarefaAvaliadaArt131[] = itens.map((it) => ({
    ...it,
    art131: avaliarElegibilidadeArt131Argos(it, dataReferencia),
  }));

  const validas = avaliadas.filter((it) => it.art131.elegivel);

  // Deduplica por (documento, tipoTarefa, anoInfojud), mantendo a mais recente
  const dedupMap = new Map<string, TarefaAvaliadaArt131>();
  for (const it of validas) {
    const anoChave = it.anoDocumentoInfojud && !it.ocultaAnoNaExibicao ? String(it.anoDocumentoInfojud) : '';
    const chave = `${it.documentoExecutado}|${it.tipoTarefa}|${anoChave}`;
    const atual = dedupMap.get(chave);
    if (!atual || it.dataFinalizacao > atual.dataFinalizacao) {
      dedupMap.set(chave, it);
    }
  }
  const dedup = [...dedupMap.values()];

  const dataMaisRecentePorTipo = new Map<string, string>();
  for (const it of dedup) {
    const k = `${it.documentoExecutado}|${it.tipoTarefa}`;
    const dia = it.dataFinalizacao.slice(0, 10);
    const atual = dataMaisRecentePorTipo.get(k) ?? '';
    if (dia > atual) dataMaisRecentePorTipo.set(k, dia);
  }

  const descartadas: TarefaAvaliadaArt131[] = [];
  const mesmaData: TarefaAvaliadaArt131[] = [];
  for (const it of dedup) {
    const k = `${it.documentoExecutado}|${it.tipoTarefa}`;
    const dia = it.dataFinalizacao.slice(0, 10);
    const maxDia = dataMaisRecentePorTipo.get(k) ?? '';
    if (maxDia && dia !== maxDia) {
      descartadas.push({
        ...it,
        art131: {
          ...it.art131,
          elegivel: false,
          motivo: `Substituída por pesquisa mais recente (${maxDia})`,
        },
      });
      continue;
    }
    mesmaData.push(it);
  }

  const gruposInfojud = new Map<string, TarefaAvaliadaArt131[]>();
  const naoInfojudPorTipo = new Map<string, TarefaAvaliadaArt131>();

  for (const it of mesmaData) {
    const isInfojudAnual =
      (it.tipoTarefa.toUpperCase().startsWith('INFOJUD_') || it.idConvenio === 3) &&
      Boolean(it.anoDocumentoInfojud) &&
      !it.ocultaAnoNaExibicao;
    const chave = `${it.documentoExecutado}|${it.tipoTarefa}`;
    if (!isInfojudAnual) {
      const prev = naoInfojudPorTipo.get(chave);
      if (!prev || it.dataFinalizacao > prev.dataFinalizacao) {
        naoInfojudPorTipo.set(chave, it);
      }
      continue;
    }
    const lista = gruposInfojud.get(chave) ?? [];
    lista.push(it);
    gruposInfojud.set(chave, lista);
  }

  const infojudMantidas: TarefaAvaliadaArt131[] = [];
  for (const lista of gruposInfojud.values()) {
    lista.sort(
      (a, b) =>
        Number(b.anoDocumentoInfojud ?? 0) - Number(a.anoDocumentoInfojud ?? 0) ||
        b.dataFinalizacao.localeCompare(a.dataFinalizacao),
    );
    lista.forEach((it, idx) => {
      if (idx < maxAnosInfojud) {
        infojudMantidas.push(it);
      } else {
        descartadas.push({
          ...it,
          art131: {
            ...it.art131,
            elegivel: false,
            motivo: `Fora dos ${maxAnosInfojud} anos mais recentes disponíveis de ${it.nomeTarefa}`,
          },
        });
      }
    });
  }

  const elegiveis = [...naoInfojudPorTipo.values(), ...infojudMantidas].sort(
    (a, b) =>
      a.documentoExecutado.localeCompare(b.documentoExecutado) ||
      (a.resultadoPositivo === b.resultadoPositivo ? 0 : a.resultadoPositivo ? -1 : 1) ||
      a.rotuloTarefa.localeCompare(b.rotuloTarefa),
  );

  return {
    elegiveis,
    expiradasOuExcluidas: [...avaliadas.filter((it) => !it.art131.elegivel), ...descartadas],
  };
}

/**
 * Carrega a lista de convênios disponíveis no Argos via `GET /pje-argos-api/api/convenios`,
 * com fallback seguro para `CONVENIOS_ARGOS_FALLBACK`.
 */
export async function carregarConveniosArgosApi(
  client: PjeApiClient = pjeClientPadrao,
): Promise<ConvenioArgos[]> {
  try {
    const res = await client.request<unknown>('/pje-argos-api/api/convenios');
    const lista = extrairLista<Record<string, unknown>>(res.data)
      .filter((c) => c && (c.id !== undefined || c.sigla || c.nome))
      .map((c) => {
        const nome = String(c.nome ?? c.sigla ?? c.descricao ?? '').trim();
        const sigla = String(c.sigla ?? nome).trim();
        return {
          id: Number(c.id ?? 0),
          sigla,
          nome,
          descricao: typeof c.descricao === 'string' ? c.descricao : undefined,
        };
      })
      .filter((c) => Boolean(c.nome));

    if (lista.length > 0) {
      return lista;
    }
  } catch {
    // Fallback para a lista padrão de convênios
  }
  return CONVENIOS_ARGOS_FALLBACK.map((c) => ({ ...c }));
}

/**
 * Consulta pesquisas reaproveitáveis no Argos via API REST (`/pje-argos-api/api/consulta-tarefas-reaproveitaveis`),
 * paginando e aplicando as regras Art. 131 CNC.
 */
export async function consultarReaproveitamentosArgos(
  documentos: ReadonlyArray<string>,
  opcoes: ConsultarReaproveitamentosOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoReaproveitamentosArgos> {
  const docsLimpos = Array.from(new Set(documentos.map(apenasDigitos).filter(Boolean)));
  if (docsLimpos.length === 0) {
    return {
      documentos: [],
      totalRegistros: 0,
      qtdPaginas: 0,
      paginasLidas: 0,
      todos: [],
      elegiveisArt131: [],
      expiradasOuExcluidas: [],
      conveniosCobertos: [],
    };
  }

  const endpoint = opcoes.endpoint ?? '/pje-argos-api/api/consulta-tarefas-reaproveitaveis';
  const tamanhoPagina = opcoes.tamanhoPagina ?? DEFAULT_TAMANHO_PAGINA_ARGOS;
  const apenasLocalizacaoUsuario = Boolean(opcoes.apenasLocalizacaoUsuario);
  const mesesLimite =
    opcoes.mesesLimite !== undefined ? opcoes.mesesLimite : DEFAULT_MESES_JANELA_ARGOS;
  const conveniosIds = opcoes.conveniosIds ?? CONVENIOS_REAPROVEITAVEIS_IDS_PADRAO;
  const maxPaginas = Math.max(1, opcoes.maxPaginas ?? MAX_PAGINAS_ARGOS_PADRAO);
  const maxAnosInfojud = Math.max(1, opcoes.maxAnosInfojud ?? MAX_ANOS_INFOJUD_PADRAO);
  const agora = opcoes.dataReferencia ?? new Date();

  let dataIniIso: string | null = null;
  let dataFimIso: string | null = null;
  if (mesesLimite && mesesLimite > 0) {
    const ini = new Date(
      Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - mesesLimite, agora.getUTCDate(), 0, 0, 0, 0),
    );
    const fim = new Date(
      Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate() + 1, 23, 59, 59, 999),
    );
    dataIniIso = ini.toISOString();
    dataFimIso = fim.toISOString();
  }

  const todos: TarefaReaproveitavelArgos[] = [];
  let pagina = 1;
  let qtdPaginas = 1;
  let totalRegistros = 0;

  while (pagina <= qtdPaginas && pagina <= maxPaginas) {
    const qs = new URLSearchParams();
    qs.set('pesquisarProcessos', 'true');
    qs.set('pesquisasRealizadasNaLocalizacaoUsuarioLogado', String(apenasLocalizacaoUsuario));
    for (const d of docsLimpos) qs.append('pesquisaRapidaMultiplaTarefas', d);
    if (dataIniIso && dataFimIso) {
      qs.set('intervaloDataPesquisa', 'INTERVALO_PERSONALIZADO');
      qs.set('dataInicial', dataIniIso);
      qs.set('dataFinal', dataFimIso);
    }
    for (const cid of conveniosIds) qs.append('convenio', String(cid));
    qs.set('pagina', String(pagina));
    qs.set('tamanhoPagina', String(tamanhoPagina));

    const res = await client.request<
      | TarefaReaproveitavelArgos[]
      | { totalRegistros?: number; qtdPaginas?: number; resultado?: Record<string, unknown>[] }
    >(`${endpoint}?${qs.toString()}`);

    const data = res.data;
    const loteBruto = Array.isArray(data)
      ? (data as unknown as Record<string, unknown>[])
      : Array.isArray(data?.resultado)
        ? data.resultado
        : [];

    if (!Array.isArray(data) && data) {
      totalRegistros = data.totalRegistros ?? totalRegistros;
      qtdPaginas = data.qtdPaginas ?? 1;
    } else {
      totalRegistros = loteBruto.length;
      qtdPaginas = 1;
    }

    for (const item of loteBruto) {
      if (item && typeof item === 'object') {
        todos.push(normalizarTarefaArgos(item));
      }
    }

    if (loteBruto.length === 0) break;
    pagina += 1;
  }

  const { elegiveis, expiradasOuExcluidas } = selecionarElegiveisArt131(todos, agora, maxAnosInfojud);
  const conveniosCobertos = calcularConveniosCobertosArgos(docsLimpos, elegiveis);

  return {
    documentos: docsLimpos,
    totalRegistros: totalRegistros || todos.length,
    qtdPaginas,
    paginasLidas: pagina - 1,
    todos,
    elegiveisArt131: elegiveis,
    expiradasOuExcluidas,
    conveniosCobertos,
  };
}

/**
 * Expede uma ordem de pesquisa patrimonial no Argos via API REST (`POST /pje-argos-api/api/ordens-pesquisa`).
 */
export async function criarOrdemArgosApi(
  req: CriarOrdemArgosInput,
  opcoes: CriarOrdemArgosOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoCriarOrdemArgos> {
  const numeroLimpo = String(req.numeroProcesso ?? '').trim();
  if (!numeroLimpo) {
    throw new Error('numeroProcesso obrigatório para criar ordem no Argos.');
  }
  if (!req.executados || req.executados.length === 0) {
    throw new Error('Informe ao menos um executado para criar ordem no Argos.');
  }
  if (!req.convenios || req.convenios.length === 0) {
    throw new Error('Informe ao menos um convênio para criar ordem no Argos.');
  }

  const endpoint = opcoes.endpoint ?? '/pje-argos-api/api/ordens-pesquisa';
  const payload = opcoes.buildPayload
    ? opcoes.buildPayload(req)
    : {
        numeroProcesso: numeroLimpo,
        ...(req.idProcesso ? { idProcesso: Number(req.idProcesso) } : {}),
        ...(req.valorExecucao !== undefined && req.valorExecucao !== null
          ? { valorExecucao: Number(req.valorExecucao) }
          : {}),
        ...(req.poloAtivo
          ? {
              exequente: {
                nome: req.poloAtivo.nome.trim(),
                documento: apenasDigitos(req.poloAtivo.documento),
              },
            }
          : {}),
        executados: req.executados.map((e) => ({
          nome: e.nome.trim(),
          documento: apenasDigitos(e.documento),
        })),
        convenios: req.convenios.map((c) => ({
          ...(c.id ? { id: Number(c.id) } : {}),
          nome: c.nome.trim(),
        })),
        sigilo: req.sigilo ?? true,
      };

  const res = await client.request<unknown>(endpoint, {
    method: opcoes.method ?? 'POST',
    body: payload,
  });

  return {
    ok: true,
    endpoint,
    payload,
    data: res.data,
  };
}

/**
 * Limpa atividades GIGS cuja descrição/observação contenha `argos` ou `convênio`/`convenio`
 * 100% via API REST (`GET /pje-gigs-api/api/atividade/processo/{id}` + `DELETE /pje-gigs-api/api/atividade/{id}`).
 */
export async function limparGigsArgosApi(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoLimparGigsArgos> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('idProcesso inválido para limpar atividades GIGS do Argos.');
  }

  const res = await client.request<unknown>(`/pje-gigs-api/api/atividade/processo/${pid}`);
  const lista = extrairLista<AtividadeGigsArgosItem>(res.data);

  const alvos = lista.filter((a) => {
    if (!a || !a.id) return false;
    const desc = normalizarTexto(a.descricao ?? a.observacao ?? '');
    return desc.includes('argos') || desc.includes('convenio');
  });

  const idsRemovidos: number[] = [];
  const falhas: Array<{ id: number; erro: string }> = [];

  await Promise.all(
    alvos.map(async (a) => {
      const idAtiv = Number(a.id);
      try {
        await client.request(`/pje-gigs-api/api/atividade/${idAtiv}`, { method: 'DELETE' });
        idsRemovidos.push(idAtiv);
      } catch (err) {
        falhas.push({
          id: idAtiv,
          erro: err instanceof Error ? err.message : String(err),
        });
      }
    }),
  );

  return {
    ok: true,
    idProcesso: pid,
    encontradas: alvos.length,
    removidas: idsRemovidos.length,
    idsRemovidos,
    falhas,
  };
}

/**
 * Finalização pós-Argos 100% via API no processo:
 * 1) busca o documento mais recente na timeline;
 * 2) atribui visibilidade de sigilo ao polo indicado (padrão `ATIVO`);
 * 3) limpa atividades GIGS de Argos/convênios.
 */
export async function finalizarDetalheArgosApi(
  idProcesso: number,
  opcoes: { poloVisibilidade?: 'ATIVO' | 'PASSIVO'; limparGigs?: boolean } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoFinalizarDetalheArgos> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('idProcesso inválido para finalizar detalhe do Argos.');
  }

  const timeline = await obterTimeline(
    pid,
    { somenteDocumentosAssinados: false, buscarMovimentos: false, buscarDocumentos: true },
    client,
  );
  const maisRecente = timeline.find((d) => Boolean(d && (d.id || d.idDocumento)));
  const idDocumento = maisRecente ? Number(maisRecente.id ?? maisRecente.idDocumento) : null;

  let visibilidadesAplicadas = 0;
  if (idDocumento && Number.isFinite(idDocumento) && idDocumento > 0) {
    visibilidadesAplicadas = await atribuirVisibilidadePolo(
      pid,
      [idDocumento],
      opcoes.poloVisibilidade ?? 'ATIVO',
      client,
    );
  }

  let gigsRemovidas = 0;
  if (opcoes.limparGigs !== false) {
    const limpeza = await limparGigsArgosApi(pid, client);
    gigsRemovidas = limpeza.removidas;
  }

  return {
    ok: true,
    idProcesso: pid,
    idDocumento,
    visibilidadesAplicadas,
    gigsRemovidas,
  };
}

export interface ExecutarArgosOpcoes {
  idProcesso?: number | null;
  numeroProcesso?: string | null;
  shadowRoot?: ShadowRoot | null;
  client?: PjeApiClient;
}

function buildArgosBinHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { Accept: '*/*', ...extra };
  const xsrf = obterXsrfToken();
  if (xsrf) h['X-XSRF-TOKEN'] = xsrf;
  return h;
}

/**
 * Gera e baixa o PDF da certidão avulsa de reaproveitamento:
 * `POST /pje-argos-api/api/processos/{num}/tarefas-processo/certidao-avulsa-reaproveitamento`.
 */
export async function obterCertidaoReaproveitamentoPdf(
  numeroProcesso: string,
  idsTarefas: ReadonlyArray<number>,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<Uint8Array> {
  const origin = globalThis.location?.origin ?? 'https://pje.trt2.jus.br';
  const url = `${origin}/pje-argos-api/api/processos/${encodeURIComponent(
    numeroProcesso,
  )}/tarefas-processo/certidao-avulsa-reaproveitamento`;
  const r = await fetchFn(url, {
    method: 'POST',
    credentials: 'include',
    headers: buildArgosBinHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      numeroProcesso,
      idsTarefasReaproveitadas: Array.from(idsTarefas),
    }),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(
      `HTTP ${r.status} ao gerar certidão de reaproveitamento${txt ? ` — ${txt.slice(0, 120)}` : ''}`,
    );
  }
  return new Uint8Array(await r.arrayBuffer());
}

/**
 * Lista arquivos anexos de um resultado de tarefa no Argos:
 * `GET /pje-argos-api/api/tarefas/{idT}/resultados/{idR}/arquivos`.
 */
export async function listarArquivosTarefa(
  idTarefa: number,
  idResultado: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ArquivoTarefaArgos[]> {
  const res = await client.request<unknown>(
    `/pje-argos-api/api/tarefas/${idTarefa}/resultados/${idResultado}/arquivos`,
  );
  return extrairLista<ArquivoTarefaArgos>(res.data);
}

/**
 * Baixa o conteúdo binário de um anexo de tarefa no Argos:
 * `GET /pje-argos-api/api/tarefas/{idT}/resultados/{idR}/arquivos/{idA}/conteudo/download`.
 */
export async function baixarArquivoAnexo(
  idTarefa: number,
  idResultado: number,
  idArquivo: number,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<BaixarAnexoResultado> {
  const origin = globalThis.location?.origin ?? 'https://pje.trt2.jus.br';
  const url = `${origin}/pje-argos-api/api/tarefas/${idTarefa}/resultados/${idResultado}/arquivos/${idArquivo}/conteudo/download`;
  const r = await fetchFn(url, {
    method: 'GET',
    credentials: 'include',
    headers: buildArgosBinHeaders(),
  });
  if (!r.ok) {
    throw new Error(`HTTP ${r.status} ao baixar anexo ${idArquivo} da tarefa ${idTarefa}`);
  }
  return {
    bytes: new Uint8Array(await r.arrayBuffer()),
    contentType: (r.headers.get('content-type') ?? '').toLowerCase(),
    contentDisposition: r.headers.get('content-disposition') ?? '',
  };
}

/**
 * Obtém o valor da execução do processo via:
 * 1) `GET /pje-gigs-api/api/execucao/processo/{id}`
 * 2) fallback PJeCalc `GET /pje-comum-api/api/calculos/processo?...`
 */
export async function obterValorExecucaoArgos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<number | null> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return null;

  try {
    const resGigs = await client.request<Record<string, unknown>>(
      `/pje-gigs-api/api/execucao/processo/${pid}`,
    );
    const dados = resGigs.data;
    const vGigs = dados?.valor ?? dados?.valorExecucao ?? dados?.total;
    const nGigs = valorParaNumeroArgos(vGigs);
    if (nGigs > 0) return nGigs;
  } catch {
    // Fallback para PJeCalc
  }

  try {
    const resCalc = await client.request<{ resultado?: Array<Record<string, unknown>> }>(
      '/pje-comum-api/api/calculos/processo',
      {
        params: {
          idProcesso: pid,
          pagina: 1,
          tamanhoPagina: 10,
          ordenacaoCrescente: true,
          mostrarCalculosHomologados: true,
          incluirCalculosHomologados: true,
        },
      },
    );
    const resultado = Array.isArray(resCalc.data?.resultado) ? resCalc.data.resultado : [];
    if (resultado.length > 0) {
      let ultimo = resultado[0]!;
      let maior = new Date(1900, 1, 1).getTime();
      for (const c of resultado) {
        const dt = new Date(String(c.dataHoraImportacao ?? '')).getTime();
        if (Number.isFinite(dt) && dt > maior) {
          maior = dt;
          ultimo = c;
        }
      }
      const v = ultimo.total ?? ultimo.valor ?? ultimo.valorExecucao;
      const n = valorParaNumeroArgos(v);
      if (n > 0) return n;
    }
  } catch {
    // Sem cálculo disponível
  }
  return null;
}

function extrairNumeroProcessoDom(): string | null {
  const re = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
  if (typeof window !== 'undefined') {
    const mHref = decodeURIComponent(window.location.href).match(re);
    if (mHref) return mHref[0];
  }
  if (typeof document !== 'undefined') {
    const mTitle = (document.title || '').match(re);
    if (mTitle) return mTitle[0];
    const el = document.querySelector('.texto-numero-processo');
    const mEl = (el?.textContent || '').match(re);
    if (mEl) return mEl[0];
  }
  return null;
}

async function resolverContextoProcessoArgos(
  opcoes: ExecutarArgosOpcoes,
  client: PjeApiClient,
): Promise<{ idProcesso: number | null; numeroProcesso: string | null }> {
  const idProcesso = opcoes.idProcesso ?? extrairIdProcessoDaUrl();
  let numeroProcesso = opcoes.numeroProcesso ?? extrairNumeroProcessoDom();
  if (!numeroProcesso && idProcesso) {
    try {
      const dados = await obterDadosProcesso(idProcesso, client);
      if (dados.numero) numeroProcesso = String(dados.numero).trim();
    } catch {
      // Ignora
    }
  }
  return { idProcesso, numeroProcesso };
}

async function carregarPartesArgos(
  idProcesso: number | null,
  numeroProcesso: string | null,
  client: PjeApiClient,
): Promise<{ ativo: ParteAlvoArgos[]; passivo: ParteAlvoArgos[] }> {
  if (idProcesso) {
    try {
      const raw = await obterPartes(idProcesso, client);
      const mapLista = (lista?: Array<{ nome?: string; documento?: string; cpf?: string; cnpj?: string }>) =>
        (lista ?? []).map((p) => ({
          nome: String(p.nome ?? '').trim(),
          documento: apenasDigitos(p.documento ?? p.cpf ?? p.cnpj ?? ''),
        }));
      return { ativo: mapLista(raw.ATIVO), passivo: mapLista(raw.PASSIVO) };
    } catch {
      // Tenta fallback via API Argos
    }
  }
  if (numeroProcesso) {
    try {
      const res = await client.request<{
        partesProcessuais?: Array<{ nome?: string; numeroCpj?: string; tipoPolo?: string }>;
      }>(`/pje-argos-api/api/processos/${encodeURIComponent(numeroProcesso)}`);
      const partes = res.data?.partesProcessuais ?? [];
      const filtrar = (polo: string) =>
        partes
          .filter((p) => String(p.tipoPolo ?? '').toUpperCase() === polo)
          .map((p) => ({
            nome: String(p.nome ?? '').trim(),
            documento: apenasDigitos(p.numeroCpj ?? ''),
          }));
      return { ativo: filtrar('ATIVO'), passivo: filtrar('PASSIVO') };
    } catch {
      // Ignora
    }
  }
  return { ativo: [], passivo: [] };
}

async function aguardarAbaFechar(win: Window, timeoutMs = 15 * 60 * 1000): Promise<boolean> {
  const inicio = Date.now();
  while (Date.now() - inicio < timeoutMs) {
    try {
      if (!win || win.closed) return true;
    } catch {
      return true;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

/**
 * Fluxo completo de entrada do Argos Nova:
 * seleção de partes -> pré-consulta Poupa -> busca valor da execução -> modal de revisão
 * -> grava `sessionStorage` e abre `/argos/home-servidor/processos/{num}` -> aguarda fechamento
 * -> chama `finalizarDetalheArgosApi`.
 */
export async function executarArgosNovo(opcoes: ExecutarArgosOpcoes = {}): Promise<void> {
  const client = opcoes.client ?? pjeClientPadrao;
  try {
    try {
      sessionStorage.removeItem(ARGOS_FLAG_CPF_KEY);
    } catch {
      // Ignora
    }
    const { idProcesso, numeroProcesso } = await resolverContextoProcessoArgos(opcoes, client);
    if (!numeroProcesso) {
      mostrarToast('Argos: número do processo não encontrado nesta página', { tipo: 'erro' });
      return;
    }

    const partes = await carregarPartesArgos(idProcesso, numeroProcesso, client);
    const escolha = await abrirDialogoPartesArgos(
      partes,
      'Argos Nova — Selecionar Partes',
      opcoes.shadowRoot,
    );
    if (!escolha) return;

    const poloAlvo = escolha.poloSelecionado;
    const docsAlvo = escolha.selecionadas.map((p) => apenasDigitos(p.documento)).filter(Boolean);
    let conveniosExcluidos: string[] = [];

    if (docsAlvo.length > 0) {
      mostrarToast('Argos Nova: verificando pesquisas reaproveitáveis no Poupa...', {
        tipo: 'info',
        duracaoMs: 6000,
      });
      try {
        const relPoupa = await consultarReaproveitamentosArgos(docsAlvo, {}, client);
        conveniosExcluidos = relPoupa.conveniosCobertos;
        if (conveniosExcluidos.length > 0) {
          mostrarToast(
            `Poupa: ${relPoupa.elegiveisArt131.length} válida(s) — excluindo ${conveniosExcluidos.join(', ')}`,
            { tipo: 'sucesso', duracaoMs: 5000 },
          );
        } else if (relPoupa.elegiveisArt131.length > 0) {
          mostrarToast(
            `Poupa: ${relPoupa.elegiveisArt131.length} pesquisa(s) válida(s) parcial(is) encontrada(s)`,
            { tipo: 'info', duracaoMs: 4000 },
          );
        }
      } catch {
        // Segue sem exclusões caso a pré-checagem falhe
      }
    }

    const valor = idProcesso ? await obterValorExecucaoArgos(idProcesso, client) : null;
    const valorInicial = valor && valor > 0 ? valor : null;
    const convenios = await carregarConveniosArgosApi(client);

    const revisao = await abrirModalRevisaoArgos(
      {
        numero: numeroProcesso,
        valor: valorInicial,
        ativo: partes.ativo,
        passivo: partes.passivo,
        docsAlvo,
        poloAlvo,
        conveniosExcluidos,
        convenios,
        apiExpedicaoHabilitada: false,
      },
      opcoes.shadowRoot,
    );
    if (!revisao) return;

    if (revisao.modo === 'api') {
      mostrarToast('Argos: expedindo ordem via API...', { tipo: 'info' });
      await criarOrdemArgosApi(
        {
          numeroProcesso,
          idProcesso: idProcesso ?? undefined,
          valorExecucao: revisao.valor || valorInicial,
          poloAtivo: revisao.ativoEscolhido,
          executados: revisao.executados,
          convenios: revisao.conveniosSelecionados,
          sigilo: revisao.sigilo,
          limparGigs: revisao.limparGigs,
        },
        {},
        client,
      );
      if (idProcesso) {
        await finalizarDetalheArgosApi(
          idProcesso,
          { poloVisibilidade: 'ATIVO', limparGigs: revisao.limparGigs },
          client,
        );
      }
      mostrarToast('Argos: ordem expedida e finalizada via API.', { tipo: 'sucesso' });
      return;
    }

    const payload: PayloadAbaArgos = {
      numero: numeroProcesso,
      valor: revisao.valor || valorInicial,
      ativo: revisao.ativoEscolhido ? [revisao.ativoEscolhido] : partes.ativo,
      passivo: partes.passivo,
      docsAlvo,
      poloAlvo,
      conveniosExcluidos: revisao.conveniosExcluidos,
    };
    try {
      sessionStorage.setItem(ARGOS_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // Ignora
    }

    const url = `${window.location.origin}/argos/home-servidor/processos/${numeroProcesso}`;
    const win = window.open(url, '_blank');
    if (!win) {
      mostrarToast('Argos: popup bloqueado — permita popups para este site.', { tipo: 'erro' });
      return;
    }

    await aguardarAbaFechar(win, 15 * 60 * 1000);
    if (idProcesso) {
      mostrarToast('Argos: finalizando via API (sigilo + GIGS)...', { tipo: 'info' });
      await new Promise((r) => setTimeout(r, 1200));
      const fin = await finalizarDetalheArgosApi(
        idProcesso,
        { poloVisibilidade: 'ATIVO', limparGigs: revisao.limparGigs },
        client,
      );
      mostrarToast(
        `Argos finalizado via API (${fin.visibilidadesAplicadas > 0 ? 'sigilo OK' : 'sigilo não aplicado'} · ${fin.gigsRemovidas} GIGS removido(s))`,
        { tipo: 'sucesso', duracaoMs: 4500 },
      );
    }
  } catch (err) {
    mostrarToast(`Argos: erro — ${err instanceof Error ? err.message : String(err)}`, {
      tipo: 'erro',
    });
  }
}

/**
 * Fluxo completo de entrada do Argos Poupa Convênios:
 * diálogo seleção de partes -> consulta paginada -> Art. 131 CNC -> overlay progresso
 * -> certidão avulsa + anexos -> otimização/merge/split PDF + download.
 */
export async function executarArgosPoupa(opcoes: ExecutarArgosOpcoes = {}): Promise<void> {
  const client = opcoes.client ?? pjeClientPadrao;
  let prog: ReturnType<typeof criarOverlayProgressoPoupa> | null = null;

  try {
    const { idProcesso, numeroProcesso } = await resolverContextoProcessoArgos(opcoes, client);
    if (!numeroProcesso) {
      mostrarToast('Poupa: número do processo não encontrado nesta página', { tipo: 'erro' });
      return;
    }

    const partes = await carregarPartesArgos(idProcesso, numeroProcesso, client);
    const escolha = await abrirDialogoPartesArgos(
      partes,
      'Argos Poupa — Selecionar Partes',
      opcoes.shadowRoot,
    );
    if (!escolha) return;

    const docs = escolha.selecionadas.map((p) => apenasDigitos(p.documento)).filter(Boolean);
    if (!docs.length) {
      mostrarToast('Poupa: nenhuma parte selecionada possui CPF/CNPJ', { tipo: 'erro' });
      return;
    }

    prog = criarOverlayProgressoPoupa('Argos Poupa (Art. 131 CNC)', opcoes.shadowRoot);
    prog.atualizar(
      '⏳ Buscando pesquisas reaproveitáveis na API Argos...',
      `${docs.length} parte(s) selecionada(s)`,
    );

    const relatorio = await consultarReaproveitamentosArgos(docs, {}, client);
    const totalApi = relatorio.todos.length;
    const elegiveis = relatorio.elegiveisArt131;

    if (!elegiveis.length) {
      const detalhe = totalApi
        ? `${totalApi} pesquisa(s) localizada(s), mas nenhuma dentro dos prazos do Art. 131 CNC.`
        : 'Nenhuma pesquisa reaproveitável encontrada para as partes selecionadas.';
      prog.concluir('ℹ️ Nenhuma pesquisa elegível (Art. 131 CNC).', '#f59e0b', detalhe);
      mostrarToast('Poupa: nenhuma pesquisa elegível (Art. 131 CNC)', { tipo: 'aviso' });
      return;
    }

    prog.atualizar(
      `⏳ ${elegiveis.length} pesquisa(s) elegível(is) — gerando PDFs (Pos/Neg por parte)...`,
      'Aguarde: baixando certidões e anexos...',
    );

    const apiBridge: PoupaPdfApiBridge = {
      obterCertidaoReaproveitamentoPdf: (num, ids) => obterCertidaoReaproveitamentoPdf(num, ids),
      listarArquivosTarefa: (idT, idR) => listarArquivosTarefa(idT, idR, client),
      baixarArquivoAnexo: (idT, idR, idA) => baixarArquivoAnexo(idT, idR, idA),
    };

    const res = await gerarPdfsPorEmpresaPoupa(numeroProcesso, elegiveis, apiBridge, {
      onStatus: (msg) => prog?.atualizar(`⏳ ${msg}`, `${elegiveis.length} elegível(is) Art. 131 CNC`),
    });

    const nomes = res.arquivos.map((a) => {
      const mb = a.bytesFinal ? ` • ${(a.bytesFinal / (1024 * 1024)).toFixed(2)} MB` : '';
      return `${a.nomeArquivo} (${a.totalPaginas} pág.${mb})`;
    });
    prog.concluir(
      `✅ ${res.totalArquivos} PDF(s) baixado(s) (Positivo/Negativo por parte)`,
      '#10b981',
      nomes,
    );
    mostrarToast(`Poupa: ${res.totalArquivos} PDF(s) gerado(s) com sucesso`, { tipo: 'sucesso' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    prog?.concluir('❌ Erro no Argos Poupa', '#ef4444', msg);
    mostrarToast(`Poupa: erro — ${msg}`, { tipo: 'erro' });
  }
}

/**
 * Registra o card único do módulo Argos no Bloco 2 (`bloco: 'modulo'`):
 * - Ação principal: `Poupa Convênios`
 * - Ações secundárias: `Poupa Convênios` e `Nova Ordem`
 */
export function registrarModuloArgos(
  registry: ModuleRegistry,
  handlers: ArgosHandlers = {},
): void {
  const onPoupa =
    handlers.onPoupaConvenios ?? ((ctx) => executarArgosPoupa({ idProcesso: ctx.idProcesso }));
  const onNova =
    handlers.onNovaOrdem ?? ((ctx) => executarArgosNovo({ idProcesso: ctx.idProcesso }));

  registry.registrar({
    id: 'argos',
    bloco: 'modulo',
    nome: '🔍 Argos',
    icone: '🔍',
    descricao:
      'Consulta de pesquisas reaproveitáveis (Poupa Convênios / Art. 131 CNC), expedição de ordens patrimoniais e limpeza de GIGS 100% via API.',
    cor: '#6d28d9',
    tags: ['argos', 'poupa', 'convenios', 'renajud', 'infojud', 'arisp', 'nova ordem', 'patrimonial'],
    executar: (ctx) => onPoupa(ctx),
    acoesSecundarias: [
      {
        id: 'argos_poupa_convenios',
        label: 'Poupa Convênios',
        executar: (ctx) => onPoupa(ctx),
      },
      {
        id: 'argos_nova_ordem',
        label: 'Nova Ordem',
        executar: (ctx) => onNova(ctx),
      },
    ],
  });
}
