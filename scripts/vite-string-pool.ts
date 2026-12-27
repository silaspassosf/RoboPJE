import vm from 'node:vm';
import { deflateRawSync } from 'node:zlib';
import ts from 'typescript';
import type { Plugin } from 'vite';

/**
 * Alfabeto basE91 (91 caracteres ASCII imprimíveis 0x21..0x7E excluindo `"`, `\` e `'`),
 * 100% seguro dentro de literais JS `"..."` sem nenhum escape e sem bytes UTF-8 multi-byte.
 */
export const BASE91_ALPHABET =
  '!#$%&()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]^_`abcdefghijklmnopqrstuvwxyz{|}~';

export function encodeBase91(data: Uint8Array): string {
  let b = 0;
  let n = 0;
  let out = '';
  for (let i = 0; i < data.length; i++) {
    b |= data[i]! << n;
    n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) {
        b >>>= 13;
        n -= 13;
      } else {
        v = b & 16383;
        b >>>= 14;
        n -= 14;
      }
      out += BASE91_ALPHABET[v % 91]! + BASE91_ALPHABET[(v / 91) | 0]!;
    }
  }
  if (n > 0) {
    out += BASE91_ALPHABET[b % 91]!;
    if (n > 7 || b > 90) {
      out += BASE91_ALPHABET[(b / 91) | 0]!;
    }
  }
  return out;
}

export function decodeBase91(str: string): Uint8Array {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < BASE91_ALPHABET.length; i++) {
    table[BASE91_ALPHABET.charCodeAt(i)] = i;
  }
  const out: number[] = [];
  let v = -1;
  let b = 0;
  let n = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    const c = code < 128 ? table[code]! : -1;
    if (c < 0) continue;
    if (v < 0) {
      v = c;
    } else {
      v += c * 91;
      b |= v << n;
      n += (v & 8191) > 88 ? 13 : 14;
      do {
        out.push(b & 255);
        b >>>= 8;
        n -= 8;
      } while (n > 7);
      v = -1;
    }
  }
  if (v >= 0) {
    out.push((b | (v << n)) & 255);
  }
  return new Uint8Array(out);
}

/**
 * Descompressor RFC 1951 (`deflate-raw`) 100% síncrono e puro (sem `eval`, sem `new Function`,
 * 100% compatível com CSP estrito em todos os portais e navegadores).
 * Retorna um `Uint8Array` com os bytes descomprimidos.
 */
