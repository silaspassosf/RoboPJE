import { describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import { AcaoBotaoItem, DivisorItem } from '@/core/config/acoes-schema';
import { criarCatalogoBasicoInstalacao } from '@/core/config/catalogo-padrao';
import { CATALOGO_REFERENCIA, criarCatalogoReferencia } from './fixtures/catalogo-referencia';
import {
  buscarOuCadastrarPessoaFisica,
  buscarOuCadastrarPessoaJuridica,
  excluirOuInativarParte,
  incluirParteNoProcesso,
  listarTiposParteTerceiros,
  registrarModuloRetificar,
} from '@/modules/retificar';
import {
  detectarTipoConsultaF1,
  pesquisarProcessosF1,
  registrarModuloPesquisaF1,
} from '@/modules/pesquisa-f1';
import {
  extrairReferenciaDeposito,
  extrairValoresDecisao,
  REGEX_DECISAO_ALVARA,
  registrarModuloAlvara,
  parsearContasHtmlSiscondj,
  consultarSaldoProcessoSiscondj,
  formatarResumoSaldoHtml,
  buscarParcelasPaginadasSiscondj,
  MAX_PAGINAS_PARCELAS_SISCONDJ,
  SiscondjErro,
  SiscondjHttpFn,
  ProgressoSiscondj,
  buscarDadosProcessoAlvara,
  criarEstadoAlvara,
  salvarEstadoAlvara,
  carregarEstadoAlvara,
  obterUrlSiscondj,
  obterUrlSif,
  iniciarFluxoSiscondj,
  abrirOverlayAlvara,
  ALVARA_OVERLAY_ID,
  executarPreenchimentoSiscondj,
  registrarStatusDockSiscondj,
  lerContasJudiciaisDom,
  lerParcelasContaDom,
} from '@/modules/alvara';

function criarRespostaJson(body: unknown, status = 200): Response {
  const texto = status === 204 ? '' : JSON.stringify(body);
  return new Response(texto, {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Módulo Retificar Autuação (100% API REST)', () => {
  it('excluirOuInativarParte exclui via DELETE quando o PJe permite', async () => {
    const chamadas: Array<{ method: string; url: string }> = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        chamadas.push({ method: init?.method ?? 'GET', url: String(input) });
        return criarRespostaJson({}, 204);
      },
      getCookieString: () => 'Xsrf-Token=token-ficticio',
    });

    const res = await excluirOuInativarParte(123456, { id: 987 }, {}, client);

    expect(res).toEqual({ ok: true, modo: 'excluida', idParte: 987 });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.method).toBe('DELETE');
    expect(chamadas[0]?.url).toContain('/pje-comum-api/api/processos/id/123456/partes/987');
  });

  it('excluirOuInativarParte faz fallback automático para PUT /partes/situacao (I) quando DELETE retorna 409', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const method = init?.method ?? 'GET';
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        chamadas.push({ method, url: String(input), body });

        if (method === 'DELETE') {
          return criarRespostaJson({ mensagem: 'Parte possui expedientes vinculados' }, 409);
        }
        return criarRespostaJson({ ok: true }, 200);
      },
      getCookieString: () => 'Xsrf-Token=token-ficticio',
    });

    const res = await excluirOuInativarParte(123456, 555, {}, client);

    expect(res).toEqual({ ok: true, modo: 'inativada', idParte: 555 });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[0]?.method).toBe('DELETE');
    expect(chamadas[1]?.method).toBe('PUT');
    expect(chamadas[1]?.url).toContain('/pje-comum-api/api/processos/id/123456/partes/situacao');
    expect(chamadas[1]?.body).toEqual({
      idProcesso: 123456,
      idParte: 555,
      situacao: 'I',
    });
  });

  it('excluirOuInativarParte faz fallback para PUT quando DELETE retorna 400', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (_input, init) => {
        if ((init?.method ?? 'GET') === 'DELETE') {
          return criarRespostaJson({ mensagem: 'Operação não permitida' }, 400);
        }
        return criarRespostaJson({}, 200);
      },
      getCookieString: () => '',
    });

    const res = await excluirOuInativarParte(123456, 777, {}, client);
    expect(res).toEqual({ ok: true, modo: 'inativada', idParte: 777 });
  });

  it('buscarOuCadastrarPessoaFisica e buscarOuCadastrarPessoaJuridica fazem GET e fallback POST', async () => {
    const metodos: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        metodos.push(`${method} ${new URL(url).pathname}`);

        if (url.includes('/pessoas/fisicas') && method === 'GET') {
          return criarRespostaJson([]);
        }
        if (url.includes('/pessoas/fisicas') && method === 'POST') {
          return criarRespostaJson({ id: 1001, nome: 'Pessoa Ficticia Teste' });
        }
        if (url.includes('/pessoas/juridicas') && method === 'GET') {
          return criarRespostaJson([{ id: 2002, nome: 'Empresa Ficticia Ltda' }]);
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => '',
    });

    const pf = await buscarOuCadastrarPessoaFisica('000.000.000-00', client);
    const pj = await buscarOuCadastrarPessoaJuridica('00.000.000/0001-00', client);

    expect(pf).toEqual({ id: 1001, nome: 'Pessoa Ficticia Teste' });
    expect(pj).toEqual({ id: 2002, nome: 'Empresa Ficticia Ltda' });
    expect(metodos).toEqual([
      'GET /pje-comum-api/api/pessoas/fisicas',
      'POST /pje-comum-api/api/pessoas/fisicas',
      'GET /pje-comum-api/api/pessoas/juridicas',
    ]);
  });

  it('incluirParteNoProcesso resolve tipo terceiro e primeiro endereço ativo via API', async () => {
    let payloadPost: Record<string, unknown> | undefined;
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input, init) => {
        const url = String(input);
        if (url.includes('/dominio/tiposparte')) {
          return criarRespostaJson([
            { id: 14, descricao: 'Perito' },
            { id: 10, descricao: 'Terceiro Interessado' },
          ]);
        }
        if (url.includes('/pessoas/2002/enderecos')) {
          return criarRespostaJson([
            { id: 81, situacao: 'I' },
            { id: 82, situacao: 'A' },
          ]);
        }
        if (url.includes('/processos/id/123456/partes/') && init?.method === 'POST') {
          payloadPost = JSON.parse(String(init.body));
          return criarRespostaJson({ id: 3003 });
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => '',
    });

    const tipos = await listarTiposParteTerceiros(client);
    expect(tipos).toHaveLength(2);

    const res = await incluirParteNoProcesso(123456, { idPessoa: 2002, polo: 'outros' }, client);
    expect(res.ok).toBe(true);
    expect(res.idEndereco).toBe(82);
    expect(payloadPost).toEqual({
      representados: [],
      polo: 'outros',
      principal: true,
      idProcesso: 123456,
      idTipoParte: 10,
      idPessoa: 2002,
      idEndereco: 82,
      enderecoDesconhecido: false,
    });
  });

  it('registrarModuloRetificar registra o módulo com ações secundárias no ModuleRegistry', () => {
    const registry = new ModuleRegistry();
    registrarModuloRetificar(registry);
    const mod = registry.obter('retificar_autuacao');
    expect(mod).toBeDefined();
    expect(mod?.acoesSecundarias?.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Módulo Pesquisa F1 (Camada REST)', () => {
  it('detectarTipoConsultaF1 classifica CNJ, parcial, CPF, CNPJ, nome e vazio', () => {
    expect(detectarTipoConsultaF1('0000001-00.2025.5.02.0001')).toBe('cnj');
    expect(detectarTipoConsultaF1('00000010020255020001')).toBe('cnj');
    expect(detectarTipoConsultaF1('1234')).toBe('numero_parcial');
    expect(detectarTipoConsultaF1('0001234-56.2025')).toBe('numero_parcial');
    expect(detectarTipoConsultaF1('000.000.000-00')).toBe('cpf');
    expect(detectarTipoConsultaF1('00000000000')).toBe('cpf');
    expect(detectarTipoConsultaF1('00.000.000/0001-00')).toBe('cnpj');
    expect(detectarTipoConsultaF1('00000000000100')).toBe('cnpj');
    expect(detectarTipoConsultaF1('Empresa Ficticia Ltda')).toBe('nome');
    expect(detectarTipoConsultaF1('   ')).toBe('vazio');
  });

  it('pesquisarProcessosF1 consulta CNJ com fallback para /dadosbasicos', async () => {
    const urls: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        const url = String(input);
        urls.push(new URL(url).pathname);
        if (url.includes('/pje-comum-api/api/processos')) {
          return criarRespostaJson([]);
        }
        if (url.includes('/pje-consulta-api/api/processos/dadosbasicos/')) {
          return criarRespostaJson({
            idProcesso: 123456,
            numeroProcessoCompleto: '0000001-00.2025.5.02.0001',
            autor: 'Parte Autora Ficticia',
            reu: 'Empresa Re Ficticia',
            labelFaseProcessual: 'Execução',
          });
        }
        return criarRespostaJson([]);
      },
      getCookieString: () => '',
    });

    const resultados = await pesquisarProcessosF1('0000001-00.2025.5.02.0001', client);
    expect(resultados).toHaveLength(1);
    expect(resultados[0]).toMatchObject({
      id: 123456,
      numero: '0000001-00.2025.5.02.0001',
      fase: 'EXECUÇÃO',
    });
    expect(urls).toEqual([
      '/pje-comum-api/api/processos',
      '/pje-consulta-api/api/processos/dadosbasicos/0000001-00.2025.5.02.0001',
    ]);
  });

  it('pesquisarProcessosF1 suporta CPF, número parcial, nomes separados por ";" e valida nome curto', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        const u = new URL(String(input));
        if (u.searchParams.get('documentoParte') === '00000000000') {
          return criarRespostaJson({
            resultado: [
              { id: 101, numero: '0000001-00.2025.5.02.0001', autor: 'Fulano Ficticio', reu: 'Empresa A' },
            ],
          });
        }
        if (u.pathname.includes('/agrupamentotarefas/processos')) {
          return criarRespostaJson([
            { id: 202, numero: '0001234-56.2025.5.99.0001', labelFaseProcessual: 'Conhecimento' },
          ]);
        }
        if (u.searchParams.get('nomeParte')) {
          return criarRespostaJson({
            content: [
              { id: 303, numero: '0000002-00.2025.5.02.0001', autor: 'Parte Unica', reu: 'Reu Teste' },
            ],
          });
        }
        return criarRespostaJson([]);
      },
      getCookieString: () => '',
    });

    const porCpf = await pesquisarProcessosF1('000.000.000-00', client);
    expect(porCpf[0]?.id).toBe(101);

    const porParcial = await pesquisarProcessosF1('1234-56.2025', client);
    expect(porParcial[0]?.id).toBe(202);

    const porNomes = await pesquisarProcessosF1('Parte Unica; Reu Teste', client);
    expect(porNomes).toHaveLength(1);
    expect(porNomes[0]?.id).toBe(303);

    await expect(pesquisarProcessosF1('abc', client)).rejects.toThrow(/pelo menos 4 caracteres/i);

    const registry = new ModuleRegistry();
    registrarModuloPesquisaF1(registry);
    expect(registry.obter('pesquisa_f1')).toBeDefined();
  });
});

