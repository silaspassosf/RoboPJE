import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { decodificarEntidadesHtml, escapeHtml, formatarMoedaBr } from '@/core/utils/formatacao';
import { listarAudienciasProcesso, type AudienciaProcesso } from '@/pje-api/audiencias';
import { listarPericiasProcesso, type PericiaProcesso } from '@/pje-api/pericias';
import {
  extrairLista,
  normalizarCompacto,
  obterDadosProcesso,
  obterPartesPorPolo,
  obterPeritosProcesso,
  obterTimelineCacheada,
  obterValorExecucaoProcesso,
  type DadosProcesso,
  type ParteProcesso,
  type PartesPorPolo,
  type PeritoProcessoApi,
  type TimelineItem,
} from '@/pje-api/processo';

export interface VariavelModeloItem {
  valor: string;
  label: string;
  grupo: 'Partes' | 'Execução / Processo' | 'Audiência' | 'Documentos (ID / Chave)' | 'Interativo';
}

export const VARIAVEIS_MODELO_MAISPJE: readonly VariavelModeloItem[] = [
  { valor: '[maisPje:exequente]', label: '[maisPje:exequente]', grupo: 'Partes' },
  { valor: '[maisPje:executado]', label: '[maisPje:executado]', grupo: 'Partes' },
  { valor: '[maisPje:valorDivida]', label: '[maisPje:valorDivida]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:dataDaDivida]', label: '[maisPje:dataDaDivida]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:justiçagratuita]', label: '[maisPje:justiçagratuita]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:justiçagratuitaData]', label: '[maisPje:justiçagratuitaData]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:transitoJulgado]', label: '[maisPje:transitoJulgado]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:custasArbitradas]', label: '[maisPje:custasArbitradas]', grupo: 'Execução / Processo' },
  { valor: '[maisPje:audiencia:data]', label: '[maisPje:audiencia:data]', grupo: 'Audiência' },
  { valor: '[maisPje:audiencia:hora]', label: '[maisPje:audiencia:hora]', grupo: 'Audiência' },
  { valor: '[maisPje:chaveDeAcesso:id]', label: '[maisPje:chaveDeAcesso:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:chaveDeAcesso:chave]', label: '[maisPje:chaveDeAcesso:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:petiçãoInicial:id]', label: '[maisPje:petiçãoInicial:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:petiçãoInicial:chave]', label: '[maisPje:petiçãoInicial:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaContestação:id]', label: '[maisPje:últimaContestação:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaContestação:chave]', label: '[maisPje:últimaContestação:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaManifestação:id]', label: '[maisPje:últimaManifestação:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaManifestação:chave]', label: '[maisPje:últimaManifestação:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaSentença:id]', label: '[maisPje:últimaSentença:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaSentença:chave]', label: '[maisPje:últimaSentença:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoAcórdão:id]', label: '[maisPje:últimoAcórdão:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoAcórdão:chave]', label: '[maisPje:últimoAcórdão:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoDespacho:id]', label: '[maisPje:últimoDespacho:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoDespacho:chave]', label: '[maisPje:últimoDespacho:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaDecisão:id]', label: '[maisPje:últimaDecisão:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaDecisão:chave]', label: '[maisPje:últimaDecisão:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaAta:id]', label: '[maisPje:últimaAta:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaAta:chave]', label: '[maisPje:últimaAta:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaCertidão:id]', label: '[maisPje:últimaCertidão:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimaCertidão:chave]', label: '[maisPje:últimaCertidão:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoCálculo:id]', label: '[maisPje:últimoCálculo:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoCálculo:chave]', label: '[maisPje:últimoCálculo:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoAlvará:id]', label: '[maisPje:últimoAlvará:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:últimoAlvará:chave]', label: '[maisPje:últimoAlvará:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:último:id]', label: '[maisPje:último:id]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:último:chave]', label: '[maisPje:último:chave]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:último:anexos]', label: '[maisPje:último:anexos]', grupo: 'Documentos (ID / Chave)' },
  { valor: '[maisPje:perito]', label: '[maisPje:perito]', grupo: 'Partes' },
  { valor: '[maisPje:exequente:telefone]', label: '[maisPje:exequente:telefone]', grupo: 'Partes' },
  { valor: '[maisPje:perguntar:texto]', label: '[maisPje:perguntar:texto]', grupo: 'Interativo' },
  { valor: '[maisPje:perguntar:data]', label: '[maisPje:perguntar:data]', grupo: 'Interativo' },
  { valor: '[maisPje:perguntar:valor]', label: '[maisPje:perguntar:valor]', grupo: 'Interativo' },
  { valor: '[maisPje:magistrado:modulo8]', label: '[maisPje:magistrado:modulo8]', grupo: 'Execução / Processo' },
] as const;

export type TipoPerguntaVariavel = 'texto' | 'data' | 'valor';

export interface PerguntaVariavelItem {
  indice: number;
  tipo: TipoPerguntaVariavel;
  tag: string;
}

export interface ResolverVariaveisOpcoes {
  interativo?: boolean;
  resolverPergunta?: (
    pergunta: PerguntaVariavelItem,
  ) => Promise<string | null | undefined> | string | null | undefined;
  resolverPerguntasLote?: (
    perguntas: PerguntaVariavelItem[],
  ) => Promise<Record<number, string> | null | undefined>;
}

