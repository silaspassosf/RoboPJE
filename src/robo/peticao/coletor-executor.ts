import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { lerConteudoDocumentoPjeApi } from '@/core/docs/leitor-pdf-doc';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import {
  acharAcaoNoCatalogo,
  executarPipelineOndas,
  montarCatalogoPipeline,
  resolverAcaoCatalogoFlexivel,
} from '@/pje-api/pipeline';
import {
  TimelineItem,
  obterFaseProcesso,
  obterPartesPorPolo,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  CAMPOS_ALVO,
  CampoAlvoPeticao,
  CombinadorLogico,
  CondicaoAnalise,
  CondicaoSimples,
  ContextoPeticao,
  GRUPOS_PETICAO,
  GrupoPeticaoId,
  MetaNecessariaAnalise,
  OPERADORES_NUM,
  OPERADORES_TEXTO,
  OperadorCondicao,
  PartesContextoPeticao,
  REGRAS_PRONTAS_PETICAO,
  RegraPeticao,
  TimelineDocPeticao,
  analisePrecisaMeta,
  avaliarAnalise,
  descreverAnalise,
  extrairNomeAssinante,
  extrairPoloPeticao,
  normPeticao,
  obterRegraPorId,
} from './regras';

export const CHAVE_REGRAS_PETICAO_USUARIO = 'pjeactions_robo_peticao_regras_v1';

const MODAL_GERENCIAR_PET_ID = 'pjeactions-robo-peticao-modal';
const MODAL_EDITAR_PET_ID = 'pjeactions-robo-peticao-editor-modal';

const DOCS_INTERNOS_JUIZO = [
  'despacho',
  'decisao',
  'sentenca',
  'certidao',
  'intimacao',
  'notificacao',
  'alvara',
  'mandado',
  'ata de audiencia',
  'ata da audiencia',
  'conclusao',
  'oficio',
  'edital',
  'carta',
  'expediente',
  'ato ordinatorio',
  'termo',
] as const;

export type GrupoPeticaoEditavel = GrupoPeticaoId | 'personalizada';

export interface RegraPeticaoUsuario {
  id: string;
  grupo: GrupoPeticaoEditavel;
  nome: string;
  ativa: boolean;
  analise: BlocoAnalise;
  acoes: AcaoRegraPeticao[];
}

export interface LeituraUltimaPeticao extends ContextoPeticao {
  encontrada: boolean;
  idDoc?: number;
  idUnicoDocumento?: string;
  data?: string;
  preview?: string;
  resumo: string;
}

export interface AcaoExecucaoRef {
  origem?: 'actions' | 'modulo';
  id?: string;
  categoria?: string;
  nome: string;
}

export type ExecutorAcaoNome = (
  acao: AcaoExecucaoRef,
  ctx: { idProcesso: number; leitura?: LeituraUltimaPeticao },
) => Promise<unknown>;

export interface ResultadoAcaoPeticaoExecutada {
  acao: string;
  id?: string;
  ok: boolean;
  resultado?: unknown;
  erro?: string;
}

export interface ResultadoRotinaPeticaoCompleta {
  ok: boolean;
  executada: boolean;
  casou: boolean;
  regra: RegraPeticaoUsuario | RegraPeticao | null;
  acoes: AcaoRegraPeticao[];
  resultadosAcoes: ResultadoAcaoPeticaoExecutada[];
  leitura?: LeituraUltimaPeticao;
  motivo?: string;
  erro?: string;
  resumo: string;
}

export interface ExecutarRotinaPeticaoOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  grupo?: GrupoPeticaoEditavel | 'todos';
  catalogo?: readonly (RegraPeticao | RegraPeticaoUsuario)[];
  manual?: boolean;
}

export interface AbrirModalGerenciarPeticaoOptions {
  shadowRoot?: ShadowRoot;
  idProcesso?: number | null;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  onChanged?: (regras: RegraPeticaoUsuario[]) => void;
}

/**
 * Baixa e extrai texto de documento do PJe (HTML ou PDF via `pdfjsLib` até `maxPaginas`),
 * delegando ao leitor compartilhado `lerConteudoDocumentoPjeApi`.
 */
export async function extrairTextoDocumentoApi(
  idProcesso: number,
  idDoc: number | string,
  client: PjeApiClient = pjeClientPadrao,
  maxPaginas = 5,
): Promise<string> {
  if (!idProcesso || !idDoc) return '';
  const res = await lerConteudoDocumentoPjeApi(idProcesso, idDoc, {
    client,
    maxPaginas: Math.max(1, maxPaginas),
  });
  return res.texto.replace(/\s+/g, ' ').trim();
}

function ehDocumentoInternoJuizo(doc: TimelineItem): boolean {
  const tipo = normPeticao(doc.tipo ?? (doc.tipoDocumento as string | undefined) ?? '');
  const titulo = normPeticao(doc.titulo ?? doc.descricao ?? '');
  if (!tipo && !titulo) return false;
  return DOCS_INTERNOS_JUIZO.some((p) => tipo.startsWith(p) || tipo === p);
}

function detectarEhPerito(doc: TimelineItem): boolean {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.ehPerito === true || doc.perito === true) return true;
  const campos = [
    doc.papelUsuario,
    doc.tipoUsuario,
    doc.perfilUsuario,
    doc.nomeUsuario,
    doc.criador,
    doc.signatario,
    doc.tipo,
    doc.tipoDocumento,
    doc.titulo,
    doc.descricao,
  ];
  return campos.some((v) => normPeticao(v).includes('perito'));
}

function tipoAtoJudicialDoc(doc: TimelineItem | TimelineDocPeticao): string {
  const t = normPeticao(doc.tipo ?? doc.tipoDocumento ?? doc.titulo ?? '');
  if (t.startsWith('sentenca')) return 'sentenca';
  if (t.startsWith('decisao')) return 'decisao';
  if (t.startsWith('despacho')) return 'despacho';
  return '';
}

/**
 * Busca timeline (`/timeline`), encontra a última petição (ignorando documentos internos do juízo)
 * e extrai o texto via HTML ou PDF (`pdfjsLib` até 5 páginas via `/documentos/id/{idDoc}/conteudo`).
 */
