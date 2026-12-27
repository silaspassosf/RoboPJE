import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { normalizarCompacto } from '@/pje-api/processo';
import type {
  ComplementoDefinicaoApi,
  ComplementoMovimentoPayload,
  ComplementoOpcaoApi,
  DefinicaoMovimento,
  LancamentoMovimentoBody,
  LancarMovimentosMinutaInput,
  LancarMovimentosMinutaResultado,
  MovimentoLancamentoItem,
  MovimentoRespostaApi,
} from './tipos';

const MOVIMENTOS_TEXTO: Record<string, number> = {
  frustrada: 276,
  'execucao frustrada': 276,
  'sobrestamento frustrada': 276,
  bloqueio: 11382,
  'mero expediente': 11010,
};

/**
 * Regra pura de abertura de aba pós-salvo no despacho:
 * - Abre a aba de conferência por padrão (tanto ao minutar quanto ao enviar para assinatura),
 *   salvo quando `abrirConferencia` for explicitamente `'nao'` / `false`.
 */

function achatarDefinicoesMovimento(
  lista: unknown,
  out: DefinicaoMovimento[] = [],
): DefinicaoMovimento[] {
  if (!Array.isArray(lista)) return out;
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const def = item as DefinicaoMovimento;
    if (def.id && !def.agrupamento) {
      out.push(def);
    }
    if (Array.isArray(def.filhos) && def.filhos.length > 0) {
      achatarDefinicoesMovimento(def.filhos, out);
    }
    if (Array.isArray(def.movimentos) && def.movimentos.length > 0) {
      achatarDefinicoesMovimento(def.movimentos, out);
    }
  }
  return out;
}

function codigoDefinicaoMov(d: DefinicaoMovimento): string {
  const v = d.codigo ?? d.codEvento ?? d.codigoEvento;
  return v !== undefined && v !== null ? String(v).trim() : '';
}

function temComplementoObrigatorio(d: DefinicaoMovimento): boolean {
  if (d.possuiComplemento === true || d.temComplemento === true || d.exigeComplemento === true) {
    return true;
  }
  return Array.isArray(d.complementos) && d.complementos.length > 0;
}

export function ehErroQuantidadePericias(err: unknown): boolean {
  let texto = '';
  if (err instanceof Error) {
    texto = err.message;
  } else if (typeof err === 'string') {
    texto = err;
  } else if (err && typeof err === 'object') {
    try {
      texto = JSON.stringify(err);
    } catch {
      texto = String(err);
    }
  }
  const n = normalizarCompacto(texto);
  return n.includes('quantidade de pericia') || (n.includes('pericia') && n.includes('erro ao salvar'));
}

export function parsearEspecificacaoMovimentos(raw: string): string[][] {
  const s = String(raw ?? '').trim().replace(/\)\s*-\s*/g, '),');
  if (!s) return [];
  const gruposRaw: string[] = [];
  for (const blocoPv of s.split(';').map((x) => x.trim()).filter(Boolean)) {
    let buf = '';
    let nivelParen = 0;
    for (let i = 0; i < blocoPv.length; i++) {
      const ch = blocoPv[i]!;
      if (ch === '(') {
        nivelParen++;
        buf += ch;
        continue;
      }
      if (ch === ')') {
        nivelParen = Math.max(0, nivelParen - 1);
        buf += ch;
        continue;
      }
      if (ch === '-' && nivelParen === 0) {
        const depois = blocoPv.slice(i + 1);
        const ehCnj = /\d{7}$/.test(buf);
        const ehArtigoLetra = /^[A-Za-z]\b/.test(depois);
        const ehCodDesc = /^\s*\d+\s*$/.test(buf) && /^\s*[A-Za-zÀ-ÿ]/.test(depois);
        if (!ehCnj && !ehArtigoLetra && !ehCodDesc && buf.trim() && depois.trim()) {
          gruposRaw.push(buf.trim());
          buf = '';
          continue;
        }
      }
      buf += ch;
    }
    if (buf.trim()) gruposRaw.push(buf.trim());
  }

  return gruposRaw
    .map((g) => g.split(/[+,/]/).map((x) => x.trim()).filter(Boolean))
    .filter((arr) => arr.length > 0);
}

