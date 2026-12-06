// Consulta de Contas Bancárias Cadastradas (SISCON TRT-2)
// Endpoint: https://aplicacoes1.trt2.jus.br/adv-dados-bancarios-consulta
// Portado de Script/alvara/siscon_consulta.js com transporte injetável para testes unitários.

export const SISCON_CONTAS_BASE =
  'https://aplicacoes1.trt2.jus.br/adv-dados-bancarios-consulta';

export interface SisconContasHttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
}

export interface SisconContasHttpResponse {
  status: number;
  responseText: string;
}

export type SisconContasHttpTransport = (
  req: SisconContasHttpRequest,
) => Promise<SisconContasHttpResponse>;

export interface BlocoBancarioSiscon {
  titulo: string;
  contaJuridica: boolean;
  razaoSocial: string;
  cnpj: string;
  codigoBanco: string;
  banco: string;
  agencia: string;
  conta: string;
  tipo: string;
  detailUrl?: string;
}

export interface RegistroAdvogadoSiscon {
  oab: string;
  estadoOab: string;
  tipoRegistro: string;
}

export interface DadosBancariosSiscon {
  contaJuridica: boolean;
  primeiro: BlocoBancarioSiscon | null;
  alternativas: BlocoBancarioSiscon[];
  advogadoNome: string;
  advogadoCpf: string;
  razaoSocial: string;
  cnpj: string;
  codigoBanco: string;
  nome: string;
  documento: string;
  banco: string;
  tipo: string;
  agencia: string;
  conta: string;
  oab?: string;
  estadoOab?: string;
  tipoRegistro?: string;
}

export type KindBuscaSiscon = 'cpf-adv' | 'cpf-pf' | 'cnpj';
export type ModoBuscaSiscon = 'advogado' | 'parte' | 'cnpj';

export interface ResultadoConsultaSisconContas {
  status: 'found' | 'empty';
  origem: string;
  atencao?: string;
  kind: KindBuscaSiscon;
  detailUrl?: string;
  searchLink: string;
  data?: DadosBancariosSiscon;
}

interface GmXhrDetails {
  method: 'GET' | 'POST';
  url: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}

type GmXhrFn = (details: GmXhrDetails) => void;

function obterGmXhr(): GmXhrFn | null {
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrFn;
    GM?: { xmlHttpRequest?: GmXhrFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

export function validarUrlSisconContas(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'aplicacoes1.trt2.jus.br' &&
      parsed.pathname.startsWith('/adv-dados-bancarios-consulta')
    );
  } catch {
    return false;
  }
}

export const gmSisconContasTransport: SisconContasHttpTransport = (req) => {
  if (!validarUrlSisconContas(req.url)) {
    return Promise.reject(new Error(`URL não permitida no cliente SISCON Contas: ${req.url}`));
  }
  const gmXhr = obterGmXhr();
  if (!gmXhr) {
    return Promise.reject(
      new Error('GM_xmlhttpRequest indisponível. Atualize o script no Tampermonkey para consultar Contas SISCON.'),
    );
  }
  return new Promise((resolve, reject) => {
    gmXhr({
      method: req.method,
      url: req.url,
      headers: req.headers,
      data: req.data,
      timeout: req.timeout ?? 30_000,
      onload: (res) =>
        resolve({
          status: Number(res.status ?? 0),
          responseText: String(res.responseText ?? ''),
        }),
      onerror: () => reject(new Error('Falha de rede ao consultar Contas SISCON.')),
      ontimeout: () => reject(new Error('Tempo esgotado ao consultar Contas SISCON.')),
    });
  });
};

export function formatarDocumentoSiscon(docRaw: string): {
  kind: 'cpf' | 'cnpj' | 'invalid';
  raw: string;
  display: string;
} {
  const raw = String(docRaw ?? '').replace(/\D+/g, '');
  if (raw.length === 11) {
    return {
      kind: 'cpf',
      raw,
      display: raw.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'),
    };
  }
  if (raw.length === 14) {
    return {
      kind: 'cnpj',
      raw,
      display: raw.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'),
    };
  }
  return { kind: 'invalid', raw, display: raw };
}