export async function lerUltimaPeticao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LeituraUltimaPeticao> {
  const tl = await obterTimelineCacheada(
    idProcesso,
    {
      buscarDocumentos: true,
      buscarMovimentos: false,
      somenteDocumentosAssinados: false,
      forcarAtualizacao: true,
    },
    client,
  ).catch(() => [] as TimelineItem[]);

  const docs: TimelineItem[] = [];
  for (const item of tl) {
    if (item && (item.id || item.idDocumento)) {
      docs.push(item);
    }
  }

  const pet = docs.find((d) => !ehDocumentoInternoJuizo(d)) ?? docs[0] ?? null;
  if (!pet) {
    return {
      encontrada: false,
      texto: '',
      textoConteudo: '',
      tipo: '',
      titulo: '',
      descricao: '',
      ehPerito: false,
      timelineDocs: docs as unknown as TimelineDocPeticao[],
      resumo: 'Nenhuma petição encontrada na timeline',
    };
  }

  const idDoc = Number(pet.id ?? pet.idDocumento ?? 0) || undefined;
  const idUnico = String(pet.idUnicoDocumento ?? pet.numeroDocumento ?? idDoc ?? '');
  const tipo = String(pet.tipo ?? pet.tipoDocumento ?? 'Documento');
  const titulo = String(pet.titulo ?? pet.descricao ?? '');
  const data = String(pet.data ?? pet.dataJuntada ?? pet.dataInclusao ?? '');
  const ehPerito = detectarEhPerito(pet);
  const polo = String(pet.tipoPolo ?? pet.polo ?? '').trim() || undefined;
  const textoConteudo = idDoc ? await extrairTextoDocumentoApi(idProcesso, idDoc, client, 5) : '';
  const textoCompleto = `${tipo} ${titulo} ${textoConteudo}`.trim();

  return {
    encontrada: true,
    idDoc,
    idUnicoDocumento: idUnico,
    tipo,
    titulo,
    descricao: titulo,
    data,
    ehPerito,
    polo,
    tipoPolo: polo,
    textoConteudo,
    texto: textoCompleto,
    assinante: extrairNomeAssinante(textoConteudo),
    timelineDocs: docs as unknown as TimelineDocPeticao[],
    preview: textoConteudo.slice(0, 160),
    resumo: `${tipo}${titulo ? ` — ${titulo}` : ''} (Id ${idUnico})`,
  };
}

export async function lerPartesContextoPeticao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesContextoPeticao> {
  const partesPolo = await obterPartesPorPolo(idProcesso, client).catch(() => ({
    ativo: [],
    passivo: [],
    terceiros: [],
    todas: [],
  }));
  const autores = partesPolo.ativo as Array<Record<string, unknown>>;
  const reus = partesPolo.passivo as Array<Record<string, unknown>>;
  const terceiros = partesPolo.terceiros as Array<Record<string, unknown>>;

  const advogados: string[] = [];
  for (const p of [...autores, ...reus]) {
    const reps = Array.isArray(p?.representantes)
      ? (p.representantes as Array<Record<string, unknown>>)
      : [];
    for (const rep of reps) {
      if (rep?.nome) advogados.push(String(rep.nome).trim());
    }
  }

  const reuTemAdvogado = reus.some(
    (r) =>
      Array.isArray(r?.representantes) &&
      (r.representantes as Array<Record<string, unknown>>).some((rep) => Boolean(String(rep?.nome ?? '').trim())),
  );

  const textoTerceiros = terceiros
    .map((t) => `${String(t?.nome ?? '')} ${String(t?.tipo ?? '')} ${String(t?.papel ?? '')}`.trim())
    .join(' | ');
  const textoTodasPartes = [...autores, ...reus, ...terceiros]
    .map((p) => `${String(p?.nome ?? '')} ${String(p?.tipo ?? '')}`.trim())
    .join(' | ');

  return {
    reus,
    reuTemAdvogado,
    textoTerceiros,
    textoTodasPartes,
    advogados,
  };
}

export function combinarMetasAnalise(
  regras: readonly { analise?: BlocoAnalise | null }[],
): MetaNecessariaAnalise {
  const res: MetaNecessariaAnalise = {
    fase: false,
    tarefa: false,
    partes: false,
    timeline: false,
    atosJudiciais: {},
  };
  for (const reg of regras) {
    if (!reg?.analise) continue;
    const m = analisePrecisaMeta(reg.analise);
    res.fase = res.fase || m.fase;
    res.tarefa = res.tarefa || m.tarefa;
    res.partes = res.partes || m.partes;
    res.timeline = res.timeline || m.timeline;
    for (const [k, q] of Object.entries(m.atosJudiciais)) {
      res.atosJudiciais[k] = Math.max(res.atosJudiciais[k] ?? 0, q);
    }
  }
  return res;
}

/**
 * Coleta sob demanda `fase`, `tarefa`, `partes`, `timeline` e `atosJudiciais`
 * com base na necessidade real das regras avaliadas (paridade com `_enriquecerContextoPeticao`).
 */
