import { describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import {
  executarAnexarHtml,
  executarAnexarPdf,
  iniciarAutoAssinaturaAnexarNaPagina,
  marcarAutoAssinaturaAnexar,
  resolverTipoDocumentoMinutaA,
} from '@/pje-api/anexar';
import {
  injetarBotoesLimparPeticoesNaTimelineDom,
  listarPeticoesEscaninhoDoProcessoApi,
} from '@/robo/peticao/limpeza-escaninho';
import {
  injetarBotoesLimparMandadosNaPaginaDom,
  injetarBotoesLimparMandadosNaTimelineDom,
} from '@/robo/mandado/limpeza-escaninho';
import {
  cortarAposVistos,
  executarDespacho,
  lancarMovimentosMinuta,
  parsearEspecificacaoMovimentos,
} from '@/pje-api/despacho';
import {
  agendarMovimentoPosAssinaturaPec,
  executarComunicacaoPec,
  iniciarListenerMovimentoPosAssinaturaPec,
  limparMovimentoPosAssinaturaPec,
  obterMovimentoPosAssinaturaPec,
} from '@/pje-api/pec';
import {
  executarPipelineOndas,
  expandirFilaVinculos,
  planejarOndas,
  type CatalogoPipeline,
  type PassoPipeline,
} from '@/pje-api/pipeline';
import {
  buscarModeloPorNome,
  extrairLista,
  interpretarSim,
  obterFaseProcesso,
  parseComandosEspeciais,
} from '@/pje-api/processo';
import {
  GIGS_REATIVADO_FALTANTE_OBS,
  encerrarSobrestamento,
  fecharPrazosAbertos,
  limparGigsPorUsuario,
  prepararRemessaSegundoGrau,
} from '@/pje-api/variados';

interface ChamadaGravada {
  method: string;
  path: string;
  search: string;
  headers: Record<string, string>;
  rawBody: string | undefined;
  jsonBody: unknown;
}

function criarClienteMock(
  handler: (req: ChamadaGravada) => Response | Promise<Response>,
): { client: PjeApiClient; chamadas: ChamadaGravada[] } {
  const chamadas: ChamadaGravada[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input.toString());
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((v, k) => {
        headers[k.toLowerCase()] = v;
      });
    }
    const rawBody = typeof init?.body === 'string' ? init.body : undefined;
    let jsonBody: unknown = undefined;
    if (rawBody) {
      try {
        jsonBody = JSON.parse(rawBody);
      } catch {
        jsonBody = undefined;
      }
    }
    const rec: ChamadaGravada = {
      method,
      path: url.pathname,
      search: url.search,
      headers,
      rawBody,
      jsonBody,
    };
    chamadas.push(rec);
    return handler(rec);
  });

  const client = new PjeApiClient({
    baseUrl: 'https://pje.trt2.jus.br',
    fetchFn: fetchMock as unknown as typeof fetch,
    getCookieString: () => 'Xsrf-Token=token-teste',
  });

  return { client, chamadas };
}

function jsonResp(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('processo.ts — helpers puros, fase e cache de modelos', () => {
  it('parseComandosEspeciais normaliza chaves, remove colchetes e preserva valores com dois-pontos', () => {
    expect(
      parseComandosEspeciais('[EnviarPEC: sim; Prazo: 10; Destinatário: Polo Ativo; Obs: ref:01]'),
    ).toEqual({
      enviarpec: 'sim',
      prazo: '10',
      destinatario: 'Polo Ativo',
      obs: 'ref:01',
    });
    expect(parseComandosEspeciais('')).toEqual({});
    expect(parseComandosEspeciais(null)).toEqual({});
  });

  it('interpretarSim e extrairLista lidam com formatos variados do PJe', () => {
    expect(interpretarSim('Sim')).toBe(true);
    expect(interpretarSim('sim[polo ativo]')).toBe(true);
    expect(interpretarSim('nao')).toBe(false);
    expect(interpretarSim(true)).toBe(true);

    expect(extrairLista([1, 2])).toEqual([1, 2]);
    expect(extrairLista({ resultado: ['a'] })).toEqual(['a']);
    expect(extrairLista({ content: ['b'] })).toEqual(['b']);
    expect(extrairLista(null)).toEqual([]);
  });

  it('obterFaseProcesso e buscarModeloPorNome usam cache por cliente', async () => {
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/processos/id/123456') {
        return jsonResp({ id: 123456, faseProcessual: 'Execução' });
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([
          {
            id: 1,
            titulo: 'Pasta Geral',
            nodoPasta: true,
            nodosFilhos: [
              { id: 101, titulo: 'Certidão Padrão', nodoPasta: false },
              { id: 102, titulo: 'Despacho Inicial', nodoPasta: false },
            ],
          },
        ]);
      }
      return jsonResp({});
    });

    expect(await obterFaseProcesso(123456, client)).toBe('execucao');
    const m1 = await buscarModeloPorNome('certidao padrao', client);
    const m2 = await buscarModeloPorNome('despacho', client);
    expect(m1?.id).toBe(101);
    expect(m2?.id).toBe(102);

    const hitsPastas = chamadas.filter((c) => c.path.endsWith('/modelosdocumentos/pastas/raiz'));
    expect(hitsPastas).toHaveLength(1);
  });
});

describe('anexar.ts — minuta A HTML e PDF com merge de tópicos', () => {
  it('executarAnexarHtml mescla tópicos do template com minuta existente preservando version, md5 e dataModificacao', async () => {
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/A/parametros') {
        return jsonResp({
          estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }],
          tiposDocumentoProcessoRecurso: [
            { tipo: { id: 42, nomeTipoProcessoDocumento: 'Certidão' }, documentoPrincipalPdf: true },
          ],
        });
      }
      if (
        req.method === 'GET' &&
        req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/A/metadados'
      ) {
        return jsonResp({ id: 9001, version: 3, md5: 'md5-antigo', idProcesso: 123456 });
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([{ id: 50, titulo: 'Certidao Teste', nodoPasta: false }]);
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/50/corpo') {
        return jsonResp({ conteudo: '<p>Início</p><p>--</p><p>Fim</p>' });
      }
      if (
        req.method === 'POST' &&
        req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/A/metadados'
      ) {
        return jsonResp({
          id: 9001,
          version: 4,
          md5: 'md5-meta',
          estruturaDocumento: { id: 70 },
        });
      }
      if (
        req.method === 'GET' &&
        req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/9001'
      ) {
        return jsonResp({
          version: 5,
          md5: 'md5-minuta-atual',
          topicos: [
            { id: 1, somenteLeitura: true, titulo: 'Cabeçalho', dataModificacao: '2026-01-01T10:00:00Z' },
            { id: 2, somenteLeitura: false, titulo: 'Corpo', dataModificacao: '2026-01-01T10:05:00Z' },
            { id: 99, somenteLeitura: true, titulo: 'Rodapé Extra' },
          ],
        });
      }
      if (
        req.method === 'POST' &&
        req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/A/template'
      ) {
        return jsonResp({
          version: 1,
          topicos: [
            { id: 1, somenteLeitura: true, titulo: 'Cabeçalho' },
            { id: 2, somenteLeitura: false, titulo: 'Corpo' },
            { id: 3, somenteLeitura: true, titulo: 'Assinatura Obrigatória' },
          ],
        });
      }
      if (
        req.method === 'PUT' &&
        req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/9001'
      ) {
        return jsonResp({ ok: true });
      }
      return jsonResp({});
    });

    const res = await executarAnexarHtml(
      {
        idProcesso: 123456,
        tipo: 'Certidão',
        modelo: 'Certidao Teste',
        htmlConteudo: '<p>Bloco Inserido</p>',
        descricao: 'Certidão de Verificação',
      },
      client,
    );

    expect(res.ok).toBe(true);
    expect(res.idDoc).toBe(9001);
    expect(res.urlConferencia).toBe('/pjekz/processo/123456/documento/anexar');

    const putReq = chamadas.find(
      (c) => c.method === 'PUT' && c.path.endsWith('/documentos/minuta/9001'),
    );
    expect(putReq).toBeDefined();
    const putBody = putReq?.jsonBody as {
      version: number;
      md5: string;
      topicos: Array<{ id: number; conteudo?: string; dataModificacao?: string }>;
    };
    expect(putBody.version).toBe(5);
    expect(putBody.md5).toBe('md5-minuta-atual');
    // Preserva os 3 tópicos do template + o tópico extra 99 da minuta existente
    expect(putBody.topicos.map((t) => t.id)).toEqual([1, 2, 3, 99]);
    expect(putBody.topicos[1]?.dataModificacao).toBe('2026-01-01T10:05:00Z');
    expect(putBody.topicos[1]?.conteudo).toBe('<p>Início</p><p>Bloco Inserido</p><p>Fim</p>');
  });

  it('executarAnexarPdf aplica sigilo e visibilidade para polo ativo quando solicitado', async () => {
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path.endsWith('/documentos/minuta/A/parametros')) {
        return jsonResp({
          estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }],
          tiposDocumentoProcessoRecurso: [
            { tipo: { id: 42, nomeTipoProcessoDocumento: 'Certidão' }, documentoPrincipalPdf: true },
          ],
        });
      }
      if (req.method === 'GET' && req.path.endsWith('/documentos/minuta/A/metadados')) {
        return new Response('', { status: 404 });
      }
      if (req.method === 'POST' && req.path.endsWith('/documentos/minuta/A/metadados')) {
        return jsonResp({ id: 9100 });
      }
      if (req.path.endsWith('/partes')) {
        return jsonResp({
          ATIVO: [{ idPessoa: 1001, representantes: [{ idPessoa: 2001 }] }],
        });
      }
      return jsonResp({ ok: true });
    });

    const res = await executarAnexarPdf(
      {
        idProcesso: 123456,
        conteudoBase64: 'data:application/pdf;base64,JVBERi0xLjQK',
        nomeArquivo: 'guia.pdf',
        sigilo: 'sim[polo ativo]',
        abrirAba: false,
      },
      client,
    );

    expect(res.idDoc).toBe(9100);
    expect(res.sigiloso).toBe(true);
    expect(res.urlConferencia).toBeNull();

    const sigReq = chamadas.find((c) => c.path.endsWith('/documentos/0/sigilo'));
    expect(sigReq?.method).toBe('POST');
    expect(sigReq?.jsonBody).toEqual([9100]);

    const visReq = chamadas.find((c) => c.path.endsWith('/visibilidadesigilo'));
    expect(visReq?.jsonBody).toEqual([
      { terceiro: false, visibilidade: true, idPessoa: 1001, idDocumento: 9100 },
      { terceiro: false, visibilidade: true, idPessoa: 2001, idDocumento: 9100 },
    ]);
  });
});

