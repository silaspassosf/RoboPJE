import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';

export type PoloParte = 'ativo' | 'passivo' | 'outros';

export interface TipoParte {
  id: number;
  descricao?: string;
  nome?: string;
}

export interface EnderecoPessoa {
  id: number;
  situacao?: string;
}

export interface PessoaPje {
  id: number;
  nome?: string;
  cpf?: string;
  cnpj?: string;
}

export interface ParteProcesso {
  id: number;
  nome?: string;
  tipo?: string;
  documento?: string;
  situacao?: string;
}

export interface PartesPorPolo {
  ativo: ParteProcesso[];
  passivo: ParteProcesso[];
  outros: ParteProcesso[];
}

export interface ExcluirOuInativarOptions {
  forcarInativar?: boolean;
}

export interface ResultadoExclusaoParte {
  ok: true;
  modo: 'excluida' | 'inativada';
  idParte: number;
}

export interface IncluirParteInput {
  idPessoa: number;
  polo?: PoloParte;
  idTipoParte?: number | null;
  principal?: boolean;
  usarEndereco?: boolean;
}

export interface ResultadoInclusaoParte {
  ok: true;
  idEndereco: number | null;
  payload: Record<string, unknown>;
  data: unknown;
}

export interface RetificarHandlers {
  onAbrir?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onExcluirPartes?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onIncluirPF?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onIncluirPJ?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

const ID_TIPO_PARTE_RECLAMANTE = 65;
const ID_TIPO_PARTE_RECLAMADO = 66;
const ID_TIPO_PARTE_TERCEIRO_FALLBACK = 10;

function extrairLista<T>(data: unknown): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data as T[];
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.resultado)) return obj.resultado as T[];
    if (Array.isArray(obj.content)) return obj.content as T[];
    if ('id' in obj && obj.id) return [data as T];
  }
  return [];
}

function validarIdProcesso(idProcesso: number): number {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('ID do processo inválido para retificação de autuação.');
  }
  return pid;
}

/**
 * Lista os tipos de parte de terceiros disponíveis no domínio do PJe.
 */
export async function listarTiposParteTerceiros(
  client: PjeApiClient = pjeClientPadrao,
): Promise<TipoParte[]> {
  const res = await client.request<TipoParte[] | { resultado?: TipoParte[] }>(
    '/pje-comum-api/api/dominio/tiposparte',
    { params: { apenasTerceiros: 'true' } },
  );
  return extrairLista<TipoParte>(res.data);
}

/**
 * Resolve o id do tipo de parte terceiro (ex.: "terceiro interessado"), com fallback seguro.
 */
export async function obterIdTipoParteTerceiro(
  alvo = 'terceiro interessado',
  fallback = ID_TIPO_PARTE_TERCEIRO_FALLBACK,
  client: PjeApiClient = pjeClientPadrao,
): Promise<number> {
  try {
    const tipos = await listarTiposParteTerceiros(client);
    const alvoNorm = normalizarTexto(alvo);
    const encontrado = tipos.find((t) =>
      normalizarTexto(t.descricao ?? t.nome ?? '').includes(alvoNorm),
    );
    if (encontrado?.id) return Number(encontrado.id);
  } catch {
    // Fallback silencioso para o ID padrão do PJe
  }
  return fallback;
}

/**
 * Obtém o primeiro endereço ativo cadastrado para a pessoa (ou null se ausente).
 */
