import { describe, expect, it } from 'vitest';
import {
  minificarCssSeguro,
  minificarHtmlSeguro,
  transformarCssInlineEmCodigo,
} from '../scripts/vite-inline-minify';

describe('Minificador seguro de CSS e HTML inline (build userscript)', () => {
  it('minifica CSS preservando calc(), var(), clamp(), url() e seletores descendentes', () => {
    const css = `
      /* Comentário de cabeçalho */
      .box .item {
        width: calc(100% - 24px);
        padding: clamp(4px, 1vw, 12px);
        color: var(--rp-fg, #0f172a);
        background: url("data:image/svg+xml,<svg></svg>");
      }
    `;
    const min = minificarCssSeguro(css);
    expect(min).toContain('.box .item{');
    expect(min).toContain('width:calc(100% - 24px)');
    expect(min).toContain('padding:clamp(4px, 1vw, 12px)');
    expect(min).toContain('color:var(--rp-fg, #0f172a)');
    expect(min).toContain('url("data:image/svg+xml,<svg></svg>")');
    expect(min).not.toContain('Comentário');
    expect(min.length).toBeLessThan(css.length);
  });

  it('minifica HTML colapsando indentação entre tags e preservando <pre>, <code> e <textarea>', () => {
    const html = `
      <!-- bloco principal -->
      <div class="card"  data-id="1" >
        <header>
          <strong>Título</strong> <span>Sub</span>
        </header>
        <pre>linha 1
    linha 2 indentada</pre>
        <textarea>  texto   preservado
com quebra</textarea>
        <style>
          .a { color: #fff; }
        </style>
      </div>
    `;
    const min = minificarHtmlSeguro(html);
    expect(min).not.toContain('<!--');
    expect(min).toContain('<div class="card" data-id="1"><header><strong>Título</strong> <span>Sub</span></header>');
    expect(min).toContain('<pre>linha 1\n    linha 2 indentada</pre>');
    expect(min).toContain('<textarea>  texto   preservado\ncom quebra</textarea>');
    expect(min).toContain('<style>.a{color:#fff;}</style>');
    expect(min.length).toBeLessThan(html.length);
  });

  it('transforma template literals de innerHTML e injetarEstiloUnico mantendo interpolações ${...}', () => {
    const code = `
      el.innerHTML = \`
        <div class="row">
          <span>\${escapeHtml(nome)}</span>
          <button data-id="\${id}">OK</button>
        </div>
      \`;
      injetarEstiloUnico('rp-id', \`
        #\${prefix} {
          display: flex;
          gap: 8px;
        }
      \`);
      const textoComum = \`
        Aviso simples sem HTML: valor < 10 e > 2
      \`;
    `;
    const out = transformarCssInlineEmCodigo(code);
    expect(out).toContain('<div class="row"><span>${escapeHtml(nome)}</span><button data-id="${id}">OK</button></div>');
    expect(out).toContain('#${prefix}{display:flex;gap:8px;}');
    // Texto comum sem markup HTML não deve ser alterado
    expect(out).toContain('Aviso simples sem HTML: valor < 10 e > 2');
  });
});
