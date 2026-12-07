import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { resolverSlotModulo } from '@/core/config/vinculos-modulos';
import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { storage, type StorageAdapter } from '@/core/storage/store';
import { executarAnexarHtml, type AnexarResultado } from '@/pje-api/anexar';
import { criarAtividadeGigsSemPrazo } from '@/pje-api/gigs';
import {
  ConfigAcaoPipeline,
  executarPipelineOndas,
  montarCatalogoPipeline,
} from '@/pje-api/pipeline';
import { AUD_DADOS_ORIGINAIS, ItemAudOriginal, PerfilAudOriginal } from './aud-dados-padrao';
import { DadosPeritoAud, sanitizarHtmlAud } from './aud-helpers';

export const CHAVE_AUD_CONFIG = 'robopje_aud_tempo_real_cfg_v1';
export const CHAVE_AUD_JULG_SEQ = 'robopje_aud_julgamento_seq_v1';
export const CHAVE_AUD_JULG_DATA = 'robopje_aud_julgamento_data_v1';
export const CHAVE_AUD_DATAS_SESSAO = 'robopje_aud_datas_sessao_v1';
export const CHAVE_AUD_GRAV_SEQ = 'robopje_aud_gravacao_seq_v1';
export const CHAVE_AUD_GRAV_DATA = 'robopje_aud_gravacao_data_v1';
export const PREFIXO_GIGS_ATA = 'xs cumprimento ATA - ';

const RE_CNJ = /\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/;

export type GrupoItemAud = 'base' | 'termos' | 'peritos' | 'acordo' | 'encerramento' | 'extras';

export interface ItemTextoAud {
  id: string;
  titulo: string;
  html: string;
  grupo: GrupoItemAud;
  cor?: string;
}

export interface PerfilAud {
  id: string;
  titulo: string;
  /** Dias da semana (0=Dom..6=Sáb) em que este perfil é pré-selecionado automaticamente. */
  diasAuto?: number[];
  itens: ItemTextoAud[];
}

export interface ConfigAudTempoReal {
  versao: 1;
  /** Versão do catálogo de textos padrão (2 = catálogo completo do painel original). */
  itensVersao?: number;
  offsetEncerramentoMin: number;
  horaInicioJulgamentoMin: number;
  passoJulgamentoMin: number;
  perfis: PerfilAud[];
  /** Dados bancários de peritos importados localmente (não versionados no repo). */
  peritos?: Record<string, DadosPeritoAud>;
  /** Template HTML de honorários periciais. */
  templateHonorarios?: string;
}

export interface PreparoInsercaoAud {
  htmlFinal: string;
  usouJulgamento: boolean;
  dataJulgamento: string | null;
  horaJulgamentoPrevista: string | null;
}

/**
 * Hora de encerramento: hora atual + offsetMinutos (padrão 12 min), formato HH:MM.
 */
