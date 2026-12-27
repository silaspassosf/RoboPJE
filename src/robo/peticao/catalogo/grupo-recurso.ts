import type { RegraPeticao } from '../regras-motor';
import { btnDesp, acaoModulo } from './helpers';

export function criarRegrasRecurso(): RegraPeticao[] {
  return [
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

  ];
}
