import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { carregarEstadoRotinasRobo } from '@/core/config/robo-estado';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  ExecutorPecDom,
  criarExecutorPecDomPadrao,
  executarDomicilio,
} from '../domicilio/rotina';
import {
  ExecutorAcaoNome,
  LeituraUltimaPeticao,
  _enriquecerContextoPeticao,
  combinarMetasAnalise,
  criarExecutorAcaoCatalogo,
  executarRotinaPeticaoCompleta,
  lerUltimaPeticao,
} from '../peticao/coletor-executor';
import {
  AcaoRegraPeticao,
  BlocoAnalise,
  GrupoPeticaoId,
  REGRAS_PRONTAS_PETICAO,
  analisePrecisaMeta,
  avaliarAnalise,
  avaliarGrupoPeticao,
  descreverAnalise,
  oTextoContemQualquer,
  obterRegrasDoGrupo,
} from '../peticao/regras';
import {
  ExecutorMarcarAudiencia,
  executarFluxoPosTriagem,
} from '../triagem/coletor-executor';
import {
  executarReconhecerRascunhoTimeline,
  executarResumoProcesso,
  lerGigsAtivos,
  lerTarefaProcesso,
} from './rascunhos';

export const CHAVE_REGRAS_EXTRAS = 'robopje_robo_regras_extras_v1';
export const CHAVE_REGRAS_EXTRAS_LEGADA = 'pjeactions_robo_regras_v1';

export type TipoEtapa2RegraExtra =
  | 'ler_gigs'
  | 'ler_tarefa'
  | 'ler_ultima_peticao'
  | 'ler_rascunho_timeline'
  | 'executar_rotina';

export interface Etapa2RegraExtra {
  tipo: TipoEtapa2RegraExtra;
  filtro?: string;
  rotinaId?: 'resumo_processo' | 'reconhecer_rascunho_timeline' | string;
  modoPeticao?: 'simples' | 'analise' | 'grupo';
  grupoPeticao?: GrupoPeticaoId | 'todos';
  analise?: BlocoAnalise;
}

export interface RegraExtraRobo {
  id: string;
  nome: string;
  ativa: boolean;
  gatilho: 'ao_abrir_processo';
  etapa2: Etapa2RegraExtra;
  acoes: AcaoRegraPeticao[];
}

export interface ResultadoExecucaoRegraExtra {
  id: string;
  nome: string;
  ok: boolean;
  executada: boolean;
  motivo?: string;
  erro?: string;
  resumo: string;
  acoes: Array<{ acao: string; ok: boolean; resultado?: unknown; erro?: string }>;
}

export interface AvaliarRegrasExtrasOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  manual?: boolean;
}

export interface ExecutarRegrasAoAbrirOptions {
  idProcesso: number;
  client?: PjeApiClient;
  executarAcaoNome?: ExecutorAcaoNome;
  executarPecDom?: ExecutorPecDom;
  marcarAudiencia?: ExecutorMarcarAudiencia;
  onStatus?: (rotinaId: string, mensagem: string) => void;
  pathname?: string;
}

export interface ResultadoItemAoAbrir {
  id: string;
  nome: string;
  ok: boolean;
  executada?: boolean;
  resumo?: string;
  erro?: string;
}

export const OPCOES_ETAPA2_REGRAS_EXTRAS: ReadonlyArray<{
  value: TipoEtapa2RegraExtra;
  label: string;
  placeholder: string;
}> = [
  {
    value: 'ler_gigs',
    label: '📋 Ler os GIGS ativos',
    placeholder: 'Filtro opcional (ex.: xs; prazo; homolog) — vazio sempre passa',
  },
  {
    value: 'ler_tarefa',
    label: '📌 Ler tarefa do Processo',
    placeholder: 'Filtro opcional (ex.: Análise; Sobrestamento) — vazio sempre passa',
  },
  {
    value: 'ler_ultima_peticao',
    label: '📄 Ler última petição',
    placeholder: 'Filtro simples opcional (termos separados por ;)',
  },
  {
    value: 'ler_rascunho_timeline',
    label: '📝 Reconhecer rascunho na timeline',
    placeholder: 'Filtro opcional (ex.: comunicacao; intimacao; despacho) — vazio detecta qualquer rascunho',
  },
  {
    value: 'executar_rotina',
    label: '⚙️ Executar Rotina embutida',
    placeholder: 'Parâmetro opcional para a rotina',
  },
];

