import { gmRequest } from '@/core/gm/sandbox';
import { mostrarToast } from '@/ui/toasts-e-progresso';

declare const GM_openInTab:
  | ((url: string, options?: { active?: boolean; insert?: boolean; setParent?: boolean }) => void)
  | undefined;

export const ROBOPJE_REPO_SLUG = 'silaspassosf/RoboPJE';
export const ROBOPJE_RELEASES_API_URL = `https://api.github.com/repos/${ROBOPJE_REPO_SLUG}/releases?per_page=5`;
export const ROBOPJE_LATEST_META_URL = `https://github.com/${ROBOPJE_REPO_SLUG}/releases/latest/download/robopje.meta.js`;
export const ROBOPJE_LATEST_USER_URL = `https://github.com/${ROBOPJE_REPO_SLUG}/releases/latest/download/robopje.user.js`;

export interface ResultadoVerificacaoUpdate {
  ok: boolean;
  temAtualizacao: boolean;
  versaoAtual: string;
  versaoRemota: string;
  downloadUrl: string;
  erro?: string;
}

interface GithubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GithubReleaseItem {
  tag_name?: string;
  draft?: boolean;
  assets?: GithubReleaseAsset[];
}

export function limparPrefixoVersao(v: string): string {
  return String(v ?? '')
    .trim()
    .replace(/^v/i, '');
}

/**
 * Compara duas versões SemVer (incluindo prereleases `2.0.0-alpha.65` vs `2.0.0-alpha.9`).
 * Retorna `1` se `a > b`, `-1` se `a < b`, `0` se iguais.
 */
export function compararVersoesSemver(aRaw: string, bRaw: string): -1 | 0 | 1 {
  const aLimpo = limparPrefixoVersao(aRaw);
  const bLimpo = limparPrefixoVersao(bRaw);
  if (aLimpo === bLimpo) return 0;

  const [aCore = '0.0.0', aPre = ''] = aLimpo.split('-', 2);
  const [bCore = '0.0.0', bPre = ''] = bLimpo.split('-', 2);

  const aNums = aCore.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const bNums = bCore.split('.').map((n) => Number.parseInt(n, 10) || 0);

  for (let i = 0; i < 3; i++) {
    const na = aNums[i] ?? 0;
    const nb = bNums[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }

  // Sem prerelease > com prerelease (ex.: 2.0.0 > 2.0.0-alpha.65)
  if (!aPre && bPre) return 1;
  if (aPre && !bPre) return -1;

  const aPartes = aPre.split('.');
  const bPartes = bPre.split('.');
  const maxLen = Math.max(aPartes.length, bPartes.length);

  for (let i = 0; i < maxLen; i++) {
    const pa = aPartes[i];
    const pb = bPartes[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;

    const na = /^\d+$/.test(pa) ? Number.parseInt(pa, 10) : Number.NaN;
    const nb = /^\d+$/.test(pb) ? Number.parseInt(pb, 10) : Number.NaN;

    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na > nb) return 1;
      if (na < nb) return -1;
    } else if (pa !== pb) {
      return pa.localeCompare(pb) > 0 ? 1 : -1;
    }
  }

  return 0;
}

export function extrairVersaoDeMetaJs(conteudo: string): string {
  const m = String(conteudo ?? '').match(/@version\s+([^\s\r\n]+)/i);
  return m?.[1] ? limparPrefixoVersao(m[1]) : '';
}

/**
 * Consulta a release mais recente publicada do RoboPJE no GitHub que já possua o asset
 * `robopje.user.js` pronto (com fallback para `robopje.meta.js` caso a API pública falhe).
 */
