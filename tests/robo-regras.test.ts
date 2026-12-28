import { describe, expect, it, vi } from 'vitest';
import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { salvarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { CATALOGO_REFERENCIA, criarCatalogoReferencia } from './fixtures/catalogo-referencia';
import {
  criarConfigBotaoParaSlot,
  definirVinculoSlot,
  resolverSlotModulo,
  salvarVinculosModulos,
} from '@/core/config/vinculos-modulos';
import { encontrarBotaoGravacaoNoCatalogo, juntarResultadoCartaViaApi } from '@/modules/aud';
import { resolverChaveAcaoRobo } from '@/app/executor-acoes';
import { resolverAcaoCatalogoFlexivel } from '@/pje-api/pipeline';
import { finalizarPericiaPorPerito } from '@/pje-api/pericias';
import {
  avaliarManifestacoesLaudoCompletas,
  parteHabilitadaLaudo,
} from '@/robo/peticao/manifestacoes-laudo';
import {
  avaliarQuorumPartesAposMarco,
  calcularDiasDesdeDocumento,
  chaveQuorumPartes,
  textoEhDespachoIndicacaoMeios,
} from '@/robo/peticao/contexto-processual';
import {
  diagnosticarNucleosDescricao,
  selecionarRegraComRoteadorDescricao,
} from '@/robo/peticao/roteador-descricao';
import { extrairPesquisasPedidas } from '@/robo/peticao/auditoria-pesquisas';
import { PjeApiClient } from '@/core/http/pje-client';
import { ModuleRegistry } from '@/core/registry/modules';
import {
  avaliarContrarrazoesProntaRemessa,
  carregarRegrasPeticaoUsuario,
  classificarDecisaoAdmissibilidadeRo,
  ehRegraSomenteApagarPeticao,
  papelExecucaoGrupoPeticao,
} from '@/robo/peticao/coletor-executor';
import {
  CAMPOS_ALVO,
  CHAVE_REGRAS_EXTRAS,
  CHAVE_REGRAS_EXTRAS_LEGADA,
  ExecutorPecDom,
  GRUPOS_PETICAO,
  REGRAS_PRONTAS_PETICAO,
  acharLembreteDom,
  analisarTriagemInicial,
  analisePrecisaMeta,
  assinarRascunhosDetectados,
  atualizarListaEscaninhoPreservandoFiltros,
  avaliarAnalise,
  avaliarGrupoPeticao,
  avaliarRegrasPeticao,
  bucketDe,
  buscarProcessosConhecimentoComChips,
  calcularLimitesRito,
  candidatosPorParte,
  carregarRegrasExtras,
  classificarBucketTriagem,
  classificarForoCep,
  classificarPassivo,
  decidirCitacaoTriagem,
  decidirDomicilio,
  descreverAnalise,
  detectarEhPerito,
  diaSemanaPython,
  escolherPec,
  ehRegraTriagemLegada,
  executarDomicilio,
  executarLoteDomicilio,
  executarReconhecerRascunhoTimeline,
  executarRegrasAoAbrir,
  extrairNomeAssinante,
  extrairPoloPeticao,
  filtrarRascunhosAssinaveis,
  formatarRelatorioTriagem,
  limparMandadosDoProcessoNoEscaninho,
  limparPeticoesDoProcessoNoEscaninho,
  montarAlvos,
  montarConteudoGigs,
  montarConteudoLembrete,
  oTextoCasaRegex,
  oTextoContemProximoDe,
  oTextoNaoContemProximoDe,
  pontuarExpediente,
  processoEstaEmTriagemInicial,
  registrarRotinasRobo,
  resetarExecucaoAuto,
  salvarRegrasExtras,
  temAtaAudiencia,
  verificarVinculosRegraPeticao,
} from '@/robo';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// 1. DOMICÍLIO ELETRÔNICO (Regras puras + Rotina API-first com fetchFn mock)
// ══════════════════════════════════════════════════════════════════════════════

describe('Robô — Domicílio Eletrônico (regras puras)', () => {
  it('classifica bucket, ata de audiência e dia da semana corretamente', () => {
    expect(bucketDe(false, false)).toBe('bucket1');
    expect(bucketDe(true, true)).toBe('bucket1');
    expect(bucketDe(true, false)).toBe('bucket2');

    expect(temAtaAudiencia([{ tipo: 'Ata da Audiência', titulo: 'Inicial' }])).toBe(true);
    expect(temAtaAudiencia([{ tipo: 'Despacho', titulo: 'Cite-se' }])).toBe(false);

    // 2025-05-05 = segunda (0), 2025-05-07 = quarta (2), 2025-05-09 = sexta (4)
    expect(diaSemanaPython('2025-05-05T10:00:00')).toBe(0);
    expect(diaSemanaPython('07/05/2025')).toBe(2);
    expect(diaSemanaPython('2025-05-09')).toBe(4);
  });

  it('filtra passivo (PJDP e com advogado), pontua expedientes e monta alvos', () => {
    const passivo = classificarPassivo({
      PASSIVO: [
        { nome: 'Empresa Alfa Ltda', representantes: [] },
        { nome: 'Empresa Beta SA', representantes: [{ nome: 'Advogado Exemplo' }] },
        { nome: 'Autarquia Municipal Exemplo', procuradoria: { id: 10 }, representantes: [] },
      ],
    });
    expect(passivo.pjdp).toEqual(['Autarquia Municipal Exemplo']);
    expect(passivo.comAdvogado).toEqual(['Empresa Beta SA']);

    const expedientes = [
      {
        id: 10,
        idDocumento: 101,
        idProcessoExpediente: 501,
        meioExpedienteEnum: 'DOMICILIO_ELETRONICO',
        nomePessoaParte: 'Empresa Alfa Ltda',
        cienciaViaSistema: true,
        tipoExpediente: 'Intimação',
      },
      {
        id: 11,
        idDocumento: 102,
        idProcessoExpediente: 502,
        meioExpedienteEnum: 'DOMICILIO_ELETRONICO',
        nomePessoaParte: 'Empresa Alfa Ltda',
        dataCiencia: null,
        tipoExpediente: 'Notificação Inicial',
      },
      {
        id: 12,
        idDocumento: 103,
        meioExpedienteEnum: 'DOMICILIO_ELETRONICO',
        nomePessoaParte: 'Empresa Beta SA',
        dataCiencia: null,
        tipoExpediente: 'Notificação',
      },
      {
        id: 13,
        idDocumento: 104,
        meioExpedienteEnum: 'CORREIOS',
        nomePessoaParte: 'Empresa Gama Ltda',
        dataCiencia: null,
      },
    ];

    const porParte = candidatosPorParte(expedientes, passivo);
    expect([...porParte.keys()]).toEqual(['Empresa Alfa Ltda']);

    const docs = new Map([
      [101, { id: 101, titulo: 'Intimação simples', idUnicoDocumento: null }],
      [102, { id: 102, titulo: 'Notificação Inicial', idUnicoDocumento: 'abc1234' }],
    ]);

    expect(pontuarExpediente(expedientes[1]!, docs.get(102))).toEqual([300, 50, 11]);
    const alvos = montarAlvos(porParte, docs);
    expect(alvos).toHaveLength(1);
    expect(alvos[0]?.id_unico_documento).toBe('abc1234');
    expect(montarConteudoLembrete(alvos)).toContain('Empresa Alfa Ltda - abc1234');
    expect(montarConteudoGigs(alvos)).toContain('- Empresa Alfa Ltda (id abc1234)');
  });

  it('decide os 4 fluxos (d0_ata, d1_sem_alvo, d2_lembrete, d3_citar) e modelos PEC AR por rito/dia', () => {
    const alvo = [
      {
        empresa: 'Empresa Alfa Ltda',
        id_unico_documento: 'doc999',
        titulo_documento: 'Notificação',
      },
    ];

    // d0_ata (ignorar vs remover_chips)
    const d0Ignorar = decidirDomicilio({ temAta: true, alvos: alvo });
    expect(d0Ignorar.fluxo).toBe('d0_ata');
    expect(d0Ignorar.passos).toHaveLength(0);

    const d0Chips = decidirDomicilio({ temAta: true, alvos: alvo }, { acaoAta: 'remover_chips' });
    expect(d0Chips.fluxo).toBe('d0_ata');
    expect(d0Chips.passos[0]?.tipo).toBe('chips');

    // d1_sem_alvo
    const d1 = decidirDomicilio({ temAta: false, alvos: [], pjdp: ['Autarquia Exemplo'] });
    expect(d1.fluxo).toBe('d1_sem_alvo');
    expect(d1.motivo).toContain('PJDP');

    // d2_lembrete
    expect(acharLembreteDom([{ titulo: 'DomElet', textoPostit: 'teste' }])).not.toBeNull();
    const d2 = decidirDomicilio({
      temAta: false,
      alvos: alvo,
      pjdp: ['Autarquia Exemplo'],
      lembreteExiste: true,
    });
    expect(d2.fluxo).toBe('d2_lembrete');
    expect(d2.passos.map((p) => p.tipo)).toEqual(['chips', 'comentario']);
    expect(d2.passos[1]).toEqual({ tipo: 'comentario', texto: 'DOM com PJDP detectado' });

    // d3_citar (segunda-feira + ATSum -> pec_arsumv; quarta-feira + ATOrd -> pec_arord)
    expect(escolherPec('ATSum', 0)).toBe('pec_arsumv');
    expect(escolherPec('ATOrd', 4)).toBe('pec_arordv');
    expect(escolherPec('ATSum', 2)).toBe('pec_arsum');
    expect(escolherPec('ATOrd', 3)).toBe('pec_arord');

    const d3 = decidirDomicilio({
      temAta: false,
      alvos: alvo,
      lembreteExiste: false,
      tipoProcesso: 'ATSum',
      diaSemana: 0,
    });
    expect(d3.fluxo).toBe('d3_citar');
    expect(d3.passos.map((p) => p.tipo)).toEqual(['chips', 'comentario', 'lembrete', 'pec']);
    const passoPec = d3.passos.find((p) => p.tipo === 'pec');
    expect(passoPec).toMatchObject({ tipo: 'pec', chave: 'pec_arsumv', diaDesc: 'segunda-feira' });
  });
});

describe('Robô — Domicílio Eletrônico (rotina API com fetchFn mock)', () => {
  function criarMockDomClient(chamadas: Array<{ method: string; url: string; body?: unknown }>) {
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      chamadas.push({ method, url, body });

      if (url.includes('/agrupamentotarefas/processos/todos')) {
        return jsonResponse([
          { id: 123456, numeroProcesso: '0000001-00.2025.5.02.0001' },
          { id: 654321, numeroProcesso: '0000002-00.2025.5.02.0001' },
        ]);
      }
      if (url.includes('/etiquetas/etiquetasprocessos')) {
        return jsonResponse([
          { idProcesso: 123456, etiquetas: [{ id: 274 }] },
          { idProcesso: 654321, etiquetas: [{ id: 999 }] },
        ]);
      }
      if (url.includes('/processos/123456/etiquetas/274') && method === 'DELETE') {
        return jsonResponse(null, 204);
      }
      if (url.includes('/processos/123456/etiquetas')) {
        return jsonResponse([
          { id: 274, nome: 'Domicilio Eletronico - Ciencia Automatica' },
        ]);
      }
      if (url.includes('/processos/id/123456/timeline')) {
        return jsonResponse([{ tipo: 'Despacho', titulo: 'Notifique-se' }]);
      }
      if (url.includes('/processos/id/123456/expedientes')) {
        return jsonResponse([
          {
            id: 77,
            idDocumento: 888,
            idProcessoExpediente: 999,
            meioExpedienteEnum: 'DOMICILIO_ELETRONICO',
            nomePessoaParte: 'Empresa Alfa Ltda',
            dataCiencia: null,
            tipoExpediente: 'Notificação Inicial',
          },
        ]);
      }
      if (url.includes('/processos/id/123456/partes')) {
        return jsonResponse({
          PASSIVO: [{ nome: 'Empresa Alfa Ltda', representantes: [] }],
        });
      }
      if (url.includes('/processos/id/123456/documentos/id/888')) {
        return jsonResponse({
          id: 888,
          titulo: 'Notificação Inicial',
          idUnicoDocumento: 'uid777',
        });
      }
      if (url.includes('/processos/id/123456/audiencias')) {
        return jsonResponse([{ status: 'Designada', dataInicio: '2025-05-05T10:00:00' }]);
      }
      if (url.includes('/processos/id/123456/postits/') && method === 'GET') {
        return jsonResponse([]);
      }
      if (url.includes('/processos/id/123456/postits/') && method === 'POST') {
        return jsonResponse({ id: 42, titulo: body.titulo, textoPostit: body.textoPostit });
      }
      if (url.includes('/pje-gigs-api/api/comentario') && method === 'POST') {
        return jsonResponse({ id: 55 });
      }
      if (url.endsWith('/processos/id/123456')) {
        return jsonResponse({
          id: 123456,
          orgaoJulgador: { id: 10 },
          classeJudicial: { sigla: 'ATSum' },
        });
      }
      return jsonResponse({});
    };

    return new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn,
      getCookieString: () => 'Xsrf-Token=token-ficticio',
    });
  }

  it('executa d3_citar completo via API (chips, comentário GIGS, post-it e PEC delegada)', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];
    const client = criarMockDomClient(chamadas);
    const pecSpy = vi.fn<ExecutorPecDom>(async () => ({ ok: true }));

    const res = await executarDomicilio(123456, { executarPec: pecSpy }, client);

    expect(res.ok).toBe(true);
    expect(res.executada).toBe(true);
    expect(res.fluxo).toBe('d3_citar');
    expect(pecSpy).toHaveBeenCalledTimes(1);
    expect(pecSpy.mock.calls[0]?.[0]?.chave).toBe('pec_arsumv');

    expect(chamadas.some((c) => c.method === 'DELETE' && c.url.includes('/etiquetas/274'))).toBe(true);
    expect(chamadas.some((c) => c.method === 'POST' && c.url.includes('/pje-gigs-api/api/comentario'))).toBe(true);
    expect(chamadas.some((c) => c.method === 'POST' && c.url.includes('/postits/'))).toBe(true);
  });

  it('em modo simulação não envia nenhuma mutação HTTP', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];
    const client = criarMockDomClient(chamadas);

    const res = await executarDomicilio(123456, { simular: true }, client);
    expect(res.ok).toBe(true);
    expect(res.simulado).toBe(true);
    expect(res.executada).toBe(false);
    expect(res.fluxo).toBe('d3_citar');
    expect(chamadas.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  it('busca processos em Conhecimento filtrados por chips DOM e executa lote', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];
    const client = criarMockDomClient(chamadas);

    const encontrados = await buscarProcessosConhecimentoComChips([274, 275, 302], {}, client);
    expect(encontrados.map((p) => p.id)).toEqual([123456]);

    const lote = await executarLoteDomicilio({ simular: true }, client);
    expect(lote.ok).toBe(true);
    expect(lote.total).toBe(1);
    expect(lote.itens[0]?.fluxo).toBe('d3_citar');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 2. PETIÇÃO (Operadores, assinante, combinadores e 5 grupos)
// ══════════════════════════════════════════════════════════════════════════════

describe('Robô — Petição (motor de regras e 5 grupos)', () => {
  it('avalia operador contem_proximo, nao_contem_proximo e regex respeitando distância e acentos', () => {
    const texto = 'Requer a juntada do COMPROVANTE bancário de pagamento da guia judicial em anexo.';
    expect(oTextoContemProximoDe(texto, 'comprovante', 'pagamento', 25)).toBe(true);
    expect(oTextoContemProximoDe(texto, 'comprovante', 'pagamento', 5)).toBe(false);
    expect(oTextoNaoContemProximoDe(texto, 'comprovante', 'pagamento', 5)).toBe(true);
    expect(oTextoCasaRegex(texto, 'comprovante|deposito|guia')).toBe(true);
  });

  it('extrai o nome do assinante pelo rodapé (multilinha e inline)', () => {
    const pdfMultilinha = [
      'EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DO TRABALHO',
      'Requer habilitação nos autos.',
      'Documento assinado eletronicamente por Fulano Exemplo da Silva.',
    ].join('\n');
    expect(extrairNomeAssinante(pdfMultilinha)).toBe('Fulano Exemplo da Silva');

    const pdfInline = 'Texto único... Documento assinado eletronicamente por Beltrano Teste, em 01/05/2025';
    expect(extrairNomeAssinante(pdfInline)).toBe('Beltrano Teste');
  });

  it('suporta combinadores E/OU aninhados, metadados necessários e descrição legível', () => {
    const bloco = {
      combinador: 'E' as const,
      condicoes: [
        { campo: 'fase' as const, op: 'contem' as const, valor: 'conhecimento' },
        {
          combinador: 'OU' as const,
          condicoes: [
            { campo: 'partes_qtd_reus' as const, op: 'gte' as const, valor: '2' },
            { campo: 'tl_existe_doc' as const, op: 'contem_todos' as const, valor: 'ata; audiencia' },
          ],
        },
      ],
    };

    const meta = analisePrecisaMeta(bloco);
    expect(meta.fase).toBe(true);
    expect(meta.partes).toBe(true);
    expect(meta.timeline).toBe(true);
    expect(descreverAnalise(bloco)).toContain(' OU ');

    expect(
      avaliarAnalise(
        {
          fase: 'Conhecimento',
          partes: { reus: [{}, {}] },
          timelineDocs: [],
        },
        bloco,
      ),
    ).toBe(true);
  });

  it('todas as regras prontas de petição possuem tooltip claro e sucinto e herdam do catálogo ao carregar storage antigo', () => {
    const semTooltip = REGRAS_PRONTAS_PETICAO.filter(
      (r) => typeof r.tooltip !== 'string' || r.tooltip.trim().length < 15,
    ).map((r) => r.id);
    expect(semTooltip).toEqual([]);

    const primeira = REGRAS_PRONTAS_PETICAO[0];
    if (!primeira) throw new Error('REGRAS_PRONTAS_PETICAO vazio');
    globalThis.localStorage?.setItem(
      'pjeactions_robo_peticao_regras_v1',
      JSON.stringify([
        {
          id: primeira.id,
          grupo: primeira.grupo,
          nome: primeira.nome,
          ativa: true,
          analise: primeira.analise,
          acoes: primeira.acoes,
        },
      ]),
    );
    try {
      const carregadas = carregarRegrasPeticaoUsuario();
      const encontrada = carregadas.find((r) => r.id === primeira.id);
      expect(encontrada?.tooltip).toBe(primeira.tooltip);
    } finally {
      globalThis.localStorage?.removeItem('pjeactions_robo_peticao_regras_v1');
    }
  });

  it('unifica pericias, recurso, diretos e analise sob execucao_direta no motor, separando apenas regras somente-apagar', () => {
    expect(papelExecucaoGrupoPeticao('pericias')).toBe('execucao_direta');
    expect(papelExecucaoGrupoPeticao('recurso')).toBe('execucao_direta');
    expect(papelExecucaoGrupoPeticao('diretos')).toBe('execucao_direta');
    expect(papelExecucaoGrupoPeticao('analise')).toBe('execucao_direta');
    expect(papelExecucaoGrupoPeticao('personalizada')).toBe('execucao_direta');
    expect(papelExecucaoGrupoPeticao('apagar')).toBe('apagar');

    const regraApagarGrupo = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_apagar_contestacao_conhec');
    const regraQuesitosApagar = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_quesitos_apagar');
    const regraPericia = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_pericia_laudo');
    const regraEmbDecl = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_rec_emb_decl');

    if (!regraApagarGrupo || !regraQuesitosApagar || !regraPericia || !regraEmbDecl) {
      throw new Error('Regras de referência não encontradas no catálogo');
    }
    expect(ehRegraSomenteApagarPeticao(regraApagarGrupo)).toBe(true);
    expect(ehRegraSomenteApagarPeticao(regraQuesitosApagar)).toBe(true);
    expect(ehRegraSomenteApagarPeticao(regraPericia)).toBe(false);
    expect(ehRegraSomenteApagarPeticao(regraEmbDecl)).toBe(false);
  });

  it('casa regras em cada um dos 5 grupos (Apagar, Perícias, Recurso, Diretos, Análise)', () => {
    expect(GRUPOS_PETICAO.map((g) => g.id)).toEqual(['apagar', 'pericias', 'recurso', 'diretos', 'analise']);

    // Grupo 1: Apagar (separado sem criar GIGS por enquanto)
    const rApagar = avaliarGrupoPeticao('apagar', {
      fase: 'Conhecimento',
      tipo: 'Contestação',
    });
    expect(rApagar.casou).toBe(true);
    expect(rApagar.regra?.id).toBe('pet_apagar_contestacao_conhec');
    expect(rApagar.acoes).toEqual([]);

    // Grupo 2: Perícias
    const rPericia = avaliarGrupoPeticao('pericias', {
      ehPerito: true,
      tipo: 'Indicação de data',
    });
    expect(rPericia.casou).toBe(true);
    expect(rPericia.regra?.id).toBe('pet_pericia_data');
    expect(rPericia.acoes.map((a) => a.nome)).toEqual(['Aud -1', 'Data Pericia']);

    // Grupo 3: Recurso — Agravo de Petição IDPJ (Execução + sentença com contexto de IDPJ no cabeçalho) vs Sentença geral vs Interlocutória
    const rAgpIdpj = avaliarGrupoPeticao('recurso', {
      fase: 'Execução',
      tipo: 'Agravo de Petição',
      ultimoAtoJudicial: { tipo: 'Sentença' },
      textosAtosJudiciais: {
        sentenca: [
          'RELATÓRIO\nIncidente de Desconsideração da Personalidade Jurídica instaurado em face da executada. Julgo procedente o pedido.',
        ],
      },
    });
    expect(rAgpIdpj.casou).toBe(true);
    expect(rAgpIdpj.regra?.id).toBe('pet_rec_agp_idpj');
    expect(rAgpIdpj.acoes[0]?.id).toBe('mod_despacho_agp_idpj');
    expect(rAgpIdpj.acoes[0]?.nome).toBe('AGP IDPJ (em idpj)');

    // Menção tardia a desconsideração fora do cabeçalho (> 2000 chars) não dispara AGP IDPJ, cai em AGP geral
    const rAgpSentGeral = avaliarGrupoPeticao('recurso', {
      fase: 'Execução',
      tipo: 'Agravo de Petição',
      ultimoAtoJudicial: { tipo: 'Sentença' },
      textosAtosJudiciais: {
        sentenca: [`Vistos. Embargos à execução. ${'a'.repeat(2200)} incidente de desconsideração da personalidade jurídica.`],
      },
    });
    expect(rAgpSentGeral.casou).toBe(true);
    expect(rAgpSentGeral.regra?.id).toBe('pet_rec_agp_sentenca');
    expect(rAgpSentGeral.acoes[0]?.nome).toBe('AGP');

    const rAgpInterloc = avaliarGrupoPeticao('recurso', {
      tipo: 'Agravo de Petição',
      ultimoAtoJudicial: { tipo: 'Decisão Interlocutória' },
    });
    expect(rAgpInterloc.casou).toBe(true);
    expect(rAgpInterloc.regra?.id).toBe('pet_rec_agp_interloc');
    expect(rAgpInterloc.acoes[0]?.nome).toBe('AGP Interloc');

    // Grupo 4: Diretos — Habilitação com advogado diverso + exclusão (extraindo assinante do rodapé)
    const rHab = avaliarGrupoPeticao('diretos', {
      tipo: 'Habilitação',
      texto: 'Requer habilitação e exclusão do antigo patrono.\nDocumento assinado eletronicamente por Novo Advogado Ficticio',
      partes: {
        advogados: ['Antigo Advogado Ficticio'],
      },
    });
    expect(rHab.casou).toBe(true);
    expect(rHab.regra?.id).toBe('pet_dir_hab_div_excl');
    expect(rHab.acoes[0]?.nome).toBe('Hab Div+Excl');

    // Grupo 4: Diretos — Habilitação elegível a Interesse CEJUSC (0000001-00.2025.5.02.0001)
    const rHabCejusc = avaliarGrupoPeticao('diretos', {
      tipo: 'Solicitação de Habilitação',
      fase: 'Conhecimento',
      texto: 'Requer a regular habilitação nos autos.',
      partes: {
        todosReusTemAdvogado: true,
        advogados: ['Mayara Franca Leite', 'Roberto Massao Yamamoto'],
      },
      timelineDocs: [
        { tipo: 'Despacho', titulo: 'Despacho' },
        { tipo: 'Petição Inicial', titulo: 'Petição Inicial' },
      ],
      audienciaDesignadaDias: 47,
    });
    expect(rHabCejusc.casou).toBe(true);
    expect(rHabCejusc.regra?.id).toBe('pet_dir_hab_cejusc');
    expect(rHabCejusc.acoes.map((a) => a.nome)).toEqual([
      'Interesse CEJUSC',
      'Limpar DOM (se passivo c/ adv)',
    ]);

    // Habilitação elegível a CEJUSC + advogado diverso + exclusão -> acumula GIGS e Interesse CEJUSC
    const rHabDivExclCejusc = avaliarGrupoPeticao('diretos', {
      tipo: 'Solicitação de Habilitação',
      fase: 'Conhecimento',
      texto: 'Requer habilitação e exclusão.\nDocumento assinado eletronicamente por Novo Advogado',
      partes: {
        todosReusTemAdvogado: true,
        advogados: ['Antigo Advogado'],
      },
      timelineDocs: [{ tipo: 'Despacho', titulo: 'Despacho' }],
      audienciaDesignadaDias: 35,
    });
    expect(rHabDivExclCejusc.casou).toBe(true);
    expect(rHabDivExclCejusc.regra?.id).toBe('pet_dir_hab_div_excl_cejusc');
    expect(rHabDivExclCejusc.acoes.map((a) => a.nome)).toEqual([
      'Hab Div+Excl',
      'Interesse CEJUSC',
      'Limpar DOM (se passivo c/ adv)',
    ]);

    // Bloqueios de CEJUSC: audiência < 30d, com ata, com despacho CEJUSC anterior, ou sem todos réus com adv
    const baseCejusc = {
      tipo: 'Solicitação de Habilitação',
      fase: 'Conhecimento',
      texto: 'Requer habilitação.',
      partes: { todosReusTemAdvogado: true, advogados: ['Adv A'] },
      timelineDocs: [{ tipo: 'Despacho', titulo: 'Despacho' }],
      audienciaDesignadaDias: 45,
    };
    expect(avaliarGrupoPeticao('diretos', { ...baseCejusc, audienciaDesignadaDias: 29 }).regra?.id).toBe('pet_dir_hab_dom');
    expect(
      avaliarGrupoPeticao('diretos', {
        ...baseCejusc,
        timelineDocs: [{ tipo: 'Ata da Audiência', titulo: 'Ata da Audiência' }],
      }).regra?.id,
    ).toBe('pet_dir_hab_dom');
    expect(
      avaliarGrupoPeticao('diretos', {
        ...baseCejusc,
        timelineDocs: [{ tipo: 'Despacho', titulo: 'Interesse CEJUSC' }],
      }).regra?.id,
    ).toBe('pet_dir_hab_dom');
    expect(
      avaliarGrupoPeticao('diretos', {
        ...baseCejusc,
        partes: { todosReusTemAdvogado: false, advogados: ['Adv A'] },
      }).regra?.id,
    ).toBe('pet_dir_hab_dom');

    // Grupo 5: Padrão Análise — Conv Triplo (CCS + CENSEC + INFOJUD)
    const rAnalise = avaliarRegrasPeticao(
      {
        fase: 'Execução',
        texto: 'Requer pesquisa nos sistemas CCS, CENSEC e INFOJUD para localização patrimonial.',
      },
      { grupo: 'analise' },
    );
    expect(rAnalise.casou).toBe(true);
    expect(rAnalise.regra?.id).toBe('pet_analise_conv_triplo');
    expect(rAnalise.acoes.map((a) => a.id)).toEqual(['mod_auditoria_pesquisas_patrimoniais']);

    // Comprovação de protocolo de ofício comum (DETRAN) com ressalva de CENSEC já deferido (0000001-00.2025.5.02.0001)
    const rProtocoloOficioComum = avaliarRegrasPeticao(
      {
        fase: 'Execução',
        polo: 'ativo',
        tipo: 'Manifestação',
        texto:
          'Em cumprimento à determinação judicial, a Exequente providenciou o encaminhamento do ofício de ID 3e7be13 ao DETRAN/SP, conforme recibo eletrônico de protocolo nº 0131622897, ora anexado. ' +
          'Diante do exposto, requer a juntada do comprovante de protocolo, dando-se por cumprida a determinação de encaminhamento do ofício, bem como que se aguarde a resposta do DETRAN/SP, ' +
          'sem prejuízo do regular cumprimento das pesquisas patrimoniais junto aos convênios SERPJUD (ONR) e CENSEC, já deferidas no despacho de ID 6e2968d.',
      },
      { grupo: 'analise' },
    );
    expect(rProtocoloOficioComum.casou).toBe(true);
    expect(rProtocoloOficioComum.regra?.id).toBe('pet_analise_oficio_protocolo_aguardar');
    expect(rProtocoloOficioComum.acoes.map((a) => a.id)).toEqual(['mod_despacho_ag_oficio30']);

    // Aditamento da Petição Inicial em Conhecimento sem reclamada com advogado (0000001-00.2025.5.02.0001) -> ato_inicialsub ('aditamento - a')
    const rAditSemAdv = avaliarGrupoPeticao('diretos', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Aditamento da Petição Inicial',
      partes: { reuTemAdvogado: false },
    });
    expect(rAditSemAdv.casou).toBe(true);
    expect(rAditSemAdv.regra?.id).toBe('pet_dir_aditamento_sem_adv');
    expect(rAditSemAdv.acoes.map((a) => a.id)).toEqual(['mod_despacho_inicialsub']);

    // Aditamento em Conhecimento COM reclamada com advogado -> Recebe Aditam
    const rAditComAdv = avaliarGrupoPeticao('diretos', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Aditamento da Petição Inicial',
      partes: { reuTemAdvogado: true },
    });
    expect(rAditComAdv.casou).toBe(true);
    expect(rAditComAdv.regra?.id).toBe('pet_dir_aditamento');
    expect(rAditComAdv.acoes.map((a) => a.nome)).toEqual(['Recebe Aditam']);

    // Fallback textual de aditamento sem reclamada com advogado
    const rAditTextoSemAdv = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto: 'Vem apresentar aditamento à petição inicial com notícia de fato superveniente.',
      partes: { reuTemAdvogado: false },
    });
    expect(rAditTextoSemAdv.casou).toBe(true);
    expect(rAditTextoSemAdv.regra?.id).toBe('pet_analise_aditamento_sem_adv');
    expect(rAditTextoSemAdv.acoes.map((a) => a.id)).toEqual(['mod_despacho_inicialsub']);
  });

  it('suporta o campo polo (direto, tipoPolo e timelineDocs) com retrocompatibilidade', async () => {
    expect(CAMPOS_ALVO.some((c) => c.value === 'polo')).toBe(true);
    expect(extrairPoloPeticao({ polo: 'ativo' })).toBe('ativo');
    expect(extrairPoloPeticao({ tipoPolo: 'P' })).toBe('passivo');
    expect(
      extrairPoloPeticao({
        tipo: 'Recurso Ordinário',
        timelineDocs: [{ tipo: 'Recurso Ordinário', tipoPolo: 'PASSIVO' }],
      }),
    ).toBe('passivo');
    expect(extrairPoloPeticao({ tipo: 'Manifestação' })).toBe('');

    const registry = new ModuleRegistry();
    registrarRotinasRobo(registry, {
      coletarContextoPeticao: async () => ({
        tipo: 'Recurso Ordinário',
        fase: 'Conhecimento',
        timelineDocs: [{ tipo: 'Recurso Ordinário', tipoPolo: 'PASSIVO' }],
      }),
      grupoPeticao: 'recurso',
    });
    const mod = registry.obter('robo_peticao')!;
    const res = (await mod.executar({ idProcesso: 123, origem: 'robo' })) as { casou: boolean; regra: { id: string } | null };
    expect(res.casou).toBe(true);
    expect(res.regra?.id).toBe('pet_rec_ro_rda');
  });

  it('cobre novas regras de Perícias (exames antes de geral e esclarecimentos encerra instrução)', () => {
    const rExames = avaliarGrupoPeticao('pericias', {
      ehPerito: true,
      tipo: 'Manifestação',
      texto: 'Solicito que a reclamante apresente exames complementares e prontuário para que possa concluir o laudo.',
    });
    expect(rExames.casou).toBe(true);
    expect(rExames.regra?.id).toBe('pet_pericia_exames');
    expect(rExames.acoes.map((a) => a.nome)).toEqual(['Exames Perito']);

    const rEsclJulg = avaliarGrupoPeticao('pericias', {
      ehPerito: true,
      tipo: 'Esclarecimentos',
      fase: 'Conhecimento',
      audienciaDesignadaTipo: 'Julgamento',
    });
    expect(rEsclJulg.casou).toBe(true);
    expect(rEsclJulg.regra?.id).toBe('pet_pericia_escl_encerra');
    expect(rEsclJulg.acoes.map((a) => a.nome)).toEqual(['Escl Encerra']);
    expect(rEsclJulg.acoes[0]?.modelo).toBe('encerrada a i');

    const rEsclEncerramento = avaliarGrupoPeticao('pericias', {
      ehPerito: true,
      tipo: 'Esclarecimentos',
      fase: 'Conhecimento',
      audienciaDesignadaTipo: 'Encerramento da Instrução',
    });
    expect(rEsclEncerramento.casou).toBe(true);
    expect(rEsclEncerramento.regra?.id).toBe('pet_pericia_escl_encerra');

    for (const aud of ['Una - Rito Ordinário', 'Sumaríssimo', 'Instrução', '']) {
      const rEsclNormal = avaliarGrupoPeticao('pericias', {
        ehPerito: true,
        tipo: 'Esclarecimentos',
        fase: 'Conhecimento',
        audienciaDesignadaTipo: aud,
      });
      expect(rEsclNormal.casou).toBe(true);
      expect(rEsclNormal.regra?.id).toBe('pet_pericia_escl');
    }
  });

  it('cobre novas regras de Recurso (RO por polo e Embargos à Execução) e Diretos', () => {
    const rRoRte = avaliarGrupoPeticao('recurso', {
      tipo: 'Recurso Ordinário',
      fase: 'Conhecimento',
      polo: 'ativo',
    });
    expect(rRoRte.regra?.id).toBe('pet_rec_ro_rte');
    expect(rRoRte.acoes.map((a) => a.nome)).toEqual(['RO Rte']);

    const rRoRda = avaliarGrupoPeticao('recurso', {
      tipo: 'Recurso Ordinário',
      fase: 'Conhecimento',
      polo: 'passivo',
    });
    expect(rRoRda.regra?.id).toBe('pet_rec_ro_rda');
    expect(rRoRda.acoes.map((a) => a.nome)).toEqual(['RO Rda']);

    const rEmbExec = avaliarGrupoPeticao('recurso', {
      tipo: 'Embargos à Execução',
      fase: 'Execução',
    });
    expect(rEmbExec.regra?.id).toBe('pet_rec_emb_exec');
    expect(rEmbExec.acoes.map((a) => a.nome)).toEqual(['Defesa EmbExec']);

    const rCalcPassivo = avaliarGrupoPeticao('diretos', {
      tipo: 'Apresentação de Cálculos',
      polo: 'passivo',
      fase: 'Liquidação',
      partes: { reuTemAdvogado: true },
      textosAtosJudiciais: { despacho: ['Intime-se para apresentar cálculos de liquidação.'] },
    });
    expect(rCalcPassivo.regra?.id).toBe('pet_dir_calc_passivo');
    expect(rCalcPassivo.acoes.map((a) => a.nome)).toEqual(['Concordar']);

    const rImpugEscl = avaliarGrupoPeticao('diretos', {
      tipo: 'Impugnação',
      polo: 'ativo',
      fase: 'Conhecimento',
      timelineDocs: [{ tipo: 'Esclarecimentos', titulo: 'Perito' }],
    });
    expect(rImpugEscl.regra?.id).toBe('pet_dir_impug_pos_escl');
    expect(rImpugEscl.acoes.map((a) => a.nome)).toEqual(['Pós-Escl Nada']);

    const rDesist = avaliarGrupoPeticao('diretos', {
      tipo: 'Desistência',
      fase: 'Conhecimento',
      timelineDocs: [{ tipo: 'Petição Inicial' }],
    });
    expect(rDesist.regra?.id).toBe('pet_dir_desistencia');
    expect(rDesist.acoes.map((a) => a.nome)).toEqual(['Homol Desist']);

    const rAditam = avaliarGrupoPeticao('diretos', {
      tipo: 'Aditamento',
      fase: 'Conhecimento',
      partes: { reuTemAdvogado: true },
    });
    expect(rAditam.regra?.id).toBe('pet_dir_aditamento');
    expect(rAditam.acoes.map((a) => a.nome)).toEqual(['Recebe Aditam']);

    const rAcordo = avaliarGrupoPeticao('diretos', {
      tipo: 'Acordo',
      descricao: 'Petição de acordo entre as partes',
    });
    expect(rAcordo.regra?.id).toBe('pet_dir_acordo_ratificar');
    expect(rAcordo.acoes.map((a) => a.nome)).toEqual(['Ratificar']);

    const rContIdpj = avaliarGrupoPeticao('diretos', {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Contestação',
      texto: 'Vem apresentar defesa ao incidente de desconsideração da personalidade jurídica (IDPJ).',
    });
    expect(rContIdpj.regra?.id).toBe('pet_dir_cont_idpj');
    expect(rContIdpj.acoes.map((a) => a.nome)).toEqual(['Ciência Cont IDPJ']);

    const rIdpjSemJucesp = avaliarGrupoPeticao('diretos', {
      tipo: 'Incidente de Desconsideração da Personalidade Jurídica',
      fase: 'Execução',
      texto: 'Requer a inclusão dos sócios no polo passivo.',
    });
    expect(rIdpjSemJucesp.regra?.id).toBe('pet_dir_idpj_sem_jucesp');
    expect(rIdpjSemJucesp.acoes.map((a) => a.nome)).toEqual(['JUCESP IDPJ']);
  });

  it('cobre novas regras de Padrão Análise (SNIPER, INFOJUD, Cartões, Rosto, Acordo, Dilação, Ausência, Aud, Impug)', () => {
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        texto: 'Requer pesquisa patrimonial via SNIPER.',
      }).regra?.id,
    ).toBe('pet_analise_sniper');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'ativo',
        texto: 'Requer consulta via INFOJUD das declarações de imposto de renda.',
      }).regra?.id,
    ).toBe('pet_analise_infojud');

    // Pedido de IDPJ (núcleo semântico) prevalece sobre pedido subsidiário de pesquisa INFOJUD
    const resPedidoIdpj = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      texto:
        'DA DESCONSIDERAÇÃO DA PJ. DO PROSSEGUIMENTO FACE AOS SÓCIOS. Requer-se a inclusão dos sócios no polo passivo. DOS PEDIDOS: a. DECRETAR a DESCONSIDERAÇÃO DA PERSONALIDADE JURÍDICA da Reclamada; b. Caso não sejam os suscitados localizados nos endereços indicados, requer desde já, realização de pesquisa INFOJUD.',
    });
    expect(resPedidoIdpj.regra?.id).toBe('pet_analise_pedido_idpj');
    expect(resPedidoIdpj.acoes[0]?.nome).toBe('IDPJ Geral');
    expect(resPedidoIdpj.acoes[0]?.modelo).toBeUndefined();

    // 0000001-00.2025.5.02.0001: juntada de Ficha JUCESP + retificação do polo do IDPJ após despacho pedindo ficha simplificada -> IDPJ Geral
    const resJucespIdpj = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Manifestação - Jucesp e retificação do polo IDPJ',
      texto:
        'Em cumprimento ao r. despacho, vem a exequente requerer a juntada da Ficha Cadastral emitida pela Jucesp. Requer-se seja retificado o polo passivo do Incidente de Desconsideração da Personalidade Jurídica (IDPJ), passando a figurar como suscitado o atual sócio RODRIGO SILVA MUNHOZ.',
      textosAtosJudiciais: {
        despacho: [
          'Converto em penhora a quantia depositada.',
          'concedo cinco dias para a exequente apresentar ficha JUCESP cadastral simplificada referente ao NIRE 35602116758, devendo readequar o seu IDPJ caso tenha havido alteração societária.',
        ],
      },
    });
    expect(resJucespIdpj.regra?.id).toBe('pet_analise_juntada_jucesp_idpj');
    expect(resJucespIdpj.acoes[0]?.nome).toBe('IDPJ Geral');

    // Sem despacho anterior pedindo ficha simplificada/JUCESP -> não dispara pet_analise_juntada_jucesp_idpj
    const resJucespSemDesp = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'Vem a exequente juntar Ficha Cadastral emitida pela Jucesp para retificação do polo passivo do IDPJ com indicação do sócio suscitado.',
      textosAtosJudiciais: { despacho: ['Intime-se a exequente para ciência da certidão negativa.'] },
    });
    expect(resJucespSemDesp.regra?.id).not.toBe('pet_analise_juntada_jucesp_idpj');

    // Contestação/Impugnação ao IDPJ em Execução prevalece sobre "couber" (uber), "maquininhas" (cartões) e "INFOJUD"
    const resContIdpj = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Manifestação',
      texto:
        'apresentar IMPUGNAÇÃO AO PEDIDO DE DESCONSIDERAÇÃO DA PERSONALIDADE JURIDICA. Art. 50. quando lhe couber intervir no processo. pesquisas via SISBAJUD, INFOJUD, maquininhas. requer que não seja acolhido o pedido de desconsideração da personalidade jurídica no IDPJ, defendendo os suscitados.',
    });
    expect(resContIdpj.regra?.id).toBe('pet_analise_cont_idpj');
    expect(resContIdpj.acoes[0]?.nome).toBe('Ciência Cont IDPJ');

    // "couber" isolado não dispara Uber
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        texto: 'do Ministério Público quando lhe couber intervir no processo.',
      }).regra?.id,
    ).toBeUndefined();

    // Contraminuta de Agravo de Instrumento prevalece sobre "documento novo", mas fica sem ação (depende de prazo)
    const resContraminutaAi = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'apresentar CONTRAMINUTA AO AGRAVO DE INSTRUMENTO e CONTRARRAZÕES AO RECURSO ORDINÁRIO. Não se trata de documento novo (Súmula nº 8 do TST).',
    });
    expect(resContraminutaAi.regra?.id).toBe('pet_analise_contraminuta_ai');
    expect(resContraminutaAi.acoes).toEqual([]);

    // Pedido de Teimosinha / Bloqueio Permanente (SISBAJUD) prevalece sobre ementa com "descumprimento de acordo" e histórico CCS/CENSEC/INFOJUD
    const resTeimosinha = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'Dentre as medidas adotadas, SISBAJUD, RENAJUD, INFOJUD, CCS-BACEN, CENSEC. Tese: O descumprimento de acordo judicial autoriza medidas mais incisivas. DOS PEDIDOS: requer a realização de pesquisa e bloqueio de ativos financeiros via SISBAJUD na modalidade de bloqueio permanente ou repetição programada ("teimosinha").',
    });
    expect(resTeimosinha.regra?.id).toBe('pet_analise_teimosinha');
    expect(resTeimosinha.acoes.map((a) => a.id)).toEqual(['mod_auditoria_pesquisas_patrimoniais']);

    // Pedido REAL de Teimosinha mas já houve SISBAJUD há menos de 180 dias (6 meses) -> Auditoria Timeline
    const resTeimosinhaRecente = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      texto: 'Diante do exposto, requer a realização de bloqueio de ativos via SISBAJUD na modalidade teimosinha (repetição programada).',
      ultimoSisbajudDias: 6,
    });
    expect(resTeimosinhaRecente.regra?.id).toBe('pet_analise_teimosinha_recente');
    expect(resTeimosinhaRecente.acoes.map((a) => a.id)).toEqual(['mod_auditoria_pesquisas_patrimoniais']);

    // 0000001-00.2025.5.02.0001: pede suspensão temporária do SISBAJUD/teimosinha em curso + penhora continuada 30% Uber -> nenhuma regra automática
    const resSuspSisbUber = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      texto:
        'IV - DA SUSPENSAO TEMPORARIA DAS ORDENS SISBAJUD: o exequente concorda com a suspensao temporaria das ordens de bloqueio SISBAJUD, inclusive das reiteracoes automaticas em curso denominadas teimosinha. Nao implica renuncia a multa decorrente do descumprimento do acordo anteriormente homologado. ' +
        'VI - DOS PEDIDOS: Diante do exposto, requer: 1. A apreciacao do pedido de penhora continuada de 30% dos recebiveis liquidos do executado junto a plataforma UBER; 2. A suspensao temporaria das ordens SISBAJUD, inclusive das reiteracoes automaticas em curso, ate 31/01/2027.',
      ultimoSisbajudDias: 6,
    });
    expect(resSuspSisbUber.casou).toBe(false);

    // Quesitos sem indicação de assistente técnico (0000001-00.2025.5.02.0001) -> separado em Apagar (sem criar GIGS)
    const resQuesitosSemAssist1 = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      tipo: 'Manifestação',
      texto: 'requer a juntada dos quesitos para perícia técnica que visa apurar a inexistência de insalubridade.',
    });
    expect(resQuesitosSemAssist1.regra?.id).toBe('pet_analise_quesitos_apagar');
    expect(resQuesitosSemAssist1.acoes).toEqual([]);

    const resQuesitosSemAssist2 = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      tipo: 'Manifestação',
      texto: 'vem, por seu procurador firmado apresentar os QUESITOS À PERÍCIA TÉCNICA a serem respondidos pelo Perito Judicial.',
    });
    expect(resQuesitosSemAssist2.regra?.id).toBe('pet_analise_quesitos_apagar');
    expect(resQuesitosSemAssist2.acoes).toEqual([]);

    // Quesitos COM indicação de assistente técnico -> GIGS aud (xs audx) + Despacho Assist
    const resQuesitosComAssist = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      tipo: 'Manifestação',
      texto: 'vem apresentar os quesitos à perícia técnica e indicar assistente técnico para acompanhar a diligência.',
    });
    expect(resQuesitosComAssist.regra?.id).toBe('pet_analise_quesitos_assist');
    expect(resQuesitosComAssist.acoes.map((a) => a.nome)).toEqual(['aud', 'Assist']);

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        texto: 'Requer consulta via INFOJUD das declarações de imposto de renda.',
      }).regra?.id,
    ).toBeUndefined();

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'ativo',
        texto: 'Menciona INFOJUD apenas no histórico sem pedido de pesquisa.',
      }).regra?.id,
    ).toBeUndefined();

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        texto: 'Requer expedição de ofício às operadoras de cartão Cielo e Stone.',
      }).regra?.id,
    ).toBe('pet_analise_cartoes');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        texto: 'Requer penhora no rosto dos autos do processo indicado.',
      }).regra?.id,
    ).toBe('pet_analise_penhora_rosto');

    // 0000001-00.2025.5.02.0001: ratificação de acordo -> Sentença Acordo padrão (xpacopad) ou Sentença HTE (de hte)
    const rRatDir = avaliarGrupoPeticao('diretos', {
      tipo: 'Manifestação',
      descricao: 'Ratificação do acordo',
      classeJudicial: 'ATOrd',
    });
    expect(rRatDir.regra?.id).toBe('pet_dir_ratificacao_acordo');
    expect(rRatDir.acoes.map((a) => a.nome)).toEqual(['Acordo padrão']);

    const rRatDirHte = avaliarGrupoPeticao('diretos', {
      tipo: 'Manifestação',
      descricao: 'Ratificação do acordo',
      classeJudicial: 'HTE Homologação de Transação Extrajudicial',
    });
    expect(rRatDirHte.regra?.id).toBe('pet_dir_ratificacao_acordo_hte');
    expect(rRatDirHte.acoes.map((a) => a.nome)).toEqual(['Sentença HTE (de hte)']);

    const rRatAnalise = avaliarGrupoPeticao('analise', {
      tipo: 'Manifestação',
      classeJudicial: 'ATOrd',
      texto: 'Vem o reclamante apresentar ratificação do acordo noticiado pelas partes para homologação.',
    });
    expect(rRatAnalise.regra?.id).toBe('pet_analise_acordo_padrao');
    expect(rRatAnalise.acoes.map((a) => a.nome)).toEqual(['Acordo padrão']);

    const rRatAnaliseHte = avaliarGrupoPeticao('analise', {
      tipo: 'Manifestação',
      classeJudicial: 'HTE',
      texto: 'Vem o reclamante apresentar ratificação do acordo noticiado pelas partes para homologação.',
    });
    expect(rRatAnaliseHte.regra?.id).toBe('pet_analise_acordo_padrao_hte');
    expect(rRatAnaliseHte.acoes.map((a) => a.nome)).toEqual(['Sentença HTE (de hte)']);

    // 0000001-00.2025.5.02.0001 e 0000001-00.2025.5.02.0001: juntada de custas em Liquidação (inclusive em Aguardando cumprimento de acordo) -> mod_custas_acordo_exti (registra custas na 462 e executa ExtiAcordo se tudo cumprido)
    const textoDespExtiAcordo =
      'Vencido o prazo estipulado para pagamento do acordo, presumo quitado o credito. Intime-se para comprovar o recolhimento das custas. Cumprido, tornem conclusos para extincao do feito.';
    const rCustasNaoApaga = avaliarGrupoPeticao('apagar', {
      fase: 'Liquidação',
      tarefa: 'Aguardando cumprimento de acordo',
      tipo: 'Manifestação',
      descricao: 'Juntada de comprovante de custas de acordo',
      texto: 'Requerer a juntada do comprovante de recolhimento de custas anexo.',
    });
    expect(rCustasNaoApaga.casou).toBe(false);

    const rCustasDir = avaliarGrupoPeticao('diretos', {
      fase: 'Liquidação',
      tarefa: 'Aguardando cumprimento de acordo',
      tipo: 'Manifestação',
      descricao: 'Juntada de custas',
      texto: 'Requerer a juntada do comprovante de recolhimento de custas anexo.',
      textosAtosJudiciais: { despacho: [textoDespExtiAcordo] },
    });
    expect(rCustasDir.regra?.id).toBe('pet_dir_custas_exti_acordo');
    expect(rCustasDir.acoes.map((a) => a.id)).toEqual(['mod_custas_acordo_exti']);

    const rCustasAnalise = avaliarGrupoPeticao('analise', {
      fase: 'Liquidação',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'Vem requerer a juntada do comprovante de recolhimento de custas anexo.',
      textosAtosJudiciais: { despacho: [textoDespExtiAcordo] },
    });
    expect(rCustasAnalise.regra?.id).toBe('pet_analise_custas_exti_acordo');
    expect(rCustasAnalise.acoes.map((a) => a.id)).toEqual(['mod_custas_acordo_exti']);

    // Garantia anti-Liberação: mesmo que o ato anterior mencione "para pagamento", comprovante de custas NUNCA cai em Liberação
    const rCustasSemLiberacao = avaliarGrupoPeticao('analise', {
      fase: 'Liquidação',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'Vem requerer a juntada do anexo comprovante de recolhimento de custas.',
      textosAtosJudiciais: {
        qualquer: ['Intime-se a reclamada para pagamento das custas do acordo.'],
      },
    });
    expect(rCustasSemLiberacao.regra?.id).not.toBe('pet_analise_comprovante_exec');

    // 0000001-00.2025.5.02.0001: comprovante de pagamento direto de acordo em Execução/Liquidação + Ata de acordo -> ExtiAcordo (sem Liberação)
    const textoAtaAcordo =
      'CONCILIAÇÃO: ZAMP S.A. pagará ao reclamante R$ 8.000,00 mediante depósito em conta. Assim, fica HOMOLOGADO O ACORDO, nos termos avençados.';
    for (const faseTeste of ['Execução', 'Liquidação']) {
      const rAcordoDir = avaliarGrupoPeticao('diretos', {
        fase: faseTeste,
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação - Juntada comprovante de acordo - Eduardo',
        texto: 'ZAMP S.A. vem requerer a juntada do comprovante de pagamento do acordo.',
        textosAtosJudiciais: { ata: [textoAtaAcordo] },
      });
      expect(rAcordoDir.regra?.id).toBe('pet_dir_comprovante_acordo_exti');
      expect(rAcordoDir.acoes.map((a) => a.nome)).toEqual(['ExtiAcordo']);

      const rAcordoAnalise = avaliarGrupoPeticao('analise', {
        fase: faseTeste,
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação',
        texto: 'ZAMP S.A. vem requerer a juntada do comprovante de pagamento do acordo.',
        textosAtosJudiciais: { ata: [textoAtaAcordo] },
      });
      expect(rAcordoAnalise.regra?.id).toBe('pet_analise_comprovante_acordo_exti');
      expect(rAcordoAnalise.acoes.map((a) => a.nome)).toEqual(['ExtiAcordo']);
    }

    // Depósito judicial com comando anterior de pagamento vai para Liberação (não dispara ExtiAcordo)
    const rDepJud = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'Vem juntar comprovante de pagamento mediante depósito judicial à disposição do juízo.',
      textosAtosJudiciais: {
        ata: [textoAtaAcordo],
        qualquer: ['Homologo os cálculos de liquidação e intimo a reclamada para pagamento do valor remanescente em 48 horas.'],
      },
    });
    expect(rDepJud.regra?.id).toBe('pet_analise_comprovante_exec');
    expect(rDepJud.acoes.map((a) => a.nome)).toEqual(['Lib0']);

    // Dados bancários ou valores bloqueados sem depósito judicial NÃO ensejam Liberação
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação - dados bancários',
        texto: 'Vem informar os dados bancários para transferência dos valores bloqueados via SISBAJUD.',
        textosAtosJudiciais: {
          qualquer: ['Intime-se o executado acerca do bloqueio de valores realizado, ora convertido em penhora.'],
        },
      }).regra?.id,
    ).not.toBe('pet_analise_comprovante_exec');

    // Comprovante de depósito judicial SEM ato anterior determinando pagamento não dispara Liberação
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação',
        texto: 'Vem juntar comprovante de pagamento mediante depósito judicial.',
        textosAtosJudiciais: { qualquer: ['Ciência às partes do retorno de ofício.'] },
      }).regra?.id,
    ).not.toBe('pet_analise_comprovante_exec');

    // 0000001-00.2025.5.02.0001: comprova protocolo do ofício de penhora no rosto -> GIGS xs sob 6 + Rosto sob (x180)
    const rRostoProt = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      texto: 'Vem comprovar o protocolo do ofício de penhora no rosto dos autos junto ao juízo indicado.',
    });
    expect(rRostoProt.regra?.id).toBe('pet_analise_rosto_sobrest_protocolo');
    expect(rRostoProt.acoes.map((a) => a.nome)).toEqual(['GIGS xs sob 6', 'Rosto sob']);

    // Penhora no rosto já deferida na timeline (mesmo sem frase explícita de protocolo) -> GIGS xs sob 6 + Rosto sob (x180)
    const rRostoJaDef = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      texto: 'Manifesta-se acerca da penhora no rosto dos autos para prosseguimento.',
      timelineDocs: [{ tipo: 'Despacho', titulo: 'Defere penhora no rosto dos autos' }],
    });
    expect(rRostoJaDef.regra?.id).toBe('pet_analise_rosto_sobrest_ja_deferida');
    expect(rRostoJaDef.acoes.map((a) => a.nome)).toEqual(['GIGS xs sob 6', 'Rosto sob']);

    expect(
      avaliarGrupoPeticao('analise', {
        texto: 'Vem informar o descumprimento do acordo homologado.',
      }).regra?.id,
    ).toBe('pet_analise_descump_acordo');

    // 0000001-00.2025.5.02.0001: pagamento do acordo em atraso + cobrança da multa -> descumprimento, não extinção
    const textoMultaAcordo =
      'Informa que a reclamada efetuou o pagamento do acordo em atraso, com vencimento em 04/12/2026 paga somente em 07/12/2026. Requer a execução da multa referente à parcela paga em atraso, com aplicação da multa de 50%, conforme ata de audiência e multa estipulada.';
    const rMultaAtraso = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Manifestação (Execução multa acordo)',
      texto: textoMultaAcordo,
    });
    expect(rMultaAtraso.regra?.id).toBe('pet_analise_descump_acordo');
    expect(rMultaAtraso.acoes.map((a) => a.nome)).toEqual(['AcordoExec']);
    expect(
      avaliarGrupoPeticao('diretos', {
        fase: 'Execução',
        polo: 'ativo',
        tipo: 'Manifestação',
        descricao: 'Manifestação (Execução multa acordo)',
        texto: textoMultaAcordo,
      }).regra?.id,
    ).not.toBe('pet_dir_comprovante_acordo_exti');

    // 0000001-00.2025.5.02.0001: Contrarrazões -> skip imediato (sem analisar conteúdo / sem disparar descumprimento de acordo)
    const textoContrarrazoes =
      'Vem apresentar CONTRARRAZÕES DE RECURSO ORDINÁRIO. A sentença reconheceu: g) a multa de R$ 5.000,00 pelo descumprimento do acordo celebrado pela primeira reclamada.';
    const rContrarrazoesTipo = avaliarGrupoPeticao('recurso', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Contrarrazões',
      descricao: 'Contrarrazões R.O - João',
      texto: textoContrarrazoes,
    });
    expect(rContrarrazoesTipo.regra?.id).toBe('pet_rec_contrarrazoes');
    expect(rContrarrazoesTipo.acoes).toEqual([]);

    const rContrarrazoesTexto = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: textoContrarrazoes,
    });
    expect(rContrarrazoesTexto.regra?.id).toBe('pet_analise_contrarrazoes');
    expect(rContrarrazoesTexto.acoes).toEqual([]);

    // 0000001-00.2025.5.02.0001: Apresentação de dados do Espólio / Inventário / Certidão de inexistência de testamento (CENSEC/RCTO) -> skip imediato (sem CENSEC)
    const rEspolioDados = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto:
        'ESPÓLIO DE ANTONIO ROBERTO NOBREGA DE ARAUJO, representado por sua inventariante. ' +
        'I - DO INVENTÁRIO EM CURSO: informa que tramita o inventário, rito arrolamento sumário. ' +
        'IV - DA INEXISTÊNCIA DE TESTAMENTO: Conforme certidão emitida pelo Colégio Notarial do Brasil, não constam testamentos nas bases do Registro Central de Testamentos On-Line (RCTO) e da CENSEC. ' +
        'VI - DOS REQUERIMENTOS: requer a retificação da autuação para que conste o Espólio e que eventuais pesquisas e constrições observem a meação da companheira sobrevivente.',
    });
    expect(rEspolioDados.regra?.id).toBe('pet_analise_espolio_dados_skip');
    expect(rEspolioDados.acoes).toEqual([]);

    const rDilPgto = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'passivo',
      texto: 'Requer dilação de prazo para pagamento da parcela restante.',
    });
    expect(rDilPgto.regra?.id).toBe('pet_analise_dilacao_pgto');
    expect(rDilPgto.acoes.map((a) => a.nome)).toEqual(['Dilação Pgto']);

    const rDilGeral = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      texto: 'Requer prorrogação de prazo por mais 10 dias para juntada de documentos.',
    });
    expect(rDilGeral.regra?.id).toBe('pet_analise_dilacao_geral');
    expect(rDilGeral.acoes.map((a) => a.nome)).toEqual(['Dilação Prazo']);

    // 0000001-00.2025.5.02.0001: pedido de dilação de prazo para obrigação de fazer / baixa na CTPS -> Dilação curta (xpdil), nunca Obrig. cumprida
    const textoDilObf =
      'A reclamada reitera o pedido de dilação do prazo por mais 10 dias, para o cumprimento da obrigação de fazer (baixa na CTPS).';
    expect(
      avaliarGrupoPeticao('diretos', {
        fase: 'Liquidação',
        polo: 'passivo',
        descricao: 'manifestação - dilação de prazo',
        texto: textoDilObf,
      }).regra?.id,
    ).not.toBe('pet_dir_obrig_cumprida');

    const rDilObf = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'passivo',
      descricao: 'manifestação - dilação de prazo',
      texto: textoDilObf,
    });
    expect(rDilObf.regra?.id).toBe('pet_analise_dilacao_curta');
    expect(rDilObf.acoes.map((a) => a.nome)).toEqual(['Dilação curta']);

    // 0000001-00.2025.5.02.0001: Impugnação/Manifestação com núcleo de Réplica ou Razões Finais em Conhecimento + Ata designando julgamento -> Apagar (sem ação)
    const textoAtaJulgamento =
      'Encerrada a instrução processual. Designo julgamento para o dia 25/01/2027 às 17h00. Razões finais memoriais em 5 dias.';
    const rReplicaComAta = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      ehPerito: false,
      tipo: 'Impugnação',
      descricao: 'Impugnação à contestação',
      texto: 'Vem apresentar IMPUGNAÇÃO À CONTESTAÇÃO e documentos juntados pela reclamada, em réplica.',
      textosAtosJudiciais: { ata: [textoAtaJulgamento] },
    });
    expect(rReplicaComAta.regra?.id).toBe('pet_analise_replica_razoes_apagar');
    expect(rReplicaComAta.acoes).toEqual([]);

    const rMemoriaisComAta = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'passivo',
      ehPerito: false,
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'Vem apresentar suas RAZÕES FINAIS em memoriais, ratificando os termos da defesa.',
      textosAtosJudiciais: { ata: [textoAtaJulgamento] },
    });
    expect(rMemoriaisComAta.regra?.id).toBe('pet_analise_replica_razoes_apagar');
    expect(rMemoriaisComAta.acoes).toEqual([]);

      // Sem ata anterior designando julgamento, não dispara pet_analise_replica_razoes_apagar
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Conhecimento',
        polo: 'ativo',
        ehPerito: false,
        tipo: 'Impugnação',
        descricao: 'Impugnação à contestação',
        texto: 'Vem apresentar IMPUGNAÇÃO À CONTESTAÇÃO e documentos juntados pela reclamada.',
      }).regra?.id,
    ).toBeUndefined();

    // 0000001-00.2025.5.02.0001: Impugnação de cálculos em Liquidação após despacho intimando para contestar cálculos
    const despContestarCalc =
      'Intimem-se as reclamadas para contestar os cálculos de liquidação no prazo de 8 dias (art. 879, § 2º, CLT).';
    const rImpCalcTodas = avaliarGrupoPeticao('diretos', {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Impugnação',
      descricao: 'Impugnação aos cálculos',
      texto: 'Vem apresentar impugnação aos cálculos de liquidação com planilha anexa.',
      textosAtosJudiciais: { despacho: [despContestarCalc] },
      todasReclamadasManifestaram: true,
    });
    expect(rImpCalcTodas.regra?.id).toBe('pet_dir_impugnacao_calc_todas_reus');
    expect(rImpCalcTodas.acoes.map((a) => a.nome)).toEqual(['Concordar']);

    const rImpCalcFalta = avaliarGrupoPeticao('diretos', {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Impugnação',
      descricao: 'Impugnação aos cálculos',
      texto: 'Vem apresentar impugnação aos cálculos de liquidação com planilha anexa.',
      textosAtosJudiciais: { despacho: [despContestarCalc] },
      todasReclamadasManifestaram: false,
    });
    expect(rImpCalcFalta.regra?.id).toBe('pet_dir_impugnacao_calc_falta_reu_apagar');
    expect(rImpCalcFalta.acoes).toEqual([]);

    // 0000001-00.2025.5.02.0001: Apresentação de cálculos protocolada como Manifestação (regra por contexto)
    const despApresentarCalc =
      'Intime-se a parte autora para apresentar cálculos de liquidação, mediante planilha PJe-Calc, em oito dias.';
    const textoApresCalc =
      'Vem, em cumprimento à determinação judicial, apresentar os CÁLCULOS DE LIQUIDAÇÃO da sentença de conhecimento, elaborados por meio do sistema PJe-Calc, na forma da planilha de cálculo anexa.';
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        polo: 'ativo',
        tipo: 'Manifestação',
        descricao: 'Apresentação de planilha de calculo pje calc',
        texto: textoApresCalc,
        textosAtosJudiciais: { despacho: [despApresentarCalc] },
        partes: { reuTemAdvogado: true },
      }).regra?.id,
    ).toBe('pet_analise_calc_contestar');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        polo: 'ativo',
        tipo: 'Manifestação',
        descricao: 'Manifestação',
        texto: textoApresCalc,
        textosAtosJudiciais: { despacho: [despApresentarCalc] },
        partes: { reuTemAdvogado: false },
      }).regra?.id,
    ).toBe('pet_analise_calc_revel');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Apresentação de planilha de calculo pje calc',
        texto: textoApresCalc,
      }).regra?.id,
    ).toBe('pet_analise_calc_passivo');

    // Negativo: manifestação de concordância ou impugnação aos cálculos não deve cair em apresentação de cálculos
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        polo: 'ativo',
        tipo: 'Manifestação',
        descricao: 'Manifestação sobre cálculos',
        texto: 'Vem manifestar concordância com os cálculos de liquidação apresentados pela reclamada no PJe-Calc.',
      }).regra?.id,
    ).toBeUndefined();

    // Justificativa de ausência exige ata de audiência com arquivamento
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Conhecimento',
        texto: 'Apresenta atestado médico para justificativa de ausência à audiência.',
      }).regra?.id,
    ).toBeUndefined();

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Conhecimento',
        texto: 'Apresenta atestado médico para justificativa de ausência à audiência.',
        textosAtosJudiciais: {
          ata: ['Ausente o reclamante. Determino o arquivamento do feito nos termos do art. 844 da CLT.'],
        },
      }).regra?.id,
    ).toBe('pet_analise_justif_ausencia');

    // 0000001-00.2025.5.02.0001: Manifestação sobre esclarecimentos periciais -> skip (nunca chama justificativa de ausência)
    const textoManifEscl =
      'Vem apresentar MANIFESTAÇÃO SOBRE OS ESCLARECIMENTOS PERICIAIS. O reclamante juntou atestado médico relativo ao adoecimento psíquico.';
    const rManifEsclDesc = avaliarGrupoPeticao('pericias', {
      fase: 'Conhecimento',
      polo: 'ativo',
      ehPerito: false,
      tipo: 'Manifestação',
      descricao: 'Manifestação sobre esclarecimentos periciais',
      texto: textoManifEscl,
    });
    expect(rManifEsclDesc.regra?.id).toBe('pet_manif_escl_periciais');
    expect(rManifEsclDesc.acoes).toEqual([]);

    const rManifEsclTexto = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      ehPerito: false,
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: textoManifEscl,
    });
    expect(rManifEsclTexto.regra?.id).toBe('pet_analise_manif_escl_periciais');
    expect(rManifEsclTexto.acoes).toEqual([]);

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Conhecimento',
        texto: 'Requer a realização da audiência telepresencial com envio do link da audiência.',
      }).regra?.id,
    ).toBe('pet_analise_indef_aud_virtual');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Conhecimento',
        texto: 'Apresenta impugnação ao laudo pericial por discordar das conclusões.',
      }).regra?.id,
    ).toBe('pet_analise_impug_laudo_sem_escl');
  });

  it('cobre novas regras conectadas aos modelos xp* da aba Petição e valida nomes no catálogo padrão', () => {
    const casos: Array<{
      grupo: 'diretos' | 'analise';
      ctx: Parameters<typeof avaliarGrupoPeticao>[1];
      regraId: string;
      acaoNome: string;
    }> = [
      {
        grupo: 'diretos',
        ctx: { tipo: 'Renúncia', texto: 'Comunica renúncia ao mandato nos termos do art. 112 do CPC.' },
        regraId: 'pet_dir_renuncia_112',
        acaoNome: 'Renúncia 112',
      },
      {
        grupo: 'diretos',
        ctx: { fase: 'Conhecimento', tipo: 'Acordo', descricao: 'Transação extrajudicial HTE' },
        regraId: 'pet_dir_transacao_hte',
        acaoNome: 'Transação HTE',
      },
      {
        grupo: 'diretos',
        ctx: { fase: 'Execução', descricao: 'Petição de acordo parcial entre exequente e 1ª executada' },
        regraId: 'pet_dir_acordo_parcial',
        acaoNome: 'Acordo parcial',
      },
      {
        grupo: 'diretos',
        ctx: { fase: 'Liquidação', polo: 'passivo', texto: 'Comprova cumprimento da obrigação de fazer com baixa na CTPS.' },
        regraId: 'pet_dir_obrig_cumprida',
        acaoNome: 'Obrig. cumprida',
      },
      {
        grupo: 'diretos',
        ctx: { fase: 'Execução', descricao: 'Retorno SERPJUD juntado aos autos' },
        regraId: 'pet_dir_retorno_serpjud',
        acaoNome: 'Retorno SERPJUD',
      },
      {
        grupo: 'diretos',
        ctx: { fase: 'Execução', descricao: 'Retorno RENAJUD positivo' },
        regraId: 'pet_dir_retorno_renajud',
        acaoNome: 'Retorno RENAJUD',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Execução', texto: 'Requer expedição de ofício com vênia para penhora no rosto dos autos.' },
        regraId: 'pet_analise_rosto_oficio',
        acaoNome: 'Rosto ofício',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Conhecimento', texto: 'Requer oitiva de testemunha por videoconferência pois reside em outro estado.' },
        regraId: 'pet_analise_testem_fora_sp',
        acaoNome: 'Testem. fora SP',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Conhecimento', texto: 'Requer o adiamento da audiência por compromisso do patrono.' },
        regraId: 'pet_analise_adiamento_aud',
        acaoNome: 'Indef. adiamento',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Conhecimento', texto: 'Requer habilitação das reclamadas nos autos.' },
        regraId: 'pet_analise_hab_indiv_185',
        acaoNome: 'Hab. indiv. 185',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Conhecimento', texto: 'Requer desentranhamento por juntada tardia nos termos do art. 434 do CPC.' },
        regraId: 'pet_analise_doc_tardio_434',
        acaoNome: 'Art. 434 tardios',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Execução', texto: 'Requer expedição de certidão de crédito para habilitação no juízo universal.' },
        regraId: 'pet_analise_cert_juizo_univ',
        acaoNome: 'Cert. juízo univ.',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Execução', texto: 'Requer penhora no faturamento da executada.' },
        regraId: 'pet_analise_indicios_ativ',
        acaoNome: 'Indícios ativ.',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Execução', texto: 'Requer expedição de ofício às operadoras de telefonia.' },
        regraId: 'pet_analise_tema75',
        acaoNome: 'Indef. Tema 75',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Execução', texto: 'Requer nova pesquisa SISBAJUD pelo convênio ARGOS.' },
        regraId: 'pet_analise_sisbajud_argos',
        acaoNome: 'SISBAJUD ARGOS',
      },
      {
        grupo: 'analise',
        ctx: { fase: 'Conhecimento', texto: 'Apresenta pedido de reconsideração da decisão anterior.' },
        regraId: 'pet_analise_ja_decidido_836',
        acaoNome: 'Já decidido (836)',
      },
    ];

    const grupoPet = CATALOGO_REFERENCIA.find((g) => g.id === 'peticao')!;
    const nomesPetCatalogo = new Set(
      grupoPet.itens.filter((i): i is AcaoBotaoItem => i.tipo === 'acao').map((i) => i.nome),
    );

    for (const c of casos) {
      const r = avaliarGrupoPeticao(c.grupo, c.ctx);
      expect(r.casou, `Esperava casar ${c.regraId}`).toBe(true);
      expect(r.regra?.id).toBe(c.regraId);
      expect(r.acoes.map((a) => a.nome)).toEqual([c.acaoNome]);
      expect(r.acoes[0]?.tipoAcao).toBe('despacho');
      expect(r.acoes[0]?.modelo).toMatch(/^xp/);
      expect(nomesPetCatalogo.has(c.acaoNome), `Botão "${c.acaoNome}" ausente na aba peticao`).toBe(true);
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 3. TRIAGEM INICIAL (B1..B14, Relatório, Árvore de prioridade e Citação)
// ══════════════════════════════════════════════════════════════════════════════

describe('Robô — Triagem Inicial (blocos B1–B14, prioridade e citação)', () => {
  const baseValida = {
    idProcesso: 123456,
    processo: {
      id: 123456,
      numeroProcesso: '0000001-00.2025.5.02.0001',
      classeJudicial: { sigla: 'ATSum' },
      valorDaCausa: 25000,
      juizoDigital: true,
    },
    ativos: [
      {
        nome: 'Reclamante Ficticio',
        documento: '000.000.000-00',
        dataNascimento: '1990-01-15',
        endereco: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Santo Amaro', cidade: 'São Paulo', uf: 'SP', cep: '04708-000' },
      },
    ],
    passivos: [
      {
        nome: 'Empresa Alfa Ltda',
        documento: '00.000.000/0001-00',
        endereco: { cep: '04708-001' },
        domicilioEletronico: true,
      },
    ],
    textoInicial:
      'Local da prestação de serviços: CEP 04708-001.\nDOS PEDIDOS\nRequer saldo de salário R$ 2.500,00 e aviso prévio R$ 3.000,00.',
    anexosIniciais: [
      { tipo: 'Procuração', titulo: 'Procuração assinada' },
      { tipo: 'Documento de Identificação', titulo: 'RG e CPF' },
    ],
    audiencias: [{ status: 'Designada', dataInicio: '2025-05-05T09:00:00' }],
    dataReferencia: new Date(2025, 4, 1),
  };

  it('calcula parâmetros monetários (SM, Alçada 2 SM e Sumaríssimo 40 SM)', () => {
    const lim = calcularLimitesRito({ salarioMinimo: 1622 });
    expect(lim.alcadaMax).toBe(3244);
    expect(lim.sumarissimoMax).toBe(64880);
  });

  it('detecta B2 incompetência territorial por CEP fora da Zona Sul', () => {
    expect(classificarForoCep('01001-000')?.foro).toBe('Fórum Ruy Barbosa');
    expect(classificarForoCep('04708-000')?.zonaSul).toBe(true);

    const res = analisarTriagemInicial({
      ...baseValida,
      ativos: [{ ...baseValida.ativos[0]!, endereco: { cep: '01001-000' } }],
      passivos: [{ ...baseValida.passivos[0]!, endereco: { cep: '01001-000' } }],
      textoInicial: 'Local da prestação de serviços: CEP 01001-000.\nDOS PEDIDOS\nVerbas R$ 5.000,00.',
    });

    expect(res.flags).toContain('b2_incompetencia');
    expect(res.fluxoPrincipal).toBe('b2_incompetencia');
    expect(res.relatorio).toContain('[COMPETENCIA]');
    expect(res.relatorio).toContain('Fórum Ruy Barbosa');
  });

  it('detecta B3 menor de idade (MPT) e PJDP no polo passivo', () => {
    const res = analisarTriagemInicial({
      ...baseValida,
      ativos: [{ ...baseValida.ativos[0]!, dataNascimento: '2010-06-01' }],
      passivos: [{ nome: 'Município de Exemplo', tipoPessoa: 'Pessoa Jurídica de Direito Público', endereco: { cep: '04708-001' } }],
    });

    expect(res.flags).toContain('e_menor');
    expect(res.flags).toContain('pjdp');
    expect(res.flags).toContain('rito_incompativel');
    expect(res.fluxoPrincipal).toBe('e_menor');
  });

  it('detecta B8 pedidos sem valor em R$ e B13 rito sumaríssimo incompatível (> 40 SM) vs ordinário', () => {
    const semValor = analisarTriagemInicial({
      ...baseValida,
      textoInicial: 'Prestação em CEP 04708-001.\nDOS PEDIDOS\nRequer horas extras e reflexos sem indicação numérica.',
    });
    expect(semValor.flags).toContain('c_pedidos');
    expect(semValor.fluxoPrincipal).toBe('c_pedidos');

    const acima40Sm = analisarTriagemInicial({
      ...baseValida,
      processo: { ...baseValida.processo, classeJudicial: { sigla: 'ATSum' }, valorDaCausa: 90000 },
    });
    expect(acima40Sm.flags).toContain('rito_sumarissimo');
    expect(acima40Sm.flags).toContain('rito_incompativel');

    const ordinario = analisarTriagemInicial({
      ...baseValida,
      processo: { ...baseValida.processo, classeJudicial: { sigla: 'ATOrd' }, valorDaCausa: 90000 },
    });
    expect(ordinario.flags).toContain('rito_ordinario');
    expect(ordinario.flags).not.toContain('rito_incompativel');
    expect(ordinario.fluxoPrincipal).toBe('bucket_b');
    expect(ordinario.despachoRecomendado).toBe('ato_v100');
  });

  it('respeita a árvore de prioridade e a regra de dia da semana (seg/ter/sex vs qua/qui)', () => {
    // Prioridade de alertas impeditivos: b2_incompetencia > e_menor > c_pedidos > d_docs > b6_tutela
    const prio1 = classificarBucketTriagem({
      flags: ['b6_tutela', 'd_docs', 'c_pedidos', 'e_menor', 'b2_incompetencia'],
      temAudiencia: true,
      juizo100: true,
    });
    expect(prio1.fluxoPrincipal).toBe('b2_incompetencia');
    expect(prio1.despachoRecomendado).toBeNull();

    const prio2 = classificarBucketTriagem({
      flags: ['b6_tutela', 'd_docs'],
      temAudiencia: false,
      juizo100: false,
    });
    expect(prio2.fluxoPrincipal).toBe('d_docs');

    // Bucket B: seg/ter/sex -> ato_v100; qua/qui -> ato_100
    expect(
      classificarBucketTriagem({
        flags: [],
        temAudiencia: true,
        juizo100: true,
        dataAudiencia: '2025-05-05', // segunda
      }).despachoRecomendado,
    ).toBe('ato_v100');

    expect(
      classificarBucketTriagem({
        flags: [],
        temAudiencia: true,
        juizo100: true,
        dataAudiencia: '2025-05-07', // quarta
      }).despachoRecomendado,
    ).toBe('ato_100');

    // Bucket C: seg/ter/sex -> ato_vpp (sem mov_aud); qua/qui + todos_domicilio -> sem despacho + movimentarAgAud
    const cSeg = classificarBucketTriagem({
      flags: [],
      temAudiencia: true,
      juizo100: false,
      dataAudiencia: '2025-05-09', // sexta
      modoCitacao: 'todos_domicilio',
    });
    expect(cSeg.despachoRecomendado).toBe('ato_vpp');
    expect(cSeg.movimentarAgAud).toBe(false);

    const cQua = classificarBucketTriagem({
      flags: [],
      temAudiencia: true,
      juizo100: false,
      dataAudiencia: '2025-05-08', // quinta
      modoCitacao: 'todos_domicilio',
    });
    expect(cQua.despachoRecomendado).toBeNull();
    expect(cQua.movimentarAgAud).toBe(true);

    // Relatório formatado
    const rel = formatarRelatorioTriagem({ competencia: 'CEP OK', alertas: [], okItens: ['Item 1'] });
    expect(rel).toContain('[COMPETENCIA]\nCEP OK');
    expect(rel).toContain('- nenhum alerta identificado');
  });

  it('decide citação nos 3 modos (todos_domicilio, misto_domicilio_correio, todos_correio) e modelos PEC por dia/rito', () => {
    const todosDom = decidirCitacaoTriagem({
      passivos: [
        { nome: 'Empresa Alfa Ltda', documento: '00.000.000/0001-00', domicilioEletronico: true },
        { nome: 'Empresa Beta SA', documento: '11.111.111/0001-11', possuiDomicilioEletronico: true },
      ],
      tipoClasse: 'ATOrd',
      dataAudiencia: '2025-05-05', // segunda -> pec_ordv
      responsavel: 'Equipe',
    });
    expect(todosDom.modoCitacao).toBe('todos_domicilio');
    expect(todosDom.pecModelo).toBe('pec_ordv');
    expect(todosDom.executarPec).toBe(true);
    expect(todosDom.comentarioGigs).toBe('Equipe assinar');

    const misto = decidirCitacaoTriagem({
      passivos: [
        { nome: 'Empresa Alfa Ltda', documento: '00.000.000/0001-00', domicilioEletronico: true },
        // Pessoa física (CPF 11 dígitos) sempre cai em sem domicílio
        { nome: 'Socio Ficticio', documento: '000.000.000-00', domicilioEletronico: true },
      ],
      tipoClasse: 'ATSum',
      dataAudiencia: '2025-05-07', // quarta -> pec_sum
      responsavel: 'Equipe',
    });
    expect(misto.modoCitacao).toBe('misto_domicilio_correio');
    expect(misto.pecModelo).toBe('pec_sum');
    expect(misto.comDomicilio).toBe(1);
    expect(misto.semDomicilio).toBe(1);
    expect(misto.comentarioGigs).toBe('Equipe citação correio');

    const todosCorreio = decidirCitacaoTriagem({
      passivos: [{ nome: 'Empresa Sem Dom Ltda', documento: '22.222.222/0001-22', domicilioEletronico: false }],
      tipoClasse: 'ATSum',
      dataAudiencia: '2025-05-06', // terça -> pec_sumv
      responsavel: '',
    });
    expect(todosCorreio.modoCitacao).toBe('todos_correio');
    expect(todosCorreio.pecModelo).toBe('pec_sumv');
    expect(todosCorreio.executarPec).toBe(false);
    expect(todosCorreio.comentarioGigs).toBe('Citação');

    const ordQua = decidirCitacaoTriagem({
      passivos: [{ nome: 'Empresa Alfa Ltda', documento: '00.000.000/0001-00', domicilioEletronico: true }],
      tipoClasse: 'ATOrd',
      dataAudiencia: '2025-05-08', // quinta -> pec_ord
    });
    expect(ordQua.pecModelo).toBe('pec_ord');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// 4. REGISTRO NO MODULE REGISTRY
// ══════════════════════════════════════════════════════════════════════════════

describe('Robô — registrarRotinasRobo', () => {
  it('registra as 3 rotinas no bloco robo do ModuleRegistry', () => {
    const registry = new ModuleRegistry();
    registrarRotinasRobo(registry);

    const rotinas = registry.listar('robo');
    expect(rotinas.map((r) => r.id)).toEqual(['robo_domicilio', 'robo_peticao', 'robo_triagem']);
    expect(registry.buscar('triagem')).toHaveLength(1);
    expect(registry.buscar('domicilio')).toHaveLength(1);
    expect(registry.buscar('peticoes')).toHaveLength(1);

    const pet = registry.obter('robo_peticao')!;
    expect(pet.acoesSecundarias?.map((a) => a.id)).toContain('robo_peticao_habilitar_limpeza');
    expect(pet.acoesSecundarias?.map((a) => a.id)).toContain('robo_mandado_habilitar_limpeza');
    expect(pet.acoesSecundarias?.map((a) => a.id)).toContain('robo_mandado_limpar_escaninho');
  });

  it('limparPeticoesDoProcessoNoEscaninho filtra apenas documentos do processo no escaninho e envia PATCH [ids]', async () => {
    const patches: Array<{ url: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/api/escaninhos/peticoesjuntadas')) {
        return new Response(
          JSON.stringify({
            pagina: 1,
            qtdPaginas: 1,
            resultado: [
              { idProcesso: 1001, idDocumento: 504478664, nomeTipoProcessoDocumento: 'Contestação' },
              { idProcesso: 1001, idDocumento: 504478665, nomeTipoProcessoDocumento: 'Réplica' },
              { idProcesso: 9999, idDocumento: 888888888, nomeTipoProcessoDocumento: 'Contestação' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/api/escaninhos/documentos') && init?.method === 'PATCH') {
        patches.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res = await limparPeticoesDoProcessoNoEscaninho(1001, client);
    expect(res.ok).toBe(true);
    expect(res.idsRemovidos).toEqual([504478664, 504478665]);
    expect(res.totalEscaninho).toBe(3);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual([504478664, 504478665]);
  });

  it('limparMandadosDoProcessoNoEscaninho usa idDocumento e envia PATCH somente dos mandados do processo', async () => {
    const patches: Array<{ url: string; body: unknown }> = [];
    const urls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      urls.push(u.pathname + u.search);
      if (u.pathname.endsWith('/api/escaninhos/documentosinternos')) {
        return new Response(
          JSON.stringify({
            pagina: 1,
            qtdPaginas: 1,
            totalRegistros: 3,
            resultado: [
              {
                id: 63533157,
                idProcesso: 1001,
                numeroProcesso: '0000001-00.2025.5.02.0001',
                idDocumento: 506516846,
                nomeTipoProcessoDocumento: 'Certidão',
                descricaoDocumento: 'Certidão de devolução de ordem de pesquisa patrimonial',
              },
              {
                id: 63533158,
                idProcesso: 1001,
                numeroProcesso: '0000001-00.2025.5.02.0001',
                idDocumento: 506516847,
                nomeTipoProcessoDocumento: 'Certidão',
                descricaoDocumento: 'Certidão de Oficial de Justiça',
              },
              {
                id: 63533159,
                idProcesso: 9999,
                numeroProcesso: '0000002-00.2025.5.02.0001',
                idDocumento: 888888888,
                nomeTipoProcessoDocumento: 'Certidão',
                descricaoDocumento: 'Certidão de outro processo',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (u.pathname.endsWith('/api/escaninhos/documentos') && init?.method === 'PATCH') {
        patches.push({ url, body: JSON.parse(String(init.body)) });
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok',
    });

    const res = await limparMandadosDoProcessoNoEscaninho(1001, client);
    expect(res.ok).toBe(true);
    expect(res.idsRemovidos).toEqual([506516846, 506516847]);
    expect(res.totalEscaninho).toBe(3);
    expect(urls.some((u) => u.includes('mandadosDevolvidos=true'))).toBe(true);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual([506516846, 506516847]);
  });

  it('atualizarListaEscaninhoPreservandoFiltros clica em Filtrar preservando filtros e reaplica se perder', async () => {
    const doc = document.implementation.createHTMLDocument('escaninho');
    doc.body.innerHTML = `
      <mat-select name="FiltroTipo de petição">
        <span class="mat-select-value-text">Contestação, Réplica</span>
      </mat-select>
      <button mattooltip="Filtrar">Filtrar</button>
    `;
    let cliquesFiltrar = 0;
    const btn = doc.querySelector<HTMLButtonElement>('button[mattooltip="Filtrar"]')!;
    btn.addEventListener('click', () => {
      cliquesFiltrar++;
    });

    const r = await atualizarListaEscaninhoPreservandoFiltros(doc);
    expect(r.atualizado).toBe(true);
    expect(r.filtrosPreservados).toEqual(['Contestação', 'Réplica']);
    expect(r.reaplicouFiltros).toBe(false);
    expect(cliquesFiltrar).toBe(1);
  });

  it('finalizarPericiaPorPerito vincula estritamente ao perito da petição quando há múltiplas perícias', async () => {
    const chamadas: Array<{ method: string; url: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      chamadas.push({ method, url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });

      if (u.endsWith('/pericias') && method === 'GET') {
        return new Response(
          JSON.stringify([
            { id: 1425001, idPerito: 101, nomePerito: 'CARLOS ALBERTO MENDES', situacao: { codigo: 'L' } },
            { id: 1425063, idPerito: 202, nomePerito: 'MARIA CLARA DE SOUZA', situacao: { codigo: 'L' } },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.includes('/documentos/id/999') && method === 'GET') {
        return new Response(
          JSON.stringify({ id: 999, idSignatario: 202, nomeSignatario: 'MARIA CLARA DE SOUZA' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.endsWith('/pericias/1425063') && method === 'PATCH') {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=tok-123',
    });

    const res = await finalizarPericiaPorPerito(8689905, { idDoc: 999 }, client);
    expect(res.ok).toBe(true);
    expect(res.finalizada).toBe(true);
    expect(res.idPericia).toBe(1425063);

    const patches = chamadas.filter((c) => c.method === 'PATCH');
    expect(patches).toHaveLength(1);
    expect(patches[0]!.url).toContain('/pje-comum-api/api/processos/id/8689905/pericias/1425063');
    expect(patches[0]!.body).toEqual({ dadosContatoPartes: [], situacao: { codigo: 'F' } });

    // Quando o perito não corresponde a nenhuma perícia, não envia PATCH
    await expect(
      finalizarPericiaPorPerito(8689905, { nomesPerito: ['PERITO DESCONHECIDO'] }, client),
    ).rejects.toThrow(/Nenhuma perícia vinculada ao perito/);
    expect(chamadas.filter((c) => c.method === 'PATCH')).toHaveLength(1);
  });

  it('100% das ações de REGRAS_PRONTAS_PETICAO resolvem independentemente de aba/categoria (por tipoAcao/modelo/nome) e cobrem os novos modelos xp*', () => {
    const grupos = criarCatalogoReferencia();
    const faltantes: string[] = [];

    for (const regra of REGRAS_PRONTAS_PETICAO) {
      for (const acao of regra.acoes) {
        if (acao.origem === 'modulo') continue;
        const hit = resolverAcaoCatalogoFlexivel(grupos, {
          id: acao.id,
          tipoAcao: acao.tipoAcao,
          nome: acao.nome,
          modelo: acao.modelo,
        });
        if (!hit) {
          faltantes.push(`${regra.id} -> ${resolverChaveAcaoRobo(acao)}`);
        }
      }
    }

    expect(faltantes).toEqual([]);

    const regraLaudo = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_pericia_laudo')!;
    expect(regraLaudo.acoes.map((a) => a.id)).toContain('mod_finalizar_pericia');

    // Desambiguação por modelo: escl Perito (Liquidação) vs Escl Perito (Conhecimento) e Lib0
    const regraEsclLiq = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_pericia_escl_liq')!;
    const hitEsclLiq = resolverAcaoCatalogoFlexivel(grupos, regraEsclLiq.acoes[0]!);
    expect(hitEsclLiq?.id).toBe('despacho_escl_perito');
    expect(String(hitEsclLiq?.payload.modelo)).toContain('aos esclarecimentos');

    const regraEsclConh = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_pericia_escl')!;
    const hitEsclConh = resolverAcaoCatalogoFlexivel(grupos, regraEsclConh.acoes[0]!);
    expect(hitEsclConh?.id).toBe('despacho_escl_perito_2');

    const regraComp = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_dir_comprovante')!;
    const hitLib0 = resolverAcaoCatalogoFlexivel(grupos, regraComp.acoes[0]!);
    expect(hitLib0?.id).toBe('autogigs_lib0');
    expect(hitLib0?.nome).toBe('Lib0');

    // Resiliência a preferências pessoais: mover botão para outra aba + renomear botão continua resolvendo via modelo!
    const gruposCustom = criarCatalogoReferencia();
    const gPet = gruposCustom.find((g) => g.id === 'peticao')!;
    const gDesp = gruposCustom.find((g) => g.id === 'despacho')!;
    const idx112 = gPet.itens.findIndex((i) => i.tipo === 'acao' && i.id === 'pet-xp112');
    const [item112] = gPet.itens.splice(idx112, 1);
    if (item112 && item112.tipo === 'acao') {
      gDesp.itens.push({
        ...item112,
        categoria: 'despacho',
        nome: 'Meu Nome Custom Renuncia',
      });
    }
    const regra112 = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_dir_renuncia_112')!;
    const hitMovidoERenomeado = resolverAcaoCatalogoFlexivel(gruposCustom, regra112.acoes[0]!);
    expect(hitMovidoERenomeado?.id).toBe('pet-xp112');
    expect(hitMovidoERenomeado?.nome).toBe('Meu Nome Custom Renuncia');

    // Testa precedência e disparo das 7 novas regras xp* conectadas do Python (8e27ab9b)
    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Descumprimento',
        fase: 'Execução',
        texto: 'Requer multa pelo descumprimento do acordo por atraso de 2 dias na parcela.',
      })?.regra?.id,
    ).toBe('pet_analise_atraso_acordo_5d');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Dilação',
        fase: 'Conhecimento',
        texto: 'Requer dilação de prazo por 48 horas para juntada.',
      })?.regra?.id,
    ).toBe('pet_analise_dilacao_curta');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Pedido',
        fase: 'Execução',
        texto: 'Requer sobrestamento para aguardar retorno dos autos principais.',
      })?.regra?.id,
    ).toBe('pet_analise_susp_autos_princ');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Acordo',
        fase: 'Conhecimento',
        texto: 'As partes requerem a homologação do acordo nos termos da minuta.',
      })?.regra?.id,
    ).toBe('pet_analise_acordo_padrao');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Documento novo',
        fase: 'Conhecimento',
        polo: 'ATIVO',
        texto: 'Juntada de documento novo relevante.',
      })?.regra?.id,
    ).toBe('pet_dir_doc_novo_rda');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Cobrança',
        fase: 'Conhecimento',
        texto: 'Requer intimação urgente do perito por laudo em atraso.',
      })?.regra?.id,
    ).toBe('pet_analise_urgencia_perito');

    expect(
      avaliarRegrasPeticao({
        tipo: 'Manifestação',
        descricao: 'Cálculos',
        fase: 'Liquidação',
        texto: 'Manifesta-se apontando ausência de planilha detalhada de cálculos.',
      })?.regra?.id,
    ).toBe('pet_analise_planilha_2d');
  });
});

describe('Robô — Isolamento de presets legados de Triagem e guarda ao abrir processo na SPA', () => {
  it('não dispara absolutamente nada (zero HTTP e zero cards/toasts) quando as rotinas estão OFF, mesmo com presets legados triagem_* ativos em pjeactions_robo_regras_v1', async () => {
    document.getElementById('robopje-feedback-host')?.remove();
    resetarExecucaoAuto();
    localStorage.removeItem('robopje_robo_estado_v1');
    localStorage.removeItem(CHAVE_REGRAS_EXTRAS);

    // Simula exatamente o localStorage legado deixado pelo antigo triagem_rotina.js
    localStorage.setItem(
      CHAVE_REGRAS_EXTRAS_LEGADA,
      JSON.stringify([
        {
          id: 'triagem_fluxo_b2_incompetencia',
          nome: 'Triagem — Fluxo B2: Incompetência Territorial',
          ativa: true,
          gatilho: 'ao_abrir_processo',
          etapa2: { tipo: 'executar_rotina', rotinaId: 'triagem_inicial', filtro: 'b2_incompetencia' },
          acoes: [{ origem: 'modulo', id: 'mod_triagem_comentar', nome: 'Triagem: Salvar comentário GIGS' }],
        },
        {
          id: 'triagem_fluxo_d_docs',
          nome: 'Triagem — Fluxo D: Falta Docs Essenciais',
          ativa: true,
          gatilho: 'ao_abrir_processo',
          etapa2: { tipo: 'executar_rotina', rotinaId: 'triagem_inicial', filtro: 'd_docs' },
          acoes: [{ origem: 'modulo', id: 'mod_triagem_comentar', nome: 'Triagem: Salvar comentário GIGS' }],
        },
      ]),
    );

    const chamadas: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      getCookieString: () => 'Xsrf-Token=tok',
      fetchFn: async (input) => {
        chamadas.push(String(input));
        return jsonResponse({});
      },
    });

    const resOff = await executarRegrasAoAbrir({
      idProcesso: 777888,
      pathname: '/pjekz/processo/777888/detalhe',
      client,
    });

    // Rotinas OFF => zero execuções, zero requisições HTTP, zero cards/toasts na tela
    expect(resOff).toEqual([]);
    expect(chamadas).toEqual([]);
    expect(document.getElementById('robopje-feedback-host')).toBeNull();
    // E a migração expurgou definitivamente os presets órfãos de Triagem
    expect(carregarRegrasExtras()).toEqual([]);

    localStorage.removeItem(CHAVE_REGRAS_EXTRAS);
    localStorage.removeItem(CHAVE_REGRAS_EXTRAS_LEGADA);
    resetarExecucaoAuto();
  });

  it('quando robo_triagem está explicitamente ON, ignora silenciosamente processos fora da tarefa Triagem Inicial', async () => {
    document.getElementById('robopje-feedback-host')?.remove();
    resetarExecucaoAuto();
    localStorage.setItem(
      'robopje_robo_estado_v1',
      JSON.stringify({
        robo_triagem: { ativo: true },
        robo_peticao: { ativo: false },
        robo_domicilio: { ativo: false },
      }),
    );
    salvarRegrasExtras([
      {
        id: 'preset_triagem_legada',
        nome: 'Triagem Inicial Automática',
        ativa: true,
        gatilho: 'ao_abrir_processo',
        etapa2: { tipo: 'executar_rotina', rotinaId: 'triagem_inicial' },
        acoes: [],
      },
    ]);

    expect(
      ehRegraTriagemLegada({
        id: 'preset_triagem_legada',
        nome: 'Triagem Inicial Automática',
        etapa2: { tipo: 'executar_rotina', rotinaId: 'triagem_inicial' },
      }),
    ).toBe(true);

    const chamadas: string[] = [];
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      getCookieString: () => 'Xsrf-Token=tok',
      fetchFn: async (input) => {
        const url = String(input);
        chamadas.push(url);
        if (url.includes('/tarefas')) {
          return jsonResponse([{ id: 901, nome: 'Aguardando cumprimento de acordo' }]);
        }
        if (url.endsWith('/processos/id/777888')) {
          return jsonResponse({
            id: 777888,
            numero: '0000001-00.2025.5.02.0001',
            labelFaseProcessual: 'Execução',
          });
        }
        return jsonResponse([]);
      },
    });

    const res = await executarRegrasAoAbrir({
      idProcesso: 777888,
      pathname: '/pjekz/processo/777888/detalhe',
      client,
    });

    expect(res).toHaveLength(1);
    expect(res[0]?.id).toBe('robo_triagem');
    expect(res[0]?.ok).toBe(true);
    expect(res[0]?.executada).toBe(false);
    // Nenhum card de progresso nem toast pode ter sido criado no DOM
    expect(document.getElementById('robopje-feedback-host')).toBeNull();
    // Não deve ter lido timeline nem postado comentário GIGS
    expect(chamadas.some((u) => u.includes('/timeline'))).toBe(false);
    expect(chamadas.some((u) => u.includes('/comentario'))).toBe(false);

    // E quando a tarefa atual realmente é "Triagem Inicial", a guarda reconhece como elegível
    const clientTriagem = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      getCookieString: () => 'Xsrf-Token=tok',
      fetchFn: async () => jsonResponse([{ idTarefa: 15, nomeTarefa: 'Triagem Inicial' }]),
    });
    const chk = await processoEstaEmTriagemInicial(888999, clientTriagem);
    expect(chk.elegivel).toBe(true);
    expect(chk.nomeTarefa).toBe('Triagem Inicial');

    localStorage.removeItem('robopje_robo_estado_v1');
    salvarRegrasExtras([]);
    resetarExecucaoAuto();
  });
});