const RE_TAG_MAISPJE = /\[maisPje:([^\]]+)\]/gi;

interface DocumentoDetalhesApi {
  id?: number;
  idBin?: number | string;
  dataInclusaoBin?: string;
  codigoValidacao?: string;
  chaveAcesso?: string;
  codigoAcesso?: string;
  nomeSignatario?: string;
  signatario?: string | { nome?: string };
  assinatura?: { nomeSignatario?: string; signatario?: string; usuario?: { nome?: string } };
  assinaturas?: Array<{ nomeSignatario?: string; signatario?: string; usuario?: { nome?: string } }>;
}

interface ExecucaoApiItem {
  valorExecucao?: number | string;
  valor?: number | string;
  valorTotal?: number | string;
  valorCustas?: number | string;
  custas?: number | string;
  custasArbitradas?: number | string;
  dataAtualizacao?: string;
  dataLiquidacao?: string;
  data?: string;
}

interface ConclusaoMagistradosApi {
  idMagistradoSugerido?: number;
  magistrados?: Array<{ id?: number; nome?: string; nomeMagistrado?: string }>;
}

function formatarDataBr(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const mIso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (mIso?.[1] && mIso[2] && mIso[3]) {
    return `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
  }
  const mBr = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (mBr) return mBr[0];
  return '';
}

function formatarHoraBr(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const mIso = s.match(/T(\d{2}):(\d{2})/);
  if (mIso?.[1] && mIso[2]) return `${mIso[1]}:${mIso[2]}`;
  const mSolto = s.match(/\b(\d{2}):(\d{2})\b/);
  if (mSolto?.[1] && mSolto[2]) return `${mSolto[1]}:${mSolto[2]}`;
  return '';
}

function formatarTelefoneBr(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const dig = s.replace(/\D/g, '');
  if (dig.length === 11) {
    return `(${dig.slice(0, 2)}) ${dig.slice(2, 7)}-${dig.slice(7)}`;
  }
  if (dig.length === 10) {
    return `(${dig.slice(0, 2)}) ${dig.slice(2, 6)}-${dig.slice(6)}`;
  }
  return s;
}

function normalizarTagInterna(rawInner: string): string {
  return decodificarEntidadesHtml(String(rawInner ?? ''))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function chaveCanonicoTag(inner: string): string {
  const partes = normalizarTagInterna(inner)
    .split(':')
    .map((p) => normalizarCompacto(p).replace(/\s+/g, ''));
  return partes.join(':');
}

export async function obterCodigoValidacaoDocumento(
  idProcesso: number,
  idDocumento: number | string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string> {
  const docId = String(idDocumento ?? '').trim();
  if (!docId) return '';
  try {
    const res = await client.request<DocumentoDetalhesApi>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${encodeURIComponent(docId)}`,
      {
        params: {
          incluirAssinatura: 'false',
          incluirAnexos: 'false',
        },
      },
    );
    const dados = res.data;
    if (!dados) return '';
    const data = String(dados.dataInclusaoBin ?? '').trim();
    const idBin = dados.idBin;
    if (data && idBin !== undefined && idBin !== null && String(idBin).trim() !== '') {
      const nums = data.replace(/\D/g, '');
      const part = nums.length >= 17 ? nums.slice(2, 17) : nums;
      return `${part}${String(idBin).trim().padStart(14, '0')}`;
    }
    const fallback = dados.codigoValidacao ?? dados.chaveAcesso ?? dados.codigoAcesso;
    return fallback ? String(fallback).trim() : '';
  } catch {
    return '';
  }
}

function achatarTimelineComAnexos(itens: TimelineItem[]): TimelineItem[] {
  const out: TimelineItem[] = [];
  for (const item of itens) {
    if (!item || typeof item !== 'object') continue;
    out.push(item);
    if (Array.isArray(item.anexos)) {
      for (const anexo of item.anexos) {
        if (anexo && typeof anexo === 'object') {
          out.push(anexo);
        }
      }
    }
  }
  return out;
}

function itemEhDocumentoTimeline(item: TimelineItem): boolean {
  const raw = item as Record<string, unknown>;
  if (raw.idUnicoDocumento || item.idDocumento || raw.idBin) return true;
  if (item.id && (item.tipo || item.titulo)) {
    const tp = normalizarCompacto(item.tipo ?? '');
    if (tp === 'movimento') return false;
    return true;
  }
  return false;
}