function casarFiltroTextoMotor(textoAlvo: string, filtro?: string): boolean {
  const f = String(filtro ?? '').trim();
  if (!f) return true;
  return oTextoContemQualquer(textoAlvo, f);
}

// ── Persistência (`robopje_robo_regras_extras_v1`, isolada do legado) ────────

export function carregarRegrasExtras(): RegraExtraRobo[] {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return [];
    const rawNovo = ls.getItem(CHAVE_REGRAS_EXTRAS);
    if (rawNovo !== null) {
      const arr = JSON.parse(rawNovo) as unknown;
      if (!Array.isArray(arr)) return [];
      return (arr as RegraExtraRobo[]).filter((r) => r && !ehRegraTriagemLegada(r));
    }

    // Migração única da chave antiga `pjeactions_robo_regras_v1`, expurgando todos os presets órfãos de Triagem
    const rawLegado = ls.getItem(CHAVE_REGRAS_EXTRAS_LEGADA);
    if (!rawLegado) return [];
    const arrLegado = JSON.parse(rawLegado) as unknown;
    const migradas = Array.isArray(arrLegado)
      ? (arrLegado as RegraExtraRobo[]).filter((r) => r && !ehRegraTriagemLegada(r))
      : [];
    ls.setItem(CHAVE_REGRAS_EXTRAS, JSON.stringify(migradas));
    return migradas;
  } catch {
    return [];
  }
}

export function salvarRegrasExtras(lista: readonly RegraExtraRobo[]): void {
  try {
    globalThis.localStorage?.setItem(
      CHAVE_REGRAS_EXTRAS,
      JSON.stringify(Array.isArray(lista) ? lista : []),
    );
  } catch {
    // silencioso
  }
}

// ── Avaliação e execução de Regras Extras ────────────────────────────────────

export function descreverRegraExtra(reg: RegraExtraRobo): string {
  const et2 = reg.etapa2;
  const op = OPCOES_ETAPA2_REGRAS_EXTRAS.find((o) => o.value === et2.tipo);
  const base = op ? op.label : 'Leitura';
  let detalhe = '';
  if (et2.tipo === 'ler_ultima_peticao') {
    if (et2.modoPeticao === 'grupo') {
      detalhe = ` [Grupo ${et2.grupoPeticao || 'todos'}]`;
    } else if (et2.modoPeticao === 'analise' && et2.analise) {
      detalhe = ` [${descreverAnalise(et2.analise)}]`;
    }
  } else if (et2.filtro) {
    detalhe = ` ["${et2.filtro}"]`;
  }
  const acs = reg.acoes.length ? ` → ${reg.acoes.map((a) => a.nome).join(' + ')}` : '';
  return `Ao abrir → ${base}${detalhe}${acs}`;
}

