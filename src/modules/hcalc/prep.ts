// Preparação pré-overlay do módulo HCalc (100% API-first).
// Portado e alinhado com Script/calc/BASE/hcalc-prep.js.

import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import {
  type ParteProcesso,
  extrairLista,
  obterPartesPorPolo,
  obterPeritosProcesso,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import { lerPrimeiraPaginaDocumentoHcalcApi, lerTextoDocumentoHcalcApi } from './pdf-reader';

export interface RepresentanteParteHcalc {
  nome: string;
  oab: string;
  tipo: string;
  idPessoa?: number;
}

export interface ParteHcalc {
  nome: string;
  documento: string;
  tipo: 'AUTOR' | 'REU' | 'TERCEIRO';
  ordem: string;
  idPessoa?: number;
  papelOriginal?: string;
  representantes: RepresentanteParteHcalc[];
}

export type SubtipoRecursoHcalc = 'RO' | 'RR' | 'RA' | 'AI' | 'AP' | 'ED' | 'OUTRO';

export type TipoAnexoRecursoHcalc = 'Depósito' | 'Custas' | 'Garantia' | 'Anexo';

export interface AnexoDocumentoTimelineHcalc {
  id: string;
  idDoc: number | null;
  uid: string;
  titulo: string;
  texto: string;
  data: string;
  tipo: TipoAnexoRecursoHcalc;
  ordem: number;
  href: string | null;
}

export type CategoriaDocumentoTimelineHcalc =
  | 'planilha'
  | 'sentenca'
  | 'acordao'
  | 'embargos'
  | 'decisao_liquidacao'
  | 'laudo'
  | 'esclarecimento'
  | 'deposito'
  | 'edital'
  | 'recurso'
  | 'despacho'
  | 'hon_ajjt'
  | 'outro';

export interface DocumentoTimelineHcalc {
  id: string;
  idDoc: number | null;
  uid: string;
  titulo: string;
  tipo: string;
  data: string;
  href: string | null;
  responsavel: string;
  tipoPolo: string;
  categoria: CategoriaDocumentoTimelineHcalc;
  subtipoRecurso?: SubtipoRecursoHcalc;
  poloResolvido?: 'ATIVO' | 'PASSIVO' | 'TERCEIROS' | null;
  depositante?: string;
  parteInativa?: boolean;
  anexos: AnexoDocumentoTimelineHcalc[];
  bruto: Record<string, unknown>;
}

export interface RecursoPassivoPrepHcalc {
  tipo: SubtipoRecursoHcalc;
  texto: string;
  titulo: string;
  href: string | null;
  uid: string;
  idDoc: number | null;
  data: string;
  depositante: string;
  polo: 'PASSIVO';
}

export interface RecursoComAnexosPrepHcalc {
  tipo: SubtipoRecursoHcalc;
  texto: string;
  titulo: string;
  href: string | null;
  uid: string;
  idDoc: number | null;
  idProcesso: string;
  data: string;
  depositante: string;
  polo: 'ATIVO' | 'PASSIVO' | 'TERCEIROS' | null;
  parteInativa?: boolean;
  anexos: AnexoDocumentoTimelineHcalc[];
}

export interface AtalhoDocumentoHcalc {
  id: string;
  idDoc: number | null;
  uid: string;
  rotulo: string;
  titulo: string;
  tipo: string;
  categoria: 'sentenca' | 'acordao' | 'embargos' | 'decisao_liquidacao' | 'recurso';
  subtipo?: SubtipoRecursoHcalc;
  data: string;
  href: string | null;
  polo?: 'ATIVO' | 'PASSIVO' | 'TERCEIROS' | null;
  depositante?: string;
  parteInativa?: boolean;
  anexos?: AnexoDocumentoTimelineHcalc[];
}

export interface GrupoAtalhosHcalc {
  sentenca: AtalhoDocumentoHcalc | null;
  sentencas: AtalhoDocumentoHcalc[];
  acordaos: AtalhoDocumentoHcalc[];
  embargos: AtalhoDocumentoHcalc[];
  decisoesLiquidacao: AtalhoDocumentoHcalc[];
  recursos: AtalhoDocumentoHcalc[];
  recursosPassivo: RecursoPassivoPrepHcalc[];
  recursosComAnexos: RecursoComAnexosPrepHcalc[];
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
  advogadosPoloAtivo: string[];
  advogadosPoloPassivo: string[];
  peritosNomes: string[];
  documentos: {
    planilhas: DocumentoTimelineHcalc[];
    sentencas: DocumentoTimelineHcalc[];
    acordaos: DocumentoTimelineHcalc[];
    embargos: DocumentoTimelineHcalc[];
    decisoesLiquidacao: DocumentoTimelineHcalc[];
    laudos: DocumentoTimelineHcalc[];
    esclarecimentos: DocumentoTimelineHcalc[];
    depositos: DocumentoTimelineHcalc[];
    editais: DocumentoTimelineHcalc[];
    recursos: DocumentoTimelineHcalc[];
  };
  atalhos: GrupoAtalhosHcalc;
  recursosPassivo: RecursoPassivoPrepHcalc[];
  recursosComAnexos: RecursoComAnexosPrepHcalc[];
  sentencaPrincipal: DocumentoTimelineHcalc | null;
  esclarecimentoPerito: DocumentoTimelineHcalc | null;
  peritosConhecimento: PeritoPrepHcalc[];
  peritosLiquidacao: PeritoPrepHcalc[];
  peritosTodos: PeritoPrepHcalc[];
  temCalculoPje: boolean;
  totalItensTimeline: number;
}

interface AdvogadoParteEntrada {
  nomeParte: string;
  polo: 'ATIVO' | 'PASSIVO' | 'TERCEIROS';
}

interface AdvogadoPartesIndice {
  byId: Map<string, AdvogadoParteEntrada[]>;
  byNome: Map<string, AdvogadoParteEntrada[]>;
  ativo: Array<{ nome: string }>;
  passivo: Array<{ nome: string }>;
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

function parseTimestampDataBr(dataBr: string): number {
  const m = String(dataBr || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m?.[1] || !m[2] || !m[3]) return 0;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

/**
 * Monta o href sintético de documento do PJe usado nos atalhos da timeline
 * (`/pjekz/processo/{idProcesso}/detalhe?documentoId={uid}`).
 */
export function montarHrefDocumentoHcalc(
  uid: string | null | undefined,
  idProcesso?: number | string | null,
): string | null {
  const uidLimpo = String(uid ?? '').trim();
  if (!uidLimpo) return null;
  const pid = idProcesso != null ? String(idProcesso).trim() : '';
  const caminho = `/pjekz/processo/${pid}/detalhe?documentoId=${encodeURIComponent(uidLimpo)}`;
  try {
    const origin =
      typeof globalThis.location?.origin === 'string' &&
      globalThis.location.origin !== 'null' &&
      /^https?:\/\//i.test(globalThis.location.origin)
        ? globalThis.location.origin
        : '';
    return origin ? `${origin}${caminho}` : caminho;
  } catch {
    return caminho;
  }
}

/**
 * Classifica um anexo de recurso pela descrição/título, fiel ao `classificarAnexo` de `hcalc-prep.js`.
 */
export function classificarAnexoRecursoHcalc(textoAnexo: string): {
  tipo: TipoAnexoRecursoHcalc;
  ordem: number;
} {
  const t = normalizarTexto(textoAnexo || '');
  if (/jurisprudencia|sentenca|isencao/.test(t)) return { tipo: 'Anexo', ordem: 4 };
  if (/deposito|preparo/.test(t)) return { tipo: 'Depósito', ordem: 1 };
  if (/\bgru\b|custas/.test(t)) return { tipo: 'Custas', ordem: 2 };
  if (/garantia|seguro|susep|apolice/.test(t)) return { tipo: 'Garantia', ordem: 3 };
  return { tipo: 'Anexo', ordem: 4 };
}

/**
 * Limpa e normaliza nome de pessoa/advogado/perito vindo da API do PJe.
 */
export function limparNomePessoaHcalc(raw: unknown): string {
  const limpo = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s*\((?:advogad[oa]|procurador[a]?|oab[^)]*|perit[oa][^)]*)\)\s*/gi, ' ')
    .replace(/\s*[-–—]\s*oab\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo;
}

/**
 * Deduplica nomes de pessoas preservando a primeira grafia limpa (case/accent-insensitive).
 */
export function dedupNomesHcalc(nomes: Iterable<string>): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const raw of nomes) {
    const limpo = limparNomePessoaHcalc(raw);
    if (limpo.length < 3) continue;
    const chave = normalizarTexto(limpo);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(limpo);
  }
  return saida;
}

