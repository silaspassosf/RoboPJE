import { GrupoAcoes } from '@/core/config/acoes-schema';
import { PjeApiClient } from '@/core/http/pje-client';
import { storage } from '@/core/storage/store';
import { AUD_DADOS_ORIGINAIS } from './aud-dados-padrao';
import {
  ConfigAudTempoReal,
  ContextoAcaoGravacao,
  GerenciadorSequenciaGravacao,
  GerenciadorSequenciaJulgamento,
  GrupoItemAud,
  ItemTextoAud,
  PREFIXO_GIGS_ATA,
  carregarConfigAud,
  criarGigsAtaSemPrazoPorCnj,
  derivarOriginPje,
  executarGravacaoAtaViaApi,
  extrairNumeroProcessoDoTexto,
  filtrarItensAud,
  formatarDataBrParaIso,
  formatarDataIsoParaBr,
  importarPerfisAudJson,
  juntarResultadoCartaViaApi,
  prepararHtmlParaInsercao,
  resolverIdProcessoPorCnjAud,
  salvarConfigAud,
  selecionarPerfilPorDia,
} from '@/modules/aud/tempo-real-motor';
import {
  consultarEcartaProcesso,
  gerarHtmlCartaParaJuntada,
  type EcartaHttpTransport,
  type ItemEcartaCompilado,
  type ResultadoConsultaEcarta,
} from '@/modules/aud/ecarta-api';
import {
  consultarContasCadastradasSiscon,
  formatarTextoContaSisconAud,
} from '@/modules/alvara/siscon-contas';
import {
  buscarEnderecoPorCep,
  copiarParaAreaDeTransferencia,
  formatarEnderecoCep,
  montarHtmlHonorarios,
  montarLinhaEnderecoAud,
  montarLinhasInfojudAud,
  sanitizarHtmlAud,
} from '@/modules/aud/aud-helpers';
export {
  buscarEnderecoPorCep,
  copiarParaAreaDeTransferencia,
  formatarEnderecoCep,
  montarHtmlHonorarios,
  montarLinhaEnderecoAud,
  montarLinhasInfojudAud,
  sanitizarHtmlAud,
  type EnderecoCep,
} from '@/modules/aud/aud-helpers';
import { consultarDocumentoInfojud } from '@/modules/infojud/ecac-client';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export const AUD_LIVE_HOST_ID = 'robopje-aud-live-host';

export interface CKEditor5Like {
  data: {
    processor: { toView: (html: string) => unknown };
    toModel: (view: unknown) => unknown;
  };
  model: {
    document: {
      selection: { getRanges: () => Iterable<unknown> };
      getRoot?: () => unknown;
    };
    change: (cb: (writer: unknown) => void) => void;
    insertContent: (content: unknown, selectable?: unknown) => void;
    createPositionAt?: (item: unknown, offset: 'end' | number) => unknown;
  };
}

export interface EditorElementLike extends HTMLElement {
  ckeditorInstance?: CKEditor5Like;
}

export interface ResultadoInsercaoAud {
  ok: boolean;
  motivo?: string;
  usouFallbackFim?: boolean;
}

export interface PainelAudOptions {
  config?: ConfigAudTempoReal;
  sequencia?: GerenciadorSequenciaJulgamento;
  sequenciaGravacao?: GerenciadorSequenciaGravacao;
  catalogo?: readonly GrupoAcoes[];
  client?: PjeApiClient;
  originPje?: string;
  localizarEditorFn?: () => EditorElementLike | null;
  extrairCnjFn?: () => string | null;
  abrirNovaAbaFn?: (url: string) => void;
  /** Abre URL em nova aba sem roubar foco (padrão: GM_openInTab active=false). */
  abrirAbaSegundoPlanoFn?: (url: string) => void;
  /** Transporte HTTP injetável para testes do eCarta. */
  ecartaTransport?: EcartaHttpTransport;
  /** Mesma execução de ação do Bloco 1: o botão "Gravação (n)" chama o botão do robô. */
  executarAcaoDoCatalogo?: (ctx: ContextoAcaoGravacao) => Promise<unknown>;
  onInserido?: (item: ItemTextoAud, res: ResultadoInsercaoAud) => void;
}

export interface PainelAudHandle {
  host: HTMLElement;
  shadow: ShadowRoot;
  inserirItem: (item: ItemTextoAud) => ResultadoInsercaoAud;
  recarregarConfig: (cfg: ConfigAudTempoReal) => void;
  destruir: () => void;
}

const AUD_CSS = `
:host { all: initial; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
.aud-dock {
  position: fixed; top: 68px; right: 14px; width: 268px; max-height: 88vh; z-index: 2147483645;
  background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 10px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, .28); display: flex; flex-direction: column; overflow: hidden;
  transition: width .15s ease;
  resize: both; min-width: 240px; min-height: 200px;
}
.aud-dock.retraido { width: 42px; resize: none; }
.aud-dock.retraido .aud-body, .aud-dock.retraido .aud-subbar, .aud-dock.retraido .aud-title { display: none; }
.aud-head {
  background: #0f172a; color: #f8fafc; padding: 6px 8px; display: flex; align-items: center; gap: 5px;
  cursor: move; user-select: none; touch-action: none;
}
.aud-actions { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.aud-actions .aud-act-btn { flex: 1 1 auto; text-align: center; }
.aud-consulta-box { display: flex; flex-direction: column; gap: 3px; }
.aud-consulta-row { display: flex; align-items: center; gap: 4px; }
.aud-consulta-lbl { width: 52px; flex: 0 0 52px; font: 700 10.5px system-ui; color: #334155; }
.aud-consulta-row .aud-search { padding: 3px 6px; font-size: 11px; min-width: 0; }
.aud-honor { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.aud-honor select { flex: 1 1 130px; min-width: 110px; padding: 4px 6px; font-size: 11px; }
.aud-title { font: 700 12px system-ui; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aud-icon-btn {
  background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 5px;
  padding: 3px 6px; font: 700 10.5px system-ui; cursor: pointer;
}
.aud-icon-btn:hover { background: #334155; }
.aud-subbar {
  background: #f1f5f9; border-bottom: 1px solid #e2e8f0; padding: 6px 8px;
  display: flex; flex-direction: column; gap: 5px;
}
.aud-row { display: flex; align-items: center; gap: 4px; }
.aud-select, .aud-search {
  flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px 7px;
  font: 600 11px system-ui; background: #fff; color: #0f172a; outline: none; min-width: 0;
}
.aud-search:focus { border-color: #2563eb; }
.aud-julg {
  display: inline-flex; align-items: center; gap: 4px; font: 700 10.5px system-ui;
  background: #dbeafe; color: #1e40af; padding: 2px 6px; border-radius: 999px; white-space: nowrap;
}
.aud-julg.custom { background: #fef3c7; color: #92400e; }
.aud-inline-box {
  background: #ffffff; border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 6px;
  display: flex; flex-direction: column; gap: 4px;
}
.aud-inline-box[hidden] { display: none; }
.aud-prefix { font: 700 10.5px ui-monospace, Consolas, monospace; color: #b45309; }
.aud-act-btn {
  border: 1px solid #cbd5e1; border-radius: 5px; padding: 3px 6px; background: #fff;
  color: #0f172a; font: 700 10.5px system-ui; cursor: pointer; white-space: nowrap;
}
.aud-act-btn:hover { background: #e2e8f0; }
.aud-act-btn.prim { background: #15803d; color: #fff; border-color: #15803d; }
.aud-act-btn.pje { background: #0369a1; color: #fff; border-color: #0369a1; }
.aud-act-btn.gigs { background: #b45309; color: #fff; border-color: #b45309; }
.aud-act-btn.grav { background: #7c3aed; color: #fff; border-color: #7c3aed; }
.aud-act-btn.cit { background: #0f766e; color: #fff; border-color: #0f766e; }
.aud-act-btn.siscon { background: #6b21a8; color: #fff; border-color: #6b21a8; }
.aud-cit-card {
  border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc;
  display: flex; flex-direction: column; gap: 3px; font: 500 12px/1.4 system-ui;
}
.aud-cit-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.aud-cit-dest { font-weight: 700; color: #0f172a; }
.aud-cit-badge {
  padding: 2px 7px; border-radius: 999px; font: 700 10.5px system-ui; white-space: nowrap;
}
.aud-cit-badge.ok { background: #dcfce7; color: #166534; }
.aud-cit-badge.err { background: #fee2e2; color: #991b1b; }
.aud-cit-badge.warn { background: #fef3c7; color: #92400e; }
.aud-cit-meta { font-size: 11.5px; color: #475569; }
.aud-cit-evid { font-size: 11px; color: #991b1b; background: #fef2f2; padding: 3px 6px; border-radius: 5px; }
.aud-cit-status { font: 600 11.5px system-ui; color: #334155; flex: 1; }
.aud-body { padding: 6px 8px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 6px; }
.aud-grp-title {
  font: 700 10px system-ui; text-transform: uppercase; letter-spacing: .04em; color: #64748b;
  display: flex; align-items: center; gap: 5px; margin-bottom: 3px;
}
.aud-grp-title::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; }
.aud-grid { display: flex; flex-wrap: wrap; gap: 4px; }
.aud-btn {
  flex: 1 1 44%; background: #eff6ff; color: #1e3a8a; border: 1px solid #bfdbfe; border-radius: 6px;
  padding: 4px 6px; font: 600 11px/1.2 system-ui; text-align: left; cursor: pointer;
}
.aud-btn:hover { background: #dbeafe; border-color: #60a5fa; }
.aud-empty { text-align: center; color: #64748b; font-size: 12px; padding: 14px 6px; }
.aud-modal-overlay {
  position: fixed; inset: 0; background: rgba(15, 23, 42, .55); z-index: 2147483647;
  display: flex; align-items: center; justify-content: center; padding: 16px;
}
.aud-modal {
  width: 720px; max-width: 96vw; max-height: 88vh; background: #fff; color: #0f172a;
  border-radius: 12px; box-shadow: 0 24px 60px rgba(0,0,0,.4); display: flex; flex-direction: column; overflow: hidden;
}
.aud-modal-head { background: #0f172a; color: #f8fafc; padding: 9px 12px; display: flex; align-items: center; gap: 8px; }
.aud-modal-head h3 { margin: 0; font: 700 13px system-ui; flex: 1; }
.aud-modal-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.aud-toolbar { display: flex; flex-wrap: wrap; gap: 4px; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 5px; }
.aud-toolbar button {
  border: 1px solid #cbd5e1; background: #fff; border-radius: 5px; padding: 4px 8px;
  font: 700 11.5px system-ui; cursor: pointer; color: #0f172a;
}
.aud-toolbar button:hover { background: #e2e8f0; }
.aud-html-editor {
  min-height: 320px; max-height: 56vh; overflow: auto; border: 1px solid #cbd5e1; border-radius: 8px;
  padding: 14px 16px; background: #fff; font: 400 13.5px/1.5 "Times New Roman", serif; color: #111;
  outline: none;
}
.aud-html-editor p { margin: 0 0 6px; }
.aud-modal-foot { padding: 9px 12px; border-top: 1px solid #e2e8f0; background: #f8fafc; display: flex; justify-content: flex-end; gap: 8px; }
.aud-modal-foot .ok { background: #15803d; color: #fff; border: none; border-radius: 7px; padding: 6px 14px; font: 700 12px system-ui; cursor: pointer; }
.aud-modal-foot .sec { background: #475569; color: #fff; border: none; border-radius: 7px; padding: 6px 14px; font: 700 12px system-ui; cursor: pointer; }
.aud-hint { font: 500 11px/1.35 system-ui; color: #64748b; }
`;

