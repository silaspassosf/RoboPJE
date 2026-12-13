import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';

export interface GrupoSelectCatalogo<T> {
  grupo: string;
  itens: T[];
}

/**
 * Agrupa os itens de ação do catálogo do usuário por aba/grupo para preenchimento de `<select>` com `<optgroup>`.
 */
export function listarGruposCatalogoParaSelect<T>(
  mapearItem: (item: AcaoBotaoItem, grupo: GrupoAcoes) => T,
  grupos: readonly GrupoAcoes[] = carregarCatalogoUsuario(),
): Array<GrupoSelectCatalogo<T>> {
  const out: Array<GrupoSelectCatalogo<T>> = [];
  for (const g of grupos) {
    const itens = g.itens
      .filter((it): it is AcaoBotaoItem => it.tipo === 'acao')
      .map((it) => mapearItem(it, g));
    if (itens.length) {
      out.push({ grupo: `${g.icone} ${g.nome}`, itens });
    }
  }
  return out;
}

export interface CriarOverlayModalOptions {
  id: string;
  raiz: ParentNode;
  zIndex?: number;
  backgroundAlpha?: string;
  podeFecharEsc?: () => boolean;
}

/**
 * Remove eventual instância anterior, cria o overlay padrão de modal e configura fechamento por ESC e clique fora.
 */
export function criarOverlayModal(opts: CriarOverlayModalOptions): {
  overlay: HTMLDivElement;
  fechar: () => void;
} {
  const existente =
    opts.raiz instanceof ShadowRoot
      ? (opts.raiz.getElementById(opts.id) ?? document.getElementById(opts.id))
      : document.getElementById(opts.id);
  if (existente) existente.remove();

  const overlay = document.createElement('div');
  overlay.id = opts.id;
  overlay.style.cssText =
    `position:fixed;inset:0;z-index:${opts.zIndex ?? 2147483647};` +
    `background:rgba(15,23,42,${opts.backgroundAlpha ?? '.58'});` +
    'display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;';

  const fechar = (): void => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && (opts.podeFecharEsc ? opts.podeFecharEsc() : true)) {
      fechar();
    }
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) fechar();
  });

  return { overlay, fechar };
}