function extrairRepresentantesBrutos(parte: ParteProcesso): RepresentanteParteHcalc[] {
  const raw = parte as Record<string, unknown>;
  const listas: unknown[] = [raw.representantes, raw.advogados, raw.procuradores];
  const vistos = new Set<string>();
  const resultado: RepresentanteParteHcalc[] = [];

  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const item of lista) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const pessoa =
        r.pessoa && typeof r.pessoa === 'object'
          ? (r.pessoa as Record<string, unknown>)
          : undefined;
      const nome = limparNomePessoaHcalc(
        r.nome ?? r.nomeRepresentante ?? r.nomeAdvogado ?? pessoa?.nome ?? '',
      );
      if (!nome) continue;
      const chave = normalizarTexto(nome);
      if (!chave || vistos.has(chave)) continue;
      vistos.add(chave);
      const idNum = Number(r.idPessoa ?? r.id ?? pessoa?.id ?? NaN);
      resultado.push({
        nome,
        oab: String(r.numeroOab ?? r.oab ?? '').trim(),
        tipo: String(r.tipo ?? r.tipoRepresentante ?? r.papel ?? '').trim(),
        idPessoa: Number.isFinite(idNum) && idNum > 0 ? idNum : undefined,
      });
    }
  }

  return resultado;
}

/**
 * Extrai todos os nomes limpos e deduplicados dos advogados/representantes/procuradores
 * vinculados a uma lista de partes de determinado polo.
 */
export function extrairNomesAdvogadosPartes(partesRaw: ParteProcesso[] | undefined): string[] {
  const nomes: string[] = [];
  for (const parte of partesRaw ?? []) {
    if (!parte || typeof parte !== 'object') continue;
    for (const rep of extrairRepresentantesBrutos(parte)) {
      if (rep.nome) nomes.push(rep.nome);
    }
  }
  return dedupNomesHcalc(nomes);
}

function extrairPapelOriginalParte(parte: ParteProcesso): string {
  const raw = parte as Record<string, unknown>;
  const campos = [
    raw.tipo,
    raw.tipoParte,
    raw.descricaoTipoParte,
    raw.papel,
    raw.tipoParticipacao,
    raw.participacao,
    raw.qualificacao,
    raw.especialidade,
  ];
  return campos
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

function mapearPartes(
  lista: ParteProcesso[] | undefined,
  tipo: ParteHcalc['tipo'],
): ParteHcalc[] {
  return (lista ?? []).map((p, idx) => {
    const idNum = Number(p.idPessoa ?? p.id ?? NaN);
    return {
      nome: limparNomePessoaHcalc(p.nome ?? ''),
      documento: String(p.documento ?? p.cpf ?? p.cnpj ?? '').trim(),
      tipo,
      ordem: `${idx + 1}ª`,
      idPessoa: Number.isFinite(idNum) && idNum > 0 ? idNum : undefined,
      papelOriginal: extrairPapelOriginalParte(p) || undefined,
      representantes: extrairRepresentantesBrutos(p),
    };
  });
}

function mapearAnexosTimeline(
  rawAnexos: unknown,
  idProcesso?: number | string | null,
): AnexoDocumentoTimelineHcalc[] {
  if (!Array.isArray(rawAnexos) || rawAnexos.length === 0) return [];
  const vistos = new Set<string>();
  const anexos: AnexoDocumentoTimelineHcalc[] = [];

  for (const item of rawAnexos) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const idRaw = String(a.id ?? a.idDocumento ?? '').trim();
    const idNum = Number(idRaw);
    const idDoc = Number.isFinite(idNum) && idNum > 0 ? idNum : null;
    const uid = String(a.idUnicoDocumento ?? a.codigoDocumento ?? idRaw).trim();
    const chaveDedup = uid || (idDoc ? `doc:${idDoc}` : '');
    if (chaveDedup) {
      if (vistos.has(chaveDedup)) continue;
      vistos.add(chaveDedup);
    }

    const titulo = String(a.titulo ?? a.nomeDocumento ?? a.descricao ?? a.nome ?? '').trim();
    const tipoRaw = String(a.tipo ?? a.tipoDocumento ?? '').trim();
    const data = formatarDataBr(a.data ?? a.dataJuntada ?? a.atualizadoEm ?? a.dataInclusao ?? '');
    const cls = classificarAnexoRecursoHcalc(`${titulo} ${tipoRaw}`.trim());
    anexos.push({
      id: uid || idRaw,
      idDoc,
      uid,
      titulo,
      texto: titulo,
      data,
      tipo: cls.tipo,
      ordem: cls.ordem,
      href: montarHrefDocumentoHcalc(uid || idRaw, idProcesso),
    });
  }

  return anexos.sort((a, b) => a.ordem - b.ordem);
}