export async function buscarAtualizacaoRoboPje(
  versaoAtualRaw: string,
  opts: {
    requester?: typeof gmRequest;
  } = {},
): Promise<ResultadoVerificacaoUpdate> {
  const versaoAtual = limparPrefixoVersao(versaoAtualRaw);
  const req = opts.requester ?? gmRequest;

  // 1) Fonte primária: GitHub Releases API (sem cache CDN e só pega release cujo asset .user.js já subiu)
  try {
    const resApi = await req({
      method: 'GET',
      url: `${ROBOPJE_RELEASES_API_URL}&_=${Date.now()}`,
      headers: {
        Accept: 'application/vnd.github+json',
        'Cache-Control': 'no-cache',
      },
      anonymous: true,
      timeoutMs: 10_000,
    });

    if (resApi.status >= 200 && resApi.status < 300 && resApi.responseText) {
      const lista = JSON.parse(resApi.responseText) as GithubReleaseItem[];
      if (Array.isArray(lista)) {
        for (const rel of lista) {
          if (!rel || rel.draft) continue;
          const assetUser = (rel.assets ?? []).find(
            (a) => a && a.name === 'robopje.user.js' && a.browser_download_url,
          );
          const versaoRemota = limparPrefixoVersao(rel.tag_name ?? '');
          if (assetUser?.browser_download_url && versaoRemota) {
            const cmp = compararVersoesSemver(versaoRemota, versaoAtual);
            return {
              ok: true,
              temAtualizacao: cmp > 0,
              versaoAtual,
              versaoRemota,
              // URL termina estritamente em `/robopje.user.js` para o Tampermonkey interceptar na hora
              downloadUrl: assetUser.browser_download_url,
            };
          }
        }
      }
    }
  } catch {
    // Cai no fallback do robopje.meta.js
  }

  // 2) Fallback: leitura direta do robopje.meta.js da latest release
  try {
    const resMeta = await req({
      method: 'GET',
      url: `${ROBOPJE_LATEST_META_URL}?_=${Date.now()}`,
      headers: {
        'Cache-Control': 'no-cache',
      },
      anonymous: true,
      timeoutMs: 10_000,
    });

    if (resMeta.status >= 200 && resMeta.status < 300 && resMeta.responseText) {
      const versaoRemota = extrairVersaoDeMetaJs(resMeta.responseText);
      if (versaoRemota) {
        const cmp = compararVersoesSemver(versaoRemota, versaoAtual);
        const tagUrl = `https://github.com/${ROBOPJE_REPO_SLUG}/releases/download/v${versaoRemota}/robopje.user.js`;
        return {
          ok: true,
          temAtualizacao: cmp > 0,
          versaoAtual,
          versaoRemota,
          downloadUrl: tagUrl || ROBOPJE_LATEST_USER_URL,
        };
      }
    }

    return {
      ok: false,
      temAtualizacao: false,
      versaoAtual,
      versaoRemota: '',
      downloadUrl: ROBOPJE_LATEST_USER_URL,
      erro: `HTTP ${resMeta.status} ao consultar atualização no GitHub.`,
    };
  } catch (err) {
    return {
      ok: false,
      temAtualizacao: false,
      versaoAtual,
      versaoRemota: '',
      downloadUrl: ROBOPJE_LATEST_USER_URL,
      erro: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Abre a URL `.user.js` para que o Tampermonkey intercepte imediatamente
 * e apresente/aplique a atualização do userscript sem bloqueio de popup.
 */
export function dispararInstalacaoUserscript(downloadUrl: string): void {
  const url = String(downloadUrl || ROBOPJE_LATEST_USER_URL).trim();
  if (typeof GM_openInTab === 'function') {
    try {
      GM_openInTab(url, { active: true, insert: true, setParent: true });
      return;
    } catch {
      // Fallback
    }
  }
  if (typeof window !== 'undefined') {
    const w = window.open(url, '_blank');
    if (!w) {
      window.location.href = url;
    }
  }
}

/**
 * Fluxo completo de 1 clique: verifica se há nova release publicada no GitHub e,
 * encontrando versão mais nova (ou com `forcar = true`), já dispara a instalação direta.
 */
export async function verificarEAplicarAtualizacaoRoboPje(
  versaoAtual: string,
  opts: {
    forcar?: boolean;
    requester?: typeof gmRequest;
    abrirInstalador?: (url: string) => void;
  } = {},
): Promise<ResultadoVerificacaoUpdate> {
  const res = await buscarAtualizacaoRoboPje(versaoAtual, { requester: opts.requester });
  const abrir = opts.abrirInstalador ?? dispararInstalacaoUserscript;

  if (!res.ok) {
    if (opts.forcar) {
      mostrarToast('🔄 Abrindo pacote mais recente do RoboPJE para atualização...', {
        tipo: 'info',
        duracaoMs: 3500,
      });
      abrir(ROBOPJE_LATEST_USER_URL);
      return res;
    }
    mostrarToast(`⚠️ Falha ao buscar atualização: ${res.erro ?? 'erro desconhecido'}`, {
      tipo: 'aviso',
      duracaoMs: 4200,
    });
    return res;
  }

  if (res.temAtualizacao || opts.forcar) {
    const msg = res.temAtualizacao
      ? `🚀 Nova versão v${res.versaoRemota} disponível (atual: v${res.versaoAtual}) — atualizando no Tampermonkey e recarregue a aba após confirmar!`
      : `🔄 Reinstalando versão v${res.versaoRemota}...`;
    mostrarToast(msg, { tipo: 'sucesso', duracaoMs: 5500 });
    abrir(res.downloadUrl);
    return res;
  }

  mostrarToast(`✅ RoboPJE já está atualizado (v${res.versaoAtual}).`, {
    tipo: 'sucesso',
    duracaoMs: 2800,
  });
  return res;
}
