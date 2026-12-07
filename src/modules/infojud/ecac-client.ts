import {
  DadosDecjuiz,
  ResultadoCertidaoInfojud,
  ResultadoParseDecjuiz,
  SocioCertidaoInfojud,
  decodificarHtmlIso88591,
  formatarDocumentoBr,
  normalizarCep8Digitos,
  parsearEnderecoRaw,
  parsearHtmlDecjuiz,
} from './decjuiz';

export const ECAC_DECJUIZ_BASE = 'https://cav.receita.fazenda.gov.br/Servicos/ATSDR/Decjuiz/';
export const ECAC_LOGIN_URL =
  'https://cav.receita.fazenda.gov.br/ecac/Aplicacao.aspx?id=5032&origem=pesquisa';

export const GM_KEY_STATUS = 'GOD_STATUS';
export const GM_KEY_DADOS_CAPTURA = 'GOD_DADOS_CAPTURA';
export const GM_KEY_TIPO_ORIGEM = 'GOD_TIPO_ORIGEM';

export interface InfojudHttpResponse {
  status: number;
  finalUrl: string;
  contentType: string;
  buffer: ArrayBuffer;
}

export type InfojudHttpTransport = (url: string, timeoutMs: number) => Promise<InfojudHttpResponse>;

export interface EnderecoCepInfojud {
  logradouro: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
}

export interface ConsultaDocumentoInfojudOptions {
  consultarSocio?: boolean;
  timeoutMs?: number;
  transport?: InfojudHttpTransport;
  /** Permite fallback por aba e-CAC (`GM_openInTab` + `GOD_STATUS`/`GOD_DADOS_CAPTURA`) se HTTP falhar por sessão/redirect. */
  usarFallbackAba?: boolean;
  /** Timeout (ms) específico do fallback por aba (default: 40000). */
  timeoutAbaMs?: number;
}

export interface ResultadoConsultaInfojud {
  documento: string;
  tipoDoc: 'CPF' | 'CNPJ';
  ok: boolean;
  via?: 'http' | 'aba';
  sessaoExpirada?: boolean;
  motivo?: string;
  dados?: DadosDecjuiz;
  socio?: SocioCertidaoInfojud | null;
  certidaoItem?: ResultadoCertidaoInfojud;
}

interface GmXmlHttpRequestDetails {
  method: 'GET';
  url: string;
  responseType?: 'arraybuffer' | 'text' | 'json';
  headers?: Record<string, string>;
  timeout?: number;
  onload: (res: {
    status: number;
    finalUrl?: string;
    responseHeaders?: string;
    response: unknown;
    responseText?: string;
  }) => void;
  onerror: () => void;
  ontimeout: () => void;
}

type GmXhrFn = (details: GmXmlHttpRequestDetails) => void;
type GmOpenInTabFn = (
  url: string,
  opts?: { active?: boolean; insert?: boolean },
) => { close?: () => void } | null | undefined;
type GmValueChangeListenerFn = (
  name: string,
  cb: (name: string, oldVal: unknown, newVal: unknown, remote: boolean) => void,
) => number;
type GmRemoveValueChangeListenerFn = (listenerId: number) => void;

interface GmBridgeGlobals {
  GM_xmlhttpRequest?: GmXhrFn;
  GM_setValue?: (key: string, value: string) => void;
  GM_getValue?: (key: string, defaultValue?: string) => string | undefined;
  GM_openInTab?: GmOpenInTabFn;
  GM_addValueChangeListener?: GmValueChangeListenerFn;
  GM_removeValueChangeListener?: GmRemoveValueChangeListenerFn;
  GM?: {
    xmlHttpRequest?: GmXhrFn;
  };
}

function obterGmGlobals(): GmBridgeGlobals {
  return globalThis as unknown as GmBridgeGlobals;
}

