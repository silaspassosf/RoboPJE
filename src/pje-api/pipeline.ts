import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { executarAnexarHtml, executarAnexarPdf } from '@/pje-api/anexar';
import {
  executarDespacho,
  type EscolhaModoModeloDespacho,
} from '@/pje-api/despacho';
import {
  criarAtividadeGigs,
  criarComentarioGigs,
  criarLembretePostit,
} from '@/pje-api/gigs';
import { transitarParaDestino } from '@/pje-api/movimentos';
import {
  agendarMovimentoPosAssinaturaPec,
  ehDestinoAguardandoPrazo,
  executarComunicacaoPec,
  limparRascunhosLocaisAtoAgrupado,
  type ComunicacaoPecInput,
  type DestinatarioSelecionadoPec,
} from '@/pje-api/pec';
import {
  interpretarSim,
  limparRascunhosTimeline,
  montarUrlConferencia,
  normalizarCompacto,
  parseComandosEspeciais,
} from '@/pje-api/processo';
import {
  abrirBndtProcesso,
  abrirPautaProcesso,
  abrirPjeCalcProcesso,
  acionarAtualizacaoRapidaDom,
  alternarJuizoDigital,
  aplicarSigiloLote,
  cancelarConclusao,
  consultarArgosPoupaRapido,
  encerrarSobrestamento,
  excluirBndt,
  fecharPrazosAbertos,
  guardarDadosPartes,
  incluirBndt,
  limparGigsPorUsuario,
  limparGigsVencidos,
  prepararRemessaSegundoGrau,
  removerChipPorNome,
  removerSigiloLote,
} from '@/pje-api/variados';

export type EscopoRefreshPipeline =
  | 'timeline'
  | 'cabecalho'
  | 'tarefa'
  | 'gigsAtividades'
  | 'gigsComentarios';

export type RecursoOnda = 'gigs' | 'anexar' | 'comunicacao' | 'jbpm' | 'barreira';

export type AcaoRetificarTipo =
  | 'retif_excluir_partes'
  | 'retif_incluir_pf'
  | 'retif_incluir_pj'
  | 'retif_incluir_uniao'
  | 'retif_incluir_mpt';

export interface SelecionarPdfContexto {
  tituloAcao: string;
  tipo?: string;
  descricao?: string;
  sigilo?: string | boolean;
}

export type SelecionarPdfResultado =
  | {
      cancelado?: false;
      conteudoBase64: string;
      nomeArquivo?: string;
      tamanho?: number;
      tipo?: string;
      descricao?: string;
      sigilo?: string | boolean;
    }
  | { cancelado: true }
  | null;

export interface CallbacksPipelineOndas {
  selecionarPdf?: (ctx: SelecionarPdfContexto) => Promise<SelecionarPdfResultado>;
  selecionarDestinatarios?: ComunicacaoPecInput['selecionarDestinatarios'];
  escolherModoModelo?: (titulo: string) => Promise<EscolhaModoModeloDespacho>;
  executarRetificar?: (
    acaoRetif: AcaoRetificarTipo,
    idProcesso: number,
    cfg: ConfigAcaoPipeline,
  ) => Promise<ResultadoAcaoPipeline>;
  executarModulo?: (
    moduloId: string,
    idProcesso: number,
    cfg: ConfigAcaoPipeline,
  ) => Promise<ResultadoAcaoPipeline>;
  cepTrt?: string;
  origin?: string;
}

export interface ConfigAcaoPipeline {
  id?: string;
  nm_botao?: string;
  nome?: string;
  acaoTipo?: string;
  tipo?: string;
  salvar?: string | boolean;
  vinculo?: string;
  modulo?: string;
  [chave: string]: unknown;
}

export interface PassoPipeline {
  categoria: string;
  cfg: ConfigAcaoPipeline;
}

export interface ItemOndaPipeline {
  idx: number;
  passo: PassoPipeline;
}

export type OndaPipeline = ItemOndaPipeline[];

export interface GrupoCatalogoPipeline {
  id: string;
  nome?: string;
  legacyKey?: string;
  itens?: ConfigAcaoPipeline[];
}

export interface CatalogoPipeline {
  grupos?: GrupoCatalogoPipeline[];
  aaAnexar?: ConfigAcaoPipeline[];
  aaAutogigs?: ConfigAcaoPipeline[];
  aaDespacho?: ConfigAcaoPipeline[];
  aaPeticao?: ConfigAcaoPipeline[];
  aaComunicacao?: ConfigAcaoPipeline[];
  aaMovimento?: ConfigAcaoPipeline[];
  aaFerramentas?: ConfigAcaoPipeline[];
  aaVariados?: ConfigAcaoPipeline[];
}

/**
 * Converte o catálogo da UI (`GrupoAcoes[]`) para o formato plano usado pelo
 * pipeline e pela expansão de vínculos (`CatalogoPipeline`).
 */
export function montarCatalogoPipeline(grupos: readonly GrupoAcoes[]): CatalogoPipeline {
  return {
    grupos: grupos.map((g) => ({
      id: g.id,
      nome: g.nome,
      itens: g.itens
        .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
        .map((it) => ({
          id: it.id,
          nm_botao: it.nome,
          nome: it.nome,
          acaoTipo: it.categoria,
          abrirConferencia: it.abrirConferencia,
          vinculo: it.vinculo,
          ...it.payload,
        })),
    })),
  };
}

export interface ResultadoAcaoBase {
  ok?: boolean;
  urlConferencia?: string | null;
  aviso?: string;
  escoposRefresh?: EscopoRefreshPipeline[];
  fecharPagina?: boolean;
  jaAtualizouTudo?: boolean;
}

export type ResultadoAcaoPipeline =
  | ResultadoAcaoBase
  | (ResultadoAcaoBase & Record<string, unknown>);

export interface ResultadoPassoPipeline {
  passo: PassoPipeline;
  res: ResultadoAcaoPipeline;
  ms: number;
}