function localizarDocumentoTimeline(
  itensBrutos: TimelineItem[],
  tokenPecaNorm: string,
): TimelineItem | null {
  const flat = achatarTimelineComAnexos(itensBrutos);
  const docs = flat.filter(itemEhDocumentoTimeline);
  if (docs.length === 0) return null;

  if (tokenPecaNorm === 'ultimo') {
    const principais = itensBrutos.filter(itemEhDocumentoTimeline);
    return principais[0] ?? docs[0] ?? null;
  }

  const matchPeca = (d: TimelineItem, estrito: boolean): boolean => {
    const tipo = normalizarCompacto(d.tipo ?? '');
    const titulo = normalizarCompacto(d.titulo ?? '');

    switch (tokenPecaNorm) {
      case 'chavedeacesso':
        return (
          tipo === 'chave de acesso' ||
          (tipo === 'certidao' && titulo.includes('chave de acesso')) ||
          titulo.includes('chave de acesso')
        );
      case 'peticaoinicial':
        return estrito
          ? tipo === 'peticao inicial'
          : tipo === 'peticao inicial' || titulo.includes('peticao inicial');
      case 'ultimacontestacao':
        return estrito ? tipo === 'contestacao' : tipo.includes('contestacao') || titulo.includes('contestacao');
      case 'ultimamanifestacao':
        return estrito ? tipo === 'manifestacao' : tipo.includes('manifestacao');
      case 'ultimasentenca':
        return estrito
          ? tipo === 'sentenca'
          : tipo === 'sentenca' || (tipo.includes('sentenca') && !tipo.includes('intimacao'));
      case 'ultimoacordao':
        return estrito ? tipo === 'acordao' : tipo.includes('acordao');
      case 'ultimodespacho':
        return estrito ? tipo === 'despacho' : tipo.includes('despacho');
      case 'ultimadecisao':
        return estrito ? tipo === 'decisao' : tipo.includes('decisao');
      case 'ultimaata':
        return estrito
          ? tipo === 'ata da audiencia' || tipo === 'ata de audiencia' || tipo === 'ata'
          : tipo.includes('ata da audiencia') || tipo.includes('ata de audiencia') || tipo === 'ata';
      case 'ultimacertidao':
        return estrito ? tipo === 'certidao' : tipo.includes('certidao');
      case 'ultimocalculo':
        return (
          tipo === 'planilha de calculos' ||
          tipo === 'planilha de atualizacao de calculos' ||
          (!estrito &&
            (tipo.includes('planilha') ||
              tipo.includes('calculo') ||
              titulo.includes('planilha de calculo') ||
              titulo.includes('calculo')))
        );
      case 'ultimoalvara':
        return estrito
          ? tipo === 'alvara' || tipo === 'alvara judicial'
          : tipo.includes('alvara') || titulo.includes('alvara');
      default:
        return false;
    }
  };

  if (tokenPecaNorm === 'peticaoinicial') {
    const iniciaisEstritos = docs.filter((d) => matchPeca(d, true));
    if (iniciaisEstritos.length > 0) return iniciaisEstritos[iniciaisEstritos.length - 1]!;
    const iniciaisFlex = docs.filter((d) => matchPeca(d, false));
    if (iniciaisFlex.length > 0) return iniciaisFlex[iniciaisFlex.length - 1]!;
    return null;
  }

  return docs.find((d) => matchPeca(d, true)) ?? docs.find((d) => matchPeca(d, false)) ?? null;
}

function extrairIdNumericoDoc(docto: TimelineItem): number | string | null {
  const raw = docto as Record<string, unknown>;
  const id = docto.id ?? docto.idDocumento ?? raw.idDocumentoPai;
  if (id !== undefined && id !== null && String(id).trim() !== '') {
    return id as number | string;
  }
  return null;
}

function extrairIdUnicoDoc(docto: TimelineItem): string {
  const raw = docto as Record<string, unknown>;
  const uid = raw.idUnicoDocumento ?? raw.codigoDocumento;
  if (uid !== undefined && uid !== null && String(uid).trim() !== '') {
    return String(uid).trim();
  }
  const id = extrairIdNumericoDoc(docto);
  return id !== null ? String(id).trim() : '';
}

function extrairAnexosFormatados(docto: TimelineItem, todosItens: TimelineItem[]): string {
  const anexosDiretos = Array.isArray(docto.anexos) ? docto.anexos : [];
  const idPai = docto.id ?? docto.idDocumento;
  const anexosFilhos =
    idPai !== undefined && idPai !== null
      ? achatarTimelineComAnexos(todosItens).filter(
          (a) => (a as Record<string, unknown>).idDocumentoPai === idPai,
        )
      : [];
  const combinados = anexosDiretos.length > 0 ? anexosDiretos : anexosFilhos;
  const ids = combinados
    .map((a) => extrairIdUnicoDoc(a))
    .filter(Boolean)
    .map((uid) => `#id:${uid}`);
  return Array.from(new Set(ids)).join(', ');
}

function extrairTelefoneDeObjetoParte(parte: ParteProcesso | undefined): string {
  if (!parte || typeof parte !== 'object') return '';
  const raw = parte as Record<string, unknown>;
  const pessoa =
    raw.pessoa && typeof raw.pessoa === 'object'
      ? (raw.pessoa as Record<string, unknown>)
      : undefined;

  const direto =
    raw.telefone ??
    raw.telefoneCelular ??
    raw.celular ??
    raw.telefoneResidencial ??
    raw.telefoneComercial ??
    raw.telefoneContato ??
    raw.numeroTelefone ??
    pessoa?.telefone ??
    pessoa?.telefoneCelular ??
    pessoa?.celular ??
    pessoa?.telefoneContato;

  if (typeof direto === 'string' && direto.trim()) {
    return formatarTelefoneBr(direto);
  }
  if (direto && typeof direto === 'object') {
    const dObj = direto as Record<string, unknown>;
    const ddd = String(dObj.ddd ?? dObj.codigoArea ?? '').replace(/\D/g, '');
    const num = String(dObj.numero ?? dObj.telefone ?? '').replace(/\D/g, '');
    if (num) return formatarTelefoneBr(`${ddd}${num}`);
  }

  for (const listaKey of ['telefones', 'contatos', 'meiosContato'] as const) {
    const lista = raw[listaKey] ?? pessoa?.[listaKey];
    if (!Array.isArray(lista)) continue;
    for (const item of lista) {
      if (typeof item === 'string' && item.trim()) {
        return formatarTelefoneBr(item);
      }
      if (item && typeof item === 'object') {
        const t = item as Record<string, unknown>;
        const ddd = String(t.ddd ?? t.codigoArea ?? '').replace(/\D/g, '');
        const num = String(t.numero ?? t.numeroTelefone ?? t.telefone ?? t.valor ?? '').replace(
          /\D/g,
          '',
        );
        if (num) return formatarTelefoneBr(`${ddd}${num}`);
      }
    }
  }

  return '';
}

