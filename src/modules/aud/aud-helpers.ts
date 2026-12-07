import type { DadosDecjuiz } from '@/modules/infojud/decjuiz';
import type { ResultadoConsultaInfojud } from '@/modules/infojud/ecac-client';
import { AUD_DADOS_ORIGINAIS } from './aud-dados-padrao';

export interface DadosPeritoAud {
  banco?: string;
  agencia?: string;
  conta?: string;
}

export interface EnderecoCep {
  logradouro: string;
  bairro: string;
  complemento: string;
  cidade: string;
  uf: string;
  cep: string;
}

const TAGS_HTML_AUD_PERMITIDAS = new Set([
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'SPAN',
  'DIV',
]);

const ESTILOS_CSS_AUD_PERMITIDOS = new Set([
  'text-align',
  'text-indent',
  'margin-left',
  'font-weight',
  'font-style',
  'text-decoration',
]);

function sanitizarEstiloInline(styleRaw: string): string {
  const seguros: string[] = [];
  for (const decl of styleRaw.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!ESTILOS_CSS_AUD_PERMITIDOS.has(prop)) continue;
    if (!val || /expression|url\s*\(|javascript:|behavior|@import/i.test(val)) continue;
    seguros.push(`${prop}:${val}`);
  }
  return seguros.length > 0 ? `${seguros.join(';')};` : '';
}

/**
 * Sanitiza HTML de templates AUD antes de renderizar em `innerHTML` ou salvar no catálogo.
 * Permite apenas tags de formatação de ata do CKEditor e estilos de parágrafo seguros.
 */
export function sanitizarHtmlAud(htmlRaw: unknown): string {
  const bruto = String(htmlRaw ?? '').trim();
  if (!bruto) return '';

  if (typeof DOMParser === 'undefined' || typeof document === 'undefined') {
    return bruto
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  }

  const doc = new DOMParser().parseFromString(`<div>${bruto}</div>`, 'text/html');
  const raiz = doc.body.firstElementChild;
  if (!raiz) return '';

  const limparNo = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return doc.createTextNode(node.textContent ?? '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'SVG') {
      return null;
    }

    if (!TAGS_HTML_AUD_PERMITIDAS.has(tag)) {
      const frag = doc.createDocumentFragment();
      for (const child of [...el.childNodes]) {
        const limpo = limparNo(child);
        if (limpo) frag.appendChild(limpo);
      }
      return frag;
    }

    const novo = doc.createElement(tag.toLowerCase());
    const style = el.getAttribute('style');
    if (style) {
      const limpo = sanitizarEstiloInline(style);
      if (limpo) novo.setAttribute('style', limpo);
    }

    for (const child of [...el.childNodes]) {
      const limpo = limparNo(child);
      if (limpo) novo.appendChild(limpo);
    }
    return novo;
  };

  const out = doc.createElement('div');
  for (const child of [...raiz.childNodes]) {
    const limpo = limparNo(child);
    if (limpo) out.appendChild(limpo);
  }
  return out.innerHTML.trim();
}

/**
 * Monta o HTML de honorários periciais: preenche perito/banco/agência/conta
 * e mantém `R$*` para o juiz digitar.
 */
export function montarHtmlHonorarios(
  perito: string,
  peritos: Record<string, DadosPeritoAud> = AUD_DADOS_ORIGINAIS.PR,
  templateHh: string = AUD_DADOS_ORIGINAIS.HH,
): string {
  const dados = peritos[perito] ?? AUD_DADOS_ORIGINAIS.PR[perito] ?? {};
  return templateHh
    .replace('perito *', perito)
    .replace('Banco *', dados.banco || '(banco não informado)')
    .replace('agência *', dados.agencia || '(agência não informada)')
    .replace('conta corrente *', dados.conta || '(conta não informada)');
}

