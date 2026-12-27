import type { RegraPeticao } from '../regras-motor';
import { type ContextoConstrucaoCatalogo, btnGigs, btnDesp, btnPet, acaoModulo, CONDICOES_ASSISTENTE_SEM_DESPACHO } from './helpers';

export function criarRegrasDiretos(ctx: ContextoConstrucaoCatalogo): RegraPeticao[] {
  const { acaoLiberacao, condicoesHabilitacaoCejusc, condicoesImpugnacaoLiq } = ctx;
  return [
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

  ];
}
