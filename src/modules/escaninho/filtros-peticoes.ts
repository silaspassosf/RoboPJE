import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { storage } from '@/core/storage/store';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export const ROTA_ESCANINHO_PETICOES = '/escaninho/peticoes-juntadas';
export const CHAVE_STORAGE_FILTROS_ESCANINHO = 'robopje_escaninho_filtros_peticoes_v1';
export const ID_BARRA_FILTROS_ESCANINHO = 'robopje-escaninho-filtros-bar';
export const ID_DIALOG_SALVAR_FILTRO = 'robopje-escaninho-salvar-filtro-dialog';
export const ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO = 'robopje-escaninho-excluir-filtro-dialog';
export const ID_MENU_CONTEXTO_FILTRO = 'robopje-escaninho-filtro-menu';
const ID_ESTILO_FILTROS_ESCANINHO = 'robopje-escaninho-filtros-css';

const SELETOR_SELECT_TIPO_PETICAO = 'mat-select[name="FiltroTipo de petição"]';
const SELETOR_BOTAO_FILTRAR = 'button[mattooltip="Filtrar"]';
const SELETOR_CHIP_LIST_WRAPPER = '.mat-chip-list-wrapper';
const ENDPOINT_GLOSSARIO_TIPOS_PETICAO =
  '/pje-comum-api/api/dominio/tiposdocumentoprocesso/glossario/19';

export interface TipoDocumentoGlossario {
  id: number;
  nomeTipoProcessoDocumento: string;
  codigoDocumento?: string;
  ativo?: boolean;
}

export interface FiltroPeticaoSalvo {
  id: string;
  nome: string;
  nomes: string[];
  ids: number[];
  atualizadoEm: string;
}

export interface ControleFiltrosEscaninho {
  atualizar: () => boolean;
  desconectar: () => void;
}

interface NgElement extends Element {
  __ngContext__?: unknown[];
}

interface FormControlLike {
  value?: unknown;
  setValue?: (value: unknown, opts?: Record<string, unknown>) => void;
  markAsDirty?: () => void;
  markAsTouched?: () => void;
  updateValueAndValidity?: (opts?: Record<string, unknown>) => void;
}

interface MatOptionLike {
  value?: unknown;
  viewValue?: string;
  selected?: boolean;
  select?: () => void;
  deselect?: () => void;
}

interface MatSelectLike {
  value?: unknown;
  ngControl?: { control?: FormControlLike };
  control?: FormControlLike;
  writeValue?: (value: unknown) => void;
  options?: { toArray?: () => MatOptionLike[] } | Iterable<MatOptionLike>;
  selectionChange?: { emit?: (ev: unknown) => void };
  _onChange?: (value: unknown) => void;
}

let cacheGlossario: { itens: TipoDocumentoGlossario[]; expiraEm: number } | null = null;
let controleGlobal: ControleFiltrosEscaninho | null = null;

export function ehRotaEscaninhoPeticoes(
  pathname: string = typeof window !== 'undefined' ? window.location.pathname : '',
): boolean {
  return String(pathname || '').toLowerCase().includes(ROTA_ESCANINHO_PETICOES);
}

export function limparCacheGlossarioTiposPeticao(): void {
  cacheGlossario = null;
}

export function carregarFiltrosSalvos(): FiltroPeticaoSalvo[] {
  const raw = storage.get<unknown>(CHAVE_STORAGE_FILTROS_ESCANINHO, []);
  if (!Array.isArray(raw)) return [];
  const validos: FiltroPeticaoSalvo[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const nome = String(obj.nome ?? '').trim();
    const nomes = Array.isArray(obj.nomes)
      ? obj.nomes.map((v) => String(v ?? '').trim()).filter(Boolean)
      : [];
    const ids = Array.isArray(obj.ids)
      ? obj.ids.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
      : [];
    if (!nome || (nomes.length === 0 && ids.length === 0)) continue;
    validos.push({
      id: String(obj.id ?? '').trim() || gerarIdFiltro(nome),
      nome,
      nomes: Array.from(new Set(nomes)),
      ids: Array.from(new Set(ids)),
      atualizadoEm: String(obj.atualizadoEm ?? new Date().toISOString()),
    });
  }
  return validos;
}

