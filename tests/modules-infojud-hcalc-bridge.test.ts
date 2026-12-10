import { describe, expect, it, vi } from 'vitest';
import {
  buscarPdfDownloadsBridge,
  decodificarBase32,
  gerarTotpRfc6238,
  obterOtpBridge,
  obterSenhaSisbBridge,
  verificarBridgeOnline,
} from '@/core/bridge/companion-client';
import { PjeApiClient } from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import type { StorageAdapter } from '@/core/storage/store';
import {
  decodificarHtmlIso88591,
  enderecosEquivalentes,
  juntarCertidaoInfojudApi,
  montarHtmlCertidaoInfojud,
  montarTituloCertidaoInfojud,
  normalizarLogradouro,
  parsearHtmlDecjuiz,
  registrarModuloInfojud,
  similaridadeLogradouro,
} from '@/modules/infojud';
import {
  criarEstadoInicialOverlayHcalc,
  detectarIdDocumentoAtivoDom,
  extrairHonorariosPericiais,
  gerarMinutaDecisaoHcalc,
  identificarRecorrenteNaPrimeiraPaginaHcalc,
  lerDocumentoAtivoHcalcApi,
  montarOverlayHcalc,
  montarResumoHomologacao,
  parseResumoPlanilhaHcalc,
  prepararDadosProcessoHcalc,
  registrarModuloHcalc,
} from '@/modules/hcalc';

function criarMemoryStorage(inicial: Record<string, unknown> = {}): StorageAdapter {
  const map = new Map<string, unknown>(Object.entries(inicial));
  return {
    get<T>(key: string, fallback: T): T {
      return map.has(key) ? (map.get(key) as T) : fallback;
    },
    set<T>(key: string, value: T): void {
      map.set(key, value);
    },
    remove(key: string): void {
      map.delete(key);
    },
  };
}

function criarJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Companion Bridge Client (OTP / Credenciais / Downloads PDF)', () => {
  it('decodifica Base32 RFC 4648 e gera TOTP RFC 6238 para vetores conhecidos', async () => {
    const bytes = decodificarBase32('JBSWY3DPEHPK3PXP');
    expect(Array.from(bytes)).toEqual([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef]);

    // Vetor clássico Google Authenticator (JBSWY3DPEHPK3PXP): t=59s (counter=1) -> 996554
    expect(await gerarTotpRfc6238('JBSWY3DPEHPK3PXP', 59_000)).toBe('996554');
    // Aceita também URI otpauth://
    expect(
      await gerarTotpRfc6238('otpauth://totp/PJe:teste?secret=JBSWY3DPEHPK3PXP&issuer=PJe', 59_000),
    ).toBe('996554');
    // Vetor oficial RFC 6238 Appendix B ("12345678901234567890" em Base32): t=59s -> 287082
    expect(await gerarTotpRfc6238('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082');
  });

  it('verifica disponibilidade da bridge (online e offline)', async () => {
    const online = await verificarBridgeOnline({
      fetchFn: vi.fn(async () => criarJsonResponse({ ok: true })),
    });
    expect(online).toBe(true);

    const offline = await verificarBridgeOnline({
      fetchFn: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    });
    expect(offline).toBe(false);
  });

  it('obterOtpBridge usa bridge online e faz fallback offline via TOTP RFC 6238', async () => {
    const resOnline = await obterOtpBridge('pje', {
      fetchFn: vi.fn(async () =>
        criarJsonResponse({ ok: true, tipo: 'pje', codigo: '654321', restante: 22, origem: 'keyring' }),
      ),
    });
    expect(resOnline).toEqual({
      ok: true,
      tipo: 'pje',
      codigo: '654321',
      restante: 22,
      origem: 'keyring',
    });

    const memStore = criarMemoryStorage({
      pjeplus_totp_secret_sisb: 'JBSWY3DPEHPK3PXP',
    });
    const resOffline = await obterOtpBridge('sisb', {
      fetchFn: vi.fn(async () => {
        throw new Error('Failed to fetch');
      }),
      storageAdapter: memStore,
      timestampMs: 59_000,
    });
    expect(resOffline.ok).toBe(true);
    expect(resOffline.origem).toBe('local');
    expect(resOffline.codigo).toBe('996554');
    expect(resOffline.restante).toBe(1);
  });

  it('obterSenhaSisbBridge usa bridge online e cai para storage quando offline', async () => {
    const memStore = criarMemoryStorage({ pjeplus_sisb_senha: 'senha-local-ficticia' });
    const resFallback = await obterSenhaSisbBridge({
      fetchFn: vi.fn(async () => criarJsonResponse({ ok: false, erro: 'nao encontrada' }, 404)),
      storageAdapter: memStore,
    });
    expect(resFallback).toEqual({
      ok: true,
      senha: 'senha-local-ficticia',
      origem: 'storage',
    });
  });

  it('buscarPdfDownloadsBridge retorna arquivo encontrado e trata bridge offline graciosamente', async () => {
    const processoFicticio = '0000001-00.2025.5.02.0001';
    const resEncontrado = await buscarPdfDownloadsBridge(processoFicticio, {
      fetchFn: vi.fn(async () =>
        criarJsonResponse({
          ok: true,
          encontrado: true,
          arquivo: {
            nome: `minuta_${processoFicticio}.pdf`,
            tamanho: 1024,
            mtime: 1765040000,
            base64: 'JVBERi0xLjQK',
          },
        }),
      ),
    });
    expect(resEncontrado.ok).toBe(true);
    expect(resEncontrado.encontrado).toBe(true);
    expect(resEncontrado.arquivo?.nome).toBe(`minuta_${processoFicticio}.pdf`);

    const resOffline = await buscarPdfDownloadsBridge(processoFicticio, {
      fetchFn: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    });
    expect(resOffline.ok).toBe(false);
    expect(resOffline.encontrado).toBe(false);
    expect(resOffline.offline).toBe(true);

    const resInvalido = await buscarPdfDownloadsBridge('12345');
    expect(resInvalido.ok).toBe(false);
    expect(resInvalido.status).toBe(400);
  });
});