describe('despacho.ts — fluxo completo + conclusao/vista sem abrir conferência', () => {
  it('cortarAposVistos remove cabeçalho Vistos sem depender de DOM', () => {
    expect(cortarAposVistos('<p>Vistos.</p><p>Intime-se a parte.</p>')).toBe(
      '<p>Intime-se a parte.</p>',
    );
    expect(cortarAposVistos('<p>Vistos etc.<br>Defiro o pedido.</p><p>Cumpra-se.</p>')).toBe(
      '<p>Defiro o pedido.</p><p>Cumpra-se.</p>',
    );
  });

  it('executa 500 -> 502 -> 503, grava minuta, intimações, movimento e envia para assinatura sem abrir conferência', async () => {
    let tarefaAtual = { idTarefa: 500, nomeTarefa: 'Análise' };

    const { client, chamadas } = criarClienteMock((req) => {
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/123456/tarefas') {
        return jsonResp([tarefaAtual]);
      }
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/123456/tarefas/500/transicoes') {
        return jsonResp([{ nomeTransicaoDestino: 'Conclusão ao magistrado', transicaoDisponivel: true }]);
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/123456/tarefas/500/transicoes') {
        tarefaAtual = { idTarefa: 502, nomeTarefa: 'Conclusão ao magistrado' };
        return jsonResp(tarefaAtual);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/tarefas/502/conclusao/magistrados') {
        return jsonResp({
          idMagistradoSugerido: 777,
          tipos: [{ nomeBotao: 'Despacho' }],
        });
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/123456/tarefas/502/conclusao') {
        tarefaAtual = { idTarefa: 503, nomeTarefa: 'Elaborar despacho' };
        return jsonResp({ ok: true });
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/M/parametros') {
        return jsonResp({
          estruturasDocumento: [{ id: 80, padraoFuncionalidade: true }],
          tiposDocumentoProcessoRecurso: [
            { tipo: { id: 63, nomeTipoProcessoDocumento: 'Despacho' } },
          ],
          movimentosPossiveis: [11010],
        });
      }
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/M/metadados') {
        return new Response('', { status: 404 });
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([{ id: 301, titulo: 'Despacho Mero Expediente', nodoPasta: false }]);
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/301/corpo') {
        return jsonResp({ conteudo: '<p>Vistos. Cumpra-se.</p>' });
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/M/metadados') {
        return jsonResp({ id: 8801, version: 1, md5: 'md5-d', estruturaDocumento: { id: 80 } });
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/M/template') {
        return jsonResp({
          topicos: [{ id: 10, somenteLeitura: false, titulo: 'Conteúdo' }],
        });
      }
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/123456/documentos/8801/intimacoes/') {
        return jsonResp({
          enviarPEC: false,
          intimacoes: [
            { idTipoDestinatario: 1, parte: true, marcado: true, meioExpedicao: 'DEJT' },
            { idTipoDestinatario: 2, parte: true, marcado: true, domicilioEletronico: true },
            { idTipoDestinatario: 7, parte: false, marcado: true, tipoDestinatario: 'Perito' },
          ],
        });
      }
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/123456/movimentos/temporario/documento/8801') {
        return jsonResp([]);
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/definicaomovimentos') {
        return jsonResp([{ id: 11010, codigo: 11010, descricao: 'Mero expediente' }]);
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/lancadormovimentos/123456') {
        return jsonResp([{ codEvento: 11010 }]);
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/123456/tarefas/503/conclusao/vista') {
        return jsonResp({ idTarefa: 506, nomeTarefa: 'Assinar despacho', caminhoRecursoTarefa: 'assinar' });
      }
      return jsonResp({ ok: true });
    });

    const res = await executarDespacho(
      {
        idProcesso: 123456,
        tipo: 'Despacho',
        modelo: 'Despacho Mero Expediente',
        assinar: 'sim',
        comandosEspeciais: '[intimar:sim; destinatario:todos; prazo:5]',
      },
      client,
    );

    expect(res.ok).toBe(true);
    expect(res.idDoc).toBe(8801);
    expect(res.idTarefa).toBe(506);
    expect(res.enviadoParaAssinatura).toBe(true);
    expect(res.movimentos).toEqual([11010]);
    // Padrão: abre conferência após salvar despacho (inclusive quando enviado para assinatura)
    expect(res.urlConferencia).toBe('/pjekz/processo/123456/tarefa/506/assinar');
    expect(res.urlConferenciaDisponivel).toBe('/pjekz/processo/123456/tarefa/506/assinar');

    // Confere form-urlencoded no POST /tarefas/502/conclusao
    const concReq = chamadas.find((c) => c.path.endsWith('/tarefas/502/conclusao'));
    expect(concReq?.headers['content-type']).toContain('application/x-www-form-urlencoded');
    expect(concReq?.rawBody).toBe('tituloConclusao=Despacho&idMagistrado=777');

    // Confere filtro de intimações: parte 1 marcada com prazo 5; domicílio e perito desmarcados por padrão
    const intPost = chamadas.find(
      (c) => c.method === 'POST' && c.path.endsWith('/documentos/8801/intimacoes/'),
    );
    const intimacoesGravadas = (
      intPost?.jsonBody as { intimacoes: Array<{ idTipoDestinatario: number; marcado: boolean; prazo?: number }> }
    ).intimacoes;
    expect(intimacoesGravadas[0]).toMatchObject({ idTipoDestinatario: 1, marcado: true, prazo: 5 });
    expect(intimacoesGravadas[1]).toMatchObject({ idTipoDestinatario: 2, marcado: false });
    expect(intimacoesGravadas[2]).toMatchObject({ idTipoDestinatario: 7, marcado: false });
  });

  it('parsearEspecificacaoMovimentos suporta +, /, ,, ; e múltiplos movimentos estilo aaDespacho', () => {
    expect(parsearEspecificacaoMovimentos('219 + 7637 + polo ativo')).toEqual([
      ['219', '7637', 'polo ativo'],
    ]);
    expect(parsearEspecificacaoMovimentos('219 / incidente de desco / polo ativo')).toEqual([
      ['219', 'incidente de desco', 'polo ativo'],
    ]);
    expect(parsearEspecificacaoMovimentos('219, 7637, polo ativo - 50071')).toEqual([
      ['219', '7637', 'polo ativo'],
      ['50071'],
    ]);
    expect(
      parsearEspecificacaoMovimentos('Arquivado o processo (Sumaríssimo - art. 852-B)'),
    ).toEqual([['Arquivado o processo (Sumaríssimo - art. 852-B)']]);
  });

  it('lancarMovimentosMinuta envia tipoComplementoDinamico em 219 + 7637 + polo ativo (código e texto) e faz retry em erro de perícias', async () => {
    const defsComp219 = [
      {
        id: 63,
        codigo: '5014',
        tipoComplemento: 'DINAMICO',
        tipoComplementoDinamico: 'CLASSE_JUDICIAL',
        descricao: 'classe processual',
        parExcludente: 'nome do incidente',
        opcoes: [{ id: 77, valor: 'Ação Civil Coletiva' }],
      },
      {
        id: 37,
        codigo: '5023',
        tipoComplemento: 'DOMINIO',
        descricao: 'nome do incidente',
        parExcludente: 'classe processual',
        opcoes: [
          {
            id: 653,
            codigo: '7637',
            valor: 'Incidente de Desconsideração da Personalidade Jurídica',
          },
        ],
      },
      {
        id: 13,
        codigo: '1',
        tipoComplemento: 'DINAMICO',
        tipoComplementoDinamico: 'PARTE',
        descricao: 'nome da parte',
        opcoes: [
          { id: 36634007, valor: 'ATTITUDE SERVICOS ESPECIALIZADOS LTDA (polo passivo)' },
          { id: 36633993, valor: 'JOHNNY WILLIAMS DOS SANTOS GOMES (polo ativo)' },
        ],
      },
    ];

    let tentativasPost = 0;
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/definicaomovimentos') {
        return jsonResp([
          {
            id: 220,
            codigo: '220',
            descricao:
              'Julgado(s) improcedente(s) o(s) pedido(s) (#{classe processual}/ #{nome do incidente}) de #{nome da parte}',
          },
          {
            id: 221,
            codigo: '221',
            descricao:
              'Julgado(s) procedente(s) em parte o(s) pedido(s) (#{classe processual}/ #{nome do incidente}) de #{nome da parte}',
          },
          {
            id: 219,
            codigo: '219',
            descricao:
              'Julgado(s) procedente(s) o(s) pedido(s) (#{classe processual}/ #{nome do incidente}) de #{nome da parte}',
          },
        ]);
      }
      if (
        req.method === 'GET' &&
        req.path === '/pje-comum-api/api/lancadormovimentos/8379582/219/complementos'
      ) {
        return jsonResp(defsComp219);
      }
      if (
        req.method === 'GET' &&
        req.path === '/pje-comum-api/api/processos/id/8379582/documentos/minuta/M/metadados'
      ) {
        return jsonResp({ id: 504115134, version: 4, md5: 'md5-re' });
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/lancadormovimentos/8379582') {
        tentativasPost++;
        if (tentativasPost === 1) {
          return new Response(
            JSON.stringify({ mensagem: 'Erro ao salvar quantidade de perícias.' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return jsonResp([{ id: 219, codEvento: 219 }]);
      }
      return jsonResp({ ok: true });
    });

    const resCod = await lancarMovimentosMinuta(
      {
        idProcesso: 8379582,
        idDoc: 504115134,
        movimentosPossiveis: [219],
        movimentoRaw: '219 + 7637 + polo ativo',
        querAssinar: false,
      },
      client,
    );

    expect(tentativasPost).toBe(2);
    expect(resCod.movsLancados).toEqual([219]);
    expect(resCod.movBodyEnviado).toEqual({
      idProcessoDocumento: 504115134,
      assinar: true,
      movimentos: [
        {
          id: 219,
          complementos: [
            { id: 37, idOpcao: 653, tipoComplemento: 'DOMINIO' },
            {
              id: 13,
              idOpcao: 36633993,
              tipoComplemento: 'DINAMICO',
              tipoComplementoDinamico: 'PARTE',
            },
          ],
        },
      ],
    });
    expect(
      chamadas.some(
        (c) =>
          c.method === 'GET' &&
          c.path === '/pje-comum-api/api/processos/id/8379582/documentos/minuta/M/metadados',
      ),
    ).toBe(true);

    const resTexto = await lancarMovimentosMinuta(
      {
        idProcesso: 8379582,
        idDoc: 504115134,
        movimentosPossiveis: [219],
        movimentoRaw: 'Julgado procedente + incidente de desconsideracao + polo ativo',
        querAssinar: false,
      },
      client,
    );
    expect(resTexto.movBodyEnviado?.movimentos[0]?.id).toBe(219);
    expect(resTexto.movBodyEnviado?.movimentos[0]?.complementos).toEqual([
      { id: 37, idOpcao: 653, tipoComplemento: 'DOMINIO' },
      {
        id: 13,
        idOpcao: 36633993,
        tipoComplemento: 'DINAMICO',
        tipoComplementoDinamico: 'PARTE',
      },
    ]);
  });
});

