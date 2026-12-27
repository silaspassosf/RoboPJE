import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  extrairLista,
  obterDadosProcesso,
  obterPartes,
  obterTimeline,
} from '@/pje-api/processo';

export interface JuizoDigitalResultado {
  ok: true;
  alterado: boolean;
  juizoDigital: boolean;
  aviso: string;
}

export interface IncluirBndtResultado {
  ok: true;
  incluidas: number;
  aviso: string;
}

export interface ExcluirBndtResultado {
  ok: true;
  excluidos: number;
  aviso: string;
}


interface DebitoTrabalhistaItem {
  id?: number;
  idDebitoTrabalhista?: number;
  idParte?: number;
  parte?: { id?: number };
}

interface ParteAdimplenteItem {
  id?: number;
  idParte?: number;
}


export async function alternarJuizoDigital(
  idProcesso: number,
  opcoes: { somenteAtivar?: boolean } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<JuizoDigitalResultado> {
  const proc = await obterDadosProcesso(idProcesso, client);
  if (!proc.id) {
    throw new Error(`Processo ${idProcesso} não encontrado na API`);
  }

  const atual = Boolean(proc.juizoDigital);
  const novoValor = opcoes.somenteAtivar ? true : !atual;

  if (atual === novoValor) {
    return {
      ok: true,
      alterado: false,
      juizoDigital: novoValor,
      aviso: `Já está ${novoValor ? 'ATIVO' : 'INATIVO'}`,
    };
  }

  const payload: Record<string, unknown> = { ...proc, juizoDigital: novoValor };
  if (proc.processoJT && typeof proc.processoJT === 'object') {
    payload.processoJT = { ...proc.processoJT, idProcesso: proc.id };
  }

  await client.request(`/pje-comum-api/api/processos/${proc.id}`, {
    method: 'PUT',
    params: { alteracaoParcial: 'true' },
    body: payload,
  });

  return {
    ok: true,
    alterado: true,
    juizoDigital: novoValor,
    aviso: novoValor ? 'Ativado via API' : 'Desativado via API',
  };
}

export async function incluirBndt(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<IncluirBndtResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas/adimplentes`,
    { params: { polo: 'PASSIVO' } },
  );
  const adimplentes = extrairLista<ParteAdimplenteItem>(res.data);
  if (adimplentes.length === 0) {
    return {
      ok: true,
      incluidas: 0,
      aviso: 'Nenhuma parte adimplente no polo passivo.',
    };
  }

  let incluidas = 0;
  for (const parte of adimplentes) {
    const idParte = parte.id ?? parte.idParte;
    if (!idParte) continue;
    await client.request(
      `/pje-comum-api/api/processos/id/${idProcesso}/partes/${idParte}/debitostrabalhistas`,
      {
        method: 'POST',
        body: { idSituacao: 1 },
      },
    );
    incluidas++;
  }

  return {
    ok: true,
    incluidas,
    aviso: `${incluidas} parte(s) incluída(s) no BNDT`,
  };
}

export async function excluirBndt(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExcluirBndtResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas`,
  );
  const regs = extrairLista<DebitoTrabalhistaItem>(res.data);
  if (regs.length === 0) {
    return {
      ok: true,
      excluidos: 0,
      aviso: 'Nenhum registro ativo no BNDT.',
    };
  }

  let excluidos = 0;
  for (const r of regs) {
    const idDeb = r.id ?? r.idDebitoTrabalhista;
    const idParte = r.idParte ?? r.parte?.id;
    let deletado = false;
    if (idDeb) {
      try {
        await client.request(
          `/pje-comum-api/api/processos/id/${idProcesso}/debitostrabalhistas/${idDeb}`,
          { method: 'DELETE' },
        );
        excluidos++;
        deletado = true;
      } catch {
        deletado = false;
      }
    }
    if (!deletado && idParte) {
      await client.request(
        `/pje-comum-api/api/processos/id/${idProcesso}/partes/${idParte}/debitostrabalhistas`,
        {
          method: 'POST',
          body: { idSituacao: 3 },
        },
      );
      excluidos++;
    }
  }

  return {
    ok: true,
    excluidos,
    aviso: `${excluidos} registro(s) excluído(s)`,
  };
}