function gerarIdFiltro(nome: string): string {
  const base = normalizarTexto(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'filtro';
  return `${base}-${Date.now().toString(36)}`;
}

export function salvarFiltroLocal(entrada: {
  nome: string;
  nomes: string[];
  ids: number[];
}): FiltroPeticaoSalvo[] {
  const nomeLimpo = entrada.nome.trim();
  const nomesLimpos = Array.from(new Set(entrada.nomes.map((n) => n.trim()).filter(Boolean)));
  const idsLimpos = Array.from(new Set(entrada.ids.filter((n) => Number.isFinite(n) && n > 0)));
  const atuais = carregarFiltrosSalvos();
  const normAlvo = normalizarTexto(nomeLimpo);
  const idx = atuais.findIndex((f) => normalizarTexto(f.nome) === normAlvo);
  const existente = idx >= 0 ? atuais[idx] : undefined;
  const registro: FiltroPeticaoSalvo = {
    id: existente ? existente.id : gerarIdFiltro(nomeLimpo),
    nome: nomeLimpo,
    nomes: nomesLimpos,
    ids: idsLimpos,
    atualizadoEm: new Date().toISOString(),
  };
  const proximos = [...atuais];
  if (idx >= 0) {
    proximos[idx] = registro;
  } else {
    proximos.push(registro);
  }
  storage.set(CHAVE_STORAGE_FILTROS_ESCANINHO, proximos);
  return proximos;
}

export function removerFiltroLocal(id: string): FiltroPeticaoSalvo[] {
  const proximos = carregarFiltrosSalvos().filter((f) => f.id !== id);
  storage.set(CHAVE_STORAGE_FILTROS_ESCANINHO, proximos);
  return proximos;
}

export async function obterGlossarioTiposPeticao(
  client: PjeApiClient = pjeClientPadrao,
): Promise<TipoDocumentoGlossario[]> {
  const agora = Date.now();
  if (cacheGlossario && cacheGlossario.expiraEm > agora) {
    return cacheGlossario.itens;
  }
  const res = await client.request<unknown>(ENDPOINT_GLOSSARIO_TIPOS_PETICAO, {
    method: 'GET',
    params: { tipoAtivo: true },
    cacheTtlMs: 300_000,
  });
  const lista = Array.isArray(res.data) ? res.data : [];
  const itens: TipoDocumentoGlossario[] = [];
  for (const raw of lista) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const id = Number(obj.id);
    const nome = String(obj.nomeTipoProcessoDocumento ?? '').trim();
    if (!Number.isFinite(id) || id <= 0 || !nome) continue;
    itens.push({
      id,
      nomeTipoProcessoDocumento: nome,
      codigoDocumento: obj.codigoDocumento ? String(obj.codigoDocumento) : undefined,
      ativo: typeof obj.ativo === 'boolean' ? obj.ativo : undefined,
    });
  }
  if (itens.length > 0) {
    cacheGlossario = { itens, expiraEm: agora + 5 * 60_000 };
  }
  return itens;
}

