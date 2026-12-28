import { normalizarTexto } from '@/core/http/pje-client';
import { avaliarAnalise, type BlocoAnalise, type ContextoPeticao } from './regras-motor';

/**
 * Roteador Prioritário por Descrição (Camada 1.5 / Ponto 1).
 * Espelho 1:1 de `fluxos/peticao/roteador_descricao.py`.
 *
 * Quando a descrição da petição (ex.: uma "Manifestação" com descrição informativa) já indica
 * o núcleo semântico, o motor:
 * 1. Tenta PRIMEIRO as regras correspondentes àquele núcleo (validando contra o texto cru e o contexto);
 * 2. Se o texto cru confirmar o núcleo da descrição, afasta regras conflitantes de outros núcleos
 *    durante a avaliação complementar.
 */

export interface NucleoDescricaoSpec {
  id: string;
  padraoDesc: RegExp;
  exclusoesDesc?: readonly string[];
  termosConfirmacaoTexto: readonly string[];
  fasesPermitidas?: readonly string[];
  regraIdsPrioritarias: readonly string[];
  regraIdsAfastadas: readonly string[];
}

export interface DiagnosticoDescricao {
  nucleos: readonly NucleoDescricaoSpec[];
  regraIdsPrioritarias: readonly string[];
  regraIdsAfastadas: ReadonlySet<string>;
}

/**
 * Regras de precedência absoluta (skip/apagar/recursos formais/perícias formais) que sempre
 * rodam ANTES do roteador por descrição para nunca serem atropeladas.
 */
const REGRAS_PRECEDENCIA_ABSOLUTA = new Set<string>([
  'pet_rec_emb_decl',
  'pet_rec_contrarrazoes_remessa',
  'pet_rec_contrarrazoes',
  'pet_manif_escl_periciais',
  'pet_analise_contrarrazoes_remessa',
  'pet_analise_contrarrazoes',
  'pet_analise_espolio_dados_skip',
  'pet_analise_manif_escl_periciais',
  'pet_analise_contraminuta_ai',
]);

