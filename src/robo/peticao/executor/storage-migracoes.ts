import { GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { resolverAcaoCatalogoFlexivel } from '@/pje-api/pipeline';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  REGRAS_PRONTAS_PETICAO,
  RegraPeticao,
  obterRegraPorId,
} from '../regras';
import type { GrupoPeticaoEditavel, RegraPeticaoUsuario } from './tipos';

const CHAVE_REGRAS_PETICAO_USUARIO = 'pjeactions_robo_peticao_regras_v1';

const IDS_REGRAS_PESQ_AUDITORIA = [
  'pet_analise_teimosinha_recente',
  'pet_analise_teimosinha',
  'pet_analise_conv_triplo',
  'pet_analise_censec_sem_ccs',
  'pet_analise_ccs',
  'pet_analise_crcjud',
  'pet_analise_sniper',
  'pet_analise_infojud',
];

const IDS_REGRAS_HAB_MIGRACAO = new Set([
  'pet_dir_hab_div_excl',
  'pet_dir_hab_div',
  'pet_dir_hab_excl',
  'pet_dir_hab_cejusc',
]);

function clonarRegraUsuario(rg: RegraPeticao, ativa = true): RegraPeticaoUsuario {
  return {
    id: rg.id,
    grupo: rg.grupo,
    nome: rg.nome,
    ...(rg.tooltip ? { tooltip: rg.tooltip } : {}),
    ativa,
    analise: JSON.parse(JSON.stringify(rg.analise)) as BlocoAnalise,
    acoes: rg.acoes.map((a) => ({ ...a })),
  };
}

function converterCatalogoPadraoParaUsuario(): RegraPeticaoUsuario[] {
  return REGRAS_PRONTAS_PETICAO.map((rg) => clonarRegraUsuario(rg, true));
}

function executarMigracaoUnica(
  chave: string,
  regras: RegraPeticaoUsuario[],
  fn: () => boolean,
): void {
  if (globalThis.localStorage?.getItem(chave)) return;
  if (fn()) salvarRegrasPeticaoUsuario(regras);
  globalThis.localStorage?.setItem(chave, '1');
}

function sincronizarExistentes(regras: RegraPeticaoUsuario[], ids: readonly string[]): boolean {
  let alterou = false;
  for (const id of ids) {
    const padrao = obterRegraPorId(id);
    if (!padrao) continue;
    const idx = regras.findIndex((x) => x.id === id);
    if (idx >= 0) {
      regras[idx] = clonarRegraUsuario(padrao, regras[idx]!.ativa);
      alterou = true;
    }
  }
  return alterou;
}

function inserirRegraPadrao(
  regras: RegraPeticaoUsuario[],
  id: string,
  opts: {
    antesDe?: readonly string[];
    depoisDe?: string;
    fallback?: 'push' | 'unshift';
    atualizarSeExistir?: boolean;
    acoesOverride?: AcaoRegraPeticao[];
  } = {},
): boolean {
  const padrao = obterRegraPorId(id);
  if (!padrao) return false;
  const idxExist = regras.findIndex((x) => x.id === id);
  if (idxExist >= 0) {
    if (!opts.atualizarSeExistir) return false;
    regras[idxExist] = clonarRegraUsuario(padrao, regras[idxExist]!.ativa);
    return true;
  }
  const nova = clonarRegraUsuario(padrao, true);
  if (opts.acoesOverride) nova.acoes = opts.acoesOverride;
  if (opts.antesDe) {
    for (const refId of opts.antesDe) {
      const idxRef = regras.findIndex((x) => x.id === refId);
      if (idxRef >= 0) {
        regras.splice(idxRef, 0, nova);
        return true;
      }
    }
  }
  if (opts.depoisDe) {
    const idxRef = regras.findIndex((x) => x.id === opts.depoisDe);
    if (idxRef >= 0) {
      regras.splice(idxRef + 1, 0, nova);
      return true;
    }
  }
  if (opts.fallback === 'unshift') regras.unshift(nova);
  else regras.push(nova);
  return true;
}

