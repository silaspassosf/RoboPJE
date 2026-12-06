import {
  ConfigAudTempoReal,
  GerenciadorSequenciaJulgamento,
  GrupoItemAud,
  ItemTextoAud,
  calcularSegundaSextaSeguinte,
  carregarConfigAud,
  filtrarItensAud,
  importarPerfisAudJson,
  prepararHtmlParaInsercao,
  salvarConfigAud,
  selecionarPerfilPorDia,
} from '@/modules/aud/tempo-real-motor';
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
  localizarEditorFn?: () => EditorElementLike | null;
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
  position: fixed; top: 68px; right: 14px; width: 320px; max-height: 82vh; z-index: 2147483645;
  background: #ffffff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, .28); display: flex; flex-direction: column; overflow: hidden;
  transition: width .15s ease;
}
.aud-dock.retraido { width: 46px; }
.aud-dock.retraido .aud-body, .aud-dock.retraido .aud-subbar, .aud-dock.retraido .aud-title { display: none; }
.aud-head {
  background: #0f172a; color: #f8fafc; padding: 8px 10px; display: flex; align-items: center; gap: 6px;
}
.aud-title { font: 700 12.5px system-ui; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aud-icon-btn {
  background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 6px;
  padding: 4px 7px; font: 700 11px system-ui; cursor: pointer;
}
.aud-icon-btn:hover { background: #334155; }
.aud-subbar {
  background: #f1f5f9; border-bottom: 1px solid #e2e8f0; padding: 7px 9px;
  display: flex; flex-direction: column; gap: 6px;
}
.aud-row { display: flex; align-items: center; gap: 5px; }
.aud-select, .aud-search {
  flex: 1; border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 8px;
  font: 600 11.5px system-ui; background: #fff; color: #0f172a; outline: none;
}
.aud-search:focus { border-color: #2563eb; }
.aud-julg {
  display: inline-flex; align-items: center; gap: 5px; font: 700 11px system-ui;
  background: #dbeafe; color: #1e40af; padding: 3px 7px; border-radius: 999px;
}
.aud-body { padding: 8px 9px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 8px; }
.aud-grp-title {
  font: 700 10.5px system-ui; text-transform: uppercase; letter-spacing: .04em; color: #64748b;
  display: flex; align-items: center; gap: 6px; margin-bottom: 4px;
}
.aud-grp-title::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; }
.aud-grid { display: flex; flex-wrap: wrap; gap: 5px; }
.aud-btn {
  flex: 1 1 46%; background: #eff6ff; color: #1e3a8a; border: 1px solid #bfdbfe; border-radius: 7px;
  padding: 6px 8px; font: 600 12px/1.25 system-ui; text-align: left; cursor: pointer;
}
.aud-btn:hover { background: #dbeafe; border-color: #60a5fa; }
.aud-empty { text-align: center; color: #64748b; font-size: 12px; padding: 14px 6px; }
`;

const ROTULO_GRUPO: Record<GrupoItemAud, string> = {
  base: 'Base da Ata',
  termos: 'Termos & Depoimentos',
  peritos: 'Perícias',
  encerramento: 'Encerramento',
};

const ORDEM_GRUPOS: readonly GrupoItemAud[] = ['base', 'termos', 'peritos', 'encerramento'];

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

  rowPerfil.append(selPerfil, badgeJulg, btnResetJulg);

  const inpBusca = document.createElement('input');
  inpBusca.type = 'search';
  inpBusca.className = 'aud-search';
  inpBusca.dataset.role = 'aud-busca';
  inpBusca.placeholder = 'Filtrar trecho... (Enter insere o 1º)';

  subbar.append(rowPerfil, inpBusca);

  const body = document.createElement('div');
  body.className = 'aud-body';

  dock.append(head, subbar, body);
  shadow.append(style, dock);
  document.body.appendChild(host);

  let cfg = opts.config ?? carregarConfigAud();
  const sequencia =
    opts.sequencia ??
    new GerenciadorSequenciaJulgamento(
      undefined,
      cfg.horaInicioJulgamentoMin,
      cfg.passoJulgamentoMin,
    );
  const localizarEditor = opts.localizarEditorFn ?? (() => localizarEditorCKEditor(document));

  let perfilAtivo = selecionarPerfilPorDia(cfg.perfis) ?? cfg.perfis[0] ?? null;
  let termoBusca = '';
  let ultimoRangeConhecido: unknown = null;
  let itensVisiveisAtuais: ItemTextoAud[] = [];

  function atualizarBadgeJulgamento() {
    const data = calcularSegundaSextaSeguinte();
    const prox = sequencia.preverProximoHorario(data);
    badgeJulg.textContent = `Julg: ${prox}`;
    badgeJulg.title = `Próxima designação (${data}): ${prox}`;
  }

  function inserirItem(item: ItemTextoAud): ResultadoInsercaoAud {
    const editor = localizarEditor();
    const preparo = prepararHtmlParaInsercao(item.html, {
      offsetEncerramentoMin: cfg.offsetEncerramentoMin,
      sequencia,
    });

    const res = inserirHtmlNoEditor(editor, preparo.htmlFinal, ultimoRangeConhecido);
    if (res.ok) {
      // Só consome o próximo horário %JHORA% DEPOIS de confirmar a inserção!
      if (preparo.usouJulgamento && preparo.dataJulgamento) {
        sequencia.confirmarConsumo(preparo.dataJulgamento);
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

  function renderItens() {
    body.replaceChildren();
    if (!perfilAtivo) {
      const empty = document.createElement('div');
      empty.className = 'aud-empty';
      empty.textContent = 'Nenhum perfil AUD configurado.';
      body.appendChild(empty);
      itensVisiveisAtuais = [];
      return;
    }

    const filtrados = filtrarItensAud(perfilAtivo, termoBusca);
    itensVisiveisAtuais = filtrados;

    if (filtrados.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'aud-empty';
      empty.textContent = `Nenhum trecho encontrado para "${termoBusca}".`;
      body.appendChild(empty);
      return;
    }

    for (const grp of ORDEM_GRUPOS) {
      const doGrupo = filtrados.filter((i) => i.grupo === grp);
      if (doGrupo.length === 0) continue;

      const sec = document.createElement('section');
      const h = document.createElement('div');
      h.className = 'aud-grp-title';
      h.textContent = ROTULO_GRUPO[grp];

      const grid = document.createElement('div');
      grid.className = 'aud-grid';

      for (const item of doGrupo) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'aud-btn';
        b.dataset.audItemId = item.id;
        b.textContent = item.titulo;
        // Impede roubar foco do CKEditor 5 ao clicar durante audiência ao vivo
        b.addEventListener('mousedown', (ev) => ev.preventDefault());
        b.addEventListener('click', () => inserirItem(item));
        grid.appendChild(b);
      }

      sec.append(h, grid);
      body.appendChild(sec);
    }
  }

  function renderTudo() {
    renderPerfisSelect();
    atualizarBadgeJulgamento();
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
    renderItens();
  });

  btnResetJulg.addEventListener('mousedown', (ev) => ev.preventDefault());
  btnResetJulg.addEventListener('click', () => {
    sequencia.resetar(calcularSegundaSextaSeguinte());
    atualizarBadgeJulgamento();
    mostrarToast('↺ Horário de julgamento resetado para 13h00.', { tipo: 'info', duracaoMs: 2000 });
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
      host.remove();
    },
  };
}
