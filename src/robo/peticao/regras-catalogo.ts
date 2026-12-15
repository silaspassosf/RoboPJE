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

export function criarRegrasProntasPeticao(opcoes: OpcoesCatalogoPeticao = {}): RegraPeticao[] {
  const acaoLiberacao = opcoes.acaoLiberacao?.trim() || 'Lib0';
  const acaoEsclLiquidacao = opcoes.acaoEsclLiquidacao?.trim() || 'escl Perito';
  const nomeExcluido = opcoes.nomeExcluidoImpugnacao?.trim() || '';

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
    // ── REGRA NULA (PRECEDÊNCIA MÁXIMA): EMBARGOS DE DECLARAÇÃO ──
    {
      id: 'pet_rec_emb_decl',
      grupo: 'recurso',
      nome: 'Recurso: Embargos de Declaração -> Sem ação (ignorar)',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'tipo', op: 'contem', valor: 'embargos de declaracao' }],
      },
      acoes: [],
    },

    // ── GRUPO 1: APAGAR ──
    {
      id: 'pet_apagar_parecer_assistente',
      grupo: 'apagar',
      nome: 'Apagar: Parecer do assistente',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'parecer do assistente' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_razoes_carta',
      grupo: 'apagar',
      nome: 'Apagar: Razões finais / Carta convite',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem_qualquer', valor: 'razoes finais; carta convite' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_manif_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (réplica/razões/preposição/substab.) em Conhecimento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'replica; razoes finais; preposicao; substabelecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_replica_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Réplica em Conhecimento',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'replica' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_aguard_acordo',
      grupo: 'apagar',
      nome: 'Apagar: Tarefa Aguardando cumprimento de acordo',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tarefa', op: 'contem', valor: 'aguardando cumprimento de acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'descricao', op: 'nao_contem', valor: 'inadimplemento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_manif_prep_subst',
      grupo: 'apagar',
      nome: 'Apagar: Manifestação (carta de preposição / substabelecimento)',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'manifestacao' },
          { campo: 'descricao', op: 'contem_qualquer', valor: 'carta de preposicao; substabelecimento' },
        ],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_subst_reserva',
      grupo: 'apagar',
      nome: 'Apagar: Substabelecimento com reserva',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'substabelecimento com reserva' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_triagem_inicial',
      grupo: 'apagar',
      nome: 'Apagar: Fase Triagem inicial',
      analise: { combinador: 'E', condicoes: [{ campo: 'fase', op: 'contem', valor: 'triagem inicial' }] },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_apagar_contestacao_conhec',
      grupo: 'apagar',
      nome: 'Apagar: Contestação em Conhecimento',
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
      acoes: [btnGigs('Apagar')],
    },

    // ── GRUPO 2: PERÍCIAS ──
    {
      id: 'pet_pericia_escl_liq',
      grupo: 'pericias',
      nome: `Perícias: Esclarecimentos em Liquidação -> Despacho ${acaoEsclLiquidacao}`,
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
      nome: 'Perícias: Esclarecimentos em Conhecimento (com Ata de Audiência) -> Despacho Escl Encerra',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'eh_perito', op: 'contem', valor: 'sim' },
          { campo: 'tipo', op: 'contem', valor: 'esclarecimentos' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          { campo: 'tl_existe_doc', op: 'contem_todos', valor: 'ata; audiencia' },
        ],
      },
      acoes: [btnDesp('Escl Encerra')],
    },
    {
      id: 'pet_pericia_escl',
      grupo: 'pericias',
      nome: 'Perícias: Esclarecimentos (geral) -> Despacho Escl Perito',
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
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'tipo', op: 'contem', valor: 'agravo de instrumento' }],
      },
      acoes: [btnDesp('AI Conhec')],
    },
    {
      id: 'pet_rec_agp_idpj',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Sentença IDPJ) -> AGP IDPJ',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'agravo de peticao' },
          { campo: 'tl_ultimo_ato_tipo', op: 'contem', valor: 'sentenca' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'desconsideracao', atoTipo: 'sentenca', atoQtd: 1 },
          { campo: 'tl_ultimo_ato_texto', op: 'contem_qualquer', valor: 'defiro; indefiro', atoTipo: 'sentenca', atoQtd: 1 },
        ],
      },
      acoes: [btnDesp('AGP IDPJ')],
    },
    {
      id: 'pet_rec_agp_sentenca',
      grupo: 'recurso',
      nome: 'Recurso: Agravo de Petição (Sentença geral) -> AGP',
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
      id: 'pet_dir_hab_div_excl',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (adv. diverso + pede exclusão) -> Hab Div+Excl + Limpar DOM',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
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
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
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
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'excluir; exclusao' },
        ],
      },
      acoes: [
        btnGigs('Hab Exclusao'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_cejusc',
      grupo: 'diretos',
      nome: 'Diretos: Habilitação (com Ata de Audiência na timeline) -> Interesse CEJUSC + Limpar DOM',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'habilitacao' },
          { campo: 'tl_existe_doc', op: 'contem_todos', valor: 'ata; audiencia' },
        ],
      },
      acoes: [
        btnDesp('Interesse CEJUSC'),
        acaoModulo('mod_limpar_dom_habilitacao', 'Limpar DOM (se passivo c/ adv)'),
      ],
    },
    {
      id: 'pet_dir_hab_dom',
      grupo: 'diretos',
      nome: 'Diretos: Solicitação de Habilitação -> Limpar DOM (se passivo c/ adv)',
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
        ],
      },
      acoes: [btnPet('Renúncia 112')],
    },
    {
      id: 'pet_dir_transacao_hte',
      grupo: 'diretos',
      nome: 'Diretos: Transação extrajudicial (HTE) em Conhecimento -> Petição Transação HTE',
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
        ],
      },
      acoes: [btnPet('Transação HTE')],
    },
    {
      id: 'pet_dir_acordo_parcial',
      grupo: 'diretos',
      nome: 'Diretos: Acordo parcial em Execução -> Petição Acordo parcial',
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
      id: 'pet_dir_ratificacao_acordo',
      grupo: 'diretos',
      nome: 'Diretos: Ratificação do acordo -> Hom Acordo',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'ratificacao do acordo' }] },
      acoes: [btnDesp('Hom Acordo')],
    },
    {
      id: 'pet_dir_acordo_ratificar',
      grupo: 'diretos',
      nome: 'Diretos: Acordo (sem ratificação) -> Ratificar',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'acordo' },
          { campo: 'descricao', op: 'nao_contem', valor: 'ratificacao do acordo' },
        ],
      },
      acoes: [btnDesp('Ratificar')],
    },
    {
      id: 'pet_dir_quesitos_assist',
      grupo: 'diretos',
      nome: 'Diretos: Quesitos em Conhecimento (indica assistente, sem despacho futuro) -> GIGS aud (xs audx) + Assist',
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
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_dir_quesitos_apagar',
      grupo: 'diretos',
      nome: 'Diretos: Quesitos em Conhecimento (sem indicação de assistente) -> GIGS Apagar',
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
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_dir_coaf',
      grupo: 'diretos',
      nome: 'Diretos: COAF -> Nao COAF',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'coaf' }] },
      acoes: [btnDesp('Nao COAF')],
    },
    {
      id: 'pet_dir_simba',
      grupo: 'diretos',
      nome: 'Diretos: SIMBA -> Nao SIMBA',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'simba' }] },
      acoes: [btnDesp('Nao SIMBA')],
    },
    {
      id: 'pet_dir_teimosinha',
      grupo: 'diretos',
      nome: 'Diretos: Teimosinha / SISBAJUD -> GIGS Teimosinha + Despacho Teim',
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem_qualquer', valor: 'teimosinha; sisbajud' }] },
      acoes: [btnGigs('Teimosinha'), btnDesp('Teim')],
    },
    {
      id: 'pet_dir_recurso_adesivo',
      grupo: 'diretos',
      nome: 'Diretos: Recurso Adesivo -> Rec Adesivo',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'recurso adesivo' }] },
      acoes: [btnDesp('Rec Adesivo')],
    },
    {
      id: 'pet_dir_calc_passivo',
      grupo: 'diretos',
      nome: 'Diretos: Apresentação de cálculos pelo Polo Passivo (Liq./Exec.) -> Concordar',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'apresentacao de calculos' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          { campo: 'fase', op: 'contem_qualquer', valor: 'liquidacao; execucao' },
        ],
      },
      acoes: [btnDesp('Concordar')],
    },
    {
      id: 'pet_dir_calc_contestar',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu com adv.) -> Contestar Calc',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'para apresentar calculos de liquidacao', atoTipo: 'despacho', atoQtd: 1 },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'sim' },
        ],
      },
      acoes: [btnDesp('Contestar Calc')],
    },
    {
      id: 'pet_dir_calc_revel',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (despacho p/ cálculos + réu revel) -> Revel Calc',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'calculos' },
          { campo: 'tl_ultimo_ato_texto', op: 'contem', valor: 'para apresentar calculos de liquidacao', atoTipo: 'despacho', atoQtd: 1 },
          { campo: 'partes_reu_tem_adv', op: 'contem', valor: 'nao' },
        ],
      },
      acoes: [btnDesp('Revel Calc')],
    },
    {
      id: 'pet_dir_calculos',
      grupo: 'diretos',
      nome: 'Diretos: Cálculos (geral) -> Resp Calc',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'calculos' }] },
      acoes: [btnDesp('Resp Calc')],
    },
    {
      id: 'pet_dir_assistente',
      grupo: 'diretos',
      nome: 'Diretos: Assistente (tipo) -> GIGS aud (xs audx) + Despacho Assist',
      analise: { combinador: 'E', condicoes: [{ campo: 'tipo', op: 'contem', valor: 'assistente' }] },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_dir_impugnacao_liq',
      grupo: 'diretos',
      nome: 'Diretos: Impugnação em Liquidação (1 réu c/ adv, sem perito) -> Concordar',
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
      analise: { combinador: 'E', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'caged' }] },
      acoes: [btnGigs('pec'), btnDesp('Prevjud')],
    },
    {
      id: 'pet_dir_concordancia_liq',
      grupo: 'diretos',
      nome: 'Diretos: Concordância em Liquidação -> GIGS Homologacao',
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
      id: 'pet_dir_aditamento',
      grupo: 'diretos',
      nome: 'Diretos: Emenda à inicial / Aditamento em Conhecimento -> Recebe Aditam',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem_qualquer', valor: 'emenda a inicial; aditamento' },
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
        ],
      },
      acoes: [btnDesp('Recebe Aditam')],
    },
    {
      id: 'pet_dir_cont_idpj',
      grupo: 'diretos',
      nome: 'Diretos: Contestação/Impugnação de IDPJ (Polo Passivo em Execução) -> Ciência Cont IDPJ',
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
      nome: 'Diretos: Pedido de IDPJ sem JUCESP / contrato social / ficha cadastral -> JUCESP IDPJ',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'tipo', op: 'contem', valor: 'desconsideracao da personalidade' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'nao_contem', valor: 'jucesp' },
          { campo: 'texto', op: 'nao_contem', valor: 'contrato social' },
          { campo: 'texto', op: 'nao_contem', valor: 'ficha cadastral' },
        ],
      },
      acoes: [btnDesp('JUCESP IDPJ')],
    },
    {
      id: 'pet_dir_obrig_cumprida',
      grupo: 'diretos',
      nome: 'Diretos: Cumprimento de obrigação de fazer em Liquidação -> Petição Obrig. cumprida',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'liquidacao' },
          { campo: 'polo', op: 'contem', valor: 'passivo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'cumprimento da obrigacao de fazer; obrigacao de fazer cumprida; baixa na ctps; retificacao da ctps; entrega das guias',
          },
        ],
      },
      acoes: [btnPet('Obrig. cumprida')],
    },
    {
      id: 'pet_dir_retorno_serpjud',
      grupo: 'diretos',
      nome: 'Diretos: Retorno SERPJUD em Execução -> Petição Retorno SERPJUD',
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
      id: 'pet_dir_comprovante',
      grupo: 'diretos',
      nome: `Diretos: Comprovante / Depósito / Pagamento / Guia -> GIGS ${acaoLiberacao}`,
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'descricao', op: 'regex', valor: 'comprovante|deposito|pagamento|guia' }],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },

    // ── GRUPO 5: PADRÃO ANÁLISE ──
    {
      id: 'pet_analise_teimosinha',
      grupo: 'analise',
      nome: 'Análise: Pedido de Teimosinha / Repetição programada / Bloqueio permanente (SISBAJUD) -> GIGS Teimosinha + Despacho Teim',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          { campo: 'texto', op: 'contem', valor: 'sisbajud' },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:teimosinha|repeticao\\s+programada|reiteracao\\s+automatica|bloqueio\\s+permanente)\\b',
          },
          {
            campo: 'texto',
            op: 'regex',
            valor: '\\b(?:requer\\w*|realizacao|utilizacao|determinar|deferir|renovacao|bloqueio\\s+de\\s+ativos|ordens?\\s+de\\s+bloqueio|modalidade)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'acordo homologado' },
          { campo: 'texto', op: 'nao_contem', valor: 'execucao do acordo' },
          { campo: 'texto', op: 'nao_contem', valor: 'informar o descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'comunicar o descumprimento' },
        ],
      },
      acoes: [btnGigs('Teimosinha'), btnDesp('Teim')],
    },
    {
      id: 'pet_analise_atraso_acordo_5d',
      grupo: 'analise',
      nome: 'Análise: Descumprimento de acordo com atraso < 5 dias -> Petição Atraso <5d',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido',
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
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido',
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
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido',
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
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'regex',
            valor: '(?:descumprimento|inadimplemento|nao\\s+cumprimento)\\s+(?:de|do)\\s+acordo|acordo\\s+descumprido',
          },
        ],
      },
      acoes: [btnDesp('AcordoExec')],
    },
    {
      id: 'pet_analise_contraminuta_ai',
      grupo: 'analise',
      nome: 'Análise: Contraminuta de Agravo de Instrumento -> Sem ação (análise manual / depende de prazo)',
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
      nome: 'Análise: Pedido de IDPJ (núcleo semântico, polo ativo em Execução) -> Despacho IDPJ Geral',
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
              '\\b(?:(?:decretar|decretacao|instaurar|instauracao|deferir|deferimento|determinar|determinacao|recebimento|processamento|requer\\w*)\\s+(?:(?:a|o|de|do|da|dos|das|presente|imediata|imediato)\\s+){0,4}(?:desconsideracao|idpj|incidente(?:\\s+processual)?|despersonalizacao)|inclusao\\s+d[oa]s?\\s+socios?|incluir\\s+(?:os?\\s+)?socios?|socios?\\s+componham\\s+o\\s+polo\\s+passivo|inclu\\w+\\s+no\\s+polo\\s+passivo|(?:direcionamento|redirecionamento|direcionada|prosseguimento)\\s+(?:da\\s+execucao\\s+)?(?:para|contra|em\\s+face\\s+d[oa]s?|face\\s+aos?|aos?\\s+bens\\s+(?:particulares\\s+)?d[oa]s?|aos?)\\s+socios?|responsabilizacao\\s+(?:direta\\s+)?d[oa]s?\\s+socios?)\\b',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao ao idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'contestacao do idpj' },
          { campo: 'texto', op: 'nao_contem', valor: 'impugnacao ao idpj' },
        ],
      },
      acoes: [btnDesp('IDPJ Geral')],
    },
    {
      id: 'pet_analise_conv_triplo',
      grupo: 'analise',
      nome: 'Análise: CCS + CENSEC + INFOJUD -> GIGS Cumprir + Despacho Conv Triplo',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem_todos', valor: 'ccs; censec; infojud' }],
      },
      acoes: [btnGigs('Cumprir'), btnDesp('Conv Triplo')],
    },
    {
      id: 'pet_analise_censec_sem_ccs',
      grupo: 'analise',
      nome: 'Análise: CENSEC (sem CCS) -> GIGS CENSEC + Despacho Def CENSEC',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'contem', valor: 'censec' },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [btnGigs('CENSEC'), btnDesp('Def CENSEC')],
    },
    {
      id: 'pet_analise_ccs',
      grupo: 'analise',
      nome: 'Análise: CCS -> GIGS CCS + Despacho Def CCS',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'ccs' }],
      },
      acoes: [btnGigs('CCS'), btnDesp('Def CCS')],
    },
    {
      id: 'pet_analise_plataformas',
      grupo: 'analise',
      nome: 'Análise: Plataformas digitais / Uber / iFood -> Despacho Uber',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '\\b(?:plataformas\\s+digitais|uber|ifood)\\b' },
        ],
      },
      acoes: [btnDesp('Uber')],
    },
    {
      id: 'pet_analise_crcjud',
      grupo: 'analise',
      nome: 'Análise: CRC-JUD -> GIGS SERP + Despacho Def SERP',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem_qualquer', valor: 'crcjud; crc-jud; crc jud' }],
      },
      acoes: [btnGigs('SERP'), btnDesp('Def SERP')],
    },
    {
      id: 'pet_analise_discordancia_escl',
      grupo: 'analise',
      nome: 'Análise: Discordância aos esclarecimentos -> GIGS Apagar',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'discordancia aos esclarecimentos' }],
      },
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_analise_quesitos_assist',
      grupo: 'analise',
      nome: 'Análise: Quesitos em Conhecimento (pelo conteúdo, com assistente) -> GIGS aud (xs audx) + Despacho Assist',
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
        ],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_analise_quesitos_apagar',
      grupo: 'analise',
      nome: 'Análise: Quesitos em Conhecimento (pelo conteúdo, sem assistente) -> GIGS Apagar',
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
      acoes: [btnGigs('Apagar')],
    },
    {
      id: 'pet_analise_assistente_texto',
      grupo: 'analise',
      nome: 'Análise: Assistente técnico (no texto) -> GIGS aud (xs audx) + Despacho Assist',
      analise: {
        combinador: 'E',
        condicoes: [{ campo: 'texto', op: 'contem', valor: 'assistente tecnico' }],
      },
      acoes: [btnGigs('aud'), btnDesp('Assist')],
    },
    {
      id: 'pet_analise_comprovante_exec',
      grupo: 'analise',
      nome: `Análise: Comprovante de pagamento em Execução -> GIGS ${acaoLiberacao}`,
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'contem', valor: 'comprovante de pagamento' },
          { campo: 'fase', op: 'contem', valor: 'execucao' },
        ],
      },
      acoes: [btnGigs(acaoLiberacao)],
    },
    {
      id: 'pet_analise_sniper',
      grupo: 'analise',
      nome: 'Análise: SNIPER (sem CCS) em Execução -> GIGS SNIPER + Despacho Def SNIPER',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'sniper' },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
        ],
      },
      acoes: [btnGigs('SNIPER'), btnDesp('Def SNIPER')],
    },
    {
      id: 'pet_analise_infojud',
      grupo: 'analise',
      nome: 'Análise: INFOJUD (reclamante + pedido de pesquisa, sem CCS/CENSEC) em Execução -> GIGS INFOJUD + Despacho Def INFOJUD',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'polo', op: 'contem', valor: 'ativo' },
          {
            campo: 'texto',
            op: 'contem_proximo',
            valor: 'infojud',
            valor2:
              'indicar meios; indica meios; indicacao de meios; solicita-se a consulta; solicita-se a pesquisa; solicita a consulta; solicita a pesquisa; solicita consulta; solicita pesquisa; realize-se a pesquisa; realize-se a consulta; realize-se pesquisa; realize-se consulta; realize a pesquisa; realize a consulta; requer a pesquisa; requer a consulta; requer pesquisa; requer consulta',
            distancia: 200,
          },
          { campo: 'texto', op: 'nao_contem', valor: 'ccs' },
          { campo: 'texto', op: 'nao_contem', valor: 'censec' },
        ],
      },
      acoes: [btnGigs('INFOJUD'), btnDesp('Def INFOJUD')],
    },
    {
      id: 'pet_analise_cartoes',
      grupo: 'analise',
      nome: 'Análise: Operadoras de cartão / maquininhas em Execução -> Despacho Ofício Cartões',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'operadoras?\\s+de\\s+cart(?:ao|oes)|maquininhas?|cielo|pagseguro|stone|getnet|mercado\\s+pago',
          },
        ],
      },
      acoes: [btnDesp('Ofício Cartões')],
    },
    {
      id: 'pet_analise_rosto_oficio',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos (ofício/vênia) em Execução -> Petição Rosto ofício',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'penhora no rosto dos autos' },
          { campo: 'texto', op: 'contem_qualquer', valor: 'oficio; venia; carta precatoria' },
        ],
      },
      acoes: [btnPet('Rosto ofício')],
    },
    {
      id: 'pet_analise_penhora_rosto',
      grupo: 'analise',
      nome: 'Análise: Penhora no rosto dos autos em Execução -> Despacho Penhora Rosto',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'execucao' },
          { campo: 'texto', op: 'contem', valor: 'penhora no rosto dos autos' },
        ],
      },
      acoes: [btnDesp('Penhora Rosto')],
    },
    {
      id: 'pet_analise_dilacao_pgto',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo para pagamento (Polo Passivo em Execução) -> Despacho Dilação Pgto',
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
      nome: 'Análise: Dilação/Prorrogação curta (48h / 2–3 dias) -> Petição Dilação curta',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'dilacao curta; breve dilacao; 48 horas; 2 dias; dois dias; 3 dias; tres dias',
          },
        ],
      },
      acoes: [btnPet('Dilação curta')],
    },
    {
      id: 'pet_analise_dilacao_geral',
      grupo: 'analise',
      nome: 'Análise: Dilação/Prorrogação de prazo (geral) -> Despacho Dilação Prazo',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'texto', op: 'regex', valor: '(?:dilacao|prorrogacao)\\s+(?:de|do)\\s+prazo' },
        ],
      },
      acoes: [btnDesp('Dilação Prazo')],
    },
    {
      id: 'pet_analise_justif_ausencia',
      grupo: 'analise',
      nome: 'Análise: Justificativa de ausência / atestado / reconsideração arquivamento -> Despacho Justif Ausência',
      analise: {
        combinador: 'E',
        condicoes: [
          { campo: 'fase', op: 'contem', valor: 'conhecimento' },
          {
            campo: 'texto',
            op: 'regex',
            valor: 'justificativa\\s+de\\s+ausencia|atestado\\s+medico|reconsideracao\\s+d[eo]\\s+arquivamento',
          },
        ],
      },
      acoes: [btnDesp('Justif Ausência')],
    },
    {
      id: 'pet_analise_testem_fora_sp',
      grupo: 'analise',
      nome: 'Análise: Testemunha fora de SP (telepresencial) em Conhecimento -> Petição Testem. fora SP',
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
      id: 'pet_analise_acordo_padrao',
      grupo: 'analise',
      nome: 'Análise: Homologação de acordo padrão -> Petição Acordo padrão',
      analise: {
        combinador: 'E',
        condicoes: [
          {
            campo: 'texto',
            op: 'contem_qualquer',
            valor: 'homologacao de acordo; homologacao do acordo; minuta de acordo',
          },
          { campo: 'texto', op: 'nao_contem', valor: 'parcial' },
          { campo: 'texto', op: 'nao_contem', valor: 'extrajudicial' },
          { campo: 'texto', op: 'nao_contem', valor: 'descumprimento' },
          { campo: 'texto', op: 'nao_contem', valor: 'inadimplemento' },
        ],
      },
      acoes: [btnPet('Acordo padrão')],
    },
    {
      id: 'pet_analise_doc_novo_rda',
      grupo: 'analise',
      nome: 'Análise: Documento novo em Conhecimento -> Petição Doc. novo Rda',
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
      id: 'pet_analise_planilha_2d',
      grupo: 'analise',
      nome: 'Análise: Ausência de planilha detalhada de cálculos em Liquidação -> Petição Planilha 2d',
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