function extrairNomeDeChip(chip: Element): string {
  const btnRemover = chip.querySelector<HTMLElement>('button.chips-icone-fechar, button[aria-label^="Remover Filtro"]');
  const ariaBtn = btnRemover?.getAttribute('aria-label') ?? '';
  if (/^Remover\s+Filtro\s+/i.test(ariaBtn)) {
    return ariaBtn.replace(/^Remover\s+Filtro\s+/i, '').trim();
  }
  const divs = Array.from(chip.children).filter(
    (c) => c.tagName === 'DIV' && !c.classList.contains('mat-chip-ripple'),
  );
  const primeiroDiv = divs[0];
  if (primeiroDiv) {
    const txt = (primeiroDiv.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (txt) return txt;
  }
  const ariaChip = chip.getAttribute('aria-label') ?? '';
  if (/^Filtro/i.test(ariaChip)) {
    return ariaChip.replace(/^Filtro\s*/i, '').trim();
  }
  return '';
}

export function lerChipsAtivosNoDom(doc: Document = document): string[] {
  const chips = doc.querySelectorAll<HTMLElement>(
    `${SELETOR_CHIP_LIST_WRAPPER} mat-chip.chips-filtros, ${SELETOR_CHIP_LIST_WRAPPER} mat-chip`,
  );
  const nomes: string[] = [];
  const vistos = new Set<string>();
  for (const chip of Array.from(chips)) {
    const nome = extrairNomeDeChip(chip);
    const norm = normalizarTexto(nome);
    if (!nome || vistos.has(norm)) continue;
    vistos.add(norm);
    nomes.push(nome);
  }
  return nomes;
}

function acharMatSelectAngular(selectEl: Element | null): MatSelectLike | null {
  const ctx = (selectEl as NgElement | null)?.__ngContext__;
  if (!Array.isArray(ctx)) return null;
  for (const item of ctx) {
    if (!item || typeof item !== 'object') continue;
    const cand = item as MatSelectLike;
    if (
      ('ngControl' in cand || 'options' in cand || 'writeValue' in cand) &&
      (typeof cand.writeValue === 'function' || cand.ngControl?.control)
    ) {
      return cand;
    }
  }
  return null;
}

function lerValoresSelecionadosDoSelect(doc: Document = document): { nomes: string[]; ids: number[] } {
  const selectEl = doc.querySelector(SELETOR_SELECT_TIPO_PETICAO);
  if (!selectEl) return { nomes: [], ids: [] };

  const nomes: string[] = [];
  const ids: number[] = [];
  const matSelect = acharMatSelectAngular(selectEl);
  const valorBruto = matSelect?.ngControl?.control?.value ?? matSelect?.value;
  if (Array.isArray(valorBruto)) {
    for (const item of valorBruto) {
      if (typeof item === 'number' && Number.isFinite(item) && item > 0) {
        ids.push(item);
      } else if (typeof item === 'string' && item.trim()) {
        const num = Number(item);
        if (Number.isFinite(num) && num > 0 && String(num) === item.trim()) {
          ids.push(num);
        } else {
          nomes.push(item.trim());
        }
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        const id = Number(obj.id ?? obj.codigo);
        if (Number.isFinite(id) && id > 0) ids.push(id);
        const nome = String(
          obj.nomeTipoProcessoDocumento ?? obj.descricao ?? obj.nome ?? obj.label ?? '',
        ).trim();
        if (nome) nomes.push(nome);
      }
    }
  }

  return { nomes: Array.from(new Set(nomes)), ids: Array.from(new Set(ids)) };
}

/**
 * Captura os filtros de "Tipo de petição" atualmente ativos na tela (via chips e/ou mat-select),
 * cruzando com o glossário da API para garantir que apenas tipos de petição válidos sejam salvos
 * e já resolvendo seus `idTipoProcessoDocumento`.
 */
export async function capturarFiltrosAtuaisTipoPeticao(
  doc: Document = document,
  client: PjeApiClient = pjeClientPadrao,
): Promise<{ nomes: string[]; ids: number[] }> {
  const chipsDom = lerChipsAtivosNoDom(doc);
  const doSelect = lerValoresSelecionadosDoSelect(doc);

  let glossario: TipoDocumentoGlossario[] = [];
  try {
    glossario = await obterGlossarioTiposPeticao(client);
  } catch {
    glossario = [];
  }

  if (glossario.length === 0) {
    const nomesFallback = Array.from(new Set([...doSelect.nomes, ...chipsDom]));
    return { nomes: nomesFallback, ids: doSelect.ids };
  }

  const mapaPorNome = new Map<string, TipoDocumentoGlossario>();
  const mapaPorId = new Map<number, TipoDocumentoGlossario>();
  for (const item of glossario) {
    mapaPorNome.set(normalizarTexto(item.nomeTipoProcessoDocumento), item);
    mapaPorId.set(item.id, item);
  }

  const resolvidos = new Map<number, TipoDocumentoGlossario>();
  for (const id of doSelect.ids) {
    const item = mapaPorId.get(id);
    if (item) resolvidos.set(item.id, item);
  }
  for (const nome of [...doSelect.nomes, ...chipsDom]) {
    const item = mapaPorNome.get(normalizarTexto(nome));
    if (item) resolvidos.set(item.id, item);
  }

  const ordenados = Array.from(resolvidos.values()).sort((a, b) =>
    a.nomeTipoProcessoDocumento.localeCompare(b.nomeTipoProcessoDocumento, 'pt-BR'),
  );
  return {
    nomes: ordenados.map((i) => i.nomeTipoProcessoDocumento),
    ids: ordenados.map((i) => i.id),
  };
}

function listarOpcoesMatSelect(matSelect: MatSelectLike): MatOptionLike[] {
  const opts = matSelect.options;
  if (!opts) return [];
  if ('toArray' in opts && typeof opts.toArray === 'function') {
    return opts.toArray();
  }
  if (Symbol.iterator in Object(opts)) {
    return Array.from(opts as Iterable<MatOptionLike>);
  }
  return [];
}

function extrairIdENomeDeValorOpcao(valor: unknown, viewValue?: string): { id?: number; nome: string } {
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return { id: valor, nome: String(viewValue ?? '').trim() };
  }
  if (typeof valor === 'string') {
    const num = Number(valor);
    const id = Number.isFinite(num) && String(num) === valor.trim() ? num : undefined;
    return { id, nome: String(viewValue ?? (id ? '' : valor)).trim() };
  }
  if (valor && typeof valor === 'object') {
    const obj = valor as Record<string, unknown>;
    const idRaw = Number(obj.id ?? obj.codigo);
    const id = Number.isFinite(idRaw) && idRaw > 0 ? idRaw : undefined;
    const nome = String(
      obj.nomeTipoProcessoDocumento ?? obj.descricao ?? obj.nome ?? obj.label ?? viewValue ?? '',
    ).trim();
    return { id, nome };
  }
  return { nome: String(viewValue ?? '').trim() };
}

function acharComponenteFiltrarAngular(doc: Document): { filtrar: () => void } | null {
  const candidatos = [
    doc.querySelector(SELETOR_SELECT_TIPO_PETICAO),
    doc.querySelector(SELETOR_BOTAO_FILTRAR),
    doc.querySelector('pje-escaninho-peticoes-juntadas'),
    doc.querySelector('pje-filtro-peticoes-juntadas'),
  ];
  for (const inicio of candidatos) {
    let atual: Element | null = inicio;
    for (let depth = 0; atual && depth < 10; depth += 1) {
      const ctx = (atual as NgElement).__ngContext__;
      if (Array.isArray(ctx)) {
        for (const item of ctx) {
          if (!item || typeof item !== 'object') continue;
          const obj = item as Record<string, unknown>;
          for (const metodo of ['filtrar', 'pesquisar', 'aplicarFiltro', 'buscarPeticoes']) {
            if (typeof obj[metodo] === 'function') {
              return { filtrar: () => (obj[metodo] as () => void).call(obj) };
            }
          }
        }
      }
      atual = atual.parentElement;
    }
  }
  return null;
}