export function buildSearchLinkSiscon(kind: KindBuscaSiscon, docDigits: string): string {
  const q = encodeURIComponent(docDigits);
  if (kind === 'cpf-adv') return `${SISCON_CONTAS_BASE}/index?doc=${q}&origem=advogado`;
  if (kind === 'cpf-pf') return `${SISCON_CONTAS_BASE}/consulta-pf?doc=${q}&origem=pessoa-fisica`;
  return `${SISCON_CONTAS_BASE}/consulta-pj?doc=${q}`;
}

function isEmptyCpf(html: string): boolean {
  return (
    /Nenhuma pessoa f[ií]sica encontrada\./i.test(html) ||
    /Nenhum advogado encontrado\./i.test(html)
  );
}

function isEmptyCnpj(html: string): boolean {
  return /Nenhuma pessoa jur[ií]dica encontrada\./i.test(html);
}

async function fetchViewState(url: string, transport: SisconContasHttpTransport): Promise<string> {
  const r = await transport({ method: 'GET', url });
  const html = r.responseText || '';
  const m = html.match(
    /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i,
  );
  if (!m?.[1]) {
    throw new Error('ViewState não encontrado na página do SISCON.');
  }
  return m[1];
}

function extrairRegistroAdvogado(html: string, id: string): RegistroAdvogadoSiscon {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const links = [...doc.querySelectorAll('a[href*="/adv-dados-bancarios-consulta/advogado?id="]')];
  const link = links.find((a) => {
    try {
      return new URL(a.getAttribute('href') ?? '', SISCON_CONTAS_BASE).searchParams.get('id') === String(id);
    } catch {
      return false;
    }
  });
  const cells = link?.closest('tr')?.querySelectorAll('td') ?? [];
  return {
    oab: cells[2]?.textContent?.trim() ?? '',
    estadoOab: cells[3]?.textContent?.trim() ?? '',
    tipoRegistro: cells[4]?.textContent?.trim() ?? '',
  };
}

const JSF_HEADERS: Record<string, string> = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  'Faces-Request': 'partial/ajax',
  'X-Requested-With': 'XMLHttpRequest',
};

async function searchCpfAsAdvogado(
  docDigits: string,
  transport: SisconContasHttpTransport,
): Promise<
  | { status: 'empty' }
  | { status: 'found'; detailUrl: string; kind: 'cpf-adv'; registro: RegistroAdvogadoSiscon }
> {
  const url = `${SISCON_CONTAS_BASE}/index`;
  const vs = await fetchViewState(url, transport);
  const body = new URLSearchParams({
    formSearch: 'formSearch',
    'formSearch:tipoBusca_input': 'CPF',
    'formSearch:cpfOuOab': docDigits,
    'formSearch:j_idt39': 'formSearch:j_idt39',
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': 'formSearch:j_idt39',
    'javax.faces.partial.execute': 'formSearch:j_idt39 formSearch:tipoBusca formSearch:cpfOuOab',
    'javax.faces.partial.render': 'formSearch:resultado messages',
    'javax.faces.behavior.event': 'action',
    'javax.faces.partial.event': 'click',
    'javax.faces.ViewState': vs,
  });

  const r = await transport({ method: 'POST', url, headers: JSF_HEADERS, data: body.toString() });
  const txt = r.responseText || '';
  if (isEmptyCpf(txt)) return { status: 'empty' };

  const m = txt.match(/\/adv-dados-bancarios-consulta\/advogado\?id=(\d+)/);
  if (!m?.[1]) throw new Error('Resposta de advogado recebida, mas nenhum ID foi encontrado.');
  return {
    status: 'found',
    detailUrl: `${SISCON_CONTAS_BASE}/advogado?id=${m[1]}`,
    kind: 'cpf-adv',
    registro: extrairRegistroAdvogado(txt, m[1]),
  };
}