function detectarSubtipoRecurso(textoNorm: string): SubtipoRecursoHcalc | null {
  if (/\brecurso\s+de\s+revista\b/.test(textoNorm)) return 'RR';
  if (/\brecurso[\s-]*adesivo\b/.test(textoNorm)) return 'RA';
  if (/\brecurso\s+ordinario\b/.test(textoNorm)) return 'RO';
  if (/\bagravo\s+de\s+peticao\b/.test(textoNorm)) return 'AP';
  if (/\bagravo\s+de\s+instrumento\b/.test(textoNorm)) return 'AI';
  if (
    /\bagravo\s+interno\b/.test(textoNorm) ||
    /\bagravo\s+regimental\b/.test(textoNorm) ||
    /\brecurso\s+extraordinario\b/.test(textoNorm)
  ) {
    return 'OUTRO';
  }
  return null;
}

export function classificarItemTimelineHcalc(
  raw: Record<string, unknown>,
  idProcesso?: number | string | null,
): DocumentoTimelineHcalc {
  const id = String(raw.id ?? raw.idDocumento ?? '').trim();
  const idNum = Number(id);
  const idDoc = Number.isFinite(idNum) && idNum > 0 ? idNum : null;
  const uid = String(raw.idUnicoDocumento ?? raw.codigoDocumento ?? id).trim();
  const titulo = String(
    raw.titulo ?? raw.nomeDocumento ?? raw.descricao ?? raw.nome ?? '',
  ).trim();
  const tipo = String(raw.tipo ?? raw.tipoDocumento ?? '').trim();
  const data = formatarDataBr(
    raw.data ?? raw.dataJuntada ?? raw.atualizadoEm ?? raw.dataInclusao ?? '',
  );
  const responsavel = limparNomePessoaHcalc(
    raw.nomeResponsavel ?? raw.nomeSignatario ?? raw.usuarioInclusao ?? '',
  );
  const tipoPolo = String(
    raw.tipoPolo ?? raw.polo ?? raw.participacaoProcesso ?? raw.tipoItemTimeline ?? '',
  ).trim();

  const tipoNorm = normalizarTexto(tipo);
  const textoNorm = normalizarTexto(
    [
      raw.titulo,
      raw.nomeDocumento,
      raw.descricao,
      raw.nome,
      raw.tipo,
      raw.tipoDocumento,
    ]
      .filter(Boolean)
      .join(' '),
  );

  const ehAtoAuxiliar = /\b(certidao|intimacao|oficio|notificacao|alvara|contrarrazoes|contra[\s-]*razoes)\b/.test(
    tipoNorm,
  );
  const ehNaoRecurso =
    /\b(decisao|despacho|certidao|intimacao|oficio|notificacao|alvara|contrarrazoes|contra[\s-]*razoes)\b/.test(
      tipoNorm,
    ) ||
    /\b(decisao|despacho|certidao|intimacao|oficio|notificacao|alvara|contrarrazoes|contra[\s-]*razoes)\b/.test(
      textoNorm,
    );

  let categoria: CategoriaDocumentoTimelineHcalc = 'outro';
  let subtipoRecurso: SubtipoRecursoHcalc | undefined;

  const subtipoRec = !ehNaoRecurso ? detectarSubtipoRecurso(textoNorm) : null;

  if (
    textoNorm.includes('esclarecimento') &&
    (textoNorm.includes('laudo') || textoNorm.includes('peric') || textoNorm.includes('perit'))
  ) {
    categoria = 'esclarecimento';
  } else if (/periciai.*aj.*jt|periciai.*aj|perito.*aj.*jt/.test(textoNorm)) {
    categoria = 'hon_ajjt';
  } else if (
    (textoNorm.includes('acordao') || textoNorm.includes('decisao colegiada')) &&
    !textoNorm.includes('intima') &&
    !ehAtoAuxiliar
  ) {
    categoria = 'acordao';
  } else if (
    (/\bembargos\s+de\s+declaracao\b/.test(textoNorm) ||
      /\bembargos\s+declaratorios\b/.test(textoNorm) ||
      (textoNorm.includes('sentenca') && textoNorm.includes('embargos'))) &&
    !ehAtoAuxiliar
  ) {
    categoria = 'embargos';
    subtipoRecurso = 'ED';
  } else if (
    ((textoNorm.includes('sentenca') && textoNorm.includes('liquidacao')) ||
      (textoNorm.includes('decisao') &&
        (textoNorm.includes('liquidacao') ||
          textoNorm.includes('impugnacao') ||
          textoNorm.includes('homologacao'))) ||
      textoNorm.includes('impugnacao a sentenca de liquidacao') ||
      textoNorm.includes('embargos a execucao')) &&
    !ehAtoAuxiliar
  ) {
    categoria = 'decisao_liquidacao';
  } else if (
    textoNorm.includes('sentenca') &&
    !textoNorm.includes('embargos') &&
    !textoNorm.includes('liquidacao') &&
    !ehAtoAuxiliar &&
    !textoNorm.includes('intimacao de sentenca') &&
    !textoNorm.includes('certidao de sentenca')
  ) {
    categoria = 'sentenca';
  } else if (subtipoRec) {
    categoria = 'recurso';
    subtipoRecurso = subtipoRec;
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
  } else if (/\bdespacho\b/.test(tipoNorm) || /\bdespacho\b/.test(textoNorm)) {
    categoria = 'despacho';
  }

  return {
    id,
    idDoc,
    uid,
    titulo,
    tipo,
    data,
    href: montarHrefDocumentoHcalc(uid || id, idProcesso),
    responsavel,
    tipoPolo,
    categoria,
    subtipoRecurso,
    anexos: mapearAnexosTimeline(raw.anexos, idProcesso),
    bruto: raw,
  };
}

