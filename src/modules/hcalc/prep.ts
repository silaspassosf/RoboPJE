// Preparação pré-overlay do módulo HCalc (100% API-first).
// Portado de 88c540e:Script/calc/BASE/hcalc-prep.js.

import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import {
  type ParteProcesso,
  extrairLista,
  obterPartes,
  obterTimeline,
} from '@/pje-api/processo';

export interface ParteHcalc {
  nome: string;
  documento: string;
  tipo: 'AUTOR' | 'REU' | 'TERCEIRO';
  ordem: string;
  idPessoa?: number;
  representantes: Array<{ nome: string; oab: string; tipo: string }>;
}

export interface DocumentoTimelineHcalc {
  id: string;
  uid: string;
  titulo: string;
  tipo: string;
  data: string;
  responsavel: string;
  tipoPolo: string;
  categoria:
    | 'planilha'
    | 'sentenca'
    | 'acordao'
    | 'laudo'
    | 'esclarecimento'
    | 'deposito'
    | 'edital'
    | 'recurso'
    | 'outro';
  bruto: Record<string, unknown>;
}

export interface PeritoPrepHcalc {
  nome: string;
  documento: string;
  fase: 'conhecimento' | 'liquidacao';
  especialidade: 'contabil' | 'medica' | 'tecnica' | 'geral';
  ehRogerio: boolean;
}

export interface DadosPrepHcalc {
  idProcesso: number;
  partes: {
    ativo: ParteHcalc[];
    passivo: ParteHcalc[];
    terceiros: ParteHcalc[];
  };
  documentos: {
    planilhas: DocumentoTimelineHcalc[];
    sentencas: DocumentoTimelineHcalc[];
    acordaos: DocumentoTimelineHcalc[];
    laudos: DocumentoTimelineHcalc[];
    esclarecimentos: DocumentoTimelineHcalc[];
    depositos: DocumentoTimelineHcalc[];
    editais: DocumentoTimelineHcalc[];
    recursos: DocumentoTimelineHcalc[];
  };
  sentencaPrincipal: DocumentoTimelineHcalc | null;
  esclarecimentoPerito: DocumentoTimelineHcalc | null;
  peritosConhecimento: PeritoPrepHcalc[];
  peritosLiquidacao: PeritoPrepHcalc[];
  peritosTodos: PeritoPrepHcalc[];
  temCalculoPje: boolean;
  totalItensTimeline: number;
}