describe('Vínculos de botões por módulo/rotina (sem ações escondidas)', () => {
  it('resolve botões customizados pelo usuário em AUD, DOM e Triagem, herda variantes e bloqueia quando ausente/desativado', async () => {
    salvarVinculosModulos({});
    const catalogoNovoUsuario: GrupoAcoes[] = [
      {
        id: 'anexar',
        nome: 'Anexar',
        icone: '📎',
        itens: [
          {
            tipo: 'acao',
            id: 'meu_link_aud',
            categoria: 'anexar',
            nome: 'Link da Audiência',
            cor: '#0284c7',
            payload: { modelo: 'meu_link' },
          },
        ],
      },
      {
        id: 'comunicacao',
        nome: 'PEC',
        icone: '✉️',
        itens: [
          {
            tipo: 'acao',
            id: 'minha_notif_ar',
            categoria: 'comunicacao',
            nome: 'Notificação AR Custom',
            cor: '#15803d',
            payload: { modelo: 'ar_vara_custom', tipo: 'Notificação Inicial' },
          },
        ],
      },
    ];

    // Sem vínculo e sem botão padrão no catálogo do usuário => nao_configurado (nada oculto!)
    expect(resolverSlotModulo('dom_pec_arord', catalogoNovoUsuario).status).toBe('nao_configurado');
    expect(resolverSlotModulo('aud_gravacao', catalogoNovoUsuario).status).toBe('nao_configurado');
    await expect(
      juntarResultadoCartaViaApi({
        idProcesso: 123,
        htmlJuntada: '<p>teste</p>',
        catalogo: catalogoNovoUsuario,
      }),
    ).rejects.toThrow(/Botão de Carta não vinculado/i);

    // Usuário escolhe seus próprios botões
    definirVinculoSlot(
      'aud_gravacao',
      criarConfigBotaoParaSlot(catalogoNovoUsuario[0]!.itens[0] as AcaoBotaoItem),
    );
    definirVinculoSlot(
      'dom_pec_arord',
      criarConfigBotaoParaSlot(catalogoNovoUsuario[1]!.itens[0] as AcaoBotaoItem),
    );

    expect(encontrarBotaoGravacaoNoCatalogo(catalogoNovoUsuario)?.id).toBe('meu_link_aud');
    expect(resolverSlotModulo('dom_pec_arord', catalogoNovoUsuario).acao?.id).toBe('minha_notif_ar');
    // Variante opcional seg/ter/sex herda automaticamente o botão principal escolhido
    const herdado = resolverSlotModulo('dom_pec_arordv', catalogoNovoUsuario);
    expect(herdado.status).toBe('herdado');
    expect(herdado.acao?.id).toBe('minha_notif_ar');

    // Desativar slot explicitamente pula sem executar
    definirVinculoSlot('aud_gravacao', { modo: 'desativado' });
    expect(encontrarBotaoGravacaoNoCatalogo(catalogoNovoUsuario)).toBeNull();

    // Na Petição, regras apontando para botões que não existem no catálogo do usuário novo são sinalizadas
    const regraPericia = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_pericia_laudo')!;
    const check = verificarVinculosRegraPeticao(regraPericia, catalogoNovoUsuario);
    expect(check.ok).toBe(false);
    expect(check.ausentes.length).toBeGreaterThan(0);

    salvarVinculosModulos({});
    salvarCatalogoUsuario(criarCatalogoReferencia());
  });

  it('Triagem inicial detecta pedidos liquidados multi-linha, responsabilidade subsidiária e prevenção via associadosSistema decidindo bucket_c corretamente', () => {
    const res = analisarTriagemInicial({
      idProcesso: 999111,
      processo: {
        id: 999111,
        numero: '0000001-00.2025.5.02.0001',
        classeJudicial: { sigla: 'ATOrd' },
        valorDaCausa: 80905.27,
        juizoDigital: false,
      },
      ativos: [
        {
          nome: 'Autor Exemplo',
          documento: '11122233344',
          endereco: { nroCep: '05665010', logradouro: 'Rua Teste', municipio: 'São Paulo', uf: 'SP' },
        },
      ],
      passivos: [
        {
          nome: 'Prestadora Alfa Ltda',
          documento: '11222333000144',
          endereco: { nroCep: '05729140' },
        },
        {
          nome: 'Tomadora Beta S.A.',
          documento: '55666777000188',
          endereco: { nroCep: '05729140' },
        },
      ],
      anexosIniciais: [
        { id: 1, tipo: 'Procuração', titulo: 'Procuração' },
        { id: 2, tipo: 'Cadastro de Pessoas Físicas (CPF)', titulo: 'RG + CPF' },
      ],
      audiencias: [{ status: 'Designada', dataInicio: '2027-04-12T09:20:00' }],
      associadosSistema: [
        {
          numeroProcesso: '0000002-00.2025.5.02.0001',
          situacao: 'Prevenção',
          status: 'Acolhida',
          fase: 'Arquivados',
        },
      ],
      textoInicial: [
        'EXCELENTÍSSIMO SENHOR JUIZ DO TRABALHO',
        'A autora prestou serviços terceirizados à segunda reclamada (tomadora de serviços), requerendo sua condenação subsidiária.',
        'Diante do exposto, requer o recebimento do adicional de periculosidade sobre a remuneração.',
        'DOS PEDIDOS',
        'a) Adicional de periculosidade no importe de R$ 5.809,61;',
        'b) Dano moral no valor de R$ 30.000,00;',
        'c) Reflexos em férias + 1/3 de R$ 618,90.',
      ].join('\n'),
    });

    expect(res.fluxoPrincipal).toBe('bucket_c');
    expect(res.despachoRecomendado).toBe('ato_vpp');
    expect(res.flags).not.toContain('c_pedidos');
    expect(res.flags).toContain('litispendencia');
    expect(res.flags).toContain('responsabilidade');
    expect(res.alertas.some((a) => a.includes('0000002-00.2025.5.02.0001'))).toBe(true);
    expect(res.okItens.some((o) => o.includes('Pedidos liquidados: 3 valor(es)'))).toBe(true);
    expect(res.okItens.some((o) => o.includes('2 reclamadas com pedido de responsabilidade subsidiaria'))).toBe(true);
  });

  it('decidirCitacaoTriagem em fluxo misto (domicílio + correio) respeita textos customizados de comentário GIGS', () => {
    const cit = decidirCitacaoTriagem({
      passivos: [
        { nome: 'Empresa Domicílio Ltda', documento: '11222333000144', domicilioEletronico: true },
        { nome: 'Empresa Correio Ltda', documento: '55666777000188', domicilioEletronico: false },
      ],
      tipoClasse: 'ATOrd',
      dataAudiencia: '2027-04-12T09:20:00',
      textosComentario: {
        mistoDomicilioCorreio: 'Equipe - citação',
      },
    });
    expect(cit.modoCitacao).toBe('misto_domicilio_correio');
    expect(cit.executarPec).toBe(true);
    expect(cit.pecModelo).toBe('pec_ordv');
    expect(cit.comentarioGigs).toBe('Equipe - citação');
  });

  it('assinarRascunhosDetectados despacha a ação correta para comunicação, documento e ato judicial', async () => {
    const urlsAbertas: string[] = [];
    const postVista = vi.fn().mockResolvedValue({ data: { idTarefa: 506, nomeTarefa: 'Assinar despacho' } });
    const mockClient = {
      request: vi.fn().mockImplementation((url: string, init?: { method?: string }) => {
        if (url.includes('/tarefas') && (!init?.method || init.method === 'GET')) {
          return Promise.resolve({
            data: [{ idTarefa: 503, nomeTarefa: 'Elaborar despacho', caminhoRecursoTarefa: 'minutar' }],
          });
        }
        if (url.includes('/conclusao/vista')) {
          return postVista(url, init);
        }
        return Promise.resolve({ data: {} });
      }),
    } as unknown as PjeApiClient;

    const res = await assinarRascunhosDetectados(
      777888,
      [
        {
          id: 101,
          tipo: 'Intimação',
          titulo: 'Intimação parte',
          categoria: 'comunicacao',
          labelCategoria: 'Minuta de Comunicação',
          url: '/pjekz/processo/777888/comunicacoesprocessuais/minutas',
          texto: 'Intimação',
          raw: { id: 101 },
        },
        {
          id: 102,
          tipo: 'Intimação',
          titulo: 'Intimação 2',
          categoria: 'comunicacao',
          labelCategoria: 'Minuta de Comunicação',
          url: '/pjekz/processo/777888/comunicacoesprocessuais/minutas',
          texto: 'Intimação',
          raw: { id: 102 },
        },
        {
          id: 201,
          tipo: 'Certidão',
          titulo: 'Certidão Infojud',
          categoria: 'documento',
          labelCategoria: 'Rascunho de Certidão',
          url: '/pjekz/processo/777888/documento/anexar',
          texto: 'Certidão',
          raw: { id: 201 },
        },
        {
          id: 301,
          tipo: 'Despacho',
          titulo: 'Despacho saneador',
          categoria: 'ato_judicial',
          labelCategoria: 'Minuta de Despacho',
          url: '/pjekz/processo/777888/tarefa/503/minutar',
          texto: 'Despacho',
          raw: { id: 301 },
        },
      ],
      {
        client: mockClient,
        abrirUrl: (u) => urlsAbertas.push(u),
        pathname: '/pjekz/processo/777888/detalhe',
      },
    );

    expect(res.ok).toBe(true);
    expect(res.falhas).toHaveLength(0);
    expect(res.executados).toHaveLength(3); // deduplicou os 2 de comunicação em 1 ação
    expect(urlsAbertas.some((u) => u.endsWith('/comunicacoesprocessuais/minutas'))).toBe(true);
    expect(urlsAbertas.some((u) => u.includes('/documento/anexar?robopje_assinar=1'))).toBe(true);
    expect(postVista).toHaveBeenCalledTimes(1);
    expect(postVista.mock.calls[0]?.[0]).toContain('/tarefas/503/conclusao/vista');
  });

  it('excepciona minuta de despacho/decisão/sentença cuja tarefa já mudou para "Assinar ..."', async () => {
    const urlsAbertas: string[] = [];
    const postVista = vi.fn();
    const mockClient = {
      request: vi.fn().mockImplementation((url: string, init?: { method?: string }) => {
        if (url.includes('/timeline')) {
          return Promise.resolve({
            data: [
              { id: 401, tipo: 'Despacho', titulo: 'Despacho já enviado' },
              { id: 402, tipo: 'Certidão', titulo: 'Certidão pendente' },
            ],
          });
        }
        if (url.includes('/tarefas') && (!init?.method || init.method === 'GET')) {
          return Promise.resolve({
            data: [{ idTarefa: 506, nomeTarefa: 'Assinar despacho', caminhoRecursoTarefa: 'assinar' }],
          });
        }
        if (url.includes('/conclusao/vista')) {
          return postVista(url, init);
        }
        return Promise.resolve({ data: {} });
      }),
    } as unknown as PjeApiClient;

    const det = await executarReconhecerRascunhoTimeline(888999, mockClient, { abrirAba: false });
    expect(det.itens).toHaveLength(2);
    const desp = det.itens.find((i) => i.categoria === 'ato_judicial');
    expect(desp?.jaEmAssinatura).toBe(true);

    // Somente a certidão conta como assinável; o despacho em "Assinar despacho" é excepcionado
    const assinaveis = filtrarRascunhosAssinaveis(det.itens);
    expect(assinaveis).toHaveLength(1);
    expect(assinaveis[0]?.categoria).toBe('documento');

    // Mesmo se passar todos os itens para assinarRascunhosDetectados, NÃO envia despacho novamente nem abre /assinar
    const res = await assinarRascunhosDetectados(888999, det.itens, {
      client: mockClient,
      abrirUrl: (u) => urlsAbertas.push(u),
      pathname: '/pjekz/processo/888999/detalhe',
    });
    expect(res.ok).toBe(true);
    expect(res.executados).toHaveLength(1);
    expect(res.executados[0]?.categoria).toBe('documento');
    expect(postVista).not.toHaveBeenCalled();
    expect(urlsAbertas.some((u) => u.includes('/assinar'))).toBe(false);
    expect(urlsAbertas.some((u) => u.includes('/documento/anexar?robopje_assinar=1'))).toBe(true);

    // Se houver APENAS despacho já em "Assinar despacho", nenhum item conta e nada é executado
    const resSoDespacho = await assinarRascunhosDetectados(888999, desp ? [desp] : [], {
      client: mockClient,
      abrirUrl: (u) => urlsAbertas.push(u),
      pathname: '/pjekz/processo/888999/detalhe',
    });
    expect(resSoDespacho.executados).toHaveLength(0);
    expect(postVista).not.toHaveBeenCalled();
  });

  it('classifica Certidão "Rastreamentos e-Carta" (minuta/A no topo da timeline) como documento e não como comunicação', async () => {
    const urlsAbertas: string[] = [];
    const mockClient = {
      request: vi.fn((url: string) => {
        if (url.includes('/timeline')) {
          return Promise.resolve({
            data: [
              {
                id: 503063538,
                tipo: 'Certidão',
                titulo: 'Certidão de Publicação no DJEN',
                data: '2026-11-30T01:42:23',
                idSignatario: 7177193,
              },
              {
                id: 503664191,
                idUnicoDocumento: '083d3b1',
                tipo: 'Certidão',
                titulo: 'Rastreamentos e-Carta',
                expediente: false,
              },
            ],
          });
        }
        if (url.endsWith('/documentos/minuta/A/metadados')) {
          return Promise.resolve({
            data: {
              id: 503664191,
              idUnicoDocumento: '083d3b1',
              tipo: 'Certidão',
              titulo: 'Rastreamentos e-Carta',
              codTipoMinuta: 'A',
              assinado: false,
              ativo: true,
            },
          });
        }
        return Promise.resolve({ data: {} });
      }),
    } as unknown as PjeApiClient;

    const det = await executarReconhecerRascunhoTimeline(8167913, mockClient, { abrirAba: false });
    expect(det.encontrado).toBe(true);
    expect(det.itens).toHaveLength(1);
    expect(det.principal?.categoria).toBe('documento');
    expect(det.principal?.labelCategoria).toBe('Rascunho de Certidão');
    expect(det.principal?.url).toContain('/pjekz/processo/8167913/documento/anexar');

    const res = await assinarRascunhosDetectados(8167913, det.itens, {
      client: mockClient,
      abrirUrl: (u) => urlsAbertas.push(u),
      pathname: '/pjekz/processo/8167913/detalhe',
    });
    expect(res.ok).toBe(true);
    expect(res.executados).toHaveLength(1);
    expect(res.executados[0]?.categoria).toBe('documento');
    expect(urlsAbertas).toHaveLength(1);
    expect(urlsAbertas[0]).toContain('/pjekz/processo/8167913/documento/anexar?robopje_assinar=1');
  });

  it('Contrarrazões em Conhecimento: classifica decisão de admissibilidade de RO (rcte/rcda/ambas) e libera Remessa 2º Grau apenas quando todas as partes obrigadas (adv + PJDP) apresentaram contrarrazões', async () => {
    expect(
      classificarDecisaoAdmissibilidadeRo(
        'Presentes os pressupostos de admissibilidade, recebo o recurso ordinário interposto pelo reclamante. Intimem-se as reclamadas para contrarrazões no prazo legal.',
      ),
    ).toBe('rcte');
    expect(
      classificarDecisaoAdmissibilidadeRo(
        'Recebo o recurso ordinário interposto pela reclamada. Intime-se o reclamante para apresentar contrarrazões.',
      ),
    ).toBe('rcda');
    expect(
      classificarDecisaoAdmissibilidadeRo(
        'Recebo os recursos ordinários interpostos pelas partes. Intimem-se as partes para contrarrazões recíprocas.',
      ),
    ).toBe('ambas');

    const docsBase = [
      { id: 100, tipo: 'Sentença', titulo: 'Sentença' },
      { id: 200, tipo: 'Decisão', titulo: 'Decisão de Admissibilidade' },
    ];
    const reusComPjdp = [
      { nome: 'EMPRESA ALFA LTDA', representantes: [{ nome: 'DR. CARLOS SILVA' }] },
      { nome: 'MUNICIPIO DE SAO PAULO', tipo: 'Ente Público', representantes: [] },
    ];

    // 1) RO do reclamante: só 1 reclamada apresentou contrarrazões (falta PJDP) -> false (apagar)
    const prontaRcteFalta = await avaliarContrarrazoesProntaRemessa(
      9001,
      [
        { id: 301, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'DR. CARLOS SILVA' },
        ...docsBase,
      ] as never,
      { fase: 'Conhecimento', polo: 'passivo', assinante: 'DR. CARLOS SILVA', partes: { reus: reusComPjdp } },
      async (id) =>
        id === 200
          ? 'Recebo o recurso ordinário interposto pelo reclamante. Intimem-se as reclamadas para contrarrazões.'
          : '',
    );
    expect(prontaRcteFalta).toBe(false);

    // 2) RO do reclamante: reclamada com adv + PJDP apresentaram contrarrazões -> true (Remessa 2º Grau)
    const prontaRcteOk = await avaliarContrarrazoesProntaRemessa(
      9001,
      [
        { id: 302, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'Procurador do Municipio de Sao Paulo' },
        { id: 301, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'DR. CARLOS SILVA' },
        ...docsBase,
      ] as never,
      { fase: 'Conhecimento', polo: 'passivo', assinante: 'Procurador do Municipio de Sao Paulo', partes: { reus: reusComPjdp } },
      async (id) =>
        id === 200
          ? 'Recebo o recurso ordinário interposto pelo reclamante. Intimem-se as reclamadas para contrarrazões.'
          : '',
    );
    expect(prontaRcteOk).toBe(true);

    // 3) RO da reclamada: reclamante apresentou contrarrazões -> true (Remessa 2º Grau)
    const prontaRcdaOk = await avaliarContrarrazoesProntaRemessa(
      9002,
      [
        { id: 301, tipo: 'Contrarrazões', tipoPolo: 'ATIVO', nomeUsuario: 'DRA. MARIA' },
        ...docsBase,
      ] as never,
      { fase: 'Conhecimento', polo: 'ativo', assinante: 'DRA. MARIA', partes: { reus: reusComPjdp } },
      async (id) =>
        id === 200
          ? 'Recebo o recurso ordinário interposto pela reclamada. Intime-se o reclamante para contrarrazões.'
          : '',
    );
    expect(prontaRcdaOk).toBe(true);

    // 4) RO de ambas: falta reclamante -> false; com reclamante + todas reclamadas -> true
    const prontaAmbasFalta = await avaliarContrarrazoesProntaRemessa(
      9003,
      [
        { id: 302, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'Procurador do Municipio de Sao Paulo' },
        { id: 301, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'DR. CARLOS SILVA' },
        ...docsBase,
      ] as never,
      { fase: 'Conhecimento', polo: 'passivo', assinante: 'Procurador do Municipio de Sao Paulo', partes: { reus: reusComPjdp } },
      async (id) =>
        id === 200
          ? 'Recebo os recursos ordinários interpostos pelas partes. Intimem-se as partes para contrarrazões recíprocas.'
          : '',
    );
    expect(prontaAmbasFalta).toBe(false);

    const prontaAmbasOk = await avaliarContrarrazoesProntaRemessa(
      9003,
      [
        { id: 303, tipo: 'Contrarrazões', tipoPolo: 'ATIVO', nomeUsuario: 'DRA. MARIA' },
        { id: 302, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'Procurador do Municipio de Sao Paulo' },
        { id: 301, tipo: 'Contrarrazões', tipoPolo: 'PASSIVO', nomeUsuario: 'DR. CARLOS SILVA' },
        ...docsBase,
      ] as never,
      { fase: 'Conhecimento', polo: 'ativo', assinante: 'DRA. MARIA', partes: { reus: reusComPjdp } },
      async (id) =>
        id === 200
          ? 'Recebo os recursos ordinários interpostos pelas partes. Intimem-se as partes para contrarrazões recíprocas.'
          : '',
    );
    expect(prontaAmbasOk).toBe(true);

    // 5) Regra no catálogo: pronta -> mod_remessa_2_grau; não pronta -> fallback pet_rec_contrarrazoes (acoes: [])
    const rRem = avaliarGrupoPeticao('recurso', {
      tipo: 'Contrarrazões',
      fase: 'Conhecimento',
      contrarrazoesProntaRemessa: true,
    });
    expect(rRem.regra?.id).toBe('pet_rec_contrarrazoes_remessa');
    expect(rRem.acoes.map((a) => a.id)).toEqual(['mod_remessa_2_grau']);

    const rSkip = avaliarGrupoPeticao('recurso', {
      tipo: 'Contrarrazões',
      fase: 'Conhecimento',
      contrarrazoesProntaRemessa: false,
    });
    expect(rSkip.regra?.id).toBe('pet_rec_contrarrazoes');
    expect(rSkip.acoes).toEqual([]);
  });

  it('reconhece laudo pericial do perito mesmo quando papelUsuario vem vazio', () => {
    expect(
      detectarEhPerito({
        id: 507230963,
        tipo: 'Apresentação de Laudo Pericial',
        titulo: 'Apresentação de Laudo Pericial',
        tipoPolo: 'Perito',
        nomeSignatario: 'ALEXANDRE MARCOS INACO CIRINO',
      } as never),
    ).toBe(true);

    expect(
      detectarEhPerito({
        id: 506527556,
        tipo: 'Manifestação',
        titulo: 'Manifestação',
        tipoPolo: 'ativo',
        nomeSignatario: 'ALEXANDRE CASCIANO',
      } as never),
    ).toBe(false);
  });

  it('solicita esclarecimentos ao perito somente quando todas as partes habilitadas se manifestaram sobre o laudo', () => {
    const ativo = parteHabilitadaLaudo('ativo', {
      nome: 'TATIANE BARBOSA DE SOUZA',
      representantes: [{ nome: 'PAULO FERNANDO CARDOSO SIMOES' }],
    });
    const passivo = parteHabilitadaLaudo('passivo', {
      nome: 'COMPANHIA BRASILEIRA DE DISTRIBUICAO',
      representantes: [{ nome: 'THIAGO MAHFUZ VEZZI' }],
    });
    if (!ativo || !passivo) throw new Error('Partes de teste sem advogado');

    const docPassivo = {
      tipo: 'Impugnação',
      titulo: 'Impugnação',
      polo: 'passivo',
      autor: 'THIAGO MAHFUZ VEZZI',
      texto:
        'Vem apresentar impugnação ao laudo pericial, discordando da conclusão pelo enquadramento em insalubridade.',
    };
    const docAtivo = {
      tipo: 'Manifestação',
      titulo: 'Concordância ao laudo',
      polo: 'ativo',
      autor: 'PAULO FERNANDO CARDOSO SIMOES',
      texto: 'Em cumprimento à determinação, manifesta concordância com o laudo apresentado pelo perito.',
    };

    expect(avaliarManifestacoesLaudoCompletas([ativo, passivo], [docPassivo])).toBe(false);
    expect(avaliarManifestacoesLaudoCompletas([ativo, passivo], [docPassivo, docAtivo])).toBe(true);

    const avaliacao = avaliarGrupoPeticao('analise', {
      fase: 'Conhecimento',
      polo: 'ativo',
      ehPerito: false,
      texto: 'Concordância ao laudo. Manifestação da reclamante sobre o laudo pericial apresentado.',
      audienciaDesignadaTipo: 'Encerramento de instrução por videoconferência',
      timelineDocs: [{ tipo: 'Apresentação de Laudo Pericial', titulo: 'Laudo Pericial Ambiental' }],
      textosAtosJudiciais: {
        despacho: [
          'Intimem-se as partes para ciência do laudo técnico apresentado pelo perito e, querendo, manifestarem-se em cinco dias.',
        ],
      },
    });
    expect(avaliacao.regra?.id).toBe('pet_analise_manifestacao_laudo_esclarecimentos');
    expect(avaliacao.acoes.map((a) => a.id)).toContain('mod_solicitar_esclarecimentos_perito');
  });

  it('executa Provgarantia no cumprimento provisório com garantia integral por depósito judicial após homologação', () => {
    const ctx = {
      fase: 'Execução',
      classeJudicial: 'CumPrSe Cumprimento Provisório de Sentença',
      polo: 'passivo',
      tipo: 'Manifestação',
      titulo: 'Manifestação',
      ehPerito: false,
      temAnexo: true,
      texto:
        'Execução provisória – Autos principais nº 0000001-00.2025.5.02.0001. ' +
        'Em cumprimento à decisão, a reclamada vem comprovar garantia integral do juízo. ' +
        'Valor de R$ 143.585,10 por meio do depósito judicial, conforme guia e comprovante anexos, ' +
        'além de depósito recursal nos autos principais. Requer aguardar o retorno do feito principal.',
      textosAtosJudiciais: {
        qualquer: [
          'Vistos. Homologo os cálculos do expert, fixando o crédito do autor em R$ 110.014,97.',
        ],
      },
    };

    const avaliacao = avaliarGrupoPeticao('analise', ctx as never);
    expect(avaliacao.regra?.id).toBe('pet_analise_provgarantia_garantia_provisoria');
    expect(avaliacao.acoes.map((a) => a.id)).toContain('mod_provgarantia');

    const semHomologacao = avaliarGrupoPeticao('analise', {
      ...ctx,
      textosAtosJudiciais: { qualquer: ['Despacho de mero expediente.'] },
    } as never);
    expect(semHomologacao.regra?.id).not.toBe('pet_analise_provgarantia_garantia_provisoria');
  });

  it('reconhece descrição com pagamento e pedido de extinção como comprovante de acordo (0000001-00.2025.5.02.0001)', () => {
    const ctx = {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Manifestação',
      titulo: 'TBforte: Comprova pagamento e requer extinção',
      descricao: 'TBforte: Comprova pagamento e requer extinção',
      temAnexo: true,
      texto:
        'TBFORTE SEGURANÇA E TRANSPORTE DE VALORES LTDA. vem, em atenção ao acordo celebrado entre as partes, ' +
        'exibir e requerer a juntada do depósito bancário no valor total de R$ 4.000,00, relativos ao crédito do Reclamante. ' +
        'Demonstrado o cumprimento de todas as obrigações pela Reclamada, requer determinar a extinção, ' +
        'nos termos do artigo 924, II do CPC.',
      textosAtosJudiciais: {
        ata: [
          'Ata da Audiência. CONCILIAÇÃO : TBFORTE pagará ao reclamante R$ 4.000,00 em troca de quitação do postulado na inicial. Ajustam cláusula penal. A presente ata registra o acordo.',
        ],
      },
    };

    const direto = avaliarRegrasPeticao(ctx as never, { grupo: 'diretos' });
    expect(direto.regra?.id).toBe('pet_dir_comprovante_acordo_exti');
    expect(direto.acoes.map((a) => a.nome)).toEqual(['ExtiAcordo']);

    const analise = avaliarRegrasPeticao(ctx as never, { grupo: 'analise' });
    expect(analise.regra?.id).toBe('pet_analise_comprovante_acordo_exti');
    expect(analise.acoes.map((a) => a.nome)).toEqual(['ExtiAcordo']);
  });

  it('não despacha Assist quando a petição é peticionamento avulso do assistente ou já há despacho de admissão', () => {
    const textoDespachoAdmissao =
      'Cientes as partes da admissão dos assistentes técnicos indicados, ou que venham a ser nomeados futuramente, por quaisquer dos litigantes, independentemente de novo despacho, autorizado o comparecimento ao local da perícia.';
    const avulsa = {
      fase: 'Conhecimento',
      tipo: 'Manifestação',
      titulo: 'Peticionamento Avulso',
      descricao: 'Peticionamento Avulso',
      polo: 'Advogado',
      ehPerito: false,
      texto:
        'FÁBIO ARRUDA PROTO, assistente técnico indicado pela reclamada e aceito por Vossa Excelência, ' +
        'vem apresentar suas conclusões no parecer técnico que se segue.',
      textosAtosJudiciais: { despacho: [textoDespachoAdmissao] },
    };
    const rAvulsa = avaliarRegrasPeticao(avulsa as never, { grupo: 'analise' });
    expect(rAvulsa.regra?.id).not.toBe('pet_analise_assistente_texto');
    expect(rAvulsa.acoes.map((a) => a.nome)).not.toContain('Assist');

    const indicacaoParte = {
      fase: 'Conhecimento',
      tipo: 'Manifestação',
      descricao: 'Indicação de Assistente',
      polo: 'passivo',
      ehPerito: false,
      texto: 'A reclamada vem indicar assistente técnico para acompanhar a perícia.',
    };
    const rIndicacao = avaliarRegrasPeticao(indicacaoParte as never, { grupo: 'analise' });
    expect(rIndicacao.regra?.id).toBe('pet_analise_assistente_texto');
    expect(rIndicacao.acoes.map((a) => a.nome)).toEqual(['aud', 'Assist']);

    const rComDespacho = avaliarRegrasPeticao(
      { ...indicacaoParte, textosAtosJudiciais: { despacho: [textoDespachoAdmissao] } } as never,
      { grupo: 'analise' },
    );
    expect(rComDespacho.acoes.map((a) => a.nome)).not.toContain('Assist');
  });

  it('exclui renúncia do art. 112, § 2º, da regra pet_dir_renuncia_112', () => {
    const tipo = 'Apresentação de Renúncia de Procuração/Substabelecimento';

    expect(
      avaliarGrupoPeticao('diretos', {
        tipo,
        texto: 'Apresenta renúncia ao mandato nos termos do art. 112 do CPC.',
      }).regra?.id,
    ).toBe('pet_dir_renuncia_112');

    expect(
      avaliarGrupoPeticao('diretos', {
        tipo,
        texto:
          'Apresenta renúncia ao mandato com fundamento no artigo 112, § 2º, do CPC; a parte continuará sendo representada por outros advogados.',
      }).regra?.id,
    ).toBeUndefined();
  });

  it('exige núcleo de juntada JUCESP/IDPJ em texto_pedidos na pet_analise_juntada_jucesp_idpj', () => {
    const despachosJucesp = {
      despacho: [
        'Concedo prazo para a exequente apresentar ficha JUCESP cadastral simplificada e readequar o IDPJ, se houver alteração societária.',
      ],
    };

    // 0000001-00.2025.5.02.0001: menções históricas no corpo não bastam quando os pedidos são apenas pesquisas patrimoniais
    const resAuditoria = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'A exequente está incluída no polo passivo por desconsideração inversa da personalidade jurídica (ID 31ac48f). As fichas cadastrais da JUCESP foram juntadas aos autos em 04/12/2024.\n\n' +
        'DOS PEDIDOS\nDiante do exposto, requer: 1) a penhora das quotas sociais do executado; 2) a consulta ao CCS-Bacen; 3) a pesquisa INFOJUD das declarações posteriores a 2022.',
      textosAtosJudiciais: despachosJucesp,
    });
    expect(resAuditoria.regra?.id).toBe('pet_analise_ccs');

    // Petição real de juntada da ficha no IDPJ continua casando com a regra específica
    const resJuntada = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'DOS PEDIDOS\nRequer a juntada da ficha cadastral da JUCESP e o prosseguimento do IDPJ.',
      textosAtosJudiciais: despachosJucesp,
    });
    expect(resJuntada.regra?.id).toBe('pet_analise_juntada_jucesp_idpj');
  });

  it('exclui manifestação sobre resposta de ofício da pet_analise_cartoes (0000001-00.2025.5.02.0001)', () => {
    const regraCartoes = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_cartoes');
    expect(regraCartoes).toBeDefined();

    // Caso 1: manifestação sobre respostas aos ofícios + despacho anterior de ofício/aguarde-se resposta
    const ctxManifestacao = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'A exequente vem se manifestar sobre as respostas aos ofícios expedidos às operadoras de cartão PagSeguro, Cielo, Stone e Getnet.\n\n' +
        'DOS PEDIDOS\nDiante do exposto, requer a realização de pesquisa patrimonial via SNIPER.',
      textosAtosJudiciais: {
        despacho: [
          'Aguarde-se resposta ao ofício por trinta dias.',
          'DESPACHO COM FORÇA DE OFÍCIO. Intime-se a exequente para se manifestar.',
        ],
      },
    };
    expect(avaliarAnalise(ctxManifestacao, regraCartoes!.analise)).toBe(false);
    expect(avaliarGrupoPeticao('analise', ctxManifestacao).regra?.id).toBe('pet_analise_sniper');

    // Caso 2: pedido real de expedição de ofício a operadoras de cartão na seção de pedidos
    const ctxPedido = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto:
        'DOS PEDIDOS\nDiante do exposto, requer a expedição de ofício às operadoras de cartão Cielo, Stone e Getnet.',
    };
    expect(avaliarAnalise(ctxPedido, regraCartoes!.analise)).toBe(true);
    expect(avaliarGrupoPeticao('analise', ctxPedido).regra?.id).toBe('pet_analise_cartoes');
  });

  it('reconhece anotação de saída em CTPS digital como cumprimento de obrigação de fazer (0000001-00.2025.5.02.0001)', () => {
    const res = avaliarGrupoPeticao('diretos', {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Manifestação',
      texto: 'vem requerer a juntada da anotação de saída em CTPS (digital), para que surtam os efeitos de direito.',
    });
    expect(res.regra?.id).toBe('pet_dir_obrig_cumprida');
  });

  it('ignora planilha da Secretaria em pet_dir_calculos e mantém comprovante em 0000001-00.2025.5.02.0001', () => {
    const regraCalculos = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_dir_calculos');
    expect(regraCalculos).toBeDefined();
    const ctxPlanilha = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Planilha de Atualização de Cálculos',
      descricao: 'Planilha de Atualização de Cálculos',
      texto: 'Planilha de atualização dos cálculos de liquidação apresentada pela Secretaria.',
    };
    expect(avaliarAnalise(ctxPlanilha, regraCalculos!.analise)).toBe(false);
    expect(avaliarGrupoPeticao('diretos', ctxPlanilha).regra?.id).not.toBe('pet_dir_calculos');

    const ctxComprovante = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Juntada do Pagamento da Execução - Guias',
      texto:
        'A exequente vem juntar a Guia de Depósito Judicial do pagamento da execução.\n\nDOS PEDIDOS\nRequer a juntada da guia.',
      textosAtosJudiciais: {
        qualquer: ['Homologação de cálculos para pagamento da execução.'],
      },
    };
    expect(avaliarGrupoPeticao('diretos', ctxComprovante).regra?.id).toBe('pet_dir_comprovante');
  });

  it('não aciona regras de cálculos quando já há homologação de cálculos na timeline', () => {
    const textosAtosJudiciais = {
      qualquer: ['Decisão (Homologação de cálculos) — Homologo os cálculos apresentados'],
    };
    const ctxGeral = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Apresentação de Cálculos',
      descricao: 'Apresentação de Cálculos',
      texto: 'Vem apresentar cálculos de liquidação.',
      textosAtosJudiciais,
    };
    const ctxPassivo = {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Apresentação de Cálculos',
      descricao: 'Apresentação de Cálculos',
      texto: 'Vem apresentar cálculos de liquidação.',
      textosAtosJudiciais,
    };
    const ctxAnalise = {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Apresentação de planilha de calculo pje calc',
      texto: 'Vem apresentar os cálculos de liquidação elaborados por meio do sistema PJe-Calc.',
      textosAtosJudiciais,
    };
    expect(
      avaliarAnalise(ctxGeral, REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_dir_calculos')!.analise),
    ).toBe(false);
    expect(
      avaliarAnalise(ctxPassivo, REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_dir_calc_passivo')!.analise),
    ).toBe(false);
    expect(
      avaliarAnalise(ctxAnalise, REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_calc_geral')!.analise),
    ).toBe(false);
    expect(avaliarGrupoPeticao('diretos', ctxGeral).regra?.id).not.toBe('pet_dir_calculos');
    expect(avaliarGrupoPeticao('diretos', ctxPassivo).regra?.id).not.toBe('pet_dir_calc_passivo');
    expect(avaliarGrupoPeticao('analise', ctxAnalise).regra?.id).not.toBe('pet_analise_calc_geral');
  });

  it('restringe convênios patrimoniais CCS/CENSEC/Conv Triplo à fase de Execução', () => {
    const idsConvenios = [
      'pet_analise_conv_triplo',
      'pet_analise_censec_sem_ccs',
      'pet_analise_ccs',
    ];
    const texto = [
      'Vem ratificar o recurso ordinário interposto nos autos.',
      '',
      'DOS PEDIDOS',
      'Diante do exposto, requer a realização de pesquisa CCS.',
    ].join('\n');
    const ctxConhecimento = {
      fase: 'Conhecimento',
      polo: 'ativo',
      tipo: 'Manifestação',
      texto,
    };
    for (const id of idsConvenios) {
      const regra = REGRAS_PRONTAS_PETICAO.find((r) => r.id === id);
      if (!regra) throw new Error(`Regra não encontrada: ${id}`);
      expect(avaliarAnalise(ctxConhecimento, regra.analise)).toBe(false);
    }
    const resConhecimento = avaliarGrupoPeticao('analise', ctxConhecimento);
    expect(idsConvenios).not.toContain(resConhecimento.regra?.id);

    const ctxExecucao = { ...ctxConhecimento, fase: 'Execução' };
    const regraCcs = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_ccs');
    if (!regraCcs) throw new Error('Regra pet_analise_ccs não encontrada');
    expect(avaliarAnalise(ctxExecucao, regraCcs.analise)).toBe(true);
    expect(avaliarGrupoPeticao('analise', ctxExecucao).regra?.id).toBe('pet_analise_ccs');
  });

  it('reconhece guia devidamente quitada com comando anterior de pagamento em Execução (0000001-00.2025.5.02.0001)', () => {
    const regra = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_comprovante_exec');
    if (!regra) throw new Error('Regra pet_analise_comprovante_exec não encontrada');
    const ctx = {
      fase: 'Execução',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'tendo em vista a determinação de id. e4cd0be, vem apresentar guia devidamente quitada.',
      textosAtosJudiciais: {
        qualquer: ['Intime-se a reclamada para pagamento do valor remanescente, no prazo de 15 dias, sob pena de penhora.'],
      },
    };
    expect(avaliarAnalise(ctx, regra.analise)).toBe(true);
  });

  it('reconhece depósito judicial com anexo sem ato anterior de pagamento em Liquidação (0000001-00.2025.5.02.0001)', () => {
    const regra = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_comprovante_exec');
    if (!regra) throw new Error('Regra pet_analise_comprovante_exec não encontrada');
    const ctx = {
      fase: 'Liquidação',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      temAnexo: true,
      texto: 'EMG CONSTRUTORA E SERVICOS LTDA, vem respeitosamente anexar comprovante de depósito judicial, para amortizar a divida.',
    };
    expect(avaliarAnalise(ctx, regra.analise)).toBe(true);
  });

  it('não dispara homologação de acordo com sentença em HTE e cobre custas em Conhecimento (0000001-00.2025.5.02.0001)', () => {
    const ctx = {
      fase: 'Conhecimento',
      classeJudicial: 'HTE',
      ultimoAtoJudicial: { tipo: 'Sentença' },
      textosAtosJudiciais: { qualquer: ['Homologo o acordo entabulado entre as partes.'] },
      tipo: 'Manifestação',
      descricao: 'Custas',
      texto:
        'nos autos do PROCEDIMENTO HOMOLOGATÓRIO DE TRANSAÇÃO EXTRAJUDICIAL, requerer a juntada aos autos do comprovante de pagamento das custas processuais.',
    };

    const regraTransacao = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_transacao_extrajud');
    if (regraTransacao) {
      expect(avaliarAnalise(ctx, regraTransacao.analise)).toBe(false);
    }
    const regraAcordoHte = REGRAS_PRONTAS_PETICAO.find((r) => r.id === 'pet_analise_acordo_padrao_hte');
    if (!regraAcordoHte) throw new Error('Regra pet_analise_acordo_padrao_hte não encontrada');
    expect(avaliarAnalise(ctx, regraAcordoHte.analise)).toBe(false);
    expect(avaliarGrupoPeticao('analise', ctx).regra?.id).not.toBe('pet_analise_acordo_padrao_hte');
    expect(avaliarGrupoPeticao('analise', ctx).regra?.id).not.toBe('pet_analise_transacao_extrajud');

    const rCustas = avaliarGrupoPeticao('diretos', ctx);
    expect(rCustas.regra?.id).toBe('pet_dir_custas_exti_acordo');
  });

  it('Ponto 1 (Roteador por Descrição): prioriza núcleo confirmado pelo texto cru e afasta conflitos, mas ignora descrição enganosa', () => {
    const ctxMulta = {
      fase: 'Execução',
      polo: 'ativo',
      tipo: 'Manifestação',
      descricao: 'Execução da multa do acordo em atraso',
      texto:
        'A reclamada realizou o pagamento do acordo em atraso. Diante do exposto, requer a execução da multa estipulada de 50%.',
      textosAtosJudiciais: {
        ata: ['CONCILIAÇÃO: acordo homologado.'],
        despacho: ['Homologo o acordo.'],
      },
    };
    const diag = diagnosticarNucleosDescricao(ctxMulta);
    expect(diag.nucleos.map((n) => n.id)).toContain('acordo_descumprimento');
    expect(diag.regraIdsAfastadas.has('pet_analise_comprovante_acordo_exti')).toBe(true);

    const sel = selecionarRegraComRoteadorDescricao(ctxMulta, REGRAS_PRONTAS_PETICAO);
    expect(sel.viaDescricao).toBe(true);
    expect(sel.regra?.id).toBe('pet_analise_descump_acordo');

    // Descrição enganosa (fala "multa de acordo", mas texto é sobre dilação de prazo sem acordo/multa)
    const ctxEnganosa = {
      fase: 'Conhecimento',
      polo: 'passivo',
      tipo: 'Manifestação',
      descricao: 'Multa de acordo',
      texto: 'Vem requerer a dilação do prazo por mais 10 dias para juntar documentos.',
    };
    expect(diagnosticarNucleosDescricao(ctxEnganosa).nucleos).toHaveLength(0);
    const selEng = selecionarRegraComRoteadorDescricao(ctxEnganosa, REGRAS_PRONTAS_PETICAO);
    expect(selEng.viaDescricao).toBe(false);
    expect(selEng.regra?.id).toBe('pet_analise_dilacao_geral');
  });

  it('Ponto 2 (Pós-indicação de meios): dispara regra contextual quando despacho anterior pediu indicação de meios e recupera pesquisas no texto', () => {
    expect(textoEhDespachoIndicacaoMeios('Intime-se o exequente para que indique meios eficazes para o prosseguimento da execução em 8 dias.')).toBe(true);
    expect(textoEhDespachoIndicacaoMeios('Dê-se ciência às partes do laudo pericial.')).toBe(false);

    const ctxSemBlocoFormal = {
      fase: 'Execução',
      polo: 'ativo',
      ehPerito: false,
      tipo: 'Manifestação',
      descricao: 'Manifestação',
      texto: 'Em atenção ao r. despacho, o exequente aponta tentativa via RENAJUD e INFOJUD para localização de bens.',
      textosAtosJudiciais: {
        despacho: ['Indique o exequente meios eficazes para o prosseguimento da execução, sob pena de sobrestamento do feito.'],
      },
    };
    const sel = selecionarRegraComRoteadorDescricao(ctxSemBlocoFormal, REGRAS_PRONTAS_PETICAO);
    expect(sel.regra?.id).toBe('pet_analise_auditoria_pos_indicacao_meios');

    const pedEstrito = extrairPesquisasPedidas('Em atenção ao despacho: RENAJUD e INFOJUD.');
    expect(pedEstrito).toEqual([]);
    const pedContextual = extrairPesquisasPedidas('Em atenção ao despacho: RENAJUD e INFOJUD.', undefined, {
      modoContextual: true,
    });
    expect(pedContextual).toContain('renajud');
    expect(pedContextual).toContain('infojud');
  });

  it('Ponto 3 (Motor Unificado de Contexto): quórum de partes com PJDP + petição conjunta, tl_doc_dias, tl_movimento e atoTrechoChars', () => {
    const q = avaliarQuorumPartesAposMarco({
      marcoId: 100,
      quemManifesta: 'todas_habilitadas',
      partes: [
        { nome: 'JOAO SILVA', polo: 'ativo', advogados: ['DRA. MARIA'] },
        { nome: 'EMPRESA ALFA LTDA', polo: 'passivo', advogados: ['DR. CARLOS'] },
        { nome: 'EMPRESA BETA LTDA', polo: 'passivo', advogados: ['DR. CARLOS'] },
        { nome: 'MUNICIPIO DE SAO PAULO', polo: 'passivo', procuradoria: true, advogados: [] },
        { nome: 'REU REVEL SEM ADV', polo: 'passivo', advogados: [] },
      ],
      timelineDocs: [
        { id: 100, tipo: 'Despacho', titulo: 'Ciência do laudo' },
        { id: 110, tipo: 'Manifestação', polo: 'ativo', nomeSignatario: 'DRA. MARIA', texto: 'Concorda com o laudo.' },
        {
          id: 120,
          tipo: 'Manifestação',
          polo: 'passivo',
          nomeSignatario: 'DR. CARLOS',
          texto: 'EMPRESA ALFA LTDA e EMPRESA BETA LTDA, já qualificadas, manifestam-se sobre o laudo.',
        },
        {
          id: 130,
          tipo: 'Manifestação',
          polo: 'passivo',
          nomeSignatario: 'PROCURADORIA DO MUNICIPIO',
          texto: 'O Município manifesta ciência do laudo.',
        },
      ],
    });
    expect(q.contextoOk).toBe(true);
    expect(q.completo).toBe(true);
    expect(q.totalObrigadas).toBe(4);
    expect(q.totalManifestaram).toBe(4);

    // Avaliador declarativo de tl_quorum_partes + tl_doc_dias + tl_movimento + atoTrechoChars
    const chave = chaveQuorumPartes('despacho', 'ciencia do laudo', 'todas_habilitadas', '');
    const hoje = new Date();
    const ha10Dias = new Date(hoje.getTime() - 10 * 86_400_000).toISOString().slice(0, 10);
    expect(
      calcularDiasDesdeDocumento([{ tipo: 'Certidão', titulo: 'Pesquisa INFOJUD', data: ha10Dias }], 'infojud', hoje),
    ).toBe(10);

    const ctxUnif = {
      timelineDocs: [{ tipo: 'Certidão', titulo: 'Pesquisa INFOJUD', data: ha10Dias }],
      movimentos: ['Julgado(s) improcedente(s) o(s) pedido(s)'],
      textosAtosJudiciais: {
        sentenca: ['Vistos. INCIDENTE DE DESCONSIDERAÇÃO DA PERSONALIDADE JURÍDICA. ' + 'x'.repeat(2500) + ' termo_no_final'],
      },
      quorumResultados: { [chave]: q },
      periciaSituacao: 'Aguardando laudo',
      acordoPendente: true,
      gigsAbertos: ['Bianca - CCS'],
    };

    expect(
      avaliarAnalise(ctxUnif, {
        combinador: 'E',
        condicoes: [
          {
            campo: 'tl_quorum_partes',
            op: 'contem',
            valor: 'completo',
            marcoTipo: 'despacho',
            marcoTermos: 'ciencia do laudo',
            quorumPublico: 'todas_habilitadas',
          },
          { campo: 'tl_doc_dias', op: 'lte', valor: 'infojud', valor2: '30' },
          { campo: 'tl_movimento', op: 'contem', valor: 'improcedente' },
          {
            campo: 'tl_ultimo_ato_texto',
            op: 'nao_contem',
            valor: 'termo_no_final',
            atoTipo: 'sentenca',
            atoQtd: 1,
            atoTrechoChars: 2000,
          },
          { campo: 'pericia_situacao', op: 'contem', valor: 'aguardando laudo' },
          { campo: 'acordo_pendente', op: 'contem', valor: 'sim' },
          { campo: 'gigs_aberto', op: 'contem', valor: 'bianca - ccs' },
        ],
      }),
    ).toBe(true);
  });

  it('auditoria 04/12–18/12 (v2.6.3): Arquivados justif ausência, Perita Judicial, esclarecimentos em desc, quebra de acordo e parcelamento 916', async () => {
    const { detectarEhPerito } = await import('../src/robo/peticao/executor/coletor-contexto');
    const { diagnosticarNucleosDescricao } = await import('../src/robo/peticao/roteador-descricao');

    // 1) detectarEhPerito aceita "Perita Judicial"
    expect(detectarEhPerito({ papelUsuario: 'Perita Judicial' })).toBe(true);
    expect(detectarEhPerito({ papelUsuario: 'Advogado' })).toBe(false);

    // 2) Esclarecimentos protocolado como Manifestação com descrição de esclarecimentos
    expect(
      avaliarGrupoPeticao('pericias', {
        fase: 'Execução',
        ehPerito: true,
        tipo: 'Manifestação',
        descricao: 'Apresentação de Esclarecimentos ao Laudo Pericial',
      }).regra?.id,
    ).toBe('pet_pericia_escl');

    // 3) Justificativa de ausência em fase Arquivados (com ata de arquivamento)
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Arquivados',
        tipo: 'Manifestação',
        descricao: 'Manifestação',
        texto: 'Requer a isenção do recolhimento de custas processuais por motivo de saúde.',
        textosAtosJudiciais: {
          ata: ['Ausente a reclamante. Determino o arquivamento do feito (art. 844 da CLT).'],
        },
      }).regra?.id,
    ).toBe('pet_analise_justif_ausencia');

    // 4) Quebra de acordo reconhecida no roteador e nas regras de descumprimento
    expect(
      diagnosticarNucleosDescricao({
        fase: 'Liquidação',
        descricao: 'Quebra de Acordo',
        texto: 'Comunica a quebra do acordo e requer execução da multa.',
      }).nucleos.map((n) => n.id),
    ).toContain('acordo_descumprimento');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        tipo: 'Manifestação',
        descricao: 'Quebra de Acordo',
        texto: 'Diante do exposto, informa a quebra do acordo firmado e requer a cobrança.',
      }).regra?.id,
    ).toBe('pet_analise_descump_acordo');

    // 5) Parcelamento art. 916 CPC em Execução (polo passivo), bloqueando recuperação judicial
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação - Pedido de Parcelamento',
        texto: 'Realizou depósito judicial de 30% e requer o parcelamento do débito nos termos do art. 916 do CPC.',
      }).regra?.id,
    ).toBe('pet_analise_parcelamento_916');

    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Suspensão por parcelamento em transação',
        texto: 'Requer suspensão por parcelamento em recuperação judicial.',
      }).regra?.id,
    ).not.toBe('pet_analise_parcelamento_916');

    // 6) art. 855-B reconhecido em pet_dir_transacao_hte
    expect(
      avaliarGrupoPeticao('diretos', {
        fase: 'Conhecimento',
        tipo: 'Manifestação',
        descricao: 'Homologação HTE',
        texto: 'Requer homologação nos termos do art. 855-B da CLT.',
      }).regra?.id,
    ).toBe('pet_dir_transacao_hte');
  });

  it('v2.6.4: 5 furos do roteador + padrões reais (JUNTADA VIDEO, REAPRESENTAÇÃO CÁLCULOS, leilão negativo, CTPS/SD)', async () => {
    const { diagnosticarNucleosDescricao } = await import('../src/robo/peticao/roteador-descricao');

    // Furo 1: prosseguimento sem "da"
    expect(
      diagnosticarNucleosDescricao({
        fase: 'Execução',
        descricao: '08. prosseguimento execucao.docx',
        texto: 'Requer pesquisa patrimonial e bloqueio de valores.',
      }).nucleos.map((n) => n.id),
    ).toContain('auditoria_pesquisas');

    // Furo 2: SIMBA confirma auditoria_pesquisas
    expect(
      diagnosticarNucleosDescricao({
        fase: 'Execução',
        descricao: 'Prosseguimento da execução',
        texto: 'Requer expedição de pesquisa SIMBA.',
      }).nucleos.map((n) => n.id),
    ).toContain('auditoria_pesquisas');

    // Furo 3: REAPRESENTAÇÃO CÁLCULOS
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Liquidação',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'REAPRESENTAÇÃO CÁLCULOS - EMPRESA',
        texto: 'A reclamada reapresenta os cálculos que entende corretos e requer homologação.',
      }).regra?.id,
    ).toBe('pet_analise_calc_passivo');

    // Furo 4: núcleo adiamento_audiencia
    expect(
      diagnosticarNucleosDescricao({
        fase: 'Conhecimento',
        descricao: 'manif. parte (pedido de redesignação)',
        texto: 'Requer redesignação da audiência por compromisso anterior.',
      }).nucleos.map((n) => n.id),
    ).toContain('adiamento_audiencia');

    // Padrão #2: JUNTADA VIDEO ratificando os termos do acordo
    expect(
      diagnosticarNucleosDescricao({
        fase: 'Execução',
        descricao: 'JUNTADA VIDEO',
        texto: 'Junta vídeo da trabalhadora ratificando os termos do acordo.',
      }).nucleos.map((n) => n.id),
    ).toContain('acordo_homologacao');
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        tipo: 'Manifestação',
        descricao: 'JUNTADA VIDEO',
        texto: 'Junta vídeo da trabalhadora ratificando os termos do acordo.',
      }).regra?.id,
    ).toBe('pet_analise_acordo_padrao');

    // Padrão #14: auto negativo de leilão -> xsmeios
    expect(
      avaliarGrupoPeticao('analise', {
        fase: 'Execução',
        tipo: 'Manifestação',
        descricao: 'Peticionamento Avulso',
        texto: 'Requer a juntada do incluso auto negativo de leilão.',
      }).regra?.id,
    ).toBe('pet_analise_leilao_negativo_meios');

    // Padrão #29: retificação e baixa na CTPS / guia seguro-desemprego
    expect(
      avaliarGrupoPeticao('diretos', {
        fase: 'Liquidação',
        polo: 'passivo',
        tipo: 'Manifestação',
        descricao: 'Manifestação',
        texto: 'Junta guia para habilitação do seguro desemprego e comprova retificação e baixa na CTPS.',
      }).regra?.id,
    ).toBe('pet_dir_obrig_cumprida');
  });
});
