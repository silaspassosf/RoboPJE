import type {
  AcaoRegraPeticao,
  BlocoAnalise,
  CampoAlvoPeticao,
  CondicaoAnalise,
  CondicaoSimples,
  GrupoPeticaoId,
  OperadorCondicao,
  RegraPeticao,
} from '../regras-motor';

export interface ContextoConstrucaoCatalogo {
  acaoLiberacao: string;
  acaoEsclLiquidacao: string;
  condicoesHabilitacaoCejusc: CondicaoAnalise[];
  condicoesImpugnacaoLiq: CondicaoAnalise[];
}

export function c(
  campo: CampoAlvoPeticao,
  op: OperadorCondicao,
  valor?: CondicaoSimples['valor'],
  extra?: Omit<CondicaoSimples, 'campo' | 'op' | 'valor'>,
): CondicaoSimples {
  return {
    campo,
    op,
    ...(valor !== undefined ? { valor } : {}),
    ...extra,
  };
}

export function E(...condicoes: CondicaoAnalise[]): BlocoAnalise {
  return { combinador: 'E', condicoes };
}

export function OU(...condicoes: CondicaoAnalise[]): BlocoAnalise {
  return { combinador: 'OU', condicoes };
}

export function R(
  id: string,
  grupo: GrupoPeticaoId,
  nome: string,
  tooltip: string,
  analise: BlocoAnalise,
  acoes: AcaoRegraPeticao[],
): RegraPeticao {
  return { id, grupo, nome, tooltip, analise, acoes };
}

export const MODELO_PADRAO_POR_BOTAO_PET: Record<string, string> = {
  'Renúncia 112': 'xp112',
  'Transação HTE': 'xphte',
  'Acordo parcial': 'xpacopar',
  'Obrig. cumprida': 'xpcobf',
  'Retorno SERPJUD': 'xpserp',
  'Retorno RENAJUD': 'xprena',
  'Doc. novo Rda': 'xpdocrda',
  'Susp. autos princ.': 'xpsusp',
  'Dilação curta': 'xpdil',
  'Rosto ofício': 'xprosto',
  'Atraso <5d': 'xpatr5',
  'Testem. fora SP': 'xptest',
  'Indef. adiamento': 'xp765',
  'Hab. indiv. 185': 'xp185',
  'Art. 434 tardios': 'xp434',
  'Cert. juízo univ.': 'xpcju',
  'Indícios ativ.': 'xpsisin',
  'Indef. Tema 75': 'xptema75',
  'SISBAJUD ARGOS': 'xpargos',
  'Acordo padrão': 'xpacopad',
  'Urgência perito': 'xpperurg',
  'Planilha 2d': 'xp2dc',
  'Já decidido (836)': 'xp836',
};

export function btnGigs(nome: string): AcaoRegraPeticao {
  return { origem: 'actions', id: `gigs:${nome}`, tipoAcao: 'autogigs', nome };
}

export function btnDesp(nome: string, modelo?: string): AcaoRegraPeticao {
  return {
    origem: 'actions',
    id: modelo ? `despacho:${modelo}` : `despacho:${nome}`,
    tipoAcao: 'despacho',
    nome,
    ...(modelo ? { modelo } : {}),
  };
}

export function btnPet(nome: string, modelo?: string): AcaoRegraPeticao {
  return btnDesp(nome, modelo ?? MODELO_PADRAO_POR_BOTAO_PET[nome]);
}

export function acaoModulo(id: string, nome: string): AcaoRegraPeticao {
  return { origem: 'modulo', id, nome };
}

/**
 * Impede novo despacho de Assist quando a petição é o próprio parecer/peticionamento avulso do
 * assistente técnico, quando o polo não é de parte, ou quando já existe despacho de admissão dos
 * assistentes técnicos (inclusive "venham a ser nomeados futuramente").
 */
export const CONDICOES_ASSISTENTE_SEM_DESPACHO: CondicaoAnalise[] = [
  {
    campo: 'polo',
    op: 'nao_contem_qualquer',
    valor: 'advogado; perito; servidor; magistrado; terceiro',
  },
  { campo: 'descricao', op: 'nao_contem', valor: 'peticionamento avulso' },
  {
    campo: 'texto',
    op: 'nao_contem_qualquer',
    valor: 'apresentar suas conclusoes; parecer tecnico que se segue',
  },
  {
    campo: 'tl_ultimo_ato_texto',
    op: 'nao_contem_qualquer',
    valor:
      'venham a ser nomeados futuramente; admissao dos assistentes tecnicos; admissao dos assistentes; admitidos os assistentes; independentemente de novo despacho; autorizado o comparecimento ao local da pericia',
    atoTipo: 'despacho',
    atoQtd: 4,
  },
];