function construirIndiceAdvogadosPartes(partesRaw: {
  ativo: ParteProcesso[];
  passivo: ParteProcesso[];
  terceiros: ParteProcesso[];
}): AdvogadoPartesIndice {
  const byId = new Map<string, AdvogadoParteEntrada[]>();
  const byNome = new Map<string, AdvogadoParteEntrada[]>();
  const ativo: Array<{ nome: string }> = [];
  const passivo: Array<{ nome: string }> = [];

  const adicionar = (
    mapa: Map<string, AdvogadoParteEntrada[]>,
    chave: string,
    nomeParte: string,
    polo: AdvogadoParteEntrada['polo'],
  ) => {
    if (!chave) return;
    const lista = mapa.get(chave) ?? [];
    if (!lista.some((e) => e.nomeParte === nomeParte && e.polo === polo)) {
      lista.push({ nomeParte, polo });
    }
    mapa.set(chave, lista);
  };

  const registrar = (lista: ParteProcesso[] | undefined, polo: AdvogadoParteEntrada['polo']) => {
    for (const parte of lista ?? []) {
      const nomeParte = limparNomePessoaHcalc(parte.nome ?? '');
      if (!nomeParte) continue;
      if (polo === 'ATIVO') ativo.push({ nome: nomeParte });
      if (polo === 'PASSIVO') passivo.push({ nome: nomeParte });
      const idParte = parte.idPessoa ?? parte.id;
      if (idParte != null) adicionar(byId, String(idParte), nomeParte, polo);
      adicionar(byNome, normalizarTexto(nomeParte), nomeParte, polo);

      for (const rep of extrairRepresentantesBrutos(parte)) {
        if (rep.idPessoa != null) adicionar(byId, String(rep.idPessoa), nomeParte, polo);
        adicionar(byNome, normalizarTexto(rep.nome), nomeParte, polo);
      }
    }
  };

  registrar(partesRaw.ativo, 'ATIVO');
  registrar(partesRaw.passivo, 'PASSIVO');
  registrar(partesRaw.terceiros, 'TERCEIROS');

  return { byId, byNome, ativo, passivo };
}

function inferirPoloDasPartes(
  partesEncontradas: AdvogadoParteEntrada[],
): 'ATIVO' | 'PASSIVO' | 'TERCEIROS' | null {
  if (!Array.isArray(partesEncontradas) || partesEncontradas.length === 0) return null;
  const temPassivo = partesEncontradas.some((p) => p.polo === 'PASSIVO');
  const temAtivo = partesEncontradas.some((p) => p.polo === 'ATIVO');
  if (temPassivo && !temAtivo) return 'PASSIVO';
  if (temAtivo && !temPassivo) return 'ATIVO';
  if (temPassivo) return 'PASSIVO';
  return partesEncontradas[0]?.polo ?? null;
}

function resolverResponsavelRecursoLocal(
  doc: DocumentoTimelineHcalc,
  indice: AdvogadoPartesIndice,
): { partes: AdvogadoParteEntrada[]; polo: 'ATIVO' | 'PASSIVO' | 'TERCEIROS' | null } {
  const raw = doc.bruto;

  // 1. Prioridade primária: polo explícito retornado pela API /timeline (tipoPolo / polo / participacaoProcesso)
  const tipoPoloNorm = normalizarTexto(String(raw.tipoPolo ?? raw.polo ?? ''));
  const partProcNorm = normalizarTexto(String(raw.participacaoProcesso ?? ''));

  const ehAtivoTimeline =
    tipoPoloNorm === 'ativo' ||
    (/\b(reclamante|autor|autora|exequente|requerente|impetrante)\b/.test(partProcNorm) &&
      !/\b(reclamad|reu|executad|requerid)\b/.test(partProcNorm));

  const ehPassivoTimeline =
    tipoPoloNorm === 'passivo' || /\b(reclamad|reu|executad|requerid)\b/.test(partProcNorm);

  // Busca auxiliar de partes vinculadas ao signatário (usada para identificar qual reclamada/parte)
  const buscarPartesSignatario = (): AdvogadoParteEntrada[] => {
    const idSig = raw.idSignatario ?? raw.idUsuario;
    if (idSig != null) {
      const hitId = indice.byId.get(String(idSig));
      if (hitId && hitId.length > 0) return hitId;
    }
    const candidatosNome = [
      raw.nomeSignatario,
      raw.nomeResponsavel,
      raw.nomeParte,
      raw.nomeAutor,
      doc.responsavel,
    ];
    for (const cand of candidatosNome) {
      const norm = normalizarTexto(limparNomePessoaHcalc(cand));
      if (!norm) continue;
      const hitNome = indice.byNome.get(norm);
      if (hitNome && hitNome.length > 0) return hitNome;
    }
    return [];
  };

  if (ehAtivoTimeline) {
    const hits = buscarPartesSignatario().filter((p) => p.polo === 'ATIVO');
    const partesAtivo: AdvogadoParteEntrada[] =
      hits.length > 0
        ? hits
        : indice.ativo.length > 0 && indice.ativo[0]
          ? [{ nomeParte: indice.ativo[0].nome, polo: 'ATIVO' }]
          : [];
    return { partes: partesAtivo, polo: 'ATIVO' };
  }

  if (ehPassivoTimeline) {
    const hits = buscarPartesSignatario().filter((p) => p.polo === 'PASSIVO');
    if (hits.length > 0) {
      return { partes: hits, polo: 'PASSIVO' };
    }
    if (indice.passivo.length === 1 && indice.passivo[0]) {
      return {
        partes: [{ nomeParte: indice.passivo[0].nome, polo: 'PASSIVO' }],
        polo: 'PASSIVO',
      };
    }
    return { partes: [], polo: 'PASSIVO' };
  }

  // 2. Fallback quando a API /timeline devolve tipoPolo genérico (ex.: "Advogado" quando o patrono foi desabilitado/inativado)
  const hitsSignatario = buscarPartesSignatario();
  if (hitsSignatario.length > 0) {
    return { partes: hitsSignatario, polo: inferirPoloDasPartes(hitsSignatario) };
  }

  // 3. Fallback: título × nomes das partes passivas
  const tituloNorm = normalizarTexto(doc.titulo);
  const matchesTitulo: AdvogadoParteEntrada[] = [];
  for (const p of indice.passivo) {
    const pNorm = normalizarTexto(p.nome);
    const palavras = pNorm.split(/\s+/).filter(Boolean);
    if (
      palavras.length >= 2 &&
      (tituloNorm.includes(pNorm) ||
        (tituloNorm.includes(palavras[0]!) &&
          tituloNorm.includes(palavras[palavras.length - 1]!)))
    ) {
      matchesTitulo.push({ nomeParte: p.nome, polo: 'PASSIVO' });
    }
  }
  if (matchesTitulo.length > 0) {
    return { partes: matchesTitulo, polo: 'PASSIVO' };
  }

  return { partes: [], polo: null };
}

const SUFIXOS_SOCIETARIOS_STOPWORDS = new Set([
  'ltda',
  'sa',
  's',
  'a',
  'eireli',
  'me',
  'epp',
  'ss',
  'cia',
  'companhia',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'para',
  'com',
  'por',
]);

