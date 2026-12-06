/**
 * Regras puras do Domicílio Eletrônico (DOM) — ZERO I/O, ZERO DOM.
 * Portado de `Script/pjeactions/dom_regras.js` para TypeScript strict.
 *
 * Fluxos suportados:
 * - `d0_ata`: há Ata de Audiência na timeline -> bucket1 (ignorar ou remover chips).
 * - `d1_sem_alvo`: nenhuma parte-alvo com expediente DOM aberto (ou todas com advogado/PJDP).
 * - `d2_lembrete`: já existe lembrete DomElet/"renovei via correios" -> chips + comentário, sem PEC.
 * - `d3_citar`: alvo sem lembrete -> chips + comentário + lembrete DomElet + PEC AR por dia/rito.
 */

export type FluxoDom = 'd0_ata' | 'd1_sem_alvo' | 'd2_lembrete' | 'd3_citar';

export type ChavePecDom = 'pec_arord' | 'pec_arsum' | 'pec_arordv' | 'pec_arsumv';

export type AcaoAtaDom = 'ignorar' | 'remover_chips';

export type DestinatariosPecDom = 'passivo' | 'alvos';

export interface DomComentarioConfig {
  padrao: string;
  comPjdp: string;
}

export interface DomLembreteConfig {
  titulo: string;
  cabecalho: string;
  marcadoresTitulo: string[];
  marcadoresConteudo: string[];
  maxChars: number;
}

export interface DomPecConfig {
  ordinario: ChavePecDom;
  sumarissimo: ChavePecDom;
  ordinarioV: ChavePecDom;
  sumarissimoV: ChavePecDom;
}

export interface DomFluxosConfig {
  d3_citar: {
    chips: boolean;
    comentario: boolean;
    lembrete: boolean;
    pec: boolean;
  };
  d2_lembrete: {
    chips: boolean;
    comentario: boolean;
  };
}

export interface DomConfig {
  chipsLote: number[];
  chipsRemoverB2: string[];
  chipsRemoverB1: string[];
  acaoAta: AcaoAtaDom;
  comentario: DomComentarioConfig;
  lembrete: DomLembreteConfig;
  /** Dias da semana no padrão Python (0=seg ... 6=dom) que usam o modelo "V". */
  diasModeloV: number[];
  pec: DomPecConfig;
  pecDestinatarios: DestinatariosPecDom;
  fluxos: DomFluxosConfig;
}

export interface DomConfigParcial {
  chipsLote?: number[];
  chipsRemoverB2?: string[];
  chipsRemoverB1?: string[];
  acaoAta?: AcaoAtaDom;
  comentario?: Partial<DomComentarioConfig>;
  lembrete?: Partial<DomLembreteConfig>;
  diasModeloV?: number[];
  pec?: Partial<DomPecConfig>;
  pecDestinatarios?: DestinatariosPecDom;
  fluxos?: {
    d3_citar?: Partial<DomFluxosConfig['d3_citar']>;
    d2_lembrete?: Partial<DomFluxosConfig['d2_lembrete']>;
  };
}

export interface TimelineItemDom {
  tipo?: string | null;
  titulo?: string | null;
}

export interface ParteDom {
  nome?: string | null;
  nomeParte?: string | null;
  polo?: string | null;
  tipoPolo?: string | null;
  tipo?: string | null;
  procuradoria?: unknown;
  representantes?: unknown;
  representante?: unknown;
  procuradores?: unknown;
}

export type PartesEntradaDom =
  | readonly ParteDom[]
  | {
      PASSIVO?: readonly ParteDom[];
      passivo?: readonly ParteDom[];
      reu?: readonly ParteDom[];
    };

export interface ExpedienteDom {
  id?: number | string;
  idDocumento?: number | string;
  idProcessoExpediente?: number | string;
  meioExpedienteEnum?: string | null;
  nomePessoaParte?: string | null;
  cienciaViaSistema?: boolean | null;
  dataCiencia?: string | null;
  tipoExpediente?: string | null;
}

export interface DocumentoDom {
  id?: number | string;
  titulo?: string | null;
  idUnicoDocumento?: string | null;
}

export interface PostitDom {
  id?: number | string;
  titulo?: string | null;
  textoPostit?: string | null;
}

export interface AlvoDom {
  empresa: string;
  nome_parte?: string;
  id_unico_documento: string | null;
  id_documento?: number | string;
  titulo_documento: string;
  id_processo_expediente?: number | string;
  id_expediente?: number | string;
  tipo_expediente?: string | null;
}

