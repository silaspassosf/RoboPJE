import { describe, expect, it, vi } from 'vitest';
import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { criarCatalogoReferencia } from './fixtures/catalogo-referencia';
import {
  aplicarImportacaoSeletiva,
  detectarConfigLegadaLocal,
  exportarCatalogoJson,
  extrairSecoesPorGrupo,
  parsearConfigImportacao,
} from '@/core/config/importador';
import {
  abrirModalExportador,
  abrirModalImportador,
} from '@/ui/importador-modal';
import {
  criarConfigBotaoParaSlot,
  definirVinculoSlot,
  salvarVinculosModulos,
} from '@/core/config/vinculos-modulos';

const BACKUP_MAISPJE_MOCK = {
  BackupDe: '06/12/2026',
  aaDespacho: [
    {
      nm_botao: 'Intimar Perito',
      cor: '#0284c7',
      visibilidade: 'conhecimento',
      tipo: 'Despacho',
      modelo: 'xperito',
      assinar: 'sim',
      comandosEspeciais: '[intimar:sim;prazo:5;perito:sim;]',
    },
    {
      nm_botao: 'Despacho Revisão Manual',
      cor: '#0369a1',
      visibilidade: 'execucao',
      tipo: 'Despacho',
      modelo: 'xrev',
      assinar: 'nao',
    },
  ],
  aaAutogigs: [
    {
      nm_botao: 'Prazo 5d',
      cor: '#d97706',
      visibilidade: 'sim',
      tipo: 'prazo',
      prazo: '5',
      observacao: 'Conferir retorno',
    },
    {
      nm_botao: 'Oculto Vínculo',
      cor: '#64748b',
      visibilidade: 'nao',
      tipo: 'comentario',
      observacao: 'Interno',
    },
  ],
  aaVariados: [
    {
      id: 'Incluir BNDT',
      nm_botao: 'Incluir BNDT',
      cor: '#b91c1c',
      visibilidade: 'execucao',
    },
  ],
};

const CATALOGO_ORIGEM_COM_DIVISORES: GrupoAcoes[] = [
  {
    id: 'despacho',
    nome: 'Despacho',
    icone: '📝',
    itens: [
      { tipo: 'divisor', id: 'div_pericia', rotulo: 'Perícia', fase: 'conhecimento' },
      { tipo: 'acao', id: 'd_per_1', categoria: 'despacho', nome: 'Intimar Perito', cor: '#0284c7', fase: 'conhecimento', payload: { modelo: 'p1' } },
      { tipo: 'acao', id: 'd_per_2', categoria: 'despacho', nome: 'Laudo Complementar', cor: '#0284c7', fase: 'conhecimento', payload: { modelo: 'p2' } },
      { tipo: 'divisor', id: 'div_exec', rotulo: 'Execução', fase: 'execucao' },
      { tipo: 'acao', id: 'd_exec_1', categoria: 'despacho', nome: 'Penhora Online', cor: '#15803d', fase: 'execucao', payload: { modelo: 'e1' } },
    ],
  },
  {
    id: 'autogigs',
    nome: 'GIGS',
    icone: '📌',
    itens: [
      { tipo: 'divisor', id: 'div_prazos', rotulo: 'Prazos', fase: 'todas' },
      { tipo: 'acao', id: 'g_1', categoria: 'autogigs', nome: 'Prazo 10d', cor: '#d97706', fase: 'todas', payload: { tipo: 'prazo', prazo: '10' } },
    ],
  },
];