function extrairNucleoNomeParte(nome: string): string[] {
  const norm = normalizarTexto(nome)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = norm.split(' ').filter((t) => t.length >= 2 && !SUFIXOS_SOCIETARIOS_STOPWORDS.has(t));
  const candidatos: string[] = [];
  if (norm.length >= 4) candidatos.push(norm);
  if (tokens.length >= 2) {
    candidatos.push(tokens.join(' '));
    candidatos.push(tokens.slice(0, 3).join(' '));
    candidatos.push(tokens.slice(0, 2).join(' '));
  } else if (tokens.length === 1 && tokens[0]!.length >= 5) {
    candidatos.push(tokens[0]!);
  }
  return Array.from(new Set(candidatos.filter(Boolean)));
}

/**
 * Identifica qual parte ativa (PASSIVO ou ATIVO) está interpondo o recurso a partir do texto
 * da 1ª página, avaliando o contexto de interposição ("RECORRENTE:", "já qualificada... vem interpor")
 * e penalizando menções à parte contrária ("RECORRIDO:", "que lhe move", "em face de").
 */
export function identificarRecorrenteNaPrimeiraPaginaHcalc(
  textoPrimeiraPagina: string,
  partes: {
    ativo: Array<{ nome: string }>;
    passivo: Array<{ nome: string }>;
  },
): { polo: 'PASSIVO' | 'ATIVO'; nomeParte: string } | null {
  const textoLimpo = normalizarTexto(textoPrimeiraPagina || '')
    .replace(/[^a-z0-9\s:.,;-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (textoLimpo.length < 20) return null;

  const trechoCabecalho = textoLimpo.slice(0, 2600);
  const candidatos: Array<{ polo: 'PASSIVO' | 'ATIVO'; nome: string }> = [
    ...partes.passivo.map((p) => ({ polo: 'PASSIVO' as const, nome: p.nome })),
    ...partes.ativo.map((p) => ({ polo: 'ATIVO' as const, nome: p.nome })),
  ];

  let melhor: { polo: 'PASSIVO' | 'ATIVO'; nomeParte: string; score: number } | null = null;

  for (const cand of candidatos) {
    const nucleos = extrairNucleoNomeParte(cand.nome);
    let melhorScoreCand = -999;

    for (const nucleo of nucleos) {
      let pos = trechoCabecalho.indexOf(nucleo);
      while (pos !== -1) {
        const antes = trechoCabecalho.slice(Math.max(0, pos - 90), pos);
        const depois = trechoCabecalho.slice(pos + nucleo.length, Math.min(trechoCabecalho.length, pos + nucleo.length + 340));

        let score = 0;

        // Rótulo explícito de recorrente/agravante/embargante logo antes
        if (/\b(?:recorrente|agravante|embargante|apelante)\s*[:-]\s*[^.;\n]{0,40}$/.test(antes)) {
          score += 110;
        }

        // Sujeito da oração de interposição ("..., já devidamente qualificada..., vem... interpor")
        if (
          /^(?:\s*(?:ltda|s\/?a|eireli|me|epp)\.?)?\s*,?\s*(?:ja\s+)?(?:devidamente\s+)?qualificad[oa]/.test(depois) ||
          /\bvem\b.{0,160}\b(?:interpor|apresentar|opor|requerer|recorrer|protocolar)\b/.test(depois)
        ) {
          score += 85;
        }

        // Penalidade forte quando aparece como parte contrária (recorrido / que lhe move / em face de)
        if (
          /\b(?:recorrid[oa]|agravad[oa]|embargad[oa]|apelad[oa])\s*[:-]\s*[^.;\n]{0,40}$/.test(antes) ||
          /\b(?:que\s+lhe\s+move|em\s+face\s+de|movid[oa]\s+por|propost[oa]\s+por|ajuizad[oa]\s+por|contra)\s+(?:(?:o|a|os|as|sr\.?|sra\.?)\s+)?$/.test(antes)
        ) {
          score -= 120;
        }

        // Bônus leve para ocorrência mais no início do preâmbulo (quem peticiona vem antes da parte contrária)
        if (score > 0 && pos < 900) {
          score += 15;
        }

        if (score > melhorScoreCand) {
          melhorScoreCand = score;
        }

        pos = trechoCabecalho.indexOf(nucleo, pos + nucleo.length);
      }
    }

    if (melhorScoreCand >= 50 && (!melhor || melhorScoreCand > melhor.score)) {
      melhor = { polo: cand.polo, nomeParte: cand.nome, score: melhorScoreCand };
    }
  }

  return melhor ? { polo: melhor.polo, nomeParte: melhor.nomeParte } : null;
}

function ordenarCronologicamenteAsc<T extends { data: string }>(
  itensComIdxTimeline: Array<{ item: T; idxTimeline: number }>,
): T[] {
  // Na timeline do PJe (ordem DESC), índices maiores correspondem a documentos mais antigos.
  return [...itensComIdxTimeline]
    .sort((a, b) => {
      const tsA = parseTimestampDataBr(a.item.data);
      const tsB = parseTimestampDataBr(b.item.data);
      if (tsA !== tsB) return tsA - tsB;
      return b.idxTimeline - a.idxTimeline;
    })
    .map((entry) => entry.item);
}

/**
 * Constrói o grupo estruturado de atalhos (Sentença, Acórdão, Embargos, Decisões de Liquidação
 * e Recursos das Reclamadas com anexos), fiel ao fluxo de `hcalc-prep.js` + `hcalc-overlay.js`.
 */
export function construirGrupoAtalhosHcalc(
  docsClassificados: DocumentoTimelineHcalc[],
  partesRaw: {
    ativo: ParteProcesso[];
    passivo: ParteProcesso[];
    terceiros: ParteProcesso[];
  },
  idProcesso: number | string,
): GrupoAtalhosHcalc {
  const pidStr = String(idProcesso ?? '').trim();
  const advIndice = construirIndiceAdvogadosPartes(partesRaw);

  const acordaoIdxs: number[] = [];
  const sentencasComIdx: Array<{ item: DocumentoTimelineHcalc; idxTimeline: number }> = [];
  const acordaosComIdx: Array<{ item: DocumentoTimelineHcalc; idxTimeline: number }> = [];
  const embargosComIdx: Array<{ item: DocumentoTimelineHcalc; idxTimeline: number }> = [];
  const decLiqComIdx: Array<{ item: DocumentoTimelineHcalc; idxTimeline: number }> = [];
  const recursosComIdx: Array<{ item: DocumentoTimelineHcalc; idxTimeline: number }> = [];

  docsClassificados.forEach((doc, idx) => {
    if (doc.categoria === 'acordao') {
      acordaoIdxs.push(idx);
      acordaosComIdx.push({ item: doc, idxTimeline: idx });
    } else if (doc.categoria === 'sentenca') {
      sentencasComIdx.push({ item: doc, idxTimeline: idx });
    } else if (doc.categoria === 'embargos') {
      embargosComIdx.push({ item: doc, idxTimeline: idx });
    } else if (doc.categoria === 'decisao_liquidacao') {
      decLiqComIdx.push({ item: doc, idxTimeline: idx });
    } else if (doc.categoria === 'recurso') {
      recursosComIdx.push({ item: doc, idxTimeline: idx });
    }
  });

  // Em timeline DESC, o acórdão mais antigo tem o maior índice; itens com índice menor ocorreram depois dele.
  const oldestAcordaoIdx = acordaoIdxs.length > 0 ? Math.max(...acordaoIdxs) : -1;

  const sentencasOrdenadas = ordenarCronologicamenteAsc(sentencasComIdx);
  const acordaosOrdenados = ordenarCronologicamenteAsc(acordaosComIdx);
  const embargosOrdenados = ordenarCronologicamenteAsc(embargosComIdx);
  const decLiqOrdenadas = ordenarCronologicamenteAsc(decLiqComIdx);

  const recursosPassivoComIdx: Array<{ item: RecursoPassivoPrepHcalc; idxTimeline: number }> = [];
  const recursosComAnexosComIdx: Array<{ item: RecursoComAnexosPrepHcalc; idxTimeline: number }> =
    [];

  for (const { item: rec, idxTimeline } of recursosComIdx) {
    // Se já foi resolvido previamente (ex.: leitura da 1ª página em prepararDadosProcessoHcalc), preserva.
    let polo = rec.poloResolvido !== undefined ? rec.poloResolvido : null;
    let nomesPartes = rec.depositante || '';
    let parteInativa = Boolean(rec.parteInativa);

    if (rec.poloResolvido === undefined && !rec.parteInativa) {
      const resolucao = resolverResponsavelRecursoLocal(rec, advIndice);
      polo = resolucao.polo;
      const partesPassivas = resolucao.partes.filter((p) => p.polo === 'PASSIVO');
      nomesPartes =
        partesPassivas.length > 0
          ? partesPassivas.map((p) => p.nomeParte).join(' + ')
          : resolucao.partes.map((p) => p.nomeParte).join(' + ');
    }

    if (polo === 'ATIVO') {
      rec.poloResolvido = 'ATIVO';
      if (nomesPartes) rec.depositante = nomesPartes;
      continue;
    }

    // Se polo continua null (parte saiu/inativa ou não identificada como reclamada ativa):
    // marca parteInativa = true, mantém contado nos atalhos de recursos com "(parte inativa)",
    // mas NÃO envia para recursosPassivo nem recursosComAnexos (não vai para Depósitos Recursais).
    if (polo === null) {
      parteInativa = true;
    }

    rec.poloResolvido = polo;
    rec.parteInativa = parteInativa;
    if (nomesPartes) rec.depositante = nomesPartes;

    const subtipo = rec.subtipoRecurso ?? 'RO';
    const ocorreuDepoisDoAcordao = oldestAcordaoIdx !== -1 && idxTimeline < oldestAcordaoIdx;

    if (parteInativa) continue;

    if (polo === 'PASSIVO') {
      recursosPassivoComIdx.push({
        idxTimeline,
        item: {
          tipo: subtipo,
          texto: rec.titulo,
          titulo: rec.titulo,
          href: rec.href,
          uid: rec.uid,
          idDoc: rec.idDoc,
          data: rec.data,
          depositante: nomesPartes,
          polo: 'PASSIVO',
        },
      });
    }

    if (!ocorreuDepoisDoAcordao && polo !== 'PASSIVO') continue;
    if (rec.anexos.length === 0) continue;

    recursosComAnexosComIdx.push({
      idxTimeline,
      item: {
        tipo: subtipo,
        texto: rec.titulo,
        titulo: rec.titulo,
        href: rec.href,
        uid: rec.uid,
        idDoc: rec.idDoc,
        idProcesso: pidStr,
        data: rec.data,
        depositante: nomesPartes,
        polo,
        parteInativa: false,
        anexos: rec.anexos,
      },
    });
  }

  const recursosOrdenados = ordenarCronologicamenteAsc(recursosComIdx);
  const recursosPassivo = ordenarCronologicamenteAsc(recursosPassivoComIdx);
  const recursosComAnexos = ordenarCronologicamenteAsc(recursosComAnexosComIdx);

  const atalhosSentencas: AtalhoDocumentoHcalc[] = sentencasOrdenadas.map((s, idx) => ({
    id: s.uid || s.id,
    idDoc: s.idDoc,
    uid: s.uid,
    rotulo: sentencasOrdenadas.length > 1 ? `Sentença ${idx + 1}` : 'Sentença',
    titulo: s.titulo,
    tipo: s.tipo,
    categoria: 'sentenca',
    data: s.data,
    href: s.href,
  }));

  const atalhosAcordaos: AtalhoDocumentoHcalc[] = acordaosOrdenados.map((a, idx) => ({
    id: a.uid || a.id,
    idDoc: a.idDoc,
    uid: a.uid,
    rotulo: acordaosOrdenados.length > 1 ? `Acórdão ${idx + 1}` : 'Acórdão',
    titulo: a.titulo,
    tipo: a.tipo,
    categoria: 'acordao',
    data: a.data,
    href: a.href,
  }));

  const atalhosEmbargos: AtalhoDocumentoHcalc[] = embargosOrdenados.map((e, idx) => ({
    id: e.uid || e.id,
    idDoc: e.idDoc,
    uid: e.uid,
    rotulo: embargosOrdenados.length > 1 ? `Embargos de Declaração ${idx + 1}` : 'Embargos de Declaração',
    titulo: e.titulo,
    tipo: e.tipo,
    categoria: 'embargos',
    subtipo: 'ED',
    data: e.data,
    href: e.href,
  }));

  const atalhosDecisoesLiq: AtalhoDocumentoHcalc[] = decLiqOrdenadas.map((d, idx) => ({
    id: d.uid || d.id,
    idDoc: d.idDoc,
    uid: d.uid,
    rotulo:
      decLiqOrdenadas.length > 1
        ? `Decisão Liquidação/Impugnação ${idx + 1}`
        : 'Decisão Liquidação/Impugnação',
    titulo: d.titulo,
    tipo: d.tipo,
    categoria: 'decisao_liquidacao',
    data: d.data,
    href: d.href,
  }));

  const atalhosRecursos: AtalhoDocumentoHcalc[] = recursosOrdenados.map((r) => ({
    id: r.uid || r.id,
    idDoc: r.idDoc,
    uid: r.uid,
    rotulo: `${r.subtipoRecurso ?? 'RO'}${r.depositante ? ` — ${r.depositante}` : ''}${r.parteInativa ? ' (parte inativa)' : ''}`,
    titulo: r.titulo,
    tipo: r.tipo,
    categoria: 'recurso',
    subtipo: r.subtipoRecurso ?? 'RO',
    data: r.data,
    href: r.href,
    polo: r.poloResolvido ?? null,
    depositante: r.depositante,
    parteInativa: r.parteInativa,
    anexos: r.anexos,
  }));

  return {
    sentenca: atalhosSentencas[0] ?? null,
    sentencas: atalhosSentencas,
    acordaos: atalhosAcordaos,
    embargos: atalhosEmbargos,
    decisoesLiquidacao: atalhosDecisoesLiq,
    recursos: atalhosRecursos,
    recursosPassivo,
    recursosComAnexos,
  };
}

function ehNomePeritoContabil(nome: string, contextoNorm = ''): boolean {
  const n = normalizarTexto(nome);
  if (n.includes('rogerio')) return true;
  if (
    contextoNorm.includes('contab') ||
    contextoNorm.includes('calculo') ||
    contextoNorm.includes('liquidacao')
  ) {
    return true;
  }
  return false;
}

function inferirEspecialidadePerito(
  nome: string,
  contextoNorm: string,
): PeritoPrepHcalc['especialidade'] {
  if (ehNomePeritoContabil(nome, contextoNorm)) return 'contabil';
  if (
    contextoNorm.includes('medic') ||
    contextoNorm.includes('ortoped') ||
    contextoNorm.includes('psiquiat')
  ) {
    return 'medica';
  }
  if (
    contextoNorm.includes('engenh') ||
    contextoNorm.includes('insalubr') ||
    contextoNorm.includes('periculos') ||
    contextoNorm.includes('tecnic')
  ) {
    return 'tecnica';
  }
  return 'geral';
}

function dedupPeritos(lista: PeritoPrepHcalc[]): PeritoPrepHcalc[] {
  const vistos = new Map<string, PeritoPrepHcalc>();
  for (const p of lista) {
    const nomeLimpo = limparNomePessoaHcalc(p.nome);
    const chave = normalizarTexto(nomeLimpo);
    if (!chave) continue;
    const atual: PeritoPrepHcalc = { ...p, nome: nomeLimpo };
    const existente = vistos.get(chave);
    if (!existente) {
      vistos.set(chave, atual);
    } else if (existente.especialidade === 'geral' && atual.especialidade !== 'geral') {
      vistos.set(chave, {
        ...existente,
        documento: existente.documento || atual.documento,
        especialidade: atual.especialidade,
        fase: atual.fase,
      });
    }
  }
  return Array.from(vistos.values());
}

function verificarTemCalculoPjeResposta(data: unknown): boolean {
  if (!data) return false;
  if (Array.isArray(data)) return data.length > 0;
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.totalRegistros === 'number') return obj.totalRegistros > 0;
    if (Array.isArray(obj.calculos)) return obj.calculos.length > 0;
    if (Array.isArray(obj.itens)) return obj.itens.length > 0;
    if (Array.isArray(obj.resultado)) return obj.resultado.length > 0;
    if (Array.isArray(obj.content)) return obj.content.length > 0;
  }
  return extrairLista<unknown>(data).length > 0;
}

