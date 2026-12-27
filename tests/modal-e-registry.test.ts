import { describe, expect, it, vi } from 'vitest';
import {
  compararVersoesSemver,
  verificarEAplicarAtualizacaoRoboPje,
} from '@/core/updater';
import { GrupoAcoes, filtrarItensPorFase } from '@/core/config/acoes-schema';
import { ModuleRegistry } from '@/core/registry/modules';
import { montarModalShell } from '@/ui/modal-shell';
import { ativarPjeProbe } from '@/modules/probe';

describe('Schema de divisores e filtro por fase', () => {
  it('remove divisores vazios quando nenhuma ação abaixo corresponde à fase ativa', () => {
    const itens: GrupoAcoes['itens'] = [
      { tipo: 'divisor', id: 'd1', rotulo: 'Conhecimento', fase: 'conhecimento' },
      { tipo: 'acao', id: 'a1', categoria: 'despacho', nome: 'Saneador', cor: '#111', fase: 'conhecimento', payload: {} },
      { tipo: 'divisor', id: 'd2', rotulo: 'Execução', fase: 'execucao' },
      { tipo: 'acao', id: 'a2', categoria: 'despacho', nome: 'Penhora', cor: '#222', fase: 'execucao', payload: {} },
    ];

    const exec = filtrarItensPorFase(itens, 'execucao');
    expect(exec.map((x) => x.id)).toEqual(['d2', 'a2']);
  });
});