describe('Módulo Infojud / Decjuiz (Parsing Puro, Deduplicação e Certidão API)', () => {
  it('decodifica buffer ISO-8859-1 corretamente sem charset explícito', () => {
    // "Endereço: Praça" em Latin-1 (0xE7 = 'ç')
    const latin1Bytes = new Uint8Array([
      0x45, 0x6e, 0x64, 0x65, 0x72, 0x65, 0xe7, 0x6f, 0x3a, 0x20, 0x50, 0x72, 0x61, 0xe7, 0x61,
    ]);
    expect(decodificarHtmlIso88591(latin1Bytes)).toBe('Endereço: Praça');
  });

  it('parsearHtmlDecjuiz extrai CPF com CEP de 7 dígitos, CNPJ com responsável e detecta sessão expirada', () => {
    const htmlCpf = `
      <table>
        <tr><td class="azulEsquerdaNeg">Nome Completo:</td><td>FULANO DE TAL EXEMPLO</td></tr>
        <tr><td class="azulEsquerdaNeg">CPF:</td><td>000.000.000-00</td></tr>
        <tr><td class="azulEsquerdaNeg">Endere&ccedil;o:</td><td>RUA DAS FLORES 150 APTO 42</td></tr>
        <tr><td class="azulEsquerdaNeg">Bairro:</td><td>CENTRO</td></tr>
        <tr><td class="azulEsquerdaNeg">Munic&iacute;pio:</td><td>SAO PAULO</td></tr>
        <tr><td class="azulEsquerdaNeg">UF:</td><td>SP</td></tr>
        <tr><td class="azulEsquerdaNeg">CEP:</td><td>1001000</td></tr>
      </table>
    `;
    const resCpf = parsearHtmlDecjuiz(htmlCpf);
    expect(resCpf.ativo).toBe(true);
    expect(resCpf.encontrado).toBe(true);
    expect(resCpf.dados?.tipo).toBe('CPF');
    expect(resCpf.dados?.documento).toBe('00000000000');
    expect(resCpf.dados?.cep).toBe('01001000'); // zero à esquerda completado
    expect(resCpf.dados?.logradouro).toBe('RUA DAS FLORES');
    expect(resCpf.dados?.numero).toBe('150');
    expect(resCpf.dados?.complemento).toBe('APTO 42');

    const htmlCnpj = `
      <table>
        <tr><td class="azulEsquerdaNeg">CNPJ:</td><td>00.000.000/0001-00</td></tr>
        <tr><td class="azulEsquerdaNeg">Nome Empresarial:</td><td>EMPRESA FICTICIA LTDA</td></tr>
        <tr><td class="azulEsquerdaNeg">CPF do Respons&aacute;vel:</td><td>111.111.111-11</td></tr>
        <tr><td class="azulEsquerdaNeg">Logradouro:</td><td>AV PAULISTA 1000 CONJ 12</td></tr>
        <tr><td class="azulEsquerdaNeg">CEP:</td><td>01310-100</td></tr>
      </table>
    `;
    const resCnpj = parsearHtmlDecjuiz(htmlCnpj);
    expect(resCnpj.ativo).toBe(true);
    expect(resCnpj.dados?.tipo).toBe('CNPJ');
    expect(resCnpj.dados?.nome).toBe('EMPRESA FICTICIA LTDA');
    expect(resCnpj.dados?.cpfResponsavel).toBe('11111111111');
    expect(resCnpj.dados?.cep).toBe('01310100');

    const resExpirado = parsearHtmlDecjuiz(
      '<html><body>Redirecionando para acesso.gov.br - Sessão expirada</body></html>',
    );
    expect(resExpirado.ativo).toBe(false);
    expect(resExpirado.motivo).toBe('sessao_inativa');

    const res401 = parsearHtmlDecjuiz('<html></html>', { status: 401 });
    expect(res401.ativo).toBe(false);
  });

  it('enderecosEquivalentes aplica deduplicação exata com abreviações, CEP, número e complemento', () => {
    expect(normalizarLogradouro('Avenida Paulista')).toBe('PAULISTA');
    expect(similaridadeLogradouro('RUA DAS FLORES', 'R. FLORES')).toBe(1);

    // Mesmo endereço com abreviação RUA/R. e AV/AVENIDA
    expect(
      enderecosEquivalentes(
        { logradouro: 'RUA DAS FLORES', numero: '150', complemento: 'APTO 42', cep: '01001-000' },
        { logradouro: 'R. FLORES', numero: '150', complemento: 'AP 42', cep: '1001000' },
      ),
    ).toBe(true);

    expect(
      enderecosEquivalentes(
        { logradouro: 'AVENIDA BRASIL', numero: '500', cep: '01430-000' },
        { logradouro: 'AV. BRASIL', numero: '500', cep: '01430000' },
      ),
    ).toBe(true);

    // CEP diferente -> false
    expect(
      enderecosEquivalentes(
        { logradouro: 'RUA DAS FLORES', numero: '150', cep: '01001-000' },
        { logradouro: 'RUA DAS FLORES', numero: '150', cep: '04567-000' },
      ),
    ).toBe(false);

    // Número diferente -> false
    expect(
      enderecosEquivalentes(
        { logradouro: 'RUA DAS FLORES', numero: '150', cep: '01001-000' },
        { logradouro: 'RUA DAS FLORES', numero: '200', cep: '01001-000' },
      ),
    ).toBe(false);

    // Número do complemento diferente -> false
    expect(
      enderecosEquivalentes(
        { logradouro: 'RUA DAS FLORES', numero: '150', complemento: 'APTO 101', cep: '01001-000' },
        { logradouro: 'RUA DAS FLORES', numero: '150', complemento: 'APTO 202', cep: '01001-000' },
      ),
    ).toBe(false);
  });

  it('montarTituloCertidaoInfojud inclui apenas partes pesquisadas e montarHtmlCertidaoInfojud indenta sócios no corpo', () => {
    const resultados = [
      {
        tipo: 'EMPRESA' as const,
        nome: 'EMPRESA FICTICIA LTDA',
        documento: '00.000.000/0001-00',
        endereco: 'AV PAULISTA, 1000 - CEP 01310-100',
        socio: {
          nome: 'SOCIO FICTICIO DESCOBERTO',
          cpf: '000.000.000-00',
          endereco: 'RUA ALFA, 10 - CEP 01001-000',
        },
      },
      {
        tipo: 'PF' as const,
        nome: 'PARTE FICTICIA DOIS',
        documento: '111.111.111-11',
        endereco: 'RUA BETA, 20 - CEP 02002-000',
      },
    ];

    const titulo = montarTituloCertidaoInfojud(resultados);
    expect(titulo).toBe('Infojud - EMPRESA FICTICIA LTDA, PARTE FICTICIA DOIS');
    expect(titulo).not.toContain('SOCIO FICTICIO DESCOBERTO');

    const html = montarHtmlCertidaoInfojud(resultados);
    expect(html).toContain('JUNTADA - pesquisa INFOJUD');
    expect(html).toContain('EMPRESA FICTICIA LTDA - CNPJ 00.000.000/0001-00');
    expect(html).toContain('SOCIO FICTICIO DESCOBERTO (sócio desta empresa) - CPF 000.000.000-00');
    expect(html).toContain('margin-left:1cm');
    expect(html).toContain('PARTE FICTICIA DOIS - CPF 111.111.111-11');
  });

  it('juntarCertidaoInfojudApi chama minuta/A via PjeApiClient sem usar DOM', async () => {
    const chamadas: Array<{ url: string; method: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      chamadas.push({ url, method, body });

      if (url.endsWith('/documentos/minuta/A/parametros')) {
        return criarJsonResponse({
          estruturasDocumento: [{ id: 10, padraoFuncionalidade: true }],
          tiposDocumentoProcessoRecurso: [
            { tipo: { id: 55, nomeTipoProcessoDocumento: 'Certidão' } },
          ],
        });
      }
      if (url.endsWith('/documentos/minuta/A/metadados') && method === 'GET') {
        return new Response(null, { status: 404 });
      }
      if (url.endsWith('/documentos/minuta/A/metadados') && method === 'POST') {
        return criarJsonResponse({
          id: 9991,
          version: 1,
          md5: 'abc123',
          estruturaDocumento: { id: 10 },
        });
      }
      if (url.includes('/template')) {
        return criarJsonResponse({
          version: 1,
          md5: 'abc123',
          topicos: [{ tipo: 'TEXTO', somenteLeitura: false, conteudo: '' }],
        });
      }
      if (url.endsWith('/documentos/minuta/9991') && method === 'PUT') {
        return criarJsonResponse({ ok: true });
      }
      return criarJsonResponse({});
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock,
      getCookieString: () => 'Xsrf-Token=token-teste',
    });

    const res = await juntarCertidaoInfojudApi(
      123456,
      [
        {
          tipo: 'EMPRESA',
          nome: 'EMPRESA FICTICIA LTDA',
          documento: '00000000000100',
          endereco: 'AV PAULISTA, 1000',
          socio: {
            nome: 'SOCIO FICTICIO',
            cpf: '00000000000',
            endereco: 'RUA EXEMPLO, 50',
          },
        },
      ],
      client,
    );

    expect(res.ok).toBe(true);
    expect(res.idDoc).toBe(9991);
    expect(res.titulo).toBe('Infojud - EMPRESA FICTICIA LTDA');
    expect(res.titulo).not.toContain('SOCIO FICTICIO');

    const putCall = chamadas.find((c) => c.method === 'PUT' && c.url.endsWith('/minuta/9991'));
    expect(putCall).toBeDefined();
    const putPayload = putCall?.body as { topicos: Array<{ conteudo: string }> };
    expect(putPayload.topicos[0]?.conteudo).toContain('SOCIO FICTICIO (sócio desta empresa)');
  });
});

