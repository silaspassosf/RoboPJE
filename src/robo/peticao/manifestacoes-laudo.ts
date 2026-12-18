import { normPeticao } from './regras-motor';

export interface ParteHabilitadaLaudo {
  polo: 'ativo' | 'passivo';
  nome?: string;
  advs?: string[];
  pjdp?: boolean;
  procuradoria?: boolean;
}

export interface DocumentoManifestacaoLaudo {
  id?: number;
  tipo?: string;
  titulo?: string;
  polo?: string;
  ehPerito?: boolean;
  autor?: string;
  texto?: string;
}

const TIPOS_INTERNOS_LAUDO = [
  'despacho',
  'decisao',
  'sentenca',
  'certidao',
  'intimacao',
  'notificacao',
  'ata',
  'apresentacao de laudo',
  'apresentacao de esclarecimentos',
  'indicacao de data',
];

const EXCLUSOES_MANIFESTACAO_LAUDO = [
  'quesitos',
  'parecer do assistente',
  'replica',
  'razoes finais',
  'recurso',
  'agravo',
  'embargos',
  'contestacao',
];

export function normalizarPoloLaudo(valor: unknown): 'ativo' | 'passivo' | '' {
  const n = normPeticao(valor);
  if (n.includes('ativ') || n === 'a') return 'ativo';
  if (n.includes('passiv') || n === 'p' || n === 'reu' || n === 'reclamad') return 'passivo';
  return '';
}

export function docEhManifestacaoLaudo(doc: DocumentoManifestacaoLaudo): boolean {
  if (!doc || doc.ehPerito) return false;
  const tipo = normPeticao(doc.tipo);
  if (TIPOS_INTERNOS_LAUDO.some((p) => tipo.startsWith(p))) return false;
  const rotulo = normPeticao(`${doc.tipo ?? ''} ${doc.titulo ?? ''}`);
  if (EXCLUSOES_MANIFESTACAO_LAUDO.some((x) => rotulo.includes(x))) return false;
  const texto = normPeticao(doc.texto);
  if (!rotulo.includes('laudo') && !texto.includes('laudo')) return false;
  if (
    ['manifestacao', 'impugnacao', 'concordancia', 'ciencia', 'discordancia', 'peticao'].some((x) =>
      rotulo.includes(x),
    )
  ) {
    return true;
  }
  return (
    /\b(?:manifesta\w*|impugna\w*|concord\w*|ciencia|discord\w*)\b/.test(texto) &&
    texto.includes('laudo')
  );
}

export function parteHabilitadaLaudo(
  polo: 'ativo' | 'passivo',
  parte: Record<string, unknown>,
): ParteHabilitadaLaudo | null {
  const repsRaw = (parte.representantes ?? parte.advogados ?? []) as unknown[];
  const reps = Array.isArray(repsRaw) ? repsRaw : [];
  const advs = reps
    .map((r) =>
      r && typeof r === 'object'
        ? normPeticao((r as Record<string, unknown>).nome ?? (r as Record<string, unknown>).nomeAdvogado ?? '')
        : '',
    )
    .filter(Boolean);
  const nome = normPeticao(parte.nome ?? parte.nomeParte ?? '');
  const tipo = normPeticao(parte.tipo ?? parte.tipoPessoa ?? '');
  const pjdp =
    tipo.includes('direito publico') ||
    tipo.includes('ente publico') ||
    [
      'procuradoria',
      'fazenda publica',
      'municipio',
      'prefeitura',
      'estado de ',
      'uniao',
      'inss',
      'autarquia',
      'fundacao publica',
      'universidade publica',
      'hospital das clinicas',
      'fazenda do estado',
    ].some((t) => nome.includes(t));
  const procuradoria = Boolean(parte.procuradoria);
  if (!advs.length && !pjdp && !procuradoria) return null;
  return { polo, nome, advs, pjdp, procuradoria };
}

export function avaliarManifestacoesLaudoCompletas(
  partes: readonly ParteHabilitadaLaudo[],
  docs: readonly DocumentoManifestacaoLaudo[],
): boolean {
  const habilitadas = partes.filter(
    (p) =>
      (p.polo === 'ativo' || p.polo === 'passivo') &&
      ((p.advs?.length ?? 0) > 0 || p.pjdp === true || p.procuradoria === true),
  );
  if (!habilitadas.length) return false;

  const marcadas = new Set<number>();
  for (const doc of docs) {
    if (!docEhManifestacaoLaudo(doc)) continue;
    const polo = normalizarPoloLaudo(doc.polo);
    if (!polo) continue;
    const candidatas = habilitadas
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.polo === polo)
      .map(({ idx }) => idx);
    if (!candidatas.length) continue;
    if (candidatas.length === 1) {
      marcadas.add(candidatas[0]!);
      continue;
    }
    const autor = normPeticao(doc.autor);
    if (!autor) continue;
    for (const idx of candidatas) {
      const p = habilitadas[idx]!;
      if (
        (p.advs ?? []).some((adv) => autor === adv || (adv.length >= 6 && (autor.includes(adv) || adv.includes(autor)))) ||
        (p.pjdp && /procurador|advogado da uniao|fazenda|municipio|estado/.test(autor)) ||
        (p.nome && p.nome.length >= 5 && autor.includes(p.nome))
      ) {
        marcadas.add(idx);
      }
    }
  }
  return marcadas.size >= habilitadas.length;
}
