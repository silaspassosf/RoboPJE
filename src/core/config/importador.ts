import {
  AcaoBotaoItem,
  CategoriaAcao,
  DivisorItem,
  FaseProcessual,
  GrupoAcoes,
  ItemAbaAcoes,
} from '@/core/config/acoes-schema';
import { MapaVinculosModulos } from '@/core/config/vinculos-modulos';
import { normalizarTexto } from '@/core/http/pje-client';

export type FormatoImportacao = 'maispje' | 'pjeactions_legado' | 'robopje';

export type ModoSelecaoImportacao = 'por_grupo' | 'por_divisor' | 'individual';

export type EstrategiaImportacao =
  | 'mesclar_manter'
  | 'mesclar_sobrescrever'
  | 'substituir_grupos'
  | 'substituir_tudo';

export interface SecaoDivisorGrupo {
  secaoId: string;
  grupoId: CategoriaAcao;
  grupoNome: string;
  divisor: DivisorItem | null;
  rotulo: string;
  itens: AcaoBotaoItem[];
}

export interface ResultadoParseImportacao {
  formato: FormatoImportacao;
  backupDe?: string;
  grupos: GrupoAcoes[];
  totalAcoes: number;
  totalDivisores: number;
  vinculosModulos?: MapaVinculosModulos;
}

export interface SelecaoImportacao {
  modo: ModoSelecaoImportacao;
  gruposIds?: CategoriaAcao[];
  secoesIds?: string[];
  itensIds?: string[];
  incluirDivisorPaiNoIndividual?: boolean;
}

export interface ResumoImportacao {
  adicionados: number;
  atualizados: number;
  ignorados: number;
  divisoresAdicionados: number;
  gruposAfetados: CategoriaAcao[];
}

export interface ResultadoAplicacaoImportacao {
  grupos: GrupoAcoes[];
  resumo: ResumoImportacao;
}

export interface PacoteExportacaoRoboPje {
  formato: 'robopje';
  versao: 3;
  exportadoEm: string;
  grupos: GrupoAcoes[];
  vinculosModulos?: MapaVinculosModulos;
}

interface MetaGrupoPadrao {
  id: CategoriaAcao;
  nome: string;
  icone: string;
  legacyKeys: string[];
}

const METAS_GRUPOS: readonly MetaGrupoPadrao[] = [
  { id: 'despacho', nome: 'Despacho', icone: '📝', legacyKeys: ['aaDespacho'] },
  { id: 'peticao', nome: 'Petição', icone: '📑', legacyKeys: ['aaPeticao'] },
  { id: 'autogigs', nome: 'GIGS', icone: '📌', legacyKeys: ['aaAutogigs'] },
  { id: 'anexar', nome: 'Anexar', icone: '📎', legacyKeys: ['aaAnexar'] },
  { id: 'comunicacao', nome: 'PEC', icone: '✉️', legacyKeys: ['aaComunicacao'] },
  { id: 'movimento', nome: 'Movimento', icone: '🔀', legacyKeys: ['aaMovimento'] },
  { id: 'ferramentas', nome: 'Ferramentas', icone: '🛠️', legacyKeys: ['aaFerramentas', 'aaVariados'] },
];

const CHAVES_MAISPJE = [
  'aaDespacho',
  'aaPeticao',
  'aaAutogigs',
  'aaAnexar',
  'aaComunicacao',
  'aaMovimento',
  'aaFerramentas',
  'aaVariados',
] as const;

const CHAVES_LOCALSTORAGE_LEGADO = [
  'pjeactions_config_v1',
  'pjeactions_cfg_v1',
  'pjeactions_config',
  'PJEACTIONS_CONFIG',
] as const;

