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
const CHAVE_MIG_FINALIZAR_PERICIA_V1 = 'pjeactions_robo_peticao_mig_finalizar_pericia_v1';
const CHAVE_MIG_HAB_LIMPAR_DOM_V1 = 'pjeactions_robo_peticao_mig_hab_limpar_dom_v1';
const CHAVE_MIG_AUDITORIA_PESQUISAS_V1 = 'pjeactions_robo_peticao_mig_auditoria_pesquisas_v1';
const CHAVE_MIG_ADITAMENTO_INICIALSUB_V1 = 'pjeactions_robo_peticao_mig_aditamento_inicialsub_v1';
const CHAVE_MIG_IDPJ_SUSP_V1 = 'pjeactions_robo_peticao_mig_idpj_susp_v1';
const CHAVE_MIG_ESPOLIO_SKIP_V1 = 'pjeactions_robo_peticao_mig_espolio_skip_v1';
const CHAVE_MIG_CONTRARRAZOES_REMESSA_V1 = 'pjeactions_robo_peticao_mig_contrarrazoes_remessa_v1';
const CHAVE_MIG_AGP_IDPJ_V1 = 'pjeactions_robo_peticao_mig_agp_idpj_v1';
const CHAVE_MIG_CALC_CONTEXTO_V1 = 'pjeactions_robo_peticao_mig_calc_contexto_v1';
const CHAVE_MIG_RENUNCIA_112_PAR2_V1 = 'robopje_mig_renuncia_112_par2_v1';
const CHAVE_MIG_JUNTADA_JUCESP_IDPJ_V1 = 'robopje_mig_juntada_jucesp_idpj_v1';
const CHAVE_MIG_MANIFESTACAO_LAUDO_ESCL_V1 = 'robopje_mig_manifestacao_laudo_esclarecimentos_v1';
const CHAVE_MIG_PROVGARANTIA_V1 = 'robopje_mig_provgarantia_garantia_provisoria_v1';
const CHAVE_MIG_ACORDO_PGTO_EXT_V1 = 'robopje_mig_acordo_pgto_ext_v1';
const CHAVE_MIG_ASSISTENTE_SEM_NOVO_DESPACHO_V1 = 'robopje_mig_assistente_sem_novo_despacho_v1';
const CHAVE_MIG_PEDIDO_IDPJ_TEXTO_PEDIDOS_V1 = 'robopje_mig_pedido_idpj_texto_pedidos_v1';
const CHAVE_MIG_CARTOES_RESPOSTA_OFICIO_V1 = 'robopje_mig_cartoes_resposta_oficio_v1';
const CHAVE_MIG_OBRIG_CUMPRIDA_CTPS_V1 = 'robopje_mig_obrig_cumprida_ctps_v1';
const CHAVE_MIG_CALC_EXCLUIR_PLANILHA_SERVIDOR_V1 =
  'robopje_mig_calc_excluir_planilha_servidor_v1';
const CHAVE_MIG_CALC_SEM_HOMOLOGACAO_V1 = 'robopje_mig_calc_sem_homologacao_v1';
const CHAVE_MIG_CONVENIOS_EXECUCAO_V1 = 'robopje_mig_convenios_execucao_v1';
const CHAVE_MIG_COMPROVANTE_GUIA_QUITADA_V1 = 'robopje_mig_comprovante_guia_quitada_v1';
const CHAVE_MIG_COMPROVANTE_DEP_JUDICIAL_ANEXO_V1 = 'robopje_mig_comprovante_dep_judicial_anexo_v1';
const CHAVE_MIG_ACORDO_SENTENCA_CUSTAS_V1 = 'robopje_mig_acordo_sentenca_custas_v1';
const CHAVE_MIG_AUDITORIA_INDICACAO_MEIOS_V1 = 'robopje_mig_auditoria_indicacao_meios_v1';


const IDS_REGRAS_PESQ_AUDITORIA = new Set([
  'pet_analise_teimosinha_recente',
  'pet_analise_teimosinha',
  'pet_analise_conv_triplo',
  'pet_analise_censec_sem_ccs',
  'pet_analise_ccs',
  'pet_analise_crcjud',
  'pet_analise_sniper',
  'pet_analise_infojud',
]);


const IDS_REGRAS_HAB_MIGRACAO = new Set([
  'pet_dir_hab_div_excl',
  'pet_dir_hab_div',
  'pet_dir_hab_excl',
  'pet_dir_hab_cejusc',
]);