async function aguardarMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function esperarCondicao<T>(
  fn: () => T | null | undefined | false,
  timeoutMs = 2500,
  intervaloMs = 40,
): Promise<T | null> {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    const val = fn();
    if (val) return val;
    await aguardarMs(intervaloMs);
  }
  return fn() || null;
}

/**
 * Tenta aplicar o filtro diretamente no FormControl / MatSelect do Angular e disparar
 * o método `filtrar()` (ou clique no botão Filtrar), que executa 1 única chamada GET
 * `/pje-comum-api/api/escaninhos/peticoesjuntadas?idTipoProcessoDocumento=...` atualizando
 * a tabela e os chips nativamente sem precisar abrir o dropdown.
 */
function tentarAplicarViaAngular(
  filtro: FiltroPeticaoSalvo,
  glossario: TipoDocumentoGlossario[],
  doc: Document,
): boolean {
  const selectEl = doc.querySelector(SELETOR_SELECT_TIPO_PETICAO);
  const matSelect = acharMatSelectAngular(selectEl);
  if (!matSelect) return false;

  const control = matSelect.ngControl?.control ?? matSelect.control;
  if (!control || typeof control.setValue !== 'function') return false;

  const idsSet = new Set(filtro.ids);
  const nomesSet = new Set(filtro.nomes.map((n) => normalizarTexto(n)));
  for (const item of glossario) {
    if (idsSet.has(item.id)) nomesSet.add(normalizarTexto(item.nomeTipoProcessoDocumento));
    if (nomesSet.has(normalizarTexto(item.nomeTipoProcessoDocumento))) idsSet.add(item.id);
  }

  let valoresAlvo: unknown[] = [];

  // 1) Se o MatSelect já expõe `options`, pegamos os objetos/valores idênticos que o Angular espera
  const opcoes = listarOpcoesMatSelect(matSelect);
  if (opcoes.length > 0) {
    for (const op of opcoes) {
      const info = extrairIdENomeDeValorOpcao(op.value, op.viewValue);
      const bateId = info.id !== undefined && idsSet.has(info.id);
      const bateNome = info.nome !== '' && nomesSet.has(normalizarTexto(info.nome));
      if (bateId || bateNome) {
        valoresAlvo.push(op.value);
      }
    }
  }

  // 2) Se options estiver vazio (lazy) mas o valor atual indicar o formato (número ou objeto)
  if (valoresAlvo.length === 0) {
    const valorAtual = Array.isArray(control.value) ? control.value : [];
    const amostra = valorAtual[0];
    if (typeof amostra === 'number') {
      valoresAlvo = Array.from(idsSet);
    } else if (amostra && typeof amostra === 'object') {
      valoresAlvo = glossario.filter(
        (g) => idsSet.has(g.id) || nomesSet.has(normalizarTexto(g.nomeTipoProcessoDocumento)),
      );
    } else if (idsSet.size > 0 && opcoes.length === 0) {
      // Sem referência de formato, não arrisca corromper o FormControl — deixa o fallback DOM atuar
      return false;
    }
  }

  if (valoresAlvo.length === 0) return false;

  control.setValue(valoresAlvo, { emitEvent: true });
  control.markAsDirty?.();
  control.markAsTouched?.();
  control.updateValueAndValidity?.({ emitEvent: true });
  matSelect.writeValue?.(valoresAlvo);
  matSelect._onChange?.(valoresAlvo);
  matSelect.selectionChange?.emit?.({ source: matSelect, value: valoresAlvo });

  const btnFiltrar = doc.querySelector<HTMLButtonElement>(SELETOR_BOTAO_FILTRAR);
  if (btnFiltrar && !btnFiltrar.disabled) {
    btnFiltrar.click();
    return true;
  }
  const comp = acharComponenteFiltrarAngular(doc);
  if (comp) {
    comp.filtrar();
    return true;
  }
  return false;
}

/**
 * Fallback DOM usando os seletores exatos do PJe (`mat-select[name="FiltroTipo de petição"]`,
 * `mat-option[name="<Nome>"]` e `button[mattooltip="Filtrar"]`).
 */