const MIGRACOES_SYNC_SIMPLES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['pjeactions_robo_peticao_mig_idpj_susp_v1', ['pet_dir_teimosinha_recente', 'pet_dir_teimosinha']],
  ['robopje_mig_renuncia_112_par2_v1', ['pet_dir_renuncia_112']],
  ['robopje_mig_juntada_jucesp_idpj_v1', ['pet_analise_juntada_jucesp_idpj']],
  ['robopje_mig_pedido_idpj_texto_pedidos_v1', ['pet_analise_pedido_idpj']],
  ['robopje_mig_cartoes_resposta_oficio_v1', ['pet_analise_cartoes']],
  ['robopje_mig_obrig_cumprida_ctps_v1', ['pet_dir_obrig_cumprida']],
  ['robopje_mig_calc_excluir_planilha_servidor_v1', ['pet_dir_calculos']],
  [
    'robopje_mig_calc_sem_homologacao_v1',
    [
      'pet_dir_calc_passivo',
      'pet_dir_calc_contestar',
      'pet_dir_calc_revel',
      'pet_dir_calculos',
      'pet_analise_calc_passivo',
      'pet_analise_calc_contestar',
      'pet_analise_calc_revel',
      'pet_analise_calc_geral',
    ],
  ],
  [
    'robopje_mig_convenios_execucao_v1',
    ['pet_analise_conv_triplo', 'pet_analise_censec_sem_ccs', 'pet_analise_ccs'],
  ],
  ['robopje_mig_comprovante_guia_quitada_v1', ['pet_analise_comprovante_exec']],
  ['robopje_mig_comprovante_dep_judicial_anexo_v1', ['pet_analise_comprovante_exec']],
  [
    'robopje_mig_acordo_sentenca_custas_v1',
    [
      'pet_dir_transacao_hte',
      'pet_analise_acordo_padrao_hte',
      'pet_analise_acordo_padrao',
      'pet_analise_transacao_extrajud',
      'pet_dir_custas_exti_acordo',
      'pet_analise_custas_exti_acordo',
    ],
  ],
  [
    'robopje_mig_acordo_pgto_ext_v1',
    ['pet_dir_comprovante_acordo_exti', 'pet_analise_comprovante_acordo_exti'],
  ],
  [
    'robopje_mig_assistente_sem_novo_despacho_v1',
    [
      'pet_dir_quesitos_assist',
      'pet_dir_assistente',
      'pet_analise_quesitos_assist',
      'pet_analise_assistente_texto',
    ],
  ],
];