async function resolverTelefoneExequente(
  partes: PartesPorPolo,
  client: PjeApiClient,
): Promise<string> {
  const primeiroAtivo = partes.ativo[0];
  if (!primeiroAtivo) return '';

  const direto = extrairTelefoneDeObjetoParte(primeiroAtivo);
  if (direto) return direto;

  const idPessoa = Number(primeiroAtivo.idPessoa ?? primeiroAtivo.id ?? 0);
  if (!Number.isFinite(idPessoa) || idPessoa <= 0) return '';

  const endpoints = [
    `/pje-comum-api/api/pessoas/${idPessoa}/telefones`,
    `/pje-comum-api/api/pessoas/id/${idPessoa}`,
    `/pje-comum-api/api/pessoas/${idPessoa}`,
  ];

  for (const ep of endpoints) {
    try {
      const res = await client.request<unknown>(ep);
      const data = res.data;
      if (Array.isArray(data)) {
        for (const item of data) {
          const tel = extrairTelefoneDeObjetoParte({ telefones: [item] } as unknown as ParteProcesso);
          if (tel) return tel;
        }
      } else if (data && typeof data === 'object') {
        const tel = extrairTelefoneDeObjetoParte(data as ParteProcesso);
        if (tel) return tel;
      }
    } catch {
      // tenta próximo endpoint
    }
  }

  return '';
}

function selecionarAudienciaRelevante(audiencias: AudienciaProcesso[]): AudienciaProcesso | null {
  if (!audiencias.length) return null;
  const ativas = audiencias.filter((a) => {
    const st = normalizarTexto(a.status);
    return !st.includes('cancel') && !st.includes('redesign') && !st.includes('adiad');
  });
  const pool = ativas.length > 0 ? ativas : audiencias;
  const agora = Date.now();
  const comTs = pool
    .map((a) => {
      const iso = a.diaSemana?.dataIso;
      const hora = formatarHoraBr(a.dataInicio) || '00:00';
      const ts = iso ? Date.parse(`${iso}T${hora}:00`) : Number.NaN;
      return { aud: a, ts };
    })
    .filter((x) => Number.isFinite(x.ts));

  const futuras = comTs.filter((x) => x.ts >= agora - 24 * 60 * 60 * 1000).sort((a, b) => a.ts - b.ts);
  if (futuras.length > 0) return futuras[0]!.aud;
  const passadas = comTs.sort((a, b) => b.ts - a.ts);
  if (passadas.length > 0) return passadas[0]!.aud;
  return pool[0] ?? null;
}

function extrairNomePerito(
  peritos: PeritoProcessoApi[],
  pericias: PericiaProcesso[],
  partes: PartesPorPolo,
): string {
  for (const p of peritos) {
    const raw = p as Record<string, unknown>;
    const pessoa =
      raw.pessoa && typeof raw.pessoa === 'object'
        ? (raw.pessoa as Record<string, unknown>)
        : undefined;
    const nome = String(p.nome ?? p.nomePerito ?? pessoa?.nome ?? '').trim();
    if (nome) return nome;
  }
  for (const per of pericias) {
    const nome = String(per.nomePerito ?? '').trim();
    if (nome) return nome;
  }
  for (const t of partes.terceiros) {
    const tipo = normalizarTexto(t.tipo ?? '');
    if (tipo.includes('perit') && t.nome) {
      return String(t.nome).trim();
    }
  }
  return '';
}

