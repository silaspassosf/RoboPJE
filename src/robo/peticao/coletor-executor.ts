import { pjeClientPadrao } from '@/core/http/pje-client';
import { criarCardProgresso, mostrarToast, type CardProgressoHandle } from '@/ui/toasts-e-progresso';
import {
  extrairPoloPeticao,
  normPeticao,
  type AcaoRegraPeticao,
  type ContextoPeticao,
} from './regras';
import { selecionarRegraComRoteadorDescricao } from './roteador-descricao';
import {
  _enriquecerContextoPeticao,
  combinarMetasAnalise,
  lerPeticoesPendentes,
} from './executor/coletor-contexto';
import { criarExecutorAcaoCatalogo } from './executor/despachador-acoes';
import { carregarRegrasPeticaoUsuario } from './executor/storage-migracoes';
import {
  ehAcaoSomenteApagar,
  ehRegraSomenteApagarPeticao,
  indicePrioridadeExecucaoRegra,
  type ExecutarRotinaPeticaoOptions,
  type LeituraUltimaPeticao,
  type RegraPeticaoUsuario,
  type ResultadoAcaoPeticaoExecutada,
  type ResultadoRotinaPeticaoCompleta,
} from './executor/tipos';

export * from './executor/tipos';
export * from './executor/admissibilidade-ro';
export * from './executor/coletor-contexto';
export * from './executor/storage-migracoes';
export * from './executor/despachador-acoes';

function assinaturaAcaoPeticao(
  acao: AcaoRegraPeticao,
  leitura?: LeituraUltimaPeticao,
): string {
  if (acao.origem === 'modulo' && acao.id === 'mod_finalizar_pericia') {
    const idPer =
      (leitura?.idSignatario ? String(leitura.idSignatario) : '') ||
      normPeticao(leitura?.nomeAutor || leitura?.assinante || '') ||
      String(leitura?.idDoc ?? '');
    return `mod_finalizar_pericia:${idPer}`;
  }
  if (acao.origem === 'modulo' && acao.id === 'mod_solicitar_esclarecimentos_perito') {
    return `mod_solicitar_esclarecimentos_perito:${String(leitura?.idDoc ?? '')}`;
  }
  const orig = acao.origem ?? 'actions';
  const tipo = normPeticao(acao.tipoAcao ?? '');
  const id = normPeticao(acao.id ?? '');
  const modelo = normPeticao(acao.modelo ?? '');
  const nome = normPeticao(acao.nome ?? '');
  return `${orig}|${tipo}|${id || modelo || nome}|${modelo}`;
}

function ehAcaoJudicialPeticao(acao: AcaoRegraPeticao, resultado?: unknown): boolean {
  if (acao.origem === 'modulo') return false;
  const tipo = normPeticao(acao.tipoAcao ?? '');
  if (tipo === 'despacho' || tipo === 'peticao') return true;
  if (tipo.includes('gigs') || tipo.includes('postit') || tipo.includes('chip') || tipo.includes('moviment')) {
    return false;
  }
  if (resultado && typeof resultado === 'object') {
    const obj = resultado as Record<string, unknown>;
    if (typeof obj.idDoc === 'number' && obj.idDoc > 0) return true;
  }
  return Boolean(acao.modelo);
}

/**
 * Executa a rotina completa de Petição:
 * 1) Lê todas as petições pendentes na timeline desde o último ato judicial
 * 2) Avalia cada petição na ordem exata do catálogo (sem hierarquia artificial entre perícias/recurso/diretos/análise)
 * 3) Resolve conflitos entre múltiplas petições no mesmo processo com lógica unificada (`execucao_direta` vs `apagar`):
 *    - todas as regras não-apagar executam independentemente na ordem das petições
 *    - deduplica ações idênticas (exceto finalizar perícia de peritos distintos)
 *    - ignora qualquer regra `apagar` se alguma petição já executou ação efetiva (ou regra ignorar prioritária)
 *    - anexa o 2º+ ato judicial na minuta existente sem conclusão e numerado sequencialmente
 *    - permite GIGS diferentes mesmo após ato judicial
 */