function converterCatalogoPadraoParaUsuario(): RegraPeticaoUsuario[] {
  return REGRAS_PRONTAS_PETICAO.map((rg) => ({
    id: rg.id,
    grupo: rg.grupo,
    nome: rg.nome,
    ...(rg.tooltip ? { tooltip: rg.tooltip } : {}),
    ativa: true,
    analise: JSON.parse(JSON.stringify(rg.analise)) as BlocoAnalise,
    acoes: rg.acoes.map((a) => ({ ...a })),
  }));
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
              ((x.etapa2 as { analise?: BlocoAnalise } | undefined)?.analise) ??
              { combinador: 'E', condicoes: [] };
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
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_FINALIZAR_PERICIA_V1)) {
          let alterou = false;
          for (const rg of regras) {
            if (
              rg.id === 'pet_pericia_laudo' &&
              !rg.acoes.some((a) => a.origem === 'modulo' && a.id === 'mod_finalizar_pericia')
            ) {
              rg.acoes.push({
                origem: 'modulo',
                id: 'mod_finalizar_pericia',
                nome: 'Finalizar Perícia',
              });
              if (rg.nome === 'Perícias: Apresentação de laudo pericial -> Despacho Laudo') {
                rg.nome = 'Perícias: Apresentação de laudo pericial -> Despacho Laudo + Finalizar Perícia';
              }
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_FINALIZAR_PERICIA_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_HAB_LIMPAR_DOM_V1)) {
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
            if (idxCejusc >= 0) {
              regras.splice(idxCejusc + 1, 0, regraFallback);
            } else {
              regras.push(regraFallback);
            }
            alterou = true;
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_HAB_LIMPAR_DOM_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_AUDITORIA_PESQUISAS_V1)) {
          let alterou = false;
          for (const rg of regras) {
            if (IDS_REGRAS_PESQ_AUDITORIA.has(rg.id)) {
              const padraoRegra = obterRegraPorId(rg.id);
              if (padraoRegra) {
                rg.acoes = padraoRegra.acoes.map((a) => ({ ...a }));
                rg.analise = JSON.parse(JSON.stringify(padraoRegra.analise)) as BlocoAnalise;
                rg.nome = padraoRegra.nome;
                if (padraoRegra.tooltip) rg.tooltip = padraoRegra.tooltip;
                alterou = true;
              }
            }
          }
          if (!regras.some((rg) => rg.id === 'pet_analise_pesquisas_demais_exec')) {
            const regraDemais = obterRegraPorId('pet_analise_pesquisas_demais_exec');
            if (regraDemais) {
              const nova: RegraPeticaoUsuario = {
                id: regraDemais.id,
                grupo: regraDemais.grupo,
                nome: regraDemais.nome,
                tooltip: regraDemais.tooltip,
                ativa: true,
                analise: JSON.parse(JSON.stringify(regraDemais.analise)) as BlocoAnalise,
                acoes: regraDemais.acoes.map((a) => ({ ...a })),
              };
              const idxInfo = regras.findIndex((rg) => rg.id === 'pet_analise_infojud');
              if (idxInfo >= 0) regras.splice(idxInfo + 1, 0, nova);
              else regras.push(nova);
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_AUDITORIA_PESQUISAS_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_ADITAMENTO_INICIALSUB_V1)) {
          let alterou = false;
          if (!regras.some((rg) => rg.id === 'pet_dir_aditamento_sem_adv')) {
            const regraNova = obterRegraPorId('pet_dir_aditamento_sem_adv');
            if (regraNova) {
              const nova: RegraPeticaoUsuario = {
                id: regraNova.id,
                grupo: regraNova.grupo,
                nome: regraNova.nome,
                tooltip: regraNova.tooltip,
                ativa: true,
                analise: JSON.parse(JSON.stringify(regraNova.analise)) as BlocoAnalise,
                acoes: regraNova.acoes.map((a) => ({ ...a })),
              };
              const idxAdit = regras.findIndex((rg) => rg.id === 'pet_dir_aditamento');
              if (idxAdit >= 0) regras.splice(idxAdit, 0, nova);
              else regras.push(nova);
              alterou = true;
            }
          }
          const rgAdit = regras.find((rg) => rg.id === 'pet_dir_aditamento');
          const padraoAdit = obterRegraPorId('pet_dir_aditamento');
          if (rgAdit && padraoAdit) {
            rgAdit.analise = JSON.parse(JSON.stringify(padraoAdit.analise)) as BlocoAnalise;
            rgAdit.nome = padraoAdit.nome;
            if (padraoAdit.tooltip) rgAdit.tooltip = padraoAdit.tooltip;
            alterou = true;
          }
          if (!regras.some((rg) => rg.id === 'pet_analise_aditamento_sem_adv')) {
            const regraAnalise = obterRegraPorId('pet_analise_aditamento_sem_adv');
            if (regraAnalise) {
              regras.push({
                id: regraAnalise.id,
                grupo: regraAnalise.grupo,
                nome: regraAnalise.nome,
                tooltip: regraAnalise.tooltip,
                ativa: true,
                analise: JSON.parse(JSON.stringify(regraAnalise.analise)) as BlocoAnalise,
                acoes: regraAnalise.acoes.map((a) => ({ ...a })),
              });
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_ADITAMENTO_INICIALSUB_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_IDPJ_SUSP_V1)) {
          let alterou = false;
          for (const idAlvo of ['pet_dir_teimosinha_recente', 'pet_dir_teimosinha']) {
            const rg = regras.find((x) => x.id === idAlvo);
            const padrao = obterRegraPorId(idAlvo);
            if (rg && padrao) {
              rg.acoes = padrao.acoes.map((a) => ({ ...a }));
              rg.analise = JSON.parse(JSON.stringify(padrao.analise)) as BlocoAnalise;
              rg.nome = padrao.nome;
              if (padrao.tooltip) rg.tooltip = padrao.tooltip;
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_IDPJ_SUSP_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_ESPOLIO_SKIP_V1)) {
          if (!regras.some((x) => x.id === 'pet_analise_espolio_dados_skip')) {
            const padraoEsp = obterRegraPorId('pet_analise_espolio_dados_skip');
            if (padraoEsp) {
              const nova: RegraPeticaoUsuario = {
                id: padraoEsp.id,
                grupo: padraoEsp.grupo,
                nome: padraoEsp.nome,
                tooltip: padraoEsp.tooltip,
                ativa: true,
                analise: JSON.parse(JSON.stringify(padraoEsp.analise)) as BlocoAnalise,
                acoes: [],
              };
              const idxCr = regras.findIndex((x) => x.id === 'pet_analise_contrarrazoes');
              if (idxCr >= 0) regras.splice(idxCr + 1, 0, nova);
              else regras.unshift(nova);
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_ESPOLIO_SKIP_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CONTRARRAZOES_REMESSA_V1)) {
          let alterou = false;
          if (!regras.some((x) => x.id === 'pet_rec_contrarrazoes_remessa')) {
            const padraoRec = obterRegraPorId('pet_rec_contrarrazoes_remessa');
            if (padraoRec) {
              const idxCr = regras.findIndex((x) => x.id === 'pet_rec_contrarrazoes');
              const novaRec: RegraPeticaoUsuario = {
                ...padraoRec,
                ativa: true,
              };
              if (idxCr >= 0) regras.splice(idxCr, 0, novaRec);
              else regras.unshift(novaRec);
              alterou = true;
            }
          }
          if (!regras.some((x) => x.id === 'pet_analise_contrarrazoes_remessa')) {
            const padraoAn = obterRegraPorId('pet_analise_contrarrazoes_remessa');
            if (padraoAn) {
              const idxAn = regras.findIndex((x) => x.id === 'pet_analise_contrarrazoes');
              const novaAn: RegraPeticaoUsuario = {
                ...padraoAn,
                ativa: true,
              };
              if (idxAn >= 0) regras.splice(idxAn, 0, novaAn);
              else regras.push(novaAn);
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_CONTRARRAZOES_REMESSA_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_AGP_IDPJ_V1)) {
          const padraoAgpIdpj = obterRegraPorId('pet_rec_agp_idpj');
          if (padraoAgpIdpj) {
            const idxAgp = regras.findIndex((x) => x.id === 'pet_rec_agp_idpj');
            if (idxAgp >= 0) {
              regras[idxAgp] = {
                ...padraoAgpIdpj,
                ativa: regras[idxAgp]!.ativa,
              };
            } else {
              const idxSent = regras.findIndex((x) => x.id === 'pet_rec_agp_sentenca');
              const novaAgp: RegraPeticaoUsuario = { ...padraoAgpIdpj, ativa: true };
              if (idxSent >= 0) regras.splice(idxSent, 0, novaAgp);
              else regras.unshift(novaAgp);
            }
            salvarRegrasPeticaoUsuario(regras);
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_AGP_IDPJ_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CALC_CONTEXTO_V1)) {
          const idsCalcCtx = [
            'pet_analise_calc_passivo',
            'pet_analise_calc_contestar',
            'pet_analise_calc_revel',
            'pet_analise_calc_geral',
          ];
          let alterou = false;
          for (const idRegra of idsCalcCtx) {
            const padraoCalc = obterRegraPorId(idRegra);
            if (!padraoCalc) continue;
            const idxEx = regras.findIndex((x) => x.id === idRegra);
            if (idxEx >= 0) {
              regras[idxEx] = { ...padraoCalc, ativa: regras[idxEx]!.ativa };
              alterou = true;
            } else {
              const idxPlan = regras.findIndex((x) => x.id === 'pet_analise_planilha_2d');
              const novaCalc: RegraPeticaoUsuario = { ...padraoCalc, ativa: true };
              if (idxPlan >= 0) regras.splice(idxPlan, 0, novaCalc);
              else regras.push(novaCalc);
              alterou = true;
            }
          }
          if (alterou) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_CALC_CONTEXTO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_RENUNCIA_112_PAR2_V1)) {
          const padraoRenuncia112 = obterRegraPorId('pet_dir_renuncia_112');
          if (padraoRenuncia112) {
            const idxRenuncia112 = regras.findIndex((x) => x.id === 'pet_dir_renuncia_112');
            if (idxRenuncia112 >= 0) {
              regras[idxRenuncia112] = {
                ...padraoRenuncia112,
                ativa: regras[idxRenuncia112]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_RENUNCIA_112_PAR2_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_JUNTADA_JUCESP_IDPJ_V1)) {
          const padraoJucespIdpj = obterRegraPorId('pet_analise_juntada_jucesp_idpj');
          if (padraoJucespIdpj) {
            const idxJucespIdpj = regras.findIndex((x) => x.id === 'pet_analise_juntada_jucesp_idpj');
            if (idxJucespIdpj >= 0) {
              regras[idxJucespIdpj] = {
                ...padraoJucespIdpj,
                ativa: regras[idxJucespIdpj]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_JUNTADA_JUCESP_IDPJ_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_PEDIDO_IDPJ_TEXTO_PEDIDOS_V1)) {
          const padraoPedidoIdpj = obterRegraPorId('pet_analise_pedido_idpj');
          if (padraoPedidoIdpj) {
            const idxPedidoIdpj = regras.findIndex((x) => x.id === 'pet_analise_pedido_idpj');
            if (idxPedidoIdpj >= 0) {
              regras[idxPedidoIdpj] = {
                ...padraoPedidoIdpj,
                ativa: regras[idxPedidoIdpj]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_PEDIDO_IDPJ_TEXTO_PEDIDOS_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CARTOES_RESPOSTA_OFICIO_V1)) {
          const padraoCartoes = obterRegraPorId('pet_analise_cartoes');
          if (padraoCartoes) {
            const idxCartoes = regras.findIndex((x) => x.id === 'pet_analise_cartoes');
            if (idxCartoes >= 0) {
              regras[idxCartoes] = {
                ...padraoCartoes,
                ativa: regras[idxCartoes]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_CARTOES_RESPOSTA_OFICIO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_OBRIG_CUMPRIDA_CTPS_V1)) {
          const padraoObrig = obterRegraPorId('pet_dir_obrig_cumprida');
          if (padraoObrig) {
            const idxObrig = regras.findIndex((x) => x.id === 'pet_dir_obrig_cumprida');
            if (idxObrig >= 0) {
              regras[idxObrig] = {
                ...padraoObrig,
                ativa: regras[idxObrig]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_OBRIG_CUMPRIDA_CTPS_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CALC_EXCLUIR_PLANILHA_SERVIDOR_V1)) {
          const padraoCalc = obterRegraPorId('pet_dir_calculos');
          if (padraoCalc) {
            const idxCalc = regras.findIndex((x) => x.id === 'pet_dir_calculos');
            if (idxCalc >= 0) {
              regras[idxCalc] = {
                ...padraoCalc,
                ativa: regras[idxCalc]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_CALC_EXCLUIR_PLANILHA_SERVIDOR_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CALC_SEM_HOMOLOGACAO_V1)) {
          const idsCalc = [
            'pet_dir_calc_passivo',
            'pet_dir_calc_contestar',
            'pet_dir_calc_revel',
            'pet_dir_calculos',
            'pet_analise_calc_passivo',
            'pet_analise_calc_contestar',
            'pet_analise_calc_revel',
            'pet_analise_calc_geral',
          ];
          let alterouCalc = false;
          for (const idCalc of idsCalc) {
            const padraoCalcH = obterRegraPorId(idCalc);
            if (!padraoCalcH) continue;
            const idxCalcH = regras.findIndex((x) => x.id === idCalc);
            if (idxCalcH >= 0) {
              regras[idxCalcH] = {
                ...padraoCalcH,
                ativa: regras[idxCalcH]!.ativa,
              };
              alterouCalc = true;
            }
          }
          if (alterouCalc) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_CALC_SEM_HOMOLOGACAO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_CONVENIOS_EXECUCAO_V1)) {
          const idsConvenios = [
            'pet_analise_conv_triplo',
            'pet_analise_censec_sem_ccs',
            'pet_analise_ccs',
          ];
          let alterouConvenios = false;
          for (const idConvenio of idsConvenios) {
            const padraoConvenio = obterRegraPorId(idConvenio);
            if (!padraoConvenio) continue;
            const idxConvenio = regras.findIndex((x) => x.id === idConvenio);
            if (idxConvenio >= 0) {
              regras[idxConvenio] = {
                ...padraoConvenio,
                ativa: regras[idxConvenio]!.ativa,
              };
              alterouConvenios = true;
            }
          }
          if (alterouConvenios) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_CONVENIOS_EXECUCAO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_COMPROVANTE_GUIA_QUITADA_V1)) {
          const padraoComprovante = obterRegraPorId('pet_analise_comprovante_exec');
          if (padraoComprovante) {
            const idxComprovante = regras.findIndex((x) => x.id === 'pet_analise_comprovante_exec');
            if (idxComprovante >= 0) {
              regras[idxComprovante] = {
                ...padraoComprovante,
                ativa: regras[idxComprovante]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_COMPROVANTE_GUIA_QUITADA_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_COMPROVANTE_DEP_JUDICIAL_ANEXO_V1)) {
          const padraoComprovante = obterRegraPorId('pet_analise_comprovante_exec');
          if (padraoComprovante) {
            const idxComprovante = regras.findIndex((x) => x.id === 'pet_analise_comprovante_exec');
            if (idxComprovante >= 0) {
              regras[idxComprovante] = {
                ...padraoComprovante,
                ativa: regras[idxComprovante]!.ativa,
              };
              salvarRegrasPeticaoUsuario(regras);
            }
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_COMPROVANTE_DEP_JUDICIAL_ANEXO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_ACORDO_SENTENCA_CUSTAS_V1)) {
          const idsAcordoCustas = [
            'pet_dir_transacao_hte',
            'pet_analise_acordo_padrao_hte',
            'pet_analise_acordo_padrao',
            'pet_analise_transacao_extrajud',
            'pet_dir_custas_exti_acordo',
            'pet_analise_custas_exti_acordo',
          ];
          let alterouAcordoCustas = false;
          for (const idAcordoCustas of idsAcordoCustas) {
            const padraoAcordoCustas = obterRegraPorId(idAcordoCustas);
            if (!padraoAcordoCustas) continue;
            const idxAcordoCustas = regras.findIndex((x) => x.id === idAcordoCustas);
            if (idxAcordoCustas >= 0) {
              regras[idxAcordoCustas] = {
                ...padraoAcordoCustas,
                ativa: regras[idxAcordoCustas]!.ativa,
              };
              alterouAcordoCustas = true;
            }
          }
          if (alterouAcordoCustas) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_ACORDO_SENTENCA_CUSTAS_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_MANIFESTACAO_LAUDO_ESCL_V1)) {
          const padraoManifLaudo = obterRegraPorId('pet_analise_manifestacao_laudo_esclarecimentos');
          if (padraoManifLaudo) {
            const idxManifLaudo = regras.findIndex(
              (x) => x.id === 'pet_analise_manifestacao_laudo_esclarecimentos',
            );
            if (idxManifLaudo >= 0) {
              regras[idxManifLaudo] = {
                ...padraoManifLaudo,
                ativa: regras[idxManifLaudo]!.ativa,
              };
            } else {
              const idxRefLaudo = regras.findIndex((x) => x.id === 'pet_analise_teimosinha_recente');
              const idxImpugLaudo = regras.findIndex((x) => x.id === 'pet_analise_impug_laudo_sem_escl');
              const novaManifLaudo: RegraPeticaoUsuario = { ...padraoManifLaudo, ativa: true };
              if (idxRefLaudo >= 0) regras.splice(idxRefLaudo, 0, novaManifLaudo);
              else if (idxImpugLaudo >= 0) regras.splice(idxImpugLaudo, 0, novaManifLaudo);
              else regras.push(novaManifLaudo);
            }
            salvarRegrasPeticaoUsuario(regras);
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_MANIFESTACAO_LAUDO_ESCL_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_PROVGARANTIA_V1)) {
          // Remove a regra anterior (v2.5.121) que usava suspprov, se existir.
          for (let i = regras.length - 1; i >= 0; i--) {
            if (regras[i]?.id === 'pet_analise_suspprov_garantia_provisoria') regras.splice(i, 1);
          }
          const padraoProvgarantia = obterRegraPorId('pet_analise_provgarantia_garantia_provisoria');
          if (padraoProvgarantia) {
            const idxProvgarantia = regras.findIndex(
              (x) => x.id === 'pet_analise_provgarantia_garantia_provisoria',
            );
            if (idxProvgarantia >= 0) {
              regras[idxProvgarantia] = {
                ...padraoProvgarantia,
                ativa: regras[idxProvgarantia]!.ativa,
              };
            } else {
              const novaProvgarantia: RegraPeticaoUsuario = { ...padraoProvgarantia, ativa: true };
              const idxLib = regras.findIndex((x) => x.id === 'pet_analise_comprovante_exec');
              if (idxLib >= 0) regras.splice(idxLib, 0, novaProvgarantia);
              else regras.push(novaProvgarantia);
            }
            salvarRegrasPeticaoUsuario(regras);
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_PROVGARANTIA_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_ACORDO_PGTO_EXT_V1)) {
          let alterouAcordoPgtoExt = false;
          for (const idAlvo of [
            'pet_dir_comprovante_acordo_exti',
            'pet_analise_comprovante_acordo_exti',
          ]) {
            const padraoAcordoPgtoExt = obterRegraPorId(idAlvo);
            const idxAcordoPgtoExt = regras.findIndex((x) => x.id === idAlvo);
            if (padraoAcordoPgtoExt && idxAcordoPgtoExt >= 0) {
              regras[idxAcordoPgtoExt] = {
                ...padraoAcordoPgtoExt,
                ativa: regras[idxAcordoPgtoExt]!.ativa,
              };
              alterouAcordoPgtoExt = true;
            }
          }
          if (alterouAcordoPgtoExt) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_ACORDO_PGTO_EXT_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_ASSISTENTE_SEM_NOVO_DESPACHO_V1)) {
          let alterouAssistente = false;
          for (const idAlvo of [
            'pet_dir_quesitos_assist',
            'pet_dir_assistente',
            'pet_analise_quesitos_assist',
            'pet_analise_assistente_texto',
          ]) {
            const padraoAssistente = obterRegraPorId(idAlvo);
            const idxAssistente = regras.findIndex((x) => x.id === idAlvo);
            if (padraoAssistente && idxAssistente >= 0) {
              regras[idxAssistente] = {
                ...padraoAssistente,
                ativa: regras[idxAssistente]!.ativa,
              };
              alterouAssistente = true;
            }
          }
          if (alterouAssistente) salvarRegrasPeticaoUsuario(regras);
          globalThis.localStorage?.setItem(CHAVE_MIG_ASSISTENTE_SEM_NOVO_DESPACHO_V1, '1');
        }
        if (!globalThis.localStorage?.getItem(CHAVE_MIG_AUDITORIA_INDICACAO_MEIOS_V1)) {
          const padraoMeios = obterRegraPorId('pet_analise_auditoria_pos_indicacao_meios');
          if (padraoMeios && !regras.some((x) => x.id === padraoMeios.id)) {
            regras.push({
              ...padraoMeios,
              ativa: true,
            });
            salvarRegrasPeticaoUsuario(regras);
          }
          globalThis.localStorage?.setItem(CHAVE_MIG_AUDITORIA_INDICACAO_MEIOS_V1, '1');
        }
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

