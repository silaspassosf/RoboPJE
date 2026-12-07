import { describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import {
  classificarSeriesTeimosinha,
  consultarDetalhesSerie,
  consultarSeriesSisbajud,
  formatarRelatorioSeries,
  normalizarNumeroProcesso20,
  registrarModuloSisbajud,
  SisbajudApiError,
} from '@/modules/sisbajud';
import {
  carregarConveniosArgosApi,
  CONVENIOS_ARGOS_FALLBACK,
  consultarReaproveitamentosArgos,
  criarOrdemArgosApi,
  finalizarDetalheArgosApi,
  limparGigsArgosApi,
  registrarModuloArgos,
} from '@/modules/argos';
import {
  alterarJuizoDigitalAud,
  cancelarAudienciaApi,
  extrairDadosAtaAudiencia,
  listarAudienciasProcesso,
  marcarAudienciaApi,
  obterDiaSemanaAudiencia,
  registrarModuloAud,
} from '@/modules/aud';

function criarRespostaJson(body: unknown, status = 200): Response {
  const texto = status === 204 ? '' : JSON.stringify(body);
  return new Response(texto, {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Módulo SISBAJUD — Séries API-first (100% puro)', () => {
  it('normalizarNumeroProcesso20 remove máscara e garante exatamente 20 dígitos', () => {
    expect(normalizarNumeroProcesso20('0000001-00.2025.5.02.0001')).toBe('00000010020255020001');
    expect(normalizarNumeroProcesso20('100202550200019')).toBe('00000100202550200019');
    expect(() => normalizarNumeroProcesso20('12345')).toThrow(/inválido/i);
  });

  it('consultarSeriesSisbajud envia Authorization Bearer, filtra séries válidas e classifica POSITIVO', async () => {
    const dataRef = new Date('2025-06-20T12:00:00Z');
    const recenteMs = new Date('2025-06-15T00:00:00Z').getTime();
    const antigaMs = new Date('2025-04-01T00:00:00Z').getTime();

    let urlChamada = '';
    let authHeader = '';

    const fetchMock: typeof fetch = async (input, init) => {
      urlChamada = String(input);
      const headers = new Headers(init?.headers);
      authHeader = headers.get('Authorization') ?? '';

      return criarRespostaJson([
        {
          codSerie: 900101,
          tipoSituacaoSerie: 2,
          dataLimite: recenteMs,
          valorBloqueioRealizado: 2500.5,
          valorBloqueioTotal: 10000,
          ordemOriginal: { protocolo: '2025000001', descricaoTipoOrdem: 'Bloqueio' },
        },
        {
          codSerie: 900102,
          tipoSituacaoSerie: 1,
          dataLimite: null,
          valorBloqueioRealizado: 500,
          valorBloqueioTotal: 10000,
          ordemOriginal: { protocolo: '2025000002', descricaoTipoOrdem: 'Teimosinha' },
        },
        {
          codSerie: 900103,
          tipoSituacaoSerie: 2,
          dataLimite: antigaMs,
          valorBloqueioRealizado: 9999,
          valorBloqueioTotal: 10000,
        },
        {
          codSerie: 900104,
          tipoSituacaoSerie: 3, // cancelada/descartada
          dataLimite: recenteMs,
          valorBloqueioRealizado: 800,
          valorBloqueioTotal: 1000,
        },
      ]);
    };

    const resultado = await consultarSeriesSisbajud(
      '0000001-00.2025.5.02.0001',
      'jwt-token-ficticio-123',
      fetchMock,
      { dataReferencia: dataRef },
    );

    expect(urlChamada).toBe('https://sisbajud.pdpj.jus.br/v1/serie?codProcesso=00000010020255020001');
    expect(authHeader).toBe('Bearer jwt-token-ficticio-123');
    expect(resultado.codProcesso).toBe('00000010020255020001');
    expect(resultado.totalBruto).toBe(4);
    expect(resultado.series).toHaveLength(2);
    expect(resultado.series[0]?.idSerie).toBe('900101');
    expect(resultado.series[0]?.situacao).toBe('Encerrada');
    expect(resultado.series[1]?.idSerie).toBe('900102');
    expect(resultado.series[1]?.situacao).toBe('Ativa');
    expect(resultado.classificacao.tipoFluxo).toBe('POSITIVO');
    expect(resultado.classificacao.totalBloqueado).toBeCloseTo(3000.5);
    expect(resultado.classificacao.estrategia?.tipo).toBe('TRANSFERIR_TUDO');
  });

  it('consultarSeriesSisbajud lança SisbajudApiError em HTTP 401/403', async () => {
    const fetchMock: typeof fetch = async () => new Response('Token expirado', { status: 401 });

    await expect(
      consultarSeriesSisbajud('0000001-00.2025.5.02.0001', 'jwt-expirado', fetchMock),
    ).rejects.toBeInstanceOf(SisbajudApiError);
  });

  it('consultarDetalhesSerie consulta /v1/serie/{idSerie} com Bearer e normaliza ordens', async () => {
    let urlChamada = '';
    let authHeader = '';

    const fetchMock: typeof fetch = async (input, init) => {
      urlChamada = String(input);
      authHeader = new Headers(init?.headers).get('Authorization') ?? '';
      return criarRespostaJson({
        codSerie: 900101,
        tipoSituacaoSerie: 2,
        valorBloqueioRealizado: 1500,
        valorBloqueioTotal: 5000,
        ordens: [
          {
            id: 7001,
            protocolo: '20250007001',
            sequencial: 1,
            descricaoSituacao: 'Respondida',
            valorBloqueioRealizado: 1500,
            valorBloqueioTotal: 5000,
          },
        ],
      });
    };

    const detalhes = await consultarDetalhesSerie('900101', 'jwt-token-detalhes', fetchMock);

    expect(urlChamada).toBe('https://sisbajud.pdpj.jus.br/v1/serie/900101');
    expect(authHeader).toBe('Bearer jwt-token-detalhes');
    expect(detalhes.idSerie).toBe('900101');
    expect(detalhes.situacao).toBe('Encerrada');
    expect(detalhes.ordens).toHaveLength(1);
    expect(detalhes.ordens[0]?.protocolo).toBe('20250007001');
    expect(detalhes.ordens[0]?.valorBloqueado).toBe(1500);
  });

  it('classificarSeriesTeimosinha classifica SEM_SERIES, NEGATIVO, DESBLOQUEIO e POSITIVO (parcial e total)', () => {
    expect(classificarSeriesTeimosinha([]).tipoFluxo).toBe('SEM_SERIES');

    const neg = classificarSeriesTeimosinha([{ valorBloqueado: 0, valorBloquear: 5000 }]);
    expect(neg.tipoFluxo).toBe('NEGATIVO');
    expect(neg.estrategia).toBeNull();

    const desbl = classificarSeriesTeimosinha([{ valorBloqueado: 45.2, valorBloquear: 5000 }]);
    expect(desbl.tipoFluxo).toBe('DESBLOQUEIO');
    expect(desbl.estrategia).toBeNull();

    const posTotal = classificarSeriesTeimosinha([{ valorBloqueado: 1200, valorBloquear: 5000 }]);
    expect(posTotal.tipoFluxo).toBe('POSITIVO');
    expect(posTotal.estrategia?.tipo).toBe('TRANSFERIR_TUDO');
    expect(posTotal.estrategia?.excedente).toBe(0);

    const posParcial = classificarSeriesTeimosinha([
      { valorBloqueado: 3500, valorBloquear: 4000 },
      { valorBloqueado: 2000, valorBloquear: 4000 },
    ]);
    expect(posParcial.tipoFluxo).toBe('POSITIVO');
    expect(posParcial.estrategia?.tipo).toBe('TRANSFERIR_PARCIAL');
    expect(posParcial.estrategia?.excedente).toBe(1500);
  });

  it('formatarRelatorioSeries gera HTML com totais, estratégia e mensagem adequada para cada fluxo', () => {
    const dtGeracao = new Date('2025-06-20T15:00:00Z');
    const serie = {
      idSerie: '900101',
      protocolo: '2025000001',
      acao: 'Bloqueio',
      dataLimiteMs: new Date('2025-06-15T00:00:00Z').getTime(),
      situacao: 'Encerrada' as const,
      valorBloqueado: 5500,
      valorBloquear: 4000,
      valorBloqueadoTexto: 'R$ 5.500,00',
      valorBloquearTexto: 'R$ 4.000,00',
    };

    const htmlParcial = formatarRelatorioSeries(
      {
        numeroProcesso: '0000001-00.2025.5.02.0001',
        series: [serie],
        classificacao: classificarSeriesTeimosinha([serie]),
      },
      { geradoEm: dtGeracao },
    );

    expect(htmlParcial).toContain('Relatório de séries executadas');
    expect(htmlParcial).toContain('Série 900101');
    expect(htmlParcial).toContain('15/06/2025');
    expect(htmlParcial).toContain('TRANSFERIDAS');
    expect(htmlParcial).toContain('R$ 1.500,00');
    expect(htmlParcial).toContain('DESBLOQUEADOS');
    expect(htmlParcial).toContain('0000001-00.2025.5.02.0001');

    const htmlDesbl = formatarRelatorioSeries(
      {
        numeroProcesso: '0000001-00.2025.5.02.0001',
        series: [{ ...serie, valorBloqueado: 12.5, valorBloqueadoTexto: 'R$ 12,50' }],
        classificacao: classificarSeriesTeimosinha([{ valorBloqueado: 12.5, valorBloquear: 4000 }]),
      },
      { geradoEm: dtGeracao },
    );
    expect(htmlDesbl).toContain('DESBLOQUEADAS');

    const htmlNeg = formatarRelatorioSeries(
      {
        numeroProcesso: '0000001-00.2025.5.02.0001',
        series: [],
        classificacao: classificarSeriesTeimosinha([]),
      },
      { geradoEm: dtGeracao },
    );
    expect(htmlNeg).toContain('Nenhuma série ativa ou encerrada localizada');
    expect(htmlNeg).toContain('Não houve bloqueios realizados.');
  });
});

describe('Módulo Argos — API-first (Poupa Convênios, Ordens e Limpeza GIGS)', () => {
  it('carregarConveniosArgosApi consulta /pje-argos-api/api/convenios e faz fallback em erro', async () => {
    const clientOk = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        expect(String(input)).toContain('/pje-argos-api/api/convenios');
        return criarRespostaJson([
          { id: 1, sigla: 'SISBAJUD', nome: 'SISBAJUD' },
          { id: 2, sigla: 'RENAJUD', nome: 'RENAJUD' },
        ]);
      },
      getCookieString: () => '',
    });

    const convs = await carregarConveniosArgosApi(clientOk);
    expect(convs).toHaveLength(2);
    expect(convs[1]?.sigla).toBe('RENAJUD');

    const clientErro = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async () => criarRespostaJson({ mensagem: 'Indisponível' }, 503),
      getCookieString: () => '',
    });
    const fallback = await carregarConveniosArgosApi(clientErro);
    expect(fallback).toHaveLength(CONVENIOS_ARGOS_FALLBACK.length);
  });

  it('consultarReaproveitamentosArgos consulta /pje-argos-api/api/reaproveitamentos e aplica Art. 131 CNC', async () => {
    const urls: string[] = [];
    const dataRef = new Date('2025-06-20T12:00:00Z');

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        urls.push(String(input));
        return criarRespostaJson({
          totalRegistros: 4,
          qtdPaginas: 1,
          resultado: [
            {
              idTarefa: 11,
              idResultado: 21,
              idConvenio: 2,
              documentoExecutado: '00.000.000/0001-00',
              nomeExecutado: 'Empresa Ficticia Alfa Ltda',
              tipoTarefa: 'RENAJUD_CONSULTA',
              nomeTarefa: 'RENAJUD Consulta',
              dataFinalizacao: '2025-05-10T10:00:00Z', // válida (< 6 meses)
              resultadoPositivo: true,
            },
            {
              idTarefa: 12,
              idResultado: 22,
              idConvenio: 4,
              documentoExecutado: '00000000000100',
              nomeExecutado: 'Empresa Ficticia Alfa Ltda',
              tipoTarefa: 'ARISP_CONSULTA',
              nomeTarefa: 'ARISP Consulta',
              dataFinalizacao: '2024-01-10T10:00:00Z', // expirada (> 12 meses)
              resultadoPositivo: false,
            },
            {
              idTarefa: 13,
              idResultado: 23,
              idConvenio: 1,
              documentoExecutado: '00000000000100',
              nomeExecutado: 'Empresa Ficticia Alfa Ltda',
              tipoTarefa: 'SISBAJUD_BLOQUEIO',
              nomeTarefa: 'SISBAJUD Bloqueio',
              dataFinalizacao: '2025-06-01T10:00:00Z', // constrição: não reaproveitável
              resultadoPositivo: false,
            },
            {
              idTarefa: 14,
              idResultado: 24,
              idConvenio: 3,
              documentoExecutado: '00000000000100',
              nomeExecutado: 'Empresa Ficticia Alfa Ltda',
              tipoTarefa: 'INFOJUD_CONSULTA_DECRED',
              nomeTarefa: 'DECRED',
              anoDocumentoInfojud: 2024,
              dataFinalizacao: '2025-06-01T10:00:00Z',
              resultadoPositivo: true,
            },
          ],
        });
      },
      getCookieString: () => 'Xsrf-Token=xsrf-ficticio',
    });

    const res = await consultarReaproveitamentosArgos(
      ['00.000.000/0001-00'],
      { dataReferencia: dataRef },
      client,
    );

    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/pje-argos-api/api/consulta-tarefas-reaproveitaveis?');
    expect(urls[0]).toContain('pesquisaRapidaMultiplaTarefas=00000000000100');
    expect(res.documentos).toEqual(['00000000000100']);
    expect(res.todos).toHaveLength(4);
    expect(res.elegiveisArt131.map((t) => t.idTarefa).sort()).toEqual([11, 14]);
    expect(res.expiradasOuExcluidas.map((t) => t.idTarefa).sort()).toEqual([12, 13]);
    expect(res.conveniosCobertos).toEqual(['RENAJUD', 'DECRED']);
  });

  it('criarOrdemArgosApi envia POST para /pje-argos-api/api/ordens-pesquisa com payload estruturado', async () => {
    let metodo = '';
    let url = '';
    let corpo: Record<string, unknown> | undefined;

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        metodo = init?.method ?? 'GET';
        url = String(input);
        corpo = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        return criarRespostaJson({ idOrdem: 45001, status: 'EXPEDIDA' }, 201);
      },
      getCookieString: () => 'Xsrf-Token=xsrf-ficticio',
    });

    const res = await criarOrdemArgosApi(
      {
        numeroProcesso: '0000001-00.2025.5.02.0001',
        idProcesso: 123456,
        valorExecucao: 15000.75,
        poloAtivo: { nome: 'Autor Ficticio Teste', documento: '000.000.000-00' },
        executados: [{ nome: 'Empresa Ficticia Ltda', documento: '00.000.000/0001-00' }],
        convenios: [
          { id: 1, nome: 'SISBAJUD' },
          { id: 2, nome: 'RENAJUD' },
        ],
      },
      {},
      client,
    );

    expect(metodo).toBe('POST');
    expect(url).toContain('/pje-argos-api/api/ordens-pesquisa');
    expect(corpo).toMatchObject({
      numeroProcesso: '0000001-00.2025.5.02.0001',
      idProcesso: 123456,
      valorExecucao: 15000.75,
      exequente: { nome: 'Autor Ficticio Teste', documento: '00000000000' },
      executados: [{ nome: 'Empresa Ficticia Ltda', documento: '00000000000100' }],
      sigilo: true,
    });
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ idOrdem: 45001, status: 'EXPEDIDA' });
  });

  it('limparGigsArgosApi remove apenas atividades GIGS de Argos/convênio via DELETE', async () => {
    const deletados: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (method === 'GET' && url.includes('/pje-gigs-api/api/atividade/processo/123456')) {
          return criarRespostaJson([
            { id: 101, descricao: 'Pesquisar ARGOS executada' },
            { id: 102, observacao: 'Reiterar convênios patrimoniais' },
            { id: 103, descricao: 'Aguardar prazo recurso' },
          ]);
        }
        if (method === 'DELETE') {
          deletados.push(url);
          return criarRespostaJson({}, 204);
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => '',
    });

    const res = await limparGigsArgosApi(123456, client);

    expect(res.encontradas).toBe(2);
    expect(res.removidas).toBe(2);
    expect(res.idsRemovidos.sort((a, b) => a - b)).toEqual([101, 102]);
    expect(deletados).toHaveLength(2);
    expect(deletados.some((u) => u.endsWith('/pje-gigs-api/api/atividade/101'))).toBe(true);
    expect(deletados.some((u) => u.endsWith('/pje-gigs-api/api/atividade/102'))).toBe(true);
  });

  it('finalizarDetalheArgosApi aplica visibilidade ao polo ATIVO no documento mais recente e limpa GIGS', async () => {
    const chamadas: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        chamadas.push(`${method} ${new URL(url).pathname}`);

        if (url.includes('/timeline')) {
          return criarRespostaJson([{ id: 77701, titulo: 'Certidão Argos' }]);
        }
        if (url.includes('/partes')) {
          return criarRespostaJson({ ATIVO: [{ idPessoa: 5001, representantes: [{ idPessoa: 5002 }] }] });
        }
        if (url.includes('/visibilidadesigilo')) {
          return criarRespostaJson({ ok: true });
        }
        if (url.includes('/pje-gigs-api/api/atividade/processo/123456')) {
          return criarRespostaJson([{ id: 301, descricao: 'Argos pendente' }]);
        }
        if (method === 'DELETE' && url.includes('/pje-gigs-api/api/atividade/301')) {
          return criarRespostaJson({}, 204);
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => '',
    });

    const res = await finalizarDetalheArgosApi(123456, {}, client);

    expect(res.idDocumento).toBe(77701);
    expect(res.visibilidadesAplicadas).toBe(2);
    expect(res.gigsRemovidas).toBe(1);
    expect(chamadas).toContain('POST /pje-comum-api/api/processos/id/123456/documentos/0/sigilo/0/visibilidadesigilo');
    expect(chamadas).toContain('DELETE /pje-gigs-api/api/atividade/301');
  });
});