/**
 * Executa a coleta pré-overlay completa do processo via API REST do PJe:
 * partes, advogados por polo, peritos (conhecimento vs liquidação),
 * timeline classificada, grupo de atalhos (sentença, acórdãos, embargos, recursos)
 * e `temCalculoPje`.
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
    obterPartesPorPolo(pid, client).catch(() => ({
      ativo: [],
      passivo: [],
      terceiros: [],
      todas: [],
    })),
    obterTimelineCacheada(
      pid,
      {
        buscarMovimentos: false,
        buscarDocumentos: true,
        somenteDocumentosAssinados: false,
      },
      client,
    ).catch(() => []),
    obterPeritosProcesso(pid, client),
    client
      .request<unknown>('/pje-comum-api/api/calculos/processo', {
        params: {
          pagina: 1,
          tamanhoPagina: 10,
          ordenacaoCrescente: true,
          idProcesso: pid,
          incluirCalculosHomologados: true,
        },
      })
      .then((r) => verificarTemCalculoPjeResposta(r.data))
      .catch(() => false),
  ]);

  const partes = {
    ativo: mapearPartes(partesRes.ativo, 'AUTOR'),
    passivo: mapearPartes(partesRes.passivo, 'REU'),
    terceiros: mapearPartes(partesRes.terceiros, 'TERCEIRO'),
  };

  const advogadosPoloAtivo = extrairNomesAdvogadosPartes(partesRes.ativo);
  const advogadosPoloPassivo = extrairNomesAdvogadosPartes(partesRes.passivo);

  const docsClassificados = (Array.isArray(timelineRes) ? timelineRes : [])
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it) => classificarItemTimelineHcalc(it, pid));

  // Quando a timeline devolve tipoPolo genérico ("Advogado"/vazio) em um recurso
  // (parte que saiu ou advogado desabilitado que depois voltou), lê a 1ª página
  // do recurso para descobrir qual parte está interpondo.
  const advIndiceInicial = construirIndiceAdvogadosPartes(partesRes);
  const recursosSemPolo = docsClassificados.filter((doc) => {
    if (doc.categoria !== 'recurso') return false;
    const resLocal = resolverResponsavelRecursoLocal(doc, advIndiceInicial);
    return resLocal.polo === null && Boolean(doc.idDoc || doc.uid);
  });

  if (recursosSemPolo.length > 0) {
    await Promise.all(
      recursosSemPolo.map(async (doc) => {
        try {
          const textoP1 = await lerPrimeiraPaginaDocumentoHcalcApi(pid, doc.idDoc ?? doc.uid);
          const match = identificarRecorrenteNaPrimeiraPaginaHcalc(textoP1, {
            ativo: partes.ativo,
            passivo: partes.passivo,
          });
          if (match && match.polo === 'PASSIVO') {
            doc.poloResolvido = 'PASSIVO';
            doc.depositante = match.nomeParte;
            doc.parteInativa = false;
          } else if (match && match.polo === 'ATIVO') {
            doc.poloResolvido = 'ATIVO';
            doc.depositante = match.nomeParte;
            doc.parteInativa = false;
          } else {
            doc.poloResolvido = null;
            doc.parteInativa = true;
          }
        } catch {
          doc.poloResolvido = null;
          doc.parteInativa = true;
        }
      }),
    );
  }

  const atalhos = construirGrupoAtalhosHcalc(docsClassificados, partesRes, pid);

  const sentencasCronologicas = ordenarCronologicamenteAsc(
    docsClassificados
      .map((item, idxTimeline) => ({ item, idxTimeline }))
      .filter((e) => e.item.categoria === 'sentenca'),
  );
  const acordaosCronologicos = ordenarCronologicamenteAsc(
    docsClassificados
      .map((item, idxTimeline) => ({ item, idxTimeline }))
      .filter((e) => e.item.categoria === 'acordao'),
  );
  const embargosCronologicos = ordenarCronologicamenteAsc(
    docsClassificados
      .map((item, idxTimeline) => ({ item, idxTimeline }))
      .filter((e) => e.item.categoria === 'embargos'),
  );
  const decLiqCronologicas = ordenarCronologicamenteAsc(
    docsClassificados
      .map((item, idxTimeline) => ({ item, idxTimeline }))
      .filter((e) => e.item.categoria === 'decisao_liquidacao'),
  );
  const recursosCronologicos = ordenarCronologicamenteAsc(
    docsClassificados
      .map((item, idxTimeline) => ({ item, idxTimeline }))
      .filter((e) => e.item.categoria === 'recurso'),
  );

  const documentos: DadosPrepHcalc['documentos'] = {
    planilhas: docsClassificados.filter((d) => d.categoria === 'planilha'),
    sentencas: sentencasCronologicas,
    acordaos: acordaosCronologicos,
    embargos: embargosCronologicos,
    decisoesLiquidacao: decLiqCronologicas,
    laudos: docsClassificados.filter((d) => d.categoria === 'laudo'),
    esclarecimentos: docsClassificados.filter((d) => d.categoria === 'esclarecimento'),
    depositos: docsClassificados.filter((d) => d.categoria === 'deposito'),
    editais: docsClassificados.filter((d) => d.categoria === 'edital'),
    recursos: recursosCronologicos,
  };

  // Coleta e classifica peritos (API /peritos + terceiros com papel perito + signatários de laudos/esclarecimentos)
  const peritosBrutos: PeritoPrepHcalc[] = [];

  // Advogados/partes NUNCA são peritos: nomes vindos de partes/advogados via API são excluídos
  // de qualquer fonte (terceiros, signatários de laudo/esclarecimento).
  const nomesNaoPerito = new Set<string>();
  for (const n of [
    ...advogadosPoloAtivo,
    ...advogadosPoloPassivo,
    ...partes.ativo.map((p) => p.nome),
    ...partes.passivo.map((p) => p.nome),
  ]) {
    const k = normalizarTexto(limparNomePessoaHcalc(String(n ?? '')));
    if (k) nomesNaoPerito.add(k);
  }
  const ehNomeNaoPerito = (nome: string): boolean => {
    const k = normalizarTexto(limparNomePessoaHcalc(nome));
    return Boolean(k) && nomesNaoPerito.has(k);
  };

  for (const p of peritosApiRes) {
    const pessoa = (p.pessoa as Record<string, unknown> | undefined) ?? undefined;
    const nome = limparNomePessoaHcalc(p.nome ?? p.nomePerito ?? pessoa?.nome ?? '');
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
    if (ehNomeNaoPerito(t.nome)) continue;
    const ctxNorm = normalizarTexto(`${t.nome} ${t.papelOriginal ?? ''}`);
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
    if (ehNomeNaoPerito(doc.responsavel)) continue;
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
  const peritosNomes = dedupNomesHcalc(peritosTodos.map((p) => p.nome));

  // Só vale esclarecimento de petição do perito contábil (Rogério); esclarecimentos periciais
  // do conhecimento (médico/técnico) não devem ser tratados como da liquidação.
  const esclarecimentoPerito =
    documentos.esclarecimentos.find((d) => normalizarTexto(d.responsavel).includes('rogerio')) ??
    null;

  return {
    idProcesso: pid,
    partes,
    advogadosPoloAtivo,
    advogadosPoloPassivo,
    peritosNomes,
    documentos,
    atalhos,
    recursosPassivo: atalhos.recursosPassivo,
    recursosComAnexos: atalhos.recursosComAnexos,
    sentencaPrincipal: documentos.sentencas[0] ?? null,
    esclarecimentoPerito,
    peritosConhecimento,
    peritosLiquidacao,
    peritosTodos,
    temCalculoPje,
    totalItensTimeline: docsClassificados.length,
  };
}

/**
 * Extrai o valor de custas processuais (formato `1.234,56`) do texto de uma sentença.
 */
