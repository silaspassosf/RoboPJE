import { GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { lerConteudoDocumentoPjeApi } from '@/core/docs/leitor-pdf-doc';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { criarAtividadeGigs, excluirPostit, listarPostits } from '@/pje-api/gigs';
import { registrarCustasAcordo } from '@/pje-api/acordo';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import { finalizarPericiaPorPerito, listarPericiasProcesso, solicitarEsclarecimentosPeritoApi } from '@/pje-api/pericias';
import {
  acharAcaoNoCatalogo,
  executarPipelineOndas,
  montarCatalogoPipeline,
  resolverAcaoCatalogoFlexivel,
} from '@/pje-api/pipeline';
import {
  TimelineItem,
  obterAudiencias,
  obterDadosProcesso,
  obterFaseProcesso,
  obterPartesPorPolo,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import { prepararRemessaSegundoGrau, removerChipPorNome } from '@/pje-api/variados';
import { criarCardProgresso, mostrarToast, type CardProgressoHandle } from '@/ui/toasts-e-progresso';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  ContextoPeticao,
  GrupoPeticaoId,
  MetaNecessariaAnalise,
  PartesContextoPeticao,
  QuorumConsultaMeta,
  REGRAS_PRONTAS_PETICAO,
  RegraPeticao,
  ResultadoQuorumPartes,
  TimelineDocPeticao,
  analisePrecisaMeta,
  avaliarQuorumPartesAposMarco,
  extrairNomeAssinante,
  extrairPoloPeticao,
  normPeticao,
  obterRegraPorId,
  textoEhDespachoIndicacaoMeios,
} from './regras';
import { selecionarRegraComRoteadorDescricao } from './roteador-descricao';
import { executarAuditoriaExecucaoNativa } from '@/modules/auditoria-execucao';
import {
  avaliarManifestacoesLaudoCompletas,
  normalizarPoloLaudo,
  parteHabilitadaLaudo,
  type DocumentoManifestacaoLaudo,
  type ParteHabilitadaLaudo,
} from './manifestacoes-laudo';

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

const RE_ADMISSIBILIDADE_RO_REF =
  /\b(?:recursos?\s+ordinarios?|recursos?\s+interpostos?|recurso\s+adesivo|apelo|recurso\s+d[oa]s?\s+(?:reclamante|reclamad[ao]s?|autor|re[us]?))\b/;
const RE_ADMISSIBILIDADE_RO_ACAO =
  /\b(?:processo\s+os?\s+recursos?|prossiga-?se\s+os?\s+recursos?|recebo\s+os?\s+recursos?|recebidos?\s+os?\s+recursos?|admito\s+os?\s+recursos?|defiro\s+o\s+processamento|preenchidos\s+os\s+pressupostos|intime(?:m)?-?se[^.;\n]{0,100}contrarrazoes|contrarrazoes\s+no\s+prazo\s+legal|prazo\s+legal\s+para\s+contrarrazoes|para\s+(?:apresentacao\s+de\s+|apresentarem\s+|oferecerem\s+|oferecimento\s+de\s+)?contrarrazoes|subam\s+os\s+autos|remetam-?se\s+os\s+autos\s+ao\s+e\.?\s*trt)\b/;
const RE_RO_ADM_AMBAS =
  /\b(?:recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pelas\s+partes|ambas\s+as\s+partes|contrarrazoes\s+reciprocas|intimem-?se\s+as\s+partes\s+para\s+(?:apresentacao\s+de\s+|apresentarem\s+|apresentar\s+|oferecerem\s+)?contrarrazoes|partes\s+para\s+contrarrazoes|recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pel[oa]\s+(?:reclamante|autor|autora)\s+e\s+pel[ao]s?\s+(?:reclamad[ao]s?|re[us]?)|recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pel[ao]s?\s+(?:reclamad[ao]s?|re[us]?)\s+e\s+pel[oa]\s+(?:reclamante|autor|autora)|recursos?\s+(?:ordinarios?\s+)?d[oa]\s+(?:reclamante|autor|autora)\s+e\s+d[ao]s?\s+(?:reclamad[ao]s?|re[us]?)|recursos?\s+(?:ordinarios?\s+)?d[ao]s?\s+(?:reclamad[ao]s?|re[us]?)\s+e\s+d[oa]\s+(?:reclamante|autor|autora)|recurso\s+ordinario[^.;\n]{0,60}recurso\s+adesivo)\b/;
const RE_RO_ADM_RCTE =
  /\b(?:recurso\s+(?:ordinario\s+)?(?:interposto\s+)?pel[oa]\s+(?:parte\s+)?(?:reclamante|autor|autora)\b|recurso\s+(?:ordinario\s+)?d[oa]\s+(?:parte\s+)?(?:reclamante|autor|autora)\b|intime(?:m)?-?se\s+(?:a|as|o|os)\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re|demandad[ao]s?)\b[^.;\n]{0,90}contrarrazoes|contrarrazoes\s+pel[ao]s?\s+(?:reclamad[ao]s?|reus?|res|re)\b)/;
const RE_RO_ADM_RCDA =
  /\b(?:recurso\s+(?:ordinario\s+)?(?:interposto\s+)?pel[ao]s?\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re|demandad[ao]s?)\b|recurso\s+(?:ordinario\s+)?d[ao]s?\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re)\b|intime-?se\s+(?:o|a)\s+(?:parte\s+)?(?:reclamante|autor|autora)\b[^.;\n]{0,90}contrarrazoes|contrarrazoes\s+pel[oa]\s+(?:reclamante|autor|autora)\b)/;
const RE_DOC_CONTRARRAZOES_TL = /contra(?:r|[-\s])razoes/;

export type TipoAdmissibilidadeRo = 'rcte' | 'rcda' | 'ambas' | 'indeterminado';

export function classificarDecisaoAdmissibilidadeRo(texto: string): TipoAdmissibilidadeRo | null {
  if (!texto) return null;
  const norm = normPeticao(texto);
  if (!RE_ADMISSIBILIDADE_RO_REF.test(norm) || !RE_ADMISSIBILIDADE_RO_ACAO.test(norm)) {
    return null;
  }
  if (RE_RO_ADM_AMBAS.test(norm)) return 'ambas';
  const temRcte = RE_RO_ADM_RCTE.test(norm);
  const temRcda = RE_RO_ADM_RCDA.test(norm);
  if (temRcte && temRcda) return 'ambas';
  if (temRcte) return 'rcte';
  if (temRcda) return 'rcda';
  return 'indeterminado';
}

export async function avaliarContrarrazoesProntaRemessa(
  _idProcesso: number,
  docs: readonly TimelineItem[],
  ctx: ContextoPeticao,
  lerTextoDoc: (idDoc: number) => Promise<string>,
  maxAtos = 8,
): Promise<boolean> {
  // 1) Exige pelo menos uma sentença na timeline
  let temSentenca = false;
  let idSentencaMaisRecente = 0;
  for (const d of docs) {
    const tipoD = normPeticao(String(d?.tipo ?? d?.tipoDocumento ?? ''));
    if (tipoD.includes('sentenca')) {
      temSentenca = true;
      const idD = Number(d?.id ?? d?.idDocumento ?? 0);
      if (idD > idSentencaMaisRecente) idSentencaMaisRecente = idD;
    }
  }
  if (!temSentenca) return false;

  // 2) Procura decisão/despacho anterior até achar a decisão de admissibilidade do RO
  const atosCand = docs
    .filter((d) => {
      const ta = tipoAtoJudicialDoc(d);
      return ta === 'decisao' || ta === 'despacho';
    })
    .slice(0, maxAtos);

  let idDecAdm = 0;
  let tipoRo: TipoAdmissibilidadeRo | null = null;
  for (const ato of atosCand) {
    const idD = Number(ato?.id ?? ato?.idDocumento ?? 0);
    if (!idD) continue;
    if (idSentencaMaisRecente > 0 && idD < idSentencaMaisRecente) break;
    const txt = await lerTextoDoc(idD).catch(() => '');
    const cls = classificarDecisaoAdmissibilidadeRo(txt);
    if (cls) {
      idDecAdm = idD;
      tipoRo = cls;
      break;
    }
  }
  if (!idDecAdm || !tipoRo) return false;

  // Fallback se a decisão for genérica: infere pelos ROs entre a sentença e a decisão
  if (tipoRo === 'indeterminado') {
    let roAtivo = false;
    let roPassivo = false;
    for (const d of docs) {
      const idD = Number(d?.id ?? d?.idDocumento ?? 0);
      if (!idD || idD >= idDecAdm) continue;
      if (idSentencaMaisRecente > 0 && idD < idSentencaMaisRecente) continue;
      const rotulo = normPeticao(`${d?.tipo ?? d?.tipoDocumento ?? ''} ${d?.titulo ?? ''}`);
      if (rotulo.includes('recurso ordinario') && !RE_DOC_CONTRARRAZOES_TL.test(rotulo)) {
        const pDoc = normPeticao(String(d?.tipoPolo ?? d?.polo ?? ''));
        if (pDoc.includes('ativ') || pDoc === 'a') roAtivo = true;
        else if (pDoc.includes('passiv') || pDoc === 'p') roPassivo = true;
      }
    }
    if (roAtivo && roPassivo) tipoRo = 'ambas';
    else if (roAtivo) tipoRo = 'rcte';
    else if (roPassivo) tipoRo = 'rcda';
    else return false;
  }

  // 3) Mapeia reclamadas habilitadas (com advogado OU PJDP)
  const reusLista = Array.isArray(ctx.partes?.reus) ? (ctx.partes?.reus as Array<Record<string, unknown>>) : [];
  const termosPjdp = [
    'procuradoria', 'fazenda publica', 'municipio', 'prefeitura', 'estado de ',
    'uniao', 'inss', 'autarquia', 'fundacao publica', 'universidade publica',
    'hospital das clinicas', 'fazenda do estado',
  ];
  const reusHab: Array<{ idx: number; nome: string; advs: string[]; pjdp: boolean }> = [];
  reusLista.forEach((r, idx) => {
    const advsRaw = (r.representantes ?? r.advogados ?? []) as Array<Record<string, unknown>>;
    const advs = Array.isArray(advsRaw)
      ? advsRaw.map((a) => normPeticao(a?.nome ?? a?.nomeAdvogado ?? '')).filter(Boolean)
      : [];
    const nomeR = normPeticao(r.nome ?? r.nomeParte ?? '');
    const tipoR = normPeticao(r.tipo ?? r.tipoPessoa ?? '');
    const pjdp =
      tipoR.includes('direito publico') ||
      tipoR.includes('ente publico') ||
      termosPjdp.some((t) => nomeR.includes(t));
    if (advs.length > 0 || pjdp) {
      reusHab.push({ idx, nome: nomeR, advs, pjdp });
    }
  });

  const reusComCr = new Set<number>();
  let temCrRcte = false;
  let temCrPassivoDoc = false;

  const marcarReuPorAutor = (autorBruto: unknown) => {
    const aNorm = normPeticao(autorBruto ?? '');
    if (!aNorm) return;
    for (const r of reusHab) {
      if (
        r.advs.some((adv) => aNorm === adv || (adv.length >= 6 && (aNorm.includes(adv) || adv.includes(aNorm)))) ||
        (r.pjdp && /procurador|advogado da uniao|fazenda|municipio|estado/.test(aNorm)) ||
        (r.nome && r.nome.length >= 5 && aNorm.includes(r.nome))
      ) {
        reusComCr.add(r.idx);
      }
    }
  };

  const poloAtualNorm = normPeticao(ctx.polo ?? ctx.tipoPolo ?? '');
  if (poloAtualNorm.includes('ativ') || poloAtualNorm === 'a') {
    temCrRcte = true;
  } else if (poloAtualNorm.includes('passiv') || poloAtualNorm === 'p') {
    temCrPassivoDoc = true;
    marcarReuPorAutor(ctx.assinante);
  }

  for (const d of docs) {
    const idD = Number(d?.id ?? d?.idDocumento ?? 0);
    if (idD > 0 && idD <= idDecAdm) continue;
    const tipoD = normPeticao(String(d?.tipo ?? d?.tipoDocumento ?? ''));
    if (/^(?:despacho|decisao|sentenca|certidao|intimacao|notificacao|ata)/.test(tipoD)) continue;
    const dRec = d as unknown as Record<string, unknown>;
    const rotuloD = normPeticao(`${tipoD} ${d?.titulo ?? ''} ${dRec.descricao ?? ''}`);
    if (!RE_DOC_CONTRARRAZOES_TL.test(rotuloD)) continue;
    const poloD = normPeticao(String(d?.tipoPolo ?? d?.polo ?? ''));
    if (poloD.includes('ativ') || poloD === 'a') {
      temCrRcte = true;
    } else if (poloD.includes('passiv') || poloD === 'p') {
      temCrPassivoDoc = true;
      marcarReuPorAutor(dRec.nomeUsuario ?? dRec.nomeSignatario ?? dRec.usuarioCriacao ?? dRec.autor ?? '');
    }
  }

  if (reusHab.length === 1 && temCrPassivoDoc && reusComCr.size === 0) {
    reusComCr.add(reusHab[0]!.idx);
  }

  const todasRcdasCr = reusHab.length > 0 && reusComCr.size >= reusHab.length;
  if (tipoRo === 'rcte') return todasRcdasCr;
  if (tipoRo === 'rcda') return temCrRcte;
  return temCrRcte && todasRcdasCr;
}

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