export interface FatosDom {
  temAta?: boolean;
  alvos?: readonly AlvoDom[];
  pjdp?: readonly string[];
  comAdvogado?: readonly string[];
  lembreteExiste?: boolean;
  tipoProcesso?: string | null;
  diaSemana?: number | null;
}

export type PassoDom =
  | { tipo: 'chips'; nomes: string[] }
  | { tipo: 'comentario'; texto: string }
  | { tipo: 'lembrete'; titulo: string; texto: string }
  | { tipo: 'pec'; chave: ChavePecDom; alvos: string[]; diaDesc: string };

export interface DecisaoDom {
  fluxo: FluxoDom;
  motivo: string;
  passos: PassoDom[];
}

export type ScoreExpediente = readonly [number, number, number];

export const CFG_DOM_PADRAO: DomConfig = {
  chipsLote: [274, 275, 302],
  chipsRemoverB2: [
    'Domicilio Eletronico - Ciencia Automatica',
    'Domicilio Eletronico - Prazo de Ciencia Expirado',
    'Domicilio Eletronico - Prazo de Resposta Excedido',
  ],
  chipsRemoverB1: [
    'Domicilio Eletronico - Ciencia Automatica',
    'Domicilio Eletronico - Prazo de Ciencia Expirado',
    'Domicilio Eletronico - Prazo de Resposta Excedido',
    'Domicilio Eletronico - Erro na Transmissao',
  ],
  acaoAta: 'ignorar',
  comentario: {
    padrao: 'DOM',
    comPjdp: 'DOM com PJDP detectado',
  },
  lembrete: {
    titulo: 'DomElet',
    cabecalho: 'Citação - renovei via correios: ',
    marcadoresTitulo: ['domelet', 'not. id', 'dom elet', 'domiceletr', 'dom eletronico'],
    marcadoresConteudo: ['renovei via correios', 'renovado por correio'],
    maxChars: 200,
  },
  diasModeloV: [0, 1, 4],
  pec: {
    ordinario: 'pec_arord',
    sumarissimo: 'pec_arsum',
    ordinarioV: 'pec_arordv',
    sumarissimoV: 'pec_arsumv',
  },
  pecDestinatarios: 'passivo',
  fluxos: {
    d3_citar: { chips: true, comentario: true, lembrete: true, pec: true },
    d2_lembrete: { chips: true, comentario: true },
  },
};

export const CFG_PADRAO: DomConfig = CFG_DOM_PADRAO;

export const NOMES_DIA: readonly string[] = [
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
  'domingo',
];