export function inflateRawSync(src: Uint8Array): Uint8Array {
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  let out = new Uint8Array(Math.max(256, src.length * 4));
  let outLen = 0;

  const needBits = (n: number): number => {
    while (bitCnt < n) {
      bitBuf |= (src[pos++] ?? 0) << bitCnt;
      bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };

  const ensureOut = (extra: number): void => {
    if (outLen + extra <= out.length) return;
    let nextCap = out.length * 2;
    while (nextCap < outLen + extra) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(out.subarray(0, outLen));
    out = next;
  };

  const buildTree = (lengths: Uint8Array, numSyms: number) => {
    const counts = new Int32Array(16);
    for (let i = 0; i < numSyms; i++) counts[lengths[i]!] = (counts[lengths[i]!] ?? 0) + 1;
    counts[0] = 0;
    const offsets = new Int32Array(16);
    let total = 0;
    for (let bits = 1; bits <= 15; bits++) {
      offsets[bits] = total;
      total += counts[bits]!;
    }
    const syms = new Uint16Array(total);
    for (let i = 0; i < numSyms; i++) {
      const len = lengths[i]!;
      if (len > 0) {
        syms[offsets[len]!] = i;
        offsets[len] = offsets[len]! + 1;
      }
    }
    return { counts, syms };
  };

  const decodeSym = (tree: { counts: Int32Array; syms: Uint16Array }): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= needBits(1);
      const cnt = tree.counts[len]!;
      if (code - cnt < first) {
        return tree.syms[index + (code - first)]!;
      }
      index += cnt;
      first = (first + cnt) << 1;
      code <<= 1;
    }
    throw new Error('Invalid Huffman code in deflate-raw stream');
  };

  const LEN_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
    163, 195, 227, 258,
  ];
  const LEN_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
  ];
  const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537,
    2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
  ];
  const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13,
    13,
  ];
  const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  const fixedLitLens = new Uint8Array(288);
  fixedLitLens.fill(8, 0, 144);
  fixedLitLens.fill(9, 144, 256);
  fixedLitLens.fill(7, 256, 280);
  fixedLitLens.fill(8, 280, 288);
  const fixedDistLens = new Uint8Array(32).fill(5);
  let fixedLitTree: { counts: Int32Array; syms: Uint16Array } | null = null;
  let fixedDistTree: { counts: Int32Array; syms: Uint16Array } | null = null;

  let bfinal = 0;
  do {
    bfinal = needBits(1);
    const btype = needBits(2);

    if (btype === 0) {
      bitBuf = 0;
      bitCnt = 0;
      const len = (src[pos] ?? 0) | ((src[pos + 1] ?? 0) << 8);
      pos += 4;
      ensureOut(len);
      out.set(src.subarray(pos, pos + len), outLen);
      pos += len;
      outLen += len;
    } else if (btype === 1 || btype === 2) {
      let litTree: { counts: Int32Array; syms: Uint16Array };
      let distTree: { counts: Int32Array; syms: Uint16Array };

      if (btype === 1) {
        fixedLitTree ??= buildTree(fixedLitLens, 288);
        fixedDistTree ??= buildTree(fixedDistLens, 32);
        litTree = fixedLitTree;
        distTree = fixedDistTree;
      } else {
        const hlit = needBits(5) + 257;
        const hdist = needBits(5) + 1;
        const hclen = needBits(4) + 4;
        const clLens = new Uint8Array(19);
        for (let i = 0; i < hclen; i++) {
          clLens[CL_ORDER[i]!] = needBits(3);
        }
        const clTree = buildTree(clLens, 19);
        const total = hlit + hdist;
        const lens = new Uint8Array(total);
        let idx = 0;
        while (idx < total) {
          const sym = decodeSym(clTree);
          if (sym < 16) {
            lens[idx++] = sym;
          } else {
            let rep = 0;
            let val = 0;
            if (sym === 16) {
              rep = 3 + needBits(2);
              val = lens[idx - 1] ?? 0;
            } else if (sym === 17) {
              rep = 3 + needBits(3);
            } else {
              rep = 11 + needBits(7);
            }
            while (rep-- > 0) lens[idx++] = val;
          }
        }
        litTree = buildTree(lens.subarray(0, hlit), hlit);
        distTree = buildTree(lens.subarray(hlit, total), hdist);
      }

      for (;;) {
        const sym = decodeSym(litTree);
        if (sym < 256) {
          ensureOut(1);
          out[outLen++] = sym;
        } else if (sym === 256) {
          break;
        } else {
          const li = sym - 257;
          const length = LEN_BASE[li]! + needBits(LEN_EXTRA[li]!);
          const di = decodeSym(distTree);
          const dist = DIST_BASE[di]! + needBits(DIST_EXTRA[di]!);
          ensureOut(length);
          for (let k = 0; k < length; k++) {
            out[outLen] = out[outLen - dist]!;
            outLen++;
          }
        }
      }
    } else {
      throw new Error(`Invalid deflate block type: ${btype}`);
    }
  } while (!bfinal);

  return out.subarray(0, outLen);
}

/**
 * Gera o snippet runtime minificado (~1.9 KB) que decodifica o string-pool basE91 + deflate-raw
 * de forma 100% síncrona e CSP-safe (zero `eval`/`new Function`).
 */