export function calcularHoraEncerramento(
  agoraMs: number = Date.now(),
  offsetMinutos = 12,
): string {
  const d = new Date(agoraMs + offsetMinutos * 60_000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function expandirEncerramento(
  html: string,
  agoraMs: number = Date.now(),
  offsetMinutos = 12,
): string {
  const texto = String(html ?? '');
  const hora = calcularHoraEncerramento(agoraMs, offsetMinutos);
  return texto
    .split('%HEC%')
    .join(hora)
    .replace(/Audiência encerrada às\s*\./gi, `Audiência encerrada às ${hora}.`)
    .replace(/Audiência encerrada às\s*(?=<|$)/gi, `Audiência encerrada às ${hora}.`);
}

/**
 * Segunda sexta-feira seguinte à data base (nunca o próprio dia), formato DD/MM/AAAA.
 */
export function calcularSegundaSextaSeguinte(baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getTime());
  d.setHours(0, 0, 0, 0);
  const ateSexta = ((5 - d.getDay() + 7) % 7) || 7;
  d.setDate(d.getDate() + ateSexta + 7);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function formatarMinutosHoraAud(totalMinutos: number): string {
  const clamped = Math.max(0, Math.floor(totalMinutos));
  const hh = String(Math.floor(clamped / 60) % 24).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}h${mm}`;
}

export function formatarDataIsoParaBr(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim());
  if (!m) return null;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatarDataBrParaIso(br: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(br ?? '').trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function extrairNumeroProcessoDoTexto(texto: string): string | null {
  const m = RE_CNJ.exec(String(texto ?? ''));
  return m ? m[0] : null;
}

/**
 * Converte origin do domínio /aud (`https://aud.trt2.jus.br`) para o origin PJe correspondente
 * (`https://pje.trt2.jus.br`), mantendo intacto se já estiver em `https://pje*.jus.br`.
 */
export function derivarOriginPje(originAtual: string): string {
  try {
    const u = new URL(originAtual);
    if (u.protocol !== 'https:') return 'https://pje.trt2.jus.br';
    const h = u.hostname.toLowerCase();
    if (h.startsWith('aud.')) {
      return `https://pje.${h.slice(4)}`;
    }
    return u.origin;
  } catch {
    return 'https://pje.trt2.jus.br';
  }
}

export async function resolverIdProcessoPorCnjAud(
  numeroCnj: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<number | null> {
  const limpo = extrairNumeroProcessoDoTexto(numeroCnj);
  if (!limpo) return null;

  try {
    const r = await client.request<unknown>('/pje-comum-api/api/processos', {
      params: { numero: limpo },
    });
    const d = r.data;
    if (Array.isArray(d) && d[0] && typeof d[0] === 'object' && 'id' in d[0]) {
      return Number((d[0] as { id: number }).id) || null;
    }
    if (d && typeof d === 'object' && 'id' in d) {
      return Number((d as { id: number }).id) || null;
    }
    if (d && typeof d === 'object' && 'resultado' in d && Array.isArray((d as { resultado: unknown[] }).resultado)) {
      const first = (d as { resultado: Array<{ id?: number }> }).resultado[0];
      if (first?.id) return Number(first.id) || null;
    }
  } catch {
    // tenta fallback
  }

  try {
    const r2 = await client.request<unknown>('/pje-comum-api/api/agrupamentotarefas/processos', {
      params: { numero: limpo },
    });
    const d2 = r2.data;
    const lista = Array.isArray(d2)
      ? d2
      : d2 && typeof d2 === 'object' && 'resultado' in d2 && Array.isArray((d2 as { resultado: unknown[] }).resultado)
        ? (d2 as { resultado: unknown[] }).resultado
        : [];
    const first = lista[0] as { id?: number; idProcesso?: number } | undefined;
    const id = first?.id ?? first?.idProcesso;
    if (id) return Number(id) || null;
  } catch {
    // sem resultado
  }

  return null;
}

/**
 * Monta a observação padronizada do GIGS de audiência:
 * sempre prefixado por `xs cumprimento ATA - ` + texto preenchido.
 */
export function montarObservacaoGigsAta(complemento: string): string {
  const txt = String(complemento ?? '').trim();
  if (!txt) return 'xs cumprimento ATA';
  if (normalizarTexto(txt).startsWith('xs cumprimento ata')) {
    return txt;
  }
  return `${PREFIXO_GIGS_ATA}${txt}`;
}

export async function criarGigsAtaSemPrazoPorCnj(opts: {
  numeroCnj: string;
  complemento: string;
  client?: PjeApiClient;
}): Promise<{ idProcesso: number; observacao: string; resposta: unknown }> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = await resolverIdProcessoPorCnjAud(opts.numeroCnj, client);
  if (!idProcesso) {
    throw new Error(`Não foi possível localizar o processo ${opts.numeroCnj} no PJe.`);
  }
  const observacao = montarObservacaoGigsAta(opts.complemento);
  const resposta = await criarAtividadeGigsSemPrazo({ idProcesso, observacao }, client);
  return { idProcesso, observacao, resposta };
}

export function dataHojeIsoLocal(baseDate: Date = new Date()): string {
  const y = baseDate.getFullYear();
  const m = String(baseDate.getMonth() + 1).padStart(2, '0');
  const d = String(baseDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Contador diário transacional para o botão `Gravação (n)` no `/aud`:
 * começa em 1 a cada dia de execução e sobe +1 após cada acionamento confirmado.
 */
export class GerenciadorSequenciaGravacao {
  private readonly store: StorageAdapter;

  constructor(store: StorageAdapter = storage) {
    this.store = store;
  }

  preverProximoNumero(diaIso: string = dataHojeIsoLocal()): number {
    const diaSalvo = this.store.get<string>(CHAVE_AUD_GRAV_DATA, '');
    if (diaSalvo !== diaIso) return 1;
    const atual = Number(this.store.get<number>(CHAVE_AUD_GRAV_SEQ, 1));
    return Number.isFinite(atual) && atual >= 1 ? Math.floor(atual) : 1;
  }

  confirmarConsumo(diaIso: string = dataHojeIsoLocal()): number {
    const usado = this.preverProximoNumero(diaIso);
    this.store.set(CHAVE_AUD_GRAV_DATA, diaIso);
    this.store.set(CHAVE_AUD_GRAV_SEQ, usado + 1);
    return usado;
  }

  resetar(diaIso: string = dataHojeIsoLocal()): void {
    this.store.set(CHAVE_AUD_GRAV_DATA, diaIso);
    this.store.set(CHAVE_AUD_GRAV_SEQ, 1);
  }
}

export function montarObservacaoGigsGravacao(numero: number): string {
  return `xs cumprimento ata - Gravação (${numero})`;
}

export function encontrarBotaoCartaNoCatalogo(
  grupos: readonly GrupoAcoes[] = carregarCatalogoUsuario(),
): AcaoBotaoItem | null {
  const resSlot = resolverSlotModulo('aud_carta', grupos);
  if (resSlot.status === 'desativado') return null;
  if (resSlot.acao) return resSlot.acao;

  const acoesDe = (g: GrupoAcoes | undefined): AcaoBotaoItem[] =>
    (g?.itens ?? []).filter((it): it is AcaoBotaoItem => it.tipo === 'acao');
  const achar = (acoes: readonly AcaoBotaoItem[]): AcaoBotaoItem | null =>
    acoes.find((it) => it.id === 'anexar_carta') ??
    acoes.find((it) => normalizarTexto(it.nome) === 'carta') ??
    null;

  const naAbaAnexar = achar(acoesDe(grupos.find((g) => g.id === 'anexar')));
  if (naAbaAnexar) return naAbaAnexar;
  for (const g of grupos) {
    const achado = achar(acoesDe(g));
    if (achado) return achado;
  }
  return null;
}

/**
 * Executa silenciosamente a juntada via API do resultado compilado do eCarta,
 * usando o botão vinculado ao slot `aud_carta` no catálogo do usuário.
 */
export async function juntarResultadoCartaViaApi(opts: {
  idProcesso: number;
  htmlJuntada: string;
  catalogo?: readonly GrupoAcoes[];
  client?: PjeApiClient;
}): Promise<AnexarResultado> {
  const client = opts.client ?? pjeClientPadrao;
  const catalogoGrupos = opts.catalogo ?? carregarCatalogoUsuario();
  const resSlot = resolverSlotModulo('aud_carta', catalogoGrupos);
  if (resSlot.status === 'desativado') {
    throw new Error('Ação "Botão de Carta (AUD)" está desativada em ⚙️ Botões AUD.');
  }
  const btnCarta = encontrarBotaoCartaNoCatalogo(catalogoGrupos);
  if (!btnCarta) {
    throw new Error(
      'Botão de Carta não vinculado no catálogo. Abra ⚙️ Botões AUD para escolher qual botão usar.',
    );
  }
  const p = (btnCarta.payload ?? {}) as Record<string, unknown>;

  return executarAnexarHtml(
    {
      idProcesso: opts.idProcesso,
      tipo: typeof p.tipo === 'string' && p.tipo.trim() ? p.tipo : 'certidão',
      descricao:
        typeof p.descricao === 'string' && p.descricao.trim()
          ? p.descricao.trim()
          : 'Rastreamentos E-Carta',
      sigilo: (p.sigilo as string | boolean | undefined) ?? 'não',
      modelo: typeof p.modelo === 'string' ? p.modelo : '',
      assinar: (p.assinar as string | boolean | undefined) ?? 'não',
      htmlConteudo: opts.htmlJuntada,
      abrirAba: false,
    },
    client,
  );
}

export function encontrarBotaoGravacaoNoCatalogo(
  grupos: readonly GrupoAcoes[] = carregarCatalogoUsuario(),
): AcaoBotaoItem | null {
  const resSlot = resolverSlotModulo('aud_gravacao', grupos);
  if (resSlot.status === 'desativado') return null;
  if (resSlot.acao) return resSlot.acao;

  const acoesDe = (g: GrupoAcoes | undefined): AcaoBotaoItem[] =>
    (g?.itens ?? []).filter((it): it is AcaoBotaoItem => it.tipo === 'acao');
  const achar = (acoes: readonly AcaoBotaoItem[]): AcaoBotaoItem | null => {
    const exato = acoes.find((it) => normalizarTexto(it.nome) === 'gravacao');
    if (exato) return exato;
    // Tolera nomes como "Gravação (n)", "Gravação - link da audiência" etc.
    return acoes.find((it) => normalizarTexto(it.nome).startsWith('gravacao')) ?? null;
  };

  // Preferência: aba Anexar; depois qualquer aba do catálogo.
  const naAbaAnexar = achar(acoesDe(grupos.find((g) => g.id === 'anexar')));
  if (naAbaAnexar) return naAbaAnexar;
  for (const g of grupos) {
    const achado = achar(acoesDe(g));
    if (achado) return achado;
  }
  return null;
}

export interface ResultadoGravacaoAta {
  idProcesso: number;
  numeroGravacao: number;
  observacaoGigs: string;
  juntadaExecutada: boolean;
  avisoJuntada?: string;
  /** Nomes dos vínculos encadeados do botão "Gravação" executados após a juntada. */
  vinculosExecutados?: string[];
  /** Quem executou: o botão do robô (catálogo) ou o motor local (fallback API). */
  origem?: 'botao-catalogo' | 'motor-api';
}

export interface ContextoAcaoGravacao {
  idProcesso: number;
  numeroGravacao: number;
  observacaoGigs: string;
  acao: AcaoBotaoItem;
}

/**
 * Fluxo do botão `Gravação (n)` no `/aud`.
 *
 * Preferencial: chama a execução do botão **"Gravação" já existente no robô/catálogo**
 * (`executarAcaoDoCatalogo`) — é o botão que faz GIGS + juntada 100% via API, com os
 * vínculos dele. O painel não abre nada no PJe e não duplica a lógica.
 *
 * Fallback (sem executor): cria o GIGS e executa a juntada pela API aqui mesmo.
 */
export async function executarGravacaoAtaViaApi(opts: {
  numeroCnj: string;
  sequenciaGravacao?: GerenciadorSequenciaGravacao;
  catalogo?: readonly GrupoAcoes[];
  client?: PjeApiClient;
  diaIso?: string;
  /** Executor do botão do robô (mesma função usada pelo Bloco 1). */
  executarAcaoDoCatalogo?: (ctx: ContextoAcaoGravacao) => Promise<unknown>;
}): Promise<ResultadoGravacaoAta> {
  const client = opts.client ?? pjeClientPadrao;
  const seq = opts.sequenciaGravacao ?? new GerenciadorSequenciaGravacao();
  const diaIso = opts.diaIso ?? dataHojeIsoLocal();

  const idProcesso = await resolverIdProcessoPorCnjAud(opts.numeroCnj, client);
  if (!idProcesso) {
    throw new Error(`Não foi possível localizar o processo ${opts.numeroCnj} no PJe.`);
  }

  const numeroGravacao = seq.preverProximoNumero(diaIso);
  const observacaoGigs = montarObservacaoGigsGravacao(numeroGravacao);
  const catalogoGrupos = opts.catalogo ?? carregarCatalogoUsuario();
  const btnGravacao = encontrarBotaoGravacaoNoCatalogo(catalogoGrupos);

  // 1) GIGS do dia com o contador "(n)" — sempre criado por aqui.
  await criarAtividadeGigsSemPrazo({ idProcesso, observacao: observacaoGigs }, client);
  seq.confirmarConsumo(diaIso);

  // 2) Juntada + vínculos: executa DIRETO a ação do robô "Gravação" (sem clique).
  if (opts.executarAcaoDoCatalogo && btnGravacao) {
    const res = await opts.executarAcaoDoCatalogo({
      idProcesso,
      numeroGravacao,
      observacaoGigs,
      acao: btnGravacao,
    });
    const passos = Array.isArray((res as { resultados?: unknown[] } | null)?.resultados)
      ? (res as { resultados: Array<{ passo?: { cfg?: Record<string, unknown> } }> }).resultados
      : [];
    return {
      idProcesso,
      numeroGravacao,
      observacaoGigs,
      juntadaExecutada: true,
      origem: 'botao-catalogo',
      vinculosExecutados: passos
        .slice(1)
        .map((r) =>
          String(r.passo?.cfg?.nm_botao ?? r.passo?.cfg?.nome ?? r.passo?.cfg?.id ?? ''),
        )
        .filter(Boolean),
    };
  }

  if (!btnGravacao) {
    const resGrav = resolverSlotModulo('aud_gravacao', catalogoGrupos);
    return {
      idProcesso,
      numeroGravacao,
      observacaoGigs,
      juntadaExecutada: false,
      avisoJuntada:
        resGrav.status === 'desativado'
          ? 'Botão de Gravação está desativado em ⚙️ Botões AUD.'
          : 'Botão de Gravação não vinculado no catálogo. Abra ⚙️ Botões AUD para escolher qual botão usar.',
      origem: 'motor-api',
    };
  }

  const cfgGravacao: ConfigAcaoPipeline = {
    id: btnGravacao.id,
    nm_botao: btnGravacao.nome,
    nome: btnGravacao.nome,
    acaoTipo: 'anexar',
    abrirConferencia: btnGravacao.abrirConferencia,
    vinculo: btnGravacao.vinculo,
    ...btnGravacao.payload,
  };

  // Executa pelo pipeline (e não direto em `executarAnexarHtml`) para que os
  // vínculos encadeados configurados no botão "Gravação" também rodem.
  const res = await executarPipelineOndas({
    idProcesso,
    categoria: 'anexar',
    cfg: cfgGravacao,
    catalogo: montarCatalogoPipeline(catalogoGrupos),
    client,
  });

  return {
    idProcesso,
    numeroGravacao,
    observacaoGigs,
    juntadaExecutada: true,
    origem: 'motor-api',
    vinculosExecutados: res.resultados
      .slice(1)
      .map((r) => String(r.passo.cfg.nm_botao ?? r.passo.cfg.nome ?? r.passo.cfg.id ?? ''))
      .filter(Boolean),
  };
}

/**
 * Gerenciador transacional da sequência de horários de julgamento (%JHORA%)
 * e de datas customizadas por Juiz/Perfil na sessão atual:
 * - `preverProximoHorario()` NUNCA incrementa o contador (permite exibir badge ao vivo
 *   e impede pular horários se a inserção no CKEditor falhar!).
 * - `confirmarConsumo()` só é chamado APÓS a inserção bem-sucedida no editor.
 * - `definirDataSessao(perfilId, dataBr)` sobrescreve `%JDATA%` só para aquele Juiz na sessão.
 */
export class GerenciadorSequenciaJulgamento {
  private readonly store: StorageAdapter;
  private readonly inicioMin: number;
  private readonly passoMin: number;
  private readonly datasSessao = new Map<string, string>();

  constructor(
    store: StorageAdapter = storage,
    inicioMin = 13 * 60,
    passoMin = 5,
  ) {
    this.store = store;
    this.inicioMin = inicioMin;
    this.passoMin = passoMin;
    this.carregarDatasSessao();
  }

  private carregarDatasSessao(): void {
    try {
      const raw = globalThis.sessionStorage?.getItem(CHAVE_AUD_DATAS_SESSAO);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) {
          this.datasSessao.set(k, v);
        }
      }
    } catch {
      // sessionStorage indisponível
    }
  }

  private salvarDatasSessao(): void {
    try {
      const obj = Object.fromEntries(this.datasSessao.entries());
      globalThis.sessionStorage?.setItem(CHAVE_AUD_DATAS_SESSAO, JSON.stringify(obj));
    } catch {
      // ignora
    }
  }

  definirDataSessao(perfilId: string, dataBr: string): void {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(dataBr)) {
      throw new Error('Data inválida (use DD/MM/AAAA).');
    }
    this.datasSessao.set(perfilId, dataBr);
    this.salvarDatasSessao();
  }

  limparDataSessao(perfilId: string): void {
    this.datasSessao.delete(perfilId);
    this.salvarDatasSessao();
  }

  obterDataSessao(perfilId: string): string | null {
    return this.datasSessao.get(perfilId) ?? null;
  }

  obterDataJulgamentoEfetiva(perfilId: string, baseDate: Date = new Date()): {
    data: string;
    customizada: boolean;
  } {
    const custom = this.datasSessao.get(perfilId);
    if (custom) return { data: custom, customizada: true };
    return { data: calcularSegundaSextaSeguinte(baseDate), customizada: false };
  }

  private chaveChaveamento(dataJulgamento: string, perfilId?: string): string {
    return perfilId ? `${perfilId}::${dataJulgamento}` : dataJulgamento;
  }

  obterIndiceAtual(dataJulgamento: string, perfilId?: string): number {
    const chave = this.chaveChaveamento(dataJulgamento, perfilId);
    const dataSalva = this.store.get<string>(CHAVE_AUD_JULG_DATA, '');
    if (dataSalva !== chave) return 0;
    const seq = Number(this.store.get<number>(CHAVE_AUD_JULG_SEQ, 0));
    return Number.isFinite(seq) && seq >= 0 ? Math.floor(seq) : 0;
  }

  preverProximoHorario(dataJulgamento: string, perfilId?: string): string {
    const seq = this.obterIndiceAtual(dataJulgamento, perfilId);
    return formatarMinutosHoraAud(this.inicioMin + seq * this.passoMin);
  }

  confirmarConsumo(dataJulgamento: string, perfilId?: string): string {
    const chave = this.chaveChaveamento(dataJulgamento, perfilId);
    const seq = this.obterIndiceAtual(dataJulgamento, perfilId);
    const usado = formatarMinutosHoraAud(this.inicioMin + seq * this.passoMin);
    this.store.set(CHAVE_AUD_JULG_DATA, chave);
    this.store.set(CHAVE_AUD_JULG_SEQ, seq + 1);
    return usado;
  }

  resetar(dataJulgamento: string, perfilId?: string): void {
    const chave = this.chaveChaveamento(dataJulgamento, perfilId);
    this.store.set(CHAVE_AUD_JULG_DATA, chave);
    this.store.set(CHAVE_AUD_JULG_SEQ, 0);
  }
}

export function prepararHtmlParaInsercao(
  html: string,
  opts: {
    agoraMs?: number;
    offsetEncerramentoMin?: number;
    sequencia?: GerenciadorSequenciaJulgamento;
    perfilId?: string;
  } = {},
): PreparoInsercaoAud {
  const agoraMs = opts.agoraMs ?? Date.now();
  let htmlFinal = expandirEncerramento(html, agoraMs, opts.offsetEncerramentoMin ?? 12);

  const usouJulgamento = htmlFinal.includes('%JDATA%') || htmlFinal.includes('%JHORA%');
  if (!usouJulgamento) {
    return {
      htmlFinal,
      usouJulgamento: false,
      dataJulgamento: null,
      horaJulgamentoPrevista: null,
    };
  }

  const seq = opts.sequencia ?? new GerenciadorSequenciaJulgamento();
  const dataJulgamento = opts.perfilId
    ? seq.obterDataJulgamentoEfetiva(opts.perfilId, new Date(agoraMs)).data
    : calcularSegundaSextaSeguinte(new Date(agoraMs));
  const horaJulgamentoPrevista = seq.preverProximoHorario(dataJulgamento, opts.perfilId);

  htmlFinal = htmlFinal
    .split('%JDATA%')
    .join(dataJulgamento)
    .split('%JHORA%')
    .join(horaJulgamentoPrevista);

  return {
    htmlFinal,
    usouJulgamento: true,
    dataJulgamento,
    horaJulgamentoPrevista,
  };
}

export function selecionarPerfilPorDia(
  perfis: readonly PerfilAud[],
  diaSemana: number = new Date().getDay(),
): PerfilAud | null {
  if (perfis.length === 0) return null;
  return perfis.find((p) => p.diasAuto?.includes(diaSemana)) ?? perfis[0] ?? null;
}

export function filtrarItensAud(perfil: PerfilAud, termo: string): ItemTextoAud[] {
  const q = normalizarTexto(termo);
  if (!q) return [...perfil.itens];
  return perfil.itens.filter((it) =>
    normalizarTexto(`${it.titulo} ${it.grupo}`).includes(q),
  );
}

function idItemAud(perfilId: string, secao: string, idx: number, titulo: string): string {
  const slug = normalizarTexto(titulo)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 26);
  return `aud_${perfilId}_${secao}_${slug || idx + 1}`;
}

