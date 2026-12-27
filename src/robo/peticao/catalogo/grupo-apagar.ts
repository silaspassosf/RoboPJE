import type { RegraPeticao } from '../regras-motor';
import { acaoModulo } from './helpers';

export function criarRegrasPrecedenciaEApagar(): RegraPeticao[] {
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

  ];
}
