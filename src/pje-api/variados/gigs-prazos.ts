import { detectarRegionalAtual } from '@/core/config/regionais';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { extrairLista, normalizarCompacto } from '@/pje-api/processo';
import { formatarDataLocalIso } from '@/pje-api/movimentos-reativacao';

export interface LimparGigsPorUsuarioResultado {
  ok: true;
  usuarioFiltro: string;
  respLimpo: boolean;
  removedAtiv: number;
  removedComent: number;
  removedChips: number;
  aviso: string;
}

export interface LimparGigsVencidosResultado {
  ok: true;
  removidas: number;
  aviso: string;
}

export interface FecharPrazosAbertosResultado {
  ok: true;
  fechados: number;
  ids: number[];
  aviso: string;
}

export interface RemoverChipPorNomeResultado {
  ok: true;
  removidas: string[];
  falhas: string[];
  total: number;
  aviso: string;
}


interface AtividadeGigsItem {
  id?: number;
  descricao?: string;
  observacao?: string;
  dataPrazo?: string | null;
  statusAtividade?: string;
}

interface ComentarioGigsItem {
  id?: number;
  descricao?: string;
  observacao?: string;
}

interface EtiquetaItem {
  id?: number;
  idEtiqueta?: number;
  nome?: string;
  nomeEtiqueta?: string;
  descricao?: string;
  etiqueta?: { id?: number; nome?: string; descricao?: string };
  etiquetaInstancia?: {
    id?: number;
    nome?: string;
    descricao?: string;
    etiqueta?: { id?: number; nome?: string; descricao?: string };
  };
}

interface ExpedienteItem {
  id?: number;
  fechado?: boolean;
  dataFechamento?: string | null;
  situacao?: string;
}


function nomeEtiquetaDe(e: EtiquetaItem): string {
  return String(
    e.nome ??
      e.nomeEtiqueta ??
      e.descricao ??
      e.etiquetaInstancia?.nome ??
      e.etiquetaInstancia?.descricao ??
      e.etiquetaInstancia?.etiqueta?.nome ??
      e.etiqueta?.nome ??
      '',
  );
}

function idEtiquetaDe(e: EtiquetaItem): number | null {
  const bruto = e.id ?? e.idEtiqueta ?? e.etiquetaInstancia?.id ?? e.etiqueta?.id;
  const num = Number(bruto);
  return Number.isFinite(num) && num > 0 ? num : null;
}


