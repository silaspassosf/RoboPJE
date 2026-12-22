import { normalizarTexto } from '@/core/http/pje-client';

/**
 * Motor unificado e parametrizável de contexto processual (Ponto 3) + detecção de
 * despacho de indicação de meios (Ponto 2). 100% puro (sem acesso a DOM), espelhando
 * `fluxos/peticao/contexto_processual.py`.
 */

export type QuorumPublicoAlvo =
  | 'todas_habilitadas'
  | 'polo_ativo'
  | 'polo_passivo_todas'
  | 'polo_oposto';

export interface ParteQuorumInput {
  nome?: string | null;
  polo?: string | null;
  tipoPolo?: string | null;
  procuradoria?: boolean;
  pjdp?: boolean;
  advogados?: readonly string[];
}

export interface TimelineDocQuorumInput {
  id?: number | string | null;
  idDocumento?: number | string | null;
  tipo?: string | null;
  tipoDocumento?: string | null;
  titulo?: string | null;
  descricao?: string | null;
  data?: string | null;
  dataJuntada?: string | null;
  dataInclusao?: string | null;
  polo?: string | null;
  tipoPolo?: string | null;
  papelUsuario?: string | null;
  papelUsuarioDocumento?: string | null;
  perfilUsuario?: string | null;
  tipoUsuario?: string | null;
  nomeSignatario?: string | null;
  nomeUsuario?: string | null;
  nomeResponsavel?: string | null;
  criador?: string | null;
  signatario?: string | null;
  texto?: string | null;
}

export interface ParamsQuorumPartes {
  partes: readonly ParteQuorumInput[];
  timelineDocs: readonly TimelineDocQuorumInput[];
  marcoId: number | null;
  quemManifesta?: QuorumPublicoAlvo;
  poloReferencia?: string;
  filtroTermos?: readonly string[];
  filtroExclusoes?: readonly string[];
  textosPorDocId?: Readonly<Record<string, string>>;
}

export interface ResultadoQuorumPartes {
  contextoOk: boolean;
  completo: boolean;
  marcoId: number | null;
  totalObrigadas: number;
  totalManifestaram: number;
  faltantes: readonly string[];
  motivo: string;
}

/**
 * Padrão unificado de despacho/decisão que determina indicação (ou reiteração) de meios na Execução (Ponto 2).
 */
export const RE_DESPACHO_INDICACAO_MEIOS =
  /\b(?:indique(?:m)?\s+(?:o\s+exequente\s+|a\s+exequente\s+|a\s+parte\s+exequente\s+|o\s+reclamante\s+|a\s+reclamante\s+)?meios|indicacao\s+de\s+meios|indicar\s+meios\s+(?:eficazes|uteis|para\s+(?:o\s+)?prosseguimento|de\s+prosseguimento)|meios\s+eficazes\s+(?:para|de|ao)\s+(?:o\s+)?prosseguimento|reitere\s+a\s+indicacao\s+de\s+meios|reiteracao\s+d[ae]\s+indicacao\s+de\s+meios|indique\s+(?:o\s+exequente\s+|a\s+exequente\s+)?(?:em\s+\d+\s+dias\s+)?(?:meios|como\s+pretende\s+prosseguir)|manifeste-?se\s+(?:o\s+exequente|a\s+exequente|o\s+autor|a\s+autora)\s+em\s+termos\s+de\s+prosseguimento|termos\s+de\s+prosseguimento\s+(?:da\s+execucao|do\s+feito)|sob\s+pena\s+de\s+arquivamento\s+provisorio|sob\s+pena\s+de\s+sobrestamento\s+(?:do\s+feito|da\s+execucao))\b/;

const TERMOS_PJDP = [
  'direito publico',
  'ente publico',
  'procuradoria',
  'fazenda publica',
  'fazenda nacional',
  'fazenda do estado',
  'municipio',
  'prefeitura',
  'estado de ',
  'estado do ',
  'uniao',
  'inss',
  'autarquia',
  'fundacao publica',
  'universidade publica',
  'hospital das clinicas',
] as const;

const TIPOS_INTERNOS_QUORUM = [
  'despacho',
  'decisao',
  'sentenca',
  'certidao',
  'intimacao',
  'notificacao',
  'ata',
  'alvara',
  'mandado',
  'oficio',
  'edital',
  'ato ordinatorio',
  'conclusao',
  'planilha de atualizacao',
] as const;

function normCtx(v: unknown): string {
  return normalizarTexto(String(v ?? '')).replace(/\s+/g, ' ').trim();
}

export function textoEhDespachoIndicacaoMeios(texto: string | null | undefined): boolean {
  const n = normCtx(texto);
  if (!n) return false;
  return RE_DESPACHO_INDICACAO_MEIOS.test(n);
}