function respostaCep(
  d: Record<string, unknown>,
  chaves: { log: string; bairro: string; compl?: string; cidade: string; uf: string; cep: string },
  erroChave?: string,
): EnderecoCep | null {
  if (erroChave && d[erroChave]) return null;
  const txt = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  const end: EnderecoCep = {
    logradouro: txt(chaves.log),
    bairro: txt(chaves.bairro),
    complemento: chaves.compl ? txt(chaves.compl) : '',
    cidade: txt(chaves.cidade),
    uf: txt(chaves.uf),
    cep: txt(chaves.cep),
  };
  return end.logradouro ? end : null;
}

type GmXhrCepFn = (details: {
  method: 'GET';
  url: string;
  headers?: Record<string, string>;
  timeout?: number;
  onload: (res: { status: number; responseText: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}) => void;

function obterGmXhr(): GmXhrCepFn | null {
  const g = globalThis as unknown as {
    GM_xmlhttpRequest?: GmXhrCepFn;
    GM?: { xmlHttpRequest?: GmXhrCepFn };
  };
  if (typeof g.GM_xmlhttpRequest === 'function') return g.GM_xmlhttpRequest;
  if (typeof g.GM?.xmlHttpRequest === 'function') return g.GM.xmlHttpRequest;
  return null;
}

async function getJsonCep(url: string, fetchFn?: typeof fetch): Promise<Record<string, unknown> | null> {
  if (!fetchFn) {
    const gmXhr = obterGmXhr();
    if (gmXhr) {
      return new Promise<Record<string, unknown> | null>((resolve) => {
        gmXhr({
          method: 'GET',
          url,
          headers: { Accept: 'application/json' },
          timeout: 8000,
          onload: (res) => {
            if (res.status < 200 || res.status >= 300) {
              resolve(null);
              return;
            }
            try {
              resolve(JSON.parse(res.responseText) as Record<string, unknown>);
            } catch {
              resolve(null);
            }
          },
          onerror: () => resolve(null),
          ontimeout: () => resolve(null),
        });
      });
    }
  }

  const fn = fetchFn ?? globalThis.fetch?.bind(globalThis);
  if (!fn) return null;
  const resp = await fn(url, { headers: { Accept: 'application/json' } });
  if (!resp.ok) return null;
  return (await resp.json()) as Record<string, unknown>;
}

/**
 * Busca de CEP: consulta ViaCEP -> BrasilAPI -> BrasilCEP (via GM_xmlhttpRequest quando
 * disponível para evitar bloqueios de CSP/CORS), com short-circuit assim que os
 * campos principais estiverem preenchidos.
 */
export async function buscarEnderecoPorCep(
  cep: string,
  fetchFn?: typeof fetch,
): Promise<EnderecoCep> {
  const numerico = String(cep ?? '').replace(/\D/g, '');
  if (numerico.length !== 8) {
    throw new Error('Digite um CEP válido com 8 números.');
  }

  const fontes: Array<{
    url: string;
    parse: (d: Record<string, unknown>) => EnderecoCep | null;
  }> = [
    {
      url: `https://viacep.com.br/ws/${numerico}/json/`,
      parse: (d) =>
        respostaCep(
          d,
          { log: 'logradouro', bairro: 'bairro', compl: 'complemento', cidade: 'localidade', uf: 'uf', cep: 'cep' },
          'erro',
        ),
    },
    {
      url: `https://brasilapi.com.br/api/cep/v2/${numerico}`,
      parse: (d) =>
        respostaCep(d, { log: 'street', bairro: 'neighborhood', cidade: 'city', uf: 'state', cep: 'cep' }, 'errors'),
    },
    {
      url: `https://brasilcep.dev/v1/${numerico}.json`,
      parse: (d) =>
        respostaCep(
          d,
          { log: 'logradouro', bairro: 'bairro', compl: 'complemento', cidade: 'localidade', uf: 'uf', cep: 'cep' },
          'erro',
        ),
    },
  ];

  const combinado: EnderecoCep = {
    logradouro: '',
    bairro: '',
    complemento: '',
    cidade: '',
    uf: '',
    cep: '',
  };

  for (const fonte of fontes) {
    try {
      const json = await getJsonCep(fonte.url, fetchFn);
      if (!json) continue;
      const parseado = fonte.parse(json);
      if (!parseado) continue;

      combinado.logradouro ||= parseado.logradouro;
      combinado.bairro ||= parseado.bairro;
      combinado.complemento ||= parseado.complemento;
      combinado.cidade ||= parseado.cidade;
      combinado.uf ||= parseado.uf;
      combinado.cep ||= parseado.cep;

      if (combinado.logradouro && combinado.bairro && combinado.cidade && combinado.uf) {
        break;
      }
    } catch {
      // tenta a próxima fonte
    }
  }

  if (!combinado.logradouro) {
    throw new Error('Não foi possível localizar o CEP em nenhuma API.');
  }

  combinado.cep = String(combinado.cep).replace(/\D/g, '') || numerico;
  return combinado;
}

/** Texto do endereço no formato do painel antigo (`Rua, número __ - bairro - CEP - cidade/UF`). */
export function formatarEnderecoCep(end: EnderecoCep): string {
  const digitos = String(end.cep).replace(/\D/g, '');
  const cepFormatado =
    digitos.length === 8 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
  return [
    `${end.logradouro}, número __`,
    end.bairro,
    end.complemento,
    `CEP - ${cepFormatado}`,
    end.uf ? `${end.cidade}/${end.uf}` : end.cidade,
  ]
    .filter(Boolean)
    .join(' - ');
}

/**
 * Linha de saída padrão AUD a partir do endereço do Infojud:
 * "FULANO, residente na RUA X, nº 10, Bairro, Cidade/UF, CEP 00000-000".
 */
export function montarLinhaEnderecoAud(dados: DadosDecjuiz, comNome = true): string {
  const cep = String(dados.cep ?? '').replace(/\D/g, '');
  const cepFmt = cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep;
  const partes = [
    dados.logradouro,
    dados.numero ? `nº ${dados.numero}` : '',
    dados.complemento,
    dados.bairro,
    dados.municipio && dados.uf ? `${dados.municipio}/${dados.uf}` : dados.municipio || dados.uf,
    cepFmt ? `CEP ${cepFmt}` : '',
  ].filter(Boolean);
  const endereco = partes.join(', ');
  const nome = comNome ? String(dados.nome ?? '').trim() : '';
  return nome ? `${nome}, residente na ${endereco}` : `residente na ${endereco}`;
}

/**
 * Formata o retorno completo do Infojud no padrão AUD:
 * - CPF: 1 linha ("NOME, residente na ...")
 * - CNPJ: 2 linhas agrupadas (empresa + sócio responsável, quando localizado).
 */
export function montarLinhasInfojudAud(res: ResultadoConsultaInfojud): string {
  if (!res.dados) return '';
  const linhaPrincipal = montarLinhaEnderecoAud(res.dados);
  if (res.tipoDoc === 'CNPJ' && res.socio) {
    const endSocio = String(res.socio.endereco ?? '').trim();
    const nomeSocio = String(res.socio.nome ?? '').trim();
    const cpfSocio = String(res.socio.cpf ?? '').trim();
    const prefixoSocio = [nomeSocio, cpfSocio ? `CPF ${cpfSocio}` : ''].filter(Boolean).join(', ');
    const linhaSocio = endSocio
      ? `${prefixoSocio ? `${prefixoSocio}, ` : ''}residente na ${endSocio}`
      : prefixoSocio;
    return linhaSocio ? `${linhaPrincipal}\n${linhaSocio}` : linhaPrincipal;
  }
  return linhaPrincipal;
}

/** Copia texto para a área de transferência (clipboard API + fallback textarea). */
export async function copiarParaAreaDeTransferencia(texto: string): Promise<boolean> {
  const valor = String(texto ?? '');
  if (!valor) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(valor);
      return true;
    }
  } catch {
    // segue para o fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = valor;
    area.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
