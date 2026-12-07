import { AcaoBotaoItem, CategoriaAcao, GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { storage } from '@/core/storage/store';
import {
  ReferenciaAcaoFlexivel,
  normalizarTipoAcaoSemantico,
  resolverAcaoCatalogoFlexivel,
} from '@/pje-api/pipeline';

export const CHAVE_VINCULOS_MODULOS = 'robopje_vinculos_modulos_v1';

export type ModuloComVinculosId = 'aud' | 'robo_domicilio' | 'robo_triagem';

export type SlotVinculoId =
  | 'aud_gravacao'
  | 'aud_carta'
  | 'dom_pec_arord'
  | 'dom_pec_arsum'
  | 'dom_pec_arordv'
  | 'dom_pec_arsumv'
  | 'tri_desp_100'
  | 'tri_desp_v100'
  | 'tri_desp_vpp'
  | 'tri_desp_unap'
  | 'tri_pec_ord'
  | 'tri_pec_sum'
  | 'tri_pec_ordv'
  | 'tri_pec_sumv'
  | 'tri_mov_aud';

export interface DefinicaoSlotVinculo {
  id: SlotVinculoId;
  moduloId: ModuloComVinculosId;
  rotulo: string;
  descricao: string;
  tipoEsperado: CategoriaAcao;
  opcional?: boolean;
  /** Quando o usuário não diferencia variantes (ex.: seg/ter/sex), herda o botão deste slot principal. */
  fallbackSlot?: SlotVinculoId;
  /** Referência usada apenas para pré-vincular automaticamente caso o botão já exista no catálogo do usuário. */
  refPadrao: ReferenciaAcaoFlexivel;
}

export type ConfigSlotVinculo =
  | { modo: 'desativado' }
  | {
      modo: 'botao';
      id: string;
      nome: string;
      tipoAcao?: string;
      modelo?: string;
    };

export type MapaVinculosModulos = Partial<Record<SlotVinculoId, ConfigSlotVinculo>>;

export type StatusResolucaoSlot =
  | 'vinculado'
  | 'auto'
  | 'herdado'
  | 'desativado'
  | 'quebrado'
  | 'nao_configurado';

export interface ResultadoResolucaoSlot {
  slot: DefinicaoSlotVinculo;
  status: StatusResolucaoSlot;
  acao: AcaoBotaoItem | null;
  refSalva?: Extract<ConfigSlotVinculo, { modo: 'botao' }>;
  herdadoDe?: SlotVinculoId;
}

export const SLOTS_VINCULOS_MODULOS: readonly DefinicaoSlotVinculo[] = [
  // ── AUD Tempo Real ──
  {
    id: 'aud_gravacao',
    moduloId: 'aud',
    rotulo: 'Botão de Gravação (link da audiência)',
    descricao: 'Ação executada pelo botão "Gravação (n)" no painel de audiência (juntada + vínculos).',
    tipoEsperado: 'anexar',
    refPadrao: { tipoAcao: 'anexar', nome: 'Gravação' },
  },
  {
    id: 'aud_carta',
    moduloId: 'aud',
    rotulo: 'Botão de Carta (anexo de ata)',
    descricao: 'Ação usada pelo botão "Carta" no painel de audiência para juntar o documento.',
    tipoEsperado: 'anexar',
    refPadrao: { tipoAcao: 'anexar', nome: 'Carta', modelo: 'xs carta' },
  },

  // ── Domicílio Eletrônico (DOM) ──
  {
    id: 'dom_pec_arord',
    moduloId: 'robo_domicilio',
    rotulo: 'PEC AR — Rito Ordinário',
    descricao: 'Comunicação expedida quando a citação via Domicílio Eletrônico falha em ATOrd.',
    tipoEsperado: 'comunicacao',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'AR Ord', modelo: 'Ar-ord' },
  },
  {
    id: 'dom_pec_arsum',
    moduloId: 'robo_domicilio',
    rotulo: 'PEC AR — Rito Sumaríssimo',
    descricao: 'Comunicação expedida quando a citação via Domicílio Eletrônico falha em ATSum.',
    tipoEsperado: 'comunicacao',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'AR Sum', modelo: 'Ar-Sum' },
  },
  {
    id: 'dom_pec_arordv',
    moduloId: 'robo_domicilio',
    rotulo: 'PEC AR — Ordinário (seg/ter/sex)',
    descricao: 'Opcional: modelo diferenciado para seg/ter/sex. Se não escolher, usa o PEC AR Ordinário.',
    tipoEsperado: 'comunicacao',
    opcional: true,
    fallbackSlot: 'dom_pec_arord',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'AR Ord V', modelo: 'arvord' },
  },
  {
    id: 'dom_pec_arsumv',
    moduloId: 'robo_domicilio',
    rotulo: 'PEC AR — Sumaríssimo (seg/ter/sex)',
    descricao: 'Opcional: modelo diferenciado para seg/ter/sex. Se não escolher, usa o PEC AR Sumaríssimo.',
    tipoEsperado: 'comunicacao',
    opcional: true,
    fallbackSlot: 'dom_pec_arsum',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'AR Sum V', modelo: 'arvsum' },
  },

  // ── Triagem Inicial ──
  {
    id: 'tri_desp_100',
    moduloId: 'robo_triagem',
    rotulo: 'Despacho — Juízo 100% Digital',
    descricao: 'Despacho elaborado automaticamente nos fluxos com audiência 100% digital.',
    tipoEsperado: 'despacho',
    refPadrao: { tipoAcao: 'despacho', nome: 'ato_100', modelo: 'aud100' },
  },
  {
    id: 'tri_desp_unap',
    moduloId: 'robo_triagem',
    rotulo: 'Despacho — Audiência Presencial',
    descricao: 'Despacho elaborado quando o processo não tramita em Juízo 100% Digital.',
    tipoEsperado: 'despacho',
    refPadrao: { tipoAcao: 'despacho', nome: 'ato_unap', modelo: 'aud una presenc' },
  },
  {
    id: 'tri_desp_v100',
    moduloId: 'robo_triagem',
    rotulo: 'Despacho — 100% Digital (seg/ter/sex)',
    descricao: 'Opcional: se não escolher, usa o botão de Despacho 100% Digital.',
    tipoEsperado: 'despacho',
    opcional: true,
    fallbackSlot: 'tri_desp_100',
    refPadrao: { tipoAcao: 'despacho', nome: 'ato_v100', modelo: 'Dr. Victor -Aud p' },
  },
  {
    id: 'tri_desp_vpp',
    moduloId: 'robo_triagem',
    rotulo: 'Despacho — Audiência (seg/ter/sex)',
    descricao: 'Opcional: se não escolher, usa o botão de Despacho Presencial.',
    tipoEsperado: 'despacho',
    opcional: true,
    fallbackSlot: 'tri_desp_unap',
    refPadrao: { tipoAcao: 'despacho', nome: 'ato_vpp', modelo: 'Dr. Victor -Aud u' },
  },
  {
    id: 'tri_pec_ord',
    moduloId: 'robo_triagem',
    rotulo: 'PEC Domicílio — Ordinário',
    descricao: 'Notificação Inicial por Domicílio Eletrônico para processos de rito ordinário.',
    tipoEsperado: 'comunicacao',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'ordD', modelo: 'zordd' },
  },
  {
    id: 'tri_pec_sum',
    moduloId: 'robo_triagem',
    rotulo: 'PEC Domicílio — Sumaríssimo',
    descricao: 'Notificação Inicial por Domicílio Eletrônico para processos de rito sumaríssimo.',
    tipoEsperado: 'comunicacao',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'sumD', modelo: 'zsumd' },
  },
  {
    id: 'tri_pec_ordv',
    moduloId: 'robo_triagem',
    rotulo: 'PEC Domicílio — Ordinário (seg/ter/sex)',
    descricao: 'Opcional: se não escolher, usa o PEC Domicílio Ordinário.',
    tipoEsperado: 'comunicacao',
    opcional: true,
    fallbackSlot: 'tri_pec_ord',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'ordVD', modelo: 'vord.' },
  },
  {
    id: 'tri_pec_sumv',
    moduloId: 'robo_triagem',
    rotulo: 'PEC Domicílio — Sumaríssimo (seg/ter/sex)',
    descricao: 'Opcional: se não escolher, usa o PEC Domicílio Sumaríssimo.',
    tipoEsperado: 'comunicacao',
    opcional: true,
    fallbackSlot: 'tri_pec_sum',
    refPadrao: { tipoAcao: 'comunicacao', nome: 'sumVD', modelo: 'v.sum' },
  },
  {
    id: 'tri_mov_aud',
    moduloId: 'robo_triagem',
    rotulo: 'Movimento — Aguardando Audiência',
    descricao: 'Botão de movimento usado ao final da Triagem para enviar o processo à tarefa de audiência.',
    tipoEsperado: 'movimento',
    refPadrao: { tipoAcao: 'movimento', nome: 'Ag Aud' },
  },
];

