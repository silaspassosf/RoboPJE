import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  buscarModeloPorNome,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  type TopicoMinuta,
} from '@/pje-api/processo';
import { aplicarSigiloLote, atribuirVisibilidadePolo } from '@/pje-api/variados';

export interface EstruturaDocumentoMinuta {
  id?: number;
  padraoFuncionalidade?: boolean;
  [chave: string]: unknown;
}

export interface TipoDocumentoMinuta {
  id: number;
  nomeTipoProcessoDocumento: string;
  codigoDocumento?: string;
  [chave: string]: unknown;
}

export interface TipoDocumentoRecurso {
  tipo?: TipoDocumentoMinuta;
  documentoPrincipalPdf?: boolean;
  [chave: string]: unknown;
}

export interface ParametrosMinutaA {
  estruturasDocumento?: EstruturaDocumentoMinuta[];
  tiposDocumentoProcessoRecurso?: TipoDocumentoRecurso[];
  [chave: string]: unknown;
}

export interface MetadadosMinutaResposta {
  id: number;
  version?: number;
  idBin?: number;
  md5?: string;
  idProcesso?: number;
  tipoArquivo?: string;
  estruturaDocumento?: EstruturaDocumentoMinuta;
  [chave: string]: unknown;
}

export interface AnexarHtmlInput {
  idProcesso: number;
  tipo?: string;
  modelo?: string;
  htmlConteudo?: string;
  descricao?: string;
  sigilo?: string | boolean;
  assinar?: string | boolean;
  abrirAba?: boolean;
  origin?: string;
}

export interface AnexarPdfInput {
  idProcesso: number;
  conteudoBase64: string;
  nomeArquivo?: string;
  tamanho?: number;
  tipo?: string;
  descricao?: string;
  sigilo?: string | boolean;
  assinar?: string | boolean;
  abrirAba?: boolean;
  origin?: string;
}

export interface AnexarResultado {
  ok: true;
  idDoc: number;
  tipoArquivo: 'HTML' | 'PDF';
  titulo: string;
  modelo?: string;
  nomeArquivo?: string;
  sigiloso: boolean;
  assinarPendente: boolean;
  urlConferencia: string | null;
}

async function carregarContextoMinutaA(
  idProcesso: number,
  tipoDesejado: string | undefined,
  ehPdf: boolean,
  client: PjeApiClient,
): Promise<{
  estrutura: EstruturaDocumentoMinuta | undefined;
  tipoObj: TipoDocumentoMinuta;
  existing: MetadadosMinutaResposta | null;
}> {
  const paramsRes = await client.request<ParametrosMinutaA>(
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/A/parametros`,
  );
  const params = paramsRes.data ?? {};
  const estruturas = params.estruturasDocumento ?? [];
  const estrutura = estruturas.find((e) => e.padraoFuncionalidade) ?? estruturas[0];
  const tiposRec = params.tiposDocumentoProcessoRecurso ?? [];
  const tiposCompativeis = ehPdf
    ? tiposRec.filter((x) => x && x.documentoPrincipalPdf !== false)
    : tiposRec;
  const poolTipos = tiposCompativeis.length > 0 ? tiposCompativeis : tiposRec;
  const tipoAlvo = normalizarCompacto(tipoDesejado || 'Certidão');
  const tipoEntry =
    poolTipos.find((x) => normalizarCompacto(x.tipo?.nomeTipoProcessoDocumento) === tipoAlvo) ??
    poolTipos.find((x) => normalizarCompacto(x.tipo?.nomeTipoProcessoDocumento).includes(tipoAlvo)) ??
    poolTipos[0];

  const tipoObj = tipoEntry?.tipo;
  if (!tipoObj || !tipoObj.id) {
    throw new Error(`Tipo de documento "${tipoDesejado || 'Certidão'}" indisponível nos parâmetros da minuta A`);
  }

  let existing: MetadadosMinutaResposta | null = null;
  try {
    const rEx = await client.request<MetadadosMinutaResposta>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/A/metadados`,
    );
    if (rEx.data && rEx.data.id) {
      existing = rEx.data;
    }
  } catch {
    // Sem minuta A pré-existente
  }

  return { estrutura, tipoObj, existing };
}