const MARCADORES_LEMBRETE_CORREIOS_HAB = [
  'renovei via correios',
  'renovei por correios',
  'renovei por carreios',
  'renovei via correio',
  'renovei por correio',
  'renovado por correio',
  'renovado via correio',
  'domicilio eletronico - prazo de ciencia expirado',
  'prazo de ciencia expirado',
] as const;

const IDS_REGRAS_HAB_MIGRACAO = new Set([
  'pet_dir_hab_div_excl',
  'pet_dir_hab_div',
  'pet_dir_hab_excl',
  'pet_dir_hab_cejusc',
]);

const DOCS_INTERNOS_JUIZO = [
  'despacho',
  'decisao',
  'sentenca',
  'certidao',
  'intimacao',
  'notificacao',
  'alvara',
  'mandado',
  'ata de audiencia',
  'ata da audiencia',
  'conclusao',
  'oficio',
  'edital',
  'carta',
  'expediente',
  'ato ordinatorio',
  'termo',
  'planilha de atualizacao de calculos',
  'planilha de atualizacao',
] as const;

export type GrupoPeticaoEditavel = GrupoPeticaoId | 'personalizada';

export type PapelExecucaoPeticao = 'execucao_direta' | 'apagar';

/** Ordem visual/compatibilidade de grupos no modal; no motor de execução todos os grupos não-apagar são unificados em `execucao_direta`. */
export const ORDEM_PRIORIDADE_GRUPO_PETICAO: readonly GrupoPeticaoEditavel[] = [
  'pericias',
  'recurso',
  'diretos',
  'analise',
  'personalizada',
  'apagar',
];

export function papelExecucaoGrupoPeticao(grupo: GrupoPeticaoEditavel): PapelExecucaoPeticao {
  return grupo === 'apagar' ? 'apagar' : 'execucao_direta';
}

const REGRAS_SOMENTE_APAGAR_IDS = new Set([
  'pet_dir_quesitos_apagar',
  'pet_analise_discordancia_escl',
  'pet_analise_quesitos_apagar',
]);

function ehAcaoSomenteApagar(acao: AcaoRegraPeticao): boolean {
  return normPeticao(acao.nome) === 'apagar';
}

export function ehRegraSomenteApagarPeticao(
  regra:
    | Pick<RegraPeticao, 'id' | 'grupo' | 'acoes'>
    | Pick<RegraPeticaoUsuario, 'id' | 'grupo' | 'acoes'>,
): boolean {
  if (regra.grupo === 'apagar') return true;
  if (regra.id && REGRAS_SOMENTE_APAGAR_IDS.has(regra.id)) return true;
  return regra.acoes.length > 0 && regra.acoes.every(ehAcaoSomenteApagar);
}

function indicePrioridadeExecucaoRegra(
  regra:
    | Pick<RegraPeticao, 'id' | 'grupo' | 'acoes'>
    | Pick<RegraPeticaoUsuario, 'id' | 'grupo' | 'acoes'>,
): number {
  return ehRegraSomenteApagarPeticao(regra) ? 1 : 0;
}

export interface RegraPeticaoUsuario {
  id: string;
  grupo: GrupoPeticaoEditavel;
  nome: string;
  /** Explicação clara e sucinta do que a regra identifica e executa. */
  tooltip?: string;
  ativa: boolean;
  analise: BlocoAnalise;
  acoes: AcaoRegraPeticao[];
}

export interface LeituraUltimaPeticao extends ContextoPeticao {
  encontrada: boolean;
  idDoc?: number;
  idUnicoDocumento?: string;
  idSignatario?: number;
  nomeAutor?: string;
  data?: string;
  preview?: string;
  resumo: string;
}

export interface AcaoExecucaoRef {
  origem?: 'actions' | 'modulo';
  id?: string;
  categoria?: string;
  nome: string;
}

export type ExecutorAcaoNome = (
  acao: AcaoExecucaoRef,
  ctx: { idProcesso: number; leitura?: LeituraUltimaPeticao; anexarNaMinuta?: boolean },
) => Promise<unknown>;

interface ResultadoAcaoPeticaoExecutada {
  acao: string;
  id?: string;
  ok: boolean;
  resultado?: unknown;
  erro?: string;
}

export interface ResultadoRotinaPeticaoCompleta {
  ok: boolean;
  executada: boolean;
  casou: boolean;
  regra: RegraPeticaoUsuario | RegraPeticao | null;
  acoes: AcaoRegraPeticao[];
  resultadosAcoes: ResultadoAcaoPeticaoExecutada[];
  leitura?: LeituraUltimaPeticao;
  motivo?: string;
  erro?: string;
  resumo: string;
}

interface ExecutarRotinaPeticaoOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  grupo?: GrupoPeticaoEditavel | 'todos';
  catalogo?: readonly (RegraPeticao | RegraPeticaoUsuario)[];
  manual?: boolean;
}

/**
 * Baixa e extrai texto de documento do PJe (HTML ou PDF via `pdfjsLib` até `maxPaginas`),
 * delegando ao leitor compartilhado `lerConteudoDocumentoPjeApi`.
 */
async function extrairTextoDocumentoApi(
  idProcesso: number,
  idDoc: number | string,
  client: PjeApiClient = pjeClientPadrao,
  maxPaginas = 5,
): Promise<string> {
  if (!idProcesso || !idDoc) return '';
  const res = await lerConteudoDocumentoPjeApi(idProcesso, idDoc, {
    client,
    maxPaginas: Math.max(1, maxPaginas),
  });
  return res.texto.replace(/\s+/g, ' ').trim();
}

function ehDocumentoInternoJuizo(doc: TimelineItem): boolean {
  const tipo = normPeticao(doc.tipo ?? (doc.tipoDocumento as string | undefined) ?? '');
  const titulo = normPeticao(doc.titulo ?? doc.descricao ?? '');
  const papel = normPeticao(doc.papelUsuario ?? doc.perfilUsuario ?? doc.tipoUsuario ?? '');
  if (
    ['servidor', 'magistrado', 'juiz', 'diretor de secretaria', 'assessor'].some((p) =>
      papel.includes(p),
    )
  ) {
    return true;
  }
  if (!tipo && !titulo) return false;
  return DOCS_INTERNOS_JUIZO.some((p) => tipo.startsWith(p) || tipo === p);
}

export function detectarEhPerito(doc: TimelineItem): boolean {
  if (!doc || typeof doc !== 'object') return false;
  if (doc.ehPerito === true || doc.perito === true) return true;
  const rec = doc as unknown as Record<string, unknown>;
  const tipo = normPeticao(doc.tipo ?? doc.tipoDocumento ?? '');
  if (
    tipo.startsWith('apresentacao de laudo pericial') ||
    tipo.startsWith('apresentacao de esclarecimentos')
  ) {
    return true;
  }
  const campos = [
    rec.papelUsuarioDocumento,
    doc.papelUsuario,
    doc.tipoUsuario,
    doc.perfilUsuario,
    doc.tipoPolo,
    doc.polo,
    rec.nomePapelUsuarioDocumento,
    doc.nomeUsuario,
    rec.nomeSignatario,
    rec.nomeResponsavel,
    rec.nomePessoaJuntada,
    doc.criador,
    doc.signatario,
    doc.tipo,
    doc.tipoDocumento,
    doc.titulo,
    doc.descricao,
  ];
  return campos.some((v) => normPeticao(v).includes('perito'));
}

const CACHE_TEXTO_ATO_TIMELINE = new Map<string, string>();
const CACHE_TEXTO_ATO_MAX = 400;
const JANELA_BUSCA_ATOS_TIMELINE = 15;

/**
 * Rascunhos/minutas não assinadas retornados por `/timeline?somenteDocumentosAssinados=false`
 * possuem `data: null` e nenhum signatário — nunca devem contar como ato judicial proferido.
 */
function ehRascunhoNaoAssinadoTimeline(doc: TimelineItem | TimelineDocPeticao): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const raw = doc as Record<string, unknown>;
  if ('data' in raw && raw.data === null && !raw.idSignatario && !raw.nomeSignatario) {
    return true;
  }
  if (
    ('codigoDocumento' in raw || 'idUsuario' in raw || 'ativo' in raw) &&
    !raw.data &&
    !raw.idSignatario &&
    !raw.nomeSignatario
  ) {
    return true;
  }
  return false;
}

function tipoAtoJudicialDoc(doc: TimelineItem | TimelineDocPeticao): string {
  if (ehRascunhoNaoAssinadoTimeline(doc)) return '';
  const t = normPeticao(doc.tipo ?? doc.tipoDocumento ?? doc.titulo ?? '');
  if (t.startsWith('sentenca')) return 'sentenca';
  if (t.startsWith('decisao')) return 'decisao';
  if (t.startsWith('despacho')) return 'despacho';
  return '';
}