export interface EventoPassoPipeline {
  fase: 'inicio' | 'ok';
  idx: number;
  total: number;
  passo: PassoPipeline;
  res?: ResultadoAcaoPipeline;
  ms?: number;
}

export type ExecutorPassoPipeline = (
  passo: PassoPipeline,
  idProcesso: number,
) => Promise<ResultadoAcaoPipeline>;

export interface ExecutarPipelineOndasInput extends CallbacksPipelineOndas {
  idProcesso: number;
  categoria: string;
  cfg: ConfigAcaoPipeline;
  catalogo?: CatalogoPipeline | null;
  limitePassos?: number;
  executor?: ExecutorPassoPipeline;
  onStep?: (ev: EventoPassoPipeline) => void;
  client?: PjeApiClient;
}

export interface ResultadoPipelineOndas {
  resultados: ResultadoPassoPipeline[];
  ondas: OndaPipeline[];
  escoposRefresh: EscopoRefreshPipeline[];
  urlConferenciaFinal: string | null;
  temFecharPagina: boolean;
  jaAtualizouTudo: boolean;
  movimentosAdiadosPosAssinatura?: string[];
}

interface EntradaCatalogoNormalizada {
  categoria: string;
  grupoId: string;
  grupoNome: string;
  legacyKey: string;
  cfg: ConfigAcaoPipeline;
}

function nomeBotaoDe(cfg: ConfigAcaoPipeline): string {
  return String(cfg.nm_botao ?? cfg.nome ?? cfg.id ?? '');
}

export function comunicacaoQuerAssinar(cfg: ConfigAcaoPipeline): boolean {
  if (cfg.assinar !== undefined && String(cfg.assinar).trim() !== '') {
    return interpretarSim(cfg.assinar as string | boolean);
  }
  if (typeof cfg.comandosEspeciais === 'string' && cfg.comandosEspeciais.trim()) {
    const cmd = parseComandosEspeciais(cfg.comandosEspeciais);
    if (cmd.assinar !== undefined) {
      return interpretarSim(cmd.assinar);
    }
  }
  return false;
}

function normalizarIdentificadorVariado(cfg: ConfigAcaoPipeline): string {
  const bruto = String(cfg.id ?? nomeBotaoDe(cfg) ?? '');
  return normalizarCompacto(bruto).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectarAcaoRetificar(n: string): AcaoRetificarTipo | null {
  if (n.includes('excluir partes') || n.includes('retif excluir partes')) {
    return 'retif_excluir_partes';
  }
  if (
    n.includes('incluir pf') ||
    n.includes('incluir pessoa fisica') ||
    n.includes('retif incluir pf')
  ) {
    return 'retif_incluir_pf';
  }
  if (
    n.includes('incluir pj') ||
    n.includes('incluir pessoa juridica') ||
    n.includes('retif incluir pj')
  ) {
    return 'retif_incluir_pj';
  }
  if (
    n.includes('incluir uniao') ||
    n.includes('uniao (inss)') ||
    n.includes('uniao inss') ||
    n.includes('retif incluir uniao')
  ) {
    return 'retif_incluir_uniao';
  }
  if (n.includes('incluir mpt') || n.includes('retif incluir mpt')) {
    return 'retif_incluir_mpt';
  }
  return null;
}

function todosItensComTipo(catalogo?: CatalogoPipeline | null): EntradaCatalogoNormalizada[] {
  if (!catalogo) return [];
  const saida: EntradaCatalogoNormalizada[] = [];

  if (Array.isArray(catalogo.grupos)) {
    for (const g of catalogo.grupos) {
      for (const it of g.itens ?? []) {
        if (!it) continue;
        const tipo = normalizarCompacto(it.acaoTipo ?? g.id ?? 'despacho');
        saida.push({
          categoria: tipo,
          grupoId: normalizarCompacto(g.id),
          grupoNome: normalizarCompacto(g.nome ?? g.id),
          legacyKey: normalizarCompacto(g.legacyKey ?? ''),
          cfg: it,
        });
      }
    }
    return saida;
  }

  const mapaLeg: Array<[string, keyof CatalogoPipeline]> = [
    ['anexar', 'aaAnexar'],
    ['autogigs', 'aaAutogigs'],
    ['despacho', 'aaDespacho'],
    ['peticao', 'aaPeticao'],
    ['comunicacao', 'aaComunicacao'],
    ['movimento', 'aaMovimento'],
    ['ferramentas', 'aaFerramentas'],
    ['variados', 'aaVariados'],
  ];
  for (const [cat, key] of mapaLeg) {
    const lista = catalogo[key];
    if (!Array.isArray(lista)) continue;
    for (const it of lista as ConfigAcaoPipeline[]) {
      if (!it) continue;
      saida.push({
        categoria: cat,
        grupoId: cat,
        grupoNome: cat,
        legacyKey: normalizarCompacto(String(key)),
        cfg: it,
      });
    }
  }
  return saida;
}

export interface ReferenciaAcaoFlexivel {
  /** Tipo operacional da ação (ex.: 'despacho', 'autogigs', 'anexar', 'comunicacao', 'movimento', 'ferramentas'). Independente da aba/categoria da UI! */
  tipoAcao?: string;
  /** Nome do botão no catálogo. */
  nome?: string;
  /** Código ou trecho do modelo do PJe (ex.: 'xp112', 'aos esclarecimentos'). Sobrevive a renomear botão e mover de aba! */
  modelo?: string;
  /** ID direto do botão (ex.: 'despacho_escl_perito', 'autogigs_lib0', 'pet-xp112'). */
  id?: string;
}

/**
 * Normaliza o tipo operacional de uma ação independentemente da aba/categoria da UI
 * (ex.: botões da aba `peticao` e da aba `despacho` possuem ambos tipo operacional `despacho`).
 */
export function normalizarTipoAcaoSemantico(tipoRaw?: string | null): string {
  const n = normalizarCompacto(tipoRaw ?? '');
  if (!n) return '';
  if (n === 'peticao' || n === 'despacho' || n === 'decisao' || n === 'sentenca') return 'despacho';
  if (n === 'gigs' || n === 'autogigs' || n === 'aaautogigs') return 'autogigs';
  if (n === 'pec' || n === 'comunicacao' || n === 'aacomunicacao') return 'comunicacao';
  if (n === 'anexar' || n === 'aanexar' || n === 'aaanexar') return 'anexar';
  if (n === 'movimento' || n === 'mov' || n === 'aamovimento') return 'movimento';
  if (n === 'variado' || n === 'variados' || n === 'ferramentas' || n === 'ferramenta') {
    return 'ferramentas';
  }
  return n;
}

/**
 * Resolve uma ação no catálogo do usuário **sem depender da aba/categoria da UI**:
 * busca em TODOS os grupos usando a cadeia resiliente:
 *   1) `id` exato do botão
 *   2) `tipoAcao` + `modelo` (permite mover de aba, renomear botão e desambiguar nomes iguais)
 *   3) `modelo` em qualquer aba
 *   4) `tipoAcao` + `nome` em qualquer aba
 *   5) `nome` em qualquer aba (fallback legado)
 */
export function resolverAcaoCatalogoFlexivel(
  grupos: readonly GrupoAcoes[],
  ref: ReferenciaAcaoFlexivel,
): AcaoBotaoItem | null {
  const todas: AcaoBotaoItem[] = [];
  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') todas.push(it);
    }
  }
  if (todas.length === 0) return null;

  const idAlvo = String(ref.id ?? '').trim();
  const idLimpo = idAlvo.includes('::') ? '' : idAlvo;
  const tipoAlvo = normalizarTipoAcaoSemantico(ref.tipoAcao);
  const nomeAlvo = normalizarCompacto(ref.nome ?? '');
  const modeloAlvo = normalizarCompacto(ref.modelo ?? '');

  const casaTipo = (a: AcaoBotaoItem): boolean => {
    if (!tipoAlvo) return true;
    const tAcao = normalizarTipoAcaoSemantico(
      typeof a.payload?.acaoTipo === 'string' ? a.payload.acaoTipo : a.categoria,
    );
    return tAcao === tipoAlvo;
  };

  const modeloDe = (a: AcaoBotaoItem): string =>
    normalizarCompacto(String(a.payload?.modelo ?? ''));

  const casaModelo = (a: AcaoBotaoItem): boolean => {
    if (!modeloAlvo) return false;
    const m = modeloDe(a);
    if (!m) return false;
    return m === modeloAlvo || m.includes(modeloAlvo) || modeloAlvo.includes(m);
  };

  // 1) ID exato do botão (ignora prefixos legados com "::")
  if (idLimpo) {
    const porId = todas.find((a) => a.id === idLimpo);
    if (porId) return porId;
  }

  // 2) Tipo operacional + modelo (exact match primeiro, depois includes)
  if (modeloAlvo && tipoAlvo) {
    const exato = todas.find((a) => casaTipo(a) && modeloDe(a) === modeloAlvo);
    if (exato) return exato;
    const parcial = todas.find((a) => casaTipo(a) && casaModelo(a));
    if (parcial) return parcial;
  }

  // 3) Modelo em qualquer aba
  if (modeloAlvo) {
    const exato = todas.find((a) => modeloDe(a) === modeloAlvo);
    if (exato) return exato;
    const parcial = todas.find((a) => casaModelo(a));
    if (parcial) return parcial;
  }

  // 4) Tipo operacional + nome do botão em qualquer aba
  if (nomeAlvo && tipoAlvo) {
    const hit = todas.find((a) => casaTipo(a) && normalizarCompacto(a.nome) === nomeAlvo);
    if (hit) return hit;
  }

  // 5) Nome do botão em qualquer aba (fallback legado)
  if (nomeAlvo) {
    const hit = todas.find((a) => normalizarCompacto(a.nome) === nomeAlvo);
    if (hit) return hit;
  }

  return null;
}