export const NUCLEOS_DESCRICAO: readonly NucleoDescricaoSpec[] = [
  {
    id: 'acordo_descumprimento',
    padraoDesc:
      /\b(?:descumprimento|inadimplemento|quebra\s+d[eo]\s+acordo|execucao\s+d[ae]\s+multa|multa\s+(?:d[eo]\s+)?acordo|atraso\s+(?:no\s+)?(?:pagamento\s+d[eo]\s+)?acordo|parcela\s+em\s+atraso)\b/,
    termosConfirmacaoTexto: ['acordo', 'parcela', 'multa', 'inadimplemento', 'descumprimento', 'quebra', 'atraso', 'vencida'],
    regraIdsPrioritarias: [
      'pet_analise_atraso_acordo_5d',
      'pet_analise_descump_acordo_inicia_exec',
      'pet_analise_descump_acordo_inicia_exec_liq',
      'pet_analise_descump_acordo',
    ],
    regraIdsAfastadas: [
      'pet_dir_comprovante_acordo_exti',
      'pet_analise_comprovante_acordo_exti',
      'pet_analise_acordo_padrao',
      'pet_analise_acordo_padrao_hte',
      'pet_dir_comprovante',
      'pet_analise_comprovante_exec',
    ],
  },
  {
    id: 'custas_acordo',
    padraoDesc: /\b(?:custas|guia\s+gru|recolhimento\s+d[ae]s?\s+custas|pagamento\s+d[ae]s?\s+custas)\b/,
    exclusoesDesc: ['isencao de custas', 'dispensa de custas', 'justica gratuita'],
    termosConfirmacaoTexto: ['custas', 'gru', 'recolhimento', 'guia', 'comprovante'],
    regraIdsPrioritarias: ['pet_dir_custas_exti_acordo', 'pet_analise_custas_exti_acordo'],
    regraIdsAfastadas: [
      'pet_dir_transacao_hte',
      'pet_analise_acordo_padrao_hte',
      'pet_analise_acordo_padrao',
      'pet_dir_comprovante',
      'pet_analise_comprovante_exec',
    ],
  },
  {
    id: 'acordo_quitacao',
    padraoDesc:
      /\b(?:quitacao\s+d[eo]\s+acordo|cumprimento\s+d[eo]\s+acordo|comprovante\s+(?:de\s+)?(?:pagamento\s+)?d[eo]\s+acordo|comprova\w*\s+pagamento.{0,40}extincao|pagamento.{0,30}requer\s+extincao)\b/,
    exclusoesDesc: ['descumprimento', 'inadimplemento', 'multa', 'atraso', 'deposito judicial', 'alvara'],
    termosConfirmacaoTexto: ['acordo', 'pagamento', 'transferencia', 'comprovante', 'quitacao', 'extincao', 'pix', 'ted'],
    fasesPermitidas: ['liquidacao', 'execucao'],
    regraIdsPrioritarias: ['pet_dir_comprovante_acordo_exti', 'pet_analise_comprovante_acordo_exti'],
    regraIdsAfastadas: ['pet_dir_comprovante', 'pet_analise_comprovante_exec', 'pet_analise_descump_acordo'],
  },
  {
    id: 'acordo_homologacao',
    padraoDesc:
      /\b(?:ratificacao\s+d[eo]\s+acordo|homologacao\s+d[eo]\s+acordo|minuta\s+de\s+acordo|transacao\s+extrajudicial|acordo\s+extrajudicial|acordo\s+parcial|855[\s\-]?b|\bhte\b|juntada\s+(?:de\s+)?video)\b/,
    exclusoesDesc: ['custas', 'descumprimento', 'inadimplemento', 'multa'],
    termosConfirmacaoTexto: ['acordo', 'transacao', 'homologacao', 'ratificacao', 'ratificando', 'clausula', 'parcela', '855-b', 'jurisdicao voluntaria'],
    regraIdsPrioritarias: [
      'pet_dir_transacao_hte',
      'pet_dir_acordo_parcial',
      'pet_dir_ratificacao_acordo_hte',
      'pet_dir_ratificacao_acordo',
      'pet_analise_acordo_padrao_hte',
      'pet_analise_acordo_padrao',
    ],
    regraIdsAfastadas: ['pet_analise_descump_acordo', 'pet_dir_comprovante', 'pet_analise_comprovante_exec'],
  },
  {
    id: 'parcelamento_execucao',
    padraoDesc:
      /\b(?:pedido\s+de\s+parcelamento|requerimento\s+de\s+parcelamento|parcelamento\s+(?:da\s+execucao|do\s+debito|art\.?\s*916)|art\.?\s*916\s+(?:do\s+)?cpc)\b/,
    exclusoesDesc: ['transacao', 'tributario', 'fgts', 'inss', 'acordo'],
    termosConfirmacaoTexto: ['parcelamento', '916', '30%', 'entrada', 'parcelas'],
    fasesPermitidas: ['execucao'],
    regraIdsPrioritarias: ['pet_analise_parcelamento_916'],
    regraIdsAfastadas: [
      'pet_dir_comprovante',
      'pet_analise_comprovante_exec',
      'pet_analise_dilacao_pgto',
      'pet_analise_dilacao_geral',
    ],
  },
  {
    id: 'deposito_liberacao',
    padraoDesc:
      /\b(?:deposito\s+judicial|guia\s+de\s+deposito|garantia\s+(?:integral|da\s+execucao|do\s+juizo)|comprovante\s+de\s+deposito|guia\s+quitada|pagamento\s+da\s+execucao)\b/,
    exclusoesDesc: ['custas', 'dados bancarios', 'alvara'],
    termosConfirmacaoTexto: ['deposito', 'guia', 'comprovante', 'pagamento', 'garantia', 'quitada', 'recolhimento'],
    fasesPermitidas: ['liquidacao', 'execucao'],
    regraIdsPrioritarias: [
      'pet_analise_provgarantia_garantia_provisoria',
      'pet_dir_comprovante',
      'pet_analise_comprovante_exec',
    ],
    regraIdsAfastadas: [
      'pet_dir_comprovante_acordo_exti',
      'pet_analise_comprovante_acordo_exti',
      'pet_analise_calc_geral',
    ],
  },
  {
    id: 'idpj_contestacao',
    padraoDesc:
      /\b(?:contestacao\s+(?:ao|do|de)\s+idpj|impugnacao\s+(?:ao|do|de)\s+idpj|defesa\s+(?:ao|no|em)\s+idpj|manifestacao\s+d[eo]\s+suscitad)\b/,
    termosConfirmacaoTexto: ['idpj', 'desconsideracao', 'suscitad', 'contestacao', 'impugnacao', 'defesa'],
    fasesPermitidas: ['execucao'],
    regraIdsPrioritarias: ['pet_dir_cont_idpj', 'pet_analise_cont_idpj'],
    regraIdsAfastadas: ['pet_analise_pedido_idpj', 'pet_analise_juntada_jucesp_idpj'],
  },
  {
    id: 'idpj_pedido',
    padraoDesc:
      /\b(?:idpj|desconsideracao\s+da\s+personalidade|ficha\s+(?:jucesp|cadastral|simplificada)|jucesp|retificacao\s+d[eo]\s+polo)\b/,
    exclusoesDesc: ['contestacao', 'impugnacao', 'defesa'],
    termosConfirmacaoTexto: ['idpj', 'desconsideracao', 'socio', 'jucesp', 'polo passivo', 'ficha', 'contrato social'],
    fasesPermitidas: ['execucao'],
    regraIdsPrioritarias: [
      'pet_dir_idpj_sem_jucesp',
      'pet_dir_idpj_com_anexo',
      'pet_analise_pedido_idpj',
      'pet_analise_juntada_jucesp_idpj',
    ],
    regraIdsAfastadas: ['pet_analise_cont_idpj'],
  },
  {
    id: 'auditoria_pesquisas',
    padraoDesc:
      /\b(?:prosseguimento\s+(?:d[ae]\s+)?execucao|indicacao\s+de\s+meios|pesquisa\w*\s+patrimonia\w*|sisbajud|teimosinha|renajud|infojud|sniper|ccs|censec|arisp|crcjud|penhora\s+de\s+veiculo|bloqueio\s+de\s+ativos)\b/,
    exclusoesDesc: ['suspens', 'cancel', 'desbloque', 'espolio', 'inventario'],
    termosConfirmacaoTexto: [
      'sisbajud', 'teimosinha', 'renajud', 'infojud', 'sniper', 'ccs', 'censec',
      'arisp', 'crcjud', 'cnib', 'serasajud', 'prevjud', 'simba', 'coaf', 'siscoaf',
      'caged', 'penhora', 'bloqueio', 'pesquisa', 'convenio', 'diligencia',
      'veiculo', 'placa', 'pix', 'meios',
    ],
    fasesPermitidas: ['execucao'],
    regraIdsPrioritarias: [
      'pet_analise_teimosinha_recente',
      'pet_analise_teimosinha',
      'pet_analise_conv_triplo',
      'pet_analise_censec_sem_ccs',
      'pet_analise_ccs',
      'pet_analise_sniper',
      'pet_analise_infojud',
      'pet_analise_crcjud',
      'pet_analise_pesquisas_demais_exec',
      'pet_analise_auditoria_pos_indicacao_meios',
    ],
    regraIdsAfastadas: ['pet_analise_juntada_jucesp_idpj', 'pet_analise_cartoes'],
  },
  {
    id: 'calculos_impugnacao',
    padraoDesc:
      /\b(?:impugnacao\s+(?:aos?|dos?)\s+calculos?|contestacao\s+(?:aos?|dos?)\s+calculos?|manifestacao\s+sobre\s+(?:os\s+)?calculos?|divergencia\s+d[eo]s?\s+calculos?)\b/,
    exclusoesDesc: ['idpj'],
    termosConfirmacaoTexto: ['calculos', 'planilha', 'impugna', 'art. 879', 'art 879', 'divergencia', 'liquidacao'],
    fasesPermitidas: ['liquidacao', 'execucao'],
    regraIdsPrioritarias: [
      'pet_dir_impugnacao_calc_todas_reus',
      'pet_dir_impugnacao_calc_falta_reu_apagar',
      'pet_dir_impugnacao_liq',
    ],
    regraIdsAfastadas: [
      'pet_analise_calc_passivo',
      'pet_analise_calc_contestar',
      'pet_analise_calc_revel',
      'pet_analise_calc_geral',
    ],
  },
  {
    id: 'calculos_apresentacao',
    padraoDesc:
      /\b(?:reapresentacao\s+(?:de\s+|dos?\s+)?calculos?|apresentacao\s+de\s+(?:planilha|calculos?)|juntada\s+de\s+(?:planilha|calculos?)|planilha\s+de\s+calculos?|calculos?\s+de\s+liquidacao|pje[\s\-]?calc)\b/,
    exclusoesDesc: ['impugnacao', 'contestacao', 'concordancia', 'planilha de atualizacao'],
    termosConfirmacaoTexto: ['calculo', 'planilha', 'liquidacao', 'pje-calc', 'pjecalc', 'apresenta', 'reapresenta', 'juntada'],
    fasesPermitidas: ['liquidacao', 'execucao'],
    regraIdsPrioritarias: [
      'pet_analise_calc_passivo',
      'pet_analise_calc_contestar',
      'pet_analise_calc_revel',
      'pet_analise_calc_geral',
    ],
    regraIdsAfastadas: ['pet_dir_comprovante', 'pet_analise_comprovante_exec'],
  },
  {
    id: 'dilacao_prazo',
    padraoDesc:
      /\b(?:dilacao\s+de\s+prazo|dilacao\s+do\s+prazo|prorrogacao\s+d[eo]s?\s+prazos?|prazo\s+suplementar|prazo\s+adicional)\b/,
    termosConfirmacaoTexto: ['dilacao', 'prorrogacao', 'prazo', 'dias', 'suplementar', 'adicional'],
    regraIdsPrioritarias: [
      'pet_dir_dilacao_curta',
      'pet_analise_dilacao_pgto',
      'pet_analise_dilacao_curta',
      'pet_analise_dilacao_geral',
    ],
    regraIdsAfastadas: ['pet_dir_obrig_cumprida'],
  },
  {
    id: 'obrigacao_fazer',
    padraoDesc:
      /\b(?:obrigacao\s+de\s+fazer|baixa\s+(?:na|em)\s+ctps|anotacao\s+(?:na|em|da)\s+ctps|retificacao\s+(?:na|em|da)\s+ctps|ctps\s+digital|entrega\s+d[ae]s?\s+guias?)\b/,
    exclusoesDesc: ['dilacao', 'prorrogacao', 'prazo suplementar', 'prazo adicional'],
    termosConfirmacaoTexto: ['ctps', 'obrigacao de fazer', 'guias', 'baixa', 'anotacao', 'retificacao', 'cumprimento'],
    fasesPermitidas: ['liquidacao', 'execucao'],
    regraIdsPrioritarias: ['pet_dir_obrig_cumprida'],
    regraIdsAfastadas: ['pet_analise_dilacao_geral'],
  },
  {
    id: 'laudo_manifestacao',
    padraoDesc:
      /\b(?:manifestacao\s+(?:sobre|acerca|ao|quanto\s+ao)\s+(?:o\s+)?laudo|impugnacao\s+ao\s+laudo|ciencia\s+d[eo]\s+laudo|concordancia\s+(?:com\s+o\s+)?laudo)\b/,
    exclusoesDesc: ['esclarecimentos', 'apresentacao de laudo'],
    termosConfirmacaoTexto: ['laudo', 'pericial', 'perito', 'impugnacao', 'manifestacao', 'concordancia', 'esclarecimentos'],
    fasesPermitidas: ['conhecimento'],
    regraIdsPrioritarias: ['pet_analise_manifestacao_laudo_esclarecimentos', 'pet_analise_impug_laudo_sem_escl'],
    regraIdsAfastadas: [],
  },
  {
    id: 'aditamento_inicial',
    padraoDesc: /\b(?:aditamento\s+(?:a|da)\s+(?:peticao\s+)?inicial|emenda\s+(?:a|da)\s+(?:peticao\s+)?inicial)\b/,
    termosConfirmacaoTexto: ['aditamento', 'emenda', 'inicial', 'peticao inicial'],
    fasesPermitidas: ['conhecimento'],
    regraIdsPrioritarias: ['pet_dir_aditamento_sem_adv', 'pet_dir_aditamento', 'pet_analise_aditamento_sem_adv'],
    regraIdsAfastadas: [],
  },
  {
    id: 'adiamento_audiencia',
    padraoDesc:
      /\b(?:adiamento\s+(?:de|da)\s+audiencia|redesignacao(?:\s+(?:de|da)\s+audiencia)?|pedido\s+de\s+redesignacao|adiar\s+(?:a\s+)?audiencia)\b/,
    exclusoesDesc: ['atestado medico', 'justificativa de ausencia'],
    termosConfirmacaoTexto: ['audiencia', 'adiamento', 'redesignacao', 'adiar', 'redesignar', 'pauta'],
    fasesPermitidas: ['conhecimento'],
    regraIdsPrioritarias: ['pet_analise_adiamento_aud'],
    regraIdsAfastadas: ['pet_analise_justif_ausencia'],
  },
  {
    id: 'justificativa_ausencia',
    padraoDesc:
      /\b(?:justificativa\s+de\s+ausencia|justificativa\s+de\s+audiencia|juntada\s+de\s+atestado|atestado\s+medico|reconsideracao\s+d[eo]\s+arquivamento|isencao\s+de\s+custas|dispensa\s+(?:de|do\s+pagamento\s+das?)\s+custas)\b/,
    termosConfirmacaoTexto: [
      'ausencia',
      'audiencia',
      'atestado',
      'arquivamento',
      'justificativa',
      'reconsideracao',
      'custas',
      'art. 844',
      'art 844',
    ],
    fasesPermitidas: ['conhecimento', 'arquiv'],
    regraIdsPrioritarias: ['pet_analise_justif_ausencia'],
    regraIdsAfastadas: [],
  },
  {
    id: 'penhora_rosto_ou_oficio',
    padraoDesc:
      /\b(?:penhora\s+no\s+rosto|rosto\s+dos\s+autos|protocolo\s+de\s+oficio|comprovante\s+de\s+(?:envio|protocolo)\s+d[eo]\s+oficio)\b/,
    termosConfirmacaoTexto: ['rosto dos autos', 'penhora no rosto', 'oficio', 'protocolo', 'aguardar'],
    fasesPermitidas: ['execucao'],
    regraIdsPrioritarias: [
      'pet_analise_rosto_sobrest_protocolo',
      'pet_analise_rosto_sobrest_ja_deferida',
      'pet_analise_rosto_oficio',
      'pet_analise_penhora_rosto',
      'pet_analise_oficio_protocolo_aguardar',
    ],
    regraIdsAfastadas: [],
  },
];

