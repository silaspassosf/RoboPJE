import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { transitarParaDestino, type ResultadoTransicaoDestino } from '@/pje-api/movimentos';
import { extrairLista, normalizarCompacto } from '@/pje-api/processo';
import {
  aguardarAssinatura,
  criarSinalizadorAutoAssinatura,
  type OpcoesAutoAssinatura,
} from '../assinatura-espera';
import { listarMinutasTemporariasProcesso } from './ato-agrupado';
import type { MinutaTemporariaApi } from './tipos';

// ── Movimentação pós-assinatura em /comunicacoesprocessuais/minutas ──

export const CHAVE_MOV_POS_ASSINATURA_PEC_PREFIX = 'robopje_pec_mov_pos_assinatura_v1_';
const TTL_MOV_POS_ASSINATURA_MS = 30 * 60 * 1000;

export interface PendenciaMovimentoPosAssinaturaPec {
  idProcesso: number;
  destino: string;
  nomeAcao?: string;
  quantidadeMinutas?: number;
  ts: number;
}

export interface OpcoesListenerMovimentoPosAssinaturaPec {
  idProcesso: number;
  client?: PjeApiClient;
  doc?: Document;
  intervaloMs?: number;
  timeoutMs?: number;
  atrasoPosAssinaturaMs?: number;
  maxTentativasMovimento?: number;
  intervaloRetryMs?: number;
  onAguardando?: (pendencia: PendenciaMovimentoPosAssinaturaPec) => void;
  onMovido?: (
    resultado: ResultadoTransicaoDestino,
    pendencia: PendenciaMovimentoPosAssinaturaPec,
  ) => void;
  onErro?: (mensagem: string, pendencia: PendenciaMovimentoPosAssinaturaPec) => void;
}

let pararListenerMovPosAssinaturaAtual: (() => void) | null = null;

export function ehDestinoAguardandoPrazo(destino: string): boolean {
  const base = normalizarCompacto(String(destino ?? '').replace(/\[.*?\]/g, ''));
  return (
    base === 'aguardando prazo' ||
    base.includes('aguardando prazo') ||
    base === 'ag pz' ||
    base === 'ag pz-'
  );
}

function chaveMovPosAssinatura(idProcesso: number | string): string {
  return `${CHAVE_MOV_POS_ASSINATURA_PEC_PREFIX}${Number(idProcesso)}`;
}

function parsePendenciaMovPosAssinatura(
  bruto: unknown,
  idProcessoEsperado: number,
): PendenciaMovimentoPosAssinaturaPec | null {
  if (!bruto) return null;
  try {
    const obj = (
      typeof bruto === 'string' ? JSON.parse(bruto) : bruto
    ) as Partial<PendenciaMovimentoPosAssinaturaPec>;
    const pid = Number(obj.idProcesso);
    const ts = Number(obj.ts);
    const destino = typeof obj.destino === 'string' ? obj.destino.trim() : '';
    if (
      pid === Number(idProcessoEsperado) &&
      destino.length > 0 &&
      Number.isFinite(ts) &&
      ts > 0 &&
      Date.now() - ts <= TTL_MOV_POS_ASSINATURA_MS
    ) {
      return {
        idProcesso: pid,
        destino,
        nomeAcao: typeof obj.nomeAcao === 'string' ? obj.nomeAcao : undefined,
        quantidadeMinutas:
          typeof obj.quantidadeMinutas === 'number' ? obj.quantidadeMinutas : undefined,
        ts,
      };
    }
  } catch {
    // JSON inválido
  }
  return null;
}

export function agendarMovimentoPosAssinaturaPec(
  pendencia: Omit<PendenciaMovimentoPosAssinaturaPec, 'ts'>,
): PendenciaMovimentoPosAssinaturaPec {
  const pid = Number(pendencia.idProcesso);
  const registro: PendenciaMovimentoPosAssinaturaPec = {
    idProcesso: pid,
    destino: String(pendencia.destino ?? '').trim(),
    nomeAcao: pendencia.nomeAcao,
    quantidadeMinutas: pendencia.quantidadeMinutas,
    ts: Date.now(),
  };
  if (!Number.isFinite(pid) || pid <= 0 || !registro.destino) return registro;

  const chave = chaveMovPosAssinatura(pid);
  const json = JSON.stringify(registro);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(chave, json);
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.setItem(chave, json);
  } catch {
    // ignora
  }
  return registro;
}

