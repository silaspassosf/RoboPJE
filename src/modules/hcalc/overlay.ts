// Overlay lateral completo de Homologação de Cálculos (HCalc).
// Portado de 88c540e:Script/calc/BASE/hcalc-overlay*.js (draft, partes, depósitos, responsabilidades, decisão).

import { limparHtmlParaTexto } from '@/core/docs/leitor-pdf-doc';
import { copiarParaClipboard, obterPageWin } from '@/core/gm/sandbox';
import { PjeApiClient, extrairIdProcessoDaUrl, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import { extrairLista, obterDadosProcesso } from '@/pje-api/processo';
import { criarOverlayLateral, injetarEstiloUnico } from '@/ui/dialog-kit';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import {
  type ContextoPartesHcalc,
  type ResumoPlanilhaHcalc,
  formatarMoedaBr,
  parseMoedaBr,
} from './parser';
import {
  type ResultadoExtracaoPlanilhaPdf,
  abrirDialogCarregarPlanilha,
  lerDocumentoAtivoHcalcApi,
} from './pdf-reader';
import {
  type DadosPrepHcalc,
  type DocumentoTimelineHcalc,
  obterCustasSentencaPrepHcalc,
  prepararDadosProcessoHcalc,
} from './prep';

export const HCALC_OVERLAY_ID = 'robopje-hcalc-overlay';
export const HCALC_DRAFT_PREFIX = 'hcalc-overlay-draft:';

const CSS_HCALC_OVERLAY = `
#${HCALC_OVERLAY_ID} {
  height: 100vh;
  color: #0f172a;
  border-left: 2px solid #6d28d9 !important;
  box-shadow: -12px 0 36px rgba(15, 23, 42, 0.32) !important;
  font-size: 12px;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card {
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card:hover {
  background: #f0f9ff;
  border-color: #3b82f6;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexos {
  margin-top: 6px;
  padding-top: 5px;
  border-top: 1px solid #e2e8f0;
  display: none;
  flex-direction: column;
  gap: 4px;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-card.expandido .hcalc-rec-anexos {
  display: flex;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexo-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 5px;
  border-radius: 4px;
  cursor: pointer;
}
#${HCALC_OVERLAY_ID} .hcalc-rec-anexo-item:hover {
  background: #e0f2fe;
}
`;

export interface PlanilhaCarregadaHcalc {
  id: string;
  label: string;
  resumo: ResumoPlanilhaHcalc;
  viaOcr?: boolean;
}

export interface DepositoRecursalItemHcalc {
  id: string;
  tipo: 'bb' | 'sif' | 'garantia';
  depositante: string;
  idGuia: string;
  principal: boolean;
  liberacao: 'reclamante' | 'detalhada' | 'manter';
}

export interface PagamentoAntecipadoItemHcalc {
  id: string;
  idDeposito: string;
  tipoLib: 'nenhum' | 'remanescente' | 'devolucao';
  remValor: string;
  remTitulo: string;
  devValor: string;
}

export interface ParteIntimacaoHcalc {
  nome: string;
  principal: boolean;
  modo: 'diario' | 'edital' | 'oficial';
  recJudicial: boolean;
}

export interface DepositoCumprimentoItemHcalc {
  id: string;
  tipo: 'bb' | 'sif' | 'garantia';
  parte: string;
  transferido: boolean;
  idTransferencia: string;
  liberacao: 'direta' | 'detalhada';
}

export interface ProcessoRelacionadoHcalc {
  id: string;
  numero: string;
  descricaoAssunto: string;
  autuadoEm: string;
  faseProcessual: string;
  descricaoOrgaoJulgador: string;
}

export interface AnexoRecursoHcalc {
  id: string;
  uid: string;
  tipo: 'Depósito' | 'Garantia' | 'Custas' | 'Anexo';
  texto: string;
}

export interface ResponsabilidadeExtraHcalc {
  nome: string;
  tipo: 'solidaria' | 'subsidiaria';
  periodoTipo: 'integral' | 'diverso';
  periodoTexto: string;
  idPlanilha: string;
}

export interface EstadoOverlayHcalc {
  idProcesso: string;
  savedAt: string;
  planilhaAtivaId: string;
  planilhas: PlanilhaCarregadaHcalc[];
  // Cumprimento de Sentença
  cumprimentoSentenca: boolean;
  cumprimentoDepositosAtivo: boolean;
  cumprimentoDepositos: DepositoCumprimentoItemHcalc[];
  processoPrincipalId: string;
  // Cabeçalho / Planilha
  idPlanilha: string;
  dataAtualizacao: string;
  periodoCalculo: string;
  autoria: 'autor' | 'reclamada' | 'perito';
  concordancia: 'tacita' | 'expressa' | 'ambas';
  esclarecimentosAtivo: boolean;
  esclarecimentosId: string;
  origemCalculo: 'pjecalc' | 'planilha';
  arquivoPjcAnexado: boolean;
  indice: 'lei14905' | 'adc58' | 'tr';
  dataIngresso: string;
  // Valores
  verbas: string;
  fgtsSeparado: boolean;
  fgts: string;
  fgtsTipo: 'devido' | 'depositado';
  fgtsAlvaraImotivada: boolean;
  // INSS / IRRF
  ignorarInss: boolean;
  inssTotal: string;
  inssAutor: string;
  irrfTipo: 'isento' | 'tributavel';
  irrfBase: string;
  irrfMeses: string;
  // Honorários advocatícios
  honAutor: string;
  semHonReu: boolean;
  honReuTipo: 'valor' | 'percentual';
  honReuValor: string;
  honReuPerc: string;
  honReuSuspensiva: boolean;
  // Peritos
  peritoContabilNome: string;
  peritoContabilValor: string;
  peritoConhAtivo: boolean;
  peritoConhNomes: string;
  peritoConhTipoPag: 'reclamada' | 'trt';
  peritoConhValor: string;
  peritoConhData: string;
  // Custas
  custasStatus: 'devidas' | 'pagas' | 'recurso' | 'isentas';
  custasValor: string;
  custasOrigem: 'planilha' | 'sentenca' | 'acordao';
  custasData: string;
  custasAcordaoId: string;
  // Responsabilidades
  tipoResponsabilidade: 'unica' | 'solidarias' | 'subsidiarias';
  recJudicialUnica: boolean;
  responsabilidadesExtras: ResponsabilidadeExtraHcalc[];
  // Partes & Intimações / Editais
  intimacoes: ParteIntimacaoHcalc[];
  // Depósitos & Pagamentos
  depositosAtivo: boolean;
  depositos: DepositoRecursalItemHcalc[];
  pagamentosAtivo: boolean;
  pagamentos: PagamentoAntecipadoItemHcalc[];
}

function bold(texto: string): string {
  return `<strong>${escapeHtml(texto)}</strong>`;
}

function sublinhado(texto: string): string {
  return `<u>${escapeHtml(texto)}</u>`;
}

function formatarListaPt(itens: string[]): string {
  const limpos = itens.map((i) => i.trim()).filter(Boolean);
  if (limpos.length === 0) return '';
  if (limpos.length === 1) return limpos[0]!;
  if (limpos.length === 2) return `${limpos[0]} e ${limpos[1]}`;
  return `${limpos.slice(0, -1).join(', ')} e ${limpos[limpos.length - 1]}`;
}

function normalizarMoedaTexto(val: string): string {
  const limpo = String(val || '').trim();
  if (!limpo || limpo === '[VALOR]') return limpo || '[VALOR]';
  const num = parseMoedaBr(limpo);
  if (num === 0 && !/^\s*0/.test(limpo)) return limpo;
  return `R$ ${formatarMoedaBr(num)}`;
}

function chaveDraftHcalc(idProc: string | number): string {
  const limpo = String(idProc || '').trim() || 'global';
  return `${HCALC_DRAFT_PREFIX}${limpo}`;
}

function sanitizarEstadoRascunho(raw: unknown): EstadoOverlayHcalc | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = { ...(raw as Record<string, unknown>) };
  // Flag legada removida (Item 3): nunca ignorar honorários do autor, mesmo em rascunhos antigos.
  delete obj.ignorarHonAutor;
  if (typeof obj.cumprimentoSentenca !== 'boolean') {
    obj.cumprimentoSentenca = false;
  }
  if (typeof obj.cumprimentoDepositosAtivo !== 'boolean') {
    obj.cumprimentoDepositosAtivo = true;
  }
  if (!Array.isArray(obj.cumprimentoDepositos)) {
    obj.cumprimentoDepositos = [];
  }
  if (typeof obj.processoPrincipalId !== 'string') {
    obj.processoPrincipalId = '';
  }
  return obj as unknown as EstadoOverlayHcalc;
}

/**
 * Carrega o rascunho salvo em `localStorage('hcalc-overlay-draft:' + idProc)`.
 */
export function carregarRascunhoHcalc(idProc: string | number): EstadoOverlayHcalc | null {
  try {
    const raw = globalThis.localStorage?.getItem(chaveDraftHcalc(idProc));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizarEstadoRascunho(parsed);
  } catch {
    return null;
  }
}

/**
 * Persiste o rascunho em `localStorage('hcalc-overlay-draft:' + idProc)`,
 * mantendo no máximo 2 rascunhos de processos distintos (evicção igual ao 88c540e).
 */
export function salvarRascunhoHcalc(
  idProc: string | number,
  estado: EstadoOverlayHcalc,
): void {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    const currentKey = chaveDraftHcalc(idProc);

    const existing: Array<{ key: string; savedAt: number }> = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith(HCALC_DRAFT_PREFIX)) continue;
      try {
        const val = JSON.parse(ls.getItem(k) || 'null') as { savedAt?: string } | null;
        existing.push({
          key: k,
          savedAt: val?.savedAt ? new Date(val.savedAt).getTime() : 0,
        });
      } catch {
        existing.push({ key: k, savedAt: 0 });
      }
    }

    const hasCurrent = existing.some((e) => e.key === currentKey);
    if (!hasCurrent && existing.length >= 2) {
      existing.sort((a, b) => a.savedAt - b.savedAt);
      const remover = existing.length - 1;
      for (let j = 0; j < remover; j++) {
        const alvo = existing[j];
        if (alvo) ls.removeItem(alvo.key);
      }
    }

    ls.setItem(
      currentKey,
      JSON.stringify({
        ...estado,
        idProcesso: String(idProc),
        savedAt: new Date().toISOString(),
      }),
    );
  } catch (err) {
    console.warn('[RoboPJE][hcalc] Falha ao salvar rascunho:', err);
  }
}

/**
 * Remove o rascunho salvo do processo (ou todos os rascunhos HCalc se `idProc` for omitido).
 */
export function limparRascunhoHcalc(idProc?: string | number | null): void {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    if (idProc !== undefined && idProc !== null && String(idProc).trim()) {
      ls.removeItem(chaveDraftHcalc(idProc));
      return;
    }
    const chaves: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith(HCALC_DRAFT_PREFIX)) chaves.push(k);
    }
    chaves.forEach((k) => ls.removeItem(k));
  } catch (err) {
    console.warn('[RoboPJE][hcalc] Falha ao limpar rascunho:', err);
  }
}

/**
 * Constrói o estado inicial do overlay combinando dados da preparação (`prep.ts`) e planilha parseada (`parser.ts`).
 */