function normDesc(v: unknown): string {
  return normalizarTexto(String(v ?? '')).replace(/\s+/g, ' ').trim();
}

export function diagnosticarNucleosDescricao(ctx: ContextoPeticao): DiagnosticoDescricao {
  const descNorm = normDesc(ctx.descricao ?? ctx.titulo ?? '');
  const faseNorm = normDesc(ctx.fase ?? '');
  const txtNorm = normDesc(ctx.texto ?? ctx.textoConteudo ?? '');

  if (!descNorm) {
    return { nucleos: [], regraIdsPrioritarias: [], regraIdsAfastadas: new Set() };
  }

  const nucleos: NucleoDescricaoSpec[] = [];
  const prioritarias: string[] = [];
  const afastadas = new Set<string>();
  const vistosPrio = new Set<string>();

  for (const spec of NUCLEOS_DESCRICAO) {
    if (spec.fasesPermitidas?.length && faseNorm) {
      if (!spec.fasesPermitidas.some((f) => faseNorm.includes(f))) continue;
    }
    if (spec.exclusoesDesc?.length && spec.exclusoesDesc.some((ex) => descNorm.includes(ex))) {
      continue;
    }
    if (!spec.padraoDesc.test(descNorm)) continue;
    // Se há texto cru disponível, exige confirmação no texto para evitar descrição enganosa
    if (txtNorm && spec.termosConfirmacaoTexto.length) {
      if (!spec.termosConfirmacaoTexto.some((t) => txtNorm.includes(t))) continue;
    }
    nucleos.push(spec);
    for (const rid of spec.regraIdsPrioritarias) {
      if (!vistosPrio.has(rid)) {
        vistosPrio.add(rid);
        prioritarias.push(rid);
      }
    }
    for (const rid of spec.regraIdsAfastadas) {
      afastadas.add(rid);
    }
  }

  return {
    nucleos,
    regraIdsPrioritarias: prioritarias,
    regraIdsAfastadas: afastadas,
  };
}

