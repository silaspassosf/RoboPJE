import { describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import { localizarBotaoAssinarAnexar } from '@/pje-api/anexar';
import { resolverAberturaConferencia } from '@/pje-api/despacho';
import { localizarBotaoAssinarMinutasPec } from '@/pje-api/pec';
import { criarPostit } from '@/pje-api/gigs';
import { definirPrazoSobrestamento, transitarParaDestino } from '@/pje-api/movimentos';
import {
  aplicarColarNoMarcador,
  limparRascunhosTimeline,
  substituirMarcadorPorTexto,
} from '@/pje-api/processo';
import {
  acharAcaoNoCatalogo,
  executarPipelineOndas,
  montarCatalogoPipeline,
  recursoDePasso,
} from '@/pje-api/pipeline';
import { criarCatalogoReferencia } from './fixtures/catalogo-referencia';

describe('Abertura de aba pós-salvo (padrão ativo para Despacho, PEC e Anexar)', () => {
  it('abre aba de conferência por padrão mesmo quando enviado para assinatura, salvo abrirConferencia=nao', () => {
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: true })).toBe(true);
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: true, abrirConferencia: '' })).toBe(true);
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: true, abrirConferencia: 'sim' })).toBe(true);
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: true, abrirConferencia: 'nao' })).toBe(false);
  });

  it('abre conferência por padrão quando apenas minutado, salvo abrirConferencia=nao', () => {
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: false })).toBe(true);
    expect(resolverAberturaConferencia({ enviadoParaAssinatura: false, abrirConferencia: 'nao' })).toBe(false);
  });
});