const ROTULO_GRUPO: Record<GrupoItemAud, string> = {
  base: 'Base da Ata',
  termos: 'Termos & Depoimentos',
  peritos: 'Perícias',
  acordo: 'Acordo & Honorários',
  encerramento: 'Encerramento',
  extras: 'Extras',
};

const ORDEM_GRUPOS: readonly GrupoItemAud[] = [
  'base',
  'termos',
  'peritos',
  'acordo',
  'encerramento',
  'extras',
];

/**
 * Extrai o número CNJ do processo aberto no ambiente `/aud` (documento atual e `window.top`).
 */
export function extrairNumeroProcessoDaPaginaAud(doc: Document = document): string | null {
  const tentarDoc = (d: Document): string | null => {
    const porTitulo = extrairNumeroProcessoDoTexto(d.title ?? '');
    if (porTitulo) return porTitulo;
    const seletores = ['h1', 'h2', 'h3', '[class*="processo"]', '[class*="cabecalho"]', 'header', 'mat-toolbar'];
    for (const sel of seletores) {
      for (const el of d.querySelectorAll(sel)) {
        const hit = extrairNumeroProcessoDoTexto(el.textContent ?? '');
        if (hit) return hit;
      }
    }
    return extrairNumeroProcessoDoTexto(d.body?.textContent ?? '');
  };

  const local = tentarDoc(doc);
  if (local) return local;

  try {
    if (window.top && window.top.document && window.top.document !== doc) {
      return tentarDoc(window.top.document);
    }
  } catch {
    // top cross-origin
  }
  return null;
}

/**
 * Localiza o CKEditor 5 ativo no documento atual ou em iframes same-origin sem disparar `alert()`.
 */
export function localizarEditorCKEditor(doc: Document = document): EditorElementLike | null {
  const acharNoDoc = (d: Document): EditorElementLike | null => {
    const ck = d.querySelector<EditorElementLike>('.ck-editor__editable[contenteditable="true"]');
    if (ck?.ckeditorInstance) return ck;
    const candidatos = d.querySelectorAll<EditorElementLike>('[contenteditable="true"]');
    for (const el of candidatos) {
      if (el.ckeditorInstance) return el;
    }
    return null;
  };

  const direto = acharNoDoc(doc);
  if (direto) return direto;

  const iframes = doc.querySelectorAll('iframe');
  for (const fr of iframes) {
    try {
      const fdoc = fr.contentDocument;
      if (fdoc) {
        const achado = acharNoDoc(fdoc);
        if (achado) return achado;
      }
    } catch {
      // iframe cross-origin ignorado
    }
  }
  return null;
}

/**
 * Insere HTML no CKEditor 5 sem nunca usar `alert()`.
 * Se a seleção tiver se perdido no clique, faz fallback para o último range conhecido
 * ou para o final do documento, garantindo zero travamento durante audiência ao vivo.
 */