export function gerarRuntimeStringPool(
  varName: string,
  encodedPayload: string,
  opcoes: {
    usarDelimitadorNulo?: boolean;
    encoding?: 'base91' | 'base64';
    regexHelperName?: string;
  } = {},
): string {
  const usarDelimitadorNulo = opcoes.usarDelimitadorNulo ?? false;
  const encoding = opcoes.encoding ?? 'base91';

  const decodeBytesExpr =
    encoding === 'base91'
      ? `const A="${BASE91_ALPHABET}",M=new Int8Array(128).fill(-1);for(let i=0;i<91;i++)M[A.charCodeAt(i)]=i;const d="${encodedPayload}",u=[];let V=-1,P=0,N=0;for(let i=0;i<d.length;i++){const c=M[d.charCodeAt(i)];if(c<0)continue;if(V<0)V=c;else{V+=c*91;P|=V<<N;N+=(V&8191)>88?13:14;do{u.push(P&255);P>>>=8;N-=8}while(N>7);V=-1}}if(V>=0)u.push((P|V<<N)&255);const s=new Uint8Array(u);`
      : `const s=Uint8Array.from(atob("${encodedPayload}"),c=>c.charCodeAt(0));`;

  const decodeStrExpr = usarDelimitadorNulo
    ? `new TextDecoder().decode(o.subarray(0,l)).split("\\0")`
    : `JSON.parse(new TextDecoder().decode(o.subarray(0,l)))`;

  const regexHelper = opcoes.regexHelperName
    ? `const ${opcoes.regexHelperName}=(c=>i=>{let r=c[i];if(!r){const s=${varName}[i],k=s.indexOf("\\x01");r=c[i]=new RegExp(s.slice(k+1),s.slice(0,k))}return r})([]);`
    : '';

  return `const ${varName}=(()=>{${decodeBytesExpr}let p=0,b=0,n=0,o=new Uint8Array(Math.max(256,s.length*4)),l=0;const g=k=>{while(n<k){b|=(s[p++]||0)<<n;n+=8}const v=b&(1<<k)-1;b>>>=k;n-=k;return v},e=k=>{if(l+k<=o.length)return;let c=o.length*2;while(c<l+k)c*=2;const t=new Uint8Array(c);t.set(o.subarray(0,l));o=t},T=(a,m)=>{const c=new Int32Array(16),f=new Int32Array(16);for(let i=0;i<m;i++)c[a[i]]++;c[0]=0;let t=0;for(let i=1;i<=15;i++){f[i]=t;t+=c[i]}const y=new Uint16Array(t);for(let i=0;i<m;i++){const v=a[i];if(v)y[f[v]++]=i}return[c,y]},D=([c,y])=>{let d=0,f=0,x=0;for(let i=1;i<=15;i++){d|=g(1);const k=c[i];if(d-k<f)return y[x+d-f];x+=k;f=f+k<<1;d<<=1}throw 0},LB=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],LE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],DB=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],DE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],CO=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];let FL,FD,F=0;do{F=g(1);const B=g(2);if(B===0){b=n=0;const k=s[p]|s[p+1]<<8;p+=4;e(k);o.set(s.subarray(p,p+k),l);p+=k;l+=k}else{let L,R;if(B===1){if(!FL){const a=new Uint8Array(288);a.fill(8,0,144);a.fill(9,144,256);a.fill(7,256,280);a.fill(8,280,288);FL=T(a,288);FD=T(new Uint8Array(32).fill(5),32)}L=FL;R=FD}else{const hl=g(5)+257,hd=g(5)+1,hc=g(4)+4,cl=new Uint8Array(19);for(let i=0;i<hc;i++)cl[CO[i]]=g(3);const ct=T(cl,19),tt=hl+hd,ls=new Uint8Array(tt);for(let i=0;i<tt;){const y=D(ct);if(y<16)ls[i++]=y;else{let r=y===16?3+g(2):y===17?3+g(3):11+g(7),v=y===16?ls[i-1]:0;while(r--)ls[i++]=v}}L=T(ls.subarray(0,hl),hl);R=T(ls.subarray(hl,tt),hd)}for(;;){const y=D(L);if(y<256){e(1);o[l++]=y}else if(y===256)break;else{const i=y-257,k=LB[i]+g(LE[i]),j=D(R),d=DB[j]+g(DE[j]);e(k);for(let q=0;q<k;q++)o[l]=o[l++-d]}}}}while(!F);return ${decodeStrExpr}})();${regexHelper}`;
}

export interface ResultadoStringPool {
  code: string;
  totalStringsSubstituidas: number;
  totalPropriedadesSubstituidas: number;
  totalRegexSubstituidas: number;
  stringsUnicasNoPool: number;
  bytesEconomizados: number;
}

