import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { normalizarCompacto, obterTimeline, type TimelineItem } from '@/pje-api/processo';
import type { DestinatarioPec, EnderecoDestinatarioPec, PoloPecCodigo } from './tipos';

const STOPWORDS_NOME = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'e',
  'ou',
  'em',
  'para',
  'com',
  'sem',
  'ltda',
  'me',
  'epp',
  'sa',
  's/a',
  'eireli',
  'cia',
  'advogado',
  'advogados',
  'suscitado',
  'suscitada',
  'suscitados',
  'suscitadas',
]);

export const MAPA_CHAVE_POLO: Record<PoloPecCodigo, 'ATIVO' | 'PASSIVO' | 'TERCEIROS'> = {
  A: 'ATIVO',
  P: 'PASSIVO',
  T: 'TERCEIROS',
};

function decodificarBase64Utf8(b64: string): string {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    try {
      return atob(b64);
    } catch {
      return '';
    }
  }
}

/**
 * Decodifica conteúdo de documento da API do PJe (string HTML ou objeto `{ conteudoBase64 | conteudo }`)
 * em texto plano sem depender de `DOMParser`.
 */
export function decodificarConteudoDocumento(data: unknown): string {
  if (!data) return '';
  let bruto = '';
  if (typeof data === 'string') {
    bruto = data;
  } else if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.conteudoBase64 === 'string' && obj.conteudoBase64) {
      bruto = decodificarBase64Utf8(obj.conteudoBase64);
    } else if (typeof obj.conteudo === 'string' && obj.conteudo) {
      bruto = obj.conteudo;
    }
  }
  if (!bruto || bruto.startsWith('%PDF-')) return '';
  return bruto
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function casarNomeDestinatario(nomeAlvo: string, textoNorm: string): boolean {
  const tokens = normalizarCompacto(nomeAlvo)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS_NOME.has(t));
  if (tokens.length < 2) return false;
  const primeiro = tokens[0]!;
  const ultimo = tokens[tokens.length - 1]!;
  const re = new RegExp(`\\b${primeiro}\\b[\\s\\S]{0,60}\\b${ultimo}\\b`, 'i');
  return re.test(textoNorm);
}

export function extrairReusMencionadosNoTexto(
  texto: string,
  destLista: DestinatarioPec[],
  padraoProximidade?: string | null,
): DestinatarioPec[] {
  if (!texto || !Array.isArray(destLista) || destLista.length === 0) return [];

  let textoAlvo = texto;
  if (padraoProximidade) {
    const reProx = new RegExp(padraoProximidade, 'gi');
    const trechos: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = reProx.exec(texto)) !== null) {
      const inicio = m.index + m[0].length;
      let janela = texto.slice(inicio, inicio + 600);
      const mFim = janela.match(/(\n\s*\n|\.\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/);
      if (mFim && typeof mFim.index === 'number') {
        janela = janela.slice(0, mFim.index + 1);
      }
      trechos.push(janela);
      if (m[0].length === 0) reProx.lastIndex++;
    }
    if (trechos.length === 0) return [];
    textoAlvo = trechos.join(' ... ');
  }

  const textoDigitos = textoAlvo.replace(/\D/g, '');
  const matchCpf: DestinatarioPec[] = [];
  const matchCnpj: DestinatarioPec[] = [];
  const vistosDoc = new Set<string>();

  for (const d of destLista) {
    const docRaw = String(d.documento ?? d.cpf ?? d.cnpj ?? '').trim();
    const dig = docRaw.replace(/\D/g, '');
    if (dig.length !== 11 && dig.length !== 14) continue;
    if ((docRaw && textoAlvo.includes(docRaw)) || textoDigitos.includes(dig)) {
      const k = `${d.idPessoa ?? d.id ?? d.nome ?? ''}:${dig}`;
      if (vistosDoc.has(k)) continue;
      vistosDoc.add(k);
      if (dig.length === 11) matchCpf.push(d);
      else matchCnpj.push(d);
    }
  }
  if (matchCpf.length > 0) return matchCpf;
  if (matchCnpj.length > 0) return matchCnpj;

  const textoNorm = normalizarCompacto(textoAlvo)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
  const matched: DestinatarioPec[] = [];
  const vistosNome = new Set<string>();

  for (const d of destLista) {
    const nome = String(d.nome ?? d.nomeParte ?? '').trim();
    if (!nome) continue;
    const nomeNorm = normalizarCompacto(nome)
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!nomeNorm || vistosNome.has(nomeNorm)) continue;

    if (
      (nomeNorm.length >= 5 && textoNorm.includes(nomeNorm)) ||
      casarNomeDestinatario(nome, textoNorm)
    ) {
      vistosNome.add(nomeNorm);
      matched.push(d);
    }
  }

  return matched;
}

