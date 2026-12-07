// Coleta de dados do processo via API do PJe (/processos, /partes, /peritos)
// e regras de preenchimento automático por tipo de verba do módulo Alvará.

import { PjeApiClient, extrairIdProcessoDaUrl, pjeClientPadrao } from '@/core/http/pje-client';
import { AUD_DADOS_ORIGINAIS } from '@/modules/aud/aud-dados-padrao';
import { obterDadosProcesso, obterPartes, type PartesProcesso } from '@/pje-api/processo';
import type { ItemAlvara } from './estado';

export interface RepresentanteAlvara {
  nome: string;
  oab: string;
  cpfcnpj: string;
  tipo: string;
}

export interface ParteAlvara {
  nome: string;
  cpfcnpj: string;
  tipo: 'AUTOR' | 'REU' | 'TERCEIRO';
  ordem: string;
  representantes: RepresentanteAlvara[];
}

export interface PeritoAlvara {
  nome: string;
  cpfcnpj: string;
}

export interface DadosBancariosPerito {
  banco?: string;
  agencia?: string;
  conta?: string;
  tipoConta?: string;
}

export interface DadosProcessoAlvara {
  processoId: string;
  numero: string;
  partes: {
    ativo: ParteAlvara[];
    passivo: ParteAlvara[];
    outros: ParteAlvara[];
  };
  peritos: PeritoAlvara[];
  consultadoEm: string;
}

let dadosProcessoCache: DadosProcessoAlvara | null = null;

export function obterProcessoIdAlvara(): string {
  const id = extrairIdProcessoDaUrl();
  if (id) return String(id);
  if (typeof window === 'undefined') return '';
  const m =
    window.location.pathname.match(/\/processo\/(\d+)/i) ||
    window.location.search.match(/processo=(\d+)/i);
  return m?.[1] ?? '';
}

function shapePartes(raw: PartesProcesso): DadosProcessoAlvara['partes'] {
  const flatten = (
    partes: PartesProcesso[keyof PartesProcesso],
    tipo: ParteAlvara['tipo'],
  ): ParteAlvara[] =>
    (partes ?? []).map((p, idx) => ({
      nome: String(p.nome ?? '').trim(),
      cpfcnpj: String(p.documento ?? p.cpf ?? p.cnpj ?? '').trim(),
      tipo,
      ordem: `${idx + 1}ª`,
      representantes: (p.representantes ?? []).map((r) => ({
        nome: String(r.nome ?? '').trim(),
        oab: String(r.numeroOab ?? '').trim(),
        cpfcnpj: String(r.documento ?? r.cpf ?? '').trim(),
        tipo: String((r as Record<string, unknown>).tipo ?? '').trim(),
      })),
    }));

  return {
    ativo: flatten(raw.ATIVO, 'AUTOR'),
    passivo: flatten(raw.PASSIVO, 'REU'),
    outros: flatten(raw.TERCEIROS, 'TERCEIRO'),
  };
}

function shapePeritos(
  raw: unknown,
  partes: DadosProcessoAlvara['partes'],
): PeritoAlvara[] {
  const nomes: PeritoAlvara[] = [];

  if (Array.isArray(raw)) {
    for (const p of raw) {
      if (typeof p === 'string') {
        const trimmed = p.trim();
        if (trimmed) nomes.push({ nome: trimmed, cpfcnpj: '' });
        continue;
      }
      if (!p || typeof p !== 'object') continue;
      const obj = p as Record<string, unknown>;
      const pessoa = (obj.pessoa as Record<string, unknown> | undefined) ?? undefined;
      const nome = String(obj.nome ?? pessoa?.nome ?? '').trim();
      const doc = String(obj.documento ?? obj.cpf ?? pessoa?.documento ?? '').trim();
      if (nome) {
        nomes.push({ nome, cpfcnpj: doc });
      }
    }
  }

  if (nomes.length === 0) {
    for (const p of partes.outros) {
      const tipo = p.tipo.toLowerCase();
      const nomeParte = p.nome.toLowerCase();
      if (tipo.includes('perito') || nomeParte.includes('perito')) {
        nomes.push({ nome: p.nome, cpfcnpj: p.cpfcnpj });
      }
    }
  }

  return nomes;
}

