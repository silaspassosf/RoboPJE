import type { Plugin } from 'vite';

interface SegmentoTemplate {
  kind: 'text' | 'expr';
  value: string;
}

type CssContextKind = 'cssVar' | 'cssText' | 'textContent' | 'return' | 'callArg';
type HtmlContextKind = 'innerHtml' | 'htmlVar' | 'return' | 'callArg';

function lerTemplateLiteral(
  code: string,
  backtickPos: number,
): { endIdx: number; segments: SegmentoTemplate[] } | null {
  if (code[backtickPos] !== '`') return null;
  const segments: SegmentoTemplate[] = [];
  let textBuf = '';
  let i = backtickPos + 1;

  while (i < code.length) {
    const ch = code[i]!;
    if (ch === '\\') {
      textBuf += code.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      if (textBuf) segments.push({ kind: 'text', value: textBuf });
      return { endIdx: i, segments };
    }
    if (ch === '$' && code[i + 1] === '{') {
      if (textBuf) {
        segments.push({ kind: 'text', value: textBuf });
        textBuf = '';
      }
      const exprStart = i + 2;
      let j = exprStart;
      let depth = 1;
      while (j < code.length && depth > 0) {
        const ec = code[j]!;
        if (ec === "'" || ec === '"') {
          j++;
          while (j < code.length) {
            if (code[j] === '\\') {
              j += 2;
              continue;
            }
            if (code[j] === ec) {
              j++;
              break;
            }
            j++;
          }
          continue;
        }
        if (ec === '`') {
          const nested = lerTemplateLiteral(code, j);
          if (!nested) return null;
          j = nested.endIdx + 1;
          continue;
        }
        if (ec === '/' && code[j + 1] === '/') {
          const nl = code.indexOf('\n', j + 2);
          j = nl === -1 ? code.length : nl + 1;
          continue;
        }
        if (ec === '/' && code[j + 1] === '*') {
          const close = code.indexOf('*/', j + 2);
          j = close === -1 ? code.length : close + 2;
          continue;
        }
        if (ec === '{') depth++;
        else if (ec === '}') {
          depth--;
          if (depth === 0) break;
        }
        j++;
      }
      if (depth !== 0) return null;
      segments.push({ kind: 'expr', value: code.slice(exprStart, j) });
      i = j + 1;
      continue;
    }
    textBuf += ch;
    i++;
  }

  return null;
}

