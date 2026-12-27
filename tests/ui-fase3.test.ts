import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AcaoBotaoItem,
  DivisorItem,
  GrupoAcoes,
} from '@/core/config/acoes-schema';
import {
  CHAVE_CATALOGO_USUARIO,
  carregarCatalogoUsuario,
  criarCatalogoBasicoInstalacao,
  resetarCatalogoUsuario,
  salvarCatalogoUsuario,
} from '@/core/config/catalogo-padrao';
import { criarCatalogoReferencia } from './fixtures/catalogo-referencia';
import { PjeApiClient } from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import {
  CHAVE_STORAGE_FILTROS_ESCANINHO,
  ID_BARRA_FILTROS_ESCANINHO,
  ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO,
  ID_MENU_CONTEXTO_FILTRO,
  carregarFiltrosSalvos,
  montarBarraFiltrosEscaninho,
  removerBarraFiltrosEscaninho,
  salvarFiltroLocal,
} from '@/modules/escaninho/filtros-peticoes';
import { storage } from '@/core/storage/store';
import {
  OVERLAY_HOST_ID,
  abrirModalPesquisaF1,
  abrirModalRetificar,
} from '@/ui/editor-acoes';
import {
  CHAVE_ROBO_ESTADO,
  carregarEstadoRotinasRobo,
  montarModalShell,
} from '@/ui/modal-shell';
import {
  FEEDBACK_HOST_ID,
  criarCardProgresso,
  mostrarToast,
} from '@/ui/toasts-e-progresso';

function instalarLocalStorageEmMemoria(): void {
  const dados = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return dados.size;
    },
    clear() {
      dados.clear();
    },
    getItem(key: string) {
      return dados.has(key) ? dados.get(key)! : null;
    },
    key(index: number) {
      return Array.from(dados.keys())[index] ?? null;
    },
    removeItem(key: string) {
      dados.delete(key);
    },
    setItem(key: string, value: string) {
      dados.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
}

beforeEach(() => {
  instalarLocalStorageEmMemoria();
  document.body.innerHTML = '';
  storage.remove(CHAVE_CATALOGO_USUARIO);
  storage.remove(CHAVE_ROBO_ESTADO);
});