async function aplicarSigiloEVisibilidadeSeNecessario(
  idProcesso: number,
  idDoc: number,
  sigiloRaw: string | boolean | undefined,
  client: PjeApiClient,
): Promise<void> {
  if (!interpretarSim(sigiloRaw)) return;
  const sigNorm = normalizarCompacto(sigiloRaw);
  if (sigNorm.includes('polo ativo')) {
    await aplicarSigiloLote(idProcesso, [idDoc], undefined, client);
    await atribuirVisibilidadePolo(idProcesso, [idDoc], 'ATIVO', client);
  } else if (sigNorm.includes('polo passivo')) {
    await aplicarSigiloLote(idProcesso, [idDoc], undefined, client);
    await atribuirVisibilidadePolo(idProcesso, [idDoc], 'PASSIVO', client);
  }
}

export async function executarAnexarHtml(
  input: AnexarHtmlInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<AnexarResultado> {
  const { idProcesso } = input;
  const { estrutura, tipoObj, existing } = await carregarContextoMinutaA(
    idProcesso,
    input.tipo,
    false,
    client,
  );

  let html = '';
  let modeloTitulo = '';
  const htmlExtra = typeof input.htmlConteudo === 'string' ? input.htmlConteudo.trim() : '';

  if (input.modelo && input.modelo.trim()) {
    const modelo = await buscarModeloPorNome(input.modelo, client);
    if (!modelo) {
      throw new Error(`Modelo "${input.modelo}" não encontrado`);
    }
    modeloTitulo = modelo.titulo || input.modelo;
    const htmlModelo = await obterCorpoModelo(modelo.id, idProcesso, client);
    if (htmlExtra) {
      const reMarcadorP = /<p\b[^>]*>(?:\s|&nbsp;|<[^>]+>)*--(?:\s|&nbsp;|<[^>]+>)*<\/p>/i;
      if (reMarcadorP.test(htmlModelo)) {
        html = htmlModelo.replace(reMarcadorP, htmlExtra);
      } else if (htmlModelo.includes('--')) {
        html = htmlModelo.replace('--', htmlExtra);
      } else {
        html = `${htmlModelo}${htmlExtra}`;
      }
    } else {
      html = htmlModelo;
    }
  } else if (htmlExtra) {
    html = htmlExtra;
    modeloTitulo = (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Certidão').trim();
  } else {
    throw new Error('Modelo ou conteúdo HTML não informado para anexar');
  }

  const sigiloOn = interpretarSim(input.sigilo);
  const tituloFinal = (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Certidão').trim();
  const metaPayload: Record<string, unknown> = {
    responder: true,
    estruturaDocumento: estrutura,
    numComentariosNaoLidos: 0,
    tipoArquivo: 'HTML',
    tipo: tipoObj.nomeTipoProcessoDocumento,
    anexos: [],
    titulo: tituloFinal,
    idTipo: Number(tipoObj.id),
    sigiloso: sigiloOn,
  };

  if (existing) {
    for (const chave of ['id', 'version', 'idBin', 'md5', 'idProcesso'] as const) {
      const val = existing[chave];
      if (val !== undefined && val !== null) {
        metaPayload[chave] = val;
      }
    }
  }

  const metaRes = (
    await client.request<MetadadosMinutaResposta>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/A/metadados`,
      {
        method: 'POST',
        body: metaPayload,
      },
    )
  ).data;

  const idEstruturaEfetiva = metaRes.estruturaDocumento?.id ?? estrutura?.id;
  const tmpl = await obterTemplateMinuta(idProcesso, 'A', idEstruturaEfetiva, metaRes.id, client);

  const topicos: TopicoMinuta[] = tmpl.topicos.map((t) => {
    const copia: TopicoMinuta = { ...t };
    if (!copia.somenteLeitura && copia.conteudo === undefined) {
      copia.conteudo = '';
    }
    return copia;
  });

  if (topicos.length === 0) {
    topicos.push({
      tipo: 'TEXTO',
      titulo: 'Conteúdo principal',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  const alvoTopico = topicos.find((t) => !t.somenteLeitura) ?? topicos[0]!;
  alvoTopico.conteudo = html || '<p></p>';

  const putBody: Record<string, unknown> = { topicos };
  const ver = tmpl.version !== undefined ? tmpl.version : metaRes.version;
  const md5 = tmpl.md5 || metaRes.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${metaRes.id}`, {
    method: 'PUT',
    body: putBody,
  });

  await aplicarSigiloEVisibilidadeSeNecessario(idProcesso, metaRes.id, input.sigilo, client);

  return {
    ok: true,
    idDoc: metaRes.id,
    tipoArquivo: 'HTML',
    titulo: tituloFinal,
    modelo: modeloTitulo,
    sigiloso: sigiloOn,
    assinarPendente: interpretarSim(input.assinar),
    urlConferencia:
      input.abrirAba === false
        ? null
        : montarUrlConferencia(`/pjekz/processo/${idProcesso}/documento/anexar`, input.origin),
  };
}

export async function executarAnexarPdf(
  input: AnexarPdfInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<AnexarResultado> {
  const { idProcesso } = input;
  let conteudoBase64 = String(input.conteudoBase64 ?? '').trim();
  if (!conteudoBase64) {
    throw new Error('Conteúdo Base64 do PDF não informado para anexar');
  }
  if (conteudoBase64.startsWith('data:')) {
    const idxComma = conteudoBase64.indexOf(',');
    if (idxComma >= 0) {
      conteudoBase64 = conteudoBase64.slice(idxComma + 1);
    }
  }

  const { estrutura, tipoObj, existing } = await carregarContextoMinutaA(
    idProcesso,
    input.tipo,
    true,
    client,
  );

  const nomeArquivo = (input.nomeArquivo || 'documento.pdf').trim() || 'documento.pdf';
  const tamanho =
    input.tamanho && input.tamanho > 0
      ? Number(input.tamanho)
      : Math.floor((conteudoBase64.length * 3) / 4);

  const descricaoEfetiva = (input.descricao ?? '').trim();
  const tituloPadrao =
    nomeArquivo.replace(/\.pdf$/i, '').trim() || tipoObj.nomeTipoProcessoDocumento || 'Certidão';
  const tituloFinal = !descricaoEfetiva || descricaoEfetiva === '-' ? tituloPadrao : descricaoEfetiva;
  const sigiloOn = interpretarSim(input.sigilo);

  const metaPayload: Record<string, unknown> = {
    responder: true,
    estruturaDocumento: estrutura,
    numComentariosNaoLidos: 0,
    tipoArquivo: 'PDF',
    tipo: tipoObj.nomeTipoProcessoDocumento,
    anexos: [],
    titulo: tituloFinal,
    sigiloso: sigiloOn,
    conteudoBase64,
    nomeArquivo,
    persistirPDF: true,
    idTipo: Number(tipoObj.id),
    tamanho: Number(tamanho),
    mimeType: 'application/pdf',
  };

  if (existing && normalizarCompacto(existing.tipoArquivo) === 'pdf') {
    for (const chave of ['id', 'version', 'idProcesso'] as const) {
      const val = existing[chave];
      if (val !== undefined && val !== null) {
        metaPayload[chave] = val;
      }
    }
  }

  const metaRes = (
    await client.request<MetadadosMinutaResposta>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/A/metadados`,
      {
        method: 'POST',
        body: metaPayload,
      },
    )
  ).data;

  await aplicarSigiloEVisibilidadeSeNecessario(idProcesso, metaRes.id, input.sigilo, client);

  return {
    ok: true,
    idDoc: metaRes.id,
    tipoArquivo: 'PDF',
    nomeArquivo,
    titulo: tituloFinal,
    sigiloso: sigiloOn,
    assinarPendente: interpretarSim(input.assinar),
    urlConferencia:
      input.abrirAba === false
        ? null
        : montarUrlConferencia(`/pjekz/processo/${idProcesso}/documento/anexar`, input.origin),
  };
}