export function criarEstadoInicialOverlayHcalc(
  idProcesso: number | string,
  prep: DadosPrepHcalc | null,
  extracao?: ResultadoExtracaoPlanilhaPdf | null,
): EstadoOverlayHcalc {
  const resumo = extracao?.resumo;
  const passivo = prep?.partes.passivo ?? [];
  const temEdital = (prep?.documentos.editais.length ?? 0) > 0;
  const peritoLiq = prep?.peritosLiquidacao[0];
  const peritosConh = prep?.peritosConhecimento ?? [];

  const planilhas: PlanilhaCarregadaHcalc[] = resumo
    ? [
        {
          id: resumo.idPlanilha || extracao?.idArquivo || 'planilha-1',
          label: `#${resumo.idPlanilha || extracao?.idArquivo || '1'} (${resumo.dataAtualizacao || 's/ data'})`,
          resumo,
          viaOcr: extracao?.viaOcr,
        },
      ]
    : [];

  // Extrai depósitos e apólices de seguro garantia anexados aos recursos de reclamadas ATIVAS
  // (recursos marcados como parteInativa ficam apenas nos atalhos e não vão para Depósitos Recursais)
  const depositosDeRecursos: DepositoRecursalItemHcalc[] = [];
  const recursosCandidatos = (prep?.atalhos.recursosComAnexos ?? []).filter(
    (r) => !r.parteInativa && r.polo === 'PASSIVO' && r.anexos.length > 0,
  );

  for (const [rIdx, rec] of recursosCandidatos.entries()) {
    const depNome = rec.depositante || passivo[0]?.nome || '';

    const anexosDeposito = rec.anexos.filter((a) => a.tipo === 'Depósito');
    for (const [aIdx, an] of anexosDeposito.entries()) {
      const norm = normalizarTexto(an.titulo);
      depositosDeRecursos.push({
        id: `dep-rec-${rIdx}-${aIdx}`,
        tipo: norm.includes('sif') || norm.includes('caixa') ? 'sif' : 'bb',
        depositante: depNome,
        idGuia: an.uid || an.id || '',
        principal: true,
        liberacao: 'reclamante',
      });
    }

    const anexosGarantia = rec.anexos.filter((a) => a.tipo === 'Garantia');
    if (anexosGarantia.length > 0) {
      // Prioriza a apólice principal (evita duplicar com certidão SUSEP/registro do mesmo recurso)
      const principalGarantia =
        anexosGarantia.find((a) => {
          const norm = normalizarTexto(a.titulo);
          return (
            (norm.includes('apolice') || norm.includes('seguro') || norm.includes('garantia')) &&
            !norm.includes('certidao') &&
            !norm.includes('registro') &&
            !norm.includes('regularidade')
          );
        }) ??
        anexosGarantia.find((a) => {
          const norm = normalizarTexto(a.titulo);
          return !norm.includes('certidao') && !norm.includes('regularidade');
        }) ??
        anexosGarantia[0];

      if (principalGarantia) {
        depositosDeRecursos.push({
          id: `gar-rec-${rIdx}`,
          tipo: 'garantia',
          depositante: depNome,
          idGuia: principalGarantia.uid || principalGarantia.id || '',
          principal: true,
          liberacao: 'reclamante',
        });
      }
    }
  }

  // Depósitos Recursais só existem quando há recurso ATIVO da reclamada (polo passivo) com pelo
  // menos um indício de depósito/garantia na leitura dos anexos (`depositosDeRecursos`).
  // Recursos só do polo ativo ou sem indício nos anexos => nenhum depósito é pré-povoado.
  const depositosIniciais: DepositoRecursalItemHcalc[] =
    depositosDeRecursos.length === 0
      ? []
      : [
          ...(resumo?.depositos ?? []).map((d, idx) => ({
            id: `dep-res-${idx}`,
            tipo: (d.tipo === 'garantia' ? 'garantia' : 'bb') as 'bb' | 'sif' | 'garantia',
            depositante: passivo[0]?.nome || '',
            idGuia: d.idDocumento || '',
            principal: true,
            liberacao: 'reclamante' as const,
          })),
          ...depositosDeRecursos,
          ...(prep?.documentos.depositos ?? []).slice(0, 4).map((d, idx) => ({
            id: `dep-tl-${idx}`,
            tipo: (d.titulo.toLowerCase().includes('garantia')
              ? 'garantia'
              : d.titulo.toLowerCase().includes('sif') || d.titulo.toLowerCase().includes('caixa')
                ? 'sif'
                : 'bb') as 'bb' | 'sif' | 'garantia',
            depositante: passivo[0]?.nome || d.responsavel || '',
            idGuia: d.uid || d.id || '',
            principal: true,
            liberacao: 'reclamante' as const,
          })),
        ];

  // Deduplica depósitos pelo idGuia
  const depositosDedup: DepositoRecursalItemHcalc[] = [];
  const guiasVistas = new Set<string>();
  for (const dep of depositosIniciais) {
    const k = dep.idGuia || dep.id;
    if (dep.idGuia && guiasVistas.has(k)) continue;
    if (dep.idGuia) guiasVistas.add(k);
    depositosDedup.push(dep);
  }

  const pericialPlanilhaLiq = resumo?.honorariosPericiais.find((h) => h.fase === 'liquidacao');
  const pericialPlanilhaConh = resumo?.honorariosPericiais.find((h) => h.fase === 'conhecimento');

  return {
    idProcesso: String(idProcesso),
    savedAt: new Date().toISOString(),
    planilhaAtivaId: planilhas[0]?.id ?? '',
    planilhas,
    cumprimentoSentenca: false,
    cumprimentoDepositosAtivo: false,
    cumprimentoDepositos: [],
    processoPrincipalId: '',
    idPlanilha: resumo?.idPlanilha || extracao?.idArquivo || '',
    dataAtualizacao: resumo?.dataAtualizacao || '',
    periodoCalculo: resumo?.periodoCalculo || '',
    autoria: peritoLiq || resumo?.esclarecimentos.encontrado ? 'perito' : 'autor',
    concordancia: 'tacita',
    esclarecimentosAtivo: Boolean(
      prep?.esclarecimentoPerito || resumo?.esclarecimentos.encontrado,
    ),
    esclarecimentosId:
      prep?.esclarecimentoPerito?.uid || resumo?.esclarecimentos.idPeca || '',
    origemCalculo: 'pjecalc',
    arquivoPjcAnexado: Boolean(prep?.temCalculoPje),
    indice: 'lei14905',
    dataIngresso: '',
    verbas: resumo?.verbas || '',
    fgtsSeparado: Boolean(resumo && resumo.fgtsValor > 0),
    fgts: resumo?.fgts || '0,00',
    fgtsTipo: 'devido',
    fgtsAlvaraImotivada: false,
    ignorarInss: Boolean(resumo && resumo.inssTotalValor <= 0),
    inssTotal: resumo?.inssTotal || '0,00',
    inssAutor: resumo?.inssAutor || '0,00',
    irrfTipo: resumo && !resumo.irrfIsento && resumo.irrfValor > 0 ? 'tributavel' : 'isento',
    irrfBase: resumo?.irrf || '0,00',
    irrfMeses: '',
    honAutor: resumo?.honAutor || '0,00',
    semHonReu: Boolean(!resumo || resumo.honReuValor <= 0),
    honReuTipo: 'valor',
    honReuValor: resumo?.honReu || '0,00',
    honReuPerc: '5%',
    honReuSuspensiva: true,
    peritoContabilNome: peritoLiq?.nome || pericialPlanilhaLiq?.nome || '',
    peritoContabilValor: pericialPlanilhaLiq?.valor || '',
    peritoConhAtivo: peritosConh.length > 0 || Boolean(pericialPlanilhaConh),
    peritoConhNomes:
      peritosConh.map((p) => p.nome).join(', ') || pericialPlanilhaConh?.nome || '',
    peritoConhTipoPag: pericialPlanilhaConh?.pagoPeloTrt ? 'trt' : 'reclamada',
    peritoConhValor: pericialPlanilhaConh?.valor || '',
    peritoConhData: resumo?.dataAtualizacao || prep?.sentencaPrincipal?.data || '',
    custasStatus: resumo && resumo.custasValor > 0 ? 'devidas' : 'isentas',
    custasValor: resumo?.custas || '0,00',
    custasOrigem: prep && prep.documentos.acordaos.length > 0 ? 'acordao' : 'sentenca',
    custasData:
      prep?.documentos.acordaos[0]?.data ||
      prep?.sentencaPrincipal?.data ||
      resumo?.dataAtualizacao ||
      '',
    custasAcordaoId: prep?.documentos.acordaos[0]?.uid || '',
    tipoResponsabilidade: passivo.length > 1 ? 'subsidiarias' : 'unica',
    recJudicialUnica: false,
    responsabilidadesExtras: passivo.slice(1).map((r) => ({
      nome: r.nome,
      tipo: 'subsidiaria',
      periodoTipo: 'integral',
      periodoTexto: '',
      idPlanilha: '',
    })),
    intimacoes: passivo.map((r, idx) => ({
      nome: r.nome,
      principal: idx === 0,
      modo: temEdital ? 'edital' : 'diario',
      recJudicial: false,
    })),
    depositosAtivo: depositosDedup.length > 0,
    depositos: depositosDedup,
    pagamentosAtivo: false,
    pagamentos: [],
  };
}

/**
 * Gera a minuta HTML completa da decisão de homologação de cálculos com todos os blocos jurídicos
 * de `88c540e:Script/calc/BASE/hcalc-overlay-decisao.js` + `hcalc-overlay-responsabilidades.js`.
 */