export function acharAcaoNoCatalogo(
  catalogo: CatalogoPipeline | null | undefined,
  tipoVinculo: string,
  nomeBotao: string,
): PassoPipeline | null {
  const t = normalizarCompacto(tipoVinculo);
  const alvo = normalizarCompacto(nomeBotao);

  if (
    t.includes('variado') ||
    t.includes('atualizar pagina') ||
    t.includes('fechar pagina') ||
    t.includes('atualizar timeline') ||
    t.includes('limpar rascunho')
  ) {
    return {
      categoria: 'variados',
      cfg: { nm_botao: nomeBotao, acaoTipo: 'variados' },
    };
  }

  if (t === 'modulo' || t === 'modulos') {
    return {
      categoria: 'modulo',
      cfg: { nm_botao: nomeBotao, modulo: nomeBotao, acaoTipo: 'modulo' },
    };
  }

  const todos = todosItensComTipo(catalogo);
  const mapaCanon: Record<string, string> = {
    anexar: 'anexar',
    autogigs: 'autogigs',
    gigs: 'autogigs',
    despacho: 'despacho',
    peticao: 'peticao',
    peticoes: 'peticao',
    comunicacao: 'comunicacao',
    pec: 'comunicacao',
    retificacao: 'retificacao',
    retificar: 'retificacao',
    retificarautuacao: 'retificacao',
    movimento: 'movimento',
    ferramentas: 'ferramentas',
  };
  const tipoCanon = mapaCanon[t] ?? t;

  const hitPref = todos.find(
    (e) =>
      normalizarCompacto(nomeBotaoDe(e.cfg)) === alvo &&
      (e.categoria === tipoCanon || e.grupoNome === t || e.grupoId === t),
  );
  if (hitPref) {
    return { categoria: hitPref.categoria, cfg: hitPref.cfg };
  }

  const hitGlobal = todos.find((e) => normalizarCompacto(nomeBotaoDe(e.cfg)) === alvo);
  if (hitGlobal) {
    return { categoria: hitGlobal.categoria, cfg: hitGlobal.cfg };
  }

  if (t === 'retificar' || t === 'retificarautuacao') {
    return {
      categoria: 'ferramentas',
      cfg: { id: nomeBotao, nm_botao: nomeBotao, acaoTipo: 'ferramentas' },
    };
  }

  return null;
}

