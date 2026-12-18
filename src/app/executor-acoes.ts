import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, moduleRegistry } from '@/core/registry/modules';
import {
  EscopoRefreshDom,
  armarRefreshAoVoltarFoco,
  atualizarDomParcial,
} from '@/adapters/dom/pje-refresh';
import * as processoApi from '@/pje-api/processo';
import * as pecApi from '@/pje-api/pec';
import * as pipelineApi from '@/pje-api/pipeline';
import { concluirParaMinutar, familiaEsperadaConclusao } from '@/pje-api/despacho';
import { obterTarefaMaisRecente, type TarefaProcesso } from '@/pje-api/movimentos';
import * as variadosApi from '@/pje-api/variados';
import * as alvaraMod from '@/modules/alvara';
import * as argosMod from '@/modules/argos';
import * as hcalcMod from '@/modules/hcalc';
import * as infojudMod from '@/modules/infojud';
import * as processoMod from '@/modules/processo';
import * as retificarMod from '@/modules/retificar';
import * as roboMod from '@/robo';
import {
  ModoRetificarModal,
  abrirModalPesquisaF1,
  abrirModalRetificar,
} from '@/ui/editor-acoes';
import {
  abrirModalAnexarPdf,
  abrirModalEscolherDestinatarios,
  abrirModalEscolherModoModelo,
  abrirOuAdicionarCtrlComunicacao,
} from '@/ui/modais-operacionais';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import { abrirDialogSubstituirRascunhoAto } from '@/ui/rascunho-ato-dialog';
import { abrirUrlSegura } from '@/app/host-router';

export const MAPA_MODO_RETIFICAR: Record<string, ModoRetificarModal> = {
  retif_excluir_partes: 'excluir',
  retif_incluir_pf: 'incluir_pf',
  retif_incluir_pj: 'incluir_pj',
  retif_incluir_uniao: 'incluir_uniao',
  retif_incluir_mpt: 'incluir_mpt',
};

/** Tipo de conclusão desejado pela ação escolhida (payload.tipo/conclusao). */
export function inferirTipoConclusaoAcao(acao: AcaoBotaoItem): string {
  const payload = acao.payload ?? {};
  for (const chave of ['tipo', 'tipoConclusao', 'tipo_conclusao', 'conclusao']) {
    const valor = payload[chave];
    if (typeof valor === 'string' && valor.trim()) return valor.trim();
  }
  return '';
}

/** Família da tarefa atual de elaboração (503 Despacho / 504 Decisão / 505 Sentença). */
export function familiaTarefaConclusao(
  tarefa: Partial<Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>> | null | undefined,
): 503 | 504 | 505 | null {
  if (!tarefa) return null;
  const nome = normalizarTexto(String(tarefa.nomeTarefa ?? ''));
  if (nome.includes('assinar')) return null;
  if (nome.includes('elaborar sentenca') || nome.includes('minutar sentenca')) return 505;
  if (nome.includes('elaborar decisao') || nome.includes('minutar decisao')) return 504;
  if (nome.includes('elaborar despacho') || nome.includes('minutar despacho')) return 503;
  const id = Number(tarefa.idTarefa ?? 0);
  return id === 503 || id === 504 || id === 505 ? id : null;
}

/**
 * Indica se a tarefa atual precisa ser cancelada e transitada para a família de
 * elaboração correta (503 Despacho / 504 Decisão / 505 Sentença) antes da
 * substituição/metadados. Tipo de conclusão desconhecido mantém o fluxo anterior.
 */
export function tarefaConclusaoExigeAjuste(
  acao: AcaoBotaoItem,
  tarefa: Partial<Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>> | null | undefined,
): boolean {
  const tipo = inferirTipoConclusaoAcao(acao);
  if (!tipo) return false;
  const familiaEsperada = familiaEsperadaConclusao(tipo);
  if (!familiaEsperada) return false;
  return familiaTarefaConclusao(tarefa) !== familiaEsperada;
}

/**
 * Converte uma referência de ação das rotinas do Robô (independente de aba/categoria,
 * carregando `tipoAcao`, `nome` e opcionalmente `modelo`) para uma chave estruturada
 * consumida por `executarAcaoPorNomeOuChave` via `resolverAcaoCatalogoFlexivel`.
 *
 * Formato da chave: `tipoAcao|nome` ou `tipoAcao|nome|modelo=<codigo>`.
 */