describe('Catálogo Padrão — Bloco 1 Ferramentas (Retificação de Autuação) e Persistência', () => {
  it('inclui aba "Retificação" ao lado de PEC (antes de Movimento) com divisor "Retificação de Autuação" e os 5 botões retif_*', () => {
    const grupos = criarCatalogoBasicoInstalacao('');
    const retificacao = grupos.find((g) => g.id === 'retificacao');
    expect(retificacao).toBeDefined();

    const idxPec = grupos.findIndex((g) => g.id === 'comunicacao');
    const idxRetif = grupos.findIndex((g) => g.id === 'retificacao');
    const idxMov = grupos.findIndex((g) => g.id === 'movimento');
    expect(idxRetif).toBe(idxPec + 1);
    expect(idxMov).toBe(idxRetif + 1);

    const divisor = retificacao?.itens.find(
      (i): i is DivisorItem => i.tipo === 'divisor' && i.id === 'div_ferr_retificar',
    );
    expect(divisor).toEqual({
      tipo: 'divisor',
      id: 'div_ferr_retificar',
      rotulo: 'Retificação de Autuação',
    });

    const idxDiv = retificacao!.itens.findIndex((i) => i.id === 'div_ferr_retificar');
    const acoesAbaixo = retificacao!.itens
      .slice(idxDiv + 1)
      .filter((i): i is AcaoBotaoItem => i.tipo === 'acao')
      .map((a) => ({ id: a.id, nome: a.nome }));

    expect(acoesAbaixo).toEqual([
      { id: 'retif_excluir_partes', nome: 'Excluir Partes' },
      { id: 'retif_incluir_pf', nome: 'Incluir PF' },
      { id: 'retif_incluir_pj', nome: 'Incluir PJ' },
      { id: 'retif_incluir_uniao', nome: 'Incluir União (INSS)' },
      { id: 'retif_incluir_mpt', nome: 'Incluir MPT' },
    ]);
  });

  it('persiste e carrega alterações com salvarCatalogoUsuario / carregarCatalogoUsuario / resetarCatalogoUsuario', () => {
    const inicial = carregarCatalogoUsuario('');
    expect(inicial.length).toBeGreaterThanOrEqual(6);

    const custom: GrupoAcoes[] = [
      {
        id: 'despacho',
        nome: 'Despacho',
        icone: '📝',
        itens: [
          { tipo: 'divisor', id: 'div_custom', rotulo: 'Seção Personalizada' },
          {
            tipo: 'acao',
            id: 'acao_custom',
            categoria: 'despacho',
            nome: 'Ação Customizada',
            cor: '#0284c7',
            payload: { modelo: 'xcustom' },
          },
        ],
      },
    ];

    salvarCatalogoUsuario(custom);
    const recarregado = carregarCatalogoUsuario('');
    // Migração automática garante as abas estruturais `peticao` e `retificacao` sem injetar botões pessoais
    expect(recarregado.map((g) => g.id)).toEqual(['despacho', 'peticao', 'retificacao']);
    expect(recarregado[0]).toEqual(custom[0]);
    expect(recarregado[1]?.itens.filter((i) => i.tipo === 'acao')).toHaveLength(0);

    // Quando o catálogo salvo já inclui `peticao` e `retificacao` customizados, é preservado integralmente
    const customComPeticao: GrupoAcoes[] = [
      custom[0]!,
      {
        id: 'peticao',
        nome: 'Petição',
        icone: '📑',
        itens: [
          { tipo: 'divisor', id: 'div_pet_custom', rotulo: 'Geral', fase: 'todas' },
          {
            tipo: 'acao',
            id: 'pet-custom-1',
            categoria: 'peticao',
            nome: 'Custom Pet',
            cor: '#6d28d9',
            fase: 'todas',
            payload: { modelo: 'xp836' },
          },
        ],
      },
      {
        id: 'retificacao',
        nome: 'Retificação',
        icone: '🧾',
        itens: [],
      },
    ];
    salvarCatalogoUsuario(customComPeticao);
    expect(carregarCatalogoUsuario('')).toEqual(customComPeticao);

    // Instalação limpa / reset mantém as 8 abas estruturais, 0 botões pessoais e ferramentas + retificação universais
    const restaurado = resetarCatalogoUsuario('');
    expect(restaurado.find((g) => g.id === 'peticao')?.itens).toHaveLength(0);
    expect(restaurado.find((g) => g.id === 'despacho')?.itens).toHaveLength(0);
    expect(restaurado.find((g) => g.id === 'retificacao')?.itens.length).toBeGreaterThan(0);
    expect(restaurado.find((g) => g.id === 'ferramentas')?.itens.length).toBeGreaterThan(0);
  });

  it('carregarCatalogoUsuario() sem storage prévio retorna as 8 abas estruturais na ordem correta (Retificação ao lado de PEC, antes de Movimento)', () => {
    storage.remove(CHAVE_CATALOGO_USUARIO);
    const catalogo = carregarCatalogoUsuario('servidor.teste');

    expect(catalogo.map((g) => ({ id: g.id, nome: g.nome, icone: g.icone }))).toEqual([
      { id: 'despacho', nome: 'Despacho', icone: '📝' },
      { id: 'peticao', nome: 'Petição', icone: '📑' },
      { id: 'autogigs', nome: 'GIGS', icone: '📌' },
      { id: 'anexar', nome: 'Anexar', icone: '📎' },
      { id: 'comunicacao', nome: 'PEC', icone: '✉️' },
      { id: 'retificacao', nome: 'Retificação', icone: '🧾' },
      { id: 'movimento', nome: 'Movimento', icone: '🔀' },
      { id: 'ferramentas', nome: 'Ferramentas', icone: '🛠️' },
    ]);

    for (const idVazia of ['despacho', 'peticao', 'autogigs', 'anexar', 'comunicacao', 'movimento']) {
      expect(catalogo.find((g) => g.id === idVazia)?.itens).toEqual([]);
    }

    const retificacao = catalogo[5]!;
    expect(retificacao.id).toBe('retificacao');
    expect(retificacao.itens.filter((i) => i.tipo === 'acao')).toHaveLength(5);

    const ferramentas = catalogo[7]!;
    expect(ferramentas.id).toBe('ferramentas');
    expect(ferramentas.itens.filter((i) => i.tipo === 'acao')).toHaveLength(23);

    const limparUsuario = ferramentas.itens.find(
      (i): i is AcaoBotaoItem => i.tipo === 'acao' && i.id === 'ferr_limpar_gigs_usuario',
    );
    expect(limparUsuario?.payload.usuario).toBe('servidor.teste');
  });

  it('renderiza aba Petição ao lado de Despacho com as 4 divisões claras e filtro de fase funcional', () => {
    const registry = new ModuleRegistry();
    const gruposPadrao = criarCatalogoReferencia('');
    const handle = montarModalShell({
      registry,
      gruposAcoes: gruposPadrao,
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });
    handle.abrir();

    const subtabs = Array.from(handle.shadow.querySelectorAll<HTMLButtonElement>('.subtab')).map(
      (b) => b.dataset.subtabId,
    );
    expect(subtabs.slice(0, 2)).toEqual(['despacho', 'peticao']);

    const abaPet = handle.shadow.querySelector<HTMLButtonElement>('.subtab[data-subtab-id="peticao"]')!;
    expect(abaPet.textContent).toContain('Petição');
    abaPet.click();

    const divisores = Array.from(handle.shadow.querySelectorAll<HTMLElement>('.divider'));
    expect(divisores.map((d) => d.querySelector('.divider-label')?.textContent)).toEqual([
      'Geral',
      'Conhecimento',
      'Liquidação',
      'Execução',
    ]);
    expect(divisores.map((d) => d.querySelector('.divider-count')?.textContent)).toEqual([
      '11',
      '7',
      '2',
      '9',
    ]);
    expect(handle.shadow.querySelectorAll('.action-btn')).toHaveLength(29);

    // Filtrar para Liquidação exibe Geral (fase=todas) + Liquidação (11 + 2 = 13)
    handle.shadow.querySelector<HTMLButtonElement>('[data-fase="liquidacao"]')!.click();
    const divsLiq = Array.from(handle.shadow.querySelectorAll<HTMLElement>('.divider .divider-label')).map(
      (el) => el.textContent,
    );
    expect(divsLiq).toEqual(['Geral', 'Liquidação']);
    expect(handle.shadow.querySelectorAll('.action-btn')).toHaveLength(13);

    handle.destruir();
  });
});

