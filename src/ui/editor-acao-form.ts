import {
  AcaoBotaoItem,
  CategoriaAcao,
  FaseProcessual,
  GrupoAcoes,
} from '@/core/config/acoes-schema';
import { normalizarTexto } from '@/core/http/pje-client';
import { abrirModalCriarModeloPje } from '@/ui/criar-modelo-modal';

/**
 * Formulário completo de ação (porte do editor do antigo PJeActions):
 * - Tipo de Ação (= categoria/aba) detectado do local onde o modal foi acionado;
 * - campos específicos por tipo (despacho, GIGS, anexar, PEC, movimento, ferramentas);
 * - construtores de `comandosEspeciais` (despacho e PEC), vínculos encadeados, cor, visibilidade/fase.
 */

export interface TipoAcaoEditor {
  value: CategoriaAcao;
  label: string;
  vinculoPrefix: string;
}

export const TIPOS_ACAO_EDITOR: TipoAcaoEditor[] = [
  { value: 'despacho', label: 'Despacho / Decisão (Minuta + Intimações + Mov.)', vinculoPrefix: 'Despacho' },
  { value: 'peticao', label: 'Petição (Minuta de Despacho / Decisão / Sentença)', vinculoPrefix: 'Petição' },
  { value: 'autogigs', label: 'GIGS / Comentário / Lembrete', vinculoPrefix: 'AutoGigs' },
  { value: 'anexar', label: 'Anexar Documento / Certidão', vinculoPrefix: 'Anexar' },
  { value: 'comunicacao', label: 'Comunicação Processual / PEC', vinculoPrefix: 'Comunicação' },
  { value: 'movimento', label: 'Movimentar Tarefa / Fluxo', vinculoPrefix: 'Movimento' },
  { value: 'ferramentas', label: 'Ferramentas API / Utilitários (Partes, 100% Digital, BNDT, Timeline)', vinculoPrefix: 'Ferramentas' },
];

const VINCULOS_FIXOS: Array<{ valor: string; nome: string; rotulo: string }> = [
  { valor: 'Variados|Atualizar Timeline', nome: 'Atualizar Timeline', rotulo: 'Sistema' },
  { valor: 'Atualizar Pagina|Atualizar Pagina', nome: 'Atualizar Página', rotulo: 'Sistema' },
  { valor: 'Fechar Pagina|Fechar Pagina', nome: 'Fechar Página', rotulo: 'Sistema' },
];

export const normalizarEditor = normalizarTexto;

function ehSim(v: unknown): boolean {
  return ['sim', 'true', '1', 's', 'yes'].includes(normalizarEditor(v));
}

export function normalizarCorHex(cor: unknown, fallback = '#0080ff'): string {
  const s = String(cor ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function corTexto(hex: string): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return '#ffffff';
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 165 ? '#111827' : '#ffffff';
}

export function parseCmdEditor(str: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const m = String(str ?? '').match(/\[([^\]]+)\]/);
  if (!m?.[1]) return out;
  for (const p of m[1].split(';')) {
    const idx = p.indexOf(':');
    if (idx === -1) continue;
    const k = normalizarEditor(p.slice(0, idx));
    if (k) out[k] = p.slice(idx + 1).trim();
  }
  return out;
}

export function corPadraoPorTipo(tipo: CategoriaAcao): string {
  switch (tipo) {
    case 'despacho':
      return '#0080ff';
    case 'peticao':
      return '#6d28d9';
    case 'autogigs':
      return '#008040';
    case 'anexar':
    case 'comunicacao':
      return '#ff8000';
    case 'movimento':
      return '#b22222';
    default:
      return '#0f766e';
  }
}

export function payloadPadraoPorTipo(tipo: CategoriaAcao): Record<string, unknown> {
  switch (tipo) {
    case 'despacho':
    case 'peticao':
      return {
        tipo: 'Despacho',
        descricao: 'Despacho',
        sigilo: 'nao',
        modelo: '',
        juiz: '',
        responsavel: '',
        assinar: 'nao',
        colarMarcador: 'nao',
        comandosEspeciais:
          '[intimar:sim;prazo:5;destinatario:Todos;perito:não;domicilio:não;enviarpec:não;movimento:nenhum;]',
      };
    case 'autogigs':
      return {
        tipo: 'prazo',
        tipo_atividade: 'Prazo',
        prazo: '1',
        responsavel: '',
        responsavel_processo: '',
        observacao: '',
        salvar: 'sim',
      };
    case 'anexar':
      return {
        tipo: 'Certidão',
        descricao: '',
        sigilo: 'não',
        modelo: '',
        assinar: 'não',
        colarMarcador: 'nao',
      };
    case 'comunicacao':
      return {
        tipo: 'Intimação',
        subtipo: 'Intimação',
        tipo_prazo: 'Dias Úteis',
        prazo: '5',
        descricao: 'Intimação',
        sigilo: 'nao',
        modelo: '',
        salvar: 'nao',
        fluxo: 'nao',
        colarMarcador: 'nao',
        comandosEspeciais: '[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]',
      };
    case 'movimento':
      return { destino: 'Aguardando Prazo', juiz: '', chip: '', responsavel: '' };
    default:
      return { id: 'Guardar Dados Partes' };
  }
}

export interface ContextoNovaAcao {
  fase?: FaseProcessual;
  cor?: string;
  payload?: Record<string, unknown>;
  /** Aba/divisor de onde o "➕" foi acionado (exibido no topo do modal). */
  origem?: { aba?: string; divisor?: string };
}

const CAMPOS_HERDAVEIS: Record<string, string[]> = {
  despacho: ['tipo', 'sigilo', 'assinar', 'juiz', 'responsavel', 'comandosEspeciais'],
  peticao: ['tipo', 'sigilo', 'assinar', 'juiz', 'responsavel', 'comandosEspeciais'],
  autogigs: ['tipo', 'tipo_atividade', 'prazo', 'responsavel', 'responsavel_processo', 'salvar'],
  anexar: ['tipo', 'sigilo', 'assinar'],
  comunicacao: ['tipo', 'subtipo', 'tipo_prazo', 'prazo', 'sigilo', 'salvar', 'fluxo', 'comandosEspeciais'],
  movimento: ['juiz', 'chip', 'responsavel'],
  ferramentas: [],
};

function contextoPorRotuloPec(rotulo: string): Record<string, unknown> | null {
  const r = normalizarEditor(rotulo);
  if (r.includes('intima')) return { tipo: 'Intimação', subtipo: 'Intimação' };
  if (r.includes('mandado')) return { tipo: 'Mandado', subtipo: 'Mandado' };
  if (r.includes('edital')) return { tipo: 'Edital', subtipo: 'Edital' };
  if (r.includes('notifica')) return { tipo: 'Notificação Inicial', subtipo: 'Notificação' };
  if (r.includes('oficio') || r.includes('ofício')) return { tipo: 'Ofício', subtipo: 'Ofício' };
  return null;
}