async function searchCpfAsPessoaFisica(
  docDigits: string,
  transport: SisconContasHttpTransport,
): Promise<{ status: 'empty' } | { status: 'found'; detailUrl: string; kind: 'cpf-pf' }> {
  const url = `${SISCON_CONTAS_BASE}/consulta-pf`;
  const vs = await fetchViewState(url, transport);
  const body = new URLSearchParams({
    formSearch: 'formSearch',
    'formSearch:cpf': docDigits,
    'formSearch:j_idt38': 'formSearch:j_idt38',
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': 'formSearch:j_idt38',
    'javax.faces.partial.execute': 'formSearch:j_idt38 formSearch:cpf',
    'javax.faces.partial.render': 'formSearch:resultado messages',
    'javax.faces.behavior.event': 'action',
    'javax.faces.partial.event': 'click',
    'javax.faces.ViewState': vs,
  });

  const r = await transport({ method: 'POST', url, headers: JSF_HEADERS, data: body.toString() });
  const txt = r.responseText || '';
  if (isEmptyCpf(txt)) return { status: 'empty' };

  const m = txt.match(/\/adv-dados-bancarios-consulta\/pessoa-fisica\?id=(\d+)/);
  if (!m?.[1]) throw new Error('Resposta de pessoa física recebida, mas nenhum ID foi encontrado.');
  return {
    status: 'found',
    detailUrl: `${SISCON_CONTAS_BASE}/pessoa-fisica?id=${m[1]}`,
    kind: 'cpf-pf',
  };
}