describe('Modal Shell Fase 3 — Filtro de Fase, Modo Edição, Bloco 3 e Atalho F1', () => {
  it('filtra por fase, permite adicionar divisor nomeado e reordenar itens no modo edição', () => {
    const registry = new ModuleRegistry();
    const onCatalogoAlterado = vi.fn();

    const grupos: GrupoAcoes[] = [
      {
        id: 'despacho',
        nome: 'Despacho',
        icone: '📝',
        itens: [
          { tipo: 'divisor', id: 'd_conh', rotulo: 'Conhecimento', fase: 'conhecimento' },
          {
            tipo: 'acao',
            id: 'a_conh',
            categoria: 'despacho',
            nome: 'Saneamento',
            cor: '#0284c7',
            fase: 'conhecimento',
            payload: {},
          },
          { tipo: 'divisor', id: 'd_exec', rotulo: 'Execução', fase: 'execucao' },
          {
            tipo: 'acao',
            id: 'a_exec1',
            categoria: 'despacho',
            nome: 'Penhora',
            cor: '#15803d',
            fase: 'execucao',
            payload: {},
          },
          {
            tipo: 'acao',
            id: 'a_exec2',
            categoria: 'despacho',
            nome: 'Alvará',
            cor: '#ea580c',
            fase: 'execucao',
            payload: {},
          },
        ],
      },
    ];

    const handle = montarModalShell({
      registry,
      gruposAcoes: grupos,
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onCatalogoAlterado,
    });

    handle.abrir();

    // Filtrar por Execução
    const btnExec = handle.shadow.querySelector<HTMLButtonElement>('[data-fase="execucao"]');
    expect(btnExec).not.toBeNull();
    btnExec?.click();
    expect(handle.shadow.querySelector('[data-action-id="a_conh"]')).toBeNull();
    expect(handle.shadow.querySelector('[data-action-id="a_exec1"]')).not.toBeNull();

    // Voltar para Todas
    handle.shadow.querySelector<HTMLButtonElement>('[data-fase="todas"]')?.click();
    expect(handle.shadow.querySelector('[data-action-id="a_conh"]')).not.toBeNull();

    // Ativar modo edição
    const btnEditar = handle.shadow.querySelector<HTMLButtonElement>('[data-edit-toggle="true"]');
    btnEditar?.click();

    // Adicionar divisor nomeado
    const btnAddDiv = handle.shadow.querySelector<HTMLButtonElement>('[data-edit-add="divisor"]');
    expect(btnAddDiv).not.toBeNull();
    btnAddDiv?.click();

    const inpRotulo = handle.shadow.querySelector<HTMLInputElement>('input[name="rotulo"]');
    expect(inpRotulo).not.toBeNull();
    if (inpRotulo) inpRotulo.value = 'Nova Seção Pericial';
    handle.shadow.querySelector<HTMLButtonElement>('[data-editor-action="salvar"]')?.click();

    const gruposAposAdd = handle.obterGrupos();
    const novoDiv = gruposAposAdd[0]?.itens.find(
      (i): i is DivisorItem => i.tipo === 'divisor' && i.rotulo === 'Nova Seção Pericial',
    );
    expect(novoDiv).toBeDefined();
    expect(onCatalogoAlterado).toHaveBeenCalled();

    // Reordenar a_exec2 para esquerda (troca com a_exec1)
    const btnMoveLeft = handle.shadow.querySelector<HTMLButtonElement>(
      '[data-move="left"][data-move-target="a_exec2"]',
    );
    expect(btnMoveLeft).not.toBeNull();
    btnMoveLeft?.click();

    const idsAtualizados = handle.obterGrupos()[0]?.itens.map((i) => i.id) ?? [];
    expect(idsAtualizados.indexOf('a_exec2')).toBeLessThan(idsAtualizados.indexOf('a_exec1'));

    handle.destruir();
  });

  it('persiste toggles ON/OFF e último status/log no Bloco 3 (Robô & Rotinas) e aciona F1', () => {
    const registry = new ModuleRegistry();
    registry.registrar({
      id: 'domicilio_auto',
      bloco: 'robo',
      nome: 'Domicílio Eletrônico',
      icone: '📬',
      descricao: 'Rotina automática de domicílio',
      cor: '#7c3aed',
      tags: ['domicilio'],
      executar: vi.fn(),
    });

    const onToggleRotina = vi.fn();
    const onAbrirPesquisaF1 = vi.fn();

    const h1 = montarModalShell({
      registry,
      gruposAcoes: criarCatalogoBasicoInstalacao(''),
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onToggleRotina,
      onAbrirPesquisaF1,
    });

    h1.abrir();
    h1.selecionarWorkspace('robo');

    const chk = h1.shadow.querySelector<HTMLInputElement>('[data-robo-toggle="domicilio_auto"]');
    expect(chk).not.toBeNull();
    expect(chk?.checked).toBe(false);

    if (chk) {
      chk.checked = true;
      chk.dispatchEvent(new Event('change'));
    }

    expect(onToggleRotina).toHaveBeenCalledWith('domicilio_auto', true);
    expect(carregarEstadoRotinasRobo().domicilio_auto?.ativo).toBe(true);

    h1.registrarStatusRobo('domicilio_auto', '3 citações renovadas às 14:20');
    expect(h1.shadow.querySelector('[data-robo-log="domicilio_auto"]')?.textContent).toBe(
      '3 citações renovadas às 14:20',
    );

    // F1 não deve disparar pesquisa; apenas F2 dispara
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true }));
    expect(onAbrirPesquisaF1).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(onAbrirPesquisaF1).toHaveBeenCalledWith({ idProcesso: 123456, origem: 'modal' });

    h1.destruir();

    // Remontar e validar persistência no storage
    const h2 = montarModalShell({
      registry,
      gruposAcoes: criarCatalogoBasicoInstalacao(''),
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });
    h2.abrir();
    h2.selecionarWorkspace('robo');

    const chk2 = h2.shadow.querySelector<HTMLInputElement>('[data-robo-toggle="domicilio_auto"]');
    expect(chk2?.checked).toBe(true);
    expect(h2.shadow.querySelector('[data-robo-badge="domicilio_auto"]')?.textContent).toBe('ON');
    expect(h2.shadow.querySelector('[data-robo-log="domicilio_auto"]')?.textContent).toBe(
      '3 citações renovadas às 14:20',
    );

    h2.destruir();
  });
});