function resolverJusticaGratuita(
  proc: DadosProcesso | null,
  partes: PartesPorPolo | null,
  timeline: TimelineItem[] | null,
): { status: string; data: string } {
  const procRaw = (proc ?? {}) as Record<string, unknown>;
  const jt =
    procRaw.processoJT && typeof procRaw.processoJT === 'object'
      ? (procRaw.processoJT as Record<string, unknown>)
      : {};

  let data = formatarDataBr(
    procRaw.dataJusticaGratuita ??
      procRaw.justicaGratuitaData ??
      jt.dataJusticaGratuita ??
      jt.justicaGratuitaData ??
      '',
  );

  const flagDireta =
    procRaw.justicaGratuita ??
    procRaw.beneficioJusticaGratuita ??
    procRaw.assistenciaJudiciariaGratuita ??
    jt.justicaGratuita ??
    jt.beneficioJusticaGratuita;

  if (typeof flagDireta === 'string' && flagDireta.trim()) {
    const n = normalizarCompacto(flagDireta);
    if (n === 'true' || n === 'sim' || n === 's') return { status: 'Sim', data };
    if (n === 'false' || n === 'nao' || n === 'n') return { status: 'Não', data };
    return { status: flagDireta.trim(), data };
  }
  if (flagDireta === true) {
    return { status: 'Sim', data };
  }

  if (partes) {
    for (const p of partes.todas) {
      const r = p as Record<string, unknown>;
      const benef =
        r.justicaGratuita ?? r.assistenciaJudiciariaGratuita ?? r.beneficioJusticaGratuita;
      if (benef === true || normalizarCompacto(benef) === 'sim') {
        if (!data) {
          data = formatarDataBr(r.dataJusticaGratuita ?? r.dataConcessao ?? '');
        }
        return { status: 'Sim', data };
      }
    }
  }

  if (timeline && timeline.length > 0) {
    for (const item of timeline) {
      const txt = normalizarCompacto(
        `${item.titulo ?? ''} ${item.descricao ?? ''} ${item.texto ?? ''} ${item.tipo ?? ''}`,
      );
      if (
        txt.includes('justica gratuita') ||
        txt.includes('assistencia judiciaria gratuita') ||
        txt.includes('gratuidade da justica')
      ) {
        const dtItem = formatarDataBr(item.data ?? item.dataHora ?? item.dataInclusao ?? '');
        if (!data && dtItem) data = dtItem;
        if (!txt.includes('indeferid') && !txt.includes('revogad')) {
          return { status: 'Sim', data };
        }
      }
    }
  }

  if (flagDireta === false) {
    return { status: 'Não', data };
  }
  return { status: proc ? 'Não' : '', data };
}

function resolverTransitoJulgado(
  proc: DadosProcesso | null,
  timeline: TimelineItem[] | null,
): string {
  const procRaw = (proc ?? {}) as Record<string, unknown>;
  const jt =
    procRaw.processoJT && typeof procRaw.processoJT === 'object'
      ? (procRaw.processoJT as Record<string, unknown>)
      : {};

  const direto = formatarDataBr(
    procRaw.dataTransitoJulgado ??
      procRaw.transitoEmJulgado ??
      procRaw.dataTransito ??
      procRaw.transitoJulgado ??
      procRaw.transitoEm ??
      jt.dataTransitoJulgado ??
      jt.transitoJulgado ??
      '',
  );
  if (direto) return direto;

  if (timeline && timeline.length > 0) {
    for (const item of timeline) {
      const txt = normalizarCompacto(
        `${item.titulo ?? ''} ${item.descricao ?? ''} ${item.texto ?? ''}`,
      );
      if (txt.includes('transitado em julgado') || txt.includes('transito em julgado')) {
        const dtTexto = formatarDataBr(item.titulo ?? item.descricao ?? item.texto ?? '');
        if (dtTexto) return dtTexto;
        const dtItem = formatarDataBr(item.data ?? item.dataHora ?? item.dataInclusao ?? '');
        if (dtItem) return dtItem;
      }
    }
  }

  return '';
}

async function resolverCustasArbitradas(
  idProcesso: number,
  proc: DadosProcesso | null,
  client: PjeApiClient,
): Promise<string> {
  const procRaw = (proc ?? {}) as Record<string, unknown>;
  const jt =
    procRaw.processoJT && typeof procRaw.processoJT === 'object'
      ? (procRaw.processoJT as Record<string, unknown>)
      : {};

  const tentarValor = (raw: unknown): string => {
    if (raw === undefined || raw === null || raw === '') return '';
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
      return formatarMoedaBr(raw, true);
    }
    const num = Number(String(raw).replace(/R\$/gi, '').replace(/\./g, '').replace(',', '.').trim());
    if (Number.isFinite(num) && num > 0) {
      return formatarMoedaBr(num, true);
    }
    return '';
  };

  const direto = tentarValor(
    procRaw.custasArbitradas ?? procRaw.valorCustas ?? jt.custasArbitradas ?? jt.valorCustas,
  );
  if (direto) return direto;

  try {
    const resExec = await client.request<unknown>(`/pje-gigs-api/api/execucao/processo/${idProcesso}`);
    for (const item of extrairLista<ExecucaoApiItem>(resExec.data)) {
      const v = tentarValor(item.custasArbitradas ?? item.valorCustas ?? item.custas);
      if (v) return v;
    }
    if (resExec.data && typeof resExec.data === 'object' && !Array.isArray(resExec.data)) {
      const obj = resExec.data as ExecucaoApiItem;
      const v = tentarValor(obj.custasArbitradas ?? obj.valorCustas ?? obj.custas);
      if (v) return v;
    }
  } catch {
    // segue para cálculos
  }

  try {
    const resCalc = await client.request<unknown>('/pje-comum-api/api/calculos/processo', {
      params: { idProcesso },
    });
    for (const item of extrairLista<ExecucaoApiItem>(resCalc.data)) {
      const v = tentarValor(item.custasArbitradas ?? item.valorCustas ?? item.custas);
      if (v) return v;
    }
  } catch {
    // sem cálculos
  }

  return '';
}