describe('Importador padronizado (+PJe, PJeActions legado e RoboPJE)', () => {
  it('detecta e padroniza backup direto do +PJe (visibilidade -> fase/oculto, preserva abertura padrão pós-salvo, aaVariados -> ferramentas)', () => {
    const res = parsearConfigImportacao(JSON.stringify(BACKUP_MAISPJE_MOCK));
    expect(res.formato).toBe('maispje');
    expect(res.grupos.map((g) => g.id)).toEqual(['despacho', 'autogigs', 'ferramentas']);

    const grpDesp = res.grupos.find((g) => g.id === 'despacho')!;
    const perito = grpDesp.itens[0]!;
    expect(perito.tipo).toBe('acao');
    if (perito.tipo === 'acao') {
      expect(perito.fase).toBe('conhecimento');
      expect(perito.abrirConferencia).toBeUndefined();
      expect(perito.payload.modelo).toBe('xperito');
    }

    const revisao = grpDesp.itens[1]!;
    if (revisao.tipo === 'acao') {
      expect(revisao.fase).toBe('execucao');
      expect(revisao.abrirConferencia).toBeUndefined();
    }

    const grpGigs = res.grupos.find((g) => g.id === 'autogigs')!;
    const oculto = grpGigs.itens[1]!;
    if (oculto.tipo === 'acao') {
      expect(oculto.oculto).toBe(true);
    }

    const grpFerr = res.grupos.find((g) => g.id === 'ferramentas')!;
    expect(grpFerr.itens[0]?.tipo).toBe('divisor');
    expect(grpFerr.itens[1]?.tipo).toBe('acao');
  });

  it('detecta formato PJeActions legado v2 e detecta automaticamente via localStorage', () => {
    const legado = {
      versao: 2,
      grupos: [
        {
          id: 'despacho',
          nome: 'Despacho',
          legacyKey: 'aaDespacho',
          itens: [{ nm_botao: 'Sentença Padrão', cor: '#1d4ed8', visibilidade: 'sim', assinar: 'sim', modelo: 'xsent' }],
        },
      ],
    };

    const parsed = parsearConfigImportacao(legado);
    expect(parsed.formato).toBe('pjeactions_legado');
    expect(parsed.totalAcoes).toBe(1);

    const fakeStorage = {
      getItem: (k: string) => (k === 'pjeactions_config_v1' ? JSON.stringify(legado) : null),
    };
    const detectado = detectarConfigLegadaLocal(fakeStorage);
    expect(detectado?.formato).toBe('pjeactions_legado');
    expect(detectado?.totalAcoes).toBe(1);
  });

  it('exporta e reimporta pacote nativo RoboPJE v3 sem perdas', () => {
    const pacote = exportarCatalogoJson(CATALOGO_ORIGEM_COM_DIVISORES);
    expect(pacote.formato).toBe('robopje');
    expect(pacote.versao).toBe(3);

    const re = parsearConfigImportacao(pacote);
    expect(re.formato).toBe('robopje');
    expect(re.totalAcoes).toBe(4);
    expect(re.totalDivisores).toBe(3);
  });
});