describe('Feedback em Shadow DOM — mostrarToast e criarCardProgresso', () => {
  it('renderiza toast e card de progresso em #robopje-feedback-host com atualização de etapas e finalização', () => {
    const toast = mostrarToast('Operação iniciada', { tipo: 'sucesso', duracaoMs: 0 });
    const host = document.getElementById(FEEDBACK_HOST_ID);
    expect(host).not.toBeNull();
    expect(host?.shadowRoot).toBeNull();
    expect(toast.shadow.textContent).toContain('Operação iniciada');
    expect(toast.el.dataset.toastTipo).toBe('sucesso');

    const card = criarCardProgresso('Pipeline Despacho', [
      { id: 'minuta', rotulo: 'Criar minuta' },
      { id: 'prazo', rotulo: 'Lançar prazo GIGS' },
    ]);

    card.setSubtitulo('Processo 0000001-00.2025.5.02.0001');
    card.setEtapa('minuta', 'executando', 'Buscando modelo...');
    expect(
      card.el.querySelector('[data-etapa-id="minuta"]')?.getAttribute('data-etapa-status'),
    ).toBe('executando');

    card.setEtapa('minuta', 'concluido', 'Minuta salva');
    card.setEtapa('prazo', 'concluido', 'Prazo 5d criado');
    card.finalizar(true, 'Pipeline concluído com sucesso.');

    expect(card.el.dataset.finalizado).toBe('ok');
    expect(card.el.textContent).toContain('Processo 0000001-00.2025.5.02.0001');
    expect(card.el.textContent).toContain('Pipeline concluído com sucesso.');

    toast.fechar();
    card.fechar();
    expect(toast.shadow.querySelector('.toast')).toBeNull();
    expect(card.shadow.querySelector('.prog-card')).toBeNull();
  });
});

