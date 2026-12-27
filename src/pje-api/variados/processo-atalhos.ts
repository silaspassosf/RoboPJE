import { abrirAbaSegura, copiarParaClipboard } from '@/core/gm/sandbox';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  nomeTransicaoDe,
  obterTarefaMaisRecente,
  transitarParaDestino,
} from '@/pje-api/movimentos';
import {
  verificarMovimentoReativadoPosFimsob,
} from '@/pje-api/movimentos-reativacao';
import {
  extrairLista,
  montarUrlConferencia,
  normalizarCompacto,
  obterAudiencias,
  obterDadosProcesso,
  obterPartes,
  type ParteProcesso,
} from '@/pje-api/processo';
import { fecharPrazosAbertos } from './gigs-prazos';

export interface CancelarConclusaoResultado {
  ok: true;
  etapas: Array<{ de: string; para: string }>;
  tarefaAtual: string;
}

export interface EncerrarSobrestamentoResultado {
  ok: true;
  encerrado: boolean;
  movimentoReativadoEncontrado: boolean;
  gigsFallbackCriado: boolean;
  idGigsFallback?: number;
  escoposRefresh: Array<'tarefa' | 'timeline' | 'gigsAtividades'>;
  aviso: string;
}


interface TransicaoDisponivel {
  nomeTransicaoDestino?: string;
  nome?: string;
  descricao?: string;
  transicaoDisponivel?: boolean;
}


interface AudienciaApiResumo {
  id?: number;
  idAudiencia?: number;
  status?: string;
  situacao?: string;
  descricaoStatus?: string;
  statusAudiencia?: string | { descricao?: string; codigo?: string };
}

export interface RemessaSegundoGrauResultado {
  ok: true;
  audienciasCanceladas: number;
  idsAudiencias: number[];
  expedientesFechados: number;
  idsExpedientes: number[];
  idTarefaRemessa: number;
  movimentado: boolean;
  urlConferencia: string;
  aviso: string;
}


export interface ResumoParteSalva {
  nome: string;
  documento: string;
  tipo: string;
  email: string;
  representantes: Array<{
    nome: string;
    oab: string;
    cpf: string;
    email: string;
  }>;
}

export interface DadosPartesProcessoResumo {
  idProcesso: number;
  numero: string;
  classe: string;
  valorDaCausa?: number;
  juizoDigital: boolean;
  ATIVO: ResumoParteSalva[];
  PASSIVO: ResumoParteSalva[];
  TERCEIROS: ResumoParteSalva[];
  capturadoEm: string;
}

export interface GuardarDadosPartesResultado {
  ok: true;
  acao: 'Guardar Partes';
  aviso: string;
  dados: DadosPartesProcessoResumo;
  textoResumo: string;
}

export interface AbrirPjeCalcResultado {
  ok: true;
  acao: 'Abrir PJe-Calc' | 'Atualização Rápida';
  numero: string;
  url: string;
  aviso: string;
}

export interface AtualizacaoRapidaResultado {
  ok: true;
  acao: 'Atualização Rápida';
  via: 'dom' | 'pjecalc';
  url?: string;
  aviso: string;
}

export interface AbrirBndtResultado {
  ok: true;
  acao: 'Abrir BNDT';
  url: string;
}

export interface AbrirPautaResultado {
  ok: true;
  acao: 'Abrir Pauta';
  numero: string;
  rito: string;
  fase: string;
  url: string;
  aviso: string;
}

export interface ArgosPoupaResultado {
  ok: true;
  acao: 'Argos Poupa';
  docsConsultados: number;
  total: number;
  convenios: string[];
  aviso: string;
}