function ehPosicaoLiteralSegura(node: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral): boolean {
  const p = node.parent;
  if (!p) return false;
  if (
    (ts.isPropertyAssignment(p) && p.name === node) ||
    (ts.isMethodDeclaration(p) && p.name === node) ||
    (ts.isPropertyDeclaration(p) && p.name === node) ||
    (ts.isGetAccessorDeclaration(p) && p.name === node) ||
    (ts.isSetAccessorDeclaration(p) && p.name === node) ||
    ts.isImportDeclaration(p) ||
    ts.isExportDeclaration(p) ||
    ts.isImportSpecifier(p) ||
    ts.isExportSpecifier(p) ||
    ts.isExternalModuleReference(p) ||
    ts.isTaggedTemplateExpression(p) ||
    (ts.isCaseClause(p) && p.expression === node) ||
    (ts.isCallExpression(p) && p.expression.kind === ts.SyntaxKind.ImportKeyword)
  ) {
    return false;
  }
  if (ts.isExpressionStatement(p) && p.expression === node) {
    return false;
  }
  return true;
}

function ehParteTemplateNaoTagueada(
  node: ts.TemplateHead | ts.TemplateMiddle | ts.TemplateTail,
): boolean {
  if (ts.isTemplateHead(node)) {
    const tpl = node.parent;
    if (!tpl || !ts.isTemplateExpression(tpl)) return false;
    return !(tpl.parent && ts.isTaggedTemplateExpression(tpl.parent));
  }
  const span = node.parent;
  if (!span || !ts.isTemplateSpan(span)) return false;
  const tpl = span.parent;
  if (!tpl || !ts.isTemplateExpression(tpl)) return false;
  return !(tpl.parent && ts.isTaggedTemplateExpression(tpl.parent));
}

function escolherIdentificadorLivre(
  usadosNoAst: Set<string>,
  candidatos: readonly string[],
  fallback: string,
): string {
  for (const cand of candidatos) {
    if (!usadosNoAst.has(cand)) {
      usadosNoAst.add(cand);
      return cand;
    }
  }
  let n = 0;
  while (usadosNoAst.has(`${fallback}${n}`)) n++;
  const escolhido = `${fallback}${n}`;
  usadosNoAst.add(escolhido);
  return escolhido;
}