describe('pec.ts — comunicação PEC com HTTP 204 e reaproveitamento de minuta', () => {
  it('trata HTTP 204 No Content e reaproveita minuta temporária para evitar ARQ-516', async () => {
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([{ id: 401, titulo: 'Intimacao Padrao', nodoPasta: false }]);
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/401/corpo') {
        return jsonResp({ conteudo: '<p>Fica intimada a parte.</p>' });
      }
      if (req.path === '/pje-comum-api/api/tiposexpediente/') {
        return jsonResp([{ codigo: 'I', descricao: 'Intimação' }]);
      }
      if (req.path === '/pje-comum-api/api/comunicacoesprocessuais/minutas/') {
        return jsonResp([
          {
            id: 7001,
            tipoDocumento: { id: 60 },
            expedienteParteProcessual: {
              pessoaParte: { id: 501 },
              idProcessoParteExpediente: 7101,
              idProcessoParteExpedienteEndereco: 7201,
            },
            documentoProcessualPDF: { id: 7301, version: 2, titulo: 'Antigo' },
            documentoMinuta: {
              topicos: [{ id: 1, somenteLeitura: false, conteudo: '<p>Antigo</p>' }],
            },
            anexosPdf: [{ id: 99 }],
          },
        ]);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/P/parametros') {
        return jsonResp({ estruturasDocumento: [{ id: 70, padraoFuncionalidade: true }] });
      }
      if (req.path === '/pje-comum-api/api/comunicacoesprocessuais/123456/destinatarios') {
        return jsonResp({
          PASSIVO: {
            resultado: [
              {
                id: 51,
                idPessoa: 501,
                nome: 'Empresa Exemplo Ltda',
                documento: '00.000.000/0001-00',
                domicilioEletronico: false,
                tipoDestinatario: { id: 2 },
                endereco: { logradouro: 'Rua Exemplo', numero: '100', nroCep: '01000-000' },
              },
            ],
          },
        });
      }
      if (req.path === '/pje-comum-api/api/expedientesdocumento/I') {
        return jsonResp([
          {
            tipoDocumentoProcesso: {
              id: 60,
              codigoDocumento: 'INT',
              nomeTipoProcessoDocumento: 'Intimação',
            },
          },
        ]);
      }
      if (req.path === '/pje-comum-api/api/papelsignatarioexpediente/I/') {
        return jsonResp([{ identificador: 'SECRETARIA' }]);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/documentos/minuta/P/template') {
        return jsonResp({
          conteudoCabecalho: '<p>TRT</p>',
          topicos: [{ id: 1, somenteLeitura: false, conteudo: '' }],
        });
      }
      if (req.path === '/pje-comum-api/api/expedientesmeioexpedicao/2/I') {
        return jsonResp([
          {
            id: 300,
            meioExpedicao: { codigo: 'C', descricao: 'Correios', tipoExpedicao: { codigo: 'F' } },
          },
        ]);
      }
      if (req.path === '/pje-comum-api/api/expedientesmateria/300') {
        return jsonResp([{ id: 400, tipoPrazo: 'DIAS_UTEIS', bloqueiaPrazo: false }]);
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/comunicacoesprocessuais') {
        return new Response(null, { status: 204 });
      }
      return jsonResp({});
    });

    const res = await executarComunicacaoPec(
      {
        idProcesso: 123456,
        modelo: 'Intimacao Padrao',
        tipo: 'Intimação',
        subtipo: 'Intimação',
        prazo: 5,
      },
      client,
    );

    expect(res.ok).toBe(true);
    expect(res.httpStatus).toBe(204);
    expect(res.quantidade).toBe(1);
    expect(res.minutasReaproveitadas).toBe(1);
    expect(res.destinatario).toBe('Empresa Exemplo Ltda');
    expect(res.urlConferencia).toBe('/pjekz/processo/123456/comunicacoesprocessuais/minutas');

    const postExp = chamadas.find(
      (c) => c.method === 'POST' && c.path === '/pje-comum-api/api/comunicacoesprocessuais',
    );
    const expPayload = (
      postExp?.jsonBody as {
        expedientes: Array<{
          id?: number;
          expedienteParteProcessual: { idProcessoParteExpediente?: number; idProcessoParteExpedienteEndereco?: number };
          documentoProcessualPDF: { id?: number; version?: number };
          anexosPdf: unknown[];
        }>;
      }
    ).expedientes[0]!;

    expect(expPayload.id).toBe(7001);
    expect(expPayload.expedienteParteProcessual.idProcessoParteExpediente).toBe(7101);
    expect(expPayload.expedienteParteProcessual.idProcessoParteExpedienteEndereco).toBe(7201);
    expect(expPayload.documentoProcessualPDF.id).toBe(7301);
    expect(expPayload.documentoProcessualPDF.version).toBe(2);
    expect(expPayload.anexosPdf).toEqual([{ id: 99 }]);
  });
});