export async function executarRotinaPeticaoCompleta(
  opts: ExecutarRotinaPeticaoOptions,
): Promise<ResultadoRotinaPeticaoCompleta> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso;
  if (!Number.isFinite(idProcesso) || idProcesso <= 0) {
    return {
      ok: false,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      erro: 'Processo não detectado em /detalhe',
      resumo: '[Petição erro] Processo não detectado',
    };
  }

  const baseRegras: RegraPeticaoUsuario[] = opts.catalogo
    ? opts.catalogo.map((r) => ({
        id: r.id,
        grupo: r.grupo,
        nome: r.nome,
        ...(r.tooltip ? { tooltip: r.tooltip } : {}),
        ativa: 'ativa' in r ? r.ativa !== false : true,
        analise: r.analise,
        acoes: r.acoes.map((a) => ({ ...a })),
      }))
    : carregarRegrasPeticaoUsuario();

  const regrasAtivas = baseRegras.filter((r) => {
    if (!r || r.ativa === false) return false;
    if (!opts.grupo || opts.grupo === 'todos') return true;
    return r.grupo === opts.grupo;
  });

  if (!regrasAtivas.length) {
    if (opts.manual) {
      mostrarToast('📄 Rotina Petição sem regras ativas.', { tipo: 'aviso', duracaoMs: 3200 });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      motivo: 'sem_regras_ativas',
      resumo: '[Petição] Nenhuma regra ativa configurada',
    };
  }

  const tInicio = Date.now();
  const durStr = () => `${((Date.now() - tInicio) / 1000).toFixed(1)}s`;
  let card: CardProgressoHandle | null = null;
  if (opts.manual && typeof document !== 'undefined') {
    card = criarCardProgresso('📑 Analisar Petições', [
      { id: 'leitura', rotulo: 'Lendo petições pendentes', status: 'executando' },
      { id: 'contexto', rotulo: 'Coletando dados do processo', status: 'pendente' },
      { id: 'regras', rotulo: 'Identificando regra aplicável', status: 'pendente' },
      { id: 'execucao', rotulo: 'Executando ação', status: 'pendente' },
    ]);
    card.setSubtitulo(`Processo #${idProcesso}`);
  }
  const encerrarCard = (okCard: boolean, msgCard: string) => {
    if (!card) return;
    card.finalizar(okCard, `${msgCard} (${durStr()})`);
    if (okCard) {
      const refCard = card;
      setTimeout(() => refCard.fechar(), 7000);
    }
  };

  const leituras = await lerPeticoesPendentes(idProcesso, client);
  if (!leituras.length) {
    const leituraVazia: LeituraUltimaPeticao = {
      encontrada: false,
      texto: '',
      textoConteudo: '',
      tipo: '',
      titulo: '',
      descricao: '',
      ehPerito: false,
      timelineDocs: [],
      resumo: 'Nenhuma petição encontrada na timeline',
    };
    card?.setEtapa('leitura', 'erro', 'Nenhuma petição encontrada na timeline');
    card?.setEtapa('contexto', 'ignorado');
    card?.setEtapa('regras', 'ignorado');
    card?.setEtapa('execucao', 'ignorado');
    encerrarCard(true, 'Nenhuma petição pendente encontrada.');
    if (opts.manual && !card) {
      mostrarToast('📄 [Rotina Petição] Nenhuma petição encontrada na timeline.', {
        tipo: 'aviso',
        duracaoMs: 3600,
      });
    }
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura: leituraVazia,
      motivo: 'sem_peticao',
      resumo: '[Petição] Nenhuma petição encontrada na timeline',
    };
  }

  card?.setEtapa('leitura', 'concluido', `${leituras.length} petição(ões) lida(s) em ${durStr()}`);
  card?.setEtapa('contexto', 'executando', 'Fase, partes e atos anteriores...');

  const meta = combinarMetasAnalise(regrasAtivas);
  // Enriquece metadados do processo UMA ÚNICA VEZ e reutiliza em todas as petições pendentes
  const ctxBaseProcesso = await _enriquecerContextoPeticao(idProcesso, leituras[0]!, client, meta);
  card?.setEtapa(
    'contexto',
    'concluido',
    `${ctxBaseProcesso.fase || 'Fase n/d'} • concluído em ${durStr()}`,
  );
  card?.setEtapa('regras', 'executando', `Avaliando ${regrasAtivas.length} regra(s)...`);

  const matches: Array<{ leitura: LeituraUltimaPeticao; regra: RegraPeticaoUsuario; ordem: number }> = [];

  for (let i = 0; i < leituras.length; i++) {
    const leituraItem = leituras[i]!;
    const ctxPet: ContextoPeticao =
      i === 0
        ? ctxBaseProcesso
        : {
            ...ctxBaseProcesso,
            ...leituraItem,
            polo: extrairPoloPeticao(leituraItem) || leituraItem.polo,
          };
    const { regra: regCasada } = selecionarRegraComRoteadorDescricao(ctxPet, regrasAtivas);
    if (regCasada) {
      matches.push({ leitura: leituraItem, regra: regCasada, ordem: i });
    }
  }

  if (!matches.length) {
    const leituraPrincipal = leituras[0]!;
    const msg = `📄 [Rotina Petição] Nenhuma regra casou (${leituraPrincipal.resumo})`;
    card?.setEtapa('regras', 'ignorado', 'Nenhuma regra casou');
    card?.setEtapa('execucao', 'ignorado');
    encerrarCard(true, `Nenhuma regra casou (${leituraPrincipal.resumo})`);
    if (opts.manual && !card) mostrarToast(msg, { tipo: 'aviso', duracaoMs: 4200 });
    return {
      ok: true,
      executada: false,
      casou: false,
      regra: null,
      acoes: [],
      resultadosAcoes: [],
      leitura: leituraPrincipal,
      motivo: 'nenhuma_regra_casou',
      resumo: msg,
    };
  }

  const nomesRegrasPre = Array.from(new Set(matches.map((m) => m.regra.nome))).join(' + ');
  card?.setEtapa('regras', 'concluido', nomesRegrasPre);
  card?.setEtapa('execucao', 'executando', 'Aplicando ações da regra...');

  matches.sort((a, b) => {
    const diff = indicePrioridadeExecucaoRegra(a.regra) - indicePrioridadeExecucaoRegra(b.regra);
    return diff !== 0 ? diff : a.ordem - b.ordem;
  });

  // Se outra petição do mesmo processo já ratifica/homologa o acordo (ex.: 1002146-69.2025.5.02.0703),
  // suprime `pet_dir_acordo_ratificar` para executar apenas a Sentença de homologação de acordo.
  const REGRAS_HOMOLOGACAO_ACORDO_IDS = new Set([
    'pet_dir_ratificacao_acordo_hte',
    'pet_dir_ratificacao_acordo',
    'pet_analise_acordo_padrao_hte',
    'pet_analise_acordo_padrao',
    'pet_dir_transacao_extrajud',
    'pet_analise_transacao_extrajud',
    'pet_dir_acordo_parcial',
    'pet_analise_acordo_parcial',
  ]);
  const temHomologacaoAcordo = matches.some((m) => REGRAS_HOMOLOGACAO_ACORDO_IDS.has(m.regra.id));
  const matchesEfetivos = temHomologacaoAcordo
    ? matches.filter((m) => m.regra.id !== 'pet_dir_acordo_ratificar')
    : matches;

  const executarAcao = opts.executarAcaoNome ?? criarExecutorAcaoCatalogo(client);
  const acoesExecutadasLista: AcaoRegraPeticao[] = [];
  const resultadosAcoes: ResultadoAcaoPeticaoExecutada[] = [];
  const assinaturasExecutadas = new Set<string>();
  let teveAtoJudicial = false;

  for (const m of matchesEfetivos) {
    const somenteApagar = ehRegraSomenteApagarPeticao(m.regra);
    if (somenteApagar) {
      // Separação mantida no grupo/regra Apagar, mas sem criar GIGS "Apagar" por enquanto
      // (inclusive se houver regra legada em storage ainda apontando para btnGigs('Apagar')).
      continue;
    }
    const acoesRegra = m.regra.acoes.filter((a) => !ehAcaoSomenteApagar(a)).map((a) => ({ ...a }));
    if (acoesRegra.length === 0) {
      // Regra ignorar/manual (ex.: Embargos de Declaração, Contraminuta de AI)
      continue;
    }
    for (const acao of acoesRegra) {
      const sig = assinaturaAcaoPeticao(acao, m.leitura);
      if (assinaturasExecutadas.has(sig)) {
        continue;
      }
      acoesExecutadasLista.push(acao);
      card?.setEtapa('execucao', 'executando', `Executando: ${acao.nome}`);
      try {
        const r = await executarAcao(acao, {
          idProcesso,
          leitura: m.leitura,
          anexarNaMinuta: teveAtoJudicial,
        });
        resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: true, resultado: r });
        assinaturasExecutadas.add(sig);
        if (ehAcaoJudicialPeticao(acao, r)) {
          teveAtoJudicial = true;
        }
      } catch (err) {
        const msgErr = err instanceof Error ? err.message : String(err);
        resultadosAcoes.push({ acao: acao.nome, id: acao.id, ok: false, erro: msgErr });
      }
    }
  }

  const principal = matches[0]!;
  const qtdOk = resultadosAcoes.filter((r) => r.ok).length;
  const todasOk = resultadosAcoes.every((r) => r.ok);
  const nomesRegras = Array.from(new Set(matches.map((m) => m.regra.nome))).join(' + ');
  const resumoFinal =
    `📄 [Petição → ${nomesRegras}] ${principal.leitura.resumo}` +
    (acoesExecutadasLista.length
      ? ` | Ações (${qtdOk}/${acoesExecutadasLista.length}): ${acoesExecutadasLista.map((a) => a.nome).join(' → ')}`
      : '');

  if (card) {
    if (acoesExecutadasLista.length === 0) {
      card.setEtapa('execucao', 'ignorado', 'Regra sem ação automática (apagar/skip)');
    } else if (todasOk) {
      card.setEtapa('execucao', 'concluido', `${qtdOk}/${acoesExecutadasLista.length} ação(ões) concluída(s)`);
    } else {
      card.setEtapa(
        'execucao',
        'erro',
        resultadosAcoes.find((r) => !r.ok)?.erro ?? 'Falha ao executar ação',
      );
    }
    encerrarCard(todasOk, todasOk ? `Concluído: ${nomesRegras}` : `Falha: ${resultadosAcoes.find((r) => !r.ok)?.erro ?? nomesRegras}`);
  } else if (typeof document !== 'undefined') {
    mostrarToast(resumoFinal, { tipo: todasOk ? 'sucesso' : 'aviso', duracaoMs: 5200 });
  }

  return {
    ok: todasOk,
    executada: resultadosAcoes.some((r) => r.ok) || acoesExecutadasLista.length === 0,
    casou: true,
    regra: principal.regra,
    acoes: acoesExecutadasLista,
    resultadosAcoes,
    leitura: principal.leitura,
    erro: todasOk ? undefined : resultadosAcoes.find((r) => !r.ok)?.erro,
    resumo: resumoFinal,
  };
}

/**
 * Verifica quais ações de uma regra de Petição não têm botão correspondente no catálogo atual do usuário.
 */