function obterGmXmlHttpRequest(): GmXhrFn | null {
  const g = obterGmGlobals();
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

export function gmSetValorInfojud(chave: string, valor: string): void {
  const g = obterGmGlobals();
  if (typeof g.GM_setValue === 'function') {
    g.GM_setValue(chave, String(valor));
    return;
  }
  try {
    localStorage.setItem(chave, String(valor));
  } catch {
    // ambiente sem localStorage
  }
}

export function gmGetValorInfojud(chave: string, fallback = ''): string {
  const g = obterGmGlobals();
  if (typeof g.GM_getValue === 'function') {
    const v = g.GM_getValue(chave, fallback);
    return v !== null && v !== undefined ? String(v) : fallback;
  }
  try {
    const v = localStorage.getItem(chave);
    return v !== null ? v : fallback;
  } catch {
    return fallback;
  }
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
      url: `${ECAC_DECJUIZ_BASE}detalheNICPF.asp?NI=${digitos}`,
      digitos,
      tipoDoc: 'CPF',
    };
  }
  if (digitos.length === 14) {
    return {
      url: `${ECAC_DECJUIZ_BASE}detalheNICNPJ.asp?NI=${digitos}`,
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
      new Error(
        'GM_xmlhttpRequest indisponível. Atualize o script no Tampermonkey para habilitar Infojud via API.',
      ),
    );
  }
  return new Promise<InfojudHttpResponse>((resolve, reject) => {
    gmXhr({
      method: 'GET',
      url,
      responseType: 'arraybuffer',
      timeout: timeoutMs,
      onload: (res) => {
        const buffer = res.response instanceof ArrayBuffer ? res.response : new ArrayBuffer(0);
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

// ── Busca de CEP (ViaCEP -> BrasilAPI -> BrasilCEP via GM_xmlhttpRequest com fallback fetch) ──

const cacheCepInfojud = new Map<string, EnderecoCepInfojud | null>();

export function limparCacheCepInfojud(): void {
  cacheCepInfojud.clear();
}

async function fetchJsonCep(url: string, timeoutMs = 8000): Promise<Record<string, unknown> | null> {
  const gmXhr = obterGmXmlHttpRequest();
  if (gmXhr) {
    try {
      const texto = await new Promise<string | null>((resolve) => {
        gmXhr({
          method: 'GET',
          url,
          headers: { Accept: 'application/json' },
          timeout: timeoutMs,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300) {
              resolve(String(res.responseText ?? res.response ?? ''));
            } else {
              resolve(null);
            }
          },
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
      });
      if (texto) {
        return JSON.parse(texto) as Record<string, unknown>;
      }
    } catch {
      // Fallback para fetch
    }
  }

  try {
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) return null;
    return (await resp.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Consulta endereço completo por CEP (8 dígitos) em cascata:
 * ViaCEP -> BrasilAPI -> BrasilCEP, via `GM_xmlhttpRequest` com fallback `fetch`.
 */
export async function buscarEnderecoPorCepInfojud(
  cep: string,
): Promise<EnderecoCepInfojud | null> {
  const cepNum = normalizarCep8Digitos(cep);
  if (cepNum.length !== 8) return null;
  if (cacheCepInfojud.has(cepNum)) {
    return cacheCepInfojud.get(cepNum) ?? null;
  }

  const fontes = [
    `https://viacep.com.br/ws/${cepNum}/json/`,
    `https://brasilapi.com.br/api/cep/v2/${cepNum}`,
    `https://brasilcep.dev/v1/${cepNum}.json`,
  ];

  for (const url of fontes) {
    const d = await fetchJsonCep(url);
    if (!d || d.erro) continue;
    const res: EnderecoCepInfojud = {
      logradouro: String(d.logradouro ?? d.street ?? d.address ?? '').trim(),
      bairro: String(d.bairro ?? d.neighborhood ?? d.district ?? '').trim(),
      municipio: String(d.localidade ?? d.city ?? '').trim(),
      uf: String(d.uf ?? d.state ?? '').trim(),
      cep: normalizarCep8Digitos(d.cep ?? cepNum) || cepNum,
    };
    if (res.logradouro || res.municipio) {
      cacheCepInfojud.set(cepNum, res);
      return res;
    }
  }

  cacheCepInfojud.set(cepNum, null);
  return null;
}

export function formatarEnderecoCompletoInfojud(d: DadosDecjuiz): string {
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
  const linha2 = [
    d.bairro,
    d.municipio && d.uf ? `${d.municipio}/${d.uf}` : d.municipio,
    d.cep ? `CEP ${d.cep}` : '',
  ]
    .filter(Boolean)
    .join(' - ');
  return [linha1, linha2].filter(Boolean).join(' - ');
}

function normalizarCapturaAbaParaResultado(
  raw: Record<string, unknown>,
  digitos: string,
  tipoDoc: 'CPF' | 'CNPJ',
): ResultadoConsultaInfojud {
  const ehEmpresa = tipoDoc === 'CNPJ' || Boolean(raw.empresaNome || raw.cnpj);
  if (ehEmpresa) {
    const empEndRaw = String(raw.empresaEnderecoRaw ?? raw.endRaw ?? '').trim();
    const empParsed = parsearEnderecoRaw(empEndRaw);
    const empCep = normalizarCep8Digitos(raw.empresaCep ?? raw.cep ?? '');
    const dados: DadosDecjuiz = {
      tipo: 'CNPJ',
      tipoOrigem: 'CNPJ_NORMAL',
      nome: String(raw.empresaNome ?? raw.nome ?? '').trim(),
      documento: String(raw.cnpj ?? digitos).replace(/\D/g, '') || digitos,
      cpfResponsavel: String(raw.cpfResponsavel ?? raw.cpf ?? '').replace(/\D/g, '') || undefined,
      logradouro: String(raw.logradouro ?? empParsed.logradouro).trim(),
      numero: empParsed.numero,
      complemento: String(raw.complemento ?? empParsed.complemento).trim(),
      bairro: String(raw.bairro ?? '').trim(),
      municipio: String(raw.municipio ?? '').trim(),
      uf: String(raw.uf ?? '').trim(),
      cep: empCep,
      enderecoRaw: empEndRaw,
    };

    let socio: SocioCertidaoInfojud | null = null;
    const cpfSocio = String(raw.cpf ?? '').replace(/\D/g, '');
    const nomeSocio = String(raw.nome ?? '').trim();
    if (cpfSocio.length === 11 && nomeSocio) {
      const sDados: DadosDecjuiz = {
        tipo: 'CPF',
        tipoOrigem: 'CPF_DIRETO',
        nome: nomeSocio,
        documento: cpfSocio,
        logradouro: String(raw.rua ?? '').trim(),
        numero: String(raw.numero ?? 'S/N').trim(),
        complemento: String(raw.complemento ?? '').trim(),
        bairro: String(raw.bairro ?? '').trim(),
        municipio: String(raw.municipio ?? '').trim(),
        uf: String(raw.uf ?? '').trim(),
        cep: normalizarCep8Digitos(raw.cep ?? ''),
        enderecoRaw: String(raw.endRaw ?? '').trim(),
      };
      socio = {
        nome: nomeSocio,
        cpf: formatarDocumentoBr(cpfSocio),
        endereco: formatarEnderecoCompletoInfojud(sDados),
      };
    }

    const certidaoItem: ResultadoCertidaoInfojud = {
      tipo: 'EMPRESA',
      tipoDoc: 'CNPJ',
      nome: dados.nome || formatarDocumentoBr(digitos),
      documento: formatarDocumentoBr(dados.documento || digitos),
      endereco: formatarEnderecoCompletoInfojud(dados),
      socio,
    };

    return {
      documento: certidaoItem.documento,
      tipoDoc: 'CNPJ',
      ok: true,
      via: 'aba',
      dados,
      socio,
      certidaoItem,
    };
  }

  const endRaw = String(raw.endRaw ?? '').trim();
  const parsed = parsearEnderecoRaw(endRaw);
  const dados: DadosDecjuiz = {
    tipo: 'CPF',
    tipoOrigem: 'CPF_DIRETO',
    nome: String(raw.nome ?? '').trim(),
    documento: String(raw.cpf ?? digitos).replace(/\D/g, '') || digitos,
    logradouro: String(raw.rua ?? parsed.logradouro).trim(),
    numero: String(raw.numero ?? parsed.numero).trim(),
    complemento: String(raw.complemento ?? parsed.complemento).trim(),
    bairro: String(raw.bairro ?? '').trim(),
    municipio: String(raw.municipio ?? '').trim(),
    uf: String(raw.uf ?? '').trim(),
    cep: normalizarCep8Digitos(raw.cep ?? ''),
    enderecoRaw: endRaw,
  };

  const certidaoItem: ResultadoCertidaoInfojud = {
    tipo: 'PF',
    tipoDoc: 'CPF',
    nome: dados.nome || formatarDocumentoBr(digitos),
    documento: formatarDocumentoBr(dados.documento || digitos),
    endereco: formatarEnderecoCompletoInfojud(dados),
    socio: null,
  };

  return {
    documento: certidaoItem.documento,
    tipoDoc: 'CPF',
    ok: true,
    via: 'aba',
    dados,
    socio: null,
    certidaoItem,
  };
}

/**
 * Fallback por aba em segundo plano (`GM_openInTab` + `GOD_STATUS`/`GOD_DADOS_CAPTURA`
 * com `GM_addValueChangeListener` + polling) quando `GM_xmlhttpRequest` falhar por sessão/redirect.
 */
export async function consultarDocumentoViaAbaEcac(
  docRaw: string,
  timeoutMs = 40_000,
): Promise<ResultadoConsultaInfojud> {
  const { url, digitos, tipoDoc } = montarUrlConsultaDecjuiz(docRaw);
  const g = obterGmGlobals();
  const abrirAba =
    typeof g.GM_openInTab === 'function'
      ? g.GM_openInTab
      : (u: string) => {
          const w = typeof window !== 'undefined' ? window.open(u, '_blank') : null;
          return w ? { close: () => w.close() } : null;
        };

  const agora = Date.now();
  gmSetValorInfojud(GM_KEY_STATUS, `STANDBY_${agora}`);
  gmSetValorInfojud(GM_KEY_DADOS_CAPTURA, '{}');
  gmSetValorInfojud(GM_KEY_TIPO_ORIGEM, tipoDoc === 'CPF' ? 'CPF_DIRETO' : 'CNPJ_NORMAL');

  const tabHandle = abrirAba(url, { active: false, insert: true });
  const fecharAba = () => {
    try {
      tabHandle?.close?.();
    } catch {
      // ignore
    }
  };

  return new Promise<ResultadoConsultaInfojud>((resolve) => {
    let finalizado = false;
    let listenerId: number | null = null;

    const concluir = (res: ResultadoConsultaInfojud) => {
      if (finalizado) return;
      finalizado = true;
      clearInterval(timer);
      if (listenerId !== null && typeof g.GM_removeValueChangeListener === 'function') {
        try {
          g.GM_removeValueChangeListener(listenerId);
        } catch {
          // ignore
        }
      }
      fecharAba();
      resolve(res);
    };

    const avaliarStatus = (status: string) => {
      if (status.startsWith('DADOS_PRONTOS_')) {
        const ts = Number.parseInt(status.split('_')[2] ?? '0', 10);
        if (!ts || ts >= agora - 1000) {
          try {
            const raw = JSON.parse(gmGetValorInfojud(GM_KEY_DADOS_CAPTURA, '{}') || '{}') as Record<
              string,
              unknown
            >;
            concluir(normalizarCapturaAbaParaResultado(raw, digitos, tipoDoc));
          } catch {
            concluir({
              documento: formatarDocumentoBr(digitos),
              tipoDoc,
              ok: false,
              via: 'aba',
              motivo: 'Erro ao interpretar dados capturados da aba e-CAC.',
            });
          }
        }
      } else if (status.startsWith('PULAR_')) {
        const ts = Number.parseInt(status.split('_')[1] ?? '0', 10);
        if (!ts || ts >= agora - 1000) {
          concluir({
            documento: formatarDocumentoBr(digitos),
            tipoDoc,
            ok: false,
            via: 'aba',
            motivo: 'Receita sinalizou sem dados ou erro na consulta por aba.',
          });
        }
      }
    };

    if (typeof g.GM_addValueChangeListener === 'function') {
      try {
        listenerId = g.GM_addValueChangeListener(GM_KEY_STATUS, (_name, _oldVal, newVal) => {
          avaliarStatus(String(newVal ?? ''));
        });
      } catch {
        listenerId = null;
      }
    }

    const timer = setInterval(() => {
      avaliarStatus(gmGetValorInfojud(GM_KEY_STATUS, ''));
      if (!finalizado && Date.now() - agora > timeoutMs) {
        concluir({
          documento: formatarDocumentoBr(digitos),
          tipoDoc,
          ok: false,
          via: 'aba',
          sessaoExpirada: true,
          motivo: 'Tempo esgotado aguardando a aba do e-CAC. Verifique se está logado no e-CAC.',
        });
      }
    }, 400);
  });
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
 * Quando `GM_xmlhttpRequest` falhar por sessão/redirect e o ambiente suportar `GM_openInTab`,
 * pode fazer fallback automático por aba e-CAC (`GOD_STATUS`/`GOD_DADOS_CAPTURA`).
 */
export async function consultarDocumentoInfojud(
  docRaw: string,
  opts: ConsultaDocumentoInfojudOptions = {},
): Promise<ResultadoConsultaInfojud> {
  const transport = opts.transport ?? gmInfojudTransport;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const g = obterGmGlobals();
  const permitirFallbackAba =
    opts.usarFallbackAba === true ||
    (opts.usarFallbackAba !== false && !opts.transport && typeof g.GM_openInTab === 'function');

  let digitos: string;
  let tipoDoc: 'CPF' | 'CNPJ';
  let parsed: ResultadoParseDecjuiz;

  try {
    const unit = await consultarUnitario(docRaw, transport, timeoutMs);
    digitos = unit.digitos;
    tipoDoc = unit.tipoDoc;
    parsed = unit.parsed;
  } catch (err) {
    if (permitirFallbackAba) {
      return consultarDocumentoViaAbaEcac(docRaw, opts.timeoutAbaMs ?? 40_000);
    }
    throw err;
  }

  if (!parsed.ativo || parsed.motivo === 'sessao_inativa') {
    if (permitirFallbackAba) {
      return consultarDocumentoViaAbaEcac(docRaw, opts.timeoutAbaMs ?? 40_000);
    }
    return {
      documento: formatarDocumentoBr(digitos),
      tipoDoc,
      ok: false,
      via: 'http',
      sessaoExpirada: true,
      motivo: 'Sessão do e-CAC inativa ou expirada. Faça login no e-CAC e tente novamente.',
    };
  }

  if (!parsed.encontrado || !parsed.dados) {
    return {
      documento: formatarDocumentoBr(digitos),
      tipoDoc,
      ok: false,
      via: 'http',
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
          endereco: formatarEnderecoCompletoInfojud(ds),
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
    endereco: formatarEnderecoCompletoInfojud(dados),
    socio,
  };

  return {
    documento: certidaoItem.documento,
    tipoDoc,
    ok: true,
    via: 'http',
    dados,
    socio,
    certidaoItem,
  };
}