export function limparMovimentoPosAssinaturaPec(idProcesso: number | string): void {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return;
  const chave = chaveMovPosAssinatura(pid);
  try {
    const g = globalThis as unknown as { GM_setValue?: (k: string, v: string) => void };
    if (typeof g.GM_setValue === 'function') g.GM_setValue(chave, '');
  } catch {
    // ignora
  }
  try {
    globalThis.localStorage?.removeItem(chave);
  } catch {
    // ignora
  }
}

export function obterMovimentoPosAssinaturaPec(
  idProcesso: number | string,
): PendenciaMovimentoPosAssinaturaPec | null {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) return null;
  const chave = chaveMovPosAssinatura(pid);

  try {
    const g = globalThis as unknown as { GM_getValue?: (k: string, fb?: unknown) => unknown };
    if (typeof g.GM_getValue === 'function') {
      const val = g.GM_getValue(chave, null);
      const parsed = parsePendenciaMovPosAssinatura(val, pid);
      if (parsed) return parsed;
    }
  } catch {
    // ignora
  }

  try {
    const raw = globalThis.localStorage?.getItem(chave);
    const parsed = parsePendenciaMovPosAssinatura(raw, pid);
    if (parsed) return parsed;
    if (raw) {
      limparMovimentoPosAssinaturaPec(pid);
    }
  } catch {
    // ignora
  }

  return null;
}

const TERMOS_ERRO_SNACKBAR_PEC = [
  'erro',
  'falha',
  'nao foi possivel',
  'invalido',
  'invalida',
  'cancelad',
  'negad',
  'recusad',
  'obrigatori',
];

function contemTermoErroSnackbar(textoNorm: string): boolean {
  return TERMOS_ERRO_SNACKBAR_PEC.some((t) => textoNorm.includes(t));
}

export function ehSnackbarAssinaturaPecSucesso(texto: string): boolean {
  const n = normalizarCompacto(texto);
  if (!n || contemTermoErroSnackbar(n)) return false;
  return (
    n.includes('assinad') &&
    (n.includes('sucesso') || n.includes('expedid') || n.includes('concluid') || n.includes('enviad'))
  );
}