export function inserirHtmlNoEditor(
  editor: EditorElementLike | null,
  html: string,
  ultimoRange?: unknown,
): ResultadoInsercaoAud {
  if (!editor?.ckeditorInstance) {
    return { ok: false, motivo: 'Editor CKEditor 5 não encontrado. Abra a ata primeiro.' };
  }

  const ck = editor.ckeditorInstance;
  let range: unknown = null;
  let usouFallbackFim = false;

  try {
    const ranges = [...ck.model.document.selection.getRanges()];
    range = ranges[0] ?? ultimoRange ?? null;
  } catch {
    range = ultimoRange ?? null;
  }

  if (!range && typeof ck.model.document.getRoot === 'function' && typeof ck.model.createPositionAt === 'function') {
    const root = ck.model.document.getRoot();
    if (root) {
      range = ck.model.createPositionAt(root, 'end');
      usouFallbackFim = true;
    }
  }

  if (!range) {
    return { ok: false, motivo: 'Posicione o cursor na ata antes de inserir.' };
  }

  try {
    const view = ck.data.processor.toView(html);
    const model = ck.data.toModel(view);
    ck.model.change(() => {
      ck.model.insertContent(model, range);
    });
    editor.focus?.();
    return { ok: true, usouFallbackFim };
  } catch (err) {
    return { ok: false, motivo: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Painel AUD Tempo Real em Shadow DOM `closed`:
 * - Zero `alert()` bloqueante;
 * - `mousedown.preventDefault()` nos botões (não rouba foco do CKEditor 5);
 * - Busca instantânea com `Enter` inserindo direto na ata;
 * - Badge ao vivo do próximo horário `%JHORA%` só consumido após sucesso na inserção;
 * - Zero `setInterval` e zero vazamento de listeners.
 */
export function montarPainelAudTempoReal(opts: PainelAudOptions = {}): PainelAudHandle {
  document.getElementById(AUD_LIVE_HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = AUD_LIVE_HOST_ID;
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = AUD_CSS;

  const dock = document.createElement('aside');
  dock.className = 'aud-dock';
  dock.setAttribute('aria-label', 'RoboPJE Assistente AUD Tempo Real');

  const head = document.createElement('div');
  head.className = 'aud-head';
  const title = document.createElement('span');
  title.className = 'aud-title';
  title.textContent = '🎙️ AUD Tempo Real';

  const btnImportar = document.createElement('button');
  btnImportar.type = 'button';
  btnImportar.className = 'aud-icon-btn';
  btnImportar.dataset.role = 'aud-importar';
  btnImportar.textContent = '📥';
  btnImportar.title = 'Importar perfis AUD (JSON / AUD_DATA)';

  const btnRetrair = document.createElement('button');
  btnRetrair.type = 'button';
  btnRetrair.className = 'aud-icon-btn';
  btnRetrair.dataset.role = 'aud-retrair';
  btnRetrair.textContent = '▶';
  btnRetrair.title = 'Retrair/Expandir painel';

  const inpFile = document.createElement('input');
  inpFile.type = 'file';
  inpFile.accept = '.json,application/json';
  inpFile.style.display = 'none';

  head.append(title, btnImportar, btnRetrair, inpFile);

  const subbar = document.createElement('div');
  subbar.className = 'aud-subbar';

  const rowPerfil = document.createElement('div');
  rowPerfil.className = 'aud-row';
  const selPerfil = document.createElement('select');
  selPerfil.className = 'aud-select';
  selPerfil.dataset.role = 'aud-perfil';

  const badgeJulg = document.createElement('span');
  badgeJulg.className = 'aud-julg';
  badgeJulg.dataset.role = 'aud-julg-badge';

  const btnResetJulg = document.createElement('button');
  btnResetJulg.type = 'button';
  btnResetJulg.className = 'aud-icon-btn';
  btnResetJulg.dataset.role = 'aud-julg-reset';
  btnResetJulg.textContent = '↺';
  btnResetJulg.title = 'Resetar sequência de julgamento para 13h00';

  const btnDataJulg = document.createElement('button');
  btnDataJulg.type = 'button';
  btnDataJulg.className = 'aud-icon-btn';
  btnDataJulg.dataset.role = 'aud-julg-data-btn';
  btnDataJulg.textContent = '📅';
  btnDataJulg.title = 'Redefinir data de julgamento deste juiz na sessão';

  rowPerfil.append(selPerfil, badgeJulg, btnDataJulg, btnResetJulg);

  // Barra de ações rápidas do processo aberto em /aud (wrap automático na horizontal)
  const rowAcoesAud = document.createElement('div');
  rowAcoesAud.className = 'aud-actions';

  const btnAbrirPje = document.createElement('button');
  btnAbrirPje.type = 'button';
  btnAbrirPje.className = 'aud-act-btn pje';
  btnAbrirPje.dataset.role = 'aud-abrir-pje';
  btnAbrirPje.textContent = '🔗 Abrir no PJe';
  btnAbrirPje.title = 'Lê o processo em /aud e abre /detalhe no PJe em nova aba';

  const btnAbrirGigs = document.createElement('button');
  btnAbrirGigs.type = 'button';
  btnAbrirGigs.className = 'aud-act-btn gigs';
  btnAbrirGigs.dataset.role = 'aud-gigs-toggle';
  btnAbrirGigs.textContent = '📌 GIGS ATA';
  btnAbrirGigs.title = 'Criar GIGS sem prazo: xs cumprimento ATA - ...';

  const btnGravacao = document.createElement('button');
  btnGravacao.type = 'button';
  btnGravacao.className = 'aud-act-btn grav';
  btnGravacao.dataset.role = 'aud-gravacao';
  btnGravacao.title = 'Criar GIGS automático "xs cumprimento ata - Gravação (n)" + juntar via API (botão Gravação)';

  const btnCitacao = document.createElement('button');
  btnCitacao.type = 'button';
  btnCitacao.className = 'aud-act-btn cit';
  btnCitacao.dataset.role = 'aud-citacao';
  btnCitacao.textContent = '📬 Citação';
  btnCitacao.title = 'Consultar todas as cartas no eCarta (mais recente por parte), exibir resultados, juntar certidão via API e abrir processo em segundo plano';

  rowAcoesAud.append(btnAbrirPje, btnAbrirGigs, btnGravacao, btnCitacao);

  // Mini-editor inline de data de julgamento da sessão (por Juiz/Perfil)
  const boxData = document.createElement('div');
  boxData.className = 'aud-inline-box';
  boxData.dataset.role = 'aud-data-box';
  boxData.hidden = true;

  const rowDataInputs = document.createElement('div');
  rowDataInputs.className = 'aud-row';
  const inpDataSessao = document.createElement('input');
  inpDataSessao.type = 'date';
  inpDataSessao.className = 'aud-search';
  inpDataSessao.dataset.role = 'aud-data-input';

  const btnDataAplicar = document.createElement('button');
  btnDataAplicar.type = 'button';
  btnDataAplicar.className = 'aud-act-btn prim';
  btnDataAplicar.dataset.role = 'aud-data-aplicar';
  btnDataAplicar.textContent = '✓';
  btnDataAplicar.title = 'Aplicar data nesta sessão para este perfil';

  const btnDataPadrao = document.createElement('button');
  btnDataPadrao.type = 'button';
  btnDataPadrao.className = 'aud-act-btn';
  btnDataPadrao.dataset.role = 'aud-data-padrao';
  btnDataPadrao.textContent = 'Padrão';
  btnDataPadrao.title = 'Voltar à 2ª sexta-feira automática';

  rowDataInputs.append(inpDataSessao, btnDataAplicar, btnDataPadrao);
  boxData.appendChild(rowDataInputs);

  // Mini-editor inline de GIGS sem prazo (xs cumprimento ATA - <complemento>)
  const boxGigs = document.createElement('div');
  boxGigs.className = 'aud-inline-box';
  boxGigs.dataset.role = 'aud-gigs-box';
  boxGigs.hidden = true;

  const lblGigsPrefix = document.createElement('span');
  lblGigsPrefix.className = 'aud-prefix';
  lblGigsPrefix.textContent = PREFIXO_GIGS_ATA;

  const rowGigsInput = document.createElement('div');
  rowGigsInput.className = 'aud-row';
  const inpGigsTexto = document.createElement('input');
  inpGigsTexto.type = 'text';
  inpGigsTexto.className = 'aud-search';
  inpGigsTexto.dataset.role = 'aud-gigs-input';
  inpGigsTexto.placeholder = 'Complemento (ex.: intimar perito)...';

  const btnGigsEnviar = document.createElement('button');
  btnGigsEnviar.type = 'button';
  btnGigsEnviar.className = 'aud-act-btn prim';
  btnGigsEnviar.dataset.role = 'aud-gigs-enviar';
  btnGigsEnviar.textContent = 'Criar';

  rowGigsInput.append(inpGigsTexto, btnGigsEnviar);
  boxGigs.append(lblGigsPrefix, rowGigsInput);

  // ── Infojud (campo digitável direto — CPF 1 linha, CNPJ 2 linhas c/ sócio, sem juntada) ──
  const boxInfojudCpf = document.createElement('div');
  boxInfojudCpf.className = 'aud-consulta-box';
  boxInfojudCpf.dataset.role = 'aud-infojud-box';

  const lblInfojud = document.createElement('span');
  lblInfojud.className = 'aud-consulta-lbl';
  lblInfojud.textContent = 'Infojud';

  const inpInfojudCpf = document.createElement('input');
  inpInfojudCpf.type = 'text';
  inpInfojudCpf.className = 'aud-search';
  inpInfojudCpf.dataset.role = 'aud-infojud-input';
  inpInfojudCpf.placeholder = 'CPF ou CNPJ';

  const btnInfojudCpfBuscar = document.createElement('button');
  btnInfojudCpfBuscar.type = 'button';
  btnInfojudCpfBuscar.className = 'aud-act-btn prim';
  btnInfojudCpfBuscar.dataset.role = 'aud-infojud-buscar';
  btnInfojudCpfBuscar.textContent = 'Buscar';

  const outInfojudCpf = document.createElement('div');
  outInfojudCpf.className = 'aud-hint';
  outInfojudCpf.dataset.role = 'aud-infojud-resultado';

  const linhaInfojudCpf = document.createElement('div');
  linhaInfojudCpf.className = 'aud-consulta-row';
  linhaInfojudCpf.append(lblInfojud, inpInfojudCpf, btnInfojudCpfBuscar);
  boxInfojudCpf.append(linhaInfojudCpf, outInfojudCpf);

  // ── CEP (campo digitável direto — busca e copia o endereço pronto) ──
  const boxCep = document.createElement('div');
  boxCep.className = 'aud-consulta-box';
  boxCep.dataset.role = 'aud-cep-box';

  const lblCep = document.createElement('span');
  lblCep.className = 'aud-consulta-lbl';
  lblCep.textContent = 'CEP';

  const inpCep = document.createElement('input');
  inpCep.type = 'text';
  inpCep.className = 'aud-search';
  inpCep.dataset.role = 'aud-cep-input';
  inpCep.placeholder = 'Digite o CEP';

  const btnCepBuscar = document.createElement('button');
  btnCepBuscar.type = 'button';
  btnCepBuscar.className = 'aud-act-btn pje';
  btnCepBuscar.dataset.role = 'aud-cep-buscar';
  btnCepBuscar.textContent = 'Buscar';

  const outCep = document.createElement('div');
  outCep.className = 'aud-hint';
  outCep.dataset.role = 'aud-cep-resultado';

  const linhaCep = document.createElement('div');
  linhaCep.className = 'aud-consulta-row';
  linhaCep.append(lblCep, inpCep, btnCepBuscar);
  boxCep.append(linhaCep, outCep);

  // ── SisconDJ (campo digitável direto — busca contas cadastradas e copia os dados bancários) ──
  const boxSiscon = document.createElement('div');
  boxSiscon.className = 'aud-consulta-box';
  boxSiscon.dataset.role = 'aud-siscon-box';

  const lblSiscon = document.createElement('span');
  lblSiscon.className = 'aud-consulta-lbl';
  lblSiscon.textContent = 'SisconDJ';

  const inpSiscon = document.createElement('input');
  inpSiscon.type = 'text';
  inpSiscon.className = 'aud-search';
  inpSiscon.dataset.role = 'aud-siscon-input';
  inpSiscon.placeholder = 'CPF ou CNPJ';

  const btnSisconBuscar = document.createElement('button');
  btnSisconBuscar.type = 'button';
  btnSisconBuscar.className = 'aud-act-btn siscon';
  btnSisconBuscar.dataset.role = 'aud-siscon-buscar';
  btnSisconBuscar.textContent = 'Buscar';

  const outSiscon = document.createElement('div');
  outSiscon.className = 'aud-hint';
  outSiscon.dataset.role = 'aud-siscon-resultado';
  outSiscon.style.whiteSpace = 'pre-line';

  const linhaSiscon = document.createElement('div');
  linhaSiscon.className = 'aud-consulta-row';
  linhaSiscon.append(lblSiscon, inpSiscon, btnSisconBuscar);
  boxSiscon.append(linhaSiscon, outSiscon);

  async function consultarCepAud(): Promise<void> {
    const cepLimpo = inpCep.value.replace(/\D/g, '');
    inpCep.value = cepLimpo;
    btnCepBuscar.disabled = true;
    btnCepBuscar.textContent = '...';
    outCep.textContent = '';
    try {
      const endereco = await buscarEnderecoPorCep(cepLimpo);
      const texto = formatarEnderecoCep(endereco);
      const copiado = await copiarParaAreaDeTransferencia(texto);
      outCep.textContent = `${texto}${copiado ? ' ✓' : ''}`;
      mostrarToast(
        copiado ? `📍 CEP copiado: ${texto}` : `📍 CEP: ${texto}`,
        { tipo: 'sucesso', duracaoMs: 3200 },
      );
      localizarEditor()?.focus?.();
    } catch (err) {
      outCep.textContent = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ CEP: ${outCep.textContent}`, { tipo: 'erro', duracaoMs: 3200 });
    } finally {
      btnCepBuscar.disabled = false;
      btnCepBuscar.textContent = 'Buscar';
    }
  }

  async function consultarInfojudCpfAud(): Promise<void> {
    const doc = inpInfojudCpf.value.replace(/\D/g, '');
    inpInfojudCpf.value = doc;
    if (doc.length !== 11 && doc.length !== 14) {
      mostrarToast('Digite um CPF (11) ou CNPJ (14) válido.', { tipo: 'aviso' });
      return;
    }
    btnInfojudCpfBuscar.disabled = true;
    btnInfojudCpfBuscar.textContent = '...';
    outInfojudCpf.textContent = '';
    try {
      // CPF -> 1 linha; CNPJ -> 2 linhas (empresa + sócio), sem juntada.
      const res = await consultarDocumentoInfojud(doc, { consultarSocio: true });
      if (!res.ok || !res.dados) {
        throw new Error(res.motivo || 'Infojud não localizou o documento.');
      }
      const texto = montarLinhasInfojudAud(res);
      const copiado = await copiarParaAreaDeTransferencia(texto);
      outInfojudCpf.textContent = copiado ? '✓ Copiado no padrão AUD' : texto;
      mostrarToast(
        copiado
          ? `🏛️ Infojud copiado (${res.tipoDoc === 'CNPJ' && res.socio ? 'empresa + sócio' : 'linha AUD'}).`
          : '🏛️ Infojud consultado.',
        { tipo: 'sucesso', duracaoMs: 3400 },
      );
      localizarEditor()?.focus?.();
    } catch (err) {
      outInfojudCpf.textContent = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ Infojud: ${outInfojudCpf.textContent}`, { tipo: 'erro', duracaoMs: 3600 });
    } finally {
      btnInfojudCpfBuscar.disabled = false;
      btnInfojudCpfBuscar.textContent = 'Buscar';
    }
  }

  async function consultarSisconAud(): Promise<void> {
    const doc = inpSiscon.value.replace(/\D/g, '');
    inpSiscon.value = doc;
    if (doc.length !== 11 && doc.length !== 14) {
      mostrarToast('Digite um CPF (11) ou CNPJ (14) válido.', { tipo: 'aviso' });
      return;
    }
    btnSisconBuscar.disabled = true;
    btnSisconBuscar.textContent = '...';
    outSiscon.textContent = '';
    try {
      const res = await consultarContasCadastradasSiscon(doc);
      if (res.status !== 'found' || !res.data) {
        outSiscon.textContent = 'Nenhuma conta cadastrada encontrada.';
        mostrarToast('🏦 Nenhuma conta SISCON encontrada.', { tipo: 'aviso' });
        return;
      }
      const texto = formatarTextoContaSisconAud(res, doc);
      const copiado = await copiarParaAreaDeTransferencia(texto);
      outSiscon.textContent = `${texto}${copiado ? ' ✓' : ''}`;
      mostrarToast(
        copiado ? '🏦 Dados bancários SISCON copiados!' : '🏦 Dados bancários SISCON consultados.',
        { tipo: 'sucesso', duracaoMs: 3200 },
      );
      localizarEditor()?.focus?.();
    } catch (err) {
      outSiscon.textContent = err instanceof Error ? err.message : String(err);
      mostrarToast(`❌ SISCON: ${outSiscon.textContent}`, { tipo: 'erro', duracaoMs: 3600 });
    } finally {
      btnSisconBuscar.disabled = false;
      btnSisconBuscar.textContent = 'Buscar';
    }
  }

  btnCepBuscar.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnCepBuscar.addEventListener('click', () => {
    void consultarCepAud();
  });
  inpCep.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void consultarCepAud();
    }
  });

  btnInfojudCpfBuscar.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnInfojudCpfBuscar.addEventListener('click', () => {
    void consultarInfojudCpfAud();
  });
  inpInfojudCpf.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void consultarInfojudCpfAud();
    }
  });

  btnSisconBuscar.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnSisconBuscar.addEventListener('click', () => {
    void consultarSisconAud();
  });
  inpSiscon.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void consultarSisconAud();
    }
  });

  const inpBusca = document.createElement('input');
  inpBusca.type = 'search';
  inpBusca.className = 'aud-search';
  inpBusca.dataset.role = 'aud-busca';
  inpBusca.placeholder = 'Filtrar trecho... (Enter insere o 1º)';

  subbar.append(rowPerfil, boxData, inpBusca);

  const body = document.createElement('div');
  body.className = 'aud-body';
  const bodyItens = document.createElement('div');
  bodyItens.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  dock.append(head, subbar, body);
  shadow.append(style, dock);
  document.body.appendChild(host);

  // ── Painel móvel e dimensionável (arrastar pelo cabeçalho + resize pelas bordas) ──
  const CHAVE_LAYOUT_AUD = 'robopje_aud_layout_v1';
  interface LayoutAud {
    left: number;
    top: number;
    width: number;
    height: number;
  }
  const layoutSalvo = storage.get<LayoutAud | null>(CHAVE_LAYOUT_AUD, null);
  if (layoutSalvo) {
    dock.style.left = `${Math.max(0, layoutSalvo.left)}px`;
    dock.style.top = `${Math.max(0, layoutSalvo.top)}px`;
    dock.style.right = 'auto';
    dock.style.width = `${Math.max(240, layoutSalvo.width)}px`;
    dock.style.height = `${Math.max(200, layoutSalvo.height)}px`;
    dock.style.maxHeight = 'none';
  }
  const salvarLayoutAud = () => {
    const r = dock.getBoundingClientRect();
    storage.set<LayoutAud>(CHAVE_LAYOUT_AUD, {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    });
  };
  let arrastandoAud = false;
  let offXAud = 0;
  let offYAud = 0;
  head.addEventListener('pointerdown', (ev) => {
    if ((ev.target as HTMLElement | null)?.closest('button')) return;
    const r = dock.getBoundingClientRect();
    arrastandoAud = true;
    offXAud = ev.clientX - r.left;
    offYAud = ev.clientY - r.top;
    head.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  });
  head.addEventListener('pointermove', (ev) => {
    if (!arrastandoAud) return;
    dock.style.right = 'auto';
    dock.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - offXAud))}px`;
    dock.style.top = `${Math.max(0, Math.min(window.innerHeight - 60, ev.clientY - offYAud))}px`;
  });
  const encerrarArrastoAud = () => {
    if (!arrastandoAud) return;
    arrastandoAud = false;
    salvarLayoutAud();
  };
  head.addEventListener('pointerup', encerrarArrastoAud);
  head.addEventListener('pointercancel', encerrarArrastoAud);
  window.addEventListener('resize', salvarLayoutAud, { passive: true });

  let cfg = opts.config ?? carregarConfigAud();
  const sequencia =
    opts.sequencia ??
    new GerenciadorSequenciaJulgamento(
      undefined,
      cfg.horaInicioJulgamentoMin,
      cfg.passoJulgamentoMin,
    );
  const sequenciaGravacao = opts.sequenciaGravacao ?? new GerenciadorSequenciaGravacao();
  const localizarEditor = opts.localizarEditorFn ?? (() => localizarEditorCKEditor(document));
  const extrairCnj = opts.extrairCnjFn ?? (() => extrairNumeroProcessoDaPaginaAud(document));
  const originPje = opts.originPje ?? derivarOriginPje(globalThis.location?.origin ?? 'https://pje.trt2.jus.br');
  const pjeClient = opts.client ?? new PjeApiClient({ baseUrl: originPje });
  const abrirNovaAba =
    opts.abrirNovaAbaFn ?? ((url: string) => window.open(url, '_blank', 'noopener,noreferrer'));
  const abrirAbaSegundoPlano =
    opts.abrirAbaSegundoPlanoFn ??
    ((url: string) => {
      const g = globalThis as unknown as {
        GM_openInTab?: (u: string, o?: { active?: boolean; insert?: boolean }) => void;
        GM?: { openInTab?: (u: string, o?: { active?: boolean; insert?: boolean }) => void };
      };
      if (typeof g.GM_openInTab === 'function') {
        g.GM_openInTab(url, { active: false, insert: true });
        return;
      }
      if (typeof g.GM?.openInTab === 'function') {
        g.GM.openInTab(url, { active: false, insert: true });
        return;
      }
      abrirNovaAba(url);
    });

  let perfilAtivo = selecionarPerfilPorDia(cfg.perfis) ?? cfg.perfis[0] ?? null;
  let termoBusca = '';
  let ultimoRangeConhecido: unknown = null;
  let itensVisiveisAtuais: ItemTextoAud[] = [];

  function obterPerfilIdAtual(): string {
    return perfilAtivo?.id ?? 'padrao';
  }

  function atualizarBadgeJulgamento() {
    const pid = obterPerfilIdAtual();
    const { data, customizada } = sequencia.obterDataJulgamentoEfetiva(pid);
    const prox = sequencia.preverProximoHorario(data, pid);
    const dataCurta = data.slice(0, 5);
    badgeJulg.textContent = customizada ? `📅 ${dataCurta} ${prox}` : `Julg: ${prox}`;
    badgeJulg.classList.toggle('custom', customizada);
    badgeJulg.title = `Próxima designação (${data}${customizada ? ' — sessão' : ' — padrão'}): ${prox}`;
    const iso = formatarDataBrParaIso(data);
    if (iso) inpDataSessao.value = iso;
  }

  function inserirItem(item: ItemTextoAud): ResultadoInsercaoAud {
    const editor = localizarEditor();
    const pid = obterPerfilIdAtual();
    const preparo = prepararHtmlParaInsercao(item.html, {
      offsetEncerramentoMin: cfg.offsetEncerramentoMin,
      sequencia,
      perfilId: pid,
    });

    const res = inserirHtmlNoEditor(editor, preparo.htmlFinal, ultimoRangeConhecido);
    if (res.ok) {
      // Só consome o próximo horário %JHORA% DEPOIS de confirmar a inserção!
      if (preparo.usouJulgamento && preparo.dataJulgamento) {
        sequencia.confirmarConsumo(preparo.dataJulgamento, pid);
        atualizarBadgeJulgamento();
      }
      mostrarToast(`🎙️ Inserido: ${item.titulo}`, { tipo: 'sucesso', duracaoMs: 1600 });
    } else {
      mostrarToast(`⚠️ ${res.motivo ?? 'Falha ao inserir na ata'}`, { tipo: 'aviso', duracaoMs: 3200 });
    }

    opts.onInserido?.(item, res);
    return res;
  }

  function renderPerfisSelect() {
    selPerfil.replaceChildren();
    for (const p of cfg.perfis) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.titulo;
      o.selected = perfilAtivo?.id === p.id;
      selPerfil.appendChild(o);
    }
  }

  // ── Honorários periciais (S4 do painel original: select do perito + colar dados) ──
  const boxHonorarios = document.createElement('div');
  boxHonorarios.className = 'aud-honor';
  boxHonorarios.dataset.role = 'aud-honorarios';

  const selPeritoHonor = document.createElement('select');
  selPeritoHonor.className = 'aud-select';
  selPeritoHonor.dataset.role = 'aud-honorarios-perito';

  function renderPeritosSelect(): void {
    const atual = selPeritoHonor.value;
    selPeritoHonor.replaceChildren();
    const opHonor0 = document.createElement('option');
    opHonor0.value = '';
    opHonor0.textContent = 'Honorários periciais — escolha o perito...';
    selPeritoHonor.appendChild(opHonor0);
    const mapaPeritos = cfg.peritos && Object.keys(cfg.peritos).length > 0 ? cfg.peritos : AUD_DADOS_ORIGINAIS.PR;
    for (const nome of Object.keys(mapaPeritos)) {
      const o = document.createElement('option');
      o.value = nome;
      o.textContent = nome;
      if (nome === atual) o.selected = true;
      selPeritoHonor.appendChild(o);
    }
  }

  const btnHonorarios = document.createElement('button');
  btnHonorarios.type = 'button';
  btnHonorarios.className = 'aud-act-btn prim';
  btnHonorarios.dataset.role = 'aud-honorarios-inserir';
  btnHonorarios.textContent = 'Inserir honorários';
  btnHonorarios.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnHonorarios.addEventListener('click', () => {
    if (!selPeritoHonor.value) {
      mostrarToast('Escolha o perito para montar os honorários.', { tipo: 'aviso' });
      return;
    }
    inserirItem({
      id: 'aud_honorarios_pericia',
      titulo: `Honorários — ${selPeritoHonor.value}`,
      grupo: 'acordo',
      html: montarHtmlHonorarios(selPeritoHonor.value, cfg.peritos, cfg.templateHonorarios),
    });
  });
  boxHonorarios.append(selPeritoHonor, btnHonorarios);

  // ── Editor HTML (botão direito em qualquer botão de inserção) ──
  function abrirEditorHtmlItem(item: ItemTextoAud): void {
    const overlay = document.createElement('div');
    overlay.className = 'aud-modal-overlay';
    overlay.dataset.role = 'aud-editor-html';

    const dlg = document.createElement('section');
    dlg.className = 'aud-modal';

    const headM = document.createElement('div');
    headM.className = 'aud-modal-head';
    const titulo = document.createElement('h3');
    titulo.textContent = `✏️ Editar HTML — ${item.titulo}`;
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.className = 'aud-icon-btn';
    btnX.textContent = '✕';
    btnX.title = 'Fechar';
    headM.append(titulo, btnX);

    const corpo = document.createElement('div');
    corpo.className = 'aud-modal-body';

    const toolbar = document.createElement('div');
    toolbar.className = 'aud-toolbar';
    toolbar.dataset.role = 'aud-editor-toolbar';

    const editor = document.createElement('div');
    editor.className = 'aud-html-editor';
    editor.dataset.role = 'aud-editor-conteudo';
    editor.contentEditable = 'true';
    editor.spellcheck = false;
    editor.innerHTML = sanitizarHtmlAud(item.html);

    const obterParagrafoAtual = (): HTMLElement | null => {
      const sel = (shadow as unknown as { getSelection?: () => Selection | null }).getSelection?.() ?? window.getSelection();
      let node: Node | null = sel?.anchorNode ?? null;
      while (node && node !== editor) {
        if (node.nodeType === Node.ELEMENT_NODE && /^(P|DIV)$/i.test((node as HTMLElement).tagName)) {
          return node as HTMLElement;
        }
        node = node.parentNode;
      }
      return editor.querySelector('p');
    };

    const addTb = (rotulo: string, dica: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = rotulo;
      b.title = dica;
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', () => {
        editor.focus();
        fn();
      });
      toolbar.appendChild(b);
    };
    addTb('B', 'Negrito (Ctrl+B)', () => document.execCommand('bold'));
    addTb('I', 'Itálico (Ctrl+I)', () => document.execCommand('italic'));
    addTb('U', 'Sublinhado (Ctrl+U)', () => document.execCommand('underline'));
    addTb('≡', 'Justificar (Ctrl+J)', () => {
      const p = obterParagrafoAtual();
      if (p) p.style.textAlign = 'justify';
      else document.execCommand('justifyFull');
    });
    addTb('→|', 'Recuo 3cm', () => {
      const p = obterParagrafoAtual();
      if (p) p.style.textIndent = '3cm';
      else document.execCommand('indent');
    });
    addTb('←|', 'Remover recuo', () => {
      const p = obterParagrafoAtual();
      if (p) {
        p.style.textIndent = '';
        p.style.marginLeft = '';
      } else {
        document.execCommand('outdent');
      }
    });
    addTb('¶', 'Parágrafo', () => document.execCommand('formatBlock', false, 'p'));
    addTb('Tx', 'Remover formatação', () => document.execCommand('removeFormat'));

    const dica = document.createElement('div');
    dica.className = 'aud-hint';
    dica.textContent =
      'Mesmo HTML do CKEditor do PJe. O texto é inserido exatamente como estiver aqui.';

    corpo.append(toolbar, dica, editor);

    const foot = document.createElement('div');
    foot.className = 'aud-modal-foot';
    const btnCancelar = document.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.className = 'sec';
    btnCancelar.textContent = 'Cancelar';
    const btnSalvar = document.createElement('button');
    btnSalvar.type = 'button';
    btnSalvar.className = 'ok';
    btnSalvar.dataset.role = 'aud-editor-salvar';
    btnSalvar.textContent = '💾 Salvar texto';

    const fechar = () => overlay.remove();
    btnX.addEventListener('click', fechar);
    btnCancelar.addEventListener('click', fechar);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) fechar();
    });
    btnSalvar.addEventListener('click', () => {
      const html = sanitizarHtmlAud(editor.innerHTML);
      if (!html) {
        mostrarToast('O texto não pode ficar vazio.', { tipo: 'aviso' });
        return;
      }
      item.html = html;
      salvarConfigAud(cfg);
      fechar();
      renderItens();
      mostrarToast(`💾 Texto salvo: ${item.titulo}`, { tipo: 'sucesso', duracaoMs: 2000 });
    });

    foot.append(btnCancelar, btnSalvar);
    dlg.append(headM, corpo, foot);
    overlay.appendChild(dlg);
    shadow.appendChild(overlay);
    editor.focus();
  }

  function criarSecaoAcoes(): HTMLElement {
    const sec = document.createElement('section');
    sec.dataset.role = 'aud-acoes';

    const h = document.createElement('div');
    h.className = 'aud-grp-title';
    h.textContent = 'Ações';

    sec.append(h, rowAcoesAud, boxGigs, boxInfojudCpf, boxCep, boxSiscon);
    return sec;
  }

  const secAcoes = criarSecaoAcoes();
  body.append(bodyItens, secAcoes);

  function renderItens() {
    bodyItens.replaceChildren();
    if (!perfilAtivo) {
      const empty = document.createElement('div');
      empty.className = 'aud-empty';
      empty.textContent = 'Nenhum perfil AUD configurado.';
      bodyItens.appendChild(empty);
      itensVisiveisAtuais = [];
      return;
    }

    const filtrados = filtrarItensAud(perfilAtivo, termoBusca);
    itensVisiveisAtuais = filtrados;

    if (filtrados.length === 0 && termoBusca.trim()) {
      const empty = document.createElement('div');
      empty.className = 'aud-empty';
      empty.textContent = `Nenhum trecho encontrado para "${termoBusca}".`;
      bodyItens.appendChild(empty);
    }

    for (const grp of ORDEM_GRUPOS) {
      const doGrupo = filtrados.filter((i) => i.grupo === grp);
      const temHonorarios = grp === 'acordo' && !termoBusca.trim();
      if (doGrupo.length === 0 && !temHonorarios) continue;

      const sec = document.createElement('section');
      const h = document.createElement('div');
      h.className = 'aud-grp-title';
      h.textContent = ROTULO_GRUPO[grp];

      if (doGrupo.length > 0) {
        const grid = document.createElement('div');
        grid.className = 'aud-grid';
        for (const item of doGrupo) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'aud-btn';
          b.dataset.audItemId = item.id;
          b.textContent = item.titulo;
          b.title = 'Clique: inserir na ata • Botão direito: editar o HTML';
          // Impede roubar foco do CKEditor 5 ao clicar durante audiência ao vivo
          b.addEventListener('mousedown', (ev) => ev.preventDefault());
          b.addEventListener('click', () => inserirItem(item));
          b.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            abrirEditorHtmlItem(item);
          });
          grid.appendChild(b);
        }
        sec.appendChild(h);
        sec.appendChild(grid);
      } else {
        sec.appendChild(h);
      }

      if (temHonorarios) sec.appendChild(boxHonorarios);
      bodyItens.appendChild(sec);
    }
  }

  function atualizarBotaoGravacao() {
    const proxNum = sequenciaGravacao.preverProximoNumero();
    btnGravacao.textContent = `🎥 Gravação (${proxNum})`;
  }

  function renderTudo() {
    renderPerfisSelect();
    renderPeritosSelect();
    atualizarBadgeJulgamento();
    atualizarBotaoGravacao();
    renderItens();
  }

  // Captura passiva do último range válido do CKEditor quando o usuário digita/clica na ata
  const onSelectionChange = () => {
    const ed = localizarEditor();
    if (!ed?.ckeditorInstance) return;
    try {
      const r = [...ed.ckeditorInstance.model.document.selection.getRanges()][0];
      if (r) ultimoRangeConhecido = r;
    } catch {
      // ignora
    }
  };
  document.addEventListener('selectionchange', onSelectionChange, { passive: true });

  selPerfil.addEventListener('change', () => {
    perfilAtivo = cfg.perfis.find((p) => p.id === selPerfil.value) ?? cfg.perfis[0] ?? null;
    atualizarBadgeJulgamento();
    renderItens();
  });

  btnDataJulg.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnDataJulg.addEventListener('click', () => {
    boxGigs.hidden = true;
    boxData.hidden = !boxData.hidden;
    if (!boxData.hidden) inpDataSessao.focus();
  });

  btnDataAplicar.addEventListener('click', () => {
    const br = formatarDataIsoParaBr(inpDataSessao.value);
    if (!br) {
      mostrarToast('Selecione uma data válida.', { tipo: 'aviso' });
      return;
    }
    const pid = obterPerfilIdAtual();
    sequencia.definirDataSessao(pid, br);
    atualizarBadgeJulgamento();
    boxData.hidden = true;
    mostrarToast(`📅 Data de julgamento desta sessão (${perfilAtivo?.titulo ?? pid}): ${br}`, {
      tipo: 'sucesso',
      duracaoMs: 2600,
    });
    localizarEditor()?.focus?.();
  });

  btnDataPadrao.addEventListener('click', () => {
    const pid = obterPerfilIdAtual();
    sequencia.limparDataSessao(pid);
    atualizarBadgeJulgamento();
    boxData.hidden = true;
    mostrarToast('📅 Data de julgamento restaurada para a 2ª sexta padrão.', { tipo: 'info', duracaoMs: 2200 });
    localizarEditor()?.focus?.();
  });

  btnResetJulg.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnResetJulg.addEventListener('click', () => {
    const pid = obterPerfilIdAtual();
    const { data } = sequencia.obterDataJulgamentoEfetiva(pid);
    sequencia.resetar(data, pid);
    atualizarBadgeJulgamento();
    mostrarToast('↺ Horário de julgamento resetado para 13h00.', { tipo: 'info', duracaoMs: 2000 });
  });

  btnAbrirPje.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnAbrirPje.addEventListener('click', async () => {
    const cnj = extrairCnj();
    if (!cnj) {
      mostrarToast('Número CNJ do processo não encontrado nesta tela /aud.', { tipo: 'aviso' });
      return;
    }
    btnAbrirPje.disabled = true;
    try {
      const idProc = await resolverIdProcessoPorCnjAud(cnj, pjeClient);
      if (!idProc) {
        mostrarToast(`Processo ${cnj} não localizado na API do PJe.`, { tipo: 'aviso' });
        return;
      }
      abrirNovaAba(`${originPje}/pjekz/processo/${idProc}/detalhe`);
      mostrarToast(`🔗 Abrindo ${cnj} no PJe...`, { tipo: 'sucesso', duracaoMs: 2000 });
    } catch (err) {
      mostrarToast(`❌ Erro ao abrir PJe: ${err instanceof Error ? err.message : String(err)}`, { tipo: 'erro' });
    } finally {
      btnAbrirPje.disabled = false;
    }
  });

  btnAbrirGigs.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnAbrirGigs.addEventListener('click', () => {
    boxData.hidden = true;
    boxGigs.hidden = !boxGigs.hidden;
    if (!boxGigs.hidden) inpGigsTexto.focus();
  });

  async function enviarGigsAta() {
    const cnj = extrairCnj();
    if (!cnj) {
      mostrarToast('Número CNJ do processo não encontrado nesta tela /aud.', { tipo: 'aviso' });
      return;
    }
    btnGigsEnviar.disabled = true;
    try {
      const res = await criarGigsAtaSemPrazoPorCnj({
        numeroCnj: cnj,
        complemento: inpGigsTexto.value,
        client: pjeClient,
      });
      inpGigsTexto.value = '';
      boxGigs.hidden = true;
      mostrarToast(`📌 GIGS criado: ${res.observacao}`, { tipo: 'sucesso', duracaoMs: 3000 });
      localizarEditor()?.focus?.();
    } catch (err) {
      mostrarToast(`❌ GIGS: ${err instanceof Error ? err.message : String(err)}`, { tipo: 'erro' });
    } finally {
      btnGigsEnviar.disabled = false;
    }
  }

  btnGigsEnviar.addEventListener('click', () => { void enviarGigsAta(); });
  inpGigsTexto.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void enviarGigsAta();
    } else if (ev.key === 'Escape') {
      boxGigs.hidden = true;
      localizarEditor()?.focus?.();
    }
  });

  btnGravacao.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnGravacao.addEventListener('click', async () => {
    const cnj = extrairCnj();
    if (!cnj) {
      mostrarToast('Número CNJ do processo não encontrado nesta tela /aud.', { tipo: 'aviso' });
      return;
    }
    btnGravacao.disabled = true;
    try {
      const res = await executarGravacaoAtaViaApi({
        numeroCnj: cnj,
        sequenciaGravacao,
        catalogo: opts.catalogo,
        client: pjeClient,
        executarAcaoDoCatalogo: opts.executarAcaoDoCatalogo,
      });
      atualizarBotaoGravacao();
      if (res.juntadaExecutada) {
        const vinculos = res.vinculosExecutados?.length
          ? ` + vínculo(s): ${res.vinculosExecutados.join(', ')}`
          : '';
        const via = res.origem === 'botao-catalogo' ? ' (botão do robô)' : ' via API';
        mostrarToast(`🎥 ${res.observacaoGigs} + juntada "Gravação"${via}${vinculos}!`, {
          tipo: 'sucesso',
          duracaoMs: 3600,
        });
      } else {
        mostrarToast(`🎥 GIGS criado (${res.observacaoGigs}). ${res.avisoJuntada ?? ''}`, {
          tipo: 'aviso',
          duracaoMs: 4200,
        });
      }
      localizarEditor()?.focus?.();
    } catch (err) {
      mostrarToast(`❌ Gravação: ${err instanceof Error ? err.message : String(err)}`, { tipo: 'erro' });
    } finally {
      btnGravacao.disabled = false;
    }
  });

  function abrirDialogCitacao(
    cnj: string,
    resultado: ResultadoConsultaEcarta,
  ): { setStatusJuntada: (texto: string) => void } {
    shadow.querySelector('[data-role="aud-citacao-dialog"]')?.remove();

    const overlay = document.createElement('div');
    overlay.className = 'aud-modal-overlay';
    overlay.dataset.role = 'aud-citacao-dialog';

    const dlg = document.createElement('section');
    dlg.className = 'aud-modal';

    const headM = document.createElement('div');
    headM.className = 'aud-modal-head';
    const titulo = document.createElement('h3');
    titulo.textContent = `📬 Citação / eCarta — ${cnj}`;
    const btnX = document.createElement('button');
    btnX.type = 'button';
    btnX.className = 'aud-icon-btn';
    btnX.textContent = '✕';
    btnX.title = 'Fechar';
    headM.append(titulo, btnX);

    const corpo = document.createElement('div');
    corpo.className = 'aud-modal-body';

    if (!resultado.ok) {
      const aviso = document.createElement('div');
      aviso.className = 'aud-cit-evid';
      aviso.textContent = resultado.motivo || 'Falha ao consultar o eCarta.';
      corpo.appendChild(aviso);

      if (resultado.sessaoExpirada && resultado.loginUrl) {
        const btnLogin = document.createElement('button');
        btnLogin.type = 'button';
        btnLogin.className = 'aud-act-btn pje';
        btnLogin.textContent = '🔑 Abrir login do eCarta';
        btnLogin.addEventListener('click', () => abrirNovaAba(resultado.loginUrl!));
        corpo.appendChild(btnLogin);
      }
    } else if (resultado.itens.length === 0) {
      const vazio = document.createElement('div');
      vazio.className = 'aud-empty';
      vazio.textContent = resultado.motivo || 'Nenhuma carta encontrada no eCarta para este processo.';
      corpo.appendChild(vazio);
    } else {
      const resumo = document.createElement('div');
      resumo.className = 'aud-hint';
      resumo.textContent = `${resultado.itens.length} destinatário(s) mais recente(s) (de ${resultado.totalLinhasBrutas} registro(s) no eCarta).`;
      corpo.appendChild(resumo);

      const renderCard = (it: ItemEcartaCompilado) => {
        const card = document.createElement('div');
        card.className = 'aud-cit-card';

        const topo = document.createElement('div');
        topo.className = 'aud-cit-head';
        const dest = document.createElement('span');
        dest.className = 'aud-cit-dest';
        dest.textContent = it.destinatario || '(Destinatário não informado)';

        const badge = document.createElement('span');
        const ehDev = /devolvid|rejeitad/i.test(it.status) || it.falsoPositivo;
        const ehEnt = /entregue/i.test(it.status) && !ehDev;
        badge.className = `aud-cit-badge ${ehDev ? 'err' : ehEnt ? 'ok' : 'warn'}`;
        badge.textContent = it.falsoPositivo ? `${it.status} (falso positivo)` : it.status;
        topo.append(dest, badge);
        card.appendChild(topo);

        const meta = document.createElement('div');
        meta.className = 'aud-cit-meta';
        const partesMeta = [
          it.dataEnvio ? `Envio: ${it.dataEnvio}` : '',
          !ehDev && it.dataEntrega ? `Entrega: ${it.dataEntrega}` : '',
          it.idPje ? `ID PJe: ${it.idPje}` : '',
          it.objetoCodigo ? `Objeto: ${it.objetoCodigo}` : '',
        ].filter(Boolean);
        meta.textContent = partesMeta.join(' • ');
        card.appendChild(meta);

        if (it.evidencia) {
          const ev = document.createElement('div');
          ev.className = 'aud-cit-evid';
          ev.textContent = `└ Evidência: ${it.evidencia}`;
          card.appendChild(ev);
        }

        return card;
      };

      for (const it of resultado.itens) {
        corpo.appendChild(renderCard(it));
      }
    }

    const foot = document.createElement('div');
    foot.className = 'aud-modal-foot';
    foot.style.alignItems = 'center';

    const statusJuntada = document.createElement('span');
    statusJuntada.className = 'aud-cit-status';
    statusJuntada.dataset.role = 'aud-citacao-status';
    statusJuntada.textContent =
      resultado.ok && resultado.itens.length > 0 ? '⏳ Juntando certidão via API...' : '';

    const btnFechar = document.createElement('button');
    btnFechar.type = 'button';
    btnFechar.className = 'sec';
    btnFechar.textContent = 'Fechar';

    const fechar = () => overlay.remove();
    btnX.addEventListener('click', fechar);
    btnFechar.addEventListener('click', fechar);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) fechar();
    });

    foot.append(statusJuntada, btnFechar);
    dlg.append(headM, corpo, foot);
    overlay.appendChild(dlg);
    shadow.appendChild(overlay);

    return {
      setStatusJuntada: (texto: string) => {
        statusJuntada.textContent = texto;
      },
    };
  }

  btnCitacao.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnCitacao.addEventListener('click', async () => {
    const cnj = extrairCnj();
    if (!cnj) {
      mostrarToast('Número CNJ do processo não encontrado nesta tela /aud.', { tipo: 'aviso' });
      return;
    }
    btnCitacao.disabled = true;
    const rotuloOrig = btnCitacao.textContent;
    btnCitacao.textContent = '⏳ eCarta...';
    try {
      const [resEcarta, idProcesso] = await Promise.all([
        consultarEcartaProcesso(cnj, { transport: opts.ecartaTransport }),
        resolverIdProcessoPorCnjAud(cnj, pjeClient).catch(() => null),
      ]);

      // 1) Cria o dialog com os resultados no ambiente /aud
      const dlg = abrirDialogCitacao(cnj, resEcarta);

      // 3) Abre o processo em nova aba do PJe sem mudar foco para ela
      if (idProcesso) {
        abrirAbaSegundoPlano(`${originPje}/pjekz/processo/${idProcesso}/detalhe`);
      }

      // 2) Executa silenciosamente a juntada via API (Anexar -> Carta)
      if (resEcarta.ok && resEcarta.itens.length > 0) {
        if (!idProcesso) {
          dlg.setStatusJuntada('⚠️ Processo não localizado no PJe para juntada automática.');
          return;
        }
        try {
          const htmlJuntada = gerarHtmlCartaParaJuntada(resEcarta.itens);
          const juntada = await juntarResultadoCartaViaApi({
            idProcesso,
            htmlJuntada,
            catalogo: opts.catalogo,
            client: pjeClient,
          });
          dlg.setStatusJuntada(`✅ Certidão juntada via API (ID #${juntada.idDoc}).`);
          mostrarToast(`📬 Citação juntada via API (#${juntada.idDoc})!`, {
            tipo: 'sucesso',
            duracaoMs: 3200,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          dlg.setStatusJuntada(`❌ Falha na juntada: ${msg}`);
          mostrarToast(`❌ Juntada Citação: ${msg}`, { tipo: 'erro', duracaoMs: 3600 });
        }
      }
    } catch (err) {
      mostrarToast(`❌ Citação: ${err instanceof Error ? err.message : String(err)}`, {
        tipo: 'erro',
        duracaoMs: 3600,
      });
    } finally {
      btnCitacao.disabled = false;
      btnCitacao.textContent = rotuloOrig;
    }
  });

  btnRetrair.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnRetrair.addEventListener('click', () => {
    const retraido = dock.classList.toggle('retraido');
    btnRetrair.textContent = retraido ? '◀' : '▶';
  });

  btnImportar.addEventListener('click', () => inpFile.click());
  inpFile.addEventListener('change', async () => {
    const arq = inpFile.files?.[0];
    if (!arq) return;
    try {
      const novoCfg = importarPerfisAudJson(await arq.text());
      cfg = salvarConfigAud(novoCfg);
      perfilAtivo = selecionarPerfilPorDia(cfg.perfis) ?? cfg.perfis[0] ?? null;
      renderTudo();
      mostrarToast(`📥 ${cfg.perfis.length} perfil(is) AUD importado(s).`, { tipo: 'sucesso' });
    } catch (err) {
      mostrarToast(`❌ ${err instanceof Error ? err.message : String(err)}`, { tipo: 'erro' });
    }
  });

  inpBusca.addEventListener('input', () => {
    termoBusca = inpBusca.value;
    renderItens();
  });
  inpBusca.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && itensVisiveisAtuais[0]) {
      ev.preventDefault();
      inserirItem(itensVisiveisAtuais[0]);
      termoBusca = '';
      inpBusca.value = '';
      renderItens();
    } else if (ev.key === 'Escape') {
      termoBusca = '';
      inpBusca.value = '';
      renderItens();
      localizarEditor()?.focus?.();
    }
  });

  renderTudo();

  return {
    host,
    shadow,
    inserirItem,
    recarregarConfig(novaCfg: ConfigAudTempoReal) {
      cfg = novaCfg;
      perfilAtivo = selecionarPerfilPorDia(cfg.perfis) ?? cfg.perfis[0] ?? null;
      renderTudo();
    },
    destruir() {
      document.removeEventListener('selectionchange', onSelectionChange);
      window.removeEventListener('resize', salvarLayoutAud);
      host.remove();
    },
  };
}