describe('Modais Dedicados — abrirModalPesquisaF1 e abrirModalRetificar', () => {
  it('abrirModalPesquisaF1 renderiza resultado mockado e aciona onSelecionar ao clicar', async () => {
    const onSelecionar = vi.fn();
    const pesquisarFn = vi.fn(async () => [
      {
        id: 123456,
        numero: '0000001-00.2025.5.02.0001',
        autor: 'Autor Ficticio',
        reu: 'Empresa Ficticia Ltda',
        fase: 'EXECUÇÃO',
        tarefa: 'Aguardando Prazo',
        orgao: '1ª Vara do Trabalho',
      },
    ]);

    const modal = abrirModalPesquisaF1({
      pesquisarFn,
      onSelecionar,
      debounceMs: 0,
    });

    await modal.buscarAgora('0000001-00.2025.5.02.0001');

    const host = document.getElementById(OVERLAY_HOST_ID);
    expect(host).not.toBeNull();
    const itemBtn = modal.overlay.querySelector<HTMLButtonElement>('[data-f1-result-id="123456"]');
    expect(itemBtn).not.toBeNull();
    expect(itemBtn?.textContent).toContain('0000001-00.2025.5.02.0001');
    expect(itemBtn?.textContent).toContain('Autor Ficticio × Empresa Ficticia Ltda');

    itemBtn?.click();
    expect(onSelecionar).toHaveBeenCalledWith(
      expect.objectContaining({ id: 123456, numero: '0000001-00.2025.5.02.0001' }),
    );
  });

  it('abrirModalRetificar lista partes e executa exclusão via API mockada', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        if (url.endsWith('/partes') && (init?.method ?? 'GET') === 'GET') {
          return new Response(
            JSON.stringify({
              ATIVO: [{ id: 10, nome: 'Reclamante Ficticio', tipo: 'RECLAMANTE' }],
              PASSIVO: [{ id: 20, nome: 'Reclamada Ficticia SA', tipo: 'RECLAMADO' }],
              OUTROS: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url.endsWith('/partes/20') && init?.method === 'DELETE') {
          return new Response('', { status: 204 });
        }
        return new Response('{}', { status: 404 });
      },
      getCookieString: () => '',
    });

    const onConcluido = vi.fn();
    const modal = abrirModalRetificar({
      idProcesso: 123456,
      modoInicial: 'excluir',
      client,
      onConcluido,
    });

    await modal.recarregarPartes();

    const btnDel = modal.overlay.querySelector<HTMLButtonElement>('[data-excluir-parte-id="20"]');
    expect(btnDel).not.toBeNull();
    btnDel?.click();

    await vi.waitFor(() => {
      expect(onConcluido).toHaveBeenCalledWith('Parte #20 excluida com sucesso.');
    });

    modal.fechar();
  });

  it('duplicar botão abre dialog para informar novo nome, adiciona ao catálogo e abre automaticamente o painel de edição do novo botão', () => {
    const registry = new ModuleRegistry();
    const onCatalogoAlterado = vi.fn();
    const grupos: GrupoAcoes[] = [
      {
        id: 'despacho',
        nome: 'Despacho',
        icone: '📝',
        itens: [
          {
            tipo: 'acao',
            id: 'a_orig',
            categoria: 'despacho',
            nome: 'Despacho Base',
            cor: '#0284c7',
            fase: 'execucao',
            payload: { tipo: 'Despacho', modelo: 'xbase', sigilo: 'nao' },
          },
        ],
      },
    ];

    const handle = montarModalShell({
      registry,
      gruposAcoes: grupos,
      obterContexto: () => ({ idProcesso: 123456, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
      onCatalogoAlterado,
    });
    handle.abrir();

    // Ativa modo edição e abre o editor do botão original
    handle.shadow.querySelector<HTMLButtonElement>('[data-edit-toggle="true"]')?.click();
    handle.shadow.querySelector<HTMLButtonElement>('[data-edit-item="a_orig"]')?.click();

    // Clica em Duplicar -> abre mini-dialog de nome
    const btnDup = handle.shadow.querySelector<HTMLButtonElement>('[data-editor-action="duplicar"]');
    expect(btnDup).not.toBeNull();
    btnDup?.click();

    const dlg = handle.shadow.querySelector<HTMLElement>('[data-dialog="duplicar-botao"]');
    expect(dlg).not.toBeNull();
    const inp = dlg!.querySelector<HTMLInputElement>('input[name="nomeDuplicado"]')!;
    expect(inp.value).toBe('Despacho Base (cópia)');
    inp.value = 'Despacho Duplicado';
    dlg!.querySelector<HTMLButtonElement>('[data-dialog-action="confirmar-duplicar"]')?.click();

    // Novo botão deve estar no catálogo logo após o original
    const gruposAposDup = handle.obterGrupos();
    expect(gruposAposDup[0]!.itens).toHaveLength(2);
    expect((gruposAposDup[0]!.itens[1] as { nome: string }).nome).toBe('Despacho Duplicado');
    expect(onCatalogoAlterado).toHaveBeenCalled();

    // E o painel de edição deve ter reaberto automaticamente já preenchido com o novo botão
    const editorAberto = handle.shadow.querySelector<HTMLElement>('[data-modal-tipo="editor-acao"]');
    expect(editorAberto).not.toBeNull();
    const nomeNoEditor = editorAberto!.querySelector<HTMLInputElement>('input[name="nome"]');
    expect(nomeNoEditor?.value).toBe('Despacho Duplicado');

    handle.destruir();
  });

  it('filtros salvos no escaninho removem botão X, abrem dropdown no clique direito e exigem confirmação no dialog antes de excluir', async () => {
    const doc = document.implementation.createHTMLDocument('Escaninho');
    const chipList = doc.createElement('mat-chip-list');
    doc.body.appendChild(chipList);

    globalThis.localStorage?.removeItem(CHAVE_STORAGE_FILTROS_ESCANINHO);
    salvarFiltroLocal({ nome: 'Cálculos', nomes: ['Apresentação de Cálculos'], ids: [10] });

    try {
      expect(montarBarraFiltrosEscaninho(doc)).toBe(true);
      const barra = doc.getElementById(ID_BARRA_FILTROS_ESCANINHO);
      expect(barra).not.toBeNull();
      // Não deve haver botão X direto na pílula
      expect(barra!.querySelector('.rp-ef-pill-del')).toBeNull();

      const pill = barra!.querySelector<HTMLElement>('.rp-ef-pill')!;
      expect(pill).not.toBeNull();

      // Clique direito abre dropdown simples com Excluir filtro
      pill.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 80 }));
      const menu = doc.getElementById(ID_MENU_CONTEXTO_FILTRO);
      expect(menu).not.toBeNull();
      const btnExcluirMenu = menu!.querySelector<HTMLButtonElement>('[data-rp-filtro-menu-action="excluir"]');
      expect(btnExcluirMenu).not.toBeNull();

      // Clicar em Excluir filtro abre dialog de confirmação; cancelar mantém o filtro
      btnExcluirMenu!.click();
      expect(doc.getElementById(ID_MENU_CONTEXTO_FILTRO)).toBeNull();
      const dlgCanc = doc.getElementById(ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO);
      expect(dlgCanc).not.toBeNull();
      dlgCanc!.querySelector<HTMLButtonElement>('[data-rp-filtro-confirmar="cancelar"]')!.click();
      await new Promise((r) => setTimeout(r, 10));
      expect(carregarFiltrosSalvos()).toHaveLength(1);

      // Reabre menu no clique direito e confirma exclusão no dialog -> filtro removido
      const pill2 = doc.getElementById(ID_BARRA_FILTROS_ESCANINHO)!.querySelector<HTMLElement>('.rp-ef-pill')!;
      pill2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 80 }));
      doc.getElementById(ID_MENU_CONTEXTO_FILTRO)!
        .querySelector<HTMLButtonElement>('[data-rp-filtro-menu-action="excluir"]')!
        .click();
      const dlgConf = doc.getElementById(ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO)!;
      dlgConf.querySelector<HTMLButtonElement>('[data-rp-filtro-confirmar="excluir"]')!.click();
      await vi.waitFor(() => {
        expect(carregarFiltrosSalvos()).toHaveLength(0);
      });
      expect(doc.getElementById(ID_BARRA_FILTROS_ESCANINHO)!.querySelector('.rp-ef-pill')).toBeNull();
    } finally {
      removerBarraFiltrosEscaninho(doc);
      globalThis.localStorage?.removeItem(CHAVE_STORAGE_FILTROS_ESCANINHO);
    }
  });
});