export async function buscarDadosProcessoAlvara(
  idProcesso?: number | string | null,
  client: PjeApiClient = pjeClientPadrao,
): Promise<DadosProcessoAlvara | null> {
  const idStr = idProcesso ? String(idProcesso) : obterProcessoIdAlvara();
  const idNum = Number(idStr);
  if (!Number.isFinite(idNum) || idNum <= 0) {
    return null;
  }

  let numero = '';
  let partes: DadosProcessoAlvara['partes'] = { ativo: [], passivo: [], outros: [] };

  try {
    const meta = await obterDadosProcesso(idNum, client);
    numero = String(meta.numero ?? (meta as Record<string, unknown>).numeroProcesso ?? '').trim();
  } catch (err) {
    console.warn('[RoboPJE][alvara] metadados do processo indisponíveis:', err);
  }

  try {
    const rawPartes = await obterPartes(idNum, client);
    partes = shapePartes(rawPartes);
  } catch (err) {
    console.warn('[RoboPJE][alvara] partes do processo indisponíveis:', err);
  }

  let peritos: PeritoAlvara[] = [];
  try {
    const resPeritos = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${idNum}/peritos`,
    );
    peritos = shapePeritos(resPeritos.data, partes);
  } catch {
    peritos = shapePeritos(null, partes);
  }

  if (peritos.length === 0) {
    peritos = shapePeritos(null, partes);
  }

  dadosProcessoCache = {
    processoId: String(idNum),
    numero,
    partes,
    peritos,
    consultadoEm: new Date().toISOString(),
  };

  return dadosProcessoCache;
}

export function obterDadosProcessoAlvaraCache(): DadosProcessoAlvara | null {
  return dadosProcessoCache;
}

export function definirDadosProcessoAlvaraCache(dados: DadosProcessoAlvara | null): void {
  dadosProcessoCache = dados;
}

export function primeiraParte(
  dados: DadosProcessoAlvara | null | undefined,
  polo: 'ATIVO' | 'PASSIVO',
): ParteAlvara | null {
  if (!dados) return null;
  const lista = polo === 'PASSIVO' ? dados.partes.passivo : dados.partes.ativo;
  return lista[0] ?? null;
}

export function primeiroAdvogado(
  dados: DadosProcessoAlvara | null | undefined,
  polo: 'ATIVO' | 'PASSIVO',
): (RepresentanteAlvara & { parteNome: string }) | null {
  if (!dados) return null;
  const lista = polo === 'PASSIVO' ? dados.partes.passivo : dados.partes.ativo;
  for (const parte of lista) {
    const adv = parte.representantes[0];
    if (adv && adv.nome) {
      return { ...adv, parteNome: parte.nome };
    }
  }
  return null;
}

function primeiroPerito(dados: DadosProcessoAlvara | null | undefined): PeritoAlvara | null {
  if (!dados || !Array.isArray(dados.peritos)) return null;
  return dados.peritos[0] ?? null;
}

function preencherDestinatario(
  item: ItemAlvara,
  dados: DadosProcessoAlvara,
  polo: 'ATIVO' | 'PASSIVO',
  usarAdvogado: boolean,
): ItemAlvara {
  const alvo = usarAdvogado ? primeiroAdvogado(dados, polo) : primeiraParte(dados, polo);
  if (alvo && alvo.nome) {
    item.destinatarioNome = alvo.nome;
    item.destinatarioDocumento = alvo.cpfcnpj || '';
  }
  return item;
}

/**
 * Lê cadastro dinâmico de peritos (quando carregado localmente no módulo AUD ou em window.AUD_DATA.PR).
 * Mantém-se sem dados pessoais hardcoded no repositório.
 */
export function obterListaPeritosAlvara(): Record<string, DadosBancariosPerito> {
  const out: Record<string, DadosBancariosPerito> = {};

  if (AUD_DADOS_ORIGINAIS?.PR && typeof AUD_DADOS_ORIGINAIS.PR === 'object') {
    Object.assign(out, AUD_DADOS_ORIGINAIS.PR);
  }

  if (typeof window !== 'undefined') {
    const w = window as unknown as {
      AUD_DATA?: { PR?: Record<string, DadosBancariosPerito> };
      unsafeWindow?: { AUD_DATA?: { PR?: Record<string, DadosBancariosPerito> } };
    };
    const dinamico = w.AUD_DATA?.PR ?? w.unsafeWindow?.AUD_DATA?.PR;
    if (dinamico && typeof dinamico === 'object') {
      Object.assign(out, dinamico);
    }
  }

  // Também tenta ler do cadastro AUD salvo localmente pelo usuário (se existir)
  try {
    const rawTempoReal = globalThis.localStorage?.getItem('robopje_aud_tempo_real_cfg_v1');
    if (rawTempoReal) {
      const parsedCfg = JSON.parse(rawTempoReal) as {
        peritos?: Record<string, DadosBancariosPerito>;
        PR?: Record<string, DadosBancariosPerito>;
      };
      if (parsedCfg?.peritos && typeof parsedCfg.peritos === 'object') {
        Object.assign(out, parsedCfg.peritos);
      }
      if (parsedCfg?.PR && typeof parsedCfg.PR === 'object') {
        Object.assign(out, parsedCfg.PR);
      }
    }
  } catch {
    // Silencioso
  }

  try {
    const chaves = ['robopje_aud_dados_v1', 'aud_dados_personalizados', 'pje_aud_dados'];
    for (const k of chaves) {
      const raw = globalThis.localStorage?.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        PR?: Record<string, DadosBancariosPerito>;
        peritos?: Record<string, DadosBancariosPerito>;
      };
      if (parsed?.PR && typeof parsed.PR === 'object') {
        Object.assign(out, parsed.PR);
      }
      if (parsed?.peritos && typeof parsed.peritos === 'object') {
        Object.assign(out, parsed.peritos);
      }
    }
  } catch {
    // Silencioso
  }

  return out;
}

function normalizarBusca(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function aplicarPreenchimentoAutomaticoAlvara(
  item: ItemAlvara,
  dados: DadosProcessoAlvara | null | undefined,
): ItemAlvara {
  if (!dados) return item;

  if (item.id === 'credito' || item.tipo === 'Crédito do exequente') {
    if ((item.destinoTipo || '').toLowerCase().includes('reclamante')) {
      preencherDestinatario(item, dados, 'ATIVO', false);
    } else {
      preencherDestinatario(item, dados, 'ATIVO', true);
    }
  }

  if (item.id === 'devolucao-reclamada' || item.tipo === 'Devolução à reclamada') {
    if ((item.destinoTipo || '').toLowerCase().includes('procurador')) {
      preencherDestinatario(item, dados, 'PASSIVO', true);
    } else {
      preencherDestinatario(item, dados, 'PASSIVO', false);
    }
  }

  if (
    item.id === 'honorarios-advocaticios-reclamada' ||
    item.tipo === 'Honorários advocatícios (reclamada)'
  ) {
    preencherDestinatario(item, dados, 'PASSIVO', true);
  }

  if (
    item.id === 'honorarios-advocaticios' ||
    item.id === 'honorarios-advocaticios-autor' ||
    item.tipo === 'Honorários advocatícios' ||
    item.tipo === 'Honorários advocatícios (autor)'
  ) {
    preencherDestinatario(item, dados, 'ATIVO', true);
  }

  if (item.id === 'honorarios-periciais' || item.tipo === 'Honorários periciais') {
    const peritosMap = obterListaPeritosAlvara();

    const buscarDadosPerito = (
      termo: string,
    ): { nome: string; dados: DadosBancariosPerito } | null => {
      if (!termo) return null;
      const limpo = normalizarBusca(termo);
      for (const [nome, dadosPerito] of Object.entries(peritosMap)) {
        const nomeLimpo = normalizarBusca(nome);
        if (nomeLimpo.includes(limpo) || limpo.includes(nomeLimpo)) {
          return { nome, dados: dadosPerito };
        }
        const partes = nomeLimpo.split(/\s+/).filter((p) => p.length > 4);
        if (partes.some((p) => limpo.includes(p))) {
          return { nome, dados: dadosPerito };
        }
      }
      return null;
    };

    let match: { nome: string; dados: DadosBancariosPerito } | null = null;
    if (item.perito) {
      match = buscarDadosPerito(item.perito);
    }
    if (!match && Array.isArray(dados.peritos)) {
      for (const p of dados.peritos) {
        match = buscarDadosPerito(p.nome);
        if (match) break;
      }
    }

    if (match) {
      item.perito = match.nome;
      item.dados = item.dados ?? { banco: '', agencia: '', conta: '', tipoConta: '' };
      if (match.dados.banco) item.dados.banco = match.dados.banco;
      if (match.dados.agencia) item.dados.agencia = match.dados.agencia;
      if (match.dados.conta) item.dados.conta = match.dados.conta;
      if (!item.dados.tipoConta && match.dados.conta) {
        item.dados.tipoConta = match.dados.tipoConta || 'Corrente';
      }
    } else if (item.perito) {
      const peritosLista = Array.isArray(dados.peritos) ? dados.peritos : [];
      const encontrado = peritosLista.find((p) => {
        const nomeP = p.nome.toLowerCase();
        const nomeItem = (item.perito ?? '').toLowerCase();
        return nomeP.includes(nomeItem) || nomeItem.includes(nomeP);
      });
      if (encontrado) {
        item.perito = encontrado.nome;
        if (encontrado.cpfcnpj) {
          item.destinatarioDocumento = encontrado.cpfcnpj;
        }
      }
    } else {
      const perito = primeiroPerito(dados);
      if (perito && perito.nome) {
        item.perito = perito.nome;
        if (perito.cpfcnpj) {
          item.destinatarioDocumento = perito.cpfcnpj;
        }
      }
    }
  }

  return item;
}
