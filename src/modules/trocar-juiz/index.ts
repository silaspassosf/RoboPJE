import { extrairIdProcessoDaUrl, PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { transitarParaDestino } from '@/pje-api/movimentos';
import {
  normalizarCompacto,
  obterTemplateMinuta,
  type TopicoMinuta,
} from '@/pje-api/processo';
import { cancelarConclusao } from '@/pje-api/variados';
import { mostrarToast } from '@/ui/toasts-e-progresso';

const ATTR_BOTAO = 'data-robopje-trocar-juiz';
const ROTA_MINUTAR_RE = /\/processo\/(\d+)\/tarefa\/(\d+)\/minutar(?:[/?#]|$)/i;

export interface InfoCabecalhoMagistrado {
  tituloConclusao: string;
  magistradoAtual: string;
}

export interface ProximoJuizInfo {
  nomeApi: 'OTAVIO AUGUSTO MACHADO' | 'VICTOR PEDROTI MORAES';
  apelido: 'Otávio' | 'Victor';
}

interface MetadadosMinutaApi {
  id?: number;
  version?: number;
  idBin?: number;
  md5?: string;
  idProcesso?: number;
  titulo?: string;
  tipo?: string;
  idTipo?: number;
  sigiloso?: boolean;
  anexos?: unknown[];
  estruturaDocumento?: { id?: number; [k: string]: unknown };
}

interface ParametrosMinutaApi {
  estruturasDocumento?: Array<{ id?: number; padraoFuncionalidade?: boolean; [k: string]: unknown }>;
  tiposDocumentoProcessoRecurso?: Array<{
    tipo?: { id: number; nomeTipoProcessoDocumento: string };
  }>;
}

interface IntimacaoItemApi {
  id?: number;
  idParte?: number;
  idPessoa?: number;
  idTipoDestinatario?: number;
  nome?: string;
  marcado?: boolean;
  prazo?: number | null;
  idTipoPrazo?: number;
  tipoPrazo?: unknown;
  meioExpedicao?: unknown;
  [k: string]: unknown;
}

interface IntimacoesRespostaApi {
  enviarPEC?: boolean;
  intimacoes?: IntimacaoItemApi[];
  [k: string]: unknown;
}

interface MovimentoTemporarioApi {
  id?: number;
  idEvento?: number;
  codEvento?: number | string;
  codigo?: number | string;
  complementos?: unknown[];
  [k: string]: unknown;
}

/**
 * Extrai `{ tituloConclusao, magistradoAtual }` de textos como:
 * ` - Despacho - VICTOR MORAES` ou ` - Embargos de Declaração - OTAVIO AUGUSTO MACHADO`.
 */
export function parseCabecalhoMagistrado(texto: string): InfoCabecalhoMagistrado | null {
  const limpo = String(texto ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const m = limpo.match(/^-\s*(.+?)\s*-\s*([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ\s.'-]+)$/);
  if (!m?.[1] || !m?.[2]) return null;
  const tituloConclusao = m[1].trim();
  const magistradoAtual = m[2].trim();
  if (!tituloConclusao || magistradoAtual.length < 4) return null;
  return { tituloConclusao, magistradoAtual };
}

/**
 * Alterna entre Victor Pedroti Moraes e Otávio Augusto Machado.
 */
export function determinarProximoJuiz(magistradoAtual: string): ProximoJuizInfo | null {
  const norm = normalizarCompacto(magistradoAtual);
  if (norm.includes('victor') || norm.includes('vitor')) {
    return { nomeApi: 'OTAVIO AUGUSTO MACHADO', apelido: 'Otávio' };
  }
  if (norm.includes('otavio')) {
    return { nomeApi: 'VICTOR PEDROTI MORAES', apelido: 'Victor' };
  }
  return null;
}

/**
 * Lê o HTML mais recente diretamente do editor ativo no DOM (caso haja edição ainda não salva).
 */
function lerConteudoEditorDom(): string | null {
  try {
    // 1) CKEditor 4 global (se acessível no mesmo contexto)
    const w = window as unknown as {
      CKEDITOR?: { instances?: Record<string, { getData?: () => string }> };
    };
    if (w.CKEDITOR?.instances) {
      for (const inst of Object.values(w.CKEDITOR.instances)) {
        const html = inst?.getData?.();
        if (typeof html === 'string' && html.trim()) return html;
      }
    }

    // 2) CKEditor 4 via iframe wysiwyg
    const iframe = document.querySelector<HTMLIFrameElement>(
      'iframe.cke_wysiwyg_frame, iframe[title*="Editor"], iframe[title*="editor"]',
    );
    const bodyIframe = iframe?.contentDocument?.body;
    if (bodyIframe && bodyIframe.innerHTML.trim()) {
      return bodyIframe.innerHTML;
    }

    // 3) CKEditor 5 / Angular contenteditable do editor
    const ck = document.querySelector<HTMLElement>(
      '.ck-editor__editable[contenteditable="true"], .ck-content[contenteditable="true"], [role="textbox"][contenteditable="true"]',
    );
    if (ck && ck.innerHTML.trim()) {
      return ck.innerHTML;
    }
  } catch {
    // Fallback para conteúdo salvo via API
  }
  return null;
}

function chaveIntimacao(item: IntimacaoItemApi): string {
  if (item.idParte != null) return `parte:${item.idParte}:${item.idTipoDestinatario ?? ''}`;
  if (item.idPessoa != null) return `pessoa:${item.idPessoa}:${item.idTipoDestinatario ?? ''}`;
  return `nome:${normalizarCompacto(String(item.nome ?? ''))}:${item.idTipoDestinatario ?? ''}`;
}

function serializarMovimentosParaLancamento(
  lista: MovimentoTemporarioApi[],
): Array<{ id: number; complementos?: unknown[] }> {
  const out: Array<{ id: number; complementos?: unknown[] }> = [];
  for (const m of lista) {
    const idMov = Number(m.idEvento ?? m.id ?? 0);
    if (!idMov) continue;
    const item: { id: number; complementos?: unknown[] } = { id: idMov };
    if (Array.isArray(m.complementos) && m.complementos.length > 0) {
      item.complementos = m.complementos;
    }
    out.push(item);
  }
  return out;
}

export interface ExecutarTrocaJuizInput {
  idProcesso: number;
  tituloConclusao: string;
  proximoJuiz: ProximoJuizInfo;
  htmlEditorDom?: string | null;
  client?: PjeApiClient;
}

export interface ExecutarTrocaJuizResultado {
  idTarefaFinal: number;
  idDocNovo: number;
  movimentosRestaurados: number;
  intimacoesRestauradas: boolean;
}

/**
 * Fluxo completo de troca de magistrado na minuta:
 * 1) Captura metadados, conteúdo (DOM ou API), intimações e movimentos temporários da minuta atual.
 * 2) Cancela a conclusão atual.
 * 3) Conclui novamente para o mesmo tipo de conclusão, selecionando o novo magistrado.
 * 4) Recria a minuta restaurando conteúdo, metadados, intimações e movimentos, e salva.
 */
export async function executarTrocaDeJuizNaMinuta(
  input: ExecutarTrocaJuizInput,
): Promise<ExecutarTrocaJuizResultado> {
  const { idProcesso, tituloConclusao, proximoJuiz } = input;
  const client = input.client ?? pjeClientPadrao;
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;

  // 1) Snapshot da minuta atual (metadados + template/conteúdo + intimações + movimentos)
  let metaAntiga: MetadadosMinutaApi | null = null;
  try {
    const rMeta = await client.request<MetadadosMinutaApi>(`${base}/documentos/minuta/M/metadados`);
    if (rMeta.data && typeof rMeta.data === 'object') {
      metaAntiga = rMeta.data;
    }
  } catch {
    // Pode ainda não ter sido salva na API (rascunho apenas no editor DOM)
  }

  let topicosAntigos: TopicoMinuta[] = [];
  if (metaAntiga?.id) {
    try {
      const tmplAntigo = await obterTemplateMinuta(
        idProcesso,
        'M',
        metaAntiga.estruturaDocumento?.id,
        metaAntiga.id,
        client,
      );
      topicosAntigos = tmplAntigo.topicos ?? [];
    } catch {
      // Fallback para HTML do DOM
    }
  }

  let intimacoesAntigas: IntimacoesRespostaApi | null = null;
  let movimentosAntigos: MovimentoTemporarioApi[] = [];

  if (metaAntiga?.id) {
    const [rInt, rMov] = await Promise.all([
      client
        .request<IntimacoesRespostaApi>(`${base}/documentos/${metaAntiga.id}/intimacoes/`)
        .catch(() => null),
      client
        .request<MovimentoTemporarioApi[]>(
          `${base}/movimentos/temporario/documento/${metaAntiga.id}`,
        )
        .catch(() => null),
    ]);
    if (rInt?.data && Array.isArray(rInt.data.intimacoes)) {
      intimacoesAntigas = rInt.data;
    }
    if (Array.isArray(rMov?.data)) {
      movimentosAntigos = rMov.data;
    }
  }

  const htmlDom = input.htmlEditorDom ?? null;

  // 2) Cancelar conclusão atual
  await cancelarConclusao(idProcesso, client);

  // 3) Reconcluir para o mesmo tipo de conclusão, trocando o juiz
  const resTrans = await transitarParaDestino(
    idProcesso,
    `Conclusão ao magistrado [${tituloConclusao}]`,
    client,
    { juiz: proximoJuiz.nomeApi },
  );

  const idTarefaFinal = Number(resTrans.tarefaFinal?.idTarefa ?? 0);
  if (!idTarefaFinal) {
    throw new Error('Tarefa de elaboração não encontrada após reconcluir para o novo magistrado.');
  }

  // Se o editor estava vazio e não havia minuta salva (GET /metadados -> 204),
  // não cria rascunho vazio desnecessário — basta recarregar a nova conclusão.
  const htmlDomTemTexto = Boolean(
    htmlDom &&
      htmlDom
        .replace(/<[^>]+>/g, '')
        .replace(/\u00a0|&nbsp;/gi, ' ')
        .trim(),
  );
  if (!metaAntiga?.id && !htmlDomTemTexto) {
    return {
      idTarefaFinal,
      idDocNovo: 0,
      movimentosRestaurados: 0,
      intimacoesRestauradas: false,
    };
  }

  // 4) Restaurar metadados, conteúdo, intimações e movimentos na nova minuta
  const paramsRes = await client.request<ParametrosMinutaApi>(
    `${base}/documentos/minuta/M/parametros`,
  );
  const params = paramsRes.data ?? {};
  const estruturas = params.estruturasDocumento ?? [];
  const estruturaNova =
    estruturas.find((e) => e.id === metaAntiga?.estruturaDocumento?.id) ??
    estruturas.find((e) => e.padraoFuncionalidade) ??
    estruturas[0];

  const tipoRecurso =
    params.tiposDocumentoProcessoRecurso?.find(
      (t) => t.tipo && Number(t.tipo.id) === Number(metaAntiga?.idTipo),
    )?.tipo ??
    params.tiposDocumentoProcessoRecurso?.[0]?.tipo ?? {
      id: metaAntiga?.idTipo ?? 63,
      nomeTipoProcessoDocumento: metaAntiga?.tipo ?? tituloConclusao,
    };

  const metaPayload: Record<string, unknown> = {
    responder: true,
    estruturaDocumento: estruturaNova,
    numComentariosNaoLidos: 0,
    tipoArquivo: 'HTML',
    tipo: metaAntiga?.tipo || tipoRecurso.nomeTipoProcessoDocumento,
    anexos: Array.isArray(metaAntiga?.anexos) ? metaAntiga.anexos : [],
    idTipo: Number(metaAntiga?.idTipo ?? tipoRecurso.id),
    titulo: (metaAntiga?.titulo || tipoRecurso.nomeTipoProcessoDocumento || tituloConclusao).trim(),
    sigiloso: Boolean(metaAntiga?.sigiloso),
  };

  const metaNova = (
    await client.request<MetadadosMinutaApi>(`${base}/documentos/minuta/M/metadados`, {
      method: 'POST',
      body: metaPayload,
    })
  ).data;

  const idDocNovo = Number(metaNova?.id ?? 0);
  if (!idDocNovo) {
    throw new Error('Não foi possível criar os metadados da nova minuta.');
  }

  const tmplNovo = await obterTemplateMinuta(
    idProcesso,
    'M',
    metaNova.estruturaDocumento?.id ?? estruturaNova?.id,
    idDocNovo,
    client,
  );

  const topicosFinais: TopicoMinuta[] = tmplNovo.topicos.map((t, idx) => {
    const copia: TopicoMinuta = { ...t };
    if (!copia.somenteLeitura) {
      const antigoCorrespondente =
        topicosAntigos.find(
          (a) => !a.somenteLeitura && a.titulo && copia.titulo && a.titulo === copia.titulo,
        ) ?? topicosAntigos[idx];
      if (antigoCorrespondente?.conteudo !== undefined) {
        copia.conteudo = antigoCorrespondente.conteudo;
      } else if (copia.conteudo === undefined) {
        copia.conteudo = '';
      }
    }
    return copia;
  });

  if (topicosFinais.length === 0) {
    topicosFinais.push({
      tipo: 'TEXTO',
      titulo: 'Fundamentação',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  // Se capturamos HTML direto do editor DOM, prioriza-o no tópico editável principal
  if (htmlDom && htmlDom.trim()) {
    const alvoEditavel = topicosFinais.find((t) => !t.somenteLeitura) ?? topicosFinais[0]!;
    alvoEditavel.conteudo = htmlDom;
  }

  const putBody: Record<string, unknown> = { topicos: topicosFinais };
  const ver = tmplNovo.version !== undefined ? tmplNovo.version : metaNova.version;
  const md5 = tmplNovo.md5 || metaNova.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`${base}/documentos/minuta/${idDocNovo}`, {
    method: 'PUT',
    body: putBody,
  });

  // Restaurar intimações selecionadas
  let intimacoesRestauradas = false;
  if (intimacoesAntigas?.intimacoes && intimacoesAntigas.intimacoes.length > 0) {
    try {
      const rIntNova = await client.request<IntimacoesRespostaApi>(
        `${base}/documentos/${idDocNovo}/intimacoes/`,
      );
      const intNova = rIntNova.data;
      if (intNova && Array.isArray(intNova.intimacoes)) {
        const mapaAntigo = new Map<string, IntimacaoItemApi>();
        for (const it of intimacoesAntigas.intimacoes) {
          mapaAntigo.set(chaveIntimacao(it), it);
        }
        intNova.enviarPEC = intimacoesAntigas.enviarPEC;
        for (const it of intNova.intimacoes) {
          const prev = mapaAntigo.get(chaveIntimacao(it));
          if (!prev) continue;
          it.marcado = Boolean(prev.marcado);
          if (prev.prazo !== undefined) it.prazo = prev.prazo;
          if (prev.idTipoPrazo !== undefined) it.idTipoPrazo = prev.idTipoPrazo;
          if (prev.tipoPrazo !== undefined) it.tipoPrazo = prev.tipoPrazo;
          if (prev.meioExpedicao !== undefined) it.meioExpedicao = prev.meioExpedicao;
        }
        await client.request(`${base}/documentos/${idDocNovo}/intimacoes/`, {
          method: 'POST',
          body: intNova,
        });
        intimacoesRestauradas = true;
      }
    } catch {
      // Intimações não devem abortar a restauração principal
    }
  }

  // Restaurar movimentos temporários e complementos
  const movsParaLancar = serializarMovimentosParaLancamento(movimentosAntigos);
  let movimentosRestaurados = 0;
  if (movsParaLancar.length > 0) {
    try {
      await client.request(`/pje-comum-api/api/lancadormovimentos/${idProcesso}`, {
        method: 'POST',
        body: {
          idProcessoDocumento: idDocNovo,
          assinar: true,
          movimentos: movsParaLancar,
        },
      });
      movimentosRestaurados = movsParaLancar.length;
    } catch {
      // Mantém a minuta salva mesmo se algum movimento falhar
    }
  }

  return {
    idTarefaFinal,
    idDocNovo,
    movimentosRestaurados,
    intimacoesRestauradas,
  };
}

function localizarSpanMagistrado(): { span: HTMLSpanElement; info: InfoCabecalhoMagistrado; proximo: ProximoJuizInfo } | null {
  const spans = document.querySelectorAll<HTMLSpanElement>('span');
  for (const span of spans) {
    if (span.children.length > 0) continue;
    const texto = span.textContent ?? '';
    if (!texto.includes('-')) continue;
    const info = parseCabecalhoMagistrado(texto);
    if (!info) continue;
    const proximo = determinarProximoJuiz(info.magistradoAtual);
    if (!proximo) continue;
    return { span, info, proximo };
  }
  return null;
}

function injetarOuAtualizarBotao(): void {
  if (!ROTA_MINUTAR_RE.test(location.pathname)) {
    document.querySelector(`[${ATTR_BOTAO}]`)?.remove();
    return;
  }

  const alvo = localizarSpanMagistrado();
  if (!alvo) return;

  const { span, info, proximo } = alvo;
  const existente = span.parentElement?.querySelector<HTMLButtonElement>(`button[${ATTR_BOTAO}]`);
  const label = `⇄ Trocar Juiz (→ ${proximo.apelido})`;

  if (existente) {
    if (!existente.disabled && existente.textContent !== label) {
      existente.textContent = label;
    }
    return;
  }

  // Remove eventual botão órfão em outro container
  document.querySelectorAll(`button[${ATTR_BOTAO}]`).forEach((b) => b.remove());

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute(ATTR_BOTAO, '1');
  btn.textContent = label;
  btn.title = `Cancela conclusão, reconclui "${info.tituloConclusao}" para ${proximo.nomeApi} e preserva texto, movimentos e intimações`;
  btn.style.cssText =
    'margin-left:10px;padding:3px 10px;border-radius:14px;border:1px solid #0284c7;' +
    'background:#e0f2fe;color:#0369a1;font-size:12px;font-weight:600;cursor:pointer;' +
    'vertical-align:middle;line-height:1.4;transition:background .15s,color .15s;';

  btn.addEventListener('mouseenter', () => {
    if (!btn.disabled) {
      btn.style.background = '#0284c7';
      btn.style.color = '#ffffff';
    }
  });
  btn.addEventListener('mouseleave', () => {
    if (!btn.disabled) {
      btn.style.background = '#e0f2fe';
      btn.style.color = '#0369a1';
    }
  });

  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled) return;

    const idProcesso = extrairIdProcessoDaUrl();
    if (!idProcesso) {
      mostrarToast('Não foi possível identificar o processo na URL.', { tipo: 'erro' });
      return;
    }

    const htmlEditorDom = lerConteudoEditorDom();
    btn.disabled = true;
    btn.style.opacity = '0.7';
    btn.style.cursor = 'wait';
    btn.textContent = `⏳ Trocando para ${proximo.apelido}...`;

    try {
      const res = await executarTrocaDeJuizNaMinuta({
        idProcesso,
        tituloConclusao: info.tituloConclusao,
        proximoJuiz: proximo,
        htmlEditorDom,
        client: pjeClientPadrao,
      });

      const extras: string[] = [];
      if (res.movimentosRestaurados > 0) extras.push(`${res.movimentosRestaurados} mov.`);
      if (res.intimacoesRestauradas) extras.push('intimações');
      const sufixo = extras.length > 0 ? ` (${extras.join(' + ')} preservados)` : '';

      mostrarToast(`✅ Juiz trocado para ${proximo.apelido}${sufixo}. Recarregando minuta...`, {
        tipo: 'sucesso',
        duracaoMs: 3200,
      });

      const novaUrl = `${location.origin}/pjekz/processo/${idProcesso}/tarefa/${res.idTarefaFinal}/minutar`;
      if (location.href === novaUrl) {
        location.reload();
      } else {
        location.href = novaUrl;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      mostrarToast(`Erro ao trocar juiz: ${msg}`, { tipo: 'erro', duracaoMs: 5500 });
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.style.cursor = 'pointer';
      btn.textContent = label;
    }
  });

  span.insertAdjacentElement('afterend', btn);
}

let instalado = false;
let _obsTrocarJuiz: MutationObserver | null = null;
let _timerTrocarJuiz: ReturnType<typeof setTimeout> | null = null;
let _onNavTrocarJuiz: (() => void) | null = null;

export function ehRotaMinutarTrocarJuiz(
  pathname: string = typeof location !== 'undefined' ? location.pathname : '',
): boolean {
  return ROTA_MINUTAR_RE.test(String(pathname || ''));
}

export function pararBotaoTrocarJuizNaMinuta(): void {
  if (_timerTrocarJuiz) {
    clearTimeout(_timerTrocarJuiz);
    _timerTrocarJuiz = null;
  }
  if (_obsTrocarJuiz) {
    _obsTrocarJuiz.disconnect();
    _obsTrocarJuiz = null;
  }
  if (_onNavTrocarJuiz && typeof window !== 'undefined') {
    window.removeEventListener('popstate', _onNavTrocarJuiz);
    window.removeEventListener('hashchange', _onNavTrocarJuiz);
    _onNavTrocarJuiz = null;
  }
  instalado = false;
}

export function iniciarBotaoTrocarJuizNaMinuta(): void {
  if (typeof document === 'undefined' || !ehRotaMinutarTrocarJuiz()) return;
  if (instalado) return;
  instalado = true;

  const agendar = (): void => {
    if (_timerTrocarJuiz) return;
    _timerTrocarJuiz = setTimeout(() => {
      _timerTrocarJuiz = null;
      if (ehRotaMinutarTrocarJuiz()) {
        injetarOuAtualizarBotao();
      }
    }, 250);
  };

  injetarOuAtualizarBotao();

  const alvoObs =
    document.querySelector('pje-cabecalho-processo, pje-tarefa-minutar, mat-card-header, main') ??
    document.body ??
    document.documentElement;
  if (typeof MutationObserver !== 'undefined' && alvoObs) {
    _obsTrocarJuiz = new MutationObserver(() => {
      if (ehRotaMinutarTrocarJuiz()) {
        agendar();
      }
    });
    _obsTrocarJuiz.observe(alvoObs, {
      childList: true,
      subtree: true,
    });
  }

  _onNavTrocarJuiz = agendar;
  window.addEventListener('popstate', _onNavTrocarJuiz);
  window.addEventListener('hashchange', _onNavTrocarJuiz);
}
