import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export type TipoConsultaF1 = 'vazio' | 'cnj' | 'numero_parcial' | 'cpf' | 'cnpj' | 'nome';

export interface ResultadoPesquisaF1 {
  id: number | null;
  numero: string;
  autor: string;
  reu: string;
  fase: string;
  tarefa: string;
  orgao: string;
}

export interface PesquisaF1Handlers {
  onAbrirPesquisa?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

const RE_CNJ_COMPLETO = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;
const RE_CNJ_GLOBAL = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g;
const RE_CPF_FORMATADO = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/;
const RE_CNPJ_FORMATADO = /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/;
const RE_TEM_LETRAS = /[A-Za-zÀ-ÿ]/;

export function formatarCnj20(dig20: string): string {
  return `${dig20.slice(0, 7)}-${dig20.slice(7, 9)}.${dig20.slice(9, 13)}.${dig20.slice(13, 14)}.${dig20.slice(14, 16)}.${dig20.slice(16, 20)}`;
}

export function normalizarNumeroParcialF1(raw: string): string {
  const s = String(raw ?? '').trim();
  if (s.includes('-')) {
    const antesHifen = s.substring(0, s.indexOf('-')).replace(/\D/g, '');
    const n = antesHifen.length < 7 ? `0000000${antesHifen}`.slice(-7) : antesHifen;
    const mDig = s.match(/-\d{2}/);
    const d = mDig ? mDig[0].replace('-', '') : '';
    const mAno = s.match(/\.\d{4}/);
    const a = mAno ? mAno[0] : '';
    return `${n}-${d}${a}`;
  }
  const dig = s.replace(/\D/g, '');
  const n = dig.length < 7 ? `0000000${dig}`.slice(-7) : dig;
  return `${n}-`;
}

/**
 * Classifica o termo digitado na Pesquisa Rápida F1/F2:
 * - `'cnj'`: número CNJ completo (formatado ou 20 dígitos)
 * - `'cpf'`: CPF (formatado `000.000.000-00` ou 11 dígitos puros)
 * - `'cnpj'`: CNPJ (formatado `00.000.000/0001-00` ou 14 dígitos puros)
 * - `'numero_parcial'`: sequência numérica parcial de processo (ex.: `1234`, `0001234-56`, `0001234-56.2025`)
 * - `'nome'`: nome da parte (ou múltiplos nomes separados por `;`)
 * - `'vazio'`: entrada vazia/sem caracteres úteis
 */
export function detectarTipoConsultaF1(termoRaw: string): TipoConsultaF1 {
  const termo = String(termoRaw ?? '').trim();
  if (!termo) return 'vazio';

  if (RE_CNJ_COMPLETO.test(termo)) {
    return 'cnj';
  }

  const soDigitos = termo.replace(/\D/g, '');

  if (RE_TEM_LETRAS.test(termo)) {
    return 'nome';
  }

  if (soDigitos.length === 20) {
    return 'cnj';
  }

  if (RE_CNPJ_FORMATADO.test(termo) || /^\d{14}$/.test(termo)) {
    return 'cnpj';
  }

  if (RE_CPF_FORMATADO.test(termo) || /^\d{11}$/.test(termo)) {
    return 'cpf';
  }

  if (soDigitos.length > 0) {
    return 'numero_parcial';
  }

  return 'vazio';
}

function normalizarItemResultado(raw: unknown): ResultadoPesquisaF1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const idBruto = d.idProcesso ?? d.id ?? null;
  const numeroBruto = d.numeroProcessoCompleto ?? d.numero ?? d.numeroProcesso ?? '';
  const numero = String(numeroBruto ?? '').trim();
  const idNum = idBruto !== null && idBruto !== undefined && idBruto !== '' ? Number(idBruto) : null;
  const id = idNum !== null && Number.isFinite(idNum) && idNum > 0 ? idNum : null;

  if (!id && !numero) return null;

  return {
    id,
    numero,
    autor: String(d.autor ?? d.nomeParteAutora ?? ''),
    reu: String(d.reu ?? d.nomeParteRe ?? ''),
    fase: String(d.labelFaseProcessual ?? d.faseProcessual ?? '').toUpperCase(),
    tarefa: String(d.nomeTarefa ?? d.tarefa ?? ''),
    orgao: String(d.orgaoJulgador ?? d.descricaoOrgaoJulgador ?? ''),
  };
}

function extrairListaResposta(data: unknown): ResultadoPesquisaF1[] {
  if (!data) return [];
  let arr: unknown[];
  if (Array.isArray(data)) {
    arr = data;
  } else if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) arr = obj.resultado;
    else if (Array.isArray(obj.content)) arr = obj.content;
    else arr = [data];
  } else {
    return [];
  }
  return arr
    .map(normalizarItemResultado)
    .filter((item): item is ResultadoPesquisaF1 => item !== null);
}