export async function _enriquecerContextoPeticao(
  idProcesso: number,
  base: ContextoPeticao,
  client: PjeApiClient = pjeClientPadrao,
  meta?: MetaNecessariaAnalise,
): Promise<ContextoPeticao> {
  const ctx: ContextoPeticao = { ...base };
  const metaEfetiva: MetaNecessariaAnalise = meta ?? {
    fase: true,
    tarefa: true,
    partes: true,
    timeline: true,
    atosJudiciais: { despacho: 1, sentenca: 1, decisao: 1 },
  };

  const promessas: Array<Promise<void>> = [];

  if (metaEfetiva.tarefa) {
    promessas.push(
      obterTarefaMaisRecente(idProcesso, client)
        .then((t) => {
          if (t?.nomeTarefa) ctx.tarefa = t.nomeTarefa;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.fase || metaEfetiva.tarefa) {
    promessas.push(
      obterFaseProcesso(idProcesso, client)
        .then((f) => {
          if (f && f !== 'todas') ctx.fase = f;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.partes) {
    promessas.push(
      lerPartesContextoPeticao(idProcesso, client)
        .then((p) => {
          ctx.partes = p;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  await Promise.all(promessas);

  if (metaEfetiva.timeline) {
    let docs = Array.isArray(ctx.timelineDocs) ? (ctx.timelineDocs as unknown as TimelineItem[]) : [];
    if (!docs.length) {
      docs = await obterTimelineCacheada(
        idProcesso,
        { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
        client,
      ).catch(() => [] as TimelineItem[]);
      ctx.timelineDocs = docs as unknown as TimelineDocPeticao[];
    }

    const ultAtoDoc = docs.find((d) => Boolean(tipoAtoJudicialDoc(d)));
    if (ultAtoDoc) {
      ctx.ultimoAtoJudicial = { tipo: tipoAtoJudicialDoc(ultAtoDoc) };
    }

    const pedidos = metaEfetiva.atosJudiciais ?? {};
    const textosAtos: Record<string, string[]> = {};
    const cacheTextoDoc = new Map<number, string>();

    const lerDoc = async (doc: TimelineItem): Promise<string> => {
      const idD = Number(doc.id ?? doc.idDocumento ?? 0);
      if (!idD) return '';
      const hit = cacheTextoDoc.get(idD);
      if (hit !== undefined) return hit;
      const txt = await extrairTextoDocumentoApi(idProcesso, idD, client, 5).catch(() => '');
      cacheTextoDoc.set(idD, txt);
      return txt;
    };

    for (const [tipoPedido, qtd] of Object.entries(pedidos)) {
      const filtrados = docs
        .filter((d) => {
          const ta = tipoAtoJudicialDoc(d);
          if (!ta) return false;
          return tipoPedido === 'qualquer' ? true : ta === tipoPedido;
        })
        .slice(0, Math.max(1, qtd));

      const textos: string[] = [];
      for (const d of filtrados) {
        textos.push(await lerDoc(d));
      }
      textosAtos[tipoPedido] = textos;
    }
    ctx.textosAtosJudiciais = textosAtos;
  }

  const poloResolvido = extrairPoloPeticao(ctx);
  if (poloResolvido) {
    ctx.polo = poloResolvido;
  }

  return ctx;
}

export const enriquecerContextoPeticao = _enriquecerContextoPeticao;

// ── Persistência editável das regras da Rotina Petição ───────────────────────

function converterCatalogoPadraoParaUsuario(): RegraPeticaoUsuario[] {
  return REGRAS_PRONTAS_PETICAO.map((rg) => ({
    id: rg.id,
    grupo: rg.grupo,
    nome: rg.nome,
    ativa: true,
    analise: JSON.parse(JSON.stringify(rg.analise)) as BlocoAnalise,
    acoes: rg.acoes.map((a) => ({ ...a })),
  }));
}

export function carregarRegrasPeticaoUsuario(): RegraPeticaoUsuario[] {
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_REGRAS_PETICAO_USUARIO);
    if (raw) {
      const arr = JSON.parse(raw) as unknown;
      if (Array.isArray(arr)) {
        return arr
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((x) => {
            const analiseBruta =
              (x.analise as BlocoAnalise | undefined) ??
              ((x.etapa2 as { analise?: BlocoAnalise } | undefined)?.analise) ??
              { combinador: 'E', condicoes: [] };
            return {
              id: String(x.id ?? `pet_${Date.now().toString(36)}`),
              grupo: (String(x.grupo ?? 'analise') as GrupoPeticaoEditavel) || 'analise',
              nome: String(x.nome ?? x.id ?? 'Regra Petição'),
              ativa: x.ativa !== false,
              analise: analiseBruta,
              acoes: Array.isArray(x.acoes) ? (x.acoes as AcaoRegraPeticao[]) : [],
            };
          });
      }
    }
  } catch {
    // Fallback para catálogo padrão
  }
  const padrao = converterCatalogoPadraoParaUsuario();
  salvarRegrasPeticaoUsuario(padrao);
  return padrao;
}

export function salvarRegrasPeticaoUsuario(lista: readonly RegraPeticaoUsuario[]): void {
  try {
    globalThis.localStorage?.setItem(
      CHAVE_REGRAS_PETICAO_USUARIO,
      JSON.stringify(Array.isArray(lista) ? lista : []),
    );
  } catch {
    // silencioso
  }
}

export function resetarRegrasPeticaoUsuario(): RegraPeticaoUsuario[] {
  const padrao = converterCatalogoPadraoParaUsuario();
  salvarRegrasPeticaoUsuario(padrao);
  return padrao;
}

// ── Executor padrão de ações do catálogo (via executarPipelineOndas) ─────────

function executarModuloPorId(idModulo: string): boolean {
  const w = globalThis as unknown as Record<string, unknown>;
  switch (idModulo) {
    case 'mod_check':
      if (typeof w.executarCheck === 'function') {
        (w.executarCheck as () => void)();
        return true;
      }
      return false;
    case 'mod_edital':
      if (typeof w.executarEdital === 'function') {
        (w.executarEdital as () => void)();
        return true;
      }
      return false;
    case 'mod_simba':
      if (typeof w.executarSimba === 'function') {
        (w.executarSimba as () => void)();
        return true;
      }
      return false;
    case 'mod_infojud':
      if (typeof w.executarInfojudDetalhe === 'function') {
        (w.executarInfojudDetalhe as () => void)();
        return true;
      }
      return false;
    case 'mod_sisb_extrair':
      if (typeof w.executarSisbajudPJe === 'function') {
        (w.executarSisbajudPJe as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_nova':
      if (typeof w.executarArgos === 'function') {
        (w.executarArgos as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_poupa':
      if (typeof w.executarArgosPoupa === 'function') {
        (w.executarArgosPoupa as () => void)();
        return true;
      }
      return false;
    default:
      return false;
  }
}

/**
 * Cria um `ExecutorAcaoNome` real que resolve a ação no catálogo de botões do usuário
 * e a executa via `executarPipelineOndas` (100% API REST).
 */
export function criarExecutorAcaoCatalogo(
  client: PjeApiClient = pjeClientPadrao,
  gruposFornecidos?: readonly GrupoAcoes[],
): ExecutorAcaoNome {
  return async (acao, ctx) => {
    if (acao.origem === 'modulo' && acao.id) {
      if (executarModuloPorId(acao.id)) {
        return { ok: true, modulo: acao.id };
      }
      throw new Error(`Módulo "${acao.nome || acao.id}" indisponível neste contexto`);
    }

    const grupos = gruposFornecidos ?? carregarCatalogoUsuario();
    const catalogo = montarCatalogoPipeline(grupos);
    const acaoObj = acao as unknown as Record<string, unknown>;
    const tipoAcao =
      typeof acaoObj.tipoAcao === 'string'
        ? acaoObj.tipoAcao
        : acao.categoria ??
          (acao.id && acao.id.includes('::') ? acao.id.split('::')[0] ?? '' : '');
    const modelo = typeof acaoObj.modelo === 'string' ? acaoObj.modelo : undefined;

    const itemFlex = resolverAcaoCatalogoFlexivel(grupos, {
      id: acao.id,
      tipoAcao,
      nome: acao.nome,
      modelo,
    });
    if (itemFlex) {
      return executarPipelineOndas({
        idProcesso: ctx.idProcesso,
        categoria: itemFlex.categoria,
        cfg: {
          id: itemFlex.id,
          nm_botao: itemFlex.nome,
          nome: itemFlex.nome,
          acaoTipo: itemFlex.categoria,
          abrirConferencia: itemFlex.abrirConferencia,
          vinculo: itemFlex.vinculo,
          ...itemFlex.payload,
        },
        catalogo,
        client,
      });
    }

    const encontrada = acharAcaoNoCatalogo(catalogo, tipoAcao, acao.nome);
    if (!encontrada) {
      throw new Error(
        `Ação "${acao.nome}"${modelo ? ` [modelo: ${modelo}]` : ''} não encontrada no catálogo`,
      );
    }

    return executarPipelineOndas({
      idProcesso: ctx.idProcesso,
      categoria: encontrada.categoria,
      cfg: encontrada.cfg,
      catalogo,
      client,
    });
  };
}

/**
 * Coleta última petição + metadados necessários para todas as regras ativas.
 */
export async function coletarContextoPeticaoPadrao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  regras?: readonly (RegraPeticao | RegraPeticaoUsuario)[],
): Promise<LeituraUltimaPeticao> {
  const leitura = await lerUltimaPeticao(idProcesso, client);
  if (!leitura.encontrada) return leitura;
  const listaRegras = regras ?? carregarRegrasPeticaoUsuario().filter((r) => r.ativa !== false);
  const meta = combinarMetasAnalise(listaRegras);
  const enriquecido = await _enriquecerContextoPeticao(idProcesso, leitura, client, meta);
  return {
    ...leitura,
    ...enriquecido,
  };
}

/**
 * Executa a rotina completa de Petição:
 * 1) Lê a última petição da timeline (HTML ou PDF via `pdfjsLib` até 5 págs)
 * 2) Enriquece contexto sob demanda (fase, tarefa, partes, timeline, atos judiciais)
 * 3) Avalia as regras ativas em ordem
 * 4) **Executa de fato todas as ações da regra casada** via `executarAcaoNome`
 */
export async function executarRotinaPeticaoCompleta(
  opts: ExecutarRotinaPeticaoOptions,
): Promise<ResultadoRotinaPeticaoCompleta> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    return {
      ok: false,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      erro: 'Processo não detectado em /detalhe',
      resumo: '[Petição erro] Processo não detectado',
    };
  }

  const baseRegras: RegraPeticaoUsuario[] = opts.catalogo
    ? opts.catalogo.map((r) => ({
        id: r.id,
        grupo: r.grupo,
        nome: r.nome,
        ativa: 'ativa' in r ? r.ativa !== false : true,
        analise: r.analise,
        acoes: r.acoes.map((a) => ({ ...a })),
      }))
    : carregarRegrasPeticaoUsuario();

  const regrasAtivas = baseRegras.filter((r) => {
    if (!r || r.ativa === false) return false;
    if (!opts.grupo || opts.grupo === 'todos') return true;
    return r.grupo === opts.grupo;
  });

  if (!regrasAtivas.length) {
    if (opts.manual) {
      mostrarToast('📄 Rotina Petição sem regras ativas.', { tipo: 'aviso', duracaoMs: 3200 });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      motivo: 'sem_regras_ativas',
      resumo: '[Petição] Nenhuma regra ativa configurada',
    };
  }

  if (opts.manual) {
    mostrarToast('⏳ [Rotina Petição] Lendo última petição...', { tipo: 'info', duracaoMs: 2200 });
  }

  const leitura = await lerUltimaPeticao(idProcesso, client);
  if (!leitura.encontrada) {
    if (opts.manual) {
      mostrarToast('📄 [Rotina Petição] Nenhuma petição encontrada na timeline.', {
        tipo: 'aviso',
        duracaoMs: 3600,
      });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura,
      motivo: 'sem_peticao',
      resumo: '[Petição] Nenhuma petição encontrada na timeline',
    };
  }

  const meta = combinarMetasAnalise(regrasAtivas);
  const ctxPet = await _enriquecerContextoPeticao(idProcesso, leitura, client, meta);

  let regraCasada: RegraPeticaoUsuario | null = null;
  for (const reg of regrasAtivas) {
    if (avaliarAnalise(ctxPet, reg.analise)) {
      regraCasada = reg;
      break;
    }
  }

  if (!regraCasada) {
    const msg = `📄 [Rotina Petição] Nenhuma regra casou (${leitura.resumo})`;
    if (opts.manual) mostrarToast(msg, { tipo: 'aviso', duracaoMs: 4200 });
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura,
      motivo: 'nenhuma_regra_casou',
      resumo: msg,
    };
  }

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const acoes = regraCasada.acoes.map((a) => ({ ...a }));
  const resultadosAcoes: ResultadoAcaoPeticaoExecutada[] = [];

  for (const acao of acoes) {
    try {
      const r = await executarAcao(acao, { idProcesso, leitura });
      resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: true, resultado: r });
    } catch (err) {
      const msgErr = err instanceof Error ? err.message : String(err);
      resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: false, erro: msgErr });
    }
  }

  const qtdOk = resultadosAcoes.filter((r) => r.ok).length;
  const todasOk = resultadosAcoes.every((r) => r.ok);
  const resumoFinal =
    `📄 [Petição → ${regraCasada.nome}] ${leitura.resumo}` +
    (acoes.length ? ` | Ações (${qtdOk}/${acoes.length}): ${acoes.map((a) => a.nome).join(' → ')}` : '');

  if (typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: todasOk ? 'sucesso' : 'aviso', duracaoMs: 5200 });
  }

  return {
    ok: todasOk,
    executada: resultadosAcoes.some((r) => r.ok) || acoes.length === 0,
    casou: true,
    regra: regraCasada,
    acoes,
    resultadosAcoes,
    leitura,
    erro: todasOk ? undefined : resultadosAcoes.find((r) => !r.ok)?.erro,
    resumo: resumoFinal,
  };
}

// ── Modal de Criação / Edição de Regra da Rotina Petição ─────────────────────

function listarAcoesCatalogoParaSelect(): Array<{ grupo: string; itens: AcaoRegraPeticao[] }> {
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
    if (itens.length) {
      out.push({ grupo: `${g.icone} ${g.nome}`, itens });
    }
  }
  return out;
}

function abrirSubModalEditarRegraPeticao(opts: {
  regra?: RegraPeticaoUsuario | null;
  raiz: ParentNode;
  onSalvar: (salva: RegraPeticaoUsuario) => void;
}): void {
  const existente =
    (opts.raiz instanceof ShadowRoot
      ? opts.raiz.getElementById(MODAL_EDITAR_PET_ID)
      : document.getElementById(MODAL_EDITAR_PET_ID));
  if (existente) existente.remove();

  const editando = Boolean(opts.regra);
  const base: RegraPeticaoUsuario = opts.regra
    ? (JSON.parse(JSON.stringify(opts.regra)) as RegraPeticaoUsuario)
    : {
        id: `pet_${Date.now().toString(36)}`,
        grupo: 'personalizada',
        nome: '',
        ativa: true,
        analise: { combinador: 'E', condicoes: [{ campo: 'texto', op: 'contem', valor: '' }] },
        acoes: [],
      };

  const condicoesState: CondicaoAnalise[] = base.analise.condicoes.length
    ? [...base.analise.condicoes]
    : [{ campo: 'texto', op: 'contem', valor: '' }];
  let combinadorState: CombinadorLogico = base.analise.combinador ?? 'E';
  const acoesState: AcaoRegraPeticao[] = base.acoes.map((a) => ({ ...a }));
  const catalogo = listarAcoesCatalogoParaSelect();

  const overlay = document.createElement('div');
  overlay.id = MODAL_EDITAR_PET_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.62);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:660px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.45);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;';
  const tit = document.createElement('div');
  tit.textContent = editando ? '📑 Editar Regra de Petição' : '📑 Nova Regra de Petição';
  tit.style.cssText = 'font:700 13.5px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;';
  hdr.append(tit, btnX);

  const body = document.createElement('div');
  body.style.cssText =
    'padding:12px 16px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;flex:1;font:12px system-ui;';

  // Nome + Grupo + Ativa
  const rowTopo = document.createElement('div');
  rowTopo.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';
  const inpNome = document.createElement('input');
  inpNome.type = 'text';
  inpNome.placeholder = 'Nome da regra (ex.: Análise: CENSEC sem CCS → Def CENSEC)';
  inpNome.value = base.nome;
  inpNome.style.cssText = 'flex:1;min-width:220px;padding:6px 9px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;';

  const selGrupo = document.createElement('select');
  selGrupo.style.cssText = 'padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;background:#fff;';
  for (const g of GRUPOS_PETICAO) {
    const o = document.createElement('option');
    o.value = g.id;
    o.textContent = `${g.icone} ${g.nome}`;
    if (base.grupo === g.id) o.selected = true;
    selGrupo.appendChild(o);
  }
  const oPers = document.createElement('option');
  oPers.value = 'personalizada';
  oPers.textContent = '✨ Personalizada';
  if (base.grupo === 'personalizada') oPers.selected = true;
  selGrupo.appendChild(oPers);

  const lblAtiva = document.createElement('label');
  lblAtiva.style.cssText = 'display:inline-flex;align-items:center;gap:5px;font:600 12px system-ui;cursor:pointer;';
  const cbAtiva = document.createElement('input');
  cbAtiva.type = 'checkbox';
  cbAtiva.checked = base.ativa !== false;
  lblAtiva.append(cbAtiva, 'Ativa');
  rowTopo.append(inpNome, selGrupo, lblAtiva);

  // Preset pronto
  const rowPreset = document.createElement('div');
  rowPreset.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selPreset = document.createElement('select');
  selPreset.style.cssText =
    'flex:1;padding:6px 8px;border:1px solid #93c5fd;border-radius:6px;font-size:11.5px;background:#eff6ff;color:#1e3a8a;';
  const oVazio = document.createElement('option');
  oVazio.value = '';
  oVazio.textContent = '✨ Carregar regra pronta como base (opcional)...';
  selPreset.appendChild(oVazio);
  for (const g of GRUPOS_PETICAO) {
    const og = document.createElement('optgroup');
    og.label = `${g.icone} ${g.nome}`;
    for (const rg of REGRAS_PRONTAS_PETICAO.filter((x) => x.grupo === g.id)) {
      const o = document.createElement('option');
      o.value = rg.id;
      o.textContent = rg.nome;
      og.appendChild(o);
    }
    selPreset.appendChild(og);
  }
  const btnPreset = document.createElement('button');
  btnPreset.type = 'button';
  btnPreset.textContent = 'Aplicar';
  btnPreset.style.cssText =
    'padding:6px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowPreset.append(selPreset, btnPreset);

  // Condições
  const rowComb = document.createElement('div');
  rowComb.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
  const selComb = document.createElement('select');
  selComb.style.cssText = 'padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font:700 11.5px system-ui;background:#fff;';
  for (const [v, l] of [
    ['E', 'Combinar com: E (todas)'],
    ['OU', 'Combinar com: OU (qualquer)'],
  ] as const) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    if (combinadorState === v) o.selected = true;
    selComb.appendChild(o);
  }
  const btnAddCond = document.createElement('button');
  btnAddCond.type = 'button';
  btnAddCond.textContent = '➕ Condição';
  btnAddCond.style.cssText =
    'padding:5px 9px;border:none;border-radius:6px;background:#0f766e;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowComb.append(selComb, btnAddCond);

  const listaCondsEl = document.createElement('div');
  listaCondsEl.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  const previewEl = document.createElement('div');
  previewEl.style.cssText =
    'font:11px ui-monospace,Consolas,monospace;color:#334155;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;';

  function atualizarPreview(): void {
    previewEl.textContent = `Regra: ${descreverAnalise({ combinador: combinadorState, condicoes: condicoesState })}`;
  }

  function renderCondicoes(): void {
    listaCondsEl.replaceChildren();
    condicoesState.forEach((cond, idx) => {
      if ('condicoes' in cond && Array.isArray(cond.condicoes)) {
        const rowSub = document.createElement('div');
        rowSub.style.cssText =
          'display:flex;align-items:center;gap:6px;padding:6px 8px;background:#f8fafc;border:1px dashed #94a3b8;border-radius:6px;';
        const txt = document.createElement('span');
        txt.style.cssText = 'flex:1;font:11.5px system-ui;';
        txt.textContent = `Subgrupo (${cond.combinador ?? 'OU'}): ${descreverAnalise(cond)}`;
        const bRem = document.createElement('button');
        bRem.type = 'button';
        bRem.textContent = '✕';
        bRem.style.cssText =
          'padding:2px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
        bRem.onclick = () => {
          condicoesState.splice(idx, 1);
          renderCondicoes();
        };
        rowSub.append(txt, bRem);
        listaCondsEl.appendChild(rowSub);
        return;
      }

      const cs = cond as CondicaoSimples;
      const card = document.createElement('div');
      card.style.cssText =
        'display:flex;flex-wrap:wrap;gap:5px;align-items:center;padding:7px 8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;';

      const selCampo = document.createElement('select');
      selCampo.style.cssText = 'padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';
      for (const c of CAMPOS_ALVO) {
        const o = document.createElement('option');
        o.value = c.value;
        o.textContent = c.label;
        if ((cs.campo ?? 'texto') === c.value) o.selected = true;
        selCampo.appendChild(o);
      }

      const selOp = document.createElement('select');
      selOp.style.cssText = 'padding:4px 6px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

      const inpVal = document.createElement('input');
      inpVal.type = 'text';
      inpVal.value = String(cs.valor ?? '');
      inpVal.placeholder = 'Valor / termos separados por ;';
      inpVal.style.cssText =
        'flex:1;min-width:130px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;';

      const inpVal2 = document.createElement('input');
      inpVal2.type = 'text';
      inpVal2.value = String(cs.valor2 ?? '');
      inpVal2.placeholder = '2º termo';
      inpVal2.style.cssText =
        'width:120px;padding:4px 7px;border:1px solid #cbd5e1;border-radius:5px;font-size:11.5px;background:#fff;display:none;';

      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText =
        'padding:3px 7px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;color:#b91c1c;font:700 11px system-ui;cursor:pointer;';
      bRem.onclick = () => {
        condicoesState.splice(idx, 1);
        if (!condicoesState.length) condicoesState.push({ campo: 'texto', op: 'contem', valor: '' });
        renderCondicoes();
      };

      const popularOps = () => {
        const meta = CAMPOS_ALVO.find((c) => c.value === selCampo.value) ?? CAMPOS_ALVO[0]!;
        selOp.replaceChildren();
        if (meta.tipoUi === 'numero') {
          for (const op of OPERADORES_NUM) {
            const o = document.createElement('option');
            o.value = op.value;
            o.textContent = op.label;
            if (cs.op === op.value) o.selected = true;
            selOp.appendChild(o);
          }
          if (!OPERADORES_NUM.some((o) => o.value === cs.op)) cs.op = 'eq';
          selOp.value = cs.op ?? 'eq';
          inpVal2.style.display = 'none';
        } else {
          for (const op of OPERADORES_TEXTO) {
            const o = document.createElement('option');
            o.value = op.value;
            o.textContent = op.label;
            if ((cs.op ?? 'contem') === op.value) o.selected = true;
            selOp.appendChild(o);
          }
          if (!OPERADORES_TEXTO.some((o) => o.value === cs.op)) cs.op = 'contem';
          selOp.value = cs.op ?? 'contem';
          const opMeta = OPERADORES_TEXTO.find((o) => o.value === selOp.value);
          inpVal2.style.display = opMeta?.precisaSegundo ? '' : 'none';
        }
        atualizarPreview();
      };

      selCampo.onchange = () => {
        cs.campo = selCampo.value as CampoAlvoPeticao;
        popularOps();
      };
      selOp.onchange = () => {
        cs.op = selOp.value as OperadorCondicao;
        popularOps();
      };
      inpVal.oninput = () => {
        cs.valor = inpVal.value;
        atualizarPreview();
      };
      inpVal2.oninput = () => {
        cs.valor2 = inpVal2.value;
        atualizarPreview();
      };

      popularOps();
      card.append(selCampo, selOp, inpVal, inpVal2, bRem);
      listaCondsEl.appendChild(card);
    });
    atualizarPreview();
  }

  selComb.onchange = () => {
    combinadorState = selComb.value as CombinadorLogico;
    atualizarPreview();
  };
  btnAddCond.onclick = () => {
    condicoesState.push({ campo: 'texto', op: 'contem', valor: '' });
    renderCondicoes();
  };

  // Ações
  const secAcoes = document.createElement('div');
  secAcoes.style.cssText =
    'padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;display:flex;flex-direction:column;gap:6px;';
  const rowAddAcao = document.createElement('div');
  rowAddAcao.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const selAcaoAdd = document.createElement('select');
  selAcaoAdd.style.cssText =
    'flex:1;padding:5px 7px;border:1px solid #cbd5e1;border-radius:6px;font-size:11.5px;background:#fff;';
  for (const g of catalogo) {
    const og = document.createElement('optgroup');
    og.label = g.grupo;
    for (const it of g.itens) {
      const o = document.createElement('option');
      o.value = JSON.stringify(it);
      o.textContent = it.nome;
      og.appendChild(o);
    }
    selAcaoAdd.appendChild(og);
  }
  const btnAddAcao = document.createElement('button');
  btnAddAcao.type = 'button';
  btnAddAcao.textContent = '➕ Ação';
  btnAddAcao.style.cssText =
    'padding:5px 9px;border:none;border-radius:6px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
  rowAddAcao.append(selAcaoAdd, btnAddAcao);

  const listaAcoesEl = document.createElement('div');
  listaAcoesEl.style.cssText = 'display:flex;flex-direction:column;gap:4px;';

  function renderAcoes(): void {
    listaAcoesEl.replaceChildren();
    if (!acoesState.length) {
      const vz = document.createElement('div');
      vz.textContent = 'Nenhuma ação adicionada.';
      vz.style.cssText = 'font:11px system-ui;color:#64748b;';
      listaAcoesEl.appendChild(vz);
      return;
    }
    acoesState.forEach((ac, idx) => {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;align-items:center;gap:6px;padding:4px 8px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;';
      const lbl = document.createElement('span');
      lbl.textContent = `#${idx + 1} ${ac.nome} (${ac.id})`;
      lbl.style.cssText = 'flex:1;font:600 11.5px system-ui;';
      const bRem = document.createElement('button');
      bRem.type = 'button';
      bRem.textContent = '✕';
      bRem.style.cssText =
        'padding:2px 6px;border:1px solid #fecaca;border-radius:4px;background:#fff5f5;color:#b91c1c;cursor:pointer;';
      bRem.onclick = () => {
        acoesState.splice(idx, 1);
        renderAcoes();
      };
      row.append(lbl, bRem);
      listaAcoesEl.appendChild(row);
    });
  }

  btnAddAcao.onclick = () => {
    if (!selAcaoAdd.value) return;
    try {
      const parsed = JSON.parse(selAcaoAdd.value) as AcaoRegraPeticao;
      acoesState.push(parsed);
      renderAcoes();
    } catch {
      // ignorado
    }
  };

  btnPreset.onclick = () => {
    if (!selPreset.value) return;
    const rg = obterRegraPorId(selPreset.value);
    if (!rg) return;
    inpNome.value = rg.nome;
    selGrupo.value = rg.grupo;
    combinadorState = rg.analise.combinador ?? 'E';
    selComb.value = combinadorState;
    condicoesState.length = 0;
    condicoesState.push(...(JSON.parse(JSON.stringify(rg.analise.condicoes)) as CondicaoAnalise[]));
    acoesState.length = 0;
    acoesState.push(...rg.acoes.map((a) => ({ ...a })));
    renderCondicoes();
    renderAcoes();
  };

  secAcoes.append(rowAddAcao, listaAcoesEl);
  body.append(rowTopo, rowPreset, rowComb, listaCondsEl, previewEl, secAcoes);

  const ftr = document.createElement('div');
  ftr.style.cssText =
    'padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;display:flex;justify-content:flex-end;gap:8px;';
  const btnCanc = document.createElement('button');
  btnCanc.type = 'button';
  btnCanc.textContent = 'Cancelar';
  btnCanc.style.cssText =
    'padding:6px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 12px system-ui;cursor:pointer;';
  const btnSalvar = document.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.textContent = '💾 Salvar';
  btnSalvar.style.cssText =
    'padding:6px 14px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 12px system-ui;cursor:pointer;';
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
    const condsLimpas = condicoesState.filter((c) => {
      if ('condicoes' in c && Array.isArray(c.condicoes)) return true;
      const cs = c as CondicaoSimples;
      return (
        Boolean(String(cs.valor ?? '').trim()) ||
        cs.campo === 'eh_perito' ||
        cs.campo === 'partes_reu_tem_adv' ||
        cs.campo === 'pet_assinante_eh_adv'
      );
    });
    const analiseFinal: BlocoAnalise = { combinador: combinadorState, condicoes: condsLimpas };
    const salva: RegraPeticaoUsuario = {
      id: base.id,
      grupo: (selGrupo.value as GrupoPeticaoEditavel) || 'personalizada',
      nome: inpNome.value.trim() || `Análise: ${descreverAnalise(analiseFinal).slice(0, 55)}`,
      ativa: cbAtiva.checked,
      analise: analiseFinal,
      acoes: acoesState.map((a) => ({ ...a })),
    };
    fechar();
    opts.onSalvar(salva);
  };

  renderCondicoes();
  renderAcoes();
  dlg.append(hdr, body, ftr);
  overlay.appendChild(dlg);
  opts.raiz.appendChild(overlay);
}

