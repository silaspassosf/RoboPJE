import { GrupoAcoes } from '@/core/config/acoes-schema';
import { extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { moduleRegistry } from '@/core/registry/modules';
import { montarModalShell } from '@/ui/modal-shell';
import * as gigsApi from '@/pje-api/gigs';
import * as despachoApi from '@/pje-api/despacho';
import * as movimentosApi from '@/pje-api/movimentos';

function registrarModulosPadrao(): void {
  moduleRegistry.registrar({
    id: 'alvara',
    bloco: 'modulo',
    nome: 'Alvará',
    icone: '⚖️',
    descricao: 'Elaboração de alvará (SISCONDJ/SIF), saldo/parcelas e atualização rápida.',
    cor: '#15803d',
    tags: ['alvara', 'siscondj', 'sif', 'saldo', 'parcela'],
    executar: () => {
      console.info('[RoboPJE] Módulo Alvará acionado (migração completa na Fase 2).');
    },
    acoesSecundarias: [
      {
        id: 'alvara_saldo',
        label: '🏦 Saldo',
        executar: () => console.info('[RoboPJE] Saldo Alvará acionado.'),
      },
    ],
  });

  moduleRegistry.registrar({
    id: 'hcalc',
    bloco: 'modulo',
    nome: 'Homologação de Cálculos',
    icone: '🧮',
    descricao: 'Overlay de análise de planilhas PJe-Calc e minuta de homologação.',
    cor: '#0369a1',
    tags: ['hcalc', 'calculo', 'homologacao', 'liquidacao'],
    executar: () => console.info('[RoboPJE] Módulo HCalc acionado.'),
  });

  moduleRegistry.registrar({
    id: 'robo_domicilio',
    bloco: 'robo',
    nome: 'Domicílio Eletrônico',
    icone: '📮',
    descricao: 'Rotina automática API-first para validação e criação de post-it/GIGS de domicílio.',
    cor: '#7c3aed',
    tags: ['domicilio', 'robo', 'rotina', 'lote'],
    executar: () => console.info('[RoboPJE] Rotina Domicílio Eletrônico acionada.'),
  });
}

const GRUPOS_INICIAIS: GrupoAcoes[] = [
  {
    id: 'despacho',
    nome: 'Despacho',
    icone: '📝',
    itens: [
      { tipo: 'divisor', id: 'div_saneamento', rotulo: 'Conhecimento & Saneamento', fase: 'conhecimento' },
      {
        tipo: 'acao',
        id: 'desp_exemplo',
        categoria: 'despacho',
        nome: 'Despacho Padrão (API)',
        cor: '#2563eb',
        abrirConferencia: 'nao',
        payload: { modelo: 'padrao' },
      },
    ],
  },
  {
    id: 'autogigs',
    nome: 'GIGS',
    icone: '📌',
    itens: [
      { tipo: 'divisor', id: 'div_lembretes', rotulo: 'Lembretes (Post-it API)' },
      {
        tipo: 'acao',
        id: 'gigs_postit_exemplo',
        categoria: 'autogigs',
        nome: 'Lembrete Rápido',
        cor: '#d97706',
        payload: { tipo: 'lembrete', salvar: 'sim' },
      },
    ],
  },
];

function boot(): void {
  if (document.documentElement.getAttribute('data-robopje-boot')) return;
  document.documentElement.setAttribute('data-robopje-boot', '1');

  registrarModulosPadrao();

  const modal = montarModalShell({
    registry: moduleRegistry,
    gruposAcoes: GRUPOS_INICIAIS,
    obterContexto: () => ({
      idProcesso: extrairIdProcessoDaUrl(),
      origem: 'modal',
    }),
    onExecutarAcao: (acaoId, ctx) => {
      console.info('[RoboPJE] Executar ação:', acaoId, ctx);
    },
  });

  (window as unknown as Record<string, unknown>).RoboPJE = {
    version: '2.0.0-alpha.1',
    client: pjeClientPadrao,
    registry: moduleRegistry,
    api: { gigs: gigsApi, despacho: despachoApi, movimentos: movimentosApi },
    modal,
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}
