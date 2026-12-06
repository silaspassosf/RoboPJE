import {
  DadosDecjuiz,
  ResultadoCertidaoInfojud,
  ResultadoParseDecjuiz,
  SocioCertidaoInfojud,
  decodificarHtmlIso88591,
  formatarDocumentoBr,
  parsearHtmlDecjuiz,
} from './decjuiz';

export const ECAC_DECJUIZ_BASE = 'https://cav.receita.fazenda.gov.br/Servicos/ATSDR/Decjuiz/';
export const ECAC_LOGIN_URL = 'https://cav.receita.fazenda.gov.br/ecac/';

export interface InfojudHttpResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  buffer: ArrayBuffer;
}

export type InfojudHttpTransport = (url: string, timeoutMs: number) => Promise<InfojudHttpResponse>;

export interface ConsultaDocumentoInfojudOptions {
  consultarSocio?: boolean;
  timeoutMs?: number;
  transport?: InfojudHttpTransport;
}

export interface ResultadoConsultaInfojud {
  documento: string;
  tipoDoc: 'CPF' | 'CNPJ';
  ok: boolean;
  sessaoExpirada?: boolean;
  motivo?: string;
  dados?: DadosDecjuiz;
  socio?: SocioCertidaoInfojud | null;
  certidaoItem?: ResultadoCertidaoInfojud;
}

interface GmXmlHttpRequestDetails {
  method: 'GET';
  url: string;
  responseType: 'arraybuffer';
  timeout: number;
  onload: (res: {
    status: number;
    finalUrl?: string;
    responseHeaders?: string;
    response: ArrayBuffer;
  }) => void;
  onerror: () => void;
  ontimeout: () => void;
}

type GmXhrFn = (details: GmXmlHttpRequestDetails) => void;

function obterGmXmlHttpRequest(): GmXhrFn | null {
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrFn;
    GM?: { xmlHttpRequest?: GmXhrFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

function extrairContentType(headersRaw = ''): string {
  const m = headersRaw.match(/^content-type\s*:\s*([^\r\n]+)/im);
  return m?.[1]?.trim() ?? '';
}

export function validarUrlDecjuizPermitida(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'cav.receita.fazenda.gov.br' &&
      parsed.pathname.startsWith('/Servicos/ATSDR/Decjuiz/')
    );
  } catch {
    return false;
  }
}

export function montarUrlConsultaDecjuiz(docRaw: string): {
  url: string;
  digitos: string;
  tipoDoc: 'CPF' | 'CNPJ';
} {
  const digitos = String(docRaw ?? '').replace(/\D/g, '');
  if (digitos.length === 11) {
    return {
      url: `${ECAC_DECJUIZ_BASE}detalheNICPF.asp?cpf=${digitos}`,
      digitos,
      tipoDoc: 'CPF',
    };
  }
  if (digitos.length === 14) {
    return {
      url: `${ECAC_DECJUIZ_BASE}detalheNICNPJ.asp?cnpj=${digitos}`,
      digitos,
      tipoDoc: 'CNPJ',
    };
  }
  throw new Error(`Documento inválido para Infojud (esperado 11 ou 14 dígitos): "${docRaw}"`);
}

export const gmInfojudTransport: InfojudHttpTransport = (url, timeoutMs) => {
  if (!validarUrlDecjuizPermitida(url)) {
    return Promise.reject(new Error(`URL não permitida no cliente Infojud: ${url}`));
  }
  const gmXhr = obterGmXmlHttpRequest();
  if (!gmXhr) {
    return Promise.reject(
      new Error('GM_xmlhttpRequest indisponível. Atualize o script no Tampermonkey para habilitar Infojud via API.'),
    );
  }
  return new Promise<InfojudHttpResponse>((resolve, reject) => {
    gmXhr({
      method: 'GET',
      url,
      responseType: 'arraybuffer',
      timeout: timeoutMs,
      onload: (res) => {
        const buffer =
          res.response instanceof ArrayBuffer ? res.response : new ArrayBuffer(0);
        resolve({
          status: Number(res.status ?? 0),
          finalUrl: String(res.finalUrl ?? url),
          contentType: extrairContentType(res.responseHeaders),
          buffer,
        });
      },
      onerror: () => reject(new Error('Falha de rede ao consultar o e-CAC/Decjuiz.')),
      ontimeout: () => reject(new Error('Tempo esgotado ao consultar o e-CAC/Decjuiz.')),
    });
  });
};

