import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import pkg from './package.json' with { type: 'json' };
import {
  minifyInlineAssetsPlugin,
  minifyInlineCssPlugin,
  minificarCssSeguro,
  minificarHtmlSeguro,
  transformarCssInlineEmCodigo,
} from './scripts/vite-inline-minify';
import { compressStringPoolPlugin } from './scripts/vite-string-pool';

export {
  compressStringPoolPlugin,
  minifyInlineAssetsPlugin,
  minifyInlineCssPlugin,
  minificarCssSeguro,
  minificarHtmlSeguro,
  transformarCssInlineEmCodigo,
};

const REPO_SLUG = 'silaspassosf/RoboPJE';
const RELEASE_DOWNLOAD_URL = `https://github.com/${REPO_SLUG}/releases/latest/download/robopje.user.js`;

export default defineConfig({
  esbuild: {
    legalComments: 'none',
    drop: ['debugger'],
  },
  build: {
    target: 'es2022',
    minify: 'terser',
    terserOptions: {
      ecma: 2020,
      compress: {
        passes: 3,
        pure_getters: true,
        drop_debugger: true,
        unsafe_arrows: true,
      },
      mangle: {
        toplevel: true,
        reserved: ['Q', 'W'],
      },
      format: {
        comments: false,
      },
    },
    cssMinify: 'esbuild',
    reportCompressedSize: false,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  plugins: [
    minifyInlineAssetsPlugin(),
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
        'run-at': 'document-idle',
      },
      build: {
        fileName: 'robopje.user.js',
        metaFileName: true,
        externalGlobals: {},
      },
    }),
    compressStringPoolPlugin({
      minLenUnica: 24,
      minLenRepetida: 24,
      poolPropriedades: false,
      poolRegexStateless: false,
    }),
  ],
});
