import { GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
} from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import { criarAtividadeGigs, criarComentarioGigs } from '@/pje-api/gigs';
import { obterTarefaMaisRecente } from '@/pje-api/movimentos';
import { limparRascunhosLocaisAtoAgrupado } from '@/pje-api/pec';
import { executarPipelineOndas, montarCatalogoPipeline } from '@/pje-api/pipeline';
import {
  ehAtoJudicialRascunho,
  listarRascunhosTimeline,
  limparRascunhosTimeline,
  obterTimeline,
} from '@/pje-api/processo';
import { cancelarConclusao } from '@/pje-api/variados';
import {
  TimelineApiDocPesquisa,
  auditarPesquisasTimeline,
  carregarConfigPesquisas,
  decidirPesquisasPatrimoniais,
  extrairPesquisasPedidas,
  lerTextoDocumentoSimples,
  verificarIdpjSuspendeExecucao,
  type DecisaoPesquisasPatrimoniais,
  type PlanoAcaoPesquisa,
} from '@/robo/peticao/auditoria-pesquisas';
import { abrirSubModalConfigPesquisas } from '@/robo/peticao/modal-config-pesquisas';
import { normPeticao } from '@/robo/peticao/regras';
import { mostrarToast } from '@/ui/toasts-e-progresso';

export interface ExecutarAuditoriaExecucaoOpts {
  idProcesso: number;
  client: PjeApiClient;
  textoPeticao?: string;
  polo?: string;
  timelineDocs?: TimelineApiDocPesquisa[];
  anexarNaMinuta?: boolean;
  substituirRascunhoExistente?: boolean;
  /** Quando true (pós-despacho de indicação de meios), amplia a varredura de pedidos para o texto inteiro. */
  modoContextual?: boolean;
  gruposFornecidos?: readonly GrupoAcoes[];
  onLog?: (msg: string) => void;
}

export interface ResultadoPrepararSubstituicaoRascunho {
  cancelouConclusao: boolean;
  rascunhosRemovidos: number;
}

export interface ResultadoAuditoriaExecucaoNativa {
  ok: boolean;
  modulo?: 'auditoria_execucao';
  pulado?: boolean;
  motivo?: string;
  idpjSuspende?: boolean;
  planoAcao?: Exclude<PlanoAcaoPesquisa, 'nenhum'>;
  decisao?: DecisaoPesquisasPatrimoniais;
  [chave: string]: unknown;
}

function tarefaEhDecisaoSentencaOuAssinar(tarefa: {
  idTarefa?: number;
  nomeTarefa?: string;
} | null): boolean {
  if (!tarefa) return false;
  const id = Number(tarefa.idTarefa ?? 0);
  if (id === 504 || id === 505) return true;
  const nome = normalizarTexto(tarefa.nomeTarefa ?? '');
  return nome.includes('decisao') || nome.includes('sentenca') || nome.includes('assinar');
}

export async function prepararSubstituicaoRascunhoParaDespacho(
  idProcesso: number,
  client: PjeApiClient,
): Promise<ResultadoPrepararSubstituicaoRascunho> {
  let rascunhosAtoJudicial: Awaited<ReturnType<typeof listarRascunhosTimeline>> = [];
  try {
    const rascunhos = await listarRascunhosTimeline(idProcesso, client);
    rascunhosAtoJudicial = rascunhos.filter((r) => ehAtoJudicialRascunho(r));
  } catch {
    rascunhosAtoJudicial = [];
  }

  let tarefaAtual: Awaited<ReturnType<typeof obterTarefaMaisRecente>> = null;
  try {
    tarefaAtual = await obterTarefaMaisRecente(idProcesso, client);
  } catch {
    tarefaAtual = null;
  }

  const precisaSubstituir =
    rascunhosAtoJudicial.length > 0 || tarefaEhDecisaoSentencaOuAssinar(tarefaAtual);
  if (!precisaSubstituir) {
    return { cancelouConclusao: false, rascunhosRemovidos: 0 };
  }

  let cancelouConclusao = false;
  try {
    await cancelarConclusao(idProcesso, client);
    cancelouConclusao = true;
  } catch {
    cancelouConclusao = false;
  }

  let rascunhosRemovidos = 0;
  try {
    const limp = await limparRascunhosTimeline(idProcesso, client);
    rascunhosRemovidos = Number(limp?.removidos ?? 0) || 0;
  } catch {
    rascunhosRemovidos = 0;
  }

  try {
    limparRascunhosLocaisAtoAgrupado(idProcesso);
  } catch {
    // limpeza local é best-effort
  }

  return { cancelouConclusao, rascunhosRemovidos };
}