describe('Drag and drop de botões entre divisores (Bloco 1)', () => {
  it('arrasta botão para outro divisor e para outro grupo, persistindo via onCatalogoAlterado', () => {
    const salvar = vi.fn();
    const acao = (id: string, cat: string): GrupoAcoes['itens'][number] =>
      ({ tipo: 'acao', id, categoria: cat, nome: id, cor: '#111', payload: {} }) as GrupoAcoes['itens'][number];
    const handle = montarModalShell({
      registry: new ModuleRegistry(),
      gruposAcoes: [
        {
          id: 'despacho', nome: 'Despacho', icone: '📝',
          itens: [
            { tipo: 'divisor', id: 'dA', rotulo: 'A' },
            acao('a1', 'despacho'),
            acao('a2', 'despacho'),
            { tipo: 'divisor', id: 'dB', rotulo: 'B' },
            acao('b1', 'despacho'),
          ],
        },
        { id: 'anexar', nome: 'Anexar', icone: '📎', itens: [acao('x1', 'anexar')] },
      ],
      obterContexto: () => ({ idProcesso: 1, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onCatalogoAlterado: salvar,
    });
    handle.abrir();
    const fire = (el: Element | null | undefined, tipo: string) =>
      el?.dispatchEvent(new Event(tipo, { bubbles: true, cancelable: true }));

    // a1 -> solta no divisor B (vira 1º da seção B)
    fire(handle.shadow.querySelector('[data-action-id="a1"]'), 'dragstart');
    fire(handle.shadow.querySelector('[data-divisor-id="dB"]'), 'drop');
    let ids = handle.obterGrupos()[0]!.itens.map((i) => i.id);
    expect(ids).toEqual(['dA', 'a2', 'dB', 'a1', 'b1']);

    // b1 -> solta na aba Anexar (muda de grupo e de categoria)
    fire(handle.shadow.querySelector('[data-action-id="b1"]'), 'dragstart');
    fire(handle.shadow.querySelector('[data-subtab-id="anexar"]'), 'drop');
    expect(handle.obterGrupos()[0]!.itens.map((i) => i.id)).toEqual(['dA', 'a2', 'dB', 'a1']);
    const dest = handle.obterGrupos()[1]!.itens;
    expect(dest.map((i) => i.id)).toEqual(['x1', 'b1']);
    expect(dest[1]!.tipo === 'acao' && dest[1]!.categoria).toBe('anexar');
    expect(salvar).toHaveBeenCalledTimes(2);
    handle.destruir();
  });
});

describe('Modal 3 Blocos em Shadow DOM + Registry Único', () => {
  it('alterna entre Ações (com divisores), Módulos (Alvará integrado) e Robô', () => {
    const registry = new ModuleRegistry();
    const abrirAlvara = vi.fn();
    registry.registrar({
      id: 'alvara',
      bloco: 'modulo',
      nome: 'Alvará',
      icone: '⚖️',
      descricao: 'Elaborar e consultar saldo',
      cor: '#15803d',
      tags: ['siscondj'],
      executar: abrirAlvara,
    });
    registry.registrar({
      id: 'triagem',
      bloco: 'robo',
      nome: 'Triagem',
      icone: '🧭',
      descricao: 'Rotina automática',
      cor: '#7c3aed',
      tags: ['triagem'],
      executar: vi.fn(),
    });

    const handle = montarModalShell({
      registry,
      gruposAcoes: [
        {
          id: 'despacho',
          nome: 'Despacho',
          icone: '📝',
          itens: [
            { tipo: 'divisor', id: 'div_pericia', rotulo: 'Perícia' },
            { tipo: 'acao', id: 'desp_1', categoria: 'despacho', nome: 'Intimar Perito', cor: '#2563eb', payload: {} },
          ],
        },
      ],
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    handle.abrir();
    const divPericia = handle.shadow.querySelector('[data-divisor-id="div_pericia"]');
    expect(divPericia?.textContent).toContain('Perícia');
    expect(divPericia?.querySelector('[data-edit-divisor="div_pericia"]')).not.toBeNull();
    expect(divPericia?.querySelector('[data-add-in-divisor="div_pericia"]')).not.toBeNull();

    handle.selecionarWorkspace('modulos');
    const cardAlvara = handle.shadow.querySelector('[data-module-id="alvara"]');
    expect(cardAlvara).not.toBeNull();
    cardAlvara?.querySelector('button')?.click();
    expect(abrirAlvara).toHaveBeenCalledWith({ idProcesso: 123456, origem: 'modal' });

    handle.selecionarWorkspace('robo');
    expect(handle.shadow.querySelector('[data-module-id="triagem"]')).not.toBeNull();

    handle.destruir();
  });

  it('nasce com a busca geral disponível na barra inicial e abre exibindo somente o filtrado ao digitar', () => {
    const registry = new ModuleRegistry();
    registry.registrar({
      id: 'alvara',
      bloco: 'modulo',
      nome: 'Alvará',
      icone: '⚖️',
      descricao: 'SISCONDJ',
      cor: '#15803d',
      tags: ['saldo'],
      executar: vi.fn(),
    });

    const handle = montarModalShell({
      registry,
      gruposAcoes: [
        {
          id: 'despacho',
          nome: 'Despacho',
          icone: '📝',
          itens: [
            { tipo: 'acao', id: 'd1', categoria: 'despacho', nome: 'Intimar Perito', cor: '#2563eb', payload: {} },
            { tipo: 'acao', id: 'd2', categoria: 'despacho', nome: 'Penhora Online', cor: '#15803d', payload: {} },
          ],
        },
      ],
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    const busca = handle.shadow.querySelector<HTMLInputElement>('input[data-role="busca-rapida"]')!;
    // Hidratação lazy: painel ainda não existe no boot até a primeira abertura/busca
    expect(handle.shadow.querySelector<HTMLElement>('section.panel')).toBeNull();
    expect(busca).not.toBeNull();

    busca.value = 'Perito';
    busca.dispatchEvent(new Event('input'));

    const panel = handle.shadow.querySelector<HTMLElement>('section.panel')!;
    expect(panel.hidden).toBe(false);
    const botoes = [...handle.shadow.querySelectorAll<HTMLButtonElement>('.action-btn')].map((b) => b.textContent);
    expect(botoes).toEqual(['Intimar Perito']);
    expect(handle.shadow.querySelector<HTMLElement>('.workspaces')?.hidden).toBe(false);
    handle.shadow.querySelector<HTMLButtonElement>('.ws-btn[data-ws="modulos"]')?.click();
    expect(handle.shadow.querySelector<HTMLInputElement>('input[type="search"]')?.value).toBe('');

    handle.destruir();
  });

  it('Bloco 2 omite descrições dos módulos e renderiza Probe sem categoria no final', () => {
    const registry = new ModuleRegistry();
    const ativarProbe = vi.fn();
    registry.registrar({
      id: 'processo',
      bloco: 'modulo',
      nome: 'Processo',
      icone: '📋',
      descricao: 'Descrição que não deve aparecer',
      cor: '#1d4ed8',
      ocultarBotaoPrincipal: true,
      tags: ['check', 'debito', 'infojud'],
      executar: vi.fn(),
      acoesSecundarias: [
        { id: 'c', label: '🔎 Check', executar: vi.fn() },
        { id: 'd', label: '💰 Débito', executar: vi.fn() },
        { id: 'i', label: '🏛️ Infojud', executar: vi.fn() },
      ],
    });
    registry.registrar({
      id: 'probe',
      bloco: 'modulo',
      nome: 'Probe',
      icone: '📡',
      descricao: '',
      cor: '#0f172a',
      semCategoria: true,
      tags: ['probe'],
      executar: ativarProbe,
    });

    const handle = montarModalShell({
      registry,
      gruposAcoes: [],
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    handle.abrir();
    handle.selecionarWorkspace('modulos');

    const cardProc = handle.shadow.querySelector<HTMLElement>('[data-module-id="processo"]')!;
    expect(cardProc.querySelector('p')).toBeNull();
    expect([...cardProc.querySelectorAll('button')].map((b) => b.textContent)).toEqual([
      '🔎 Check',
      '💰 Débito',
      '🏛️ Infojud',
    ]);

    const soltos = handle.shadow.querySelector<HTMLElement>('[data-role="modulos-soltos"]')!;
    expect(soltos).not.toBeNull();
    const btnProbe = soltos.querySelector<HTMLButtonElement>('button[data-module-id="probe"]')!;
    expect(btnProbe.textContent).toBe('📡 Probe');
    btnProbe.click();
    expect(ativarProbe).toHaveBeenCalledTimes(1);

    handle.destruir();
  });

  it('ativarPjeProbe monta o botão flutuante e remonta se o DOM for recriado (SPA)', () => {
    document.getElementById('pje-probe-wrap')?.remove();
    ativarPjeProbe();
    const wrap1 = document.getElementById('pje-probe-wrap');
    expect(wrap1).not.toBeNull();

    // Simula Angular SPA removendo o nó mantendo window.__pjeProbe
    wrap1?.remove();
    ativarPjeProbe();
    expect(document.getElementById('pje-probe-wrap')).not.toBeNull();
    document.getElementById('pje-probe-wrap')?.remove();
  });

  it('permite arrastar a bandeja flutuante (.fab-bar), persiste posição e restaura no duplo clique', () => {
    localStorage.removeItem('robopje_fab_pos_v1');
    const registry = new ModuleRegistry();
    const handle = montarModalShell({
      registry,
      gruposAcoes: [],
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    const fabBar = handle.shadow.querySelector<HTMLElement>('[data-role="launcher-bar"]')!;
    const dragHandle = handle.shadow.querySelector<HTMLElement>('[data-role="fab-drag-handle"]')!;
    expect(dragHandle).not.toBeNull();

    // Arrasta 120px para direita e 90px para baixo
    fabBar.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 50, clientY: 50, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 170, clientY: 140, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 170, clientY: 140, bubbles: true }));

    expect(fabBar.style.left).toMatch(/^\d+px$/);
    expect(fabBar.style.top).toMatch(/^\d+px$/);
    expect(localStorage.getItem('robopje_fab_pos_v1')).not.toBeNull();

    // Duplo clique na alça restaura posição padrão
    dragHandle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(fabBar.style.left).toBe('');
    expect(fabBar.style.top).toBe('');
    expect(localStorage.getItem('robopje_fab_pos_v1')).toBeNull();

    handle.destruir();
  });

  it('mantém categorias de ações visíveis em Módulos/Robô e abre direto a categoria ao clicar', () => {
    const registry = new ModuleRegistry();
    registry.registrar({
      id: 'alvara',
      bloco: 'modulo',
      nome: 'Alvará',
      icone: '⚖️',
      descricao: 'SISCONDJ',
      cor: '#15803d',
      tags: ['alvara'],
      executar: vi.fn(),
    });
    const handle = montarModalShell({
      registry,
      gruposAcoes: [
        {
          id: 'despacho',
          nome: 'Despacho',
          icone: '📝',
          itens: [{ tipo: 'acao', id: 'd1', categoria: 'despacho', nome: 'Despacho 1', cor: '#2563eb', payload: {} }],
        },
        {
          id: 'peticao',
          nome: 'Petição',
          icone: '📑',
          itens: [{ tipo: 'acao', id: 'p1', categoria: 'peticao', nome: 'Petição 1', cor: '#7c3aed', payload: {} }],
        },
      ],
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    handle.abrir();
    handle.selecionarWorkspace('modulos');

    const subtabs = handle.shadow.querySelector<HTMLElement>('.subtabs')!;
    expect(subtabs.hidden).toBe(false);
    const tabPet = handle.shadow.querySelector<HTMLButtonElement>('[data-subtab-id="peticao"]')!;
    expect(tabPet.getAttribute('aria-selected')).toBe('false');

    // Clicar diretamente em Petição a partir de Módulos já troca para Ações + aba Petição
    tabPet.click();
    expect(
      handle.shadow.querySelector('[data-subtab-id="peticao"]')?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(handle.shadow.querySelector('[data-ws="acoes"]')?.getAttribute('aria-selected')).toBe('true');
    expect(handle.shadow.querySelector('[data-action-id="p1"]')).not.toBeNull();

    handle.destruir();
  });

  it('exibe botão flutuante Assinar Rascunhos apenas quando há rascunhos detectados e dispara callback', async () => {
    const registry = new ModuleRegistry();
    const onAssinarRascunhos = vi.fn().mockResolvedValue(undefined);
    const handle = montarModalShell({
      registry,
      gruposAcoes: [],
      obterContexto: () => ({ idProcesso: 999, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onAssinarRascunhos,
    });

    const btn = handle.shadow.querySelector<HTMLButtonElement>('[data-role="assinar-rascunhos"]')!;
    expect(btn).not.toBeNull();
    expect(btn.hidden).toBe(true);

    const itens = [
      {
        id: 1,
        tipo: 'Intimação',
        titulo: 'Intimação',
        categoria: 'comunicacao' as const,
        labelCategoria: 'Minuta de Comunicação',
        url: '/pjekz/processo/999/comunicacoesprocessuais/minutas',
        texto: 'Intimação',
        raw: { id: 1 },
      },
      {
        id: 2,
        tipo: 'Certidão',
        titulo: 'Certidão',
        categoria: 'documento' as const,
        labelCategoria: 'Rascunho de Certidão',
        url: '/pjekz/processo/999/documento/anexar',
        texto: 'Certidão',
        raw: { id: 2 },
      },
    ];

    handle.atualizarRascunhosDetectados(itens);
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toContain('Assinar (2)');
    expect(btn.title).toContain('Minuta de Comunicação');
    expect(btn.title).toContain('Rascunho de Certidão');

    btn.click();
    await Promise.resolve();
    expect(onAssinarRascunhos).toHaveBeenCalledTimes(1);
    expect(onAssinarRascunhos.mock.calls[0]?.[1]).toHaveLength(2);

    handle.atualizarRascunhosDetectados([]);
    expect(btn.hidden).toBe(true);

    // Ato judicial já na tarefa "Assinar ..." NÃO exibe o botão flutuante
    handle.atualizarRascunhosDetectados([
      {
        id: 3,
        tipo: 'Despacho',
        titulo: 'Despacho já enviado',
        categoria: 'ato_judicial',
        labelCategoria: 'Minuta de Despacho',
        url: '/pjekz/processo/999/tarefa/506/assinar',
        texto: 'Despacho',
        jaEmAssinatura: true,
        raw: { id: 3 },
      },
    ]);
    expect(btn.hidden).toBe(true);

    handle.destruir();
  });

  it('botão 🔄 no label inicial busca atualização no GitHub e dispara instalação direta quando há versão mais nova', async () => {
    expect(compararVersoesSemver('2.0.0-alpha.65', '2.0.0-alpha.64')).toBe(1);
    expect(compararVersoesSemver('2.0.0-alpha.10', '2.0.0-alpha.9')).toBe(1);
    expect(compararVersoesSemver('2.0.0', '2.0.0-alpha.99')).toBe(1);
    expect(compararVersoesSemver('2.0.0-alpha.64', '2.0.0-alpha.64')).toBe(0);

    const urlsInstaladas: string[] = [];
    const requesterMock = vi.fn().mockResolvedValue({
      status: 200,
      responseText: JSON.stringify([
        {
          tag_name: 'v2.0.0-alpha.70',
          draft: false,
          assets: [
            {
              name: 'robopje.user.js',
              browser_download_url:
                'https://github.com/silaspassosf/RoboPJE/releases/download/v2.0.0-alpha.70/robopje.user.js',
            },
          ],
        },
      ]),
    });

    const registry = new ModuleRegistry();
    const handle = montarModalShell({
      registry,
      gruposAcoes: [],
      versaoAtual: '2.0.0-alpha.65',
      obterContexto: () => ({ idProcesso: 1, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onBuscarAtualizacao: (o) =>
        verificarEAplicarAtualizacaoRoboPje('2.0.0-alpha.65', {
          ...o,
          requester: requesterMock,
          abrirInstalador: (u) => urlsInstaladas.push(u),
        }),
    });

    const btnUpdate = handle.shadow.querySelector<HTMLButtonElement>('[data-role="atualizar-robopje"]')!;
    expect(btnUpdate).not.toBeNull();
    expect(btnUpdate.title).toContain('v2.0.0-alpha.65');

    btnUpdate.click();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(urlsInstaladas).toEqual([
      'https://github.com/silaspassosf/RoboPJE/releases/download/v2.0.0-alpha.70/robopje.user.js',
    ]);
    expect(btnUpdate.textContent).toBe('⬆️ v2.0.0-alpha.70');

    handle.destruir();
  });
});