describe('Módulo Alvará — extracao.ts (parsers puros de decisão)', () => {
  it.each([
    ['R$ 1.234,56 referente ao IR', '1.234,56'],
    ['R$ 889,35, referente ao IR', '889,35'],
    ['R$ 1.234,56, referente a imposto de renda.', '1.234,56'],
    ['R$ 500,00 (quinhentos reais), referente ao IR.', '500,00'],
    ['R$ 245,90 referente a imposto de renda', '245,90'],
    ['R$ 500,00 (quinhentos reais) referente ao Imposto de Renda', '500,00'],
    ['IRRF no valor de R$ 150,10', '150,10'],
    ['referente ao IR no importe de R$ 75,00', '75,00'],
    ['imposto de renda: R$ 12,34', '12,34'],
  ])('extrai o imposto de renda em "%s"', (texto, esperado) => {
    expect(extrairValoresDecisao(texto).impostoRenda).toBe(esperado);
  });

  it('não inclui a vírgula separadora na captura do valor de IR', () => {
    const texto = 'R$ 889,35, referente ao IR';
    expect(texto.match(REGEX_DECISAO_ALVARA.impostoRenda[0])?.[1]).toBe('889,35');
  });

  it('não associa menção ao imposto de renda a valores de outras verbas', () => {
    const texto = 'O imposto de renda será apurado posteriormente. Custas de R$ 100,00 e R$ 200,00 referente ao FGTS.';
    expect(extrairValoresDecisao(texto).impostoRenda).toBe('');
  });

  it('extrai crédito, INSS, FGTS com banco, custas, honorários e referência de depósito', () => {
    const decisaoFicticia = `
      Ante o depósito efetuado (#id: dep98765 - BB) na conta judicial nº 1234567890-1,
      libere-se ao exequente seu crédito no valor de R$ 12.345,67.
      Libere-se ao patrono da parte autora seus honorários de R$ 1.850,00.
      Libere-se ao patrono da parte reclamada seus honorários de R$ 500,00.
      Libere-se ao perito contábil Carlos Exemplo seus honorários de R$ 2.000,00.
      Recolham-se as contribuições previdenciárias (total de R$ 1.430,25) e custas de R$ 246,91.
      Oficie-se à Caixa Econômica Federal solicitando a transferência do valor de R$ 980,10 referente ao FGTS.
    `;

    const dados = extrairValoresDecisao(decisaoFicticia);

    expect(dados.credito).toBe('12.345,67');
    expect(dados.deposito).toEqual({
      detectado: true,
      id: 'dep98765',
      banco: 'BB',
      contaJudicial: '1234567890-1',
    });
    expect(dados.contaJudicial).toBe('1234567890-1');
    expect(dados.honorariosAdvocaticiosAutor).toBe('1.850,00');
    expect(dados.honorariosAdvocaticiosReclamada).toBe('500,00');
    expect(dados.honorariosPericiais).toBe('2.000,00');
    expect(dados.peritoNome).toBe('Carlos Exemplo');
    expect(dados.inss).toBe('1.430,25');
    expect(dados.custas).toBe('246,91');
    expect(dados.fgts).toBe('980,10');
    expect(dados.fgtsBanco).toBe('CEF');
  });

  it('ignora INSS em guia própria e FGTS em conta vinculada, e detecta transferência para outro processo', () => {
    const decisaoFicticia = `
      As contribuições previdenciárias foram recolhidas diretamente em guia própria e o FGTS já foi recolhido em conta vinculada.
      Defiro a transferência do valor de R$ 4.500,00 para os autos do processo de destino 0000002-00.2025.5.02.0001.
      Referência da guia #id: guia5544 - CEF.
    `;

    const dados = extrairValoresDecisao(decisaoFicticia);

    expect(dados.inss).toBe('');
    expect(dados.fgts).toBe('');
    expect(dados.transferenciaOutroProcesso).toBe(true);
    expect(dados.transferenciaOutroProcessoValor).toBe('4.500,00');
    expect(dados.transferenciaProcessoDestino).toBe('0000002-00.2025.5.02.0001');
    expect(dados.deposito.id).toBe('guia5544');
    expect(dados.deposito.banco).toBe('CEF');

    const refDireta = extrairReferenciaDeposito('Depósito efetuado em #id: xyz123 - BB na conta judicial 99887766.');
    expect(refDireta.detectado).toBe(true);
    expect(refDireta.id).toBe('xyz123');
    expect(refDireta.banco).toBe('BB');
  });
});