describe('Dialog de substituição de rascunho de ato judicial e cancelarConclusao', () => {
  it('filtra ações de ato judicial com busca, seleciona substituição ou apenas cancelar conclusão', async () => {
    const { abrirDialogSubstituirRascunhoAto } = await import('@/ui/rascunho-ato-dialog');
    const grupos = [
      {
        id: 'despacho' as const,
        nome: 'Despacho',
        icone: '⚖️',
        itens: [
          {
            tipo: 'acao' as const,
            id: 'd_hom_acordo',
            categoria: 'despacho' as const,
            nome: 'Homologa Acordo',
            cor: '#2563eb',
            payload: { conclusao: 'Sentença', modelo: 'xpacopad' },
          },
          {
            tipo: 'acao' as const,
            id: 'd_exti_acordo',
            categoria: 'despacho' as const,
            nome: 'ExtiAcordo',
            cor: '#2563eb',
            payload: { conclusao: 'Extinção', modelo: 'extacor' },
          },
        ],
      },
    ];

    // 1) Busca + substituição
    const promSub = abrirDialogSubstituirRascunhoAto({
      grupos,
      resumoRascunhos: ['Despacho (Minuta)'],
    });
    const dlg = document.getElementById('robopje-rascunho-ato-dialog')!;
    expect(dlg).not.toBeNull();
    const input = dlg.querySelector<HTMLInputElement>('[data-role="busca-substituicao"]')!;
    const itensIniciais = dlg.querySelectorAll<HTMLButtonElement>('.rp-item');
    expect(itensIniciais.length).toBe(2);

    input.value = 'extacor';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const itensFiltrados = dlg.querySelectorAll<HTMLButtonElement>('.rp-item');
    expect(itensFiltrados.length).toBe(1);
    itensFiltrados[0]!.click();

    const resSub = await promSub;
    expect(resSub.tipo).toBe('substituir');
    if (resSub.tipo === 'substituir') {
      expect(resSub.acao.id).toBe('d_exti_acordo');
    }

    // 2) Apenas Cancelar conclusão
    const promCancel = abrirDialogSubstituirRascunhoAto({
      grupos,
      resumoRascunhos: ['Sentença'],
    });
    const dlg2 = document.getElementById('robopje-rascunho-ato-dialog')!;
    dlg2.querySelector<HTMLButtonElement>('[data-role="apenas-cancelar-conclusao"]')!.click();
    const resCancel = await promCancel;
    expect(resCancel).toEqual({ tipo: 'cancelar_conclusao' });
  });

  it('decide quando a tarefa precisa ser ajustada antes de substituir rascunho de Decisão/Sentença', async () => {
    const { inferirTipoConclusaoAcao, tarefaConclusaoExigeAjuste } = await import('@/app/executor-acoes');
    const acao = (payload: Record<string, unknown>): AcaoBotaoItem => ({
      tipo: 'acao',
      id: 'acao_teste',
      categoria: 'despacho',
      nome: 'Ação Teste',
      cor: '#2563eb',
      payload,
    });

    expect(inferirTipoConclusaoAcao(acao({ tipo: 'Sentença' }))).toBe('Sentença');
    expect(inferirTipoConclusaoAcao(acao({ conclusao: 'Decisão' }))).toBe('Decisão');

    const sentenca = acao({ tipo: 'Sentença' });
    expect(
      tarefaConclusaoExigeAjuste(sentenca, { idTarefa: 504, nomeTarefa: 'Elaborar decisão' }),
    ).toBe(true);
    expect(
      tarefaConclusaoExigeAjuste(sentenca, { idTarefa: 505, nomeTarefa: 'Elaborar sentença' }),
    ).toBe(false);
    expect(
      tarefaConclusaoExigeAjuste(sentenca, { idTarefa: 503, nomeTarefa: 'Elaborar despacho' }),
    ).toBe(true);

    const decisao = acao({ tipo: 'Decisão' });
    expect(
      tarefaConclusaoExigeAjuste(decisao, { idTarefa: 505, nomeTarefa: 'Elaborar sentença' }),
    ).toBe(true);
    expect(
      tarefaConclusaoExigeAjuste(decisao, { idTarefa: 504, nomeTarefa: 'Elaborar decisão' }),
    ).toBe(false);

    // Despacho também só sai da elaboração correta se a tarefa atual for outra família.
    const despacho = acao({ tipo: 'Despacho' });
    expect(
      tarefaConclusaoExigeAjuste(despacho, { idTarefa: 503, nomeTarefa: 'Elaborar despacho' }),
    ).toBe(false);
    expect(
      tarefaConclusaoExigeAjuste(despacho, { idTarefa: 504, nomeTarefa: 'Elaborar decisão' }),
    ).toBe(true);

    // Sem tipo de conclusão conhecido, a decisão fica com o fluxo anterior (false).
    const desconhecido = acao({});
    expect(
      tarefaConclusaoExigeAjuste(desconhecido, { idTarefa: 504, nomeTarefa: 'Elaborar decisão' }),
    ).toBe(false);
  });

  it('cancelarConclusao usa POST /tarefas/{idTarefa}/conclusao/cancelar e PUT /tarefas/500/', async () => {
    const { cancelarConclusao } = await import('@/pje-api/variados');
    const chamadas: Array<{ method: string; url: string }> = [];
    const clientMock = {
      request: vi.fn(async (url: string, init?: { method?: string }) => {
        const method = init?.method ?? 'GET';
        chamadas.push({ method, url });
        if (url.endsWith('/tarefas') && method === 'GET') {
          return {
            ok: true,
            status: 200,
            data: [{ idProcesso: 8618944, idTarefa: 503, nomeTarefa: 'Minutar' }],
          };
        }
        if (url.endsWith('/tarefas/503/conclusao/cancelar') && method === 'POST') {
          return {
            ok: true,
            status: 200,
            data: { idProcesso: 8618944, idTarefa: 500, nomeTarefa: 'Análise' },
          };
        }
        if (url.endsWith('/tarefas/500/') && method === 'PUT') {
          return { ok: true, status: 200, data: { idProcesso: 8618944, bloqueado: false } };
        }
        return { ok: true, status: 200, data: {} };
      }),
    };

    const res = await cancelarConclusao(8618944, clientMock as never);
    expect(res.ok).toBe(true);
    expect(res.tarefaAtual).toBe('Análise');
    expect(chamadas).toEqual([
      { method: 'GET', url: '/pje-comum-api/api/processos/id/8618944/tarefas' },
      { method: 'POST', url: '/pje-comum-api/api/processos/id/8618944/tarefas/503/conclusao/cancelar' },
      { method: 'PUT', url: '/pje-comum-api/api/processos/id/8618944/tarefas/500/' },
    ]);
  });
});

