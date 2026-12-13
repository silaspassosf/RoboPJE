import { describe, expect, it, vi } from 'vitest';
import { GrupoAcoes } from '@/core/config/acoes-schema';
import { salvarCatalogoUsuario, resetarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { PjeApiClient } from '@/core/http/pje-client';
import type { StorageAdapter } from '@/core/storage/store';
import {
  GerenciadorSequenciaGravacao,
  GerenciadorSequenciaJulgamento,
  calcularHoraEncerramento,
  calcularSegundaSextaSeguinte,
  criarConfigAudPadrao,
  derivarOriginPje,
  executarGravacaoAtaViaApi,
  expandirEncerramento,
  extrairNumeroProcessoDoTexto,
  filtrarItensAud,
  importarPerfisAudJson,
  montarObservacaoGigsAta,
  prepararHtmlParaInsercao,
} from '@/modules/aud/tempo-real-motor';
import {
  EditorElementLike,
  buscarEnderecoPorCep,
  formatarEnderecoCep,
  montarHtmlHonorarios,
  montarLinhaEnderecoAud,
  montarLinhasInfojudAud,
  montarPainelAudTempoReal,
  sanitizarHtmlAud,
} from '@/modules/aud/tempo-real-ui';
import { AUD_DADOS_ORIGINAIS } from '@/modules/aud/aud-dados-padrao';
import {
  calcularResumoPrazosEcarta,
  consultarEcartaProcesso,
  gerarHtmlCartaParaJuntada,
  somarDiasUteisEcarta,
  type EcartaHttpTransport,
} from '@/modules/aud/ecarta-api';
import { gerarRelatorioEcarta } from '@/modules/carta';

function criarStoreMemoria(): StorageAdapter {
  const map = new Map<string, unknown>();
  return {
    get<T>(k: string, fb: T): T {
      return map.has(k) ? (map.get(k) as T) : fb;
    },
    set<T>(k: string, v: T): void {
      map.set(k, v);
    },
    remove(k: string): void {
      map.delete(k);
    },
  };
}

function criarEditorCkMock(comRange = true) {
  const inseridos: Array<{ html: string; range: unknown }> = [];
  const el = document.createElement('div') as EditorElementLike;
  el.setAttribute('contenteditable', 'true');
  el.className = 'ck-editor__editable';
  const focusSpy = vi.fn();
  el.focus = focusSpy;

  el.ckeditorInstance = {
    data: {
      processor: { toView: (html: string) => ({ viewHtml: html }) },
      toModel: (v: unknown) => v,
    },
    model: {
      document: {
        selection: { getRanges: () => (comRange ? [{ start: 0 }] : []) },
        getRoot: () => ({ isRoot: true }),
      },
      change: (cb) => cb({}),
      insertContent: (content, range) => {
        inseridos.push({ html: (content as { viewHtml: string }).viewHtml, range });
      },
      createPositionAt: (_root, offset) => ({ fallbackOffset: offset }),
    },
  };

  return { el, inseridos, focusSpy };
}

describe('AUD Tempo Real — Motor Puro', () => {
  it('calcula hora de encerramento (+12 min) e expande %HEC%', () => {
    const base = new Date(2026, 4, 11, 14, 50, 0).getTime(); // 14:50 -> 15:02
    expect(calcularHoraEncerramento(base, 12)).toBe('15:02');
    expect(expandirEncerramento('<p>Audiência encerrada às %HEC%.</p>', base, 12)).toBe(
      '<p>Audiência encerrada às 15:02.</p>',
    );
  });

  it('calcula segunda sexta-feira seguinte corretamente', () => {
    // 2026-05-11 é segunda-feira -> 1ª sexta = 15/05/2026 -> 2ª sexta = 22/05/2026
    expect(calcularSegundaSextaSeguinte(new Date(2026, 4, 11))).toBe('22/05/2026');
    // 2026-05-15 é sexta-feira -> nunca hoje -> 1ª = 22/05 -> 2ª = 29/05/2026
    expect(calcularSegundaSextaSeguinte(new Date(2026, 4, 15))).toBe('29/05/2026');
  });

  it('NÃO consome %JHORA% ao prever; só avança +5 min após confirmarConsumo()', () => {
    const seq = new GerenciadorSequenciaJulgamento(criarStoreMemoria());
    const data = '22/05/2026';

    const p1 = prepararHtmlParaInsercao('<p>Julgamento %JDATA% às %JHORA%</p>', {
      agoraMs: new Date(2026, 4, 11, 10, 0).getTime(),
      sequencia: seq,
    });
    expect(p1.horaJulgamentoPrevista).toBe('13h00');
    // Sem chamar confirmarConsumo (ex.: editor falhou), continua 13h00!
    expect(seq.preverProximoHorario(data)).toBe('13h00');

    seq.confirmarConsumo(data);
    expect(seq.preverProximoHorario(data)).toBe('13h05');

    seq.resetar(data);
    expect(seq.preverProximoHorario(data)).toBe('13h00');
  });

  it('importa formato legado AUD_DATA (perfis + S2) e filtra itens sem acentos', () => {
    const legado = {
      perfis: {
        sala1: { title: 'Sala 1', S1: [{ t: 'Instrução', h: '<p>Base</p>' }] },
      },
      S2: [{ t: 'Testemunha', h: '<p>Testem</p>' }],
    };
    const cfg = importarPerfisAudJson(legado);
    expect(cfg.perfis).toHaveLength(1);
    expect(cfg.perfis[0]?.itens).toHaveLength(2);
    expect(filtrarItensAud(cfg.perfis[0]!, 'instrucao')).toHaveLength(1);
  });
});

describe('AUD Tempo Real — UI Shadow DOM (Audiência ao Vivo)', () => {
  it('renderiza em Shadow DOM closed, NÃO consome %JHORA% se editor ausente, e insere via Enter na busca sem alert()', () => {
    const seq = new GerenciadorSequenciaJulgamento(criarStoreMemoria());
    let editorAtual: EditorElementLike | null = null;

    const handle = montarPainelAudTempoReal({
      config: criarConfigAudPadrao(),
      sequencia: seq,
      localizarEditorFn: () => editorAtual,
    });

    // Shadow DOM fechado contra scripts da página
    expect(handle.host.shadowRoot).toBeNull();
    const badge = handle.shadow.querySelector<HTMLElement>('[data-role="aud-julg-badge"]')!;
    expect(badge.textContent).toBe('Julg: 13h00');

    // Tentativa sem editor aberto: falha graciosamente (sem alert) e NÃO avança 13h00!
    const btnInstr = [...handle.shadow.querySelectorAll<HTMLButtonElement>('button.aud-btn')].find((b) => b.textContent === 'Instrução')!;
    btnInstr.click();
    expect(badge.textContent).toBe('Julg: 13h00');

    // Agora com CKEditor 5 aberto: busca rápida + Enter insere e avança para 13h05
    const mock = criarEditorCkMock(true);
    editorAtual = mock.el;

    const busca = handle.shadow.querySelector<HTMLInputElement>('[data-role="aud-busca"]')!;
    busca.value = 'oitiva';
    busca.dispatchEvent(new Event('input'));
    busca.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));

    expect(mock.inseridos).toHaveLength(1);
    expect(mock.inseridos[0]?.html).toContain('13h00');
    expect(mock.focusSpy).toHaveBeenCalled();
    expect(badge.textContent).toBe('Julg: 13h05');

    // Botão reset volta para 13h00 em 1 clique
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-julg-reset"]')!.click();
    expect(badge.textContent).toBe('Julg: 13h00');

    handle.destruir();
  });

  it('redefine data de julgamento por Juiz na sessão, abre processo no PJe /detalhe e cria GIGS ATA sem prazo', async () => {
    const seq = new GerenciadorSequenciaJulgamento(criarStoreMemoria());
    const mockEditor = criarEditorCkMock(true);
    const abasAbertas: string[] = [];
    const gigsEnviados: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/processos') && u.searchParams.get('numero')) {
        return new Response(JSON.stringify([{ id: 777123, numero: '0000001-00.2025.5.02.0001' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/api/processos/id/777123')) {
        return new Response(JSON.stringify({ orgaoJulgador: { id: 23 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/api/tiposatividades')) {
        return new Response(JSON.stringify([{ id: 9, descricao: 'Prazo' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/api/atividade') && init?.method === 'POST') {
        gigsEnviados.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ id: 9001 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const cfgData = criarConfigAudPadrao();
    for (const p of cfgData.perfis) {
      p.itens.push({
        id: 'teste_jdata',
        titulo: 'Designação teste',
        grupo: 'base',
        html: '<p>Designo julgamento para o dia %JDATA% às %JHORA% horas.</p>',
      });
    }

    const handle = montarPainelAudTempoReal({
      config: cfgData,
      sequencia: seq,
      client,
      originPje: 'https://pje.trt2.jus.br',
      localizarEditorFn: () => mockEditor.el,
      extrairCnjFn: () => '0000001-00.2025.5.02.0001',
      abrirNovaAbaFn: (url) => abasAbertas.push(url),
    });

    // 1) Redefinir data do Juiz/Perfil atual nesta sessão
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-julg-data-btn"]')!.click();
    const inpData = handle.shadow.querySelector<HTMLInputElement>('[data-role="aud-data-input"]')!;
    inpData.value = '2026-07-10';
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-data-aplicar"]')!.click();

    const badge = handle.shadow.querySelector<HTMLElement>('[data-role="aud-julg-badge"]')!;
    expect(badge.textContent).toContain('10/07');

    // Inserir template usa a data customizada da sessão
    handle.shadow.querySelector<HTMLButtonElement>('[data-aud-item-id="teste_jdata"]')!.click();
    expect(mockEditor.inseridos[0]?.html).toContain('10/07/2026');

    // 2) Abrir processo no PJe /detalhe em nova aba
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-abrir-pje"]')!.click();
    await vi.waitFor(() => expect(abasAbertas).toHaveLength(1));
    expect(abasAbertas[0]).toBe('https://pje.trt2.jus.br/pjekz/processo/777123/detalhe');

    // 3) Criar GIGS ATA sem prazo (xs cumprimento ATA - <complemento>)
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-gigs-toggle"]')!.click();
    const inpGigs = handle.shadow.querySelector<HTMLInputElement>('[data-role="aud-gigs-input"]')!;
    inpGigs.value = 'intimar perito médico';
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-gigs-enviar"]')!.click();

    await vi.waitFor(() => expect(gigsEnviados).toHaveLength(1));
    expect(gigsEnviados[0]).toEqual({
      idProcesso: 777123,
      tipoAtividade: { id: 9 },
      tipoDiaPrazo: 'U',
      observacao: 'xs cumprimento ATA - intimar perito médico',
      destaque: false,
      reabrir: false,
      idOrgaoJulgador: 23,
    });
    expect(gigsEnviados[0]?.dataPrazo).toBeUndefined();

    expect(derivarOriginPje('https://aud.trt2.jus.br')).toBe('https://pje.trt2.jus.br');
    expect(extrairNumeroProcessoDoTexto('Ata 0000001-00.2025.5.02.0001 - 3ª VT')).toBe('0000001-00.2025.5.02.0001');
    expect(montarObservacaoGigsAta('expedir alvará')).toBe('xs cumprimento ATA - expedir alvará');

    handle.destruir();
  });

  it('botão 🎥 Gravação (n) sobe sequência diária, cria GIGS automático e executa juntada "Gravação" via API', async () => {
    const seqGrav = new GerenciadorSequenciaGravacao(criarStoreMemoria());
    const gigsObs: string[] = [];
    const anexarPuts: string[] = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/processos') && u.searchParams.get('numero')) {
        return new Response(JSON.stringify([{ id: 888123 }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/processos/id/888123')) {
        return new Response(JSON.stringify({ orgaoJulgador: { id: 23 } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/tiposatividades')) {
        return new Response(JSON.stringify([{ id: 1, descricao: 'Prazo' }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/atividade') && init?.method === 'POST') {
        const b = JSON.parse(String(init.body)) as { observacao: string };
        gigsObs.push(b.observacao);
        return new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/parametros')) {
        return new Response(
          JSON.stringify({
            estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }],
            tiposDocumentoProcessoRecurso: [{ tipo: { id: 12, nomeTipoProcessoDocumento: 'Certidão' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 444, version: 1, md5: 'm1', estruturaDocumento: { id: 70 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados')) {
        return new Response(null, { status: 204 });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/template')) {
        return new Response(
          JSON.stringify({ topicos: [{ idEstruturaDocumentoTopico: 1, somenteLeitura: false, conteudo: '' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/documentos/minuta/444') && init?.method === 'PUT') {
        anexarPuts.push(String(init.body));
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/documentos/minuta/444')) {
        return new Response(JSON.stringify({ version: 1, md5: 'm1', topicos: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const handle = montarPainelAudTempoReal({
      config: criarConfigAudPadrao(),
      sequencia: new GerenciadorSequenciaJulgamento(criarStoreMemoria()),
      sequenciaGravacao: seqGrav,
      catalogo: [
        {
          id: 'anexar',
          nome: 'Anexar',
          icone: '📎',
          itens: [
            {
              tipo: 'acao',
              id: 'anex_gravacao',
              categoria: 'anexar',
              nome: 'Gravação',
              cor: '#7c3aed',
              payload: { tipo: 'Certidão', descricao: 'Link de Gravação', htmlConteudo: '<p>Gravação anexada</p>' },
            },
          ],
        },
      ],
      client,
      originPje: 'https://pje.trt2.jus.br',
      localizarEditorFn: () => criarEditorCkMock(true).el,
      extrairCnjFn: () => '0000001-00.2025.5.02.0001',
    });

    const btnGrav = handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-gravacao"]')!;
    expect(btnGrav.textContent).toBe('🎥 Gravação (1)');

    btnGrav.click();
    await vi.waitFor(() => expect(gigsObs).toHaveLength(1));
    expect(gigsObs[0]).toBe('xs cumprimento ata - Gravação (1)');
    expect(anexarPuts).toHaveLength(1);
    expect(btnGrav.textContent).toBe('🎥 Gravação (2)');

    btnGrav.click();
    await vi.waitFor(() => expect(gigsObs).toHaveLength(2));
    expect(gigsObs[1]).toBe('xs cumprimento ata - Gravação (2)');
    expect(btnGrav.textContent).toBe('🎥 Gravação (3)');

    // Novo dia reseta para 1 automaticamente
    expect(seqGrav.preverProximoNumero('2099-01-02')).toBe(1);

    handle.destruir();
  });

  it('juntada do botão "Gravação" roda os vínculos encadeados e aceita nome "Gravação (n)"', async () => {
    const gigsObs: string[] = [];
    const anexarPuts: string[] = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/processos') && u.searchParams.get('numero')) {
        return new Response(JSON.stringify([{ id: 888123 }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/processos/id/888123')) {
        return new Response(JSON.stringify({ orgaoJulgador: { id: 23 } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/tiposatividades')) {
        return new Response(JSON.stringify([{ id: 1, descricao: 'Prazo' }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/api/atividade') && init?.method === 'POST') {
        gigsObs.push((JSON.parse(String(init.body)) as { observacao: string }).observacao);
        return new Response(JSON.stringify({ id: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/parametros')) {
        return new Response(
          JSON.stringify({
            estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }],
            tiposDocumentoProcessoRecurso: [{ tipo: { id: 12, nomeTipoProcessoDocumento: 'Certidão' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 444, version: 1, md5: 'm1', estruturaDocumento: { id: 70 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados')) {
        return new Response(null, { status: 204 });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/template')) {
        return new Response(
          JSON.stringify({ topicos: [{ idEstruturaDocumentoTopico: 1, somenteLeitura: false, conteudo: '' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/documentos/minuta/444') && init?.method === 'PUT') {
        anexarPuts.push(String(init.body));
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/documentos/minuta/444')) {
        return new Response(JSON.stringify({ version: 1, md5: 'm1', topicos: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const catalogo: GrupoAcoes[] = [
      {
        id: 'anexar',
        nome: 'Anexar',
        icone: '📎',
        itens: [
          {
            tipo: 'acao',
            id: 'anex_grav',
            categoria: 'anexar',
            nome: 'Gravação (1)',
            cor: '#7c3aed',
            vinculo: 'Anexar|Gravação Complemento,Nenhum',
            payload: { tipo: 'Certidão', descricao: 'Link de Gravação', htmlConteudo: '<p>Gravação</p>' },
          },
          {
            tipo: 'acao',
            id: 'anex_grav_compl',
            categoria: 'anexar',
            nome: 'Gravação Complemento',
            cor: '#7c3aed',
            payload: { tipo: 'Certidão', descricao: 'Complemento', htmlConteudo: '<p>Complemento</p>' },
          },
        ],
      },
    ];

    const res = await executarGravacaoAtaViaApi({
      numeroCnj: '0000001-00.2025.5.02.0001',
      catalogo,
      client,
      sequenciaGravacao: new GerenciadorSequenciaGravacao(criarStoreMemoria()),
      diaIso: '2026-12-06',
    });

    expect(gigsObs[0]).toBe('xs cumprimento ata - Gravação (1)');
    expect(res.juntadaExecutada).toBe(true);
    expect(res.vinculosExecutados).toEqual(['Gravação Complemento']);
    expect(anexarPuts).toHaveLength(2);
  });
});

describe('AUD Tempo Real — painel completo do PJeTools', () => {
  it('traz todos os textos do painel original e deixa as Ações na última seção', () => {
    const cfg = criarConfigAudPadrao();
    const total = cfg.perfis.reduce((acc, p) => acc + p.itens.length, 0);
    expect(total).toBeGreaterThanOrEqual(30);
    expect(cfg.perfis.map((p) => p.id)).toEqual(['otavio', 'victor']);

    const handle = montarPainelAudTempoReal({
      config: cfg,
      localizarEditorFn: () => null,
    });

    const secoes = [...handle.shadow.querySelectorAll('section')];
    const secAcoes = handle.shadow.querySelector<HTMLElement>('[data-role="aud-acoes"]')!;
    expect(secAcoes).toBeTruthy();
    expect(secoes[secoes.length - 1]).toBe(secAcoes);

    const botoesAcao = [...secAcoes.querySelectorAll('button')].map((b) => b.textContent ?? '');
    expect(botoesAcao.some((t) => t.includes('Abrir no PJe'))).toBe(true);
    expect(botoesAcao.some((t) => t.includes('GIGS ATA'))).toBe(true);
    expect(botoesAcao.some((t) => t.includes('Gravação'))).toBe(true);
    expect(handle.shadow.querySelector('[data-role="aud-cep-input"]')).toBeTruthy();
    expect(handle.shadow.querySelector('[data-role="aud-infojud-input"]')).toBeTruthy();
    expect(handle.shadow.querySelector('[data-role="aud-siscon-input"]')).toBeTruthy();
    expect(handle.shadow.querySelector('.aud-subbar [data-role="aud-data-box"]')).toBeTruthy();

    const titulos = [...handle.shadow.querySelectorAll<HTMLButtonElement>('button.aud-btn')].map(
      (b) => b.textContent,
    );
    expect(titulos).toContain('Instrução');
    expect(handle.shadow.querySelector('[data-role="aud-honorarios"]')).toBeTruthy();

    handle.destruir();
  });

  it('botão direito abre editor HTML compatível e salva o texto no catálogo', () => {
    const cfg = criarConfigAudPadrao();
    const handle = montarPainelAudTempoReal({ config: cfg, localizarEditorFn: () => null });

    const btn = handle.shadow.querySelector<HTMLButtonElement>('button.aud-btn')!;
    const itemId = btn.dataset.audItemId!;
    const item = cfg.perfis.flatMap((p) => p.itens).find((i) => i.id === itemId)!;
    btn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    const modal = handle.shadow.querySelector<HTMLElement>('[data-role="aud-editor-html"]');
    expect(modal).toBeTruthy();
    const editor = modal!.querySelector<HTMLElement>('[data-role="aud-editor-conteudo"]')!;
    expect(editor.innerHTML).toBe(item.html);

    editor.innerHTML = '<p style="text-align:justify;text-indent:3cm;">TEXTO NOVO</p>';
    modal!.querySelector<HTMLButtonElement>('[data-role="aud-editor-salvar"]')!.click();

    expect(item.html).toContain('TEXTO NOVO');
    expect(handle.shadow.querySelector('[data-role="aud-editor-html"]')).toBeNull();

    handle.destruir();
  });

  it('honorários preenchem perito/banco e deixam o valor para digitar', () => {
    const html = montarHtmlHonorarios('PERITO TESTE');
    expect(html).toContain('PERITO TESTE');
    expect(html).not.toContain('perito *');
    expect(html).toContain('R$*');
  });
});

describe('AUD Tempo Real — Gravação chama o botão do robô', () => {
  it('cria o GIGS (n) e executa direto a ação do robô (sem clique)', async () => {
    const chamadas: string[] = [];
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    const fetchMock = vi.fn(async (url: string) => {
      chamadas.push(url);
      const u = new URL(url);
      if (u.pathname.endsWith('/api/processos') && u.searchParams.get('numero')) return json([{ id: 888123 }]);
      if (u.pathname.endsWith('/api/processos/id/888123')) return json({ orgaoJulgador: { id: 23 } });
      if (u.pathname.endsWith('/api/tiposatividades')) return json([{ id: 1, descricao: 'Prazo' }]);
      if (u.pathname.endsWith('/api/atividade')) return json({ id: 1 });
      return json([]);
    });
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const catalogo: GrupoAcoes[] = [
      {
        id: 'anexar',
        nome: 'Anexar',
        icone: '📎',
        itens: [
          {
            tipo: 'acao',
            id: 'btn_gravacao',
            categoria: 'anexar',
            nome: 'Gravação',
            cor: '#7c3aed',
            payload: { tipo: 'Certidão' },
          },
        ],
      },
    ];

    const executor = vi.fn(async () => ({ ok: true }));
    const res = await executarGravacaoAtaViaApi({
      numeroCnj: '0000001-00.2025.5.02.0001',
      catalogo,
      client,
      sequenciaGravacao: new GerenciadorSequenciaGravacao(criarStoreMemoria()),
      diaIso: '2026-12-06',
      executarAcaoDoCatalogo: executor,
    });

    expect(executor).toHaveBeenCalledTimes(1);
    expect((executor.mock.calls[0] as unknown[])[0]).toMatchObject({
      idProcesso: 888123,
      numeroGravacao: 1,
      observacaoGigs: 'xs cumprimento ata - Gravação (1)',
    });
    expect(res.origem).toBe('botao-catalogo');
    expect(res.juntadaExecutada).toBe(true);
    // O painel cria o GIGS do dia; a juntada é feita pela ação do robô (executor),
    // não pelo motor — logo não há chamadas a /documentos/minuta aqui.
    expect(chamadas.some((u) => u.includes('/api/atividade'))).toBe(true);
    expect(chamadas.some((u) => u.includes('/documentos/minuta'))).toBe(false);
  });
});

describe('AUD Tempo Real — CEP do painel antigo', () => {
  it('consulta ViaCEP e devolve o endereço no formato antigo', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('viacep.com.br')) {
        return new Response(
          JSON.stringify({
            logradouro: 'Av. Paulista',
            bairro: 'Bela Vista',
            complemento: '',
            localidade: 'São Paulo',
            uf: 'SP',
            cep: '01310-100',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ errors: true }), { status: 400 });
    });

    const end = await buscarEnderecoPorCep('01310100', fetchMock as unknown as typeof fetch);
    expect(end.logradouro).toBe('Av. Paulista');
    expect(formatarEnderecoCep(end)).toBe(
      'Av. Paulista, número __ - Bela Vista - CEP - 01310-100 - São Paulo/SP',
    );
  });

  it('rejeita CEP com menos de 8 dígitos', async () => {
    await expect(buscarEnderecoPorCep('123')).rejects.toThrow('8 números');
  });
});

describe('AUD Tempo Real — linha Infojud no padrão AUD', () => {
  it('monta "residente na ..." com nome, número, bairro, cidade/UF e CEP', () => {
    const linha = montarLinhaEnderecoAud({
      tipo: 'CPF',
      tipoOrigem: 'CPF_DIRETO',
      nome: 'FULANO DE TAL',
      documento: '123.456.789-00',
      logradouro: 'Rua das Flores',
      numero: '100',
      complemento: 'Apto 2',
      bairro: 'Centro',
      municipio: 'São Paulo',
      uf: 'SP',
      cep: '01001000',
      enderecoRaw: '',
    });
    expect(linha).toBe(
      'FULANO DE TAL, residente na Rua das Flores, nº 100, Apto 2, Centro, São Paulo/SP, CEP 01001-000',
    );
  });

  it('omite campos vazios e o nome quando não informado', () => {
    const linha = montarLinhaEnderecoAud(
      {
        tipo: 'CNPJ',
        tipoOrigem: 'CNPJ_NORMAL',
        nome: '',
        documento: '00.000.000/0001-00',
        logradouro: 'Av. Brasil',
        numero: '',
        complemento: '',
        bairro: '',
        municipio: 'Rio de Janeiro',
        uf: 'RJ',
        cep: '',
        enderecoRaw: '',
      },
      false,
    );
    expect(linha).toBe('residente na Av. Brasil, Rio de Janeiro/RJ');
  });

  it('para CNPJ com sócio responsável, agrupa empresa e sócio em 2 linhas diretas', () => {
    const texto = montarLinhasInfojudAud({
      documento: '12.345.678/0001-90',
      tipoDoc: 'CNPJ',
      ok: true,
      dados: {
        tipo: 'CNPJ',
        tipoOrigem: 'CNPJ_NORMAL',
        nome: 'EMPRESA EXEMPLO LTDA',
        documento: '12.345.678/0001-90',
        logradouro: 'Av. Paulista',
        numero: '1000',
        complemento: '',
        bairro: 'Bela Vista',
        municipio: 'São Paulo',
        uf: 'SP',
        cep: '01310100',
        enderecoRaw: '',
      },
      socio: {
        nome: 'JOÃO SÓCIO',
        cpf: '111.222.333-44',
        endereco: 'Rua das Palmeiras, 50 - Centro - São Paulo/SP - CEP 01000-000',
      },
    });
    const linhas = texto.split('\n');
    expect(linhas).toHaveLength(2);
    expect(linhas[0]).toBe(
      'EMPRESA EXEMPLO LTDA, residente na Av. Paulista, nº 1000, Bela Vista, São Paulo/SP, CEP 01310-100',
    );
    expect(linhas[1]).toBe(
      'JOÃO SÓCIO, CPF 111.222.333-44, residente na Rua das Palmeiras, 50 - Centro - São Paulo/SP - CEP 01000-000',
    );
  });
});

describe('AUD Tempo Real — segurança, sanitização e importação completa', () => {
  it('sanitiza HTML removendo scripts/eventos e mantendo estilos seguros do CKEditor', () => {
    const sujo =
      '<p style="text-align:justify;text-indent:3cm;background:url(javascript:alert(1))" onclick="alert(1)">Texto</p>' +
      '<img src="x" onerror="alert(2)"><script>alert(3)</script>';
    const limpo = sanitizarHtmlAud(sujo);
    expect(limpo).not.toContain('<script');
    expect(limpo).not.toContain('onerror');
    expect(limpo).not.toContain('onclick');
    expect(limpo).not.toContain('javascript:');
    expect(limpo).toContain('<p style="text-align:justify;text-indent:3cm;">Texto</p>');
  });

  it('importa formato legado completo (S1..S5, PR e HH) com itensVersao=2 e HTML sanitizado', () => {
    const legado = {
      perfis: {
        sala1: {
          title: 'Sala 1',
          S1: [{ t: 'Base', h: '<p>Base<script>x()</script></p>' }],
          S3: [{ t: 'Adiamento', h: '<p>Adiar</p>' }],
          S4: [{ t: 'Acordo', h: '<p>Acordo</p>' }],
          S5: [{ t: 'Extra', h: '<p>Extra</p>' }],
        },
      },
      S2: [{ t: 'Perícia', h: '<p>Perito</p>' }],
      PR: { 'PERITO X': { banco: '001', agencia: '1234', conta: '5678-9' } },
      HH: '<p>perito * / Banco * / agência * / conta corrente * / R$*</p>',
    };
    const cfg = importarPerfisAudJson(legado);
    expect(cfg.itensVersao).toBe(2);
    expect(cfg.perfis[0]?.itens.map((i) => i.grupo)).toEqual([
      'base',
      'peritos',
      'termos',
      'acordo',
      'extras',
    ]);
    expect(cfg.perfis[0]?.itens[0]?.html).not.toContain('<script');
    expect(cfg.peritos?.['PERITO X']?.banco).toBe('001');
    expect(montarHtmlHonorarios('PERITO X', cfg.peritos, cfg.templateHonorarios)).toContain(
      'PERITO X / 001 / 1234 / 5678-9 / R$*',
    );
  });

  it('CEP faz short-circuit na primeira API quando já retorna endereço completo', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          logradouro: 'Av. Paulista',
          bairro: 'Bela Vista',
          complemento: '',
          localidade: 'São Paulo',
          uf: 'SP',
          cep: '01310-100',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    await buscarEnderecoPorCep('01310100', fetchMock as unknown as typeof fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('mantém dados bancários reais de peritos sanitizados no código-fonte', () => {
    expect(Object.keys(AUD_DADOS_ORIGINAIS.PR)).toHaveLength(0);
  });

  it('mantém integridade estrutural de AUD_DADOS_ORIGINAIS após deduplicação dos perfis', () => {
    expect(Object.keys(AUD_DADOS_ORIGINAIS.perfis)).toEqual(['otavio', 'victor']);

    const otavio = AUD_DADOS_ORIGINAIS.perfis.otavio!;
    const victor = AUD_DADOS_ORIGINAIS.perfis.victor!;
    expect(otavio).toBeDefined();
    expect(victor).toBeDefined();

    expect(otavio.title).toBe('Otavio');
    expect(otavio.S1).toHaveLength(5);
    expect(otavio.S3).toHaveLength(2);
    expect(otavio.S4).toHaveLength(6);
    expect(otavio.S5).toHaveLength(0);

    expect(victor.title).toBe('Victor');
    expect(victor.S1).toHaveLength(6);
    expect(victor.S3).toHaveLength(3);
    expect(victor.S4).toHaveLength(4);
    expect(victor.S5).toHaveLength(2);

    expect(AUD_DADOS_ORIGINAIS.S2).toHaveLength(4);

    const todosItens = [
      ...otavio.S1,
      ...otavio.S3,
      ...otavio.S4,
      ...otavio.S5,
      ...victor.S1,
      ...victor.S3,
      ...victor.S4,
      ...victor.S5,
      ...AUD_DADOS_ORIGINAIS.S2,
    ];
    for (const item of todosItens) {
      expect(item.t.trim().length).toBeGreaterThan(0);
      expect(item.h.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('AUD Tempo Real — ação 📬 Citação (eCarta + dialog + juntada API + aba segundo plano)', () => {
  const HTML_TABELA_ECARTA = `
    <html><body>
      <form id="main">
        <input type="hidden" name="javax.faces.ViewState" value="vs1" />
        <table><tbody id="main:tabDoc_data">
          <tr>
            <td>01/10/2026</td><td>05/10/2026</td><td></td><td>1111111111</td>
            <td><a href="/eCarta-web/consultarObjeto.xhtml?codigo=AA111111111BR"><span id="main:tabDoc:0:rastreamento">AA111111111BR</span></a></td>
            <td>Entregue ao destinatário</td><td>EMPRESA ALFA LTDA</td><td>3ª VT</td>
          </tr>
          <tr>
            <td>20/10/2026</td><td>25/10/2026</td><td></td><td>2222222222</td>
            <td><a href="/eCarta-web/consultarObjeto.xhtml?codigo=BB222222222BR"><span id="main:tabDoc:1:rastreamento">BB222222222BR</span></a></td>
            <td>Entregue ao destinatário</td><td>EMPRESA ALFA LTDA</td><td>3ª VT</td>
          </tr>
          <tr>
            <td>18/10/2026</td><td></td><td></td><td>3333333333</td>
            <td><a href="/eCarta-web/consultarObjeto.xhtml?codigo=CC333333333BR"><span id="main:tabDoc:2:rastreamento">CC333333333BR</span></a></td>
            <td>Entregue ao destinatário</td><td>JOÃO DA SILVA</td><td>3ª VT</td>
          </tr>
        </tbody></table>
      </form>
    </body></html>
  `;

  function criarTransportEcartaMock(): EcartaHttpTransport {
    return vi.fn(async (req) => {
      if (req.url.includes('consultarProcesso.xhtml')) {
        return { status: 200, responseText: HTML_TABELA_ECARTA };
      }
      if (req.url.includes('consultarObjeto.xhtml') && req.method === 'GET') {
        const codigo = new URL(req.url).searchParams.get('codigo') ?? '';
        return {
          status: 200,
          responseText: `<form><input name="javax.faces.ViewState" value="vs_${codigo}" /><span id="main:tabDoc:0:rastreamento">${codigo}</span></form>`,
        };
      }
      if (req.url.includes('consultarObjeto.xhtml') && req.method === 'POST') {
        const ehFalsoPositivo = String(req.data ?? '').includes('vs_CC333333333BR');
        const desc = ehFalsoPositivo
          ? 'Objeto será devolvido ao remetente<br>Endereço insuficiente'
          : 'Objeto entregue ao destinatário';
        return {
          status: 200,
          responseText: `<partial-response><changes><update id="detalhesObjeto"><![CDATA[<table><tbody id="tabDetalhesObjeto_data"><tr><td>25/10/2026</td><td>${desc}</td><td>São Paulo/SP</td></tr></tbody></table>]]></update></changes></partial-response>`,
        };
      }
      return { status: 404, responseText: '' };
    });
  }

  it('deduplica por parte mantendo a mais recente, detecta falso positivo e gera HTML no formato PEC', async () => {
    const res = await consultarEcartaProcesso('0000001-00.2025.5.02.0001', {
      transport: criarTransportEcartaMock(),
    });
    expect(res.ok).toBe(true);
    expect(res.totalLinhasBrutas).toBe(3);
    expect(res.itens).toHaveLength(2);

    const alfa = res.itens.find((i) => i.destinatario === 'EMPRESA ALFA LTDA')!;
    expect(alfa.dataEnvio).toBe('20/10/2026');
    expect(alfa.status).toBe('ENTREGUE');
    expect(alfa.falsoPositivo).toBe(false);

    const joao = res.itens.find((i) => i.destinatario === 'JOÃO DA SILVA')!;
    expect(joao.status).toBe('DEVOLVIDO');
    expect(joao.falsoPositivo).toBe(true);
    expect(joao.evidencia).toContain('devolvido ao remetente');

    const html = gerarHtmlCartaParaJuntada(res.itens);
    expect(html).toContain('DESTINATÁRIO: EMPRESA ALFA LTDA');
    expect(html).toContain('DATA DE ENTREGA: 25/10/2026');
    expect(html).toContain('FALSO POSITIVO CORRIGIDO');
    expect(html).toContain('BB222222222BR');
  });

  it('botão 📬 Citação abre dialog no /aud, junta silenciosamente via API (Anexar -> Carta) e abre processo em segundo plano', async () => {
    const abasBg: string[] = [];
    const putsMinuta: string[] = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/processos') && u.searchParams.get('numero')) {
        return new Response(JSON.stringify([{ id: 999123 }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/parametros')) {
        return new Response(
          JSON.stringify({
            estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }],
            tiposDocumentoProcessoRecurso: [{ tipo: { id: 12, nomeTipoProcessoDocumento: 'Certidão' } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.includes('/modelosdocumentos')) {
        if (u.pathname.endsWith('/conteudo') || u.pathname.includes('/id/55')) {
          return new Response(JSON.stringify({ conteudo: '<p>CERTIDÃO</p><p>--</p>' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify([{ id: 55, titulo: 'xs carta' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 777, version: 1, md5: 'm1', estruturaDocumento: { id: 70 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/metadados')) {
        return new Response(null, { status: 204 });
      }
      if (u.pathname.endsWith('/documentos/minuta/A/template')) {
        return new Response(
          JSON.stringify({ topicos: [{ idEstruturaDocumentoTopico: 1, somenteLeitura: false, conteudo: '' }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/documentos/minuta/777') && init?.method === 'PUT') {
        putsMinuta.push(String(init.body));
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    salvarCatalogoUsuario([
      {
        id: 'anexar',
        nome: 'Anexar',
        icone: '📎',
        itens: [
          {
            tipo: 'acao',
            id: 'anx_carta_teste',
            categoria: 'anexar',
            nome: 'Carta',
            cor: '#008080',
            payload: { tipo: 'Certidão', descricao: 'Rastreamentos E-Carta', modelo: 'xs carta' },
          },
        ],
      },
    ]);

    const handle = montarPainelAudTempoReal({
      config: criarConfigAudPadrao(),
      client,
      originPje: 'https://pje.trt2.jus.br',
      extrairCnjFn: () => '0000001-00.2025.5.02.0001',
      abrirAbaSegundoPlanoFn: (url) => abasBg.push(url),
      ecartaTransport: criarTransportEcartaMock(),
      localizarEditorFn: () => null,
    });

    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-citacao"]')!.click();

    await vi.waitFor(() => {
      const st = handle.shadow.querySelector('[data-role="aud-citacao-status"]')?.textContent ?? '';
      expect(st).toContain('ID #777');
    });

    const dlg = handle.shadow.querySelector('[data-role="aud-citacao-dialog"]')!;
    expect(dlg.textContent).toContain('EMPRESA ALFA LTDA');
    expect(dlg.textContent).toContain('JOÃO DA SILVA');
    expect(abasBg).toEqual(['https://pje.trt2.jus.br/pjekz/processo/999123/detalhe']);
    expect(putsMinuta).toHaveLength(1);
    expect(putsMinuta[0]).toContain('EMPRESA ALFA LTDA');

    handle.destruir();
    resetarCatalogoUsuario();
  });

  it('botão auxiliar eCarta (#ecarta-copiar-btn): ordena positivos primeiro, rebaixa falso positivo e calcula prazos (8 e 15 dias úteis)', () => {
    const rel = gerarRelatorioEcarta([
      {
        dataEnvio: '02/03/2026',
        dataEntrega: '04/03/2026',
        idPje: '1234567890',
        idPjeLink: 'https://pje.trt2.jus.br/pjekz/processo/documento/1234567890/conteudo',
        objeto: 'AA111111111BR',
        objetoLink: 'https://aplicacoes1.trt2.jus.br/eCarta-web/consultarObjeto.xhtml?codigo=AA111111111BR',
        status: 'Entregue ao destinatário',
        destinatario: 'EMPRESA FALSO POSITIVO LTDA',
        orgaoJulgador: '1ª VT',
        falsoPositivo: true,
        evidencias: ['04/03/2026 — Objeto devolvido ao remetente'],
      },
      {
        dataEnvio: '02/03/2026',
        dataEntrega: '05/03/2026',
        idPje: '9876543210',
        idPjeLink: 'https://pje.trt2.jus.br/pjekz/processo/documento/9876543210/conteudo',
        objeto: 'BB222222222BR',
        objetoLink: 'https://aplicacoes1.trt2.jus.br/eCarta-web/consultarObjeto.xhtml?codigo=BB222222222BR',
        status: 'Entregue ao destinatário',
        destinatario: 'EMPRESA POSITIVA S.A.',
        orgaoJulgador: '1ª VT',
      },
    ]);

    // Positivo deve vir ANTES do falso positivo / devolvido tanto no HTML quanto no texto
    expect(rel.html.indexOf('EMPRESA POSITIVA S.A.')).toBeGreaterThan(-1);
    expect(rel.html.indexOf('EMPRESA FALSO POSITIVO LTDA')).toBeGreaterThan(-1);
    expect(rel.html.indexOf('EMPRESA POSITIVA S.A.')).toBeLessThan(
      rel.html.indexOf('EMPRESA FALSO POSITIVO LTDA'),
    );
    expect(rel.texto.indexOf('EMPRESA POSITIVA S.A.')).toBeLessThan(
      rel.texto.indexOf('EMPRESA FALSO POSITIVO LTDA'),
    );

    // 05/03/2026 (quinta) + 8 dias úteis = 17/03/2026; + 15 dias úteis = 26/03/2026
    expect(rel.html).toContain('Prazos: 15 (26/03/2026) - 08 (17/03/2026)');
    expect(rel.texto).toContain('Prazo: 08 dias=17/03/2026 / 15 dias=26/03/2026');
    expect(rel.texto).toContain('Prazos: 15 (26/03/2026) - 08 (17/03/2026)');
    expect(rel.html).not.toContain('DEVOLVIDA? ( )');

    // Recesso forense (20/12 a 20/01): 18/12/2026 + 1 dia útil deve pular recesso e ir para 21/01/2027
    const posRecesso = somarDiasUteisEcarta(new Date(2026, 11, 18), 1);
    expect(posRecesso?.getFullYear()).toBe(2027);
    expect(posRecesso?.getMonth()).toBe(0);
    expect(posRecesso?.getDate()).toBe(21);

    // Somente negativos não gera contagem de prazo
    const soNeg = calcularResumoPrazosEcarta([
      {
        idPje: '1',
        idPjeLink: '',
        destinatario: 'DEVOLVIDO',
        dataEnvio: '02/03/2026',
        dataEntrega: '',
        status: 'DEVOLVIDO',
        statusOriginal: 'Devolvido',
        falsoPositivo: false,
        evidencia: '',
        rastreamento: '',
        objetoCodigo: '',
        orgaoJulgador: '',
        eventos: [],
      },
    ]);
    expect(soNeg).toBeNull();
  });
});
