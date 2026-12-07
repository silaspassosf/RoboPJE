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

export interface ResultadoInclusaoOrgao {
  ok: true;
  jaExistia?: boolean;
  idPessoa?: number;
  nome?: string;
  idEndereco?: number | null;
  payload?: Record<string, unknown>;
  data?: unknown;
}

export interface IncluirPartesEmLoteParams {
  idProcesso: number;
  tipo: 'PF' | 'PJ';
  documentos: ReadonlyArray<string>;
  polo?: PoloParte;
  principal?: boolean;
  usarEndereco?: boolean;
  client?: PjeApiClient;
  onProgresso?: (info: {
    indice: number;
    total: number;
    documento: string;
    ok: boolean;
    nome?: string;
    erro?: string;
  }) => void;
}

export interface ResultadoItemInclusaoLote {
  documento: string;
  ok: boolean;
  idPessoa?: number;
  nome?: string;
  idEndereco?: number | null;
  erro?: string;
}

export interface ResultadoInclusaoLote {
  total: number;
  sucessos: number;
  falhas: number;
  resultados: ResultadoItemInclusaoLote[];
}

export interface ExcluirOuInativarEmLoteParams {
  idProcesso: number;
  partes: ReadonlyArray<number | { id: number; nome?: string }>;
  forcarInativar?: boolean;
  client?: PjeApiClient;
  onProgresso?: (info: {
    indice: number;
    total: number;
    idParte: number;
    nome?: string;
    ok: boolean;
    modo?: 'excluida' | 'inativada';
    erro?: string;
  }) => void;
}

export interface ResultadoItemExclusaoLote {
  idParte: number;
  nome?: string;
  ok: boolean;
  modo?: 'excluida' | 'inativada';
  erro?: string;
}

export interface ResultadoExclusaoLote {
  total: number;
  excluidas: number;
  inativadas: number;
  falhas: number;
  resultados: ResultadoItemExclusaoLote[];
}

const ID_PESSOA_UNIAO_PGF_FALLBACK = 2047368;
const CNPJ_UNIAO_PGF = '05489410000161';
const ID_PESSOA_MPT_FALLBACK = 2047369;

/**
 * Inclui UNIÃO FEDERAL (PGF / INSS) no polo `outros` como Terceiro Interessado em 1 clique.
 * Verifica duplicidade na autuação antes de incluir; busca por nome, CNPJ e fallback ID 2047368.
 */