export function normDom(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function mesclarCfgDom(base: DomConfig, extra?: DomConfigParcial | null): DomConfig {
  const out: DomConfig = {
    chipsLote: [...base.chipsLote],
    chipsRemoverB2: [...base.chipsRemoverB2],
    chipsRemoverB1: [...base.chipsRemoverB1],
    acaoAta: base.acaoAta,
    comentario: { ...base.comentario },
    lembrete: {
      ...base.lembrete,
      marcadoresTitulo: [...base.lembrete.marcadoresTitulo],
      marcadoresConteudo: [...base.lembrete.marcadoresConteudo],
    },
    diasModeloV: [...base.diasModeloV],
    pec: { ...base.pec },
    pecDestinatarios: base.pecDestinatarios,
    fluxos: {
      d3_citar: { ...base.fluxos.d3_citar },
      d2_lembrete: { ...base.fluxos.d2_lembrete },
    },
  };

  if (!extra) return out;

  if (extra.chipsLote) out.chipsLote = [...extra.chipsLote];
  if (extra.chipsRemoverB2) out.chipsRemoverB2 = [...extra.chipsRemoverB2];
  if (extra.chipsRemoverB1) out.chipsRemoverB1 = [...extra.chipsRemoverB1];
  if (extra.acaoAta) out.acaoAta = extra.acaoAta;
  if (extra.comentario) {
    out.comentario = { ...out.comentario, ...extra.comentario };
  }
  if (extra.lembrete) {
    out.lembrete = {
      ...out.lembrete,
      ...extra.lembrete,
      marcadoresTitulo: extra.lembrete.marcadoresTitulo
        ? [...extra.lembrete.marcadoresTitulo]
        : out.lembrete.marcadoresTitulo,
      marcadoresConteudo: extra.lembrete.marcadoresConteudo
        ? [...extra.lembrete.marcadoresConteudo]
        : out.lembrete.marcadoresConteudo,
    };
  }
  if (extra.diasModeloV) out.diasModeloV = [...extra.diasModeloV];
  if (extra.pec) out.pec = { ...out.pec, ...extra.pec };
  if (extra.pecDestinatarios) out.pecDestinatarios = extra.pecDestinatarios;
  if (extra.fluxos?.d3_citar) {
    out.fluxos.d3_citar = { ...out.fluxos.d3_citar, ...extra.fluxos.d3_citar };
  }
  if (extra.fluxos?.d2_lembrete) {
    out.fluxos.d2_lembrete = { ...out.fluxos.d2_lembrete, ...extra.fluxos.d2_lembrete };
  }

  return out;
}

export function bucketDe(temAudiencia: boolean, temAta: boolean): 'bucket1' | 'bucket2' {
  return !temAudiencia || temAta ? 'bucket1' : 'bucket2';
}

export function temAtaAudiencia(timeline: readonly TimelineItemDom[] | null | undefined): boolean {
  if (!Array.isArray(timeline)) return false;
  for (const it of timeline) {
    const t = `${normDom(it?.tipo)} ${normDom(it?.titulo)}`;
    if (t.includes('ata') && t.includes('audienci')) return true;
  }
  return false;
}

export function classificarPassivo(partes: PartesEntradaDom | null | undefined): {
  pjdp: string[];
  comAdvogado: string[];
} {
  let passivos: readonly ParteDom[] = [];
  if (partes && !Array.isArray(partes)) {
    const obj = partes as {
      PASSIVO?: readonly ParteDom[];
      passivo?: readonly ParteDom[];
      reu?: readonly ParteDom[];
    };
    passivos = obj.PASSIVO ?? obj.passivo ?? obj.reu ?? [];
  } else if (Array.isArray(partes)) {
    passivos = partes.filter(
      (p): p is ParteDom =>
        Boolean(p) &&
        (String(p.polo ?? p.tipoPolo ?? '').toUpperCase() === 'PASSIVO' ||
          String(p.tipo ?? '').toUpperCase() === 'REU' ||
          'representantes' in p),
    );
  }

  const pjdp: string[] = [];
  const comAdvogado: string[] = [];

  for (const p of passivos) {
    if (!p || typeof p !== 'object') continue;
    const nome = String(p.nome ?? p.nomeParte ?? '').trim();
    if (!nome) continue;
    if (p.procuradoria) pjdp.push(nome);
    const reps = p.representantes ?? p.representante ?? p.procuradores ?? [];
    if (Array.isArray(reps) ? reps.length > 0 : Boolean(reps)) {
      comAdvogado.push(nome);
    }
  }

  return { pjdp, comAdvogado };
}

export function candidatosPorParte(
  expedientes: readonly ExpedienteDom[] | null | undefined,
  filtros: { pjdp?: readonly string[]; comAdvogado?: readonly string[] } = {},
): Map<string, ExpedienteDom[]> {
  const pjdpN = new Set((filtros.pjdp ?? []).map(normDom));
  const advN = new Set((filtros.comAdvogado ?? []).map(normDom));
  const porParte = new Map<string, ExpedienteDom[]>();

  if (!Array.isArray(expedientes)) return porParte;

  for (const exp of expedientes) {
    if (!exp) continue;
    if (String(exp.meioExpedienteEnum ?? '').toUpperCase() !== 'DOMICILIO_ELETRONICO') continue;
    const nome = String(exp.nomePessoaParte ?? '').trim();
    if (!nome) continue;
    const cienciaSistema = Boolean(exp.cienciaViaSistema);
    const dataCiencia = exp.dataCiencia;
    if (!(cienciaSistema || dataCiencia === null || dataCiencia === undefined)) continue;
    const n = normDom(nome);
    if (pjdpN.has(n) || advN.has(n)) continue;
    const lista = porParte.get(nome);
    if (lista) {
      lista.push(exp);
    } else {
      porParte.set(nome, [exp]);
    }
  }

  return porParte;
}

/**
 * Pontuação do expediente: notificação (300) > citação (200) > outros (100) > intimação (50).
 */
export function pontuarExpediente(exp: ExpedienteDom, doc?: DocumentoDom | null): ScoreExpediente {
  const tit = normDom(doc?.titulo);
  const tipoExp = normDom(exp.tipoExpediente);
  let tipo: number;
  if (tit.includes('notific') || tipoExp.includes('notific')) tipo = 300;
  else if (tit.includes('citac') || tipoExp.includes('citac')) tipo = 200;
  else if (tit.includes('intimac') || tipoExp.includes('intimac')) tipo = 50;
  else tipo = 100;

  const uid = doc?.idUnicoDocumento ? 50 : 0;
  const idExp = Number(exp.id) || 0;
  return [tipo, uid, idExp];
}

function cmpScore(a: ScoreExpediente, b: ScoreExpediente): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

export function montarAlvos(
  porParte: Map<string, ExpedienteDom[]>,
  docs?: Map<number | string, DocumentoDom | null> | Record<string, DocumentoDom | null>,
): AlvoDom[] {
  const getDoc = (id: number | string | undefined): DocumentoDom | null => {
    if (id === undefined || id === null || !docs) return null;
    if (docs instanceof Map) {
      return docs.get(id) ?? docs.get(String(id)) ?? null;
    }
    return docs[String(id)] ?? null;
  };

  const alvos: AlvoDom[] = [];
  for (const [nome, lista] of porParte.entries()) {
    let melhor: ExpedienteDom | null = null;
    let melhorScore: ScoreExpediente | null = null;
    for (const exp of lista) {
      const sc = pontuarExpediente(exp, getDoc(exp.idDocumento));
      if (!melhor || !melhorScore || cmpScore(sc, melhorScore) > 0) {
        melhor = exp;
        melhorScore = sc;
      }
    }
    if (!melhor) continue;
    const doc = getDoc(melhor.idDocumento);
    alvos.push({
      empresa: nome,
      id_unico_documento: doc?.idUnicoDocumento ?? null,
      id_documento: melhor.idDocumento,
      titulo_documento: doc?.titulo ?? '',
      id_processo_expediente: melhor.idProcessoExpediente,
      id_expediente: melhor.id,
      tipo_expediente: melhor.tipoExpediente ?? null,
    });
  }
  return alvos;
}

export function montarConteudoLembrete(
  alvos: readonly AlvoDom[] | null | undefined,
  cfg?: Pick<DomConfig, 'lembrete'>,
): string {
  const c = cfg?.lembrete ?? CFG_DOM_PADRAO.lembrete;
  const partes: string[] = [];
  for (const a of alvos ?? []) {
    const nome = String(a?.empresa ?? a?.nome_parte ?? '').trim();
    if (!nome) continue;
    partes.push(a.id_unico_documento ? `${nome} - ${a.id_unico_documento}` : nome);
  }
  if (!partes.length) return `${c.cabecalho}(destinatario nao identificado via API)`;
  return (c.cabecalho + partes.join(', ')).slice(0, c.maxChars || 200);
}

export function montarConteudoGigs(alvos: readonly AlvoDom[] | null | undefined): string {
  const cab = 'Domicilio eletronico - citacao renovada por correio para:';
  const vistos = new Set<string>();
  const linhas: string[] = [cab];
  for (const a of alvos ?? []) {
    const nome = String(a?.nome_parte ?? a?.empresa ?? '').trim();
    if (!nome) continue;
    const k = `${nome}|${a.id_unico_documento ?? ''}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    linhas.push(`- ${nome} (${a.id_unico_documento ? `id ${a.id_unico_documento}` : 'id nao identificado'})`);
  }
  return linhas.length === 1 ? `${cab} (destinatario nao identificado via API)` : linhas.join('\n');
}

export function acharLembreteDom(
  postits: readonly PostitDom[] | null | undefined,
  cfg?: Pick<DomConfig, 'lembrete'>,
): PostitDom | null {
  const c = cfg?.lembrete ?? CFG_DOM_PADRAO.lembrete;
  if (!Array.isArray(postits)) return null;
  for (const p of postits) {
    const t = normDom(p?.titulo);
    const x = normDom(p?.textoPostit);
    if (
      c.marcadoresTitulo.some((k) => t.includes(normDom(k))) ||
      c.marcadoresConteudo.some((k) => x.includes(normDom(k)))
    ) {
      return p;
    }
  }
  return null;
}

/**
 * Dia da semana no padrão Python (`0=seg` ... `6=dom`) a partir de data ISO (`YYYY-MM-DD`) ou BR (`DD/MM/YYYY`).
 */
export function diaSemanaPython(valor: unknown): number | null {
  if (!valor) return null;
  const s = String(valor).trim();
  let dt: Date | null = null;
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) {
    dt = new Date(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
  } else {
    const mBr = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (mBr) {
      dt = new Date(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
    }
  }
  if (!dt || Number.isNaN(dt.getTime())) return null;
  return (dt.getDay() + 6) % 7;
}

export function ehSumarissimo(tipoProcesso: unknown): boolean {
  return String(tipoProcesso ?? '').includes('ATSum');
}

export function escolherPec(
  tipoProcesso: unknown,
  diaSemana: number | null | undefined,
  cfg?: Pick<DomConfig, 'diasModeloV' | 'pec'>,
): ChavePecDom {
  const c = cfg ?? CFG_DOM_PADRAO;
  const usaV = diaSemana !== null && diaSemana !== undefined && c.diasModeloV.includes(diaSemana);
  const sum = ehSumarissimo(tipoProcesso);
  if (usaV) return sum ? c.pec.sumarissimoV : c.pec.ordinarioV;
  return sum ? c.pec.sumarissimo : c.pec.ordinario;
}

export function decidirDomicilio(fatos: FatosDom, cfgUsuario?: DomConfigParcial | null): DecisaoDom {
  const cfg = mesclarCfgDom(CFG_DOM_PADRAO, cfgUsuario);
  const alvos = fatos.alvos ?? [];
  const pjdp = fatos.pjdp ?? [];
  const comAdvogado = fatos.comAdvogado ?? [];

  if (fatos.temAta) {
    if (cfg.acaoAta === 'remover_chips') {
      return {
        fluxo: 'd0_ata',
        motivo: 'Ata de audiência na timeline (bucket1): remover chips DOM',
        passos: [{ tipo: 'chips', nomes: [...cfg.chipsRemoverB1] }],
      };
    }
    return {
      fluxo: 'd0_ata',
      motivo: 'Ata de audiência na timeline — ignorado',
      passos: [],
    };
  }

  if (!alvos.length) {
    let motivo = 'Nenhuma empresa com expediente DOM pendente — nada a fazer';
    if (comAdvogado.length && !pjdp.length) {
      motivo = `Alvos DOM com advogado (${comAdvogado.join(', ')}) — nada a fazer`;
    } else if (pjdp.length && comAdvogado.length) {
      motivo = `Alvos DOM: PJDP (${pjdp.join(', ')}) + com advogado (${comAdvogado.join(', ')}) — nada a fazer`;
    } else if (pjdp.length) {
      motivo = `Única reclamada com DOM é PJDP (${pjdp.join(', ')}) — nada a fazer`;
    }
    return { fluxo: 'd1_sem_alvo', motivo, passos: [] };
  }

  const comentarioTxt = pjdp.length ? cfg.comentario.comPjdp : cfg.comentario.padrao;

  if (fatos.lembreteExiste) {
    const opts = cfg.fluxos.d2_lembrete;
    const passos: PassoDom[] = [];
    if (opts.chips) passos.push({ tipo: 'chips', nomes: [...cfg.chipsRemoverB2] });
    if (opts.comentario) passos.push({ tipo: 'comentario', texto: comentarioTxt });
    return {
      fluxo: 'd2_lembrete',
      motivo: 'Lembrete DomElet já existe — sem lembrete novo, sem PEC',
      passos,
    };
  }

  const opts = cfg.fluxos.d3_citar;
  const passos: PassoDom[] = [];
  if (opts.chips) passos.push({ tipo: 'chips', nomes: [...cfg.chipsRemoverB2] });
  if (opts.comentario) passos.push({ tipo: 'comentario', texto: comentarioTxt });
  if (opts.lembrete) {
    passos.push({
      tipo: 'lembrete',
      titulo: cfg.lembrete.titulo,
      texto: montarConteudoLembrete(alvos, cfg),
    });
  }
  if (opts.pec) {
    const chave = escolherPec(fatos.tipoProcesso, fatos.diaSemana, cfg);
    const diaDesc =
      fatos.diaSemana === null || fatos.diaSemana === undefined
        ? 'indefinido'
        : (NOMES_DIA[fatos.diaSemana] ?? 'indefinido');
    passos.push({
      tipo: 'pec',
      chave,
      alvos: alvos.map((a) => a.empresa),
      diaDesc,
    });
  }

  return {
    fluxo: 'd3_citar',
    motivo: `${alvos.length} alvo(s) DOM sem lembrete — chips + comentário + lembrete + PEC AR`,
    passos,
  };
}

export const decidir = decidirDomicilio;