function pularStringCitada(src: string, start: number): number {
  const quote = src[start]!;
  let i = start + 1;
  while (i < src.length) {
    if (src[i] === '\\') {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    i++;
  }
  return src.length;
}

function pularParentesesBalanceados(src: string, openParenIdx: number): number {
  let i = openParenIdx + 1;
  let depth = 1;
  while (i < src.length && depth > 0) {
    const ch = src[i]!;
    if (ch === '"' || ch === "'") {
      i = pularStringCitada(src, i);
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    i++;
  }
  return i;
}

function limparInteriorFuncaoCss(inner: string): string {
  let out = '';
  let lastCh = '';
  let pendingSpace = false;
  let i = 0;

  while (i < inner.length) {
    const ch = inner[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') {
      if (lastCh !== '') pendingSpace = true;
      i++;
      continue;
    }
    if (ch === '/' && inner[i + 1] === '*') {
      const end = inner.indexOf('*/', i + 2);
      const nextIdx = end === -1 ? inner.length : end + 2;
      const nextCh = inner[nextIdx] ?? '';
      if (
        !pendingSpace &&
        lastCh &&
        /[A-Za-z0-9_#%.)\]]/.test(lastCh) &&
        /[A-Za-z0-9_#.([]/.test(nextCh)
      ) {
        pendingSpace = true;
      }
      i = nextIdx;
      continue;
    }
    if (pendingSpace) {
      out += ' ';
      pendingSpace = false;
    }
    if (ch === '"' || ch === "'") {
      const endStr = pularStringCitada(inner, i);
      out += inner.slice(i, endStr);
      lastCh = ch;
      i = endStr;
      continue;
    }
    out += ch;
    lastCh = ch;
    i++;
  }

  return out;
}

function temChavesCssForaStringsEComentarios(css: string): boolean {
  let i = 0;
  while (i < css.length) {
    const ch = css[i]!;
    if (ch === '"' || ch === "'") {
      i = pularStringCitada(css, i);
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    if ((ch === 'u' || ch === 'U') && css.slice(i, i + 4).toLowerCase() === 'url(') {
      const prev = i > 0 ? css[i - 1]! : '';
      if (!/[A-Za-z0-9_-]/.test(prev)) {
        i = pularParentesesBalanceados(css, i + 3);
        continue;
      }
    }
    if (ch === '{') return true;
    i++;
  }
  return false;
}

/**
 * Minifica CSS com segurança preservando espaços obrigatórios em `calc(...)`, `var(...)`,
 * `min(...)`/`max(...)`/`clamp(...)`, strings citadas, `url(...)` e seletores descendentes.
 */
export function minificarCssSeguro(css: string): string {
  const initialCtx: 'rules' | 'decls' = temChavesCssForaStringsEComentarios(css) ? 'rules' : 'decls';
  const blockStack: Array<'rules' | 'decls'> = [];
  const out: string[] = [];
  let lastOutChar = '';
  let pendingSpace = false;
  let parenDepth = 0;
  let i = 0;

  const curCtx = (): 'rules' | 'decls' =>
    blockStack.length > 0 ? blockStack[blockStack.length - 1]! : initialCtx;

  const flushSpaceIfNeeded = (nextChar: string): void => {
    if (!pendingSpace) return;
    pendingSpace = false;
    if (!lastOutChar) return;
    if (
      lastOutChar === '{' ||
      lastOutChar === '}' ||
      lastOutChar === ';' ||
      lastOutChar === ',' ||
      lastOutChar === '('
    ) {
      return;
    }
    if (
      nextChar === '{' ||
      nextChar === '}' ||
      nextChar === ';' ||
      nextChar === ',' ||
      nextChar === ')'
    ) {
      return;
    }
    if (nextChar === ':' && (curCtx() === 'decls' || parenDepth > 0)) {
      return;
    }
    if (lastOutChar === ':' && (curCtx() === 'decls' || parenDepth > 0)) {
      return;
    }
    out.push(' ');
  };

  const ehRegraAtComBlocosDeRegras = (): boolean => {
    let prelude = '';
    for (let k = out.length - 1; k >= 0; k--) {
      const chunk = out[k]!;
      if (chunk === '{' || chunk === '}' || chunk === ';') break;
      prelude = chunk + prelude;
    }
    return /^\s*@(?:media|supports|(?:-webkit-)?keyframes|document|layer|container|scope)\b/i.test(
      prelude,
    );
  };

  while (i < css.length) {
    const ch = css[i]!;

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') {
      if (lastOutChar !== '') pendingSpace = true;
      i++;
      continue;
    }

    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      const nextIdx = end === -1 ? css.length : end + 2;
      const afterCh = css[nextIdx] ?? '';
      if (
        !pendingSpace &&
        lastOutChar &&
        /[A-Za-z0-9_#%.)\]]/.test(lastOutChar) &&
        /[A-Za-z0-9_#.([]/.test(afterCh)
      ) {
        pendingSpace = true;
      }
      i = nextIdx;
      continue;
    }

    if (ch === '"' || ch === "'") {
      flushSpaceIfNeeded(ch);
      const endStr = pularStringCitada(css, i);
      out.push(css.slice(i, endStr));
      lastOutChar = ch;
      i = endStr;
      continue;
    }

    if ((ch === 'u' || ch === 'U') && css.slice(i, i + 4).toLowerCase() === 'url(') {
      const prev = i > 0 ? css[i - 1]! : '';
      if (!/[A-Za-z0-9_-]/.test(prev)) {
        flushSpaceIfNeeded(ch);
        const endUrl = pularParentesesBalanceados(css, i + 3);
        out.push(css.slice(i, endUrl));
        lastOutChar = ')';
        i = endUrl;
        continue;
      }
    }

    const prevIdent = i > 0 ? css[i - 1]! : '';
    if (!/[A-Za-z0-9_-]/.test(prevIdent)) {
      const fnMatch = /^(calc|var|min|max|clamp)\(/i.exec(css.slice(i, i + 7));
      if (fnMatch) {
        flushSpaceIfNeeded(ch);
        const openParen = i + fnMatch[1]!.length;
        const endFn = pularParentesesBalanceados(css, openParen);
        const innerRaw = css.slice(openParen + 1, endFn - 1);
        out.push(css.slice(i, openParen + 1) + limparInteriorFuncaoCss(innerRaw) + ')');
        lastOutChar = ')';
        i = endFn;
        continue;
      }
    }

    if (ch === '{') {
      pendingSpace = false;
      blockStack.push(ehRegraAtComBlocosDeRegras() ? 'rules' : 'decls');
      out.push('{');
      lastOutChar = '{';
      i++;
      continue;
    }

    if (ch === '}') {
      pendingSpace = false;
      if (blockStack.length > 0) blockStack.pop();
      out.push('}');
      lastOutChar = '}';
      i++;
      continue;
    }

    if (ch === '(') {
      flushSpaceIfNeeded('(');
      parenDepth++;
      out.push('(');
      lastOutChar = '(';
      i++;
      continue;
    }

    if (ch === ')') {
      pendingSpace = false;
      parenDepth = Math.max(0, parenDepth - 1);
      out.push(')');
      lastOutChar = ')';
      i++;
      continue;
    }

    flushSpaceIfNeeded(ch);
    out.push(ch);
    lastOutChar = ch;
    i++;
  }

  return out.join('');
}

const RAW_HTML_TAGS = new Set(['pre', 'code', 'textarea', 'script', 'style']);

/**
 * Minifica marcação HTML inline com segurança:
 * - Preserva intactos blocos `<pre>`, `<code>`, `<textarea>`, `<script>`, `<style>`;
 * - Preserva atributos entre aspas e interpolações `__RP_EXPR_N__`;
 * - Remove comentários `<!-- ... -->` e colapsa quebras de linha/indentação entre tags e textos.
 */
export function minificarHtmlSeguro(html: string): string {
  const out: string[] = [];
  let i = 0;

  while (i < html.length) {
    // Comentário HTML
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }

    if (html[i] === '<') {
      // Verifica se é início de tag válida (<div, </div, <!DOCTYPE)
      const next = html[i + 1] ?? '';
      if (/[a-zA-Z/!]/.test(next)) {
        const tagMatch = /^<([a-zA-Z][\w-]*)(?=[\s/>]|$)/.exec(html.slice(i, i + 40));
        const tagName = tagMatch?.[1]?.toLowerCase() ?? '';

        // Lê até o `>` respeitando aspas de atributos
        let j = i + 1;
        let tagBuf = '<';
        let pendingTagSpace = false;
        while (j < html.length && html[j] !== '>') {
          const c = html[j]!;
          if (c === '"' || c === "'") {
            if (pendingTagSpace) {
              tagBuf += ' ';
              pendingTagSpace = false;
            }
            const endStr = pularStringCitada(html, j);
            tagBuf += html.slice(j, endStr);
            j = endStr;
            continue;
          }
          if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f') {
            pendingTagSpace = true;
            j++;
            continue;
          }
          if (pendingTagSpace) {
            if (c !== '/' || html[j + 1] !== '>') {
              tagBuf += ' ';
            }
            pendingTagSpace = false;
          }
          tagBuf += c;
          j++;
        }
        if (j < html.length && html[j] === '>') {
          tagBuf += '>';
          j++;
        }
        out.push(tagBuf);
        i = j;

        // Se abriu tag com conteúdo sensível a whitespace (<pre>, <code>, <textarea>, <script>, <style>),
        // copia intacto até a respectiva tag de fechamento (exceto <style> que pode ser minificado como CSS).
        if (tagName && RAW_HTML_TAGS.has(tagName) && !tagBuf.endsWith('/>')) {
          const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
          const rest = html.slice(i);
          const closeHit = closeRe.exec(rest);
          if (closeHit) {
            const inner = rest.slice(0, closeHit.index);
            out.push(tagName === 'style' ? minificarCssSeguro(inner) : inner);
            out.push(`</${tagName}>`);
            i += closeHit.index + closeHit[0].length;
          } else {
            out.push(rest);
            i = html.length;
          }
        }
        continue;
      }
    }

    // Nó de texto entre tags
    const nextLt = html.indexOf('<', i);
    const seg = nextLt === -1 ? html.slice(i) : html.slice(i, nextLt);
    i = nextLt === -1 ? html.length : nextLt;

    if (/^\s+$/.test(seg)) {
      // Remove totalmente whitespace contendo quebra de linha entre tags (`>\n  <` -> `><`),
      // preservando espaço único inline (`<span>A</span> <span>B</span>`)
      if (!seg.includes('\n') && !seg.includes('\r')) {
        out.push(' ');
      }
    } else {
      // Em texto normal, colapsa indentação multi-linha mantendo espaços simples
      let limpo = seg.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ').replace(/[ \t]{2,}/g, ' ');
      if (seg.startsWith('\n') || seg.startsWith('\r') || /^\s*\n/.test(seg)) {
        limpo = limpo.replace(/^ /, '');
      }
      if (seg.endsWith('\n') || seg.endsWith('\r') || /\n\s*$/.test(seg)) {
        limpo = limpo.replace(/ $/, '');
      }
      out.push(limpo);
    }
  }

  return out.join('').trim();
}

function mascararStringsEComentariosParaDeteccao(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === '"' || ch === "'") {
      i = pularStringCitada(src, i);
      out += '""';
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      out += ' ';
      continue;
    }
    if ((ch === 'u' || ch === 'U') && src.slice(i, i + 4).toLowerCase() === 'url(') {
      const prev = i > 0 ? src[i - 1]! : '';
      if (!/[A-Za-z0-9_-]/.test(prev)) {
        i = pularParentesesBalanceados(src, i + 3);
        out += 'url()';
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

function ehFolhaDeEstiloCss(staticJoined: string, kind: CssContextKind): boolean {
  const limpo = mascararStringsEComentariosParaDeteccao(staticJoined);
  if (
    /<\s*\/?(?:div|p|span|table|tr|td|th|thead|tbody|a|br|hr|strong|em|h[1-6]|ul|ol|li|input|select|option|button|label|form|html|head|body|style|script)\b/i.test(
      limpo,
    )
  ) {
    return false;
  }
  if (kind !== 'cssText' && /https?:\/\//i.test(limpo)) {
    return false;
  }
  if (kind === 'cssText') {
    return /(?:^|[;\s])[a-z-]+\s*:\s*[^;\n]+/i.test(limpo);
  }
  const temRegraCss = /[^{}]+\{[^{}]*[a-z-]+\s*:[^{}]*\}/i.test(limpo);
  if (kind === 'cssVar') {
    return temRegraCss || /(?:^|[;\s])[a-z-]+\s*:\s*[^;{}\n]+;/i.test(limpo);
  }
  if (!temRegraCss) return false;
  return /^\s*(?::host\b|::?[\w-]+|@(?:media|(?:-webkit-)?keyframes|supports|font-face|layer|container|scope)\b|[.#*\[]|__RP_EXPR_\d+__|[a-zA-Z][\w-]*(?:[.#:\[\]\s>+~*,()-][^;\n]*)?\{)/.test(
    limpo,
  );
}

function ehMarkupHtmlSeguro(staticJoined: string, kind: HtmlContextKind): boolean {
  if (!staticJoined.includes('\n')) return false;
  // Evita transformar texto de relatório/certidão/documento jurídico que não seja UI ou que comece sem tag HTML
  const trimmed = staticJoined.trim();
  const temTagHtmlConhecida =
    /<\/?(?:div|section|header|footer|main|nav|aside|article|span|p|table|thead|tbody|tr|td|th|ul|ol|li|button|input|select|option|label|form|h[1-6]|strong|em|small|a|br|hr|style|fieldset|legend|dl|dt|dd)\b/i.test(
      trimmed,
    );
  if (!temTagHtmlConhecida) return false;
  if (kind === 'innerHtml') return true;
  // Para variáveis, retornos ou argumentos de chamada, exige que comece/termine com tag ou placeholder HTML
  return (
    /^(?:__RP_EXPR_\d+__\s*)*<[a-zA-Z/]/.test(trimmed) ||
    /<\/[a-zA-Z][\w-]*>(?:\s*__RP_EXPR_\d+__)*$/.test(trimmed)
  );
}

function detectarContextoCssAntesCrase(prefixo: string): CssContextKind | null {
  const trecho = prefixo.slice(Math.max(0, prefixo.length - 220));
  if (/(?:\.style\.cssText|\bcssText)\s*=\s*$/.test(trecho)) return 'cssText';
  if (/\.textContent\s*=\s*$/.test(trecho)) return 'textContent';
  if (
    /(?:^|[;\n{(])\s*(?:export\s+)?(?:const|let|var)\s+(?=[A-Za-z0-9_$]*(?:CSS|STYLE|STYLES|ESTILO|ESTILOS))[A-Za-z_$][\w$]*(?:\s*:\s*[^=;`"\n]+)?\s*=\s*$/i.test(
      trecho,
    )
  ) {
    return 'cssVar';
  }
  if (/\breturn\s+$/.test(trecho) || /\breturn\s*$/.test(trecho)) return 'return';
  if (/(?:injetarEstiloUnico|injetarCss)\s*\([^)]*,\s*$/.test(trecho)) return 'callArg';
  return null;
}

function detectarContextoHtmlAntesCrase(prefixo: string): HtmlContextKind | null {
  const trecho = prefixo.slice(Math.max(0, prefixo.length - 220));
  if (/(?:\.innerHTML|\.outerHTML)\s*(?:\+?=)\s*$/.test(trecho)) return 'innerHtml';
  if (/\.insertAdjacentHTML\s*\([^)]*,\s*$/.test(trecho)) return 'innerHtml';
  if (
    /(?:^|[;\n{(])\s*(?:export\s+)?(?:const|let|var)\s+(?=[A-Za-z0-9_$]*(?:HTML|MARKUP|TPL|TEMPLATE))[A-Za-z_$][\w$]*(?:\s*:\s*[^=;`"\n]+)?\s*(?:\+?=)\s*$/i.test(
      trecho,
    )
  ) {
    return 'htmlVar';
  }
  if (/\breturn\s*$/.test(trecho)) return 'return';
  if (/(?:=>|\?|:|\+=|\(|,)\s*$/.test(trecho)) return 'callArg';
  return null;
}

/**
 * Compacta template literals dedicados de CSS e HTML inline no código TS/JS
 * mantendo interpolações `${...}` e blocos sensíveis (`<pre>`, `<code>`, `<textarea>`, `calc()`) íntegros.
 */
export function transformarCssInlineEmCodigo(
  code: string,
  opcoes: { minificarHtml?: boolean } = {},
): string {
  const minificarHtml = opcoes.minificarHtml ?? true;
  let out = '';
  let lastCopied = 0;
  let i = 0;

  while (i < code.length) {
    const ch = code[i]!;

    if (ch === '"' || ch === "'") {
      i = pularStringCitada(code, i);
      continue;
    }

    if (ch === '/' && code[i + 1] === '/') {
      const nl = code.indexOf('\n', i + 2);
      i = nl === -1 ? code.length : nl + 1;
      continue;
    }

    if (ch === '/' && code[i + 1] === '*') {
      const close = code.indexOf('*/', i + 2);
      i = close === -1 ? code.length : close + 2;
      continue;
    }

    if (ch === '`') {
      const parsed = lerTemplateLiteral(code, i);
      if (!parsed) {
        i++;
        continue;
      }

      const prefixo = code.slice(lastCopied, i);
      const cssKind = detectarContextoCssAntesCrase(prefixo);
      const htmlKind = minificarHtml ? detectarContextoHtmlAntesCrase(prefixo) : null;

      if (cssKind || htmlKind) {
        const exprValues: string[] = [];
        let placeholderText = '';
        for (const seg of parsed.segments) {
          if (seg.kind === 'text') {
            placeholderText += seg.value;
          } else {
            const idx = exprValues.length;
            exprValues.push(seg.value);
            placeholderText += `__RP_EXPR_${idx}__`;
          }
        }

        let transformado: string | null = null;
        if (cssKind && ehFolhaDeEstiloCss(placeholderText, cssKind)) {
          transformado = minificarCssSeguro(placeholderText);
        } else if (htmlKind && ehMarkupHtmlSeguro(placeholderText, htmlKind)) {
          transformado = minificarHtmlSeguro(placeholderText);
        }

        if (transformado !== null) {
          const restaurado = transformado.replace(/__RP_EXPR_(\d+)__/g, (_m, rawIdx: string) => {
            const expr = exprValues[Number(rawIdx)] ?? '';
            return `\${${expr}}`;
          });
          const original = code.slice(i + 1, parsed.endIdx);
          if (restaurado.length < original.length) {
            out += code.slice(lastCopied, i + 1) + restaurado + '`';
            lastCopied = parsed.endIdx + 1;
          }
        }
      }

      i = parsed.endIdx + 1;
      continue;
    }

    i++;
  }

  if (lastCopied === 0) return code;
  return out + code.slice(lastCopied);
}

export function minifyInlineAssetsPlugin(): Plugin {
  return {
    name: 'robopje-minify-inline-assets',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0] ?? '';
      if (!/\.(?:ts|tsx|js|jsx|mts|mjs)$/.test(cleanId) || cleanId.includes('node_modules')) {
        return null;
      }
      const result = transformarCssInlineEmCodigo(code, { minificarHtml: true });
      if (result === code) return null;
      return { code: result, map: null };
    },
  };
}

/** Alias retrocompatível do plugin de minificação inline. */
export const minifyInlineCssPlugin = minifyInlineAssetsPlugin;