function formatarEnderecoCompleto(d: DadosDecjuiz): string {
  if (d.enderecoRaw && d.enderecoRaw.trim()) {
    const partes = [d.enderecoRaw.trim()];
    if (d.bairro && !d.enderecoRaw.toUpperCase().includes(d.bairro.toUpperCase())) {
      partes.push(d.bairro);
    }
    if (d.municipio) {
      partes.push(d.uf ? `${d.municipio}/${d.uf}` : d.municipio);
    }
    if (d.cep) {
      partes.push(`CEP ${d.cep}`);
    }
    return partes.join(' - ');
  }
  const linha1 = [d.logradouro, d.numero, d.complemento].filter(Boolean).join(', ');
  const linha2 = [d.bairro, d.municipio && d.uf ? `${d.municipio}/${d.uf}` : d.municipio, d.cep ? `CEP ${d.cep}` : '']
    .filter(Boolean)
    .join(' - ');
  return [linha1, linha2].filter(Boolean).join(' - ');
}

async function consultarUnitario(
  docRaw: string,
  transport: InfojudHttpTransport,
  timeoutMs: number,
): Promise<{
  digitos: string;
  tipoDoc: 'CPF' | 'CNPJ';
  parsed: ResultadoParseDecjuiz;
}> {
  const { url, digitos, tipoDoc } = montarUrlConsultaDecjuiz(docRaw);
  const resp = await transport(url, timeoutMs);
  const html = decodificarHtmlIso88591(resp.buffer, resp.contentType);
  const parsed = parsearHtmlDecjuiz(html, {
    status: resp.status,
    finalUrl: resp.finalUrl,
  });
  return { digitos, tipoDoc, parsed };
}

/**
 * Consulta diretamente CPF (11 dígitos) ou CNPJ (14 dígitos) no Decjuiz/e-CAC via GM_xmlhttpRequest.
 * Para CNPJ, se houver `cpfResponsavel` e `consultarSocio !== false`, consulta automaticamente o sócio.
 */
export async function consultarDocumentoInfojud(
  docRaw: string,
  opts: ConsultaDocumentoInfojudOptions = {},
): Promise<ResultadoConsultaInfojud> {
  const transport = opts.transport ?? gmInfojudTransport;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const { digitos, tipoDoc, parsed } = await consultarUnitario(docRaw, transport, timeoutMs);

  if (!parsed.ativo || parsed.motivo === 'sessao_inativa') {
    return {
      documento: formatarDocumentoBr(digitos),
      tipoDoc,
      ok: false,
      sessaoExpirada: true,
      motivo: 'Sessão do e-CAC inativa ou expirada. Faça login no e-CAC e tente novamente.',
    };
  }

  if (!parsed.encontrado || !parsed.dados) {
    return {
      documento: formatarDocumentoBr(digitos),
      tipoDoc,
      ok: false,
      motivo:
        parsed.motivo === 'nenhum_registro'
          ? 'Nenhum registro encontrado no Infojud.'
          : 'Resposta sem dados aproveitáveis.',
    };
  }

  const dados = parsed.dados;
  let socio: SocioCertidaoInfojud | null = null;

  if (
    tipoDoc === 'CNPJ' &&
    opts.consultarSocio !== false &&
    dados.cpfResponsavel &&
    dados.cpfResponsavel.replace(/\D/g, '').length === 11
  ) {
    try {
      const respSocio = await consultarUnitario(dados.cpfResponsavel, transport, timeoutMs);
      if (respSocio.parsed.ativo && respSocio.parsed.encontrado && respSocio.parsed.dados) {
        const ds = respSocio.parsed.dados;
        socio = {
          nome: ds.nome || 'Sócio responsável',
          cpf: formatarDocumentoBr(ds.documento || dados.cpfResponsavel),
          endereco: formatarEnderecoCompleto(ds),
        };
      }
    } catch {
      // Falha na consulta do sócio não invalida a consulta principal da empresa
    }
  }

  const certidaoItem: ResultadoCertidaoInfojud = {
    tipo: tipoDoc === 'CNPJ' ? 'EMPRESA' : 'PF',
    tipoDoc,
    nome: dados.nome || formatarDocumentoBr(digitos),
    documento: formatarDocumentoBr(dados.documento || digitos),
    endereco: formatarEnderecoCompleto(dados),
    socio,
  };

  return {
    documento: certidaoItem.documento,
    tipoDoc,
    ok: true,
    dados,
    socio,
    certidaoItem,
  };
}
