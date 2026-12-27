import { deflateRawSync } from 'node:zlib';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  BASE91_ALPHABET,
  comprimirStringPoolEmJs,
  decodeBase91,
  encodeBase91,
  gerarRuntimeStringPool,
  inflateRawSync,
} from '../scripts/vite-string-pool';
import { criarRegrasProntasPeticao } from '@/robo/peticao/regras-catalogo';

describe('String-Pool Comprimido 100% CSP-safe (RFC 1951 + basE91 + AST TypeScript)', () => {
  it('encodeBase91 / decodeBase91 faz round-trip exato para todos os 256 bytes, comprimentos 0..64 e catálogo completo', () => {
    expect(BASE91_ALPHABET.length).toBe(91);
    expect(new Set(BASE91_ALPHABET).size).toBe(91);
    expect(BASE91_ALPHABET).not.toContain('"');
    expect(BASE91_ALPHABET).not.toContain('\\');
    expect(BASE91_ALPHABET).not.toContain("'");

    const allBytes = new Uint8Array(256);
    for (let i = 0; i < 256; i++) allBytes[i] = i;

    const amostras: Uint8Array[] = [
      new Uint8Array(0),
      allBytes,
      new Uint8Array(deflateRawSync(Buffer.from(JSON.stringify(criarRegrasProntasPeticao()), 'utf8'), { level: 9 })),
    ];
    for (let len = 1; len <= 64; len++) {
      const buf = new Uint8Array(len);
      for (let i = 0; i < len; i++) buf[i] = (i * 37 + len * 13) & 255;
      amostras.push(buf);
    }

    for (const orig of amostras) {
      const enc = encodeBase91(orig);
      expect(/^[!-~]*$/.test(enc)).toBe(true);
      expect(enc).not.toContain('"');
      expect(enc).not.toContain('\\');
      const dec = decodeBase91(enc);
      expect(dec).toEqual(orig);
    }
  });

  it('inflateRawSync descomprime exatamente payloads ASCII, UTF-8, emojis e catálogo completo das 141 regras', () => {
    const casos = [
      '',
      'texto curto',
      'Acentuação jurídica: Execução, Liquidação, Perícia ⚖️🤖✅ — Art. 840 §1º CLT!',
      'a'.repeat(5000) + 'b'.repeat(3000) + 'abcde'.repeat(1200),
      JSON.stringify(criarRegrasProntasPeticao()),
    ];

    for (const texto of casos) {
      const original = Buffer.from(texto, 'utf8');
      for (const level of [0, 1, 9] as const) {
        const comprimido = deflateRawSync(original, { level });
        const restaurado = inflateRawSync(new Uint8Array(comprimido));
        expect(Buffer.from(restaurado).toString('utf8')).toBe(texto);
      }
    }
  });

  it('transforma strings, templates, property accesses e regex stateless sem eval/new Function com semântica idêntica', () => {
    const codigoOriginal = `(function(){"use strict";
      const Q = "identificador Q ocupado para testar alocacao livre";
      const obj = {
        "chave-com-hifen-muito-longa": "Valor jurídico longo repetido várias vezes no texto da petição inicial",
        normal: "Valor jurídico longo repetido várias vezes no texto da petição inicial",
        msg: \`Template sem interpolação com acentuação: Execução Trabalhista ⚖️ e emojis ✅\`,
        prefixo: "OK:",
        renderizarTextoLongo(v, extra) {
          return \`\${this.prefixo} Cabeçalho jurídico bem longo [\${v}] meio intermediário longo [\${extra ?? 'nulo'}] rodapé final longo!\`;
        },
      };
      function tag(parts, val) { return parts.raw[0] + '|' + val + '|' + parts.raw[1]; }
      const tagged = tag\`Literal tagueado muito longo \${42} com sufixo também muito longo\`;
      const nested = \`Externo longo início \${\`Interno longo \${1 + 2} fim interno longo\`} externo longo fim\`;

      const reStateless = /peticao|manifestacao|embargos|impugnacao/i;
      const reGlobal = /peticao|manifestacao|embargos|impugnacao/gi;
      const texto = "Peticao e Manifestacao e Embargos";
      const m1 = reStateless.test(texto);
      const m2 = [reGlobal.exec(texto)?.[0], reGlobal.exec(texto)?.[0]];

      const opt1 = obj?.renderizarTextoLongo("alpha", null);
      const opt2 = null?.renderizarTextoLongo?.("beta");
      const cadeia = obj.renderizarTextoLongo("x", undefined) + " :: " + obj.renderizarTextoLongo("y", 0);

      function testar(k) {
        switch (k) {
          case "chave-de-case-muito-longa-nao-substituida":
            return"Retorno colado sem espaço após return para testar spacing automático!";
          default:
            return obj["chave-com-hifen-muito-longa"] + " | " + obj.msg;
        }
      }
      globalThis.__out = {
        Q,
        res1: testar("chave-de-case-muito-longa-nao-substituida"),
        res2: testar("outro"),
        keys: Object.keys(obj),
        tagged,
        nested,
        m1,
        m2,
        opt1,
        opt2,
        cadeia,
      };
    })();`;

    const res = comprimirStringPoolEmJs(codigoOriginal, { forcarMesmoSemEconomia: true });
    expect(res.totalStringsSubstituidas).toBeGreaterThanOrEqual(8);
    expect(res.totalPropriedadesSubstituidas).toBeGreaterThanOrEqual(3);
    expect(res.totalRegexSubstituidas).toBe(1); // apenas a regex stateless; a /gi permanece intacta
    expect(res.code).not.toContain('eval(');
    expect(res.code).not.toContain('new Function');

    const baseCtx = () => ({
      atob,
      TextDecoder,
      Uint8Array,
      Int8Array,
      Int32Array,
      Uint16Array,
      Math,
      JSON,
      RegExp,
      Object,
    });
    const ctxOrig: Record<string, unknown> = baseCtx();
    const ctxComp: Record<string, unknown> = baseCtx();

    vm.runInNewContext(codigoOriginal, ctxOrig);
    vm.runInNewContext(res.code, ctxComp);

    expect(ctxComp.__out).toEqual(ctxOrig.__out);
  });

  it('gerarRuntimeStringPool (basE91 + delimitador nulo) decodifica catálogo completo rapidamente (< 150ms)', () => {
    const arr = criarRegrasProntasPeticao().map((r) => r.tooltip ?? '');
    const enc = encodeBase91(deflateRawSync(Buffer.from(arr.join('\0'), 'utf8'), { level: 9 }));
    const snippet =
      gerarRuntimeStringPool('Q', enc, { usarDelimitadorNulo: true, encoding: 'base91' }) +
      'globalThis.__out = Q;';

    const t0 = performance.now();
    const ctx: Record<string, unknown> = {
      TextDecoder,
      Uint8Array,
      Int8Array,
      Int32Array,
      Uint16Array,
      Math,
      JSON,
    };
    vm.runInNewContext(snippet, ctx);
    const dt = performance.now() - t0;

    expect(ctx.__out).toEqual(arr);
    expect(dt).toBeLessThan(150);
  });

  it('perfil calibrado Fase 1 (>=24 chars, sem prop/regex pooling) preserva semântica sem indirection de props', () => {
    const codigoOriginal = `(function(){"use strict";
      const obj = {
        propriedadeLongaDemaisParaTeste: "Texto jurídico muito longo e repetido que deve ir para o pool unificado",
        repetida: "Texto jurídico muito longo e repetido que deve ir para o pool unificado",
        curta: "curta_ok",
      };
      const re = /peticao|manifestacao|embargos/i;
      globalThis.__out = {
        v1: obj.propriedadeLongaDemaisParaTeste,
        v2: obj.repetida,
        c: obj.curta,
        m: re.test("Manifestacao"),
      };
    })();`;

    const res = comprimirStringPoolEmJs(codigoOriginal, {
      minLenUnica: 24,
      minLenRepetida: 24,
      poolPropriedades: false,
      poolRegexStateless: false,
      forcarMesmoSemEconomia: true,
    });
    expect(res.totalPropriedadesSubstituidas).toBe(0);
    expect(res.totalRegexSubstituidas).toBe(0);
    expect(res.totalStringsSubstituidas).toBeGreaterThanOrEqual(2);

    const baseCtx = () => ({ TextDecoder, Uint8Array, Int8Array, Int32Array, Uint16Array, Math, JSON, RegExp });
    const ctxOrig: Record<string, unknown> = baseCtx();
    const ctxComp: Record<string, unknown> = baseCtx();
    vm.runInNewContext(codigoOriginal, ctxOrig);
    vm.runInNewContext(res.code, ctxComp);
    expect(ctxComp.__out).toEqual(ctxOrig.__out);
  });
});