/**
 * Detecta automaticamente, pelo local onde "➕" foi acionado (aba/divisor), a cor, a fase
 * e os parâmetros típicos herdados da última ação da mesma seção.
 */
export function detectarContextoNovaAcao(
  grupo: GrupoAcoes,
  divisorId?: string | null,
  faseAtiva?: FaseProcessual,
): ContextoNovaAcao {
  let inicio = 0;
  let rotuloDivisor = '';
  let faseDivisor: FaseProcessual | undefined;
  if (divisorId) {
    const idx = grupo.itens.findIndex((i) => i.id === divisorId);
    if (idx >= 0) {
      inicio = idx + 1;
      const d = grupo.itens[idx];
      if (d?.tipo === 'divisor') {
        rotuloDivisor = d.rotulo;
        faseDivisor = d.fase;
      }
    }
  }
  const secao: AcaoBotaoItem[] = [];
  for (let i = inicio; i < grupo.itens.length; i++) {
    const it = grupo.itens[i];
    if (!it) continue;
    if (it.tipo === 'divisor') {
      if (divisorId) break;
      continue;
    }
    if (!it.oculto) secao.push(it);
  }
  const base = secao[secao.length - 1] ?? grupo.itens.filter((i): i is AcaoBotaoItem => i.tipo === 'acao').pop();

  const payload: Record<string, unknown> = {};
  if (base) {
    for (const k of CAMPOS_HERDAVEIS[grupo.id] ?? []) {
      if (base.payload[k] !== undefined) payload[k] = base.payload[k];
    }
  }
  if (grupo.id === 'comunicacao' && rotuloDivisor) {
    Object.assign(payload, contextoPorRotuloPec(rotuloDivisor) ?? {});
  }

  const fase =
    faseDivisor && faseDivisor !== 'todas'
      ? faseDivisor
      : base?.fase && base.fase !== 'todas'
        ? base.fase
        : faseAtiva && faseAtiva !== 'todas'
          ? faseAtiva
          : undefined;

  return {
    fase,
    cor: base?.cor,
    payload,
    origem: { aba: grupo.nome, divisor: rotuloDivisor || undefined },
  };
}

// ───────────────────────── helpers de DOM ─────────────────────────

interface Campo {
  wrap: HTMLElement;
  get: () => string;
  input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}

function mkField(label: string, input: HTMLElement, full = false): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = `rp-field${full ? ' full' : ''}`;
  const lbl = document.createElement('label');
  lbl.textContent = label;
  wrap.append(lbl, input);
  return wrap;
}

function mkText(valor: unknown, placeholder = '', datalist?: string[], textarea = false): Campo {
  const el = document.createElement(textarea ? 'textarea' : 'input') as HTMLInputElement | HTMLTextAreaElement;
  if (el instanceof HTMLInputElement) el.type = 'text';
  el.className = textarea ? 'rp-textarea short' : 'rp-input';
  el.value = valor == null ? '' : String(valor);
  if (placeholder) el.placeholder = placeholder;
  const wrap = document.createElement('div');
  wrap.className = 'rp-field-inner';
  wrap.appendChild(el);
  if (datalist && el instanceof HTMLInputElement) {
    const dl = document.createElement('datalist');
    dl.id = `rp-dl-${Math.random().toString(36).slice(2, 8)}`;
    for (const o of datalist) {
      const op = document.createElement('option');
      op.value = o;
      dl.appendChild(op);
    }
    el.setAttribute('list', dl.id);
    wrap.appendChild(dl);
  }
  return { wrap, get: () => el.value, input: el };
}

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Autocomplete leniente para Tarefa / Destino:
 * - A partir de 3 caracteres digitados, filtra opções por substring (em qualquer posição,
 *   ignorando acentos e maiúsculas; múltiplos termos exigem que todos apareçam).
 * - Seta para baixo (ArrowDown) abre a lista completa mesmo com menos de 3 caracteres.
 */
function mkDestinoAutocomplete(valor: unknown, placeholder: string, opcoes: string[]): Campo {
  const el = document.createElement('input');
  el.type = 'text';
  el.className = 'rp-input';
  el.autocomplete = 'off';
  el.value = valor == null ? '' : String(valor);
  if (placeholder) el.placeholder = placeholder;

  const wrap = document.createElement('div');
  wrap.className = 'rp-field-inner';
  wrap.style.position = 'relative';

  const lista = document.createElement('div');
  lista.className = 'rp-destino-dropdown';
  lista.style.cssText =
    'display:none;position:absolute;left:0;right:0;top:calc(100% + 2px);z-index:9999;' +
    'max-height:220px;overflow-y:auto;background:#ffffff;color:#0f172a;' +
    'border:1px solid #cbd5e1;border-radius:6px;box-shadow:0 8px 20px rgba(15,23,42,0.18);';

  const unicas = Array.from(new Set(opcoes.map((o) => o.trim()).filter(Boolean)));
  let filtradas: string[] = [];
  let idxAtivo = -1;

  const fechar = (): void => {
    lista.style.display = 'none';
    idxAtivo = -1;
  };

  const selecionar = (item: string): void => {
    el.value = item;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    fechar();
  };

  const renderLista = (forcarTodas = false): void => {
    const termo = normalizarBusca(el.value);
    if (!forcarTodas && termo.length < 3) {
      fechar();
      return;
    }

    const palavras = termo.split(/\s+/).filter(Boolean);
    filtradas =
      forcarTodas && termo.length < 3
        ? unicas
        : unicas.filter((op) => {
            const norm = normalizarBusca(op);
            return palavras.every((p) => norm.includes(p));
          });

    lista.innerHTML = '';
    if (filtradas.length === 0) {
      fechar();
      return;
    }

    idxAtivo = -1;
    filtradas.forEach((op, idx) => {
      const row = document.createElement('div');
      row.textContent = op;
      row.dataset.idx = String(idx);
      row.style.cssText =
        'padding:7px 10px;font-size:12.5px;cursor:pointer;border-bottom:1px solid #f1f5f9;' +
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      row.addEventListener('mouseenter', () => {
        idxAtivo = idx;
        atualizarDestaque();
      });
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        selecionar(op);
      });
      lista.appendChild(row);
    });
    lista.style.display = 'block';
  };

  const atualizarDestaque = (): void => {
    const filhos = Array.from(lista.children) as HTMLElement[];
    filhos.forEach((f, i) => {
      f.style.background = i === idxAtivo ? '#e0f2fe' : '#ffffff';
      f.style.fontWeight = i === idxAtivo ? '600' : '400';
    });
    if (idxAtivo >= 0 && filhos[idxAtivo]) {
      filhos[idxAtivo]!.scrollIntoView({ block: 'nearest' });
    }
  };

  el.addEventListener('input', () => renderLista(false));
  el.addEventListener('focus', () => {
    if (normalizarBusca(el.value).length >= 3) renderLista(false);
  });
  el.addEventListener('blur', () => {
    setTimeout(fechar, 120);
  });
  el.addEventListener('keydown', (e) => {
    const aberto = lista.style.display !== 'none';
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!aberto) {
        renderLista(true);
        if (filtradas.length > 0) {
          idxAtivo = 0;
          atualizarDestaque();
        }
      } else if (filtradas.length > 0) {
        idxAtivo = (idxAtivo + 1) % filtradas.length;
        atualizarDestaque();
      }
    } else if (e.key === 'ArrowUp' && aberto && filtradas.length > 0) {
      e.preventDefault();
      idxAtivo = (idxAtivo - 1 + filtradas.length) % filtradas.length;
      atualizarDestaque();
    } else if (e.key === 'Enter' && aberto && idxAtivo >= 0 && filtradas[idxAtivo]) {
      e.preventDefault();
      selecionar(filtradas[idxAtivo]!);
    } else if (e.key === 'Escape' && aberto) {
      e.preventDefault();
      fechar();
    }
  });

  wrap.append(el, lista);
  return { wrap, get: () => el.value, input: el };
}