export async function executarRegraExtra(
  regra: RegraExtraRobo,
  opts: AvaliarRegrasExtrasOptions,
): Promise<ResultadoExecucaoRegraExtra> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  const etapa2 = regra.etapa2 ?? { tipo: 'ler_tarefa', filtro: '' };

  let casou = false;
  let resumoLeitura = '';
  let leituraPet: LeituraUltimaPeticao | undefined;
  let acoesDinamicas: AcaoRegraPeticao[] = [];

  if (etapa2.tipo === 'ler_gigs') {
    const gigs = await lerGigsAtivos(idProcesso, client);
    resumoLeitura = gigs.resumo;
    casou = etapa2.filtro ? casarFiltroTextoMotor(gigs.texto, etapa2.filtro) : gigs.total > 0 || !etapa2.filtro;
  } else if (etapa2.tipo === 'ler_tarefa') {
    const tarefa = await lerTarefaProcesso(idProcesso, client);
    resumoLeitura = tarefa.resumo;
    casou = casarFiltroTextoMotor(tarefa.texto, etapa2.filtro);
  } else if (etapa2.tipo === 'ler_ultima_peticao') {
    const pet = await lerUltimaPeticao(idProcesso, client);
    leituraPet = pet;
    resumoLeitura = pet.resumo;
    if (!pet.encontrada) {
      casou = false;
    } else if (etapa2.modoPeticao === 'grupo') {
      const grp = etapa2.grupoPeticao ?? 'todos';
      const meta = combinarMetasAnalise(obterRegrasDoGrupo(grp, REGRAS_PRONTAS_PETICAO));
      const ctxPet = await _enriquecerContextoPeticao(idProcesso, pet, client, meta);
      const rGrp = avaliarGrupoPeticao(grp, ctxPet);
      casou = rGrp.casou;
      if (rGrp.casou && rGrp.regra) {
        resumoLeitura = `${pet.resumo} → casou [${rGrp.regra.grupo.toUpperCase()}] ${rGrp.regra.nome}`;
        acoesDinamicas = rGrp.acoes;
      }
    } else if (etapa2.modoPeticao === 'analise' && etapa2.analise) {
      const meta = analisePrecisaMeta(etapa2.analise);
      const ctxPet = await _enriquecerContextoPeticao(idProcesso, pet, client, meta);
      casou = avaliarAnalise(ctxPet, etapa2.analise);
      if (casou && etapa2.filtro) {
        casou = casarFiltroTextoMotor(pet.texto ?? '', etapa2.filtro);
      }
    } else {
      casou = casarFiltroTextoMotor(pet.texto ?? '', etapa2.filtro);
    }
  } else if (etapa2.tipo === 'ler_rascunho_timeline') {
    const rRasc = await executarReconhecerRascunhoTimeline(idProcesso, client, {
      filtro: etapa2.filtro,
      abrirAba: regra.acoes.length === 0,
    });
    resumoLeitura = rRasc.resumo;
    casou = rRasc.encontrado;
  } else if (etapa2.tipo === 'executar_rotina') {
    if (etapa2.rotinaId === 'reconhecer_rascunho_timeline') {
      const rRasc = await executarReconhecerRascunhoTimeline(idProcesso, client, {
        filtro: etapa2.filtro,
        abrirAba: true,
      });
      resumoLeitura = rRasc.resumo;
      casou = rRasc.casou;
    } else if (!etapa2.rotinaId || etapa2.rotinaId === 'resumo_processo') {
      const rRes = await executarResumoProcesso(idProcesso, client);
      resumoLeitura = rRes.resumo;
      casou = rRes.casou;
    } else {
      resumoLeitura = `Rotina "${etapa2.rotinaId}" não aplicável em Regras Extras`;
      casou = false;
    }
  }

  if (!casou) {
    const msg = `🤖 [${regra.nome}] Condição não satisfeita (${resumoLeitura || '-'})`;
    if (opts.manual && typeof document !== 'undefined') {
      mostrarToast(msg, { tipo: 'aviso', duracaoMs: 4200 });
    }
    return {
      id: regra.id,
      nome: regra.nome,
      ok: true,
      executada: false,
      motivo: 'condicao_nao_satisfeita',
      resumo: msg,
      acoes: [],
    };
  }

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const todasAcoes = [...acoesDinamicas, ...(regra.acoes ?? [])];
  const resultadosAcoes: ResultadoExecucaoRegraExtra['acoes'] = [];

  for (const acao of todasAcoes) {
    try {
      const r = await executarAcao(acao, { idProcesso, leitura: leituraPet });
      resultadosAcoes.push({ acao: acao.nome, ok: true, resultado: r });
    } catch (err) {
      resultadosAcoes.push({
        acao: acao.nome,
        ok: false,
        erro: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const okGeral = resultadosAcoes.every((r) => r.ok);
  const resumoFinal =
    `🤖 [${regra.nome}] ${resumoLeitura}` +
    (todasAcoes.length
      ? ` | Ações (${resultadosAcoes.filter((r) => r.ok).length}/${todasAcoes.length}): ${todasAcoes.map((a) => a.nome).join(' → ')}`
      : '');

  const deveExibirToast =
    Boolean(opts.manual) ||
    todasAcoes.length > 0 ||
    etapa2.tipo === 'ler_rascunho_timeline' ||
    etapa2.rotinaId === 'reconhecer_rascunho_timeline';
  if (deveExibirToast && typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: okGeral ? 'sucesso' : 'aviso', duracaoMs: 5000 });
  }

  return {
    id: regra.id,
    nome: regra.nome,
    ok: okGeral,
    executada: true,
    erro: okGeral ? undefined : resultadosAcoes.find((r) => !r.ok)?.erro,
    resumo: resumoFinal,
    acoes: resultadosAcoes,
  };
}

/**
 * Identifica regras preset legadas de Triagem salvas em `pjeactions_robo_regras_v1`,
 * que pertenciam ao antigo `triagem_rotina.js` e nunca devem rodar em Regras Extras.
 */
export function ehRegraTriagemLegada(
  reg: Partial<RegraExtraRobo> | null | undefined,
): boolean {
  if (!reg) return false;
  if (typeof reg.nome === 'string' && /^triagem\b/i.test(reg.nome.trim())) return true;
  if (typeof reg.id === 'string' && /triagem/i.test(reg.id)) return true;
  if (typeof reg.etapa2?.rotinaId === 'string' && /triagem/i.test(reg.etapa2.rotinaId)) {
    return true;
  }
  if (
    Array.isArray(reg.acoes) &&
    reg.acoes.some((a) => {
      const raw = a as unknown as Record<string, unknown> | null;
      const id = String(raw?.id ?? '');
      const nome = String(raw?.nome ?? '');
      return /^mod_triagem_/i.test(id) || /^triagem\s*:/i.test(nome.trim());
    })
  ) {
    return true;
  }
  return false;
}

export async function avaliarEExecutarRegrasExtras(
  opts: AvaliarRegrasExtrasOptions,
): Promise<ResultadoExecucaoRegraExtra[]> {
  const ativas = carregarRegrasExtras().filter(
    (r) => r && r.ativa !== false && (opts.manual || !ehRegraTriagemLegada(r)),
  );
  const saida: ResultadoExecucaoRegraExtra[] = [];
  for (const reg of ativas) {
    try {
      saida.push(await executarRegraExtra(reg, opts));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      saida.push({
        id: reg.id,
        nome: reg.nome,
        ok: false,
        executada: false,
        erro: msg,
        resumo: `[${reg.nome}] Erro: ${msg}`,
        acoes: [],
      });
    }
  }
  return saida;
}

// ── Disparo automático SPA ao abrir processo (`executarRegrasAoAbrir`) ───────

let _executandoAuto = false;
let _ultimoProcAuto = '';

export function resetarExecucaoAuto(): void {
  _ultimoProcAuto = '';
}

/**
 * Dispara automaticamente as rotinas ligadas em `robopje_robo_estado_v1` (Petição, Triagem, DOM)
 * e as Regras Extras ativas quando um processo é aberto na SPA, com lock por processo.
 */
export async function executarRegrasAoAbrir(
  opts: ExecutarRegrasAoAbrirOptions,
): Promise<ResultadoItemAoAbrir[]> {
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0 || _executandoAuto) return [];

  const path =
    opts.pathname ??
    (typeof globalThis.location !== 'undefined' ? globalThis.location.pathname : '');
  const chave = `${idProcesso}:${path}`;
  if (_ultimoProcAuto === chave) return [];

  const estadoMapa = carregarEstadoRotinasRobo();
  const rotPetOn = Boolean(estadoMapa.robo_peticao?.ativo || estadoMapa.peticao?.ativo);
  const rotTriOn = Boolean(estadoMapa.robo_triagem?.ativo || estadoMapa.triagem?.ativo);
  const rotDomOn = Boolean(
    estadoMapa.robo_domicilio?.ativo || estadoMapa.robo_dom?.ativo || estadoMapa.dom?.ativo,
  );
  const ativasExtras = carregarRegrasExtras().filter(
    (r) => r && r.ativa && !ehRegraTriagemLegada(r),
  );

  if (!rotPetOn && !rotTriOn && !rotDomOn && !ativasExtras.length) return [];

  const client = opts.client ?? pjeClientPadrao;
  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const executarPecDom = opts.executarPecDom ?? criarExecutorPecDomPadrao();

  _ultimoProcAuto = chave;
  _executandoAuto = true;
  const saida: ResultadoItemAoAbrir[] = [];

  try {
    if (rotPetOn) {
      try {
        const rPet = await executarRotinaPeticaoCompleta({
          idProcesso,
          client,
          executarAcaoNome: executarAcao,
          manual: false,
        });
        opts.onStatus?.('robo_peticao', rPet.resumo);
        saida.push({
          id: 'robo_peticao',
          nome: 'Rotina Petição',
          ok: rPet.ok,
          executada: rPet.executada,
          resumo: rPet.resumo,
          erro: rPet.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_peticao', `Erro: ${msg}`);
        saida.push({ id: 'robo_peticao', nome: 'Rotina Petição', ok: false, erro: msg });
      }
    }

    if (rotTriOn) {
      try {
        const rTri = await executarFluxoPosTriagem({
          idProcesso,
          client,
          executarAcaoNome: executarAcao,
          marcarAudiencia: opts.marcarAudiencia,
          exigirTarefaTriagem: true,
        });
        opts.onStatus?.('robo_triagem', rTri.resumo);
        saida.push({
          id: 'robo_triagem',
          nome: 'Rotina Triagem',
          ok: rTri.ok,
          executada: rTri.executada,
          resumo: rTri.resumo,
          erro: rTri.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_triagem', `Erro: ${msg}`);
        saida.push({ id: 'robo_triagem', nome: 'Rotina Triagem', ok: false, erro: msg });
      }
    }

    if (rotDomOn) {
      try {
        const rDom = await executarDomicilio(
          idProcesso,
          { exigirChip: true, executarPec: executarPecDom },
          client,
        );
        opts.onStatus?.('robo_domicilio', rDom.resumo);
        saida.push({
          id: 'robo_domicilio',
          nome: 'Rotina Domicílio Eletrônico',
          ok: rDom.ok,
          executada: rDom.executada,
          resumo: rDom.resumo,
          erro: rDom.erro,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        opts.onStatus?.('robo_domicilio', `Erro: ${msg}`);
        saida.push({ id: 'robo_domicilio', nome: 'Rotina Domicílio Eletrônico', ok: false, erro: msg });
      }
    }

    if (ativasExtras.length) {
      const resExtras = await avaliarEExecutarRegrasExtras({
        idProcesso,
        client,
        executarAcaoNome: executarAcao,
        manual: false,
      });
      for (const re of resExtras) {
        saida.push({
          id: re.id,
          nome: re.nome,
          ok: re.ok,
          executada: re.executada,
          resumo: re.resumo,
          erro: re.erro,
        });
      }
    }
  } finally {
    _executandoAuto = false;
  }

  return saida;
}
