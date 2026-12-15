import {
  PjeApiClient,
  extrairListaApi,
  normalizarTexto,
  pjeClientPadrao,
} from '@/core/http/pje-client';

export interface SituacaoPericiaObj {
  codigo?: string;
  sigla?: string;
  descricao?: string;
  nome?: string;
}

export interface PericiaProcesso {
  id: number;
  prazoEntrega?: string | null;
  dataAceite?: string | null;
  dataCriacao?: string | null;
  situacao?: string | SituacaoPericiaObj | null;
  situacaoPericia?: string | SituacaoPericiaObj | null;
  idPerito?: number | string | null;
  nomePerito?: string | null;
  idProcesso?: number | null;
  observacoesContato?: unknown;
  permissoesPericia?: Record<string, unknown> | null;
  nomeOrgaoJulgador?: string | null;
  [chave: string]: unknown;
}

export interface FinalizarPericiaOpcoes {
  idDoc?: number;
  idsPerito?: readonly (number | string)[];
  nomesPerito?: readonly string[];
  dadosContatoPartes?: unknown[];
}

export interface FinalizarPericiaResultado {
  ok: true;
  finalizada: boolean;
  jaFinalizada: boolean;
  idPericia: number;
  idPerito?: number | string | null;
  nomePerito?: string | null;
  aviso: string;
}

const TITULOS_PERITO = new Set([
  'dr',
  'dra',
  'eng',
  'med',
  'perito',
  'perita',
  'prof',
  'profa',
  'sr',
  'sra',
]);

const PREPOSICOES_NOME = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

const SITUACOES_ENCERRADAS = new Set([
  'f',
  'finalizada',
  'finalizado',
  'c',
  'cancelada',
  'cancelado',
  'r',
  'recusada',
  'recusado',
  's',
  'substituida',
  'substituido',
  'e',
  'excluida',
  'excluido',
]);

function tokensNomePerito(nome: string): string[] {
  const norm = normalizarTexto(nome).replace(/[^a-z0-9\s]+/g, ' ');
  return norm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !TITULOS_PERITO.has(t) && !PREPOSICOES_NOME.has(t));
}

export function nomesPeritoCompativeis(nomeA: string, nomeB: string): boolean {
  const ta = tokensNomePerito(nomeA);
  const tb = tokensNomePerito(nomeB);
  if (!ta.length || !tb.length) return false;
  if (ta.length === tb.length && ta.every((t, i) => t === tb[i])) return true;
  const sa = new Set(ta);
  const sb = new Set(tb);
  let intersecao = 0;
  for (const t of sa) {
    if (sb.has(t)) intersecao += 1;
  }
  if (intersecao < 2) return false;
  const aEmB = [...sa].every((t) => sb.has(t));
  const bEmA = [...sb].every((t) => sa.has(t));
  return aEmB || bEmA;
}

function extrairIdentidadePeritoObj(obj: unknown, ids: Set<string>, nomes: string[]): void {
  if (!obj) return;
  if (Array.isArray(obj)) {
    for (const el of obj) extrairIdentidadePeritoObj(el, ids, nomes);
    return;
  }
  if (typeof obj !== 'object') return;
  const rec = obj as Record<string, unknown>;

  for (const kId of [
    'idPerito',
    'idSignatario',
    'idUsuarioInclusao',
    'idUsuarioDocumento',
    'idUsuario',
    'idPessoa',
  ]) {
    const val = rec[kId];
    if (val !== undefined && val !== null) {
      const s = String(val).trim();
      if (/^\d+$/.test(s)) ids.add(s);
    }
  }

  for (const kNome of [
    'nomePerito',
    'nomeSignatario',
    'signatario',
    'nomeUsuarioInclusao',
    'nomeUsuarioDocumento',
    'nomeUsuario',
    'nomePessoa',
    'criador',
    'nomePeticionante',
    'nome',
  ]) {
    const val = rec[kNome];
    if (typeof val === 'string' && val.trim()) {
      nomes.push(val.trim());
    } else if (val && typeof val === 'object') {
      extrairIdentidadePeritoObj(val, ids, nomes);
    }
  }

  for (const kSub of [
    'assinatura',
    'assinaturas',
    'signatarios',
    'usuarioCriador',
    'usuarioInclusao',
    'pessoa',
  ]) {
    if (rec[kSub] !== undefined && rec[kSub] !== null) {
      extrairIdentidadePeritoObj(rec[kSub], ids, nomes);
    }
  }
}

function situacaoPericiaTokens(pericia: PericiaProcesso): Set<string> {
  const tokens = new Set<string>();
  for (const val of [pericia.situacao, pericia.situacaoPericia]) {
    if (typeof val === 'string' && val.trim()) {
      tokens.add(normalizarTexto(val));
    } else if (val && typeof val === 'object') {
      const o = val as SituacaoPericiaObj;
      for (const s of [o.codigo, o.sigla, o.descricao, o.nome]) {
        if (typeof s === 'string' && s.trim()) {
          tokens.add(normalizarTexto(s));
        }
      }
    }
  }
  return tokens;
}

function periciaJaFinalizada(pericia: PericiaProcesso): boolean {
  const toks = situacaoPericiaTokens(pericia);
  return toks.has('f') || toks.has('finalizada') || toks.has('finalizado');
}