function mkModeloField(
  valor: unknown,
  placeholder: string,
  obterContexto: () => {
    categoria: CategoriaAcao;
    tipoAto?: string;
    diretoNoEditor?: boolean;
    tituloSugerido?: string;
  },
): Campo & { btnCriar: HTMLButtonElement } {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'rp-input';
  input.style.cssText = 'flex:1;min-width:0;';
  input.value = valor == null ? '' : String(valor);
  if (placeholder) input.placeholder = placeholder;

  const btnCriar = document.createElement('button');
  btnCriar.type = 'button';
  btnCriar.className = 'rp-btn';
  btnCriar.dataset.acao = 'criar-novo-modelo';
  btnCriar.textContent = '✨ Novo Modelo';
  btnCriar.title = 'Criar um novo modelo no PJe via API com editor HTML';
  btnCriar.style.cssText = 'white-space:nowrap;padding:6px 9px;font-size:11.5px;flex-shrink:0;';

  btnCriar.addEventListener('click', () => {
    const ctx = obterContexto();
    abrirModalCriarModeloPje({
      categoria: ctx.categoria,
      tipoAto: ctx.tipoAto,
      diretoNoEditor: ctx.diretoNoEditor,
      tituloSugerido: input.value.trim() || ctx.tituloSugerido || '',
      onCriado: ({ titulo }) => {
        input.value = titulo;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
  });

  const wrap = document.createElement('div');
  wrap.className = 'rp-field-inner';
  wrap.style.cssText = 'flex-direction:row;gap:6px;align-items:center;';
  wrap.append(input, btnCriar);
  return { wrap, get: () => input.value, input, btnCriar };
}

function mkSelect(valor: unknown, opcoes: Array<{ value: string; label: string }>): Campo {
  const sel = document.createElement('select');
  sel.className = 'rp-select';
  const vn = normalizarEditor(valor);
  let casou: string | null = null;
  for (const o of opcoes) {
    const op = document.createElement('option');
    op.value = o.value;
    op.textContent = o.label;
    sel.appendChild(op);
    if (casou === null && normalizarEditor(o.value) === vn) {
      casou = o.value;
    }
  }
  if (casou !== null) {
    // Atribuir `value` após popular as opções é o único jeito confiável de
    // fixar a seleção (o setter de `option.selected` não sobrevive ao append
    // em alguns DOMs, ex.: happy-dom usado nos testes).
    sel.value = casou;
  } else if (valor) {
    const op = document.createElement('option');
    op.value = String(valor);
    op.textContent = `${String(valor)} (atual)`;
    sel.appendChild(op);
    sel.value = String(valor);
  }
  return { wrap: sel, get: () => sel.value, input: sel };
}

const SIM_NAO = [
  { value: 'nao', label: 'Não' },
  { value: 'sim', label: 'Sim' },
];

function mkCor(valor: unknown, fallback: string): Campo & { onChange: (fn: (hex: string) => void) => void } {
  const box = document.createElement('div');
  box.className = 'rp-colorbox';
  const picker = document.createElement('input');
  picker.type = 'color';
  picker.value = normalizarCorHex(valor, fallback);
  const txt = document.createElement('input');
  txt.type = 'text';
  txt.className = 'rp-input';
  txt.value = normalizarCorHex(valor, fallback);
  const listeners: Array<(hex: string) => void> = [];
  const emitir = () => listeners.forEach((fn) => fn(normalizarCorHex(txt.value, fallback)));
  picker.addEventListener('input', () => {
    txt.value = picker.value;
    emitir();
  });
  txt.addEventListener('input', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(txt.value)) picker.value = txt.value;
    emitir();
  });
  box.append(picker, txt);
  return {
    wrap: box,
    get: () => normalizarCorHex(txt.value, fallback),
    input: txt,
    onChange: (fn) => listeners.push(fn),
  };
}

function mkBox(titulo: string, cols = 3): { box: HTMLElement; add: (el: HTMLElement) => void } {
  const box = document.createElement('div');
  box.className = 'rp-box full';
  box.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  const h = document.createElement('div');
  h.className = 'rp-box-title';
  h.textContent = titulo;
  box.appendChild(h);
  return { box, add: (el) => box.appendChild(el) };
}

// ───────────────────────── formulário ─────────────────────────

export interface FormularioAcaoOpts {
  container: HTMLElement;
  /** Tipo (aba) detectado do local de acionamento ou do item em edição. */
  tipoInicial: CategoriaAcao;
  item?: AcaoBotaoItem;
  grupos: GrupoAcoes[];
  contexto?: ContextoNovaAcao;
  onNomeCorAlterados?: (nome: string, cor: string) => void;
}

export type ResultadoColeta =
  | { ok: true; item: Omit<AcaoBotaoItem, 'id'> & { id?: string } }
  | { ok: false; erro: string };

export interface FormularioAcaoHandle {
  coletar: () => ResultadoColeta;
  tipoAtual: () => CategoriaAcao;
}

const FASES_VISIB = [
  { value: 'sim', label: 'Sempre visível' },
  { value: 'nao', label: 'Oculto (apenas vínculo / busca)' },
  { value: 'conhecimento', label: 'Somente Conhecimento' },
  { value: 'liquidacao', label: 'Somente Liquidação' },
  { value: 'execucao', label: 'Somente Execução' },
];

const OPCOES_JUIZ_CONCLUSAO = [
  { value: '', label: 'Padrão (sugerido pelo PJe)' },
  { value: 'OTAVIO AUGUSTO MACHADO', label: 'Otávio (Otávio Augusto Machado)' },
  { value: 'VICTOR PEDROTI MORAES', label: 'Victor (Victor Pedroti Moraes)' },
];

const ACOES_FERRAMENTAS = [
  { value: 'Guardar Dados Partes', label: 'Guardar Dados das Partes (API + Clipboard)' },
  { value: 'Juizo 100 Digital', label: '100% Digital — Alternar (API)' },
  { value: 'Juizo 100 Digital On', label: '100% Digital — Ativar (API)' },
  { value: 'Abrir PJeCalc', label: 'Abrir PJe-Calc (copia CNJ)' },
  { value: 'Abrir Pauta', label: 'Abrir Pauta (com nº do processo na URL)' },
  { value: 'Atualizacao Rapida', label: 'Atualização Rápida PJe-Calc' },
  { value: 'Incluir BNDT', label: 'Incluir BNDT (API)' },
  { value: 'Excluir BNDT', label: 'Excluir BNDT (API)' },
  { value: 'Abrir BNDT', label: 'Abrir Tela BNDT' },
  { value: 'Aplicar Sigilo', label: 'Aplicar Sigilo + Visib. Autor (1º doc)' },
  { value: 'Fechar Prazos Abertos', label: 'Fechar Prazos Abertos (API)' },
  { value: 'Remessa 2o Grau', label: 'Remessa 2º Grau (Cancela Aud. + Fecha Prazos + Remete)' },
  { value: 'Atualizar Timeline', label: 'Atualizar Timeline' },
  { value: 'Atualizar Pagina', label: 'Atualizar Página' },
  { value: 'Fechar Pagina', label: 'Fechar Página' },
];

export function montarFormularioAcao(opts: FormularioAcaoOpts): FormularioAcaoHandle {
  const { container, item, grupos } = opts;
  let tipo: CategoriaAcao = item?.categoria ?? opts.tipoInicial;

  const baseInicial = (): Record<string, unknown> => ({
    ...payloadPadraoPorTipo(tipo),
    ...(item && item.categoria === tipo ? item.payload : {}),
    ...(!item ? (opts.contexto?.payload ?? {}) : {}),
  });

  let nome = item?.nome ?? '';
  let cor = item?.cor ?? opts.contexto?.cor ?? corPadraoPorTipo(tipo);
  let visib: string = item
    ? item.oculto
      ? 'nao'
      : item.fase && item.fase !== 'todas'
        ? item.fase
        : 'sim'
    : (opts.contexto?.fase ?? 'sim');
  let vinculo = item?.vinculo ?? 'Nenhum';
  let valores = baseInicial();
  let conferencia = item?.abrirConferencia ?? '';

  let campos: Record<string, Campo> = {};
  let nomeCampo!: Campo;
  let corCampo!: ReturnType<typeof mkCor>;
  let visibCampo!: Campo;
  let confCampo: Campo | null = null;
  let cmdRaw: Campo | null = null;
  let vinculoGet: () => string = () => vinculo;
  let modoAnexarPdf = false;
  let modoDiretoNoEditor = ehSim(valores.diretoNoEditor);

  function render() {
    container.replaceChildren();
    campos = {};
    confCampo = null;
    cmdRaw = null;

    const grid = document.createElement('div');
    grid.className = 'rp-grid';

    const origem = opts.contexto?.origem;
    const onde = [origem?.aba, origem?.divisor].filter(Boolean).join(' › ');
    if (!item && onde) {
      const hint = document.createElement('div');
      hint.className = 'rp-hint';
      hint.dataset.tipoDetectado = onde;
      hint.textContent = `🎯 Tipo detectado do local: ${onde} — campos, cor e fase já vêm preenchidos.`;
      grid.appendChild(hint);
    }

    const add = (key: string, label: string, c: Campo, full = false) => {
      campos[key] = c;
      grid.appendChild(mkField(label, c.wrap, full));
    };

    // Tipo de Ação (= aba onde o botão aparece)
    const selTipo = mkSelect(
      tipo,
      TIPOS_ACAO_EDITOR.map((t) => ({ value: t.value, label: t.label })),
    );
    selTipo.input.addEventListener('change', () => {
      // preserva nome/cor/visibilidade/vínculos ao trocar o tipo
      nome = nomeCampo.get();
      cor = corCampo.get();
      visib = visibCampo.get();
      vinculo = vinculoGet();
      tipo = selTipo.get() as CategoriaAcao;
      valores = { ...payloadPadraoPorTipo(tipo) };
      modoDiretoNoEditor = false;
      conferencia = '';
      render();
    });
    grid.appendChild(mkField('⚡ Tipo de Ação (define a aba onde o botão fica)', selTipo.wrap, true));

    nomeCampo = mkText(nome, 'Ex.: Intimar Perito');
    nomeCampo.input.name = 'nome';
    grid.appendChild(mkField('Nome do botão *', nomeCampo.wrap));

    corCampo = mkCor(cor, corPadraoPorTipo(tipo));
    corCampo.onChange((hex) => opts.onNomeCorAlterados?.(nomeCampo.get(), hex));
    nomeCampo.input.addEventListener('input', () => opts.onNomeCorAlterados?.(nomeCampo.get(), corCampo.get()));
    grid.appendChild(mkField('Cor do botão', corCampo.wrap));

    visibCampo = mkSelect(visib, FASES_VISIB);
    grid.appendChild(mkField('Visibilidade / Fase', visibCampo.wrap, true));

    const v = (k: string, fb = ''): string => (valores[k] === undefined ? fb : String(valores[k]));

    if (tipo === 'despacho' || tipo === 'peticao') {
      const cbDireto = document.createElement('input');
      cbDireto.type = 'checkbox';
      cbDireto.name = 'diretoNoEditor';
      cbDireto.checked = modoDiretoNoEditor;
      const lblDireto = document.createElement('label');
      lblDireto.className = 'rp-check full';
      lblDireto.append(
        cbDireto,
        ' Direto no editor (adiciona apenas o conteúdo do modelo, sem conclusão, na sequência da minuta já pronta)',
      );
      cbDireto.addEventListener('change', () => {
        nome = nomeCampo.get();
        cor = corCampo.get();
        visib = visibCampo.get();
        vinculo = vinculoGet();
        const modeloAtual = campos.modelo?.get() ?? v('modelo');
        modoDiretoNoEditor = cbDireto.checked;
        if (modoDiretoNoEditor) {
          valores = { diretoNoEditor: 'sim', modelo: modeloAtual };
          conferencia = '';
        } else {
          valores = { ...payloadPadraoPorTipo(tipo), modelo: modeloAtual };
        }
        render();
      });
      grid.appendChild(lblDireto);

      if (modoDiretoNoEditor) {
        add(
          'modelo',
          'Nome do Modelo PJe *',
          mkModeloField(v('modelo'), 'Ex.: xsmeios, hccl., xreiteracalcrcte', () => ({
            categoria: tipo,
            diretoNoEditor: true,
            tituloSugerido: nomeCampo.get().trim(),
          })),
          true,
        );
      } else {
        add('tipo', 'Tipo de Conclusão / Ato', mkText(v('tipo'), '', [
          'Despacho', 'Homologação de C', 'Homologação de Acordo', 'Sobrestamento', 'Sobrestamento /', 'IDPJ',
          'BACEN /', 'Extinção da', 'Admiss', 'Decisão geral',
        ]));
        add(
          'modelo',
          'Nome do Modelo PJe *',
          mkModeloField(v('modelo'), 'Ex.: xsmeios, hccl., xreiteracalcrcte', () => ({
            categoria: tipo,
            tipoAto: campos.tipo?.get() || v('tipo', 'Despacho'),
            diretoNoEditor: false,
            tituloSugerido: nomeCampo.get().trim(),
          })),
        );
        add('descricao', 'Descrição do Documento', mkText(v('descricao')));
        const campoSigilo = mkSelect(v('sigilo', 'nao'), SIM_NAO);
        add('sigilo', 'Sigilo', campoSigilo);
        const campoDarVisib = mkSelect(v('darVisibilidade', 'sim'), SIM_NAO);
        const fDarVisib = mkField('Dar visibilidade?', campoDarVisib.wrap);
        campos.darVisibilidade = campoDarVisib;
        grid.appendChild(fDarVisib);
        const campoVisibPolo = mkSelect(v('visibilidadePolo', 'ativo'), [
          { value: 'ativo', label: 'Polo Ativo' },
          { value: 'passivo', label: 'Polo Passivo' },
          { value: 'todos', label: 'Todos' },
        ]);
        const fVisibPolo = mkField('Visibilidade para', campoVisibPolo.wrap);
        campos.visibilidadePolo = campoVisibPolo;
        grid.appendChild(fVisibPolo);
        const syncSigiloVisib = () => {
          const sigOn = ehSim(campoSigilo.get());
          fDarVisib.style.display = sigOn ? '' : 'none';
          fVisibPolo.style.display = sigOn && ehSim(campoDarVisib.get()) ? '' : 'none';
        };
        campoSigilo.input.addEventListener('change', syncSigiloVisib);
        campoDarVisib.input.addEventListener('change', syncSigiloVisib);
        syncSigiloVisib();
        add('assinar', 'Assinar (flag)', mkSelect(v('assinar', 'nao'), [
          { value: 'nao', label: 'Não (apenas minutar)' },
          { value: 'sim', label: 'Sim' },
        ]));
        confCampo = mkSelect(conferencia, [
          { value: '', label: 'Sim (padrão — abrir aba após salvar)' },
          { value: 'nao', label: 'Não (não abrir aba)' },
          { value: 'sim', label: 'Sim (sempre abrir aba)' },
        ]);
        grid.appendChild(mkField('Abrir aba após salvar', confCampo.wrap));
        add('colarMarcador', 'Colar último copiado no marcador (--)?', mkSelect(v('colarMarcador', 'nao'), SIM_NAO));
        add('juiz', 'Juiz (opcional)', mkText(v('juiz')));
        add('responsavel', 'Responsável (opcional)', mkText(v('responsavel')));

        const cmd = parseCmdEditor(v('comandosEspeciais'));
        const { box, add: addBox } = mkBox('⚡ Comandos Especiais (Intimações / Prazo / Perito / Domicílio / PEC / Movimento)');
        const cIntimar = mkSelect(cmd.intimar ?? 'sim', [{ value: 'sim', label: 'Sim' }, { value: 'não', label: 'Não' }]);
        const cPrazo = mkText(cmd.prazo ?? '5', 'Ex.: 5, 8, 15, 0');
        const cDest = mkSelect(cmd.destinatario ?? 'Todos', [
          { value: 'Todos', label: 'Todos' },
          { value: 'Polo Ativo', label: 'Polo Ativo' },
          { value: 'Polo Passivo', label: 'Polo Passivo' },
          { value: 'Polo Ativo + Polo Passivo', label: 'Polo Ativo + Polo Passivo' },
        ]);
        const cPerito = mkSelect(cmd.perito ?? 'não', [{ value: 'não', label: 'Não (padrão)' }, { value: 'sim', label: 'Sim' }]);
        const cDom = mkSelect(cmd.domicilio ?? 'não', [{ value: 'não', label: 'Não (padrão)' }, { value: 'sim', label: 'Sim' }]);
        const cPec = mkSelect(cmd.enviarpec ?? 'não', [{ value: 'não', label: 'Não' }, { value: 'sim', label: 'Sim' }]);
        const cMov = mkText(cmd.movimento ?? 'nenhum', 'Ex.: nenhum, 272, 276, 466, (219),(7637),POLO ATIVO', [
          'nenhum', '272', '276', '466', '11382', '50142', '(196),(595)', '(196),(7642)', '(196),(7635)',
          '(219),(7637),POLO ATIVO', '(220),(7637),POLO ATIVO', '(1059),(69)',
        ]);
        const semConc = document.createElement('input');
        semConc.type = 'checkbox';
        semConc.checked = ehSim(cmd.semconclusao);
        const lblSem = document.createElement('label');
        lblSem.className = 'rp-check full';
        lblSem.append(semConc, ' Sem conclusão? (pergunta ao acionar: modelo completo ou só o trecho após "Vistos")');
        const raw = mkText(v('comandosEspeciais'));
        cmdRaw = raw;
        const sync = () => {
          const extra = semConc.checked ? 'semconclusao:sim;' : '';
          raw.input.value = `[intimar:${cIntimar.get()};prazo:${cPrazo.get().trim()};destinatario:${cDest.get()};perito:${cPerito.get()};domicilio:${cDom.get()};enviarpec:${cPec.get()};movimento:${cMov.get().trim() || 'nenhum'};${extra}]`;
        };
        for (const c of [cIntimar, cPrazo, cDest, cPerito, cDom, cPec, cMov]) {
          c.input.addEventListener('input', sync);
          c.input.addEventListener('change', sync);
        }
        semConc.addEventListener('change', sync);
        addBox(mkField('Intimar?', cIntimar.wrap));
        addBox(mkField('Prazo (dias)', cPrazo.wrap));
        addBox(mkField('Destinatário', cDest.wrap));
        addBox(mkField('Selecionar Perito?', cPerito.wrap));
        addBox(mkField('Selecionar Domicílio Eletrônico?', cDom.wrap));
        addBox(mkField('Enviar para PEC?', cPec.wrap));
        const fMov = mkField('Movimento(s)', cMov.wrap, true);
        addBox(fMov);
        addBox(lblSem);
        addBox(mkField('String comandosEspeciais (editável)', raw.wrap, true));
        grid.appendChild(box);
      }
    } else if (tipo === 'autogigs') {
      add('tipo', 'Tipo GIGS', mkSelect(v('tipo', 'prazo'), [
        { value: 'prazo', label: 'Prazo (atividade)' },
        { value: 'comentario', label: 'Comentário' },
        { value: 'lembrete', label: 'Lembrete (post-it)' },
        { value: 'preparo', label: 'Preparo' },
      ]));
      add('tipo_atividade', 'Tipo Atividade / Título Lembrete', mkText(v('tipo_atividade', 'Prazo')));
      add(
        'prazo',
        'Prazo (dias, -1, dd/mm/aaaa ou LOCAL) — vazio = GIGS sem prazo',
        mkText(v('prazo'), 'Vazio = GIGS sem prazo'),
      );
      add('salvar', 'Salvar automaticamente?', mkSelect(v('salvar', 'sim'), [
        { value: 'sim', label: 'Sim' },
        { value: 'nao', label: 'Não' },
      ]));
      add('responsavel', 'Responsável (nome/parcial)', mkText(v('responsavel')));
      add('responsavel_processo', 'Responsável do Processo', mkText(v('responsavel_processo')));
      add('observacao', 'Observação / Texto', mkText(v('observacao'), '', undefined, true), true);
    } else if (tipo === 'anexar') {
      modoAnexarPdf =
        normalizarEditor(v('modo')) === 'pdf' ||
        normalizarEditor(v('tipoArquivo')) === 'pdf' ||
        normalizarEditor(v('modelo')) === 'pdf';
      const selModo = mkSelect(modoAnexarPdf ? 'pdf' : 'modelo', [
        { value: 'modelo', label: '📝 Modelo PJe (Editor HTML)' },
        { value: 'pdf', label: '📄 PDF Direto (Upload do PC)' },
      ]);
      campos.modo = selModo;
      grid.appendChild(mkField('Modo de Anexar (Toggle PDF / Modelo)', selModo.wrap, true));
      const TIPOS_DOC_ANEXAR = [
        { value: 'Certidão', label: 'Certidão' },
        { value: 'Planilha de Atualização de Cálculos', label: 'Planilha de Atualização de Cálculos' },
        { value: 'Extrato Bancário', label: 'Extrato Bancário' },
        { value: 'Ofício', label: 'Ofício' },
        { value: 'Mandado', label: 'Mandado' },
        { value: 'Comprovante', label: 'Comprovante' },
        { value: 'Documento Diverso', label: 'Documento Diverso' },
        { value: '__outro__', label: 'Outro (digitar nome exato)...' },
      ];
      const tipoInicialRaw = v('tipo', 'Certidão').trim() || 'Certidão';
      const tipoMatch = TIPOS_DOC_ANEXAR.find(
        (op) => op.value !== '__outro__' && normalizarEditor(op.value) === normalizarEditor(tipoInicialRaw),
      );
      const tipoWrap = document.createElement('div');
      tipoWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
      const selTipo = mkSelect(tipoMatch ? tipoMatch.value : '__outro__', TIPOS_DOC_ANEXAR);
      const inpTipoOutro = mkText(tipoMatch ? '' : tipoInicialRaw, 'Digite o tipo exato do documento no PJe');
      inpTipoOutro.wrap.style.display = tipoMatch ? 'none' : '';
      selTipo.input.addEventListener('change', () => {
        const ehOutro = selTipo.get() === '__outro__';
        inpTipoOutro.wrap.style.display = ehOutro ? '' : 'none';
        if (ehOutro) (inpTipoOutro.input as HTMLInputElement).focus();
      });
      tipoWrap.append(selTipo.wrap, inpTipoOutro.wrap);
      const campoTipo: Campo = {
        wrap: tipoWrap,
        input: selTipo.input,
        get: () => {
          const escolhido = selTipo.get();
          if (escolhido === '__outro__') {
            return inpTipoOutro.get().trim() || 'Certidão';
          }
          return escolhido || 'Certidão';
        },
      };
      add('tipo', 'Tipo de Documento', campoTipo);
      const modelo = mkModeloField(
        modoAnexarPdf ? 'PDF' : v('modelo'),
        'Ex.: xs carta, xteim',
        () => ({
          categoria: 'anexar',
          tipoAto: campoTipo.get(),
          tituloSugerido: nomeCampo.get().trim(),
        }),
      );
      add('modelo', 'Nome do Modelo PJe', modelo);
      const colarAnexar = mkSelect(v('colarMarcador', 'nao'), SIM_NAO);
      const syncModo = () => {
        const pdf = selModo.get() === 'pdf';
        (modelo.input as HTMLInputElement).disabled = pdf;
        modelo.btnCriar.disabled = pdf;
        if (pdf) (modelo.input as HTMLInputElement).value = 'PDF';
        else if (normalizarEditor(modelo.get()) === 'pdf') (modelo.input as HTMLInputElement).value = '';
        modelo.wrap.style.opacity = pdf ? '0.55' : '1';
        (colarAnexar.input as HTMLSelectElement).disabled = pdf;
        colarAnexar.wrap.style.opacity = pdf ? '0.55' : '1';
      };
      selModo.input.addEventListener('change', syncModo);
      syncModo();
      add('descricao', 'Descrição / Título (vazio = nome do PDF)', mkText(v('descricao')));
      add('sigilo', 'Sigilo / Visibilidade', mkSelect(v('sigilo', 'não'), [
        { value: 'não', label: 'Não sigiloso' },
        { value: 'sim', label: 'Sigiloso (sem visibilidade extra)' },
        { value: 'sim[Polo Ativo]', label: 'Sigiloso + Visibilidade Polo Ativo' },
        { value: 'sim[Polo Passivo]', label: 'Sigiloso + Visibilidade Polo Passivo' },
      ]));
      add('assinar', 'Assinar (flag)', mkSelect(v('assinar', 'não'), [
        { value: 'não', label: 'Não' },
        { value: 'sim', label: 'Sim' },
      ]));
      confCampo = mkSelect(conferencia, [
        { value: '', label: 'Sim (padrão — abrir aba após salvar)' },
        { value: 'nao', label: 'Não (não abrir aba)' },
        { value: 'sim', label: 'Sim (sempre abrir aba)' },
      ]);
      grid.appendChild(mkField('Abrir aba após salvar', confCampo.wrap));
      add('colarMarcador', 'Colar último copiado no marcador (--)?', colarAnexar);
    } else if (tipo === 'comunicacao') {
      add('tipo', 'Tipo de Expediente', mkSelect(v('tipo', 'Intimação'), [
        { value: 'Intimação', label: 'Intimação' },
        { value: 'Notificação Inicial', label: 'Notificação Inicial' },
        { value: 'Mandado', label: 'Mandado' },
        { value: 'Edital', label: 'Edital' },
        { value: 'Ofício', label: 'Ofício' },
      ]));
      add('subtipo', 'Subtipo Documento', mkSelect(v('subtipo', 'Intimação'), [
        { value: 'Intimação', label: 'Intimação' },
        { value: 'Notificação', label: 'Notificação' },
        { value: 'Mandado', label: 'Mandado' },
        { value: 'Edital', label: 'Edital' },
        { value: 'Ofício', label: 'Ofício' },
      ]));
      add('tipo_prazo', 'Tipo de Prazo', mkSelect(v('tipo_prazo', 'Dias Úteis'), [
        { value: 'Dias Úteis', label: 'Dias Úteis' },
        { value: 'Dias Corridos', label: 'Dias Corridos' },
        { value: 'Sem Prazo', label: 'Sem Prazo' },
      ]));
      add('prazo', 'Prazo (dias)', mkText(v('prazo', '5')));
      add(
        'modelo',
        'Nome do Modelo PJe *',
        mkModeloField(v('modelo'), '', () => ({
          categoria: 'comunicacao',
          tipoAto: campos.tipo?.get() || v('tipo', 'Intimação'),
          tituloSugerido: nomeCampo.get().trim(),
        })),
      );
      add('descricao', 'Descrição', mkText(v('descricao')));
      add('sigilo', 'Sigilo', mkSelect(v('sigilo', 'nao'), SIM_NAO));
      add('salvar', 'Salvar automaticamente?', mkSelect(v('salvar', 'nao'), SIM_NAO));
      add('fluxo', 'Fluxo', mkSelect(v('fluxo', 'nao'), SIM_NAO));
      confCampo = mkSelect(conferencia, [
        { value: '', label: 'Sim (padrão — abrir aba após salvar)' },
        { value: 'nao', label: 'Não (não abrir aba)' },
        { value: 'sim', label: 'Sim (sempre abrir aba)' },
      ]);
      grid.appendChild(mkField('Abrir aba após salvar', confCampo.wrap));
      add('colarMarcador', 'Colar último copiado no marcador (--)?', mkSelect(v('colarMarcador', 'nao'), SIM_NAO));

      const cmd = parseCmdEditor(v('comandosEspeciais'));
      const { box, add: addBox } = mkBox('⚡ Comandos Especiais PEC (Polos, Extrator de Destinatários e Flags)', 1);
      const selDest = mkSelect(cmd.destinatarios ?? '', [
        { value: '', label: 'Padrão (todos do(s) polo(s) marcados)' },
        { value: 'escolher', label: 'ESCOLHER (lista de partes com checkbox e qtd.)' },
        { value: 'informado_decisao', label: 'Informado na Decisão (cruza CPF/nome)' },
        { value: 'informado_despacho', label: 'Informado no Despacho (cruza CPF/nome)' },
        { value: 'informado_sentenca', label: 'Informado na Sentença (cruza CPF/nome)' },
        { value: 'informado_sentenca_suscitados', label: 'Sentença — Padrão Suscitados (IDPJ)' },
        { value: 'informado_decisao_suscitados', label: 'Decisão — Padrão Suscitados (IDPJ)' },
        { value: 'informado_despacho_suscitados', label: 'Despacho — Padrão Suscitados (IDPJ)' },
        { value: 'primeiro', label: 'Apenas o 1º destinatário do polo' },
        { value: 'somente_domicilio', label: 'Somente Domicílio Eletrônico' },
        { value: 'sem_domicilio', label: 'Somente sem Domicílio (Correio)' },
        { value: 'ultimas_cartas', label: 'Últimas cartas (em breve)' },
      ]);
      const prox = mkText(cmd.proximidade ?? '', 'Opcional (ex.: suscitad, socio)');
      const flags = ['ativo', 'passivo', 'terceiros', 'assinar', 'trt', 'autoridade'];
      const checks: Record<string, HTMLInputElement> = {};
      const raw = mkText(v('comandosEspeciais'));
      cmdRaw = raw;
      const sync = () => {
        const parts = flags.map((f) => `${f}:${checks[f]!.checked ? 'sim' : 'não'}`);
        if (selDest.get()) parts.push(`destinatarios:${selDest.get()}`);
        if (prox.get().trim()) parts.push(`proximidade:${prox.get().trim()}`);
        raw.input.value = `[${parts.join(';')};]`;
      };
      selDest.input.addEventListener('change', sync);
      prox.input.addEventListener('input', sync);
      const rowFlags = document.createElement('div');
      rowFlags.className = 'rp-flags';
      for (const f of flags) {
        const lbl = document.createElement('label');
        lbl.className = 'rp-check';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = ehSim(cmd[f]);
        cb.addEventListener('change', sync);
        checks[f] = cb;
        lbl.append(cb, f);
        rowFlags.appendChild(lbl);
      }
      addBox(mkField('Origem / Extrator de Destinatários', selDest.wrap));
      addBox(mkField('Termo de proximidade (opcional)', prox.wrap));
      addBox(rowFlags);
      addBox(mkField('String comandosEspeciais (editável)', raw.wrap));
      grid.appendChild(box);
    } else if (tipo === 'movimento') {
      const destinosExistentes = grupos
        .flatMap((g) => g.itens)
        .filter((it): it is AcaoBotaoItem => it.tipo === 'acao' && it.categoria === 'movimento')
        .map((it) => String(it.payload.destino ?? '').trim())
        .filter(Boolean);
      const destinosSugeridos = [
        'Iniciar execução',
        'Aguardando Prazo',
        'Aguardando Audiência',
        'Análise',
        'Conclusão ao magistrado [Embargos de Declaração]',
        'Conclusão ao magistrado [Despacho]',
        'Conclusão ao magistrado [Decisão]',
        'Conclusão ao magistrado [Sentença]',
        'Conclusão ao magistrado [Admissibilidade de Recursos]',
        'Conclusão ao magistrado [Homologação de Acordo]',
        'Conclusão ao magistrado [Homologação de Cálculos]',
        'Conclusão ao magistrado [Embargos à Execução]',
        'Conclusão ao magistrado [Impugnação à Sentença de Liquidação]',
        'Conclusão ao magistrado [Tutela de Urgência / Liminar]',
        'Arquivar [Arquivo]',
        'Arquivar [Arquivar carta]',
        'Arquivar [Arquivo provisório]',
        'Remeter ao',
        'encaminhar ao ce',
        'Sobrestamento[Execução Frustada 15/09/2025]',
        'Sobrestamento[declaração incidente 10/08/2024]',
        ...destinosExistentes,
      ];
      add(
        'destino',
        'Tarefa / Destino *',
        mkDestinoAutocomplete(
          v('destino'),
          'Digite 3+ letras (ex.: emb, decla, prazo) ou ↓ para ver todas',
          destinosSugeridos,
        ),
        true,
      );
      add('juiz', 'Magistrado (Conclusão)', mkSelect(v('juiz'), OPCOES_JUIZ_CONCLUSAO));
      add('chip', 'Chip (opcional)', mkText(v('chip')));
      add('responsavel', 'Responsável (opcional)', mkText(v('responsavel')));
    } else {
      add('id', 'Ação Interna API', mkSelect(v('id', 'Atualizar Timeline'), ACOES_FERRAMENTAS), true);
    }

    // Vínculos encadeados
    const vb = montarVinculos(vinculo, grupos, item?.id, () => nomeCampo.get());
    grid.appendChild(vb.el);
    vinculoGet = vb.get;

    container.appendChild(grid);
  }

  render();

  return {
    tipoAtual: () => tipo,
    coletar: (): ResultadoColeta => {
      const nomeFinal = nomeCampo.get().trim();
      if (!nomeFinal) return { ok: false, erro: 'Informe o nome do botão.' };

      const payload: Record<string, unknown> = { ...(item && item.categoria === tipo ? item.payload : {}) };
      for (const [k, c] of Object.entries(campos)) {
        if (k === 'modo') continue;
        payload[k] = c.get();
      }
      if (cmdRaw) payload.comandosEspeciais = cmdRaw.get().trim();

      if (tipo === 'anexar') {
        const pdf = campos.modo?.get() === 'pdf';
        payload.modo = pdf ? 'pdf' : 'modelo';
        payload.tipoArquivo = pdf ? 'PDF' : 'HTML';
        if (pdf) payload.modelo = 'PDF';
      }
      if ((tipo === 'despacho' || tipo === 'peticao') && modoDiretoNoEditor) {
        const modeloFinal = String(payload.modelo ?? '').trim();
        if (!modeloFinal) {
          return { ok: false, erro: 'Informe o nome do modelo PJe do despacho.' };
        }
        for (const k of Object.keys(payload)) {
          delete payload[k];
        }
        payload.diretoNoEditor = 'sim';
        payload.modelo = modeloFinal;
      } else if (tipo === 'despacho' || tipo === 'peticao') {
        delete payload.diretoNoEditor;
        if (!String(payload.modelo ?? '').trim()) {
          return { ok: false, erro: 'Informe o nome do modelo PJe do despacho.' };
        }
      }
      if (tipo === 'movimento' && !String(payload.destino ?? '').trim()) {
        return { ok: false, erro: 'Informe a tarefa / destino do movimento.' };
      }

      const visibFinal = visibCampo.get();
      const oculto = visibFinal === 'nao';
      const fase: FaseProcessual =
        visibFinal === 'conhecimento' || visibFinal === 'liquidacao' || visibFinal === 'execucao'
          ? visibFinal
          : 'todas';

      const confVal = confCampo ? (confCampo.get() as '' | 'sim' | 'nao') : undefined;
      const vinc = vinculoGet();

      return {
        ok: true,
        item: {
          ...(item ? { id: item.id } : {}),
          tipo: 'acao',
          categoria: tipo,
          nome: nomeFinal,
          cor: corCampo.get(),
          fase,
          ...(oculto ? { oculto: true } : {}),
          ...(confVal !== undefined ? { abrirConferencia: confVal } : {}),
          ...(vinc && normalizarEditor(vinc) !== 'nenhum' ? { vinculo: vinc } : {}),
          payload,
        },
      };
    },
  };
}

export function corPreview(hex: string): { bg: string; fg: string } {
  const bg = normalizarCorHex(hex);
  return { bg, fg: corTexto(bg) };
}

// ───────────────────────── vínculos encadeados ─────────────────────────

function montarVinculos(
  valorInicial: string,
  grupos: GrupoAcoes[],
  idAtual: string | undefined,
  nomeAtual: () => string,
): { el: HTMLElement; get: () => string } {
  const wrap = document.createElement('div');
  wrap.className = 'rp-box full';
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';

  const head = document.createElement('div');
  head.className = 'rp-box-title';
  head.textContent = '🔗 Vínculos encadeados (executados após esta ação)';

  const lista = document.createElement('div');
  lista.className = 'rp-chips';
  const painel = document.createElement('div');
  painel.className = 'rp-vinc-painel';
  painel.hidden = true;

  let partes = String(valorInicial || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && normalizarEditor(s) !== 'nenhum');

  const nomeExib = (p: string) => {
    const i = p.indexOf('|');
    return i >= 0 ? p.slice(i + 1).trim() : p;
  };

  function opcoes() {
    const pref = new Map(TIPOS_ACAO_EDITOR.map((t) => [t.value, t.vinculoPrefix]));
    const out: Array<{ valor: string; nome: string; rotulo: string; busca: string }> = [];
    for (const g of grupos) {
      for (const it of g.itens) {
        if (it.tipo !== 'acao' || it.id === idAtual) continue;
        const p = pref.get(g.id) ?? g.nome;
        out.push({
          valor: `${p}|${it.nome}`,
          nome: it.nome,
          rotulo: g.nome,
          busca: normalizarEditor(`${it.nome} ${g.nome} ${String(it.payload.modelo ?? '')} ${String(it.payload.descricao ?? '')}`),
        });
      }
    }
    for (const f of VINCULOS_FIXOS) {
      out.push({ ...f, busca: normalizarEditor(`${f.nome} ${f.rotulo}`) });
    }
    return out.filter((o) => normalizarEditor(o.nome) !== normalizarEditor(nomeAtual()) || o.rotulo === 'Sistema');
  }

  function renderPainel() {
    painel.replaceChildren();
    const busca = document.createElement('input');
    busca.type = 'search';
    busca.className = 'rp-input';
    busca.placeholder = 'Buscar ação por nome, modelo ou categoria...';
    const resultados = document.createElement('div');
    resultados.className = 'rp-vinc-lista';
    const todas = opcoes();
    const pintar = () => {
      const q = normalizarEditor(busca.value);
      resultados.replaceChildren();
      for (const o of todas.filter((x) => !q || x.busca.includes(q)).slice(0, 80)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rp-item';
        const t = document.createElement('span');
        t.className = 'rp-item-title';
        t.textContent = o.nome;
        const s = document.createElement('span');
        s.className = 'rp-item-sub';
        s.textContent = o.rotulo;
        b.append(t, s);
        b.addEventListener('click', () => {
          partes.push(o.valor);
          painel.hidden = true;
          renderLista();
        });
        resultados.appendChild(b);
      }
      if (!resultados.childElementCount) {
        const vazio = document.createElement('div');
        vazio.className = 'rp-status';
        vazio.textContent = 'Nenhuma ação encontrada.';
        resultados.appendChild(vazio);
      }
    };
    busca.addEventListener('input', pintar);
    pintar();
    painel.append(busca, resultados);
    busca.focus();
  }

  function renderLista() {
    lista.replaceChildren();
    partes.forEach((p, idx) => {
      const chip = document.createElement('span');
      chip.className = 'rp-chip';
      chip.title = p;
      const txt = document.createElement('span');
      txt.textContent = `Vínculo ${idx + 1} - ${nomeExib(p)}`;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'rp-chip-x';
      rm.textContent = '×';
      rm.title = `Remover vínculo ${idx + 1}`;
      rm.addEventListener('click', () => {
        partes = partes.filter((_, j) => j !== idx);
        renderLista();
      });
      chip.append(txt, rm);
      lista.appendChild(chip);
    });
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'rp-btn';
    add.textContent = `➕ Adicionar Vínculo ${partes.length + 1}`;
    add.addEventListener('click', () => {
      painel.hidden = !painel.hidden;
      if (!painel.hidden) renderPainel();
    });
    lista.appendChild(add);
  }

  renderLista();
  wrap.append(head, lista, painel);
  return { el: wrap, get: () => (partes.length ? `${partes.join(',')},Nenhum` : 'Nenhum') };
}