/**
 * Expande a ação principal e seus vínculos encadeados (`tipo|nome, ...`) sem loops.
 */
export function expandirFilaVinculos(
  categoriaInicial: string,
  cfgInicial: ConfigAcaoPipeline,
  catalogo?: CatalogoPipeline | null,
  limitePassos = 10,
): PassoPipeline[] {
  const tipoInicial = normalizarCompacto(cfgInicial.acaoTipo ?? categoriaInicial);
  const fila: PassoPipeline[] = [{ categoria: tipoInicial, cfg: cfgInicial }];
  const visitados = new Set<string>([`${tipoInicial}|${normalizarCompacto(nomeBotaoDe(cfgInicial))}`]);

  let cursor = 0;
  while (cursor < fila.length && fila.length < limitePassos) {
    const atual = fila[cursor++]!;
    const vincStr = atual.cfg.vinculo;
    if (!vincStr || normalizarCompacto(vincStr) === 'nenhum') continue;

    for (const parte of String(vincStr).split(',')) {
      const p = parte.trim();
      if (!p || normalizarCompacto(p) === 'nenhum') continue;
      const partesPipe = p.split('|').map((x) => x.trim());
      const tipoV = partesPipe[0];
      const nomeV = partesPipe[1];
      if (!tipoV || !nomeV) continue;

      const found = acharAcaoNoCatalogo(catalogo, tipoV, nomeV);
      if (!found) continue;
      const key = `${found.categoria}|${normalizarCompacto(nomeBotaoDe(found.cfg))}`;
      if (visitados.has(key)) continue;
      visitados.add(key);
      fila.push(found);
      if (fila.length >= limitePassos) break;
    }
  }

  return fila;
}

export function recursoDePasso(passo: PassoPipeline): RecursoOnda {
  const tp = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
  if (tp === 'autogigs' || tp === 'gigs') {
    const ehLembreteDom =
      normalizarCompacto(passo.cfg.tipo) === 'lembrete' &&
      passo.cfg.salvar !== undefined &&
      !interpretarSim(passo.cfg.salvar);
    return ehLembreteDom ? 'barreira' : 'gigs';
  }
  if (tp === 'anexar') return 'anexar';
  if (tp === 'comunicacao' || tp === 'pec') return 'comunicacao';
  if (tp === 'despacho' || tp === 'peticao' || tp === 'movimento') return 'jbpm';
  return 'barreira';
}

/**
 * Agrupa uma fila linear de ações em ondas paralelas seguras:
 * - `autogigs` (exceto lembrete DOM) roda em paralelo com qualquer outra ação API;
 * - `anexar`, `comunicacao` e o par `{despacho, movimento}` (que altera tarefa jBPM)
 *   podem rodar em paralelo entre si (1 por recurso em cada onda);
 * - `movimento` após `comunicacao` na mesma onda inicia nova onda para não mudar a tarefa antes;
 * - `variados`, `ferramentas`, `modulo` e `lembrete` não-salvo formam barreira sequencial.
 */
export function planejarOndas(fila: PassoPipeline[]): OndaPipeline[] {
  const ondas: OndaPipeline[] = [];
  let ondaAtual: OndaPipeline = [];
  let recursosNaOnda = new Set<RecursoOnda>();

  for (let i = 0; i < fila.length; i++) {
    const passo = fila[i]!;
    const rec = recursoDePasso(passo);

    if (rec === 'barreira') {
      if (ondaAtual.length > 0) {
        ondas.push(ondaAtual);
        ondaAtual = [];
        recursosNaOnda = new Set();
      }
      ondas.push([{ idx: i, passo }]);
      continue;
    }

    const tpPasso = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
    const conflitaJbpm =
      (rec === 'jbpm' && recursosNaOnda.has('jbpm')) ||
      (tpPasso === 'movimento' && recursosNaOnda.has('comunicacao'));
    const conflitaRec = (rec !== 'gigs' && recursosNaOnda.has(rec)) || conflitaJbpm;

    if (conflitaRec) {
      ondas.push(ondaAtual);
      ondaAtual = [];
      recursosNaOnda = new Set();
    }

    ondaAtual.push({ idx: i, passo });
    recursosNaOnda.add(rec);
  }

  if (ondaAtual.length > 0) {
    ondas.push(ondaAtual);
  }

  return ondas;
}