describe('Módulo Alvará — siscondj.ts (parse puro, 3 níveis e formatação CKEditor)', () => {
  it('lança SESSAO_EXPIRADA quando HTML não contém #form_movimentacao_conta nem #table_contas', () => {
    const htmlLogin = '<html><body><form id="login_form"><input name="usuario"/></form></body></html>';

    expect(() => parsearContasHtmlSiscondj(htmlLogin)).toThrow(SiscondjErro);
    try {
      parsearContasHtmlSiscondj(htmlLogin);
    } catch (err) {
      expect(err).toBeInstanceOf(SiscondjErro);
      expect((err as SiscondjErro).codigo).toBe('SESSAO_EXPIRADA');
    }
  });

  it('distingue rigorosamente valor depositado (td_saldo_conta_*) de saldo disponível (td_saldo_corrigido_conta_*)', () => {
    const htmlContas = `
      <form id="form_movimentacao_conta">
        <table id="table_contas">
          <tbody>
            <tr id="linhaConta_101">
              <td><img src="soma-ico.png"/></td>
              <td>0001000001</td>
              <td id="td_status_101">Ativa</td>
              <td id="td_saldo_conta_101">R$ 50.000,00</td>
              <td id="td_saldo_corrigido_conta_101">R$ 0,00</td>
            </tr>
            <tr id="linhaConta_102">
              <td><img src="soma-ico.png"/></td>
              <td>0001000002</td>
              <td id="td_status_102">Ativa</td>
              <td id="td_saldo_conta_102">R$ 10.000,00</td>
              <td id="td_saldo_corrigido_conta_102">R$ 1.250,40</td>
            </tr>
            <tr id="linhaConta_103">
              <td><img src="soma-ico.png"/></td>
              <td>0001000003</td>
              <td id="td_status_103">Ativa</td>
              <td id="td_saldo_conta_103">R$ 8.000,00</td>
              <td id="td_saldo_corrigido_conta_103"><img src="atualizar.png" alt="Atualizar"/></td>
            </tr>
          </tbody>
        </table>
      </form>
    `;

    const contas = parsearContasHtmlSiscondj(htmlContas);
    expect(contas).toHaveLength(3);

    // Conta 101: depositado R$ 50.000,00, mas saldo disponível é R$ 0,00
    expect(contas[0]?.depositadoValor).toBe(50000);
    expect(contas[0]?.totalDisponivelValor).toBe(0);
    expect(contas[0]?.temValorNoHtml).toBe(false);
    expect(contas[0]?.valorHtmlExplicito).toBe(true);

    // Conta 102: saldo disponível explícito no HTML (não confunde com depositado 10.000)
    expect(contas[1]?.depositadoValor).toBe(10000);
    expect(contas[1]?.totalDisponivelValor).toBe(1250.4);
    expect(contas[1]?.temValorNoHtml).toBe(true);

    // Conta 103: veio com <img> -> exige consulta via API obterSaldo/{idConta}
    expect(contas[2]?.depositadoValor).toBe(8000);
    expect(contas[2]?.temImgAtualizar).toBe(true);
    expect(contas[2]?.valorHtmlExplicito).toBe(false);
    expect(contas[2]?.totalDisponivelValor).toBe(0);
  });

  it('executa fluxo de 3 níveis (HTML -> obterSaldo/{idConta} -> parcelas paginadas até emptyList: true) e formata HTML', async () => {
    const htmlResposta = `
      <form id="form_movimentacao_conta">
        <table id="table_contas">
          <tbody>
            <tr id="linhaConta_501">
              <td>+</td>
              <td>4400112233</td>
              <td id="td_status_501">Ativa</td>
              <td id="td_saldo_conta_501">R$ 20.000,00</td>
              <td id="td_saldo_corrigido_conta_501"><img src="atualizar.png"/></td>
            </tr>
            <tr id="linhaParcela_501_9001">
              <td></td>
              <td>1</td>
              <td>10/02/2025</td>
              <td>Empresa Ficticia A</td>
              <td>00.000.000/0001-00</td>
              <td id="td_saldo_parcela_depositado_9001">R$ 10.000,00</td>
              <td></td>
              <td></td>
              <td id="td_saldo_parcela_saldo_9001"></td>
            </tr>
            <tr id="linhaParcela_501_9002">
              <td></td>
              <td>2</td>
              <td>15/03/2025</td>
              <td>Empresa Ficticia B</td>
              <td>00.000.000/0002-00</td>
              <td id="td_saldo_parcela_depositado_9002">R$ 10.000,00</td>
              <td></td>
              <td></td>
              <td id="td_saldo_parcela_saldo_9002"></td>
            </tr>
          </tbody>
        </table>
      </form>
    `;

    const urlsChamadas: string[] = [];
    const httpMock: SiscondjHttpFn = async (req) => {
      urlsChamadas.push(`${req.method} ${req.url.split('?')[0]}`);

      if (req.url.includes('/movimentacao/conta/buscar')) {
        return { status: 200, responseText: htmlResposta };
      }
      if (req.url.includes('/obterSaldo/501/parcelas/0/3')) {
        return {
          status: 200,
          responseText: JSON.stringify([
            { idParcela: '9001', valorSaldoCorrigido: 1500.25, valorSaldoCorrigidoFormatado: 'R$ 1.500,25' },
          ]),
        };
      }
      if (req.url.includes('/obterSaldo/501/parcelas/1/3')) {
        return {
          status: 200,
          responseText: JSON.stringify([
            { idParcela: '9002', valorSaldoCorrigido: 500.75, valorSaldoCorrigidoFormatado: 'R$ 500,75' },
          ]),
        };
      }
      if (req.url.includes('/obterSaldo/501/parcelas/2/3')) {
        return {
          status: 200,
          responseText: JSON.stringify({ emptyList: true }),
        };
      }
      if (req.url.includes('/obterSaldo/501')) {
        return {
          status: 200,
          responseText: JSON.stringify({
            codigoRetorno: '0',
            valorSaldoCorrigido: 2001.0,
            valorSaldoCorrigidoFormatado: 'R$ 2.001,00',
          }),
        };
      }
      return { status: 404, responseText: '' };
    };

    const eventos: ProgressoSiscondj[] = [];
    const resultado = await consultarSaldoProcessoSiscondj(
      '0000001-00.2025.5.02.0001',
      httpMock,
      (ev) => eventos.push(ev),
      { hostAlvara: 'alvaraeletronico.trt2.jus.br' },
    );

    expect(resultado.sessao).toBe('ativa');
    expect(resultado.contasComSaldo).toHaveLength(1);
    expect(resultado.totalDisponivelGeral).toBeCloseTo(2001.0, 2);
    expect(resultado.contas[0]?.origemSaldo).toBe('api-conta');
    expect(resultado.contas[0]?.paginasLidas).toBe(2);
    expect(resultado.contas[0]?.parcelasFecharam).toBe(true);
    expect(urlsChamadas).toEqual([
      'POST https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/movimentacao/conta/buscar',
      'GET https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/501',
      'GET https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/501/parcelas/0/3',
      'GET https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/501/parcelas/1/3',
      'GET https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/relatorios/extrato/conta/obterSaldo/501/parcelas/2/3',
    ]);
    expect(eventos.some((e) => e.etapa === 'sessao' && e.status === 'concluido')).toBe(true);

    const htmlResumo = formatarResumoSaldoHtml(resultado, new Date(2025, 3, 20));
    expect(htmlResumo).toContain('Data da conferência: 20/04/2025');
    expect(htmlResumo).toContain('Conta judicial: 4400112233');
    expect(htmlResumo).toContain('2.001,00');
    expect(htmlResumo).toContain('10/02/2025 - Empresa Ficticia A');
    expect(htmlResumo).toContain('15/03/2025 - Empresa Ficticia B');
    expect(htmlResumo).toContain('class="corpo"');
  });

  it('respeita o limite máximo de 60 páginas na paginação de parcelas caso emptyList nunca venha', async () => {
    const httpInfinito = vi.fn<SiscondjHttpFn>(async () => ({
      status: 200,
      responseText: JSON.stringify([{ idParcela: '1', valorSaldoCorrigido: 10 }]),
    }));

    const pag = await buscarParcelasPaginadasSiscondj('999', httpInfinito);
    expect(pag.paginasLidas).toBe(MAX_PAGINAS_PARCELAS_SISCONDJ);
    expect(httpInfinito).toHaveBeenCalledTimes(60);
    expect(pag.encerradoPorEmptyList).toBe(false);
  });

  it('registrarModuloAlvara registra UM único card unificado com ação secundária SISCONDJ', () => {
    const registry = new ModuleRegistry();
    registrarModuloAlvara(registry);
    const modulos = registry.listar('modulo');
    expect(modulos).toHaveLength(1);
    expect(modulos[0]?.id).toBe('alvara');
    expect(modulos[0]?.nome).toBe('⚖️ Elaborar Alvará');
    const sec = modulos[0]?.acoesSecundarias ?? [];
    expect(sec.find((a) => a.id === 'alvara_contas_siscon')?.label).toBe('🏦 Contas Cadastradas (SISCON)');
    expect(sec.find((a) => a.id === 'alvara_saldo_siscondj')?.label).toBe('💰 Saldo / Parcelas SISCONDJ');
  });
});

