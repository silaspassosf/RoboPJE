// Persistência de rascunhos e tipos de estado do overlay HCalc em localStorage.

import type { ResumoPlanilhaHcalc } from './parser';

export const HCALC_DRAFT_PREFIX = 'hcalc-overlay-draft:';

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

export function chaveDraftHcalc(idProc: string | number): string {
  const limpo = String(idProc || '').trim() || 'global';
  return `${HCALC_DRAFT_PREFIX}${limpo}`;
}

export function sanitizarEstadoRascunho(raw: unknown): EstadoOverlayHcalc | null {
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