/**
 * Catálogo padrão sanitizado do painel AUD (S1 base, S2 perícias, S3 termos/adiamento,
 * S4 acordo, S5 extras), preservando o HTML no formato CKEditor do PJe.
 */
export function criarConfigAudPadrao(): ConfigAudTempoReal {
  const montarItens = (perfilId: string, dados: PerfilAudOriginal): ItemTextoAud[] => {
    const itens: ItemTextoAud[] = [];
    const push = (secao: string, grupo: GrupoItemAud, lista: readonly ItemAudOriginal[]) => {
      lista.forEach((it, idx) => {
        if (!it?.t || typeof it.h !== 'string') return;
        itens.push({
          id: idItemAud(perfilId, secao, idx, it.t),
          titulo: it.t,
          grupo,
          html: it.h,
        });
      });
    };
    push('s1', 'base', dados.S1);
    push('s2', 'peritos', AUD_DADOS_ORIGINAIS.S2);
    push('s3', 'termos', dados.S3);
    push('s4', 'acordo', dados.S4);
    push('s5', 'extras', dados.S5);
    return itens;
  };

  const perfis: PerfilAud[] = Object.entries(AUD_DADOS_ORIGINAIS.perfis)
    .map(([id, dados]) => ({
      id,
      titulo: dados.title || id,
      diasAuto: id === 'otavio' ? [3, 4] : id === 'victor' ? [1, 2] : undefined,
      itens: montarItens(id, dados),
    }))
    .filter((p) => p.itens.length > 0);

  return {
    versao: 1,
    itensVersao: 2,
    offsetEncerramentoMin: 12,
    horaInicioJulgamentoMin: 13 * 60,
    passoJulgamentoMin: 5,
    perfis,
    peritos: { ...AUD_DADOS_ORIGINAIS.PR },
    templateHonorarios: AUD_DADOS_ORIGINAIS.HH,
  };
}