async function executarPassoPadrao(
  passo: PassoPipeline,
  idProcesso: number,
  client: PjeApiClient,
  callbacks: CallbacksPipelineOndas = {},
): Promise<ResultadoAcaoPipeline> {
  const tipo = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
  const cfg = passo.cfg;

  const tipoCfg = normalizarCompacto(String(cfg.tipo ?? ''));
  if (
    tipo === 'modulo' ||
    tipoCfg === 'modulo' ||
    (typeof cfg.modulo === 'string' && cfg.modulo.trim()) ||
    (typeof cfg.moduloId === 'string' && cfg.moduloId.trim())
  ) {
    const moduloId = String(cfg.modulo ?? cfg.moduloId ?? nomeBotaoDe(cfg)).trim();
    if (typeof callbacks.executarModulo !== 'function') {
      throw new Error(`Callback executarModulo não fornecido para módulo "${moduloId}"`);
    }
    return callbacks.executarModulo(moduloId, idProcesso, cfg);
  }

  if (tipo === 'anexar') {
    const ehPdf =
      normalizarCompacto(cfg.modo) === 'pdf' ||
      normalizarCompacto(cfg.tipoArquivo) === 'pdf' ||
      normalizarCompacto(cfg.modelo) === 'pdf';
    if (ehPdf) {
      let conteudoBase64 = String(cfg.conteudoBase64 ?? '');
      let nomeArquivo = typeof cfg.nomeArquivo === 'string' ? cfg.nomeArquivo : undefined;
      let tamanho = typeof cfg.tamanho === 'number' ? cfg.tamanho : undefined;
      let tipoDoc = typeof cfg.tipo === 'string' ? cfg.tipo : undefined;
      let descricao = typeof cfg.descricao === 'string' ? cfg.descricao : undefined;
      let sigilo = cfg.sigilo as string | boolean | undefined;

      if (!conteudoBase64 && typeof callbacks.selecionarPdf === 'function') {
        const escolha = await callbacks.selecionarPdf({
          tituloAcao: nomeBotaoDe(cfg) || 'Anexar PDF',
          tipo: tipoDoc,
          descricao,
          sigilo,
        });
        if (!escolha || ('cancelado' in escolha && escolha.cancelado)) {
          return { ok: false, cancelado: true, aviso: 'Anexar PDF cancelado pelo usuário.' };
        }
        conteudoBase64 = escolha.conteudoBase64;
        nomeArquivo = escolha.nomeArquivo ?? nomeArquivo;
        tamanho = escolha.tamanho ?? tamanho;
        tipoDoc = escolha.tipo ?? tipoDoc;
        descricao = escolha.descricao ?? descricao;
        sigilo = escolha.sigilo ?? sigilo;
      }

      const abrirAbaPdf =
        typeof cfg.abrirAba === 'boolean'
          ? cfg.abrirAba
          : cfg.abrirConferencia !== undefined && String(cfg.abrirConferencia).trim() !== ''
            ? interpretarSim(cfg.abrirConferencia)
            : true;

      return executarAnexarPdf(
        {
          idProcesso,
          conteudoBase64,
          nomeArquivo,
          tamanho,
          tipo: tipoDoc,
          descricao,
          sigilo,
          assinar: cfg.assinar as string | boolean | undefined,
          abrirAba: abrirAbaPdf,
          origin: callbacks.origin,
        },
        client,
      );
    }
    const abrirAbaHtml =
      typeof cfg.abrirAba === 'boolean'
        ? cfg.abrirAba
        : cfg.abrirConferencia !== undefined && String(cfg.abrirConferencia).trim() !== ''
          ? interpretarSim(cfg.abrirConferencia)
          : true;

    return executarAnexarHtml(
      {
        idProcesso,
        tipo: typeof cfg.tipo === 'string' ? cfg.tipo : undefined,
        modelo: typeof cfg.modelo === 'string' ? cfg.modelo : undefined,
        htmlConteudo: typeof cfg.htmlConteudo === 'string' ? cfg.htmlConteudo : undefined,
        descricao: typeof cfg.descricao === 'string' ? cfg.descricao : undefined,
        sigilo: cfg.sigilo as string | boolean | undefined,
        assinar: cfg.assinar as string | boolean | undefined,
        colarMarcador: cfg.colarMarcador as string | boolean | undefined,
        abrirAba: abrirAbaHtml,
        origin: callbacks.origin,
      },
      client,
    );
  }

  if (tipo === 'despacho' || tipo === 'peticao') {
    return executarDespacho(
      {
        idProcesso,
        tipo: typeof cfg.tipo === 'string' ? cfg.tipo : undefined,
        modelo: typeof cfg.modelo === 'string' ? cfg.modelo : undefined,
        htmlConteudo: typeof cfg.htmlConteudo === 'string' ? cfg.htmlConteudo : undefined,
        descricao: typeof cfg.descricao === 'string' ? cfg.descricao : undefined,
        sigilo: cfg.sigilo as string | boolean | undefined,
        darVisibilidade: cfg.darVisibilidade as string | boolean | undefined,
        visibilidadePolo: typeof cfg.visibilidadePolo === 'string' ? cfg.visibilidadePolo : undefined,
        assinar: cfg.assinar as string | boolean | undefined,
        semConclusao: cfg.semConclusao as string | boolean | undefined,
        anexarNaMinuta: Boolean(cfg.anexarNaMinuta),
        inserirAposVistosHtml:
          typeof cfg.inserirAposVistosHtml === 'string' ? cfg.inserirAposVistosHtml : undefined,
        substituirCorpoAposVistosHtml:
          typeof cfg.substituirCorpoAposVistosHtml === 'string'
            ? cfg.substituirCorpoAposVistosHtml
            : undefined,
        substituirTermos:
          cfg.substituirTermos && typeof cfg.substituirTermos === 'object'
            ? (cfg.substituirTermos as Record<string, string>)
            : undefined,
        diretoNoEditor: cfg.diretoNoEditor as string | boolean | undefined,
        colarMarcador: cfg.colarMarcador as string | boolean | undefined,
        comandosEspeciais:
          typeof cfg.comandosEspeciais === 'string' ? cfg.comandosEspeciais : undefined,
        abrirConferencia: cfg.abrirConferencia as '' | 'sim' | 'nao' | boolean | undefined,
        nomeBotao: nomeBotaoDe(cfg),
        escolherModoModelo: callbacks.escolherModoModelo,
        origin: callbacks.origin,
      },
      client,
    );
  }

  if (tipo === 'comunicacao' || tipo === 'pec') {
    return executarComunicacaoPec(
      {
        idProcesso,
        modelo: String(cfg.modelo ?? ''),
        tipo: typeof cfg.tipo === 'string' ? cfg.tipo : undefined,
        subtipo: typeof cfg.subtipo === 'string' ? cfg.subtipo : undefined,
        descricao: typeof cfg.descricao === 'string' ? cfg.descricao : undefined,
        prazo: cfg.prazo as number | string | undefined,
        tipoPrazo: typeof cfg.tipo_prazo === 'string' ? cfg.tipo_prazo : undefined,
        sigilo: cfg.sigilo as string | boolean | undefined,
        assinar: cfg.assinar as string | boolean | undefined,
        colarMarcador: cfg.colarMarcador as string | boolean | undefined,
        comandosEspeciais:
          typeof cfg.comandosEspeciais === 'string' ? cfg.comandosEspeciais : undefined,
        nomeBotao: nomeBotaoDe(cfg),
        destinatariosPreSelecionados: Array.isArray(cfg.destinatariosPreSelecionados)
          ? (cfg.destinatariosPreSelecionados as DestinatarioSelecionadoPec[])
          : undefined,
        forcarEscolherDestinatarios: Boolean(cfg.forcarEscolherDestinatarios),
        selecionarDestinatarios: callbacks.selecionarDestinatarios,
        cepTrt: typeof cfg.cepTrt === 'string' ? cfg.cepTrt : callbacks.cepTrt,
        abrirConferencia: cfg.abrirConferencia as '' | 'sim' | 'nao' | boolean | undefined,
        origin: callbacks.origin,
      },
      client,
    );
  }

  if (tipo === 'autogigs' || tipo === 'gigs') {
    const tipoGigs = normalizarCompacto(cfg.tipo);
    if (tipoGigs === 'lembrete') {
      const titulo = String(cfg.tipo_atividade ?? nomeBotaoDe(cfg) ?? 'Lembrete').trim();
      const texto = String(cfg.observacao ?? '').trim();
      const res = await criarLembretePostit(
        { idProcesso, titulo, texto, salvar: cfg.salvar },
        client,
      );
      return {
        ...res,
        escoposRefresh: res.via === 'api' ? ['cabecalho'] : [],
      };
    }
    if (tipoGigs === 'comentario') {
      const res = await criarComentarioGigs(
        {
          idProcesso,
          descricao: String(cfg.observacao ?? ''),
          visibilidade: cfg.prazo !== undefined ? String(cfg.prazo) : 'local',
        },
        client,
      );
      return {
        ok: true,
        tipo: 'comentario',
        data: res,
        observacao: String(cfg.observacao ?? ''),
        escoposRefresh: ['gigsComentarios'],
      };
    }
    if (
      !tipoGigs ||
      tipoGigs === 'prazo' ||
      tipoGigs === 'preparo' ||
      tipoGigs === 'sem_prazo' ||
      tipoGigs === 'sem prazo' ||
      tipoGigs === 'atividade'
    ) {
      const res = await criarAtividadeGigs(
        {
          idProcesso,
          tipo: tipoGigs || 'prazo',
          tipoAtividadeNome:
            typeof cfg.tipo_atividade === 'string' ? cfg.tipo_atividade : undefined,
          prazo: cfg.prazo as string | number | null | undefined,
          responsavel: typeof cfg.responsavel === 'string' ? cfg.responsavel : undefined,
          observacao: String(cfg.observacao ?? ''),
          destaque: interpretarSim(cfg.destaque),
        },
        client,
      );
      return {
        ...res,
        escoposRefresh: ['gigsAtividades'],
      };
    }
    throw new Error(`Tipo GIGS desconhecido: "${tipoGigs}"`);
  }

  if (tipo === 'movimento') {
    const destino = String(cfg.destino ?? nomeBotaoDe(cfg));
    const juiz = String(cfg.juiz ?? '').trim() || undefined;
    const res = await transitarParaDestino(idProcesso, destino, client, {
      origin: callbacks.origin,
      juiz,
    });
    return {
      ok: true,
      ...res,
      escoposRefresh: res.escoposRefresh ?? ['tarefa'],
    };
  }

  if (tipo === 'variados' || tipo === 'ferramentas' || tipo === 'outros') {
    const n = normalizarIdentificadorVariado(cfg);

    if (n.includes('atualizar timeline')) {
      return { ok: true, acao: 'Atualizar Timeline', escoposRefresh: ['timeline'] };
    }
    if (n.includes('atualizar pagina')) {
      return {
        ok: true,
        acao: 'Atualizar Página',
        escoposRefresh: ['timeline', 'gigsAtividades', 'gigsComentarios', 'tarefa'],
      };
    }
    if (n.includes('fechar pagina')) {
      return { ok: true, acao: 'Fechar Página', fecharPagina: true };
    }
    if (n.includes('limpar rascunho')) {
      const resLimp = await limparRascunhosTimeline(idProcesso, client);
      const rascunhosLocais = limparRascunhosLocaisAtoAgrupado(idProcesso);
      return {
        ...resLimp,
        acao: 'Limpar Rascunhos',
        rascunhosLocais,
        aviso: `${resLimp.removidos} rascunho(s) removido(s)`,
        escoposRefresh: ['timeline'],
      };
    }

    const acaoRetif = detectarAcaoRetificar(n);
    if (acaoRetif) {
      if (typeof callbacks.executarRetificar !== 'function') {
        throw new Error(
          `Módulo Retificar Autuação indisponível (callback executarRetificar não fornecido para "${acaoRetif}").`,
        );
      }
      return callbacks.executarRetificar(acaoRetif, idProcesso, cfg);
    }

    if (n.includes('guardar dados') || n.includes('guardar partes') || n.includes('guardardados')) {
      return guardarDadosPartes(idProcesso, client);
    }
    if (n.includes('juizo 100 digital') || n.includes('100% digital') || n.includes('100 digital')) {
      const res = await alternarJuizoDigital(
        idProcesso,
        { somenteAtivar: n.includes(' on') || n.includes('ativar') },
        client,
      );
      return {
        ...res,
        acao: '100% Digital',
        escoposRefresh: res.alterado ? ['cabecalho', 'timeline'] : [],
      };
    }
    if (n.includes('abrir pjecalc') || n.includes('abrircalculos') || n.includes('abrir pje calc')) {
      return abrirPjeCalcProcesso(idProcesso, client, callbacks.origin);
    }
    if (n.includes('abrir pauta') || n.includes('abrirpauta') || n.includes('pauta audiencias')) {
      return abrirPautaProcesso(idProcesso, client, callbacks.origin);
    }
    if (n.includes('atualizacao rapida')) {
      return acionarAtualizacaoRapidaDom(idProcesso, client, callbacks.origin);
    }
    if (n.includes('argos poupa') || n.includes('reaproveitamento argos')) {
      return consultarArgosPoupaRapido(idProcesso, client);
    }
    if (n.includes('abrir bndt')) {
      return abrirBndtProcesso(idProcesso, client, callbacks.origin);
    }
    if (n.includes('incluir bndt')) {
      const res = await incluirBndt(idProcesso, client);
      return { ...res, acao: 'Incluir BNDT', escoposRefresh: ['cabecalho'] };
    }
    if (n.includes('excluir bndt')) {
      const res = await excluirBndt(idProcesso, client);
      return { ...res, acao: 'Excluir BNDT', escoposRefresh: ['cabecalho'] };
    }
    if (n.includes('remover sigilo')) {
      const res = await removerSigiloLote(idProcesso, undefined, client);
      return { ...res, acao: 'Remover Sigilo', escoposRefresh: ['timeline'] };
    }
    if (
      n.includes('aplicar sigilo') ||
      n.includes('sigilo visib') ||
      n.includes('sigilo + visib')
    ) {
      const res = await aplicarSigiloLote(
        idProcesso,
        undefined,
        { poloVisibilidade: 'ATIVO' },
        client,
      );
      return { ...res, acao: 'Aplicar Sigilo', escoposRefresh: ['timeline'] };
    }
    if (n.includes('cancelar conclusao')) {
      const res = await cancelarConclusao(idProcesso, client);
      return { ...res, acao: 'Cancelar Conclusão', escoposRefresh: ['tarefa'] };
    }
    if (n.includes('encerrar sobrest')) {
      return encerrarSobrestamento(idProcesso, {}, client);
    }
    if (n.includes('limpar gigs venc') || n.includes('excluir gigs venc')) {
      const res = await limparGigsVencidos(idProcesso, client);
      return { ...res, acao: 'Limpar GIGS Vencidos', escoposRefresh: ['gigsAtividades'] };
    }
    if (n.includes('limpar gigs')) {
      const res = await limparGigsPorUsuario(
        idProcesso,
        typeof cfg.usuario === 'string' ? cfg.usuario : undefined,
        client,
      );
      return {
        ...res,
        acao: 'Limpar GIGS do Usuário',
        escoposRefresh: ['gigsAtividades', 'gigsComentarios', 'cabecalho'],
      };
    }
    if (n.includes('fechar prazos') || n.includes('fechar expedientes')) {
      const res = await fecharPrazosAbertos(idProcesso, client);
      return { ...res, acao: 'Fechar Prazos Abertos', escoposRefresh: ['timeline', 'tarefa'] };
    }
    if (
      n.includes('remessa 2') ||
      n.includes('remessa segundo grau') ||
      n.includes('remeter ao 2') ||
      n.includes('remeter 2')
    ) {
      const res = await prepararRemessaSegundoGrau(idProcesso, client, callbacks.origin);
      return {
        ...res,
        acao: 'Remessa 2º Grau',
        escoposRefresh: ['tarefa', 'timeline', 'cabecalho'],
      };
    }
    if (n.includes('remover chip prazo') || n.includes('limpar chip prazo')) {
      const res = await removerChipPorNome(
        idProcesso,
        'prazo vencido',
        { correspondencia: 'contem' },
        client,
      );
      return { ...res, acao: 'Remover Chip Prazo', escoposRefresh: ['cabecalho'] };
    }

    throw new Error(`Ação de ferramenta/variado não reconhecida: "${nomeBotaoDe(cfg) || n}"`);
  }

  throw new Error(`Tipo de ação desconhecido: ${tipo}`);
}