describe('Módulo AUD — Audiências 100% API-first', () => {
  it('obterDiaSemanaAudiencia identifica seg/ter/sex vs qua/qui, fim de semana e rejeita data inválida', () => {
    // 2025-06-16 é Segunda-feira; 2025-06-17 Terça; 2025-06-18 Quarta; 2025-06-19 Quinta; 2025-06-20 Sexta; 2025-06-21 Sábado
    const seg = obterDiaSemanaAudiencia('Dia 16/06/2025 às 09:00 - Una');
    expect(seg?.nome).toBe('Segunda-feira');
    expect(seg?.grupoPauta).toBe('seg/ter/sex');
    expect(seg?.ehSegTerSex).toBe(true);
    expect(seg?.ehQuaQui).toBe(false);

    const qua = obterDiaSemanaAudiencia('2025-06-18T10:30:00');
    expect(qua?.nome).toBe('Quarta-feira');
    expect(qua?.grupoPauta).toBe('qua/qui');
    expect(qua?.ehQuaQui).toBe(true);
    expect(qua?.ehSegTerSex).toBe(false);

    const qui = obterDiaSemanaAudiencia('19/06/25');
    expect(qui?.nome).toBe('Quinta-feira');
    expect(qui?.dataBr).toBe('19/06/2025');
    expect(qui?.grupoPauta).toBe('qua/qui');

    const sex = obterDiaSemanaAudiencia('20/06/2025');
    expect(sex?.nome).toBe('Sexta-feira');
    expect(sex?.grupoPauta).toBe('seg/ter/sex');

    const sab = obterDiaSemanaAudiencia('21/06/2025');
    expect(sab?.nome).toBe('Sábado');
    expect(sab?.grupoPauta).toBe('fim_de_semana');

    expect(obterDiaSemanaAudiencia('31/02/2025')).toBeNull();
    expect(obterDiaSemanaAudiencia('')).toBeNull();
  });

  it('listarAudienciasProcesso consulta a API e popula diaSemana automaticamente', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        expect(String(input)).toContain('/pje-comum-api/api/processos/id/123456/audiencias');
        return criarRespostaJson([
          {
            id: 8801,
            dataInicio: '2025-06-19T08:30:00',
            dataFim: '2025-06-19T08:45:00',
            descricaoTipoAudiencia: 'Una',
            status: 'DESIGNADA',
            nomeSala: 'Sala Principal',
          },
        ]);
      },
      getCookieString: () => '',
    });

    const auds = await listarAudienciasProcesso(123456, client);

    expect(auds).toHaveLength(1);
    expect(auds[0]?.id).toBe(8801);
    expect(auds[0]?.tipo).toBe('Una');
    expect(auds[0]?.diaSemana?.nome).toBe('Quinta-feira');
    expect(auds[0]?.diaSemana?.grupoPauta).toBe('qua/qui');
  });

  it('marcarAudienciaApi busca processo, sala, horário vago (ATSum) e cria designação via POST', async () => {
    let payloadPost: Record<string, unknown> | undefined;

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.includes('/processos/id/123456')) {
          return criarRespostaJson({
            id: 123456,
            juizoDigital: false,
            classeJudicial: { sigla: 'ATSum' },
            orgaoJulgador: { id: 187 },
          });
        }
        if (url.includes('/salasaudiencias')) {
          return criarRespostaJson([{ id: 42, nome: 'Sala Principal' }]);
        }
        if (url.includes('/pautasaudiencias/horariosvagos')) {
          return criarRespostaJson([
            {
              diaUtil: '2025-06-18',
              horarioInicial: '2025-06-18T09:00:00',
              horarioFinal: '2025-06-18T09:15:00',
              idTipoAudiencia: 1,
              descricaoTipoAudiencia: 'Una',
            },
            {
              diaUtil: '2025-06-20',
              horarioInicial: '2025-06-20T10:30:00',
              horarioFinal: '2025-06-20T10:45:00',
              idTipoAudiencia: 9,
              descricaoTipoAudiencia: 'Una (rito sumaríssimo)',
            },
          ]);
        }
        if (method === 'POST' && url.includes('/pautasaudiencias/audiencias')) {
          payloadPost = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
          return criarRespostaJson({ id: 99123, status: 'DESIGNADA' }, 201);
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => 'Xsrf-Token=xsrf-aud',
    });

    const res = await marcarAudienciaApi(123456, {}, client);

    expect(res.ok).toBe(true);
    expect(res.idAudiencia).toBe(99123);
    expect(res.diaBr).toBe('20/06/2025');
    expect(res.horarioInicial).toBe('10:30');
    expect(res.diaSemana?.nome).toBe('Sexta-feira');
    expect(res.diaSemana?.grupoPauta).toBe('seg/ter/sex');
    expect(payloadPost).toEqual({
      idProcesso: 123456,
      idSalaFisica: 42,
      idTipoAudiencia: 9,
      data: '2025-06-20T00:00:00',
      horarioInicial: '10:30',
      horarioFinal: '10:45',
      buscarProximoHorarioVago: false,
      validarHorario: true,
    });
  });

  it('cancelarAudienciaApi envia PATCH para /pautasaudiencias/audiencias/cancelamento', async () => {
    let metodo = '';
    let url = '';
    let body: unknown;

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        metodo = init?.method ?? 'GET';
        url = String(input);
        body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        return criarRespostaJson({ canceladas: 2 });
      },
      getCookieString: () => '',
    });

    const res = await cancelarAudienciaApi([8801, 8802], client);

    expect(metodo).toBe('PATCH');
    expect(url).toContain('/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento');
    expect(body).toEqual([8801, 8802]);
    expect(res.idsCancelados).toEqual([8801, 8802]);
  });

  it('alterarJuizoDigitalAud atualiza via PUT com alteracaoParcial e evita PUT desnecessário', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const method = init?.method ?? 'GET';
        const url = String(input);
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        chamadas.push({ method, url, body });

        if (method === 'GET') {
          return criarRespostaJson({
            id: 123456,
            juizoDigital: true,
            processoJT: { esfera: 'TRABALHISTA' },
          });
        }
        return criarRespostaJson({ ok: true });
      },
      getCookieString: () => '',
    });

    const semMudanca = await alterarJuizoDigitalAud(123456, true, {}, client);
    expect(semMudanca.alterado).toBe(false);
    expect(chamadas).toHaveLength(1);

    const alterado = await alterarJuizoDigitalAud(123456, false, { lancaMovimento: true }, client);
    expect(alterado.alterado).toBe(true);
    expect(alterado.juizoDigital).toBe(false);
    expect(chamadas).toHaveLength(3);
    expect(chamadas[2]?.method).toBe('PUT');
    expect(chamadas[2]?.url).toContain('/pje-comum-api/api/processos/123456');
    expect(chamadas[2]?.url).toContain('alteracaoParcial=true');
    expect(chamadas[2]?.url).toContain('lancaMovimentoJuizoDigital=true');
    expect(chamadas[2]?.body).toMatchObject({
      id: 123456,
      juizoDigital: false,
      processoJT: { esfera: 'TRABALHISTA', idProcesso: 123456 },
    });
  });

  it('extrairDadosAtaAudiencia extrai data, hora e tipo da designação futura em texto de ata', () => {
    const ata =
      'Aberta a audiência em 10/06/2025. ' +
      'Designa-se audiência de instrução para o dia 19/06/25 às 14h30min.';
    const extraido = extrairDadosAtaAudiencia(ata, new Date('2025-06-10T10:00:00Z'));

    expect(extraido).toMatchObject({
      data: '19/06/2025',
      hora: '14:30',
      tipo: 'Instrução',
    });
    expect(extraido?.diaSemana?.nome).toBe('Quinta-feira');
  });
});

