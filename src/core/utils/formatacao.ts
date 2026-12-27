/**
 * Utilitários puros compartilhados de formatação, sanitização HTML, dígitos, moeda BR e espera.
 * Fonte única da verdade para evitar duplicação entre módulos.
 */

export function escapeHtml(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizarTexto(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizarCompacto(valor: unknown): string {
  return normalizarTexto(valor).replace(/\s+/g, ' ');
}

export function apenasDigitos(valor: unknown): string {
  return String(valor ?? '').replace(/\D/g, '');
}

export function aguardarMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseMoedaBr(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const s = String(raw ?? '')
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!s) return 0;
  // Se contém vírgula decimal BR (ex.: "1.234,56" ou "1234,56")
  if (s.includes(',')) {
    const limpo = s.replace(/\./g, '').replace(',', '.');
    const n = Number(limpo);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function formatarMoedaBr(valor: number, comSimbolo = true): string {
  const num = Number.isFinite(valor) ? valor : 0;
  const formatado = num.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return comSimbolo ? `R$ ${formatado}` : formatado;
}

const ENTIDADES_HTML_NOMEADAS: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  aacute: 'á',
  Aacute: 'Á',
  agrave: 'à',
  Agrave: 'À',
  acirc: 'â',
  Acirc: 'Â',
  atilde: 'ã',
  Atilde: 'Ã',
  eacute: 'é',
  Eacute: 'É',
  ecirc: 'ê',
  Ecirc: 'Ê',
  iacute: 'í',
  Iacute: 'Í',
  oacute: 'ó',
  Oacute: 'Ó',
  ocirc: 'ô',
  Ocirc: 'Ô',
  otilde: 'õ',
  Otilde: 'Õ',
  uacute: 'ú',
  Uacute: 'Ú',
  ccedil: 'ç',
  Ccedil: 'Ç',
  ordm: 'º',
  ordf: 'ª',
};

const ENTIDADES_ASCII_CI: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

export function decodificarEntidadesHtml(texto: string): string {
  return String(texto ?? '')
    .replace(/&#x([0-9a-fA-F]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&([a-zA-Z]+);/g, (m, nome: string) => {
      return ENTIDADES_HTML_NOMEADAS[nome] ?? ENTIDADES_ASCII_CI[nome.toLowerCase()] ?? m;
    });
}
