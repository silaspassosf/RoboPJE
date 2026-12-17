export type FaseProcessual = 'todas' | 'conhecimento' | 'liquidacao' | 'execucao';

export type CategoriaAcao =
  | 'despacho'
  | 'peticao'
  | 'autogigs'
  | 'anexar'
  | 'comunicacao'
  | 'retificacao'
  | 'movimento'
  | 'ferramentas';

export interface DivisorItem {
  tipo: 'divisor';
  id: string;
  rotulo: string;
  fase?: FaseProcessual;
}

export interface AcaoBotaoItem {
  tipo: 'acao';
  id: string;
  categoria: CategoriaAcao;
  nome: string;
  cor: string;
  fase?: FaseProcessual;
  oculto?: boolean;
  /** Para despachos: controla abertura de aba pós-salvo sem forçar DOM quando já enviado p/ assinatura. */
  abrirConferencia?: '' | 'sim' | 'nao';
  vinculo?: string;
  payload: Record<string, unknown>;
}

export type ItemAbaAcoes = DivisorItem | AcaoBotaoItem;

export interface GrupoAcoes {
  id: CategoriaAcao;
  nome: string;
  icone: string;
  itens: ItemAbaAcoes[];
}

export function filtrarItensPorFase(itens: ItemAbaAcoes[], fase: FaseProcessual): ItemAbaAcoes[] {
  if (fase === 'todas') return itens;
  const filtrados: ItemAbaAcoes[] = [];
  for (const item of itens) {
    if (!item.fase || item.fase === 'todas' || item.fase === fase) {
      filtrados.push(item);
    }
  }
  // Remove divisores vazios (sem nenhuma ação logo abaixo antes do próximo divisor)
  return filtrados.filter((item, idx) => {
    if (item.tipo !== 'divisor') return true;
    const prox = filtrados[idx + 1];
    return Boolean(prox && prox.tipo === 'acao');
  });
}
