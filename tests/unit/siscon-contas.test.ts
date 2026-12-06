import { describe, expect, it } from 'vitest';
import {
  SISCON_CONTAS_BASE,
  SisconContasHttpTransport,
  consultarContasCadastradasSiscon,
  formatarTextoContaSisconAud,
  validarUrlSisconContas,
} from '@/modules/alvara/siscon-contas';

describe('SISCON Contas Bancárias Cadastradas (aplicacoes1.trt2.jus.br)', () => {
  it('valida estritamente URLs de adv-dados-bancarios-consulta', () => {
    expect(validarUrlSisconContas(`${SISCON_CONTAS_BASE}/index`)).toBe(true);
    expect(validarUrlSisconContas(`${SISCON_CONTAS_BASE}/advogado?id=42`)).toBe(true);
    expect(validarUrlSisconContas('https://alvaraeletronico.trt2.jus.br/siscondj/')).toBe(false);
    expect(validarUrlSisconContas('https://aplicacoes1.trt2.jus.br/outro-sistema')).toBe(false);
  });

  it('executa fluxo ViewState -> POST advogado -> detalhe HTML e formata texto AUD', async () => {
    const transport: SisconContasHttpTransport = async (req) => {
      if (req.method === 'GET' && req.url.endsWith('/index')) {
        return {
          status: 200,
          responseText: '<input name="javax.faces.ViewState" id="javax.faces.ViewState" value="VS123" />',
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/index')) {
        return {
          status: 200,
          responseText: `<table><tr><td><a href="/adv-dados-bancarios-consulta/advogado?id=777">Ver</a></td><td>Nome</td><td>123456</td><td>SP</td><td>Definitivo</td></tr></table>`,
        };
      }
      if (req.method === 'GET' && req.url.endsWith('/advogado?id=777')) {
        return {
          status: 200,
          responseText: `
            <div><label>Nome:</label><span class="readonly">FULANO ADVOGADO</span></div>
            <div><label>CPF:</label><span class="readonly">123.456.789-01</span></div>
            <h4>Dados Bancários - Banco do Brasil</h4>
            <div><label>Conta Jurídica:</label><span class="readonly">Não</span></div>
            <div><label>Banco:</label><span class="readonly">001 - Banco do Brasil</span></div>
            <div><label>Agência:</label><span class="readonly">1234-5</span></div>
            <div><label>Conta:</label><span class="readonly">98765-0</span></div>
            <div><label>Tipo:</label><span class="readonly">Corrente</span></div>
          `,
        };
      }
      throw new Error(`Unexpected request: ${req.method} ${req.url}`);
    };

    const res = await consultarContasCadastradasSiscon('123.456.789-01', { transport });
    expect(res.status).toBe('found');
    expect(res.origem).toBe('Advogado (/index)');
    expect(res.data?.banco).toBe('001 - Banco do Brasil');
    expect(res.data?.agencia).toBe('1234-5');
    expect(res.data?.conta).toBe('98765-0');
    expect(res.data?.oab).toBe('123456');

    const textoAud = formatarTextoContaSisconAud(res, '12345678901');
    expect(textoAud).toContain('Nome: FULANO ADVOGADO  CPF/CNPJ: 123.456.789-01');
    expect(textoAud).toContain('98765-0, agência 1234-5, do Banco 001 - Banco do Brasil');
  });

  it('faz fallback de Advogado (/index) para Pessoa Física (/consulta-pf) com aviso', async () => {
    const transport: SisconContasHttpTransport = async (req) => {
      if (req.method === 'GET' && (req.url.endsWith('/index') || req.url.endsWith('/consulta-pf'))) {
        return {
          status: 200,
          responseText: '<input name="javax.faces.ViewState" value="VS456" />',
        };
      }
      if (req.method === 'POST' && req.url.endsWith('/index')) {
        return { status: 200, responseText: 'Nenhum advogado encontrado.' };
      }
      if (req.method === 'POST' && req.url.endsWith('/consulta-pf')) {
        return {
          status: 200,
          responseText: '<a href="/adv-dados-bancarios-consulta/pessoa-fisica?id=888">Ver</a>',
        };
      }
      if (req.method === 'GET' && req.url.endsWith('/pessoa-fisica?id=888')) {
        return {
          status: 200,
          responseText: `
            <div><label>Nome:</label><span class="readonly">MARIA PARTE</span></div>
            <div><label>CPF:</label><span class="readonly">222.333.444-55</span></div>
            <h4>Dados Bancários</h4>
            <div><label>Banco:</label><span class="readonly">104 - Caixa</span></div>
            <div><label>Agência:</label><span class="readonly">0100</span></div>
            <div><label>Conta:</label><span class="readonly">5555-1</span></div>
          `,
        };
      }
      throw new Error(`Unexpected request: ${req.method} ${req.url}`);
    };

    const res = await consultarContasCadastradasSiscon('222.333.444-55', { transport });
    expect(res.status).toBe('found');
    expect(res.origem).toBe('Pessoa Física (/consulta-pf)');
    expect(res.atencao).toContain('Não encontrado em Advogados');
    expect(res.data?.banco).toBe('104 - Caixa');
  });
});