export async function cancelarConclusao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<CancelarConclusaoResultado> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  let tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa) {
    throw new Error('Tarefa atual não encontrada');
  }

  const etapas: Array<{ de: string; para: string }> = [];

  // 1) Via direta oficial do PJe: POST /tarefas/{idTarefa}/conclusao/cancelar
  if (Number(tarefa.idTarefa) !== 500) {
    const idTInicial = Number(tarefa.idTarefa);
    const nomeOrigem = tarefa.nomeTarefa;
    try {
      const rCancel = await client.request<Record<string, unknown>>(
        `${base}/tarefas/${idTInicial}/conclusao/cancelar`,
        { method: 'POST' },
      );
      const nova = (rCancel.data && typeof rCancel.data === 'object' ? rCancel.data : null) as
        | Record<string, unknown>
        | null;
      const idDest = Number(nova?.idTarefa ?? 500) || 500;
      const nomeDest = String(nova?.nomeTarefa ?? 'Análise');

      await client
        .request(`${base}/tarefas/${idDest}/`, {
          method: 'PUT',
          body: { idProcesso: Number(idProcesso) },
        })
        .catch(() => undefined);

      etapas.push({ de: nomeOrigem, para: nomeDest });
      return {
        ok: true,
        etapas,
        tarefaAtual: nomeDest,
      };
    } catch {
      // Fallback para o fluxo genérico de transições abaixo
    }
  }

  for (let hop = 0; hop < 3 && Number(tarefa.idTarefa) !== 500; hop++) {
    const idT = Number(tarefa.idTarefa);
    const rTr = await client.request<Array<string | TransicaoDisponivel>>(
      `${base}/tarefas/${idT}/transicoes`,
    );
    const trs = (Array.isArray(rTr.data) ? rTr.data : []).filter(
      (t) => t && (typeof t === 'string' || t.transicaoDisponivel !== false),
    );
    const alvo =
      trs.find((t) => normalizarCompacto(nomeTransicaoDe(t)) === 'analise') ??
      trs.find((t) => /cancelar|retornar|devolver|analise/.test(normalizarCompacto(nomeTransicaoDe(t))));
    if (!alvo) {
      throw new Error(`Sem transição de retorno a partir de "${tarefa.nomeTarefa}"`);
    }

    const dest = nomeTransicaoDe(alvo);
    await client
      .request(`${base}/tarefas/${idT}/`, {
        method: 'PUT',
        body: { idProcesso: Number(idProcesso) },
      })
      .catch(() => undefined);

    await client.request(`${base}/tarefas/${idT}/transicoes`, {
      method: 'POST',
      body: {
        idProcesso: Number(idProcesso),
        idTarefaOrigem: idT,
        nomeTransicaoDestino: dest,
      },
    });
    etapas.push({ de: tarefa.nomeTarefa, para: dest });
    tarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!tarefa) break;
  }

  return {
    ok: true,
    etapas,
    tarefaAtual: tarefa?.nomeTarefa ?? '',
  };
}

export async function encerrarSobrestamento(
  idProcesso: number,
  opcoes: { atrasoReverificacaoMs?: number; dataReferencia?: Date } = {},
  client: PjeApiClient = pjeClientPadrao,
): Promise<EncerrarSobrestamentoResultado> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  const tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa || Number(tarefa.idTarefa) !== 333) {
    return {
      ok: true,
      encerrado: false,
      movimentoReativadoEncontrado: false,
      gigsFallbackCriado: false,
      escoposRefresh: [],
      aviso: `Processo não está sobrestado (tarefa: ${tarefa?.nomeTarefa ?? '-'})`,
    };
  }

  await client
    .request(`${base}/tarefas/333/`, {
      method: 'PUT',
      body: { idProcesso: Number(idProcesso) },
    })
    .catch(() => undefined);

  await client.request(`${base}/sobrestamentos/tarefa/333/`, {
    method: 'POST',
    body: {},
  });

  const chk = await verificarMovimentoReativadoPosFimsob(idProcesso, opcoes, client);
  const escoposRefresh: Array<'tarefa' | 'timeline' | 'gigsAtividades'> = chk.gigsCriado
    ? ['tarefa', 'timeline', 'gigsAtividades']
    : ['tarefa', 'timeline'];

  return {
    ok: true,
    encerrado: true,
    movimentoReativadoEncontrado: chk.encontrado,
    gigsFallbackCriado: chk.gigsCriado,
    idGigsFallback: chk.idGigsCriado,
    escoposRefresh,
    aviso: chk.gigsCriado
      ? 'Sobrestamento encerrado → Análise (500) | Movimento "Reativado o processo" ausente — GIGS criado'
      : 'Sobrestamento encerrado → Análise (500)',
  };
}