describe('variados.ts — encerrarSobrestamento + limparGigsPorUsuario + fecharPrazosAbertos', () => {
  it('encerrarSobrestamento NÃO cria GIGS quando movimento "Reativado o processo" aparece hoje', async () => {
    const dataRef = new Date('2026-06-15T12:00:00Z');
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/processos/id/123456/tarefas') {
        return jsonResp([{ idTarefa: 333, nomeTarefa: 'Sobrestamento' }]);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/timeline') {
        return jsonResp([
          { id: 1, titulo: 'Reativado o processo', data: '2026-06-15T11:59:00Z' },
        ]);
      }
      return jsonResp({ ok: true });
    });

    const res = await encerrarSobrestamento(
      123456,
      { atrasoReverificacaoMs: 0, dataReferencia: dataRef },
      client,
    );

    expect(res.encerrado).toBe(true);
    expect(res.movimentoReativadoEncontrado).toBe(true);
    expect(res.gigsFallbackCriado).toBe(false);
    expect(res.escoposRefresh).toEqual(['tarefa', 'timeline']);
    expect(chamadas.some((c) => c.path === '/pje-gigs-api/api/atividade')).toBe(false);
  });

  it('encerrarSobrestamento cria GIGS fallback prazo -1 quando movimento "Reativado o processo" está ausente', async () => {
    const dataRef = new Date('2026-06-15T12:00:00Z');
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/processos/id/123456/tarefas') {
        return jsonResp([{ idTarefa: 333, nomeTarefa: 'Sobrestamento' }]);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456/timeline') {
        // Movimento antigo (de outro dia) — não conta como reativação de hoje
        return jsonResp([
          { id: 1, titulo: 'Reativado o processo', data: '2025-01-10T10:00:00Z' },
        ]);
      }
      if (req.path === '/pje-comum-api/api/processos/id/123456') {
        return jsonResp({ id: 123456, orgaoJulgador: { id: 88 } });
      }
      if (req.path === '/pje-gigs-api/api/tiposatividades') {
        return jsonResp([{ id: 7, descricao: 'Prazo' }]);
      }
      if (req.method === 'POST' && req.path === '/pje-gigs-api/api/atividade') {
        return jsonResp({ id: 9901, dataPrazo: '2026-06-15' });
      }
      return jsonResp({ ok: true });
    });

    const res = await encerrarSobrestamento(
      123456,
      { atrasoReverificacaoMs: 0, dataReferencia: dataRef },
      client,
    );

    expect(res.encerrado).toBe(true);
    expect(res.movimentoReativadoEncontrado).toBe(false);
    expect(res.gigsFallbackCriado).toBe(true);
    expect(res.idGigsFallback).toBe(9901);
    expect(res.escoposRefresh).toEqual(['tarefa', 'timeline', 'gigsAtividades']);

    const postGigs = chamadas.find(
      (c) => c.method === 'POST' && c.path === '/pje-gigs-api/api/atividade',
    );
    expect(postGigs?.jsonBody).toMatchObject({
      idProcesso: 123456,
      tipoAtividade: { id: 7 },
      observacao: GIGS_REATIVADO_FALTANTE_OBS,
      dataPrazo: '2026-06-15',
      dataInicioPrazo: '2026-06-15',
      idOrgaoJulgador: 88,
    });
  });

  it('limparGigsPorUsuario usa parâmetro usuario (sem hardcode) e fecharPrazosAbertos envia PATCH com IDs abertos', async () => {
    const dataRef = new Date('2026-06-15T12:00:00Z');
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path.endsWith('/usuariosresponsaveis/processo/123456')) {
        return jsonResp([{ id: 12 }]);
      }
      if (req.path.endsWith('/atividade/processo/123456')) {
        return jsonResp([
          { id: 1, descricao: 'usuario_teste prazo vencido', dataPrazo: '2026-06-10' },
          { id: 2, descricao: 'usuario_teste prazo futuro', dataPrazo: '2026-06-25' },
          { id: 3, descricao: 'xs1 manter exclusao mesmo futuro', dataPrazo: '2026-06-30' },
          { id: 4, descricao: 'outro servidor vencido', dataPrazo: '2026-06-01' },
        ]);
      }
      if (req.path.endsWith('/comentario/processo/123456')) {
        return jsonResp([
          { id: 21, descricao: 'Nota usuario_teste' },
          { id: 22, descricao: 'Comentário geral' },
        ]);
      }
      if (req.path.endsWith('/etiquetas')) {
        return jsonResp([
          { id: 31, nome: 'Domicílio Eletrônico' },
          { id: 32, nome: 'Urgente' },
        ]);
      }
      if (req.path.endsWith('/expedientes')) {
        return jsonResp({
          resultado: [
            { id: 501, fechado: false, situacao: 'ABERTO' },
            { id: 502, fechado: true, situacao: 'FECHADO' },
          ],
        });
      }
      return jsonResp({ ok: true });
    });

    const limpo = await limparGigsPorUsuario(123456, 'usuario_teste', client, {
      dataReferencia: dataRef,
    });
    expect(limpo.usuarioFiltro).toBe('usuario_teste');
    expect(limpo.respLimpo).toBe(true);
    expect(limpo.removedAtiv).toBe(2); // ids 1 e 3
    expect(limpo.removedComent).toBe(1); // id 21
    expect(limpo.removedChips).toBe(1); // id 31

    const fech = await fecharPrazosAbertos(123456, client);
    expect(fech.fechados).toBe(1);
    expect(fech.ids).toEqual([501]);
    const patchExp = chamadas.find((c) => c.path.endsWith('/expedientes/fechamentos'));
    expect(patchExp?.method).toBe('PATCH');
    expect(patchExp?.jsonBody).toEqual([501]);
  });

  it('prepararRemessaSegundoGrau cancela audiência marcada, fecha expedientes abertos, movimenta para Remeter ao 2o Grau e retorna URL da tarefa', async () => {
    let jaTransitou = false;
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/processos/id/8771181/audiencias') {
        return jsonResp([
          { id: 7001, status: 'DESIGNADA' },
          { id: 7002, status: 'CANCELADA' },
          { id: 7003, status: 'REALIZADA' },
        ]);
      }
      if (req.path === '/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento') {
        return jsonResp({ ok: true });
      }
      if (req.path === '/pje-comum-api/api/processos/id/8771181/expedientes') {
        return jsonResp({
          resultado: [
            { id: 102296679, fechado: false, situacao: 'ABERTO' },
            { id: 102296680, fechado: false, situacao: 'ABERTO' },
            { id: 102296681, fechado: true, situacao: 'FECHADO' },
          ],
        });
      }
      if (req.path === '/pje-comum-api/api/processos/id/8771181/expedientes/fechamentos') {
        return jsonResp({ ok: true });
      }
      if (req.path === '/pje-comum-api/api/processos/id/8771181/tarefas') {
        return jsonResp([
          jaTransitou
            ? {
                idTarefa: 199,
                nomeTarefa: 'Remeter ao 2o Grau',
                caminhoRecursoTarefa: '/pjekz/processo/8771181/tarefa/199/remessa',
              }
            : { idTarefa: 500, nomeTarefa: 'Análise' },
        ]);
      }
      if (req.method === 'GET' && req.path === '/pje-comum-api/api/processos/id/8771181/tarefas/500/transicoes') {
        return jsonResp([
          { nomeTransicaoDestino: 'Remeter ao 2o Grau', transicaoDisponivel: true },
        ]);
      }
      if (req.method === 'PUT' && req.path === '/pje-comum-api/api/processos/id/8771181/tarefas/500/') {
        return jsonResp({ idProcesso: 8771181, bloqueado: false });
      }
      if (req.method === 'POST' && req.path === '/pje-comum-api/api/processos/id/8771181/tarefas/500/transicoes') {
        jaTransitou = true;
        return jsonResp({
          idProcesso: 8771181,
          idTarefa: 199,
          nomeTarefa: 'Remeter ao 2o Grau',
          caminhoRecursoTarefa: '/pjekz/processo/8771181/tarefa/199/remessa',
        });
      }
      return jsonResp({ ok: true });
    });

    const res = await prepararRemessaSegundoGrau(8771181, client, 'https://pje.trt2.jus.br');

    expect(res.ok).toBe(true);
    expect(res.audienciasCanceladas).toBe(1);
    expect(res.idsAudiencias).toEqual([7001]);
    expect(res.expedientesFechados).toBe(2);
    expect(res.idsExpedientes).toEqual([102296679, 102296680]);
    expect(res.movimentado).toBe(true);
    expect(res.idTarefaRemessa).toBe(199);
    expect(res.urlConferencia).toBe('https://pje.trt2.jus.br/pjekz/processo/8771181/tarefa/199/remessa');

    const patchAud = chamadas.find(
      (c) => c.method === 'PATCH' && c.path === '/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento',
    );
    expect(patchAud?.jsonBody).toEqual([7001]);

    const patchExp = chamadas.find(
      (c) => c.method === 'PATCH' && c.path === '/pje-comum-api/api/processos/id/8771181/expedientes/fechamentos',
    );
    expect(patchExp?.jsonBody).toEqual([102296679, 102296680]);

    const postTrans = chamadas.find(
      (c) => c.method === 'POST' && c.path === '/pje-comum-api/api/processos/id/8771181/tarefas/500/transicoes',
    );
    expect(postTrans?.jsonBody).toMatchObject({
      idProcesso: 8771181,
      idTarefaOrigem: 500,
      nomeTransicaoDestino: 'Remeter ao 2o Grau',
    });
  });
});