function aplicarMigracoesRegras(regras: RegraPeticaoUsuario[]): void {
  executarMigracaoUnica('pjeactions_robo_peticao_mig_finalizar_pericia_v1', regras, () => {
    let alterou = false;
    for (const rg of regras) {
      if (
        rg.id === 'pet_pericia_laudo' &&
        !rg.acoes.some((a) => a.origem === 'modulo' && a.id === 'mod_finalizar_pericia')
      ) {
        rg.acoes.push({ origem: 'modulo', id: 'mod_finalizar_pericia', nome: 'Finalizar Perícia' });
        if (rg.nome === 'Perícias: Apresentação de laudo pericial -> Despacho Laudo') {
          rg.nome = 'Perícias: Apresentação de laudo pericial -> Despacho Laudo + Finalizar Perícia';
        }
        alterou = true;
      }
    }
    return alterou;
  });

  executarMigracaoUnica('pjeactions_robo_peticao_mig_hab_limpar_dom_v1', regras, () => {
    let alterou = false;
    for (const rg of regras) {
      if (
        IDS_REGRAS_HAB_MIGRACAO.has(rg.id) &&
        !rg.acoes.some((a) => a.origem === 'modulo' && a.id === 'mod_limpar_dom_habilitacao')
      ) {
        rg.acoes.push({
          origem: 'modulo',
          id: 'mod_limpar_dom_habilitacao',
          nome: 'Limpar DOM (se passivo c/ adv)',
        });
        alterou = true;
      }
    }
    if (!regras.some((rg) => rg.id === 'pet_dir_hab_dom')) {
      const regraFallback: RegraPeticaoUsuario = {
        id: 'pet_dir_hab_dom',
        grupo: 'diretos',
        nome: 'Diretos: Solicitação de Habilitação -> Limpar DOM (se passivo c/ adv)',
        ativa: true,
        analise: {
          combinador: 'E',
          condicoes: [
            { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
            { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
          ],
        },
        acoes: [
          {
            origem: 'modulo',
            id: 'mod_limpar_dom_habilitacao',
            nome: 'Limpar DOM (se passivo c/ adv)',
          },
        ],
      };
      const idxCejusc = regras.findIndex((rg) => rg.id === 'pet_dir_hab_cejusc');
      if (idxCejusc >= 0) regras.splice(idxCejusc + 1, 0, regraFallback);
      else regras.push(regraFallback);
      alterou = true;
    }
    return alterou;
  });

  executarMigracaoUnica('pjeactions_robo_peticao_mig_auditoria_pesquisas_v1', regras, () => {
    const a = sincronizarExistentes(regras, IDS_REGRAS_PESQ_AUDITORIA);
    const b = inserirRegraPadrao(regras, 'pet_analise_pesquisas_demais_exec', {
      depoisDe: 'pet_analise_infojud',
    });
    return a || b;
  });

  executarMigracaoUnica('pjeactions_robo_peticao_mig_aditamento_inicialsub_v1', regras, () => {
    let alterou = inserirRegraPadrao(regras, 'pet_dir_aditamento_sem_adv', {
      antesDe: ['pet_dir_aditamento'],
    });
    const rgAdit = regras.find((rg) => rg.id === 'pet_dir_aditamento');
    const padraoAdit = obterRegraPorId('pet_dir_aditamento');
    if (rgAdit && padraoAdit) {
      rgAdit.analise = JSON.parse(JSON.stringify(padraoAdit.analise)) as BlocoAnalise;
      rgAdit.nome = padraoAdit.nome;
      if (padraoAdit.tooltip) rgAdit.tooltip = padraoAdit.tooltip;
      alterou = true;
    }
    if (inserirRegraPadrao(regras, 'pet_analise_aditamento_sem_adv')) alterou = true;
    return alterou;
  });

  executarMigracaoUnica('pjeactions_robo_peticao_mig_espolio_skip_v1', regras, () =>
    inserirRegraPadrao(regras, 'pet_analise_espolio_dados_skip', {
      depoisDe: 'pet_analise_contrarrazoes',
      fallback: 'unshift',
      acoesOverride: [],
    }),
  );

  executarMigracaoUnica('pjeactions_robo_peticao_mig_contrarrazoes_remessa_v1', regras, () => {
    const a = inserirRegraPadrao(regras, 'pet_rec_contrarrazoes_remessa', {
      antesDe: ['pet_rec_contrarrazoes'],
      fallback: 'unshift',
    });
    const b = inserirRegraPadrao(regras, 'pet_analise_contrarrazoes_remessa', {
      antesDe: ['pet_analise_contrarrazoes'],
    });
    return a || b;
  });

  executarMigracaoUnica('pjeactions_robo_peticao_mig_agp_idpj_v1', regras, () =>
    inserirRegraPadrao(regras, 'pet_rec_agp_idpj', {
      antesDe: ['pet_rec_agp_sentenca'],
      fallback: 'unshift',
      atualizarSeExistir: true,
    }),
  );

  executarMigracaoUnica('pjeactions_robo_peticao_mig_calc_contexto_v1', regras, () => {
    let alterou = false;
    for (const id of [
      'pet_analise_calc_passivo',
      'pet_analise_calc_contestar',
      'pet_analise_calc_revel',
      'pet_analise_calc_geral',
    ]) {
      if (
        inserirRegraPadrao(regras, id, {
          antesDe: ['pet_analise_planilha_2d'],
          atualizarSeExistir: true,
        })
      ) {
        alterou = true;
      }
    }
    return alterou;
  });

  for (const [chave, ids] of MIGRACOES_SYNC_SIMPLES) {
    executarMigracaoUnica(chave, regras, () => sincronizarExistentes(regras, ids));
  }

  executarMigracaoUnica('robopje_mig_manifestacao_laudo_esclarecimentos_v1', regras, () =>
    inserirRegraPadrao(regras, 'pet_analise_manifestacao_laudo_esclarecimentos', {
      antesDe: ['pet_analise_teimosinha_recente', 'pet_analise_impug_laudo_sem_escl'],
      atualizarSeExistir: true,
    }),
  );

  executarMigracaoUnica('robopje_mig_provgarantia_garantia_provisoria_v1', regras, () => {
    // Remove a regra anterior (v2.5.121) que usava suspprov, se existir.
    for (let i = regras.length - 1; i >= 0; i--) {
      if (regras[i]?.id === 'pet_analise_suspprov_garantia_provisoria') regras.splice(i, 1);
    }
    return inserirRegraPadrao(regras, 'pet_analise_provgarantia_garantia_provisoria', {
      antesDe: ['pet_analise_comprovante_exec'],
      atualizarSeExistir: true,
    });
  });

  executarMigracaoUnica('robopje_mig_auditoria_indicacao_meios_v1', regras, () =>
    inserirRegraPadrao(regras, 'pet_analise_auditoria_pos_indicacao_meios'),
  );

  executarMigracaoUnica('robopje_mig_auditoria_04_18_dez_v1', regras, () => {
    let alterou = inserirRegraPadrao(regras, 'pet_analise_parcelamento_916', {
      antesDe: ['pet_analise_comprovante_exec'],
      atualizarSeExistir: true,
    });
    if (
      sincronizarExistentes(regras, [
        'pet_pericia_escl_liq',
        'pet_pericia_escl_encerra',
        'pet_pericia_escl',
        'pet_analise_justif_ausencia',
        'pet_analise_atraso_acordo_5d',
        'pet_analise_descump_acordo_inicia_exec',
        'pet_analise_descump_acordo_inicia_exec_liq',
        'pet_analise_descump_acordo',
        'pet_dir_transacao_hte',
        'pet_dir_comprovante',
      ])
    ) {
      alterou = true;
    }
    return alterou;
  });

  executarMigracaoUnica('robopje_mig_roteador_e_sem_match_v1', regras, () => {
    let alterou = inserirRegraPadrao(regras, 'pet_analise_leilao_negativo_meios', {
      antesDe: ['pet_analise_auditoria_pos_indicacao_meios'],
      atualizarSeExistir: true,
    });
    if (
      sincronizarExistentes(regras, [
        'pet_analise_calc_passivo',
        'pet_analise_calc_contestar',
        'pet_analise_calc_revel',
        'pet_analise_calc_geral',
        'pet_analise_acordo_padrao_hte',
        'pet_analise_acordo_padrao',
        'pet_dir_obrig_cumprida',
      ])
    ) {
      alterou = true;
    }
    return alterou;
  });
}

export function carregarRegrasPeticaoUsuario(): RegraPeticaoUsuario[] {
  try {
    const raw = globalThis.localStorage?.getItem(CHAVE_REGRAS_PETICAO_USUARIO);
    if (raw) {
      const arr = JSON.parse(raw) as unknown;
      if (Array.isArray(arr)) {
        const regras = arr
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((x) => {
            const analiseBruta =
              (x.analise as BlocoAnalise | undefined) ??
              (x.etapa2 as { analise?: BlocoAnalise } | undefined)?.analise ?? {
                combinador: 'E',
                condicoes: [],
              };
            const id = String(x.id ?? `pet_${Date.now().toString(36)}`);
            const tooltipSalvo = typeof x.tooltip === 'string' ? x.tooltip.trim() : '';
            const tooltip = tooltipSalvo || obterRegraPorId(id)?.tooltip;
            return {
              id,
              grupo: (String(x.grupo ?? 'analise') as GrupoPeticaoEditavel) || 'analise',
              nome: String(x.nome ?? x.id ?? 'Regra Petição'),
              ...(tooltip ? { tooltip } : {}),
              ativa: x.ativa !== false,
              analise: analiseBruta,
              acoes: Array.isArray(x.acoes) ? (x.acoes as AcaoRegraPeticao[]) : [],
            };
          });
        aplicarMigracoesRegras(regras);
        return regras;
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

export function verificarVinculosRegraPeticao(
  regra: Pick<RegraPeticao, 'acoes'>,
  grupos: readonly GrupoAcoes[] = carregarCatalogoUsuario(),
): { ok: boolean; ausentes: AcaoRegraPeticao[] } {
  const ausentes: AcaoRegraPeticao[] = [];
  for (const ac of regra.acoes ?? []) {
    if (ac.origem === 'modulo') continue;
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