async function resolverMagistradoModulo8(
  idProcesso: number,
  proc: DadosProcesso | null,
  timeline: TimelineItem[] | null,
  client: PjeApiClient,
): Promise<string> {
  try {
    const res = await client.request<ConclusaoMagistradosApi>(
      `/pje-comum-api/api/processos/id/${idProcesso}/tarefas/502/conclusao/magistrados`,
    );
    const data = res.data;
    const mags = Array.isArray(data?.magistrados) ? data.magistrados : [];
    if (mags.length > 0) {
      const sug = mags.find((m) => Number(m.id) === Number(data?.idMagistradoSugerido));
      if (sug) {
        const nomeSug = String(sug.nome ?? sug.nomeMagistrado ?? '').trim();
        if (nomeSug) return nomeSug;
      }
      const numCnj = String(proc?.numero ?? '').trim();
      const mSeq = numCnj.match(/^(\d{7})-/);
      if (mSeq?.[1] && mags.length > 1) {
        const resto = Number.parseInt(mSeq[1], 10) % 8;
        const idx = resto % mags.length;
        const escolhido = mags[idx];
        const nomeEsc = String(escolhido?.nome ?? escolhido?.nomeMagistrado ?? '').trim();
        if (nomeEsc) return nomeEsc;
      }
      const primeiro = mags[0];
      const nomePrim = String(primeiro?.nome ?? primeiro?.nomeMagistrado ?? '').trim();
      if (nomePrim) return nomePrim;
    }
  } catch {
    // processo pode não estar em tarefa que aceite consulta direta em 502
  }

  const procRaw = (proc ?? {}) as Record<string, unknown>;
  const magObj =
    procRaw.magistrado && typeof procRaw.magistrado === 'object'
      ? (procRaw.magistrado as Record<string, unknown>)
      : undefined;
  const juizObj =
    procRaw.juiz && typeof procRaw.juiz === 'object'
      ? (procRaw.juiz as Record<string, unknown>)
      : undefined;
  const direto = String(
    procRaw.nomeConclusoMagistrado ??
      procRaw.nomeMagistrado ??
      magObj?.nome ??
      juizObj?.nome ??
      '',
  ).trim();
  if (direto) return direto;

  if (timeline && timeline.length > 0) {
    const ato = timeline.find((d) => {
      const tp = normalizarCompacto(d.tipo ?? '');
      return tp === 'sentenca' || tp === 'decisao' || tp === 'despacho';
    });
    const idDoc = ato ? extrairIdNumericoDoc(ato) : null;
    if (idDoc) {
      try {
        const det = await client.request<DocumentoDetalhesApi>(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${encodeURIComponent(String(idDoc))}`,
          { params: { incluirAssinatura: 'true', incluirAnexos: 'false' } },
        );
        const d = det.data;
        const nomeSig =
          d?.nomeSignatario ??
          (typeof d?.signatario === 'string' ? d.signatario : d?.signatario?.nome) ??
          d?.assinatura?.nomeSignatario ??
          d?.assinatura?.signatario ??
          d?.assinatura?.usuario?.nome ??
          d?.assinaturas?.[0]?.nomeSignatario ??
          d?.assinaturas?.[0]?.usuario?.nome ??
          '';
        if (String(nomeSig).trim()) return String(nomeSig).trim();
      } catch {
        // silencioso
      }
    }
  }

  return '';
}

/**
 * Abre modal interativo leve no navegador para preencher variáveis `[maisPje:perguntar:*]`.
 */
export function abrirModalPerguntarVariaveis(
  perguntas: PerguntaVariavelItem[],
  doc: Document = document,
): Promise<Record<number, string> | null> {
  return new Promise((resolve) => {
    const idOverlay = 'robopje-variaveis-perguntar-modal';
    doc.getElementById(idOverlay)?.remove();

    const overlay = doc.createElement('div');
    overlay.id = idOverlay;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,0.5);' +
      'display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;';

    const card = doc.createElement('div');
    card.style.cssText =
      'width:min(440px,92vw);max-height:85vh;overflow:auto;background:#ffffff;color:#0f172a;' +
      'border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 18px 42px rgba(15,23,42,0.28);padding:16px 18px;';

    const titulo = doc.createElement('h3');
    titulo.style.cssText = 'margin:0 0 6px;font-size:15px;font-weight:700;';
    titulo.textContent = 'Preencher variáveis do modelo';

    const sub = doc.createElement('p');
    sub.style.cssText = 'margin:0 0 12px;font-size:12px;color:#475569;';
    sub.textContent = 'Informe os valores solicitados pelas variáveis interativas do modelo:';

    const form = doc.createElement('form');
    form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';

    const inputs: Array<{ pergunta: PerguntaVariavelItem; el: HTMLInputElement }> = [];
    for (const p of perguntas) {
      const wrap = doc.createElement('label');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:#1e293b;';
      const rotulo =
        p.tipo === 'data'
          ? `Data (${p.tag})`
          : p.tipo === 'valor'
            ? `Valor (${p.tag})`
            : `Texto (${p.tag})`;
      wrap.textContent = rotulo;

      const inp = doc.createElement('input');
      inp.type = 'text';
      inp.placeholder =
        p.tipo === 'data' ? 'dd/mm/aaaa' : p.tipo === 'valor' ? 'R$ 0,00' : 'Digite o texto...';
      inp.style.cssText =
        'padding:7px 10px;border:1px solid #94a3b8;border-radius:6px;font-size:13px;font-weight:400;';
      wrap.appendChild(inp);
      form.appendChild(wrap);
      inputs.push({ pergunta: p, el: inp });
    }

    const acoes = doc.createElement('div');
    acoes.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:8px;';

    const btnCancelar = doc.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.textContent = 'Cancelar';
    btnCancelar.style.cssText =
      'padding:6px 12px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:12px;font-weight:600;cursor:pointer;';

    const btnAplicar = doc.createElement('button');
    btnAplicar.type = 'submit';
    btnAplicar.textContent = 'Aplicar';
    btnAplicar.style.cssText =
      'padding:6px 14px;border-radius:6px;border:1px solid #1d4ed8;background:#1d4ed8;color:#fff;font-size:12px;font-weight:600;cursor:pointer;';

    const fechar = (resultado: Record<number, string> | null) => {
      doc.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(resultado);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') fechar(null);
    };
    doc.addEventListener('keydown', onKeyDown);

    btnCancelar.addEventListener('click', () => fechar(null));
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const out: Record<number, string> = {};
      for (const item of inputs) {
        out[item.pergunta.indice] = item.el.value;
      }
      fechar(out);
    });

    acoes.append(btnCancelar, btnAplicar);
    form.appendChild(acoes);
    card.append(titulo, sub, form);
    overlay.appendChild(card);
    (doc.body || doc.documentElement).appendChild(overlay);
    inputs[0]?.el.focus();
  });
}

/**
 * Resolve todas as variáveis `[maisPje:...]` encontradas no HTML do modelo
 * usando exclusivamente a camada API do RoboPJE (mesmo sem a extensão +PJe ativa).
 * Se não houver nenhuma tag `[maisPje:...]`, retorna o HTML original sem chamadas HTTP.
 */
export async function resolverVariaveisModelo(
  html: string,
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  opcoes: ResolverVariaveisOpcoes = {},
): Promise<string> {
  const bruto = String(html ?? '');
  if (!bruto || !/\[maisPje:/i.test(bruto)) {
    return bruto;
  }

  interface MatchTag {
    full: string;
    canonico: string;
    partes: string[];
  }

  const ocorrencias: MatchTag[] = [];
  RE_TAG_MAISPJE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_TAG_MAISPJE.exec(bruto)) !== null) {
    const canonico = chaveCanonicoTag(m[1] ?? '');
    ocorrencias.push({
      full: m[0],
      canonico,
      partes: canonico.split(':'),
    });
  }

  if (ocorrencias.length === 0) return bruto;

  const chavesUnicas = new Set(ocorrencias.map((o) => o.canonico));

  const precisaProc =
    chavesUnicas.has('justicagratuita') ||
    chavesUnicas.has('justicagratuitadata') ||
    chavesUnicas.has('transitojulgado') ||
    chavesUnicas.has('custasarbitradas') ||
    chavesUnicas.has('magistrado:modulo8');

  const precisaPartes =
    chavesUnicas.has('exequente') ||
    chavesUnicas.has('executado') ||
    chavesUnicas.has('exequente:telefone') ||
    chavesUnicas.has('justicagratuita') ||
    chavesUnicas.has('justicagratuitadata') ||
    chavesUnicas.has('perito');

  const precisaValorExecucao =
    chavesUnicas.has('valordivida') || chavesUnicas.has('datadadivida');

  const precisaAudiencia =
    chavesUnicas.has('audiencia:data') || chavesUnicas.has('audiencia:hora');

  const precisaPerito = chavesUnicas.has('perito');

  const precisaMovimentosTimeline =
    chavesUnicas.has('justicagratuita') ||
    chavesUnicas.has('justicagratuitadata') ||
    chavesUnicas.has('transitojulgado');

  const tokensDocumento = new Set<string>();
  for (const o of ocorrencias) {
    const primeiro = o.partes[0] ?? '';
    const segundo = o.partes[1] ?? '';
    if (
      (segundo === 'id' || segundo === 'chave' || segundo === 'anexos') &&
      primeiro !== 'audiencia' &&
      primeiro !== 'exequente' &&
      primeiro !== 'perguntar' &&
      primeiro !== 'magistrado'
    ) {
      tokensDocumento.add(primeiro);
    }
  }

  const precisaTimeline = tokensDocumento.size > 0 || precisaMovimentosTimeline || chavesUnicas.has('magistrado:modulo8');

  const [proc, partes, valorExecucao, audiencias, peritos, pericias, timeline] = await Promise.all([
    precisaProc ? obterDadosProcesso(idProcesso, client).catch(() => null) : Promise.resolve(null),
    precisaPartes ? obterPartesPorPolo(idProcesso, client).catch(() => null) : Promise.resolve(null),
    precisaValorExecucao
      ? obterValorExecucaoProcesso(idProcesso, client).catch(() => null)
      : Promise.resolve(null),
    precisaAudiencia
      ? listarAudienciasProcesso(idProcesso, client).catch(() => [] as AudienciaProcesso[])
      : Promise.resolve([] as AudienciaProcesso[]),
    precisaPerito
      ? obterPeritosProcesso(idProcesso, client).catch(() => [] as PeritoProcessoApi[])
      : Promise.resolve([] as PeritoProcessoApi[]),
    precisaPerito
      ? listarPericiasProcesso(idProcesso, client).catch(() => [] as PericiaProcesso[])
      : Promise.resolve([] as PericiaProcesso[]),
    precisaTimeline
      ? obterTimelineCacheada(
          idProcesso,
          {
            buscarDocumentos: true,
            buscarMovimentos: precisaMovimentosTimeline,
            somenteDocumentosAssinados: false,
          },
          client,
        ).catch(() => [] as TimelineItem[])
      : Promise.resolve([] as TimelineItem[]),
  ]);

  const valores = new Map<string, string>();

  if (partes) {
    if (chavesUnicas.has('exequente')) {
      valores.set('exequente', String(partes.ativo[0]?.nome ?? '').trim());
    }
    if (chavesUnicas.has('executado')) {
      valores.set('executado', String(partes.passivo[0]?.nome ?? '').trim());
    }
    if (chavesUnicas.has('exequente:telefone')) {
      valores.set('exequente:telefone', await resolverTelefoneExequente(partes, client));
    }
  }

  if (valorExecucao) {
    if (chavesUnicas.has('valordivida')) {
      valores.set(
        'valordivida',
        valorExecucao.valor !== null ? formatarMoedaBr(valorExecucao.valor, true) : '',
      );
    }
    if (chavesUnicas.has('datadadivida')) {
      valores.set('datadadivida', formatarDataBr(valorExecucao.dataAtualizacao ?? ''));
    }
  }

  if (chavesUnicas.has('justicagratuita') || chavesUnicas.has('justicagratuitadata')) {
    const jg = resolverJusticaGratuita(proc, partes, timeline);
    valores.set('justicagratuita', jg.status);
    valores.set('justicagratuitadata', jg.data);
  }

  if (chavesUnicas.has('transitojulgado')) {
    valores.set('transitojulgado', resolverTransitoJulgado(proc, timeline));
  }

  if (chavesUnicas.has('custasarbitradas')) {
    valores.set('custasarbitradas', await resolverCustasArbitradas(idProcesso, proc, client));
  }

  if (precisaAudiencia) {
    const aud = selecionarAudienciaRelevante(audiencias);
    valores.set('audiencia:data', aud?.diaSemana?.dataBr ?? formatarDataBr(aud?.dataInicio ?? ''));
    valores.set('audiencia:hora', aud ? formatarHoraBr(aud.dataInicio) : '');
  }

  if (precisaPerito) {
    valores.set(
      'perito',
      extrairNomePerito(peritos, pericias, partes ?? { ativo: [], passivo: [], terceiros: [], todas: [] }),
    );
  }

  if (chavesUnicas.has('magistrado:modulo8')) {
    valores.set('magistrado:modulo8', await resolverMagistradoModulo8(idProcesso, proc, timeline, client));
  }

  if (tokensDocumento.size > 0 && timeline) {
    await Promise.all(
      [...tokensDocumento].map(async (tok) => {
        const docto = localizarDocumentoTimeline(timeline, tok);
        if (!docto) {
          valores.set(`${tok}:id`, '');
          valores.set(`${tok}:chave`, '');
          valores.set(`${tok}:anexos`, '');
          return;
        }
        if (chavesUnicas.has(`${tok}:id`)) {
          valores.set(`${tok}:id`, extrairIdUnicoDoc(docto));
        }
        if (chavesUnicas.has(`${tok}:chave`)) {
          const idNum = extrairIdNumericoDoc(docto);
          const chave = idNum ? await obterCodigoValidacaoDocumento(idProcesso, idNum, client) : '';
          valores.set(`${tok}:chave`, chave);
        }
        if (chavesUnicas.has(`${tok}:anexos`)) {
          valores.set(`${tok}:anexos`, extrairAnexosFormatados(docto, timeline));
        }
      }),
    );
  }

  // Perguntas interativas ([maisPje:perguntar:texto|data|valor])
  const perguntas: PerguntaVariavelItem[] = [];
  ocorrencias.forEach((o, idx) => {
    if (o.partes[0] === 'perguntar') {
      const sub = o.partes[1];
      const tipo: TipoPerguntaVariavel =
        sub === 'data' ? 'data' : sub === 'valor' ? 'valor' : 'texto';
      perguntas.push({ indice: idx, tipo, tag: o.full });
    }
  });

  const respostasPerguntas = new Map<number, string>();
  if (perguntas.length > 0) {
    if (typeof opcoes.resolverPergunta === 'function') {
      for (const p of perguntas) {
        const resp = await opcoes.resolverPergunta(p);
        if (typeof resp === 'string') {
          respostasPerguntas.set(p.indice, resp);
        }
      }
    } else if (typeof opcoes.resolverPerguntasLote === 'function') {
      const lote = await opcoes.resolverPerguntasLote(perguntas);
      if (lote) {
        for (const [k, v] of Object.entries(lote)) {
          respostasPerguntas.set(Number(k), String(v ?? ''));
        }
      }
    } else if (opcoes.interativo !== false && typeof document !== 'undefined') {
      const lote = await abrirModalPerguntarVariaveis(perguntas, document);
      if (lote) {
        for (const [k, v] of Object.entries(lote)) {
          respostasPerguntas.set(Number(k), String(v ?? ''));
        }
      }
    }
  }

  let idxOcorrencia = 0;
  return bruto.replace(RE_TAG_MAISPJE, (full, inner: string) => {
    const atualIdx = idxOcorrencia++;
    const canonico = chaveCanonicoTag(inner);
    if (canonico.startsWith('perguntar:')) {
      if (respostasPerguntas.has(atualIdx)) {
        return escapeHtml(respostasPerguntas.get(atualIdx) ?? '');
      }
      return full;
    }
    if (valores.has(canonico)) {
      return escapeHtml(valores.get(canonico) ?? '');
    }
    return full;
  });
}