/**
 * Executa o pipeline de ondas 100% puro (sem tocar em DOM ou `window.open` na orquestração).
 * Retorna `{ resultados, ondas, escoposRefresh, urlConferenciaFinal, temFecharPagina, jaAtualizouTudo }`
 * para a camada de UI decidir o refresh parcial e eventual abertura de aba.
 */
export async function executarPipelineOndas(
  input: ExecutarPipelineOndasInput,
): Promise<ResultadoPipelineOndas> {
  const client = input.client ?? pjeClientPadrao;
  const callbacks: CallbacksPipelineOndas = {
    selecionarPdf: input.selecionarPdf,
    selecionarDestinatarios: input.selecionarDestinatarios,
    escolherModoModelo: input.escolherModoModelo,
    executarRetificar: input.executarRetificar,
    executarModulo: input.executarModulo,
    cepTrt: input.cepTrt,
    origin: input.origin,
  };

  const fila = expandirFilaVinculos(
    input.categoria,
    input.cfg,
    input.catalogo,
    input.limitePassos ?? 10,
  );
  const ondas = planejarOndas(fila);
  const executar =
    input.executor ?? ((passo, idProc) => executarPassoPadrao(passo, idProc, client, callbacks));

  const resultados: Array<ResultadoPassoPipeline | undefined> = new Array(fila.length);
  const escoposRefresh = new Set<EscopoRefreshPipeline>();
  const movimentosAdiadosPosAssinatura: string[] = [];
  let temFecharPagina = false;
  let jaAtualizouTudo = false;
  let urlConferenciaFinal: string | null = null;
  let tipoConferenciaFinal: string | null = null;
  let teveComunicacaoSemAssinar = false;
  let ultimaComunicacaoNome = '';
  let ultimaComunicacaoQtd = 0;

  for (const onda of ondas) {
    await Promise.all(
      onda.map(async ({ idx, passo }) => {
        const t0 = Date.now();
        input.onStep?.({ fase: 'inicio', idx: idx + 1, total: fila.length, passo });
        const tipoPassoAtual = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
        let res: ResultadoAcaoPipeline;

        if (tipoPassoAtual === 'movimento' && teveComunicacaoSemAssinar) {
          const destino = String(passo.cfg.destino ?? nomeBotaoDe(passo.cfg)).trim();
          if (ehDestinoAguardandoPrazo(destino)) {
            agendarMovimentoPosAssinaturaPec({
              idProcesso: input.idProcesso,
              destino,
              nomeAcao: ultimaComunicacaoNome || nomeBotaoDe(passo.cfg),
              quantidadeMinutas: ultimaComunicacaoQtd > 0 ? ultimaComunicacaoQtd : undefined,
            });
            movimentosAdiadosPosAssinatura.push(destino);
            res = {
              ok: true,
              adiadoPosAssinatura: true,
              destino,
              aviso: `Movimentação "${destino}" aguardando assinatura na aba Minutas.`,
              urlConferencia: montarUrlConferencia(
                `/pjekz/processo/${input.idProcesso}/comunicacoesprocessuais/minutas`,
                callbacks.origin,
              ),
            };
          } else {
            res = await executar(passo, input.idProcesso);
          }
        } else {
          res = await executar(passo, input.idProcesso);
        }

        const ms = Math.max(0, Date.now() - t0);
        resultados[idx] = { passo, res, ms };
        input.onStep?.({ fase: 'ok', idx: idx + 1, total: fila.length, passo, res, ms });
      }),
    );

    for (const { idx, passo } of onda) {
      const tipoPasso = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
      const res = resultados[idx]?.res;

      if (tipoPasso === 'comunicacao' || tipoPasso === 'pec') {
        if (!comunicacaoQuerAssinar(passo.cfg)) {
          teveComunicacaoSemAssinar = true;
          ultimaComunicacaoNome = nomeBotaoDe(passo.cfg);
          const qtd = Number((res as Record<string, unknown> | undefined)?.quantidade ?? 0);
          ultimaComunicacaoQtd = Number.isFinite(qtd) && qtd > 0 ? qtd : 0;
        }
      }

      if (res?.fecharPagina) {
        temFecharPagina = true;
      }
      if (res?.jaAtualizouTudo) {
        jaAtualizouTudo = true;
      }

      if (res?.urlConferencia) {
        urlConferenciaFinal = res.urlConferencia;
        tipoConferenciaFinal = tipoPasso;
      } else if (
        tipoPasso === 'movimento' &&
        (tipoConferenciaFinal === 'despacho' || tipoConferenciaFinal === 'peticao')
      ) {
        urlConferenciaFinal = null;
        tipoConferenciaFinal = null;
      }

      if (Array.isArray(res?.escoposRefresh)) {
        for (const esc of res.escoposRefresh) {
          escoposRefresh.add(esc);
        }
      }

      if (tipoPasso === 'anexar' || tipoPasso === 'comunicacao' || tipoPasso === 'pec') {
        escoposRefresh.add('timeline');
      } else if (tipoPasso === 'despacho' || tipoPasso === 'peticao') {
        escoposRefresh.add('timeline');
        escoposRefresh.add('tarefa');
      } else if (tipoPasso === 'movimento') {
        escoposRefresh.add('tarefa');
      } else if (tipoPasso === 'autogigs' || tipoPasso === 'gigs') {
        const tGigs = normalizarCompacto(passo.cfg.tipo);
        if (tGigs === 'comentario') {
          escoposRefresh.add('gigsComentarios');
        } else if (tGigs === 'lembrete') {
          if (passo.cfg.salvar === undefined || interpretarSim(passo.cfg.salvar)) {
            escoposRefresh.add('cabecalho');
          }
        } else {
          escoposRefresh.add('gigsAtividades');
        }
      } else if (tipoPasso === 'variados' || tipoPasso === 'ferramentas' || tipoPasso === 'outros') {
        const nVar = normalizarIdentificadorVariado(passo.cfg);
        if (nVar.includes('fechar pagina')) {
          temFecharPagina = true;
        } else if (nVar.includes('atualizar pagina')) {
          escoposRefresh.add('timeline');
          escoposRefresh.add('gigsAtividades');
          escoposRefresh.add('gigsComentarios');
          escoposRefresh.add('tarefa');
        } else if (nVar.includes('atualizar timeline') || nVar.includes('limpar rascunho')) {
          escoposRefresh.add('timeline');
        } else if (
          nVar.includes('aplicar sigilo') ||
          nVar.includes('sigilo visib') ||
          nVar.includes('remover sigilo')
        ) {
          escoposRefresh.add('timeline');
        } else if (
          nVar.includes('incluir bndt') ||
          nVar.includes('excluir bndt') ||
          nVar.includes('remover chip prazo') ||
          nVar.includes('limpar chip prazo')
        ) {
          escoposRefresh.add('cabecalho');
        } else if (
          nVar.includes('juizo 100 digital') ||
          nVar.includes('100% digital') ||
          nVar.includes('100 digital')
        ) {
          escoposRefresh.add('cabecalho');
          escoposRefresh.add('timeline');
        } else if (nVar.includes('cancelar conclusao')) {
          escoposRefresh.add('tarefa');
        } else if (nVar.includes('encerrar sobrest')) {
          escoposRefresh.add('tarefa');
          escoposRefresh.add('timeline');
        } else if (nVar.includes('fechar prazos') || nVar.includes('fechar expedientes')) {
          escoposRefresh.add('timeline');
          escoposRefresh.add('tarefa');
        } else if (nVar.includes('limpar gigs venc') || nVar.includes('excluir gigs venc')) {
          escoposRefresh.add('gigsAtividades');
        } else if (nVar.includes('limpar gigs')) {
          escoposRefresh.add('gigsAtividades');
          escoposRefresh.add('gigsComentarios');
          escoposRefresh.add('cabecalho');
        }
      }
    }
  }

  return {
    resultados: resultados.filter((r): r is ResultadoPassoPipeline => r !== undefined),
    ondas,
    escoposRefresh: temFecharPagina || jaAtualizouTudo ? [] : Array.from(escoposRefresh),
    urlConferenciaFinal: temFecharPagina ? null : urlConferenciaFinal,
    temFecharPagina,
    jaAtualizouTudo,
    ...(movimentosAdiadosPosAssinatura.length > 0 ? { movimentosAdiadosPosAssinatura } : {}),
  };
}