export async function obterPrimeiroIdEndereco(
  idPessoa: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<number | null> {
  if (!idPessoa || !Number.isFinite(idPessoa)) return null;
  try {
    const res = await client.request<EnderecoPessoa[] | { resultado?: EnderecoPessoa[] }>(
      `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
    );
    const lista = extrairLista<EnderecoPessoa>(res.data);
    const ativo = lista.find((e) => e.id && e.situacao !== 'I') ?? lista[0];
    return ativo?.id ? Number(ativo.id) : null;
  } catch {
    return null;
  }
}

/**
 * Busca Pessoa Física pelo CPF na base local; caso não exista, consulta/cadastra via POST.
 */
export async function buscarOuCadastrarPessoaFisica(
  cpfRaw: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PessoaPje> {
  const cpf = String(cpfRaw ?? '').replace(/\D/g, '');
  if (cpf.length !== 11) {
    throw new Error(`CPF inválido: "${cpfRaw}" (esperados 11 dígitos)`);
  }

  const busca = await client
    .request<unknown>('/pje-comum-api/api/pessoas/fisicas', { params: { cpf } })
    .catch(() => null);
  const encontrados = extrairLista<PessoaPje>(busca?.data);
  if (encontrados[0]?.id) {
    return encontrados[0];
  }

  const insercao = await client.request<unknown>('/pje-comum-api/api/pessoas/fisicas', {
    method: 'POST',
    body: { cpf, consulente: {} },
  });
  const criada = extrairLista<PessoaPje>(insercao.data)[0];
  if (!criada?.id) {
    throw new Error(`Não foi possível localizar ou cadastrar o CPF ${cpf} no PJe.`);
  }
  return criada;
}

/**
 * Busca Pessoa Jurídica pelo CNPJ na base local; caso não exista, consulta/cadastra via POST.
 */
export async function buscarOuCadastrarPessoaJuridica(
  cnpjRaw: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PessoaPje> {
  const cnpj = String(cnpjRaw ?? '').replace(/\D/g, '');
  if (cnpj.length !== 14) {
    throw new Error(`CNPJ inválido: "${cnpjRaw}" (esperados 14 dígitos)`);
  }

  const busca = await client
    .request<unknown>('/pje-comum-api/api/pessoas/juridicas', { params: { cnpj } })
    .catch(() => null);
  const encontrados = extrairLista<PessoaPje>(busca?.data);
  if (encontrados[0]?.id) {
    return encontrados[0];
  }

  const insercao = await client.request<unknown>('/pje-comum-api/api/pessoas/juridicas', {
    method: 'POST',
    body: { cnpj, consulente: {} },
  });
  const criada = extrairLista<PessoaPje>(insercao.data)[0];
  if (!criada?.id) {
    throw new Error(`Não foi possível localizar ou cadastrar o CNPJ ${cnpj} no PJe.`);
  }
  return criada;
}

/**
 * Lista todas as partes do processo agrupadas por polo (ativo, passivo, outros).
 */
export async function listarPartesProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PartesPorPolo> {
  const pid = validarIdProcesso(idProcesso);
  const res = await client.request<Record<string, unknown>>(
    `/pje-comum-api/api/processos/id/${pid}/partes`,
  );
  const d = res.data && typeof res.data === 'object' ? res.data : {};
  return {
    ativo: Array.isArray(d.ATIVO) ? (d.ATIVO as ParteProcesso[]) : [],
    passivo: Array.isArray(d.PASSIVO) ? (d.PASSIVO as ParteProcesso[]) : [],
    outros: Array.isArray(d.OUTROS)
      ? (d.OUTROS as ParteProcesso[])
      : Array.isArray(d.TERCEIROS)
        ? (d.TERCEIROS as ParteProcesso[])
        : [],
  };
}

/**
 * Inclui uma parte no processo 100% via REST (`POST /processos/id/{pid}/partes/`).
 */
export async function incluirParteNoProcesso(
  idProcesso: number,
  input: IncluirParteInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoInclusaoParte> {
  const pid = validarIdProcesso(idProcesso);
  const polo: PoloParte = input.polo ?? 'passivo';
  const principal = input.principal ?? true;
  const usarEndereco = input.usarEndereco ?? true;

  let tipoId = input.idTipoParte ?? null;
  if (!tipoId) {
    if (polo === 'ativo') tipoId = ID_TIPO_PARTE_RECLAMANTE;
    else if (polo === 'passivo') tipoId = ID_TIPO_PARTE_RECLAMADO;
    else tipoId = await obterIdTipoParteTerceiro('terceiro interessado', ID_TIPO_PARTE_TERCEIRO_FALLBACK, client);
  }

  const idEndereco = usarEndereco ? await obterPrimeiroIdEndereco(input.idPessoa, client) : null;

  const payload: Record<string, unknown> = {
    representados: [],
    polo,
    principal: Boolean(principal),
    idProcesso: pid,
    idTipoParte: Number(tipoId),
    idPessoa: Number(input.idPessoa),
    idEndereco: idEndereco ?? null,
    enderecoDesconhecido: !idEndereco,
  };

  const res = await client.request<unknown>(`/pje-comum-api/api/processos/id/${pid}/partes/`, {
    method: 'POST',
    body: payload,
  });

  return {
    ok: true,
    idEndereco,
    payload,
    data: res.data,
  };
}

/**
 * Exclui uma parte do processo via `DELETE /partes/{idParte}`.
 * Se o PJe impedir a exclusão (ex.: parte vinculada a expedientes/atos, HTTP 400/409)
 * ou se `forcarInativar` estiver ativo, executa fallback automático para
 * `PUT /partes/situacao` com `{ situacao: 'I' }`.
 */
export async function excluirOuInativarParte(
  idProcesso: number,
  parteOuId: number | { id: number },
  opts: ExcluirOuInativarOptions = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoExclusaoParte> {
  const pid = validarIdProcesso(idProcesso);
  const idParte = Number(typeof parteOuId === 'number' ? parteOuId : parteOuId?.id);
  if (!Number.isFinite(idParte) || idParte <= 0) {
    throw new Error('idParte inválido');
  }

  if (!opts.forcarInativar) {
    try {
      await client.request(`/pje-comum-api/api/processos/id/${pid}/partes/${idParte}`, {
        method: 'DELETE',
      });
      return { ok: true, modo: 'excluida', idParte };
    } catch {
      // Fallback automático para inativação quando DELETE é recusado pelo PJe
    }
  }

  await client.request(`/pje-comum-api/api/processos/id/${pid}/partes/situacao`, {
    method: 'PUT',
    body: {
      idProcesso: pid,
      idParte,
      situacao: 'I',
    },
  });

  return { ok: true, modo: 'inativada', idParte };
}

/**
 * Registra o módulo Retificar Autuação (100% API) no ModuleRegistry.
 */
export function registrarModuloRetificar(
  registry: ModuleRegistry,
  handlers: RetificarHandlers = {},
): void {
  registry.registrar({
    id: 'retificar_autuacao',
    bloco: 'modulo',
    nome: 'Retificar Autuação',
    icone: '👥',
    descricao: 'Inclusão de PF/PJ/Terceiros e exclusão ou inativação de partes 100% via API REST.',
    cor: '#0f766e',
    tags: ['retificar', 'autuacao', 'partes', 'cpf', 'cnpj', 'inativar', 'excluir', 'terceiro'],
    executar: (ctx) => handlers.onAbrir?.(ctx),
    acoesSecundarias: [
      {
        id: 'retificar_excluir_partes',
        label: '🗑️ Excluir / Inativar Partes',
        executar: (ctx) => handlers.onExcluirPartes?.(ctx),
      },
      {
        id: 'retificar_incluir_pf',
        label: '👤 Incluir PF',
        executar: (ctx) => handlers.onIncluirPF?.(ctx),
      },
      {
        id: 'retificar_incluir_pj',
        label: '🏢 Incluir PJ',
        executar: (ctx) => handlers.onIncluirPJ?.(ctx),
      },
    ],
  });
}