describe('Módulo Alvará — fluxo completo migrado (Coleta -> Painel 1 -> SISCONDJ/SIF -> Painel 2)', () => {
  it('coleta dados do processo via API, cria estado com preenchimento automático e monta URLs SISCONDJ/SIF', async () => {
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: async (input) => {
        const url = String(input);
        if (url.endsWith('/processos/id/999001')) {
          return criarRespostaJson({ id: 999001, numero: '0000001-00.2025.5.02.0001' });
        }
        if (url.endsWith('/processos/id/999001/partes')) {
          return criarRespostaJson({
            ATIVO: [
              {
                nome: 'Autor Exemplo',
                documento: '111.222.333-44',
                representantes: [
                  { nome: 'Advogado Autor Exemplo', documento: '555.666.777-88', numeroOab: 'SP12345' },
                ],
              },
            ],
            PASSIVO: [
              {
                nome: 'Empresa Re Exemplo Ltda',
                documento: '12.345.678/0001-99',
                representantes: [
                  { nome: 'Advogado Re Exemplo', documento: '999.888.777-66', numeroOab: 'SP54321' },
                ],
              },
            ],
            TERCEIROS: [{ nome: 'Perito Contabil Exemplo', documento: '222.333.444-55', tipo: 'Perito' }],
          });
        }
        if (url.endsWith('/processos/id/999001/peritos')) {
          return criarRespostaJson([{ nome: 'Perito Contabil Exemplo', documento: '222.333.444-55' }]);
        }
        return criarRespostaJson({}, 404);
      },
      getCookieString: () => '',
    });

    const dadosProc = await buscarDadosProcessoAlvara(999001, client);
    expect(dadosProc?.numero).toBe('0000001-00.2025.5.02.0001');
    expect(dadosProc?.partes.ativo[0]?.representantes[0]?.nome).toBe('Advogado Autor Exemplo');
    expect(dadosProc?.peritos[0]?.nome).toBe('Perito Contabil Exemplo');

    const valores = extrairValoresDecisao(
      'Libere-se ao exequente seu crédito no valor de R$ 5.000,00. ' +
        'Libere-se ao patrono da parte autora seus honorários de R$ 750,00. ' +
        'Recolham-se custas de R$ 100,00.',
    );

    const estado = criarEstadoAlvara(valores, dadosProc);
    expect(estado.itens.map((i) => i.id)).toEqual([
      'credito',
      'custas',
      'honorarios-advocaticios-autor',
    ]);
    expect(estado.itens[0]?.destinatarioNome).toBe('Advogado Autor Exemplo');
    expect(estado.itens[0]?.destinatarioDocumento).toBe('555.666.777-88');

    salvarEstadoAlvara(estado);
    const carregado = carregarEstadoAlvara();
    expect(carregado?.processo?.numero).toBe('0000001-00.2025.5.02.0001');
    expect(carregado?.itens).toHaveLength(3);

    const urlSiscondj = obterUrlSiscondj(
      '0000001-00.2025.5.02.0001',
      'avjtSiscondjConsultarAlvaras0000001-00.2025.5.02.0001',
    );
    expect(urlSiscondj).toContain('https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/movimentacao/conta/new?numeroDoProcesso=');

    const urlSif = obterUrlSif('0000001-00.2025.5.02.0001', '1234567890');
    expect(urlSif).toContain('/sif/alvara/incluir/00000010020255020001/104/1234567890');
  });

  it('abre o Painel 1, adiciona verba manual e dispara abertura do SISCONDJ pelo botão Criar alvarás', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const valores = extrairValoresDecisao('Libere-se ao exequente seu crédito de R$ 2.500,00.');
    const estado = criarEstadoAlvara(valores, {
      processoId: '888',
      numero: '0000002-00.2025.5.02.0001',
      partes: { ativo: [], passivo: [], outros: [] },
      peritos: [],
      consultadoEm: new Date().toISOString(),
    });

    const overlay = abrirOverlayAlvara(estado);
    expect(document.getElementById(ALVARA_OVERLAY_ID)).toBe(overlay);
    expect(overlay.querySelectorAll('[data-alvara-card]')).toHaveLength(1);

    // Adiciona verba manual Custas
    const selNovo = overlay.querySelector<HTMLSelectElement>('[data-novo-tipo]')!;
    selNovo.value = 'Custas';
    overlay.querySelector<HTMLButtonElement>('[data-adicionar-tipo]')!.click();
    expect(overlay.querySelectorAll('[data-alvara-card]')).toHaveLength(2);

    // Clica em Criar alvarás (SISCONDJ)
    overlay.querySelector<HTMLButtonElement>('[data-criar-alvaras]')!.click();
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://alvaraeletronico.trt2.jus.br/portaltrtsp/pages/movimentacao/conta/new'),
      '_blank',
    );

    const resDireto = iniciarFluxoSiscondj(estado);
    expect(resDireto.iniciado).toBe(true);
    expect(resDireto.url).toContain('alvaraeletronico.trt2.jus.br');

    overlay.remove();
    openSpy.mockRestore();
  });

  it('preenche DARF de imposto de renda e alerta quando faltam dados', async () => {
    document.body.innerHTML = `
      <select id="cb_tipoFinalidade"><option value="DARF">DARF</option></select>
      <select id="cb_tipoBeneficiario"><option value="1">Autor</option></select>
      <select id="comboBeneficiario"><option value="0">Selecione</option><option value="12345678901">Pessoa Exemplo</option></select>
      <input name="finalidadeDARF.codigo.id" />
      <input name="finalidadeDARF.numeroReferencia" />
      <input name="finalidadeDARF.periodoApuracao" />
      <input name="finalidadeDARF.dataVencimento" />
      <input name="finalidadeDARF.valorPrincipal" />
      <select id="cb_tipoResgate"><option value="RESGATE_PARCIAL">Parcial</option></select>
      <input id="valor_real" />
      <input type="radio" id="rb_comCorrecao" />
    `;
    const status = vi.fn();
    registrarStatusDockSiscondj(status);
    const item = {
      id: 'ir', tipo: 'Imposto de Renda', valor: 'R$ 125,50', destinoTipo: 'DARF',
      destinatarioNome: 'Pessoa Exemplo', destinatarioDocumento: '123.456.789-01',
      codigoReceita: '1889', dataApuracao: '31/01/2026', dados: null,
    };
    await executarPreenchimentoSiscondj(item.tipo, item);
    const campo = (nome: string) => document.querySelector<HTMLInputElement>(`[name="finalidadeDARF.${nome}"]`)!;
    expect(campo('codigo.id').value).toBe('1889');
    expect(campo('numeroReferencia').value).toBe('12345678901');
    expect(campo('periodoApuracao').value).toBe('31/01/2026');
    expect(campo('valorPrincipal').value).toBe('125,50');
    expect(campo('dataVencimento').value).toBe('');
    expect(status).toHaveBeenLastCalledWith(expect.stringContaining('vencimento'), 'warn');

    campo('dataVencimento').value = '27/02/2026';
    await executarPreenchimentoSiscondj(item.tipo, item);
    expect(campo('dataVencimento').value).toBe('27/02/2026');
    expect(status).toHaveBeenLastCalledWith(expect.stringContaining('preenchido'), 'ok');
    registrarStatusDockSiscondj(() => {});
    document.body.innerHTML = '';
  });

  it('lê contas/parcelas do DOM do SISCONDJ e preenche formulário de Crédito em conta BB', async () => {
    document.body.innerHTML = `
      <table id="table_contas">
        <tr id="linhaConta_777">
          <td>+</td>
          <td>000777888</td>
          <td id="td_saldo_corrigido_conta_777">R$ 3.450,00</td>
        </tr>
        <tr id="contaId_777" class="subtabela">
          <td>
            <table>
              <tr id="linhaParcela_777_1">
                <td><input type="checkbox" name="parcelasSelecionadas" /></td>
                <td id="td_saldo_parcela_saldo_1">R$ 3.450,00</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
      <select id="cb_tipoFinalidade">
        <option value="CREDITO_CONTA_BB">BB</option>
        <option value="CREDITO_CONTA_OUTRO_BANCO">Outro</option>
      </select>
      <select id="cb_tipoBeneficiario">
        <option value="1">Autor</option>
      </select>
      <select id="comboBeneficiario">
        <option value="0">Selecione</option>
        <option value="55566677788">Advogado Autor Exemplo</option>
      </select>
      <input type="radio" id="rb_beneficiarioTitularContaTrue" />
      <input name="finalidadeCreditoEmContaBB.contaBancaria.agencia" />
      <input name="finalidadeCreditoEmContaBB.contaBancaria.conta" />
      <select id="cb_tipoCredito">
        <option value="CONTA_CORRENTE">CC</option>
        <option value="POUPANCA">Poup</option>
      </select>
      <select id="cb_tipoResgate">
        <option value="RESGATE_PARCIAL">Parcial</option>
      </select>
      <input id="valor_real" />
      <input type="radio" id="rb_comCorrecao" />
    `;

    const contas = lerContasJudiciaisDom();
    expect(contas).toHaveLength(1);
    expect(contas[0]?.id).toBe('777');
    expect(contas[0]?.saldoValor).toBe(3450);

    const parcelas = lerParcelasContaDom('777');
    expect(parcelas).toHaveLength(1);
    expect(parcelas[0]?.saldoValor).toBe(3450);

    await executarPreenchimentoSiscondj('Crédito do exequente', {
      id: 'credito',
      tipo: 'Crédito do exequente',
      valor: 'R$ 1.200,00',
      destinoTipo: 'Transferência para conta do advogado',
      destinatarioNome: 'Advogado Autor Exemplo',
      destinatarioDocumento: '555.666.777-88',
      dados: {
        banco: '001 - Banco do Brasil',
        agencia: '1234',
        conta: '56789-0',
        tipoConta: 'Corrente',
      },
    });

    expect((document.getElementById('cb_tipoFinalidade') as HTMLSelectElement).value).toBe('CREDITO_CONTA_BB');
    expect((document.getElementById('cb_tipoBeneficiario') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('comboBeneficiario') as HTMLSelectElement).value).toBe('55566677788');
    expect(
      (document.querySelector('[name="finalidadeCreditoEmContaBB.contaBancaria.agencia"]') as HTMLInputElement)
        .value,
    ).toBe('1234');
    expect(
      (document.querySelector('[name="finalidadeCreditoEmContaBB.contaBancaria.conta"]') as HTMLInputElement)
        .value,
    ).toBe('56789-0');
    expect((document.getElementById('valor_real') as HTMLInputElement).value).toBe('1.200,00');
    expect((document.getElementById('rb_comCorrecao') as HTMLInputElement).checked).toBe(true);
    document.body.innerHTML = '';
  });
});