/** Acrescenta aos perfis já salvos os itens novos do catálogo original (sem tocar nos editados). */
function mesclarItensPadraoAud(cfg: ConfigAudTempoReal): void {
  const padrao = criarConfigAudPadrao();
  for (const perfil of cfg.perfis) {
    const base = padrao.perfis.find((p) => p.id === perfil.id) ?? padrao.perfis[0];
    if (!base) continue;
    const existentes = new Set(perfil.itens.map((i) => i.id));
    for (const item of base.itens) {
      if (!existentes.has(item.id)) perfil.itens.push({ ...item });
    }
  }
  cfg.itensVersao = 2;
}

export function carregarConfigAud(store: StorageAdapter = storage): ConfigAudTempoReal {
  const salvo = store.get<unknown>(CHAVE_AUD_CONFIG, null);
  if (
    salvo &&
    typeof salvo === 'object' &&
    !Array.isArray(salvo) &&
    Array.isArray((salvo as ConfigAudTempoReal).perfis) &&
    (salvo as ConfigAudTempoReal).perfis.length > 0
  ) {
    const cfg = salvo as ConfigAudTempoReal;
    if ((cfg.itensVersao ?? 0) < 2) {
      mesclarItensPadraoAud(cfg);
      store.set(CHAVE_AUD_CONFIG, cfg);
    }
    return cfg;
  }
  return criarConfigAudPadrao();
}

