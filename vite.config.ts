import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import pkg from './package.json' with { type: 'json' };

const REPO_SLUG = 'silaspassosf/RoboPJE';
const RELEASE_DOWNLOAD_URL = `https://github.com/${REPO_SLUG}/releases/latest/download/robopje.user.js`;

export default defineConfig({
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
          '*://*.jus.br/*',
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
          'GM_addValueChangeListener',
          'GM_removeValueChangeListener',
          'GM_openInTab',
          'GM_xmlhttpRequest',
          'GM_setClipboard',
          'window.close',
          'unsafeWindow',
        ],
        connect: [
          'jus.br',
          'receita.fazenda.gov.br',
          'raw.githubusercontent.com',
          'cdnjs.cloudflare.com',
          'unpkg.com',
          'cdn.jsdelivr.net',
          'viacep.com.br',
          'brasilapi.com.br',
          'consultadecep.com',
          'brasilcep.dev',
          'localhost',
          '127.0.0.1',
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