describe('pipeline.ts — planejarOndas e executarPipelineOndas puros', () => {
  it('planejarOndas agrupa ações seguras em paralelo e respeita conflitos jBPM / barreiras', () => {
    const fila: PassoPipeline[] = [
      { categoria: 'autogigs', cfg: { nm_botao: 'GIGS 1', tipo: 'prazo' } },
      { categoria: 'anexar', cfg: { nm_botao: 'Certidão' } },
      { categoria: 'comunicacao', cfg: { nm_botao: 'PEC Réu' } },
      { categoria: 'movimento', cfg: { nm_botao: 'Ir Análise' } }, // conflita com comunicacao -> onda 2
      { categoria: 'despacho', cfg: { nm_botao: 'Despacho' } }, // conflita jBPM com movimento -> onda 3
      { categoria: 'variados', cfg: { nm_botao: 'Atualizar Página' } }, // barreira -> onda 4
    ];

    const ondas = planejarOndas(fila);
    expect(ondas).toHaveLength(4);
    expect(ondas[0]?.map((i) => i.passo.categoria)).toEqual(['autogigs', 'anexar', 'comunicacao']);
    expect(ondas[1]?.map((i) => i.passo.categoria)).toEqual(['movimento']);
    expect(ondas[2]?.map((i) => i.passo.categoria)).toEqual(['despacho']);
    expect(ondas[3]?.map((i) => i.passo.categoria)).toEqual(['variados']);
  });

  it('expandirFilaVinculos evita loops e executarPipelineOndas agrega escoposRefresh e urlConferenciaFinal sem DOM', async () => {
    const catalogo: CatalogoPipeline = {
      grupos: [
        {
          id: 'despacho',
          itens: [
            {
              nm_botao: 'Desp Principal',
              acaoTipo: 'despacho',
              vinculo: 'autogigs|Prazo 5d, movimento|Enviar Analise',
            },
          ],
        },
        {
          id: 'autogigs',
          itens: [
            {
              nm_botao: 'Prazo 5d',
              acaoTipo: 'autogigs',
              tipo: 'prazo',
              vinculo: 'despacho|Desp Principal', // ciclo deve ser ignorado
            },
          ],
        },
        {
          id: 'movimento',
          itens: [{ nm_botao: 'Enviar Analise', acaoTipo: 'movimento' }],
        },
      ],
    };

    const fila = expandirFilaVinculos('despacho', catalogo.grupos![0]!.itens![0]!, catalogo);
    expect(fila.map((p) => p.cfg.nm_botao)).toEqual([
      'Desp Principal',
      'Prazo 5d',
      'Enviar Analise',
    ]);

    const ordemExec: string[] = [];
    const out = await executarPipelineOndas({
      idProcesso: 123456,
      categoria: 'despacho',
      cfg: catalogo.grupos![0]!.itens![0]!,
      catalogo,
      executor: async (passo) => {
        const nome = String(passo.cfg.nm_botao ?? '');
        ordemExec.push(nome);
        if (passo.categoria === 'despacho') {
          return {
            ok: true,
            urlConferencia: '/pjekz/processo/123456/tarefa/503/minutar',
          };
        }
        return { ok: true };
      },
    });

    expect(out.resultados).toHaveLength(3);
    expect(out.ondas).toHaveLength(2); // Onda 1: Desp + Prazo; Onda 2: Movimento
    expect(ordemExec).toEqual(['Desp Principal', 'Prazo 5d', 'Enviar Analise']);
    expect(out.escoposRefresh).toEqual(['timeline', 'tarefa', 'gigsAtividades']);
    // Movimento após despacho limpa urlConferenciaFinal da minuta anterior
    expect(out.urlConferenciaFinal).toBeNull();
  });
});