export function salvarConfigAud(
  cfg: ConfigAudTempoReal,
  store: StorageAdapter = storage,
): ConfigAudTempoReal {
  store.set(CHAVE_AUD_CONFIG, cfg);
  return cfg;
}

/**
 * Importa perfis AUD tanto no formato nativo `ConfigAudTempoReal` quanto no formato legado
 * `AUD_DATA` (`{ perfis: { nome: { title, S1, S3, S4, S5 } }, S2, PR, HH }`).
 * Todo HTML importado passa por `sanitizarHtmlAud()` e preserva `itensVersao: 2`.
 */
export function importarPerfisAudJson(entrada: unknown): ConfigAudTempoReal {
  const parsed = typeof entrada === 'string' ? JSON.parse(entrada) : entrada;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON de perfis AUD inválido.');
  }

  const limparPeritos = (raw: unknown): Record<string, DadosPeritoAud> | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const out: Record<string, DadosPeritoAud> = {};
    for (const [nome, v] of Object.entries(raw as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const d = v as Record<string, unknown>;
      out[nome] = {
        banco: typeof d.banco === 'string' ? d.banco : undefined,
        agencia: typeof d.agencia === 'string' ? d.agencia : undefined,
        conta: typeof d.conta === 'string' ? d.conta : undefined,
      };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  const obj = parsed as Record<string, unknown>;
  if (Array.isArray(obj.perfis) && obj.perfis.length > 0) {
    const perfisLimpos: PerfilAud[] = (obj.perfis as PerfilAud[]).map((p) => ({
      ...p,
      itens: (Array.isArray(p.itens) ? p.itens : []).map((it) => ({
        ...it,
        titulo: String(it.titulo ?? ''),
        html: sanitizarHtmlAud(it.html),
      })),
    }));
    return {
      versao: 1,
      itensVersao: 2,
      offsetEncerramentoMin: Number(obj.offsetEncerramentoMin ?? 12) || 12,
      horaInicioJulgamentoMin: Number(obj.horaInicioJulgamentoMin ?? 13 * 60) || 13 * 60,
      passoJulgamentoMin: Number(obj.passoJulgamentoMin ?? 5) || 5,
      perfis: perfisLimpos,
      peritos: limparPeritos(obj.peritos),
      templateHonorarios:
        typeof obj.templateHonorarios === 'string' ? sanitizarHtmlAud(obj.templateHonorarios) : undefined,
    };
  }

  // Formato legado AUD_DATA: { perfis: { key: { title, S1, S3, S4, S5 } }, S2, PR, HH }
  if (obj.perfis && typeof obj.perfis === 'object' && !Array.isArray(obj.perfis)) {
    const perfisConvertidos: PerfilAud[] = [];
    const s2 = Array.isArray(obj.S2) ? (obj.S2 as Array<{ t?: string; h?: string }>) : [];
    const addSecao = (
      itens: ItemTextoAud[],
      perfilId: string,
      secao: string,
      grupo: GrupoItemAud,
      lista: unknown,
    ) => {
      if (!Array.isArray(lista)) return;
      (lista as Array<{ t?: string; h?: string }>).forEach((it, idx) => {
        if (it?.t && typeof it?.h === 'string') {
          itens.push({
            id: idItemAud(perfilId, secao, idx, String(it.t)),
            titulo: String(it.t),
            html: sanitizarHtmlAud(it.h),
            grupo,
          });
        }
      });
    };

    for (const [key, val] of Object.entries(obj.perfis as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const pObj = val as Record<string, unknown>;
      const itens: ItemTextoAud[] = [];
      addSecao(itens, key, 's1', 'base', pObj.S1);
      addSecao(itens, key, 's2', 'peritos', s2);
      addSecao(itens, key, 's3', 'termos', pObj.S3);
      addSecao(itens, key, 's4', 'acordo', pObj.S4);
      addSecao(itens, key, 's5', 'extras', pObj.S5);
      if (itens.length > 0) {
        perfisConvertidos.push({
          id: key,
          titulo: String(pObj.title || key),
          diasAuto: key === 'otavio' ? [3, 4] : key === 'victor' ? [1, 2] : undefined,
          itens,
        });
      }
    }

    if (perfisConvertidos.length > 0) {
      return {
        versao: 1,
        itensVersao: 2,
        offsetEncerramentoMin: 12,
        horaInicioJulgamentoMin: 13 * 60,
        passoJulgamentoMin: 5,
        perfis: perfisConvertidos,
        peritos: limparPeritos(obj.PR),
        templateHonorarios: typeof obj.HH === 'string' ? sanitizarHtmlAud(obj.HH) : undefined,
      };
    }
  }

  throw new Error('Formato de perfis AUD não reconhecido.');
}