async function montarLeituraPeticao(
  idProcesso: number,
  pet: TimelineItem,
  docs: TimelineItem[],
  client: PjeApiClient,
): Promise<LeituraUltimaPeticao> {
  const idDoc = Number(pet.id ?? pet.idDocumento ?? 0) || undefined;
  const idUnico = String(pet.idUnicoDocumento ?? pet.numeroDocumento ?? idDoc ?? '');
  const idSignatario =
    Number(
      pet.idSignatario ??
        (pet as Record<string, unknown>).idUsuarioInclusao ??
        (pet as Record<string, unknown>).idUsuario ??
        (pet as Record<string, unknown>).idPessoa ??
        0,
    ) || undefined;
  const nomeAutor =
    String(
      (pet as Record<string, unknown>).nomeSignatario ??
        pet.signatario ??
        (pet as Record<string, unknown>).nomeUsuarioInclusao ??
        pet.nomeUsuario ??
        pet.criador ??
        (pet as Record<string, unknown>).nomePessoa ??
        '',
    ).trim() || undefined;
  const tipo = String(pet.tipo ?? pet.tipoDocumento ?? 'Documento');
  const titulo = String(pet.titulo ?? pet.descricao ?? '');
  const data = String(pet.data ?? pet.dataJuntada ?? pet.dataInclusao ?? '');
  const ehPerito = detectarEhPerito(pet);
  const polo = String(pet.tipoPolo ?? pet.polo ?? '').trim() || undefined;
  const textoConteudo = idDoc ? await extrairTextoDocumentoApi(idProcesso, idDoc, client, 5) : '';
  const textoCompleto = `${tipo} ${titulo} ${textoConteudo}`.trim();

  return {
    encontrada: true,
    idDoc,
    idUnicoDocumento: idUnico,
    idSignatario,
    nomeAutor,
    tipo,
    titulo,
    descricao: titulo,
    data,
    ehPerito,
    polo,
    tipoPolo: polo,
    textoConteudo,
    texto: textoCompleto,
    assinante: extrairNomeAssinante(textoConteudo),
    temAnexo:
      Array.isArray((pet as unknown as Record<string, unknown>).anexos) &&
      ((pet as unknown as Record<string, unknown>).anexos as unknown[]).length > 0,
    timelineDocs: docs as unknown as TimelineDocPeticao[],
    preview: textoConteudo.slice(0, 160),
    resumo: `${tipo}${titulo ? ` — ${titulo}` : ''} (Id ${idUnico})`,
  };
}

/**
 * Busca timeline (`/timeline`) e retorna todas as petições pendentes (juntadas após o
 * último ato judicial na timeline). Se não houver nenhuma após o último ato judicial,
 * faz fallback para a última petição externa (compatibilidade com `lerUltimaPeticao`).
 */