async function resolverComplementosMovimento(
  idProcesso: number,
  idMov: number,
  termos: string[],
  client: PjeApiClient,
): Promise<ComplementoMovimentoPayload[]> {
  if (termos.length === 0) return [];
  let defsComp: ComplementoDefinicaoApi[] = [];
  try {
    const rc = await client.request<ComplementoDefinicaoApi[]>(
      `/pje-comum-api/api/lancadormovimentos/${idProcesso}/${idMov}/complementos`,
      { params: { filtrarLancamentoManual: 'true' } },
    );
    if (Array.isArray(rc.data)) defsComp = rc.data;
  } catch {
    defsComp = [];
  }

  const out: ComplementoMovimentoPayload[] = [];
  const usados = new Set<number>();
  const excluidos = new Set<string>();

  for (const termo of termos) {
    const limpo = termo.replace(/[()]+/g, '').trim();
    if (!limpo) continue;
    const tNorm = normalizarCompacto(limpo);
    const mCodPuro = limpo.match(/^(\d+)$/);
    const mCodPref = limpo.match(/^(\d+)\s*[-–:]\s*(.+)$/);
    const tCod = mCodPuro ? mCodPuro[1]! : mCodPref ? mCodPref[1]! : '';
    const tTxtNorm = mCodPref ? normalizarCompacto(mCodPref[2]!) : tNorm;
    const palavrasT = tTxtNorm.split(' ').filter(Boolean);

    const buscarMatch = (
      modo: 'exato' | 'substr' | 'palavras',
    ): { cdef: ComplementoDefinicaoApi; op: ComplementoOpcaoApi } | null => {
      for (const cdef of defsComp) {
        if (!cdef || typeof cdef.id !== 'number' || usados.has(cdef.id)) continue;
        const cdesc = normalizarCompacto(cdef.descricao ?? cdef.nomeParametrizado ?? '');
        if (cdesc && excluidos.has(cdesc)) continue;
        for (const op of cdef.opcoes ?? []) {
          if (!op) continue;
          const opCod = String(op.codigo ?? '').trim();
          const opId = String(op.id ?? '').trim();
          const opValRaw = String(op.valor ?? '');
          const opVal = normalizarCompacto(opValRaw);
          const opValSp = normalizarCompacto(opValRaw.replace(/[()]+/g, ' '));
          if (modo === 'exato') {
            if (tCod && (opCod === tCod || opId === tCod)) {
              return { cdef, op };
            }
            if (tTxtNorm && (opVal === tTxtNorm || opValSp === tTxtNorm)) {
              return { cdef, op };
            }
          } else if (modo === 'substr') {
            if (tTxtNorm && (opVal.includes(tTxtNorm) || opValSp.includes(tTxtNorm))) {
              return { cdef, op };
            }
          } else if (palavrasT.length > 1 && palavrasT.every((w) => opValSp.includes(w))) {
            return { cdef, op };
          }
        }
      }
      return null;
    };

    const match = buscarMatch('exato') ?? buscarMatch('substr') ?? buscarMatch('palavras');
    if (match && typeof match.cdef.id === 'number') {
      usados.add(match.cdef.id);
      const pe = normalizarCompacto(match.cdef.parExcludente ?? '');
      if (pe) excluidos.add(pe);
      const compItem: ComplementoMovimentoPayload = {
        id: match.cdef.id,
        idOpcao: match.op.id,
        tipoComplemento: match.cdef.tipoComplemento,
      };
      // Obrigatório pelo PJe para complementos DINAMICO (sem ele ocorre HTTP 500 PJE-115)
      if (match.cdef.tipoComplementoDinamico) {
        compItem.tipoComplementoDinamico = match.cdef.tipoComplementoDinamico;
      }
      out.push(compItem);
    } else {
      const livre = defsComp.find((c) => {
        if (typeof c.id !== 'number' || usados.has(c.id)) return false;
        const cdesc = normalizarCompacto(c.descricao ?? c.nomeParametrizado ?? '');
        if (cdesc && excluidos.has(cdesc)) return false;
        return String(c.tipoComplemento ?? '').toUpperCase() === 'LIVRE';
      });
      if (livre && typeof livre.id === 'number') {
        usados.add(livre.id);
        const peL = normalizarCompacto(livre.parExcludente ?? '');
        if (peL) excluidos.add(peL);
        out.push({
          id: livre.id,
          valor: limpo,
          tipoComplemento: livre.tipoComplemento,
        });
      }
    }
  }

  return out;
}