function deduplicarResultados(itens: ResultadoPesquisaF1[]): ResultadoPesquisaF1[] {
  const vistos = new Set<string>();
  const saida: ResultadoPesquisaF1[] = [];
  for (const it of itens) {
    const chave = it.id !== null ? `id:${it.id}` : `num:${it.numero}`;
    if (!vistos.has(chave)) {
      vistos.add(chave);
      saida.push(it);
    }
  }
  return saida;
}

async function consultarCnjUnico(
  cnj: string,
  client: PjeApiClient,
): Promise<ResultadoPesquisaF1[]> {
  const r1 = await client
    .request<unknown>('/pje-comum-api/api/processos', { params: { numero: cnj } })
    .catch(() => null);
  let lista = extrairListaResposta(r1?.data);
  if (lista.length > 0) return lista;

  const r2 = await client
    .request<unknown>(`/pje-consulta-api/api/processos/dadosbasicos/${encodeURIComponent(cnj)}`)
    .catch(() => null);
  lista = extrairListaResposta(r2?.data);
  if (lista.length > 0) return lista;

  const r3 = await client
    .request<unknown>('/pje-comum-api/api/agrupamentotarefas/processos', { params: { numero: cnj } })
    .catch(() => null);
  return extrairListaResposta(r3?.data);
}

/**
 * Pesquisa processos no PJe via API REST suportando CNJ (único ou múltiplos),
 * número parcial, CPF, CNPJ ou nome da parte (separados por `;`).
 */
export async function pesquisarProcessosF1(
  termoRaw: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoPesquisaF1[]> {
  const termo = String(termoRaw ?? '').trim();
  const tipo = detectarTipoConsultaF1(termo);

  if (tipo === 'vazio') return [];

  if (tipo === 'nome') {
    if (termo.length < 4) {
      throw new Error('Informe pelo menos 4 caracteres para pesquisar por nome da parte.');
    }
    const nomes = termo
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const acum: ResultadoPesquisaF1[] = [];
    for (const nomeParte of nomes) {
      const res = await client
        .request<unknown>('/pje-administracao-api/api/consultaprocessosadm', {
          params: {
            pagina: 1,
            tamanhoPagina: 100,
            nomeParte,
          },
        })
        .catch(() => null);
      acum.push(...extrairListaResposta(res?.data));
    }
    return deduplicarResultados(acum);
  }

  if (tipo === 'cpf' || tipo === 'cnpj') {
    const documento = termo.replace(/\D/g, '');
    const res = await client
      .request<unknown>('/pje-administracao-api/api/consultaprocessosadm', {
        params: {
          pagina: 1,
          tamanhoPagina: 100,
          documentoParte: documento,
        },
      })
      .catch(() => null);
    let lista = extrairListaResposta(res?.data);
    if (lista.length === 0) {
      const resFallback = await client
        .request<unknown>('/pje-comum-api/api/processos', {
          params: { cpfCnpj: documento },
        })
        .catch(() => null);
      lista = extrairListaResposta(resFallback?.data);
    }
    return deduplicarResultados(lista);
  }

  if (tipo === 'cnj') {
    const matches = termo.match(RE_CNJ_GLOBAL);
    if (matches && matches.length > 0) {
      const unicos = Array.from(new Set(matches));
      const acum: ResultadoPesquisaF1[] = [];
      for (const cnj of unicos) {
        const encontrados = await consultarCnjUnico(cnj, client);
        acum.push(...encontrados);
      }
      return deduplicarResultados(acum);
    }
    const digitos = termo.replace(/\D/g, '');
    const cnjFormatado = formatarCnj20(digitos);
    return deduplicarResultados(await consultarCnjUnico(cnjFormatado, client));
  }

  // numero_parcial
  const parcial = normalizarNumeroParcialF1(termo);
  const r1 = await client
    .request<unknown>('/pje-comum-api/api/agrupamentotarefas/processos', {
      params: { numero: parcial },
    })
    .catch(() => null);
  let lista = extrairListaResposta(r1?.data);
  if (lista.length === 0) {
    const r2 = await client
      .request<unknown>('/pje-comum-api/api/processos', {
        params: { numero: parcial },
      })
      .catch(() => null);
    lista = extrairListaResposta(r2?.data);
  }
  return deduplicarResultados(lista);
}

/**
 * Registra o módulo Pesquisa Rápida (F1/F2) no ModuleRegistry.
 */
export function registrarModuloPesquisaF1(
  registry: ModuleRegistry,
  handlers: PesquisaF1Handlers = {},
): void {
  registry.registrar({
    id: 'pesquisa_f1',
    bloco: 'modulo',
    nome: 'Pesquisa Rápida de Processos',
    icone: '🔎',
    descricao: 'Busca instantânea por número CNJ (completo ou parcial), CPF, CNPJ ou nome da parte.',
    cor: '#1d4ed8',
    tags: ['pesquisa', 'f1', 'f2', 'busca', 'cnj', 'cpf', 'cnpj', 'parte', 'processo'],
    executar: (ctx) => handlers.onAbrirPesquisa?.(ctx),
  });
}