describe('Anexar (tipo Certidão + auto-assinatura) e Limpar Petições na timeline', () => {
  it('resolve tipo de documento na minuta A priorizando match exato e Certidão', () => {
    const pool = [
      { tipo: { id: 10, nomeTipoProcessoDocumento: 'Certidão de Objeto e Pé' } },
      { tipo: { id: 73, nomeTipoProcessoDocumento: 'Certidão' } },
      { tipo: { id: 88, nomeTipoProcessoDocumento: 'Planilha de Atualização de Cálculos' } },
    ];
    expect(resolverTipoDocumentoMinutaA(pool, 'Certidão')?.id).toBe(73);
    expect(resolverTipoDocumentoMinutaA(pool, '')?.id).toBe(73);
    expect(resolverTipoDocumentoMinutaA(pool, 'Planilha de a')?.id).toBe(88);
    expect(resolverTipoDocumentoMinutaA(pool, 'Tipo Inexistente')?.id).toBe(73);
  });

  it('dispara clique automático no botão Assinar documento(s) quando há assinatura pendente', async () => {
    const doc = document.implementation.createHTMLDocument('Anexar');
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Assinar documento(s)';
    const onClick = vi.fn();
    btn.addEventListener('click', onClick);
    doc.body.appendChild(btn);

    marcarAutoAssinaturaAnexar(456789, 999);
    const disparado = vi.fn();
    const stop = iniciarAutoAssinaturaAnexarNaPagina({
      idProcesso: 456789,
      doc,
      search: '?robopje_assinar=1',
      atrasoCliqueMs: 10,
      onDisparado: disparado,
    });

    await vi.waitFor(() => {
      expect(onClick).toHaveBeenCalledTimes(1);
      expect(disparado).toHaveBeenCalledTimes(1);
    });
    stop();
  });

  it('injeta botão separado "Limpar Petição" apenas nas petições do escaninho e remove EXCLUSIVAMENTE a petição clicada', async () => {
    const doc = document.implementation.createHTMLDocument('Detalhe');
    doc.body.innerHTML = `
      <ul>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_111111">Despacho de mero expediente</a>
        </li>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_222222">Petição de Manifestação</a>
        </li>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_333333">Petição de Juntada de Documentos</a>
        </li>
      </ul>
    `;

    const patchCalls: unknown[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        if (u.pathname.endsWith('/escaninhos/documentos') && init?.method === 'PATCH') {
          patchCalls.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const onLimpeza = vi.fn();
    const qtd = injetarBotoesLimparPeticoesNaTimelineDom({
      idProcesso: 9001,
      peticoesProcesso: [
        {
          idProcesso: 9001,
          idDocumento: 222222,
          numeroProcesso: '0000001-00.2025.5.02.0001',
          tipoPeticao: 'Petição',
          descricao: 'Manifestação',
        },
        {
          idProcesso: 9001,
          idDocumento: 333333,
          numeroProcesso: '0000001-00.2025.5.02.0001',
          tipoPeticao: 'Petição',
          descricao: 'Juntada de Documentos',
        },
      ],
      client,
      doc,
      onLimpezaExecutada: onLimpeza,
    });

    expect(qtd).toBe(2);
    const botoes = doc.querySelectorAll<HTMLButtonElement>('[data-role="robopje-btn-limpar-peticao"]');
    expect(botoes).toHaveLength(2);
    expect(botoes[0]!.dataset.idDocumento).toBe('222222');
    expect(botoes[1]!.dataset.idDocumento).toBe('333333');

    // Clicar no botão da 1ª petição envia PATCH SOMENTE para [222222] e mantém a 2ª intacta
    botoes[0]!.click();
    await vi.waitFor(() => {
      expect(patchCalls).toEqual([[222222]]);
      expect(onLimpeza).toHaveBeenCalledTimes(1);
    });
    expect(botoes[1]!.disabled).toBe(false);
    expect(botoes[1]!.textContent).toContain('Limpar Petição');
  });

  it('injeta botão individual "Limpar Mandado" na timeline e remove SOMENTE o mandado clicado via API', async () => {
    const doc = document.implementation.createHTMLDocument('Detalhe');
    doc.body.innerHTML = `
      <ul>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_506516846">Certidão de devolução de ordem de pesquisa patrimonial</a>
        </li>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_506516847">Certidão de Oficial de Justiça</a>
        </li>
        <li class="tl-item-container">
          <a class="tl-documento" id="doc_777777777">Despacho de mero expediente</a>
        </li>
      </ul>
    `;

    const patchCalls: unknown[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        if (u.pathname.endsWith('/escaninhos/documentos') && init?.method === 'PATCH') {
          patchCalls.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const onLimpeza = vi.fn();
    const qtd = injetarBotoesLimparMandadosNaTimelineDom({
      idProcesso: 1001,
      mandadosProcesso: [
        {
          idDocumento: 506516846,
          idProcesso: 1001,
          numeroProcesso: '1000131-79.2015.5.02.0703',
          tipoDocumento: 'Certidão',
          descricao: 'Certidão de devolução de ordem de pesquisa patrimonial',
          tarefa: 'Cumprimento de Providências',
          dataJuntada: '',
        },
        {
          idDocumento: 506516847,
          idProcesso: 1001,
          numeroProcesso: '1000131-79.2015.5.02.0703',
          tipoDocumento: 'Certidão',
          descricao: 'Certidão de Oficial de Justiça',
          tarefa: 'Cumprimento de Providências',
          dataJuntada: '',
        },
      ],
      client,
      doc,
      onLimpezaExecutada: onLimpeza,
    });

    expect(qtd).toBe(2);
    const botoes = doc.querySelectorAll<HTMLButtonElement>('[data-role="robopje-btn-limpar-mandado"]');
    expect(botoes).toHaveLength(2);
    expect(botoes[0]!.dataset.idDocumento).toBe('506516846');
    expect(botoes[1]!.dataset.idDocumento).toBe('506516847');

    botoes[0]!.click();
    await vi.waitFor(() => {
      expect(patchCalls).toEqual([[506516846]]);
      expect(onLimpeza).toHaveBeenCalledTimes(1);
    });
    expect(botoes[1]!.disabled).toBe(false);
  });

  it('injeta botão 🧹 individual nas linhas do escaninho de documentos internos e remove pelo idDocumento', async () => {
    const doc = document.implementation.createHTMLDocument('Escaninho mandados');
    doc.body.innerHTML = `
      <table>
        <tbody>
          <tr class="tr-class">
            <td><pje-descricao-processo><a>1000131-79.2015.5.02.0703</a></pje-descricao-processo></td>
            <td><a mattooltip="Visualizar documento" target="_blank">Certidão de devolução de ordem de pesquisa patrimonial</a></td>
            <td>
              <button
                mattooltip="Remover documento"
                name="Remover documento do processo 1000131-79.2015.5.02.0703"
                aria-label="Remover documento Certidão de devolução de ordem de pesquisa patrimonial do escaninho do processo 1000131-79.2015.5.02.0703"
              ></button>
            </td>
          </tr>
        </tbody>
      </table>
    `;

    const patchCalls: unknown[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        if (u.pathname.endsWith('/escaninhos/documentos') && init?.method === 'PATCH') {
          patchCalls.push(JSON.parse(String(init.body)));
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const onLimpeza = vi.fn();
    const qtd = injetarBotoesLimparMandadosNaPaginaDom({
      mandados: [
        {
          idDocumento: 506516846,
          idProcesso: 381445,
          numeroProcesso: '1000131-79.2015.5.02.0703',
          tipoDocumento: 'Certidão',
          descricao: 'Certidão de devolução de ordem de pesquisa patrimonial',
          tarefa: 'Cumprimento de Providências',
          dataJuntada: '',
        },
      ],
      client,
      doc,
      onLimpezaExecutada: onLimpeza,
    });

    expect(qtd).toBe(1);
    const botoes = doc.querySelectorAll<HTMLButtonElement>('[data-role="robopje-btn-limpar-mandado-pagina"]');
    expect(botoes).toHaveLength(1);
    expect(botoes[0]!.dataset.idDocumento).toBe('506516846');

    botoes[0]!.click();
    await vi.waitFor(() => {
      expect(patchCalls).toEqual([[506516846]]);
      expect(onLimpeza).toHaveBeenCalledTimes(1);
    });
  });

  it('consulta escaninho filtrado por numeroProcesso em 1 chamada e cai para fallback paginado (>2.000 petições) se o servidor ignorar o filtro', async () => {
    const urlsChamadas: string[] = [];
    const clientFiltrado = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        urlsChamadas.push(u.pathname + u.search);
        if (u.pathname.endsWith('/escaninhos/peticoesjuntadas')) {
          expect(u.searchParams.get('numeroProcesso')).toBe('0000001-00.2025.5.02.0001');
          return new Response(
            JSON.stringify({
              qtdPaginas: 1,
              totalRegistros: 1,
              resultado: [{ idProcesso: 7777, idDocumento: 88888, nomeTipoProcessoDocumento: 'Petição' }],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res1 = await listarPeticoesEscaninhoDoProcessoApi(7777, clientFiltrado, {
      numeroProcesso: '0000001-00.2025.5.02.0001',
    });
    expect(res1.usouFiltroServidor).toBe(true);
    expect(res1.peticoes.map((p) => p.idDocumento)).toEqual([88888]);
    expect(urlsChamadas).toHaveLength(1);

    // Simula regional que ignora `numeroProcesso` e tem 5 páginas (2.500 petições), com alvo na página 5
    const clientSemFiltro = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        if (u.pathname.endsWith('/escaninhos/peticoesjuntadas')) {
          const pg = Number(u.searchParams.get('pagina') ?? '1');
          const resultado =
            pg === 5
              ? [{ idProcesso: 7777, idDocumento: 99999, nomeTipoProcessoDocumento: 'Manifestação' }]
              : [{ idProcesso: 1000 + pg, idDocumento: 5000 + pg, nomeTipoProcessoDocumento: 'Petição' }];
          return new Response(
            JSON.stringify({ qtdPaginas: 5, totalRegistros: 2500, resultado }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res2 = await listarPeticoesEscaninhoDoProcessoApi(7777, clientSemFiltro, {
      numeroProcesso: '0000001-00.2025.5.02.0001',
    });
    expect(res2.usouFiltroServidor).toBe(false);
    expect(res2.peticoes.map((p) => p.idDocumento)).toEqual([99999]);
  });
});

describe('PEC — adiamento de Aguardando Prazo quando assinar != true e listener em /minutas', () => {
  it('adia Movimento "Aguardando Prazo" após comunicação sem assinar=true e abre /minutas', async () => {
    const idProc = 771001;
    limparMovimentoPosAssinaturaPec(idProc);

    const catalogo: CatalogoPipeline = {
      grupos: [
        {
          id: 'comunicacao',
          itens: [
            {
              nm_botao: 'DecSigilosa',
              acaoTipo: 'comunicacao',
              comandosEspeciais: '[ativo:sim;passivo:não;assinar:não;]',
              abrirConferencia: 'nao',
              vinculo: 'Movimento|ag pz-,AutoGigs|Carta',
            },
          ],
        },
        {
          id: 'movimento',
          itens: [{ nm_botao: 'ag pz-', acaoTipo: 'movimento', destino: 'Aguardando Prazo' }],
        },
        {
          id: 'autogigs',
          itens: [{ nm_botao: 'Carta', acaoTipo: 'autogigs', tipo: 'prazo' }],
        },
      ],
    };

    const passosExecutados: string[] = [];
    const out = await executarPipelineOndas({
      idProcesso: idProc,
      categoria: 'comunicacao',
      cfg: catalogo.grupos![0]!.itens![0]!,
      catalogo,
      executor: async (passo) => {
        passosExecutados.push(`${passo.categoria}:${String(passo.cfg.nm_botao)}`);
        if (passo.categoria === 'comunicacao') {
          return { ok: true, quantidade: 2, urlConferencia: null };
        }
        return { ok: true };
      },
    });

    // Movimento Aguardando Prazo NÃO pode rodar diretamente; AutoGigs roda normal
    expect(passosExecutados).toEqual(['comunicacao:DecSigilosa', 'autogigs:Carta']);
    expect(out.movimentosAdiadosPosAssinatura).toEqual(['Aguardando Prazo']);
    expect(out.urlConferenciaFinal).toContain(`/pjekz/processo/${idProc}/comunicacoesprocessuais/minutas`);

    const pend = obterMovimentoPosAssinaturaPec(idProc);
    expect(pend).not.toBeNull();
    expect(pend?.destino).toBe('Aguardando Prazo');
    expect(pend?.quantidadeMinutas).toBe(2);

    limparMovimentoPosAssinaturaPec(idProc);
  });

  it('executa Movimento "Aguardando Prazo" diretamente quando assinar=true na comunicação', async () => {
    const idProc = 771002;
    limparMovimentoPosAssinaturaPec(idProc);

    const catalogo: CatalogoPipeline = {
      grupos: [
        {
          id: 'comunicacao',
          itens: [
            {
              nm_botao: 'Emolumentos',
              acaoTipo: 'comunicacao',
              comandosEspeciais: '[ativo:não;passivo:sim;assinar:sim;]',
              vinculo: 'Movimento|ag pz-',
            },
          ],
        },
        {
          id: 'movimento',
          itens: [{ nm_botao: 'ag pz-', acaoTipo: 'movimento', destino: 'Aguardando Prazo' }],
        },
      ],
    };

    const passosExecutados: string[] = [];
    const out = await executarPipelineOndas({
      idProcesso: idProc,
      categoria: 'comunicacao',
      cfg: catalogo.grupos![0]!.itens![0]!,
      catalogo,
      executor: async (passo) => {
        passosExecutados.push(`${passo.categoria}:${String(passo.cfg.nm_botao)}`);
        return { ok: true };
      },
    });

    expect(passosExecutados).toEqual(['comunicacao:Emolumentos', 'movimento:ag pz-']);
    expect(out.movimentosAdiadosPosAssinatura).toBeUndefined();
    expect(obterMovimentoPosAssinaturaPec(idProc)).toBeNull();
  });

  it('listener em /minutas detecta assinatura via snackbar, faz retry se jBPM atrasar e executa Aguardando Prazo', async () => {
    const idProc = 771003;
    limparMovimentoPosAssinaturaPec(idProc);
    agendarMovimentoPosAssinaturaPec({
      idProcesso: idProc,
      destino: 'Aguardando Prazo',
      nomeAcao: 'DecSigilosa',
    });

    let tentativasTransicoes = 0;
    const transicoesExecutadas: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas`) && method === 'GET') {
          return new Response(JSON.stringify([{ idTarefa: 500, nomeTarefa: 'Análise' }]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas/500/transicoes`) && method === 'GET') {
          tentativasTransicoes++;
          // 1ª tentativa ainda não liberou no backend; 2ª já liberou após assinatura
          const disponivel = tentativasTransicoes >= 2;
          return new Response(
            JSON.stringify([
              { nomeTransicaoDestino: 'Aguardando prazo', transicaoDisponivel: disponivel },
            ]),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas/500/transicoes`) && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { nomeTransicaoDestino?: string };
          transicoesExecutadas.push(String(body.nomeTransicaoDestino ?? ''));
          return new Response(JSON.stringify({ idTarefa: 510, nomeTarefa: 'Aguardando prazo' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const doc = document.implementation.createHTMLDocument('Minutas');
    doc.body.innerHTML = `<pje-pec-tabela-destinatarios><table><tbody class="cdk-drop-list"><tr class="cdk-drag"><td>Réu</td></tr></tbody></table></pje-pec-tabela-destinatarios>`;

    const onMovido = vi.fn();
    const onErro = vi.fn();
    const stop = iniciarListenerMovimentoPosAssinaturaPec({
      idProcesso: idProc,
      client,
      doc,
      intervaloMs: 20,
      atrasoPosAssinaturaMs: 0,
      intervaloRetryMs: 10,
      maxTentativasMovimento: 3,
      onMovido,
      onErro,
    });

    // Snackbar de salvamento NÃO deve disparar a movimentação
    const snackSalvo = doc.createElement('simple-snack-bar');
    snackSalvo.textContent = 'Expediente salvo com sucesso';
    doc.body.appendChild(snackSalvo);
    await new Promise((r) => setTimeout(r, 40));
    expect(onMovido).not.toHaveBeenCalled();

    // Snackbar de assinatura concluída DEVE disparar a movimentação
    snackSalvo.remove();
    const snackAssinado = doc.createElement('simple-snack-bar');
    snackAssinado.textContent = 'Ato(s) assinado(s) com sucesso.';
    doc.body.appendChild(snackAssinado);

    await vi.waitFor(() => {
      expect(onMovido).toHaveBeenCalledTimes(1);
    });
    expect(onErro).not.toHaveBeenCalled();
    expect(transicoesExecutadas).toEqual(['Aguardando prazo']);
    expect(obterMovimentoPosAssinaturaPec(idProc)).toBeNull();
    stop();
  });

  it('listener em /minutas detecta clique em "Assinar ato(s)" + lista vazia e ignora exclusão sem assinatura', async () => {
    const idProc = 771004;
    limparMovimentoPosAssinaturaPec(idProc);
    agendarMovimentoPosAssinaturaPec({
      idProcesso: idProc,
      destino: 'Aguardando Prazo',
    });

    const transicoesExecutadas: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        const u = new URL(typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas`) && method === 'GET') {
          return new Response(JSON.stringify([{ idTarefa: 500, nomeTarefa: 'Análise' }]), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas/500/transicoes`) && method === 'GET') {
          return new Response(
            JSON.stringify([{ nomeTransicaoDestino: 'Aguardando prazo', transicaoDisponivel: true }]),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        if (u.pathname.endsWith(`/processos/id/${idProc}/tarefas/500/transicoes`) && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { nomeTransicaoDestino?: string };
          transicoesExecutadas.push(String(body.nomeTransicaoDestino ?? ''));
          return new Response(JSON.stringify({ idTarefa: 510, nomeTarefa: 'Aguardando prazo' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }) as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const doc = document.implementation.createHTMLDocument('Minutas');
    doc.body.innerHTML = `
      <pje-pec-tabela-destinatarios>
        <table><tbody class="cdk-drop-list"><tr class="cdk-drag"><td>Réu</td></tr></tbody></table>
        <button type="button" aria-label="Excluir expediente">Excluir</button>
        <button type="button" aria-label="Assinar ato(s)">Assinar</button>
      </pje-pec-tabela-destinatarios>
    `;

    const onMovido = vi.fn();
    const stop = iniciarListenerMovimentoPosAssinaturaPec({
      idProcesso: idProc,
      client,
      doc,
      intervaloMs: 20,
      atrasoPosAssinaturaMs: 0,
      onMovido,
    });

    // Excluir sem clicar em Assinar NÃO pode movimentar
    doc.querySelector<HTMLButtonElement>('button[aria-label="Excluir expediente"]')!.click();
    doc.querySelector('tbody.cdk-drop-list')!.innerHTML = '';
    await new Promise((r) => setTimeout(r, 50));
    expect(onMovido).not.toHaveBeenCalled();

    // Reinsere minuta, clica em Assinar ato(s) e lista esvazia -> DEVE movimentar
    doc.querySelector('tbody.cdk-drop-list')!.innerHTML = '<tr class="cdk-drag"><td>Réu</td></tr>';
    doc.querySelector<HTMLButtonElement>('button[aria-label="Assinar ato(s)"]')!.click();
    doc.querySelector('tbody.cdk-drop-list')!.innerHTML = '';
    const vazio = doc.createElement('span');
    vazio.textContent = 'Não há expedientes sendo confeccionados';
    doc.body.appendChild(vazio);

    await vi.waitFor(() => {
      expect(onMovido).toHaveBeenCalledTimes(1);
    });
    expect(transicoesExecutadas).toEqual(['Aguardando prazo']);
    stop();
  });

  it('executarDespacho com diretoNoEditor adiciona apenas o corpo sem conclusão na sequência do editor aberto (DOM) e faz fallback para minuta existente (API)', async () => {
    const idProc = 777111;
    let htmlPutSalvo = '';
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([{ id: 901, titulo: 'xteim', nodoPasta: false }]);
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/901/corpo') {
        return jsonResp({
          conteudo: '<p>CONCLUSÃO</p><p>Vistos, etc.</p><p>Defiro a teimosinha pelo prazo de 30 dias.</p>',
        });
      }
      if (req.path === `/pje-comum-api/api/processos/id/${idProc}/documentos/minuta/M/metadados`) {
        return jsonResp({ id: 5501, version: 3, sigiloso: false, estruturaDocumento: { id: 12 } });
      }
      if (req.path.includes(`/processos/id/${idProc}/documentos/minuta/M/template`)) {
        return jsonResp({
          version: 3,
          topicos: [{ id: 1, somenteLeitura: false, conteudo: '<p>Vistos.</p><p>Texto anterior da minuta.</p>' }],
        });
      }
      if (req.method === 'PUT' && req.path === `/pje-comum-api/api/processos/id/${idProc}/documentos/minuta/5501`) {
        const body = req.jsonBody as { topicos?: Array<{ conteudo?: string }> };
        htmlPutSalvo = String(body.topicos?.[0]?.conteudo ?? '');
        return jsonResp({ ok: true });
      }
      return jsonResp({});
    });

    // Cenário 1: editor CKEditor aberto no DOM
    let dadosEditor = '<p>Vistos.</p><p>Minuta já pronta.</p>';
    const ed = document.createElement('div');
    ed.className = 'ck-editor__editable';
    ed.setAttribute('contenteditable', 'true');
    (ed as HTMLElement & { ckeditorInstance?: { getData: () => string; setData: (d: string) => void } }).ckeditorInstance = {
      getData: () => dadosEditor,
      setData: (d: string) => {
        dadosEditor = d;
      },
    };
    document.body.appendChild(ed);

    try {
      const resDom = await executarDespacho(
        { idProcesso: idProc, modelo: 'xteim', diretoNoEditor: 'sim' },
        client,
      );
      expect(resDom.ok).toBe(true);
      expect(resDom.diretoNoEditor).toBe('dom');
      expect(dadosEditor).toContain('<p>Vistos.</p>');
      expect(dadosEditor).toContain('1. Minuta já pronta.');
      expect(dadosEditor).toContain('2. Defiro a teimosinha pelo prazo de 30 dias.');
      expect(dadosEditor).not.toContain('CONCLUSÃO');
      // Não deve concluir, nem criar metadados, nem alterar intimações ou movimentos
      expect(chamadas.some((c) => c.path.includes('/tarefas') || c.path.includes('/intimacoes'))).toBe(false);

      // Inserção consecutiva no editor deve manter 1. e 2. e numerar o 3.
      const resDom3 = await executarDespacho(
        { idProcesso: idProc, modelo: 'xteim', diretoNoEditor: 'sim' },
        client,
      );
      expect(resDom3.ok).toBe(true);
      expect(dadosEditor).toContain('1. Minuta já pronta.');
      expect(dadosEditor).toContain('2. Defiro a teimosinha pelo prazo de 30 dias.');
      expect(dadosEditor).toContain('3. Defiro a teimosinha pelo prazo de 30 dias.');
    } finally {
      ed.remove();
    }

    // Cenário 2: sem editor no DOM -> fallback para minuta M já existente via API
    const resApi = await executarDespacho(
      { idProcesso: idProc, modelo: 'xteim', diretoNoEditor: 'sim' },
      client,
    );
    expect(resApi.ok).toBe(true);
    expect(resApi.diretoNoEditor).toBe('api');
    expect(resApi.idDoc).toBe(5501);
    expect(htmlPutSalvo).toContain('<p>Vistos.</p>');
    expect(htmlPutSalvo).toContain('1. Texto anterior da minuta.');
    expect(htmlPutSalvo).toContain('2. Defiro a teimosinha pelo prazo de 30 dias.');
    expect(htmlPutSalvo).not.toContain('CONCLUSÃO');
    expect(chamadas.some((c) => c.path.includes('/intimacoes') || c.path.includes('/tarefas'))).toBe(false);
  });

  it('executarDespacho na janela /processo/{id}/tarefa/*/minutar com conclusão correta apenas preenche o modelo no editor sem lançar novo ato via API', async () => {
    const idProc = 4756145;
    const urlAnterior = window.location.href;
    const { client, chamadas } = criarClienteMock((req) => {
      if (req.path === '/pje-comum-api/api/modelosdocumentos/pastas/raiz') {
        return jsonResp([
          { id: 910, titulo: 'mod_despacho', nodoPasta: false },
          { id: 911, titulo: 'mod_sobrest', nodoPasta: false },
        ]);
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/910/corpo') {
        return jsonResp({
          conteudo: '<p>CONCLUSÃO</p><p>Vistos.</p><p>Intime-se a reclamada.</p>',
        });
      }
      if (req.path === '/pje-comum-api/api/modelosdocumentos/modelos/911/corpo') {
        return jsonResp({
          conteudo: '<p>Vistos.</p><p>Sobresto o feito por 180 dias.</p>',
        });
      }
      if (req.path === `/pje-comum-api/api/processos/id/${idProc}/tarefas`) {
        return jsonResp([
          { idTarefa: 504, nomeTarefa: 'Elaborar decisão', idTarefaInstancia: 987654 },
        ]);
      }
      return jsonResp({});
    });

    let dadosEditor = '';
    const ed = document.createElement('div');
    ed.className = 'ck-editor__editable';
    ed.setAttribute('contenteditable', 'true');
    (ed as HTMLElement & { ckeditorInstance?: { getData: () => string; setData: (d: string) => void } }).ckeditorInstance = {
      getData: () => dadosEditor,
      setData: (d: string) => {
        dadosEditor = d;
      },
    };
    document.body.appendChild(ed);

    try {
      // 1) URL com tarefa 503 (Despacho) + ação Despacho em editor vazio -> preenche modelo sem chamar /tarefas nem /minuta
      window.history.replaceState({}, '', `/pjekz/processo/${idProc}/tarefa/503/minutar`);
      const resDesp = await executarDespacho(
        { idProcesso: idProc, tipo: 'Despacho', modelo: 'mod_despacho' },
        client,
      );
      expect(resDesp.ok).toBe(true);
      expect(resDesp.diretoNoEditor).toBe('dom');
      expect(resDesp.idTarefa).toBe(503);
      expect(resDesp.urlConferencia).toBeNull();
      expect(dadosEditor).toBe('<p>CONCLUSÃO</p><p>Vistos.</p><p>Intime-se a reclamada.</p>');
      expect(chamadas.some((c) => c.path.includes('/tarefas') || c.path.includes('/minuta'))).toBe(false);

      // 2) Segundo modelo seguido no mesmo editor -> não apaga o primeiro; agrupa e numera (1., 2.)
      chamadas.length = 0;
      window.history.replaceState({}, '', `/pjekz/processo/${idProc}/tarefa/987654/minutar`);
      const resDec = await executarDespacho(
        { idProcesso: idProc, tipo: 'Sobrestamento', modelo: 'mod_sobrest' },
        client,
      );
      expect(resDec.ok).toBe(true);
      expect(resDec.diretoNoEditor).toBe('dom');
      expect(resDec.idTarefa).toBe(504);
      expect(dadosEditor).toBe(
        '<p>CONCLUSÃO</p><p>Vistos.</p>\n<p>1. Intime-se a reclamada.</p>\n<p>2. Sobresto o feito por 180 dias.</p>',
      );
      expect(chamadas.some((c) => (c.method === 'POST' || c.method === 'PUT') && !c.path.includes('/modelosdocumentos/'))).toBe(false);
      expect(chamadas.some((c) => c.path.includes('/minuta'))).toBe(false);

      // 2b) Terceiro modelo seguido no mesmo editor -> preserva 1. e 2. e numera 3.
      const resDec3 = await executarDespacho(
        { idProcesso: idProc, tipo: 'Sobrestamento', modelo: 'mod_despacho' },
        client,
      );
      expect(resDec3.ok).toBe(true);
      expect(dadosEditor).toBe(
        '<p>CONCLUSÃO</p><p>Vistos.</p>\n<p>1. Intime-se a reclamada.</p>\n<p>2. Sobresto o feito por 180 dias.</p>\n<p>3. Intime-se a reclamada.</p>',
      );

      // 3) Conclusão incompatível (tela em 503 Despacho, ação pede Sentença 505) -> não usa editor e segue fluxo API
      chamadas.length = 0;
      window.history.replaceState({}, '', `/pjekz/processo/${idProc}/tarefa/503/minutar`);
      const resIncomp = await executarDespacho(
        { idProcesso: idProc, tipo: 'Sentença', modelo: 'mod_despacho' },
        client,
      );
      expect(resIncomp.diretoNoEditor).toBeUndefined();
      expect(chamadas.some((c) => c.path.includes('/tarefas'))).toBe(true);
      expect(chamadas.some((c) => c.path.includes('/minuta'))).toBe(true);
    } finally {
      ed.remove();
      window.history.replaceState({}, '', urlAnterior);
    }
  });

  it('Ferramentas — Abrir Pauta monta a mesma URL da +PJe (maisPje=true&numero=&rito=&fase=) e migra no catálogo', async () => {
    const { abrirPautaProcesso } = await import('@/pje-api/variados');
    const { criarCatalogoBasicoInstalacao } = await import('@/core/config/catalogo-padrao');

    const abertas: string[] = [];
    const spyOpen = vi.spyOn(window, 'open').mockImplementation((url) => {
      abertas.push(String(url ?? ''));
      return null;
    });

    try {
      const clientMock = {
        request: vi.fn(async () => ({
          data: {
            id: 6927549,
            numero: '1000242-14.2025.5.02.0703',
            classeJudicial: { sigla: 'ATSum' },
            labelFaseProcessual: 'Execução',
          },
        })),
      } as unknown as PjeApiClient;

      // 1) Com idProcesso -> URL completa com numero, rito e fase
      const resComProc = await executarPipelineOndas({
        idProcesso: 6927549,
        categoria: 'ferramentas',
        cfg: { id: 'Abrir Pauta', nm_botao: 'Abrir Pauta', acaoTipo: 'ferramentas' },
        catalogo: { grupos: [] },
        client: clientMock,
        origin: 'https://pje.trt2.jus.br',
      });
      const r0 = resComProc.resultados[0]?.res as unknown as { url: string; numero: string; rito: string; fase: string };
      expect(r0.numero).toBe('1000242-14.2025.5.02.0703');
      expect(r0.rito).toBe('ATSum');
      expect(r0.fase).toBe('Execução');
      expect(r0.url).toBe(
        'https://pje.trt2.jus.br/pjekz/pauta-audiencias?maisPje=true&numero=1000242-14.2025.5.02.0703&rito=ATSum&fase=Execu%C3%A7%C3%A3o',
      );
      expect(abertas).toContain(r0.url);

      // 2) Sem idProcesso (0) -> abre /pjekz/pauta-audiencias simples
      const resSemProc = await abrirPautaProcesso(0, clientMock, 'https://pje.trt2.jus.br');
      expect(resSemProc.url).toBe('https://pje.trt2.jus.br/pjekz/pauta-audiencias');

      // 3) Presente no grupo Ferramentas do catálogo padrão
      const cat = criarCatalogoBasicoInstalacao();
      const ferr = cat.find((g) => g.id === 'ferramentas');
      expect(ferr?.itens.some((it) => it.tipo === 'acao' && it.id === 'ferramentas_abrir_pauta')).toBe(true);
    } finally {
      spyOpen.mockRestore();
    }
  });
});