describe('Importação granular (Por Grupo, Por Divisor e Individual)', () => {
  const atual: GrupoAcoes[] = [
    {
      id: 'despacho',
      nome: 'Despacho',
      icone: '📝',
      itens: [
        { tipo: 'acao', id: 'existente_1', categoria: 'despacho', nome: 'Intimar Perito', cor: '#111111', payload: { modelo: 'antigo' } },
      ],
    },
    {
      id: 'autogigs',
      nome: 'GIGS',
      icone: '📌',
      itens: [
        { tipo: 'acao', id: 'g_atual', categoria: 'autogigs', nome: 'GIGS Atual', cor: '#222222', payload: {} },
      ],
    },
  ];

  it('importa SOMENTE um grupo selecionado (por_grupo), mantendo os outros intactos', () => {
    const { grupos, resumo } = aplicarImportacaoSeletiva(
      atual,
      CATALOGO_ORIGEM_COM_DIVISORES,
      { modo: 'por_grupo', gruposIds: ['autogigs'] },
      'mesclar_manter',
    );

    expect(resumo.gruposAfetados).toEqual(['autogigs']);
    expect(resumo.adicionados).toBe(1);
    expect(grupos.find((g) => g.id === 'despacho')?.itens).toHaveLength(1);
    expect(grupos.find((g) => g.id === 'autogigs')?.itens.some((i) => i.tipo === 'acao' && i.nome === 'Prazo 10d')).toBe(true);
  });

  it('importa SOMENTE um divisor/seção específico (por_divisor)', () => {
    const secoes = extrairSecoesPorGrupo(CATALOGO_ORIGEM_COM_DIVISORES);
    const secaoExec = secoes.find((s) => s.rotulo === 'Execução')!;

    const { grupos, resumo } = aplicarImportacaoSeletiva(
      atual,
      CATALOGO_ORIGEM_COM_DIVISORES,
      { modo: 'por_divisor', secoesIds: [secaoExec.secaoId] },
      'mesclar_manter',
    );

    expect(resumo.divisoresAdicionados).toBe(1);
    expect(resumo.adicionados).toBe(1);
    const desp = grupos.find((g) => g.id === 'despacho')!;
    expect(desp.itens.some((i) => i.tipo === 'divisor' && i.rotulo === 'Execução')).toBe(true);
    expect(desp.itens.some((i) => i.tipo === 'acao' && i.nome === 'Penhora Online')).toBe(true);
    expect(desp.itens.some((i) => i.tipo === 'acao' && i.nome === 'Laudo Complementar')).toBe(false);
  });

  it('importa itens individuais clicados e respeita estratégia mesclar_manter vs mesclar_sobrescrever', () => {
    const manter = aplicarImportacaoSeletiva(
      atual,
      CATALOGO_ORIGEM_COM_DIVISORES,
      { modo: 'individual', itensIds: ['d_per_1', 'd_per_2'] },
      'mesclar_manter',
    );
    expect(manter.resumo.ignorados).toBe(1);
    expect(manter.resumo.adicionados).toBe(1);
    const peritoMantido = manter.grupos
      .find((g) => g.id === 'despacho')!
      .itens.find((i) => i.tipo === 'acao' && i.nome === 'Intimar Perito');
    if (peritoMantido?.tipo === 'acao') {
      expect(peritoMantido.payload.modelo).toBe('antigo');
    }

    const sobrescrever = aplicarImportacaoSeletiva(
      atual,
      CATALOGO_ORIGEM_COM_DIVISORES,
      { modo: 'individual', itensIds: ['d_per_1'] },
      'mesclar_sobrescrever',
    );
    expect(sobrescrever.resumo.atualizados).toBe(1);
    const peritoAtualizado = sobrescrever.grupos
      .find((g) => g.id === 'despacho')!
      .itens.find((i) => i.tipo === 'acao' && i.nome === 'Intimar Perito');
    if (peritoAtualizado?.tipo === 'acao') {
      expect(peritoAtualizado.payload.modelo).toBe('p1');
    }
  });

  it('aceita pacote robopje quando grupos veio serializado como string JSON (Prototype.js Array.prototype.toJSON)', () => {
    const pacoteComGruposString = JSON.stringify({
      formato: 'robopje',
      versao: 3,
      exportadoEm: '2026-12-12T19:44:23.259Z',
      grupos: JSON.stringify(CATALOGO_ORIGEM_COM_DIVISORES),
    });

    const parsed = parsearConfigImportacao(pacoteComGruposString);
    expect(parsed.formato).toBe('robopje');
    expect(parsed.grupos.length).toBe(2);
    expect(parsed.totalAcoes).toBe(4);
    expect(parsed.backupDe).toBe('2026-12-12T19:44:23.259Z');
  });
});