describe('Hidratação Lazy do Modal 3 Blocos (Fase 1)', () => {
  it('monta apenas a bandeja FAB no boot, preserva estado pendente e hidrata .panel só na primeira abertura', () => {
    const registry = new ModuleRegistry();
    registry.registrar({
      id: 'rotina_lazy',
      bloco: 'robo',
      nome: 'Rotina Lazy',
      icone: '🤖',
      descricao: 'Teste de status pendente',
      cor: '#7c3aed',
      tags: [],
      executar: vi.fn(),
    });
    const handle = montarModalShell({
      registry,
      gruposAcoes: criarCatalogoBasicoInstalacao(''),
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });

    // Antes de abrir: sem .panel, poucos nós DOM
    expect(handle.shadow.querySelector('.panel')).toBeNull();
    expect(handle.shadow.querySelectorAll('*').length).toBeLessThanOrEqual(15);

    // Métodos chamados antes da hidratação armazenam estado sem criar o painel
    handle.definirFaseAtual('execucao');
    handle.registrarStatusRobo('rotina_lazy', 'Status salvo antes de abrir');
    expect(handle.shadow.querySelector('.panel')).toBeNull();

    const novosGrupos = criarCatalogoBasicoInstalacao('');
    novosGrupos[0]!.itens.push({
      tipo: 'acao',
      id: 'acao_pos_lazy',
      categoria: 'despacho',
      nome: 'Ação Pós Lazy',
      cor: '#0284c7',
      fase: 'execucao',
      payload: {},
    });
    handle.atualizarGrupos(novosGrupos);
    expect(handle.shadow.querySelector('.panel')).toBeNull();

    // Primeira abertura hidrata .panel e aplica estado acumulado
    handle.abrir();
    expect(handle.shadow.querySelector('.panel')).not.toBeNull();
    expect(handle.shadow.querySelector('[data-action-id="acao_pos_lazy"]')).not.toBeNull();
    expect(
      handle.shadow.querySelector('[data-fase="execucao"]')?.getAttribute('aria-pressed'),
    ).toBe('true');

    handle.selecionarWorkspace('robo');
    expect(handle.shadow.querySelector('[data-robo-log="rotina_lazy"]')?.textContent).toBe(
      'Status salvo antes de abrir',
    );

    handle.destruir();
  });

  it('hidrata .panel ao digitar no campo de busca rápida (Ctrl+K)', () => {
    const handle = montarModalShell({
      registry: new ModuleRegistry(),
      gruposAcoes: criarCatalogoBasicoInstalacao(''),
      obterContexto: () => ({ idProcesso: 123, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });
    expect(handle.shadow.querySelector('.panel')).toBeNull();

    const search = handle.shadow.querySelector<HTMLInputElement>('[data-role="busca-rapida"]')!;
    search.value = 'pauta';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    const panel = handle.shadow.querySelector<HTMLElement>('.panel');
    expect(panel).not.toBeNull();
    expect(panel?.hidden).toBe(false);
    handle.destruir();
  });
});
