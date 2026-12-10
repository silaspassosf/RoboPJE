import * as alvaraMod from '@/modules/alvara';
import * as atalhosMod from '@/modules/atalhos';
import * as audMod from '@/modules/aud';
import * as cartaMod from '@/modules/carta';
import * as infojudMod from '@/modules/infojud';
import * as simbaMod from '@/modules/simba';
import * as sisbajudMod from '@/modules/sisbajud';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export function abrirUrlSegura(url: string, novaAba = true): void {
  const limpa = String(url ?? '').trim();
  if (!limpa) return;
  const permitida = limpa.startsWith('/') || limpa.startsWith(`${location.origin}/`);
  if (!permitida) return;
  if (novaAba) {
    window.open(limpa, '_blank', 'noopener,noreferrer');
  } else {
    location.href = limpa;
  }
}

export function ehHostSuportado(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h.endsWith('.jus.br')) return true;
  if (h === 'cav.receita.fazenda.gov.br' || h.endsWith('.receita.fazenda.gov.br')) return true;
  if (h.endsWith('.acesso.gov.br')) return true;
  if (h === 'simba-novo.redejt' || h === 'www3.bcb.gov.br') return true;
  return false;
}

export function ehRotaAud(): boolean {
  const h = location.hostname.toLowerCase();
  const p = location.pathname.toLowerCase();
  return h.startsWith('aud.') || p === '/aud' || p.startsWith('/aud/');
}

export function ehHostSisbajud(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'sisbajud.pdpj.jus.br' || h === 'sisbajud.cnj.jus.br';
}

export function ehHostSimbaOuBcb(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'simba-novo.redejt' || h === 'www3.bcb.gov.br';
}

export function ehHostEcarta(hostname: string, pathname: string): boolean {
  return (
    hostname.toLowerCase().includes('aplicacoes1.trt') &&
    pathname.toLowerCase().includes('/ecarta-web/')
  );
}

export function ehHostSsoOtp(hostname: string, pathname: string): boolean {
  return hostname.toLowerCase() === 'sso.cloud.pje.jus.br' && pathname.toLowerCase().startsWith('/auth');
}

export function ehHostReceitaOuGov(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.endsWith('.receita.fazenda.gov.br') || h.endsWith('.acesso.gov.br');
}

export function ehHostPjePrincipal(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return /^(pje|pje1g|pje2g)[a-z0-9.-]*\.jus\.br$/.test(h);
}

/**
 * Executa o roteamento multi-host para domínios/ambientes externos ao shell PJe principal.
 * Retorna `true` se o host já foi tratado (e o entrypoint deve encerrar o boot),
 * ou `false` se deve prosseguir para o shell do PJe principal.
 */
export function rotearHostExterno(appVersion: string): boolean {
  const host = location.hostname.toLowerCase();
  const path = location.pathname.toLowerCase();
  const emAud = ehRotaAud();

  if (ehHostSsoOtp(host, path)) {
    atalhosMod.iniciarBarraOtpSso();
    return true;
  }

  if (ehHostEcarta(host, path)) {
    cartaMod.iniciarModuloEcarta();
    return true;
  }

  if (ehHostReceitaOuGov(host)) {
    if (host === 'cav.receita.fazenda.gov.br' && path.includes('/decjuiz/')) {
      void infojudMod.executarWorkerAbaEcac();
    }
    return true;
  }

  if (ehHostSisbajud(host)) {
    sisbajudMod.iniciarModoHostSisbajud();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: appVersion,
      modo: 'sisbajud',
      ui: { mostrarToast },
    };
    return true;
  }

  if (ehHostSimbaOuBcb(host)) {
    simbaMod.iniciarModoSimbaExterno();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: appVersion,
      modo: 'simba',
      ui: { mostrarToast },
    };
    return true;
  }

  // Ambiente /aud (audiência ao vivo): sobe apenas o assistente dedicado em Shadow DOM
  if (emAud) {
    const painelAud = audMod.montarPainelAudTempoReal();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: appVersion,
      modo: 'aud',
      ui: { painelAud, mostrarToast },
    };
    return true;
  }

  // Ambiente SISCONDJ (alvaraeletronico/siscondj) ou SIF (/sif): sobe o Painel 2 (dock + automação)
  if (alvaraMod.ehPaginaSiscondj() || alvaraMod.ehPaginaSif()) {
    alvaraMod.iniciarModoAlvaraExterno();
    (window as unknown as Record<string, unknown>).RoboPJE = {
      version: appVersion,
      modo: alvaraMod.ehPaginaSif() ? 'sif' : 'siscondj',
      alvara: {
        montarDock: alvaraMod.montarDockAlvara,
        desmontarDock: alvaraMod.desmontarDockAlvara,
        executarPreenchimentoSiscondj: alvaraMod.executarPreenchimentoSiscondj,
        executarPreenchimentoSif: alvaraMod.executarPreenchimentoSif,
        carregarEstado: alvaraMod.carregarEstadoAlvara,
        limparEstado: alvaraMod.limparEstadoAlvara,
      },
      ui: { mostrarToast },
    };
    return true;
  }

  // Se for subdomínio .jus.br desconhecido que não é PJe principal, não monta o shell PJe
  if (!ehHostPjePrincipal(host)) {
    return true;
  }

  return false;
}
