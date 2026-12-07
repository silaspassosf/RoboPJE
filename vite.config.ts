import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import pkg from './package.json' with { type: 'json' };

const REPO_SLUG = 'silaspassosf/RoboPJE';
const RELEASE_DOWNLOAD_URL = `https://github.com/${REPO_SLUG}/releases/latest/download/robopje.user.js`;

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
          'https://simba-novo.redejt/*',
          'https://www3.bcb.gov.br/saj/*',
        ],
        grant: [
          'GM_setValue',
          'GM_getValue',
          'GM_deleteValue',
          'GM_xmlhttpRequest',
          'GM_openInTab',
          'GM_addValueChangeListener',
          'GM_setClipboard',
        ],
        connect: [
          'cav.receita.fazenda.gov.br',
          'aplicacoes1.trt2.jus.br',
          'alvaraeletronico.trt2.jus.br',
          'siscondj.trt2.jus.br',
          'siscondj.trt4.jus.br',
          'viacep.com.br',
          'brasilapi.com.br',
          'brasilcep.dev',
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