describe('GIGS Post-it 100% API', () => {
  it('envia POST /postits/ com titulo e texto truncados ao limite do PJe', async () => {
    const chamadas: Array<{ url: string; method?: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith('/processos/id/123456')) {
        return new Response(JSON.stringify({ orgaoJulgador: { id: 77 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ id: 5001, titulo: 'Urgente' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res = await criarPostit(
      { idProcesso: 123456, titulo: 'Urgente', texto: 'Conferir guia de depósito' },
      client,
    );

    expect(res.id).toBe(5001);
    const post = chamadas.find((c) => c.method === 'POST');
    expect(post?.url).toContain('/processos/id/123456/postits/');
    expect(post?.body).toEqual({
      processo: { id: 123456 },
      instancia: 1,
      titulo: 'Urgente',
      textoPostit: 'Conferir guia de depósito',
      idOrgaoJulgador: 77,
    });
  });
});

describe('Sobrestamento 333 via API', () => {
  it('busca sobrestamento ativo, faz lock PUT /tarefas/333/ e grava prazo via POST', async () => {
    const ordem: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const m = init?.method ?? 'GET';
      ordem.push(`${m} ${new URL(url).pathname}`);
      if (m === 'GET') {
        return new Response(
          JSON.stringify([
            { id: 10, dataFim: '2024-01-01' },
            { id: 25, dataFim: null },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const out = await definirPrazoSobrestamento(123456, '2026-12-31', client);
    expect(out).toEqual({ idSobrestamento: 25, dataLimite: '2026-12-31' });
    expect(ordem).toEqual([
      'GET /pje-comum-api/api/processos/id/123456/sobrestamentos',
      'PUT /pje-comum-api/api/processos/id/123456/tarefas/333/',
      'POST /pje-comum-api/api/processos/id/123456/sobrestamentos/prazo',
    ]);
  });
});

describe('Pipeline — categoria peticao (29 modelos xp*)', () => {
  it('resolve ações da categoria peticao, classifica como jbpm e agenda refresh de timeline + tarefa', async () => {
    const catalogo = montarCatalogoPipeline(criarCatalogoReferencia(''));
    const passo = acharAcaoNoCatalogo(catalogo, 'Petição', 'Já decidido (836)');
    expect(passo).not.toBeNull();
    expect(passo?.categoria).toBe('peticao');
    expect(passo?.cfg.modelo).toBe('xp836');
    expect(recursoDePasso(passo!)).toBe('jbpm');

    const executor = vi.fn(async () => ({ ok: true }));
    const res = await executarPipelineOndas({
      idProcesso: 999,
      categoria: 'peticao',
      cfg: passo!.cfg,
      catalogo,
      executor,
    });
    expect(executor).toHaveBeenCalledTimes(1);
    expect(res.escoposRefresh).toEqual(['timeline', 'tarefa']);
  });
});

describe('Substituição automática do marcador -- pelo clipboard (colarMarcador)', () => {
  it('substitui parágrafo marcador preservando estilo e convertendo múltiplas linhas com escape HTML', () => {
    const modelo = '<p class="corpo" style="text-align:justify;">Vistos.</p><p class="corpo" style="text-align:justify;">--</p>';
    const res = substituirMarcadorPorTexto(modelo, 'Linha 1 <teste>\nLinha 2 & fim');
    expect(res.substituido).toBe(true);
    expect(res.html).toBe(
      '<p class="corpo" style="text-align:justify;">Vistos.</p>' +
        '<p class="corpo" style="text-align:justify;">Linha 1 &lt;teste&gt;</p>' +
        '<p class="corpo" style="text-align:justify;">Linha 2 &amp; fim</p>',
    );
  });

  it('substitui -- inline sem corromper comentários HTML nem atributos CSS', () => {
    const modelo = '<!-- comentario -- nao mexer --><p style="--cor:red">Intime-se sobre -- no prazo.</p>';
    const res = substituirMarcadorPorTexto(modelo, 'ID 998877');
    expect(res.substituido).toBe(true);
    expect(res.html).toBe(
      '<!-- comentario -- nao mexer --><p style="--cor:red">Intime-se sobre ID 998877 no prazo.</p>',
    );
  });

  it('aplicarColarNoMarcador só lê o clipboard quando ativo=sim e o modelo contém --', async () => {
    const leitor = vi.fn().mockResolvedValue('Dado Copiado');

    // Desligado: não chama clipboard
    const rOff = await aplicarColarNoMarcador('<p>--</p>', 'nao', { leitorClipboard: leitor });
    expect(rOff.substituido).toBe(false);
    expect(rOff.html).toBe('<p>--</p>');
    expect(leitor).not.toHaveBeenCalled();

    // Ligado sem marcador no modelo: não chama clipboard
    const rSem = await aplicarColarNoMarcador('<p>Texto fixo</p>', 'sim', { leitorClipboard: leitor });
    expect(rSem.substituido).toBe(false);
    expect(leitor).not.toHaveBeenCalled();

    // Ligado com marcador: substitui
    const rOn = await aplicarColarNoMarcador('<p>Ref: --</p>', 'sim', { leitorClipboard: leitor });
    expect(rOn.substituido).toBe(true);
    expect(rOn.html).toBe('<p>Ref: Dado Copiado</p>');
    expect(leitor).toHaveBeenCalledTimes(1);
  });
});

describe('Localizadores de botão Assinar (ignoram botão de tarefa do cabeçalho PJe)', () => {
  it('em /documento/anexar ignora "Abre a tarefa Assinar despacho" e seleciona "Assinar documento e juntar ao processo"', () => {
    const doc = document.implementation.createHTMLDocument('anexar');
    // Simula o carregamento inicial do processo 4846168: cabeçalho com botão de tarefa "Assinar despacho" renderizado primeiro
    doc.body.innerHTML = `
      <button mat-button accesskey="t" mattooltip="Abre a tarefa do processo"
              class="mat-focus-indicator botao-detalhe mat-button"
              aria-label="Abre a tarefa Assinar despacho do processo ">Assinar despacho</button>
    `;
    expect(localizarBotaoAssinarAnexar(doc)).toBeNull();
    expect(localizarBotaoAssinarMinutasPec(doc)).toBeNull();

    // Quando o botão real de assinatura da certidão/anexo renderiza no rodapé
    const btnReal = doc.createElement('button');
    btnReal.setAttribute('mat-fab', '');
    btnReal.setAttribute('aria-label', 'Assinar documento e juntar ao processo');
    btnReal.className = 'mat-focus-indicator mat-fab mat-button-base mat-accent';
    doc.body.appendChild(btnReal);

    expect(localizarBotaoAssinarAnexar(doc)).toBe(btnReal);
  });

  it('limparRascunhosTimeline preserva Despacho/Decisão/Sentença quando a tarefa atual é Assinar, mas apaga Certidão', async () => {
    const deletados: string[] = [];
    let certidaoRemovida = false;
    const mockClient = {
      request: vi.fn(async (url: string, init?: { method?: string }) => {
        if (init?.method === 'DELETE') {
          deletados.push(url);
          if (url.endsWith('/documentos/id/202')) certidaoRemovida = true;
          return { data: {} };
        }
        if (url.includes('/comunicacoesprocessuais/minutas/')) {
          return { data: [] };
        }
        if (url.includes('/timeline')) {
          return {
            data: [
              { id: 101, tipo: 'Despacho', titulo: 'Despacho aguardando juiz' },
              ...(certidaoRemovida ? [] : [{ id: 202, tipo: 'Certidão', titulo: 'Certidão rascunho' }]),
            ],
          };
        }
        if (url.includes('/tarefas')) {
          return {
            data: [{ idTarefa: 506, nomeTarefa: 'Assinar despacho', caminhoRecursoTarefa: 'assinar' }],
          };
        }
        return { data: {} };
      }),
    } as unknown as PjeApiClient;

    const res = await limparRascunhosTimeline(999111, mockClient);
    expect(res.ok).toBe(true);
    expect(res.removidos).toBe(1);
    expect(res.preservados).toHaveLength(1);
    expect(res.preservados?.[0]?.id).toBe(101);
    expect(deletados).toEqual(['/pje-comum-api/api/processos/id/999111/documentos/id/202']);
  });
});

describe('Arquivo 499 → Desarquivar sem reativação via API', () => {
  it('roteia Arquivo (499) → Desarquivar sem reativação → Análise (500) → Conclusão ao magistrado (502)', async () => {
    let tarefaAtual = { idTarefa: 499, nomeTarefa: 'Arquivo' };
    const posts: Array<{ path: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const m = init?.method ?? 'GET';
      const path = new URL(url).pathname;
      if (m === 'GET' && path.endsWith('/tarefas')) {
        return new Response(JSON.stringify([tarefaAtual]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (m === 'GET' && path.endsWith('/tarefas/499/transicoes')) {
        return new Response(
          JSON.stringify([
            { idTarefaOrigem: 499, nomeTransicaoDestino: 'Desarquivar com reativação', transicaoDisponivel: true },
            { idTarefaOrigem: 499, nomeTransicaoDestino: 'Desarquivar sem reativação', transicaoDisponivel: true },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (m === 'GET' && path.endsWith('/tarefas/500/transicoes')) {
        return new Response(
          JSON.stringify([
            { idTarefaOrigem: 500, nomeTransicaoDestino: 'Conclusão ao magistrado', transicaoDisponivel: true },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (m === 'POST' && path.endsWith('/tarefas/499/transicoes')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        posts.push({ path, body });
        tarefaAtual = { idTarefa: 500, nomeTarefa: 'Análise' };
        return new Response(JSON.stringify(tarefaAtual), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (m === 'POST' && path.endsWith('/tarefas/500/transicoes')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        posts.push({ path, body });
        tarefaAtual = { idTarefa: 502, nomeTarefa: 'Conclusão ao magistrado' };
        return new Response(JSON.stringify(tarefaAtual), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ idProcesso: 8907350, bloqueado: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res = await transitarParaDestino(8907350, 'Conclusão ao magistrado', client);
    expect(res.tarefaFinal?.idTarefa).toBe(502);
    expect(res.etapas).toEqual([
      { de: 'Arquivo', para: 'Desarquivar sem reativação' },
      { de: 'Análise', para: 'Conclusão ao magistrado' },
    ]);
    expect(posts).toEqual([
      {
        path: '/pje-comum-api/api/processos/id/8907350/tarefas/499/transicoes',
        body: { idProcesso: 8907350, idTarefaOrigem: 499, nomeTransicaoDestino: 'Desarquivar sem reativação' },
      },
      {
        path: '/pje-comum-api/api/processos/id/8907350/tarefas/500/transicoes',
        body: { idProcesso: 8907350, idTarefaOrigem: 500, nomeTransicaoDestino: 'Conclusão ao magistrado' },
      },
    ]);
  });

  it('encerra com sucesso ao pedir destino Análise a partir de Arquivo (499)', async () => {
    let tarefaAtual = { idTarefa: 499, nomeTarefa: 'Arquivo' };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const m = init?.method ?? 'GET';
      const path = new URL(url).pathname;
      if (m === 'GET' && path.endsWith('/tarefas')) {
        return new Response(JSON.stringify([tarefaAtual]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (m === 'GET' && path.endsWith('/tarefas/499/transicoes')) {
        return new Response(
          JSON.stringify([
            { idTarefaOrigem: 499, nomeTransicaoDestino: 'Desarquivar sem reativação', transicaoDisponivel: true },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (m === 'GET' && path.endsWith('/tarefas/500/transicoes')) {
        return new Response(
          JSON.stringify([
            { idTarefaOrigem: 500, nomeTransicaoDestino: 'Conclusão ao magistrado', transicaoDisponivel: true },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (m === 'POST' && path.endsWith('/tarefas/499/transicoes')) {
        tarefaAtual = { idTarefa: 500, nomeTarefa: 'Análise' };
        return new Response(JSON.stringify(tarefaAtual), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ idProcesso: 8907350, bloqueado: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res = await transitarParaDestino(8907350, 'Análise', client);
    expect(res.tarefaFinal?.idTarefa).toBe(500);
    expect(res.para).toBe('Desarquivar sem reativação');
  });
});