function statusAudienciaNormalizado(a: AudienciaApiResumo): string {
  const bruto =
    typeof a.statusAudiencia === 'object' && a.statusAudiencia
      ? (a.statusAudiencia.descricao ?? a.statusAudiencia.codigo ?? '')
      : (a.status ?? a.situacao ?? a.descricaoStatus ?? a.statusAudiencia ?? '');
  return normalizarCompacto(String(bruto));
}

function extrairIdsAudienciasMarcadas(lista: ReadonlyArray<AudienciaApiResumo>): number[] {
  const ids: number[] = [];
  for (const a of lista) {
    if (!a || typeof a !== 'object') continue;
    const id = Number(a.id ?? a.idAudiencia ?? 0);
    if (!Number.isFinite(id) || id <= 0) continue;
    const st = statusAudienciaNormalizado(a);
    if (
      st.includes('cancelad') ||
      st.includes('realizad') ||
      st.includes('convertid') ||
      st.includes('redistribu') ||
      st.includes('prejudicad')
    ) {
      continue;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Ferramenta "Remessa 2º Grau" (100% API-first):
 * 1) Exclui/cancela qualquer audiência marcada via API;
 * 2) Fecha qualquer expediente em aberto via API (`PATCH .../expedientes/fechamentos`);
 * 3) Movimenta o processo para "Remeter ao 2o Grau" via API e retorna a URL da tarefa
 *    (`/pjekz/processo/{id}/tarefa/{idTarefa}/remessa`) para abertura automática.
 */