describe('UI Modal Importador em Shadow DOM', () => {
  it('permite colar JSON +PJe, trocar para seleção individual, clicar nos botões desejados e importar', () => {
    const onImportar = vi.fn();
    const handle = abrirModalImportador({
      catalogoAtual: [],
      onImportar,
    });

    handle.carregarTextoJson(JSON.stringify(BACKUP_MAISPJE_MOCK));
    expect(handle.shadow.querySelector('[data-formato="maispje"]')).not.toBeNull();

    handle.selecionarModo('individual');
    const checks = [...handle.shadow.querySelectorAll<HTMLInputElement>('input[data-item-check]')];
    expect(checks.length).toBe(5);

    // Usuário seleciona apenas 2 botões específicos
    checks[0]!.checked = true;
    checks[0]!.dispatchEvent(new Event('change'));
    checks[2]!.checked = true;
    checks[2]!.dispatchEvent(new Event('change'));

    const btnConfirmar = handle.shadow.querySelector<HTMLButtonElement>('[data-role="confirmar-importacao"]')!;
    expect(btnConfirmar.disabled).toBe(false);
    btnConfirmar.click();

    expect(onImportar).toHaveBeenCalledTimes(1);
    const [, resumo] = onImportar.mock.calls[0] as [GrupoAcoes[], { adicionados: number }];
    expect(resumo.adicionados).toBe(2);
  });

  it('construtor seletivo no Exportar começa vazio, filtra e permite combinar grupo inteiro + botão isolado + vínculos compatíveis', () => {
    salvarVinculosModulos({});
    const botaoPerito = CATALOGO_ORIGEM_COM_DIVISORES[0]!.itens[1] as AcaoBotaoItem;
    definirVinculoSlot('tri_desp_100', criarConfigBotaoParaSlot(botaoPerito));

    const handle = abrirModalExportador({
      catalogoAtual: CATALOGO_ORIGEM_COM_DIVISORES,
    });

    // Começa vazio (não força exportar catálogo inteiro)
    expect(handle.obterIdsSelecionados()).toEqual([]);
    const btnBaixar = handle.shadow.querySelector<HTMLButtonElement>('[data-role="baixar-exportacao"]')!;
    expect(btnBaixar.disabled).toBe(true);

    // Adiciona o grupo GIGS inteiro (1 botão) + 1 botão isolado de Despacho via filtro
    handle.shadow.querySelector<HTMLButtonElement>('[data-add-grupo="autogigs"]')!.click();
    expect(handle.obterIdsSelecionados()).toEqual(['g_1']);

    const busca = handle.shadow.querySelector<HTMLInputElement>('[data-role="busca-construtor"]')!;
    busca.value = 'Perito';
    busca.dispatchEvent(new Event('input'));

    const btnAddPerito = handle.shadow.querySelector<HTMLButtonElement>('[data-add-item="d_per_1"]')!;
    expect(btnAddPerito).not.toBeNull();
    btnAddPerito.click();

    expect(handle.obterIdsSelecionados()).toEqual(['g_1', 'd_per_1']);
    expect(btnBaixar.disabled).toBe(false);

    const pacote = handle.gerarPacoteSelecionado()!;
    expect(pacote.formato).toBe('robopje');
    expect(pacote.grupos.map((g) => g.id)).toEqual(['despacho', 'autogigs']);
    expect(pacote.grupos[0]!.itens.map((i) => i.id)).toEqual(['div_pericia', 'd_per_1']);
    expect(pacote.grupos[1]!.itens.map((i) => i.id)).toEqual(['div_prazos', 'g_1']);
    expect(pacote.vinculosModulos?.tri_desp_100).toMatchObject({ modo: 'botao', id: 'd_per_1' });

    handle.fechar();
    salvarVinculosModulos({});
  });

  it('construtor seletivo no Importar permite escolher grupo inteiro + botão isolado e importa somente a seleção', () => {
    const onImportar = vi.fn();
    const handle = abrirModalImportador({
      catalogoAtual: [],
      onImportar,
    });

    handle.carregarTextoJson(JSON.stringify(exportarCatalogoJson(CATALOGO_ORIGEM_COM_DIVISORES)));
    // Modo padrão "montar" começa com 0 itens selecionados
    expect(handle.obterIdsSelecionados()).toEqual([]);

    // Adiciona grupo GIGS inteiro + botão Penhora Online de Despacho
    handle.shadow.querySelector<HTMLButtonElement>('[data-add-grupo="autogigs"]')!.click();
    handle.shadow.querySelector<HTMLButtonElement>('[data-add-item="d_exec_1"]')!.click();
    expect(handle.obterIdsSelecionados()).toEqual(['g_1', 'd_exec_1']);

    const btnConfirmar = handle.shadow.querySelector<HTMLButtonElement>('[data-role="confirmar-importacao"]')!;
    expect(btnConfirmar.disabled).toBe(false);
    btnConfirmar.click();

    expect(onImportar).toHaveBeenCalledTimes(1);
    const [gruposFinais, resumo] = onImportar.mock.calls[0] as [GrupoAcoes[], { adicionados: number }];
    expect(resumo.adicionados).toBe(2);
    expect(gruposFinais.find((g) => g.id === 'despacho')?.itens.some((i) => i.id === 'd_exec_1')).toBe(true);
    expect(gruposFinais.find((g) => g.id === 'despacho')?.itens.some((i) => i.id === 'd_per_1')).toBe(false);
  });

  it('auto-analisa backup +PJe colado e permite substituir TODO o catálogo em 1 clique', () => {
    const backupMaisPje = JSON.stringify({
      BackupDe: '07/12/2026',
      AALote: '',
      aaAnexar: [
        {
          nm_botao: 'Certidao Modelo',
          tipo: 'Certidão',
          descricao: 'Certidão Teste',
          sigilo: 'não',
          modelo: 'xmod1',
          assinar: 'não',
          cor: '#0080ff',
          vinculo: 'Nenhum',
          visibilidade: 'sim',
        },
      ],
      aaDespacho: [
        {
          nm_botao: 'Desp Teste',
          tipo_conclusao: 'Despacho',
          modelo: 'xdesp1',
          cor: '#0f766e',
          visibilidade: 'sim',
        },
      ],
      aaChecklist: [],
      aaLancarMovimentos: [],
    });

    const onImportar = vi.fn();
    const handle = abrirModalImportador({
      catalogoAtual: CATALOGO_ORIGEM_COM_DIVISORES,
      onImportar,
    });

    const txt = handle.shadow.querySelector<HTMLTextAreaElement>('.imp-textarea')!;
    txt.value = backupMaisPje;
    txt.dispatchEvent(new Event('input'));
    handle.carregarTextoJson(backupMaisPje);

    const btnRapido = handle.shadow.querySelector<HTMLButtonElement>('[data-role="substituir-tudo-rapido"]')!;
    expect(btnRapido).not.toBeNull();
    btnRapido.click();

    const sel = handle.shadow.querySelector<HTMLSelectElement>('[data-role="estrategia"]')!;
    expect(sel.value).toBe('substituir_tudo');

    const btnConfirmar = handle.shadow.querySelector<HTMLButtonElement>('[data-role="confirmar-importacao"]')!;
    expect(btnConfirmar.disabled).toBe(false);
    btnConfirmar.click();

    expect(onImportar).toHaveBeenCalledTimes(1);
    const [gruposFinais, resumo] = onImportar.mock.calls[0] as [GrupoAcoes[], { adicionados: number }];
    expect(resumo.adicionados).toBe(2);
    expect(gruposFinais).toHaveLength(7);
    // Catálogo antigo (Penhora Online / GIGS antigo) foi totalmente substituído
    expect(gruposFinais.find((g) => g.id === 'autogigs')?.itens).toHaveLength(0);
    expect(gruposFinais.find((g) => g.id === 'despacho')?.itens.map((i) => i.tipo === 'acao' && i.nome)).toContain('Desp Teste');
    expect(gruposFinais.find((g) => g.id === 'anexar')?.itens.map((i) => i.tipo === 'acao' && i.nome)).toContain('Certidao Modelo');
  });
});

