import {
  AcaoRegraPeticao,
  CondicaoAnalise,
  ContextoPeticao,
  GrupoPeticaoId,
  OpcoesCatalogoPeticao,
  RegraPeticao,
  ResultadoAvaliacaoPeticao,
  avaliarAnalise,
} from './regras-motor';

// ── Catálogo dos 5 grupos de regras ──────────────────────────────────────────

const MODELO_PADRAO_POR_BOTAO_PET: Record<string, string> = {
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

function btnGigs(nome: string): AcaoRegraPeticao {
  return { origem: 'actions', id: `gigs:${nome}`, tipoAcao: 'autogigs', nome };
}

function btnDesp(nome: string, modelo?: string): AcaoRegraPeticao {
  return {
    origem: 'actions',
    id: modelo ? `despacho:${modelo}` : `despacho:${nome}`,
    tipoAcao: 'despacho',
    nome,
    ...(modelo ? { modelo } : {}),
  };
}

function btnPet(nome: string, modelo?: string): AcaoRegraPeticao {
  return btnDesp(nome, modelo ?? MODELO_PADRAO_POR_BOTAO_PET[nome]);
}

function acaoModulo(id: string, nome: string): AcaoRegraPeticao {
  return { origem: 'modulo', id, nome };
}

/**
 * Impede novo despacho de Assist quando a petição é o próprio parecer/peticionamento avulso do
 * assistente técnico, quando o polo não é de parte, ou quando já existe despacho de admissão dos
 * assistentes técnicos (inclusive "venham a ser nomeados futuramente").
 */
const CONDICOES_ASSISTENTE_SEM_DESPACHO: CondicaoAnalise[] = [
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

export function criarRegrasProntasPeticao(opcoes: OpcoesCatalogoPeticao = {}): RegraPeticao[] {
  const acaoLiberacao = opcoes.acaoLiberacao?.trim() || 'Lib0';
  const acaoEsclLiquidacao = opcoes.acaoEsclLiquidacao?.trim() || 'escl Perito';
  const nomeExcluido = opcoes.nomeExcluidoImpugnacao?.trim() || '';

  const condicoesHabilitacaoCejusc: CondicaoAnalise[] = [
    { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
    { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
    { campo: 'fase', op: 'contem', valor: 'conhecimento' },
    { campo: 'partes_todos_reus_tem_adv', op: 'contem', valor: 'sim' },
    { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'ata; audiencia' },
    { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'interesse cejusc' },
    { campo: 'audiencia_designada_dias', op: 'gte', valor: 30 },
  ];

  const condicoesImpugnacaoLiq: CondicaoAnalise[] = [
    { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
    { campo: 'fase', op: 'contem', valor: 'liquidacao' },
    { campo: 'partes_qtd_reus', op: 'eq', valor: '1' },
    { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
    { campo: 'partes_terceiro_termo', op: 'nao_contem', valor: 'perito' },
  ];
  if (nomeExcluido) {
    condicoesImpugnacaoLiq.push({ campo: 'partes_nome_termo', op: 'nao_contem', valor: nomeExcluido });
  }

  return [
    // ── REGRAS NULAS (PRECEDÊNCIA MÁXIMA): EMBARGOS DE DECLARAÇÃO E CONTRARRAZÕES ──
    {
      id: 'pet_rec_emb_decl',
      grupo: 'recurso',
      nome: 'Recurso: Embargos de Declaração -> Sem ação (ignorar)',
      tooltip: 'Identifica Embargos de Declaração pelo tipo da petição e ignora sem executar ação automática.',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'tipo', op: 'contem', valor: 'embargos de declaracao' }],
      },
      acoes: [],
    },
    {
      id: 'pet_rec_contrarrazoes_remessa',
      grupo: 'recurso',
      nome: 'Recurso: Contrarrazões (Conhecimento, completas) -> Remessa 2º Grau',
      tooltip:
        'Na fase de Conhecimento com sentença e decisão de admissibilidade de RO (rcte, rcda ou ambas), quando todas as partes obrigadas (reclamante e/ou todas as reclamadas com advogado + PJDP) já apresentaram contrarrazões, cancela audiências marcadas, fecha expedientes abertos e movimenta para Remeter ao 2º Grau via API.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'regex', valor: 'contra(?:r|[-\\s])razoes' },
              { campo: 'descricao', op: 'regex', valor: 'contra(?:r|[-\\s])razoes' },
            ],
          },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_contrarrazoes_pronta_remessa', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [acaoModulo('mod_remessa_2_grau', 'Remessa 2º Grau')],
    },
    {
      id: 'pet_rec_contrarrazoes',
      grupo: 'recurso',
      nome: 'Recurso: Contrarrazões (faltam partes / outra fase) -> Sem ação (apagar / skip)',
      tooltip:
        'Fallback para Contrarrazões pelo tipo ou descrição quando ainda faltam contrarrazões de alguma parte obrigada (adv/PJDP) ou fora da fase de Conhecimento: apaga/ignora sem executar ação.',
      analise: {
        combinador: 'OU',
        condicoes: [
          { campo: 'tipo', op: 'regex', valor: 'contra(?:r|[-\\s])razoes' },
          { campo: 'descricao', op: 'regex', valor: 'contra(?:r|[-\\s])razoes' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_manif_escl_periciais',
      grupo: 'pericias',
      nome: 'Perícias: Manifestação sobre esclarecimentos periciais (parte) -> Sem ação (ignorar / skip)',
      tooltip: 'Identifica manifestação/ciência/impugnação das partes sobre esclarecimentos periciais pela descrição (excluindo petições do perito) e ignora (skip), evitando falsos positivos na análise textual.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          { campo: 'tipo', op: 'nao_contem', valor: 'apresentacao de esclarecimentos' },
          {
            campo: 'descricao',
            op: 'regex',
            valor:
              '\\b(?:manifestacao|ciencia|impugnacao|discordancia|concordancia)\\s+(?:(?:sobre|acerca\\s+d[eo]s?|a[os]?|d[eo]s?)\\s+)?(?:os\\s+)?esclarecimentos(?:\\s+(?:periciais|d[oa]\\s+perit[oa]|ao\\s+laudo))?\\b|\\bsobre\\s+(?:os\\s+)?esclarecimentos\\s+(?:periciais|d[oa]\\s+perit[oa])\\b',
          },
        ],
      },
      acoes: [],
    },

    // ── GRUPO 1: APAGAR (separação mantida; sem criação de GIGS por enquanto) ──
    {
      id: 'pet_apagar_parecer_assistente',
      grupo: 'apagar',
      nome: 'Apagar: Parecer do assistente',
      tooltip: 'Identifica parecer do assistente técnico pela descrição e separa a petição no grupo Apagar (sem criar GIGS por enquanto).',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'parecer do assistente' }] },
      acoes: [],
    },
    {
      id: 'pet_apagar_razoes_carta',
      grupo: 'apagar',
      nome: 'Apagar: Razões finais / Carta convite',
      tooltip: 'Identifica razões finais ou carta convite pelo tipo da petição e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem_qualquer', valor: 'razoes finais; carta convite' }] },
      acoes: [],
    },
    {
      id: 'pet_apagar_manif_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (réplica/razões/preposição/substab.) em Conhecimento',
      tooltip: 'Identifica manifestação de réplica, razões finais, preposição ou substabelecimento em Conhecimento e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'replica; razoes finais; preposicao; substabelecimento' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_apagar_replica_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Réplica em Conhecimento',
      tooltip: 'Identifica réplica na fase de Conhecimento e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'replica' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_apagar_aguard_acordo',
      grupo: 'apagar',
      nome: 'Apagar: Tarefa Aguardando cumprimento de acordo',
      tooltip: 'Na tarefa Aguardando cumprimento de acordo (sem menção a descumprimento, inadimplemento ou custas), separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tarefa', op: 'contem', valor: 'aguardando cumprimento de acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'descricao', op: 'nao_contem', valor: 'inadimplemento' },
          { campo: 'descricao', op: 'nao_contem', valor: 'custas' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_apagar_manif_prep_subst',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (carta de preposição / substabelecimento)',
      tooltip: 'Identifica manifestação de carta de preposição ou substabelecimento pela descrição e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'carta de preposicao; substabelecimento' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_apagar_subst_reserva',
      grupo: 'apagar',
      nome: 'Apagar: Substabelecimento com reserva',
      tooltip: 'Identifica substabelecimento com reserva de poderes pelo tipo e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'substabelecimento com reserva' }] },
      acoes: [],
    },
    {
      id: 'pet_apagar_triagem_inicial',
      grupo: 'apagar',
      nome: 'Apagar: Fase Triagem inicial',
      tooltip: 'Quando o processo está na fase Triagem inicial, separa a petição no grupo Apagar (sem criar GIGS por enquanto).',
      analise: { combinador: 'E', condicoes: [{ campo: 'fase', op: 'contem', valor: 'triagem inicial' }] },
      acoes: [],
    },
    {
      id: 'pet_apagar_contestacao_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Contestação em Conhecimento',
      tooltip: 'Identifica contestação na fase de Conhecimento e separa no grupo Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'contestacao' },
              { campo: 'descricao', op: 'contem', valor: 'contestacao' },
            ],
          },
        ],
      },
      acoes: [],
    },

    // ── GRUPO 2: PERÍCIAS ──
    {
      id: 'pet_pericia_escl_liq',
      grupo: 'pericias',
      nome: `Perícias: Esclarecimentos em Liquidação -> Despacho ${acaoEsclLiquidacao}`,
      tooltip: 'Quando o perito apresenta esclarecimentos na fase de Liquidação, minuta o despacho de esclarecimentos da liquidação.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
        ],
      },
      acoes: [btnDesp(acaoEsclLiquidacao, 'aos esclarecimentos')],
    },
    {
      id: 'pet_pericia_escl_encerra',
      grupo: 'pericias',
      nome: 'Perícias: Esclarecimentos em Conhecimento (Audiência Julgamento/Encerramento) -> Despacho Escl Encerra',
      tooltip: 'Quando o perito apresenta esclarecimentos em Conhecimento e a audiência designada é de Julgamento ou Encerramento, minuta o despacho Escl Encerra (2 dias, intima todos, sem perito, sem PEC, modelo encerrada a i).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'audiencia_designada_tipo', op: 'contem_qualquer', valor: 'julgamento; encerramento' },
        ],
      },
      acoes: [btnDesp('Escl Encerra', 'encerrada a i')],
    },
    {
      id: 'pet_pericia_escl',
      grupo: 'pericias',
      nome: 'Perícias: Esclarecimentos (geral) -> Despacho Escl Perito',
      tooltip: 'Quando o perito apresenta esclarecimentos (caso geral), minuta o despacho Escl Perito.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Escl Perito', 'Conhecimento - Ciencia dos esclarecimentos do Perito')],
    },
    {
      id: 'pet_pericia_laudo',
      grupo: 'pericias',
      nome: 'Perícias: Apresentação de laudo pericial -> Despacho Laudo + Finalizar Perícia',
      tooltip: 'Quando o perito apresenta laudo pericial, minuta o despacho de ciência do laudo e finaliza a perícia.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'apresentacao de laudo pericial' },
        ],
      },
      acoes: [btnDesp('Laudo'), acaoModulo('mod_finalizar_pericia', 'Finalizar Perícia')],
    },
    {
      id: 'pet_pericia_data',
      grupo: 'pericias',
      nome: 'Perícias: Indicação de data -> GIGS Aud -1 + Despacho Data Pericia',
      tooltip: 'Quando o perito indica data de perícia, cria GIGS Aud -1 e minuta o despacho de ciência da data.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'indicacao de data' },
        ],
      },
      acoes: [btnGigs('Aud -1'), btnDesp('Data Pericia')],
    },
    {
      id: 'pet_pericia_exames',
      grupo: 'pericias',
      nome: 'Perícias: Manifestação solicitando exames/prontuário -> Despacho Exames Perito',
      tooltip: 'Quando o perito solicita exames ou prontuário, minuta o despacho Exames Perito.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:exames?\\s+(?:medicos?|complementares)|possa\\s+concluir\\s+o\\s+laudo|prontuario|apresenta\\w*\\s+exames?)\\b',
          },
        ],
      },
      acoes: [btnDesp('Exames Perito')],
    },
    {
      id: 'pet_pericia_geral',
      grupo: 'pericias',
      nome: 'Perícias: Outra petição de perito -> Despacho Laudo',
      tooltip: 'Para demais petições de perito não enquadradas nas regras específicas, minuta o despacho Laudo.',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'eh_perito', op: 'contem', valor: 'sim' }],
      },
      acoes: [btnDesp('Laudo')],
    },

    // ── GRUPO 3: RECURSO ──
    {
      id: 'pet_rec_ro_rte',
      grupo: 'recurso',
      nome: 'Recurso: Recurso Ordinário (Polo Ativo) -> RO Rte',
      tooltip: 'Quando o polo ativo interpõe Recurso Ordinário em Conhecimento, minuta o despacho RO Rte.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'recurso ordinario' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
        ],
      },
      acoes: [btnDesp('RO Rte')],
    },
    {
      id: 'pet_rec_ro_rda',
      grupo: 'recurso',
      nome: 'Recurso: Recurso Ordinário (Polo Passivo) -> RO Rda',
      tooltip: 'Quando o polo passivo interpõe Recurso Ordinário em Conhecimento, minuta o despacho RO Rda.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'recurso ordinario' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
        ],
      },
      acoes: [btnDesp('RO Rda')],
    },
    {
      id: 'pet_rec_emb_exec',
      grupo: 'recurso',
      nome: 'Recurso: Embargos à Execução -> Defesa EmbExec',
      tooltip: 'Quando há Embargos à Execução na fase de Execução, minuta o despacho Defesa EmbExec.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'embargos a execucao' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
        ],
      },
      acoes: [btnDesp('Defesa EmbExec')],
    },
    {
      id: 'pet_rec_ai_liq_exec',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Instrumento (Liq./Exec.) -> AI Liq/Exec',
      tooltip: 'Quando há Agravo de Instrumento em Liquidação ou Execução, minuta o despacho AI Liq/Exec.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de instrumento' },
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
        ],
      },
      acoes: [btnDesp('AI Liq/Exec')],
    },
    {
      id: 'pet_rec_ai_conhec',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Instrumento (Conhecimento) -> AI Conhec',
      tooltip: 'Quando há Agravo de Instrumento na fase de Conhecimento, minuta o despacho AI Conhec.',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'tipo', op: 'contem', valor: 'agravo de instrumento' }],
      },
      acoes: [btnDesp('AI Conhec')],
    },
    {
      id: 'pet_rec_agp_idpj',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Execução + Sentença IDPJ no cabeçalho) -> AGP IDPJ (em idpj)',
      tooltip:
        'Quando há Agravo de Petição na fase de Execução contra sentença anterior com contexto de incidente de desconsideração/IDPJ no cabeçalho (primeiros 2000 caracteres), minuta a decisão de admissibilidade com o modelo "em idpj" (prazo 8 dias).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'regex',
            valor:
              '^[\\s\\S]{0,2000}\\b(?:incidente\\s+de\\s+desconsideracao(?:\\s+da\\s+personalidade(?:\\s+juridica)?)?|desconsideracao\\s+da\\s+personalidade(?:\\s+juridica)?|despersonalizacao\\s+da\\s+pessoa\\s+juridica|idpj)\\b',
            atoTipo: 'sentenca',
            atoQtd: 1,
          },
        ],
      },
      acoes: [acaoModulo('mod_despacho_agp_idpj', 'AGP IDPJ (em idpj)')],
    },
    {
      id: 'pet_rec_agp_sentenca',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Sentença geral) -> AGP',
      tooltip: 'Quando há Agravo de Petição contra sentença geral, minuta o despacho AGP.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
        ],
      },
      acoes: [btnDesp('AGP')],
    },
    {
      id: 'pet_rec_agp_interloc',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Decisão/Despacho interloc.) -> AGP Interloc',
      tooltip: 'Quando há Agravo de Petição contra decisão ou despacho interlocutório, minuta o despacho AGP Interloc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'nao_contem', valor: 'sentenca' },
        ],
      },
      acoes: [btnDesp('AGP Interloc')],
    },

    // ── GRUPO 4: DIRETOS ──
    {
      id: 'pet_dir_hab_div_excl_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso + exclusão + elegível CEJUSC) -> Hab Div+Excl + Interesse CEJUSC + Limpar DOM',
      tooltip: 'Na habilitação em Conhecimento com adv. diverso e pedido de exclusão quando todas as reclamadas têm advogado, sem ata/despacho CEJUSC e com audiência >= 30 dias, cria GIGS Hab Div+Excl, minuta Interesse CEJUSC e limpa DOM.',
      analise: {
        combinador: 'E',
        condicoes: [
          ...condicoesHabilitacaoCejusc,
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [
        btnGigs('Hab Div+Excl'),
        btnDesp('Interesse CEJUSC'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_div_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso + elegível CEJUSC) -> Hab Adv Div + Interesse CEJUSC + Limpar DOM',
      tooltip: 'Na habilitação em Conhecimento com adv. diverso quando todas as reclamadas têm advogado, sem ata/despacho CEJUSC e com audiência >= 30 dias, cria GIGS Hab Adv Div, minuta Interesse CEJUSC e limpa DOM.',
      analise: {
        combinador: 'E',
        condicoes: [
          ...condicoesHabilitacaoCejusc,
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [
        btnGigs('Hab Adv Div'),
        btnDesp('Interesse CEJUSC'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_excl_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (pede exclusão + elegível CEJUSC) -> Hab Exclusao + Interesse CEJUSC + Limpar DOM',
      tooltip: 'Na habilitação em Conhecimento com pedido de exclusão quando todas as reclamadas têm advogado, sem ata/despacho CEJUSC e com audiência >= 30 dias, cria GIGS Hab Exclusao, minuta Interesse CEJUSC e limpa DOM.',
      analise: {
        combinador: 'E',
        condicoes: [
          ...condicoesHabilitacaoCejusc,
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [
        btnGigs('Hab Exclusao'),
        btnDesp('Interesse CEJUSC'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (Conhecimento + todos réus c/ adv + aud >= 30d + sem ata/CEJUSC) -> Interesse CEJUSC + Limpar DOM',
      tooltip: 'Na habilitação em Conhecimento quando todas as empresas do polo passivo têm advogado, não há ata de audiência nem despacho Interesse CEJUSC anterior e a audiência designada está a >= 30 dias corridos, minuta Interesse CEJUSC e limpa DOM.',
      analise: {
        combinador: 'E',
        condicoes: [...condicoesHabilitacaoCejusc],
      },
      acoes: [
        btnDesp('Interesse CEJUSC'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_div_excl',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso + pede exclusão) -> Hab Div+Excl + Limpar DOM',
      tooltip: 'Na habilitação assinada por advogado diverso que também pede exclusão (quando não elegível a Interesse CEJUSC), cria GIGS Hab Div+Excl e limpa DOM/lembrete.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [
        btnGigs('Hab Div+Excl'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_div',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso) -> Hab Adv Div + Limpar DOM',
      tooltip: 'Na habilitação assinada por advogado diverso dos cadastrados (quando não elegível a Interesse CEJUSC), cria GIGS Hab Adv Div e limpa DOM/lembrete.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
          { campo: 'pet_assinante_eh_adv', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [
        btnGigs('Hab Adv Div'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_excl',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (pede exclusão) -> Hab Exclusao + Limpar DOM',
      tooltip: 'Na habilitação com pedido de exclusão de advogado/cadastro (quando não elegível a Interesse CEJUSC), cria GIGS Hab Exclusao e limpa DOM/lembrete.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [
        btnGigs('Hab Exclusao'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_dom',
      grupo: 'diretos',
      nome: 'Diretos: Solicitação de Habilitação -> Limpar DOM (se passivo c/ adv)',
      tooltip: 'Em solicitação de habilitação geral (não habilitação de crédito), limpa chips DOM e lembrete de Correios se o passivo já tem advogado.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'credito' },
        ],
      },
      acoes: [acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)')],
    },
    {
      id: 'pet_dir_renuncia_112',
      grupo: 'diretos',
      nome: 'Diretos: Renúncia de mandato (art. 112 CPC) -> Petição Renúncia 112',
      tooltip: 'Quando há renúncia de mandato (art. 112 CPC, exceto § 2º com outros advogados constituídos), minuta o despacho Renúncia 112 (xp112).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'renuncia' },
              { campo: 'descricao', op: 'contem', valor: 'renuncia' },
            ],
          },
          { campo: 'texto', op: 'contem_qualquer', valor: 'art. 112; artigo 112; renuncia ao mandato; renuncia de poderes; renuncia de mandato' },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: '§ 2; §2; paragrafo 2; paragrafo segundo; continuara sendo representad; continua representad; outros advogados; dispensa-se a comunicacao; deixou de notificar',
          },
        ],
      },
      acoes: [btnPet('Renúncia 112')],
    },
    {
      id: 'pet_dir_transacao_hte',
      grupo: 'diretos',
      nome: 'Diretos: Transação extrajudicial (HTE) em Conhecimento -> Petição Transação HTE',
      tooltip: 'Quando há transação/acordo extrajudicial (HTE) em Conhecimento, minuta o despacho Transação HTE (xphte).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem_qualquer', valor: 'transacao extrajudicial; acordo extrajudicial' },
              { campo: 'descricao', op: 'contem_qualquer', valor: 'transacao extrajudicial; acordo extrajudicial; hte' },
              { campo: 'texto', op: 'contem_qualquer', valor: 'transacao extrajudicial; homologacao de acordo extrajudicial; jurisdicao voluntaria' },
            ],
          },
          { campo: 'tl_ultimo_ato_tipo', op: 'nao_contem', valor: 'sentenca' },
          { campo: 'descricao', op: 'nao_contem', valor: 'custas' },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: 'comprovante de pagamento das custas; comprovante de recolhimento de custas; pagamento das custas processuais; recolhimento das custas',
          },
        ],
      },
      acoes: [btnPet('Transação HTE')],
    },
    {
      id: 'pet_dir_acordo_parcial',
      grupo: 'diretos',
      nome: 'Diretos: Acordo parcial em Execução -> Petição Acordo parcial',
      tooltip: 'Quando há acordo parcial na fase de Execução, minuta o despacho Acordo parcial (xpacopar).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'acordo parcial' },
              { campo: 'texto', op: 'contem', valor: 'acordo parcial' },
            ],
          },
        ],
      },
      acoes: [btnPet('Acordo parcial')],
    },
    {
      id: 'pet_dir_ratificacao_acordo_hte',
      grupo: 'diretos',
      nome: 'Diretos: Ratificação do acordo em HTE -> Sentença HTE (de hte)',
      tooltip: 'Quando o processo é da classe HTE e a petição informa ratificação do acordo, minuta diretamente a Sentença de homologação com o modelo "de hte".',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'classe_judicial', op: 'contem_qualquer', valor: 'hte; transacao extrajudicial' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'ratificacao do acordo' },
              { campo: 'descricao', op: 'contem_todos', valor: 'ratifica; acordo' },
            ],
          },
        ],
      },
      acoes: [acaoModulo('mod_sentenca_de_hte', 'Sentença HTE (de hte)')],
    },
    {
      id: 'pet_dir_ratificacao_acordo',
      grupo: 'diretos',
      nome: 'Diretos: Ratificação do acordo -> Sentença Acordo padrão (xpacopad)',
      tooltip: 'Quando a petição informa ratificação do acordo, minuta diretamente a Sentença de homologação de acordo (Acordo padrão / xpacopad).',
      analise: {
        combinador: 'OU',
        condicoes: [
          { campo: 'descricao', op: 'contem', valor: 'ratificacao do acordo' },
          { campo: 'descricao', op: 'contem_todos', valor: 'ratifica; acordo' },
        ],
      },
      acoes: [btnPet('Acordo padrão')],
    },
    {
      id: 'pet_dir_acordo_ratificar',
      grupo: 'diretos',
      nome: 'Diretos: Acordo (sem ratificação) -> Ratificar',
      tooltip: 'Quando o tipo é Acordo sem ratificação prévia (nem outra petição ratificando/homologando no mesmo processo), minuta o despacho para ratificação (Ratificar).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'ratificacao do acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'ratifica' },
        ],
      },
      acoes: [btnDesp('Ratificar')],
    },
    {
      id: 'pet_dir_quesitos_assist',
      grupo: 'diretos',
      nome: 'Diretos: Quesitos em Conhecimento (indica assistente, sem despacho futuro) -> GIGS aud (xs audx) + Assist',
      tooltip: 'Em quesitos na fase de Conhecimento com indicação de assistente técnico (sem despacho de nomeação futura), cria GIGS xs audx e minuta o despacho Assist. Não dispara se a petição for do próprio assistente/peticionamento avulso ou se já houver despacho de admissão dos assistentes.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'quesitos' },
              { campo: 'descricao', op: 'contem', valor: 'quesitos' },
            ],
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'indicar assistente; indicar assistentes; assistente tecnico; assistentes tecnicos',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem',
            valor: 'venham a ser nomeados futuramente',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          ...CONDICOES_ASSISTENTE_SEM_DESPACHO,
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_dir_quesitos_apagar',
      grupo: 'diretos',
      nome: 'Diretos: Quesitos em Conhecimento (sem indicação de assistente) -> Separar (Apagar)',
      tooltip: 'Em quesitos na fase de Conhecimento sem indicação de assistente técnico, separa a petição como Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'quesitos' },
              { campo: 'descricao', op: 'contem', valor: 'quesitos' },
            ],
          },
          { campo: 'texto', op: 'nao_contem', valor: 'indicar assistente' },
          { campo: 'texto', op: 'nao_contem', valor: 'indicar assistentes' },
          { campo: 'texto', op: 'nao_contem', valor: 'assistente tecnico' },
          { campo: 'texto', op: 'nao_contem', valor: 'assistentes tecnicos' },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao laudo' },
          { campo: 'texto', op: 'nao_contem', valor: 'quesitos complementares' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_dir_coaf',
      grupo: 'diretos',
      nome: 'Diretos: COAF -> Nao COAF',
      tooltip: 'Quando a descrição menciona COAF, minuta o despacho de indeferimento (Nao COAF).',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'coaf' }] },
      acoes: [btnDesp('Nao COAF')],
    },
    {
      id: 'pet_dir_simba',
      grupo: 'diretos',
      nome: 'Diretos: SIMBA -> Nao SIMBA',
      tooltip: 'Quando a descrição menciona SIMBA, minuta o despacho de indeferimento (Nao SIMBA).',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'simba' }] },
      acoes: [btnDesp('Nao SIMBA')],
    },
    {
      id: 'pet_dir_teimosinha_recente',
      grupo: 'diretos',
      nome: 'Diretos: Teimosinha / SISBAJUD (< 6 meses) -> Auditoria Timeline (desvio IDPJ)',
      tooltip: 'Quando a descrição pede teimosinha ou SISBAJUD (sem suspensão/cancelamento), verifica primeiro se há IDPJ em curso (desviando para idpjsusp) e depois audita a timeline (regra editável de 6 meses / 180d).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem_qualquer', valor: 'teimosinha; sisbajud' },
          { campo: 'descricao', op: 'nao_contem', valor: 'suspens' },
          { campo: 'descricao', op: 'nao_contem', valor: 'cancel' },
          { campo: 'descricao', op: 'nao_contem', valor: 'flexibiliz' },
          { campo: 'descricao', op: 'nao_contem', valor: 'desbloque' },
          { campo: 'tl_ultimo_sisbajud_dias', op: 'lte', valor: 179 },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_dir_teimosinha',
      grupo: 'diretos',
      nome: 'Diretos: Teimosinha / SISBAJUD -> Auditoria Timeline (desvio IDPJ + 6 meses)',
      tooltip: 'Quando a descrição pede teimosinha ou SISBAJUD (sem suspensão/cancelamento), verifica primeiro se há IDPJ em curso (desviando para idpjsusp) e depois audita a timeline conforme prazos editáveis (ao deferir Teimosinha gera GIGS 1,,xs teimosinha + 1,,xs sigilo e minuta Teim).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem_qualquer', valor: 'teimosinha; sisbajud' },
          { campo: 'descricao', op: 'nao_contem', valor: 'suspens' },
          { campo: 'descricao', op: 'nao_contem', valor: 'cancel' },
          { campo: 'descricao', op: 'nao_contem', valor: 'flexibiliz' },
          { campo: 'descricao', op: 'nao_contem', valor: 'desbloque' },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_dir_recurso_adesivo',
      grupo: 'diretos',
      nome: 'Diretos: Recurso Adesivo -> Rec Adesivo',
      tooltip: 'Quando o tipo da petição é Recurso Adesivo, minuta o despacho Rec Adesivo.',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'recurso adesivo' }] },
      acoes: [btnDesp('Rec Adesivo')],
    },
    {
      id: 'pet_dir_calc_passivo',
      grupo: 'diretos',
      nome: 'Diretos: Apresentação de cálculos pelo Polo Passivo (Liq./Exec.) -> Concordar',
      tooltip: 'Na apresentação de cálculos pelo polo passivo em Liquidação ou Execução, minuta o despacho Concordar.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'apresentacao de calculos' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_calc_contestar',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu com adv.) -> Contestar Calc',
      tooltip: 'Em petição de cálculos após despacho determinando liquidação, com réu representado por advogado, minuta o despacho Contestar Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'para apresentar calculos de liquidacao; apresentar os calculos de liquidacao; apresente os calculos de liquidacao; apresentacao de calculos de liquidacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Contestar Calc')],
    },
    {
      id: 'pet_dir_calc_revel',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu revel) -> Revel Calc',
      tooltip: 'Em petição de cálculos após despacho determinando liquidação, com réu revel sem advogado, minuta o despacho Revel Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'para apresentar calculos de liquidacao; apresentar os calculos de liquidacao; apresente os calculos de liquidacao; apresentacao de calculos de liquidacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Revel Calc')],
    },
    {
      id: 'pet_dir_calculos',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (geral) -> Resp Calc',
      tooltip: 'Em petição de cálculos (caso geral), minuta o despacho Resp Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          { campo: 'tipo', op: 'nao_contem', valor: 'planilha de atualizacao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Resp Calc')],
    },
    {
      id: 'pet_dir_assistente',
      grupo: 'diretos',
      nome: 'Diretos: Assistente (tipo) -> GIGS aud (xs audx) + Despacho Assist',
      tooltip: 'Quando o tipo da petição é indicação de assistente, cria GIGS xs audx e minuta o despacho Assist. Não dispara se a petição for do próprio assistente/peticionamento avulso ou se já houver despacho de admissão dos assistentes.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'assistente' },
          ...CONDICOES_ASSISTENTE_SEM_DESPACHO,
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_dir_impugnacao_calc_todas_reus',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação de cálculos em Liquidação/Execução (todas reclamadas c/ adv/PJDP manifestaram) -> Concordar',
      tooltip: 'Na Liquidação ou Execução (excluindo IDPJ), diante de impugnação do polo passivo com contexto de cálculos/planilha após despacho intimando para contestar cálculos (art. 879 CLT), quando todas as reclamadas com advogado/PJDP já se manifestaram, minuta o despacho Concordar.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'idpj' },
          { campo: 'polo', op: 'nao_contem', valor: 'ativo' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
              { campo: 'descricao', op: 'contem', valor: 'impugnacao' },
            ],
          },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:calculos?|planilha|pje[-\\s]?calc|art\\.?\\s*879|liquidacao\\s+de\\s+sentenca)\\b',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'contestar os calculos; contestar calculos; impugnar os calculos; impugnacao aos calculos; manifestar-se sobre os calculos; manifestar sobre os calculos; art. 879; art 879; concordancia ou impugnacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'tl_todas_reclamadas_manifestaram', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_impugnacao_calc_falta_reu_apagar',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação de cálculos em Liquidação/Execução (falta reclamada c/ adv/PJDP manifestar) -> Separar (Apagar)',
      tooltip: 'Na Liquidação ou Execução (excluindo IDPJ), diante de impugnação de cálculos do polo passivo após despacho intimando para contestar cálculos (art. 879 CLT), quando ainda falta reclamada com advogado/PJDP se manifestar, não executa despacho e separa como Apagar (sem ação).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'idpj' },
          { campo: 'polo', op: 'nao_contem', valor: 'ativo' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
              { campo: 'descricao', op: 'contem', valor: 'impugnacao' },
            ],
          },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:calculos?|planilha|pje[-\\s]?calc|art\\.?\\s*879|liquidacao\\s+de\\s+sentenca)\\b',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'contestar os calculos; contestar calculos; impugnar os calculos; impugnacao aos calculos; manifestar-se sobre os calculos; manifestar sobre os calculos; art. 879; art 879; concordancia ou impugnacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'tl_todas_reclamadas_manifestaram', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_dir_impugnacao_liq',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação em Liquidação (1 réu c/ adv, sem perito) -> Concordar',
      tooltip: 'Em impugnação na Liquidação com apenas um réu com advogado e sem perito terceiro, minuta o despacho Concordar.',
      analise: {
        combinador: 'E',
        condicoes: condicoesImpugnacaoLiq,
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_caged',
      grupo: 'diretos',
      nome: 'Diretos: CAGED -> GIGS pec + Despacho Prevjud',
      tooltip: 'Quando a descrição menciona CAGED, cria GIGS xs pec e minuta o despacho Prevjud.',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'caged' }] },
      acoes: [btnGigs('pec'), btnDesp('Prevjud')],
    },
    {
      id: 'pet_dir_concordancia_liq',
      grupo: 'diretos',
      nome: 'Diretos: Concordância em Liquidação -> GIGS Homologacao',
      tooltip: 'Quando há concordância com cálculos na fase de Liquidação, cria GIGS Homologacao.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem', valor: 'concordancia' },
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
        ],
      },
      acoes: [btnGigs('Homologacao')],
    },
    {
      id: 'pet_dir_impug_pos_escl',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação do Polo Ativo após esclarecimentos em Conhecimento -> Pós-Escl Nada',
      tooltip: 'Em impugnação do polo ativo em Conhecimento após esclarecimentos periciais, minuta o despacho Pós-Escl Nada.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'impugnacao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Pós-Escl Nada')],
    },
    {
      id: 'pet_dir_desistencia',
      grupo: 'diretos',
      nome: 'Diretos: Desistência em Conhecimento (sem contestação na timeline) -> Homol Desist',
      tooltip: 'Em pedido de desistência na fase de Conhecimento sem contestação nos autos, minuta o despacho Homol Desist.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desistencia' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'nao_contem', valor: 'contestacao' },
        ],
      },
      acoes: [btnDesp('Homol Desist')],
    },
    {
      id: 'pet_dir_aditamento_sem_adv',
      grupo: 'diretos',
      nome: 'Diretos: Aditamento/Emenda em Conhecimento (sem reclamada c/ adv) -> Despacho Inicial Substitutiva (aditamento - a)',
      tooltip: 'Quando há aditamento ou emenda à inicial na fase de Conhecimento (por tipo ou descrição) e nenhuma reclamada possui advogado constituído, minuta o despacho "aditamento - a" (2 dias, intimando o reclamante) para apresentação de inicial substitutiva.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem_qualquer', valor: 'emenda a inicial; emenda; aditamento' },
              { campo: 'descricao', op: 'contem_qualquer', valor: 'aditamento; emenda a inicial; emenda da inicial' },
            ],
          },
        ],
      },
      acoes: [acaoModulo('mod_despacho_inicialsub', 'Despacho Inicial Substitutiva (aditamento - a)')],
    },
    {
      id: 'pet_dir_aditamento',
      grupo: 'diretos',
      nome: 'Diretos: Emenda à inicial / Aditamento em Conhecimento (com reclamada c/ adv) -> Recebe Aditam',
      tooltip: 'Em emenda à inicial ou aditamento na fase de Conhecimento (por tipo ou descrição) quando já há reclamada com advogado constituído, minuta o despacho Recebe Aditam.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tipo', op: 'contem_qualquer', valor: 'emenda a inicial; emenda; aditamento' },
              { campo: 'descricao', op: 'contem_qualquer', valor: 'aditamento; emenda a inicial; emenda da inicial' },
            ],
          },
        ],
      },
      acoes: [btnDesp('Recebe Aditam')],
    },
    {
      id: 'pet_dir_cont_idpj',
      grupo: 'diretos',
      nome: 'Diretos: Contestação/Impugnação de IDPJ (Polo Passivo em Execução) -> Ciência Cont IDPJ',
      tooltip: 'Em contestação ou impugnação de IDPJ pelo polo passivo na Execução, minuta o despacho Ciência Cont IDPJ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'tipo', op: 'contem_qualquer', valor: 'contestacao; impugnacao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'idpj; desconsideracao' },
        ],
      },
      acoes: [btnDesp('Ciência Cont IDPJ')],
    },
    {
      id: 'pet_dir_idpj_sem_jucesp',
      grupo: 'diretos',
      nome: 'Diretos: Pedido de IDPJ sem anexo e sem JUCESP / contrato social / ficha cadastral -> JUCESP IDPJ',
      tooltip: 'Em pedido de IDPJ na Execução sem anexos e sem JUCESP, contrato social ou ficha cadastral no texto, minuta o despacho JUCESP IDPJ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desconsideracao da personalidade' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'pet_tem_anexo', op: 'nao_contem', valor: 'sim' },
          { campo: 'texto', op: 'nao_contem', valor: 'jucesp' },
          { campo: 'texto', op: 'nao_contem', valor: 'contrato social' },
          { campo: 'texto', op: 'nao_contem', valor: 'ficha cadastral' },
        ],
      },
      acoes: [btnDesp('JUCESP IDPJ')],
    },
    {
      id: 'pet_dir_idpj_com_anexo',
      grupo: 'diretos',
      nome: 'Diretos: Pedido de IDPJ (tipo) com anexo em Execução -> Despacho IDPJ Geral',
      tooltip: 'Em petição protocolada como Incidente de Desconsideração da Personalidade Jurídica pelo polo ativo na Execução acompanhada de anexo (ex.: ficha JUCESP), minuta o despacho IDPJ Geral.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desconsideracao da personalidade' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'pet_tem_anexo', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [btnDesp('IDPJ Geral')],
    },
    {
      id: 'pet_dir_obrig_cumprida',
      grupo: 'diretos',
      nome: 'Diretos: Cumprimento de obrigação de fazer em Liquidação -> Petição Obrig. cumprida',
      tooltip: 'Quando informa cumprimento efetivo de obrigação de fazer na Liquidação (excluindo pedidos de dilação/prorrogação de prazo), minuta o despacho Obrig. cumprida (xpcobf).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'cumprimento da obrigacao de fazer; obrigacao de fazer cumprida; baixa na ctps; baixa em ctps; retificacao da ctps; retificacao em ctps; anotacao na ctps; anotacao em ctps; anotacao de saida em ctps; anotacao da ctps; ctps digital; entrega das guias',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'dilacao' },
          { campo: 'texto', op: 'nao_contem', valor: 'prorrogacao' },
          { campo: 'texto', op: 'nao_contem', valor: 'prazo suplementar' },
          { campo: 'texto', op: 'nao_contem', valor: 'prazo adicional' },
          { campo: 'descricao', op: 'nao_contem', valor: 'dilacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'prorrogacao' },
        ],
      },
      acoes: [btnPet('Obrig. cumprida')],
    },
    {
      id: 'pet_dir_retorno_serpjud',
      grupo: 'diretos',
      nome: 'Diretos: Retorno SERPJUD em Execução -> Petição Retorno SERPJUD',
      tooltip: 'Quando informa retorno de pesquisa SERPJUD na Execução, minuta o despacho Retorno SERPJUD (xpserp).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'serpjud' },
              { campo: 'tipo', op: 'contem', valor: 'serpjud' },
            ],
          },
        ],
      },
      acoes: [btnPet('Retorno SERPJUD')],
    },
    {
      id: 'pet_dir_retorno_renajud',
      grupo: 'diretos',
      nome: 'Diretos: Retorno RENAJUD em Execução -> Petição Retorno RENAJUD',
      tooltip: 'Quando informa retorno de pesquisa RENAJUD na Execução, minuta o despacho Retorno RENAJUD (xprena).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; retorno' },
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; resposta' },
              { campo: 'descricao', op: 'contem_todos', valor: 'renajud; resultado' },
            ],
          },
        ],
      },
      acoes: [btnPet('Retorno RENAJUD')],
    },
    {
      id: 'pet_dir_doc_novo_rda',
      grupo: 'diretos',
      nome: 'Diretos: Documento novo (Polo Ativo em Conhecimento) -> Petição Doc. novo Rda',
      tooltip: 'Quando o polo ativo junta documento novo em Conhecimento, minuta o despacho Doc. novo Rda (xpdocrda).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'descricao', op: 'contem', valor: 'documento novo' },
        ],
      },
      acoes: [btnPet('Doc. novo Rda')],
    },
    {
      id: 'pet_dir_susp_autos_princ',
      grupo: 'diretos',
      nome: 'Diretos: Suspensão/Sobrestamento (autos principais em Execução) -> Petição Susp. autos princ.',
      tooltip: 'Quando pede suspensão ou sobrestamento vinculado aos autos principais na Execução, minuta o despacho Susp. autos princ. (xpsusp).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'descricao', op: 'contem', valor: 'autos principais' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'suspens; sobrest' },
        ],
      },
      acoes: [btnPet('Susp. autos princ.')],
    },
    {
      id: 'pet_dir_dilacao_curta',
      grupo: 'diretos',
      nome: 'Diretos: Dilação curta (48h / 2–3 dias) -> Petição Dilação curta',
      tooltip: 'Quando pede dilação curta de prazo (48h ou 2 a 3 dias), minuta o despacho Dilação curta (xpdil).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'contem', valor: 'dilacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'curta; 2 dias; 3 dias; 48 horas' },
        ],
      },
      acoes: [btnPet('Dilação curta')],
    },
    {
      id: 'pet_dir_custas_exti_acordo',
      grupo: 'diretos',
      nome: 'Diretos: Juntada/Comprovante de Custas em Liquidação/Execução (ata/despacho anterior de acordo) -> Registrar Custas + ExtiAcordo',
      tooltip: 'Na Liquidação ou Execução, quando a descrição comprova recolhimento de custas e o ato/ata anterior trata de acordo/extinção, transita se necessário para Aguardando cumprimento de acordo (462), registra o cumprimento da rubrica Custas via API e minuta ExtiAcordo (extacor) se todas as obrigações do acordo estiverem cumpridas.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'classe_judicial', op: 'contem_qualquer', valor: 'hte; transacao extrajudicial' },
                  { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
                ],
              },
            ],
          },
          { campo: 'descricao', op: 'contem', valor: 'custas' },
          { campo: 'texto', op: 'nao_contem', valor: 'isencao de custas' },
          { campo: 'texto', op: 'nao_contem', valor: 'dispensa de custas' },
          {
            combinador: 'OU',
            condicoes: [
              {
                combinador: 'E',
                condicoes: [
                  {
                    campo: 'tl_ultimo_ato_texto',
                    op: 'contem_qualquer',
                    valor: 'extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo; homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado',
                    atoTipo: 'despacho',
                    atoQtd: 2,
                  },
                  {
                    campo: 'tl_ultimo_ato_texto',
                    op: 'contem_qualquer',
                    valor: 'acordo; presumo quitado; quitado; custas',
                    atoTipo: 'despacho',
                    atoQtd: 2,
                  },
                ],
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; homologacao de acordo; acordo homologado; conciliacao',
                atoTipo: 'ata',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do acordo; extinto acordo',
                atoTipo: 'qualquer',
                atoQtd: 2,
              },
            ],
          },
        ],
      },
      acoes: [acaoModulo('mod_custas_acordo_exti', 'Registrar Custas no Acordo → ExtiAcordo')],
    },
    {
      id: 'pet_dir_comprovante_acordo_exti',
      grupo: 'diretos',
      nome: 'Diretos: Comprovante de pagamento direto do acordo (Execução/Liquidação + ata/ato de acordo) -> ExtiAcordo',
      tooltip: 'Na Execução ou Liquidação, quando a descrição traz comprovante/pagamento/quitação de acordo direto (sem depósito judicial/guia/alvará) — inclusive descrição com pagamento/comprovação e pedido de extinção, mesmo sem a palavra acordo — e há ata de audiência ou ato anterior homologando/conciliando acordo, minuta ExtiAcordo (extacor) em vez de enviar para Liberação.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'descricao', op: 'contem', valor: 'acordo' },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'descricao', op: 'regex', valor: '\\b(?:pagamento|comprovante|quitacao)\\b' },
                  { campo: 'descricao', op: 'regex', valor: '\\b(?:extincao|extinto|extinguir)\\b' },
                ],
              },
            ],
          },
          { campo: 'descricao', op: 'regex', valor: '\\b(?:comprovante|pagamento|quitacao)\\b' },
          { campo: 'descricao', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'descricao', op: 'nao_contem', valor: 'inadimplemento' },
          { campo: 'descricao', op: 'nao_contem', valor: 'multa' },
          { campo: 'descricao', op: 'nao_contem', valor: 'atraso' },
          { campo: 'descricao', op: 'nao_contem', valor: 'deposito judicial' },
          { campo: 'descricao', op: 'nao_contem', valor: 'guia' },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'deposito judicial',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'guia de deposito',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'conta judicial',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'deposito recursal',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'deposito em juizo',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'a disposicao do juizo',
          },
          {
            campo: 'texto',
            op: 'nao_contem',
            valor: 'expedicao de alvara',
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; homologacao de acordo; acordo homologado; conciliacao',
                atoTipo: 'ata',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo',
                atoTipo: 'qualquer',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo',
                atoTipo: 'despacho',
                atoQtd: 2,
              },
            ],
          },
        ],
      },
      acoes: [btnDesp('ExtiAcordo')],
    },
    {
      id: 'pet_dir_comprovante',
      grupo: 'diretos',
      nome: `Diretos: Comprovante de Depósito Judicial (com comando anterior de pagamento) -> GIGS ${acaoLiberacao}`,
      tooltip: 'Quando a descrição e o texto comprovam pagamento por depósito judicial (excluindo apenas dados bancários ou valores bloqueados) e há ato judicial anterior determinando pagamento, homologação de cálculos ou cobrança de valor remanescente, cria GIGS de Liberação.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'descricao', op: 'regex', valor: 'comprovante|deposito|pagamento|guia' },
          { campo: 'descricao', op: 'nao_contem', valor: 'custas' },
          { campo: 'descricao', op: 'nao_contem', valor: 'dados bancarios' },
          { campo: 'descricao', op: 'nao_contem', valor: 'bloqueio' },
          { campo: 'descricao', op: 'nao_contem', valor: 'bloqueado' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'dados bancarios' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
              { campo: 'texto', op: 'contem', valor: 'guia de deposito' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'valor bloqueado' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'valores bloqueados' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'homologo os calculos; homologacao dos calculos; homologados os calculos; para pagamento; efetuar o pagamento; comprovar o pagamento; citacao para pagamento; cite-se para pagamento; intime-se para pagamento; deposito judicial; deposito do valor; valor remanescente; saldo remanescente; diferenca remanescente; complementacao do deposito; garantir a execucao; garantia da execucao; pague o valor; recolha o valor; quitacao do debito; saldo devedor',
            atoTipo: 'qualquer',
            atoQtd: 4,
          },
        ],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },

    // ── GRUPO 5: PADRÃO ANÁLISE ──
    {
      id: 'pet_analise_contrarrazoes_remessa',
      grupo: 'analise',
      nome: 'Análise: Contrarrazões (Conhecimento, completas) -> Remessa 2º Grau',
      tooltip:
        'Na análise textual em Conhecimento, quando petição genérica traz contrarrazões a RO e todas as partes obrigadas (reclamante e/ou todas as reclamadas com advogado + PJDP) já apresentaram contrarrazões após a decisão de admissibilidade, executa Remessa 2º Grau via API.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:apresenta\\w*|oferece\\w*|juntada\\s+d[ae]s?|juntar\\s+(?:as\\s+)?)\\s+contra(?:r|[-\\s])razoes\\b|\\bcontra(?:r|[-\\s])razoes\\s+(?:de|ao|a[os]?)\\s+(?:recurso\\s+ordinario|r\\.?o\\.?|agravo\\s+de\\s+peticao|recurso\\s+adesivo)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'interpor o presente recurso' },
          { campo: 'texto', op: 'nao_contem', valor: 'contraminuta' },
          { campo: 'tl_contrarrazoes_pronta_remessa', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [acaoModulo('mod_remessa_2_grau', 'Remessa 2º Grau')],
    },
    {
      id: 'pet_analise_contrarrazoes',
      grupo: 'analise',
      nome: 'Análise: Contrarrazões (faltam partes / outra fase) -> Sem ação (apagar / skip)',
      tooltip:
        'Guarda de segurança na análise textual: quando uma petição genérica apresenta contrarrazões a recurso e ainda faltam partes ou está fora de Conhecimento, ignora sem executar ação automática.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:apresenta\\w*|oferece\\w*|juntada\\s+d[ae]s?|juntar\\s+(?:as\\s+)?)\\s+contra(?:r|[-\\s])razoes\\b|\\bcontra(?:r|[-\\s])razoes\\s+(?:de|ao|a[os]?)\\s+(?:recurso\\s+ordinario|r\\.?o\\.?|agravo\\s+de\\s+peticao|recurso\\s+adesivo)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'interpor o presente recurso' },
          { campo: 'texto', op: 'nao_contem', valor: 'contraminuta' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_espolio_dados_skip',
      grupo: 'analise',
      nome: 'Análise: Apresentação de dados de Espólio / Inventário / Testamento -> Sem ação (skip)',
      tooltip: 'Guarda de segurança: quando a petição apresenta dados de espólio, inventário, inventariante, meação ou certidão negativa de testamento (mesmo mencionando CENSEC/RCTO), ignora sem executar ação automática.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:espolio|inventariante|inventario|arrolamento(?:\\s+sumario)?|de\\s+cujus|meacao|herdeiros?)\\b',
          },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:informa\\w*\\s+que\\s+tramita\\s+o\\s+inventario|dados\\s+d[eo]\\s+(?:inventario|espolio)|nomeacao\\s+da\\s+inventariante|certidao\\s+de\\s+inventariante|termo\\s+de\\s+compromisso|inexistencia\\s+de\\s+testamento|registro\\s+central\\s+de\\s+testamentos|retificacao\\s+da\\s+autuacao[^.\\n]{0,80}espolio|representacao\\s+do\\s+espolio|administradora?\\s+provisoria|reserva\\w*\\s+a\\s+meacao|resguardada\\s+a\\s+meacao|observem\\s+a\\s+meacao)\\b',
          },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_manif_escl_periciais',
      grupo: 'analise',
      nome: 'Análise: Manifestação sobre esclarecimentos periciais (no texto) -> Sem ação (ignorar / skip)',
      tooltip: 'Guarda de segurança na análise textual: quando uma petição genérica das partes trata de manifestação sobre esclarecimentos periciais, mantém em skip sem disparar regras de ausência/atestado ou mérito.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:manifestacao|ciencia|impugnacao|discordancia|concordancia)\\s+(?:(?:sobre|acerca\\s+d[eo]s?|a[os]?|d[eo]s?)\\s+)?(?:os\\s+)?esclarecimentos\\s+(?:periciais|d[oa]\\s+(?:sr\\.?\\s+|sra\\.?\\s+)?perit[oa]|ao\\s+laudo)\\b|\\bmanifestacao\\s+esclarecimentos\\s+periciais\\b',
          },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_manifestacao_laudo_esclarecimentos',
      grupo: 'analise',
      nome: 'Análise: Manifestação das partes sobre o laudo -> Solicitar Esclarecimentos ao Perito',
      tooltip:
        'Em Conhecimento com audiência designada, laudo pericial juntado e despacho recente intimando as partes para ciência do laudo, quando todas as partes com advogado/PJDP já se manifestaram sobre o laudo, solicita ao perito esclarecimentos em 5 dias (Perícias > Solicitar esclarecimentos). Se faltar manifestação de alguma parte, não executa.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          { campo: 'audiencia_designada_tipo', op: 'regex', valor: '.+' },
          { campo: 'tl_existe_doc', op: 'contem', valor: 'apresentacao de laudo pericial' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            atoTipo: 'despacho',
            atoQtd: 3,
            valor:
              'intimem-se as partes para ciencia do laudo; intimacao das partes para ciencia do laudo; ciencia do laudo tecnico apresentado; manifestacao sobre o laudo',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'manifestacao; impugnacao; concordancia; ciencia; discordancia',
          },
          { campo: 'texto', op: 'contem', valor: 'laudo' },
        ],
      },
      acoes: [acaoModulo('mod_solicitar_esclarecimentos_perito', 'Solicitar Esclarecimentos ao Perito')],
    },
    {
      id: 'pet_analise_teimosinha_recente',
      grupo: 'analise',
      nome: 'Análise: Pedido de Teimosinha / SISBAJUD (já houve SISBAJUD < 60d) -> Despacho 1ano',
      tooltip: 'Quando o polo ativo na Execução formula pedido real de SISBAJUD na modalidade teimosinha/repetição programada (sem suspensão/cancelamento), mas já existe ordem/consulta SISBAJUD oficial há menos de 60 dias, minuta o despacho 1ano (expediente realizado há menos de um ano).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'texto_pedidos', op: 'contem', valor: 'sisbajud' },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor: '\\b(?:teimosinha|repeticao\\s+programada|reiteracao\\s+automatica|reiteracoes\\s+automaticas|bloqueio\\s+permanente)\\b',
          },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'teimosinha; repeticao programada; reiteracao automatica; reiteracoes automaticas; bloqueio permanente',
            valor2:
              'requer; pleiteia; solicita; postula; realizacao; utilizacao; determinar; determine; deferir; defira; renovacao; ativacao; nova ordem; novas ordens; bloqueio de ativos; bloqueio de valores; modalidade',
            distancia: 220,
          },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'sisbajud; teimosinha; reiteracao automatica; reiteracoes automaticas; bloqueios bancarios',
            valor2: 'suspens; cancel; revog; flexibiliz; desbloque; levantamento; cessac',
            distancia: 120,
          },
          { campo: 'texto', op: 'nao_contem', valor: 'acordo homologado' },
          { campo: 'texto', op: 'nao_contem', valor: 'execucao do acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'informar o descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'comunicar o descumprimento' },
          { campo: 'tl_ultimo_sisbajud_dias', op: 'lte', valor: 179 },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_teimosinha',
      grupo: 'analise',
      nome: 'Análise: Pedido de Teimosinha / Repetição programada / Bloqueio permanente (SISBAJUD) -> Auditoria Timeline (6 meses)',
      tooltip: 'Quando o polo ativo na Execução formula pedido real de SISBAJUD na modalidade teimosinha/repetição programada, audita a timeline (regra editável de 6 meses / 180d), insere relatório tagueado pós-Vistos e decide entre deferir (GIGS 1,,xs teimosinha + 1,,xs sigilo + Teim) ou indeferir (menos de um ano).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'texto_pedidos', op: 'contem', valor: 'sisbajud' },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor: '\\b(?:teimosinha|repeticao\\s+programada|reiteracao\\s+automatica|reiteracoes\\s+automaticas|bloqueio\\s+permanente)\\b',
          },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'teimosinha; repeticao programada; reiteracao automatica; reiteracoes automaticas; bloqueio permanente',
            valor2:
              'requer; pleiteia; solicita; postula; realizacao; utilizacao; determinar; determine; deferir; defira; renovacao; ativacao; nova ordem; novas ordens; bloqueio de ativos; bloqueio de valores; modalidade',
            distancia: 220,
          },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'sisbajud; teimosinha; reiteracao automatica; reiteracoes automaticas; bloqueios bancarios',
            valor2: 'suspens; cancel; revog; flexibiliz; desbloque; levantamento; cessac',
            distancia: 120,
          },
          { campo: 'texto', op: 'nao_contem', valor: 'acordo homologado' },
          { campo: 'texto', op: 'nao_contem', valor: 'execucao do acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'informar o descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'comunicar o descumprimento' },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_atraso_acordo_5d',
      grupo: 'analise',
      nome: 'Análise: Descumprimento de acordo com atraso < 5 dias -> Petição Atraso <5d',
      tooltip: 'Quando noticia descumprimento de acordo com atraso ínfimo inferior a 5 dias na seção de pedidos, minuta o despacho Atraso <5d (xpatr5).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido|pagamento\\s+(?:d[eo]\\s+)?acordo\\s+em\\s+atraso|parcela\\w*\\s+(?:d[eo]\\s+acordo\\s+)?pag\\w*\\s+em\\s+atraso|execucao\\s+da\\s+multa|cobranca\\s+da\\s+multa|aplicacao\\s+da\\s+multa|multa\\s+(?:estipulada|prevista\\s+no\\s+acordo|d[eo]\\s+acordo)',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor:
              'atraso infimo; demora insignificante; atraso de 1 dia; atraso de 2 dias; atraso de 3 dias; atraso de 4 dias; atraso inferior a 5',
          },
        ],
      },
      acoes: [btnPet('Atraso <5d')],
    },
    {
      id: 'pet_analise_descump_acordo_inicia_exec',
      grupo: 'analise',
      nome: 'Análise: Descumprimento de acordo (reincidente em Execução) -> Iniciar Execução (Pesq)',
      tooltip: 'Em pedido/comunicação real de descumprimento de acordo reincidente (despacho anterior já de descumprimento) na fase de Execução, dispara Iniciar Execução (Pesq).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido|pagamento\\s+(?:d[eo]\\s+)?acordo\\s+em\\s+atraso|parcela\\w*\\s+(?:d[eo]\\s+acordo\\s+)?pag\\w*\\s+em\\s+atraso|execucao\\s+da\\s+multa|cobranca\\s+da\\s+multa|aplicacao\\s+da\\s+multa|multa\\s+(?:estipulada|prevista\\s+no\\s+acordo|d[eo]\\s+acordo)',
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'descumprimento do acordo; descumprimento de acordo; inadimplemento do acordo; inadimplemento de acordo',
            valor2: 'nao implica renuncia; decorrente do descumprimento; anteriormente homologado; anteriormente inadimplido; nao altera; nao prejudica',
            distancia: 140,
          },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor:
              'informou descumprimento do acordo; descumprimento do acordo; descumprimento de acordo; pagamento da parcela pendente; intime-se a reclamada para pagamento das; comprovar o pagamento da parcela; comprovar o cumprimento do acordo',
            atoTipo: 'despacho',
            atoQtd: 1,
          },
        ],
      },
      acoes: [btnGigs('Pesq')],
    },
    {
      id: 'pet_analise_descump_acordo_inicia_exec_liq',
      grupo: 'analise',
      nome: 'Análise: Descumprimento de acordo (reincidente fora de Execução) -> Iniciar Execução (Pesq p exec)',
      tooltip: 'Em pedido/comunicação real de descumprimento de acordo reincidente fora da fase de Execução, dispara Iniciar Execução (Pesq p exec).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido|pagamento\\s+(?:d[eo]\\s+)?acordo\\s+em\\s+atraso|parcela\\w*\\s+(?:d[eo]\\s+acordo\\s+)?pag\\w*\\s+em\\s+atraso|execucao\\s+da\\s+multa|cobranca\\s+da\\s+multa|aplicacao\\s+da\\s+multa|multa\\s+(?:estipulada|prevista\\s+no\\s+acordo|d[eo]\\s+acordo)',
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'descumprimento do acordo; descumprimento de acordo; inadimplemento do acordo; inadimplemento de acordo',
            valor2: 'nao implica renuncia; decorrente do descumprimento; anteriormente homologado; anteriormente inadimplido; nao altera; nao prejudica',
            distancia: 140,
          },
          { campo: 'fase', op: 'nao_contem', valor: 'execucao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor:
              'informou descumprimento do acordo; descumprimento do acordo; descumprimento de acordo; pagamento da parcela pendente; intime-se a reclamada para pagamento das; comprovar o pagamento da parcela; comprovar o cumprimento do acordo',
            atoTipo: 'despacho',
            atoQtd: 1,
          },
        ],
      },
      acoes: [btnGigs('Pesq p exec')],
    },
    {
      id: 'pet_analise_descump_acordo',
      grupo: 'analise',
      nome: 'Análise: Descumprimento / Inadimplemento de acordo -> Despacho AcordoExec',
      tooltip: 'Quando noticia pedido real de descumprimento ou inadimplemento de acordo (evitando mera menção histórica/ressalva), minuta o despacho AcordoExec.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido|pagamento\\s+(?:d[eo]\\s+)?acordo\\s+em\\s+atraso|parcela\\w*\\s+(?:d[eo]\\s+acordo\\s+)?pag\\w*\\s+em\\s+atraso|execucao\\s+da\\s+multa|cobranca\\s+da\\s+multa|aplicacao\\s+da\\s+multa|multa\\s+(?:estipulada|prevista\\s+no\\s+acordo|d[eo]\\s+acordo)',
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'descumprimento do acordo; descumprimento de acordo; inadimplemento do acordo; inadimplemento de acordo',
            valor2: 'nao implica renuncia; decorrente do descumprimento; anteriormente homologado; anteriormente inadimplido; nao altera; nao prejudica',
            distancia: 140,
          },
        ],
      },
      acoes: [btnDesp('AcordoExec')],
    },
    {
      id: 'pet_analise_contraminuta_ai',
      grupo: 'analise',
      nome: 'Análise: Contraminuta de Agravo de Instrumento -> Sem ação (análise manual / depende de prazo)',
      tooltip: 'Identifica Contraminuta de Agravo de Instrumento no texto e mantém sem ação automática para conferência manual de prazo.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '\\bcontraminuta\\s+(?:ao|de|do|a|em)\\s+agravo\\s+de\\s+instrumento\\b' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_cont_idpj',
      grupo: 'analise',
      nome: 'Análise: Contestação/Impugnação ao IDPJ em Execução (preferencial) -> Ciência Cont IDPJ',
      tooltip: 'Regra preferencial: identifica contestação ou impugnação de suscitado ao IDPJ na Execução e minuta o despacho Ciência Cont IDPJ.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:desconsideracao\\s+da\\s+(?:personalidade(?:\\s+juridica)?|pessoa\\s+juridica|pj)|despersonalizacao\\s+da\\s+pessoa\\s+juridica|incidente\\s+de\\s+desconsideracao|idpj)\\b',
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'texto',
                op: 'regex',
                valor:
                  '\\b(?:(?:contestacao|impugnacao|defesa)\\s+(?:ao|do|no|a|da)\\s+(?:pedido\\s+de\\s+)?(?:idpj|incidente\\s+de\\s+desconsideracao|desconsideracao(?:\\s+da\\s+(?:personalidade(?:\\s+juridica)?|pessoa\\s+juridica|pj))?)|(?:contestacao|impugnacao)\\s+d[oa]s?\\s+suscitad[oa]s?)\\b',
              },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'texto', op: 'contem', valor: 'suscitad' },
                  { campo: 'texto', op: 'contem_qualquer', valor: 'contestacao; impugnacao; contestante; impugnante' },
                ],
              },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'polo', op: 'nao_contem', valor: 'ativo' },
                  {
                    combinador: 'OU',
                    condicoes: [
                      { campo: 'tipo', op: 'contem_qualquer', valor: 'contestacao; impugnacao' },
                      { campo: 'descricao', op: 'contem_qualquer', valor: 'contestacao; impugnacao' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      acoes: [btnDesp('Ciência Cont IDPJ')],
    },
    {
      id: 'pet_analise_pedido_idpj',
      grupo: 'analise',
      nome: 'Análise: Pedido de IDPJ (núcleo semântico nos pedidos, polo ativo em Execução) -> Despacho IDPJ Geral',
      tooltip: 'Regra preferencial: identifica pedido efetivo de instauração de IDPJ/inclusão de sócios na seção de pedidos (ignorando menções meramente históricas a IDPJ anterior) pelo polo ativo na Execução e minuta o despacho IDPJ Geral.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:desconsideracao\\s+da\\s+(?:personalidade(?:\\s+juridica)?|pessoa\\s+juridica|pj)|despersonalizacao\\s+da\\s+pessoa\\s+juridica|incidente\\s+de\\s+desconsideracao|idpj)\\b',
          },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '\\b(?:(?:decretar|decretacao|instaurar|instauracao|instaurad[oa]|desconsiderar|desconsiderad[oa]|decretad[oa]|deferir|deferimento|determinar|determinacao|recebimento|processamento|requer\\w*)[\\s,]+(?:(?:seja|a|o|de|do|da|dos|das|presente|imediata|imediato)\\s+){0,4}(?:desconsideracao|personalidade(?:\\s+juridica)?|idpj|incidente(?:\\s+processual)?|despersonalizacao)|inclusao\\s+d[oa]s?\\s+socios?|incluir\\s+(?:os?\\s+)?socios?|socios?\\s+componham\\s+o\\s+polo\\s+passivo|(?:inclu\\w+|integr\\w+)\\s+(?:.{0,35}\\s+)?no\\s+polo\\s+passivo|(?:direcionamento|redirecionamento|direcionada|prosseguimento)\\s+(?:da\\s+execucao\\s+)?(?:para|contra|em\\s+face\\s+d[oa]s?|face\\s+aos?|aos?\\s+bens\\s+(?:particulares\\s+)?d[oa]s?|aos?)\\s+(?:os?\\s+|as?\\s+)?socios?|responsabilizacao\\s+(?:direta\\s+)?d[oa]s?\\s+socios?)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao ao idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao do idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao idpj' },
        ],
      },
      acoes: [btnDesp('IDPJ Geral')],
    },
    {
      id: 'pet_analise_juntada_jucesp_idpj',
      grupo: 'analise',
      nome: 'Análise: Juntada de Ficha JUCESP / Retificação de polo no IDPJ (após despacho JUCESP) -> Despacho IDPJ Geral',
      tooltip:
        'Quando a petição do polo ativo na Execução referencia IDPJ e requer na seção de pedidos a juntada de ficha JUCESP/cadastral, instauração/prosseguimento do IDPJ ou indicação/retificação de sócio suscitado, e algum dos últimos 3 despachos determinou a apresentação de ficha simplificada/JUCESP ou readequação do IDPJ, executa IDPJ Geral.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:desconsideracao\\s+da\\s+(?:personalidade(?:\\s+juridica)?|pessoa\\s+juridica|pj)|despersonalizacao\\s+da\\s+pessoa\\s+juridica|incidente\\s+de\\s+desconsideracao|idpj)\\b',
          },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:ficha\\s+(?:cadastral|simplificada|jucesp)|jucesp|junta\\s+comercial|contrato\\s+social|readequa\\w*\\s+(?:do\\s+)?polo\\s+passivo|retific\\w*\\s+(?:do\\s+|o\\s+)?polo\\s+passivo|suscitad[oa]|atual\\s+socio|socios?)\\b',
          },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '\\b(?:desconsideracao|idpj|incidente|ficha\\s+(?:cadastral|simplificada|jucesp)|jucesp|junta\\s+comercial|contrato\\s+social|readequa\\w*\\s+(?:do\\s+)?polo\\s+passivo|retific\\w*\\s+(?:do\\s+|o\\s+)?polo\\s+passivo|suscitad[oa]|inclusao\\s+d[oa]s?\\s+socios?|incluir\\s+(?:os?\\s+)?socios?)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao ao idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao do idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao idpj' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'regex',
            atoTipo: 'despacho',
            atoQtd: 3,
            valor:
              '\\b(?:ficha\\s+(?:jucesp|cadastral|simplificada)|apresentar\\s+(?:a\\s+)?ficha|juntada\\s+d[ae]\\s+ficha|jucesp.{0,80}(?:simplificada|cadastral|idpj)|readequar\\s+o\\s+(?:seu\\s+)?idpj)\\b',
          },
        ],
      },
      acoes: [btnDesp('IDPJ Geral')],
    },
    {
      id: 'pet_analise_conv_triplo',
      grupo: 'analise',
      nome: 'Análise: CCS + CENSEC + INFOJUD -> GIGS Cumprir + Despacho Conv Triplo',
      tooltip: 'Quando a seção de pedidos solicita conjuntamente CCS, CENSEC e INFOJUD na fase de Execução (excluindo ressalvas ou convênios já deferidos), cria GIGS Cumprir e minuta o despacho Conv Triplo.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto_pedidos', op: 'contem_todos', valor: 'ccs; censec; infojud' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'ccs',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; utilizacao; quebra; busca; diligencia; meios',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'ccs; censec; infojud',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_censec_sem_ccs',
      grupo: 'analise',
      nome: 'Análise: CENSEC (sem CCS) -> Auditoria Timeline + GIGS/Despacho',
      tooltip: 'Quando a seção de pedidos solicita CENSEC (sem pedir CCS e excluindo ressalvas ou convênios já deferidos) na fase de Execução, audita a timeline (relatório tagueado pós-Vistos + política configurável de prazos/única vez) e decide o despacho.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'censec',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; utilizacao; busca; diligencia; meios',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'censec',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_ccs',
      grupo: 'analise',
      nome: 'Análise: CCS -> Auditoria Timeline + GIGS/Despacho',
      tooltip: 'Quando a seção de pedidos solicita pesquisa CCS (excluindo ressalvas ou convênios já deferidos) na fase de Execução, audita a timeline (relatório tagueado pós-Vistos + política configurável de prazos/única vez) e decide o despacho.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'ccs',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; utilizacao; quebra; busca; diligencia; meios',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'ccs',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_plataformas',
      grupo: 'analise',
      nome: 'Análise: Plataformas digitais / Uber / iFood (ofício/consulta) -> Despacho Uber',
      tooltip: 'Quando a seção de pedidos solicita ofício/pesquisa a plataformas digitais, Uber ou iFood (excluindo pedidos de penhora continuada ou retenção percentual de recebíveis), minuta o despacho Uber.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto_pedidos', op: 'regex', valor: '\\b(?:plataformas\\s+digitais|uber|ifood)\\b' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'plataformas digitais; uber; ifood',
            valor2: 'oficio; oficie; pesquisa; consulta; informacoes; expedicao; requer; solicita; cadastro; vinculo; localizacao',
            distancia: 180,
          },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'penhora continuada' },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'penhora dos recebiveis' },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'penhora de recebiveis' },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'recebiveis liquidos' },
        ],
      },
      acoes: [btnDesp('Uber')],
    },
    {
      id: 'pet_analise_crcjud',
      grupo: 'analise',
      nome: 'Análise: CRC-JUD -> GIGS SERP + Despacho Def SERP',
      tooltip: 'Quando a seção de pedidos solicita pesquisa CRC-JUD (excluindo ressalvas ou convênios já deferidos), cria GIGS SERP e minuta o despacho Def SERP.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'crcjud; crc-jud; crc jud',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; utilizacao; busca; diligencia; meios',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'crcjud; crc-jud; crc jud',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_discordancia_escl',
      grupo: 'analise',
      nome: 'Análise: Discordância aos esclarecimentos -> Separar (Apagar)',
      tooltip: 'Quando o texto manifesta discordância aos esclarecimentos periciais, separa a petição como Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'discordancia aos esclarecimentos' }],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_replica_razoes_apagar',
      grupo: 'analise',
      nome: 'Análise: Réplica / Impugnação à defesa / Razões Finais (Conhecimento + Ata de julgamento) -> Separar (Apagar)',
      tooltip: 'No Conhecimento, quando há Ata de Audiência anterior designando julgamento (ou encerrando instrução) e a petição genérica (ex.: Manifestação, Impugnação) tem núcleo semântico de réplica, impugnação à contestação/defesa ou razões finais/memoriais, separa como Apagar (sem ação).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'julgamento; conclusos para sentenca; encerrada a instrucao; encerro a instrucao; instrucao processual encerrada',
            atoTipo: 'ata',
            atoQtd: 3,
          },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:razoes\\s+finais|alegacoes\\s+finais|memoriais\\s+finais|em\\s+memoriais|(?:apresenta\\w*|oferece\\w*|juntada\\s+de)\\s+memoriais|(?:apresenta\\w*|oferece\\w*|manifesta\\w*\\s+em)\\s+replica|em\\s+replica|replica\\s+(?:a|sobre|contra)\\s+(?:contestacao|defesa)|impugnacao\\s+(?:a|sobre)\\s+(?:contestacao|defesa|documentos)|impugnar\\s+(?:a\\s+)?(?:contestacao|defesa|os\\s+documentos)|manifestacao\\s+(?:sobre|a)\\s+(?:a\\s+)?(?:contestacao|defesa)(?:\\s+e\\s+documentos)?|ratifica\\w*\\s+os\\s+termos\\s+d[ae]\\s+(?:inicial|peticao\\s+inicial|contestacao|defesa)|reporta(?:-se)?\\s+(?:a\\s+)?(?:inicial|peticao\\s+inicial|contestacao|defesa))\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'recurso ordinario' },
          { campo: 'texto', op: 'nao_contem', valor: 'embargos de declaracao' },
          { campo: 'texto', op: 'nao_contem', valor: 'agravo de peticao' },
          { campo: 'texto', op: 'nao_contem', valor: 'agravo de instrumento' },
          { campo: 'texto', op: 'nao_contem', valor: 'homologacao de acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'homologacao do acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'minuta de acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'justificativa de ausencia' },
          { campo: 'texto', op: 'nao_contem', valor: 'adiamento da audiencia' },
          { campo: 'texto', op: 'nao_contem', valor: 'dilacao de prazo' },
          { campo: 'texto', op: 'nao_contem', valor: 'dilacao do prazo' },
          { campo: 'texto', op: 'nao_contem', valor: 'prorrogacao de prazo' },
          { campo: 'texto', op: 'nao_contem', valor: 'prorrogacao do prazo' },
          { campo: 'texto', op: 'nao_contem', valor: 'esclarecimentos periciais' },
          { campo: 'texto', op: 'nao_contem', valor: 'esclarecimentos ao laudo' },
          { campo: 'texto', op: 'nao_contem', valor: 'assistente tecnico' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_quesitos_assist',
      grupo: 'analise',
      nome: 'Análise: Quesitos em Conhecimento (pelo conteúdo, com assistente) -> GIGS aud (xs audx) + Despacho Assist',
      tooltip: 'Identifica apresentação de quesitos pelo conteúdo em Conhecimento com indicação de assistente técnico, criando GIGS xs audx e minutando o despacho Assist. Não dispara se a petição for do próprio assistente/peticionamento avulso ou se já houver despacho de admissão dos assistentes.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:(?:juntada|apresentacao|apresentar|oferecimento|oferecer|rol)\\s+(?:de\\s+|dos\\s+|os\\s+)?quesitos|quesitos\\s+(?:para\\s+(?:a\\s+)?pericia|a\\s+pericia|ao\\s+perito|periciais|tecnicos|do\\s+reclamante|da\\s+reclamada))\\b',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'indicar assistente; indicar assistentes; assistente tecnico; assistentes tecnicos',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao laudo' },
          { campo: 'texto', op: 'nao_contem', valor: 'quesitos complementares' },
          ...CONDICOES_ASSISTENTE_SEM_DESPACHO,
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_analise_quesitos_apagar',
      grupo: 'analise',
      nome: 'Análise: Quesitos em Conhecimento (pelo conteúdo, sem assistente) -> Separar (Apagar)',
      tooltip: 'Identifica apresentação de quesitos pelo conteúdo em Conhecimento sem indicação de assistente técnico e separa como Apagar (sem criar GIGS por enquanto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:(?:juntada|apresentacao|apresentar|oferecimento|oferecer|rol)\\s+(?:de\\s+|dos\\s+|os\\s+)?quesitos|quesitos\\s+(?:para\\s+(?:a\\s+)?pericia|a\\s+pericia|ao\\s+perito|periciais|tecnicos|do\\s+reclamante|da\\s+reclamada))\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'indicar assistente' },
          { campo: 'texto', op: 'nao_contem', valor: 'indicar assistentes' },
          { campo: 'texto', op: 'nao_contem', valor: 'assistente tecnico' },
          { campo: 'texto', op: 'nao_contem', valor: 'assistentes tecnicos' },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao laudo' },
          { campo: 'texto', op: 'nao_contem', valor: 'quesitos complementares' },
        ],
      },
      acoes: [],
    },
    {
      id: 'pet_analise_assistente_texto',
      grupo: 'analise',
      nome: 'Análise: Assistente técnico (no texto) -> GIGS aud (xs audx) + Despacho Assist',
      tooltip: 'Quando o texto indica assistente técnico (fora da regra específica de quesitos), cria GIGS xs audx e minuta o despacho Assist. Não dispara se a petição for do próprio assistente/peticionamento avulso ou se já houver despacho de admissão dos assistentes.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          { campo: 'texto', op: 'contem', valor: 'assistente tecnico' },
          ...CONDICOES_ASSISTENTE_SEM_DESPACHO,
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_analise_comprovante_acordo_exti',
      grupo: 'analise',
      nome: 'Análise: Comprovante de pagamento direto do acordo em Execução/Liquidação (ata/ato anterior de acordo) -> ExtiAcordo',
      tooltip: 'Na Execução ou Liquidação, quando o texto apresenta comprovante de pagamento direto do acordo (sem depósito judicial, guia de depósito ou alvará) — inclusive pagamento por depósito bancário com pedido de extinção — e há ata de audiência (inclusive termo de conciliação) ou ato anterior homologando acordo, minuta ExtiAcordo (extacor) sem encaminhar para Liberação.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'classe_judicial', op: 'contem_qualquer', valor: 'hte; transacao extrajudicial' },
                  { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
                ],
              },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'texto',
                op: 'regex',
                valor:
                  '\\b(?:comprovante\\s+(?:de\\s+)?(?:pagamento|transferencia|deposito|quitacao|ted|pix)\\s+(?:d[eo]\\s+|referente\\s+a[eo]\\s+)?(?:parcela\\s+d[eo]\\s+)?acordo|comprovante\\s+d[eo]\\s+acordo|pagamento\\s+(?:integral\\s+|total\\s+)?d[eo]\\s+acordo|quitacao\\s+(?:integral\\s+|total\\s+)?d[eo]\\s+acordo|cumprimento\\s+d[eo]\\s+acordo)\\b',
              },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'texto', op: 'contem', valor: 'acordo' },
                  {
                    campo: 'texto',
                    op: 'contem_qualquer',
                    valor: 'pagamento; deposito bancario; transferencia; comprovante; quitacao; ted; pix',
                  },
                  {
                    campo: 'texto',
                    op: 'contem_qualquer',
                    valor:
                      'extincao; extinto; extinguir; art. 924; artigo 924; reputa cumprido; presumo integralmente cumprido; cumprimento de todas as obrigacoes',
                  },
                ],
              },
            ],
          },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
          { campo: 'texto', op: 'nao_contem', valor: 'execucao da multa' },
          { campo: 'texto', op: 'nao_contem', valor: 'cobranca da multa' },
          { campo: 'texto', op: 'nao_contem', valor: 'multa estipulada' },
          { campo: 'texto', op: 'nao_contem', valor: 'pagamento do acordo em atraso' },
          { campo: 'texto', op: 'nao_contem', valor: 'parcela paga em atraso' },
          { campo: 'texto', op: 'nao_contem', valor: 'nao localizou o pagamento' },
          { campo: 'texto', op: 'nao_contem', valor: 'nao localizou qualquer pagamento' },
          { campo: 'texto', op: 'nao_contem', valor: 'comprove aos autos o pagamento' },
          { campo: 'texto', op: 'nao_contem', valor: 'deposito judicial' },
          { campo: 'texto', op: 'nao_contem', valor: 'guia de deposito' },
          { campo: 'texto', op: 'nao_contem', valor: 'conta judicial' },
          { campo: 'texto', op: 'nao_contem', valor: 'deposito recursal' },
          { campo: 'texto', op: 'nao_contem', valor: 'deposito em juizo' },
          { campo: 'texto', op: 'nao_contem', valor: 'a disposicao do juizo' },
          { campo: 'texto', op: 'nao_contem', valor: 'expedicao de alvara' },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; homologacao de acordo; acordo homologado; conciliacao',
                atoTipo: 'ata',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo',
                atoTipo: 'qualquer',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo',
                atoTipo: 'despacho',
                atoQtd: 2,
              },
            ],
          },
        ],
      },
      acoes: [btnDesp('ExtiAcordo')],
    },
    {
      id: 'pet_analise_custas_exti_acordo',
      grupo: 'analise',
      nome: 'Análise: Comprovação de recolhimento de custas em Liquidação/Execução (ata/despacho anterior de acordo) -> Registrar Custas + ExtiAcordo',
      tooltip: 'Na Liquidação ou Execução, quando o texto da petição comprova recolhimento/pagamento de custas e o ato/ata anterior trata de acordo/extinção, transita se necessário para Aguardando cumprimento de acordo (462), registra o cumprimento da rubrica Custas via API e minuta ExtiAcordo (extacor) se todas as obrigações do acordo estiverem cumpridas.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'liquidacao|execucao' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:juntada\\s+d[ae]s?\\s+custas|recolhimento\\s+d[ae]s?\\s+custas|pagamento\\s+d[ae]s?\\s+custas|comprovante\\s+(?:de\\s+)?(?:recolhimento\\s+|pagamento\\s+)?d[ae]s?\\s+custas|guia\\s+(?:de\\s+)?custas|custas\\s+(?:processuais\\s+)?(?:recolhidas|pagas|quitadas))\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'isencao de custas' },
          { campo: 'texto', op: 'nao_contem', valor: 'dispensa de custas' },
          {
            combinador: 'OU',
            condicoes: [
              {
                combinador: 'E',
                condicoes: [
                  {
                    campo: 'tl_ultimo_ato_texto',
                    op: 'contem_qualquer',
                    valor: 'extincao do feito; extincao do acordo; extincao da execucao; conclusos para extincao; reputa cumprido acordo; extinto acordo; homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado',
                    atoTipo: 'despacho',
                    atoQtd: 2,
                  },
                  {
                    campo: 'tl_ultimo_ato_texto',
                    op: 'contem_qualquer',
                    valor: 'acordo; presumo quitado; quitado; custas',
                    atoTipo: 'despacho',
                    atoQtd: 2,
                  },
                ],
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; homologacao de acordo; acordo homologado; conciliacao',
                atoTipo: 'ata',
                atoQtd: 2,
              },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologado o acordo; homologo o acordo; homologacao do acordo; acordo homologado; extincao do acordo; extinto acordo',
                atoTipo: 'qualquer',
                atoQtd: 2,
              },
            ],
          },
        ],
      },
      acoes: [acaoModulo('mod_custas_acordo_exti', 'Registrar Custas no Acordo → ExtiAcordo')],
    },
    {
      id: 'pet_analise_provgarantia_garantia_provisoria',
      grupo: 'analise',
      nome: 'Análise: Cumprimento provisório de sentença com garantia integral em depósito judicial (após homologação) -> Provgarantia',
      tooltip:
        'Em cumprimento provisório de sentença (CumPrSe) na Execução, depois de decisão homologando cálculos, quando a petição comprova garantia integral do juízo por depósito judicial com guia/comprovante anexos e valor em reais e pede para aguardar o retorno dos autos principais, executa Provgarantia (modelo to da provisoria para) e cria o GIGS xs sob chip (sem responsável).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'execucao' },
          { campo: 'classe_judicial', op: 'regex', valor: 'cumprimento\\s+provisorio\\s+de\\s+sentenca|cumprse' },
          { campo: 'pet_tem_anexo', op: 'contem', valor: 'sim' },
          { campo: 'texto', op: 'contem', valor: 'garantia integral' },
          { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
          { campo: 'texto', op: 'regex', valor: 'r\\$\\s*\\d' },
          { campo: 'texto', op: 'contem', valor: 'anexo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'guia; comprovante; extrato',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor:
              'homologo os calculos; homologacao dos calculos; homologados os calculos; homologacao de calculos',
            atoTipo: 'qualquer',
            atoQtd: 4,
          },
        ],
      },
      acoes: [
        acaoModulo('mod_provgarantia', 'Provgarantia'),
      ],
    },
    {
      id: 'pet_analise_comprovante_exec',
      grupo: 'analise',
      nome: `Análise: Comprovante de depósito judicial em Execução/Liquidação (com comando anterior de pagamento) -> GIGS ${acaoLiberacao}`,
      tooltip: 'Quando o texto comprova pagamento por depósito judicial na Execução ou Liquidação (excluindo comprovante de custas, dados bancários ou valores bloqueados) e há ato anterior determinando pagamento, homologação de cálculos ou cobrança de valor remanescente, cria GIGS de Liberação.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'regex', valor: 'execucao|liquidacao' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:comprovante\\s+(?:de\\s+|do\\s+)?(?:deposito\\s+judicial|deposito|pagamento|guia|recolhimento)|guia\\s+(?:de\\s+)?deposito(?:\\s+judicial)?|deposito\\s+judicial\\s+(?:realizado|efetuado|comprovado|anexo|juntado)|guias?\\s+(?:devidamente\\s+)?(?:quitad[ao]s?|pag[ao]s?|recolhid[ao]s?|de\\s+pagamento))\\b',
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'recolhimento de custas' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'pagamento de custas' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'guia de custas' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'dados bancarios' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
              { campo: 'texto', op: 'contem', valor: 'guia de deposito' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'valores bloqueados' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'texto', op: 'nao_contem', valor: 'valor bloqueado' },
              { campo: 'texto', op: 'contem', valor: 'deposito judicial' },
            ],
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos; para pagamento; efetuar o pagamento; comprovar o pagamento; citacao para pagamento; cite-se para pagamento; intime-se para pagamento; deposito judicial; deposito do valor; valor remanescente; saldo remanescente; diferenca remanescente; complementacao do deposito; garantir a execucao; garantia da execucao; pague o valor; recolha o valor; quitacao do debito; saldo devedor',
                atoTipo: 'qualquer',
                atoQtd: 4,
              },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'pet_tem_anexo', op: 'contem', valor: 'sim' },
                  { campo: 'texto', op: 'contem_qualquer', valor: 'deposito judicial; guia de deposito judicial' },
                ],
              },
            ],
          },
        ],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },
    {
      id: 'pet_analise_sniper',
      grupo: 'analise',
      nome: 'Análise: SNIPER (sem CCS) em Execução -> GIGS SNIPER + Despacho Def SNIPER',
      tooltip: 'Quando a seção de pedidos solicita SNIPER na Execução (sem CCS e excluindo ressalvas ou convênios já deferidos), audita a timeline e ao deferir cria GIGS 1,,xs sniper + 1,,xs sigilo e minuta o despacho Def SNIPER.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'sniper',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; utilizacao; busca; diligencia; meios',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'sniper',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_infojud',
      grupo: 'analise',
      nome: 'Análise: INFOJUD (reclamante + pedido de pesquisa, sem CCS/CENSEC) em Execução -> Auditoria Timeline (1 ano)',
      tooltip: 'Quando o polo ativo na Execução solicita pesquisa INFOJUD na seção de pedidos (sem CCS/CENSEC e excluindo ressalvas ou convênios já deferidos), audita a timeline (prazo configurável de 1 ano + relatório tagueado pós-Vistos) e decide o despacho.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'infojud',
            valor2:
              'indicar meios; indica meios; indicacao de meios; solicita-se a consulta; solicita-se a pesquisa; solicita a consulta; solicita a pesquisa; solicita consulta; solicita pesquisa; realize-se a pesquisa; realize-se a consulta; realize-se pesquisa; realize-se consulta; realize a pesquisa; realize a consulta; requer a pesquisa; requer a consulta; requer pesquisa; requer consulta',
            distancia: 200,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'infojud',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'ccs' },
          { campo: 'texto_pedidos', op: 'nao_contem', valor: 'censec' },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_pesquisas_demais_exec',
      grupo: 'analise',
      nome: 'Análise: Demais Pesquisas Patrimoniais (RENAJUD/ARISP/ONR/CNIB/SERASA/PREVJUD/CNSEG/INFOSEG/PIX) em Execução -> Auditoria Timeline',
      tooltip: 'Quando a seção de pedidos em Execução solicita RENAJUD, ARISP/ONR, CNIB, SERASAJUD, PREVJUD, CNSEG, INFOSEG, SISCOAF, SIMBA ou bloqueio de chave PIX via SISBAJUD, audita a timeline conforme prazos editáveis (1 ano / 6 meses / única vez), gera relatório tagueado pós-Vistos e decide deferir ou indeferir.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'renajud; arisp; onr; srei; cnib; serasajud; serasa; prevjud; cnseg; infoseg; siscoaf; simba; chaves pix; chave pix',
            valor2: 'requer; solicita; pleiteia; pugna; expedicao; oficio; pesquisa; consulta; realizacao; determinar; deferir; inclusao; cadastro; bloqueio; busca; diligencia; convenios; meios',
            distancia: 220,
          },
          {
            campo: 'texto_pedidos',
            op: 'nao_contem_proximo',
            valor: 'renajud; arisp; onr; srei; cnib; serasajud; serasa; prevjud; cnseg; infoseg; siscoaf; simba; chaves pix; chave pix',
            valor2: 'ja deferid; ja determinad; ja expedid; ja realizad; ja efetuad; ja cumprid; ja ordenad; ja deferiu; ja determinou; ja houve; anteriormente requerid; anteriormente deferid; sem prejuizo; suspens; cancel; revog; desbloque',
            distancia: 200,
          },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_pesquisas_patrimoniais', 'Auditoria Pesquisas Patrimoniais (Timeline)')],
    },
    {
      id: 'pet_analise_cartoes',
      grupo: 'analise',
      nome: 'Análise: Operadoras de cartão / maquininhas em Execução -> Despacho Ofício Cartões',
      tooltip:
        'Quando a seção de pedidos solicita ofício a operadoras de cartão ou maquininhas na Execução (excluindo manifestação sobre resposta de ofício já enviado ou quando os últimos 3 despachos já expediram o ofício / mandaram aguardar resposta), minuta o despacho Ofício Cartões.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor: 'operadoras?\\s+de\\s+cart(?:ao|oes)|maquininhas?|cielo|pagseguro|stone|getnet|mercado\\s+pago',
          },
          {
            campo: 'texto_pedidos',
            op: 'contem_proximo',
            valor: 'operadoras de cartao; operadora de cartao; operadoras de cartoes; maquininha; maquininhas; cielo; pagseguro; stone; getnet; mercado pago',
            valor2: 'oficio; oficie; expedicao; expedir; pesquisa; consulta; requer; solicita; pleiteia; pugna; penhora; bloqueio',
            distancia: 200,
          },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: 'respostas aos oficios; resposta ao oficio; resposta aos oficios; toma ciencia da resposta; complementacao da resposta ao oficio; aguarde o decurso do prazo de 30 dias',
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'despacho',
            atoQtd: 3,
            valor: 'aguarde-se resposta ao oficio; despacho com forca de oficio; nao esta amparada em convenio',
          },
        ],
      },
      acoes: [btnDesp('Ofício Cartões')],
    },
    {
      id: 'pet_analise_rosto_sobrest_protocolo',
      grupo: 'analise',
      nome: 'Análise: Comprovação de protocolo de ofício de Penhora no Rosto em Execução -> GIGS xs sob 6 + Despacho Rosto sob (x180)',
      tooltip: 'Quando a parte comprova o protocolo, distribuição, envio ou averbação do ofício de penhora no rosto dos autos na Execução, cria GIGS 1,,xs sob 6 e minuta o sobrestamento Rosto sob (modelo x180) em vez de novo deferimento.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'penhora no rosto; rosto dos autos' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:comprov\\w*\\s+(?:o\\s+|a\\s+|do\\s+|da\\s+|de\\s+)?(?:protocolo|envio|encaminhamento|distribuicao|juntada|cumprimento|recebimento|averbacao)|protocol\\w*\\s+(?:o\\s+|a\\s+|do\\s+|da\\s+|de\\s+)?(?:oficio|penhora|mandado|carta)|oficio\\s+(?:devidamente\\s+)?(?:protocolad\\w*|encaminhad\\w*|distribuid\\w*|entregue|recebid\\w*|juntad\\w*|cumprid\\w*)|juntada\\s+d[eo]\\s+(?:comprovante|protocolo)|junta\\s+(?:o\\s+)?(?:comprovante|protocolo)|penhora\\s+(?:no\\s+rosto\\s+)?(?:ja\\s+)?(?:averbad\\w*|efetivad\\w*|deferid\\w*)|averbacao\\s+da\\s+penhora)\\b',
          },
        ],
      },
      acoes: [acaoModulo('mod_gigs_xs_sob_6', 'GIGS xs sob 6'), btnDesp('Rosto sob')],
    },
    {
      id: 'pet_analise_rosto_sobrest_ja_deferida',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos já deferida na timeline em Execução -> GIGS xs sob 6 + Despacho Rosto sob (x180)',
      tooltip: 'Quando a petição trata de penhora no rosto dos autos na Execução e já existe despacho ou ofício de penhora no rosto na timeline, cria GIGS 1,,xs sob 6 e minuta o sobrestamento Rosto sob (modelo x180) em vez de deferir novamente.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'penhora no rosto; rosto dos autos' },
          {
            combinador: 'OU',
            condicoes: [
              { campo: 'tl_existe_doc', op: 'contem_qualquer', valor: 'penhora no rosto; rosto dos autos' },
              {
                campo: 'tl_ultimo_ato_texto',
                op: 'contem_qualquer',
                valor: 'penhora no rosto; rosto dos autos',
                atoTipo: 'despacho',
                atoQtd: 3,
              },
            ],
          },
        ],
      },
      acoes: [acaoModulo('mod_gigs_xs_sob_6', 'GIGS xs sob 6'), btnDesp('Rosto sob')],
    },
    {
      id: 'pet_analise_rosto_oficio',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos (ofício/vênia) em Execução -> Petição Rosto ofício',
      tooltip: 'Quando pede novo deferimento de penhora no rosto dos autos com expedição de ofício/vênia na Execução (sem comprovação de protocolo nem deferimento anterior), minuta o despacho Rosto ofício (xprosto).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto_pedidos', op: 'contem', valor: 'penhora no rosto dos autos' },
          { campo: 'texto_pedidos', op: 'contem_qualquer', valor: 'oficio; venia; carta precatoria' },
        ],
      },
      acoes: [btnPet('Rosto ofício')],
    },
    {
      id: 'pet_analise_penhora_rosto',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos em Execução -> Despacho Penhora Rosto',
      tooltip: 'Quando pede novo deferimento de penhora no rosto dos autos na Execução (sem comprovação de protocolo nem deferimento anterior), minuta o despacho Penhora Rosto.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto_pedidos', op: 'contem', valor: 'penhora no rosto dos autos' },
        ],
      },
      acoes: [btnDesp('Penhora Rosto')],
    },
    {
      id: 'pet_analise_oficio_protocolo_aguardar',
      grupo: 'analise',
      nome: 'Análise: Comprovação de protocolo de ofício (aguardar resposta) em Execução -> Despacho Aguarda Ofício 30d',
      tooltip: 'Quando a petição na Execução comprova o protocolo ou encaminhamento de ofício comum (não penhora no rosto dos autos) e pede apenas para aguardar resposta/retorno, minuta o despacho "por trinta dias" (prazo 30d, sem x180).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'nao_contem', valor: 'penhora no rosto' },
          { campo: 'texto', op: 'nao_contem', valor: 'rosto dos autos' },
          { campo: 'texto', op: 'contem', valor: 'oficio' },
          {
            campo: 'texto',
            op: 'regex',
            valor:
              '\\b(?:(?:comprovante|recibo)\\s+(?:eletronico\\s+)?(?:de|do)\\s+(?:protocolo|envio|encaminhamento|distribuicao|entrega)|(?:encaminhamento|protocolo|envio|distribuicao|entrega)\\s+d[eo]\\s+oficio|oficio\\s+(?:de\\s+id\\s+\\w+\\s+)?(?:devidamente\\s+)?(?:protocolad\\w*|encaminhad\\w*|distribuid\\w*|enviad\\w*|entregue))\\b',
          },
          {
            campo: 'texto_pedidos',
            op: 'regex',
            valor:
              '\\b(?:aguard\\w*\\s+(?:a\\s+|o\\s+)?(?:resposta|retorno|cumprimento|atendimento|informac\\w*)|dando[\\s\\-]*se\\s+por\\s+cumprid\\w*|juntada\\s+d[eo]\\s+(?:comprovante|recibo)\\s+(?:eletronico\\s+)?(?:de|do)\\s+(?:protocolo|envio|encaminhamento))\\b',
          },
        ],
      },
      acoes: [acaoModulo('mod_despacho_ag_oficio30', 'Despacho Aguarda Ofício 30d')],
    },
    {
      id: 'pet_analise_dilacao_pgto',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo para pagamento (Polo Passivo em Execução) -> Despacho Dilação Pgto',
      tooltip: 'Quando o polo passivo pede dilação de prazo para pagamento na Execução, minuta o despacho Dilação Pgto.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'pagamento; parcela; quitar' },
        ],
      },
      acoes: [btnDesp('Dilação Pgto')],
    },
    {
      id: 'pet_analise_dilacao_curta',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação curta (48h / 2–3 dias ou obrigação de fazer) -> Petição Dilação curta',
      tooltip: 'Quando pede dilação ou prorrogação curta de prazo (48h, 2 a 3 dias ou para cumprimento de obrigação de fazer / baixa na CTPS / entrega de guias), minuta o despacho Dilação curta (xpdil).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:dilacao|prorrogacao)\\s+(?:d[eo]s?\\s+)?prazos?|\\bdilacao\\s+(?:ora\\s+)?(?:postulada|requerida|pretendida|solicitada)\\b|\\bprazo\\s+(?:suplementar|adicional)\\b',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'dilacao curta; breve dilacao; 48 horas; 2 dias; dois dias; 3 dias; tres dias; obrigacao de fazer; baixa na ctps; retificacao da ctps; entrega das guias',
          },
        ],
      },
      acoes: [btnPet('Dilação curta')],
    },
    {
      id: 'pet_analise_dilacao_geral',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo (geral) -> Despacho Dilação Prazo',
      tooltip: 'Quando pede dilação ou prorrogação de prazo (caso geral), minuta o despacho Dilação Prazo.',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:dilacao|prorrogacao)\\s+(?:d[eo]s?\\s+)?prazos?|\\bdilacao\\s+(?:ora\\s+)?(?:postulada|requerida|pretendida|solicitada)\\b|\\bprazo\\s+(?:suplementar|adicional)\\b',
          },
        ],
      },
      acoes: [btnDesp('Dilação Prazo')],
    },
    {
      id: 'pet_analise_justif_ausencia',
      grupo: 'analise',
      nome: 'Análise: Justificativa de ausência / reconsideração arquivamento (com ata de arquivamento) -> Despacho Justif Ausência',
      tooltip: 'Em Conhecimento, quando há Ata de Audiência anterior com arquivamento e a petição apresenta justificativa de ausência, reconsideração do arquivamento ou atestado médico ligado à ausência em audiência, minuta o despacho Justif Ausência.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'arquivamento; arquive-se; arquivem-se; arquivado; arquivada',
            atoTipo: 'ata',
            atoQtd: 3,
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'texto',
                op: 'regex',
                valor:
                  '\\b(?:justificativa\\s+de\\s+ausencia|justificar\\s+(?:a\\s+|sua\\s+)?ausencia|reconsideracao\\s+d[eo]\\s+(?:decisao\\s+de\\s+)?arquivamento|revogacao\\s+d[eo]\\s+arquivamento)\\b',
              },
              {
                combinador: 'E',
                condicoes: [
                  { campo: 'texto', op: 'contem', valor: 'atestado medico' },
                  {
                    campo: 'texto',
                    op: 'contem_qualquer',
                    valor: 'audiencia; arquivamento; nao compareceu; nao pode comparecer; ausencia; art. 844; art 844',
                  },
                ],
              },
            ],
          },
        ],
      },
      acoes: [btnDesp('Justif Ausência')],
    },
    {
      id: 'pet_analise_aditamento_sem_adv',
      grupo: 'analise',
      nome: 'Análise: Aditamento à inicial em Conhecimento (sem reclamada c/ adv) -> Despacho Inicial Substitutiva (aditamento - a)',
      tooltip: 'Fallback textual: quando a petição do polo ativo em Conhecimento pede aditamento/emenda à inicial no conteúdo e nenhuma reclamada possui advogado constituído, minuta o despacho "aditamento - a" (2 dias, reclamante).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'aditamento a peticao inicial; aditamento da peticao inicial; aditamento a inicial; aditamento da inicial; emenda a peticao inicial; emenda da peticao inicial; emenda a inicial',
          },
        ],
      },
      acoes: [acaoModulo('mod_despacho_inicialsub', 'Despacho Inicial Substitutiva (aditamento - a)')],
    },
    {
      id: 'pet_analise_testem_fora_sp',
      grupo: 'analise',
      nome: 'Análise: Testemunha fora de SP (telepresencial) em Conhecimento -> Petição Testem. fora SP',
      tooltip: 'Quando pede oitiva telepresencial de testemunha fora de SP/outra comarca em Conhecimento, minuta o despacho Testem. fora SP (xptest).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'texto', op: 'contem', valor: 'testemunha' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'telepresencial|videoconferencia|virtual',
          },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'fora da cidade; fora de sao paulo; reside em; outro estado; outro municipio',
          },
        ],
      },
      acoes: [btnPet('Testem. fora SP')],
    },
    {
      id: 'pet_analise_indef_aud_virtual',
      grupo: 'analise',
      nome: 'Análise: Pedido de audiência telepresencial/virtual (sem fora da cidade) -> Despacho AudPresencial',
      tooltip: 'Quando pede audiência virtual/telepresencial em Conhecimento sem envolver testemunha fora da cidade, minuta o despacho AudPresencial.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'audiencia\\s+(?:telepresencial|virtual|por\\s+videoconferencia)|link\\s+da\\s+audiencia',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'fora da cidade' },
          { campo: 'texto', op: 'nao_contem', valor: 'reside em' },
        ],
      },
      acoes: [btnDesp('AudPresencial')],
    },
    {
      id: 'pet_analise_impug_laudo_sem_escl',
      grupo: 'analise',
      nome: 'Análise: Impugnação ao laudo pericial sem pedido de esclarecimentos/quesitos -> Despacho Impug Sem Escl',
      tooltip: 'Quando impugna laudo pericial em Conhecimento sem pedir esclarecimentos ou quesitos complementares, minuta o despacho Impug Sem Escl.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'texto', op: 'contem', valor: 'impugnacao' },
          { campo: 'texto', op: 'contem', valor: 'laudo pericial' },
          { campo: 'texto', op: 'nao_contem', valor: 'quesitos complementares' },
          { campo: 'texto', op: 'nao_contem', valor: 'esclarecimentos' },
        ],
      },
      acoes: [btnDesp('Impug Sem Escl')],
    },
    {
      id: 'pet_analise_adiamento_aud',
      grupo: 'analise',
      nome: 'Análise: Pedido de adiamento/redesignação de audiência em Conhecimento -> Petição Indef. adiamento',
      tooltip: 'Quando pede adiamento ou redesignação de audiência em Conhecimento sem atestado, minuta o despacho Indef. adiamento (xp765).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:adiamento|redesignacao|transferencia)\\s+da\\s+audiencia',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'atestado medico' },
          { campo: 'texto', op: 'nao_contem', valor: 'justificativa de ausencia' },
        ],
      },
      acoes: [btnPet('Indef. adiamento')],
    },
    {
      id: 'pet_analise_hab_indiv_185',
      grupo: 'analise',
      nome: 'Análise: Habilitação em bloco sem uso do PJe (Res. 185) em Conhecimento -> Petição Hab. indiv. 185',
      tooltip: 'Quando pede habilitação em bloco fora do fluxo do PJe (Res. 185) em Conhecimento, minuta o despacho Hab. indiv. 185 (xp185).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'resolucao 185; solicitar habilitacao; habilitacao das reclamadas; habilitacao de todas as reclamadas',
          },
        ],
      },
      acoes: [btnPet('Hab. indiv. 185')],
    },
    {
      id: 'pet_analise_doc_tardio_434',
      grupo: 'analise',
      nome: 'Análise: Documentos tardios/extemporâneos (art. 434 CPC) em Conhecimento -> Petição Art. 434 tardios',
      tooltip: 'Quando discute ou junta documentos tardios/extemporâneos (art. 434 CPC) em Conhecimento, minuta o despacho Art. 434 tardios (xp434).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'art. 434; artigo 434; documentos extemporaneos; juntada tardia',
          },
        ],
      },
      acoes: [btnPet('Art. 434 tardios')],
    },
    {
      id: 'pet_analise_cert_juizo_univ',
      grupo: 'analise',
      nome: 'Análise: Certidão de crédito / Juízo universal em Execução -> Petição Cert. juízo univ.',
      tooltip: 'Quando pede certidão de crédito ou habilitação no juízo universal na Execução, minuta o despacho Cert. juízo univ. (xpcju).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'certidao de credito; habilitacao de credito; juizo universal; recuperacao judicial; massa falida',
          },
        ],
      },
      acoes: [btnPet('Cert. juízo univ.')],
    },
    {
      id: 'pet_analise_indicios_ativ',
      grupo: 'analise',
      nome: 'Análise: Penhora no faturamento / boca do caixa em Execução -> Petição Indícios ativ.',
      tooltip: 'Quando pede penhora no faturamento ou boca do caixa na Execução, minuta o despacho Indícios ativ. (xpsisin).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'penhora no faturamento; penhora de faturamento; penhora sobre faturamento; boca do caixa',
          },
        ],
      },
      acoes: [btnPet('Indícios ativ.')],
    },
    {
      id: 'pet_analise_tema75',
      grupo: 'analise',
      nome: 'Análise: Diligência genérica / Tema 75 em Execução -> Petição Indef. Tema 75',
      tooltip: 'Quando formula pedido de diligência genérica / Tema 75 na Execução, minuta o despacho Indef. Tema 75 (xptema75).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'tema 75; quebra de sigilo fiscal; operadoras de telefonia',
          },
        ],
      },
      acoes: [btnPet('Indef. Tema 75')],
    },
    {
      id: 'pet_analise_sisbajud_argos',
      grupo: 'analise',
      nome: 'Análise: Pesquisa SISBAJUD + ARGOS em Execução -> Petição SISBAJUD ARGOS',
      tooltip: 'Quando pede pesquisa conjunta SISBAJUD e ARGOS na Execução, minuta o despacho SISBAJUD ARGOS (xpargos).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_todos', valor: 'sisbajud; argos' },
        ],
      },
      acoes: [btnPet('SISBAJUD ARGOS')],
    },
    {
      id: 'pet_analise_susp_autos_princ',
      grupo: 'analise',
      nome: 'Análise: Suspensão/Sobrestamento (autos principais em Execução) -> Petição Susp. autos princ.',
      tooltip: 'Quando pede suspensão ou sobrestamento vinculado aos autos principais na Execução, minuta o despacho Susp. autos princ. (xpsusp).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'autos principais; processo principal' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'suspens; sobrest; aguardar retorno' },
        ],
      },
      acoes: [btnPet('Susp. autos princ.')],
    },
    {
      id: 'pet_analise_acordo_padrao_hte',
      grupo: 'analise',
      nome: 'Análise: Homologação / Ratificação de acordo em HTE -> Sentença HTE (de hte)',
      tooltip: 'Quando o processo é da classe HTE e o texto pede homologação ou ratificação de acordo (sem ser parcial ou descumprimento), minuta a Sentença de homologação com o modelo "de hte".',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'classe_judicial', op: 'contem_qualquer', valor: 'hte; transacao extrajudicial' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'homologacao de acordo; homologacao do acordo; minuta de acordo; ratificacao do acordo; ratificacao de acordo; ratifica o acordo',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'parcial' },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
          { campo: 'tl_ultimo_ato_tipo', op: 'nao_contem', valor: 'sentenca' },
          { campo: 'descricao', op: 'nao_contem', valor: 'custas' },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: 'comprovante de pagamento das custas; comprovante de recolhimento de custas; pagamento das custas processuais; recolhimento das custas',
          },
        ],
      },
      acoes: [acaoModulo('mod_sentenca_de_hte', 'Sentença HTE (de hte)')],
    },
    {
      id: 'pet_analise_acordo_padrao',
      grupo: 'analise',
      nome: 'Análise: Homologação / Ratificação de acordo padrão -> Sentença Acordo padrão (xpacopad)',
      tooltip: 'Quando pede homologação ou ratificação de acordo padrão (sem ser parcial, extrajudicial ou descumprimento), minuta a Sentença de homologação de acordo (Acordo padrão / xpacopad).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'homologacao de acordo; homologacao do acordo; minuta de acordo; ratificacao do acordo; ratificacao de acordo; ratifica o acordo',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'parcial' },
          { campo: 'texto', op: 'nao_contem', valor: 'extrajudicial' },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
          { campo: 'tl_ultimo_ato_tipo', op: 'nao_contem', valor: 'sentenca' },
          { campo: 'descricao', op: 'nao_contem', valor: 'custas' },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: 'comprovante de pagamento das custas; comprovante de recolhimento de custas; pagamento das custas processuais; recolhimento das custas',
          },
        ],
      },
      acoes: [btnPet('Acordo padrão')],
    },
    {
      id: 'pet_analise_doc_novo_rda',
      grupo: 'analise',
      nome: 'Análise: Documento novo em Conhecimento -> Petição Doc. novo Rda',
      tooltip: 'Quando junta documento novo em Conhecimento, minuta o despacho Doc. novo Rda (xpdocrda).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'documento novo; documentos novos; juntada de documento novo',
          },
        ],
      },
      acoes: [btnPet('Doc. novo Rda')],
    },
    {
      id: 'pet_analise_urgencia_perito',
      grupo: 'analise',
      nome: 'Análise: Urgência / cobrança de laudo ao perito -> Petição Urgência perito',
      tooltip: 'Quando cobra urgência ou atraso na entrega do laudo pelo perito, minuta o despacho Urgência perito (xpperurg).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor:
              'urgencia perito; perito em atraso; laudo em atraso; intimacao urgente do perito; cobranca de laudo',
          },
        ],
      },
      acoes: [btnPet('Urgência perito')],
    },
    {
      id: 'pet_analise_atraso_multa_5d',
      grupo: 'analise',
      nome: 'Análise: Atraso ínfimo / multa de parcela (< 5 dias) -> Petição Atraso <5d',
      tooltip: 'Quando discute atraso ínfimo ou multa de parcela paga com menos de 5 dias de atraso, minuta o despacho Atraso <5d (xpatr5).',
      analise: {
        combinador: 'OU',
        condicoes: [
          { campo: 'texto', op: 'contem_qualquer', valor: 'atraso infimo; demora insignificante' },
          {
            combinador: 'E',
            condicoes: [
              { campo: 'texto', op: 'contem_todos', valor: 'multa; parcela' },
              {
                campo: 'texto',
                op: 'contem_qualquer',
                valor: 'paga com atraso; quitada com atraso; atraso inferior a 5',
              },
            ],
          },
        ],
      },
      acoes: [btnPet('Atraso <5d')],
    },
    {
      id: 'pet_analise_calc_passivo',
      grupo: 'analise',
      nome: 'Análise: Apresentação de cálculos por contexto — Polo Passivo (Liq./Exec.) -> Concordar',
      tooltip: 'Quando uma manifestação do polo passivo em Liquidação ou Execução apresenta cálculos ou planilha PJe-Calc (sem impugnação/concordância), minuta o despacho Concordar.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'tipo', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'concordancia' },
          { campo: 'descricao', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'concordancia' },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'calculo; calculos; planilha',
            valor2: 'impugnacao aos; impugnar os; contestacao aos; contestacao de; contestar os; manifestacao sobre os; concordancia com os; concorda com os; nada a opor aos; ausencia de; sem planilha; nao apresentou; divergencia nos',
            distancia: 40,
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'descricao',
                op: 'regex',
                valor: '\\b(?:apresentacao\\s+de\\s+(?:calculos?|planilha(?:\\s+de\\s+calculos?)?)|planilha\\s+de\\s+calculos?|calculos?\\s+de\\s+liquidacao|pje[-\\s]?calc|pjecalc)\\b',
              },
              {
                campo: 'texto',
                op: 'regex',
                valor: '(?:\\b(?:apresenta(?:r|cao|ndo)?|junta(?:r|da|ndo)?|anexa(?:r|ndo)?|encaminha(?:r|ndo)?|colaciona(?:r|ndo)?|segue(?:m)?\\s+anex[oa]s?)\\b[\\s\\S]{0,120}\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?|calculos?\\s+trabalhistas|calculos?\\s+liquidatorios|memoria\\s+de\\s+calculos?|planilha\\s+atualizada\\s+de\\s+calculos?|planilha\\s+pje[-\\s]?calc|calculos?\\s+(?:no\\s+)?pje[-\\s]?calc)\\b|\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?)\\b[\\s\\S]{0,80}\\b(?:apresentad[oa]s?|anex[oa]s?|juntad[oa]s?|elaborad[oa]s?\\s+(?:por\\s+meio\\s+do|no)\\s+(?:sistema\\s+)?pje[-\\s]?calc)\\b)',
              },
            ],
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_analise_calc_contestar',
      grupo: 'analise',
      nome: 'Análise: Apresentação de cálculos por contexto (despacho p/ cálculos + réu c/ adv.) -> Contestar Calc',
      tooltip: 'Quando uma manifestação em Liquidação ou Execução apresenta cálculos ou planilha PJe-Calc após despacho determinando liquidação, com réu representado por advogado, minuta o despacho Contestar Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'concordancia' },
          { campo: 'descricao', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'concordancia' },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'calculo; calculos; planilha',
            valor2: 'impugnacao aos; impugnar os; contestacao aos; contestacao de; contestar os; manifestacao sobre os; concordancia com os; concorda com os; nada a opor aos; ausencia de; sem planilha; nao apresentou; divergencia nos',
            distancia: 40,
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'descricao',
                op: 'regex',
                valor: '\\b(?:apresentacao\\s+de\\s+(?:calculos?|planilha(?:\\s+de\\s+calculos?)?)|planilha\\s+de\\s+calculos?|calculos?\\s+de\\s+liquidacao|pje[-\\s]?calc|pjecalc)\\b',
              },
              {
                campo: 'texto',
                op: 'regex',
                valor: '(?:\\b(?:apresenta(?:r|cao|ndo)?|junta(?:r|da|ndo)?|anexa(?:r|ndo)?|encaminha(?:r|ndo)?|colaciona(?:r|ndo)?|segue(?:m)?\\s+anex[oa]s?)\\b[\\s\\S]{0,120}\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?|calculos?\\s+trabalhistas|calculos?\\s+liquidatorios|memoria\\s+de\\s+calculos?|planilha\\s+atualizada\\s+de\\s+calculos?|planilha\\s+pje[-\\s]?calc|calculos?\\s+(?:no\\s+)?pje[-\\s]?calc)\\b|\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?)\\b[\\s\\S]{0,80}\\b(?:apresentad[oa]s?|anex[oa]s?|juntad[oa]s?|elaborad[oa]s?\\s+(?:por\\s+meio\\s+do|no)\\s+(?:sistema\\s+)?pje[-\\s]?calc)\\b)',
              },
            ],
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'para apresentar calculos de liquidacao; apresentar os calculos de liquidacao; apresente os calculos de liquidacao; apresentacao de calculos de liquidacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Contestar Calc')],
    },
    {
      id: 'pet_analise_calc_revel',
      grupo: 'analise',
      nome: 'Análise: Apresentação de cálculos por contexto (despacho p/ cálculos + réu revel) -> Revel Calc',
      tooltip: 'Quando uma manifestação em Liquidação ou Execução apresenta cálculos ou planilha PJe-Calc após despacho determinando liquidação, com réu revel sem advogado, minuta o despacho Revel Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'concordancia' },
          { campo: 'descricao', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'concordancia' },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'calculo; calculos; planilha',
            valor2: 'impugnacao aos; impugnar os; contestacao aos; contestacao de; contestar os; manifestacao sobre os; concordancia com os; concorda com os; nada a opor aos; ausencia de; sem planilha; nao apresentou; divergencia nos',
            distancia: 40,
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'descricao',
                op: 'regex',
                valor: '\\b(?:apresentacao\\s+de\\s+(?:calculos?|planilha(?:\\s+de\\s+calculos?)?)|planilha\\s+de\\s+calculos?|calculos?\\s+de\\s+liquidacao|pje[-\\s]?calc|pjecalc)\\b',
              },
              {
                campo: 'texto',
                op: 'regex',
                valor: '(?:\\b(?:apresenta(?:r|cao|ndo)?|junta(?:r|da|ndo)?|anexa(?:r|ndo)?|encaminha(?:r|ndo)?|colaciona(?:r|ndo)?|segue(?:m)?\\s+anex[oa]s?)\\b[\\s\\S]{0,120}\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?|calculos?\\s+trabalhistas|calculos?\\s+liquidatorios|memoria\\s+de\\s+calculos?|planilha\\s+atualizada\\s+de\\s+calculos?|planilha\\s+pje[-\\s]?calc|calculos?\\s+(?:no\\s+)?pje[-\\s]?calc)\\b|\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?)\\b[\\s\\S]{0,80}\\b(?:apresentad[oa]s?|anex[oa]s?|juntad[oa]s?|elaborad[oa]s?\\s+(?:por\\s+meio\\s+do|no)\\s+(?:sistema\\s+)?pje[-\\s]?calc)\\b)',
              },
            ],
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'contem_qualquer',
            valor: 'para apresentar calculos de liquidacao; apresentar os calculos de liquidacao; apresente os calculos de liquidacao; apresentacao de calculos de liquidacao',
            atoTipo: 'despacho',
            atoQtd: 2,
          },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Revel Calc')],
    },
    {
      id: 'pet_analise_calc_geral',
      grupo: 'analise',
      nome: 'Análise: Apresentação de cálculos por contexto (geral) -> Resp Calc',
      tooltip: 'Quando uma manifestação em Liquidação ou Execução apresenta cálculos ou planilha PJe-Calc (caso geral, sem despacho prévio de liquidação), minuta o despacho Resp Calc.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'tipo', op: 'nao_contem', valor: 'concordancia' },
          { campo: 'descricao', op: 'nao_contem', valor: 'impugnacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'contestacao' },
          { campo: 'descricao', op: 'nao_contem', valor: 'concordancia' },
          {
            campo: 'texto',
            op: 'nao_contem_proximo',
            valor: 'calculo; calculos; planilha',
            valor2: 'impugnacao aos; impugnar os; contestacao aos; contestacao de; contestar os; manifestacao sobre os; concordancia com os; concorda com os; nada a opor aos; ausencia de; sem planilha; nao apresentou; divergencia nos',
            distancia: 40,
          },
          {
            combinador: 'OU',
            condicoes: [
              {
                campo: 'descricao',
                op: 'regex',
                valor: '\\b(?:apresentacao\\s+de\\s+(?:calculos?|planilha(?:\\s+de\\s+calculos?)?)|planilha\\s+de\\s+calculos?|calculos?\\s+de\\s+liquidacao|pje[-\\s]?calc|pjecalc)\\b',
              },
              {
                campo: 'texto',
                op: 'regex',
                valor: '(?:\\b(?:apresenta(?:r|cao|ndo)?|junta(?:r|da|ndo)?|anexa(?:r|ndo)?|encaminha(?:r|ndo)?|colaciona(?:r|ndo)?|segue(?:m)?\\s+anex[oa]s?)\\b[\\s\\S]{0,120}\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?|calculos?\\s+trabalhistas|calculos?\\s+liquidatorios|memoria\\s+de\\s+calculos?|planilha\\s+atualizada\\s+de\\s+calculos?|planilha\\s+pje[-\\s]?calc|calculos?\\s+(?:no\\s+)?pje[-\\s]?calc)\\b|\\b(?:calculos?\\s+de\\s+liquidacao|planilha\\s+de\\s+calculos?)\\b[\\s\\S]{0,80}\\b(?:apresentad[oa]s?|anex[oa]s?|juntad[oa]s?|elaborad[oa]s?\\s+(?:por\\s+meio\\s+do|no)\\s+(?:sistema\\s+)?pje[-\\s]?calc)\\b)',
              },
            ],
          },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem_qualquer',
            atoTipo: 'qualquer',
            atoQtd: 4,
            valor: 'homologo os calculos; homologacao dos calculos; homologacao de calculos; homologados os calculos',
          },
        ],
      },
      acoes: [btnDesp('Resp Calc')],
    },
    {
      id: 'pet_analise_planilha_2d',
      grupo: 'analise',
      nome: 'Análise: Ausência de planilha detalhada de cálculos em Liquidação -> Petição Planilha 2d',
      tooltip: 'Quando aponta ausência de planilha detalhada de cálculos na Liquidação, minuta o despacho Planilha 2d (xp2dc).',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'planilha detalhada de calculos; ausencia de planilha; sem planilha de calculos',
          },
        ],
      },
      acoes: [btnPet('Planilha 2d')],
    },
    {
      id: 'pet_analise_ja_decidido_836',
      grupo: 'analise',
      nome: 'Análise: Reconsideração / reiteração de pedido já decidido (art. 836 CLT) -> Petição Já decidido (836)',
      tooltip: 'Quando reitera ou pede reconsideração de matéria já decidida (art. 836 CLT), minuta o despacho Já decidido (xp836).',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'pedido de reconsideracao; requer a reconsideracao; reitera o pedido',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'arquivamento' },
        ],
      },
      acoes: [btnPet('Já decidido (836)')],
    },
    {
      id: 'pet_analise_auditoria_pos_indicacao_meios',
      grupo: 'analise',
      nome: 'Análise: Petição do exequente após despacho de indicação de meios -> Auditoria de Execução (contextual)',
      tooltip:
        'Fallback inteligente na Execução: quando nenhuma regra específica casou, a petição é do exequente (polo ativo, não perito) e algum dos últimos 2 despachos/decisões determinou indicação (ou reiteração) de meios, aciona a Auditoria de Execução em modo contextual para auditar a timeline e varrer o texto pelos núcleos de pesquisa.',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'eh_perito', op: 'nao_contem', valor: 'sim' },
          { campo: 'tl_despacho_indicacao_meios', op: 'contem', valor: 'sim', atoTipo: 'despacho', atoQtd: 2 },
          {
            campo: 'texto',
            op: 'nao_contem_qualquer',
            valor: 'contrarrazoes; embargos a execucao; agravo de peticao; homologacao de acordo; extincao da execucao; comprovante de recolhimento de custas; deposito judicial; renuncia de mandato; renuncia ao mandato; contestacao ao idpj',
          },
        ],
      },
      acoes: [acaoModulo('mod_auditoria_execucao_contextual', 'Auditoria Execução (pós-indicação de meios)')],
    },
  ];
}