export async function prepararRemessaSegundoGrau(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<RemessaSegundoGrauResultado> {
  // 1) Excluir / cancelar qualquer audiência marcada via API
  let audienciasBrutas: AudienciaApiResumo[] = [];
  try {
    audienciasBrutas = await obterAudiencias<AudienciaApiResumo>(idProcesso, client);
  } catch {
    audienciasBrutas = [];
  }
  if (audienciasBrutas.length === 0) {
    try {
      const resFallback = await client.request<unknown>(
        `/pje-comum-api/api/pautasaudiencias/audiencias?idProcesso=${idProcesso}`,
      );
      audienciasBrutas = extrairLista<AudienciaApiResumo>(resFallback.data);
    } catch {
      audienciasBrutas = [];
    }
  }
  const idsAudiencias = extrairIdsAudienciasMarcadas(audienciasBrutas);
  if (idsAudiencias.length > 0) {
    await client.request('/pje-comum-api/api/pautasaudiencias/audiencias/cancelamento', {
      method: 'PATCH',
      body: idsAudiencias,
    });
  }

  // 2) Fechar qualquer expediente em aberto via API
  const resExp = await fecharPrazosAbertos(idProcesso, client);

  // 3) Movimentar para "Remeter ao 2o Grau" via API e abrir a tarefa
  const tarefaAtual = await obterTarefaMaisRecente(idProcesso, client);
  const nomeAtualNorm = normalizarCompacto(String(tarefaAtual?.nomeTarefa ?? ''));
  const jaEstaEmRemessa =
    nomeAtualNorm.includes('remeter ao 2') ||
    nomeAtualNorm.includes('remessa ao 2') ||
    Number(tarefaAtual?.idTarefa ?? 0) === 199;

  let movimentado = false;
  let idTarefaRemessa = jaEstaEmRemessa ? Number(tarefaAtual?.idTarefa ?? 0) : 0;
  let caminhoRecurso = jaEstaEmRemessa
    ? String(
        (tarefaAtual as { caminhoRecursoTarefa?: string } | null)?.caminhoRecursoTarefa ?? '',
      ).trim()
    : '';

  if (!jaEstaEmRemessa) {
    const resTrans = await transitarParaDestino(idProcesso, 'Remeter ao 2o Grau', client);
    movimentado = true;
    const tf = resTrans.tarefaFinal as
      | ({ idTarefa?: number; caminhoRecursoTarefa?: string } & Record<string, unknown>)
      | null
      | undefined;
    if (tf?.idTarefa) idTarefaRemessa = Number(tf.idTarefa);
    if (tf?.caminhoRecursoTarefa) caminhoRecurso = String(tf.caminhoRecursoTarefa).trim();
    if (!idTarefaRemessa || idTarefaRemessa === Number(tarefaAtual?.idTarefa ?? 0)) {
      const tarefaPos = await obterTarefaMaisRecente(idProcesso, client).catch(() => null);
      if (tarefaPos?.idTarefa && Number(tarefaPos.idTarefa) !== Number(tarefaAtual?.idTarefa ?? 0)) {
        idTarefaRemessa = Number(tarefaPos.idTarefa);
      }
      const camPos = String(
        (tarefaPos as { caminhoRecursoTarefa?: string } | null)?.caminhoRecursoTarefa ?? '',
      ).trim();
      if (camPos) caminhoRecurso = camPos;
    }
  }

  if (!Number.isFinite(idTarefaRemessa) || idTarefaRemessa <= 0) {
    idTarefaRemessa = 199;
  }

  const caminhoTarefa =
    caminhoRecurso && caminhoRecurso.includes('/tarefa/')
      ? caminhoRecurso
      : `/pjekz/processo/${idProcesso}/tarefa/${idTarefaRemessa}/remessa`;
  const urlConferencia = montarUrlConferencia(caminhoTarefa, origin);

  const resumoPartes: string[] = [];
  if (idsAudiencias.length > 0) {
    resumoPartes.push(`${idsAudiencias.length} audiência(s) cancelada(s)`);
  }
  if (resExp.fechados > 0) {
    resumoPartes.push(`${resExp.fechados} expediente(s) fechado(s)`);
  }
  resumoPartes.push(
    movimentado ? 'movimentado para Remeter ao 2º Grau' : 'já em Remeter ao 2º Grau',
  );

  return {
    ok: true,
    audienciasCanceladas: idsAudiencias.length,
    idsAudiencias,
    expedientesFechados: resExp.fechados,
    idsExpedientes: resExp.ids,
    idTarefaRemessa,
    movimentado,
    urlConferencia,
    aviso: `Remessa 2º Grau: ${resumoPartes.join(' · ')}.`,
  };
}


function formatarPoloResumo(lista?: ParteProcesso[]): ResumoParteSalva[] {
  if (!Array.isArray(lista)) return [];
  return lista.map((p) => ({
    nome: String(p.nome ?? ''),
    documento: String(p.documento ?? p.cpf ?? p.cnpj ?? ''),
    tipo: String(p.tipo ?? ''),
    email: String(p.email ?? ''),
    representantes: (p.representantes ?? []).map((r) => ({
      nome: String(r.nome ?? ''),
      oab: String(r.numeroOab ?? ''),
      cpf: String(r.cpf ?? r.documento ?? ''),
      email: String(r.email ?? ''),
    })),
  }));
}

async function tentarCopiarTexto(texto: string): Promise<void> {
  if (!texto) return;
  await copiarParaClipboard(texto).catch(() => false);
}

function resolverOriginAtual(origin?: string): string | undefined {
  if (origin) return origin;
  if (typeof globalThis.location?.origin === 'string' && globalThis.location.origin.startsWith('http')) {
    return globalThis.location.origin;
  }
  return undefined;
}

/**
 * Busca dados do processo + partes, salva resumo no `localStorage` e copia texto formatado ao clipboard.
 */
export async function guardarDadosPartes(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<GuardarDadosPartesResultado> {
  const [proc, partes] = await Promise.all([
    obterDadosProcesso(idProcesso, client),
    obterPartes(idProcesso, client),
  ]);

  const resumo: DadosPartesProcessoResumo = {
    idProcesso: Number(idProcesso),
    numero: String(proc.numero ?? ''),
    classe: String(proc.classeJudicial ?? ''),
    valorDaCausa: proc.valorDaCausa,
    juizoDigital: Boolean(proc.juizoDigital),
    ATIVO: formatarPoloResumo(partes.ATIVO),
    PASSIVO: formatarPoloResumo(partes.PASSIVO),
    TERCEIROS: formatarPoloResumo(partes.TERCEIROS),
    capturadoEm: new Date().toISOString(),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      const json = JSON.stringify(resumo);
      localStorage.setItem('pjeactions_dados_partes', json);
      localStorage.setItem('pjeplus_dados_processo', json);
    } catch {
      // Storage indisponível
    }
  }

  const linhas = [
    `Processo: ${resumo.numero} (ID ${idProcesso})`,
    `Classe: ${resumo.classe} | 100% Digital: ${resumo.juizoDigital ? 'Sim' : 'Não'}`,
    '',
    'POLO ATIVO:',
    ...resumo.ATIVO.map(
      (p) =>
        `- ${p.nome} (${p.documento || 'sem doc'})` +
        (p.representantes.length > 0
          ? ` | Adv: ${p.representantes.map((r) => `${r.nome} ${r.oab}`.trim()).join(', ')}`
          : ''),
    ),
    '',
    'POLO PASSIVO:',
    ...resumo.PASSIVO.map(
      (p) =>
        `- ${p.nome} (${p.documento || 'sem doc'})` +
        (p.representantes.length > 0
          ? ` | Adv: ${p.representantes.map((r) => `${r.nome} ${r.oab}`.trim()).join(', ')}`
          : ''),
    ),
  ];
  const textoResumo = linhas.join('\n');
  await tentarCopiarTexto(textoResumo);

  return {
    ok: true,
    acao: 'Guardar Partes',
    aviso: `${resumo.ATIVO.length} ativo(s), ${resumo.PASSIVO.length} passivo(s) — salvo e copiado`,
    dados: resumo,
    textoResumo,
  };
}

/**
 * Copia o CNJ do processo para o clipboard e abre o PJe-Calc em nova aba.
 */
export async function abrirPjeCalcProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirPjeCalcResultado> {
  const proc = await obterDadosProcesso(idProcesso, client);
  const numero = String(proc.numero ?? '');
  if (numero) {
    await tentarCopiarTexto(numero);
  }
  const url = montarUrlConferencia('/pjecalc/pages/principal.jsf', resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir PJe-Calc',
    numero,
    url,
    aviso: numero ? `CNJ ${numero} copiado` : 'Aba aberta',
  };
}

/**
 * Dispara o botão `#botao-atualizacao-rapida` se presente no DOM; caso contrário, abre o PJe-Calc com o CNJ copiado.
 */
export async function acionarAtualizacaoRapidaDom(
  idProcesso?: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AtualizacaoRapidaResultado> {
  if (typeof document !== 'undefined') {
    const btnAr = document.getElementById('botao-atualizacao-rapida');
    if (btnAr) {
      btnAr.click();
      return {
        ok: true,
        acao: 'Atualização Rápida',
        via: 'dom',
        aviso: 'Disparada via módulo Atualização Rápida',
      };
    }
  }

  if (idProcesso) {
    const resCalc = await abrirPjeCalcProcesso(idProcesso, client, origin);
    return {
      ok: true,
      acao: 'Atualização Rápida',
      via: 'pjecalc',
      url: resCalc.url,
      aviso: 'PJe-Calc aberto (CNJ copiado)',
    };
  }

  const url = montarUrlConferencia('/pjecalc/pages/principal.jsf', resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Atualização Rápida',
    via: 'pjecalc',
    url,
    aviso: 'PJe-Calc aberto',
  };
}

/**
 * Abre a página de BNDT do processo em nova aba.
 */
export async function abrirBndtProcesso(
  idProcesso: number,
  _client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirBndtResultado> {
  const url = montarUrlConferencia(
    `/pjekz/processo/${idProcesso}/bndt`,
    resolverOriginAtual(origin),
  );
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir BNDT',
    url,
  };
}

/**
 * Abre a Pauta de Audiências em nova aba já com o número do processo, rito e fase na URL
 * (mesmo comportamento de `a_maisPje_menuKaizen_itemmenu_abrir_pauta` da extensão +PJe).
 */
export async function abrirPautaProcesso(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
  origin?: string,
): Promise<AbrirPautaResultado> {
  let numero = '';
  let rito = '';
  let fase = '';
  let sufixo = '/pjekz/pauta-audiencias';

  if (idProcesso && idProcesso > 0) {
    const proc = await obterDadosProcesso(idProcesso, client);
    numero = String(proc.numero ?? '').trim();
    const cj = proc.classeJudicial as unknown;
    if (cj && typeof cj === 'object') {
      rito = String((cj as { sigla?: unknown }).sigla ?? '').trim();
    } else if (typeof cj === 'string') {
      rito = cj.trim();
    }
    fase = String(proc.labelFaseProcessual ?? proc.faseProcessual ?? proc.fase ?? '').trim();

    if (numero) {
      sufixo =
        `/pjekz/pauta-audiencias?maisPje=true` +
        `&numero=${encodeURIComponent(numero)}` +
        `&rito=${encodeURIComponent(rito)}` +
        `&fase=${encodeURIComponent(fase)}`;
    }
  }

  const url = montarUrlConferencia(sufixo, resolverOriginAtual(origin));
  abrirAbaSegura(url);
  return {
    ok: true,
    acao: 'Abrir Pauta',
    numero,
    rito,
    fase,
    url,
    aviso: numero ? `Pauta aberta para ${numero}` : 'Pauta de audiências aberta',
  };
}

interface ArgosPoupaApiResposta {
  totalRegistros?: number;
  resultado?: Array<{
    tipoTarefa?: string;
    tipotarefa?: string;
    nomeTarefa?: string;
  }>;
}

/**
 * Consulta tarefas reaproveitáveis do Argos (convênios 2=RENAJUD, 3=INFOJUD, 4=ARISP)
 * para todos os CPF/CNPJ do polo passivo do processo.
 */
export async function consultarArgosPoupaRapido(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ArgosPoupaResultado> {
  const partes = await obterPartes(idProcesso, client);
  const passivo = Array.isArray(partes.PASSIVO) ? partes.PASSIVO : [];
  const docs = Array.from(
    new Set(
      passivo
        .map((p) => String(p.documento ?? p.cpf ?? p.cnpj ?? '').replace(/\D/g, ''))
        .filter(Boolean),
    ),
  );

  if (docs.length === 0) {
    return {
      ok: true,
      acao: 'Argos Poupa',
      docsConsultados: 0,
      total: 0,
      convenios: [],
      aviso: 'Polo passivo sem CPF/CNPJ para consulta Argos.',
    };
  }

  const res = await client.request<ArgosPoupaApiResposta>(
    '/pje-argos-api/api/consulta-tarefas-reaproveitaveis',
    {
      params: {
        pesquisarProcessos: 'true',
        pesquisasRealizadasNaLocalizacaoUsuarioLogado: 'false',
        pesquisaRapidaMultiplaTarefas: docs,
        convenio: ['2', '3', '4'],
        pagina: 1,
        tamanhoPagina: 50,
      },
    },
  );

  const data = res.data ?? {};
  const total = Number(data.totalRegistros ?? 0);
  const itens = Array.isArray(data.resultado) ? data.resultado : [];
  const convenios = Array.from(
    new Set(
      itens
        .map((x) => String(x.tipoTarefa ?? x.tipotarefa ?? x.nomeTarefa ?? '').trim())
        .filter(Boolean),
    ),
  );

  return {
    ok: true,
    acao: 'Argos Poupa',
    docsConsultados: docs.length,
    total,
    convenios,
    aviso:
      total > 0
        ? `${total} tarefa(s) reaproveitável(is) (${convenios.slice(0, 4).join(', ')})`
        : 'Nenhuma tarefa reaproveitável (RENAJUD/INFOJUD/ARISP).',
  };
}