/**
 * Seleciona a regra vencedora aplicando o Roteador Prioritário por Descrição:
 * 1. Avalia primeiro regras de precedência absoluta (skip/embargos/contrarrazões/espólio) e grupo `apagar`;
 * 2. Se a descrição apontar núcleo confirmado pelo texto cru, testa PRIMEIRO as regras prioritárias desse núcleo;
 * 3. Caso nenhuma prioritária case, percorre o catálogo normalmente ignorando `regraIdsAfastadas`.
 */
export function selecionarRegraComRoteadorDescricao<
  T extends { id: string; grupo: string; analise: BlocoAnalise },
>(
  ctx: ContextoPeticao,
  regrasAtivas: readonly T[],
): { regra: T | null; viaDescricao: boolean; nucleosDescricao: readonly string[] } {
  // 1) Precedência absoluta (skip/embargos/contrarrazões/espólio/contraminuta) e perícias/recursos formais
  for (const reg of regrasAtivas) {
    if (REGRAS_PRECEDENCIA_ABSOLUTA.has(reg.id) || reg.grupo === 'apagar') {
      if (avaliarAnalise(ctx, reg.analise)) {
        return { regra: reg, viaDescricao: false, nucleosDescricao: [] };
      }
    }
  }

  const diag = diagnosticarNucleosDescricao(ctx);
  if (diag.nucleos.length > 0) {
    const mapaPorId = new Map<string, T>();
    for (const r of regrasAtivas) mapaPorId.set(r.id, r);

    // 2) Tenta primeiro as regras prioritárias apontadas pela descrição (confirmadas pelo texto/contexto)
    for (const rid of diag.regraIdsPrioritarias) {
      const reg = mapaPorId.get(rid);
      if (!reg) continue;
      if (avaliarAnalise(ctx, reg.analise)) {
        return {
          regra: reg,
          viaDescricao: true,
          nucleosDescricao: diag.nucleos.map((n) => n.id),
        };
      }
    }
  }

  // 3) Cascata normal, afastando regras explicitamente incompatíveis com o núcleo confirmado pela descrição
  for (const reg of regrasAtivas) {
    if (REGRAS_PRECEDENCIA_ABSOLUTA.has(reg.id) || reg.grupo === 'apagar') continue;
    if (diag.regraIdsAfastadas.has(reg.id)) continue;
    if (avaliarAnalise(ctx, reg.analise)) {
      return {
        regra: reg,
        viaDescricao: false,
        nucleosDescricao: diag.nucleos.map((n) => n.id),
      };
    }
  }

  return { regra: null, viaDescricao: false, nucleosDescricao: diag.nucleos.map((n) => n.id) };
}