const RE_ATO_JUDICIAL_TIMELINE =
  /\b(?:despacho|decisao|sentenca|certidao|intimacao|alvara|mandado|oficio|ato ordinatorio)\b/;

function dataDocParaOrdenacao(doc: Record<string, unknown>): number {
  const raw = String(
    doc.data ?? doc.dataInclusao ?? doc.dataHora ?? doc.atualizadoEm ?? '',
  ).trim();
  if (!raw) return 0;
  const m = /(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw);
  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4] ?? 0),
      Number(m[5] ?? 0),
      Number(m[6] ?? 0),
    );
  }
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function obterTextoPeticaoMaisRecente(
  idProcesso: number,
  client: PjeApiClient,
  onLog?: (msg: string) => void,
): Promise<string> {
  let timeline: TimelineApiDocPesquisa[] = [];
  try {
    const itens = await obterTimeline(
      idProcesso,
      {
        somenteDocumentosAssinados: true,
        buscarMovimentos: false,
        buscarDocumentos: true,
      },
      client,
    );
    timeline = itens as unknown as TimelineApiDocPesquisa[];
  } catch {
    timeline = [];
  }

  const candidatos = timeline
    .filter((doc) => {
      if (!doc || typeof doc !== 'object') return false;
      if (doc.id === undefined || doc.id === null || String(doc.id).trim() === '') return false;
      const tipoTit = normalizarTexto(`${doc.tipo ?? doc.tipoDocumento ?? ''} ${doc.titulo ?? ''}`);
      if (RE_ATO_JUDICIAL_TIMELINE.test(tipoTit)) return false;
      return true;
    })
    .sort((a, b) => {
      const da = dataDocParaOrdenacao(a as Record<string, unknown>);
      const db = dataDocParaOrdenacao(b as Record<string, unknown>);
      if (da !== db) return db - da;
      return Number(b.id ?? 0) - Number(a.id ?? 0);
    });

  for (const doc of candidatos) {
    const idDoc = String(doc.id ?? '').trim();
    if (!idDoc) continue;
    const texto = await lerTextoDocumentoSimples(idProcesso, idDoc, client);
    if (texto && texto.trim()) {
      onLog?.(`Petição lida (doc ${idDoc}): ${String(doc.titulo ?? doc.tipo ?? 'documento')}`);
      return texto;
    }
  }
  return '';
}