/**
 * Verifica quais ações de uma regra de Petição não têm botão correspondente no catálogo atual do usuário.
 */
export function verificarVinculosRegraPeticao(
  regra: Pick<RegraPeticao, 'acoes'>,
  grupos: readonly GrupoAcoes[] = carregarCatalogoUsuario(),
): { ok: boolean; ausentes: AcaoRegraPeticao[] } {
  const ausentes: AcaoRegraPeticao[] = [];
  for (const ac of regra.acoes ?? []) {
    const hit = resolverAcaoCatalogoFlexivel(grupos, {
      id: ac.id && !ac.id.includes('::') ? ac.id : undefined,
      tipoAcao: ac.tipoAcao,
      modelo: ac.modelo,
      nome: ac.nome,
    });
    if (!hit) ausentes.push(ac);
  }
  return { ok: ausentes.length === 0, ausentes };
}

/**
 * Abre o modal gerenciador da Rotina Petição: filtro por grupo, toggle ON/OFF por regra,
 * alerta + troca rápida para regras cujo botão não existe no catálogo do usuário,
 * criar/editar/excluir regra, testar regra individual e restaurar padrão.
 */
export function abrirModalGerenciarPeticao(opts: AbrirModalGerenciarPeticaoOptions = {}): void {
  if (typeof document === 'undefined') return;
  const raiz: ParentNode = opts.shadowRoot ?? document.body;
  const existente =
    opts.shadowRoot?.getElementById(MODAL_GERENCIAR_PET_ID) ??
    document.getElementById(MODAL_GERENCIAR_PET_ID);
  if (existente) existente.remove();

  let filtroGrupo: GrupoPeticaoEditavel | 'todos' | 'sem_botao' = 'todos';

  const overlay = document.createElement('div');
  overlay.id = MODAL_GERENCIAR_PET_ID;
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:2147483646;background:rgba(15,23,42,.58);' +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const dlg = document.createElement('div');
  dlg.style.cssText =
    'width:720px;max-width:96vw;max-height:92vh;background:#fff;border-radius:12px;' +
    'box-shadow:0 24px 60px rgba(0,0,0,.42);display:flex;flex-direction:column;overflow:hidden;color:#0f172a;';

  const hdr = document.createElement('div');
  hdr.style.cssText =
    'padding:12px 16px;background:#0f172a;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;';
  const tit = document.createElement('div');
  tit.textContent = '📄 Rotina Petição — Regras Automáticas';
  tit.style.cssText = 'font:700 14px system-ui;';
  const btnX = document.createElement('button');
  btnX.type = 'button';
  btnX.textContent = '✕';
  btnX.style.cssText = 'background:transparent;border:none;color:#cbd5e1;font-size:16px;cursor:pointer;padding:2px 6px;';
  hdr.append(tit, btnX);

  const barra = document.createElement('div');
  barra.style.cssText =
    'padding:10px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';

  const tabsGrp = document.createElement('div');
  tabsGrp.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;';

  const acoesBarra = document.createElement('div');
  acoesBarra.style.cssText = 'display:flex;gap:6px;align-items:center;';
  const btnNova = document.createElement('button');
  btnNova.type = 'button';
  btnNova.textContent = '➕ Nova regra';
  btnNova.style.cssText =
    'padding:5px 10px;border:none;border-radius:6px;background:#1d4ed8;color:#fff;font:700 11px system-ui;cursor:pointer;';
  const btnReset = document.createElement('button');
  btnReset.type = 'button';
  btnReset.textContent = '↺ Restaurar padrão';
  btnReset.style.cssText =
    'padding:5px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;font:600 11px system-ui;cursor:pointer;';
  acoesBarra.append(btnNova, btnReset);
  barra.append(tabsGrp, acoesBarra);

  const listaEl = document.createElement('div');
  listaEl.style.cssText = 'padding:10px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;flex:1;';

  function renderLista(): void {
    const todas = carregarRegrasPeticaoUsuario();
    const catalogoAtual = carregarCatalogoUsuario();
    const mapaAusentes = new Map<string, AcaoRegraPeticao[]>();
    for (const r of todas) {
      const v = verificarVinculosRegraPeticao(r, catalogoAtual);
      if (!v.ok) mapaAusentes.set(r.id, v.ausentes);
    }
    const qtdSemBotao = mapaAusentes.size;

    const gruposDef: Array<{ id: GrupoPeticaoEditavel | 'todos' | 'sem_botao'; label: string }> = [
      { id: 'todos', label: `Todos (${todas.length})` },
      ...GRUPOS_PETICAO.map((g) => ({
        id: g.id as GrupoPeticaoEditavel,
        label: `${g.icone} ${g.nome} (${todas.filter((x) => x.grupo === g.id).length})`,
      })),
      {
        id: 'personalizada',
        label: `✨ Novas (${todas.filter((x) => !x.grupo || x.grupo === 'personalizada').length})`,
      },
      ...(qtdSemBotao > 0
        ? [{ id: 'sem_botao' as const, label: `⚠️ Sem botão (${qtdSemBotao})` }]
        : []),
    ];

    tabsGrp.replaceChildren();
    for (const g of gruposDef) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = g.label;
      const ativo = filtroGrupo === g.id;
      const corBorda = g.id === 'sem_botao' ? '#d97706' : ativo ? '#1d4ed8' : '#cbd5e1';
      const corBg = ativo ? (g.id === 'sem_botao' ? '#d97706' : '#1d4ed8') : g.id === 'sem_botao' ? '#fffbeb' : '#fff';
      const corTxt = ativo ? '#fff' : g.id === 'sem_botao' ? '#b45309' : '#334155';
      b.style.cssText =
        `padding:4px 8px;border:1px solid ${corBorda};border-radius:6px;` +
        `background:${corBg};color:${corTxt};font:700 11px system-ui;cursor:pointer;`;
      b.onclick = () => {
        filtroGrupo = g.id;
        renderLista();
      };
      tabsGrp.appendChild(b);
    }

    const filtradas =
      filtroGrupo === 'todos'
        ? todas
        : filtroGrupo === 'sem_botao'
          ? todas.filter((x) => mapaAusentes.has(x.id))
          : filtroGrupo === 'personalizada'
            ? todas.filter((x) => !x.grupo || x.grupo === 'personalizada')
            : todas.filter((x) => x.grupo === filtroGrupo);

    listaEl.replaceChildren();
    if (!filtradas.length) {
      const vz = document.createElement('div');
      vz.textContent =
        filtroGrupo === 'sem_botao'
          ? '✅ Todas as regras estão vinculadas a botões existentes no seu catálogo!'
          : 'Nenhuma regra neste grupo. Clique em "➕ Nova regra" para adicionar.';
      vz.style.cssText = 'font:12px system-ui;color:#64748b;padding:12px 4px;';
      listaEl.appendChild(vz);
      return;
    }

    const botoesCatalogo: AcaoBotaoItem[] = [];
    for (const grpCat of catalogoAtual) {
      for (const it of grpCat.itens) {
        if (it.tipo === 'acao') botoesCatalogo.push(it);
      }
    }

    for (const reg of filtradas) {
      const ausentes = mapaAusentes.get(reg.id) ?? [];
      const row = document.createElement('div');
      row.dataset.regraPeticaoId = reg.id;
      row.style.cssText =
        `display:flex;align-items:center;gap:7px;padding:6px 8px;background:${ausentes.length ? '#fffbeb' : '#fff'};` +
        `border:1px solid ${ausentes.length ? '#fcd34d' : '#e2e8f0'};border-radius:7px;flex-wrap:wrap;`;

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = reg.ativa !== false;
      cb.title = 'Ativar/desativar esta regra na Rotina Petição';
      cb.style.cssText = 'cursor:pointer;';
      cb.onchange = () => {
        const arr = carregarRegrasPeticaoUsuario();
        const alvo = arr.find((x) => x.id === reg.id);
        if (alvo) {
          alvo.ativa = cb.checked;
          salvarRegrasPeticaoUsuario(arr);
          opts.onChanged?.(arr);
        }
      };

      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:200px;';
      const nm = document.createElement('div');
      nm.textContent = reg.nome || reg.id;
      nm.style.cssText =
        'font:700 11.5px system-ui;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      const sub = document.createElement('div');
      const acs = (reg.acoes ?? []).map((a) => a.nome).join(' + ');
      sub.textContent = `${descreverAnalise(reg.analise)}${acs ? `  →  [${acs}]` : ''}`;
      sub.title = sub.textContent;
      sub.style.cssText =
        'font:10.5px system-ui;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      info.append(nm, sub);

      if (ausentes.length > 0) {
        const avisoBox = document.createElement('div');
        avisoBox.dataset.alertaSemBotao = '1';
        avisoBox.style.cssText =
          'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px;';

        const badge = document.createElement('span');
        badge.style.cssText =
          'font:700 10px system-ui;padding:2px 6px;border-radius:999px;background:#fef3c7;color:#b45309;border:1px solid #f59e0b;';
        badge.textContent = `⚠️ Sem botão no catálogo: ${ausentes.map((a) => a.nome).join(', ')}`;

        const selTroca = document.createElement('select');
        selTroca.dataset.trocarBotaoRegra = reg.id;
        selTroca.style.cssText =
          'padding:2px 6px;border:1px solid #d97706;border-radius:5px;background:#fff;font:600 10.5px system-ui;color:#0f172a;max-width:230px;';
        const op0 = document.createElement('option');
        op0.value = '';
        op0.textContent = '🔗 Vincular a um botão seu…';
        selTroca.appendChild(op0);
        for (const bCat of botoesCatalogo) {
          const op = document.createElement('option');
          op.value = bCat.id;
          const modTxt =
            typeof bCat.payload?.modelo === 'string' && bCat.payload.modelo.trim()
              ? ` [${bCat.payload.modelo.trim()}]`
              : '';
          op.textContent = `${bCat.nome}${modTxt} (${bCat.categoria})`;
          selTroca.appendChild(op);
        }
        selTroca.onchange = () => {
          const escolhido = botoesCatalogo.find((b) => b.id === selTroca.value);
          if (!escolhido) return;
          const arr = carregarRegrasPeticaoUsuario();
          const alvo = arr.find((x) => x.id === reg.id);
          if (!alvo) return;
          const tipoAcaoRaw =
            typeof escolhido.payload?.acaoTipo === 'string' && escolhido.payload.acaoTipo.trim()
              ? escolhido.payload.acaoTipo.trim()
              : escolhido.categoria;
          const tipoAcao = (
            tipoAcaoRaw === 'peticao' ? 'despacho' : tipoAcaoRaw
          ) as AcaoRegraPeticao['tipoAcao'];
          const modelo =
            typeof escolhido.payload?.modelo === 'string' && escolhido.payload.modelo.trim()
              ? escolhido.payload.modelo.trim()
              : undefined;
          const novaRef: AcaoRegraPeticao = {
            origem: 'actions',
            id: escolhido.id,
            nome: escolhido.nome,
            tipoAcao,
            ...(modelo ? { modelo } : {}),
          };
          // Substitui a primeira ação ausente (ou define a lista se havia apenas 1)
          const nomesAusentes = new Set(ausentes.map((a) => a.nome));
          alvo.acoes = (alvo.acoes ?? []).map((a) => (nomesAusentes.has(a.nome) ? novaRef : a));
          if (!alvo.acoes.length) alvo.acoes = [novaRef];
          salvarRegrasPeticaoUsuario(arr);
          opts.onChanged?.(arr);
          renderLista();
        };

        avisoBox.append(badge, selTroca);
        info.appendChild(avisoBox);
      }

      const btnRun = document.createElement('button');
      btnRun.type = 'button';
      btnRun.textContent = '▶';
      btnRun.title = 'Testar esta regra agora neste processo';
      btnRun.style.cssText =
        'padding:3px 7px;border:none;border-radius:5px;background:#15803d;color:#fff;font:700 11px system-ui;cursor:pointer;';
      btnRun.onclick = async () => {
        if (!opts.idProcesso) {
          mostrarToast('⚠️ Abra um processo em /detalhe para testar a regra.', { tipo: 'aviso' });
          return;
        }
        btnRun.disabled = true;
        try {
          await executarRotinaPeticaoCompleta({
            idProcesso: opts.idProcesso,
            client: opts.client,
            executarAcaoNome: opts.executarAcaoNome,
            catalogo: [{ ...reg, ativa: true }],
            manual: true,
          });
        } finally {
          btnRun.disabled = false;
        }
      };

      const btnEd = document.createElement('button');
      btnEd.type = 'button';
      btnEd.textContent = '✏️';
      btnEd.title = 'Editar filtros e ações desta regra';
      btnEd.style.cssText =
        'padding:3px 6px;border:1px solid #cbd5e1;border-radius:5px;background:#fff;font:11px system-ui;cursor:pointer;';
      btnEd.onclick = () => {
        abrirSubModalEditarRegraPeticao({
          regra: reg,
          raiz,
          onSalvar: (salva) => {
            const arr = carregarRegrasPeticaoUsuario();
            const idx = arr.findIndex((x) => x.id === salva.id);
            if (idx >= 0) arr[idx] = salva;
            else arr.push(salva);
            salvarRegrasPeticaoUsuario(arr);
            renderLista();
            opts.onChanged?.(arr);
            mostrarToast(`✅ Regra "${salva.nome}" salva.`, { tipo: 'sucesso', duracaoMs: 2600 });
          },
        });
      };

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.textContent = '🗑️';
      btnDel.title = 'Excluir regra';
      btnDel.style.cssText =
        'padding:3px 6px;border:1px solid #fecaca;border-radius:5px;background:#fff5f5;font:11px system-ui;cursor:pointer;';
      btnDel.onclick = () => {
        if (typeof globalThis.confirm === 'function' && !globalThis.confirm(`Excluir "${reg.nome}" da Rotina Petição?`)) {
          return;
        }
        const arr = carregarRegrasPeticaoUsuario().filter((x) => x.id !== reg.id);
        salvarRegrasPeticaoUsuario(arr);
        renderLista();
        opts.onChanged?.(arr);
      };

      row.append(cb, info, btnRun, btnEd, btnDel);
      listaEl.appendChild(row);
    }
  }

  btnNova.onclick = () => {
    abrirSubModalEditarRegraPeticao({
      regra: null,
      raiz,
      onSalvar: (salva) => {
        const arr = carregarRegrasPeticaoUsuario();
        arr.push(salva);
        salvarRegrasPeticaoUsuario(arr);
        renderLista();
        opts.onChanged?.(arr);
        mostrarToast(`✅ Regra "${salva.nome}" criada.`, { tipo: 'sucesso', duracaoMs: 2600 });
      },
    });
  };

  btnReset.onclick = () => {
    if (
      typeof globalThis.confirm === 'function' &&
      !globalThis.confirm('Restaurar todas as regras padrão do módulo Petição?')
    ) {
      return;
    }
    const padrao = resetarRegrasPeticaoUsuario();
    renderLista();
    opts.onChanged?.(padrao);
    mostrarToast('↺ Regras padrão da Rotina Petição restauradas.', { tipo: 'info', duracaoMs: 3000 });
  };

  const fechar = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent) => {
    const subAberto =
      opts.shadowRoot?.getElementById(MODAL_EDITAR_PET_ID) ??
      document.getElementById(MODAL_EDITAR_PET_ID);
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