describe('Integridade do catálogo completo migrado (319 botões)', () => {
  it('mantém todos os 319 botões do catálogo distribuídos nas 7 abas com divisores nomeados e sem hardcode pessoal', () => {
    const grupos = criarCatalogoReferencia();
    expect(grupos.map((g) => g.id)).toEqual([
      'despacho',
      'peticao',
      'autogigs',
      'anexar',
      'comunicacao',
      'movimento',
      'ferramentas',
    ]);
    const porGrupo = Object.fromEntries(
      grupos.map((g) => [g.id, g.itens.filter((i) => i.tipo === 'acao').length]),
    );
    expect(porGrupo).toEqual({
      despacho: 123,
      peticao: 29,
      autogigs: 77,
      anexar: 24,
      comunicacao: 32,
      movimento: 9,
      ferramentas: 25,
    });
    const total = Object.values(porGrupo).reduce((a, b) => a + b, 0);
    expect(total).toBe(319);
    expect(JSON.stringify(grupos).toLowerCase()).not.toContain('silas');

    const pet = grupos.find((g) => g.id === 'peticao')!;
    const divisoresPet = pet.itens.filter((i) => i.tipo === 'divisor').map((d) => d.rotulo);
    expect(divisoresPet).toEqual(['Geral', 'Conhecimento', 'Liquidação', 'Execução']);
    const secoesPet = extrairSecoesPorGrupo([pet]).map((s) => [s.rotulo, s.itens.length]);
    expect(secoesPet).toEqual([
      ['Geral', 11],
      ['Conhecimento', 7],
      ['Liquidação', 2],
      ['Execução', 9],
    ]);
    const modelosPet = pet.itens
      .filter((i): i is AcaoBotaoItem => i.tipo === 'acao')
      .map((i) => String(i.payload.modelo));
    expect(new Set(modelosPet).size).toBe(29);
    expect(modelosPet).toEqual(
      expect.arrayContaining([
        'xp836', 'xptest', 'xpperurg', 'xpcrte', 'xpcrda', 'xpredj', 'xpcju', 'xp2dc',
        'xpnprazo', 'xp765', 'xp112', 'xpdil', 'xpcobf', 'xpratac', 'xpdocrda', 'xpmant',
        'xpsisin', 'xp185', 'xpatr5', 'xptema75', 'xpsusp', 'xpargos', 'xpacopad',
        'xpacopar', 'xphte', 'xp434', 'xprosto', 'xpserp', 'xprena',
      ]),
    );

    const desp = grupos.find((g) => g.id === 'despacho')!;
    for (const nomeNovo of [
      'Ciência Pesq',
      'RO Rda',
      'Exames Perito',
      'Def SNIPER',
      'Def INFOJUD',
      'JUCESP IDPJ',
      'Ofício Cartões',
      'Dilação Pgto',
    ]) {
      expect(desp.itens.some((i) => i.tipo === 'acao' && i.nome === nomeNovo)).toBe(true);
    }

    const gigs = grupos.find((g) => g.id === 'autogigs')!;
    for (const nomeGigs of ['SNIPER', 'INFOJUD']) {
      expect(gigs.itens.some((i) => i.tipo === 'acao' && i.nome === nomeGigs)).toBe(true);
    }

    const ferr = grupos.find((g) => g.id === 'ferramentas')!;
    for (const idRetif of [
      'retif_excluir_partes',
      'retif_incluir_pf',
      'retif_incluir_pj',
      'retif_incluir_uniao',
      'retif_incluir_mpt',
    ]) {
      expect(ferr.itens.some((i) => i.tipo === 'acao' && i.id === idRetif)).toBe(true);
    }

    const pec = grupos.find((g) => g.id === 'comunicacao')!;
    const divisoresPec = pec.itens.filter((i) => i.tipo === 'divisor').map((d) => d.rotulo);
    expect(divisoresPec).toEqual(['Intimações', 'Mandado', 'Edital', 'Notificação']);
  });

  it('preserva botões com mesmo nome quando diferem em oculto/fase e mapeia IDs retif_* ao importar do +PJe', () => {
    const origem = parsearConfigImportacao({
      aaAutogigs: [
        { nm_botao: 'carta', visibilidade: 'sim', tipo: 'prazo', prazo: '5' },
        { nm_botao: 'carta', visibilidade: 'nao', tipo: 'comentario', observacao: 'oculto' },
      ],
      aaVariados: [
        { id: 'Retificar Incluir PJ', nm_botao: 'Incluir PJ', visibilidade: 'sim' },
      ],
    });

    const { grupos, resumo } = aplicarImportacaoSeletiva(
      [],
      origem.grupos,
      { modo: 'por_grupo', gruposIds: ['autogigs', 'ferramentas'] },
      'mesclar_manter',
    );
    expect(resumo.adicionados).toBe(3);
    expect(grupos.find((g) => g.id === 'autogigs')?.itens.filter((i) => i.tipo === 'acao')).toHaveLength(2);
    expect(grupos.find((g) => g.id === 'ferramentas')?.itens.some((i) => i.id === 'retif_incluir_pj')).toBe(true);
  });
});