async function aplicarViaDomFallback(
  filtro: FiltroPeticaoSalvo,
  glossario: TipoDocumentoGlossario[],
  doc: Document,
): Promise<boolean> {
  const selectEl = doc.querySelector<HTMLElement>(SELETOR_SELECT_TIPO_PETICAO);
  if (!selectEl) return false;

  const nomesAlvo = new Set(filtro.nomes.map((n) => normalizarTexto(n)));
  for (const id of filtro.ids) {
    const item = glossario.find((g) => g.id === id);
    if (item) nomesAlvo.add(normalizarTexto(item.nomeTipoProcessoDocumento));
  }
  if (nomesAlvo.size === 0) return false;

  selectEl.click();
  const opcoes = await esperarCondicao(
    () => {
      const els = Array.from(doc.querySelectorAll<HTMLElement>('.cdk-overlay-pane mat-option'));
      return els.length > 0 ? els : null;
    },
    2500,
    40,
  );
  if (!opcoes || opcoes.length === 0) return false;

  let alterados = 0;
  for (const opt of opcoes) {
    const nomeOpt = (opt.getAttribute('name') || opt.textContent || '').replace(/\s+/g, ' ').trim();
    const norm = normalizarTexto(nomeOpt);
    const deveMarcar = nomesAlvo.has(norm);
    const estaMarcado =
      opt.getAttribute('aria-selected') === 'true' || opt.classList.contains('mat-selected');
    if (deveMarcar !== estaMarcado) {
      opt.click();
      alterados += 1;
    }
  }

  // Fecha overlay do mat-select
  const backdrop = doc.querySelector<HTMLElement>('.cdk-overlay-backdrop');
  if (backdrop) {
    backdrop.click();
  } else {
    doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }
  await aguardarMs(120);

  const btnFiltrar = doc.querySelector<HTMLButtonElement>(SELETOR_BOTAO_FILTRAR);
  if (btnFiltrar) {
    btnFiltrar.click();
    return true;
  }
  return alterados > 0;
}

export async function aplicarFiltroSalvo(
  filtro: FiltroPeticaoSalvo,
  opts: { doc?: Document; client?: PjeApiClient } = {},
): Promise<{ ok: boolean; metodo: 'angular-api' | 'dom' | 'nenhum'; erro?: string }> {
  const doc = opts.doc ?? document;
  const client = opts.client ?? pjeClientPadrao;

  let glossario: TipoDocumentoGlossario[] = [];
  try {
    glossario = await obterGlossarioTiposPeticao(client);
  } catch {
    glossario = [];
  }

  try {
    const aplicouAngular = tentarAplicarViaAngular(filtro, glossario, doc);
    if (aplicouAngular) {
      return { ok: true, metodo: 'angular-api' };
    }
  } catch {
    // Cai para fallback DOM
  }

  const aplicouDom = await aplicarViaDomFallback(filtro, glossario, doc);
  if (aplicouDom) {
    return { ok: true, metodo: 'dom' };
  }

  return {
    ok: false,
    metodo: 'nenhum',
    erro: 'Campo "Tipo de petição" não encontrado nesta página.',
  };
}

function injetarEstilosBarraFiltros(): void {
  injetarEstiloUnico(
    ID_ESTILO_FILTROS_ESCANINHO,
    `
#${ID_BARRA_FILTROS_ESCANINHO} {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  margin: 4px 0 6px;
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 12px;
}
#${ID_BARRA_FILTROS_ESCANINHO} .rp-ef-btn-salvar {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid #1d4ed8;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  line-height: 1.3;
  transition: background 0.15s ease;
}
#${ID_BARRA_FILTROS_ESCANINHO} .rp-ef-btn-salvar:hover {
  background: #1e40af;
}
#${ID_BARRA_FILTROS_ESCANINHO} .rp-ef-pill {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid #93c5fd;
  background: #eff6ff;
  color: #1e3a8a;
  overflow: hidden;
  transition: border-color 0.15s ease, background 0.15s ease;
}
#${ID_BARRA_FILTROS_ESCANINHO} .rp-ef-pill:hover {
  border-color: #3b82f6;
  background: #dbeafe;
}
#${ID_BARRA_FILTROS_ESCANINHO} .rp-ef-pill-apply {
  border: none;
  background: transparent;
  color: inherit;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  line-height: 1.3;
}
#${ID_MENU_CONTEXTO_FILTRO} {
  position: fixed;
  z-index: 2147483647;
  min-width: 150px;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.22);
  padding: 4px;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
#${ID_MENU_CONTEXTO_FILTRO} .rp-ef-menu-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #b91c1c;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
#${ID_MENU_CONTEXTO_FILTRO} .rp-ef-menu-item:hover {
  background: #fee2e2;
}
#${ID_DIALOG_SALVAR_FILTRO},
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-card,
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-card {
  width: min(400px, 92vw);
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.25);
  padding: 16px 18px;
  color: #0f172a;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-title,
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 700;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-sub,
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-sub {
  margin: 0 0 12px;
  font-size: 12px;
  color: #475569;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-input {
  width: 100%;
  box-sizing: border-box;
  padding: 8px 10px;
  border: 1px solid #94a3b8;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-input:focus {
  border-color: #1d4ed8;
  box-shadow: 0 0 0 2px rgba(29, 78, 216, 0.18);
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-actions,
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-actions {
  margin-top: 14px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-btn,
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-btn {
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-btn-primary {
  border-color: #1d4ed8;
  background: #1d4ed8;
  color: #ffffff;
}
#${ID_DIALOG_SALVAR_FILTRO} .rp-ef-dialog-btn-primary:hover {
  background: #1e40af;
}
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-btn-danger {
  border-color: #dc2626;
  background: #dc2626;
  color: #ffffff;
}
#${ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO} .rp-ef-dialog-btn-danger:hover {
  background: #b91c1c;
}
`,
  );
}