export const REGRAS_PRONTAS_PETICAO: readonly RegraPeticao[] = criarRegrasProntasPeticao();

export function obterRegrasDoGrupo(
  grupoId?: GrupoPeticaoId | 'todos',
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): RegraPeticao[] {
  if (!grupoId || grupoId === 'todos') return [...catalogo];
  return catalogo.filter((r) => r.grupo === grupoId);
}

export function obterRegraPorId(
  id: string,
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): RegraPeticao | null {
  return catalogo.find((r) => r.id === id) ?? null;
}

export function avaliarGrupoPeticao(
  grupoId: GrupoPeticaoId | 'todos',
  ctx: ContextoPeticao,
  catalogo: readonly RegraPeticao[] = REGRAS_PRONTAS_PETICAO,
): ResultadoAvaliacaoPeticao {
  const lista = obterRegrasDoGrupo(grupoId, catalogo);
  for (const regra of lista) {
    if (avaliarAnalise(ctx, regra.analise)) {
      return {
        casou: true,
        regra,
        acoes: regra.acoes.map((a) => ({ ...a })),
      };
    }
  }
  return { casou: false, regra: null, acoes: [] };
}

export function avaliarRegrasPeticao(
  ctx: ContextoPeticao,
  opts: { grupo?: GrupoPeticaoId | 'todos'; catalogo?: readonly RegraPeticao[] } = {},
): ResultadoAvaliacaoPeticao {
  return avaliarGrupoPeticao(opts.grupo ?? 'todos', ctx, opts.catalogo ?? REGRAS_PRONTAS_PETICAO);
}