const SLOTS_POR_ID = new Map<SlotVinculoId, DefinicaoSlotVinculo>(
  SLOTS_VINCULOS_MODULOS.map((s) => [s.id, s]),
);

export function obterDefinicaoSlot(slotId: SlotVinculoId): DefinicaoSlotVinculo {
  const def = SLOTS_POR_ID.get(slotId);
  if (!def) {
    throw new Error(`Slot de vínculo desconhecido: ${slotId}`);
  }
  return def;
}

export function listarSlotsDoModulo(moduloId: ModuloComVinculosId): DefinicaoSlotVinculo[] {
  return SLOTS_VINCULOS_MODULOS.filter((s) => s.moduloId === moduloId);
}

export function carregarVinculosModulos(): MapaVinculosModulos {
  const salvo = storage.get<unknown>(CHAVE_VINCULOS_MODULOS, null);
  if (!salvo || typeof salvo !== 'object' || Array.isArray(salvo)) {
    return {};
  }
  const limpo: MapaVinculosModulos = {};
  for (const [k, v] of Object.entries(salvo as Record<string, unknown>)) {
    if (!SLOTS_POR_ID.has(k as SlotVinculoId) || !v || typeof v !== 'object') continue;
    const obj = v as Record<string, unknown>;
    if (obj.modo === 'desativado') {
      limpo[k as SlotVinculoId] = { modo: 'desativado' };
    } else if (obj.modo === 'botao' && typeof obj.id === 'string' && obj.id.trim()) {
      limpo[k as SlotVinculoId] = {
        modo: 'botao',
        id: obj.id.trim(),
        nome: typeof obj.nome === 'string' ? obj.nome.trim() : obj.id.trim(),
        tipoAcao: typeof obj.tipoAcao === 'string' && obj.tipoAcao.trim() ? obj.tipoAcao.trim() : undefined,
        modelo: typeof obj.modelo === 'string' && obj.modelo.trim() ? obj.modelo.trim() : undefined,
      };
    }
  }
  return limpo;
}

