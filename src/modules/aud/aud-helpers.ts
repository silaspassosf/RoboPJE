import { copiarParaClipboard } from '@/core/gm/sandbox';
import { buscarEnderecoPorCep as buscarEnderecoPorCepCore } from '@/core/http/cep';
import { apenasDigitos } from '@/core/utils/formatacao';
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

/**
 * Busca de CEP: delega para `@/core/http/cep` (ViaCEP -> BrasilAPI -> BrasilCEP via GM_xmlhttpRequest),
 * preservando a assinatura de retorno (`EnderecoCep`) e validações esperadas pelo painel AUD.
 */
export async function buscarEnderecoPorCep(
  cep: string,
  fetchFn?: typeof fetch,
): Promise<EnderecoCep> {
  const numerico = apenasDigitos(cep);
  if (numerico.length !== 8) {
    throw new Error('Digite um CEP válido com 8 números.');
  }

  let res: Awaited<ReturnType<typeof buscarEnderecoPorCepCore>>;
  if (fetchFn) {
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = fetchFn;
    try {
      res = await buscarEnderecoPorCepCore(numerico, { usarCache: false });
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  } else {
    res = await buscarEnderecoPorCepCore(numerico);
  }

  if (!res || !res.logradouro) {
    throw new Error('Não foi possível localizar o CEP em nenhuma API.');
  }

  return {
    logradouro: res.logradouro,
    bairro: res.bairro,
    complemento: '',
    cidade: res.localidade,
    uf: res.uf,
    cep: apenasDigitos(res.cep) || numerico,
  };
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
  return copiarParaClipboard(valor);
}