export async function executarAuditoriaExecucaoNativa(
  opts: ExecutarAuditoriaExecucaoOpts,
): Promise<ResultadoAuditoriaExecucaoNativa> {
  const { idProcesso, client } = opts;
  const onLog = opts.onLog;
  let textoPet = String(opts.textoPeticao ?? '');

  if (!textoPet.trim()) {
    onLog?.('Buscando petição mais recente na timeline...');
    textoPet = await obterTextoPeticaoMaisRecente(idProcesso, client, onLog);
    if (!textoPet.trim()) {
      onLog?.('Nenhuma petição legível encontrada na timeline.');
      return { ok: true, modulo: 'auditoria_execucao', pulado: true, motivo: 'nenhuma_peticao_encontrada' };
    }
  }

  const configPesq = carregarConfigPesquisas();
  const pedidas = extrairPesquisasPedidas(textoPet, configPesq, {
    modoContextual: opts.modoContextual,
  });
  const tlDocsCache =
    Array.isArray(opts.timelineDocs) && opts.timelineDocs.length > 0
      ? opts.timelineDocs
      : undefined;

  const [idpjCheck, auditoria] = await Promise.all([
    verificarIdpjSuspendeExecucao(idProcesso, {
      client,
      ...(tlDocsCache ? { timeline: tlDocsCache } : {}),
    }),
    auditarPesquisasTimeline(idProcesso, {
      config: configPesq,
      client,
      ...(tlDocsCache ? { timeline: tlDocsCache } : {}),
    }),
  ]);

  const deveSubstituirRascunho =
    opts.substituirRascunhoExistente !== false && !opts.anexarNaMinuta;
  const gruposMod = opts.gruposFornecidos ?? carregarCatalogoUsuario();
  const catalogoMod = montarCatalogoPipeline(gruposMod);

  if (idpjCheck.suspende) {
    onLog?.(`IDPJ suspende execução: ${idpjCheck.motivo || 'motivo não informado'}`);
    if (deveSubstituirRascunho) {
      await prepararSubstituicaoRascunhoParaDespacho(idProcesso, client);
    }
    const res = await executarPipelineOndas({
      idProcesso,
      categoria: 'despacho',
      cfg: {
        id: 'mod_despacho_idpjsusp',
        nm_botao: 'Despacho IDPJ Suspende Execução (idpjsusp)',
        nome: 'Despacho IDPJ Suspende Execução (idpjsusp)',
        acaoTipo: 'despacho',
        tipo: 'Despacho',
        descricao: 'Execução - Indefere pesquisas - IDPJ suspende execução',
        modelo: 'idpjsusp',
        sigilo: 'nao',
        assinar: 'nao',
        comandosEspeciais:
          '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
        ...(opts.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
      },
      catalogo: catalogoMod,
      client,
    });
    return {
      ...(res as unknown as Record<string, unknown>),
      ok: true,
      modulo: 'auditoria_execucao',
      idpjSuspende: true,
    };
  }

  const decisao = decidirPesquisasPatrimoniais(pedidas, auditoria, configPesq, new Date(), {
    textoPeticao: textoPet,
    poloPeticao: String(opts.polo ?? ''),
  });
  if (decisao.planoAcao === 'nenhum') {
    onLog?.('Nenhuma pesquisa patrimonial identificada.');
    return {
      ok: true,
      modulo: 'auditoria_execucao',
      pulado: true,
      motivo: 'nenhuma_pesquisa_identificada',
      decisao,
    };
  }
  onLog?.(`Plano de ação identificado: ${decisao.planoAcao}`);

  // Consulta GIGS já existentes em aberto no processo para nunca duplicar registros
  const gigsExistentesNorm = new Set<string>();
  try {
    const rAtivs = await client.request<
      Array<{ observacao?: string; descricao?: string; statusAtividade?: string; status?: string }>
    >(`/pje-gigs-api/api/atividade/processo/${idProcesso}`);
    const listaAtivs = Array.isArray(rAtivs.data) ? rAtivs.data : [];
    for (const atv of listaAtivs) {
      if (!atv || typeof atv !== 'object') continue;
      const st = normPeticao(atv.statusAtividade ?? atv.status ?? '');
      if (st.includes('concluid') || st.includes('cancelad') || st.includes('excluid')) continue;
      const obsNorm = normPeticao(atv.observacao ?? atv.descricao ?? '').trim();
      if (obsNorm) gigsExistentesNorm.add(obsNorm);
    }
  } catch {
    // prossegue apenas com deduplicação local se a consulta falhar
  }

  const acoesGigs = decisao.gigsAcoes?.length
    ? decisao.gigsAcoes
    : [
        ...(decisao.gigsObs ? [decisao.gigsObs] : []),
        ...(decisao.gigsExtras ?? []),
      ].map((observacao) => ({
        tipo: 'prazo' as const,
        prazo: 1,
        responsavel: '',
        observacao,
      }));
  for (const acaoGigs of acoesGigs) {
    const obsNorm = normPeticao(acaoGigs.observacao).trim();
    if (!obsNorm || gigsExistentesNorm.has(obsNorm)) continue;
    if (acaoGigs.tipo === 'comentario') {
      await criarComentarioGigs(
        {
          idProcesso,
          descricao: acaoGigs.observacao,
        },
        client,
      );
    } else {
      await criarAtividadeGigs(
        {
          idProcesso,
          tipo: 'prazo',
          prazo: acaoGigs.prazo ?? 1,
          responsavel: acaoGigs.responsavel ?? '',
          observacao: acaoGigs.observacao,
        },
        client,
      );
    }
    gigsExistentesNorm.add(obsNorm);
  }

  const MAPA_MODELO_PESQ: Record<
    Exclude<PlanoAcaoPesquisa, 'nenhum'>,
    { modelo: string; descricao: string; comandosEspeciais: string }
  > = {
    conv: {
      modelo: 'e conv',
      descricao: 'Execução - Lapso - mandado de CONVÊNIOS',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    censec: {
      modelo: 'e censec',
      descricao: 'Execução - Defere CENSEC',
      comandosEspeciais:
        '[intimar:não;prazo:5;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    ccs: {
      modelo: 'e ccs',
      descricao: 'Execução - Defere CCS',
      comandosEspeciais:
        '[intimar:não;prazo:5;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    sniper: {
      modelo: 'defere sniper',
      descricao: 'Execução - Defere SNIPER',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    infojud: {
      modelo: 'defere infojud',
      descricao: 'Execução - Defere INFOJUD',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    serp: {
      modelo: 'defere serp',
      descricao: 'Execução - Defere SERPJUD',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    teim: {
      modelo: 'e teimosinha',
      descricao: 'Execução - Defere TEIMOSINHA',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    renajud: {
      modelo: 'defere renajud',
      descricao: 'Execução - Defere RENAJUD',
      comandosEspeciais:
        '[intimar:não;prazo:30;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    penh_veic: {
      modelo: 'e conv',
      descricao: 'Execução - Restrição total e penhora de veículo(s)',
      comandosEspeciais:
        '[intimar:não;prazo:0;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    naocoaf: {
      modelo: 'nao coaf',
      descricao: 'Execução - Indefere COAF',
      comandosEspeciais:
        '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    naosimba: {
      modelo: 'nao simba',
      descricao: 'Execução - Indefere SIMBA',
      comandosEspeciais:
        '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    menos1ano: {
      modelo: 'menos de um ano',
      descricao: 'Execução - Indefere expediente realizado HÁ MENOS DE UM ANO',
      comandosEspeciais:
        '[intimar:sim;prazo:8;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
    ja_realizados: {
      modelo: 'ja realizados',
      descricao: 'Execução - Expedientes JÁ REALIZADOS - medida SUB-ROGATÓRIA',
      comandosEspeciais:
        '[intimar:sim;prazo:8;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
    },
  };

  const planoAcao = decisao.planoAcao as Exclude<PlanoAcaoPesquisa, 'nenhum'>;
  const alvo = MAPA_MODELO_PESQ[planoAcao];
  const modelosDeferidos = new Set<string>([normPeticao(alvo.modelo)]);
  const MAPA_PID_MODELO: Record<string, string> = {
    sisbajud: 'e teimosinha',
    sniper: 'defere sniper',
    infojud: 'defere infojud',
    ccs: 'e ccs',
    censec: 'e censec',
    crcjud: 'defere serp',
    renajud: 'defere renajud',
  };
  for (const pid of decisao.deferiveis) {
    const modNome = MAPA_PID_MODELO[pid];
    if (modNome) modelosDeferidos.add(normPeticao(modNome));
  }
  const sigiloCatalogoUsuario = gruposMod.some((g) =>
    (g.itens ?? []).some((a) => {
      if (a.tipo !== 'acao') return false;
      const p = (a.payload ?? {}) as Record<string, unknown>;
      const mod = normPeticao(String(p.modelo ?? ''));
      const sig = normPeticao(String(p.sigilo ?? ''));
      return Boolean(mod) && modelosDeferidos.has(mod) && (sig === 'sim' || sig === 'true' || sig === '1');
    }),
  );
  const exigirSigilo = decisao.requerSigilo || sigiloCatalogoUsuario;
  const substituirTermos =
    (planoAcao === 'menos1ano' || planoAcao === 'ja_realizados') &&
    decisao.idsIndeferidos.length > 0
      ? { XXXXXXX: decisao.idsIndeferidos.join(', ') }
      : undefined;

  if (deveSubstituirRascunho) {
    const prep = await prepararSubstituicaoRascunhoParaDespacho(idProcesso, client);
    onLog?.(
      `Substituição de rascunho: conclusão cancelada=${prep.cancelouConclusao}, removidos=${prep.rascunhosRemovidos}`,
    );
  }

  const res = await executarPipelineOndas({
    idProcesso,
    categoria: 'despacho',
    cfg: {
      id: `mod_auditoria_pesquisas_${planoAcao}`,
      nm_botao: alvo.descricao,
      nome: alvo.descricao,
      acaoTipo: 'despacho',
      tipo: 'Despacho',
      descricao: alvo.descricao,
      modelo: alvo.modelo,
      sigilo: exigirSigilo ? 'sim' : 'nao',
      assinar: 'nao',
      comandosEspeciais: alvo.comandosEspeciais,
      ...(decisao.htmlCorpoAgrupado
        ? { substituirCorpoAposVistosHtml: decisao.htmlCorpoAgrupado }
        : { inserirAposVistosHtml: decisao.htmlBlocoPosVistos }),
      ...(substituirTermos ? { substituirTermos } : {}),
      ...(opts.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
    },
    catalogo: catalogoMod,
    client,
  });
  return {
    ...(res as unknown as Record<string, unknown>),
    ok: true,
    modulo: 'auditoria_execucao',
    planoAcao,
    decisao,
  };
}

export function registrarModuloAuditoriaExecucao(
  registry: ModuleRegistry,
  client: PjeApiClient,
): void {
  const acoesSecundarias = [
    {
      id: 'auditoria_execucao_config',
      label: '⚙️ Configurar Pesquisas',
      nome: '⚙️ Configurar Pesquisas',
      executar: () => {
        if (typeof document === 'undefined') return;
        abrirSubModalConfigPesquisas({ raiz: document.body });
      },
    },
  ];

  registry.registrar({
    id: 'auditoria_execucao',
    bloco: 'modulo',
    nome: 'Auditoria de Execução',
    icone: '🔎',
    descricao:
      'Audita pesquisas patrimoniais na timeline, substitui eventual rascunho de comando (roteando Decisão/Sentença para Despacho), cria GIGS e minuta o despacho completo.',
    cor: '#0f766e',
    tags: [
      'auditoria',
      'execucao',
      'pesquisas',
      'ccs',
      'censec',
      'infojud',
      'sisbajud',
      'renajud',
      'sniper',
    ],
    executar: async (ctx) => {
      const idProcesso = ctx.idProcesso ?? extrairIdProcessoDaUrl();
      if (!idProcesso) {
        mostrarToast('Abra um processo em /detalhe para executar a Auditoria de Execução.', {
          tipo: 'aviso',
        });
        return;
      }
      const res = await executarAuditoriaExecucaoNativa({
        idProcesso,
        client,
        substituirRascunhoExistente: true,
      });
      if (res.pulado) {
        if (res.motivo === 'nenhuma_peticao_encontrada') {
          mostrarToast('Nenhuma petição legível encontrada na timeline.', {
            tipo: 'aviso',
            duracaoMs: 3200,
          });
        } else {
          mostrarToast('Nenhuma pesquisa identificada.', { tipo: 'info', duracaoMs: 3000 });
        }
        return res;
      }
      if (res.idpjSuspende) {
        mostrarToast('IDPJ suspende execução — despacho de indefere minutado.', {
          tipo: 'sucesso',
          duracaoMs: 3600,
        });
      } else {
        mostrarToast('Despacho minutado com sucesso.', { tipo: 'sucesso', duracaoMs: 3600 });
      }
      return res;
    },
    acoesSecundarias,
  });
}
