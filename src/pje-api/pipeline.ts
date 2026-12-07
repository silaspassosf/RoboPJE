import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { executarAnexarHtml, executarAnexarPdf } from '@/pje-api/anexar';
import { executarDespacho } from '@/pje-api/despacho';
import { criarComentarioGigs, criarPostit } from '@/pje-api/gigs';
import { obterTarefaMaisRecente, transitarTarefa } from '@/pje-api/movimentos';
import { executarComunicacaoPec } from '@/pje-api/pec';
import { interpretarSim, normalizarCompacto } from '@/pje-api/processo';
import {
  alternarJuizoDigital,
  cancelarConclusao,
  encerrarSobrestamento,
  excluirBndt,
  fecharPrazosAbertos,
  incluirBndt,
  limparGigsPorUsuario,
  limparGigsVencidos,
  removerChipPorNome,
} from '@/pje-api/variados';

export type EscopoRefreshPipeline =
  | 'timeline'
  | 'cabecalho'
  | 'tarefa'
  | 'gigsAtividades'
  | 'gigsComentarios';

export type RecursoOnda = 'gigs' | 'anexar' | 'comunicacao' | 'jbpm' | 'barreira';

export interface ConfigAcaoPipeline {
  id?: string;
  nm_botao?: string;
  nome?: string;
  acaoTipo?: string;
  tipo?: string;
  salvar?: string | boolean;
  vinculo?: string;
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

export interface ExecutarPipelineOndasInput {
  idProcesso: number;
  categoria: string;
  cfg: ConfigAcaoPipeline;
  catalogo?: CatalogoPipeline | null;
  limitePassos?: number;
  executor?: ExecutorPassoPipeline;
  onStep?: (ev: EventoPassoPipeline) => void;
  client?: PjeApiClient;
}

export interface ResultadoPipelineOndas {  resultados: ResultadoPassoPipeline[];
  ondas: OndaPipeline[];
  escoposRefresh: EscopoRefreshPipeline[];
  urlConferenciaFinal: string | null;
  temFecharPagina: boolean;
  jaAtualizouTudo: boolean;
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

export function acharAcaoNoCatalogo(
  catalogo: CatalogoPipeline | null | undefined,
  tipoVinculo: string,
  nomeBotao: string,
): PassoPipeline | null {
  const t = normalizarCompacto(tipoVinculo);
  const alvo = normalizarCompacto(nomeBotao);

  if (t.includes('variado') || t.includes('atualizar pagina') || t.includes('fechar pagina')) {
    return {
      categoria: 'variados',
      cfg: { nm_botao: nomeBotao, acaoTipo: 'variados' },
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
  return hitGlobal ? { categoria: hitGlobal.categoria, cfg: hitGlobal.cfg } : null;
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
 * - `variados`, `ferramentas` e `lembrete` não-salvo formam barreira sequencial.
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
): Promise<ResultadoAcaoPipeline> {
  const tipo = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
  const cfg = passo.cfg;

  if (tipo === 'anexar') {
    const ehPdf =
      normalizarCompacto(cfg.modo) === 'pdf' ||
      normalizarCompacto(cfg.tipoArquivo) === 'pdf' ||
      normalizarCompacto(cfg.modelo) === 'pdf';
    if (ehPdf) {
      return executarAnexarPdf(
        {
          idProcesso,
          conteudoBase64: String(cfg.conteudoBase64 ?? ''),
          nomeArquivo: typeof cfg.nomeArquivo === 'string' ? cfg.nomeArquivo : undefined,
          tamanho: typeof cfg.tamanho === 'number' ? cfg.tamanho : undefined,
          tipo: typeof cfg.tipo === 'string' ? cfg.tipo : undefined,
          descricao: typeof cfg.descricao === 'string' ? cfg.descricao : undefined,
          sigilo: cfg.sigilo as string | boolean | undefined,
          assinar: cfg.assinar as string | boolean | undefined,
          abrirAba: typeof cfg.abrirAba === 'boolean' ? cfg.abrirAba : undefined,
        },
        client,
      );
    }
    return executarAnexarHtml(
      {
        idProcesso,
        tipo: typeof cfg.tipo === 'string' ? cfg.tipo : undefined,
        modelo: typeof cfg.modelo === 'string' ? cfg.modelo : undefined,
        htmlConteudo: typeof cfg.htmlConteudo === 'string' ? cfg.htmlConteudo : undefined,
        descricao: typeof cfg.descricao === 'string' ? cfg.descricao : undefined,
        sigilo: cfg.sigilo as string | boolean | undefined,
        assinar: cfg.assinar as string | boolean | undefined,
        abrirAba: typeof cfg.abrirAba === 'boolean' ? cfg.abrirAba : undefined,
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
        assinar: cfg.assinar as string | boolean | undefined,
        semConclusao: cfg.semConclusao as string | boolean | undefined,
        comandosEspeciais:
          typeof cfg.comandosEspeciais === 'string' ? cfg.comandosEspeciais : undefined,
        abrirConferencia: cfg.abrirConferencia as '' | 'sim' | 'nao' | boolean | undefined,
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
        comandosEspeciais:
          typeof cfg.comandosEspeciais === 'string' ? cfg.comandosEspeciais : undefined,
        nomeBotao: nomeBotaoDe(cfg),
      },
      client,
    );
  }

  if (tipo === 'autogigs' || tipo === 'gigs') {
    const tipoGigs = normalizarCompacto(cfg.tipo);
    if (tipoGigs === 'lembrete') {
      const titulo = String(cfg.tipo_atividade ?? nomeBotaoDe(cfg) ?? 'Lembrete').trim();
      const texto = String(cfg.observacao ?? '').trim();
      const res = await criarPostit({ idProcesso, titulo, texto }, client);
      return { ok: true, tipo: 'lembrete', id: res.id, titulo };
    }
    if (tipoGigs === 'comentario') {
      const res = await criarComentarioGigs(
        {
          idProcesso,
          descricao: String(cfg.observacao ?? ''),
          visibilidade: (cfg.prazo as 'local' | 'restrita' | 'global' | undefined) ?? 'local',
        },
        client,
      );
      return { ok: true, tipo: 'comentario', data: res };
    }
    throw new Error(`Tipo GIGS "${tipoGigs || 'desconhecido'}" requer executor dedicado no pipeline`);
  }

  if (tipo === 'movimento') {
    const destino = String(cfg.destino ?? nomeBotaoDe(cfg));
    const atual = await obterTarefaMaisRecente(idProcesso, client);
    if (!atual) throw new Error('Tarefa atual não encontrada');
    const nova = await transitarTarefa(idProcesso, atual.idTarefa, destino, client);
    return { ok: true, de: atual.nomeTarefa, para: nova?.nomeTarefa ?? destino };
  }

  if (tipo === 'variados' || tipo === 'ferramentas' || tipo === 'outros') {
    const n = normalizarCompacto(cfg.id ?? nomeBotaoDe(cfg));
    if (n.includes('juizo 100 digital') || n.includes('100% digital') || n.includes('100 digital')) {
      return alternarJuizoDigital(
        idProcesso,
        { somenteAtivar: n.includes(' on') || n.includes('ativar') },
        client,
      );
    }
    if (n.includes('incluir bndt')) return incluirBndt(idProcesso, client);
    if (n.includes('excluir bndt')) return excluirBndt(idProcesso, client);
    if (n.includes('cancelar conclusao')) return cancelarConclusao(idProcesso, client);
    if (n.includes('encerrar sobrestamento')) return encerrarSobrestamento(idProcesso, {}, client);
    if (n.includes('limpar gigs vencidos') || n.includes('excluir gigs vencidos')) {
      return limparGigsVencidos(idProcesso, client);
    }
    if (n.includes('limpar gigs')) {
      return limparGigsPorUsuario(
        idProcesso,
        typeof cfg.usuario === 'string' ? cfg.usuario : undefined,
        client,
      );
    }
    if (n.includes('fechar prazos abertos') || n.includes('fechar expedientes')) {
      return fecharPrazosAbertos(idProcesso, client);
    }
    if (n.includes('remover chip prazo') || n.includes('limpar chip prazo')) {
      return removerChipPorNome(idProcesso, 'prazo vencido', { correspondencia: 'contem' }, client);
    }
    return { ok: true, acao: nomeBotaoDe(cfg), aviso: `Ação de UI/variado delegada: ${nomeBotaoDe(cfg)}` };
  }

  throw new Error(`Tipo de ação desconhecido: ${tipo}`);
}

/**
 * Executa o pipeline de ondas 100% puro (sem tocar em DOM ou `window.open`).
 * Retorna `{ resultados, ondas, escoposRefresh, urlConferenciaFinal, temFecharPagina, jaAtualizouTudo }`
 * para a camada de UI decidir o refresh parcial e eventual abertura de aba.
 */
export async function executarPipelineOndas(
  input: ExecutarPipelineOndasInput,
): Promise<ResultadoPipelineOndas> {
  const client = input.client ?? pjeClientPadrao;
  const fila = expandirFilaVinculos(
    input.categoria,
    input.cfg,
    input.catalogo,
    input.limitePassos ?? 10,
  );
  const ondas = planejarOndas(fila);
  const executar = input.executor ?? ((passo, idProc) => executarPassoPadrao(passo, idProc, client));

  const resultados: Array<ResultadoPassoPipeline | undefined> = new Array(fila.length);
  const escoposRefresh = new Set<EscopoRefreshPipeline>();
  let temFecharPagina = false;
  let jaAtualizouTudo = false;
  let urlConferenciaFinal: string | null = null;
  let tipoConferenciaFinal: string | null = null;

  for (const onda of ondas) {
    await Promise.all(
      onda.map(async ({ idx, passo }) => {
        const t0 = Date.now();
        input.onStep?.({ fase: 'inicio', idx: idx + 1, total: fila.length, passo });
        const res = await executar(passo, input.idProcesso);
        const ms = Math.max(0, Date.now() - t0);
        resultados[idx] = { passo, res, ms };
        input.onStep?.({ fase: 'ok', idx: idx + 1, total: fila.length, passo, res, ms });
      }),
    );

    for (const { idx, passo } of onda) {
      const tipoPasso = normalizarCompacto(passo.cfg.acaoTipo ?? passo.categoria);
      const res = resultados[idx]?.res;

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
      } else if (tipoPasso === 'variados' || tipoPasso === 'ferramentas') {
        const nVar = normalizarCompacto(passo.cfg.id ?? nomeBotaoDe(passo.cfg));
        if (nVar.includes('fechar pagina')) {
          temFecharPagina = true;
        } else if (nVar.includes('atualizar pagina')) {
          jaAtualizouTudo = true;
        } else if (nVar.includes('aplicar sigilo') || nVar.includes('remover sigilo')) {
          escoposRefresh.add('timeline');
        } else if (nVar.includes('incluir bndt') || nVar.includes('excluir bndt')) {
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
  };
}