export async function lerPeticoesPendentes(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LeituraUltimaPeticao[]> {
  const tl = await obterTimelineCacheada(
    idProcesso,
    {
      buscarDocumentos: true,
      buscarMovimentos: false,
      somenteDocumentosAssinados: false,
      forcarAtualizacao: true,
    },
    client,
  ).catch(() => [] as TimelineItem[]);

  const docs: TimelineItem[] = [];
  for (const item of tl) {
    if (item && (item.id || item.idDocumento)) {
      docs.push(item);
    }
  }

  if (!docs.length) return [];

  const pendentes: TimelineItem[] = [];
  for (const d of docs) {
    if (tipoAtoJudicialDoc(d)) break;
    if (!ehDocumentoInternoJuizo(d)) {
      pendentes.push(d);
    }
  }

  if (!pendentes.length) {
    const fallback = docs.find((d) => !ehDocumentoInternoJuizo(d)) ?? docs[0];
    if (fallback) pendentes.push(fallback);
  }

  return Promise.all(pendentes.map((pet) => montarLeituraPeticao(idProcesso, pet, docs, client)));
}

/**
 * Busca timeline (`/timeline`), encontra a última petição (ignorando documentos internos do juízo)
 * e extrai o texto via HTML ou PDF (`pdfjsLib` até 5 páginas via `/documentos/id/{idDoc}/conteudo`).
 */
export async function lerUltimaPeticao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LeituraUltimaPeticao> {
  const tl = await obterTimelineCacheada(
    idProcesso,
    {
      buscarDocumentos: true,
      buscarMovimentos: false,
      somenteDocumentosAssinados: false,
      forcarAtualizacao: true,
    },
    client,
  ).catch(() => [] as TimelineItem[]);

  const docs: TimelineItem[] = [];
  for (const item of tl) {
    if (item && (item.id || item.idDocumento)) {
      docs.push(item);
    }
  }

  const pet = docs.find((d) => !ehDocumentoInternoJuizo(d)) ?? docs[0] ?? null;
  if (!pet) {
    return {
      encontrada: false,
      texto: '',
      textoConteudo: '',
      tipo: '',
      titulo: '',
      descricao: '',
      ehPerito: false,
      timelineDocs: docs as unknown as TimelineDocPeticao[],
      resumo: 'Nenhuma petição encontrada na timeline',
    };
  }

  return montarLeituraPeticao(idProcesso, pet, docs, client);
}

async function lerPartesContextoPeticao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesContextoPeticao> {
  const partesPolo = await obterPartesPorPolo(idProcesso, client).catch(() => ({
    ativo: [],
    passivo: [],
    terceiros: [],
    todas: [],
  }));
  const autores = partesPolo.ativo as Array<Record<string, unknown>>;
  const reus = partesPolo.passivo as Array<Record<string, unknown>>;
  const terceiros = partesPolo.terceiros as Array<Record<string, unknown>>;

  const advogados: string[] = [];
  for (const p of [...autores, ...reus]) {
    const reps = Array.isArray(p?.representantes)
      ? (p.representantes as Array<Record<string, unknown>>)
      : [];
    for (const rep of reps) {
      if (rep?.nome) advogados.push(String(rep.nome).trim());
    }
  }

  const partePassivaTemAdv = (r: Record<string, unknown>): boolean =>
    (Array.isArray(r?.representantes) &&
      (r.representantes as Array<Record<string, unknown>>).some((rep) => Boolean(String(rep?.nome ?? '').trim()))) ||
    Boolean(r?.procuradoria);

  const reuTemAdvogado = reus.some(partePassivaTemAdv);
  const todosReusTemAdvogado = reus.length > 0 && reus.every(partePassivaTemAdv);

  const textoTerceiros = terceiros
    .map((t) => `${String(t?.nome ?? '')} ${String(t?.tipo ?? '')} ${String(t?.papel ?? '')}`.trim())
    .join(' | ');
  const textoTodasPartes = [...autores, ...reus, ...terceiros]
    .map((p) => `${String(p?.nome ?? '')} ${String(p?.tipo ?? '')}`.trim())
    .join(' | ');

  return {
    reus,
    reuTemAdvogado,
    todosReusTemAdvogado,
    textoTerceiros,
    textoTodasPartes,
    advogados,
  };
}

export function combinarMetasAnalise(
  regras: readonly { analise?: BlocoAnalise | null }[],
): MetaNecessariaAnalise {
  const res: MetaNecessariaAnalise = {
    fase: false,
    classeJudicial: false,
    tarefa: false,
    partes: false,
    timeline: false,
    movimentos: false,
    audiencias: false,
    pericias: false,
    acordo: false,
    gigs: false,
    contrarrazoesRo: false,
    quorumConsultas: [],
    atosJudiciais: {},
  };
  const chavesQuorum = new Set<string>();
  for (const reg of regras) {
    if (!reg?.analise) continue;
    const m = analisePrecisaMeta(reg.analise);
    res.fase = res.fase || m.fase;
    res.classeJudicial = Boolean(res.classeJudicial || m.classeJudicial);
    res.tarefa = res.tarefa || m.tarefa;
    res.partes = res.partes || m.partes;
    res.timeline = res.timeline || m.timeline;
    res.movimentos = Boolean(res.movimentos || m.movimentos);
    res.audiencias = Boolean(res.audiencias || m.audiencias);
    res.pericias = Boolean(res.pericias || m.pericias);
    res.acordo = Boolean(res.acordo || m.acordo);
    res.gigs = Boolean(res.gigs || m.gigs);
    res.contrarrazoesRo = Boolean(res.contrarrazoesRo || m.contrarrazoesRo);
    for (const q of m.quorumConsultas ?? []) {
      if (!chavesQuorum.has(q.chave)) {
        chavesQuorum.add(q.chave);
        res.quorumConsultas!.push(q);
      }
    }
    for (const [k, q] of Object.entries(m.atosJudiciais)) {
      res.atosJudiciais[k] = Math.max(res.atosJudiciais[k] ?? 0, q);
    }
  }
  return res;
}

/**
 * Coleta sob demanda `fase`, `tarefa`, `partes`, `timeline` e `atosJudiciais`
 * com base na necessidade real das regras avaliadas (paridade com `_enriquecerContextoPeticao`).
 */
export async function _enriquecerContextoPeticao(
  idProcesso: number,
  base: ContextoPeticao,
  client: PjeApiClient = pjeClientPadrao,
  meta?: MetaNecessariaAnalise,
): Promise<ContextoPeticao> {
  const ctx: ContextoPeticao = { ...base };
  const metaEfetiva: MetaNecessariaAnalise = meta ?? {
    fase: true,
    tarefa: true,
    partes: true,
    timeline: true,
    atosJudiciais: { despacho: 1, sentenca: 1, decisao: 1 },
  };

  const promessas: Array<Promise<void>> = [];

  if (metaEfetiva.tarefa) {
    promessas.push(
      obterTarefaMaisRecente(idProcesso, client)
        .then((t) => {
          if (t?.nomeTarefa) ctx.tarefa = t.nomeTarefa;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.fase || metaEfetiva.tarefa) {
    promessas.push(
      obterFaseProcesso(idProcesso, client)
        .then((f) => {
          if (f && f !== 'todas') ctx.fase = f;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.classeJudicial || metaEfetiva.fase) {
    promessas.push(
      obterDadosProcesso(idProcesso, client)
        .then((proc) => {
          if (!proc || typeof proc !== 'object') return;
          const pRec = proc as unknown as Record<string, unknown>;
          const cj = pRec.classeJudicial;
          const partesClasse: string[] = [];
          if (cj && typeof cj === 'object') {
            const cjRec = cj as Record<string, unknown>;
            if (cjRec.sigla) partesClasse.push(String(cjRec.sigla));
            if (cjRec.descricao) partesClasse.push(String(cjRec.descricao));
            if (cjRec.nome) partesClasse.push(String(cjRec.nome));
          } else if (typeof cj === 'string' && cj.trim()) {
            partesClasse.push(cj.trim());
          }
          if (pRec.siglaClasse) partesClasse.push(String(pRec.siglaClasse));
          const txtClasse = partesClasse.join(' ').trim();
          if (txtClasse) ctx.classeJudicial = txtClasse;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.partes) {
    promessas.push(
      lerPartesContextoPeticao(idProcesso, client)
        .then((p) => {
          ctx.partes = p;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.audiencias) {
    promessas.push(
      obterAudiencias<Record<string, unknown>>(idProcesso, client)
        .then((auds) => {
          const inativas = new Set([
            'c', 'cancelada', 'cancelado',
            'f', 'finalizada', 'finalizado',
            'r', 'realizada', 'realizado', 'redesignada', 'redesignado',
            'e', 'excluida', 'excluido',
            'n', 'nao realizada', 'nao realizado',
          ]);
          const tipos: string[] = [];
          let maxDiasCorridos: number | null = null;
          const agora = new Date();
          const hojeUtc = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate());
          for (const a of auds) {
            if (!a || typeof a !== 'object') continue;
            const rawSt = a.status ?? a.statusDescricao ?? a.situacao ?? '';
            const stStr =
              rawSt && typeof rawSt === 'object'
                ? String((rawSt as Record<string, unknown>).codigo ?? (rawSt as Record<string, unknown>).sigla ?? (rawSt as Record<string, unknown>).descricao ?? '')
                : String(rawSt ?? '');
            const stNorm = normPeticao(stStr).trim();
            const ativa =
              !stNorm ||
              ['m', 'marcada', 'marcado', 'designada', 'designado', 'agendada', 'agendado'].includes(stNorm) ||
              !inativas.has(stNorm);
            if (!ativa) continue;
            const tipoObj = a.tipo && typeof a.tipo === 'object' ? (a.tipo as Record<string, unknown>) : null;
            const tipoStr = String(
              a.descricaoTipoAudiencia ?? a.tipoAudiencia ?? tipoObj?.descricao ?? (typeof a.tipo === 'string' ? a.tipo : '') ?? '',
            ).trim();
            if (tipoStr) tipos.push(tipoStr);

            const tipoNorm = normPeticao(tipoStr);
            if (!tipoNorm.includes('julgamento') && !tipoNorm.includes('encerramento')) {
              const dataRaw = String(a.dataInicio ?? a.dataAudiencia ?? a.data ?? '').trim();
              const mIso = dataRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
              const mBr = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
              let audUtc: number | null = null;
              if (mIso) {
                audUtc = Date.UTC(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
              } else if (mBr) {
                audUtc = Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
              }
              if (audUtc !== null) {
                const dias = Math.floor((audUtc - hojeUtc) / 86_400_000);
                if (maxDiasCorridos === null || dias > maxDiasCorridos) {
                  maxDiasCorridos = dias;
                }
              }
            }
          }
          ctx.audienciaDesignadaTipo = tipos.join(' | ');
          ctx.audienciaDesignadaDias = maxDiasCorridos;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  await Promise.all(promessas);

  if (metaEfetiva.timeline) {
    let docs = Array.isArray(ctx.timelineDocs) ? (ctx.timelineDocs as unknown as TimelineItem[]) : [];
    if (!docs.length) {
      docs = await obterTimelineCacheada(
        idProcesso,
        { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
        client,
      ).catch(() => [] as TimelineItem[]);
      ctx.timelineDocs = docs as unknown as TimelineDocPeticao[];
    }

    const ultAtoDoc = docs.find((d) => Boolean(tipoAtoJudicialDoc(d)));
    if (ultAtoDoc) {
      ctx.ultimoAtoJudicial = { tipo: tipoAtoJudicialDoc(ultAtoDoc) };
    }

    // Avaliação de Contrarrazões de RO em Conhecimento (sentença + decisão de admissibilidade + partes com adv/PJDP)
    if (metaEfetiva.contrarrazoesRo && typeof ctx.contrarrazoesProntaRemessa !== 'boolean') {
      ctx.contrarrazoesProntaRemessa = await avaliarContrarrazoesProntaRemessa(
        idProcesso,
        docs,
        ctx,
        (idDoc) => extrairTextoDocumentoApi(idProcesso, idDoc, client, 2),
      );
    }

    // Dias corridos desde o último documento oficial SISBAJUD/Teimosinha na timeline (ignora petições das partes)
    const tiposParteIgnorar = [
      'peticao', 'manifestacao', 'requerimento', 'recurso', 'agravo',
      'impugnacao', 'contestacao', 'embargos', 'replica', 'razoes', 'contra',
    ];
    const agoraSisb = new Date();
    const hojeSisbUtc = Date.UTC(agoraSisb.getFullYear(), agoraSisb.getMonth(), agoraSisb.getDate());
    let menorDiasSisb: number | null = null;
    for (const d of docs) {
      if (!d || typeof d !== 'object') continue;
      const tipoRaw = normPeticao(String(d.tipo ?? (d as Record<string, unknown>).tipoDocumento ?? ''));
      if (tiposParteIgnorar.some((p) => tipoRaw.startsWith(p))) continue;
      const rotulo = normPeticao(
        `${String(d.tipo ?? (d as Record<string, unknown>).tipoDocumento ?? '')} ${String(d.titulo ?? (d as Record<string, unknown>).descricao ?? '')}`,
      );
      if (!rotulo.includes('sisbajud') && !rotulo.includes('teimosinha')) continue;
      const dataRaw = String(
        d.data ??
          (d as Record<string, unknown>).dataJuntada ??
          (d as Record<string, unknown>).dataInclusao ??
          (d as Record<string, unknown>).dataHora ??
          '',
      ).trim();
      const mIso = dataRaw.match(/^(\d{4})-(\d{2})-(\d{2})/);
      const mBr = dataRaw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
      let docUtc: number | null = null;
      if (mIso) {
        docUtc = Date.UTC(Number(mIso[1]), Number(mIso[2]) - 1, Number(mIso[3]));
      } else if (mBr) {
        docUtc = Date.UTC(Number(mBr[3]), Number(mBr[2]) - 1, Number(mBr[1]));
      }
      if (docUtc !== null) {
        const dias = Math.max(0, Math.floor((hojeSisbUtc - docUtc) / 86_400_000));
        if (menorDiasSisb === null || dias < menorDiasSisb) {
          menorDiasSisb = dias;
        }
      }
    }
    ctx.ultimoSisbajudDias = menorDiasSisb;

    const pedidos = metaEfetiva.atosJudiciais ?? {};
    const textosAtos: Record<string, string[]> = {};
    const filtradosPorTipo = new Map<string, TimelineItem[]>();
    const docsUnicos = new Map<number, TimelineItem>();

    for (const [tipoPedido, qtd] of Object.entries(pedidos)) {
      // Quando qtd === 1 (ex.: Agravo de Petição), busca apenas o último ato assinado;
      // quando qtd >= 2 (busca de comando/despacho anterior na timeline), carrega toda a janela
      // de atos assinados (até 15 atos HTML leves em paralelo, ~100–150ms com cache por processo).
      const limiteBusca = qtd <= 1 ? 1 : Math.max(JANELA_BUSCA_ATOS_TIMELINE, qtd);
      const filtrados = docs
        .filter((d) => {
          if (ehRascunhoNaoAssinadoTimeline(d)) return false;
          if (tipoPedido === 'ata') {
            const tDoc = normPeticao(d.tipo ?? d.tipoDocumento ?? d.titulo ?? '');
            return tDoc.startsWith('ata');
          }
          const ta = tipoAtoJudicialDoc(d);
          if (!ta) return false;
          return tipoPedido === 'qualquer' ? true : ta === tipoPedido;
        })
        .slice(0, limiteBusca);
      filtradosPorTipo.set(tipoPedido, filtrados);
      for (const d of filtrados) {
        const idD = Number(d.id ?? d.idDocumento ?? 0);
        if (idD > 0 && !docsUnicos.has(idD)) docsUnicos.set(idD, d);
      }
    }

    const cacheTextoDoc = new Map<number, string>();
    await Promise.all(
      Array.from(docsUnicos.keys()).map(async (idD) => {
        const chaveCache = `${idProcesso}:${idD}`;
        const emCache = CACHE_TEXTO_ATO_TIMELINE.get(chaveCache);
        if (emCache !== undefined) {
          cacheTextoDoc.set(idD, emCache);
          return;
        }
        const txt = await extrairTextoDocumentoApi(idProcesso, idD, client, 2).catch(() => '');
        if (txt) {
          if (CACHE_TEXTO_ATO_TIMELINE.size >= CACHE_TEXTO_ATO_MAX) {
            const primeira = CACHE_TEXTO_ATO_TIMELINE.keys().next().value;
            if (primeira !== undefined) CACHE_TEXTO_ATO_TIMELINE.delete(primeira);
          }
          CACHE_TEXTO_ATO_TIMELINE.set(chaveCache, txt);
        }
        cacheTextoDoc.set(idD, txt);
      }),
    );

    for (const [tipoPedido, filtrados] of filtradosPorTipo.entries()) {
      textosAtos[tipoPedido] = filtrados.map((d) => {
        const idD = Number(d.id ?? d.idDocumento ?? 0);
        return (idD > 0 ? cacheTextoDoc.get(idD) : '') ?? '';
      });
    }
    ctx.textosAtosJudiciais = textosAtos;

    // Verifica se todas as reclamadas com advogado ou PJDP/procuradoria já se manifestaram
    // após o despacho de intimação para contestar cálculos (ou último despacho/decisão),
    // incluindo petições conjuntas que qualificam múltiplas reclamadas no preâmbulo.
    const reusLista = Array.isArray(ctx.partes?.reus) ? (ctx.partes?.reus as Array<Record<string, unknown>>) : [];
    if (reusLista.length > 0 && typeof ctx.todasReclamadasManifestaram !== 'boolean') {
      const termosPjdp = [
        'procuradoria', 'fazenda publica', 'municipio', 'prefeitura', 'estado de ',
        'uniao', 'inss', 'autarquia', 'fundacao publica', 'fazenda do estado',
      ];
      const reusHab: Array<{ idx: number; nome: string; advs: string[]; pjdp: boolean }> = [];
      reusLista.forEach((r, idx) => {
        const nomeR = normPeticao(r?.nome ?? r?.nomeParte ?? '');
        const tipoR = normPeticao(r?.tipo ?? r?.tipoPessoa ?? '');
        const reps = (r?.representantes ?? r?.advogados ?? []) as Array<Record<string, unknown>>;
        const advs = (Array.isArray(reps) ? reps : [])
          .map((a) => normPeticao(a?.nome ?? a?.nomeAdvogado ?? ''))
          .filter(Boolean);
        const pjdp =
          tipoR.includes('direito publico') ||
          tipoR.includes('ente publico') ||
          termosPjdp.some((t) => nomeR.includes(t));
        if (advs.length > 0 || pjdp) {
          reusHab.push({ idx, nome: nomeR, advs, pjdp });
        }
      });

      if (reusHab.length > 0) {
        const termosDespCalc = [
          'contestar os calculos',
          'contestar calculos',
          'impugnar os calculos',
          'impugnacao aos calculos',
          'manifestar-se sobre os calculos',
          'manifestar sobre os calculos',
          'art. 879',
          'art 879',
          'concordancia ou impugnacao',
        ];
        let idMarcoDesp = 0;
        for (const d of docs) {
          const ta = tipoAtoJudicialDoc(d);
          if (ta !== 'despacho' && ta !== 'decisao') continue;
          const idD = Number(d.id ?? d.idDocumento ?? 0);
          if (!idD) continue;
          const txtCached = normPeticao(cacheTextoDoc.get(idD) ?? '');
          if (txtCached && termosDespCalc.some((t) => txtCached.includes(t))) {
            idMarcoDesp = idD;
            break;
          }
        }
        if (!idMarcoDesp) {
          idMarcoDesp = Number(
            docs.find((d) => {
              const ta = tipoAtoJudicialDoc(d);
              return ta === 'despacho' || ta === 'decisao';
            })?.id ?? 0,
          );
        }

        const compactarEmpresa = (s: string): string =>
          normPeticao(s)
            .replace(/[^a-z0-9\s]/g, '')
            .replace(/\b(?:epp|me)\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const manifestados = new Set<number>();
        const marcarAutor = (autorBruto: unknown) => {
          const aNorm = normPeticao(autorBruto ?? '');
          if (!aNorm) return;
          for (const r of reusHab) {
            if (
              r.advs.some((adv) => adv === aNorm || adv.includes(aNorm) || aNorm.includes(adv)) ||
              (r.pjdp && /procurador|advogado da uniao|fazenda|municipio|estado/.test(aNorm)) ||
              (r.nome && aNorm.includes(r.nome))
            ) {
              manifestados.add(r.idx);
            }
          }
        };

        const marcarPorPreambulo = (textoBruto: string) => {
          if (!textoBruto) return;
          const tNorm = normPeticao(textoBruto.slice(0, 2200));
          const mCorte = tNorm.match(
            /\b(?:ja\s+qualificad[ao]s?|que\s+lhes?\s+move|movid[ao]\s+por|promovid[ao]\s+por)\b/,
          );
          const pre = mCorte?.index !== undefined ? tNorm.slice(0, mCorte.index) : tNorm.slice(0, 1200);
          const preComp = compactarEmpresa(pre);
          if (!preComp) return;
          for (const r of reusHab) {
            if (manifestados.has(r.idx)) continue;
            const alvo = compactarEmpresa(r.nome);
            if (alvo.length >= 6 && preComp.includes(alvo)) {
              manifestados.add(r.idx);
            }
          }
        };

        marcarAutor(ctx.assinante);
        marcarPorPreambulo(ctx.textoConteudo ?? ctx.texto ?? '');

        const idsPassivosPosDesp: number[] = [];
        for (const d of docs) {
          const idD = Number(d?.id ?? d?.idDocumento ?? 0);
          if (idMarcoDesp > 0 && idD > 0 && idD <= idMarcoDesp) continue;
          const poloD = normPeticao(d?.tipoPolo ?? d?.polo ?? '');
          if (!poloD.includes('passiv') && poloD !== 'p') continue;
          const tipoD = normPeticao(d?.tipo ?? d?.tipoDocumento ?? '');
          if (/^(?:despacho|decisao|sentenca|certidao|intimacao|notificacao|ata)/.test(tipoD)) continue;
          const dRec = d as unknown as Record<string, unknown>;
          marcarAutor(dRec.nomeUsuario ?? dRec.nomeSignatario ?? dRec.usuarioCriacao ?? dRec.autor ?? '');
          if (idD > 0) idsPassivosPosDesp.push(idD);
        }

        if (manifestados.size < reusHab.length && idsPassivosPosDesp.length > 0) {
          for (const idP of idsPassivosPosDesp.slice(0, 5)) {
            const txtP = await extrairTextoDocumentoApi(idProcesso, idP, client, 1).catch(() => '');
            if (txtP) marcarPorPreambulo(txtP);
            if (manifestados.size >= reusHab.length) break;
          }
        }

        if (reusHab.length === 1 && manifestados.size === 0) {
          manifestados.add(reusHab[0]!.idx);
        }
        ctx.todasReclamadasManifestaram = manifestados.size >= reusHab.length;
      }
    }
  }

  const poloResolvido = extrairPoloPeticao(ctx);
  if (poloResolvido) {
    ctx.polo = poloResolvido;
  }

  // Ponto 2: flag rápida de despacho anterior determinando indicação (ou reiteração) de meios
  if (typeof ctx.despachoIndicacaoMeios !== 'boolean' && ctx.textosAtosJudiciais) {
    const textosRecentes = [
      ...(ctx.textosAtosJudiciais.despacho ?? []).slice(0, 2),
      ...(ctx.textosAtosJudiciais.decisao ?? []).slice(0, 2),
      ...(ctx.textosAtosJudiciais.qualquer ?? []).slice(0, 2),
    ];
    ctx.despachoIndicacaoMeios = textosRecentes.some((t) => textoEhDespachoIndicacaoMeios(t));
  }

  // Ponto 3: enriquecimento sob demanda de movimentos, perícias, acordo, GIGS e quórum parametrizável
  const extrasPromessas: Array<Promise<void>> = [];

  if (metaEfetiva.movimentos && !ctx.movimentos) {
    extrasPromessas.push(
      client
        .request<Array<Record<string, unknown>>>(
          `/pje-comum-api/api/processos/id/${idProcesso}/timeline?buscarMovimentos=true&buscarDocumentos=false`,
        )
        .then((res) => {
          const movs = res.data;
          if (Array.isArray(movs)) {
            ctx.movimentos = movs
              .map((m) => String(m?.titulo ?? m?.descricao ?? m?.nomeMovimento ?? m?.texto ?? '').trim())
              .filter(Boolean);
          }
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.pericias && ctx.periciaSituacao === undefined) {
    extrasPromessas.push(
      listarPericiasProcesso(idProcesso, client)
        .then((pericias) => {
          const sits = pericias
            .map((p) => String(p.situacao ?? p.situacaoCodigo ?? '').trim())
            .filter(Boolean);
          ctx.periciaSituacao = sits.join(' | ');
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.acordo && typeof ctx.acordoPendente !== 'boolean') {
    extrasPromessas.push(
      client
        .request<Record<string, unknown> | Array<Record<string, unknown>>>(
          `/pje-comum-api/api/processos/id/${idProcesso}/acordos?ultimoAcordo=true&calcularValorTotalAcordo=true&codigoAcordoJudicialTipo=A`,
        )
        .then(async (resAcordo) => {
          const rawAcordo = resAcordo.data;
          const acordoObj = Array.isArray(rawAcordo) ? rawAcordo[0] : rawAcordo;
          const idAcordo = Number(acordoObj?.id ?? 0);
          if (!idAcordo) {
            ctx.acordoPendente = false;
            return;
          }
          const [pagar, fazer] = await Promise.all([
            client
              .request<Array<Record<string, unknown>>>(
                `/pje-comum-api/api/processos/id/${idProcesso}/acordos/id/${idAcordo}/obrigacoespagar?codigoAcordoJudicialTipo=A`,
              )
              .then((r) => r.data)
              .catch(() => [] as Array<Record<string, unknown>>),
            client
              .request<Array<Record<string, unknown>>>(
                `/pje-comum-api/api/processos/id/${idProcesso}/acordos/id/${idAcordo}/obrigacoesfazer?codigoAcordoJudicialTipo=A`,
              )
              .then((r) => r.data)
              .catch(() => [] as Array<Record<string, unknown>>),
          ]);
          const todas = [...(Array.isArray(pagar) ? pagar : []), ...(Array.isArray(fazer) ? fazer : [])];
          ctx.acordoPendente = todas.some((ob) => ob?.cumprida !== true && ob?.dispensada !== true);
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (metaEfetiva.gigs && !ctx.gigsAbertos) {
    extrasPromessas.push(
      Promise.all([
        client
          .request<Array<Record<string, unknown>>>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`)
          .then((r) => r.data)
          .catch(() => [] as Array<Record<string, unknown>>),
        client
          .request<Array<Record<string, unknown>>>(`/pje-gigs-api/api/comentario/processo/${idProcesso}`)
          .then((r) => r.data)
          .catch(() => [] as Array<Record<string, unknown>>),
      ])
        .then(([ativs, coms]) => {
          const abertos: string[] = [];
          for (const a of Array.isArray(ativs) ? ativs : []) {
            const st = normPeticao(a?.statusAtividade ?? a?.status ?? '');
            if (st.includes('concluid') || st.includes('cancelad') || st.includes('excluid')) continue;
            const obs = String(a?.observacao ?? a?.descricao ?? '').trim();
            if (obs) abertos.push(obs);
          }
          for (const c of Array.isArray(coms) ? coms : []) {
            const obs = String(c?.descricao ?? c?.observacao ?? '').trim();
            if (obs) abertos.push(obs);
          }
          ctx.gigsAbertos = abertos;
        })
        .catch(() => {
          // silencioso
        }),
    );
  }

  if (extrasPromessas.length) {
    await Promise.all(extrasPromessas);
  }

  // Motor único de quórum de partes após marco (`tl_quorum_partes`)
  if (metaEfetiva.quorumConsultas?.length && ctx.timelineDocs?.length) {
    const quorumMap: Record<string, ResultadoQuorumPartes> = { ...(ctx.quorumResultados ?? {}) };
    const partesBrutas = await obterPartesPorPolo(idProcesso, client).catch(() => null);
    const partesQuorum = [
      ...(partesBrutas?.ativo ?? []).map((p) => ({
        nome: p.nome,
        polo: 'ativo',
        procuradoria: Boolean((p as unknown as Record<string, unknown>).procuradoria),
        advogados: ((p as unknown as { representantes?: Array<{ nome?: string }> }).representantes ?? [])
          .map((r) => String(r?.nome ?? '').trim())
          .filter(Boolean),
      })),
      ...(partesBrutas?.passivo ?? []).map((p) => ({
        nome: p.nome,
        polo: 'passivo',
        procuradoria: Boolean((p as unknown as Record<string, unknown>).procuradoria),
        advogados: ((p as unknown as { representantes?: Array<{ nome?: string }> }).representantes ?? [])
          .map((r) => String(r?.nome ?? '').trim())
          .filter(Boolean),
      })),
    ];

    for (const q of metaEfetiva.quorumConsultas as QuorumConsultaMeta[]) {
      if (quorumMap[q.chave]) continue;
      const termosMarco = q.marcoTermos
        .split(';')
        .map((t) => normPeticao(t))
        .filter(Boolean);
      const tipoMarco = normPeticao(q.marcoTipo || 'despacho');
      let marcoId: number | null = null;
      let checados = 0;
      for (const doc of ctx.timelineDocs) {
        const dRec = doc as unknown as TimelineItem;
        const ta = tipoAtoJudicialDoc(dRec);
        if (!ta) continue;
        if (tipoMarco !== 'qualquer' && ta !== tipoMarco) continue;
        checados += 1;
        const idDoc = Number(doc.id ?? doc.idDocumento ?? 0);
        if (!idDoc) continue;
        if (!termosMarco.length) {
          marcoId = idDoc;
          break;
        }
        const txtMarco = normPeticao(
          CACHE_TEXTO_ATO_TIMELINE.get(`${idProcesso}:${idDoc}`) ??
            (await extrairTextoDocumentoApi(idProcesso, idDoc, client, 2).catch(() => '')),
        );
        if (termosMarco.some((t) => txtMarco.includes(t))) {
          marcoId = idDoc;
          break;
        }
        if (checados >= q.marcoQtd) break;
      }
      const filtroTermos = q.quorumFiltro
        .split(';')
        .map((t) => t.trim())
        .filter(Boolean);
      quorumMap[q.chave] = avaliarQuorumPartesAposMarco({
        partes: partesQuorum,
        timelineDocs: ctx.timelineDocs,
        marcoId,
        quemManifesta: q.quorumPublico,
        poloReferencia: ctx.polo,
        filtroTermos,
      });
    }
    ctx.quorumResultados = quorumMap;
  }

  return ctx;
}

// ── Persistência editável das regras da Rotina Petição ───────────────────────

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

function executarModuloPorId(idModulo: string): boolean {
  const w = globalThis as unknown as Record<string, unknown>;
  switch (idModulo) {
    case 'mod_check':
      if (typeof w.executarCheck === 'function') {
        (w.executarCheck as () => void)();
        return true;
      }
      return false;
    case 'mod_edital':
      if (typeof w.executarEdital === 'function') {
        (w.executarEdital as () => void)();
        return true;
      }
      return false;
    case 'mod_simba':
      if (typeof w.executarSimba === 'function') {
        (w.executarSimba as () => void)();
        return true;
      }
      return false;
    case 'mod_infojud':
      if (typeof w.executarInfojudDetalhe === 'function') {
        (w.executarInfojudDetalhe as () => void)();
        return true;
      }
      return false;
    case 'mod_sisb_extrair':
      if (typeof w.executarSisbajudPJe === 'function') {
        (w.executarSisbajudPJe as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_nova':
      if (typeof w.executarArgos === 'function') {
        (w.executarArgos as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_poupa':
      if (typeof w.executarArgosPoupa === 'function') {
        (w.executarArgosPoupa as () => void)();
        return true;
      }
      return false;
    default:
      return false;
  }
}

/**
 * Para petições de Solicitação de Habilitação: verifica se ainda há parte no polo
 * passivo sem advogado (ignorando PJDP). Se todos já tiverem advogado, remove chips
 * de Domicílio Eletrônico e o lembrete post-it "renovei via/por correios" (se houver).
 */
export async function limparDomHabilitacao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<Record<string, unknown>> {
  const partesPorPolo = await obterPartesPorPolo(idProcesso, client);
  const passivo = Array.isArray(partesPorPolo.passivo) ? partesPorPolo.passivo : [];

  const pjdp: string[] = [];
  const semAdvogado: string[] = [];

  for (const p of passivo) {
    const raw = p as unknown as Record<string, unknown>;
    if (raw.inativo === true || raw.ativo === false) continue;
    const nome = String(p.nome ?? raw.nomeParte ?? '').trim() || '<sem nome>';
    if (raw.procuradoria) {
      pjdp.push(nome);
      continue;
    }
    const reps = Array.isArray(p.representantes)
      ? p.representantes
      : Array.isArray(raw.procuradores)
        ? raw.procuradores
        : [];
    if (reps.length === 0) {
      semAdvogado.push(nome);
    }
  }

  if (semAdvogado.length > 0) {
    return {
      ok: true,
      pulado: true,
      motivo: 'polo_passivo_sem_advogado',
      semAdvogado,
      pjdp,
    };
  }

  const resChips = await removerChipPorNome(
    idProcesso,
    'Domicilio Eletronico',
    { correspondencia: 'contem' },
    client,
  );

  const postits = await listarPostits(idProcesso, client).catch(() => []);
  const postitsRemovidos: number[] = [];
  const postitsFalhas: number[] = [];

  for (const pt of postits) {
    const ptRec = pt as unknown as Record<string, unknown>;
    const blob = normPeticao(
      `${pt.titulo ?? ''} ${pt.textoPostit ?? pt.texto ?? pt.conteudo ?? ptRec.descricao ?? ptRec.mensagem ?? ''}`,
    );
    const idPostit = Number(pt.id ?? ptRec.idPostit ?? 0);
    const corresponde = MARCADORES_LEMBRETE_CORREIOS_HAB.some((m) => blob.includes(m));
    if (!corresponde || !idPostit) continue;
    try {
      await excluirPostit(idProcesso, idPostit, client);
      postitsRemovidos.push(idPostit);
    } catch {
      postitsFalhas.push(idPostit);
    }
  }

  return {
    ok: resChips.falhas.length === 0 && postitsFalhas.length === 0,
    pulado: false,
    pjdp,
    chipsRemovidos: resChips.removidas,
    chipsFalhas: resChips.falhas,
    postitsRemovidos,
    postitsFalhas,
  };
}

const RE_DESPACHO_CIENCIA_LAUDO =
  /\bintimem-?se\s+as\s+partes\s+para\s+(?:tomar\s+)?ciencia\s+d[eo]\s+laudo\b|\bintimacao\s+das\s+partes\s+para\s+(?:tomar\s+)?ciencia\s+d[eo]\s+laudo\b|\bciencia\s+d[eo]\s+laudo\s+(?:tecnico|pericial)\b/;

const TIPOS_INTERNOS_MANIFESTACAO_LAUDO = [
  'despacho', 'decisao', 'sentenca', 'certidao', 'intimacao', 'notificacao', 'ata',
  'apresentacao de laudo', 'apresentacao de esclarecimentos', 'indicacao de data',
];

function autorDoDocumentoLaudo(doc: TimelineItem): string {
  const rec = doc as unknown as Record<string, unknown>;
  for (const chave of [
    'signatario', 'criador', 'nomePessoaJuntada', 'nomeSignatario', 'nomeUsuario',
    'nomeResponsavel', 'usuarioCriacao', 'autor', 'nomeAutor',
  ]) {
    const valor = rec[chave];
    if (typeof valor === 'string' && valor.trim()) return valor.trim();
  }
  return '';
}

async function solicitarEsclarecimentosLaudoPeticao(
  idProcesso: number,
  ctx: { leitura?: LeituraUltimaPeticao },
  client: PjeApiClient,
): Promise<unknown> {
  const docs = await obterTimelineCacheada(
    idProcesso,
    { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false, forcarAtualizacao: true },
    client,
  ).catch(() => [] as TimelineItem[]);
  if (!docs.length) return { ok: true, pulado: true, motivo: 'Timeline vazia' };

  const atos = docs
    .filter((d) => {
      const t = tipoAtoJudicialDoc(d);
      return t === 'despacho' || t === 'decisao';
    })
    .slice(0, 3);
  let idDespLaudo = 0;
  for (const ato of atos) {
    const id = Number(ato.id ?? ato.idDocumento ?? 0);
    if (!id) continue;
    const texto =
      ctx.leitura?.idDoc === id
        ? String(ctx.leitura?.textoConteudo ?? ctx.leitura?.texto ?? '')
        : await extrairTextoDocumentoApi(idProcesso, id, client, 3).catch(() => '');
    if (RE_DESPACHO_CIENCIA_LAUDO.test(normPeticao(texto))) {
      idDespLaudo = id;
      break;
    }
  }
  if (!idDespLaudo) {
    return { ok: true, pulado: true, motivo: 'Sem despacho recente de ciência do laudo' };
  }

  const laudoDoc = docs.find((d) =>
    normPeticao(`${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`).includes(
      'apresentacao de laudo pericial',
    ),
  );
  const idLaudo = Number(laudoDoc?.id ?? laudoDoc?.idDocumento ?? 0);
  if (!idLaudo) return { ok: true, pulado: true, motivo: 'Laudo pericial não localizado na timeline' };

  const partesPolo = await obterPartesPorPolo(idProcesso, client).catch(() => ({
    ativo: [],
    passivo: [],
    terceiros: [],
    todas: [],
  }));
  const partes: ParteHabilitadaLaudo[] = [];
  for (const p of partesPolo.ativo as Array<Record<string, unknown>>) {
    const h = parteHabilitadaLaudo('ativo', p);
    if (h) partes.push(h);
  }
  for (const p of partesPolo.passivo as Array<Record<string, unknown>>) {
    const h = parteHabilitadaLaudo('passivo', p);
    if (h) partes.push(h);
  }

  const docsManifestacao: DocumentoManifestacaoLaudo[] = [];
  for (const doc of docs) {
    const id = Number(doc.id ?? doc.idDocumento ?? 0);
    if (!id || id <= idDespLaudo) continue;
    const polo = normalizarPoloLaudo(doc.tipoPolo ?? doc.polo);
    if (!polo) continue;
    const tipo = normPeticao(doc.tipo ?? doc.tipoDocumento ?? '');
    if (TIPOS_INTERNOS_MANIFESTACAO_LAUDO.some((p) => tipo.startsWith(p))) continue;
    const texto =
      ctx.leitura?.idDoc === id
        ? String(ctx.leitura?.textoConteudo ?? ctx.leitura?.texto ?? '')
        : await extrairTextoDocumentoApi(idProcesso, id, client, 3).catch(() => '');
    let autor = autorDoDocumentoLaudo(doc);
    if (!autor && ctx.leitura?.idDoc === id) {
      autor = String(ctx.leitura?.nomeAutor ?? ctx.leitura?.assinante ?? '');
    }
    if (!autor) autor = extrairNomeAssinante(texto);
    docsManifestacao.push({
      id,
      tipo,
      titulo: String(doc.titulo ?? doc.descricao ?? ''),
      polo,
      ehPerito: detectarEhPerito(doc),
      autor,
      texto,
    });
  }

  if (!avaliarManifestacoesLaudoCompletas(partes, docsManifestacao)) {
    return {
      ok: true,
      pulado: true,
      motivo: 'Ainda faltam manifestações de partes com advogado/PJDP sobre o laudo',
      totalPartes: partes.length,
    };
  }

  const pericias = await listarPericiasProcesso(idProcesso, client);
  const candidatas = pericias.filter((p) => {
    const rec = p as unknown as Record<string, unknown>;
    const idDocLaudoP = Number(rec.idDocumentoLaudo ?? 0);
    return idDocLaudoP === idLaudo || (Boolean(rec.laudoJuntado) && idDocLaudoP === 0);
  });
  if (candidatas.length !== 1) {
    return {
      ok: true,
      pulado: true,
      motivo: 'Perícia do laudo não identificada de forma única',
      totalPericias: candidatas.length,
    };
  }
  const pericia = candidatas[0]!;
  const situacao = normPeticao(`${JSON.stringify(pericia.situacao ?? '')} ${pericia.situacaoPericia ?? ''}`);
  if (
    situacao.includes('aguardando esclarecimentos') ||
    situacao.includes('aguardando_esclarecimentos')
  ) {
    return {
      ok: true,
      pulado: true,
      jaSolicitado: true,
      motivo: 'Esclarecimentos já solicitados ao perito',
      idPericia: pericia.id,
    };
  }
  if (['finalizada', 'cancelada', 'recusada', 'substituida', 'excluida'].some((x) => situacao.includes(x))) {
    return { ok: true, pulado: true, motivo: 'Perícia encerrada', idPericia: pericia.id };
  }

  const res = await solicitarEsclarecimentosPeritoApi(
    idProcesso,
    pericia.id,
    String(pericia.nomePerito ?? ''),
    5,
    client,
  );
  return { ...res, idPericia: pericia.id, nomePerito: pericia.nomePerito, prazoDias: 5 };
}

/**
 * Cria um `ExecutorAcaoNome` real que resolve a ação no catálogo de botões do usuário
 * e a executa via `executarPipelineOndas` (100% API REST).
 */
export function criarExecutorAcaoCatalogo(
  client: PjeApiClient = pjeClientPadrao,
  gruposFornecidos?: readonly GrupoAcoes[],
): ExecutorAcaoNome {
  return async (acao, ctx) => {
    if (acao.origem === 'modulo' && acao.id) {
      if (acao.id === 'mod_finalizar_pericia') {
        const idsPerito = ctx.leitura?.idSignatario ? [ctx.leitura.idSignatario] : [];
        const nomesPerito = [ctx.leitura?.nomeAutor, ctx.leitura?.assinante].filter(
          (v): v is string => Boolean(v && v.trim()),
        );
        return finalizarPericiaPorPerito(
          ctx.idProcesso,
          {
            idDoc: ctx.leitura?.idDoc,
            idsPerito,
            nomesPerito,
          },
          client,
        );
      }
      if (acao.id === 'mod_solicitar_esclarecimentos_perito') {
        return solicitarEsclarecimentosLaudoPeticao(ctx.idProcesso, ctx, client);
      }
      if (acao.id === 'mod_limpar_dom_habilitacao') {
        return limparDomHabilitacao(ctx.idProcesso, client);
      }
      if (acao.id === 'mod_gigs_xs_sob_6') {
        return criarAtividadeGigs(
          {
            idProcesso: ctx.idProcesso,
            tipo: 'prazo',
            prazo: 1,
            responsavel: '',
            observacao: 'xs sob 6',
          },
          client,
        );
      }
      if (acao.id === 'mod_custas_acordo_exti') {
        const resAcordo = await registrarCustasAcordo(ctx.idProcesso, client);
        if (resAcordo.temAcordo && !resAcordo.todasCumpridas) {
          return {
            ok: true,
            acao: 'Registrar Custas no Acordo',
            idAcordo: resAcordo.idAcordo,
            custasRegistradas: resAcordo.custasRegistradas,
            pendentes: resAcordo.pendentes,
            aviso: `Custas registradas no acordo (${resAcordo.pendentes} obrigação(ões) ainda em aberto — sem extinção).`,
          };
        }

        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        const btnExti = acharAcaoNoCatalogo(catalogoMod, 'despacho', 'ExtiAcordo');
        if (btnExti) {
          return executarPipelineOndas({
            idProcesso: ctx.idProcesso,
            categoria: 'despacho',
            cfg: {
              ...btnExti,
              ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
            },
            catalogo: catalogoMod,
            client,
          });
        }
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_custas_acordo_exti',
            nm_botao: 'ExtiAcordo',
            nome: 'ExtiAcordo',
            acaoTipo: 'despacho',
            tipo: 'Sentença',
            descricao: 'Extinção de Acordo',
            modelo: 'extacor',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_sentenca_de_hte') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_sentenca_de_hte',
            nm_botao: 'Sentença HTE (de hte)',
            nome: 'Sentença HTE (de hte)',
            acaoTipo: 'despacho',
            tipo: 'Sentença',
            descricao: 'Homologação de HTE',
            modelo: 'de hte',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_ag_oficio30') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_ag_oficio30',
            nm_botao: 'Despacho Aguarda Ofício 30d',
            nome: 'Despacho Aguarda Ofício 30d',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Execução - Aguarde-se resposta ao OFÍCIO por TRINTA dias',
            modelo: 'por trinta dias',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:não;prazo:30;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_inicialsub') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_inicialsub',
            nm_botao: 'Despacho Inicial Substitutiva (aditamento - a)',
            nome: 'Despacho Inicial Substitutiva (aditamento - a)',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Conhecimento - intenção de aditamento - apresentar inicial substitutiva',
            modelo: 'aditamento - a',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:2;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_agp_idpj') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_agp_idpj',
            nm_botao: 'AGP IDPJ (em idpj)',
            nome: 'AGP IDPJ (em idpj)',
            acaoTipo: 'despacho',
            tipo: 'Admissibilidade',
            descricao: 'Recebimento de Agravo de Petição em IDPJ',
            modelo: 'em idpj',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_provgarantia') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        const resAto = await executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_provgarantia',
            nm_botao: 'Provgarantia',
            nome: 'Provgarantia',
            acaoTipo: 'despacho',
            tipo: 'Suspensão',
            descricao: 'Aguarda principal',
            modelo: 'to da provisoria para',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
        let resGigs: unknown = null;
        try {
          resGigs = await criarAtividadeGigs(
            {
              idProcesso: ctx.idProcesso,
              tipo: 'prazo',
              prazo: 1,
              responsavel: '',
              observacao: 'xs sob chip (sem responsavel)',
            },
            client,
          );
        } catch (err) {
          resGigs = { ok: false, erro: err instanceof Error ? err.message : String(err) };
        }
        return { ...resAto, ato: 'provgarantia', gigs: resGigs };
      }
      if (acao.id === 'mod_despacho_idpjsusp') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_idpjsusp',
            nm_botao: 'Despacho IDPJ Suspende Execução (idpjsusp)',
            nome: 'Despacho IDPJ Suspende Execução (idpjsusp)',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Execução - Indefere pesquisas - IDPJ suspende execução',
            modelo: 'idpjsusp',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (
        acao.id === 'mod_auditoria_pesquisas_patrimoniais' ||
        acao.id === 'mod_auditoria_execucao_contextual'
      ) {
        const tlDocsCache =
          Array.isArray(ctx.leitura?.timelineDocs) && ctx.leitura.timelineDocs.length > 0
            ? (ctx.leitura.timelineDocs as unknown as import('@/robo/peticao/auditoria-pesquisas').TimelineApiDocPesquisa[])
            : undefined;
        return executarAuditoriaExecucaoNativa({
          idProcesso: ctx.idProcesso,
          client,
          textoPeticao: ctx.leitura?.texto ?? '',
          polo: ctx.leitura?.polo,
          timelineDocs: tlDocsCache,
          anexarNaMinuta: ctx.anexarNaMinuta,
          substituirRascunhoExistente: !ctx.anexarNaMinuta,
          modoContextual: acao.id === 'mod_auditoria_execucao_contextual',
          gruposFornecidos,
        });
      }
      if (acao.id === 'mod_remessa_2_grau') {
        const resRem = await prepararRemessaSegundoGrau(ctx.idProcesso, client);
        return { ...resRem, modulo: 'mod_remessa_2_grau' };
      }
      if (executarModuloPorId(acao.id)) {
        return { ok: true, modulo: acao.id };
      }
      throw new Error(`Módulo "${acao.nome || acao.id}" indisponível neste contexto`);
    }

    const grupos = gruposFornecidos ?? carregarCatalogoUsuario();
    const catalogo = montarCatalogoPipeline(grupos);
    const acaoObj = acao as unknown as Record<string, unknown>;
    const tipoAcao =
      typeof acaoObj.tipoAcao === 'string'
        ? acaoObj.tipoAcao
        : acao.categoria ??
          (acao.id && acao.id.includes('::') ? acao.id.split('::')[0] ?? '' : '');
    const modelo = typeof acaoObj.modelo === 'string' ? acaoObj.modelo : undefined;

    const itemFlex = resolverAcaoCatalogoFlexivel(grupos, {
      id: acao.id,
      tipoAcao,
      nome: acao.nome,
      modelo,
    });
    if (itemFlex) {
      return executarPipelineOndas({
        idProcesso: ctx.idProcesso,
        categoria: itemFlex.categoria,
        cfg: {
          id: itemFlex.id,
          nm_botao: itemFlex.nome,
          nome: itemFlex.nome,
          acaoTipo: itemFlex.categoria,
          abrirConferencia: itemFlex.abrirConferencia,
          vinculo: itemFlex.vinculo,
          ...itemFlex.payload,
          ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
        },
        catalogo,
        client,
      });
    }

    const encontrada = acharAcaoNoCatalogo(catalogo, tipoAcao, acao.nome);
    if (!encontrada) {
      throw new Error(
        `Ação "${acao.nome}"${modelo ? ` [modelo: ${modelo}]` : ''} não encontrada no catálogo`,
      );
    }

    return executarPipelineOndas({
      idProcesso: ctx.idProcesso,
      categoria: encontrada.categoria,
      cfg: ctx.anexarNaMinuta ? { ...encontrada.cfg, anexarNaMinuta: true } : encontrada.cfg,
      catalogo,
      client,
    });
  };
}

function assinaturaAcaoPeticao(
  acao: AcaoRegraPeticao,
  leitura?: LeituraUltimaPeticao,
): string {
  if (acao.origem === 'modulo' && acao.id === 'mod_finalizar_pericia') {
    const idPer =
      (leitura?.idSignatario ? String(leitura.idSignatario) : '') ||
      normPeticao(leitura?.nomeAutor || leitura?.assinante || '') ||
      String(leitura?.idDoc ?? '');
    return `mod_finalizar_pericia:${idPer}`;
  }
  if (acao.origem === 'modulo' && acao.id === 'mod_solicitar_esclarecimentos_perito') {
    return `mod_solicitar_esclarecimentos_perito:${String(leitura?.idDoc ?? '')}`;
  }
  const orig = acao.origem ?? 'actions';
  const tipo = normPeticao(acao.tipoAcao ?? '');
  const id = normPeticao(acao.id ?? '');
  const modelo = normPeticao(acao.modelo ?? '');
  const nome = normPeticao(acao.nome ?? '');
  return `${orig}|${tipo}|${id || modelo || nome}|${modelo}`;
}

function ehAcaoJudicialPeticao(acao: AcaoRegraPeticao, resultado?: unknown): boolean {
  if (acao.origem === 'modulo') return false;
  const tipo = normPeticao(acao.tipoAcao ?? '');
  if (tipo === 'despacho' || tipo === 'peticao') return true;
  if (tipo.includes('gigs') || tipo.includes('postit') || tipo.includes('chip') || tipo.includes('moviment')) {
    return false;
  }
  if (resultado && typeof resultado === 'object') {
    const obj = resultado as Record<string, unknown>;
    if (typeof obj.idDoc === 'number' && obj.idDoc > 0) return true;
  }
  return Boolean(acao.modelo);
}

/**
 * Executa a rotina completa de Petição:
 * 1) Lê todas as petições pendentes na timeline desde o último ato judicial
 * 2) Avalia cada petição na ordem exata do catálogo (sem hierarquia artificial entre perícias/recurso/diretos/análise)
 * 3) Resolve conflitos entre múltiplas petições no mesmo processo com lógica unificada (`execucao_direta` vs `apagar`):
 *    - todas as regras não-apagar executam independentemente na ordem das petições
 *    - deduplica ações idênticas (exceto finalizar perícia de peritos distintos)
 *    - ignora qualquer regra `apagar` se alguma petição já executou ação efetiva (ou regra ignorar prioritária)
 *    - anexa o 2º+ ato judicial na minuta existente sem conclusão e numerado sequencialmente
 *    - permite GIGS diferentes mesmo após ato judicial
 */
export async function executarRotinaPeticaoCompleta(
  opts: ExecutarRotinaPeticaoOptions,
): Promise<ResultadoRotinaPeticaoCompleta> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    return {
      ok: false,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      erro: 'Processo não detectado em /detalhe',
      resumo: '[Petição erro] Processo não detectado',
    };
  }

  const baseRegras: RegraPeticaoUsuario[] = opts.catalogo
    ? opts.catalogo.map((r) => ({
        id: r.id,
        grupo: r.grupo,
        nome: r.nome,
        ...(r.tooltip ? { tooltip: r.tooltip } : {}),
        ativa: 'ativa' in r ? r.ativa !== false : true,
        analise: r.analise,
        acoes: r.acoes.map((a) => ({ ...a })),
      }))
    : carregarRegrasPeticaoUsuario();

  const regrasAtivas = baseRegras.filter((r) => {
    if (!r || r.ativa === false) return false;
    if (!opts.grupo || opts.grupo === 'todos') return true;
    return r.grupo === opts.grupo;
  });

  if (!regrasAtivas.length) {
    if (opts.manual) {
      mostrarToast('📄 Rotina Petição sem regras ativas.', { tipo: 'aviso', duracaoMs: 3200 });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      motivo: 'sem_regras_ativas',
      resumo: '[Petição] Nenhuma regra ativa configurada',
    };
  }

  const tInicio = Date.now();
  const durStr = () => `${((Date.now() - tInicio) / 1000).toFixed(1)}s`;
  let card: CardProgressoHandle | null = null;
  if (opts.manual && typeof document !== 'undefined') {
    card = criarCardProgresso('📑 Analisar Petições', [
      { id: 'leitura', rotulo: 'Lendo petições pendentes', status: 'executando' },
      { id: 'contexto', rotulo: 'Coletando dados do processo', status: 'pendente' },
      { id: 'regras', rotulo: 'Identificando regra aplicável', status: 'pendente' },
      { id: 'execucao', rotulo: 'Executando ação', status: 'pendente' },
    ]);
    card.setSubtitulo(`Processo #${idProcesso}`);
  }
  const encerrarCard = (okCard: boolean, msgCard: string) => {
    if (!card) return;
    card.finalizar(okCard, `${msgCard} (${durStr()})`);
    if (okCard) {
      const refCard = card;
      setTimeout(() => refCard.fechar(), 7000);
    }
  };

  const leituras = await lerPeticoesPendentes(idProcesso, client);
  if (!leituras.length) {
    const leituraVazia: LeituraUltimaPeticao = {
      encontrada: false,
      texto: '',
      textoConteudo: '',
      tipo: '',
      titulo: '',
      descricao: '',
      ehPerito: false,
      timelineDocs: [],
      resumo: 'Nenhuma petição encontrada na timeline',
    };
    card?.setEtapa('leitura', 'erro', 'Nenhuma petição encontrada na timeline');
    card?.setEtapa('contexto', 'ignorado');
    card?.setEtapa('regras', 'ignorado');
    card?.setEtapa('execucao', 'ignorado');
    encerrarCard(true, 'Nenhuma petição pendente encontrada.');
    if (opts.manual && !card) {
      mostrarToast('📄 [Rotina Petição] Nenhuma petição encontrada na timeline.', {
        tipo: 'aviso',
        duracaoMs: 3600,
      });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura: leituraVazia,
      motivo: 'sem_peticao',
      resumo: '[Petição] Nenhuma petição encontrada na timeline',
    };
  }

  card?.setEtapa('leitura', 'concluido', `${leituras.length} petição(ões) lida(s) em ${durStr()}`);
  card?.setEtapa('contexto', 'executando', 'Fase, partes e atos anteriores...');

  const meta = combinarMetasAnalise(regrasAtivas);
  // Enriquece metadados do processo UMA ÚNICA VEZ e reutiliza em todas as petições pendentes
  const ctxBaseProcesso = await _enriquecerContextoPeticao(idProcesso, leituras[0]!, client, meta);
  card?.setEtapa(
    'contexto',
    'concluido',
    `${ctxBaseProcesso.fase || 'Fase n/d'} • concluído em ${durStr()}`,
  );
  card?.setEtapa('regras', 'executando', `Avaliando ${regrasAtivas.length} regra(s)...`);

  const matches: Array<{ leitura: LeituraUltimaPeticao; regra: RegraPeticaoUsuario; ordem: number }> = [];

  for (let i = 0; i < leituras.length; i++) {
    const leituraItem = leituras[i]!;
    const ctxPet: ContextoPeticao =
      i === 0
        ? ctxBaseProcesso
        : {
            ...ctxBaseProcesso,
            ...leituraItem,
            polo: extrairPoloPeticao(leituraItem) || leituraItem.polo,
          };
    const { regra: regCasada } = selecionarRegraComRoteadorDescricao(ctxPet, regrasAtivas);
    if (regCasada) {
      matches.push({ leitura: leituraItem, regra: regCasada, ordem: i });
    }
  }

  if (!matches.length) {
    const leituraPrincipal = leituras[0]!;
    const msg = `📄 [Rotina Petição] Nenhuma regra casou (${leituraPrincipal.resumo})`;
    card?.setEtapa('regras', 'ignorado', 'Nenhuma regra casou');
    card?.setEtapa('execucao', 'ignorado');
    encerrarCard(true, `Nenhuma regra casou (${leituraPrincipal.resumo})`);
    if (opts.manual && !card) mostrarToast(msg, { tipo: 'aviso', duracaoMs: 4200 });
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura: leituraPrincipal,
      motivo: 'nenhuma_regra_casou',
      resumo: msg,
    };
  }

  const nomesRegrasPre = Array.from(new Set(matches.map((m) => m.regra.nome))).join(' + ');
  card?.setEtapa('regras', 'concluido', nomesRegrasPre);
  card?.setEtapa('execucao', 'executando', 'Aplicando ações da regra...');

  matches.sort((a, b) => {
    const diff = indicePrioridadeExecucaoRegra(a.regra) - indicePrioridadeExecucaoRegra(b.regra);
    return diff !== 0 ? diff : a.ordem - b.ordem;
  });

  // Se outra petição do mesmo processo já ratifica/homologa o acordo (ex.: 1002146-69.2025.5.02.0703),
  // suprime `pet_dir_acordo_ratificar` para executar apenas a Sentença de homologação de acordo.
  const REGRAS_HOMOLOGACAO_ACORDO_IDS = new Set([
    'pet_dir_ratificacao_acordo_hte',
    'pet_dir_ratificacao_acordo',
    'pet_analise_acordo_padrao_hte',
    'pet_analise_acordo_padrao',
    'pet_dir_transacao_extrajud',
    'pet_analise_transacao_extrajud',
    'pet_dir_acordo_parcial',
    'pet_analise_acordo_parcial',
  ]);
  const temHomologacaoAcordo = matches.some((m) => REGRAS_HOMOLOGACAO_ACORDO_IDS.has(m.regra.id));
  const matchesEfetivos = temHomologacaoAcordo
    ? matches.filter((m) => m.regra.id !== 'pet_dir_acordo_ratificar')
    : matches;

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const acoesExecutadasLista: AcaoRegraPeticao[] = [];
  const resultadosAcoes: ResultadoAcaoPeticaoExecutada[] = [];
  const assinaturasExecutadas = new Set<string>();
  let teveAtoJudicial = false;

  for (const m of matchesEfetivos) {
    const somenteApagar = ehRegraSomenteApagarPeticao(m.regra);
    if (somenteApagar) {
      // Separação mantida no grupo/regra Apagar, mas sem criar GIGS "Apagar" por enquanto
      // (inclusive se houver regra legada em storage ainda apontando para btnGigs('Apagar')).
      continue;
    }
    const acoesRegra = m.regra.acoes.filter((a) => !ehAcaoSomenteApagar(a)).map((a) => ({ ...a }));
    if (acoesRegra.length === 0) {
      // Regra ignorar/manual (ex.: Embargos de Declaração, Contraminuta de AI)
      continue;
    }
    for (const acao of acoesRegra) {
      const sig = assinaturaAcaoPeticao(acao, m.leitura);
      if (assinaturasExecutadas.has(sig)) {
        continue;
      }
      acoesExecutadasLista.push(acao);
      card?.setEtapa('execucao', 'executando', `Executando: ${acao.nome}`);
      try {
        const r = await executarAcao(acao, {
          idProcesso,
          leitura: m.leitura,
          anexarNaMinuta: teveAtoJudicial,
        });
        resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: true, resultado: r });
        assinaturasExecutadas.add(sig);
        if (ehAcaoJudicialPeticao(acao, r)) {
          teveAtoJudicial = true;
        }
      } catch (err) {
        const msgErr = err instanceof Error ? err.message : String(err);
        resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: false, erro: msgErr });
      }
    }
  }

  const principal = matches[0]!;
  const qtdOk = resultadosAcoes.filter((r) => r.ok).length;
  const todasOk = resultadosAcoes.every((r) => r.ok);
  const nomesRegras = Array.from(new Set(matches.map((m) => m.regra.nome))).join(' + ');
  const resumoFinal =
    `📄 [Petição → ${nomesRegras}] ${principal.leitura.resumo}` +
    (acoesExecutadasLista.length
      ? ` | Ações (${qtdOk}/${acoesExecutadasLista.length}): ${acoesExecutadasLista.map((a) => a.nome).join(' → ')}`
      : '');

  if (card) {
    if (acoesExecutadasLista.length === 0) {
      card.setEtapa('execucao', 'ignorado', 'Regra sem ação automática (apagar/skip)');
    } else if (todasOk) {
      card.setEtapa('execucao', 'concluido', `${qtdOk}/${acoesExecutadasLista.length} ação(ões) concluída(s)`);
    } else {
      card.setEtapa(
        'execucao',
        'erro',
        resultadosAcoes.find((r) => !r.ok)?.erro ?? 'Falha ao executar ação',
      );
    }
    encerrarCard(todasOk, todasOk ? `Concluído: ${nomesRegras}` : `Falha: ${resultadosAcoes.find((r) => !r.ok)?.erro ?? nomesRegras}`);
  } else if (typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: todasOk ? 'sucesso' : 'aviso', duracaoMs: 5200 });
  }

  return {
    ok: todasOk,
    executada: resultadosAcoes.some((r) => r.ok) || acoesExecutadasLista.length === 0,
    casou: true,
    regra: principal.regra,
    acoes: acoesExecutadasLista,
    resultadosAcoes,
    leitura: principal.leitura,
    erro: todasOk ? undefined : resultadosAcoes.find((r) => !r.ok)?.erro,
    resumo: resumoFinal,
  };
}

/**
 * Verifica quais ações de uma regra de Petição não têm botão correspondente no catálogo atual do usuário.
 */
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

export {
  abrirModalGerenciarPeticao,
  abrirSubModalEditarRegraPeticao,
  type AbrirModalGerenciarPeticaoOptions,
} from './modal-ui';