export function resolverChaveAcaoRobo(acaoRef: roboMod.AcaoExecucaoRef | string): string {
  if (typeof acaoRef === 'string') {
    if (acaoRef.includes('::') && !acaoRef.includes('|')) {
      const [cat = '', ...resto] = acaoRef.split('::');
      return `${cat.trim()}|${resto.join('::').trim()}`;
    }
    return acaoRef;
  }
  const refObj = acaoRef as unknown as Record<string, unknown>;
  const modelo = typeof refObj.modelo === 'string' && refObj.modelo.trim() ? refObj.modelo.trim() : '';
  const nome = typeof refObj.nome === 'string' ? refObj.nome.trim() : '';
  const tipo =
    (typeof refObj.tipoAcao === 'string' && refObj.tipoAcao.trim()) ||
    (typeof refObj.categoria === 'string' && refObj.categoria.trim()) ||
    (typeof refObj.aba === 'string' && refObj.aba.trim()) ||
    (typeof refObj.id === 'string' && refObj.id.includes('::') ? refObj.id.split('::')[0]?.trim() : '') ||
    '';

  const nomeFinal =
    nome ||
    (typeof refObj.id === 'string' && refObj.id.includes('::')
      ? refObj.id.split('::').slice(1).join('::').trim()
      : '') ||
    String(refObj.acao ?? refObj.id ?? '');

  if (modelo) {
    return `${tipo}|${nomeFinal}|modelo=${modelo}`;
  }
  if (tipo && nomeFinal) {
    return `${tipo}|${nomeFinal}`;
  }
  return nomeFinal;
}

const ESCOPOS_REFRESH_VALIDOS = new Set<EscopoRefreshDom>([
  'timeline',
  'cabecalho',
  'tarefa',
  'gigsAtividades',
  'gigsComentarios',
]);

export function indexarAcoes(grupos: GrupoAcoes[]): Map<string, AcaoBotaoItem> {
  const mapa = new Map<string, AcaoBotaoItem>();
  for (const g of grupos) {
    for (const it of g.itens) {
      if (it.tipo === 'acao') {
        mapa.set(it.id, it);
      }
    }
  }
  return mapa;
}

export function filtrarEscoposRefresh(escopos: readonly string[]): EscopoRefreshDom[] {
  const unicos = new Set<EscopoRefreshDom>();
  for (const e of escopos) {
    if (ESCOPOS_REFRESH_VALIDOS.has(e as EscopoRefreshDom)) {
      unicos.add(e as EscopoRefreshDom);
    }
  }
  return [...unicos];
}

export function abrirPesquisaF1Modal(shadowRoot?: ShadowRoot): void {
  const selecao = (window.getSelection?.()?.toString() ?? '').trim();
  abrirModalPesquisaF1({
    client: pjeClientPadrao,
    termoInicial: selecao,
    autoAbrirUnico: true,
    validarSelecaoInicial: true,
    shadowRoot,
    onSelecionar: (item, opcoes) => {
      if (item.id) {
        abrirUrlSegura(
          `${location.origin}/pjekz/processo/${item.id}/detalhe`,
          opcoes?.novaAba ?? true,
        );
      } else {
        mostrarToast(`Processo ${item.numero} sem ID interno disponível.`, { tipo: 'aviso' });
      }
    },
  });
}

export interface DependenciasExecutorAcoesApp {
  getCatalogoPipeline: () => pipelineApi.CatalogoPipeline;
  getMapaAcoes: () => Map<string, AcaoBotaoItem>;
  getGruposAcoes?: () => readonly GrupoAcoes[];
  getShadow: () => ShadowRoot | undefined;
  getFecharModal: () => (() => void) | undefined;
}