export async function atribuirVisibilidadePolo(
  idProcesso: number,
  idsDocumentos: number[],
  polo: 'ATIVO' | 'PASSIVO' | 'TODOS' = 'ATIVO',
  client: PjeApiClient = pjeClientPadrao,
): Promise<number> {
  const ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return 0;

  const partes = await obterPartes(idProcesso, client);
  const poloKey = polo.toUpperCase();
  const lista =
    poloKey === 'TODOS'
      ? [...(partes.ATIVO ?? []), ...(partes.PASSIVO ?? []), ...(partes.OUTROS ?? [])]
      : (partes[poloKey] ?? []);
  const pessoas = new Set<number>();

  for (const p of lista) {
    const idPessoa = Number(p.idPessoa ?? p.id);
    if (Number.isFinite(idPessoa) && idPessoa > 0) {
      pessoas.add(idPessoa);
    }
    for (const rep of p.representantes ?? []) {
      const idRep = Number(rep.idPessoa ?? rep.id);
      if (Number.isFinite(idRep) && idRep > 0) {
        pessoas.add(idRep);
      }
    }
  }

  if (pessoas.size === 0) return 0;

  const payload: Array<{
    terceiro: boolean;
    visibilidade: boolean;
    idPessoa: number;
    idDocumento: number;
  }> = [];

  for (const idDocumento of ids) {
    for (const idPessoa of pessoas) {
      payload.push({ terceiro: false, visibilidade: true, idPessoa, idDocumento });
    }
  }

  await client.request(
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo/0/visibilidadesigilo`,
    {
      method: 'POST',
      params: { apenasPessoaComParteENaoParte: 'true', armazenarHistorico: 'true' },
      body: payload,
    },
  );

  return payload.length;
}


export async function aplicarSigiloLote(
  idProcesso: number,
  idsDocumentos?: number[],
  opcoes: { poloVisibilidade?: 'ATIVO' | 'PASSIVO' } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[]; idDoc?: number; visibilidadesAplicadas: number; aviso?: string }> {
  let ids: number[];
  let poloVisib = opcoes.poloVisibilidade;

  if (idsDocumentos === undefined) {
    const tl = await obterTimeline(
      idProcesso,
      { buscarDocumentos: true, buscarMovimentos: false },
      client,
    );
    const doc = tl[0];
    const idDoc = Number(doc?.id ?? doc?.idDocumento);
    if (!Number.isFinite(idDoc) || idDoc <= 0) {
      throw new Error('Nenhum documento na timeline');
    }
    ids = [idDoc];
    poloVisib = poloVisib ?? 'ATIVO';
  } else {
    ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      return { ok: true, ids: [], visibilidadesAplicadas: 0 };
    }
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'POST',
    body: ids,
  });

  let visibilidadesAplicadas = 0;
  if (poloVisib) {
    visibilidadesAplicadas = await atribuirVisibilidadePolo(idProcesso, ids, poloVisib, client);
  }

  return {
    ok: true,
    ids,
    idDoc: ids[0],
    visibilidadesAplicadas,
    ...(ids.length === 1 ? { aviso: `Sigilo aplicado no doc ${ids[0]}` } : {}),
  };
}

export async function removerSigiloLote(
  idProcesso: number,
  idsDocumentos?: number[],
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: true; ids: number[]; idDoc?: number; aviso?: string }> {
  let ids: number[];

  if (idsDocumentos === undefined) {
    const tl = await obterTimeline(
      idProcesso,
      { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
      client,
    );
    const docSig =
      tl.find((d) => Boolean(d && (d.id || d.idDocumento) && (d.sigiloso || d.documentoSigiloso))) ??
      tl[0];
    const idDoc = Number(docSig?.id ?? docSig?.idDocumento);
    if (!Number.isFinite(idDoc) || idDoc <= 0) {
      return { ok: true, ids: [], aviso: 'Nenhum documento na timeline.' };
    }
    ids = [idDoc];
  } else {
    ids = idsDocumentos.map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      return { ok: true, ids: [] };
    }
  }

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/0/sigilo`, {
    method: 'PATCH',
    body: ids,
  });

  return {
    ok: true,
    ids,
    idDoc: ids[0],
    ...(ids.length === 1 ? { aviso: `Sigilo removido do doc ${ids[0]}` } : {}),
  };
}