export function abrirDialogNomeFiltro(
  qtdTipos: number,
  nomesPreview: string[],
  doc: Document = document,
): Promise<string | null> {
  return new Promise((resolve) => {
    doc.getElementById(ID_DIALOG_SALVAR_FILTRO)?.remove();

    const overlay = doc.createElement('div');
    overlay.id = ID_DIALOG_SALVAR_FILTRO;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const card = doc.createElement('div');
    card.className = 'rp-ef-dialog-card';

    const titulo = doc.createElement('h3');
    titulo.className = 'rp-ef-dialog-title';
    titulo.textContent = '💾 Salvar filtro de petições';

    const resumo = doc.createElement('p');
    resumo.className = 'rp-ef-dialog-sub';
    const amostra = nomesPreview.slice(0, 3).join(', ');
    const resto = nomesPreview.length > 3 ? ` +${nomesPreview.length - 3}` : '';
    resumo.textContent = `${qtdTipos} tipo(s) selecionado(s): ${amostra}${resto}`;

    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'rp-ef-dialog-input';
    input.placeholder = 'Nome do filtro (ex.: Cálculos e Recursos)';
    input.maxLength = 60;

    const acoes = doc.createElement('div');
    acoes.className = 'rp-ef-dialog-actions';

    const btnCancelar = doc.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.className = 'rp-ef-dialog-btn';
    btnCancelar.textContent = 'Cancelar';

    const btnSalvar = doc.createElement('button');
    btnSalvar.type = 'button';
    btnSalvar.className = 'rp-ef-dialog-btn rp-ef-dialog-btn-primary';
    btnSalvar.textContent = 'Salvar';

    const finalizar = (valor: string | null) => {
      doc.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(valor);
    };

    const confirmar = () => {
      const nome = input.value.trim();
      if (!nome) {
        input.focus();
        return;
      }
      finalizar(nome);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finalizar(null);
      } else if (ev.key === 'Enter' && doc.activeElement === input) {
        ev.preventDefault();
        confirmar();
      }
    };

    btnCancelar.addEventListener('click', () => finalizar(null));
    btnSalvar.addEventListener('click', confirmar);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) finalizar(null);
    });
    doc.addEventListener('keydown', onKeyDown);

    acoes.append(btnCancelar, btnSalvar);
    card.append(titulo, resumo, input, acoes);
    overlay.appendChild(card);
    doc.body.appendChild(overlay);
    input.focus();
  });
}

export function abrirDialogConfirmarExclusaoFiltro(
  filtro: Pick<FiltroPeticaoSalvo, 'nome' | 'nomes' | 'ids'>,
  doc: Document = document,
): Promise<boolean> {
  return new Promise((resolve) => {
    doc.getElementById(ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO)?.remove();

    const overlay = doc.createElement('div');
    overlay.id = ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const card = doc.createElement('div');
    card.className = 'rp-ef-dialog-card';

    const titulo = doc.createElement('h3');
    titulo.className = 'rp-ef-dialog-title';
    titulo.textContent = '🗑️ Excluir filtro de petições?';

    const qtd = filtro.nomes.length || filtro.ids.length;
    const msg = doc.createElement('p');
    msg.className = 'rp-ef-dialog-sub';
    msg.textContent = `Tem certeza que deseja excluir o filtro "${filtro.nome}" (${qtd} tipo(s))? Esta ação não pode ser desfeita.`;

    const acoes = doc.createElement('div');
    acoes.className = 'rp-ef-dialog-actions';

    const btnCancelar = doc.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.className = 'rp-ef-dialog-btn';
    btnCancelar.dataset.rpFiltroConfirmar = 'cancelar';
    btnCancelar.textContent = 'Cancelar';

    const btnExcluir = doc.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.className = 'rp-ef-dialog-btn rp-ef-dialog-btn-danger';
    btnExcluir.dataset.rpFiltroConfirmar = 'excluir';
    btnExcluir.textContent = 'Excluir';

    const finalizar = (confirmado: boolean) => {
      doc.removeEventListener('keydown', onKeyDown);
      overlay.remove();
      resolve(confirmado);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finalizar(false);
      }
    };

    btnCancelar.addEventListener('click', () => finalizar(false));
    btnExcluir.addEventListener('click', () => finalizar(true));
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) finalizar(false);
    });
    doc.addEventListener('keydown', onKeyDown);

    acoes.append(btnCancelar, btnExcluir);
    card.append(titulo, msg, acoes);
    overlay.appendChild(card);
    doc.body.appendChild(overlay);
    btnCancelar.focus();
  });
}

function fecharMenuContextoFiltro(doc: Document = document): void {
  const atual = doc.getElementById(ID_MENU_CONTEXTO_FILTRO) as
    | (HTMLElement & { __rpCleanup?: () => void })
    | null;
  if (atual) {
    atual.__rpCleanup?.();
    atual.remove();
  }
}

