import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import monkey from 'vite-plugin-monkey';
import pkg from './package.json' with { type: 'json' };

const REPO_SLUG = 'silaspassosf/RoboPJE';
const RELEASE_DOWNLOAD_URL = `https://github.com/${REPO_SLUG}/releases/latest/download/robopje.user.js`;

interface SegmentoTemplateCss {
  kind: 'text' | 'expr';
  value: string;
}

type CssContextKind = 'cssVar' | 'cssText' | 'textContent' | 'return';

function lerTemplateLiteral(
  code: string,
  backtickPos: number,
): { endIdx: number; segments: SegmentoTemplateCss[] } | null {
  if (code[backtickPos] !== '`') return null;
  const segments: SegmentoTemplateCss[] = [];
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
  return null;
}

/**
 * Compacta template literals dedicados de CSS no código TS/JS mantendo interpolações `${...}` íntegras.
 */
export function transformarCssInlineEmCodigo(code: string): string {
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

      const ctxKind = detectarContextoCssAntesCrase(code.slice(lastCopied, i));
      if (ctxKind) {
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

        if (ehFolhaDeEstiloCss(placeholderText, ctxKind)) {
          const minificado = minificarCssSeguro(placeholderText).replace(
            /__RP_EXPR_(\d+)__/g,
            (_m, rawIdx: string) => {
              const expr = exprValues[Number(rawIdx)] ?? '';
              return `\${${expr}}`;
            },
          );
          const original = code.slice(i + 1, parsed.endIdx);
          if (minificado.length < original.length) {
            out += code.slice(lastCopied, i + 1) + minificado + '`';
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

export function minifyInlineCssPlugin(): Plugin {
  return {
    name: 'robopje-minify-inline-css',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0] ?? '';
      if (!/\.(?:ts|tsx|js|jsx|mts|mjs)$/.test(cleanId) || cleanId.includes('node_modules')) {
        return null;
      }
      const result = transformarCssInlineEmCodigo(code);
      if (result === code) return null;
      return { code: result, map: null };
    },
  };
}

export default defineConfig({
  build: {
    minify: 'esbuild',
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  plugins: [
    minifyInlineCssPlugin(),
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'RoboPJE — Ações API & Módulos',
        namespace: `https://github.com/${REPO_SLUG}`,
        version: pkg.version,
        description:
          'Automação API-first do PJe-KZ com 3 blocos (Ações, Módulos e Robô/Rotinas)',
        author: 'Silas',
        updateURL: RELEASE_DOWNLOAD_URL,
        downloadURL: RELEASE_DOWNLOAD_URL,
        match: [
          'https://*.jus.br/*',
          'https://cav.receita.fazenda.gov.br/*',
          '*://*.receita.fazenda.gov.br/*',
          '*://*.acesso.gov.br/*',
          'https://simba-novo.redejt/*',
          'https://www3.bcb.gov.br/saj/*',
        ],
        grant: [
          'GM_setValue',
          'GM_getValue',
          'GM_deleteValue',
          'GM_getTab',
          'GM_saveTab',
          'GM_getTabs',
          'GM_xmlhttpRequest',
          'GM_openInTab',
          'GM_addValueChangeListener',
          'GM_removeValueChangeListener',
          'GM_setClipboard',
          'window.close',
          'unsafeWindow',
        ],
        connect: [
          'jus.br',
          'pje.trt2.jus.br',
          'sisbajud.pdpj.jus.br',
          'sisbajud.cnj.jus.br',
          'cav.receita.fazenda.gov.br',
          'aplicacoes1.trt2.jus.br',
          'alvaraeletronico.trt2.jus.br',
          'siscondj.trt2.jus.br',
          'siscondj.trt4.jus.br',
          'viacep.com.br',
          'brasilapi.com.br',
          'brasilcep.dev',
          'consultadecep.com',
          'cdnjs.cloudflare.com',
          'unpkg.com',
          'cdn.jsdelivr.net',
          'api.github.com',
          'github.com',
          'objects.githubusercontent.com',
          'release-assets.githubusercontent.com',
          '127.0.0.1',
          'localhost',
        ],
        require: [
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js',
          'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
          'https://unpkg.com/tesseract.js@5.1.1/dist/tesseract.min.js',
        ],
        'run-at': 'document-idle',
      },
      build: {
        fileName: 'robopje.user.js',
        metaFileName: true,
        externalGlobals: {},
      },
    }),
  ],
});