export interface ExecutorAcoesApp {
  executarRetificacaoDireta: (
    acaoId: string,
    idProcesso: number,
  ) => Promise<pipelineApi.ResultadoAcaoPipeline>;
  construirCallbacksPipeline: () => pipelineApi.CallbacksPipelineOndas;
  executarAcaoCatalogo: (acao: AcaoBotaoItem, idProcesso: number) => Promise<unknown>;
  executarAcaoPorId: (acaoId: string, idProcesso: number) => Promise<unknown>;
  executarAcaoPorNomeOuChave: (chave: string, idProcesso: number) => Promise<unknown>;
  executarCtrlClickComunicacao: (acaoId: string, ctx: ContextoExecucao) => Promise<void>;
  limparRascunhosProcesso: (ctx: ContextoExecucao) => Promise<'limpo' | 'cancelado_conclusao' | 'substituido' | 'ignorado'>;
}

export function criarExecutorAcoesApp(deps: DependenciasExecutorAcoesApp): ExecutorAcoesApp {
  const { getCatalogoPipeline, getMapaAcoes, getGruposAcoes, getShadow, getFecharModal } = deps;

  async function executarRetificacaoDireta(
    acaoId: string,
    idProcesso: number,
  ): Promise<pipelineApi.ResultadoAcaoPipeline> {
    if (acaoId === 'retif_incluir_uniao') {
      const res = await retificarMod.incluirUniaoInss(idProcesso, pjeClientPadrao);
      const msg = res.jaExistia
        ? `${res.nome} já constava na autuação.`
        : `${res.nome} incluído(a) como Terceiro Interessado.`;
      await atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
      mostrarToast(`🏛️ ${msg}`, { tipo: 'sucesso' });
      return { ok: true, acao: 'incluir_uniao', aviso: msg };
    }

    if (acaoId === 'retif_incluir_mpt') {
      const res = await retificarMod.incluirMptTerceiro(idProcesso, pjeClientPadrao);
      const msg = res.jaExistia
        ? `${res.nome} já constava na autuação.`
        : `${res.nome} incluído(a) como Terceiro Interessado.`;
      await atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
      mostrarToast(`⚖️ ${msg}`, { tipo: 'sucesso' });
      return { ok: true, acao: 'incluir_mpt', aviso: msg };
    }

    const modoRetif = MAPA_MODO_RETIFICAR[acaoId];
    if (!modoRetif) {
      throw new Error(`Ação de retificação desconhecida: ${acaoId}`);
    }

    abrirModalRetificar({
      idProcesso,
      modoInicial: modoRetif,
      client: pjeClientPadrao,
      shadowRoot: getShadow(),
      onConcluido: (resumo) => {
        void atualizarDomParcial(['cabecalho'], idProcesso, pjeClientPadrao);
        mostrarToast(resumo, { tipo: 'sucesso' });
      },
    });
    return { ok: true, acao: acaoId };
  }

  function construirCallbacksPipeline(): pipelineApi.CallbacksPipelineOndas {
    return {
      selecionarPdf: async (ctx) => {
        const res = await abrirModalAnexarPdf({
          titulo: ctx.tituloAcao,
          tipo: ctx.tipo,
          descricao: ctx.descricao,
          sigilo:
            typeof ctx.sigilo === 'boolean'
              ? ctx.sigilo
                ? 'sim'
                : 'nao'
              : ctx.sigilo,
          shadowRoot: getShadow(),
        });
        if (!res) return { cancelado: true };
        return {
          conteudoBase64: res.conteudoBase64,
          nomeArquivo: res.nomeArquivo,
          tamanho: res.tamanho,
          tipo: res.tipo || ctx.tipo || 'Certidão',
          descricao: res.descricao || ctx.descricao,
          sigilo: res.sigilo ?? ctx.sigilo,
        };
      },
      selecionarDestinatarios: async (partes, ctx) => {
        const lista = await abrirModalEscolherDestinatarios({
          partes,
          titulo: ctx.titulo || 'Escolher Destinatários',
          permitirEscolhaMeio: ctx.permitirEscolhaMeio,
          forcarCorreiosPadrao: ctx.forcarCorreiosPadrao,
          shadowRoot: getShadow(),
        });
        if (!lista) return null;
        return lista;
      },
      escolherModoModelo: async (titulo) => {
        const modo = await abrirModalEscolherModoModelo({
          titulo,
          shadowRoot: getShadow(),
        });
        if (!modo) return null;
        if (modo === 'anexar_final') return 'com_conclusao';
        return 'sem_conclusao';
      },
      executarRetificar: async (acaoRetif, idProcesso) =>
        executarRetificacaoDireta(acaoRetif, idProcesso),
      executarModulo: async (moduloId, idProcesso) => {
        const n = normalizarTexto(moduloId);
        if (n.includes('argos') && n.includes('poupa')) {
          await argosMod.executarArgosPoupa({ idProcesso, shadowRoot: getShadow() });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('argos')) {
          await argosMod.executarArgosNovo({ idProcesso, shadowRoot: getShadow() });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('infojud')) {
          infojudMod.abrirModalInfojud({ idProcesso, shadowRoot: getShadow() });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('check')) {
          await processoMod.executarCheckProcesso({ idProcesso, client: pjeClientPadrao });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('alvara')) {
          await alvaraMod.elaborarAlvaraNoPje({
            idProcesso,
            client: pjeClientPadrao,
            fecharModalPrincipal: getFecharModal(),
          });
          return { ok: true, acao: moduloId };
        }
        if (n.includes('hcalc') || n.includes('calculo')) {
          await hcalcMod.executarHcalcNoPje({ idProcesso, client: pjeClientPadrao });
          return { ok: true, acao: moduloId };
        }
        const mod = moduleRegistry.obter(moduloId);
        if (!mod) {
          throw new Error(`Módulo "${moduloId}" não encontrado para execução via vínculo.`);
        }
        await mod.executar({ idProcesso, origem: 'robo' });
        return { ok: true, acao: moduloId };
      },
    };
  }

  async function executarAcaoCatalogo(acao: AcaoBotaoItem, idProcesso: number): Promise<unknown> {
    if (acao.id in MAPA_MODO_RETIFICAR) {
      return executarRetificacaoDireta(acao.id, idProcesso);
    }

    const card = criarCardProgresso(`⚡ ${acao.nome}`, [
      { id: 'exec', rotulo: `Executando ${acao.categoria} via API...` },
    ]);
    card.setEtapa('exec', 'executando');

    try {
      const cfg: pipelineApi.ConfigAcaoPipeline = {
        id: acao.id,
        nm_botao: acao.nome,
        nome: acao.nome,
        acaoTipo: acao.categoria,
        abrirConferencia: acao.abrirConferencia,
        vinculo: acao.vinculo,
        ...acao.payload,
      };

      const res = await pipelineApi.executarPipelineOndas({
        idProcesso,
        categoria: acao.categoria,
        cfg,
        catalogo: getCatalogoPipeline(),
        client: pjeClientPadrao,
        ...construirCallbacksPipeline(),
      });

      const escoposDom = filtrarEscoposRefresh(res.escoposRefresh);

      if (res.temFecharPagina) {
        card.setEtapa('exec', 'concluido', 'Fechando aba...');
        card.finalizar(true, `✅ ${acao.nome} concluída.`);
        setTimeout(() => window.close(), 350);
        return res;
      }

      if (res.jaAtualizouTudo) {
        card.setEtapa('exec', 'concluido', 'Recarregando página...');
        card.finalizar(true, `✅ ${acao.nome} concluída.`);
        setTimeout(() => location.reload(), 300);
        return res;
      }

      if (escoposDom.length > 0) {
        void atualizarDomParcial(escoposDom, idProcesso, pjeClientPadrao);
      }

      if (res.urlConferenciaFinal) {
        abrirUrlSegura(res.urlConferenciaFinal, true);
        armarRefreshAoVoltarFoco(
          escoposDom.length > 0 ? escoposDom : ['timeline', 'cabecalho', 'tarefa'],
          idProcesso,
          pjeClientPadrao,
        );
      }

      const movsAdiados = res.movimentosAdiadosPosAssinatura ?? [];
      if (movsAdiados.length > 0) {
        card.setEtapa(
          'exec',
          'concluido',
          `Aguardando assinatura p/ "${movsAdiados.join(', ')}"`,
        );
        card.finalizar(
          true,
          `✅ ${acao.nome} elaborada — assine nas Minutas para mover para "${movsAdiados.join(', ')}".`,
        );
      } else {
        card.setEtapa('exec', 'concluido', `${res.resultados.length} passo(s)`);
        card.finalizar(true, `✅ ${acao.nome} concluída via API.`);
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      card.setEtapa('exec', 'erro', msg);
      card.finalizar(false, `❌ ${msg}`);
      throw err;
    }
  }

  async function executarAcaoPorId(acaoId: string, idProcesso: number): Promise<unknown> {
    const acao = getMapaAcoes().get(acaoId);
    if (!acao) throw new Error(`Ação "${acaoId}" não encontrada.`);
    return executarAcaoCatalogo(acao, idProcesso);
  }

  async function executarAcaoPorNomeOuChave(chave: string, idProcesso: number): Promise<unknown> {
    const catalogoPipeline = getCatalogoPipeline();
    const mapaAcoes = getMapaAcoes();

    // Parseia chave flexível: `tipoAcao|nome|modelo=...` ou `tipo|nome` ou `nome`
    const segmentos = chave.includes('|') ? chave.split('|') : ['', chave];
    const tipoVinculo = (segmentos[0] ?? '').trim();
    const modeloSeg = segmentos.find((s) => s.startsWith('modelo='));
    const modeloAlvo = modeloSeg ? modeloSeg.slice('modelo='.length).trim() : undefined;
    const nomeAlvo = segmentos
      .slice(1)
      .filter((s) => !s.startsWith('modelo='))
      .join('|')
      .trim() || chave.trim();

    // 1) Resolução independente de aba/categoria (por tipo operacional + modelo + nome em TODOS os botões)
    const grupoPlano: GrupoAcoes = {
      id: 'despacho',
      nome: '',
      icone: '',
      itens: [...mapaAcoes.values()],
    };
    const acaoFlex = pipelineApi.resolverAcaoCatalogoFlexivel([grupoPlano], {
      tipoAcao: tipoVinculo || undefined,
      nome: nomeAlvo || undefined,
      modelo: modeloAlvo,
      id: !chave.includes('|') && !chave.includes('::') ? chave.trim() : undefined,
    });
    if (acaoFlex) {
      return executarAcaoCatalogo(acaoFlex, idProcesso);
    }

    // 2) Fallback para vínculos especiais (ex.: 'Variados|Atualizar Página', 'Modulo|...')
    const passo = tipoVinculo
      ? pipelineApi.acharAcaoNoCatalogo(catalogoPipeline, tipoVinculo, nomeAlvo)
      : null;
    if (passo) {
      const acaoPorId =
        typeof passo.cfg.id === 'string' ? mapaAcoes.get(passo.cfg.id) : undefined;
      if (acaoPorId) {
        return executarAcaoCatalogo(acaoPorId, idProcesso);
      }
      return pipelineApi.executarPipelineOndas({
        idProcesso,
        categoria: passo.categoria,
        cfg: passo.cfg,
        catalogo: catalogoPipeline,
        client: pjeClientPadrao,
        ...construirCallbacksPipeline(),
      });
    }

    const alvoNorm = normalizarTexto(chave);
    for (const acao of mapaAcoes.values()) {
      if (normalizarTexto(acao.nome) === alvoNorm || normalizarTexto(acao.id) === alvoNorm) {
        return executarAcaoCatalogo(acao, idProcesso);
      }
    }

    throw new Error(`Ação "${chave}" não encontrada no catálogo.`);
  }

  async function executarCtrlClickComunicacao(
    acaoId: string,
    ctx: ContextoExecucao,
  ): Promise<void> {
    const mapaAcoes = getMapaAcoes();
    const acao = mapaAcoes.get(acaoId);
    if (!acao || !ctx.idProcesso) {
      mostrarToast('Abra um processo em /detalhe para usar Ctrl+Clique em comunicação.', {
        tipo: 'aviso',
      });
      return;
    }
    if (acao.categoria !== 'comunicacao') {
      await executarAcaoCatalogo(acao, ctx.idProcesso);
      return;
    }
    await abrirOuAdicionarCtrlComunicacao({
      acao: {
        id: acao.id,
        nome: acao.nome,
        cor: acao.cor,
        payload: acao.payload,
      },
      idProcesso: ctx.idProcesso,
      client: pjeClientPadrao,
      shadowRoot: getShadow(),
      onExecutarLote: async (itens) => {
        const card = criarCardProgresso(`📨 Lote Ctrl+Clique (${itens.length})`, [
          { id: 'lote', rotulo: 'Expedindo comunicações via API...' },
        ]);
        card.setEtapa('lote', 'executando');
        try {
          let urlConferenciaLote: string | null = null;
          for (const it of itens) {
            const ac = it.acao.id ? getMapaAcoes().get(it.acao.id) : undefined;
            if (!ac) continue;
            const cfg: pipelineApi.ConfigAcaoPipeline = {
              id: ac.id,
              nm_botao: ac.nome,
              nome: ac.nome,
              acaoTipo: ac.categoria,
              ...ac.payload,
              destinatariosPreSelecionados: it.destinatarios,
            };
            const resLote = await pipelineApi.executarPipelineOndas({
              idProcesso: ctx.idProcesso!,
              categoria: ac.categoria,
              cfg,
              catalogo: getCatalogoPipeline(),
              client: pjeClientPadrao,
              ...construirCallbacksPipeline(),
            });
            if (resLote.urlConferenciaFinal) {
              urlConferenciaLote = resLote.urlConferenciaFinal;
            }
          }
          if (urlConferenciaLote) {
            abrirUrlSegura(urlConferenciaLote, true);
            armarRefreshAoVoltarFoco(
              ['timeline', 'cabecalho', 'tarefa'],
              ctx.idProcesso!,
              pjeClientPadrao,
            );
          }
          await atualizarDomParcial(
            ['timeline', 'cabecalho', 'gigsAtividades'],
            ctx.idProcesso!,
            pjeClientPadrao,
          );
          card.setEtapa('lote', 'concluido', `${itens.length} ação(ões)`);
          card.finalizar(true, `✅ Lote Ctrl+Clique concluído (${itens.length}).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          card.setEtapa('lote', 'erro', msg);
          card.finalizar(false, `❌ ${msg}`);
          throw err;
        }
      },
    });
  }

  async function limparRascunhosProcesso(
    ctx: ContextoExecucao,
  ): Promise<'limpo' | 'cancelado_conclusao' | 'substituido' | 'ignorado'> {
    if (!ctx.idProcesso) {
      mostrarToast('Abra um processo em /detalhe para limpar rascunhos.', { tipo: 'aviso' });
      return 'ignorado';
    }

    let rascunhosAto: processoApi.TimelineItem[] = [];
    try {
      const rascunhos = await processoApi.listarRascunhosTimeline(ctx.idProcesso, pjeClientPadrao);
      rascunhosAto = rascunhos.filter((r) => processoApi.ehAtoJudicialRascunho(r));
    } catch {
      rascunhosAto = [];
    }

    if (rascunhosAto.length > 0 && getGruposAcoes) {
      const resumo = rascunhosAto.map((r) => {
        const tipo = String(r.tipo ?? 'Ato judicial').trim();
        const tit = String(r.titulo ?? '').trim();
        return tit && tit.toLowerCase() !== tipo.toLowerCase() ? `${tipo} (${tit})` : tipo;
      });
      const escolha = await abrirDialogSubstituirRascunhoAto({
        grupos: getGruposAcoes(),
        resumoRascunhos: resumo,
        shadowRoot: getShadow(),
      });

      if (escolha.tipo === 'fechar') {
        return 'ignorado';
      }

      if (escolha.tipo === 'cancelar_conclusao') {
        const resCancel = await variadosApi.cancelarConclusao(ctx.idProcesso, pjeClientPadrao);
        await processoApi.limparRascunhosTimeline(ctx.idProcesso, pjeClientPadrao).catch(() => undefined);
        pecApi.limparRascunhosLocaisAtoAgrupado(ctx.idProcesso);
        await atualizarDomParcial(['timeline', 'cabecalho', 'tarefa'], ctx.idProcesso, pjeClientPadrao);
        mostrarToast(
          `🚫 Conclusão cancelada (${resCancel.tarefaAtual || 'Análise'}).`,
          { tipo: 'sucesso', duracaoMs: 3200 },
        );
        return 'cancelado_conclusao';
      }

      // Substituição completa: quando a ação tem família de conclusão conhecida
      // (Despacho/Decisão/Sentença), só cancela/transita se a tarefa atual ainda não
      // for a elaboração correta. A movimentação acontece antes da limpeza do
      // rascunho e da gravação dos metadados.
      const tipoConclusao = inferirTipoConclusaoAcao(escolha.acao);
      const familiaEsperada = tipoConclusao ? familiaEsperadaConclusao(tipoConclusao) : null;
      const temFamiliaConclusao = familiaEsperada !== null;
      if (temFamiliaConclusao) {
        let tarefaAtual: Partial<Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>> | null = null;
        try {
          tarefaAtual = await obterTarefaMaisRecente(ctx.idProcesso, pjeClientPadrao);
        } catch {
          tarefaAtual = null;
        }
        if (tarefaConclusaoExigeAjuste(escolha.acao, tarefaAtual)) {
          await variadosApi.cancelarConclusao(ctx.idProcesso, pjeClientPadrao).catch(() => undefined);
          await concluirParaMinutar(ctx.idProcesso, tipoConclusao, pjeClientPadrao);
        }
      } else {
        await variadosApi.cancelarConclusao(ctx.idProcesso, pjeClientPadrao).catch(() => undefined);
      }
      await processoApi.limparRascunhosTimeline(ctx.idProcesso, pjeClientPadrao).catch(() => undefined);
      pecApi.limparRascunhosLocaisAtoAgrupado(ctx.idProcesso);
      if (temFamiliaConclusao) {
        // A exclusão do rascunho no PJe pode cancelar a conclusão automaticamente.
        // Reconfere a tarefa depois da limpeza e restaura a elaboração correta antes
        // de executar a ação e gravar os metadados.
        let tarefaDepoisLimpeza: Partial<Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>> | null = null;
        try {
          tarefaDepoisLimpeza = await obterTarefaMaisRecente(ctx.idProcesso, pjeClientPadrao);
        } catch {
          tarefaDepoisLimpeza = null;
        }
        if (tarefaConclusaoExigeAjuste(escolha.acao, tarefaDepoisLimpeza)) {
          await concluirParaMinutar(ctx.idProcesso, tipoConclusao, pjeClientPadrao);
        }
      }
      const payloadAcao = escolha.acao.payload ?? {};
      const payloadTipo = typeof payloadAcao.tipo === 'string' ? payloadAcao.tipo.trim() : '';
      const acaoParaExecutar: AcaoBotaoItem =
        temFamiliaConclusao && tipoConclusao && !payloadTipo
          ? { ...escolha.acao, payload: { ...payloadAcao, tipo: tipoConclusao } }
          : escolha.acao;
      await executarAcaoCatalogo(acaoParaExecutar, ctx.idProcesso);
      return 'substituido';
    }

    const res = await processoApi.limparRascunhosTimeline(ctx.idProcesso, pjeClientPadrao);
    pecApi.limparRascunhosLocaisAtoAgrupado(ctx.idProcesso);
    await atualizarDomParcial(['timeline'], ctx.idProcesso, pjeClientPadrao);
    const qtdFalhas = res.falhas.length;
    const qtdPreservados = res.preservados?.length ?? 0;
    const sufixoPreservados =
      qtdPreservados > 0
        ? ` (${qtdPreservados} ato(s) judicial(is) em Assinar preservado(s))`
        : '';
    const sufixoFalhas = qtdFalhas > 0 ? ` (${qtdFalhas} falha(s))` : '';
    mostrarToast(
      `🧹 ${res.removidos} rascunho(s) removido(s)${sufixoPreservados}${sufixoFalhas}.`,
      { tipo: qtdFalhas > 0 ? 'aviso' : 'sucesso', duracaoMs: 3200 },
    );
    return 'limpo';
  }

  return {
    executarRetificacaoDireta,
    construirCallbacksPipeline,
    executarAcaoCatalogo,
    executarAcaoPorId,
    executarAcaoPorNomeOuChave,
    executarCtrlClickComunicacao,
    limparRascunhosProcesso,
  };
}
