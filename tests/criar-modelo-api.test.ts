import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import {
  criarModeloDocumentoApi,
  gerarTemplatePadraoModelo,
  listarArvoreModelosEditaveis,
  obterHtmlBrutoModelo,
} from '@/pje-api/modelos-crud';
import { abrirModalCriarModeloPje } from '@/ui/criar-modelo-modal';
import { montarFormularioAcao } from '@/ui/editor-acao-form';

function criarClientCrudMock() {
  const chamadas: Array<{ method: string; path: string; body?: unknown }> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const parsed = new URL(url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body =
      typeof init?.body === 'string' && init.body.trim().startsWith('{')
        ? JSON.parse(init.body)
        : init?.body;
    chamadas.push({ method, path: parsed.pathname, body });

    if (method === 'GET' && parsed.pathname === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
      return new Response(
        JSON.stringify([
          {
            id: 10,
            titulo: 'Meus Modelos',
            nodoPasta: true,
            localizacao: { id: 3, descricao: '3ª VT de Zona Sul de São Paulo' },
            permissao: { podeEditar: true, podeCompartilhar: true },
            nodosFilhos: [
              {
                id: 20,
                idNodoPai: 10,
                titulo: '00Despachos',
                nodoPasta: true,
                localizacao: { id: 3, descricao: '3ª VT de Zona Sul de São Paulo' },
                permissao: { podeEditar: true, podeCompartilhar: true },
                nodosFilhos: [
                  { id: 101, idNodoPai: 20, titulo: 'Despacho Base', nodoPasta: false },
                ],
              },
              {
                id: 30,
                idNodoPai: 10,
                titulo: 'Somente Leitura',
                nodoPasta: true,
                permissao: { podeEditar: false },
                nodosFilhos: [
                  { id: 102, idNodoPai: 30, titulo: 'Modelo Compartilhado', nodoPasta: false },
                ],
              },
            ],
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && parsed.pathname === '/pje-comum-api/api/modelosdocumentos/modelos/101/corpo') {
      return new Response(
        JSON.stringify({ conteudo: '<p>Base [maisPje:exequente] #{dataAtual}</p>' }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && parsed.pathname === '/pje-comum-api/api/modelosdocumentos/modelos') {
      const payload = body as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          id: 9999,
          idNodoPai: payload.idNodoPai,
          localizacao: payload.localizacao,
          permissao: payload.permissao,
          titulo: payload.titulo,
          nodoPasta: false,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'PATCH' && parsed.pathname === '/pje-comum-api/api/modelosdocumentos/modelos/9999') {
      return new Response(JSON.stringify({ id: 9999, ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && parsed.pathname === '/pje-comum-api/api/modelosdocumentos/modelos/9999/corpo') {
      return new Response(JSON.stringify({ conteudo: '<p>Novo salvo</p>' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ erro: '404' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  });

  const client = new PjeApiClient({
    baseUrl: 'https://pje.trt2.jus.br',
    fetchFn: fetchMock as unknown as typeof fetch,
    getCookieString: () => 'Xsrf-Token=tok',
  });
  return { client, chamadas };
}

describe('Camada API de criação de modelos no PJe (modelos-crud)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('gera templates padrão adequados por categoria e tipo de ação', () => {
    const desp = gerarTemplatePadraoModelo({
      categoria: 'despacho',
      tipoAto: 'Despacho',
      orgaoJulgador: '3ª VT de Zona Sul de São Paulo',
    });
    expect(desp).toContain('CONCLUSÃO');
    expect(desp).toContain('#{dataAtual}');
    expect(desp).toContain('#{usuarioLogado.nome}');
    expect(desp).toContain('Servidor Responsável');
    expect(desp).toContain('<strong>DESPACHO</strong>');
    expect(desp).toContain('Vistos, etc.');

    const dec = gerarTemplatePadraoModelo({ categoria: 'despacho', tipoAto: 'Homologação de C' });
    expect(dec).toContain('<strong>DECISÃO</strong>');

    const direto = gerarTemplatePadraoModelo({ categoria: 'despacho', diretoNoEditor: true });
    expect(direto).not.toContain('CONCLUSÃO');

    const cert = gerarTemplatePadraoModelo({ categoria: 'anexar', tipoAto: 'Certidão' });
    expect(cert).toContain('<strong>CERTIDÃO</strong>');
    expect(cert).toContain('#{usuarioLogado.nome}');

    const pec = gerarTemplatePadraoModelo({ categoria: 'comunicacao', tipoAto: 'Intimação' });
    expect(pec).toContain('<strong>INTIMAÇÃO</strong>');
  });

  it('lista apenas pastas editáveis e inclui todos os modelos como base', async () => {
    const { client } = criarClientCrudMock();
    const { pastas, modelos } = await listarArvoreModelosEditaveis(client);
    expect(pastas.map((p) => p.caminho)).toEqual(['Meus Modelos', 'Meus Modelos / 00Despachos']);
    expect(modelos.map((m) => m.titulo)).toEqual(['Despacho Base', 'Modelo Compartilhado']);
  });

  it('cria modelo executando POST /modelos, PATCH /modelos/{id} e POST /modelos/{id}/corpo', async () => {
    const { client, chamadas } = criarClientCrudMock();
    const htmlBase = await obterHtmlBrutoModelo(101, client);
    expect(htmlBase).toBe('<p>Base [maisPje:exequente] #{dataAtual}</p>');

    const res = await criarModeloDocumentoApi(
      {
        pasta: {
          id: 20,
          localizacao: { id: 3 },
          permissao: { podeEditar: true, podeCompartilhar: true },
        },
        titulo: 'xnovo Teste',
        corpoHtml: '<p>Corpo editado</p>',
      },
      client,
    );

    expect(res.id).toBe(9999);
    expect(res.titulo).toBe('xnovo Teste');
    expect(res.idNodoPai).toBe(20);
    expect(chamadas.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /pje-comum-api/api/modelosdocumentos/modelos/101/corpo',
      'POST /pje-comum-api/api/modelosdocumentos/modelos',
      'PATCH /pje-comum-api/api/modelosdocumentos/modelos/9999',
      'POST /pje-comum-api/api/modelosdocumentos/modelos/9999/corpo',
    ]);
    const postCreate = chamadas[1]?.body as Record<string, unknown>;
    expect(postCreate.id).toBe(-20);
    expect(postCreate.idNodoPai).toBe(20);
    const patchBody = chamadas[2]?.body as Record<string, unknown>;
    expect(patchBody.corpo).toEqual({ conteudo: '<p>Corpo editado</p>' });
  });
});

describe('UI Modal Criar Novo Modelo e integração no formulário de ações', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
  });

  it('abre modal, exibe preview ao escolher modelo base sem sobrescrever editor, aplica com cache e salva via API', async () => {
    const { client, chamadas } = criarClientCrudMock();
    const onCriado = vi.fn();

    const handle = abrirModalCriarModeloPje({
      categoria: 'despacho',
      tipoAto: 'Despacho',
      tituloSugerido: 'xdesp Novo',
      client,
      onCriado,
    });

    // Aguarda carga assíncrona das pastas
    await vi.waitFor(() => {
      const btnSalvar = handle.shadow.querySelector<HTMLButtonElement>('.rpm-foot .rpm-btn.ok');
      expect(btnSalvar?.disabled).toBe(false);
    });

    const previewBox = handle.shadow.querySelector<HTMLElement>('.rpm-base-preview')!;
    const previewBody = handle.shadow.querySelector<HTMLElement>('.rpm-base-preview-body')!;
    const editor = handle.shadow.querySelector<HTMLElement>('.rpm-editor-visual')!;
    expect(previewBox.hidden).toBe(true);

    // Seleciona o modelo base #101 -> deve abrir o preview sem sobrescrever o editor ainda
    const selBase = handle.shadow.querySelector<HTMLSelectElement>('.rpm-base-box .rpm-select')!;
    selBase.value = '101';
    selBase.dispatchEvent(new Event('change', { bubbles: true }));

    await vi.waitFor(() => {
      expect(previewBox.hidden).toBe(false);
      expect(previewBody.innerHTML).toContain('Base [maisPje:exequente] #{dataAtual}');
    });
    expect(editor.innerHTML).toContain('CONCLUSÃO');
    expect(editor.innerHTML).not.toContain('Base [maisPje:exequente]');

    const chamadasCorpoAntes = chamadas.filter((c) => c.path.endsWith('/modelos/101/corpo')).length;
    expect(chamadasCorpoAntes).toBe(1);

    // Clica em "Usar no Editor" -> aplica do cache (sem nova requisição) e fecha preview
    const btnUsar = handle.shadow.querySelector<HTMLButtonElement>('.rpm-base-preview .rpm-btn.ok')!;
    btnUsar.click();

    await vi.waitFor(() => {
      expect(editor.innerHTML).toContain('Base [maisPje:exequente]');
      expect(previewBox.hidden).toBe(true);
    });
    const chamadasCorpoDepois = chamadas.filter((c) => c.path.endsWith('/modelos/101/corpo')).length;
    expect(chamadasCorpoDepois).toBe(1);

    // Insere variável via RoboPJE no editor
    const selVar = handle.shadow.querySelector<HTMLSelectElement>(
      'select[aria-label="Inserir variável via RoboPJE"]',
    )!;
    selVar.value = '[maisPje:valorDivida]';
    selVar.dispatchEvent(new Event('change', { bubbles: true }));

    expect(editor.innerHTML).toContain('[maisPje:valorDivida]');

    // Salva modelo via API
    const btnSalvar = handle.shadow.querySelector<HTMLButtonElement>('.rpm-foot .rpm-btn.ok')!;
    btnSalvar.click();

    await vi.waitFor(() => {
      expect(onCriado).toHaveBeenCalledWith({ id: 9999, titulo: 'xdesp Novo' });
    });
  });

  it('exibe botão Criar Novo Modelo em despacho e desabilita em anexar no modo PDF', () => {
    const contDesp = document.createElement('div');
    document.body.appendChild(contDesp);
    montarFormularioAcao({ container: contDesp, tipoInicial: 'despacho', grupos: [] });
    const btnDesp = contDesp.querySelector<HTMLButtonElement>('button[data-acao="criar-novo-modelo"]');
    expect(btnDesp).not.toBeNull();
    expect(btnDesp?.disabled).toBe(false);

    const contAnexar = document.createElement('div');
    document.body.appendChild(contAnexar);
    montarFormularioAcao({
      container: contAnexar,
      tipoInicial: 'anexar',
      grupos: [],
      item: {
        id: 'a1',
        tipo: 'acao',
        nome: 'Juntar PDF',
        cor: '#0284c7',
        categoria: 'anexar',
        payload: { modo: 'pdf', modelo: 'PDF' },
      },
    });
    const btnAnexar = contAnexar.querySelector<HTMLButtonElement>('button[data-acao="criar-novo-modelo"]');
    expect(btnAnexar).not.toBeNull();
    expect(btnAnexar?.disabled).toBe(true);
  });
});