export function gerarMinutaDecisaoHcalc(estado: EstadoOverlayHcalc): string {
  const pStyle = 'style="text-align:justify; text-indent: 4.5cm; font-size:12pt;"';
  const p = (html: string) => `<p ${pStyle}>${html}</p>`;
  const blocos: string[] = [];

  const idRef = estado.idPlanilha.trim() || '[ID DA PLANILHA]';
  const valData = estado.dataAtualizacao.trim() || '[DATA]';
  const valCredito = estado.verbas.trim() || '[VALOR]';
  const valFgts = estado.fgts.trim() || '[VALOR FGTS]';
  const passivoTotal = estado.intimacoes.length;
  const primeiraReclamada = estado.intimacoes[0]?.nome || '';

  const autoriaRotulo =
    estado.autoria === 'reclamada'
      ? 'Reclamada'
      : estado.autoria === 'perito'
        ? 'Perito'
        : 'Reclamante';

  blocos.push(p('Vistos.'));

  // 1. Introdução / Concordância / Esclarecimentos + Principal + FGTS + Índice
  let intro = '';
  if (estado.autoria === 'perito' && estado.esclarecimentosAtivo) {
    const idEsc = estado.esclarecimentosId.trim() || '[ID PEÇA]';
    intro += `As impugnações apresentadas já foram objeto de esclarecimentos pelo Sr. Perito sob o #${bold(idEsc)}, nada havendo a ser reparado no laudo. Portanto, HOMOLOGO os cálculos do expert (#${bold(idRef)}), `;
  } else {
    const tipoConc = estado.concordancia === 'expressa' ? 'expressa' : 'tácita';
    if (estado.autoria === 'reclamada') {
      intro += `Tendo em vista a concordância ${tipoConc} do(a) Reclamante, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else if (estado.concordancia === 'ambas') {
      intro += `Tendo em vista a concordância expressa da __ reclamada(s) e tácita da __ reclamada(s), HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else if (estado.autoria === 'perito') {
      intro += `Tendo em vista a concordância ${tipoConc} das partes, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else {
      const parteRec =
        passivoTotal > 1
          ? 'das reclamadas'
          : passivoTotal === 1
            ? 'da reclamada'
            : 'da(s) reclamada(s)';
      intro += `Tendo em vista a concordância ${tipoConc} ${parteRec}, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    }
  }

  if (estado.fgtsSeparado) {
    intro += `fixando o crédito do autor em ${bold(`R$ ${valCredito}`)} relativo ao principal, e ${bold(`R$ ${valFgts}`)} relativo ao ${bold('FGTS')} a ser recolhido em conta vinculada, para ${bold(valData)}. `;
  } else {
    intro += `fixando o crédito em ${bold(`R$ ${valCredito}`)}, referente ao valor principal, atualizado para ${bold(valData)}. `;
  }

  if (estado.indice === 'adc58') {
    intro +=
      'Atualização: pelo IPCA-E na fase pré-judicial e, a partir do ajuizamento da ação, pela taxa SELIC (art. 406 do Código Civil), conforme decisão do E. Supremo Tribunal Federal nas ADCs 58 e 59 e ADI 5867, de 18/12/2020.';
  } else if (estado.indice === 'tr') {
    const dtIng = estado.dataIngresso.trim() || '[DATA INGRESSO]';
    intro += `Atualização: pela TR/IPCA-E, conforme sentença transitada em julgado. Juros legais a partir de ${bold(dtIng)}.`;
  } else {
    intro +=
      'Atualização na forma da Lei 14.905/2024 e da decisão proferida pela SDI-1 do C. TST, ou seja, a correção monetária será feita pelo IPCA-E até a distribuição da ação; taxa Selic do ajuizamento até 29/08/2024, e, a partir de 30/08/2024, atualização pelo IPCA, com juros de mora correspondentes à diferença entre a SELIC e o IPCA, conforme o artigo 406 do Código Civil.';
  }

  if (estado.tipoResponsabilidade === 'subsidiarias' && primeiraReclamada) {
    intro += ` O crédito é devido pela 1ª reclamada, ${escapeHtml(primeiraReclamada)}.`;
  }
  blocos.push(p(intro));

  if (estado.fgtsTipo === 'depositado') {
    blocos.push(p('FGTS já depositado e guias apresentadas.'));
  }

  // 2. Honorários contábeis (logo após introdução)
  if (estado.peritoContabilNome.trim() && estado.peritoContabilValor.trim()) {
    blocos.push(
      p(
        `Honorários contábeis em favor de ${bold(estado.peritoContabilNome.trim())}, ora arbitrados em ${bold(normalizarMoedaTexto(estado.peritoContabilValor))}.`,
      ),
    );
  }

  // 3. Responsabilidades solidárias / subsidiárias
  if (estado.tipoResponsabilidade !== 'unica' && passivoTotal > 1) {
    const principais = estado.intimacoes
      .filter((i) => i.principal)
      .map((i) => i.nome);
    const extrasSol = estado.responsabilidadesExtras
      .filter((r) => r.tipo === 'solidaria')
      .map((r) => r.nome);
    const todasPrincipais = Array.from(
      new Set([...(principais.length ? principais : [primeiraReclamada]), ...extrasSol].filter(Boolean)),
    );
    const subsIntegrais = estado.responsabilidadesExtras
      .filter((r) => r.tipo === 'subsidiaria' && r.periodoTipo === 'integral')
      .map((r) => r.nome);
    const subsParciais = estado.responsabilidadesExtras.filter(
      (r) => r.tipo === 'subsidiaria' && r.periodoTipo === 'diverso',
    );

    if (todasPrincipais.length > 0) {
      blocos.push(
        p(
          `São devedoras principais/solidárias: ${escapeHtml(formatarListaPt(todasPrincipais))}. Portanto, apenas estas respondem pelo montante neste ato.`,
        ),
      );
    }
    if (subsIntegrais.length > 0) {
      blocos.push(
        p(
          `São devedoras subsidiárias pelo período integral do contrato: ${escapeHtml(formatarListaPt(subsIntegrais))}.`,
        ),
      );
    }
    if (subsParciais.length > 0) {
      const desc = subsParciais
        .map((s) => {
          const per = s.periodoTexto ? ` (${s.periodoTexto})` : '';
          const plan = s.idPlanilha ? ` — planilha #${s.idPlanilha}` : '';
          return `${s.nome}${per}${plan}`;
        })
        .join('; ');
      blocos.push(
        p(`São devedoras subsidiárias por período parcial do contrato: ${escapeHtml(desc)}.`),
      );
    }
  }

  // 4. Alvará FGTS e arquivo .PJC
  if (estado.fgtsSeparado && estado.fgtsAlvaraImotivada) {
    blocos.push(
      p(
        'Após o recolhimento do FGTS pela reclamada, deverá a Secretaria providenciar a liberação ao autor, por meio de expedição de alvará, ante o término do contrato de forma imotivada.',
      ),
    );
  }
  if (estado.origemCalculo === 'pjecalc' && !estado.arquivoPjcAnexado) {
    blocos.push(
      p(
        `Considerando a ausência do arquivo de origem, <u>deverá a parte apresentar novamente a planilha ora homologada, acompanhada obrigatoriamente do respectivo arquivo ${bold('.PJC')} no prazo de 05 dias</u>.`,
      ),
    );
  }

  // 5. Contribuições Previdenciárias (INSS) + DCTF-Web / e-Social
  const inssTotNum = parseMoedaBr(estado.inssTotal);
  const inssAutNum = parseMoedaBr(estado.inssAutor);
  const inssRecNum =
    estado.origemCalculo === 'pjecalc'
      ? Math.max(0, Number((inssTotNum - inssAutNum).toFixed(2)))
      : inssTotNum;

  if (estado.ignorarInss || (inssTotNum <= 0 && inssAutNum <= 0)) {
    blocos.push(p('Pela natureza do crédito, não há contribuições previdenciárias devidas.'));
  } else {
    blocos.push(
      p(
        `A reclamada deverá pagar o valor de sua cota-parte no INSS, a saber, ${bold(`R$ ${formatarMoedaBr(inssRecNum)}`)}, para ${bold(valData)}.`,
      ),
    );
    blocos.push(
      p(
        `Desde já, ficam autorizados os descontos previdenciários (cota do reclamante) ora fixados em ${bold(`R$ ${formatarMoedaBr(inssAutNum)}`)}, para ${bold(valData)}, devendo, para as retenções, serem observados os termos da Súmula 368, C. TST e da Instrução Normativa RFB nº 1.500, de 29/10/2014.`,
      ),
    );
    blocos.push(
      p(
        'Os valores relativos às contribuições previdenciárias devidas em decorrência de decisões proferidas pela Justiça do Trabalho a partir de 1º de outubro de 2023, inclusive acordos homologados, devem ser recolhidos pelo(a) reclamado(a) por meio da DCTF-Web, depois de serem informados os dados da reclamatória trabalhista no e-Social. Atente-se que os registros no e-Social serão feitos por meio dos eventos: "S-2500 - Processos Trabalhistas" e "S-2501 - Informações de Tributos Decorrentes de Processo Trabalhista".',
      ),
    );
    blocos.push(
      p(
        'Nos casos em que os recolhimentos forem efetuados diretamente pela Justiça do Trabalho, o reclamado deverá enviar através do e-Social somente o evento "S-2500 – Processos Trabalhistas".',
      ),
    );
  }

  // 6. Imposto de Renda (IRRF)
  if (estado.irrfTipo === 'isento') {
    blocos.push(p('Não há deduções fiscais cabíveis.'));
  } else {
    const vBase = estado.irrfBase.trim() || '[VALOR]';
    if (estado.origemCalculo === 'pjecalc') {
      const vMes = estado.irrfMeses.trim() || '[X]';
      blocos.push(
        p(
          `Ficam autorizados os descontos fiscais, calculados sobre as verbas tributáveis (${bold(`R$ ${vBase}`)}), pelo período de ${bold(`${vMes} meses`)}.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Para as deduções fiscais de Imposto de Renda, fixadas em ${bold(`R$ ${vBase}`)} para ${bold(valData)}, observem-se a Súmula 368 do TST e IN RFB 1500/2014.`,
        ),
      );
    }
  }

  // 7. Honorários Advocatícios (Autor e Réu)
  blocos.push(
    p(
      `Honorários advocatícios sucumbenciais pela reclamada, no importe de ${bold(normalizarMoedaTexto(estado.honAutor))}, para ${bold(valData)}.`,
    ),
  );
  if (estado.semHonReu) {
    blocos.push(p('Não foram arbitrados honorários ao advogado do réu.'));
  } else if (estado.honReuTipo === 'percentual') {
    const perc = estado.honReuPerc.trim() || '5%';
    if (estado.honReuSuspensiva) {
      blocos.push(
        p(
          `Honorários advocatícios pela reclamante sob condição suspensiva, na ordem de ${bold(perc)}, diante da gratuidade deferida.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Honorários advocatícios sucumbenciais em favor da reclamada na ordem de ${bold(perc)}, a serem descontados do crédito do autor.`,
        ),
      );
    }
  } else {
    const vHonR = normalizarMoedaTexto(estado.honReuValor);
    if (estado.honReuSuspensiva) {
      blocos.push(
        p(
          `Honorários advocatícios pela reclamante sob condição suspensiva, no importe de ${bold(vHonR)}, para ${bold(valData)}, diante da gratuidade deferida.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Honorários advocatícios sucumbenciais em favor da reclamada, no importe de ${bold(vHonR)}, para ${bold(valData)}, a serem descontados do crédito do autor.`,
        ),
      );
    }
  }

  // 8. Disposições Finais
  blocos.push(p('<strong>Disposições finais:</strong>'));

  // Peritos de conhecimento
  const nomesPeritosConh = estado.peritoConhNomes
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (estado.peritoConhAtivo && nomesPeritosConh.length > 0) {
    const vP = estado.peritoConhValor.trim() || '[VALOR/ID]';
    const dtP = estado.peritoConhData.trim() || valData;
    blocos.push(p('Honorários periciais da fase de conhecimento assim estabelecidos:'));
    for (const nomePerito of nomesPeritosConh) {
      if (estado.peritoConhTipoPag === 'trt') {
        blocos.push(
          p(
            `- Em favor de ${bold(nomePerito)}, pagos pelo TRT, considerando a sucumbência do autor no objeto da perícia (#${bold(vP)}).`,
          ),
        );
      } else {
        blocos.push(
          p(
            `- Em favor de ${bold(nomePerito)}, pagamento de ${bold(normalizarMoedaTexto(vP))} pela reclamada, para ${bold(dtP)}.`,
          ),
        );
      }
    }
  }

  // Recuperação Judicial / Custas
  const temRecJudicial =
    (passivoTotal <= 1 && estado.recJudicialUnica) ||
    estado.intimacoes.some((i) => i.recJudicial);
  const isUnicaRecJudicial = temRecJudicial && passivoTotal <= 1;

  if (estado.custasStatus === 'recurso') {
    blocos.push(p('Custas pagas no feito principal, em razão de recurso.'));
  } else if (estado.custasStatus === 'pagas') {
    blocos.push(p('Custas pagas em razão de recurso.'));
  } else if (estado.custasStatus === 'devidas') {
    const vC = estado.custasValor.trim();
    if (vC && vC !== '0,00' && vC !== '0') {
      const termoResp = isUnicaRecJudicial
        ? ', isentas, diante da recuperação judicial/falência,'
        : ' pela reclamada,';
      if (estado.custasOrigem === 'acordao') {
        const idTxt = estado.custasAcordaoId.trim() ? ` #${bold(estado.custasAcordaoId.trim())}` : '';
        const dtAc = estado.custasData.trim() || '[DATA ACÓRDÃO]';
        blocos.push(
          p(
            `Custas definidas em acórdão${idTxt}${termoResp} no valor de ${bold(`R$ ${vC}`)} para ${bold(dtAc)}.`,
          ),
        );
      } else {
        const dtCustas = estado.custasData.trim() || valData;
        blocos.push(p(`Custas de ${bold(`R$ ${vC}`)}${termoResp} para ${bold(dtCustas)}.`));
      }
    }
  }

  if (temRecJudicial && passivoTotal > 1) {
    blocos.push(
      p(
        'Considerando o notório estado de insolvência da devedora principal, direciono a execução neste ato.',
      ),
    );
  }

  // Helper interno para gerar bloco de liberação detalhada (usado por depósitos recursais e por cumprimento de sentença)
  const gerarBlocoLiberacaoDetalhada = (descricaoDepositoHtml: string) => {
    blocos.push(p(`Passo à liberação de valores conforme planilha #${bold(idRef)}:`));
    let numLib = 1;
    blocos.push(
      p(
        `${numLib++}) Libere-se ao reclamante ${descricaoDepositoHtml}, no valor de ${bold(`R$ ${valCredito}`)}, expedindo-se alvará eletrônico.`,
      ),
    );
    if (!estado.ignorarInss && inssTotNum > 0) {
      blocos.push(
        p(
          `${numLib++}) Proceda a Secretaria à transferência de valores ao órgão competente, via Siscondj, sendo: ${bold(`R$ ${formatarMoedaBr(inssAutNum)}`)} referente às contribuições previdenciárias parte empregado e ${bold(`R$ ${formatarMoedaBr(inssRecNum)}`)} no que concernem às contribuições patronais (total de ${bold(`R$ ${formatarMoedaBr(inssTotNum)}`)}).`,
        ),
      );
    }
    if (estado.peritoContabilNome.trim() && estado.peritoContabilValor.trim()) {
      blocos.push(
        p(
          `${numLib++}) Libere-se ao perito ${bold(estado.peritoContabilNome.trim())} seus honorários, no valor de ${bold(normalizarMoedaTexto(estado.peritoContabilValor))}.`,
        ),
      );
    }
    if (parseMoedaBr(estado.honAutor) > 0) {
      blocos.push(
        p(
          `${numLib++}) Libere-se ao patrono da parte autora seus honorários, no valor de ${bold(normalizarMoedaTexto(estado.honAutor))}.`,
        ),
      );
    }
  };

  // 9. Cumprimento de Sentença — Depósitos do feito principal já transferidos
  let houveLiberacaoDetalhada = false;
  let houveDepositoDireto = false;

  if (estado.cumprimentoSentenca && Array.isArray(estado.cumprimentoDepositos)) {
    const transferidos = estado.cumprimentoDepositos
      .filter((item) => item.transferido)
      .map((item) => {
        const ids = (item.idTransferencia || '[ID]')
          .split(/[,;\n]+/)
          .map((id) => id.trim())
          .filter(Boolean);
        return {
          ids: ids.length > 0 ? ids : ['[ID]'],
          liberacao: item.liberacao || 'direta',
        };
      });

    const idsTransferencia = transferidos.flatMap((item) => item.ids);
    if (idsTransferencia.length > 0) {
      const idsTexto =
        idsTransferencia.length === 1
          ? `id ${bold(idsTransferencia[0]!)}`
          : `ids ${formatarListaPt(idsTransferencia.map((id) => bold(id)))}`;
      blocos.push(p(`Depósitos recursais do feito principal já transferidos: ${idsTexto}.`));

      const transferidosDiretos = transferidos.filter((item) => item.liberacao === 'direta');
      if (transferidosDiretos.length > 0) {
        houveDepositoDireto = true;
        blocos.push(
          p('Libere-se o depósito recursal em favor do reclamante. Após, apure-se o remanescente devido.'),
        );
      }

      const transferidosDetalhados = transferidos.filter((item) => item.liberacao === 'detalhada');
      if (transferidosDetalhados.length > 0) {
        houveLiberacaoDetalhada = true;
        const idsDetalhados = transferidosDetalhados.flatMap((item) => item.ids);
        const rotuloDep =
          idsDetalhados.length > 1 ? 'os depósitos recursais' : 'o depósito recursal';
        gerarBlocoLiberacaoDetalhada(
          `${rotuloDep} transferidos (${idsDetalhados.map((id) => bold(id)).join(', ')})`,
        );
      }
    }
  }

  // 9B. Depósitos Recursais
  if (estado.depositosAtivo && estado.depositos.length > 0) {
    for (const dep of estado.depositos) {
      const bancoTxt =
        dep.tipo === 'bb'
          ? 'Banco do Brasil'
          : dep.tipo === 'sif'
            ? 'Caixa Econômica Federal (SIF)'
            : 'seguro garantia regular';
      const idGuiaTxt = dep.idGuia.trim() || '[ID]';
      const depNome = dep.depositante.trim() || primeiraReclamada || '[RECLAMADA]';

      if (dep.tipo === 'garantia') {
        blocos.push(
          p(
            `Há nos autos apólice de ${bancoTxt} (#${bold(idGuiaTxt)}) apresentada por ${bold(depNome)}.`,
          ),
        );
      } else if (dep.liberacao === 'detalhada') {
        houveLiberacaoDetalhada = true;
        gerarBlocoLiberacaoDetalhada(`o depósito recursal (${bancoTxt}, #${bold(idGuiaTxt)})`);
      } else if (dep.liberacao === 'reclamante' && dep.principal) {
        houveDepositoDireto = true;
        blocos.push(
          p(
            `Libere-se em favor do(a) reclamante o depósito recursal existente nos autos junto ao ${bancoTxt} (#${bold(idGuiaTxt)}), efetuado por ${bold(depNome)}. Após, apure-se o remanescente devido.`,
          ),
        );
      } else {
        blocos.push(
          p(
            `Mantenha-se nos autos o depósito recursal junto ao ${bancoTxt} (#${bold(idGuiaTxt)}), efetuado por ${bold(depNome)}, à disposição do Juízo.`,
          ),
        );
      }
    }
  }

  // 10. Pagamentos Antecipados
  if (estado.pagamentosAtivo && estado.pagamentos.length > 0) {
    for (const pag of estado.pagamentos) {
      const idDep = pag.idDeposito.trim() || '[ID DEPÓSITO]';
      if (pag.tipoLib === 'remanescente') {
        blocos.push(
          p(
            `Verifico depósito/pagamento antecipado (#${bold(idDep)}). Libere-se o valor remanescente de ${bold(normalizarMoedaTexto(pag.remValor))} a título de ${escapeHtml(pag.remTitulo || 'crédito remanescente')}.`,
          ),
        );
      } else if (pag.tipoLib === 'devolucao') {
        blocos.push(
          p(
            `Verifico depósito/pagamento antecipado (#${bold(idDep)}). Após quitação integral, devolva-se o saldo remanescente de ${bold(normalizarMoedaTexto(pag.devValor))} à reclamada depositante.`,
          ),
        );
      } else {
        blocos.push(p(`Considero o pagamento antecipado comprovado sob o #${bold(idDep)}.`));
      }
    }
  }

  // 11. Intimações das Reclamadas (Diário / Edital / Oficial)
  const intimar = estado.intimacoes.filter((i) => !i.recJudicial && (i.principal || estado.tipoResponsabilidade === 'solidarias'));
  const porDiario = intimar.filter((i) => i.modo === 'diario').map((i) => i.nome);
  const porEdital = intimar.filter((i) => i.modo === 'edital').map((i) => i.nome);
  const porOficial = intimar.filter((i) => i.modo === 'oficial').map((i) => i.nome);

  if (!houveLiberacaoDetalhada) {
    if (porDiario.length > 0) {
      const verboComAdv = porDiario.length > 1 ? 'Intimem-se as reclamadas' : 'Intime-se a reclamada';
      const patronoTxt = porDiario.length > 1 ? 'seus patronos' : 'seu patrono';
      const tipoValores = houveDepositoDireto ? 'valores remanescentes' : 'valores acima indicados';
      const verboPagamento = estado.cumprimentoSentenca ? 'para GARANTIR(em) os' : 'para que pague(m) os';
      const prefixo = houveDepositoDireto ? 'Após referida atualização, ' : '';
      blocos.push(
        p(
          `${prefixo}${verboComAdv} ${bold(formatarListaPt(porDiario))}, na pessoa de ${patronoTxt}, ${verboPagamento} ${tipoValores} em 15 dias, na forma do art. 523, caput, do CPC, sob pena de penhora.`,
        ),
      );
    }
    if (porEdital.length > 0) {
      const verboEdit = porEdital.length > 1 ? 'Citem-se as reclamadas' : 'Cite-se a reclamada';
      blocos.push(
        p(
          `${verboEdit} ${bold(formatarListaPt(porEdital))}, por ${bold('edital')}, para pagamento dos valores acima em 48 (quarenta e oito) horas, sob pena de penhora.`,
        ),
      );
    }
    if (porOficial.length > 0) {
      const verboMand = porOficial.length > 1 ? 'Intimem-se as reclamadas' : 'Intime-se a reclamada';
      blocos.push(
        p(
          `${verboMand} ${bold(formatarListaPt(porOficial))} para pagamento dos valores acima em 48 (quarenta e oito) horas, sob pena de penhora, expedindo-se o competente ${bold('mandado')}.`,
        ),
      );
    }
    blocos.push(
      p(
        sublinhado(
          'Ficam as partes cientes de que qualquer questionamento acerca desta decisão, salvo erro material, será apreciado após a garantia do juízo.',
        ),
      ),
    );
  }

  return blocos.join('');
}

async function copiarMinutaHtml(html: string): Promise<boolean> {
  if (!html) return false;
  return copiarParaClipboard({ texto: limparHtmlParaTexto(html), html });
}

function inserirHtmlNoEditorPje(html: string): boolean {
  const pageWin = obterPageWin<
    Window & {
      CKEDITOR?: {
        instances?: Record<
          string,
          { insertHtml?: (h: string) => void; setData?: (h: string) => void }
        >;
      };
    }
  >();

  // 1. CKEditor 4 (PJe clássico)
  const instances = pageWin.CKEDITOR?.instances;
  if (instances) {
    const primeira = Object.values(instances)[0];
    if (primeira?.insertHtml) {
      primeira.insertHtml(html);
      return true;
    }
    if (primeira?.setData) {
      primeira.setData(html);
      return true;
    }
  }

  // 2. CKEditor 5 / contenteditable no documento ou iframe
  const editavel = document.querySelector<HTMLElement>(
    '.ck-editor__editable[contenteditable="true"], [contenteditable="true"].cke_editable, [contenteditable="true"]',
  );
  if (editavel) {
    editavel.focus();
    const ok = document.execCommand('insertHTML', false, html);
    if (!ok) {
      editavel.innerHTML = `${editavel.innerHTML}${html}`;
      editavel.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  }

  const iframe = document.querySelector<HTMLIFrameElement>(
    'iframe.cke_wysiwyg_frame, iframe[title*="Editor"]',
  );
  if (iframe?.contentDocument?.body) {
    iframe.contentDocument.body.innerHTML = `${iframe.contentDocument.body.innerHTML}${html}`;
    return true;
  }

  return false;
}

function baixarHtmlMinuta(html: string, idProc: string): void {
  const completo = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Homologação #${escapeHtml(idProc)}</title></head><body>${html}</body></html>`;
  const blob = new Blob([completo], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `homologacao_${idProc || 'calculos'}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==========================================
// HELPERS DE ATALHOS (SENTENÇA / ACÓRDÃO / RECURSOS) E TIMELINE
// ==========================================

const CNJ_REGEX = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

function formatarDataSimples(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso?.[1] && mIso[2] && mIso[3]) return `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
  const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) return mBr[0];
  return s;
}

export function montarUrlDocumentoPje(
  idProcesso: string | number,
  uid?: string | null,
): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pje.trt2.jus.br';
  const base = `${origin}/pjekz/processo/${encodeURIComponent(String(idProcesso))}/detalhe`;
  const docId = String(uid || '').trim();
  return docId ? `${base}?documentoId=${encodeURIComponent(docId)}` : base;
}

export function encontrarItemTimelineDom(uid: string): HTMLElement | null {
  if (typeof document === 'undefined' || !uid) return null;
  const alvo = String(uid).trim();
  if (!alvo) return null;

  const direto = document.querySelector<HTMLElement>(
    `[data-id-documento="${alvo}"], [data-uid-documento="${alvo}"]`,
  );
  if (direto) {
    return (
      direto.closest<HTMLElement>('li.tl-item-container, .tl-item-container, mat-list-item') ??
      direto
    );
  }

  const itens = document.querySelectorAll<HTMLElement>(
    'li.tl-item-container, .tl-item-container, pje-timeline-item, mat-list-item',
  );
  for (const item of itens) {
    const link = item.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
    const txt = (link?.textContent || item.textContent || '').trim();
    const m = txt.match(/\s-\s([A-Za-z0-9]+)$/);
    if (m?.[1] === alvo || (link && txt.includes(alvo))) {
      return item;
    }
  }
  return null;
}

async function expandirAnexosTimelineDom(container: HTMLElement): Promise<boolean> {
  try {
    const anexosRoot = container.querySelector('pje-timeline-anexos');
    if (!anexosRoot) return false;
    const toggle = anexosRoot.querySelector<HTMLElement>('div[name="mostrarOuOcultarAnexos"]');
    if (!toggle) return false;
    if (toggle.getAttribute('aria-pressed') === 'true') return true;
    toggle.click();
    await new Promise((r) => window.setTimeout(r, 400));
    return true;
  } catch {
    return false;
  }
}

export async function destacarElementoNaTimelineDom(
  uid: string,
  opts: {
    idProcessoFallback?: string | number;
    clicarDocumento?: boolean;
    clicarAnexoUid?: string;
    clicarAnexoIdx?: number;
  } = {},
): Promise<boolean> {
  const container = encontrarItemTimelineDom(uid);
  if (!container) {
    if (opts.idProcessoFallback) {
      const targetUid = opts.clicarAnexoUid || uid;
      const url = montarUrlDocumentoPje(opts.idProcessoFallback, targetUid);
      window.open(url, '_blank', 'noopener');
      mostrarToast('ℹ️ Documento não visível na timeline atual — aberto em nova aba.', {
        tipo: 'info',
      });
    }
    return false;
  }

  try {
    container.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const orig = {
      border: container.style.border,
      background: container.style.background,
      transition: container.style.transition,
    };
    container.style.transition = 'all 0.3s ease';
    container.style.border = '2px solid #fbbf24';
    container.style.background = '#fffbeb';

    window.setTimeout(() => {
      container.style.transition = 'all 0.5s ease';
      container.style.border = orig.border;
      container.style.background = orig.background;
      window.setTimeout(() => {
        container.style.transition = orig.transition;
      }, 500);
    }, 3000);

    if (opts.clicarAnexoUid || opts.clicarAnexoIdx !== undefined) {
      await expandirAnexosTimelineDom(container);
      const links = Array.from(
        container.querySelectorAll<HTMLElement>('a.tl-documento[id^="anexo_"]'),
      );
      const alvo =
        (opts.clicarAnexoUid
          ? links.find((l) => (l.textContent || '').includes(opts.clicarAnexoUid!))
          : undefined) ||
        (opts.clicarAnexoIdx !== undefined ? links[opts.clicarAnexoIdx] : undefined) ||
        links[0];
      if (alvo) {
        alvo.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    } else if (opts.clicarDocumento) {
      const docLink = container.querySelector<HTMLElement>('a.tl-documento:not([target="_blank"])');
      if (docLink) {
        docLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
      window.setTimeout(() => {
        void expandirAnexosTimelineDom(container);
      }, 450);
    } else {
      window.setTimeout(() => {
        void expandirAnexosTimelineDom(container);
      }, 450);
    }
    return true;
  } catch {
    return false;
  }
}

export function extrairAnexosDeDocumento(doc: DocumentoTimelineHcalc): AnexoRecursoHcalc[] {
  const rawAnexos =
    ((doc as unknown as { anexos?: unknown[] }).anexos ??
      (doc.bruto?.anexos as unknown[] | undefined)) ||
    [];
  if (!Array.isArray(rawAnexos)) return [];

  return rawAnexos
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
    .map((a) => {
      const id = String(a.id ?? a.idDocumento ?? '').trim();
      const uid = String(a.idUnicoDocumento ?? a.codigoDocumento ?? a.uid ?? id).trim();
      const texto = String(a.titulo ?? a.descricao ?? a.tipo ?? a.nome ?? '').trim();
      const norm = normalizarTexto(`${texto} ${String(a.tipo ?? '')}`);
      let tipo: AnexoRecursoHcalc['tipo'] = 'Anexo';
      if (norm.includes('seguro garantia') || norm.includes('apolice') || norm.includes('garantia')) {
        tipo = 'Garantia';
      } else if (
        norm.includes('deposito') ||
        norm.includes('guia') ||
        norm.includes('siscondj') ||
        norm.includes('comprovante')
      ) {
        tipo = 'Depósito';
      } else if (norm.includes('custa') || norm.includes('gru') || norm.includes('darf')) {
        tipo = 'Custas';
      }
      return { id: id || uid, uid: uid || id, tipo, texto: texto || tipo };
    });
}

function extrairSiglaRecurso(doc: DocumentoTimelineHcalc): string {
  const norm = normalizarTexto(`${doc.titulo} ${doc.tipo}`);
  if (norm.includes('recurso ordinario')) return 'RO';
  if (norm.includes('recurso de revista')) return 'RR';
  if (norm.includes('agravo de peticao')) return 'AP';
  if (norm.includes('agravo de instrumento')) return 'AI';
  if (norm.includes('embargos')) return 'ED';
  if (norm.includes('seguro garantia')) return 'GAR';
  if (norm.includes('deposito') || norm.includes('guia') || norm.includes('siscondj')) return 'DEP';
  return 'REC';
}

function inferirPoloCurto(doc: DocumentoTimelineHcalc): 'PASSIVO' | 'ATIVO' | '' {
  const p = normalizarTexto(doc.tipoPolo);
  if (p.includes('passiv') || p.includes('reu') || p.includes('reclamad')) return 'PASSIVO';
  if (p.includes('ativ') || p.includes('autor') || p.includes('reclamant')) return 'ATIVO';
  return '';
}

function renderizarCardsRecursosHtml(
  docs: DocumentoTimelineHcalc[],
  opts: { idProcesso: string | number; externo: boolean; titulo: string },
): string {
  if (!docs || docs.length === 0) return '';
  const corBadge: Record<AnexoRecursoHcalc['tipo'], string> = {
    Depósito: '#10b981',
    Garantia: '#f59e0b',
    Custas: '#ef4444',
    Anexo: '#6b7280',
  };

  const cardsHtml = docs
    .map((doc) => {
      const uid = doc.uid || doc.id;
      const sigla = extrairSiglaRecurso(doc);
      const polo =
        doc.poloResolvido === 'PASSIVO' || doc.poloResolvido === 'ATIVO'
          ? doc.poloResolvido
          : inferirPoloCurto(doc);
      const parteInativa = Boolean(doc.parteInativa);
      const nomeExibicaoBase = doc.depositante || doc.responsavel || doc.titulo || 'Parte não identificada';
      const nomeExibicao = parteInativa ? `${nomeExibicaoBase} (parte inativa)` : nomeExibicaoBase;
      const anexos = extrairAnexosDeDocumento(doc);
      const anexosHtml =
        anexos.length > 0
          ? `<div class="hcalc-rec-anexos">${anexos
              .map(
                (ax, axIdx) => `
                  <div class="hcalc-rec-anexo-item"
                       data-atalho-anexo-uid="${escapeHtml(ax.uid)}"
                       data-atalho-pai-uid="${escapeHtml(uid)}"
                       data-atalho-anexo-idx="${axIdx}"
                       data-atalho-proc="${escapeHtml(String(opts.idProcesso))}"
                       data-atalho-externo="${opts.externo ? '1' : '0'}">
                    <span style="background:${corBadge[ax.tipo]};color:#fff;padding:1px 5px;border-radius:3px;font-size:9.5px;font-weight:700;">${escapeHtml(ax.tipo)}</span>
                    <code style="font-size:10px;color:#334155;">${escapeHtml(ax.uid || 's/ id')}</code>
                    <span style="font-size:10px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" title="${escapeHtml(ax.texto)}">${escapeHtml(ax.texto.slice(0, 48))}</span>
                  </div>`,
              )
              .join('')}</div>`
          : '';

      return `
        <div class="hcalc-rec-card"
             data-rec-card-uid="${escapeHtml(uid)}"
             data-atalho-proc="${escapeHtml(String(opts.idProcesso))}"
             data-atalho-externo="${opts.externo ? '1' : '0'}"
             title="${escapeHtml(doc.titulo || doc.tipo)}">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span style="background:#3b82f6;color:#fff;padding:1px 6px;border-radius:3px;font-size:9.5px;font-weight:700;">${escapeHtml(sigla)}</span>
            <span style="font-size:11px;color:${parteInativa ? '#64748b' : '#92400e'};font-weight:600;flex:1;min-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(nomeExibicao)}</span>
            ${
              parteInativa
                ? '<span style="font-size:9px;background:#64748b;color:#fff;padding:1px 4px;border-radius:3px;font-weight:700;">PARTE INATIVA</span>'
                : polo
                  ? `<span style="font-size:9px;background:${polo === 'PASSIVO' ? '#dc2626' : '#2563eb'};color:#fff;padding:1px 4px;border-radius:3px;font-weight:700;">${polo}</span>`
                  : ''
            }
            <span style="font-size:10px;color:#64748b;">${escapeHtml(doc.data || 's/ data')}</span>
            ${anexos.length > 0 ? `<span data-rec-seta style="font-size:10px;color:#2563eb;font-weight:600;">▶ ${anexos.length} anexo${anexos.length > 1 ? 's' : ''}</span>` : ''}
            <a href="${escapeHtml(montarUrlDocumentoPje(opts.idProcesso, uid))}" target="_blank" rel="noopener" data-atalho-abrir-aba style="font-size:10.5px;color:#0284c7;text-decoration:none;padding:0 3px;" title="Abrir documento em nova aba">↗</a>
          </div>
          ${anexosHtml}
        </div>`;
    })
    .join('');

  return `
    <div style="margin-top:6px;padding:7px;background:#fffbeb;border:1px solid #fbbf24;border-radius:6px;display:flex;flex-direction:column;gap:5px;">
      <strong style="font-size:11px;color:#92400e;">📎 ${escapeHtml(opts.titulo)}</strong>
      ${cardsHtml}
    </div>`;
}

function renderizarGrupoAtalhosDecisoesHtml(
  prepFonte: DadosPrepHcalc | null,
  idProcesso: string | number,
  externo = false,
): string {
  if (!prepFonte) {
    return '<div style="font-size:11px;color:#64748b;">Timeline não carregada da API.</div>';
  }

  const sentencas = prepFonte.documentos.sentencas ?? [];
  const acordaos = prepFonte.documentos.acordaos ?? [];
  const recursos = prepFonte.documentos.recursos ?? [];
  const depositosTl = prepFonte.documentos.depositos ?? [];

  const partes: string[] = [];

  // Sentenças
  if (sentencas.length > 0) {
    const linksSent = sentencas
      .map((s, idx) => {
        const uid = s.uid || s.id;
        const rotulo = sentencas.length > 1 ? `Sentença ${idx + 1}` : 'Sentença';
        const dataTxt = s.data ? ` - ${s.data}` : '';
        const url = montarUrlDocumentoPje(idProcesso, uid);
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <a href="${escapeHtml(url)}"
               data-atalho-doc-uid="${escapeHtml(uid)}"
               data-atalho-proc="${escapeHtml(String(idProcesso))}"
               data-atalho-externo="${externo ? '1' : '0'}"
               ${externo ? 'target="_blank" rel="noopener"' : ''}
               style="color:#15803d;font-size:11.5px;font-weight:700;text-decoration:none;cursor:pointer;"
               title="${escapeHtml(s.titulo || rotulo)}">🎯 ${escapeHtml(rotulo)}${escapeHtml(dataTxt)}</a>
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="font-size:10.5px;color:#15803d;text-decoration:none;" title="Abrir em nova aba">↗</a>
          </div>`;
      })
      .join('');
    partes.push(`<div style="display:flex;flex-direction:column;gap:4px;">${linksSent}</div>`);
  } else {
    partes.push('<div style="font-size:11px;color:#64748b;">Sentença não localizada na timeline.</div>');
  }

  // Acórdãos
  if (acordaos.length > 0) {
    const linksAc = acordaos
      .map((ac, idx) => {
        const uid = ac.uid || ac.id;
        const rotulo = acordaos.length > 1 ? `Acórdão ${idx + 1}` : 'Acórdão';
        const dataTxt = ac.data ? ` - ${ac.data}` : '';
        const url = montarUrlDocumentoPje(idProcesso, uid);
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <a href="${escapeHtml(url)}"
               data-atalho-doc-uid="${escapeHtml(uid)}"
               data-atalho-proc="${escapeHtml(String(idProcesso))}"
               data-atalho-externo="${externo ? '1' : '0'}"
               ${externo ? 'target="_blank" rel="noopener"' : ''}
               style="color:#0369a1;font-size:11.5px;font-weight:600;text-decoration:none;cursor:pointer;"
               title="${escapeHtml(ac.titulo || rotulo)}">🎯 ${escapeHtml(rotulo)}${escapeHtml(dataTxt)}</a>
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="font-size:10.5px;color:#0369a1;text-decoration:none;" title="Abrir em nova aba">↗</a>
          </div>`;
      })
      .join('');
    partes.push(`<div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">${linksAc}</div>`);
  } else if (!externo) {
    partes.push(
      '<div style="margin-top:4px;padding:6px 8px;background:#fef2f2;border:1px solid #fca5a5;border-radius:5px;color:#dc2626;font-size:11px;font-weight:600;">⚠ Não há Acórdão</div>',
    );
  }

  // Recursos (no processo principal não exibe recursos do polo ATIVO)
  const recursosFiltrados = externo
    ? recursos.filter((r) => {
        const polo =
          r.poloResolvido === 'PASSIVO' || r.poloResolvido === 'ATIVO'
            ? r.poloResolvido
            : inferirPoloCurto(r);
        return polo !== 'ATIVO';
      })
    : recursos;
  const listaRecursos = recursosFiltrados.length > 0 ? recursosFiltrados : depositosTl;
  if (listaRecursos.length > 0) {
    const tituloRec =
      recursosFiltrados.length > 0
        ? externo
          ? `Recursos no Processo Principal (${recursosFiltrados.length})`
          : `Recursos (${recursosFiltrados.length})`
        : externo
          ? `Depósitos / Garantias no Principal (${depositosTl.length})`
          : `Depósitos / Guias na Timeline (${depositosTl.length})`;
    partes.push(
      renderizarCardsRecursosHtml(listaRecursos, {
        idProcesso,
        externo,
        titulo: tituloRec,
      }),
    );
  } else if (externo) {
    partes.push(
      '<div style="font-size:11px;color:#64748b;font-style:italic;margin-top:4px;">Nenhum recurso com depósito/garantia encontrado no processo principal.</div>',
    );
  }

  return partes.join('');
}

// ==========================================
// HELPERS DE PROCESSO PRINCIPAL RELACIONADO (CUMPRIMENTO DE SENTENÇA)
// ==========================================

function extrairNumeroCnjDoDom(): string | null {
  if (typeof document === 'undefined') return null;
  const fontes = [
    document.querySelector('pje-cabecalho')?.textContent,
    document.querySelector('h1, .numero-processo, [class*="numero-processo"]')?.textContent,
    document.title,
  ];
  for (const txt of fontes) {
    const m = String(txt || '').match(CNJ_REGEX);
    if (m) return m[0];
  }
  return null;
}

async function obterNumeroProcessoHcalc(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string | null> {
  if (Number.isFinite(idProcesso) && idProcesso > 0) {
    try {
      const dados = await obterDadosProcesso(idProcesso, client);
      const dadosBasicos = dados.dadosBasicos as Record<string, unknown> | undefined;
      const candidatos = [
        dados.numero,
        dados.numeroProcesso,
        dados.numeroFormatado,
        dadosBasicos?.numero,
      ];
      for (const c of candidatos) {
        const s = String(c ?? '').trim();
        const m = s.match(CNJ_REGEX);
        if (m) return m[0];
        if (s.length >= 20) return s;
      }
    } catch {
      // Fallback DOM abaixo
    }
  }
  return extrairNumeroCnjDoDom();
}

export async function buscarProcessosRelacionadosHcalc(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{
  idAtivo: string;
  numeroAtivo: string;
  relacionados: ProcessoRelacionadoHcalc[];
}> {
  const idAtivo = String(idProcesso);
  const numeroAtivo = await obterNumeroProcessoHcalc(idProcesso, client);
  if (!numeroAtivo) {
    throw new Error('Número do processo ativo não encontrado para buscar relacionados.');
  }

  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/numero/${encodeURIComponent(numeroAtivo)}/relacionados`,
    { params: { pagina: '1', tamanhoPagina: '10' } },
  );
  const rawList = extrairLista<Record<string, unknown>>(res.data);
  const relacionados: ProcessoRelacionadoHcalc[] = rawList
    .map((item) => ({
      id: item?.id != null ? String(item.id) : '',
      numero: String(item?.numero ?? item?.numeroProcesso ?? '').trim(),
      descricaoAssunto: String(item?.descricaoAssunto ?? '').trim(),
      autuadoEm: formatarDataSimples(item?.autuadoEm ?? ''),
      faseProcessual: String(item?.faseProcessual ?? '').trim(),
      descricaoOrgaoJulgador: String(item?.descricaoOrgaoJulgador ?? '').trim(),
    }))
    .filter((item) => Boolean(item.id) && item.id !== idAtivo);

  return { idAtivo, numeroAtivo, relacionados };
}

/**
 * Ponto único de montagem das opções derivadas de `prep` passadas para `pdf-reader.ts` / `parser.ts`.
 * Repassa `advogadosPoloAtivo`, `advogadosPoloPassivo`, `peritosNomes` e partes para classificação
 * determinística de honorários pelo nome do beneficiário (Item 4).
 */
function montarOpcoesLeituraPlanilhaDePrep(prep: DadosPrepHcalc | null): {
  peritosConhecidos?: ReadonlyArray<string>;
  contextoPartes?: ContextoPartesHcalc;
} {
  if (!prep) return {};
  const peritos =
    prep.peritosNomes && prep.peritosNomes.length > 0
      ? prep.peritosNomes
      : prep.peritosTodos.map((p) => p.nome).filter(Boolean);
  return {
    peritosConhecidos: peritos,
    contextoPartes: {
      advogadosPoloAtivo: prep.advogadosPoloAtivo ?? [],
      advogadosPoloPassivo: prep.advogadosPoloPassivo ?? [],
      peritos,
      reclamantes: prep.partes.ativo.map((p) => p.nome).filter(Boolean),
      reclamadas: prep.partes.passivo.map((p) => p.nome).filter(Boolean),
    },
  };
}

/**
 * Monta e exibe o painel lateral direito completo do HCalc com edição em tempo real,
 * rascunho persistido em `localStorage('hcalc-overlay-draft:' + idProc)`, múltiplas planilhas,
 * cumprimento de sentença (processo principal relacionado + depósitos do principal),
 * atalhos para sentença/acórdão/recursos, partes/peritos/editais, depósitos recursais,
 * pagamentos antecipados, responsabilidades e minuta HTML.
 */
export function montarOverlayHcalc(
  estadoInicial: EstadoOverlayHcalc,
  prep: DadosPrepHcalc | null,
  client: PjeApiClient = pjeClientPadrao,
): HTMLElement {
  const inicialSanitizado = sanitizarEstadoRascunho(structuredClone(estadoInicial));
  let estado: EstadoOverlayHcalc = inicialSanitizado ?? structuredClone(estadoInicial);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  // Estado em memória do Cumprimento de Sentença (Processo Principal Relacionado)
  let relacionadosLista: ProcessoRelacionadoHcalc[] = [];
  let processoPrincipalAtual: ProcessoRelacionadoHcalc | null = null;
  let prepRelacionadoAtual: DadosPrepHcalc | null = null;
  const prepRelacionadoPorId = new Map<string, DadosPrepHcalc>();
  let statusPrincipalMsg = '';
  let statusPrincipalErro = false;
  let cumprimentoLoadSeq = 0;

  const agendarSave = () => {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      salvarRascunhoHcalc(estado.idProcesso, estado);
    }, 250);
  };

  injetarEstiloUnico('rp-hcalc-overlay', CSS_HCALC_OVERLAY);
  const root = criarOverlayLateral({
    id: HCALC_OVERLAY_ID,
    tag: 'aside',
    largura: 'min(560px, 96vw)',
    zIndex: 2147483645,
  });
  root.dataset.hcalcRoot = '1';

  const criarDepositoCumprimentoVazio = (
    parte = '',
    tipo: DepositoCumprimentoItemHcalc['tipo'] = 'bb',
  ): DepositoCumprimentoItemHcalc => ({
    id: `cump-dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo,
    parte: parte || estado.intimacoes[0]?.nome || '',
    transferido: false,
    idTransferencia: '',
    liberacao: 'direta',
  });

  const aplicarCustasEDepositosDoPrep = (
    prepFonte: DadosPrepHcalc | null,
    opts: { isCumprimento: boolean; preservarManuais?: boolean },
  ) => {
    if (opts.preservarManuais) return;

    const acs = prepFonte?.documentos.acordaos ?? [];
    if (acs.length > 0) {
      estado.custasAcordaoId = acs[0]?.uid || estado.custasAcordaoId;
      if (!estado.custasData && acs[0]?.data) {
        estado.custasData = acs[0].data;
      }
    } else if (prepFonte?.sentencaPrincipal?.data && !estado.custasData) {
      estado.custasData = prepFonte.sentencaPrincipal.data;
    }

    const temCustasPlanilha = parseMoedaBr(estado.custasValor) > 0;
    const recursosFonte = prepFonte?.documentos.recursos ?? [];
    const depositosFonte = prepFonte?.documentos.depositos ?? [];
    const recursosPassivoFonte = recursosFonte.filter((r) => {
      if (r.parteInativa) return false;
      const polo =
        r.poloResolvido === 'PASSIVO' || r.poloResolvido === 'ATIVO'
          ? r.poloResolvido
          : inferirPoloCurto(r);
      return polo === 'PASSIVO';
    });
    const temRecursoPassivo = recursosPassivoFonte.length > 0 || depositosFonte.length > 0;

    if (opts.isCumprimento) {
      if (temCustasPlanilha) {
        estado.custasStatus = 'devidas';
      } else if (temRecursoPassivo) {
        estado.custasStatus = 'recurso';
      } else {
        estado.custasStatus = 'devidas';
        estado.custasOrigem = 'sentenca';
      }

      const fontesDep = depositosFonte.length > 0 ? depositosFonte : recursosPassivoFonte;
      if (fontesDep.length > 0) {
        estado.cumprimentoDepositosAtivo = true;
        estado.cumprimentoDepositos = fontesDep.slice(0, 6).map((doc) => {
          const norm = normalizarTexto(`${doc.titulo} ${doc.tipo}`);
          const tipo: DepositoCumprimentoItemHcalc['tipo'] = norm.includes('garantia')
            ? 'garantia'
            : norm.includes('sif') || norm.includes('caixa')
              ? 'sif'
              : 'bb';
          const parteMatch =
            (doc.depositante &&
              estado.intimacoes.find((i) =>
                normalizarTexto(i.nome).includes(normalizarTexto(doc.depositante || '')),
              )?.nome) ||
            estado.intimacoes.find(
              (i) =>
                doc.responsavel &&
                normalizarTexto(i.nome).includes(normalizarTexto(doc.responsavel)),
            )?.nome ||
            doc.depositante ||
            estado.intimacoes[0]?.nome ||
            doc.responsavel ||
            '';
          return criarDepositoCumprimentoVazio(parteMatch, tipo);
        });
      } else {
        // Sem recurso do polo passivo nem depósito no principal: não ativa nem pré-seleciona reclamada
        estado.cumprimentoDepositosAtivo = false;
        estado.cumprimentoDepositos = [];
      }
    } else {
      if (estado.custasStatus === 'recurso') {
        estado.custasStatus = temRecursoPassivo ? 'pagas' : 'devidas';
      }
    }
  };

  const carregarDadosProcessoRelacionado = async (opts: {
    forceReload?: boolean;
    preservarManuais?: boolean;
    idProcessoSelecionado?: string;
  } = {}) => {
    const seq = ++cumprimentoLoadSeq;
    const forceReload = Boolean(opts.forceReload);
    const preservarManuais = Boolean(opts.preservarManuais);
    const idSel = opts.idProcessoSelecionado ? String(opts.idProcessoSelecionado) : '';

    statusPrincipalMsg = '⏳ Buscando processo principal relacionado via API...';
    statusPrincipalErro = false;
    render();

    try {
      let lista =
        !forceReload && relacionadosLista.length > 0 ? relacionadosLista : null;
      if (!lista) {
        const busca = await buscarProcessosRelacionadosHcalc(Number(estado.idProcesso), client);
        if (seq !== cumprimentoLoadSeq || !estado.cumprimentoSentenca) return;
        lista = busca.relacionados;
        relacionadosLista = lista;
      }

      if (!lista || lista.length === 0) {
        processoPrincipalAtual = null;
        prepRelacionadoAtual = null;
        estado.processoPrincipalId = '';
        statusPrincipalMsg = '⚠ Nenhum processo relacionado encontrado via API para este feito.';
        statusPrincipalErro = true;
        aplicarCustasEDepositosDoPrep(null, { isCumprimento: true, preservarManuais });
        agendarSave();
        render();
        return;
      }

      const alvo =
        (idSel && lista.find((r) => r.id === idSel)) ||
        (estado.processoPrincipalId &&
          !idSel &&
          lista.find((r) => r.id === estado.processoPrincipalId)) ||
        lista[0]!;

      processoPrincipalAtual = alvo;
      estado.processoPrincipalId = alvo.id;
      statusPrincipalMsg = `⏳ Lendo sentença, acórdãos, custas e depósitos do principal ${alvo.numero || `#${alvo.id}`}...`;
      statusPrincipalErro = false;
      render();

      let prepRel = !forceReload ? prepRelacionadoPorId.get(alvo.id) ?? null : null;
      if (!prepRel) {
        prepRel = await prepararDadosProcessoHcalc(Number(alvo.id), client);
        if (seq !== cumprimentoLoadSeq || !estado.cumprimentoSentenca) return;
        prepRelacionadoPorId.set(alvo.id, prepRel);
      }

      prepRelacionadoAtual = prepRel;
      statusPrincipalMsg = '';
      statusPrincipalErro = false;
      aplicarCustasEDepositosDoPrep(prepRel, { isCumprimento: true, preservarManuais });

      // Se não há custas na planilha e não houve recurso do polo passivo no principal,
      // extrai o valor das custas diretamente da Sentença do processo principal via prep.
      if (!preservarManuais && estado.custasStatus === 'devidas' && parseMoedaBr(estado.custasValor) <= 0) {
        const custasSent = await obterCustasSentencaPrepHcalc(prepRel).catch(() => null);
        if (seq === cumprimentoLoadSeq && estado.cumprimentoSentenca && custasSent?.valor) {
          estado.custasValor = custasSent.valor;
          estado.custasOrigem = 'sentenca';
          if (custasSent.data) estado.custasData = custasSent.data;
        }
      }

      agendarSave();
      render();
    } catch (err) {
      if (seq !== cumprimentoLoadSeq) return;
      const msg = err instanceof Error ? err.message : String(err);
      statusPrincipalMsg = `⚠ Erro ao consultar processo relacionado: ${msg}`;
      statusPrincipalErro = true;
      render();
    }
  };

  const render = () => {
    const scrollAnterior = root.querySelector<HTMLElement>('[data-hcalc-scroll]')?.scrollTop ?? 0;

    const inssRecCalc =
      estado.origemCalculo === 'pjecalc'
        ? formatarMoedaBr(
            Math.max(0, parseMoedaBr(estado.inssTotal) - parseMoedaBr(estado.inssAutor)),
          )
        : estado.inssTotal || '0,00';

    const planilhasOpts = estado.planilhas
      .map(
        (pl) =>
          `<option value="${escapeHtml(pl.id)}" ${pl.id === estado.planilhaAtivaId ? 'selected' : ''}>${escapeHtml(pl.label)}${pl.viaOcr ? ' [OCR]' : ''}</option>`,
      )
      .join('');

    const reclamadasNomes = estado.intimacoes.map((i) => i.nome).filter(Boolean);

    const cardProcessoPrincipalHtml = estado.cumprimentoSentenca
      ? (() => {
          const seletorHtml =
            relacionadosLista.length > 1
              ? `<select data-principal-select style="width:100%;padding:4px 6px;border:1px solid #f59e0b;border-radius:4px;font-size:11px;background:#fff;margin-bottom:6px;">
                  ${relacionadosLista
                    .map(
                      (item) =>
                        `<option value="${escapeHtml(item.id)}" ${processoPrincipalAtual?.id === item.id ? 'selected' : ''}>${escapeHtml(item.numero || `ID ${item.id}`)}${item.faseProcessual ? ` — ${escapeHtml(item.faseProcessual)}` : ''}${item.autuadoEm ? ` (${escapeHtml(item.autuadoEm)})` : ''}</option>`,
                    )
                    .join('')}
                </select>`
              : '';

          let cabecalhoProcHtml = '';
          if (statusPrincipalMsg) {
            cabecalhoProcHtml = `<div style="font-size:11px;color:${statusPrincipalErro ? '#b91c1c' : '#78350f'};">${escapeHtml(statusPrincipalMsg)}</div>`;
          } else if (processoPrincipalAtual) {
            const urlPrincipal = montarUrlDocumentoPje(processoPrincipalAtual.id);
            const metaParts = [
              processoPrincipalAtual.faseProcessual,
              processoPrincipalAtual.descricaoOrgaoJulgador,
              processoPrincipalAtual.autuadoEm ? `Autuado em ${processoPrincipalAtual.autuadoEm}` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            cabecalhoProcHtml = `
              <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
                <a href="${escapeHtml(urlPrincipal)}" target="_blank" rel="noopener" style="font-weight:700;color:#0369a1;text-decoration:underline;font-size:11.5px;">${escapeHtml(processoPrincipalAtual.numero || `Processo #${processoPrincipalAtual.id}`)}</a>
                <span style="font-size:10px;background:#fef3c7;color:#92400e;padding:1px 5px;border-radius:3px;border:1px solid #f59e0b;">Custas &amp; Depósitos daqui</span>
              </div>
              ${metaParts ? `<div style="font-size:10px;color:#78350f;margin-top:2px;">${escapeHtml(metaParts)}</div>` : ''}
              ${processoPrincipalAtual.descricaoAssunto ? `<div style="font-size:10px;color:#64748b;margin-top:1px;">${escapeHtml(processoPrincipalAtual.descricaoAssunto)}</div>` : ''}
            `;
          }

          const corpoPrincipalHtml =
            prepRelacionadoAtual && processoPrincipalAtual
              ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #fcd34d;">${renderizarGrupoAtalhosDecisoesHtml(prepRelacionadoAtual, processoPrincipalAtual.id, true)}</div>`
              : '';

          return `
            <div id="card-processo-principal" style="padding:8px;border:1px solid #f59e0b;border-left:4px solid #d97706;border-radius:6px;background:#fffbeb;display:flex;flex-direction:column;gap:4px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong style="font-size:11.5px;color:#92400e;">🔗 Processo Principal (Relacionado)</strong>
                <button type="button" data-btn-recarregar-principal style="padding:2px 8px;font-size:10.5px;border:1px solid #d97706;background:#fff;color:#92400e;border-radius:4px;cursor:pointer;font-weight:600;">🔄 Recarregar</button>
              </div>
              ${seletorHtml}
              ${cabecalhoProcHtml}
              ${corpoPrincipalHtml}
            </div>`;
        })()
      : '';

    const cumprimentoDepositosHtml = estado.cumprimentoDepositos
      .map((item, idx) => {
        const parteSelectOpts =
          reclamadasNomes.length > 0
            ? [
                '<option value="">-- Selecione Reclamada --</option>',
                ...reclamadasNomes.map(
                  (nome) =>
                    `<option value="${escapeHtml(nome)}" ${item.parte === nome ? 'selected' : ''}>${escapeHtml(nome)}</option>`,
                ),
              ].join('')
            : '';

        return `
          <div data-cump-dep-idx="${idx}" style="border:1px solid #fcd34d;border-radius:6px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="font-size:11px;color:#92400e;">Depósito do Principal #${idx + 1}</strong>
              <button type="button" data-remove-cump-dep="${idx}" style="background:#fee2e2;color:#b91c1c;border:none;border-radius:4px;padding:2px 7px;cursor:pointer;font-weight:700;font-size:10.5px;">✕</button>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <select data-cump-campo="tipo" data-idx="${idx}" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                <option value="bb" ${item.tipo === 'bb' ? 'selected' : ''}>Banco do Brasil</option>
                <option value="sif" ${item.tipo === 'sif' ? 'selected' : ''}>CEF (SIF)</option>
                <option value="garantia" ${item.tipo === 'garantia' ? 'selected' : ''}>Seguro Garantia</option>
              </select>
              ${
                reclamadasNomes.length > 0
                  ? `<select data-cump-campo="parte" data-idx="${idx}" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">${parteSelectOpts}</select>`
                  : `<input type="text" data-cump-campo="parte" data-idx="${idx}" value="${escapeHtml(item.parte)}" placeholder="Reclamada depositante" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">`
              }
            </div>
            <div style="display:flex;flex-direction:column;gap:5px;">
              <label style="display:flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:#78350f;">
                <input type="checkbox" data-cump-campo="transferido" data-idx="${idx}" ${item.transferido ? 'checked' : ''}> Depósitos já transferidos
              </label>
              ${
                item.transferido
                  ? `<div style="display:flex;flex-direction:column;gap:5px;padding:6px;background:#fefce8;border:1px dashed #f59e0b;border-radius:5px;">
                      <input type="text" data-cump-campo="idTransferencia" data-idx="${idx}" value="${escapeHtml(item.idTransferencia)}" placeholder="Id(s) da Transferência (separados por vírgula)" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                      <div style="display:flex;gap:12px;align-items:center;font-size:11px;">
                        <label style="display:flex;align-items:center;gap:4px;">
                          <input type="radio" name="cump-lib-${idx}" value="direta" data-cump-campo="liberacao" data-idx="${idx}" ${item.liberacao !== 'detalhada' ? 'checked' : ''}> Liberação direta
                        </label>
                        <label style="display:flex;align-items:center;gap:4px;">
                          <input type="radio" name="cump-lib-${idx}" value="detalhada" data-cump-campo="liberacao" data-idx="${idx}" ${item.liberacao === 'detalhada' ? 'checked' : ''}> Liberação detalhada
                        </label>
                      </div>
                    </div>`
                  : ''
              }
            </div>
          </div>`;
      })
      .join('');

    const depositosHtml = estado.depositos
      .map(
        (d, idx) => `
        <div data-dep-idx="${idx}" style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;">
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:6px;align-items:center;">
            <select data-dep-campo="tipo" data-idx="${idx}" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
              <option value="bb" ${d.tipo === 'bb' ? 'selected' : ''}>Banco do Brasil</option>
              <option value="sif" ${d.tipo === 'sif' ? 'selected' : ''}>Caixa (SIF)</option>
              <option value="garantia" ${d.tipo === 'garantia' ? 'selected' : ''}>Seguro Garantia</option>
            </select>
            <input type="text" data-dep-campo="idGuia" data-idx="${idx}" value="${escapeHtml(d.idGuia)}" placeholder="ID Guia" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
            <select data-dep-campo="liberacao" data-idx="${idx}" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
              <option value="reclamante" ${d.liberacao === 'reclamante' ? 'selected' : ''}>Liberar p/ Autor</option>
              <option value="detalhada" ${d.liberacao === 'detalhada' ? 'selected' : ''}>Liberação Detalhada</option>
              <option value="manter" ${d.liberacao === 'manter' ? 'selected' : ''}>Manter nos autos</option>
            </select>
            <button type="button" data-remove-dep="${idx}" style="background:#fee2e2;color:#b91c1c;border:none;border-radius:4px;padding:4px 7px;cursor:pointer;font-weight:700;">✕</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="text" data-dep-campo="depositante" data-idx="${idx}" value="${escapeHtml(d.depositante)}" placeholder="Depositante" style="flex:1;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
            <label style="display:flex;align-items:center;gap:4px;font-size:11px;white-space:nowrap;">
              <input type="checkbox" data-dep-campo="principal" data-idx="${idx}" ${d.principal ? 'checked' : ''}> Devedora principal
            </label>
          </div>
        </div>
      `,
      )
      .join('');

    const pagamentosHtml = estado.pagamentos
      .map(
        (pg, idx) => `
        <div data-pag-idx="${idx}" style="border:1px solid #cbd5e1;border-radius:6px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;">
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;">
            <input type="text" data-pag-campo="idDeposito" data-idx="${idx}" value="${escapeHtml(pg.idDeposito)}" placeholder="ID Depósito" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
            <select data-pag-campo="tipoLib" data-idx="${idx}" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
              <option value="nenhum" ${pg.tipoLib === 'nenhum' ? 'selected' : ''}>Apenas registrar</option>
              <option value="remanescente" ${pg.tipoLib === 'remanescente' ? 'selected' : ''}>Liberar remanescente</option>
              <option value="devolucao" ${pg.tipoLib === 'devolucao' ? 'selected' : ''}>Devolver à reclamada</option>
            </select>
            <button type="button" data-remove-pag="${idx}" style="background:#fee2e2;color:#b91c1c;border:none;border-radius:4px;padding:4px 7px;cursor:pointer;font-weight:700;">✕</button>
          </div>
          ${
            pg.tipoLib === 'remanescente'
              ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                  <input type="text" data-pag-campo="remValor" data-idx="${idx}" value="${escapeHtml(pg.remValor)}" placeholder="Valor remanescente" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                  <input type="text" data-pag-campo="remTitulo" data-idx="${idx}" value="${escapeHtml(pg.remTitulo)}" placeholder="Título / verba" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                </div>`
              : pg.tipoLib === 'devolucao'
                ? `<input type="text" data-pag-campo="devValor" data-idx="${idx}" value="${escapeHtml(pg.devValor)}" placeholder="Valor a devolver" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">`
                : ''
          }
        </div>
      `,
      )
      .join('');

    const intimacoesHtml = estado.intimacoes
      .map(
        (it, idx) => `
        <div style="display:grid;grid-template-columns:1fr auto auto auto;gap:6px;align-items:center;padding:5px 6px;background:#fff;border:1px solid #e2e8f0;border-radius:6px;">
          <span style="font-size:11px;font-weight:600;${it.recJudicial ? 'text-decoration:line-through;color:#94a3b8;' : ''}" title="${escapeHtml(it.nome)}">${escapeHtml(it.nome)}</span>
          <label style="font-size:10.5px;display:flex;align-items:center;gap:3px;">
            <input type="checkbox" data-int-campo="principal" data-idx="${idx}" ${it.principal ? 'checked' : ''}> Princ.
          </label>
          <label style="font-size:10.5px;display:flex;align-items:center;gap:3px;">
            <input type="checkbox" data-int-campo="recJudicial" data-idx="${idx}" ${it.recJudicial ? 'checked' : ''}> Rec.Jud
          </label>
          <select data-int-campo="modo" data-idx="${idx}" style="padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;font-size:10.5px;">
            <option value="diario" ${it.modo === 'diario' ? 'selected' : ''}>Diário</option>
            <option value="edital" ${it.modo === 'edital' ? 'selected' : ''}>Edital</option>
            <option value="oficial" ${it.modo === 'oficial' ? 'selected' : ''}>Mandado</option>
          </select>
        </div>
      `,
      )
      .join('');

    const editaisHtml =
      prep && prep.documentos.editais.length > 0
        ? `<div style="margin-top:4px;padding-top:6px;border-top:1px dashed #cbd5e1;font-size:11px;color:#475569;">
            <strong style="color:#5b21b6;">Editais detectados:</strong>
            ${prep.documentos.editais
              .map(
                (ed, i) =>
                  `<span style="margin-left:6px;">Edital ${i + 1}${ed.data ? ` (${escapeHtml(ed.data)})` : ''}</span>`,
              )
              .join('')}
          </div>`
        : '';

    const respExtrasHtml = estado.responsabilidadesExtras
      .map(
        (re, idx) => `
        <div style="border:1px solid #e2e8f0;border-radius:6px;padding:6px;background:#fff;display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong style="font-size:11px;flex:1;">${escapeHtml(re.nome)}</strong>
            <select data-resp-campo="tipo" data-idx="${idx}" style="padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;font-size:10.5px;">
              <option value="subsidiaria" ${re.tipo === 'subsidiaria' ? 'selected' : ''}>Subsidiária</option>
              <option value="solidaria" ${re.tipo === 'solidaria' ? 'selected' : ''}>Solidária</option>
            </select>
            <select data-resp-campo="periodoTipo" data-idx="${idx}" style="padding:2px 4px;border:1px solid #cbd5e1;border-radius:4px;font-size:10.5px;">
              <option value="integral" ${re.periodoTipo === 'integral' ? 'selected' : ''}>Período integral</option>
              <option value="diverso" ${re.periodoTipo === 'diverso' ? 'selected' : ''}>Período parcial</option>
            </select>
          </div>
          ${
            re.periodoTipo === 'diverso'
              ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                  <input type="text" data-resp-campo="periodoTexto" data-idx="${idx}" value="${escapeHtml(re.periodoTexto)}" placeholder="Período (ex.: 01/2023 a 06/2023)" style="padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                  <input type="text" data-resp-campo="idPlanilha" data-idx="${idx}" value="${escapeHtml(re.idPlanilha)}" placeholder="ID planilha específica" style="padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                </div>`
              : ''
          }
        </div>
      `,
      )
      .join('');

    const badgePrep = prep
      ? `<span style="font-size:10.5px;background:#ede9fe;color:#5b21b6;padding:2px 6px;border-radius:999px;">${prep.partes.passivo.length} ré(s) • ${prep.documentos.planilhas.length} planilha(s) • ${prep.temCalculoPje ? '.PJC ok' : 'sem .PJC'}</span>`
      : '';

    const atalhosDecisoesHtml = renderizarGrupoAtalhosDecisoesHtml(prep, estado.idProcesso, false);

    root.innerHTML = `
      <header style="background:#5b21b6;color:#fff;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <strong style="font-size:13.5px;display:block;">🧮 Homologação de Cálculos — Processo #${escapeHtml(estado.idProcesso)}</strong>
          <div style="margin-top:3px;display:flex;gap:6px;align-items:center;">${badgePrep}</div>
        </div>
        <button type="button" data-hcalc-close style="background:transparent;border:none;color:#fff;font-size:18px;cursor:pointer;padding:2px 6px;">✕</button>
      </header>

      <div style="background:#ede9fe;padding:8px 12px;border-bottom:1px solid #ddd6fe;display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
        <select data-planilha-select style="flex:1;min-width:150px;padding:4px 6px;border:1px solid #c4b5fd;border-radius:5px;font-size:11.5px;background:#fff;">
          ${planilhasOpts || '<option value="">Nenhuma planilha carregada</option>'}
        </select>
        <button type="button" data-btn-ler-ativo style="padding:5px 8px;background:#0f766e;color:#fff;border:none;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;" title="Extrair o documento atualmente selecionado na timeline">⚡ Ler doc. ativo</button>
        <button type="button" data-btn-carregar-pdf style="padding:5px 9px;background:#7c3aed;color:#fff;border:none;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;">📄 + Planilha PDF</button>
        <button type="button" data-btn-limpar-draft style="padding:5px 9px;background:#fff;color:#b91c1c;border:1px solid #fca5a5;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;">🧹 Limpar Rascunho</button>
      </div>

      <div data-hcalc-scroll style="flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:12px;">
        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#4c1d95;font-size:12px;">1. Planilha, Autoria e Atualização</strong>
            <label style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;background:${estado.cumprimentoSentenca ? '#fef3c7' : '#f1f5f9'};border:1px solid ${estado.cumprimentoSentenca ? '#f59e0b' : '#cbd5e1'};color:${estado.cumprimentoSentenca ? '#92400e' : '#334155'};font-weight:700;font-size:11px;cursor:pointer;">
              <input type="checkbox" id="chk-cumprimento" data-chk-cumprimento ${estado.cumprimentoSentenca ? 'checked' : ''}> Cumprimento de sentença?
            </label>
          </div>
          ${cardProcessoPrincipalHtml}
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">ID Planilha</span><input data-campo="idPlanilha" value="${escapeHtml(estado.idPlanilha)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Data Atualização</span><input data-campo="dataAtualizacao" value="${escapeHtml(estado.dataAtualizacao)}" placeholder="DD/MM/AAAA" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Origem</span><select data-campo="origemCalculo" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"><option value="pjecalc" ${estado.origemCalculo === 'pjecalc' ? 'selected' : ''}>PJe-Calc</option><option value="planilha" ${estado.origemCalculo === 'planilha' ? 'selected' : ''}>Planilha avulsa</option></select></label>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Autoria</span><select data-campo="autoria" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"><option value="autor" ${estado.autoria === 'autor' ? 'selected' : ''}>Reclamante</option><option value="reclamada" ${estado.autoria === 'reclamada' ? 'selected' : ''}>Reclamada</option><option value="perito" ${estado.autoria === 'perito' ? 'selected' : ''}>Perito</option></select></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Concordância</span><select data-campo="concordancia" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"><option value="tacita" ${estado.concordancia === 'tacita' ? 'selected' : ''}>Tácita</option><option value="expressa" ${estado.concordancia === 'expressa' ? 'selected' : ''}>Expressa</option><option value="ambas" ${estado.concordancia === 'ambas' ? 'selected' : ''}>Expressa + Tácita</option></select></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Índice</span><select data-campo="indice" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;font-size:11.5px;"><option value="lei14905" ${estado.indice === 'lei14905' ? 'selected' : ''}>Lei 14.905/2024</option><option value="adc58" ${estado.indice === 'adc58' ? 'selected' : ''}>ADC 58/STF</option><option value="tr" ${estado.indice === 'tr' ? 'selected' : ''}>TR / IPCA-E</option></select></label>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="arquivoPjcAnexado" ${estado.arquivoPjcAnexado ? 'checked' : ''}> Arquivo .PJC anexado</label>
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="esclarecimentosAtivo" ${estado.esclarecimentosAtivo ? 'checked' : ''}> Esclarecimentos do Perito</label>
            ${estado.esclarecimentosAtivo ? `<input data-campo="esclarecimentosId" value="${escapeHtml(estado.esclarecimentosId)}" placeholder="ID Esclarecimentos" style="width:130px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">` : ''}
          </div>
        </section>

        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <strong style="color:#4c1d95;font-size:12px;">2. Valores, FGTS, INSS e IRRF</strong>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Principal / Verbas (R$)</span><input data-campo="verbas" value="${escapeHtml(estado.verbas)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;font-weight:700;color:#166534;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">FGTS (R$)</span><input data-campo="fgts" value="${escapeHtml(estado.fgts)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="fgtsSeparado" ${estado.fgtsSeparado ? 'checked' : ''}> FGTS em conta vinculada</label>
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="fgtsAlvaraImotivada" ${estado.fgtsAlvaraImotivada ? 'checked' : ''}> Alvará FGTS (dispensa imotivada)</label>
            <select data-campo="fgtsTipo" style="padding:3px 5px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
              <option value="devido" ${estado.fgtsTipo === 'devido' ? 'selected' : ''}>FGTS devido</option>
              <option value="depositado" ${estado.fgtsTipo === 'depositado' ? 'selected' : ''}>FGTS já depositado</option>
            </select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;align-items:end;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">INSS Total</span><input data-campo="inssTotal" value="${escapeHtml(estado.inssTotal)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">INSS Autor</span><input data-campo="inssAutor" value="${escapeHtml(estado.inssAutor)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
            <div style="font-size:11px;color:#475569;padding-bottom:4px;">Cota Ré: <strong>R$ ${escapeHtml(inssRecCalc)}</strong></div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="ignorarInss" ${estado.ignorarInss ? 'checked' : ''}> Sem INSS devido</label>
            <select data-campo="irrfTipo" style="padding:3px 5px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
              <option value="isento" ${estado.irrfTipo === 'isento' ? 'selected' : ''}>IRRF Isento</option>
              <option value="tributavel" ${estado.irrfTipo === 'tributavel' ? 'selected' : ''}>IRRF Tributável</option>
            </select>
            ${
              estado.irrfTipo === 'tributavel'
                ? `<input data-campo="irrfBase" value="${escapeHtml(estado.irrfBase)}" placeholder="Base/Valor IRRF" style="width:110px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">
                   <input data-campo="irrfMeses" value="${escapeHtml(estado.irrfMeses)}" placeholder="Meses" style="width:65px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:4px;font-size:11px;">`
                : ''
            }
          </div>
        </section>

        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <strong style="color:#4c1d95;font-size:12px;">3. Honorários (Advocatícios e Periciais) &amp; Custas</strong>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Hon. Adv. Autor</span><input data-campo="honAutor" value="${escapeHtml(estado.honAutor)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Hon. Adv. Réu</span><input data-campo="honReuValor" value="${escapeHtml(estado.honReuValor)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="semHonReu" ${estado.semHonReu ? 'checked' : ''}> Sem Hon. Réu</label>
            <label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="honReuSuspensiva" ${estado.honReuSuspensiva ? 'checked' : ''}> Suspensiva (AJG)</label>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Perito Contábil (Liquidação)</span><input data-campo="peritoContabilNome" value="${escapeHtml(estado.peritoContabilNome)}" placeholder="Nome" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Valor Perito Contábil</span><input data-campo="peritoContabilValor" value="${escapeHtml(estado.peritoContabilValor)}" placeholder="0,00" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;padding:6px;background:#f8fafc;border-radius:6px;">
            <label style="display:flex;align-items:center;gap:6px;font-weight:600;"><input type="checkbox" data-campo-bool="peritoConhAtivo" ${estado.peritoConhAtivo ? 'checked' : ''}> Honorários Periciais (Conhecimento)</label>
            ${
              estado.peritoConhAtivo
                ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                    <input data-campo="peritoConhNomes" value="${escapeHtml(estado.peritoConhNomes)}" placeholder="Nome(s) do(s) perito(s)" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;">
                    <select data-campo="peritoConhTipoPag" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;">
                      <option value="reclamada" ${estado.peritoConhTipoPag === 'reclamada' ? 'selected' : ''}>Pela Reclamada</option>
                      <option value="trt" ${estado.peritoConhTipoPag === 'trt' ? 'selected' : ''}>Pago pelo TRT (AJ-JT)</option>
                    </select>
                    <input data-campo="peritoConhValor" value="${escapeHtml(estado.peritoConhValor)}" placeholder="Valor ou ID AJ-JT" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;">
                    <input data-campo="peritoConhData" value="${escapeHtml(estado.peritoConhData)}" placeholder="Data referência" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;">
                  </div>`
                : ''
            }
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Custas Status</span><select data-campo="custasStatus" style="padding:4px;border:1px solid #cbd5e1;border-radius:4px;"><option value="devidas" ${estado.custasStatus === 'devidas' ? 'selected' : ''}>Devidas</option><option value="pagas" ${estado.custasStatus === 'pagas' ? 'selected' : ''}>Pagas (recurso)</option>${estado.cumprimentoSentenca || estado.custasStatus === 'recurso' ? `<option value="recurso" ${estado.custasStatus === 'recurso' ? 'selected' : ''}>Pagas no feito princ. (recurso)</option>` : ''}<option value="isentas" ${estado.custasStatus === 'isentas' ? 'selected' : ''}>Isentas / Sem</option></select></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Valor Custas</span><input data-campo="custasValor" value="${escapeHtml(estado.custasValor)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
            <label style="display:flex;flex-direction:column;gap:2px;"><span style="font-size:10.5px;color:#475569;">Data Custas</span><input data-campo="custasData" value="${escapeHtml(estado.custasData)}" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></label>
          </div>
        </section>

        <section data-atalhos-decisoes style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <strong style="color:#4c1d95;font-size:12px;">4. Decisões &amp; Recursos (Atalhos)</strong>
          <div id="link-sentenca-acordao-container">${atalhosDecisoesHtml}</div>

          ${
            estado.cumprimentoSentenca
              ? `<div id="cumprimento-campos" style="padding:8px;border:1px dashed #f59e0b;border-radius:6px;background:#fffbeb;display:flex;flex-direction:column;gap:6px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                    <label style="display:flex;align-items:center;gap:5px;font-weight:700;color:#92400e;font-size:11.5px;">
                      <input type="checkbox" data-chk-cump-deps ${estado.cumprimentoDepositosAtivo ? 'checked' : ''}> Informar depósitos do principal (${estado.cumprimentoDepositos.length})
                    </label>
                    <button type="button" data-add-cump-dep style="padding:3px 8px;background:#fef3c7;color:#92400e;border:1px solid #f59e0b;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;">+ Depósito do Principal</button>
                  </div>
                  ${estado.cumprimentoDepositosAtivo ? `<div style="display:flex;flex-direction:column;gap:6px;">${cumprimentoDepositosHtml || '<span style="color:#78350f;font-size:11px;">Clique em "+ Depósito do Principal" para adicionar.</span>'}</div>` : ''}
                </div>`
              : ''
          }

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;padding-top:8px;border-top:1px solid #e2e8f0;">
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;color:#4c1d95;"><input type="checkbox" data-campo-bool="depositosAtivo" ${estado.depositosAtivo ? 'checked' : ''}> Depósitos Recursais (${estado.depositos.length})</label>
            <button type="button" data-add-dep style="padding:3px 8px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;">+ Depósito</button>
          </div>
          ${estado.depositosAtivo ? `<div style="display:flex;flex-direction:column;gap:6px;">${depositosHtml || '<span style="color:#64748b;font-size:11px;">Clique em "+ Depósito" para adicionar.</span>'}</div>` : ''}
        </section>

        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <strong style="color:#4c1d95;font-size:12px;">5. Responsabilidades, Partes &amp; Intimações</strong>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <select data-campo="tipoResponsabilidade" style="padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;">
              <option value="unica" ${estado.tipoResponsabilidade === 'unica' ? 'selected' : ''}>Devedora única</option>
              <option value="subsidiarias" ${estado.tipoResponsabilidade === 'subsidiarias' ? 'selected' : ''}>Responsabilidade subsidiária</option>
              <option value="solidarias" ${estado.tipoResponsabilidade === 'solidarias' ? 'selected' : ''}>Responsabilidade solidária</option>
            </select>
            ${estado.intimacoes.length <= 1 ? `<label style="display:flex;align-items:center;gap:4px;"><input type="checkbox" data-campo-bool="recJudicialUnica" ${estado.recJudicialUnica ? 'checked' : ''}> Recuperação Judicial / Falência</label>` : ''}
          </div>
          ${respExtrasHtml ? `<div style="display:flex;flex-direction:column;gap:5px;">${respExtrasHtml}</div>` : ''}
          ${intimacoesHtml ? `<div style="display:flex;flex-direction:column;gap:5px;">${intimacoesHtml}</div>` : '<div style="font-size:11px;color:#64748b;">Nenhuma reclamada carregada da API.</div>'}
          ${editaisHtml}
        </section>

        <section style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <label style="display:flex;align-items:center;gap:6px;font-weight:700;color:#4c1d95;"><input type="checkbox" data-campo-bool="pagamentosAtivo" ${estado.pagamentosAtivo ? 'checked' : ''}> 6. Pagamentos Antecipados (${estado.pagamentos.length})</label>
            <button type="button" data-add-pag style="padding:3px 8px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;border-radius:5px;font-size:11px;font-weight:700;cursor:pointer;">+ Pagamento</button>
          </div>
          ${estado.pagamentosAtivo ? `<div style="display:flex;flex-direction:column;gap:6px;">${pagamentosHtml || '<span style="color:#64748b;font-size:11px;">Clique em "+ Pagamento" para adicionar.</span>'}</div>` : ''}
        </section>
      </div>

      <footer style="background:#f1f5f9;border-top:1px solid #cbd5e1;padding:10px 12px;display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;">
        <button type="button" data-btn-baixar style="padding:7px 10px;background:#475569;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">💾 Baixar HTML</button>
        <button type="button" data-btn-inserir style="padding:7px 11px;background:#0284c7;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">📝 Inserir no Editor</button>
        <button type="button" data-btn-copiar style="padding:7px 14px;background:#16a34a;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">📋 Copiar HTML</button>
      </footer>
    `;

    const scrollEl = root.querySelector<HTMLElement>('[data-hcalc-scroll]');
    if (scrollEl && scrollAnterior > 0) {
      scrollEl.scrollTop = scrollAnterior;
    }
  };

  const aplicarResumoNoEstado = (res: ResultadoExtracaoPlanilhaPdf) => {
    const r = res.resumo;
    const id = r.idPlanilha || res.idArquivo || `plan-${estado.planilhas.length + 1}`;
    const item: PlanilhaCarregadaHcalc = {
      id,
      label: `#${id} (${r.dataAtualizacao || 's/ data'})`,
      resumo: r,
      viaOcr: res.viaOcr,
    };
    estado.planilhas = [...estado.planilhas.filter((p) => p.id !== id), item];
    estado.planilhaAtivaId = id;
    estado.idPlanilha = r.idPlanilha || res.idArquivo || estado.idPlanilha;
    estado.dataAtualizacao = r.dataAtualizacao || estado.dataAtualizacao;
    estado.periodoCalculo = r.periodoCalculo || estado.periodoCalculo;
    estado.verbas = r.verbas || estado.verbas;
    estado.fgts = r.fgts || estado.fgts;
    estado.fgtsSeparado = r.fgtsValor > 0;
    estado.inssTotal = r.inssTotal || estado.inssTotal;
    estado.inssAutor = r.inssAutor || estado.inssAutor;
    estado.ignorarInss = r.inssTotalValor <= 0;
    estado.irrfTipo = !r.irrfIsento && r.irrfValor > 0 ? 'tributavel' : 'isento';
    estado.irrfBase = r.irrf || estado.irrfBase;
    estado.honAutor = r.honAutor || estado.honAutor;
    estado.honReuValor = r.honReu || estado.honReuValor;
    estado.semHonReu = r.honReuValor <= 0;
    if (r.custasValor > 0) {
      estado.custasValor = r.custas;
      estado.custasStatus = 'devidas';
    }
    agendarSave();
    render();
  };

  root.addEventListener('input', (ev) => {
    const target = ev.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target) return;

    const campo = target.getAttribute('data-campo');
    if (campo && campo in estado) {
      (estado as unknown as Record<string, unknown>)[campo] = target.value;
      agendarSave();
      return;
    }

    const cumpCampo = target.getAttribute('data-cump-campo');
    if (cumpCampo === 'idTransferencia' || cumpCampo === 'parte') {
      const idx = Number(target.getAttribute('data-idx'));
      const item = estado.cumprimentoDepositos[idx];
      if (item) {
        item[cumpCampo] = target.value;
        agendarSave();
      }
      return;
    }

    const depCampo = target.getAttribute('data-dep-campo');
    if (depCampo) {
      const idx = Number(target.getAttribute('data-idx'));
      const dep = estado.depositos[idx];
      if (dep) {
        (dep as unknown as Record<string, unknown>)[depCampo] =
          target.type === 'checkbox' ? (target as HTMLInputElement).checked : target.value;
        agendarSave();
      }
      return;
    }

    const pagCampo = target.getAttribute('data-pag-campo');
    if (pagCampo) {
      const idx = Number(target.getAttribute('data-idx'));
      const pg = estado.pagamentos[idx];
      if (pg) {
        (pg as unknown as Record<string, unknown>)[pagCampo] = target.value;
        agendarSave();
      }
      return;
    }

    const respCampo = target.getAttribute('data-resp-campo');
    if (respCampo) {
      const idx = Number(target.getAttribute('data-idx'));
      const re = estado.responsabilidadesExtras[idx];
      if (re) {
        (re as unknown as Record<string, unknown>)[respCampo] = target.value;
        agendarSave();
      }
    }
  });

  root.addEventListener('change', (ev) => {
    const target = ev.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target) return;

    if (target.hasAttribute('data-chk-cumprimento')) {
      const marcado = (target as HTMLInputElement).checked;
      estado.cumprimentoSentenca = marcado;
      agendarSave();
      if (marcado) {
        if (estado.cumprimentoDepositosAtivo && estado.cumprimentoDepositos.length === 0) {
          estado.cumprimentoDepositos.push(criarDepositoCumprimentoVazio());
        }
        render();
        void carregarDadosProcessoRelacionado({ forceReload: false, preservarManuais: false });
      } else {
        cumprimentoLoadSeq++;
        aplicarCustasEDepositosDoPrep(prep, { isCumprimento: false, preservarManuais: false });
        agendarSave();
        render();
      }
      return;
    }

    if (target.hasAttribute('data-principal-select')) {
      const novoId = target.value;
      if (novoId) {
        void carregarDadosProcessoRelacionado({
          forceReload: false,
          idProcessoSelecionado: novoId,
          preservarManuais: false,
        });
      }
      return;
    }

    if (target.hasAttribute('data-chk-cump-deps')) {
      const marcado = (target as HTMLInputElement).checked;
      estado.cumprimentoDepositosAtivo = marcado;
      if (marcado && estado.cumprimentoDepositos.length === 0) {
        estado.cumprimentoDepositos.push(criarDepositoCumprimentoVazio());
      }
      agendarSave();
      render();
      return;
    }

    const cumpCampo = target.getAttribute('data-cump-campo');
    if (cumpCampo) {
      const idx = Number(target.getAttribute('data-idx'));
      const item = estado.cumprimentoDepositos[idx];
      if (item) {
        if (cumpCampo === 'transferido') {
          item.transferido = (target as HTMLInputElement).checked;
          agendarSave();
          render();
        } else if (cumpCampo === 'tipo') {
          item.tipo = target.value as DepositoCumprimentoItemHcalc['tipo'];
          agendarSave();
        } else if (cumpCampo === 'parte') {
          item.parte = target.value;
          agendarSave();
        } else if (cumpCampo === 'liberacao') {
          item.liberacao = target.value as DepositoCumprimentoItemHcalc['liberacao'];
          agendarSave();
        }
      }
      return;
    }

    if (target.hasAttribute('data-planilha-select')) {
      const escolhida = estado.planilhas.find((p) => p.id === target.value);
      if (escolhida) {
        aplicarResumoNoEstado({
          texto: '',
          resumo: escolhida.resumo,
          viaOcr: Boolean(escolhida.viaOcr),
          paginas: 1,
          idArquivo: escolhida.id,
          origem: 'texto',
        });
      }
      return;
    }

    const campoBool = target.getAttribute('data-campo-bool');
    if (campoBool && campoBool in estado) {
      (estado as unknown as Record<string, unknown>)[campoBool] = (target as HTMLInputElement).checked;
      agendarSave();
      render();
      return;
    }

    const campo = target.getAttribute('data-campo');
    if (campo && ['origemCalculo', 'irrfTipo', 'tipoResponsabilidade'].includes(campo)) {
      (estado as unknown as Record<string, unknown>)[campo] = target.value;
      agendarSave();
      render();
      return;
    }

    const intCampo = target.getAttribute('data-int-campo');
    if (intCampo) {
      const idx = Number(target.getAttribute('data-idx'));
      const item = estado.intimacoes[idx];
      if (item) {
        (item as unknown as Record<string, unknown>)[intCampo] =
          target.type === 'checkbox' ? (target as HTMLInputElement).checked : target.value;
        agendarSave();
        render();
      }
      return;
    }

    const pagCampo = target.getAttribute('data-pag-campo');
    if (pagCampo === 'tipoLib') {
      const idx = Number(target.getAttribute('data-idx'));
      const pg = estado.pagamentos[idx];
      if (pg) {
        pg.tipoLib = target.value as PagamentoAntecipadoItemHcalc['tipoLib'];
        agendarSave();
        render();
      }
      return;
    }

    const respCampo = target.getAttribute('data-resp-campo');
    if (respCampo === 'periodoTipo') {
      const idx = Number(target.getAttribute('data-idx'));
      const re = estado.responsabilidadesExtras[idx];
      if (re) {
        re.periodoTipo = target.value as 'integral' | 'diverso';
        agendarSave();
        render();
      }
    }
  });

  root.addEventListener('click', async (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-hcalc-close]')) {
      salvarRascunhoHcalc(estado.idProcesso, estado);
      root.remove();
      return;
    }

    if (target.closest('[data-btn-recarregar-principal]')) {
      void carregarDadosProcessoRelacionado({ forceReload: true, preservarManuais: false });
      return;
    }

    // Atalho externo direto (link "↗"): deixa o navegador abrir a nova aba sem disparar toggle do card
    if (target.closest('[data-atalho-abrir-aba]')) {
      return;
    }

    // Atalho de Sentença ou Acórdão
    const linkDoc = target.closest<HTMLElement>('[data-atalho-doc-uid]');
    if (linkDoc) {
      const externo = linkDoc.getAttribute('data-atalho-externo') === '1';
      if (externo) return;
      ev.preventDefault();
      const uid = linkDoc.getAttribute('data-atalho-doc-uid') || '';
      const procId = linkDoc.getAttribute('data-atalho-proc') || estado.idProcesso;
      await destacarElementoNaTimelineDom(uid, {
        idProcessoFallback: procId,
        clicarDocumento: true,
      });
      return;
    }

    // Clique em anexo dentro de um card de recurso
    const anexoEl = target.closest<HTMLElement>('[data-atalho-anexo-uid]');
    if (anexoEl) {
      ev.stopPropagation();
      const axUid = anexoEl.getAttribute('data-atalho-anexo-uid') || '';
      const paiUid = anexoEl.getAttribute('data-atalho-pai-uid') || '';
      const axIdx = Number(anexoEl.getAttribute('data-atalho-anexo-idx') ?? '0');
      const procId = anexoEl.getAttribute('data-atalho-proc') || estado.idProcesso;
      const externo = anexoEl.getAttribute('data-atalho-externo') === '1';

      if (externo) {
        window.open(montarUrlDocumentoPje(procId, axUid || paiUid), '_blank', 'noopener');
        return;
      }
      await destacarElementoNaTimelineDom(paiUid || axUid, {
        idProcessoFallback: procId,
        clicarAnexoUid: axUid,
        clicarAnexoIdx: axIdx,
      });
      return;
    }

    // Clique no card de recurso (expande/colapsa anexos + destaca na timeline quando local)
    const recCard = target.closest<HTMLElement>('[data-rec-card-uid]');
    if (recCard) {
      recCard.classList.toggle('expandido');
      const seta = recCard.querySelector<HTMLElement>('[data-rec-seta]');
      if (seta) {
        const txt = seta.textContent || '';
        seta.textContent = recCard.classList.contains('expandido')
          ? txt.replace('▶', '▼')
          : txt.replace('▼', '▶');
      }
      const externo = recCard.getAttribute('data-atalho-externo') === '1';
      const uid = recCard.getAttribute('data-rec-card-uid') || '';
      const procId = recCard.getAttribute('data-atalho-proc') || estado.idProcesso;
      if (!externo && uid) {
        await destacarElementoNaTimelineDom(uid, { idProcessoFallback: procId });
      }
      return;
    }

    if (target.closest('[data-btn-ler-ativo]')) {
      try {
        const res = await lerDocumentoAtivoHcalcApi({
          idProcesso: Number(estado.idProcesso),
          client,
          ...montarOpcoesLeituraPlanilhaDePrep(prep),
        });
        if (res) {
          aplicarResumoNoEstado(res);
          mostrarToast(
            `✅ Planilha #${res.resumo.idPlanilha || res.idArquivo || 'ativa'} lida (${res.resumo.qualidade.percentual}%).`,
            { tipo: 'sucesso' },
          );
        } else {
          mostrarToast(
            '⚠️ Nenhum documento/planilha ativo identificado na timeline. Selecione a planilha ou use "+ Planilha PDF".',
            { tipo: 'aviso' },
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        mostrarToast(`⚠️ Falha ao ler documento ativo: ${msg}`, { tipo: 'aviso' });
      }
      return;
    }

    if (target.closest('[data-btn-carregar-pdf]')) {
      const res = await abrirDialogCarregarPlanilha(montarOpcoesLeituraPlanilhaDePrep(prep));
      if (res) {
        aplicarResumoNoEstado(res);
        mostrarToast(
          `✅ Planilha #${res.resumo.idPlanilha || res.idArquivo || 'local'} carregada (${res.resumo.qualidade.percentual}%).`,
          { tipo: 'sucesso' },
        );
      }
      return;
    }

    if (target.closest('[data-btn-limpar-draft]')) {
      limparRascunhoHcalc(estado.idProcesso);
      estado = criarEstadoInicialOverlayHcalc(estado.idProcesso, prep, null);
      processoPrincipalAtual = null;
      prepRelacionadoAtual = null;
      statusPrincipalMsg = '';
      render();
      mostrarToast('🧹 Rascunho HCalc limpo para este processo.', { tipo: 'info' });
      return;
    }

    if (target.closest('[data-add-cump-dep]')) {
      estado.cumprimentoDepositosAtivo = true;
      estado.cumprimentoDepositos.push(criarDepositoCumprimentoVazio());
      agendarSave();
      render();
      return;
    }

    const remCumpDep = target.closest<HTMLElement>('[data-remove-cump-dep]');
    if (remCumpDep) {
      const idx = Number(remCumpDep.getAttribute('data-remove-cump-dep'));
      estado.cumprimentoDepositos.splice(idx, 1);
      agendarSave();
      render();
      return;
    }

    if (target.closest('[data-add-dep]')) {
      estado.depositosAtivo = true;
      estado.depositos.push({
        id: `dep-${Date.now()}`,
        tipo: 'bb',
        depositante: estado.intimacoes[0]?.nome || '',
        idGuia: '',
        principal: true,
        liberacao: 'reclamante',
      });
      agendarSave();
      render();
      return;
    }

    const remDep = target.closest<HTMLElement>('[data-remove-dep]');
    if (remDep) {
      const idx = Number(remDep.getAttribute('data-remove-dep'));
      estado.depositos.splice(idx, 1);
      agendarSave();
      render();
      return;
    }

    if (target.closest('[data-add-pag]')) {
      estado.pagamentosAtivo = true;
      estado.pagamentos.push({
        id: `pag-${Date.now()}`,
        idDeposito: '',
        tipoLib: 'nenhum',
        remValor: '',
        remTitulo: '',
        devValor: '',
      });
      agendarSave();
      render();
      return;
    }

    const remPag = target.closest<HTMLElement>('[data-remove-pag]');
    if (remPag) {
      const idx = Number(remPag.getAttribute('data-remove-pag'));
      estado.pagamentos.splice(idx, 1);
      agendarSave();
      render();
      return;
    }

    if (target.closest('[data-btn-copiar]')) {
      salvarRascunhoHcalc(estado.idProcesso, estado);
      const html = gerarMinutaDecisaoHcalc(estado);
      const ok = await copiarMinutaHtml(html);
      mostrarToast(
        ok
          ? '✅ Minuta de homologação copiada! Cole no editor do PJe (Ctrl+V).'
          : '⚠️ Falha ao copiar para o clipboard.',
        { tipo: ok ? 'sucesso' : 'aviso' },
      );
      return;
    }

    if (target.closest('[data-btn-inserir]')) {
      salvarRascunhoHcalc(estado.idProcesso, estado);
      const html = gerarMinutaDecisaoHcalc(estado);
      const inserido = inserirHtmlNoEditorPje(html);
      if (inserido) {
        mostrarToast('✅ Minuta inserida diretamente no editor do PJe!', { tipo: 'sucesso' });
      } else {
        const copiado = await copiarMinutaHtml(html);
        mostrarToast(
          copiado
            ? 'ℹ️ Editor não aberto — minuta copiada para o clipboard (Ctrl+V).'
            : '⚠️ Abra o editor do PJe ou clique em Copiar HTML.',
          { tipo: 'aviso' },
        );
      }
      return;
    }

    if (target.closest('[data-btn-baixar]')) {
      salvarRascunhoHcalc(estado.idProcesso, estado);
      const html = gerarMinutaDecisaoHcalc(estado);
      baixarHtmlMinuta(html, estado.idProcesso);
      mostrarToast('💾 Arquivo HTML da minuta baixado.', { tipo: 'sucesso' });
    }
  });

  render();

  if (estado.cumprimentoSentenca) {
    void carregarDadosProcessoRelacionado({
      forceReload: false,
      preservarManuais: true,
      idProcessoSelecionado: estado.processoPrincipalId || undefined,
    });
  }

  return root;
}

/**
 * Ponto de entrada completo do módulo HCalc no PJe (`/detalhe`):
 * 1) Coleta partes, timeline, peritos e `.PJC` via `prepararDadosProcessoHcalc`;
 * 2) Restaura rascunho salvo em `localStorage` ou lê automaticamente o documento/planilha PDF ativo via API;
 * 3) Abre o overlay lateral editável completo (com fallback para upload/drag-and-drop de PDF).
 */
export async function executarHcalcNoPje(opts: {
  idProcesso?: number | null;
  client?: PjeApiClient;
  forcarNovaPlanilha?: boolean;
} = {}): Promise<HTMLElement | null> {
  const client = opts.client ?? pjeClientPadrao;
  const pid =
    opts.idProcesso && Number.isFinite(Number(opts.idProcesso)) && Number(opts.idProcesso) > 0
      ? Number(opts.idProcesso)
      : extrairIdProcessoDaUrl();

  if (!pid) {
    mostrarToast('Abra um processo em /detalhe para executar a Homologação de Cálculos.', {
      tipo: 'aviso',
    });
    return null;
  }

  const card = criarCardProgresso(`🧮 Homologação de Cálculos (#${pid})`, [
    { id: 'prep', rotulo: 'Coletar partes, timeline e peritos (API)' },
    { id: 'planilha', rotulo: 'Ler planilha PDF / rascunho' },
    { id: 'overlay', rotulo: 'Abrir painel lateral HCalc' },
  ]);

  let prep: DadosPrepHcalc | null = null;
  try {
    card.setEtapa('prep', 'executando', 'consultando API do PJe...');
    prep = await prepararDadosProcessoHcalc(pid, client);
    card.setEtapa(
      'prep',
      'concluido',
      `${prep.partes.passivo.length} reclamada(s), ${prep.documentos.planilhas.length} planilha(s)`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    card.setEtapa('prep', 'erro', msg);
  }

  let estado: EstadoOverlayHcalc | null = null;
  const rascunho = opts.forcarNovaPlanilha ? null : carregarRascunhoHcalc(pid);

  if (rascunho) {
    card.setEtapa('planilha', 'concluido', 'rascunho restaurado do localStorage');
    estado = rascunho;
  } else {
    card.setEtapa('planilha', 'executando', 'lendo documento ativo ou planilha da timeline...');
    let extracao: ResultadoExtracaoPlanilhaPdf | null = null;
    try {
      extracao = await lerDocumentoAtivoHcalcApi({
        idProcesso: pid,
        client,
        ...montarOpcoesLeituraPlanilhaDePrep(prep),
      });
    } catch (errPdf) {
      console.warn('[RoboPJE][hcalc] Leitura automática da planilha falhou:', errPdf);
    }

    if (extracao) {
      card.setEtapa(
        'planilha',
        'concluido',
        `planilha #${extracao.resumo.idPlanilha || extracao.idArquivo || '?'} (${extracao.resumo.qualidade.percentual}%)`,
      );
    } else {
      card.setEtapa('planilha', 'ignorado', 'nenhuma planilha lida automaticamente (use "+ Planilha PDF")');
    }

    estado = criarEstadoInicialOverlayHcalc(pid, prep, extracao);
    salvarRascunhoHcalc(pid, estado);
  }

  card.setEtapa('overlay', 'executando', 'montando painel lateral...');
  const el = montarOverlayHcalc(estado, prep, client);
  card.setEtapa('overlay', 'concluido', 'painel pronto');
  card.finalizar(true, '✅ Painel HCalc aberto.');
  window.setTimeout(() => card.fechar(), 2500);
  return el;
}