describe('Registro dos módulos SISBAJUD, Argos e AUD no ModuleRegistry', () => {
  it('registra exatamente 1 card no Bloco 2 por módulo com ações e handlers esperados', async () => {
    const registry = new ModuleRegistry();

    const onSeries = vi.fn();
    const onPdf = vi.fn();
    const onMinuta = vi.fn();
    const onReqDados = vi.fn();
    const onPoupa = vi.fn();
    const onNovaOrdem = vi.fn();
    const onMarcarAud = vi.fn();
    const onCancelarAud = vi.fn();

    registrarModuloSisbajud(registry, {
      onConsultarSeries: onSeries,
      onExtrairPdf: onPdf,
      onMinuta,
      onRequisicaoDados: onReqDados,
    });
    registrarModuloArgos(registry, {
      onPoupaConvenios: onPoupa,
      onNovaOrdem,
    });
    registrarModuloAud(registry, {
      onMarcarAudiencia: onMarcarAud,
      onCancelarAudiencia: onCancelarAud,
    });

    const modulos = registry.listar('modulo');
    expect(modulos).toHaveLength(3);

    const ctx = { idProcesso: 123456, origem: 'modal' as const };

    const sisb = registry.obter('sisbajud');
    expect(sisb?.nome).toBe('💸 SISBAJUD');
    expect(sisb?.acoesSecundarias?.map((a) => a.label)).toEqual(['Extrair PDF', 'Minuta', 'Req. Dados']);
    await sisb?.executar(ctx);
    await sisb?.acoesSecundarias?.[0]?.executar(ctx);
    await sisb?.acoesSecundarias?.[1]?.executar(ctx);
    await sisb?.acoesSecundarias?.[2]?.executar(ctx);
    expect(onSeries).toHaveBeenCalledWith(ctx);
    expect(onPdf).toHaveBeenCalledWith(ctx);
    expect(onMinuta).toHaveBeenCalledWith(ctx);
    expect(onReqDados).toHaveBeenCalledWith(ctx);

    const argos = registry.obter('argos');
    expect(argos?.nome).toBe('🔍 Argos');
    expect(argos?.acoesSecundarias?.map((a) => a.label)).toEqual(['Poupa Convênios', 'Nova Ordem']);
    await argos?.executar(ctx);
    await argos?.acoesSecundarias?.[1]?.executar(ctx);
    expect(onPoupa).toHaveBeenCalledWith(ctx);
    expect(onNovaOrdem).toHaveBeenCalledWith(ctx);

    const aud = registry.obter('aud');
    expect(aud?.nome).toBe('🎙️ AUD');
    await aud?.executar(ctx);
    await aud?.acoesSecundarias?.find((a) => a.id === 'aud_cancelar_api')?.executar(ctx);
    expect(onMarcarAud).toHaveBeenCalledWith(ctx);
    expect(onCancelarAud).toHaveBeenCalledWith(ctx);

    expect(registry.buscar('teimosinha').map((m) => m.id)).toContain('sisbajud');
    expect(registry.buscar('poupa').map((m) => m.id)).toContain('argos');
    expect(registry.buscar('audiencia').map((m) => m.id)).toContain('aud');
  });
});
