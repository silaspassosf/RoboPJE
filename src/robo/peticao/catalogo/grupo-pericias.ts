import type { RegraPeticao } from '../regras-motor';
import { type ContextoConstrucaoCatalogo, btnGigs, btnDesp, acaoModulo } from './helpers';

export function criarRegrasPericias(ctx: ContextoConstrucaoCatalogo): RegraPeticao[] {
  const { acaoEsclLiquidacao } = ctx;
  return [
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

  ];
}