export async function lancarMovimentosMinuta(
  input: LancarMovimentosMinutaInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<LancarMovimentosMinutaResultado> {
  const { idProcesso, idDoc, querAssinar } = input;
  const rawMov = String(input.movimentoRaw ?? '').trim();
  const temMovExplicito = Boolean(rawMov) && normalizarCompacto(rawMov) !== 'nenhum';
  if (!temMovExplicito && !querAssinar) {
    return { movsLancados: [], movBodyEnviado: null };
  }

  let defsPossiveisCache: DefinicaoMovimento[] | null = null;
  const carregarDefsPossiveis = async (): Promise<DefinicaoMovimento[]> => {
    if (defsPossiveisCache !== null) return defsPossiveisCache;
    const rawPoss = Array.isArray(input.movimentosPossiveis) ? input.movimentosPossiveis : [];
    if (rawPoss.length === 0) {
      defsPossiveisCache = [];
      return defsPossiveisCache;
    }
    try {
      const rPoss = await client.request<DefinicaoMovimento[]>(
        '/pje-comum-api/api/definicaomovimentos',
        {
          method: 'POST',
          params: { agrupamento: 'true' },
          body: rawPoss,
        },
      );
      const dados = Array.isArray(rPoss.data) ? rPoss.data : [];
      const achatados = achatarDefinicoesMovimento(dados, []);
      defsPossiveisCache =
        achatados.length > 0 ? achatados : dados.filter((d) => Boolean(d && Number(d.id)));
    } catch {
      defsPossiveisCache = [];
    }
    return defsPossiveisCache;
  };

  const resolverIdPorCodigo = async (codMov: number): Promise<number | null> => {
    if (!codMov) return null;
    try {
      const rDef = await client.request<DefinicaoMovimento[]>(
        '/pje-comum-api/api/definicaomovimentos',
        {
          method: 'POST',
          params: { agrupamento: 'false' },
          body: [codMov],
        },
      );
      const defs = Array.isArray(rDef.data) ? rDef.data : [];
      if (defs.length > 0) {
        const exact =
          defs.find((d) => codigoDefinicaoMov(d) === String(codMov) || Number(d.id) === codMov) ??
          defs[0];
        if (exact && Number(exact.id)) return Number(exact.id);
      }
    } catch {
      // Tenta fallback nos movimentos possíveis da minuta
    }
    const poss = await carregarDefsPossiveis();
    const foundPoss = poss.find(
      (d) => codigoDefinicaoMov(d) === String(codMov) || Number(d.id) === codMov,
    );
    return foundPoss && Number(foundPoss.id) ? Number(foundPoss.id) : null;
  };

  const normMovTexto = (t: string): string =>
    normalizarCompacto(String(t ?? '').replace(/\(s\)/gi, '').replace(/[()]+/g, ' '));
  const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const resolverIdPorTexto = async (texto: string): Promise<number | null> => {
    const movNorm = normMovTexto(texto);
    if (!movNorm) return null;
    const poss = await carregarDefsPossiveis();
    if (poss.length > 0) {
      const palavrasAlvo = movNorm.split(' ').filter(Boolean);
      const reFrase = new RegExp(`\\b${escRe(movNorm)}\\b`);
      const rePalavras = palavrasAlvo.map((w) => new RegExp(`\\b${escRe(w)}`));
      let melhor: DefinicaoMovimento | null = null;
      let melhorPrio = 99;
      let melhorLen = Number.POSITIVE_INFINITY;
      for (const item of poss) {
        if (!Number(item.id)) continue;
        const descRaw = item.descricao ?? item.nome ?? item.textoFinal ?? '';
        const descNorm = normMovTexto(descRaw);
        if (!descNorm) continue;
        let prio = 99;
        if (descNorm === movNorm) prio = 1;
        else if (reFrase.test(descNorm)) prio = 2;
        else if (rePalavras.length > 0 && rePalavras.every((rx) => rx.test(descNorm))) prio = 3;
        else if (descNorm.includes(movNorm)) prio = 4;
        else if (palavrasAlvo.length > 0 && palavrasAlvo.every((w) => descNorm.includes(w))) {
          prio = 5;
        }
        if (prio < melhorPrio || (prio === melhorPrio && prio < 99 && descNorm.length < melhorLen)) {
          melhorPrio = prio;
          melhorLen = descNorm.length;
          melhor = item;
          if (prio === 1) break;
        }
      }
      if (melhor?.id) return Number(melhor.id);
    }
    for (const [kTxt, vCod] of Object.entries(MOVIMENTOS_TEXTO)) {
      if (movNorm.includes(kTxt)) {
        return resolverIdPorCodigo(vCod);
      }
    }
    const mFallback = texto.match(/\b(\d+)\b/);
    if (mFallback?.[1]) {
      return resolverIdPorCodigo(Number(mFallback[1]));
    }
    return null;
  };

  const resolverIdMovimento = async (tok: string): Promise<number | null> => {
    const limpo = tok.trim();
    if (!limpo) return null;
    const mPuro = limpo.match(/^(\d+)$/);
    const mPref = limpo.match(/^(\d+)\s*[-–:]\s+/);
    if (mPuro?.[1] || mPref?.[1]) {
      return resolverIdPorCodigo(Number(mPuro?.[1] ?? mPref?.[1]));
    }
    return resolverIdPorTexto(limpo);
  };

  const movs: MovimentoLancamentoItem[] = [];
  if (temMovExplicito) {
    const grupos = parsearEspecificacaoMovimentos(rawMov);
    for (const partesMov of grupos) {
      const primeiroTok = partesMov[0] ?? '';
      const termosComp = partesMov.slice(1);
      const idMov = await resolverIdMovimento(primeiroTok);
      if (idMov) {
        const comps =
          termosComp.length > 0
            ? await resolverComplementosMovimento(idProcesso, idMov, termosComp, client)
            : [];
        const itemMov: MovimentoLancamentoItem = { id: idMov };
        if (comps.length > 0) itemMov.complementos = comps;
        movs.push(itemMov);
      }
    }
  }

  if (movs.length === 0 && querAssinar) {
    try {
      const rTemp = await client.request<MovimentoRespostaApi[]>(
        `/pje-comum-api/api/processos/id/${idProcesso}/movimentos/temporario/documento/${idDoc}`,
      );
      if (Array.isArray(rTemp.data) && rTemp.data.length > 0) {
        const existentes = rTemp.data
          .map((m) => m.codEvento ?? m.codigo ?? m.idEvento ?? m.id)
          .filter((v): v is number | string => v !== undefined && v !== null);
        return { movsLancados: existentes, movBodyEnviado: null };
      }
    } catch {
      // Sem movimentos temporários existentes
    }

    const poss = await carregarDefsPossiveis();
    const ehDespacho =
      Number(input.tipoDocumento?.id) === 63 ||
      Number(input.tarefa?.idTarefa) === 503 ||
      normalizarCompacto(
        input.tipoConfig ?? input.tipoDocumento?.nomeTipoProcessoDocumento ?? '',
      ).includes('despach');

    let idPadrao: number | null = null;
    if (ehDespacho) {
      const m11010 = poss.find(
        (d) =>
          codigoDefinicaoMov(d) === '11010' ||
          Number(d.id) === 11010 ||
          normalizarCompacto(d.descricao ?? d.nome ?? '').includes('mero expediente'),
      );
      idPadrao = (m11010?.id ? Number(m11010.id) : null) ?? (await resolverIdPorCodigo(11010));
    }
    if (!idPadrao && poss.length > 0) {
      const semComp = poss.find((d) => Number(d.id) && !temComplementoObrigatorio(d));
      const primeiroValido = semComp ?? poss.find((d) => Number(d.id));
      if (primeiroValido?.id) idPadrao = Number(primeiroValido.id);
    }
    if (idPadrao) {
      movs.push({ id: idPadrao });
    }
  }

  if (movs.length === 0) {
    return { movsLancados: [], movBodyEnviado: null };
  }

  const movBodyEnviado: LancamentoMovimentoBody = {
    idProcessoDocumento: Number(idDoc),
    assinar: true,
    movimentos: movs,
  };

  let rMovData: MovimentoRespostaApi[] | undefined;
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const rMov = await client.request<MovimentoRespostaApi[]>(
        `/pje-comum-api/api/lancadormovimentos/${idProcesso}`,
        {
          method: 'POST',
          body: movBodyEnviado,
        },
      );
      rMovData = rMov.data;
      break;
    } catch (err) {
      if (tentativa === 1 && ehErroQuantidadePericias(err)) {
        try {
          await client.request(
            `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
          );
        } catch {
          // Segue para nova tentativa do POST
        }
        continue;
      }
      throw err;
    }
  }

  const movsLancados: Array<number | string> = Array.isArray(rMovData)
    ? rMovData
        .map((m) => m.codEvento ?? m.codigo ?? m.id)
        .filter((v): v is number | string => v !== undefined && v !== null)
    : movs.map((m) => m.id);

  return { movsLancados, movBodyEnviado };
}