function encontrarPontoInjecaoRuntime(code: string): number {
  const iifeStrict = /^\s*[!+]?\s*(?:\(\s*function\s*\([^)]*\)\s*\{|\(\s*\(\s*[^)]*\)\s*=>\s*\{)\s*(?:['"]use strict['"];?\s*)?/.exec(
    code,
  );
  if (iifeStrict) {
    return iifeStrict[0].length;
  }
  const topStrict = /^\s*['"]use strict['"];?\s*/.exec(code);
  if (topStrict) {
    return topStrict[0].length;
  }
  return 0;
}

/**
 * Extrai via AST oficial do TypeScript:
 * 1. Strings literais seguras e `NoSubstitutionTemplateLiteral` -> `Q[i]`
 * 2. Segmentos estáticos de `TemplateExpression` não-tagueados -> `` `${Q[i]}${ `` / `` }${Q[i]}${ `` / `` }${Q[i]}` ``
 * 3. Acessos de propriedade longos/frequentes (`obj.createElement`) -> `obj[Q[i]]` (ou `obj?.[Q[i]]`)
 * 4. Literais `RegExp` stateless (sem flags `g`/`y`) -> `W(i)` (lazy cache)
 *
 * Comprime o pool unificado com `deflate-raw` nível 9 + `basE91` e injeta um descompressor
 * síncrono 100% CSP-safe (zero `eval`, zero `new Function`).
 */
export interface OpcoesStringPool {
  minLenUnica?: number;
  minLenRepetida?: number;
  minRepeticoes?: number;
  poolPropriedades?: boolean;
  poolRegexStateless?: boolean;
  forcarMesmoSemEconomia?: boolean;
}

export function comprimirStringPoolEmJs(
  code: string,
  opcoes: OpcoesStringPool = {},
): ResultadoStringPool {
  const minLenUnica = opcoes.minLenUnica ?? 10;
  const minLenRepetida = opcoes.minLenRepetida ?? 7;
  const minRepeticoes = opcoes.minRepeticoes ?? 2;
  const poolPropriedades = opcoes.poolPropriedades ?? true;
  const poolRegexStateless = opcoes.poolRegexStateless ?? true;

  const sf = ts.createSourceFile('bundle.js', code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);

  type TipoOcorrencia =
    | 'literal'
    | 'tpl_head'
    | 'tpl_middle'
    | 'tpl_tail'
    | 'prop'
    | 'prop_opt'
    | 'regex';

  interface Ocorrencia {
    kind: TipoOcorrencia;
    start: number;
    end: number;
    poolKey: string;
    rawLen: number;
    /** Custo extra de sintaxe além de `Q[i]` (0 literal, 2 `[...]`, 4 `?.[..]`, 5-6 template). */
    overheadExtra: number;
  }

  const ocorrencias: Ocorrencia[] = [];
  const freqPorChave = new Map<string, { count: number; rawUtilTotal: number; ehRegex: boolean }>();
  const identificadoresUsados = new Set<string>();

  const registrar = (
    kind: TipoOcorrencia,
    start: number,
    end: number,
    poolKey: string,
    overheadExtra: number,
    ehRegex = false,
  ): void => {
    const rawLen = end - start;
    const rawUtil = rawLen - overheadExtra;
    if (rawUtil < minLenRepetida) return;
    ocorrencias.push({ kind, start, end, poolKey, rawLen, overheadExtra });
    const cur = freqPorChave.get(poolKey);
    if (cur) {
      cur.count += 1;
      cur.rawUtilTotal += rawUtil;
    } else {
      freqPorChave.set(poolKey, { count: 1, rawUtilTotal: rawUtil, ehRegex });
    }
  };

  const visitar = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      identificadoresUsados.add(node.text);
    }

    if (
      (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
      ehPosicaoLiteralSegura(node)
    ) {
      registrar('literal', node.getStart(sf), node.getEnd(), node.text, 0);
    } else if (ts.isTemplateHead(node) && ehParteTemplateNaoTagueada(node)) {
      const start = node.getStart(sf);
      const end = node.getEnd();
      if (code[start] === '`' && code.slice(end - 2, end) === '${') {
        registrar('tpl_head', start, end, node.text, 6);
      }
    } else if (ts.isTemplateMiddle(node) && ehParteTemplateNaoTagueada(node)) {
      const start = node.getStart(sf);
      const end = node.getEnd();
      if (code[start] === '}' && code.slice(end - 2, end) === '${') {
        registrar('tpl_middle', start, end, node.text, 6);
      }
    } else if (ts.isTemplateTail(node) && ehParteTemplateNaoTagueada(node)) {
      const start = node.getStart(sf);
      const end = node.getEnd();
      if (code[start] === '}' && code[end - 1] === '`') {
        registrar('tpl_tail', start, end, node.text, 5);
      }
    } else if (
      poolPropriedades &&
      ts.isPropertyAccessExpression(node) &&
      !ts.isPrivateIdentifier(node.name)
    ) {
      const propName = node.name.text;
      // Só considera propriedades com >= 8 chars (`.prop` = 9+ bytes vs `[Q[0]]` = 6 bytes)
      if (propName.length >= 8) {
        const nameEnd = node.name.getEnd();
        if (node.questionDotToken) {
          const qStart = node.questionDotToken.getStart(sf);
          if (code.slice(qStart, qStart + 2) === '?.') {
            registrar('prop_opt', qStart, nameEnd, propName, 4);
          }
        } else {
          const dotPos = code.lastIndexOf('.', node.name.getStart(sf));
          if (dotPos >= node.expression.getEnd()) {
            registrar('prop', dotPos, nameEnd, propName, 2);
          }
        }
      }
    } else if (poolRegexStateless && ts.isRegularExpressionLiteral(node)) {
      const start = node.getStart(sf);
      const end = node.getEnd();
      const raw = code.slice(start, end);
      if (raw.length >= 15) {
        const lastSlash = raw.lastIndexOf('/');
        if (lastSlash > 0) {
          const source = raw.slice(1, lastSlash);
          const flags = raw.slice(lastSlash + 1);
          // Somente RegExp stateless (sem `g` nem `y` que mutam `lastIndex`) e sem `\x01` no padrão
          if (!flags.includes('g') && !flags.includes('y') && !source.includes('\x01')) {
            try {
              // Valida que `new RegExp(source, flags)` compila sem erros
              new RegExp(source, flags);
              registrar('regex', start, end, `${flags}\x01${source}`, 0, true);
            } catch {
              // Regex incomum: mantém literal intacto
            }
          }
        }
      }
    }
    ts.forEachChild(node, visitar);
  };
  visitar(sf);

  const varName = escolherIdentificadorLivre(
    identificadoresUsados,
    ['Q', 'Z', '_0', '_S', '__S'],
    '__rpS',
  );

  // Calcula economia estimada por chave considerando índice mais curto para os mais frequentes
  const candidatos = [...freqPorChave.entries()].map(([poolKey, stats]) => ({
    poolKey,
    count: stats.count,
    rawUtilTotal: stats.rawUtilTotal,
    ehRegex: stats.ehRegex,
    // Score de prioridade: mais ocorrências * tamanho médio economizado ganham índices 0..99
    score: stats.count * Math.max(1, stats.rawUtilTotal / stats.count - (varName.length + 3)),
  }));

  candidatos.sort((a, b) => b.count - a.count || b.score - a.score);

  const elegiveis: typeof candidatos = [];
  for (const item of candidatos) {
    const idxEstimado = elegiveis.length;
    const refLen = varName.length + 2 + String(idxEstimado).length; // ex: Q[12] = 5
    const ganhoBruto = item.rawUtilTotal - item.count * refLen;
    const custoPoolEst = item.poolKey.length * 0.36 + 2;
    const rawMedia = item.rawUtilTotal / item.count;
    if (
      (item.count >= minRepeticoes && ganhoBruto > custoPoolEst) ||
      (rawMedia >= minLenUnica && ganhoBruto > custoPoolEst) ||
      (opcoes.forcarMesmoSemEconomia && rawMedia >= minLenRepetida)
    ) {
      elegiveis.push(item);
    }
  }

  if (elegiveis.length === 0) {
    return {
      code,
      totalStringsSubstituidas: 0,
      totalPropriedadesSubstituidas: 0,
      totalRegexSubstituidas: 0,
      stringsUnicasNoPool: 0,
      bytesEconomizados: 0,
    };
  }

  // Reordena por frequência decrescente para maximizar índices 1-2 dígitos nas referências quentes
  elegiveis.sort((a, b) => b.count - a.count || b.rawUtilTotal - a.rawUtilTotal);

  const indicePorChave = new Map<string, number>();
  const listaPool: string[] = [];
  let temRegexNoPool = false;
  for (const item of elegiveis) {
    indicePorChave.set(item.poolKey, listaPool.length);
    listaPool.push(item.poolKey);
    if (item.ehRegex) temRegexNoPool = true;
  }

  const regexHelperName = temRegexNoPool
    ? escolherIdentificadorLivre(identificadoresUsados, ['W', 'J', '_1', '_R'], '__rpR')
    : undefined;

  const injecaoIdx = encontrarPontoInjecaoRuntime(code);

  ocorrencias.sort((a, b) => a.start - b.start);

  const usarDelimitadorNulo = !listaPool.some((s) => s.includes('\0'));
  const payloadStr = usarDelimitadorNulo ? listaPool.join('\0') : JSON.stringify(listaPool);
  const deflated = deflateRawSync(Buffer.from(payloadStr, 'utf8'), { level: 9 });
  const encoded = encodeBase91(deflated);
  const runtimeSnippet = gerarRuntimeStringPool(varName, encoded, {
    usarDelimitadorNulo,
    encoding: 'base91',
    regexHelperName,
  });

  let out = code.slice(0, injecaoIdx) + runtimeSnippet;
  let cursor = injecaoIdx;
  let totalStrings = 0;
  let totalProps = 0;
  let totalRegex = 0;

  for (const oc of ocorrencias) {
    if (oc.start < cursor) continue;
    const idx = indicePorChave.get(oc.poolKey);
    if (idx === undefined) continue;
    const ref = `${varName}[${idx}]`;

    let replacement: string;
    if (oc.kind === 'literal') {
      const prevChar = code[oc.start - 1] ?? '';
      const precisaEspacoAntes = /[A-Za-z0-9_$]/.test(prevChar);
      replacement = (precisaEspacoAntes ? ' ' : '') + ref;
    } else if (oc.kind === 'tpl_head') {
      replacement = `\`\${${ref}}\${`;
    } else if (oc.kind === 'tpl_middle') {
      replacement = `}\${${ref}}\${`;
    } else if (oc.kind === 'tpl_tail') {
      replacement = `}\${${ref}}\``;
    } else if (oc.kind === 'prop') {
      replacement = `[${ref}]`;
    } else if (oc.kind === 'prop_opt') {
      replacement = `?.[${ref}]`;
    } else {
      if (!regexHelperName) continue;
      const prevChar = code[oc.start - 1] ?? '';
      const precisaEspacoAntes = /[A-Za-z0-9_$]/.test(prevChar);
      replacement = (precisaEspacoAntes ? ' ' : '') + `${regexHelperName}(${idx})`;
    }

    if (oc.rawLen <= replacement.length) continue;
    out += code.slice(cursor, oc.start) + replacement;
    cursor = oc.end;
    if (oc.kind === 'prop' || oc.kind === 'prop_opt') totalProps += 1;
    else if (oc.kind === 'regex') totalRegex += 1;
    else totalStrings += 1;
  }
  out += code.slice(cursor);

  const bytesEconomizados = code.length - out.length;
  if (bytesEconomizados <= 0 && !opcoes.forcarMesmoSemEconomia) {
    return {
      code,
      totalStringsSubstituidas: 0,
      totalPropriedadesSubstituidas: 0,
      totalRegexSubstituidas: 0,
      stringsUnicasNoPool: 0,
      bytesEconomizados: 0,
    };
  }

  return {
    code: out,
    totalStringsSubstituidas: totalStrings,
    totalPropriedadesSubstituidas: totalProps,
    totalRegexSubstituidas: totalRegex,
    stringsUnicasNoPool: listaPool.length,
    bytesEconomizados,
  };
}

/**
 * Plugin Vite pós-minificação (`enforce: 'post'`) que aplica o String-Pool Comprimido
 * ao bundle final do userscript mantendo o metablock `// ==UserScript==` intacto e validando
 * a sintaxe via `vm.Script` antes de emitir.
 */
export function compressStringPoolPlugin(opcoes: OpcoesStringPool = {}): Plugin {
  return {
    name: 'robopje-compress-string-pool',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const [bundleKey, item] of Object.entries(bundle)) {
        const targetFileName = item.fileName || bundleKey;
        if (!targetFileName.endsWith('.user.js')) continue;
        const src =
          item.type === 'chunk'
            ? item.code
            : typeof item.source === 'string'
              ? item.source
              : null;
        if (!src) continue;

        const metaMarker = '// ==/UserScript==';
        const metaPos = src.indexOf(metaMarker);
        const splitAt = metaPos === -1 ? 0 : metaPos + metaMarker.length;
        const prefixo = src.slice(0, splitAt);
        const corpo = src.slice(splitAt);

        const res = comprimirStringPoolEmJs(corpo, opcoes);
        if (res.bytesEconomizados > 0) {
          // Gate de segurança em build-time: garante 100% que o JS emitido faz parse sem erro
          new vm.Script(res.code, { filename: targetFileName });

          const finalCode = prefixo + res.code;
          if (item.type === 'chunk') {
            item.code = finalCode;
          } else {
            item.source = finalCode;
          }
          console.info(
            `[robopje-string-pool] ${targetFileName}: ${res.totalStringsSubstituidas} strings + ${res.totalPropriedadesSubstituidas} props + ${res.totalRegexSubstituidas} regex (${res.stringsUnicasNoPool} únicas) | -${(res.bytesEconomizados / 1024).toFixed(1)} KB (${(src.length / 1024).toFixed(1)} KB -> ${(finalCode.length / 1024).toFixed(1)} KB)`,
          );
        }
      }
    },
  };
}