function slugify(texto: string, fallback: string): string {
  const s = normalizarTexto(texto)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

function mapearCategoria(raw: unknown, fallback: CategoriaAcao): CategoriaAcao {
  const n = normalizarTexto(raw);
  if (n === 'despacho' || n === 'concluso' || n === 'aadespacho') return 'despacho';
  if (n === 'peticao' || n === 'peticoes' || n === 'aapeticao') return 'peticao';
  if (n === 'autogigs' || n === 'gigs' || n === 'aaautogigs') return 'autogigs';
  if (n === 'anexar' || n === 'aanexar' || n === 'aaanexar') return 'anexar';
  if (n === 'comunicacao' || n === 'pec' || n === 'aacomunicacao') return 'comunicacao';
  if (n === 'movimento' || n === 'mov' || n === 'mov.' || n === 'aamovimento') return 'movimento';
  if (
    n === 'ferramentas' ||
    n === 'ferram' ||
    n === 'ferram.' ||
    n === 'aaferramentas' ||
    n === 'variados' ||
    n === 'outros' ||
    n === 'aavariados'
  ) {
    return 'ferramentas';
  }
  return fallback;
}

function metaPorCategoria(cat: CategoriaAcao): MetaGrupoPadrao {
  return METAS_GRUPOS.find((m) => m.id === cat) ?? METAS_GRUPOS[0]!;
}

function mapearVisibilidadeParaFase(vis: unknown): { fase: FaseProcessual; oculto: boolean } {
  const n = normalizarTexto(vis);
  if (n === 'nao' || n === 'false' || n === '0' || n === 'oculto') {
    return { fase: 'todas', oculto: true };
  }
  if (n.includes('conhecimento')) return { fase: 'conhecimento', oculto: false };
  if (n.includes('liquidacao')) return { fase: 'liquidacao', oculto: false };
  if (n.includes('execucao')) return { fase: 'execucao', oculto: false };
  return { fase: 'todas', oculto: false };
}

function normalizarFase(raw: unknown): FaseProcessual {
  const n = normalizarTexto(raw);
  if (n === 'conhecimento') return 'conhecimento';
  if (n === 'liquidacao') return 'liquidacao';
  if (n === 'execucao') return 'execucao';
  return 'todas';
}

function normalizarCor(raw: unknown, fallback = '#2563eb'): string {
  const s = String(raw ?? '').trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s)) return s;
  return fallback;
}

function pareceDivisorLegado(raw: Record<string, unknown>): boolean {
  const tipo = normalizarTexto(raw.tipo);
  if (tipo === 'divisor' || tipo === 'separador' || tipo === 'divider') return true;
  const nome = String(raw.nm_botao ?? raw.nome ?? raw.rotulo ?? '').trim();
  return /^([-=─]{2,})\s*.+/.test(nome);
}

function limparRotuloDivisor(raw: Record<string, unknown>): string {
  const base = String(raw.rotulo ?? raw.nm_botao ?? raw.nome ?? 'Seção').trim();
  return base.replace(/^[-=─\s]+|[-=─\s]+$/g, '') || 'Seção';
}

const MAPA_RETIF_CANONICO: Record<string, string> = {
  'retificar excluir partes': 'retif_excluir_partes',
  'retificar incluir pf': 'retif_incluir_pf',
  'retificar incluir pj': 'retif_incluir_pj',
  'retificar incluir uniao inss': 'retif_incluir_uniao',
  'retificar incluir mpt': 'retif_incluir_mpt',
};

function garantirIdUnico(base: string, usados: Set<string>): string {
  let candidato = base;
  let seq = 2;
  while (usados.has(candidato)) {
    candidato = `${base}_${seq}`;
    seq += 1;
  }
  usados.add(candidato);
  return candidato;
}