export async function resolverDestinatariosPorDocumento(
  idProcesso: number,
  tipoDocAlvo: string,
  destLista: DestinatarioPec[],
  padraoProximidade?: string | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: boolean; destinatarios: DestinatarioPec[]; idDoc?: number; tipoDoc?: string }> {
  const mapaTipos: Record<string, string[]> = {
    despacho: ['despacho'],
    decisao: ['decisao', 'decisão'],
    sentenca: ['sentenca', 'sentença'],
  };
  const tipoNorm = normalizarCompacto(tipoDocAlvo);
  const tiposBusca = mapaTipos[tipoNorm] ?? [tipoNorm];

  const tl = await obterTimeline(
    idProcesso,
    { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false },
    client,
  );

  const docsFlat: TimelineItem[] = [];
  for (const it of tl) {
    docsFlat.push(it);
    for (const ax of it.anexos ?? []) {
      docsFlat.push(ax);
    }
  }

  const candidatosDoc = docsFlat
    .filter((d) => {
      const tp = normalizarCompacto(d.tipo);
      return Boolean(tp) && tiposBusca.some((t) => tp.includes(normalizarCompacto(t))) && Boolean(d.id || d.idDocumento);
    })
    .slice(0, 2);

  for (const docInfo of candidatosDoc) {
    const idDoc = docInfo.id ?? docInfo.idDocumento;
    if (!idDoc) continue;
    try {
      const rCont = await client.request<unknown>(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDoc}/conteudo`,
        { params: { incluirAssinatura: 'false', grau: 1 } },
      );
      const texto = decodificarConteudoDocumento(rCont.data);
      if (!texto) continue;
      const matched = extrairReusMencionadosNoTexto(texto, destLista, padraoProximidade);
      if (matched.length > 0) {
        return { ok: true, destinatarios: matched, idDoc: Number(idDoc), tipoDoc: docInfo.tipo };
      }
    } catch {
      // Tenta o próximo documento candidato
    }
  }

  return { ok: false, destinatarios: [] };
}

export async function resolverEnderecoTrt(
  idPessoa: number,
  cepTrt = '01302906',
  client: PjeApiClient = pjeClientPadrao,
): Promise<EnderecoDestinatarioPec> {
  const cepAlvo = String(cepTrt || '01302906').replace(/\D/g, '');
  if (idPessoa) {
    try {
      const rEnds = await client.request<EnderecoDestinatarioPec[]>(
        `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
      );
      const lista = Array.isArray(rEnds.data) ? rEnds.data : [];
      const hit = lista.find((e) => {
        const c = String(e.nroCep ?? '').replace(/\D/g, '');
        return (Boolean(cepAlvo) && c === cepAlvo) || normalizarCompacto(e.logradouro).includes('tribunal');
      });
      if (hit) return hit;
    } catch {
      // Segue para criação/consulta via CEP
    }
  }

  let cepData: Record<string, unknown> = {};
  try {
    const rCep = await client.request<Record<string, unknown>>(`/pje-comum-api/api/cep/${cepAlvo}`);
    if (rCep.data && typeof rCep.data === 'object') cepData = rCep.data;
  } catch {
    // Usa fallback padrão
  }

  const nroCep =
    (typeof cepData.numero === 'string' && cepData.numero) ||
    `${cepAlvo.slice(0, 5)}-${cepAlvo.slice(5)}`;
  const novoEnd: EnderecoDestinatarioPec = {
    logradouro: String(cepData.nomeLogradouro ?? 'TRIBUNAL REGIONAL DO TRABALHO'),
    numero: '',
    complemento: '',
    bairro: String(cepData.nomeBairro ?? 'CONSOLACAO'),
    idMunicipio: Number(cepData.idMunicipio ?? 4689),
    municipio: String(cepData.nomeMunicipio ?? 'SAO PAULO'),
    estado: {
      id: Number(cepData.idEstado ?? 26),
      sigla: String(cepData.siglaUf ?? 'SP'),
      descricao: String(cepData.nomeEstado ?? 'SÃO PAULO'),
    },
    pais: { id: 271, codigo: '076', descricao: 'Brasil' },
    nroCep,
    correspondencia: false,
    situacao: 'P',
  };

  if (idPessoa) {
    novoEnd.idPessoa = Number(idPessoa);
    for (const ep of [
      `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
      '/pje-comum-api/api/enderecos',
    ]) {
      try {
        const rAdd = await client.request<EnderecoDestinatarioPec>(ep, {
          method: 'POST',
          body: novoEnd,
        });
        if (rAdd.data && rAdd.data.id) return rAdd.data;
      } catch {
        // Tenta próximo endpoint
      }
    }
  }

  return novoEnd;
}

export async function listarDestinatariosProcesso(
  idProcesso: number,
  polos: PoloPecCodigo[] = ['A', 'P', 'T'],
  client: PjeApiClient = pjeClientPadrao,
): Promise<DestinatarioPec[]> {
  const resPolos = await Promise.all(
    polos.map((polo) =>
      client
        .request<Record<string, { resultado?: DestinatarioPec[] }>>(
          `/pje-comum-api/api/comunicacoesprocessuais/${idProcesso}/destinatarios`,
          { params: { pagina: 1, tamanhoPagina: 50, polos: polo } },
        )
        .then((r) => ({ polo, data: r.data ?? {} }))
        .catch(() => ({ polo, data: {} as Record<string, { resultado?: DestinatarioPec[] }> })),
    ),
  );

  const destLista: DestinatarioPec[] = [];
  const vistos = new Set<string>();
  for (const itemRes of resPolos) {
    const chaveP = MAPA_CHAVE_POLO[itemRes.polo];
    const listaP = itemRes.data[chaveP]?.resultado ?? [];
    for (const d of listaP) {
      const k = `${itemRes.polo}:${d.idPessoa ?? d.id ?? d.nome ?? ''}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      destLista.push({ ...d, _poloOrigem: itemRes.polo });
    }
  }
  return destLista;
}
