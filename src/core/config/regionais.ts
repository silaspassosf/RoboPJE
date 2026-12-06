export interface RegionalConfig {
  id: string;
  nome: string;
  grauInstancia: 1 | 2;
  hostPje: string;
  hostAlvara: string;
  hostSiscon: string;
  /** Nome/filtro pessoal usado em ações como "Limpar GIGS do usuário" (substitui hardcodes). */
  usuarioPadrao: string;
}

export const REGIONAIS_PADRAO: Record<string, RegionalConfig> = {
  trt2: {
    id: 'trt2',
    nome: 'TRT-2 (São Paulo)',
    grauInstancia: 1,
    hostPje: 'pje.trt2.jus.br',
    hostAlvara: 'alvaraeletronico.trt2.jus.br',
    hostSiscon: 'aplicacoes1.trt2.jus.br',
    usuarioPadrao: '',
  },
};

export function detectarRegionalAtual(hostname = globalThis.location?.hostname ?? ''): RegionalConfig {
  const host = hostname.toLowerCase();
  const ehHostOuSub = (alvo: string) => Boolean(alvo) && (host === alvo || host.endsWith(`.${alvo}`));
  for (const reg of Object.values(REGIONAIS_PADRAO)) {
    if (host && (ehHostOuSub(reg.hostPje) || ehHostOuSub(reg.hostAlvara))) {
      return reg;
    }
  }
  const matchTrt = host.match(/(?:^|\.)trt(\d+)\.jus\.br$/i);
  if (matchTrt) {
    const num = matchTrt[1];
    return {
      id: `trt${num}`,
      nome: `TRT-${num}`,
      grauInstancia: host.includes('pje2g') ? 2 : 1,
      hostPje: host,
      hostAlvara: `siscondj.trt${num}.jus.br`,
      hostSiscon: '',
      usuarioPadrao: '',
    };
  }
  return REGIONAIS_PADRAO.trt2!;
}