export function chaveQuorumPartes(
  marcoTipo = 'despacho',
  marcoTermos = '',
  quemManifesta: QuorumPublicoAlvo = 'todas_habilitadas',
  filtroTermos = '',
): string {
  return [normCtx(marcoTipo), normCtx(marcoTermos), normCtx(quemManifesta), normCtx(filtroTermos)].join('|');
}

function parseDataUtc(valor: unknown): number | null {
  const s = String(valor ?? '').trim();
  if (!s) return null;
  const mIso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) {
    return Date.UTC(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
  }
  const mBr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) {
    return Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
  }
  return null;
}

/**
 * Generaliza `tl_ultimo_sisbajud_dias`: retorna a menor distância em dias corridos
 * desde qualquer documento da timeline que contenha um dos termos separados por `;`.
 */
export function calcularDiasDesdeDocumento(
  timelineDocs: readonly TimelineDocQuorumInput[] | undefined,
  termosRaw: string | readonly string[],
  referencia: Date = new Date(),
): number | null {
  const termos = (Array.isArray(termosRaw) ? termosRaw : String(termosRaw ?? '').split(';'))
    .map((t) => normCtx(t))
    .filter(Boolean);
  if (!termos.length || !timelineDocs?.length) return null;

  const hojeUtc = Date.UTC(referencia.getFullYear(), referencia.getMonth(), referencia.getDate());
  let menorDias: number | null = null;

  for (const d of timelineDocs) {
    if (!d || typeof d !== 'object') continue;
    const rotulo = normCtx(`${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''} ${d.texto ?? ''}`);
    if (!termos.some((t) => rotulo.includes(t))) continue;
    const docUtc = parseDataUtc(d.data ?? d.dataJuntada ?? d.dataInclusao);
    if (docUtc === null) continue;
    const diff = Math.max(0, Math.floor((hojeUtc - docUtc) / 86_400_000));
    if (menorDias === null || diff < menorDias) {
      menorDias = diff;
    }
  }
  return menorDias;
}

function normalizarPolo(valor: unknown): 'ativo' | 'passivo' | 'terceiro' {
  const n = normCtx(valor);
  if (n === 'a' || n === 'ativo' || n === 'autor' || n === 'reclamante' || n === 'exequente' || n.includes('ativo')) {
    return 'ativo';
  }
  if (
    n === 'p' ||
    n === 'passivo' ||
    n === 'reu' ||
    n === 'reclamada' ||
    n === 'reclamado' ||
    n === 'executado' ||
    n === 'executada' ||
    n.includes('passivo')
  ) {
    return 'passivo';
  }
  return 'terceiro';
}