export async function incluirUniaoInss(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoInclusaoOrgao> {
  const pid = validarIdProcesso(idProcesso);
  const partes = await listarPartesProcesso(pid, client);
  const todas = [...partes.outros, ...partes.passivo, ...partes.ativo];
  const jaTem = todas.some((p) =>
    /uniao.*pgf|inss|procuradoria geral federal/i.test(normalizarTexto(p?.nome ?? '')),
  );
  if (jaTem) {
    return { ok: true, jaExistia: true, nome: 'UNIÃO FEDERAL (PGF)' };
  }

  let pessoa: PessoaPje | null = null;
  try {
    const r1 = await client.request<unknown>('/pje-comum-api/api/pessoas/juridicas', {
      params: { nome: 'UNIÃO FEDERAL (PGF)' },
    });
    const l1 = extrairLista<PessoaPje>(r1.data);
    pessoa =
      l1.find((x) => /uniao federal \(pgf\)/i.test(normalizarTexto(x.nome ?? ''))) ?? l1[0] ?? null;
  } catch {
    // tenta busca por CNPJ
  }

  if (!pessoa) {
    try {
      const r2 = await client.request<unknown>('/pje-comum-api/api/pessoas/juridicas', {
        params: { cnpj: CNPJ_UNIAO_PGF },
      });
      pessoa = extrairLista<PessoaPje>(r2.data)[0] ?? null;
    } catch {
      // usa ID fallback
    }
  }

  const idPessoa = pessoa?.id ? Number(pessoa.id) : ID_PESSOA_UNIAO_PGF_FALLBACK;
  const nomePessoa = pessoa?.nome || 'UNIÃO FEDERAL (PGF)';
  const idTipoTerc = await obterIdTipoParteTerceiro(
    'terceiro interessado',
    ID_TIPO_PARTE_TERCEIRO_FALLBACK,
    client,
  );

  const res = await incluirParteNoProcesso(
    pid,
    {
      idPessoa,
      polo: 'outros',
      idTipoParte: idTipoTerc,
      principal: true,
      usarEndereco: true,
    },
    client,
  );

  return {
    ...res,
    idPessoa,
    nome: nomePessoa,
  };
}

/**
 * Inclui MINISTÉRIO PÚBLICO DO TRABALHO (MPT) no polo `outros` como Terceiro Interessado em 1 clique.
 * Verifica duplicidade na autuação; busca `/pessoas/juridicas?apenasMPT=true` com fallback ID 2047369.
 */
export async function incluirMptTerceiro(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ResultadoInclusaoOrgao> {
  const pid = validarIdProcesso(idProcesso);
  const partes = await listarPartesProcesso(pid, client);
  const todas = [...partes.outros, ...partes.passivo, ...partes.ativo];
  const jaTem = todas.some((p) =>
    /ministerio publico do trabalho|\bmpt\b/i.test(normalizarTexto(p?.nome ?? '')),
  );
  if (jaTem) {
    return { ok: true, jaExistia: true, nome: 'MINISTÉRIO PÚBLICO DO TRABALHO' };
  }

  let pessoa: PessoaPje | null = null;
  try {
    const r = await client.request<unknown>('/pje-comum-api/api/pessoas/juridicas', {
      params: { apenasMPT: 'true' },
    });
    pessoa = extrairLista<PessoaPje>(r.data)[0] ?? null;
  } catch {
    // usa ID fallback
  }

  const idPessoa = pessoa?.id ? Number(pessoa.id) : ID_PESSOA_MPT_FALLBACK;
  const nomePessoa = pessoa?.nome || 'MINISTÉRIO PÚBLICO DO TRABALHO';
  const idTipoTerc = await obterIdTipoParteTerceiro(
    'terceiro interessado',
    ID_TIPO_PARTE_TERCEIRO_FALLBACK,
    client,
  );

  const res = await incluirParteNoProcesso(
    pid,
    {
      idPessoa,
      polo: 'outros',
      idTipoParte: idTipoTerc,
      principal: true,
      usarEndereco: true,
    },
    client,
  );

  return {
    ...res,
    idPessoa,
    nome: nomePessoa,
  };
}

/**
 * Inclui várias pessoas físicas ou jurídicas em sequência no processo via API REST.
 */
export async function incluirPartesEmLote(
  params: IncluirPartesEmLoteParams,
): Promise<ResultadoInclusaoLote> {
  const pid = validarIdProcesso(params.idProcesso);
  const client = params.client ?? pjeClientPadrao;
  const polo: PoloParte = params.polo ?? 'passivo';
  const principal = params.principal ?? true;
  const usarEndereco = params.usarEndereco ?? true;
  const docs = params.documentos.map((d) => String(d ?? '').trim()).filter(Boolean);

  const resultados: ResultadoItemInclusaoLote[] = [];
  let sucessos = 0;
  let falhas = 0;

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i]!;
    try {
      const pessoa =
        params.tipo === 'PF'
          ? await buscarOuCadastrarPessoaFisica(doc, client)
          : await buscarOuCadastrarPessoaJuridica(doc, client);
      const res = await incluirParteNoProcesso(
        pid,
        {
          idPessoa: pessoa.id,
          polo,
          principal,
          usarEndereco,
        },
        client,
      );
      sucessos++;
      const item: ResultadoItemInclusaoLote = {
        documento: doc,
        ok: true,
        idPessoa: pessoa.id,
        nome: pessoa.nome,
        idEndereco: res.idEndereco,
      };
      resultados.push(item);
      params.onProgresso?.({
        indice: i,
        total: docs.length,
        documento: doc,
        ok: true,
        nome: pessoa.nome,
      });
    } catch (err) {
      falhas++;
      const erro = err instanceof Error ? err.message : String(err);
      resultados.push({ documento: doc, ok: false, erro });
      params.onProgresso?.({
        indice: i,
        total: docs.length,
        documento: doc,
        ok: false,
        erro,
      });
    }
  }

  return { total: docs.length, sucessos, falhas, resultados };
}

/**
 * Exclui (com fallback automático para inativação) ou inativa diretamente uma lista de partes.
 */
export async function excluirOuInativarEmLote(
  params: ExcluirOuInativarEmLoteParams,
): Promise<ResultadoExclusaoLote> {
  const pid = validarIdProcesso(params.idProcesso);
  const client = params.client ?? pjeClientPadrao;
  const forcarInativar = Boolean(params.forcarInativar);

  const resultados: ResultadoItemExclusaoLote[] = [];
  let excluidas = 0;
  let inativadas = 0;
  let falhas = 0;

  for (let i = 0; i < params.partes.length; i++) {
    const p = params.partes[i]!;
    const idParte = typeof p === 'number' ? p : Number(p?.id);
    const nome = typeof p === 'number' ? undefined : p?.nome;
    try {
      const res = await excluirOuInativarParte(pid, idParte, { forcarInativar }, client);
      if (res.modo === 'excluida') excluidas++;
      else inativadas++;
      resultados.push({ idParte: res.idParte, nome, ok: true, modo: res.modo });
      params.onProgresso?.({
        indice: i,
        total: params.partes.length,
        idParte: res.idParte,
        nome,
        ok: true,
        modo: res.modo,
      });
    } catch (err) {
      falhas++;
      const erro = err instanceof Error ? err.message : String(err);
      resultados.push({ idParte, nome, ok: false, erro });
      params.onProgresso?.({
        indice: i,
        total: params.partes.length,
        idParte,
        nome,
        ok: false,
        erro,
      });
    }
  }

  return {
    total: params.partes.length,
    excluidas,
    inativadas,
    falhas,
    resultados,
  };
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