describe('Catálogo Padrão de Ações com divisores nomeados', () => {
  it('possui divisores nomeados nas abas esperadas e abrirConferencia="nao" nos despachos com assinar="sim"', () => {
    const grupos = CATALOGO_REFERENCIA;
    const idsGrupos = grupos.map((g) => g.id);
    expect(idsGrupos).toEqual([
      'despacho',
      'peticao',
      'autogigs',
      'anexar',
      'comunicacao',
      'movimento',
      'ferramentas',
    ]);

    const peticao = grupos.find((g) => g.id === 'peticao')!;
    expect(peticao.nome).toBe('Petição');
    const divisoresPeticao = peticao.itens
      .filter((i): i is DivisorItem => i.tipo === 'divisor')
      .map((d) => d.rotulo);
    expect(divisoresPeticao).toEqual(['Geral', 'Conhecimento', 'Liquidação', 'Execução']);
    const acoesPeticao = peticao.itens.filter((i): i is AcaoBotaoItem => i.tipo === 'acao');
    expect(acoesPeticao).toHaveLength(29);
    expect(new Set(acoesPeticao.map((a) => a.id)).size).toBe(29);
    expect(new Set(acoesPeticao.map((a) => String(a.payload.modelo ?? ''))).size).toBe(29);
    for (const acao of acoesPeticao) {
      expect(acao.categoria).toBe('peticao');
      expect(acao.id).toMatch(/^pet-xp/);
      expect(String(acao.payload.modelo)).toMatch(/^xp/);
      expect(acao.nome.toLowerCase().startsWith('xp')).toBe(false);
    }

    const despacho = grupos.find((g) => g.id === 'despacho')!;
    const divisoresDespacho = despacho.itens
      .filter((i): i is DivisorItem => i.tipo === 'divisor')
      .map((d) => d.rotulo);
    expect(divisoresDespacho).toEqual(
      expect.arrayContaining([
        'Conhecimento / Saneamento',
        'Perícia',
        'Liquidação / Cálculos',
        'Execução / Alvará',
      ]),
    );

    const acoesDespacho = despacho.itens.filter((i): i is AcaoBotaoItem => i.tipo === 'acao');
    const despachosComAssinar = acoesDespacho.filter((a) => a.payload.assinar === 'sim');
    expect(despachosComAssinar.length).toBeGreaterThan(0);
    for (const acao of despachosComAssinar) {
      expect(acao.abrirConferencia).not.toBe('nao');
    }

    const gigs = grupos.find((g) => g.id === 'autogigs')!;
    const divisoresGigs = gigs.itens
      .filter((i): i is DivisorItem => i.tipo === 'divisor')
      .map((d) => d.rotulo);
    expect(divisoresGigs).toEqual(
      expect.arrayContaining(['Prazos', 'Comentários', 'Lembretes (Post-it API)']),
    );
  });

  it('não contém hardcodes pessoais nem nomes reais de servidores ou empresas', () => {
    const serializadoRef = JSON.stringify(criarCatalogoReferencia('')).toLowerCase();
    const serializadoBasico = JSON.stringify(criarCatalogoBasicoInstalacao('')).toLowerCase();

    const proibidos = [
      'silas',
      'ana l',
      'bruna',
      'silvia',
      'ingrid',
      'victor',
      'rogerio',
      'ameplan',
      'baker',
      'spsyn',
    ];
    for (const termo of proibidos) {
      expect(serializadoRef).not.toContain(termo);
      expect(serializadoBasico).not.toContain(termo);
    }

    const ferramentas = criarCatalogoBasicoInstalacao('').find((g) => g.id === 'ferramentas')!;
    const limparUsuario = ferramentas.itens.find(
      (i): i is AcaoBotaoItem => i.tipo === 'acao' && i.id === 'ferr_limpar_gigs_usuario',
    );
    expect(limparUsuario?.nome).toBe('Limpar GIGS do Usuário');
    expect(limparUsuario?.payload.usarUsuarioPadrao).toBe(true);
  });
});
