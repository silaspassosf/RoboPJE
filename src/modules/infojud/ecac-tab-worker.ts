import { parsearEnderecoRaw } from './decjuiz';
import {
  ECAC_DECJUIZ_BASE,
  GM_KEY_DADOS_CAPTURA,
  GM_KEY_STATUS,
  GM_KEY_TIPO_ORIGEM,
  gmGetValorInfojud,
  gmSetValorInfojud,
} from './ecac-client';

export interface DadosCnpjDomCaptura {
  empresaNome: string;
  empresaCep: string;
  empresaEnderecoRaw: string;
  empresaEndereco: { rua: string; numero: string; complemento: string; raw: string } | null;
  cpfResponsavel: string;
  cnpj: string;
  logradouro: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
}

export interface DadosCpfDomCaptura {
  nome: string;
  cpf: string;
  cepRaw: string;
  endRaw: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
}

function normMaiusc(txt: unknown): string {
  return String(txt ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function apenasDigitos(txt: unknown): string {
  return String(txt ?? '').replace(/\D/g, '');
}

function abrirAbaEcac(url: string): void {
  const g = globalThis as unknown as {
    GM_openInTab?: (u: string, opts?: { active?: boolean; insert?: boolean }) => void;
  };
  if (typeof g.GM_openInTab === 'function') {
    g.GM_openInTab(url, { active: false, insert: true });
  } else {
    window.open(url, '_blank');
  }
}

function devolverFocoPje(): void {
  try {
    const op = window.opener as Window | null;
    if (!op || op.closed) return;
    try {
      const href = op.location?.href ?? '';
      if (href.includes('pje.trt2.jus.br') || href.includes('pje1g.trt2.jus.br')) {
        op.focus();
        return;
      }
    } catch {
      // cross-origin
    }
    try {
      const op2 = op.opener as Window | null;
      if (op2 && !op2.closed) {
        const href2 = op2.location?.href ?? '';
        if (href2.includes('pje.trt2.jus.br') || href2.includes('pje1g.trt2.jus.br')) {
          op2.focus();
          return;
        }
      }
    } catch {
      // ignore
    }
    try {
      op.focus();
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

function mostrarBannerAbaEcac(msg: string, cor = '#28a745'): void {
  try {
    if (!document.body) return;
    const id = 'pje-ecac-worker-notif';
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText =
        `position:fixed;top:20px;right:20px;z-index:2147483647;padding:12px 20px;` +
        `background:${cor};color:#fff;font-weight:bold;border-radius:8px;` +
        `box-shadow:0 4px 15px rgba(0,0,0,.3);font-family:system-ui,sans-serif;font-size:14px;`;
      document.body.appendChild(el);
    }
    el.style.background = cor;
    el.textContent = msg;
  } catch {
    // ignore
  }
}

export function extrairDadosCnpjDom(rootDoc: Document = document): DadosCnpjDomCaptura {
  const d: DadosCnpjDomCaptura = {
    empresaNome: '',
    empresaCep: '',
    empresaEnderecoRaw: '',
    empresaEndereco: null,
    cpfResponsavel: '',
    cnpj: '',
    logradouro: '',
    complemento: '',
    bairro: '',
    municipio: '',
    uf: '',
  };

  rootDoc.querySelectorAll('td.azulEsquerdaNeg').forEach((td) => {
    const rawLabel = (td.textContent ?? '').replace(/:/g, '').trim();
    const label = normMaiusc(rawLabel);
    const valor = (td.nextElementSibling?.textContent ?? '').replace(/\s+/g, ' ').trim();

    if (label.includes('CPF') && label.includes('RESP')) d.cpfResponsavel = apenasDigitos(valor);
    if (label === 'CNPJ' || label.includes('CNPJ')) d.cnpj = apenasDigitos(valor);
    if (
      label.includes('NOME EMPRESARIAL') ||
      label.includes('NOME FANTASIA') ||
      label.includes('RAZAO SOCIAL')
    ) {
      if (!d.empresaNome || label.includes('EMPRESARIAL') || label.includes('RAZ')) {
        d.empresaNome = valor;
      }
    }
    if (label === 'CEP' || label.includes('CEP')) d.empresaCep = apenasDigitos(valor);
    if (
      label === 'ENDERECO' ||
      label.includes('ENDERE') ||
      label.includes('LOGRADOURO') ||
      label.includes('RUA') ||
      label.includes('AVENIDA') ||
      label.includes('AV')
    ) {
      d.empresaEnderecoRaw = valor;
      const p = parsearEnderecoRaw(valor);
      d.empresaEndereco = { rua: p.logradouro, numero: p.numero, complemento: p.complemento, raw: p.raw };
      d.logradouro = p.logradouro;
      d.complemento = p.complemento;
    }
    if (label.includes('COMPLEMENTO')) d.complemento = valor;
    if (label.includes('BAIRRO')) d.bairro = valor;
    if (label.includes('MUNICIP') || label.includes('MUNICI')) d.municipio = valor;
    if (label === 'UF') d.uf = valor;
  });

  if (!d.empresaEndereco && (d.logradouro || d.complemento || d.bairro)) {
    const assembled = `${d.logradouro} ${d.complemento}`.trim();
    const p = parsearEnderecoRaw(assembled);
    d.empresaEnderecoRaw = assembled;
    d.empresaEndereco = { rua: p.logradouro, numero: p.numero, complemento: p.complemento, raw: p.raw };
  }

  return d;
}

export function extrairDadosCpfDom(rootDoc: Document = document): DadosCpfDomCaptura {
  const d: DadosCpfDomCaptura = {
    nome: '',
    cpf: '',
    cepRaw: '',
    endRaw: '',
    cep: '',
    rua: '',
    numero: '',
    complemento: '',
    bairro: '',
    municipio: '',
    uf: '',
  };

  rootDoc.querySelectorAll('td.azulEsquerdaNeg').forEach((td) => {
    const rawLabel = (td.textContent ?? '').replace(/:/g, '').trim();
    const label = normMaiusc(rawLabel);
    const valor = (td.nextElementSibling?.textContent ?? '').replace(/\s+/g, ' ').trim();

    if (label.includes('NOME') && label.includes('COMPLETO')) d.nome = valor;
    if (label === 'CPF' || label.includes('CPF')) d.cpf = apenasDigitos(valor);
    if (label === 'CEP' || label.includes('CEP')) d.cepRaw = valor;
    if (
      label === 'ENDERECO' ||
      label.includes('ENDERE') ||
      label.includes('LOGRADOURO') ||
      label.includes('RUA') ||
      label.includes('AV')
    ) {
      d.endRaw = valor;
    }
    if (label.includes('COMPLEMENTO')) d.complemento = valor;
    if (label.includes('BAIRRO')) d.bairro = valor;
    if (label.includes('MUNICIP') || label.includes('MUNICI')) d.municipio = valor;
    if (label === 'UF') d.uf = valor;
  });

  if (d.cepRaw) {
    d.cep = apenasDigitos(d.cepRaw);
    if (d.cep.length === 7) d.cep = `0${d.cep}`;
  }
  if (d.endRaw) {
    const addr = parsearEnderecoRaw(d.endRaw);
    d.rua = addr.logradouro;
    d.numero = addr.numero;
    d.complemento = addr.complemento || d.complemento;
  }

  return d;
}

/**
 * Worker de auto-extração executado quando a aba abre em
 * `cav.receita.fazenda.gov.br/Servicos/ATSDR/Decjuiz/detalheNICNPJ.asp` ou `detalheNICPF.asp`.
 * Grava resultados em `GOD_DADOS_CAPTURA` / `GOD_STATUS` e devolve o foco ao PJe.
 */
export function executarWorkerAbaEcac(
  urlAtual = globalThis.location?.href ?? '',
  opts: { delayCnpjMs?: number; delayCpfMs?: number; fecharAba?: boolean } = {},
): 'cnpj' | 'cpf' | null {
  const url = String(urlAtual);
  if (!url.includes('detalheNICNPJ.asp') && !url.includes('detalheNICPF.asp')) {
    return null;
  }

  const fechar = () => {
    if (opts.fecharAba === false) return;
    setTimeout(() => {
      try {
        window.close();
      } catch {
        // ignore
      }
    }, 400);
  };

  if (url.includes('detalheNICNPJ.asp')) {
    const textoBody = document.body?.innerText ?? document.body?.textContent ?? '';
    if (textoBody.includes('Nenhum registro') || textoBody.includes('Erro')) {
      gmSetValorInfojud(GM_KEY_STATUS, `PULAR_${Date.now()}`);
      mostrarBannerAbaEcac('Falha: Nenhum registro. Fechando aba...', '#dc3545');
      devolverFocoPje();
      fechar();
      return 'cnpj';
    }

    setTimeout(() => {
      const cnpjDados = extrairDadosCnpjDom(document);
      const cpf = cnpjDados.cpfResponsavel || '';
      if (cnpjDados.empresaNome) {
        gmSetValorInfojud(GM_KEY_DADOS_CAPTURA, JSON.stringify(cnpjDados));
      }
      if (cpf && cpf.length === 11) {
        mostrarBannerAbaEcac('CNPJ direcionando para CPF do responsável...', '#0288d1');
        abrirAbaEcac(`${ECAC_DECJUIZ_BASE}detalheNICPF.asp?NI=${encodeURIComponent(cpf)}`);
        fechar();
      } else if (cnpjDados.empresaNome && (cnpjDados.empresaEnderecoRaw || cnpjDados.empresaCep)) {
        gmSetValorInfojud(GM_KEY_STATUS, `DADOS_PRONTOS_${Date.now()}`);
        mostrarBannerAbaEcac('DADOS CNPJ OK! Retornando ao PJe...', '#28a745');
        devolverFocoPje();
        fechar();
      } else {
        gmSetValorInfojud(GM_KEY_STATUS, `PULAR_${Date.now()}`);
        mostrarBannerAbaEcac('Nenhum dado ou CPF elegível encontrado. Fechando...', '#ffc107');
        devolverFocoPje();
        fechar();
      }
    }, opts.delayCnpjMs ?? 800);

    return 'cnpj';
  }

  // detalheNICPF.asp
  setTimeout(() => {
    try {
      const rawCaptura = gmGetValorInfojud(GM_KEY_DADOS_CAPTURA, '{}') || '{}';
      const base = (JSON.parse(rawCaptura.trim() || '{}') || {}) as Record<string, unknown>;
      const cpfDados = extrairDadosCpfDom(document);
      const merged = {
        ...base,
        ...cpfDados,
        tipoOrigem: gmGetValorInfojud(GM_KEY_TIPO_ORIGEM, 'CNPJ_NORMAL') || 'CNPJ_NORMAL',
      };

      if (merged.cep || merged.rua || merged.endRaw) {
        gmSetValorInfojud(GM_KEY_DADOS_CAPTURA, JSON.stringify(merged));
        gmSetValorInfojud(GM_KEY_STATUS, `DADOS_PRONTOS_${Date.now()}`);
        mostrarBannerAbaEcac('DADOS OK! Retornando ao PJe...', '#28a745');
        devolverFocoPje();
        fechar();
      } else {
        throw new Error('Dados incompletos');
      }
    } catch {
      gmSetValorInfojud(GM_KEY_STATUS, `PULAR_${Date.now()}`);
      mostrarBannerAbaEcac('Erro na leitura da Receita. Fechando...', '#dc3545');
      devolverFocoPje();
      fechar();
    }
  }, opts.delayCpfMs ?? 1000);

  return 'cpf';
}