function abrirMenuContextoFiltro(
  ev: MouseEvent,
  alvo: HTMLElement,
  filtro: FiltroPeticaoSalvo,
  onSolicitarExclusao: () => void,
  doc: Document = document,
): void {
  fecharMenuContextoFiltro(doc);

  const menu = doc.createElement('div') as HTMLElement & { __rpCleanup?: () => void };
  menu.id = ID_MENU_CONTEXTO_FILTRO;
  menu.setAttribute('role', 'menu');
  menu.dataset.rpFiltroMenuId = filtro.id;

  const rect = alvo.getBoundingClientRect?.() ?? { left: 0, bottom: 0 };
  const vw = doc.defaultView?.innerWidth ?? 1280;
  const vh = doc.defaultView?.innerHeight ?? 720;
  const rawX = ev.clientX > 0 ? ev.clientX : rect.left;
  const rawY = ev.clientY > 0 ? ev.clientY : rect.bottom + 4;
  menu.style.left = `${Math.max(8, Math.min(rawX, vw - 170))}px`;
  menu.style.top = `${Math.max(8, Math.min(rawY, vh - 54))}px`;

  const btnExcluir = doc.createElement('button');
  btnExcluir.type = 'button';
  btnExcluir.className = 'rp-ef-menu-item';
  btnExcluir.setAttribute('role', 'menuitem');
  btnExcluir.dataset.rpFiltroMenuAction = 'excluir';
  btnExcluir.textContent = '🗑️ Excluir filtro';
  btnExcluir.addEventListener('click', (clickEv) => {
    clickEv.stopPropagation();
    fecharMenuContextoFiltro(doc);
    onSolicitarExclusao();
  });

  const onOutside = (e: Event) => {
    if (!menu.contains(e.target as Node | null)) {
      fecharMenuContextoFiltro(doc);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      fecharMenuContextoFiltro(doc);
    }
  };
  const onScroll = () => fecharMenuContextoFiltro(doc);

  menu.__rpCleanup = () => {
    doc.removeEventListener('mousedown', onOutside, true);
    doc.removeEventListener('click', onOutside, true);
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.defaultView?.removeEventListener('scroll', onScroll, true);
  };

  doc.addEventListener('mousedown', onOutside, true);
  doc.addEventListener('click', onOutside, true);
  doc.addEventListener('keydown', onKeyDown, true);
  doc.defaultView?.addEventListener('scroll', onScroll, true);

  menu.appendChild(btnExcluir);
  doc.body.appendChild(menu);
}

function encontrarAncoraParaBarra(doc: Document): { alvo: HTMLElement; posicao: InsertPosition } | null {
  const chipList = doc.querySelector<HTMLElement>('mat-chip-list');
  if (chipList?.parentElement) {
    return { alvo: chipList, posicao: 'beforebegin' };
  }
  const wrapper = doc.querySelector<HTMLElement>(SELETOR_CHIP_LIST_WRAPPER);
  if (wrapper?.parentElement) {
    return { alvo: wrapper, posicao: 'beforebegin' };
  }
  const btnFiltrar = doc.querySelector<HTMLElement>(SELETOR_BOTAO_FILTRAR);
  if (btnFiltrar?.parentElement) {
    return { alvo: btnFiltrar.parentElement, posicao: 'afterend' };
  }
  const select = doc.querySelector<HTMLElement>(SELETOR_SELECT_TIPO_PETICAO);
  if (select?.parentElement) {
    return { alvo: select.parentElement, posicao: 'afterend' };
  }
  return null;
}