function periciaElegivelFinalizar(pericia: PericiaProcesso): boolean {
  const toks = situacaoPericiaTokens(pericia);
  for (const t of toks) {
    if (SITUACOES_ENCERRADAS.has(t)) return false;
  }
  const perm = pericia.permissoesPericia;
  if (perm && typeof perm === 'object') {
    if (perm.finalizar === false || perm.podeFinalizar === false) return false;
  }
  return true;
}

function periciaCorrespondePerito(
  pericia: PericiaProcesso,
  idsPerito: Set<string>,
  nomesPerito: readonly string[],
): boolean {
  const idP = pericia.idPerito !== undefined && pericia.idPerito !== null
    ? String(pericia.idPerito).trim()
    : '';
  if (idP && idsPerito.has(idP)) return true;

  const nomeP = String(pericia.nomePerito ?? '').trim();
  if (nomeP) {
    for (const cand of nomesPerito) {
      if (nomesPeritoCompativeis(nomeP, cand)) return true;
    }
  }
  return false;
}

export async function listarPericiasProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PericiaProcesso[]> {
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) return [];
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/pericias`,
    { method: 'GET' },
  );
  return extrairListaApi<PericiaProcesso>(res.data);
}

export async function finalizarPericiaApi(
  idProcesso: number,
  idPericia: number,
  dadosContatoPartes: unknown[] = [],
  client: PjeApiClient = pjeClientPadrao,
): Promise<unknown> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/pericias/${idPericia}`,
    {
      method: 'PATCH',
      body: {
        dadosContatoPartes,
        situacao: { codigo: 'F' },
      },
    },
  );
  return res.data;
}

/**
 * Localiza e finaliza via API a perícia vinculada estritamente ao perito da petição.
 * Nunca finaliza outra perícia quando houver múltiplas perícias no processo.
 */
export async function finalizarPericiaPorPerito(
  idProcesso: number,
  opcoes: FinalizarPericiaOpcoes = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<FinalizarPericiaResultado> {
  const pericias = await listarPericiasProcesso(idProcesso, client);
  if (!pericias.length) {
    throw new Error(`Nenhuma perícia encontrada no processo ${idProcesso}`);
  }

  const idsPerito = new Set<string>();
  const nomesPerito: string[] = [];

  for (const id of opcoes.idsPerito ?? []) {
    const s = String(id ?? '').trim();
    if (/^\d+$/.test(s)) idsPerito.add(s);
  }
  for (const nm of opcoes.nomesPerito ?? []) {
    const s = String(nm ?? '').trim();
    if (s) nomesPerito.push(s);
  }

  if (opcoes.idDoc && Number.isFinite(opcoes.idDoc) && opcoes.idDoc > 0) {
    try {
      const docRes = await client.request<unknown>(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${opcoes.idDoc}`,
        {
          method: 'GET',
          params: {
            incluirAssinatura: true,
            incluirAnexos: false,
            incluirMovimentos: false,
            incluirApreciacao: false,
          },
        },
      );
      extrairIdentidadePeritoObj(docRes.data, idsPerito, nomesPerito);
    } catch {
      // segue com dados já coletados da timeline/texto
    }
  }

  if (idsPerito.size === 0 && nomesPerito.length === 0) {
    throw new Error(
      `Perito da petição não identificado (proc ${idProcesso}) — finalização abortada por segurança`,
    );
  }

  const vinculadas = pericias.filter((p) =>
    periciaCorrespondePerito(p, idsPerito, nomesPerito),
  );
  if (!vinculadas.length) {
    throw new Error(
      `Nenhuma perícia vinculada ao perito da petição (${nomesPerito[0] ?? [...idsPerito][0] ?? '?'})`,
    );
  }

  const elegiveis = vinculadas.filter((p) => periciaElegivelFinalizar(p));
  if (!elegiveis.length) {
    const jaFin = vinculadas.find((p) => periciaJaFinalizada(p));
    if (jaFin) {
      return {
        ok: true,
        finalizada: false,
        jaFinalizada: true,
        idPericia: jaFin.id,
        idPerito: jaFin.idPerito,
        nomePerito: jaFin.nomePerito,
        aviso: `Perícia #${jaFin.id} (${jaFin.nomePerito ?? jaFin.idPerito ?? 'perito'}) já estava finalizada`,
      };
    }
    throw new Error(
      `Perícia(s) do perito não elegíveis para finalização (ids: ${vinculadas.map((p) => p.id).join(', ')})`,
    );
  }

  if (elegiveis.length > 1) {
    throw new Error(
      `Ambiguidade: ${elegiveis.length} perícias abertas para o mesmo perito (${elegiveis.map((p) => p.id).join(', ')}) — finalização abortada`,
    );
  }

  const alvo = elegiveis[0]!;
  if (!alvo.id) {
    throw new Error('Perícia selecionada sem id válido');
  }

  await finalizarPericiaApi(
    idProcesso,
    alvo.id,
    opcoes.dadosContatoPartes ?? [],
    client,
  );

  return {
    ok: true,
    finalizada: true,
    jaFinalizada: false,
    idPericia: alvo.id,
    idPerito: alvo.idPerito,
    nomePerito: alvo.nomePerito,
    aviso: `Perícia #${alvo.id} (${alvo.nomePerito ?? alvo.idPerito ?? 'perito'}) finalizada via API`,
  };
}