describe('Módulo HCalc (Parsers Puros & Resumo de Homologação) + ModuleRegistry', () => {
  it('parseResumoPlanilhaHcalc extrai verbas, FGTS, INSS, IRRF, custas, depósitos e data', () => {
    const textoPlanilha = `
      RESUMO DE CÁLCULOS - PERÍODO 01/03/2023 a 31/12/2024
      Data Liquidação: 15/02/2025
      VERBAS 25.400,50 FGTS 2.150,00
      CONTRIBUIÇÃO SOCIAL SALÁRIOS DEVIDOS 4.200,00
      DEDUÇÃO DA CONTRIBUIÇÃO SOCIAL (1.100,00)
      IRPF 850,25
      Descrição de Débitos do Reclamado por Credor
      HONORÁRIOS LÍQUIDOS PARA PATRONO DO RECLAMANTE 3.810,08
      HONORÁRIOS PERICIAIS PARA PERITO CONTABIL FICTICIO 1.800,00
      CUSTAS 508,01
      Total Devido pelo Reclamado 38.718,84
      Descrição de Débitos do Reclamante
      HONORÁRIOS LÍQUIDOS PARA PATRONO DA RECLAMADA 1.200,00
      Total Devido pelo Reclamante 1.200,00
      Depósito recursal #abc1234 no valor de R$ 12.000,00.
      Documento assinado eletronicamente por PERITO CONTABIL FICTICIO - plan9988
      Critério de Cálculo e Fundamentação Legal
      VERBAS 999.999,99
    `;

    const resumo = parseResumoPlanilhaHcalc(textoPlanilha);
    expect(resumo.verbas).toBe('25.400,50');
    expect(resumo.verbasValor).toBe(25400.5);
    expect(resumo.fgts).toBe('2.150,00');
    expect(resumo.fgtsValor).toBe(2150);
    expect(resumo.inssTotal).toBe('4.200,00');
    expect(resumo.inssAutor).toBe('1.100,00');
    expect(resumo.inssReclamada).toBe('3.100,00');
    expect(resumo.irrf).toBe('850,25');
    expect(resumo.irrfIsento).toBe(false);
    expect(resumo.custas).toBe('508,01');
    expect(resumo.honAutor).toBe('3.810,08');
    expect(resumo.honReu).toBe('1.200,00');
    expect(resumo.dataAtualizacao).toBe('15/02/2025');
    expect(resumo.periodoCalculo).toBe('01/03/2023 a 31/12/2024');
    expect(resumo.idPlanilha).toBe('plan9988');
    expect(resumo.depositos).toHaveLength(1);
    expect(resumo.depositos[0]?.tipo).toBe('recursal');
    expect(resumo.depositos[0]?.idDocumento).toBe('abc1234');
    expect(resumo.qualidade.faltando).toEqual([]);
  });

  it('extrairHonorariosPericiais cobre honorários de conhecimento (TRT e reclamada) e esclarecimentos ao laudo', () => {
    const texto = `
      Sentença: Fixo honorários periciais médicos em favor de PERITO MEDICO FICTICIO no importe de R$ 2.500,00, a serem pagos pelo Tribunal Regional (AJ-JT #ajjt901).
      Arbitro honorários periciais técnicos de conhecimento em favor de PERITO ENGENHEIRO FICTICIO no valor de R$ 3.000,00 pela reclamada.
      Apresentação de esclarecimentos ao laudo pericial sob o #esc7788 pelo Sr. Perito.
      Honorários contábeis em favor de PERITO CONTABIL FICTICIO, ora arbitrados em R$ 1.500,00.
    `;

    const lista = extrairHonorariosPericiais(texto);
    expect(lista.length).toBeGreaterThanOrEqual(3);

    const medico = lista.find((h) => h.especialidade === 'medica');
    expect(medico?.pagoPeloTrt).toBe(true);
    expect(medico?.fase).toBe('conhecimento');
    expect(medico?.valorNumerico).toBe(2500);
    expect(medico?.esclarecimentos).toBe(true);

    const tecnico = lista.find((h) => h.especialidade === 'tecnica');
    expect(tecnico?.pagoPeloTrt).toBe(false);
    expect(tecnico?.fase).toBe('conhecimento');
    expect(tecnico?.valorNumerico).toBe(3000);

    const contabil = lista.find((h) => h.especialidade === 'contabil');
    expect(contabil?.fase).toBe('liquidacao');
    expect(contabil?.valorNumerico).toBe(1500);

    const homolog = montarResumoHomologacao({
      resumo: {
        idPlanilha: 'plan9988',
        dataAtualizacao: '15/02/2025',
        verbasValor: 25400.5,
        fgtsValor: 2150,
        inssTotalValor: 4200,
        inssAutorValor: 1100,
        inssReclamadaValor: 3100,
        irrfValor: 0,
        irrfIsento: true,
        custasValor: 508.01,
      },
      autoria: 'perito',
      esclarecimentosId: 'esc7788',
      honorariosPericiais: lista,
    });

    expect(homolog.html).toContain('esclarecimentos pelo Sr. Perito sob o #<strong>esc7788</strong>');
    expect(homolog.html).toContain('Honorários periciais da fase de conhecimento');
    expect(homolog.html).toContain('pagos pelo TRT');
    expect(homolog.totais.honorariosPericiaisTotal).toBe(4500); // 3000 + 1500 (TRT não soma para reclamada)
  });

  it('registra módulos infojud e hcalc no ModuleRegistry (Bloco 2)', () => {
    const registry = new ModuleRegistry();
    const onInfojud = vi.fn();
    const onHcalc = vi.fn();

    registrarModuloInfojud(registry, { onAbrir: onInfojud });
    registrarModuloHcalc(registry, { onAbrir: onHcalc });

    const modulosBloco2 = registry.listar('modulo');
    expect(modulosBloco2.map((m) => m.id)).toEqual(['infojud', 'hcalc']);
    expect(registry.obter('infojud')?.nome).toBe('🏛️ Infojud');
    expect(registry.obter('hcalc')?.nome).toBe('🧮 Homologação de Cálculos');

    registry.obter('infojud')?.executar({ idProcesso: 123456, origem: 'modal' });
    registry.obter('hcalc')?.executar({ idProcesso: 123456, origem: 'modal' });
    expect(onInfojud).toHaveBeenCalledTimes(1);
    expect(onHcalc).toHaveBeenCalledTimes(1);

    expect(registry.buscar('decjuiz').map((m) => m.id)).toContain('infojud');
    expect(registry.buscar('pjecalc').map((m) => m.id)).toContain('hcalc');
  });

  it('Item 4: classifica honorários pelo nome do advogado/perito (planilha PJe-Calc) e soma IRRF sobre honorários sem poluir IRRF do autor', () => {
    const textoPlanilha = `
      PLANILHA DE CÁLCULO
      Reclamante: RECLAMANTE EXEMPLO
      Reclamado: EMPRESA EXEMPLO S/A
      Período do Cálculo: 09/12/2024 a 14/11/2025   Data Liquidação: 30/11/2026
      Resumo do Cálculo
      Descrição do Bruto Devido ao Reclamante | Valor Corrigido | Juros | Total
      INTERVALO INTRAJORNADA | 139,09 | 9,78 | 148,87
      Total | 139,09 | 9,78 | 148,87
      Descrição de Créditos e Descontos do Reclamante | Valor
      VERBAS | 148,87
      Bruto Devido ao Reclamante | 148,87
      Total de Descontos | 0,00
      Líquido Devido ao Reclamante | 148,87
      Descrição de Débitos do Reclamado por Credor | Valor
      LÍQUIDO DEVIDO AO RECLAMANTE | 148,87
      HONORÁRIOS LÍQUIDOS PARA ADVOGADO AUTOR FICTICIO | 7,44
      IRRF SOBRE HONORÁRIOS PARA ADVOGADO AUTOR FICTICIO | 0,00
      HONORÁRIOS LÍQUIDOS PARA ADVOGADO REU FICTICIO | 120,00
      IRRF SOBRE HONORÁRIOS PARA ADVOGADO REU FICTICIO | 15,00
      Subtotal | 291,31
      CUSTAS JUDICIAIS DEVIDAS PELO RECLAMADO | 10,64
      Total Devido pelo Reclamado | 301,95
    `;

    const resumo = parseResumoPlanilhaHcalc(textoPlanilha, {
      contextoPartes: {
        advogadosPoloAtivo: ['ADVOGADO AUTOR FICTICIO'],
        advogadosPoloPassivo: ['ADVOGADO REU FICTICIO'],
        peritos: ['PERITO CONTABIL FICTICIO'],
      },
    });

    expect(resumo.verbas).toBe('148,87');
    expect(resumo.custas).toBe('10,64');
    expect(resumo.honAutor).toBe('7,44');
    expect(resumo.honAutorNome).toContain('ADVOGADO AUTOR FICTICIO');
    expect(resumo.honReu).toBe('135,00'); // 120,00 + 15,00 de IRRF sobre honorários
    expect(resumo.honReuNome).toContain('ADVOGADO REU FICTICIO');
    expect(resumo.irrfIsento).toBe(true); // IRRF sobre honorários NÃO contamina IRRF do reclamante
  });

  it('Item 0: detecta anexo selecionado na timeline, resolve UID hex -> ID numérico e extrai planilha HTML/PDF via API', async () => {
    const doc = document.implementation.createHTMLDocument('Detalhe');
    doc.body.innerHTML = `
      <pje-cabecalho-documento>
        <mat-card-title>Id abc1234 - Planilha de Cálculo</mat-card-title>
      </pje-cabecalho-documento>
    `;
    expect(detectarIdDocumentoAtivoDom(doc)).toBe('abc1234');

    const htmlPlanilha = `
      <table>
        <tr><td>VERBAS</td><td>148,87</td></tr>
        <tr><td>HONORÁRIOS LÍQUIDOS PARA ADVOGADO AUTOR FICTICIO</td><td>7,44</td></tr>
        <tr><td>CUSTAS JUDICIAIS DEVIDAS PELO RECLAMADO</td><td>10,64</td></tr>
      </table>
    `;

    const fetchPlanilhaMock = vi.fn(async (url: string | URL | Request) => {
      const u = typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;
      if (u.includes('/timeline')) {
        return criarJsonResponse([
          {
            id: 5001,
            idUnicoDocumento: 'pet0001',
            titulo: 'Petição de Cálculos',
            anexos: [
              {
                id: 5002,
                idUnicoDocumento: 'abc1234',
                titulo: 'Planilha de Cálculo',
                tipoDocumento: 'Planilha de Cálculo',
              },
            ],
          },
        ]);
      }
      if (u.includes('/documentos/id/5002/conteudo')) {
        return criarJsonResponse({ conteudo: htmlPlanilha });
      }
      return criarJsonResponse({});
    }) as unknown as typeof fetch;

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchPlanilhaMock,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const out = await lerDocumentoAtivoHcalcApi({
      idProcesso: 9090,
      client,
      fetchFn: fetchPlanilhaMock,
      doc,
      contextoPartes: { advogadosPoloAtivo: ['ADVOGADO AUTOR FICTICIO'] },
    });
    expect(out).not.toBeNull();
    expect(out!.idDocumento).toBe('5002');
    expect(out!.idArquivo).toBe('abc1234');
    expect(out!.resumo.verbas).toBe('148,87');
    expect(out!.resumo.honAutor).toBe('7,44');
    expect(out!.resumo.custas).toBe('10,64');
  });

  it('Itens 1, 2 e 3: prep extrai atalhos/advogados, overlay restaura Cumprimento de Sentença e remove Ignorar Hon. Autor', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: vi.fn(async (url: string | URL | Request) => {
        const u = typeof url === 'string' ? url : url instanceof URL ? url.toString() : url.url;
        if (u.includes('/partes')) {
          return criarJsonResponse({
            ATIVO: [
              {
                nome: 'RECLAMANTE FICTICIO',
                representantes: [{ nome: 'ADVOGADO AUTOR FICTICIO', tipo: 'ADVOGADO' }],
              },
            ],
            PASSIVO: [
              {
                nome: 'EMPRESA RE FICTICIA LTDA',
                representantes: [{ nome: 'ADVOGADO REU FICTICIO', tipo: 'ADVOGADO' }],
              },
            ],
            TERCEIROS: [{ nome: 'PERITO CONTABIL FICTICIO', tipoParte: 'PERITO' }],
          });
        }
        if (u.includes('/timeline')) {
          return criarJsonResponse([
            {
              id: 300,
              idUnicoDocumento: 'ac0001',
              titulo: 'Acórdão',
              tipo: 'Acórdão',
              data: '2025-05-10T10:00:00Z',
            },
            {
              id: 250,
              idUnicoDocumento: 'ro0001',
              titulo: 'Recurso Ordinário',
              tipo: 'Recurso Ordinário',
              data: '2025-03-01T10:00:00Z',
              nomeSignatario: 'ADVOGADO REU FICTICIO',
              anexos: [{ id: 251, idUnicoDocumento: 'dep001', titulo: 'Comprovante Depósito Recursal' }],
            },
            {
              id: 200,
              idUnicoDocumento: 'int001',
              titulo: 'Intimação de Acórdão',
              tipo: 'Intimação',
              data: '2025-05-11T10:00:00Z',
            },
            {
              id: 100,
              idUnicoDocumento: 'sen001',
              titulo: 'Sentença',
              tipo: 'Sentença',
              data: '2025-02-01T10:00:00Z',
            },
          ]);
        }
        return criarJsonResponse([]);
      }) as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const prep = await prepararDadosProcessoHcalc(9090, client);
    expect(prep.advogadosPoloAtivo).toEqual(['ADVOGADO AUTOR FICTICIO']);
    expect(prep.advogadosPoloPassivo).toEqual(['ADVOGADO REU FICTICIO']);
    expect(prep.peritosNomes).toContain('PERITO CONTABIL FICTICIO');
    expect(prep.sentencaPrincipal?.uid).toBe('sen001');
    expect(prep.documentos.acordaos.map((a) => a.uid)).toEqual(['ac0001']);
    expect(prep.documentos.recursos.map((r) => r.uid)).toEqual(['ro0001']);
    expect(prep.atalhos.recursosPassivo).toHaveLength(1);

    const estado = criarEstadoInicialOverlayHcalc('9090', prep);
    estado.verbas = '148,87';
    estado.honAutor = '7,44';
    estado.cumprimentoSentenca = true;
    estado.cumprimentoDepositosAtivo = true;
    estado.cumprimentoDepositos = [
      {
        id: 'dep-1',
        tipo: 'bb',
        parte: 'EMPRESA RE FICTICIA LTDA',
        transferido: true,
        idTransferencia: 'trf9999',
        liberacao: 'direta',
      },
    ];

    const overlay = montarOverlayHcalc(estado, prep, client);
    // Item 1: checkbox Cumprimento de Sentença presente
    expect(overlay.querySelector('[data-chk-cumprimento]')).not.toBeNull();
    // Item 2: grupo de atalhos com Sentença, Acórdão e Recurso (RO + anexo Depósito) presente
    expect(overlay.textContent).toContain('Sentença');
    expect(overlay.textContent).toContain('Acórdão');
    expect(overlay.textContent).toContain('RO');
    expect(overlay.textContent).toContain('Comprovante Depósito Recursal');
    // Item 3: checkbox Ignorar Hon. Autor completamente removido
    expect(overlay.textContent).not.toContain('Ignorar Hon. Autor');
    expect(overlay.textContent).not.toContain('Ignorar honorários autor');

    const htmlMinuta = gerarMinutaDecisaoHcalc(estado);
    expect(htmlMinuta).toContain('7,44');
    expect(htmlMinuta).toContain('trf9999');
    expect(htmlMinuta).toContain('GARANTIR(em)');
    overlay.remove();
  });

  it('identifica recorrente ativa na 1ª página do recurso e retorna null quando é parte inativa', () => {
    const partes = {
      ativo: [{ nome: 'AUTOR EXEMPLO DA SILVA' }],
      passivo: [
        { nome: 'GARANTIA REAL SERVICOS LTDA.' },
        { nome: 'CONDOMINIO INTERCLUBE I' },
      ],
    };

    const textoAtiva =
      'EXCELENTISSIMO SENHOR JUIZ DA 1ª VARA. GARANTIA REAL SERVIÇOS LTDA., já devidamente qualificada nos autos da Reclamação Trabalhista que lhe move AUTOR EXEMPLO DA SILVA, vem respeitosamente interpor RECURSO ORDINÁRIO.';
    expect(identificarRecorrenteNaPrimeiraPaginaHcalc(textoAtiva, partes)).toEqual({
      polo: 'PASSIVO',
      nomeParte: 'GARANTIA REAL SERVICOS LTDA.',
    });

    const textoInativa =
      'EXCELENTISSIMO SENHOR JUIZ. EMPRESA EXCLUIDA DO POLO S/A, já devidamente qualificada nos autos da ação que lhe move AUTOR EXEMPLO DA SILVA, vem interpor RECURSO ORDINÁRIO.';
    expect(identificarRecorrenteNaPrimeiraPaginaHcalc(textoInativa, partes)).toBeNull();
  });
});