export function salvarVinculosModulos(mapa: MapaVinculosModulos): void {
  storage.set(CHAVE_VINCULOS_MODULOS, mapa);
}

export function criarConfigBotaoParaSlot(acao: AcaoBotaoItem): Extract<ConfigSlotVinculo, { modo: 'botao' }> {
  const tipoAcao =
    typeof acao.payload?.acaoTipo === 'string' && acao.payload.acaoTipo.trim()
      ? acao.payload.acaoTipo.trim()
      : acao.categoria;
  const modelo =
    typeof acao.payload?.modelo === 'string' && acao.payload.modelo.trim()
      ? acao.payload.modelo.trim()
      : undefined;
  return {
    modo: 'botao',
    id: acao.id,
    nome: acao.nome,
    tipoAcao,
    modelo,
  };
}

export function definirVinculoSlot(
  slotId: SlotVinculoId,
  config: ConfigSlotVinculo | null,
): MapaVinculosModulos {
  const mapa = carregarVinculosModulos();
  if (config === null) {
    delete mapa[slotId];
  } else {
    mapa[slotId] = config;
  }
  salvarVinculosModulos(mapa);
  return mapa;
}

export function mesclarVinculosModulos(
  importados: MapaVinculosModulos | null | undefined,
  gruposFinais: readonly GrupoAcoes[],
  sobrescrever = false,
): { atualizados: number; mapa: MapaVinculosModulos } {
  const atual = carregarVinculosModulos();
  if (!importados) return { atualizados: 0, mapa: atual };
  let atualizados = 0;
  for (const [k, cfg] of Object.entries(importados) as Array<[SlotVinculoId, ConfigSlotVinculo | undefined]>) {
    if (!SLOTS_POR_ID.has(k) || !cfg) continue;
    if (!sobrescrever && atual[k]) continue;
    if (cfg.modo === 'botao') {
      // Só importa o vínculo se o botão correspondente realmente existir no catálogo final do usuário
      const acao = resolverAcaoCatalogoFlexivel(gruposFinais, cfg);
      if (!acao) continue;
      atual[k] = criarConfigBotaoParaSlot(acao);
      atualizados += 1;
    } else if (cfg.modo === 'desativado') {
      atual[k] = { modo: 'desativado' };
      atualizados += 1;
    }
  }
  if (atualizados > 0) salvarVinculosModulos(atual);
  return { atualizados, mapa: atual };
}