function formatarDataBr(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso?.[1] && mIso[2] && mIso[3]) {
    return `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
  }
  const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) return mBr[0];
  return s;
}

function mapearPartes(
  lista: ParteProcesso[] | undefined,
  tipo: ParteHcalc['tipo'],
): ParteHcalc[] {
  return (lista ?? []).map((p, idx) => ({
    nome: String(p.nome ?? '').trim(),
    documento: String(p.documento ?? p.cpf ?? p.cnpj ?? '').trim(),
    tipo,
    ordem: `${idx + 1}ª`,
    idPessoa: p.idPessoa ?? p.id,
    representantes: (p.representantes ?? []).map((r) => ({
      nome: String(r.nome ?? '').trim(),
      oab: String(r.numeroOab ?? '').trim(),
      tipo: String((r as Record<string, unknown>).tipo ?? '').trim(),
    })),
  }));
}

export function classificarItemTimelineHcalc(
  raw: Record<string, unknown>,
): DocumentoTimelineHcalc {
  const id = String(raw.id ?? raw.idDocumento ?? '').trim();
  const uid = String(raw.idUnicoDocumento ?? raw.codigoDocumento ?? id).trim();
  const titulo = String(raw.titulo ?? raw.descricao ?? raw.nome ?? '').trim();
  const tipo = String(raw.tipo ?? raw.tipoDocumento ?? '').trim();
  const data = formatarDataBr(raw.data ?? raw.dataJuntada ?? raw.dataInclusao ?? '');
  const responsavel = String(
    raw.nomeResponsavel ?? raw.nomeSignatario ?? raw.usuarioInclusao ?? '',
  ).trim();
  const tipoPolo = String(raw.tipoPolo ?? raw.polo ?? raw.participacaoProcesso ?? '').trim();

  const textoNorm = normalizarTexto(`${titulo} ${tipo}`);

  let categoria: DocumentoTimelineHcalc['categoria'] = 'outro';

  if (
    textoNorm.includes('esclarecimento') &&
    (textoNorm.includes('laudo') || textoNorm.includes('peric') || textoNorm.includes('perit'))
  ) {
    categoria = 'esclarecimento';
  } else if (
    textoNorm.includes('planilha') ||
    textoNorm.includes('pjecalc') ||
    textoNorm.includes('calculo') ||
    textoNorm.includes('liquidacao') ||
    (textoNorm.includes('laudo') && textoNorm.includes('contab'))
  ) {
    categoria = 'planilha';
  } else if (
    textoNorm.includes('laudo pericial') ||
    textoNorm.includes('laudo medico') ||
    textoNorm.includes('laudo tecnico') ||
    textoNorm.includes('pericia')
  ) {
    categoria = 'laudo';
  } else if (
    textoNorm.includes('acordao') ||
    textoNorm.includes('decisao colegiada')
  ) {
    categoria = 'acordao';
  } else if (
    textoNorm.includes('sentenca') &&
    !textoNorm.includes('embargos') &&
    !textoNorm.includes('liquidacao')
  ) {
    categoria = 'sentenca';
  } else if (
    textoNorm.includes('deposito recursal') ||
    textoNorm.includes('deposito judicial') ||
    textoNorm.includes('guia de deposito') ||
    textoNorm.includes('seguro garantia') ||
    textoNorm.includes('comprovante de deposito') ||
    textoNorm.includes('comprovante de pagamento') ||
    textoNorm.includes('siscondj')
  ) {
    categoria = 'deposito';
  } else if (textoNorm.includes('edital')) {
    categoria = 'edital';
  } else if (
    textoNorm.includes('recurso ordinario') ||
    textoNorm.includes('recurso de revista') ||
    textoNorm.includes('agravo de peticao') ||
    textoNorm.includes('agravo de instrumento')
  ) {
    categoria = 'recurso';
  }

  return {
    id,
    uid,
    titulo,
    tipo,
    data,
    responsavel,
    tipoPolo,
    categoria,
    bruto: raw,
  };
}

function ehNomePeritoContabil(nome: string, contextoNorm = ''): boolean {
  const n = normalizarTexto(nome);
  if (n.includes('rogerio')) return true;
  if (contextoNorm.includes('contab') || contextoNorm.includes('calculo') || contextoNorm.includes('liquidacao')) {
    return true;
  }
  return false;
}

function inferirEspecialidadePerito(nome: string, contextoNorm: string): PeritoPrepHcalc['especialidade'] {
  if (ehNomePeritoContabil(nome, contextoNorm)) return 'contabil';
  if (contextoNorm.includes('medic') || contextoNorm.includes('ortoped') || contextoNorm.includes('psiquiat')) {
    return 'medica';
  }
  if (contextoNorm.includes('engenh') || contextoNorm.includes('insalubr') || contextoNorm.includes('periculos') || contextoNorm.includes('tecnic')) {
    return 'tecnica';
  }
  return 'geral';
}

function dedupPeritos(lista: PeritoPrepHcalc[]): PeritoPrepHcalc[] {
  const vistos = new Map<string, PeritoPrepHcalc>();
  for (const p of lista) {
    const chave = normalizarTexto(p.nome);
    if (!chave) continue;
    const existente = vistos.get(chave);
    if (!existente) {
      vistos.set(chave, p);
    } else if (existente.especialidade === 'geral' && p.especialidade !== 'geral') {
      vistos.set(chave, { ...existente, especialidade: p.especialidade, fase: p.fase });
    }
  }
  return Array.from(vistos.values());
}

/**
 * Executa a coleta pré-overlay completa do processo via API REST do PJe:
 * partes, timeline classificada, peritos (conhecimento vs liquidação) e `temCalculoPje`.
 */
export async function prepararDadosProcessoHcalc(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<DadosPrepHcalc> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('idProcesso inválido para preparação HCalc.');
  }

  const [partesRes, timelineRes, peritosApiRes, temCalculoPje] = await Promise.all([
    obterPartes(pid, client).catch(() => ({ ATIVO: [], PASSIVO: [], TERCEIROS: [] })),
    obterTimeline(pid, { somenteDocumentosAssinados: true }, client).catch(() => []),
    client
      .request<unknown>(`/pje-comum-api/api/processos/id/${pid}/peritos`)
      .then((r) => extrairLista<Record<string, unknown>>(r.data))
      .catch(() => [] as Record<string, unknown>[]),
    client
      .request<unknown>('/pje-comum-api/api/calculos/processo', {
        params: { idProcesso: pid },
      })
      .then((r) => {
        const lista = extrairLista<unknown>(r.data);
        return lista.length > 0;
      })
      .catch(() => false),
  ]);

  const partes = {
    ativo: mapearPartes(partesRes.ATIVO, 'AUTOR'),
    passivo: mapearPartes(partesRes.PASSIVO, 'REU'),
    terceiros: mapearPartes(partesRes.TERCEIROS, 'TERCEIRO'),
  };

  const docsClassificados = (Array.isArray(timelineRes) ? timelineRes : [])
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map(classificarItemTimelineHcalc);

  const documentos: DadosPrepHcalc['documentos'] = {
    planilhas: docsClassificados.filter((d) => d.categoria === 'planilha'),
    sentencas: docsClassificados.filter((d) => d.categoria === 'sentenca'),
    acordaos: docsClassificados.filter((d) => d.categoria === 'acordao'),
    laudos: docsClassificados.filter((d) => d.categoria === 'laudo'),
    esclarecimentos: docsClassificados.filter((d) => d.categoria === 'esclarecimento'),
    depositos: docsClassificados.filter((d) => d.categoria === 'deposito'),
    editais: docsClassificados.filter((d) => d.categoria === 'edital'),
    recursos: docsClassificados.filter((d) => d.categoria === 'recurso'),
  };

  // Coleta e classifica peritos (API /peritos + terceiros + signatários de laudos/esclarecimentos)
  const peritosBrutos: PeritoPrepHcalc[] = [];

  for (const p of peritosApiRes) {
    const pessoa = (p.pessoa as Record<string, unknown> | undefined) ?? undefined;
    const nome = String(p.nome ?? pessoa?.nome ?? '').trim();
    if (!nome) continue;
    const doc = String(p.documento ?? p.cpf ?? pessoa?.documento ?? '').trim();
    const ctxNorm = normalizarTexto(
      `${String(p.especialidade ?? '')} ${String(p.tipo ?? '')} ${String(p.descricao ?? '')}`,
    );
    const especialidade = inferirEspecialidadePerito(nome, ctxNorm);
    const ehRogerio = normalizarTexto(nome).includes('rogerio');
    peritosBrutos.push({
      nome,
      documento: doc,
      fase: especialidade === 'contabil' ? 'liquidacao' : 'conhecimento',
      especialidade,
      ehRogerio,
    });
  }

  for (const t of partes.terceiros) {
    const ctxNorm = normalizarTexto(`${t.nome} ${t.tipo}`);
    if (ctxNorm.includes('perit') || ctxNorm.includes('rogerio')) {
      const especialidade = inferirEspecialidadePerito(t.nome, ctxNorm);
      peritosBrutos.push({
        nome: t.nome,
        documento: t.documento,
        fase: especialidade === 'contabil' ? 'liquidacao' : 'conhecimento',
        especialidade,
        ehRogerio: normalizarTexto(t.nome).includes('rogerio'),
      });
    }
  }

  for (const doc of [...documentos.laudos, ...documentos.esclarecimentos]) {
    if (!doc.responsavel) continue;
    const ctxNorm = normalizarTexto(`${doc.titulo} ${doc.tipo}`);
    const especialidade = inferirEspecialidadePerito(doc.responsavel, ctxNorm);
    peritosBrutos.push({
      nome: doc.responsavel,
      documento: '',
      fase: especialidade === 'contabil' ? 'liquidacao' : 'conhecimento',
      especialidade,
      ehRogerio: normalizarTexto(doc.responsavel).includes('rogerio'),
    });
  }

  const peritosTodos = dedupPeritos(peritosBrutos);
  const peritosLiquidacao = peritosTodos.filter((p) => p.fase === 'liquidacao');
  const peritosConhecimento = peritosTodos.filter((p) => p.fase === 'conhecimento');

  const esclarecimentoPerito =
    documentos.esclarecimentos.find((d) => normalizarTexto(d.responsavel).includes('rogerio')) ??
    documentos.esclarecimentos[0] ??
    null;

  return {
    idProcesso: pid,
    partes,
    documentos,
    sentencaPrincipal: documentos.sentencas[0] ?? null,
    esclarecimentoPerito,
    peritosConhecimento,
    peritosLiquidacao,
    peritosTodos,
    temCalculoPje,
    totalItensTimeline: docsClassificados.length,
  };
}