function renderizarConteudoBarra(
  barra: HTMLElement,
  doc: Document,
  client: PjeApiClient,
): void {
  barra.replaceChildren();

  const btnSalvar = doc.createElement('button');
  btnSalvar.type = 'button';
  btnSalvar.className = 'rp-ef-btn-salvar';
  btnSalvar.textContent = '💾 Salvar filtro';
  btnSalvar.title = 'Salva os filtros atuais de Tipo de petição nos dados locais';
  btnSalvar.addEventListener('click', () => {
    void (async () => {
      const capturados = await capturarFiltrosAtuaisTipoPeticao(doc, client);
      if (capturados.nomes.length === 0 && capturados.ids.length === 0) {
        mostrarToast('Selecione ao menos um Tipo de petição antes de salvar o filtro.', {
          tipo: 'aviso',
          duracaoMs: 2800,
        });
        return;
      }
      const nome = await abrirDialogNomeFiltro(capturados.nomes.length, capturados.nomes, doc);
      if (!nome) return;
      salvarFiltroLocal({
        nome,
        nomes: capturados.nomes,
        ids: capturados.ids,
      });
      renderizarConteudoBarra(barra, doc, client);
      mostrarToast(`💾 Filtro "${nome}" salvo (${capturados.nomes.length} tipo(s)).`, {
        tipo: 'sucesso',
        duracaoMs: 2600,
      });
    })();
  });
  barra.appendChild(btnSalvar);

  const salvos = carregarFiltrosSalvos();
  for (const filtro of salvos) {
    const pill = doc.createElement('span');
    pill.className = 'rp-ef-pill';
    pill.dataset.rpFiltroId = filtro.id;

    const btnAplicar = doc.createElement('button');
    btnAplicar.type = 'button';
    btnAplicar.className = 'rp-ef-pill-apply';
    btnAplicar.textContent = `${filtro.nome} (${filtro.nomes.length || filtro.ids.length})`;
    const resumoTipos = filtro.nomes.join('\n') || `${filtro.ids.length} tipo(s)`;
    btnAplicar.title = `${resumoTipos}\n(Botão direito para opções)`;
    btnAplicar.addEventListener('click', () => {
      fecharMenuContextoFiltro(doc);
      void (async () => {
        const textoOrig = btnAplicar.textContent;
        btnAplicar.disabled = true;
        btnAplicar.textContent = `⏳ ${filtro.nome}`;
        try {
          const res = await aplicarFiltroSalvo(filtro, { doc, client });
          if (res.ok) {
            mostrarToast(
              `✅ Filtro "${filtro.nome}" aplicado (${filtro.nomes.length || filtro.ids.length} tipo(s)).`,
              { tipo: 'sucesso', duracaoMs: 2400 },
            );
          } else {
            mostrarToast(`⚠️ ${res.erro ?? 'Não foi possível aplicar o filtro.'}`, {
              tipo: 'aviso',
              duracaoMs: 3200,
            });
          }
        } finally {
          btnAplicar.disabled = false;
          btnAplicar.textContent = textoOrig;
        }
      })();
    });

    pill.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      abrirMenuContextoFiltro(
        ev,
        pill,
        filtro,
        () => {
          void (async () => {
            const confirmado = await abrirDialogConfirmarExclusaoFiltro(filtro, doc);
            if (!confirmado) return;
            removerFiltroLocal(filtro.id);
            renderizarConteudoBarra(barra, doc, client);
            mostrarToast(`🗑️ Filtro "${filtro.nome}" removido.`, {
              tipo: 'info',
              duracaoMs: 2000,
            });
          })();
        },
        doc,
      );
    });

    pill.append(btnAplicar);
    barra.appendChild(pill);
  }
}

export function montarBarraFiltrosEscaninho(
  doc: Document = document,
  client: PjeApiClient = pjeClientPadrao,
): boolean {
  const existente = doc.getElementById(ID_BARRA_FILTROS_ESCANINHO);
  if (existente && existente.isConnected) {
    return true;
  }

  const ancora = encontrarAncoraParaBarra(doc);
  if (!ancora) return false;

  injetarEstilosBarraFiltros();
  const barra = doc.createElement('div');
  barra.id = ID_BARRA_FILTROS_ESCANINHO;
  ancora.alvo.insertAdjacentElement(ancora.posicao, barra);
  renderizarConteudoBarra(barra, doc, client);
  return true;
}

export function removerBarraFiltrosEscaninho(doc: Document = document): void {
  fecharMenuContextoFiltro(doc);
  doc.getElementById(ID_DIALOG_CONFIRMAR_EXCLUIR_FILTRO)?.remove();
  doc.getElementById(ID_BARRA_FILTROS_ESCANINHO)?.remove();
  doc.getElementById(ID_DIALOG_SALVAR_FILTRO)?.remove();
}

export function instalarFiltrosSalvosEscaninho(opts: {
  doc?: Document;
  client?: PjeApiClient;
  forcarRota?: boolean;
} = {}): ControleFiltrosEscaninho {
  const doc = opts.doc ?? document;
  const client = opts.client ?? pjeClientPadrao;

  if (!opts.doc && controleGlobal) {
    controleGlobal.atualizar();
    return controleGlobal;
  }

  let observador: MutationObserver | null = null;
  let timerDebounced: ReturnType<typeof setTimeout> | null = null;

  const atualizar = (): boolean => {
    if (!opts.forcarRota && !ehRotaEscaninhoPeticoes()) {
      removerBarraFiltrosEscaninho(doc);
      return false;
    }
    return montarBarraFiltrosEscaninho(doc, client);
  };

  const agendarAtualizacao = () => {
    if (timerDebounced !== null) clearTimeout(timerDebounced);
    timerDebounced = setTimeout(() => {
      timerDebounced = null;
      atualizar();
    }, 150);
  };

  atualizar();

  if (typeof MutationObserver !== 'undefined') {
    const alvoObs =
      doc.querySelector('pje-escaninho-peticoes-juntadas') ??
      doc.querySelector('main') ??
      doc.body;
    if (alvoObs) {
      observador = new MutationObserver(() => {
        if (!doc.getElementById(ID_BARRA_FILTROS_ESCANINHO)) {
          agendarAtualizacao();
        }
      });
      observador.observe(alvoObs, { childList: true, subtree: true });
    }
  }

  const controle: ControleFiltrosEscaninho = {
    atualizar,
    desconectar: () => {
      if (timerDebounced !== null) clearTimeout(timerDebounced);
      timerDebounced = null;
      observador?.disconnect();
      observador = null;
      removerBarraFiltrosEscaninho(doc);
      if (controleGlobal === controle) {
        controleGlobal = null;
      }
    },
  };

  if (!opts.doc) {
    controleGlobal = controle;
  }
  return controle;
}
