import { lerConteudoDocumentoPjeApi } from '@/core/docs/leitor-pdf-doc';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import { listarPericiasProcesso } from '@/pje-api/pericias';
import {
  TimelineItem,
  obterAudiencias,
  obterDadosProcesso,
  obterFaseProcesso,
  obterPartesPorPolo,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import {
  BlocoAnalise,
  ContextoPeticao,
  MetaNecessariaAnalise,
  PartesContextoPeticao,
  QuorumConsultaMeta,
  ResultadoQuorumPartes,
  TimelineDocPeticao,
  analisePrecisaMeta,
  avaliarQuorumPartesAposMarco,
  extrairNomeAssinante,
  extrairPoloPeticao,
  normPeticao,
  textoEhDespachoIndicacaoMeios,
} from '../regras';
import { avaliarContrarrazoesProntaRemessa } from './admissibilidade-ro';
import {
  ehRascunhoNaoAssinadoTimeline,
  tipoAtoJudicialDoc,
  type LeituraUltimaPeticao,
} from './tipos';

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
  'planilha de atualizacao de calculos',
  'planilha de atualizacao',
] as const;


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
  const papel = normPeticao(doc.papelUsuario ?? doc.perfilUsuario ?? doc.tipoUsuario ?? '');
  if (
    ['servidor', 'magistrado', 'juiz', 'diretor de secretaria', 'assessor'].some((p) =>
      papel.includes(p),
    )
  ) {
    return true;
  }
  if (!tipo && !titulo) return false;
  return DOCS_INTERNOS_JUIZO.some((p) => tipo.startsWith(p) || tipo === p);
}

export function detectarEhPerito(doc: TimelineItem): boolean {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.ehPerito === true || doc.perito === true) return true;
  const rec = doc as unknown as Record<string, unknown>;
  const tipo = normPeticao(doc.tipo ?? doc.tipoDocumento ?? '');
  if (
    tipo.startsWith('apresentacao de laudo pericial') ||
    tipo.startsWith('apresentacao de esclarecimentos')
  ) {
    return true;
  }
  const campos = [
    rec.papelUsuarioDocumento,
    doc.papelUsuario,
    doc.tipoUsuario,
    doc.perfilUsuario,
    doc.tipoPolo,
    doc.polo,
    rec.nomePapelUsuarioDocumento,
    doc.nomeUsuario,
    rec.nomeSignatario,
    rec.nomeResponsavel,
    rec.nomePessoaJuntada,
    doc.criador,
    doc.signatario,
    doc.tipo,
    doc.tipoDocumento,
    doc.titulo,
    doc.descricao,
  ];
  return campos.some((v) => {
    const n = normPeticao(v);
    return n.includes('perito') || n.includes('perita');
  });
}

const CACHE_TEXTO_ATO_TIMELINE = new Map<string, string>();
const CACHE_TEXTO_ATO_MAX = 400;
const JANELA_BUSCA_ATOS_TIMELINE = 15;

async function montarLeituraPeticao(
  idProcesso: number,
  pet: TimelineItem,
  docs: TimelineItem[],
  client: PjeApiClient,
): Promise<LeituraUltimaPeticao> {
  const idDoc = Number(pet.id ?? pet.idDocumento ?? 0) || undefined;
  const idUnico = String(pet.idUnicoDocumento ?? pet.numeroDocumento ?? idDoc ?? '');
  const idSignatario =
    Number(
      pet.idSignatario ??
        (pet as Record<string, unknown>).idUsuarioInclusao ??
        (pet as Record<string, unknown>).idUsuario ??
        (pet as Record<string, unknown>).idPessoa ??
        0,
    ) || undefined;
  const nomeAutor =
    String(
      (pet as Record<string, unknown>).nomeSignatario ??
        pet.signatario ??
        (pet as Record<string, unknown>).nomeUsuarioInclusao ??
        pet.nomeUsuario ??
        pet.criador ??
        (pet as Record<string, unknown>).nomePessoa ??
        '',
    ).trim() || undefined;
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
    idSignatario,
    nomeAutor,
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
    temAnexo:
      Array.isArray((pet as unknown as Record<string, unknown>).anexos) &&
      ((pet as unknown as Record<string, unknown>).anexos as unknown[]).length > 0,
    timelineDocs: docs as unknown as TimelineDocPeticao[],
    preview: textoConteudo.slice(0, 160),
    resumo: `${tipo}${titulo ? ` — ${titulo}` : ''} (Id ${idUnico})`,
  };
}