export function ehBotaoAssinarMinutasPec(el: Element | null): boolean {
  if (!el) return false;
  const btn = el.closest('button') as HTMLButtonElement | null;
  if (!btn || btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
  if (btn.classList.contains('botao-detalhe')) return false;
  if ((btn.getAttribute('accesskey') ?? '').toLowerCase() === 't') return false;
  if (btn.closest('pje-cabecalho-processo, header, nav')) return false;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  if (!txt) return false;
  if (
    txt.includes('abre a tarefa') ||
    txt.includes('abrir tarefa') ||
    txt.includes('cancelar') ||
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('limpar')
  ) {
    return false;
  }
  return (
    txt.includes('assinar ato') ||
    txt.includes('enviar para assinatura') ||
    txt.includes('assinar documento') ||
    txt === 'assinar' ||
    (txt.includes('assinar') &&
      Boolean(btn.closest('pje-pec-tabela-destinatarios, pje-assinador')))
  );
}

export const CHAVE_AUTO_ASSINAR_PEC = 'robopje_auto_assinar_pec_v1';

const sinalAutoAssinarPec = criarSinalizadorAutoAssinatura(CHAVE_AUTO_ASSINAR_PEC);

export function marcarAutoAssinaturaPec(idProcesso: number): void {
  sinalAutoAssinarPec.marcar(idProcesso);
}

export function consumirAutoAssinaturaPec(
  idProcesso: number,
  search: string = typeof location !== 'undefined' ? location.search : '',
): boolean {
  return sinalAutoAssinarPec.consumir(idProcesso, search);
}

export function localizarBotaoAssinarMinutasPec(doc: Document = document): HTMLButtonElement | null {
  const seletores = [
    'pje-assinador button:not([disabled])',
    'button[aria-label*="Assinar ato"]:not([disabled])',
    'button[mattooltip*="Assinar ato"]:not([disabled])',
    'button[aria-label*="Enviar para assinatura"]:not([disabled])',
    'button[aria-label*="Assinar"]:not([disabled])',
  ];
  for (const sel of seletores) {
    const candidatos = Array.from(doc.querySelectorAll<HTMLButtonElement>(sel));
    for (const btn of candidatos) {
      if (ehBotaoAssinarMinutasPec(btn)) {
        return btn;
      }
    }
  }
  const botoes = Array.from(doc.querySelectorAll<HTMLButtonElement>('button'));
  for (const b of botoes) {
    if (ehBotaoAssinarMinutasPec(b)) {
      return b;
    }
  }
  return null;
}

/**
 * Quando a tela `/comunicacoesprocessuais/minutas` abre com assinatura solicitada
 * (`?robopje_assinar=1` ou sinal `marcarAutoAssinaturaPec`), aguarda o botão de assinatura
 * ficar habilitado e dispara o clique automaticamente.
 */
export interface ResultadoAssinarMinutasApi {
  ok: boolean;
  quantidade: number;
  idsDocumentos: number[];
  motivo?: string;
}

/**
 * Tenta assinar diretamente via API (`/pje-comum-api/api/assinaturas2/certificadotribunal`)
 * as minutas de comunicação pendentes do processo, reutilizando a validação já ativa na sessão
 * (`otpPersistido: true`) sem precisar abrir a aba `/comunicacoesprocessuais/minutas`.
 */
export async function assinarMinutasComunicacaoApi(
  idProcesso: number,
  opts: {
    client?: PjeApiClient;
    idsDocumentos?: number[];
  } = {},
): Promise<ResultadoAssinarMinutasApi> {
  const client = opts.client ?? pjeClientPadrao;
  const pid = Number(idProcesso);
  if (!pid) {
    return { ok: false, quantidade: 0, idsDocumentos: [], motivo: 'idProcesso inválido' };
  }

  try {
    let minutas = await listarMinutasTemporariasProcesso(pid, client);
    if (minutas.length === 0) {
      try {
        const resTarefa = await client.request<unknown>(
          '/pje-comum-api/api/comunicacoesprocessuais/minutas/',
          {
            params: {
              idProcesso: String(pid),
              temporario: 'true',
              origemExpedientes: ['TAREFA'],
            },
          },
        );
        minutas = extrairLista<MinutaTemporariaApi>(resTarefa.data);
      } catch {
        // segue com lista vazia
      }
    }

    const docsPrincipais: Array<{
      idProcesso: number;
      idProcessoDocumento: number;
      anexos: Array<{ idProcesso: number; idProcessoDocumento: number }>;
      associados: unknown[];
    }> = [];
    const vistos = new Set<number>();

    for (const m of minutas) {
      const idDoc = Number(m.documentoProcessualPDF?.id ?? 0);
      if (!idDoc || vistos.has(idDoc)) continue;
      vistos.add(idDoc);
      const anexos = Array.isArray(m.anexosPdf)
        ? m.anexosPdf
            .map((a) => {
              const rec = a as { id?: number; idProcessoDocumento?: number } | null;
              return Number(rec?.id ?? rec?.idProcessoDocumento ?? 0);
            })
            .filter((n) => n > 0)
            .map((idAx) => ({ idProcesso: pid, idProcessoDocumento: idAx }))
        : [];
      docsPrincipais.push({
        idProcesso: pid,
        idProcessoDocumento: idDoc,
        anexos,
        associados: [],
      });
    }

    if (docsPrincipais.length === 0 && Array.isArray(opts.idsDocumentos)) {
      for (const rawId of opts.idsDocumentos) {
        const idDoc = Number(rawId ?? 0);
        if (!idDoc || vistos.has(idDoc)) continue;
        vistos.add(idDoc);
        docsPrincipais.push({
          idProcesso: pid,
          idProcessoDocumento: idDoc,
          anexos: [],
          associados: [],
        });
      }
    }

    if (docsPrincipais.length === 0) {
      return {
        ok: false,
        quantidade: 0,
        idsDocumentos: [],
        motivo: 'Nenhuma minuta temporária encontrada para assinar via API.',
      };
    }

    const res = await client.request<{
      sucesso?: boolean;
      mensagem?: string;
      processos?: Array<{ mensagemDeErro?: string | null }>;
    }>('/pje-comum-api/api/assinaturas2/certificadotribunal', {
      method: 'POST',
      params: {
        modoExecucao: 'SEQUENCIAL',
        esperarAssinaturas: 'true',
      },
      body: {
        processos: [
          {
            idProcesso: pid,
            documentosPrincipais: docsPrincipais,
            nomeRecurso: 'page:processo-comunicacao-processual',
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
    if (data?.sucesso === true && !erroProc) {
      return {
        ok: true,
        quantidade: docsPrincipais.length,
        idsDocumentos: docsPrincipais.map((d) => d.idProcessoDocumento),
      };
    }

    return {
      ok: false,
      quantidade: 0,
      idsDocumentos: docsPrincipais.map((d) => d.idProcessoDocumento),
      motivo: erroProc || data?.mensagem || 'Assinatura via certificado do tribunal não confirmada.',
    };
  } catch (err) {
    return {
      ok: false,
      quantidade: 0,
      idsDocumentos: [],
      motivo: err instanceof Error ? err.message : String(err),
    };
  }
}

export function iniciarAutoAssinaturaPecNaPagina(opts: OpcoesAutoAssinatura): () => void {
  const doc = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!doc) return () => {};
  if (!consumirAutoAssinaturaPec(opts.idProcesso, opts.search)) {
    return () => {};
  }

  return aguardarAssinatura(doc, opts, {
    atrasoCliqueMs: 450,
    timeoutMs: 20_000,
    pronto: (doc) => contarLinhasExpedientesMinutas(doc) > 0,
    localizar: localizarBotaoAssinarMinutasPec,
    confirmar: (doc) =>
      domMostraListaExpedientesVazia(doc) || inspecionarSnackbarsMinutas(doc).sucessoAssinatura,
  });
}

function ehBotaoExclusaoMinutasPec(el: Element | null): boolean {
  if (!el) return false;
  const btn = el.closest('button') as HTMLButtonElement | null;
  if (!btn) return false;
  const txt = normalizarCompacto(
    `${btn.getAttribute('aria-label') ?? ''} ${btn.getAttribute('mattooltip') ?? ''} ${btn.textContent ?? ''}`,
  );
  return (
    txt.includes('excluir') ||
    txt.includes('remover') ||
    txt.includes('apagar') ||
    txt.includes('lixeira') ||
    txt.includes('limpar')
  );
}

function contarLinhasExpedientesMinutas(doc: Document): number {
  const linhasDrag = doc.querySelectorAll('tbody.cdk-drop-list tr.cdk-drag');
  if (linhasDrag.length > 0) return linhasDrag.length;
  return doc.querySelectorAll('pje-pec-tabela-destinatarios tbody tr').length;
}

function domMostraListaExpedientesVazia(doc: Document): boolean {
  const spans = Array.from(doc.querySelectorAll('span, p, div'));
  for (const el of spans) {
    if (el.children.length > 0) continue;
    const txt = normalizarCompacto(el.textContent ?? '');
    if (txt.includes('nao ha expedientes sendo confeccionados')) {
      return true;
    }
  }
  return false;
}

function inspecionarSnackbarsMinutas(doc: Document): {
  sucessoAssinatura: boolean;
  erro: boolean;
} {
  const nos = Array.from(
    doc.querySelectorAll(
      'snack-bar-container, simple-snack-bar, mat-snack-bar-container, .mat-mdc-snack-bar-container, [role="status"]',
    ),
  );
  let sucessoAssinatura = false;
  let erro = false;
  for (const no of nos) {
    const txt = (no.textContent ?? '').trim();
    if (!txt) continue;
    const norm = normalizarCompacto(txt);
    if (contemTermoErroSnackbar(norm)) {
      erro = true;
    } else if (ehSnackbarAssinaturaPecSucesso(txt)) {
      sucessoAssinatura = true;
    }
  }
  return { sucessoAssinatura, erro };
}

export function pararListenerMovimentoPosAssinaturaPec(): void {
  if (pararListenerMovPosAssinaturaAtual) {
    const fn = pararListenerMovPosAssinaturaAtual;
    pararListenerMovPosAssinaturaAtual = null;
    fn();
  }
}

/**
 * Ativa listener na aba `/comunicacoesprocessuais/minutas` para detectar a assinatura efetiva
 * da comunicação PEC e somente então executar a movimentação vinculada (ex.: "Aguardando Prazo").
 */
export function iniciarListenerMovimentoPosAssinaturaPec(
  opts: OpcoesListenerMovimentoPosAssinaturaPec,
): () => void {
  pararListenerMovimentoPosAssinaturaPec();

  const docRaw = opts.doc ?? (typeof document !== 'undefined' ? document : null);
  if (!docRaw) return () => {};
  const doc: Document = docRaw;

  const pendenciaRaw = obterMovimentoPosAssinaturaPec(opts.idProcesso);
  if (!pendenciaRaw) return () => {};
  const pendencia: PendenciaMovimentoPosAssinaturaPec = pendenciaRaw;

  const client = opts.client ?? pjeClientPadrao;
  const intervaloMs = opts.intervaloMs ?? 600;
  const timeoutMs = opts.timeoutMs ?? TTL_MOV_POS_ASSINATURA_MS;
  const atrasoPosAssinaturaMs = opts.atrasoPosAssinaturaMs ?? 500;
  const maxTentativasMovimento = Math.max(1, opts.maxTentativasMovimento ?? 4);
  const intervaloRetryMs = opts.intervaloRetryMs ?? 1200;

  let encerrado = false;
  let disparado = false;
  let assinaturaIniciada = false;
  let tinhaExpedientesNaTabela = contarLinhasExpedientesMinutas(doc) > 0;
  let linhasAoIniciarAssinatura = 0;

  let observer: MutationObserver | null = null;
  let intervalo: ReturnType<typeof setInterval> | null = null;
  let timerTimeout: ReturnType<typeof setTimeout> | null = null;

  const limparRecursos = () => {
    encerrado = true;
    if (intervalo) {
      clearInterval(intervalo);
      intervalo = null;
    }
    if (timerTimeout) {
      clearTimeout(timerTimeout);
      timerTimeout = null;
    }
    observer?.disconnect();
    observer = null;
    doc.removeEventListener('click', onDocClick, true);
    if (pararListenerMovPosAssinaturaAtual === limparRecursos) {
      pararListenerMovPosAssinaturaAtual = null;
    }
  };

  async function executarMovimentoAposAssinatura(): Promise<void> {
    if (disparado) return;
    disparado = true;
    limparRecursos();

    const pendAtual = obterMovimentoPosAssinaturaPec(opts.idProcesso) ?? pendencia;
    if (atrasoPosAssinaturaMs > 0) {
      await new Promise((r) => setTimeout(r, atrasoPosAssinaturaMs));
    }

    let ultimoErro = '';
    for (let tent = 1; tent <= maxTentativasMovimento; tent++) {
      try {
        const res = await transitarParaDestino(pendAtual.idProcesso, pendAtual.destino, client);
        limparMovimentoPosAssinaturaPec(pendAtual.idProcesso);
        opts.onMovido?.(res, pendAtual);
        return;
      } catch (err) {
        ultimoErro = err instanceof Error ? err.message : String(err);
        const ehTransitorio = normalizarCompacto(ultimoErro).includes('nao disponivel');
        if (!ehTransitorio || tent >= maxTentativasMovimento) {
          break;
        }
        if (intervaloRetryMs > 0) {
          await new Promise((r) => setTimeout(r, intervaloRetryMs));
        }
      }
    }

    limparMovimentoPosAssinaturaPec(pendAtual.idProcesso);
    opts.onErro?.(ultimoErro || 'Falha ao executar movimentação após assinatura.', pendAtual);
  }

  function verificarAssinaturaConcluida(): void {
    if (encerrado || disparado) return;

    const linhasAtuais = contarLinhasExpedientesMinutas(doc);
    if (linhasAtuais > 0) {
      tinhaExpedientesNaTabela = true;
    }

    const snacks = inspecionarSnackbarsMinutas(doc);
    if (snacks.erro) {
      assinaturaIniciada = false;
      return;
    }

    if (snacks.sucessoAssinatura) {
      void executarMovimentoAposAssinatura();
      return;
    }

    if (assinaturaIniciada) {
      const listaVazia =
        domMostraListaExpedientesVazia(doc) ||
        (tinhaExpedientesNaTabela && linhasAtuais === 0);
      const linhasReduziram =
        linhasAoIniciarAssinatura > 0 && linhasAtuais < linhasAoIniciarAssinatura;
      if (listaVazia || linhasReduziram) {
        void executarMovimentoAposAssinatura();
      }
    }
  }

  function onDocClick(ev: Event): void {
    if (encerrado || disparado) return;
    const target = ev.target instanceof Element ? ev.target : null;
    if (!target) return;
    if (ehBotaoExclusaoMinutasPec(target)) {
      assinaturaIniciada = false;
      return;
    }
    if (ehBotaoAssinarMinutasPec(target)) {
      assinaturaIniciada = true;
      linhasAoIniciarAssinatura = contarLinhasExpedientesMinutas(doc);
      if (linhasAoIniciarAssinatura > 0) {
        tinhaExpedientesNaTabela = true;
      }
    }
  }

  doc.addEventListener('click', onDocClick, true);
  if (typeof MutationObserver !== 'undefined' && doc.body) {
    observer = new MutationObserver(verificarAssinaturaConcluida);
    observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
  }
  if (intervaloMs > 0) {
    intervalo = setInterval(verificarAssinaturaConcluida, intervaloMs);
  }
  if (timeoutMs > 0) {
    timerTimeout = setTimeout(() => {
      if (!encerrado) {
        limparRecursos();
      }
    }, timeoutMs);
  }

  pararListenerMovPosAssinaturaAtual = limparRecursos;
  opts.onAguardando?.(pendencia);
  verificarAssinaturaConcluida();
  return limparRecursos;
}