export async function limparGigsPorUsuario(
  idProcesso: number,
  usuario?: string,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { dataReferencia?: Date; prefixosExtras?: string[] } = {},
): Promise<LimparGigsPorUsuarioResultado> {
  const usuarioFiltro = (usuario ?? detectarRegionalAtual().usuarioPadrao ?? '').trim();
  const usuarioNorm = usuarioFiltro.toLowerCase();
  const extras = (opcoes.prefixosExtras ?? []).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const hojeIso = formatarDataLocalIso(opcoes.dataReferencia ?? new Date());

  const [respRes, atvsRes, comsRes, etsRes] = await Promise.all([
    client
      .request<unknown>(`/pje-comum-api/api/processos/usuariosresponsaveis/processo/${idProcesso}`)
      .catch(() => ({ data: null })),
    client
      .request<unknown>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`)
      .catch(() => ({ data: [] })),
    client
      .request<unknown>(`/pje-gigs-api/api/comentario/processo/${idProcesso}`)
      .catch(() => ({ data: [] })),
    client
      .request<unknown>(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`)
      .catch(() => ({ data: [] })),
  ]);

  let respLimpo = false;
  const respAtual = respRes.data;
  const respLista: Array<Record<string, unknown>> = Array.isArray(respAtual)
    ? respAtual.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    : respAtual &&
        typeof respAtual === 'object' &&
        ('id' in respAtual || 'idUsuario' in respAtual || 'usuario' in respAtual)
      ? [respAtual as Record<string, unknown>]
      : [];

  const limparRespProm = (async () => {
    if (respLista.length === 0) return;
    const idsResp = respLista.map((r) => r.id).filter(Boolean);
    const payloads: unknown[] = [
      respLista,
      ...(idsResp.length > 0 ? [idsResp] : []),
      { idProcesso: Number(idProcesso) },
      [Number(idProcesso)],
    ];
    for (const body of payloads) {
      try {
        await client.request('/pje-comum-api/api/processos/usuariosresponsaveis', {
          method: 'PATCH',
          body,
        });
        respLimpo = true;
        break;
      } catch {
        // Tenta próximo formato aceito pelo endpoint
      }
    }
  })();

  const casaUsuarioOuPrefixo = (textoLower: string): boolean => {
    if (textoLower.includes('xs')) return true;
    if (usuarioNorm && textoLower.includes(usuarioNorm)) return true;
    return extras.some((p) => textoLower.includes(p));
  };

  const atvs = extrairLista<AtividadeGigsItem>(atvsRes.data);
  const atvsAlvo = atvs.filter((a) => {
    if (!a || !a.id) return false;
    const desc = String(a.descricao ?? a.observacao ?? '').trim();
    if (!desc) return false;
    const dl = desc.toLowerCase();
    const isXs1 = dl.includes('xs1');
    const dp = String(a.dataPrazo ?? '').slice(0, 10);
    const isSemPrazo = !dp;
    const st = normalizarCompacto(a.statusAtividade ?? '');
    const isVencida = !isSemPrazo && (st.includes('vencid') || dp < hojeIso);
    const isVerde = !isSemPrazo && !isVencida;
    if (isVerde && !isXs1) return false;
    const hasMatch = casaUsuarioOuPrefixo(dl);
    const hasDomE = desc.includes('Dom.E');
    return isXs1 || (isVencida && hasMatch) || (isSemPrazo && (hasMatch || hasDomE));
  });

  const coms = extrairLista<ComentarioGigsItem>(comsRes.data);
  const comsAlvo = coms.filter((c) => {
    if (!c || !c.id) return false;
    const txt = String(c.descricao ?? c.observacao ?? '').trim().toLowerCase();
    return casaUsuarioOuPrefixo(txt) || txt.includes('[com');
  });

  const ets = extrairLista<EtiquetaItem>(etsRes.data);
  const etsAlvo = ets.filter((e) => {
    const nm = normalizarCompacto(nomeEtiquetaDe(e));
    return nm.includes('domicil') && nm.includes('eletr');
  });

  let removedAtiv = 0;
  let removedComent = 0;
  let removedChips = 0;

  await Promise.all([
    limparRespProm,
    ...atvsAlvo.map((a) =>
      client
        .request(`/pje-gigs-api/api/atividade/${a.id}`, { method: 'DELETE' })
        .then(() => {
          removedAtiv++;
        })
        .catch(() => undefined),
    ),
    ...comsAlvo.map((c) =>
      client
        .request(`/pje-gigs-api/api/comentario/${c.id}`, { method: 'DELETE' })
        .then(() => {
          removedComent++;
        })
        .catch(() => undefined),
    ),
    ...etsAlvo.map((e) => {
      const idEt = idEtiquetaDe(e);
      if (!idEt) return Promise.resolve();
      return client
        .request(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas/${idEt}`, {
          method: 'DELETE',
        })
        .then(() => {
          removedChips++;
        })
        .catch(() => undefined);
    }),
  ]);

  const partesAviso = [
    `GIGS: ${removedAtiv}`,
    `Coment: ${removedComent}`,
    `Chips DOM: ${removedChips}`,
  ];
  if (respLista.length > 0) {
    partesAviso.unshift(`Resp: ${respLimpo ? 'limpo' : 'falhou'}`);
  }

  return {
    ok: true,
    usuarioFiltro,
    respLimpo,
    removedAtiv,
    removedComent,
    removedChips,
    aviso: partesAviso.join(' · '),
  };
}

export async function limparGigsVencidos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: { dataReferencia?: Date } = {},
): Promise<LimparGigsVencidosResultado> {
  const res = await client.request<unknown>(`/pje-gigs-api/api/atividade/processo/${idProcesso}`);
  const atvs = extrairLista<AtividadeGigsItem>(res.data);
  const hojeIso = (opcoes.dataReferencia ?? new Date()).toISOString().slice(0, 10);

  const vencidas = atvs.filter((a) => {
    if (!a || !a.id) return false;
    const st = normalizarCompacto(a.statusAtividade ?? '');
    const dp = String(a.dataPrazo ?? '').slice(0, 10);
    return st.includes('vencid') || (Boolean(dp) && dp <= hojeIso);
  });

  let removidas = 0;
  for (const a of vencidas) {
    try {
      await client.request(`/pje-gigs-api/api/atividade/${a.id}`, { method: 'DELETE' });
      removidas++;
    } catch {
      // Continua para as demais atividades
    }
  }

  return {
    ok: true,
    removidas,
    aviso: `${removidas} atividade(s) vencida(s) excluída(s)`,
  };
}

export async function fecharPrazosAbertos(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<FecharPrazosAbertosResultado> {
  const res = await client.request<unknown>(
    `/pje-comum-api/api/processos/id/${idProcesso}/expedientes`,
    { params: { pagina: 1, tamanhoPagina: 50, instancia: 1 } },
  );
  const lista = extrairLista<ExpedienteItem>(res.data);
  const abertos = lista.filter(
    (e) =>
      Boolean(e && e.id) &&
      !e.fechado &&
      !e.dataFechamento &&
      String(e.situacao ?? '').toUpperCase() !== 'FECHADO',
  );

  if (abertos.length === 0) {
    return {
      ok: true,
      fechados: 0,
      ids: [],
      aviso: 'Nenhum expediente em aberto.',
    };
  }

  const ids = abertos.map((e) => Number(e.id));
  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/expedientes/fechamentos`, {
    method: 'PATCH',
    body: ids,
  });

  return {
    ok: true,
    fechados: ids.length,
    ids,
    aviso: `${ids.length} expediente(s) fechado(s) via API`,
  };
}


export async function removerChipPorNome(
  idProcesso: number,
  nomesAlvo: string | string[],
  opcoes: { correspondencia?: 'exata' | 'contem' } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<RemoverChipPorNomeResultado> {
  const listaAlvos = (Array.isArray(nomesAlvo) ? nomesAlvo : [nomesAlvo])
    .map((n) => normalizarCompacto(n))
    .filter(Boolean);
  const modo = opcoes.correspondencia ?? 'exata';

  const res = await client.request<unknown>(
    `/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas`,
  );
  const lista = extrairLista<EtiquetaItem>(res.data);

  const removidas: string[] = [];
  const falhas: string[] = [];

  for (const e of lista) {
    const nm = nomeEtiquetaDe(e);
    const nmNorm = normalizarCompacto(nm);
    const idEt = idEtiquetaDe(e);
    if (!idEt || !nmNorm) continue;

    const corresponde =
      modo === 'contem'
        ? listaAlvos.some((a) => nmNorm.includes(a))
        : listaAlvos.includes(nmNorm);

    if (!corresponde) continue;

    try {
      await client.request(`/pje-etiquetas-api/api/processos/${idProcesso}/etiquetas/${idEt}`, {
        method: 'DELETE',
      });
      removidas.push(nm);
    } catch {
      falhas.push(nm);
    }
  }

  return {
    ok: true,
    removidas,
    falhas,
    total: lista.length,
    aviso:
      removidas.length > 0
        ? `${removidas.length} chip(s) removido(s): ${removidas.join(', ')}`
        : `Nenhum chip correspondente (${lista.length} etiqueta(s) no processo)`,
  };
}

