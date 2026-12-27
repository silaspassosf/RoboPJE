import type { PjeApiClient } from '@/core/http/pje-client';
import type { TimelineItem } from '@/pje-api/processo';
import {
  normPeticao,
  type AcaoRegraPeticao,
  type BlocoAnalise,
  type ContextoPeticao,
  type GrupoPeticaoId,
  type RegraPeticao,
  type TimelineDocPeticao,
} from '../regras';

/**
 * Rascunhos/minutas não assinadas retornados por `/timeline?somenteDocumentosAssinados=false`
 * possuem `data: null` e nenhum signatário — nunca devem contar como ato judicial proferido.
 */
export function ehRascunhoNaoAssinadoTimeline(doc: TimelineItem | TimelineDocPeticao): boolean {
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

export function tipoAtoJudicialDoc(doc: TimelineItem | TimelineDocPeticao): string {
  if (ehRascunhoNaoAssinadoTimeline(doc)) return '';
  const t = normPeticao(doc.tipo ?? doc.tipoDocumento ?? doc.titulo ?? '');
  if (t.startsWith('sentenca')) return 'sentenca';
  if (t.startsWith('decisao')) return 'decisao';
  if (t.startsWith('despacho')) return 'despacho';
  return '';
}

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

export function ehAcaoSomenteApagar(acao: AcaoRegraPeticao): boolean {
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

export function indicePrioridadeExecucaoRegra(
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

export interface ResultadoAcaoPeticaoExecutada {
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

export interface ExecutarRotinaPeticaoOptions {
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