/**
 * Resolve o botão real do catálogo do usuário vinculado a um slot de módulo/rotina.
 * Nunca inventa nem executa modelos "escondidos" fora do catálogo do usuário:
 *  1) Vínculo explícito salvo em `robopje_vinculos_modulos_v1` (`vinculado` / `desativado` / `quebrado`)
 *  2) Pré-vínculo transparente quando o botão padrão já existe no catálogo do usuário (`auto`)
 *  3) Herança do `fallbackSlot` para slots opcionais (ex.: variantes seg/ter/sex herdando o rito base) (`herdado`)
 *  4) Caso contrário: `nao_configurado` (usuário deve escolher o botão dele em `⚙️ Config`).
 */
export function resolverSlotModulo(
  slotId: SlotVinculoId,
  gruposInput?: readonly GrupoAcoes[],
  mapaInput?: MapaVinculosModulos,
): ResultadoResolucaoSlot {
  const slot = obterDefinicaoSlot(slotId);
  const grupos = gruposInput ?? carregarCatalogoUsuario();
  const mapa = mapaInput ?? carregarVinculosModulos();
  const salvo = mapa[slotId];

  if (salvo) {
    if (salvo.modo === 'desativado') {
      return { slot, status: 'desativado', acao: null };
    }
    const acao = resolverAcaoCatalogoFlexivel(grupos, {
      id: salvo.id,
      tipoAcao: salvo.tipoAcao,
      modelo: salvo.modelo,
      nome: salvo.nome,
    });
    if (acao) {
      return { slot, status: 'vinculado', acao, refSalva: salvo };
    }
    return { slot, status: 'quebrado', acao: null, refSalva: salvo };
  }

  // Auto-match transparente somente contra botões reais existentes no catálogo do usuário
  const acaoAuto = resolverAcaoCatalogoFlexivel(grupos, slot.refPadrao);
  if (acaoAuto) {
    return { slot, status: 'auto', acao: acaoAuto };
  }

  // Slots opcionais (ex.: seg/ter/sex) herdam o slot principal quando disponível
  if (slot.fallbackSlot) {
    const resBase = resolverSlotModulo(slot.fallbackSlot, grupos, mapa);
    if (resBase.acao) {
      return {
        slot,
        status: 'herdado',
        acao: resBase.acao,
        herdadoDe: slot.fallbackSlot,
      };
    }
    if (resBase.status === 'desativado') {
      return { slot, status: 'desativado', acao: null, herdadoDe: slot.fallbackSlot };
    }
  }

  return { slot, status: 'nao_configurado', acao: null };
}

/**
 * Lista os botões do catálogo do usuário ordenados com os do tipo esperado do slot primeiro.
 */
export function listarAcoesCandidatasParaSlot(
  slot: DefinicaoSlotVinculo,
  gruposInput?: readonly GrupoAcoes[],
): { recomendadas: AcaoBotaoItem[]; outras: AcaoBotaoItem[] } {
  const grupos = gruposInput ?? carregarCatalogoUsuario();
  const tipoEsperadoNorm = normalizarTipoAcaoSemantico(slot.tipoEsperado);
  const recomendadas: AcaoBotaoItem[] = [];
  const outras: AcaoBotaoItem[] = [];

  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo !== 'acao') continue;
      const tipoItem = normalizarTipoAcaoSemantico(
        typeof it.payload?.acaoTipo === 'string' ? it.payload.acaoTipo : it.categoria,
      );
      if (tipoItem === tipoEsperadoNorm) {
        recomendadas.push(it);
      } else {
        outras.push(it);
      }
    }
  }

  return { recomendadas, outras };
}

export function resumirSaudeVinculosModulo(
  moduloId: ModuloComVinculosId,
  gruposInput?: readonly GrupoAcoes[],
  mapaInput?: MapaVinculosModulos,
): {
  total: number;
  configurados: number;
  pendentes: DefinicaoSlotVinculo[];
  quebrados: DefinicaoSlotVinculo[];
} {
  const slots = listarSlotsDoModulo(moduloId);
  const grupos = gruposInput ?? carregarCatalogoUsuario();
  const mapa = mapaInput ?? carregarVinculosModulos();
  const pendentes: DefinicaoSlotVinculo[] = [];
  const quebrados: DefinicaoSlotVinculo[] = [];
  let configurados = 0;

  for (const s of slots) {
    const res = resolverSlotModulo(s.id, grupos, mapa);
    if (res.status === 'vinculado' || res.status === 'auto' || res.status === 'herdado' || res.status === 'desativado') {
      configurados += 1;
    } else if (res.status === 'quebrado') {
      quebrados.push(s);
    } else if (!s.opcional) {
      pendentes.push(s);
    }
  }

  return { total: slots.length, configurados, pendentes, quebrados };
}