function converterItemLegado(
  raw: Record<string, unknown>,
  categoriaPadrao: CategoriaAcao,
  usados: Set<string>,
  idx: number,
): ItemAbaAcoes {
  if (pareceDivisorLegado(raw)) {
    const rotulo = limparRotuloDivisor(raw);
    const idBase = slugify(String(raw.id ?? `div_${categoriaPadrao}_${slugify(rotulo, `sec_${idx + 1}`)}`), `div_${categoriaPadrao}_${idx + 1}`);
    return {
      tipo: 'divisor',
      id: garantirIdUnico(idBase, usados),
      rotulo,
      fase: raw.fase ? normalizarFase(raw.fase) : mapearVisibilidadeParaFase(raw.visibilidade).fase,
    };
  }

  const categoria = mapearCategoria(raw.acaoTipo ?? raw.categoria, categoriaPadrao);
  const nome = String(raw.nm_botao ?? raw.nome ?? raw.id ?? `Ação ${idx + 1}`).trim() || `Ação ${idx + 1}`;
  const { fase: faseVis, oculto: ocultoVis } = mapearVisibilidadeParaFase(raw.visibilidade);
  const fase = raw.fase !== undefined ? normalizarFase(raw.fase) : faseVis;
  const oculto = raw.oculto !== undefined ? Boolean(raw.oculto) : ocultoVis;

  const payload: Record<string, unknown> = {};
  const ignorarNoPayload = new Set([
    '__proto__',
    'constructor',
    'prototype',
    'id',
    'tipo',
    'categoria',
    'acaoTipo',
    'nm_botao',
    'nome',
    'cor',
    'visibilidade',
    'fase',
    'oculto',
    'vinculo',
    'abrirConferencia',
    'payload',
  ]);

  if (raw.payload && typeof raw.payload === 'object' && !Array.isArray(raw.payload)) {
    for (const [k, v] of Object.entries(raw.payload as Record<string, unknown>)) {
      if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && v !== undefined) {
        payload[k] = v;
      }
    }
  }
  for (const [k, v] of Object.entries(raw)) {
    if (!ignorarNoPayload.has(k) && v !== undefined) {
      payload[k] = v;
    }
  }
  // Em backups legados (+PJe / PJeActions sem objeto `payload`), preserva `raw.id` como identificador do variado
  if (!raw.payload && raw.tipo !== 'acao' && typeof raw.id === 'string' && raw.id.trim()) {
    payload.id = raw.id;
  }
  // Preserva `tipo` de negócio (ex.: GIGS 'prazo'/'comentario'/'lembrete', Despacho 'Despacho'/'Decisão geral')
  if (raw.tipo !== undefined && raw.tipo !== 'acao' && raw.tipo !== 'divisor') {
    payload.tipo = raw.tipo;
  }

  let abrirConferencia: '' | 'sim' | 'nao' | undefined;
  if (
    categoria === 'despacho' ||
    categoria === 'peticao' ||
    categoria === 'comunicacao' ||
    categoria === 'anexar'
  ) {
    const rawConf = raw.abrirConferencia;
    if (rawConf === 'sim' || rawConf === 'nao' || rawConf === '') {
      abrirConferencia = rawConf;
    }
  }

  const retifCanonico = MAPA_RETIF_CANONICO[normalizarTexto(raw.id)];
  const idBase = retifCanonico
    ? retifCanonico
    : typeof raw.id === 'string' && raw.id.trim() && raw.id.trim() !== nome
      ? slugify(raw.id, `${categoria}_${idx + 1}`)
      : `${categoria}_${slugify(nome, `item_${idx + 1}`)}`;

  const item: AcaoBotaoItem = {
    tipo: 'acao',
    id: garantirIdUnico(idBase, usados),
    categoria,
    nome,
    cor: normalizarCor(raw.cor),
    fase,
    payload,
  };

  if (oculto) item.oculto = true;
  if (abrirConferencia !== undefined) item.abrirConferencia = abrirConferencia;
  if (typeof raw.vinculo === 'string' && raw.vinculo.trim() && normalizarTexto(raw.vinculo) !== 'nenhum') {
    item.vinculo = raw.vinculo.trim();
  }

  return item;
}

function normalizarItemNativo(
  raw: Record<string, unknown>,
  categoriaPadrao: CategoriaAcao,
  usados: Set<string>,
  idx: number,
): ItemAbaAcoes {
  if (raw.tipo === 'divisor') {
    const rotulo = String(raw.rotulo ?? 'Seção').trim() || 'Seção';
    const idBase = slugify(String(raw.id ?? `div_${categoriaPadrao}_${slugify(rotulo, `sec_${idx + 1}`)}`), `div_${categoriaPadrao}_${idx + 1}`);
    return {
      tipo: 'divisor',
      id: garantirIdUnico(idBase, usados),
      rotulo,
      fase: normalizarFase(raw.fase),
    };
  }
  return converterItemLegado(raw, categoriaPadrao, usados, idx);
}

