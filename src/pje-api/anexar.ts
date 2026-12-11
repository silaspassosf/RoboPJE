import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { domTemSnackbarSucessoAssinatura, fecharAbaAposConfirmacao } from '@/pje-api/fechar-aba';
import {
  aplicarColarNoMarcador,
  buscarModeloPorNome,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  type LeitorClipboardFn,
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
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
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
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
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
  assinadoViaApi?: boolean;
  urlConferencia: string | null;
}

export function resolverTipoDocumentoMinutaA(
  poolTipos: TipoDocumentoRecurso[],
  tipoDesejado?: string,
): TipoDocumentoMinuta | undefined {
  const extrair = (entry: TipoDocumentoRecurso | undefined): TipoDocumentoMinuta | undefined => {
    if (!entry) return undefined;
    if (entry.tipo && entry.tipo.id) return entry.tipo;
    const plano = entry as unknown as Partial<TipoDocumentoMinuta>;
    if (plano.id && plano.nomeTipoProcessoDocumento) {
      return plano as TipoDocumentoMinuta;
    }
    return undefined;
  };

  const candidatos = poolTipos
    .map((entry) => extrair(entry))
    .filter((t): t is TipoDocumentoMinuta => Boolean(t && t.id));

  if (candidatos.length === 0) return undefined;

  const alvoBruto = String(tipoDesejado ?? '').trim() || 'Certidão';
  const tipoAlvo = normalizarCompacto(alvoBruto);

  return (
    candidatos.find((t) => normalizarCompacto(t.nomeTipoProcessoDocumento) === tipoAlvo) ??
    candidatos.find((t) => normalizarCompacto(t.nomeTipoProcessoDocumento).startsWith(tipoAlvo)) ??
    candidatos.find((t) => normalizarCompacto(t.nomeTipoProcessoDocumento).includes(tipoAlvo)) ??
    candidatos.find((t) => normalizarCompacto(t.nomeTipoProcessoDocumento) === 'certidao') ??
    candidatos[0]
  );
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
  const tipoObj = resolverTipoDocumentoMinutaA(poolTipos, tipoDesejado);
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

  html = (
    await aplicarColarNoMarcador(html, input.colarMarcador, {
      leitorClipboard: input.leitorClipboard,
    })
  ).html;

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

  const querAssinar = interpretarSim(input.assinar);
  // 1º tenta assinar direto pela API (sem abrir a tarefa); só abre a aba se não for possível.
  const assinadoViaApi = querAssinar
    ? (await assinarDocumentoAnexarApi(idProcesso, metaRes.id, client)).ok
    : false;
  const assinarNaAba = querAssinar && !assinadoViaApi;
  if (assinarNaAba) {
    marcarAutoAssinaturaAnexar(idProcesso, metaRes.id);
  }
  const deveAbrirAba = assinadoViaApi ? false : querAssinar || input.abrirAba !== false;
  const rotaAnexar = assinarNaAba
    ? `/pjekz/processo/${idProcesso}/documento/anexar?robopje_assinar=1`
    : `/pjekz/processo/${idProcesso}/documento/anexar`;

  return {
    ok: true,
    idDoc: metaRes.id,
    tipoArquivo: 'HTML',
    titulo: tituloFinal,
    modelo: modeloTitulo,
    sigiloso: sigiloOn,
    assinarPendente: assinarNaAba,
    assinadoViaApi,
    urlConferencia: deveAbrirAba ? montarUrlConferencia(rotaAnexar, input.origin) : null,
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

  const querAssinar = interpretarSim(input.assinar);
  const assinadoViaApi = querAssinar
    ? (await assinarDocumentoAnexarApi(idProcesso, metaRes.id, client)).ok
    : false;
  const assinarNaAba = querAssinar && !assinadoViaApi;
  if (assinarNaAba) {
    marcarAutoAssinaturaAnexar(idProcesso, metaRes.id);
  }
  const deveAbrirAba = assinadoViaApi ? false : querAssinar || input.abrirAba !== false;
  const rotaAnexar = assinarNaAba
    ? `/pjekz/processo/${idProcesso}/documento/anexar?robopje_assinar=1`
    : `/pjekz/processo/${idProcesso}/documento/anexar`;

  return {
    ok: true,
    idDoc: metaRes.id,
    tipoArquivo: 'PDF',
    nomeArquivo,
    titulo: tituloFinal,
    sigiloso: sigiloOn,
    assinarPendente: assinarNaAba,
    assinadoViaApi,
    urlConferencia: deveAbrirAba ? montarUrlConferencia(rotaAnexar, input.origin) : null,
  };
}

/**
 * Tenta assinar a minuta de certidão/anexo direto pela API (sem abrir `/documento/anexar`),
 * reutilizando a validação ativa da sessão (`otpPersistido`), como nas comunicações.
 */
export async function assinarDocumentoAnexarApi(
  idProcesso: number,
  idDoc: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ ok: boolean; motivo?: string }> {
  try {
    const res = await client.request<{
      sucesso?: boolean;
      mensagem?: string;
      processos?: Array<{ mensagemDeErro?: string | null }>;
    }>('/pje-comum-api/api/assinaturas2/certificadotribunal', {
      method: 'POST',
      params: { modoExecucao: 'SEQUENCIAL', esperarAssinaturas: 'true' },
      body: {
        processos: [
          {
            idProcesso: Number(idProcesso),
            documentosPrincipais: [
              {
                idProcesso: Number(idProcesso),
                idProcessoDocumento: Number(idDoc),
                anexos: [],
                associados: [],
              },
            ],
            nomeRecurso: 'page:processo-anexar-documento',
          },
        ],
        tipoAssinador: 'OTP',
        algoritmoAssinatura: 'RSA_SHA256',
        transitarNoFluxo: false,
        otp: '',
        otpPersistido: true,
      },
    });
    const data = res.data;
    const erroProc = (data?.processos ?? [])
      .map((p) => String(p?.mensagemDeErro ?? '').trim())
      .find(Boolean);
    if (data?.sucesso === true && !erroProc) return { ok: true };
    return { ok: false, motivo: erroProc || data?.mensagem || 'assinatura via API não confirmada' };
  } catch (err) {
    return { ok: false, motivo: err instanceof Error ? err.message : String(err) };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTO-ASSINATURA NA TELA /documento/anexar (PJeOffice / Shodo)
// ══════════════════════════════════════════════════════════════════════════════

export const CHAVE_AUTO_ASSINAR_ANEXAR = 'robopje_auto_assinar_anexar_v1';
const TTL_AUTO_ASSINAR_MS = 120_000;

interface SinalAutoAssinarAnexar {
  idProcesso: number;
  idDoc?: number;
  ts: number;
}

export function marcarAutoAssinaturaAnexar(idProcesso: number, idDoc?: number): void {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return;
  const payload: SinalAutoAssinarAnexar = { idProcesso: pid, idDoc, ts: Date.now() };
  const json = JSON.stringify(payload);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(CHAVE_AUTO_ASSINAR_ANEXAR, json);
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(CHAVE_AUTO_ASSINAR_ANEXAR, json);
  } catch {
    // ignora
  }
}

export function consumirAutoAssinaturaAnexar(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  const temQuery = /[?&]robopje_assinar=1\b/i.test(search || '');
  let sinalValido = false;

  const lerDe = (bruto: unknown): SinalAutoAssinarAnexar | null => {
    if (!bruto) return null;
    try {
      const obj = (typeof bruto === 'string' ? JSON.parse(bruto) : bruto) as Partial<SinalAutoAssinarAnexar>;
      if (
        Number(obj.idProcesso) === Number(idProcesso) &&
        Number(obj.ts) > 0 &&
        Date.now() - Number(obj.ts) <= TTL_AUTO_ASSINAR_MS
      ) {
        return { idProcesso: Number(obj.idProcesso), idDoc: obj.idDoc, ts: Number(obj.ts) };
      }
    } catch {
      // ignora
    }
    return null;
  };

  try {
    const g = globalThis as unknown as {
      GM_getValue?: (k: string, fb?: unknown) => unknown;
      GM_setValue?: (k: string, v: string) => void;
    };
    if (typeof g.GM_getValue === 'function' && lerDe(g.GM_getValue(CHAVE_AUTO_ASSINAR_ANEXAR, null))) {
      sinalValido = true;
      g.GM_setValue?.(CHAVE_AUTO_ASSINAR_ANEXAR, '');
    }
  } catch {
    // ignora
  }

  try {
    if (lerDe(globalThis.localStorage?.getItem(CHAVE_AUTO_ASSINAR_ANEXAR))) {
      sinalValido = true;
    }
    if (sinalValido || temQuery) {
      globalThis.localStorage?.removeItem(CHAVE_AUTO_ASSINAR_ANEXAR);
    }
  } catch {
    // ignora
  }

  return temQuery || sinalValido;
}

function ehBotaoNavegacaoOuTarefa(btn: HTMLButtonElement): boolean {
  if (btn.classList.contains('botao-detalhe')) return true;
  if ((btn.getAttribute('accesskey') ?? '').toLowerCase() === 't') return true;
  if (btn.closest('pje-cabecalho-processo, header, nav')) return true;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  return (
    txt.includes('abre a tarefa') ||
    txt.includes('abrir tarefa') ||
    txt.includes('cancelar') ||
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('limpar') ||
    txt.includes('voltar') ||
    txt.includes('fechar')
  );
}

export function localizarBotaoAssinarAnexar(doc: Document = document): HTMLButtonElement | null {
  const seletoresDiretos = [
    'button[aria-label*="Assinar documento e juntar"]:not([disabled])',
    'button[aria-label*="Assinar documento"]:not([disabled])',
    'button[mattooltip*="Assinar documento"]:not([disabled])',
    'pje-assinador button:not([disabled])',
    'button[mat-fab][aria-label*="Assinar"]:not([disabled])',
  ];
  for (const sel of seletoresDiretos) {
    const candidatos = Array.from(doc.querySelectorAll<HTMLButtonElement>(sel));
    for (const btn of candidatos) {
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') continue;
      if (ehBotaoNavegacaoOuTarefa(btn)) continue;
      return btn;
    }
  }

  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
    if (ehBotaoNavegacaoOuTarefa(b)) continue;
    const txt = normalizarCompacto(
      `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('mattooltip') ?? ''}`,
    );
    if (
      txt.includes('assinar documento') ||
      txt.includes('assinardocumento') ||
      txt.includes('assinar e juntar') ||
      txt === 'assinar'
    ) {
      return b;
    }
  }
  return null;
}

/**
 * Quando a tela `/pjekz/processo/{id}/documento/anexar` abre com assinatura solicitada
 * (`assinar: 'sim'`), aguarda o botão "Assinar documento(s)" ficar habilitado e dispara o clique.
 */
export function iniciarAutoAssinaturaAnexarNaPagina(opts: {
  idProcesso: number;
  doc?: Document;
  search?: string;
  timeoutMs?: number;
  atrasoCliqueMs?: number;
  onDisparado?: (btn: HTMLButtonElement) => void;
  onTimeout?: () => void;
}): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaAnexar(opts.idProcesso, opts.search)) {
    return () => {};
  }

  let encerrado = false;
  let timerClique: ReturnType<typeof setTimeout> | null = null;
  let observer: MutationObserver | null = null;
  let intervalo: ReturnType<typeof setInterval> | null = null;
  let timerMax: ReturnType<typeof setTimeout> | null = null;

  const limpar = () => {
    encerrado = true;
    if (timerClique) clearTimeout(timerClique);
    if (intervalo) clearInterval(intervalo);
    if (timerMax) clearTimeout(timerMax);
    observer?.disconnect();
  };

  const tentar = () => {
    if (encerrado || timerClique) return;
    const btn = localizarBotaoAssinarAnexar(doc);
    if (!btn) return;
    const atraso = opts.atrasoCliqueMs ?? 500;
    timerClique = setTimeout(() => {
      const btnAtual = localizarBotaoAssinarAnexar(doc) ?? btn;
      limpar();
      btnAtual.click();
      opts.onDisparado?.(btnAtual);
      // Fallback via aba: após confirmar a assinatura, fecha a aba.
      fecharAbaAposConfirmacao({
        detectarConfirmacao: () =>
          domTemSnackbarSucessoAssinatura(doc) ||
          !/\/documento\/anexar/i.test(location.pathname),
      });
    }, atraso);
  };

  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(tentar);
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
  }
  intervalo = setInterval(tentar, 250);
  timerMax = setTimeout(() => {
    if (!encerrado) {
      limpar();
      opts.onTimeout?.();
    }
  }, opts.timeoutMs ?? 15_000);

  tentar();
  return limpar;
}