/**
 * Busca timeline (`/timeline`) e retorna todas as petições pendentes (juntadas após o
 * último ato judicial na timeline). Se não houver nenhuma após o último ato judicial,
 * faz fallback para a última petição externa (compatibilidade com `lerUltimaPeticao`).
 */
export async function lerPeticoesPendentes(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LeituraUltimaPeticao[]> {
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

  if (!docs.length) return [];

  const pendentes: TimelineItem[] = [];
  for (const d of docs) {
    if (tipoAtoJudicialDoc(d)) break;
    if (!ehDocumentoInternoJuizo(d)) {
      pendentes.push(d);
    }
  }

  if (!pendentes.length) {
    const fallback = docs.find((d) => !ehDocumentoInternoJuizo(d)) ?? docs[0];
    if (fallback) pendentes.push(fallback);
  }

  return Promise.all(pendentes.map((pet) => montarLeituraPeticao(idProcesso, pet, docs, client)));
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

  return montarLeituraPeticao(idProcesso, pet, docs, client);
}

async function lerPartesContextoPeticao(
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

  const partePassivaTemAdv = (r: Record<string, unknown>): boolean =>
    (Array.isArray(r?.representantes) &&
      (r.representantes as Array<Record<string, unknown>>).some((rep) => Boolean(String(rep?.nome ?? '').trim()))) ||
    Boolean(r?.procuradoria);

  const reuTemAdvogado = reus.some(partePassivaTemAdv);
  const todosReusTemAdvogado = reus.length > 0 && reus.every(partePassivaTemAdv);

  const textoTerceiros = terceiros
    .map((t) => `${String(t?.nome ?? '')} ${String(t?.tipo ?? '')} ${String(t?.papel ?? '')}`.trim())
    .join(' | ');
  const textoTodasPartes = [...autores, ...reus, ...terceiros]
    .map((p) => `${String(p?.nome ?? '')} ${String(p?.tipo ?? '')}`.trim())
    .join(' | ');

  return {
    reus,
    reuTemAdvogado,
    todosReusTemAdvogado,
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
    classeJudicial: false,
    tarefa: false,
    partes: false,
    timeline: false,
    movimentos: false,
    audiencias: false,
    pericias: false,
    acordo: false,
    gigs: false,
    contrarrazoesRo: false,
    quorumConsultas: [],
    atosJudiciais: {},
  };
  const chavesQuorum = new Set<string>();
  for (const reg of regras) {
    if (!reg?.analise) continue;
    const m = analisePrecisaMeta(reg.analise);
    res.fase = res.fase || m.fase;
    res.classeJudicial = Boolean(res.classeJudicial || m.classeJudicial);
    res.tarefa = res.tarefa || m.tarefa;
    res.partes = res.partes || m.partes;
    res.timeline = res.timeline || m.timeline;
    res.movimentos = Boolean(res.movimentos || m.movimentos);
    res.audiencias = Boolean(res.audiencias || m.audiencias);
    res.pericias = Boolean(res.pericias || m.pericias);
    res.acordo = Boolean(res.acordo || m.acordo);
    res.gigs = Boolean(res.gigs || m.gigs);
    res.contrarrazoesRo = Boolean(res.contrarrazoesRo || m.contrarrazoesRo);
    for (const q of m.quorumConsultas ?? []) {
      if (!chavesQuorum.has(q.chave)) {
        chavesQuorum.add(q.chave);
        res.quorumConsultas!.push(q);
      }
    }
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

  if (metaEfetiva.classeJudicial || metaEfetiva.fase) {
    promessas.push(
      obterDadosProcesso(idProcesso, client)
        .then((proc) => {
          if (!proc || typeof proc !== 'object') return;
          const pRec = proc as unknown as Record<string, unknown>;
          const cj = pRec.classeJudicial;
          const partesClasse: string[] = [];
          if (cj && typeof cj === 'object') {
            const cjRec = cj as Record<string, unknown>;
            if (cjRec.sigla) partesClasse.push(String(cjRec.sigla));
            if (cjRec.descricao) partesClasse.push(String(cjRec.descricao));
            if (cjRec.nome) partesClasse.push(String(cjRec.nome));
          } else if (typeof cj === 'string' && cj.trim()) {
            partesClasse.push(cj.trim());
          }
          if (pRec.siglaClasse) partesClasse.push(String(pRec.siglaClasse));
          const txtClasse = partesClasse.join(' ').trim();
          if (txtClasse) ctx.classeJudicial = txtClasse;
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

  if (metaEfetiva.audiencias) {
    promessas.push(
      obterAudiencias<Record<string, unknown>>(idProcesso, client)
        .then((auds) => {
          const inativas = new Set([
            'c', 'cancelada', 'cancelado',
            'f', 'finalizada', 'finalizado',
            'r', 'realizada', 'realizado', 'redesignada', 'redesignado',
            'e', 'excluida', 'excluido',
            'n', 'nao realizada', 'nao realizado',
          ]);
          const tipos: string[] = [];
          let maxDiasCorridos: number | null = null;
          const agora = new Date();
          const hojeUtc = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate());
          for (const a of auds) {
            if (!a || typeof a !== 'object') continue;
            const rawSt = a.status ?? a.statusDescricao ?? a.situacao ?? '';
            const stStr =
              rawSt && typeof rawSt === 'object'
                ? String((rawSt as Record<string, unknown>).codigo ?? (rawSt as Record<string, unknown>).sigla ?? (rawSt as Record<string, unknown>).descricao ?? '')
                : String(rawSt ?? '');
            const stNorm = normPeticao(stStr).trim();
            const ativa =
              !stNorm ||
              ['m', 'marcada', 'marcado', 'designada', 'designado', 'agendada', 'agendado'].includes(stNorm) ||
              !inativas.has(stNorm);
            if (!ativa) continue;
            const tipoObj = a.tipo && typeof a.tipo === 'object' ? (a.tipo as Record<string, unknown>) : null;
            const tipoStr = String(
              a.descricaoTipoAudiencia ?? a.tipoAudiencia ?? tipoObj?.descricao ?? (typeof a.tipo === 'string' ? a.tipo : '') ?? '',
            ).trim();
            if (tipoStr) tipos.push(tipoStr);

            const tipoNorm = normPeticao(tipoStr);
            if (!tipoNorm.includes('julgamento') && !tipoNorm.includes('encerramento')) {
              const dataRaw = String(a.dataInicio ?? a.dataAudiencia ?? a.data ?? '').trim();
              const mIso = dataRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
              const mBr = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
              let audUtc: number | null = null;
              if (mIso) {
                audUtc = Date.UTC(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
              } else if (mBr) {
                audUtc = Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
              }
              if (audUtc !== null) {
                const dias = Math.floor((audUtc - hojeUtc) / 86_400_000);
                if (maxDiasCorridos === null || dias > maxDiasCorridos) {
                  maxDiasCorridos = dias;
                }
              }
            }
          }
          ctx.audienciaDesignadaTipo = tipos.join(' | ');
          ctx.audienciaDesignadaDias = maxDiasCorridos;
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

    // Avaliação de Contrarrazões de RO em Conhecimento (sentença + decisão de admissibilidade + partes com adv/PJDP)
    if (metaEfetiva.contrarrazoesRo && typeof ctx.contrarrazoesProntaRemessa !== 'boolean') {
      ctx.contrarrazoesProntaRemessa = await avaliarContrarrazoesProntaRemessa(
        idProcesso,
        docs,
        ctx,
        (idDoc) => extrairTextoDocumentoApi(idProcesso, idDoc, client, 2),
      );
    }

    // Dias corridos desde o último documento oficial SISBAJUD/Teimosinha na timeline (ignora petições das partes)
    const tiposParteIgnorar = [
      'peticao', 'manifestacao', 'requerimento', 'recurso', 'agravo',
      'impugnacao', 'contestacao', 'embargos', 'replica', 'razoes', 'contra',
    ];
    const agoraSisb = new Date();
    const hojeSisbUtc = Date.UTC(agoraSisb.getFullYear(), agoraSisb.getMonth(), agoraSisb.getDate());
    let menorDiasSisb: number | null = null;
    for (const d of docs) {
      if (!d || typeof d !== 'object') continue;
      const tipoRaw = normPeticao(String(d.tipo ?? (d as Record<string, unknown>).tipoDocumento ?? ''));
      if (tiposParteIgnorar.some((p) => tipoRaw.startsWith(p))) continue;
      const rotulo = normPeticao(
        `${String(d.tipo ?? (d as Record<string, unknown>).tipoDocumento ?? '')} ${String(d.titulo ?? (d as Record<string, unknown>).descricao ?? '')}`,
      );
      if (!rotulo.includes('sisbajud') && !rotulo.includes('teimosinha')) continue;
      const dataRaw = String(
        d.data ??
          (d as Record<string, unknown>).dataJuntada ??
          (d as Record<string, unknown>).dataInclusao ??
          (d as Record<string, unknown>).dataHora ??
          '',
      ).trim();
      const mIso = dataRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
      const mBr = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      let docUtc: number | null = null;
      if (mIso) {
        docUtc = Date.UTC(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
      } else if (mBr) {
        docUtc = Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
      }
      if (docUtc !== null) {
        const dias = Math.max(0, Math.floor((hojeSisbUtc - docUtc) / 86_400_000));
        if (menorDiasSisb === null || dias < menorDiasSisb) {
          menorDiasSisb = dias;
        }
      }
    }
    ctx.ultimoSisbajudDias = menorDiasSisb;

    const pedidos = metaEfetiva.atosJudiciais ?? {};
    const textosAtos: Record<string, string[]> = {};
    const filtradosPorTipo = new Map<string, TimelineItem[]>();
    const docsUnicos = new Map<number, TimelineItem>();

    for (const [tipoPedido, qtd] of Object.entries(pedidos)) {
      // Quando qtd === 1 (ex.: Agravo de Petição), busca apenas o último ato assinado;
      // quando qtd >= 2 (busca de comando/despacho anterior na timeline), carrega toda a janela
      // de atos assinados (até 15 atos HTML leves em paralelo, ~100–150ms com cache por processo).
      const limiteBusca = qtd <= 1 ? 1 : Math.max(JANELA_BUSCA_ATOS_TIMELINE, qtd);
      const filtrados = docs
        .filter((d) => {
          if (ehRascunhoNaoAssinadoTimeline(d)) return false;
          if (tipoPedido === 'ata') {
            const tDoc = normPeticao(d.tipo ?? d.tipoDocumento ?? d.titulo ?? '');
            return tDoc.startsWith('ata');
          }
          const ta = tipoAtoJudicialDoc(d);
          if (!ta) return false;
          return tipoPedido === 'qualquer' ? true : ta === tipoPedido;
        })
        .slice(0, limiteBusca);
      filtradosPorTipo.set(tipoPedido, filtrados);
      for (const d of filtrados) {
        const idD = Number(d.id ?? d.idDocumento ?? 0);
        if (idD > 0 && !docsUnicos.has(idD)) docsUnicos.set(idD, d);
      }
    }

    const cacheTextoDoc = new Map<number, string>();
    await Promise.all(
      Array.from(docsUnicos.keys()).map(async (idD) => {
        const chaveCache = `${idProcesso}:${idD}`;
        const emCache = CACHE_TEXTO_ATO_TIMELINE.get(chaveCache);
        if (emCache !== undefined) {
          cacheTextoDoc.set(idD, emCache);
          return;
        }
        const txt = await extrairTextoDocumentoApi(idProcesso, idD, client, 2).catch(() => '');
        if (txt) {
          if (CACHE_TEXTO_ATO_TIMELINE.size >= CACHE_TEXTO_ATO_MAX) {
            const primeira = CACHE_TEXTO_ATO_TIMELINE.keys().next().value;
            if (primeira !== undefined) CACHE_TEXTO_ATO_TIMELINE.delete(primeira);
          }
          CACHE_TEXTO_ATO_TIMELINE.set(chaveCache, txt);
        }
        cacheTextoDoc.set(idD, txt);
      }),
    );

    for (const [tipoPedido, filtrados] of filtradosPorTipo.entries()) {
      textosAtos[tipoPedido] = filtrados.map((d) => {
        const idD = Number(d.id ?? d.idDocumento ?? 0);
        return (idD > 0 ? cacheTextoDoc.get(idD) : '') ?? '';
      });
    }
    ctx.textosAtosJudiciais = textosAtos;

    // Verifica se todas as reclamadas com advogado ou PJDP/procuradoria já se manifestaram
    // após o despacho de intimação para contestar cálculos (ou último despacho/decisão),
    // incluindo petições conjuntas que qualificam múltiplas reclamadas no preâmbulo.
    const reusLista = Array.isArray(ctx.partes?.reus) ? (ctx.partes?.reus as Array<Record<string, unknown>>) : [];
    if (reusLista.length > 0 && typeof ctx.todasReclamadasManifestaram !== 'boolean') {
      const termosPjdp = [
        'procuradoria', 'fazenda publica', 'municipio', 'prefeitura', 'estado de ',
        'uniao', 'inss', 'autarquia', 'fundacao publica', 'fazenda do estado',
      ];
      const reusHab: Array<{ idx: number; nome: string; advs: string[]; pjdp: boolean }> = [];
      reusLista.forEach((r, idx) => {
        const nomeR = normPeticao(r?.nome ?? r?.nomeParte ?? '');
        const tipoR = normPeticao(r?.tipo ?? r?.tipoPessoa ?? '');
        const reps = (r?.representantes ?? r?.advogados ?? []) as Array<Record<string, unknown>>;
        const advs = (Array.isArray(reps) ? reps : [])
          .map((a) => normPeticao(a?.nome ?? a?.nomeAdvogado ?? ''))
          .filter(Boolean);
        const pjdp =
          tipoR.includes('direito publico') ||
          tipoR.includes('ente publico') ||
          termosPjdp.some((t) => nomeR.includes(t));
        if (advs.length > 0 || pjdp) {
          reusHab.push({ idx, nome: nomeR, advs, pjdp });
        }
      });

      if (reusHab.length > 0) {
        const termosDespCalc = [
          'contestar os calculos',
          'contestar calculos',
          'impugnar os calculos',
          'impugnacao aos calculos',
          'manifestar-se sobre os calculos',
          'manifestar sobre os calculos',
          'art. 879',
          'art 879',
          'concordancia ou impugnacao',
        ];
        let idMarcoDesp = 0;
        for (const d of docs) {
          const ta = tipoAtoJudicialDoc(d);
          if (ta !== 'despacho' && ta !== 'decisao') continue;
          const idD = Number(d.id ?? d.idDocumento ?? 0);
          if (!idD) continue;
          const txtCached = normPeticao(cacheTextoDoc.get(idD) ?? '');
          if (txtCached && termosDespCalc.some((t) => txtCached.includes(t))) {
            idMarcoDesp = idD;
            break;
          }
        }
        if (!idMarcoDesp) {
          idMarcoDesp = Number(
            docs.find((d) => {
              const ta = tipoAtoJudicialDoc(d);
              return ta === 'despacho' || ta === 'decisao';
            })?.id ?? 0,
          );
        }

        const compactarEmpresa = (s: string): string =>
          normPeticao(s)
            .replace(/[^a-z0-9\s]/g, '')
            .replace(/\b(?:epp|me)\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const manifestados = new Set<number>();
        const marcarAutor = (autorBruto: unknown) => {
          const aNorm = normPeticao(autorBruto ?? '');
          if (!aNorm) return;
          for (const r of reusHab) {
            if (
              r.advs.some((adv) => adv === aNorm || adv.includes(aNorm) || aNorm.includes(adv)) ||
              (r.pjdp && /procurador|advogado da uniao|fazenda|municipio|estado/.test(aNorm)) ||
              (r.nome && aNorm.includes(r.nome))
            ) {
              manifestados.add(r.idx);
            }
          }
        };

        const marcarPorPreambulo = (textoBruto: string) => {
          if (!textoBruto) return;
          const tNorm = normPeticao(textoBruto.slice(0, 2200));
          const mCorte = tNorm.match(
            /\b(?:ja\s+qualificad[ao]s?|que\s+lhes?\s+move|movid[ao]\s+por|promovid[ao]\s+por)\b/,
          );
          const pre = mCorte?.index !== undefined ? tNorm.slice(0, mCorte.index) : tNorm.slice(0, 1200);
          const preComp = compactarEmpresa(pre);
          if (!preComp) return;
          for (const r of reusHab) {
            if (manifestados.has(r.idx)) continue;
            const alvo = compactarEmpresa(r.nome);
            if (alvo.length >= 6 && preComp.includes(alvo)) {
              manifestados.add(r.idx);
            }
          }
        };

        marcarAutor(ctx.assinante);
        marcarPorPreambulo(ctx.textoConteudo ?? ctx.texto ?? '');

        const idsPassivosPosDesp: number[] = [];
        for (const d of docs) {
          const idD = Number(d?.id ?? d?.idDocumento ?? 0);
          if (idMarcoDesp > 0 && idD > 0 && idD <= idMarcoDesp) continue;
          const poloD = normPeticao(d?.tipoPolo ?? d?.polo ?? '');
          if (!poloD.includes('passiv') && poloD !== 'p') continue;
          const tipoD = normPeticao(d?.tipo ?? d?.tipoDocumento ?? '');
          if (/^(?:despacho|decisao|sentenca|certidao|intimacao|notificacao|ata)/.test(tipoD)) continue;
          const dRec = d as unknown as Record<string, unknown>;
          marcarAutor(dRec.nomeUsuario ?? dRec.nomeSignatario ?? dRec.usuarioCriacao ?? dRec.autor ?? '');
          if (idD > 0) idsPassivosPosDesp.push(idD);
        }

        if (manifestados.size < reusHab.length && idsPassivosPosDesp.length > 0) {
          for (const idP of idsPassivosPosDesp.slice(0, 5)) {
            const txtP = await extrairTextoDocumentoApi(idProcesso, idP, client, 1).catch(() => '');
            if (txtP) marcarPorPreambulo(txtP);
            if (manifestados.size >= reusHab.length) break;
          }
        }

        if (reusHab.length === 1 && manifestados.size === 0) {
          manifestados.add(reusHab[0]!.idx);
        }
        ctx.todasReclamadasManifestaram = manifestados.size >= reusHab.length;
      }
    }
  }

  const poloResolvido = extrairPoloPeticao(ctx);
  if (poloResolvido) {
    ctx.polo = poloResolvido;
  }

  // Ponto 2: flag rápida de despacho anterior determinando indicação (ou reiteração) de meios
  if (typeof ctx.despachoIndicacaoMeios !== 'boolean' && ctx.textosAtosJudiciais) {
    const textosRecentes = [
      ...(ctx.textosAtosJudiciais.despacho ?? []).slice(0, 2),
      ...(ctx.textosAtosJudiciais.decisao ?? []).slice(0, 2),
      ...(ctx.textosAtosJudiciais.qualquer ?? []).slice(0, 2),
    ];
    ctx.despachoIndicacaoMeios = textosRecentes.some((t) => textoEhDespachoIndicacaoMeios(t));
  }

  // Ponto 3: enriquecimento sob demanda de movimentos, perícias, acordo, GIGS e quórum parametrizável
  const extrasPromessas: Array<Promise<void>> = [];

  if (metaEfetiva.movimentos && !ctx.movimentos) {
    extrasPromessas.push(
      client
        .request<Array<Record<string, unknown>>>(
          `/pje-comum-api/api/processos/id/${idProcesso}/timeline?buscarMovimentos=true&buscarDocumentos=false`,
        )
        .then((res) => {
          const movs = res.data;
          if (Array.isArray(movs)) {
            ctx.movimentos = movs
              .map((m) => String(m?.titulo ?? m?.descricao ?? m?.nomeMovimento ?? m?.texto ?? '').trim())
              .filter(Boolean);
          }
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.pericias && ctx.periciaSituacao === undefined) {
    extrasPromessas.push(
      listarPericiasProcesso(idProcesso, client)
        .then((pericias) => {
          const sits = pericias
            .map((p) => String(p.situacao ?? p.situacaoCodigo ?? '').trim())
            .filter(Boolean);
          ctx.periciaSituacao = sits.join(' | ');
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.acordo && typeof ctx.acordoPendente !== 'boolean') {
    extrasPromessas.push(
      client
        .request<Record<string, unknown> | Array<Record<string, unknown>>>(
          `/pje-comum-api/api/processos/id/${idProcesso}/acordos?ultimoAcordo=true&calcularValorTotalAcordo=true&codigoAcordoJudicialTipo=A`,
        )
        .then(async (resAcordo) => {
          const rawAcordo = resAcordo.data;
          const acordoObj = Array.isArray(rawAcordo) ? rawAcordo[0] : rawAcordo;
          const idAcordo = Number(acordoObj?.id ?? 0);
          if (!idAcordo) {
            ctx.acordoPendente = false;
            return;
          }
          const [pagar, fazer] = await Promise.all([
            client
              .request<Array<Record<string, unknown>>>(
                `/pje-comum-api/api/processos/id/${idProcesso}/acordos/id/${idAcordo}/obrigacoespagar?codigoAcordoJudicialTipo=A`,
              )
              .then((r) => r.data)
              .catch(() => [] as Array<Record<string, unknown>>),
            client
              .request<Array<Record<string, unknown>>>(
                `/pje-comum-api/api/processos/id/${idProcesso}/acordos/id/${idAcordo}/obrigacoesfazer?codigoAcordoJudicialTipo=A`,
              )
              .then((r) => r.data)
              .catch(() => [] as Array<Record<string, unknown>>),
          ]);
          const todas = [...(Array.isArray(pagar) ? pagar : []), ...(Array.isArray(fazer) ? fazer : [])];
          ctx.acordoPendente = todas.some((ob) => ob?.cumprida !== true && ob?.dispensada !== true);
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.gigs && !ctx.gigsAbertos) {
    extrasPromessas.push(
      Promise.all([
        client
          .request<Array<Record<string, unknown>>>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`)
          .then((r) => r.data)
          .catch(() => [] as Array<Record<string, unknown>>),
        client
          .request<Array<Record<string, unknown>>>(`/pje-gigs-api/api/comentario/processo/${idProcesso}`)
          .then((r) => r.data)
          .catch(() => [] as Array<Record<string, unknown>>),
      ])
        .then(([ativs, coms]) => {
          const abertos: string[] = [];
          for (const a of Array.isArray(ativs) ? ativs : []) {
            const st = normPeticao(a?.statusAtividade ?? a?.status ?? '');
            if (st.includes('concluid') || st.includes('cancelad') || st.includes('excluid')) continue;
            const obs = String(a?.observacao ?? a?.descricao ?? '').trim();
            if (obs) abertos.push(obs);
          }
          for (const c of Array.isArray(coms) ? coms : []) {
            const obs = String(c?.descricao ?? c?.observacao ?? '').trim();
            if (obs) abertos.push(obs);
          }
          ctx.gigsAbertos = abertos;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (extrasPromessas.length) {
    await Promise.all(extrasPromessas);
  }

  // Motor único de quórum de partes após marco (`tl_quorum_partes`)
  if (metaEfetiva.quorumConsultas?.length && ctx.timelineDocs?.length) {
    const quorumMap: Record<string, ResultadoQuorumPartes> = { ...(ctx.quorumResultados ?? {}) };
    const partesBrutas = await obterPartesPorPolo(idProcesso, client).catch(() => null);
    const partesQuorum = [
      ...(partesBrutas?.ativo ?? []).map((p) => ({
        nome: p.nome,
        polo: 'ativo',
        procuradoria: Boolean((p as unknown as Record<string, unknown>).procuradoria),
        advogados: ((p as unknown as { representantes?: Array<{ nome?: string }> }).representantes ?? [])
          .map((r) => String(r?.nome ?? '').trim())
          .filter(Boolean),
      })),
      ...(partesBrutas?.passivo ?? []).map((p) => ({
        nome: p.nome,
        polo: 'passivo',
        procuradoria: Boolean((p as unknown as Record<string, unknown>).procuradoria),
        advogados: ((p as unknown as { representantes?: Array<{ nome?: string }> }).representantes ?? [])
          .map((r) => String(r?.nome ?? '').trim())
          .filter(Boolean),
      })),
    ];

    for (const q of metaEfetiva.quorumConsultas as QuorumConsultaMeta[]) {
      if (quorumMap[q.chave]) continue;
      const termosMarco = q.marcoTermos
        .split(';')
        .map((t) => normPeticao(t))
        .filter(Boolean);
      const tipoMarco = normPeticao(q.marcoTipo || 'despacho');
      let marcoId: number | null = null;
      let checados = 0;
      for (const doc of ctx.timelineDocs) {
        const dRec = doc as unknown as TimelineItem;
        const ta = tipoAtoJudicialDoc(dRec);
        if (!ta) continue;
        if (tipoMarco !== 'qualquer' && ta !== tipoMarco) continue;
        checados += 1;
        const idDoc = Number(doc.id ?? doc.idDocumento ?? 0);
        if (!idDoc) continue;
        if (!termosMarco.length) {
          marcoId = idDoc;
          break;
        }
        const txtMarco = normPeticao(
          CACHE_TEXTO_ATO_TIMELINE.get(`${idProcesso}:${idDoc}`) ??
            (await extrairTextoDocumentoApi(idProcesso, idDoc, client, 2).catch(() => '')),
        );
        if (termosMarco.some((t) => txtMarco.includes(t))) {
          marcoId = idDoc;
          break;
        }
        if (checados >= q.marcoQtd) break;
      }
      const filtroTermos = q.quorumFiltro
        .split(';')
        .map((t) => t.trim())
        .filter(Boolean);
      quorumMap[q.chave] = avaliarQuorumPartesAposMarco({
        partes: partesQuorum,
        timelineDocs: ctx.timelineDocs,
        marcoId,
        quemManifesta: q.quorumPublico,
        poloReferencia: ctx.polo,
        filtroTermos,
      });
    }
    ctx.quorumResultados = quorumMap;
  }

  return ctx;
}

// ── Persistência editável das regras da Rotina Petição ───────────────────────