async function searchCnpjEndpoint(
  docDigits: string,
  endpoint: 'consulta-associacao' | 'consulta-pj',
  transport: SisconContasHttpTransport,
): Promise<{ status: 'empty' } | { status: 'found'; detailUrl: string; kind: 'cnpj' }> {
  const url = `${SISCON_CONTAS_BASE}/${endpoint}`;
  const vs = await fetchViewState(url, transport);
  const body = new URLSearchParams({
    formSearch: 'formSearch',
    'formSearch:cnpj': docDigits,
    'formSearch:j_idt37': 'formSearch:j_idt37',
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': 'formSearch:j_idt37',
    'javax.faces.partial.execute': 'formSearch:j_idt37 formSearch:cnpj',
    'javax.faces.partial.render': 'formSearch:resultado messages',
    'javax.faces.behavior.event': 'action',
    'javax.faces.partial.event': 'click',
    'javax.faces.ViewState': vs,
  });

  const r = await transport({ method: 'POST', url, headers: JSF_HEADERS, data: body.toString() });
  const txt = r.responseText || '';
  if (isEmptyCnpj(txt)) return { status: 'empty' };

  const m = txt.match(/\/adv-dados-bancarios-consulta\/(?:pessoa-juridica|associacao)[^"']*\?id=(\d+)/);
  if (!m?.[1]) throw new Error('Resposta de CNPJ recebida, mas nenhum ID foi encontrado.');
  const detailPath = m[0].split('?')[0]!.replace('/adv-dados-bancarios-consulta', '');
  return {
    status: 'found',
    detailUrl: `${SISCON_CONTAS_BASE}${detailPath}?id=${m[1]}`,
    kind: 'cnpj',
  };
}

export function parsearDetalheContaSiscon(
  html: string,
  detailUrl: string,
  kind: KindBuscaSiscon,
): DadosBancariosSiscon {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const normStr = (s: string | null | undefined) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/:$/, '')
      .trim()
      .toLowerCase();

  const getSpanValue = (label: Element | undefined): string => {
    if (!label) return '';
    let span = label.parentElement?.querySelector('span.readonly, .readonly') ?? null;
    if (span) return (span.textContent ?? '').trim();
    const row = label.closest('.ui-grid-row, tr, div');
    span = row?.querySelector('span.readonly, .readonly') ?? null;
    return span ? (span.textContent ?? '').trim() : '';
  };

  const getByLabel = (text: string): string => {
    const wanted = normStr(text);
    const label = [...doc.querySelectorAll('label')].find((el) => normStr(el.textContent) === wanted);
    return getSpanValue(label);
  };

  const bankBlocks = [...doc.querySelectorAll('h4')]
    .filter((h) => /Dados Banc[aá]rios/i.test(h.textContent ?? ''))
    .map((title) => {
      const nodes: Element[] = [];
      let startNode: Element = title;
      if (
        title.parentElement &&
        title.parentElement.children.length === 1 &&
        !/body|html/i.test(title.parentElement.tagName)
      ) {
        startNode = title.parentElement;
      }
      for (let node = startNode.nextElementSibling; node; node = node.nextElementSibling) {
        if (node.querySelector('h4') || node.tagName === 'H4') break;
        nodes.push(node);
      }
      const getValue = (text: string) => {
        const wanted = normStr(text);
        const label = nodes
          .flatMap((n) => [...n.querySelectorAll('label')])
          .find((item) => normStr(item.textContent) === wanted);
        return getSpanValue(label);
      };
      return {
        titulo: (title.textContent ?? '').trim(),
        contaJuridica: normStr(getValue('Conta Jurídica')) === 'sim',
        razaoSocial: getValue('Razão Social'),
        cnpj: getValue('CNPJ'),
        codigoBanco: getValue('Código Banco'),
        banco: getValue('Banco'),
        agencia: getValue('Agência'),
        conta: getValue('Conta'),
        tipo: getValue('Tipo'),
      };
    })
    .filter((b) => b.banco || b.agencia || b.conta || b.contaJuridica);

  const cjIndex = bankBlocks.findIndex((b) => b.contaJuridica);
  const bbIndex = bankBlocks.findIndex((b) => /Banco do Brasil/i.test(b.titulo));
  const bankIndex = cjIndex >= 0 ? cjIndex : bbIndex >= 0 ? bbIndex : 0;
  const bankBlock: BlocoBancarioSiscon = bankBlocks[bankIndex] ?? {
    titulo: '',
    contaJuridica: false,
    razaoSocial: '',
    cnpj: '',
    codigoBanco: '',
    banco: '',
    agencia: '',
    conta: '',
    tipo: '',
  };

  const alternativas = bankBlocks
    .filter((_, idx) => idx !== bankIndex)
    .map((b) => ({ ...b, detailUrl }))
    .filter((b) => b.banco || b.agencia || b.conta);

  const nomePessoa = getByLabel('Nome');
  const cpfPessoa = getByLabel('CPF');
  const razaoSocial = bankBlock.razaoSocial || getByLabel('Razão Social');
  const cnpj = bankBlock.cnpj || getByLabel('CNPJ');

  const contaJuridica = bankBlock.contaJuridica === true;
  const nomePadrao = contaJuridica ? razaoSocial || nomePessoa : nomePessoa || razaoSocial;
  const docPadrao = contaJuridica ? cnpj || cpfPessoa : cpfPessoa || cnpj;

  return {
    contaJuridica,
    primeiro: bankBlocks[0] ?? null,
    alternativas,
    advogadoNome: nomePessoa,
    advogadoCpf: cpfPessoa,
    razaoSocial,
    cnpj,
    codigoBanco: bankBlock.codigoBanco,
    nome: kind === 'cnpj' ? razaoSocial || nomePadrao : nomePadrao,
    documento: kind === 'cnpj' ? cnpj || docPadrao : docPadrao,
    banco: bankBlock.banco,
    tipo: bankBlock.tipo,
    agencia: bankBlock.agencia,
    conta: bankBlock.conta,
  };
}

/**
 * Consulta Contas Bancárias Cadastradas no SISCON TRT-2 (`adv-dados-bancarios-consulta`).
 * - CPF (modo `advogado`, padrão): busca em `/index`; se vazio, tenta `/consulta-pf` (sinalizando em `atencao`).
 * - CPF (modo `parte`): busca somente em `/consulta-pf`.
 * - CNPJ: busca em `/consulta-associacao` com fallback para `/consulta-pj`.
 */
export async function consultarContasCadastradasSiscon(
  documento: string,
  opts: { modo?: ModoBuscaSiscon; transport?: SisconContasHttpTransport } = {},
): Promise<ResultadoConsultaSisconContas> {
  const norm = formatarDocumentoSiscon(documento);
  if (norm.kind === 'invalid') {
    throw new Error('Informe um CPF com 11 números ou CNPJ com 14 números.');
  }

  const transport = opts.transport ?? gmSisconContasTransport;

  if (norm.kind === 'cnpj' || opts.modo === 'cnpj') {
    let busca: { status: 'empty' } | { status: 'found'; detailUrl: string; kind: 'cnpj' };
    let origem = 'CNPJ (/consulta-associacao)';
    try {
      busca = await searchCnpjEndpoint(norm.raw, 'consulta-associacao', transport);
      if (busca.status === 'empty') {
        busca = await searchCnpjEndpoint(norm.raw, 'consulta-pj', transport);
        origem = 'CNPJ (/consulta-pj)';
      }
    } catch {
      busca = await searchCnpjEndpoint(norm.raw, 'consulta-pj', transport);
      origem = 'CNPJ (/consulta-pj)';
    }

    if (busca.status === 'empty') {
      return {
        status: 'empty',
        origem,
        kind: 'cnpj',
        searchLink: buildSearchLinkSiscon('cnpj', norm.raw),
      };
    }

    const detailResp = await transport({ method: 'GET', url: busca.detailUrl });
    const data = parsearDetalheContaSiscon(detailResp.responseText || '', busca.detailUrl, 'cnpj');
    return {
      status: 'found',
      origem,
      kind: 'cnpj',
      detailUrl: busca.detailUrl,
      searchLink: buildSearchLinkSiscon('cnpj', norm.raw),
      data,
    };
  }

  // CPF
  if (opts.modo === 'parte') {
    const pf = await searchCpfAsPessoaFisica(norm.raw, transport);
    if (pf.status === 'empty') {
      return {
        status: 'empty',
        origem: 'Pessoa Física (/consulta-pf)',
        kind: 'cpf-pf',
        searchLink: buildSearchLinkSiscon('cpf-pf', norm.raw),
      };
    }
    const detailResp = await transport({ method: 'GET', url: pf.detailUrl });
    const data = parsearDetalheContaSiscon(detailResp.responseText || '', pf.detailUrl, 'cpf-pf');
    return {
      status: 'found',
      origem: 'Pessoa Física (/consulta-pf)',
      kind: 'cpf-pf',
      detailUrl: pf.detailUrl,
      searchLink: buildSearchLinkSiscon('cpf-pf', norm.raw),
      data,
    };
  }

  // Padrão CPF: primeiro advogado (/index), fallback pessoa física (/consulta-pf)
  const adv = await searchCpfAsAdvogado(norm.raw, transport);
  if (adv.status === 'found') {
    const detailResp = await transport({ method: 'GET', url: adv.detailUrl });
    const data = {
      ...adv.registro,
      ...parsearDetalheContaSiscon(detailResp.responseText || '', adv.detailUrl, 'cpf-adv'),
    };
    return {
      status: 'found',
      origem: 'Advogado (/index)',
      kind: 'cpf-adv',
      detailUrl: adv.detailUrl,
      searchLink: buildSearchLinkSiscon('cpf-adv', norm.raw),
      data,
    };
  }

  const pf = await searchCpfAsPessoaFisica(norm.raw, transport);
  if (pf.status === 'found') {
    const detailResp = await transport({ method: 'GET', url: pf.detailUrl });
    const data = parsearDetalheContaSiscon(detailResp.responseText || '', pf.detailUrl, 'cpf-pf');
    return {
      status: 'found',
      origem: 'Pessoa Física (/consulta-pf)',
      atencao: 'Não encontrado em Advogados (/index); localizado em Pessoa Física (/consulta-pf).',
      kind: 'cpf-pf',
      detailUrl: pf.detailUrl,
      searchLink: buildSearchLinkSiscon('cpf-pf', norm.raw),
      data,
    };
  }

  return {
    status: 'empty',
    origem: 'Advogado (/index) e Pessoa Física (/consulta-pf)',
    kind: 'cpf-adv',
    searchLink: buildSearchLinkSiscon('cpf-adv', norm.raw),
  };
}

/**
 * Formata o resultado no padrão exato usado no painel AUD (texto plano para copiar/colar).
 */
export function formatarTextoContaSisconAud(
  res: ResultadoConsultaSisconContas,
  docFallback = '',
): string {
  const bloco = res.data?.primeiro ?? res.data;
  const nome = res.data?.nome || bloco?.razaoSocial || '';
  const docNorm = formatarDocumentoSiscon(
    res.data?.documento || bloco?.cnpj || docFallback,
  );
  const doc = docNorm.kind === 'invalid' ? res.data?.documento || docFallback : docNorm.display;
  const pjInfo = bloco?.contaJuridica
    ? ` (Conta PJ em nome de ${bloco.razaoSocial || ''}${bloco.cnpj ? ` - ${bloco.cnpj}` : ''})`
    : '';
  const dados = `${bloco?.conta || ''}, agência ${bloco?.agencia || ''}, do Banco ${bloco?.banco || ''}${pjInfo}`;
  return `Nome: ${nome}  CPF/CNPJ: ${doc}\nDados: ${dados}\nChave Pix: `;
}
