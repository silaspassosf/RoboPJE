import { describe, expect, it } from 'vitest';
import {
  ECAC_DECJUIZ_BASE,
  InfojudHttpTransport,
  consultarDocumentoInfojud,
  montarUrlConsultaDecjuiz,
  validarUrlDecjuizPermitida,
} from '@/modules/infojud/ecac-client';

function toLatin1Buffer(str: string): ArrayBuffer {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes.buffer;
}

describe('Infojud e-CAC client (API direta)', () => {
  it('monta URL correta para CPF e CNPJ e valida domínio restrito ao Decjuiz', () => {
    const rCpf = montarUrlConsultaDecjuiz('123.456.789-01');
    expect(rCpf.tipoDoc).toBe('CPF');
    expect(rCpf.url).toBe(`${ECAC_DECJUIZ_BASE}detalheNICPF.asp?cpf=12345678901`);

    const rCnpj = montarUrlConsultaDecjuiz('12.345.678/0001-99');
    expect(rCnpj.tipoDoc).toBe('CNPJ');
    expect(rCnpj.url).toBe(`${ECAC_DECJUIZ_BASE}detalheNICNPJ.asp?cnpj=12345678000199`);

    expect(validarUrlDecjuizPermitida(rCpf.url)).toBe(true);
    expect(validarUrlDecjuizPermitida('https://alvaraeletronico.trt2.jus.br/foo')).toBe(false);
    expect(validarUrlDecjuizPermitida('https://cav.receita.fazenda.gov.br.evil.tld/Servicos/ATSDR/Decjuiz/x')).toBe(false);
  });

  it('consulta CPF em ISO-8859-1 e retorna item pronto para certidão API', async () => {
    const htmlCpf = `
      <html><body>
        <table>
          <tr><td class="azulEsquerdaNeg">Nome Completo:</td><td>JOÃO DA SILVA</td></tr>
          <tr><td class="azulEsquerdaNeg">CPF:</td><td>123.456.789-01</td></tr>
          <tr><td class="azulEsquerdaNeg">Endereço:</td><td>RUA SÃO PAULO, 100</td></tr>
          <tr><td class="azulEsquerdaNeg">Bairro:</td><td>CENTRO</td></tr>
          <tr><td class="azulEsquerdaNeg">Município:</td><td>SÃO PAULO</td></tr>
          <tr><td class="azulEsquerdaNeg">UF:</td><td>SP</td></tr>
          <tr><td class="azulEsquerdaNeg">CEP:</td><td>01001000</td></tr>
        </table>
      </body></html>
    `;
    const transport: InfojudHttpTransport = async (url) => ({
      status: 200,
      finalUrl: url,
      contentType: 'text/html; charset=iso-8859-1',
      buffer: toLatin1Buffer(htmlCpf),
    });

    const res = await consultarDocumentoInfojud('123.456.789-01', { transport });
    expect(res.ok).toBe(true);
    expect(res.certidaoItem?.nome).toContain('JOÃO');
    expect(res.certidaoItem?.endereco).toContain('RUA SÃO PAULO, 100');
  });

  it('detecta sessão expirada do e-CAC sem lançar exceção', async () => {
    const transport: InfojudHttpTransport = async () => ({
      status: 200,
      finalUrl: 'https://cav.receita.fazenda.gov.br/autenticacao/login',
      contentType: 'text/html',
      buffer: toLatin1Buffer('<html><body>Faça login no e-CAC</body></html>'),
    });

    const res = await consultarDocumentoInfojud('12345678901', { transport });
    expect(res.ok).toBe(false);
    expect(res.sessaoExpirada).toBe(true);
  });
});