function contarItens(grupos: GrupoAcoes[]): { totalAcoes: number; totalDivisores: number } {
  let totalAcoes = 0;
  let totalDivisores = 0;
  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo === 'divisor') totalDivisores += 1;
      else totalAcoes += 1;
    }
  }
  return { totalAcoes, totalDivisores };
}

/**
 * Auto-detecta e normaliza qualquer um dos 3 formatos suportados:
 * 1) Backup direto do `+PJe` (`aaDespacho`, `aaAutogigs`, `aaAnexar`, `aaComunicacao`, `aaMovimento`...)
 * 2) Config do `PJeActions` legado (`{ grupos: [{ id, nome, legacyKey, itens }] }`)
 * 3) Pacote nativo `RoboPJE` (`GrupoAcoes[]` ou `{ formato: 'robopje', grupos }`)
 */
export function parsearConfigImportacao(entrada: unknown): ResultadoParseImportacao {
  let parsed: unknown = entrada;
  if (typeof entrada === 'string') {
    const limpo = entrada.trim();
    if (!limpo) {
      throw new Error('Conteúdo JSON vazio.');
    }
    try {
      parsed = JSON.parse(limpo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`JSON inválido: ${msg}`);
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Formato inválido: esperado objeto ou array JSON.');
  }

  const usados = new Set<string>();
  const mapaGrupos = new Map<CategoriaAcao, GrupoAcoes>();
  const obterOuCriarGrupo = (cat: CategoriaAcao): GrupoAcoes => {
    let g = mapaGrupos.get(cat);
    if (!g) {
      const meta = metaPorCategoria(cat);
      g = { id: meta.id, nome: meta.nome, icone: meta.icone, itens: [] };
      mapaGrupos.set(cat, g);
    }
    return g;
  };

  // Caso 1: Array direto de GrupoAcoes (RoboPJE nativo)
  if (Array.isArray(parsed)) {
    for (const gRaw of parsed) {
      if (!gRaw || typeof gRaw !== 'object') continue;
      const gObj = gRaw as Record<string, unknown>;
      const cat = mapearCategoria(gObj.id ?? gObj.nome, 'despacho');
      const destino = obterOuCriarGrupo(cat);
      const itensRaw = Array.isArray(gObj.itens) ? gObj.itens : [];
      itensRaw.forEach((it, idx) => {
        if (it && typeof it === 'object') {
          destino.itens.push(normalizarItemNativo(it as Record<string, unknown>, cat, usados, idx));
        }
      });
    }
    const grupos = [...mapaGrupos.values()].filter((g) => g.itens.length > 0);
    if (grupos.length === 0) {
      throw new Error('Nenhum grupo com itens válidos encontrado no array JSON.');
    }
    return { formato: 'robopje', grupos, ...contarItens(grupos) };
  }

  const obj = parsed as Record<string, unknown>;
  const backupDe = typeof obj.BackupDe === 'string' ? obj.BackupDe : typeof obj.exportadoEm === 'string' ? obj.exportadoEm : undefined;

  const desempacotarJsonSeString = (valor: unknown): unknown => {
    if (typeof valor !== 'string') return valor;
    const t = valor.trim();
    if (!t.startsWith('[') && !t.startsWith('{')) return valor;
    try {
      return JSON.parse(t);
    } catch {
      return valor;
    }
  };

  // Caso 2: Objeto com `grupos[]` (RoboPJE nativo OU PJeActions legado v2)
  // Aceita também `grupos` serializado como string JSON (ex.: exportação sob Prototype.js / Array.prototype.toJSON).
  const gruposRaw = desempacotarJsonSeString(obj.grupos);
  if (Array.isArray(gruposRaw)) {
    const ehNativo =
      obj.formato === 'robopje' ||
      gruposRaw.some((g) => {
        if (!g || typeof g !== 'object') return false;
        const itens = desempacotarJsonSeString((g as Record<string, unknown>).itens);
        return (
          Array.isArray(itens) &&
          itens.some(
            (it) =>
              it &&
              typeof it === 'object' &&
              ((it as Record<string, unknown>).tipo === 'acao' || (it as Record<string, unknown>).tipo === 'divisor'),
          )
        );
      });

    for (const gRaw of gruposRaw) {
      if (!gRaw || typeof gRaw !== 'object') continue;
      const gObj = gRaw as Record<string, unknown>;
      const cat = mapearCategoria(gObj.id ?? gObj.legacyKey ?? gObj.nome, 'despacho');
      const destino = obterOuCriarGrupo(cat);
      const itensDesempacotados = desempacotarJsonSeString(gObj.itens);
      const itensRaw = Array.isArray(itensDesempacotados) ? itensDesempacotados : [];

      const veioDeOutros =
        !ehNativo &&
        (normalizarTexto(gObj.id) === 'variados' ||
          normalizarTexto(gObj.legacyKey) === 'aavariados' ||
          normalizarTexto(gObj.nome) === 'outros');

      if (veioDeOutros && itensRaw.length > 0) {
        destino.itens.push({
          tipo: 'divisor',
          id: garantirIdUnico('div_import_outros', usados),
          rotulo: 'Importados — Outros',
          fase: 'todas',
        });
      }

      itensRaw.forEach((it, idx) => {
        if (!it || typeof it !== 'object') return;
        const itemConvertido = ehNativo
          ? normalizarItemNativo(it as Record<string, unknown>, cat, usados, idx)
          : converterItemLegado(it as Record<string, unknown>, cat, usados, idx);
        destino.itens.push(itemConvertido);
      });
    }

    const grupos = [...mapaGrupos.values()].filter((g) => g.itens.length > 0);
    if (grupos.length === 0) {
      throw new Error('Configuração não contém ações ou divisores válidos.');
    }
    const vinculosRaw = desempacotarJsonSeString(obj.vinculosModulos);
    const vinculosModulos =
      vinculosRaw && typeof vinculosRaw === 'object' && !Array.isArray(vinculosRaw)
        ? (vinculosRaw as MapaVinculosModulos)
        : undefined;
    return {
      formato: ehNativo ? 'robopje' : 'pjeactions_legado',
      backupDe,
      grupos,
      ...contarItens(grupos),
      ...(vinculosModulos ? { vinculosModulos } : {}),
    };
  }

  // Caso 3: Backup direto do `+PJe` (chaves aaDespacho, aaAutogigs, aaAnexar, aaComunicacao, aaMovimento...)
  const temChaveMaisPje = CHAVES_MAISPJE.some((k) => Array.isArray(desempacotarJsonSeString(obj[k])));
  if (temChaveMaisPje) {
    for (const meta of METAS_GRUPOS) {
      for (const legacyKey of meta.legacyKeys) {
        const lista = desempacotarJsonSeString(obj[legacyKey]);
        if (!Array.isArray(lista) || lista.length === 0) continue;
        const destino = obterOuCriarGrupo(meta.id);
        if (legacyKey === 'aaVariados') {
          destino.itens.push({
            tipo: 'divisor',
            id: garantirIdUnico('div_maispje_variados', usados),
            rotulo: '+PJe — Outros / Variados',
            fase: 'todas',
          });
        }
        lista.forEach((it, idx) => {
          if (it && typeof it === 'object') {
            destino.itens.push(converterItemLegado(it as Record<string, unknown>, meta.id, usados, idx));
          }
        });
      }
    }

    const grupos = [...mapaGrupos.values()].filter((g) => g.itens.length > 0);
    if (grupos.length === 0) {
      throw new Error('Backup +PJe não contém botões nas categorias reconhecidas.');
    }
    return {
      formato: 'maispje',
      backupDe,
      grupos,
      ...contarItens(grupos),
    };
  }

  throw new Error(
    'JSON não reconhecido. Esperado backup do +PJe (aaDespacho/aaAutogigs/aaAnexar/aaComunicacao/aaMovimento), PJeActions (grupos) ou RoboPJE.',
  );
}

/**
 * Quebra cada grupo em seções delimitadas pelos seus divisores nomeados.
 * Itens antes do primeiro divisor entram na seção sintética `geral`.
 */
export function extrairSecoesPorGrupo(grupos: GrupoAcoes[]): SecaoDivisorGrupo[] {
  const secoes: SecaoDivisorGrupo[] = [];

  for (const g of grupos) {
    let secaoAtual: SecaoDivisorGrupo | null = null;

    for (const item of g.itens) {
      if (item.tipo === 'divisor') {
        secaoAtual = {
          secaoId: `${g.id}::${item.id}`,
          grupoId: g.id,
          grupoNome: g.nome,
          divisor: item,
          rotulo: item.rotulo,
          itens: [],
        };
        secoes.push(secaoAtual);
      } else {
        if (!secaoAtual) {
          secaoAtual = {
            secaoId: `${g.id}::__geral__`,
            grupoId: g.id,
            grupoNome: g.nome,
            divisor: null,
            rotulo: `${g.nome} — Geral (sem divisor)`,
            itens: [],
          };
          secoes.push(secaoAtual);
        }
        secaoAtual.itens.push(item);
      }
    }
  }

  return secoes.filter((s) => s.itens.length > 0 || s.divisor !== null);
}

/**
 * Extrai somente os itens/divisores escolhidos conforme o modo de seleção
 * (`por_grupo`, `por_divisor` ou `individual`).
 */
export function filtrarOrigemPorSelecao(
  origem: GrupoAcoes[],
  selecao: SelecaoImportacao,
): GrupoAcoes[] {
  if (selecao.modo === 'por_grupo') {
    const alvo = new Set(selecao.gruposIds ?? []);
    return origem
      .filter((g) => alvo.has(g.id))
      .map((g) => ({ ...g, itens: g.itens.map((it) => structuredClone(it)) }));
  }

  if (selecao.modo === 'por_divisor') {
    const secoesAlvo = new Set(selecao.secoesIds ?? []);
    const secoes = extrairSecoesPorGrupo(origem).filter((s) => secoesAlvo.has(s.secaoId));
    const porGrupo = new Map<CategoriaAcao, GrupoAcoes>();
    for (const sec of secoes) {
      let g = porGrupo.get(sec.grupoId);
      if (!g) {
        const meta = metaPorCategoria(sec.grupoId);
        g = { id: meta.id, nome: meta.nome, icone: meta.icone, itens: [] };
        porGrupo.set(sec.grupoId, g);
      }
      if (sec.divisor) g.itens.push(structuredClone(sec.divisor));
      for (const it of sec.itens) {
        g.itens.push(structuredClone(it));
      }
    }
    return [...porGrupo.values()];
  }

  // Modo individual: usuário seleciona exatamente quais botões/divisores quer importar
  const itensAlvo = new Set(selecao.itensIds ?? []);
  const incluirPai = selecao.incluirDivisorPaiNoIndividual ?? true;
  const resultado: GrupoAcoes[] = [];

  for (const g of origem) {
    const escolhidos: ItemAbaAcoes[] = [];
    let ultimoDivisor: DivisorItem | null = null;
    let divisorJaInserido = false;

    for (const it of g.itens) {
      if (it.tipo === 'divisor') {
        ultimoDivisor = it;
        divisorJaInserido = false;
        if (itensAlvo.has(it.id)) {
          escolhidos.push(structuredClone(it));
          divisorJaInserido = true;
        }
      } else if (itensAlvo.has(it.id)) {
        if (incluirPai && ultimoDivisor && !divisorJaInserido) {
          escolhidos.push(structuredClone(ultimoDivisor));
          divisorJaInserido = true;
        }
        escolhidos.push(structuredClone(it));
      }
    }

    if (escolhidos.length > 0) {
      resultado.push({ ...g, itens: escolhidos });
    }
  }

  return resultado;
}

/**
 * Aplica a importação seletiva sobre o catálogo atual do usuário sem perder
 * grupos ou botões que não foram selecionados.
 */
export function aplicarImportacaoSeletiva(
  catalogoAtual: GrupoAcoes[],
  catalogoOrigem: GrupoAcoes[],
  selecao: SelecaoImportacao,
  estrategia: EstrategiaImportacao = 'mesclar_manter',
): ResultadoAplicacaoImportacao {
  const selecionados = filtrarOrigemPorSelecao(catalogoOrigem, selecao);
  const destino: GrupoAcoes[] =
    estrategia === 'substituir_tudo'
      ? METAS_GRUPOS.map((m) => ({
          id: m.id,
          nome: m.nome,
          icone: m.icone,
          itens: [],
        }))
      : catalogoAtual.map((g) => ({
          ...g,
          itens: g.itens.map((it) => structuredClone(it)),
        }));

  const resumo: ResumoImportacao = {
    adicionados: 0,
    atualizados: 0,
    ignorados: 0,
    divisoresAdicionados: 0,
    gruposAfetados: [],
  };

  for (const grpSrc of selecionados) {
    if (grpSrc.itens.length === 0) continue;
    let grpDst = destino.find((g) => g.id === grpSrc.id);
    if (!grpDst) {
      grpDst = { id: grpSrc.id, nome: grpSrc.nome, icone: grpSrc.icone, itens: [] };
      destino.push(grpDst);
    }

    resumo.gruposAfetados.push(grpSrc.id);

    if (estrategia === 'substituir_grupos' || estrategia === 'substituir_tudo') {
      grpDst.itens = grpSrc.itens.map((it) => structuredClone(it));
      for (const it of grpSrc.itens) {
        if (it.tipo === 'divisor') resumo.divisoresAdicionados += 1;
        else resumo.adicionados += 1;
      }
      continue;
    }

    const idsExistentes = new Set(grpDst.itens.map((i) => i.id));

    for (const itemSrc of grpSrc.itens) {
      if (itemSrc.tipo === 'divisor') {
        const divIgual = grpDst.itens.find(
          (i) => i.tipo === 'divisor' && normalizarTexto(i.rotulo) === normalizarTexto(itemSrc.rotulo),
        );
        if (!divIgual) {
          const novoDiv: DivisorItem = {
            ...structuredClone(itemSrc),
            id: garantirIdUnico(itemSrc.id, idsExistentes),
          };
          grpDst.itens.push(novoDiv);
          resumo.divisoresAdicionados += 1;
        }
        continue;
      }

      const idxExistente = grpDst.itens.findIndex(
        (i) =>
          i.tipo === 'acao' &&
          (i.id === itemSrc.id ||
            (normalizarTexto(i.nome) === normalizarTexto(itemSrc.nome) &&
              Boolean(i.oculto) === Boolean(itemSrc.oculto))),
      );

      if (idxExistente >= 0) {
        if (estrategia === 'mesclar_sobrescrever') {
          const existente = grpDst.itens[idxExistente] as AcaoBotaoItem;
          grpDst.itens[idxExistente] = {
            ...structuredClone(itemSrc),
            id: existente.id,
          };
          resumo.atualizados += 1;
        } else {
          resumo.ignorados += 1;
        }
      } else {
        const novoItem: AcaoBotaoItem = {
          ...structuredClone(itemSrc),
          id: garantirIdUnico(itemSrc.id, idsExistentes),
        };
        grpDst.itens.push(novoItem);
        resumo.adicionados += 1;
      }
    }
  }

  return { grupos: destino, resumo };
}

export function exportarCatalogoJson(
  grupos: GrupoAcoes[],
  selecao?: SelecaoImportacao,
  vinculosModulos?: MapaVinculosModulos,
): PacoteExportacaoRoboPje {
  const filtrados = selecao ? filtrarOrigemPorSelecao(grupos, selecao) : grupos;
  const pacote: PacoteExportacaoRoboPje = {
    formato: 'robopje',
    versao: 3,
    exportadoEm: new Date().toISOString(),
    grupos: filtrados.map((g) => ({
      ...g,
      itens: g.itens.map((it) => structuredClone(it)),
    })),
  };
  if (vinculosModulos && Object.keys(vinculosModulos).length > 0) {
    pacote.vinculosModulos = structuredClone(vinculosModulos);
  }
  return pacote;
}

/**
 * Tenta localizar automaticamente uma configuração salva do PJeActions antigo no localStorage.
 */
export function detectarConfigLegadaLocal(
  storageRef: Pick<Storage, 'getItem'> | null = globalThis.localStorage ?? null,
): ResultadoParseImportacao | null {
  if (!storageRef) return null;
  for (const chave of CHAVES_LOCALSTORAGE_LEGADO) {
    try {
      const raw = storageRef.getItem(chave);
      if (!raw) continue;
      return parsearConfigImportacao(raw);
    } catch {
      // Tenta próxima chave
    }
  }
  return null;
}