function docIdNumerico(doc: TimelineDocQuorumInput): number | null {
  const raw = String(doc.id ?? doc.idDocumento ?? '').trim();
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

function ehDocInternoQuorum(doc: TimelineDocQuorumInput): boolean {
  const tipo = normCtx(doc.tipo ?? doc.tipoDocumento ?? '');
  if (TIPOS_INTERNOS_QUORUM.some((t) => tipo.startsWith(t))) return true;
  const papel = normCtx(doc.papelUsuarioDocumento ?? doc.papelUsuario ?? doc.perfilUsuario ?? doc.tipoUsuario ?? '');
  return ['servidor', 'magistrado', 'juiz', 'perito', 'assessor'].some((p) => papel.includes(p));
}

function parteEhPjdp(parte: ParteQuorumInput): boolean {
  if (parte.procuradoria || parte.pjdp) return true;
  const nome = normCtx(parte.nome ?? '');
  return TERMOS_PJDP.some((t) => nome.includes(t));
}

/**
 * Motor único e parametrizável de quórum de partes habilitadas (advogado ou PJDP) após um ato-marco.
 * Unifica a checagem de RO, Contrarrazões, Manifestações sobre Laudo e Impugnação de Cálculos.
 */
export function avaliarQuorumPartesAposMarco(params: ParamsQuorumPartes): ResultadoQuorumPartes {
  const { marcoId } = params;
  if (marcoId === null || !Number.isFinite(marcoId)) {
    return {
      contextoOk: false,
      completo: false,
      marcoId: null,
      totalObrigadas: 0,
      totalManifestaram: 0,
      faltantes: [],
      motivo: 'sem_marco',
    };
  }

  const publico: QuorumPublicoAlvo = params.quemManifesta ?? 'todas_habilitadas';
  const poloRef = normalizarPolo(params.poloReferencia ?? '');

  const poloElegivel = (polo: 'ativo' | 'passivo' | 'terceiro'): boolean => {
    if (publico === 'todas_habilitadas') return polo === 'ativo' || polo === 'passivo';
    if (publico === 'polo_ativo') return polo === 'ativo';
    if (publico === 'polo_passivo_todas') return polo === 'passivo';
    if (publico === 'polo_oposto') {
      if (poloRef === 'ativo') return polo === 'passivo';
      if (poloRef === 'passivo') return polo === 'ativo';
      return polo === 'ativo' || polo === 'passivo';
    }
    return polo === 'ativo' || polo === 'passivo';
  };

  interface Obrigada {
    nome: string;
    nomeNorm: string;
    polo: 'ativo' | 'passivo';
    advsNorm: string[];
    pjdp: boolean;
    manifestou: boolean;
  }

  const obrigadas: Obrigada[] = [];
  for (const p of params.partes ?? []) {
    const polo = normalizarPolo(p.polo ?? p.tipoPolo ?? '');
    if (polo === 'terceiro' || !poloElegivel(polo)) continue;
    const advsNorm = (p.advogados ?? []).map((a) => normCtx(a)).filter(Boolean);
    const pjdp = parteEhPjdp(p);
    if (!advsNorm.length && !pjdp) continue;
    const nome = String(p.nome ?? '').trim() || `${polo}#${obrigadas.length + 1}`;
    obrigadas.push({
      nome,
      nomeNorm: normCtx(nome),
      polo,
      advsNorm,
      pjdp,
      manifestou: false,
    });
  }

  if (!obrigadas.length) {
    return {
      contextoOk: true,
      completo: false,
      marcoId,
      totalObrigadas: 0,
      totalManifestaram: 0,
      faltantes: [],
      motivo: 'sem_partes_habilitadas',
    };
  }

  const termosOk = (params.filtroTermos ?? []).map((t) => normCtx(t)).filter(Boolean);
  const termosExc = (params.filtroExclusoes ?? []).map((t) => normCtx(t)).filter(Boolean);
  const textosPorDocId = params.textosPorDocId ?? {};

  for (const d of params.timelineDocs ?? []) {
    const did = docIdNumerico(d);
    if (did === null || did <= marcoId) continue;
    if (ehDocInternoQuorum(d)) continue;
    const rotulo = normCtx(`${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`);
    if (termosExc.some((ex) => rotulo.includes(ex))) continue;
    const txtDoc = normCtx(d.texto ?? textosPorDocId[String(did)] ?? '');
    if (termosOk.length && !termosOk.some((t) => rotulo.includes(t) || txtDoc.includes(t))) continue;
    if (termosExc.length && txtDoc && termosExc.some((ex) => txtDoc.slice(0, 1500).includes(ex))) continue;

    const poloDoc = normalizarPolo(d.polo ?? d.tipoPolo ?? '');
    const autorNorm = normCtx(
      `${d.nomeSignatario ?? ''} ${d.nomeUsuario ?? ''} ${d.nomeResponsavel ?? ''} ${d.criador ?? ''} ${d.signatario ?? ''}`,
    );

    let casouEspecifico = false;
    for (const ob of obrigadas) {
      if (poloDoc !== 'terceiro' && ob.polo !== poloDoc) continue;
      if (autorNorm && ob.advsNorm.some((a) => autorNorm.includes(a) || a.includes(autorNorm))) {
        ob.manifestou = true;
        casouEspecifico = true;
      } else if (ob.nomeNorm && autorNorm && autorNorm.includes(ob.nomeNorm)) {
        ob.manifestou = true;
        casouEspecifico = true;
      } else if (ob.pjdp && TERMOS_PJDP.some((t) => autorNorm.includes(t))) {
        ob.manifestou = true;
        casouEspecifico = true;
      }
    }

    const mesmoPolo = obrigadas.filter((ob) => ob.polo === poloDoc);
    if (!casouEspecifico && mesmoPolo.length === 1) {
      mesmoPolo[0]!.manifestou = true;
    }

    const pendentesPolo = mesmoPolo.filter((ob) => !ob.manifestou);
    if (mesmoPolo.length > 1 && pendentesPolo.length && txtDoc) {
      const preambulo = txtDoc.slice(0, 1800);
      for (const ob of pendentesPolo) {
        if (ob.nomeNorm.length >= 5 && preambulo.includes(ob.nomeNorm)) {
          ob.manifestou = true;
          continue;
        }
        const tokens = ob.nomeNorm.split(' ').filter((tok) => tok.length >= 4);
        if (tokens.length >= 2 && tokens.slice(0, 2).every((tok) => preambulo.includes(tok))) {
          ob.manifestou = true;
        }
      }
    }
  }

  const totalManifestaram = obrigadas.filter((o) => o.manifestou).length;
  const faltantes = obrigadas.filter((o) => !o.manifestou).map((o) => o.nome);
  const completo = totalManifestaram === obrigadas.length;
  return {
    contextoOk: true,
    completo,
    marcoId,
    totalObrigadas: obrigadas.length,
    totalManifestaram,
    faltantes,
    motivo: completo ? 'completo' : `faltam_${faltantes.length}`,
  };
}