export function extrairCustasDeTextoSentencaHcalc(texto: string): string {
  if (!texto) return '';
  const limpo = String(texto).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  const padroes: RegExp[] = [
    /custas(?:\s+processuais)?[^.]{0,160}?(?:no\s+(?:importe|valor)\s+de|fixadas\s+em|arbitradas\s+em|de)\s*R\$\s*([\d.]+,\d{2})/i,
    /custas[^.]{0,140}?R\$\s*([\d.]+,\d{2})/i,
  ];
  // Analisa preferencialmente a parte final (dispositivo da sentença)
  const trechoFinal = limpo.length > 5000 ? limpo.slice(-5000) : limpo;
  for (const re of padroes) {
    const m = trechoFinal.match(re) ?? limpo.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return '';
}

/**
 * Lê a sentença principal de um `DadosPrepHcalc` (inclusive processo principal em Cumprimento de Sentença)
 * via API do PJe e extrai o valor e a data das custas fixadas.
 */
export async function obterCustasSentencaPrepHcalc(
  prep: DadosPrepHcalc | null | undefined,
): Promise<{ valor: string; data: string } | null> {
  if (!prep?.sentencaPrincipal) return null;
  const docId = prep.sentencaPrincipal.idDoc ?? prep.sentencaPrincipal.uid;
  if (!docId) return null;
  const texto = await lerTextoDocumentoHcalcApi(prep.idProcesso, docId);
  const valor = extrairCustasDeTextoSentencaHcalc(texto);
  if (!valor) return null;
  return {
    valor,
    data: prep.sentencaPrincipal.data || '',
  };
}
