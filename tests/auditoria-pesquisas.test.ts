import { beforeEach, describe, expect, it } from 'vitest';
import { injetarHtmlAposVistos, substituirCorpoHtmlAposVistos } from '@/pje-api/despacho';
import {
  CONFIG_PESQUISAS_PADRAO,
  TAG_RELATORIO_ATTR,
  TimelineApiDocPesquisa,
  auditarPesquisasTimeline,
  carregarConfigPesquisas,
  decidirPesquisasPatrimoniais,
  extrairPesquisasPedidas,
  resetarConfigPesquisas,
  salvarConfigPesquisas,
  verificarIdpjSuspendeExecucao,
} from '@/robo/peticao/auditoria-pesquisas';
import { avaliarGrupoPeticao } from '@/robo/peticao/regras';

describe('Auditoria de Pesquisas Patrimoniais na Timeline (1000828-56.2022.5.02.0703)', () => {
  beforeEach(() => {
    resetarConfigPesquisas();
  });

  it('audita timeline real (ARGOS + anexos + ignora SNIPER impossibilidade), gera relatório tagueado e indefere única vez', async () => {
    const timelineMock: TimelineApiDocPesquisa[] = [
      {
        id: 426448918,
        idUnicoDocumento: '8e3dcbb',
        data: '2025-10-17T10:00:00',
        tipo: 'Certidão',
        titulo: 'Impossibilidade de realização de SNIPER',
      },
      {
        id: 411773461,
        idUnicoDocumento: 'e323ab0',
        data: '2025-07-22T11:02:12',
        tipo: 'Certidão',
        titulo: 'Certidão de devolução de ordem de pesquisa patrimonial',
        anexos: [
          { id: 411773464, idUnicoDocumento: '0835631', data: '2025-07-22', titulo: 'Restrição no SERASAJUD - Positivo' },
          { id: 411773463, idUnicoDocumento: '3c07065', data: '2025-07-22', titulo: 'Restrição no CNIB - Positivo' },
          { id: 411773462, idUnicoDocumento: '136ab80', data: '2025-07-22', titulo: 'SISBAJUD - Positivo' },
        ],
      },
      {
        id: 369373000,
        idUnicoDocumento: '8fd7b69',
        data: '2024-09-25T10:00:00',
        tipo: 'Certidão',
        titulo: 'Certidão de devolução',
        anexos: [{ id: 369373001, idUnicoDocumento: '8fd7b69', data: '2024-09-25', titulo: 'DOSSIE_Extrato_CNIS' }],
      },
      {
        id: 368812828,
        idUnicoDocumento: '64b31ca',
        data: '2024-09-23T10:00:00',
        tipo: 'Certidão',
        titulo: 'Solicitação de pesquisa - PREVJUD',
      },
      {
        id: 356341481,
        idUnicoDocumento: 'f121f66',
        data: '2024-07-02T10:00:00',
        tipo: 'Certidão',
        titulo: 'Resposta de ofício - CNSEG',
      },
    ];

    const aud = await auditarPesquisasTimeline(4668663, {
      timeline: timelineMock,
      lerTextoDocumento: async (idDoc) => {
        if (idDoc === '411773461') {
          return 'Ordem de bloqueio de valores. Convênios solicitados: SERASAJUD, RENAJUD, SISBAJUD, INFOJUD, CNIB, ARISP.';
        }
        return '';
      },
    });

    expect(aud.ocorrenciasPorPesquisa.sniper).toBeUndefined();
    // Anexos de certidão de devolução de pesquisa herdam o ID da certidão pai (e323ab0) para agrupar no relatório
    expect(aud.ocorrenciasPorPesquisa.sisbajud?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.cnib?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.serasajud?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.renajud?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.infojud?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.arisp?.idUnico).toBe('e323ab0');
    expect(aud.ocorrenciasPorPesquisa.prevjud?.idUnico).toBe('8fd7b69');
    expect(aud.ocorrenciasPorPesquisa.cnseg?.idUnico).toBe('f121f66');

    const textoPet =
      'I - CONVÊNIOS: Desta forma, requer seja realizada a pesquisa nos seguintes convênios: ' +
      'RENAJUD; INFOJUD (Imposto de Renda + DECRED); INFOSEG; CRCJUD; ARISP; CNIB; CCS; CENSEC; SISCOAF. ' +
      'II - SERASA: No caso dos autos, a pesquisa via SISBAJUD foi cumprida parcialmente. Requer-se a inclusão no SERASAJUD. ' +
      'III - SUSPENSÃO DA CNH E/OU PASSAPORTE: requer-se a suspensão da CNH e/ou passaporte. ' +
      'IV - BLOQUEIO DE CHAVES PIX VIA SISBAJUD: Diante da ineficácia parcial da constrição via SISBAJUD, requer-se a expedição de ordem judicial para bloqueio das chaves PIX do executado, por meio do Módulo de Localização de Ativos do SISBAJUD.';
    const pedidas = extrairPesquisasPedidas(textoPet);
    const dec = decidirPesquisasPatrimoniais(
      pedidas,
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
      { textoPeticao: textoPet },
    );

    expect(dec.indeferidasPrazo).toHaveLength(0);
    expect(dec.indeferidasUnicaVez.map((x) => x.config.id).sort()).toEqual(['cnib', 'serasajud']);
    // SISBAJUD não entra como deferido (era apenas menção histórica + pedido de bloqueio de chave PIX)
    expect(dec.deferiveis).not.toContain('sisbajud');
    expect(dec.deferiveis).toEqual(expect.arrayContaining(['infojud', 'renajud', 'arisp', 'ccs', 'censec', 'crcjud']));
    expect(dec.pedeChavePixSisbajud).toBe(true);
    expect(dec.temOutrosRequerimentos).toBe(true);
    expect(dec.planoAcao).toBe('conv');
    expect([dec.gigsObs, ...dec.gigsExtras]).toEqual([
      'Argos',
      'Bianca - CCS',
      'xs censec',
      'xs serp',
    ]);
    expect(dec.htmlBlocoPosVistos).toContain(`${TAG_RELATORIO_ATTR}="1"`);
    expect(dec.htmlBlocoPosVistos).toContain('Compulsando os autos, verifico que já foram realizadas as seguintes pesquisas:');
    expect(dec.htmlCorpoAgrupado).toContain(
      'Em que pese a ausência de comprovação, pela parte exequente, de alteração da situação fática/financeira das executadas, diante do lapso temporal decorrido desde a realização da última tentativa de penhora de bens, defiro o pedido, devendo a Secretaria providenciar consulta aos convênios RENAJUD, ARISP e INFOJUD através do sistema ARGOS, juntando-se aos autos os documentos obtidos com visibilidade apenas aos advogados habilitados',
    );
    expect(dec.htmlCorpoAgrupado).toContain('Providencie ainda a Secretaria as pesquisas junto aos convênios CCS, CENSEC e SERPJUD');
    expect(dec.htmlCorpoAgrupado).toContain('observadas as mesmas regras de sigilo acima.');
    expect(dec.htmlCorpoAgrupado?.match(/visibilidade apenas aos advogados habilitados/g)).toHaveLength(1);
    expect(dec.htmlCorpoAgrupado?.match(/Aguarde-se o cumprimento por trinta dias\./g)).toHaveLength(1);
    expect(dec.htmlCorpoAgrupado).toContain(
      'o bloqueio de chave pix via SISBAJUD, pois não se trata de funcionalidade presente no sistema',
    );
    expect(dec.htmlBlocoPosVistos).toContain('certidão ID e323ab0 - 22/07/2025');
    expect(dec.htmlCorpoAgrupado).toContain('bem como a reiteração de CNIB (ID e323ab0, 22/07/2025), SERASAJUD (ID e323ab0, 22/07/2025)');
    expect(dec.htmlCorpoAgrupado).toContain(
      'Os pedidos indeferidos por ora e os demais requerimentos poderão ser reiterados caso infrutíferas as medidas ora deferidas.',
    );
    // Quando há pelo menos um pedido deferido, NÃO deve aparecer a linha final de indicação de meios em 8 dias
    expect(dec.htmlCorpoAgrupado).not.toContain('prazo de OITO dias para apresentação de meios');

    // Quando todos os 6 convênios ARGOS batem nas regras (sem ocorrências anteriores), lista todos os 6 literalmente e sem cláusula residual/8 dias
    const decTodos6 = decidirPesquisasPatrimoniais(
      ['sisbajud', 'renajud', 'arisp', 'infojud', 'cnib', 'serasajud'],
      { ocorrenciasPorPesquisa: {}, relatorioAnterior: null },
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
    );
    expect(decTodos6.htmlCorpoAgrupado).toContain(
      'devendo a Secretaria providenciar consulta aos convênios SISBAJUD, RENAJUD, ARISP, INFOJUD, CNIB e SERASAJUD através do sistema ARGOS, juntando-se aos autos os documentos obtidos com visibilidade apenas aos advogados habilitados, ficando, desde já, proibida a sua reprodução, total ou parcial, inclusive para utilização em outros processos, sob as penas do art. 153, § 1-A, do Código Penal combinado com o art. 198 do CTN, ressaltando-se que os litigantes responderão legalmente em caso de divulgação e/ou disponibilização indevida de dados protegidos por sigilo.',
    );
    expect(decTodos6.htmlCorpoAgrupado).not.toContain('Demais requerimentos poderão ser reiterados');
    expect(decTodos6.htmlCorpoAgrupado).not.toContain('prazo de OITO dias');
  });

  it('aplica 1 ano para INFOJUD/RENAJUD/ARISP, 6 meses para SISBAJUD e única vez para demais (ja_realizados)', () => {
    const hoje = new Date('2026-12-17T12:00:00Z');
    const audRecente = {
      ocorrenciasPorPesquisa: {
        infojud: { pesquisaId: 'infojud', pesquisaNome: 'INFOJUD', idUnico: 'aaa1111', idDoc: '1', dataIso: '2026-06-01', dataBr: '01/06/2026', titulo: 'INFOJUD', isAnexo: false },
        sisbajud: { pesquisaId: 'sisbajud', pesquisaNome: 'SISBAJUD / Teimosinha', idUnico: 'bbb2222', idDoc: '2', dataIso: '2026-09-01', dataBr: '01/09/2026', titulo: 'SISBAJUD', isAnexo: false },
        censec: { pesquisaId: 'censec', pesquisaNome: 'CENSEC', idUnico: 'ccc3333', idDoc: '3', dataIso: '2023-01-10', dataBr: '10/01/2023', titulo: 'CENSEC', isAnexo: false },
      },
      relatorioAnterior: null,
    };

    // INFOJUD há ~6 meses (< 365d) -> menos1ano
    const decInfo = decidirPesquisasPatrimoniais(['infojud'], audRecente, CONFIG_PESQUISAS_PADRAO, hoje);
    expect(decInfo.planoAcao).toBe('menos1ano');
    expect(decInfo.gigsObs).toBeNull();
    expect(decInfo.idsIndeferidos).toEqual(['aaa1111']);

    // SISBAJUD há ~3,5 meses (< 180d) -> menos1ano
    const decSisb = decidirPesquisasPatrimoniais(['sisbajud'], audRecente, CONFIG_PESQUISAS_PADRAO, hoje);
    expect(decSisb.planoAcao).toBe('menos1ano');
    expect(decSisb.gigsExtras).toEqual([]);
    expect(decSisb.idsIndeferidos).toEqual(['bbb2222']);

    // SISBAJUD / Teimosinha deferível -> plano 'teim' + GIGS 'xs teimosinha' e extra 'xs sigilo'
    const decTeim = decidirPesquisasPatrimoniais(
      ['sisbajud'],
      { ocorrenciasPorPesquisa: {}, relatorioAnterior: null },
      CONFIG_PESQUISAS_PADRAO,
      hoje,
    );
    expect(decTeim.planoAcao).toBe('teim');
    expect(decTeim.gigsObs).toBe('xs teimosinha');
    expect(decTeim.gigsExtras).toEqual(['xs sigilo']);

    // SNIPER deferível -> plano 'sniper' + GIGS 'xs sniper' e extra 'xs sigilo'
    const decSniper = decidirPesquisasPatrimoniais(
      ['sniper'],
      { ocorrenciasPorPesquisa: {}, relatorioAnterior: null },
      CONFIG_PESQUISAS_PADRAO,
      hoje,
    );
    expect(decSniper.planoAcao).toBe('sniper');
    expect(decSniper.gigsObs).toBe('xs sniper');
    expect(decSniper.gigsExtras).toEqual(['xs sigilo']);

    // CENSEC há quase 4 anos (única vez!) -> ja_realizados + linha final de indicação de meios em 8 dias
    const decCensec = decidirPesquisasPatrimoniais(['censec'], audRecente, CONFIG_PESQUISAS_PADRAO, hoje);
    expect(decCensec.planoAcao).toBe('ja_realizados');
    expect(decCensec.gigsObs).toBeNull();
    expect(decCensec.idsIndeferidos).toEqual(['ccc3333']);
    expect(decCensec.htmlCorpoAgrupado).toContain('Concedo o prazo de OITO dias para apresentação de meios eficazes');

    // Pedido isolado de bloqueio de chave PIX via SISBAJUD (nada deferido) -> indefere PIX + linha de 8 dias
    const txtPix = 'Requer a expedição de ordem judicial para bloqueio das chaves PIX do executado via SISBAJUD.';
    const decPix = decidirPesquisasPatrimoniais(
      extrairPesquisasPedidas(txtPix),
      audRecente,
      CONFIG_PESQUISAS_PADRAO,
      hoje,
      { textoPeticao: txtPix },
    );
    expect(decPix.deferiveis).toHaveLength(0);
    expect(decPix.pedeChavePixSisbajud).toBe(true);
    expect(decPix.planoAcao).toBe('ja_realizados');
    expect(decPix.htmlCorpoAgrupado).toContain(
      'Indefiro o bloqueio de chave pix via SISBAJUD, pois não se trata de funcionalidade presente no sistema.',
    );
    expect(decPix.htmlCorpoAgrupado).toContain('Concedo o prazo de OITO dias para apresentação de meios eficazes');
  });

  it('detecta relatório anterior tagueado em despacho e gera apenas complemento sem repetir o histórico', async () => {
    const tl: TimelineApiDocPesquisa[] = [
      {
        id: 900,
        idUnicoDocumento: 'desp999',
        data: '2026-10-01T10:00:00',
        tipo: 'Despacho',
        titulo: 'Despacho',
      },
      {
        id: 901,
        idUnicoDocumento: 'new1234',
        data: '2026-11-15T10:00:00',
        tipo: 'Certidão',
        titulo: 'Resultado CENSEC',
      },
      {
        id: 800,
        idUnicoDocumento: 'old5678',
        data: '2025-07-22T10:00:00',
        tipo: 'Certidão',
        titulo: 'SISBAJUD - Positivo',
      },
    ];

    const aud = await auditarPesquisasTimeline(123, {
      timeline: tl,
      lerTextoDocumento: async (idDoc) =>
        idDoc === '900'
          ? '<div data-pje-relatorio-pesquisas="1"><p>Compulsando os autos, verifico que já foram realizadas as seguintes pesquisas:</p></div>'
          : '',
    });

    expect(aud.relatorioAnterior?.idUnico).toBe('desp999');
    const dec = decidirPesquisasPatrimoniais(['censec'], aud, CONFIG_PESQUISAS_PADRAO, new Date('2026-12-17T12:00:00Z'));
    expect(dec.relatorioItens.map((i) => i.pesquisaId)).toEqual(['censec']);
    expect(dec.htmlBlocoPosVistos).toContain('data-pje-relatorio-modo="complementar"');
    expect(dec.htmlBlocoPosVistos).toContain('Em complemento ao relatório de pesquisas constante do despacho de ID desp999 (01/10/2026)');
    expect(dec.htmlBlocoPosVistos).toContain('CENSEC, ID new1234, 15/11/2026');
    expect(dec.htmlBlocoPosVistos).not.toContain('old5678');

    // Sem novas pesquisas após o relatório anterior -> avisa sem repetir lista
    const audSemNovas = {
      ocorrenciasPorPesquisa: { sisbajud: aud.ocorrenciasPorPesquisa.sisbajud! },
      relatorioAnterior: aud.relatorioAnterior,
    };
    const decSemNovas = decidirPesquisasPatrimoniais(['sisbajud'], audSemNovas, CONFIG_PESQUISAS_PADRAO, new Date('2026-12-17T12:00:00Z'));
    expect(decSemNovas.htmlBlocoPosVistos).toContain('não houve novas pesquisas realizadas posteriormente nos autos');
  });

  it('permite editar prazos e incluir novas pesquisas na configuração persistida + injeta relatório após Vistos', () => {
    const cfg = carregarConfigPesquisas();
    const info = cfg.find((c) => c.id === 'infojud')!;
    info.prazoDias = 90;
    cfg.push({
      id: 'b3_ativos',
      nome: 'B3 Ativos',
      politica: 'prazo_dias',
      prazoDias: 180,
      termosPeticao: ['b3', 'bolsa de valores'],
      termosTimeline: ['b3'],
      ativa: true,
    });
    salvarConfigPesquisas(cfg);

    const recarregada = carregarConfigPesquisas();
    expect(recarregada.find((c) => c.id === 'infojud')?.prazoDias).toBe(90);
    expect(recarregada.find((c) => c.id === 'b3_ativos')?.nome).toBe('B3 Ativos');

    const pedidasCustom = extrairPesquisasPedidas('Requer pesquisa junto à B3 / bolsa de valores.', recarregada);
    expect(pedidasCustom).toContain('b3_ativos');

    // Regra pet_analise_pesquisas_demais_exec reconhece RENAJUD/ARISP/CNIB/SERASA em Execução
    const resDemais = avaliarGrupoPeticao('analise', {
      fase: 'Execução',
      polo: 'ativo',
      texto: 'Requer pesquisa patrimonial via RENAJUD e ARISP em face da executada.',
    });
    expect(resDemais.casou).toBe(true);
    expect(resDemais.regra?.id).toBe('pet_analise_pesquisas_demais_exec');
    expect(resDemais.acoes.map((a) => a.id)).toEqual(['mod_auditoria_pesquisas_patrimoniais']);

    // Injeção pós-Vistos preserva CONCLUSÃO antes e corpo do modelo depois
    const modeloHtml =
      '<p>CONCLUSÃO</p><p>DESPACHO</p><p>Vistos, etc.</p><p>Defiro a pesquisa solicitada.</p>';
    const composto = injetarHtmlAposVistos(
      modeloHtml,
      '<div data-pje-relatorio-pesquisas="1"><p>Compulsando os autos...</p></div>',
    );
    expect(composto.indexOf('Vistos, etc.')).toBeLessThan(composto.indexOf('Compulsando os autos...'));
    expect(composto.indexOf('Compulsando os autos...')).toBeLessThan(composto.indexOf('Defiro a pesquisa solicitada.'));

    // Substituição pós-Vistos preserva CONCLUSÃO/Vistos e substitui o corpo antigo pelo despacho agrupado
    const substituido = substituirCorpoHtmlAposVistos(
      modeloHtml,
      '<div data-pje-relatorio-pesquisas="1"><p>Relatório</p></div>\n<p>Texto agrupado ARGOS.</p>',
    );
    expect(substituido).toContain('CONCLUSÃO');
    expect(substituido).toContain('Vistos, etc.');
    expect(substituido).toContain('Texto agrupado ARGOS.');
    expect(substituido).not.toContain('Defiro a pesquisa solicitada.');
  });

  it('desvio pré-auditoria IDPJ (1000242-14.2025.5.02.0703): suspende sem sentença ou prazo aberto; libera após trânsito/vencimento', async () => {
    const tlBase: TimelineApiDocPesquisa[] = [
      { id: 506056235, idUnicoDocumento: 'a9aae01', data: '2026-12-14', tipo: 'Certidão', titulo: 'Certidão de devolução de ordem de pesquisa patrimonial' },
      { id: 504971791, idUnicoDocumento: '1961ce3', data: '2026-12-09', tipo: 'Decisão', titulo: 'Decisão' },
    ];
    const lerBase = async (idDoc: string) =>
      idDoc === '504971791'
        ? 'Considerando que a EXECUTADA não pagou, defiro a instauração do Incidente de Desconsideração da Personalidade Jurídica (IDPJ), suspendendo o feito até o seu deslinde, conforme art. 855-A, § 2º da CLT.'
        : '';

    // 1) Sem sentença de IDPJ posterior -> suspende (desvia para ato_idpjsusp)
    const rSemSent = await verificarIdpjSuspendeExecucao(6927549, {
      timeline: tlBase,
      lerTextoDocumento: lerBase,
    });
    expect(rSemSent.suspende).toBe(true);
    expect(rSemSent.idDecisaoIdpj).toBe('1961ce3');

    // 2) Com sentença de IDPJ posterior, mas expediente ainda aberto -> continua suspenso
    const tlComSent: TimelineApiDocPesquisa[] = [
      { id: 507000001, idUnicoDocumento: 'sent999', data: '2026-12-16', tipo: 'Sentença', titulo: 'Sentença' },
      ...tlBase,
    ];
    const lerComSent = async (idDoc: string) => {
      if (idDoc === '507000001') return 'Julgo procedente o incidente de desconsideração da personalidade jurídica (IDPJ).';
      return lerBase(idDoc);
    };
    const rPrazoAberto = await verificarIdpjSuspendeExecucao(6927549, {
      timeline: tlComSent,
      lerTextoDocumento: lerComSent,
      expedientes: [{ id: 1, idDocumento: 507000001, fechado: false, prazoVencido: false }],
    });
    expect(rPrazoAberto.suspende).toBe(true);
    expect(rPrazoAberto.idSentencaIdpj).toBe('sent999');

    // 3) Com sentença de IDPJ posterior e TODOS expedientes fechados/vencidos -> liberado para auditoria normal
    const rPrazoVencido = await verificarIdpjSuspendeExecucao(6927549, {
      timeline: tlComSent,
      lerTextoDocumento: lerComSent,
      expedientes: [{ id: 1, idDocumento: 507000001, fechado: true, prazoVencido: true }],
    });
    expect(rPrazoVencido.suspende).toBe(false);

    // 4) Com certidão de trânsito em julgado posterior à sentença -> liberado
    const rTransitado = await verificarIdpjSuspendeExecucao(6927549, {
      timeline: [
        { id: 508000001, idUnicoDocumento: 'trj1234', data: '2026-12-17', tipo: 'Certidão de Trânsito em Julgado', titulo: 'Trânsito em Julgado' },
        ...tlComSent,
      ],
      lerTextoDocumento: lerComSent,
      expedientes: [],
    });
    expect(rTransitado.suspende).toBe(false);
  });

  it('ajusta o texto do despacho agrupado quando reconhece inversão de polo (1001455-89.2024.5.02.0703)', () => {
    const aud = {
      ocorrenciasPorPesquisa: {
        sisbajud: {
          pesquisaId: 'sisbajud',
          pesquisaNome: 'SISBAJUD / Teimosinha',
          idUnico: '265c2c9',
          idDoc: '504351135',
          dataIso: '2026-12-10',
          dataBr: '10/12/2026',
          titulo: 'Consulta sisbajud POSITIVA',
          isAnexo: false,
        },
      },
      relatorioAnterior: null,
    };
    const dec = decidirPesquisasPatrimoniais(
      ['sisbajud', 'infojud', 'renajud', 'ccs'],
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
      {
        textoPeticao:
          'GRANADEIRO, requerente/exequente, em face de reclamante. Requer novas pesquisas SISBAJUD, RENAJUD, INFOJUD e CCS.',
        poloPeticao: 'passivo',
      },
    );
    expect(dec.htmlCorpoAgrupado).toContain('pela reclamada exequente');
    expect(dec.htmlCorpoAgrupado).toContain('da parte reclamante executada');
    expect(dec.htmlCorpoAgrupado).not.toContain('das executadas');
    expect([dec.gigsObs, ...dec.gigsExtras]).toEqual(['Argos', 'Bianca - CCS']);
  });

  it('IDPJ julgado há > 30 dias com movimento de procedência e expediente posterior alheio NÃO suspende execução (1000951-49.2025.5.02.0703)', async () => {
    const tl: TimelineApiDocPesquisa[] = [
      {
        id: 466602024,
        idUnicoDocumento: 'd5f4a86',
        data: '2026-06-09T11:33:54',
        tipo: 'Sentença',
        titulo: 'Sentença',
      },
      {
        id: 219,
        data: '2026-06-09T11:33:54',
        tipo: 'Movimento',
        titulo: 'Julgado(s) procedente(s) o(s) pedido(s) (/ Incidente de Desconsideração da Personalidade Jurídica)',
      },
      {
        id: 440000001,
        idUnicoDocumento: 'dec1234',
        data: '2026-03-10T10:00:00',
        tipo: 'Decisão',
        titulo: 'Decisão',
      },
    ];
    const lerDoc = async (idDoc: string) => {
      if (idDoc === '466602024') return 'Julgo procedente o Incidente de Desconsideração da Personalidade Jurídica (IDPJ).';
      if (idDoc === '440000001') return 'Defiro a instauração do Incidente de Desconsideração da Personalidade Jurídica (IDPJ), suspendendo o feito.';
      return '';
    };
    const r = await verificarIdpjSuspendeExecucao(7316936, {
      timeline: tl,
      lerTextoDocumento: lerDoc,
      expedientes: [
        // Expediente alheio criado meses depois (dezembro/2026) em aberto
        { id: 999, idDocumento: 505000000, dataCriacao: '2026-12-01', fechado: false, prazoVencido: false },
      ],
      hoje: new Date('2026-12-17T12:00:00Z'),
    });
    expect(r.suspende).toBe(false);
  });

  it('defere SNIPER + penhora concreta de veículos com placas + indefere ARISP recente e imóvel + GIGS separados (1000951-49.2025.5.02.0703)', () => {
    const aud = {
      ocorrenciasPorPesquisa: {
        renajud: {
          pesquisaId: 'renajud',
          pesquisaNome: 'RENAJUD',
          idUnico: '3d74429',
          idDoc: '490000001',
          dataIso: '2026-10-16',
          dataBr: '16/10/2026',
          titulo: 'Certidão de devolução de ordem de pesquisa patrimonial',
          isAnexo: false,
        },
        arisp: {
          pesquisaId: 'arisp',
          pesquisaNome: 'ARISP / ONR',
          idUnico: '3d74429',
          idDoc: '490000001',
          dataIso: '2026-10-16',
          dataBr: '16/10/2026',
          titulo: 'Certidão de devolução de ordem de pesquisa patrimonial',
          isAnexo: false,
        },
      },
      relatorioAnterior: null,
    };

    const textoPet =
      'Diante das pesquisas realizadas, requer: ' +
      '1) A inclusão de restrição de circulação junto ao RENAJUD e expedição de mandado de penhora, avaliação e remoção dos veículos de placas FQB4003 e FSL1J33 (placa anterior FSL1933); ' +
      '2) A penhora dos direitos aquisitivos sobre o imóvel matrícula 12345; ' +
      '3) Pesquisa junto ao sistema SNIPER; ' +
      '4) Nova consulta ao ARISP para verificação de imóveis.';

    const pedidas = extrairPesquisasPedidas(textoPet);
    expect(pedidas).toContain('sniper');
    expect(pedidas).toContain('arisp');
    expect(pedidas).not.toContain('renajud');

    const dec = decidirPesquisasPatrimoniais(
      pedidas,
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
      { textoPeticao: textoPet },
    );

    expect(dec.deferiveis).toEqual(['sniper']);
    expect(dec.requerSigilo).toBe(true);
    expect(dec.deferirPenhoraVeiculo).toBe(true);
    expect(dec.placasPenhoraVeiculo).toEqual(['FQB4003', 'FSL1J33']);
    expect(dec.pedePenhoraImovel).toBe(true);
    expect(dec.indeferidasPrazo.map((x) => x.config.id)).toEqual(['arisp']);
    expect([dec.gigsObs, ...dec.gigsExtras]).toEqual(['xs sniper', 'xs penhora veiculo', 'xs sigilo']);
    expect(dec.htmlCorpoAgrupado).toContain('text-align: justify; text-indent: 2em;');
    expect(dec.htmlCorpoAgrupado).toContain('<strong>a)</strong> Providencie a Secretaria a pesquisa junto ao convênio SNIPER');
    expect(dec.htmlCorpoAgrupado).toContain(
      '<strong>b)</strong> Inclua-se restrição total sobre o(s) veículo(s) placa(s) FQB4003 e FSL1J33 junto ao RENAJUD e expeça-se mandado para sua penhora e avaliação, a ser cumprido no endereço do executado cadastrado na autuação.',
    );
    // Todos os indeferimentos agrupados em um único item c) (sem item d))
    expect(dec.htmlCorpoAgrupado).toContain('<strong>c)</strong> Indefiro, por ora, a reiteração de ARISP / ONR');
    expect(dec.htmlCorpoAgrupado).toContain('; bem como o pedido de penhora de imóvel.');
    expect(dec.htmlCorpoAgrupado).not.toContain('<strong>d)</strong>');
    // Frase de reiteração por último, depois de "Aguarde-se o cumprimento por trinta dias."
    const idx30d = dec.htmlCorpoAgrupado!.indexOf('Aguarde-se o cumprimento por trinta dias.');
    const idxReit = dec.htmlCorpoAgrupado!.indexOf(
      'Os pedidos indeferidos por ora e os demais requerimentos poderão ser reiterados caso infrutíferas as medidas ora deferidas.',
    );
    expect(idx30d).toBeGreaterThan(0);
    expect(idxReit).toBeGreaterThan(idx30d);
    expect(dec.htmlCorpoAgrupado?.match(/visibilidade apenas aos advogados habilitados/g)).toHaveLength(1);
    expect(dec.htmlCorpoAgrupado?.match(/Aguarde-se o cumprimento por trinta dias\./g)).toHaveLength(1);
  });

  it('agrupa anexos de certidão de pesquisa sob o ID da certidão pai e pede especificação de 03 veículos quando > 3 (1001155-34.2024.5.02.0055)', async () => {
    const timelineMock: TimelineApiDocPesquisa[] = [
      {
        id: '504127321',
        idUnicoDocumento: 'e23126a',
        tipo: 'Certidão',
        titulo: 'Certidão de devolução de ordem de pesquisa patrimonial',
        data: '2026-12-03T14:00:00',
        anexos: [
          {
            id: '504127322',
            idUnicoDocumento: 'bb11111',
            titulo: 'SISBAJUD - Resultado Negativo',
            data: '2026-12-03T14:00:00',
          },
        ],
      },
      {
        id: '503548772',
        idUnicoDocumento: 'a05b807',
        tipo: 'Certidão',
        titulo: 'Certidão de pesquisa patrimonial',
        data: '2026-12-01T10:00:00',
        anexos: [
          { id: '503548773', idUnicoDocumento: '595d5aa', titulo: 'INFOJUD - e-Financeira', data: '2026-12-01T10:00:00' },
          { id: '503548774', idUnicoDocumento: '6eb82e5', titulo: 'RENAJUD - Veículos', data: '2026-12-01T10:00:00' },
          { id: '503548775', idUnicoDocumento: '9a138b0', titulo: 'ARISP - Matrículas', data: '2026-12-01T10:00:00' },
        ],
      },
    ];

    const aud = await auditarPesquisasTimeline(6325127, {
      timeline: timelineMock,
      lerTextoDocumento: async () => '',
    });

    expect(aud.ocorrenciasPorPesquisa.sisbajud?.idUnico).toBe('e23126a');
    expect(aud.ocorrenciasPorPesquisa.infojud?.idUnico).toBe('a05b807');
    expect(aud.ocorrenciasPorPesquisa.renajud?.idUnico).toBe('a05b807');
    expect(aud.ocorrenciasPorPesquisa.arisp?.idUnico).toBe('a05b807');

    const textoPet =
      '5. Pedidos\n' +
      'Requer-se:\n' +
      'b) a penhora dos oito veículos indicados na pesquisa RENAJUD de ID 6eb82e5, com nomeação da executada como depositária;\n' +
      'c) a penhora dos imóveis indicados na pesquisa ARISP de ID 9a138b0;\n' +
      'f) a reiteração da ordem de bloqueio via SISBAJUD, com fundamento nos dados da e-Financeira de ID 595d5aa, em modalidade programada.';

    const pedidas = extrairPesquisasPedidas(textoPet);
    expect(pedidas).toEqual(['sisbajud']);

    const dec = decidirPesquisasPatrimoniais(
      pedidas,
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
      { textoPeticao: textoPet },
    );

    expect(dec.planoAcao).toBe('penh_veic');
    expect(dec.deferirPenhoraVeiculo).toBe(true);
    expect(dec.qtdVeiculosPenhora).toBe(8);
    expect(dec.especificarVeiculosPenhora).toBe(true);
    expect(dec.gigsObs).toBeNull();
    expect(dec.gigsExtras).toEqual([]);
    expect(dec.htmlBlocoPosVistos).toContain('1. SISBAJUD / Teimosinha - certidão ID e23126a - 03/12/2026;');
    expect(dec.htmlBlocoPosVistos).toContain('2. ARISP / ONR, INFOJUD, RENAJUD - certidão ID a05b807 - 01/12/2026.');
    expect(dec.htmlCorpoAgrupado).toContain(
      '<strong>a)</strong> Especifique o exequente, inicialmente, 03 (três) veículos para penhora, com a devida qualificação de endereço. Poderá indicar mais, se o total de localidades não ultrapassar três.',
    );
    expect(dec.htmlCorpoAgrupado).not.toContain('Inclua-se restrição total');
    expect(dec.htmlCorpoAgrupado).toContain('<strong>b)</strong> Indefiro, por ora, a reiteração de SISBAJUD / Teimosinha (ID e23126a, 03/12/2026');
  });

  it('detecta penhora de veículo com verbo "penhorar, avaliar e nomear depositário" e "penhora dos direitos ... sobre o veículo" junto com Teimosinha (1000348-15.2021.5.02.0703)', () => {
    const aud = {
      ocorrenciasPorPesquisa: {
        renajud: {
          pesquisaId: 'renajud',
          pesquisaNome: 'RENAJUD',
          idUnico: 'fa32092',
          idDoc: '440000001',
          dataIso: '2026-01-12',
          dataBr: '12/01/2026',
          titulo: 'Consulta RENAJUD',
          isAnexo: false,
        },
        sisbajud: {
          pesquisaId: 'sisbajud',
          pesquisaNome: 'SISBAJUD / Teimosinha',
          idUnico: 'e9ee1b5',
          idDoc: '440000002',
          dataIso: '2026-01-12',
          dataBr: '12/01/2026',
          titulo: 'Consulta SISBAJUD',
          isAnexo: false,
        },
      },
      relatorioAnterior: null,
    };

    const textoPet =
      'IV - DOS PEDIDOS\n' +
      'Diante do exposto, requer:\n' +
      'b) a expedição de carta precatória para penhorar, avaliar e nomear depositário do veículo GM/Corsa HHE4060;\n' +
      'd) nova rodada de pesquisas via ARGOS (SISBAJUD em modalidade "teimosinha" por 30 dias, RENAJUD, ARISP, INFOJUD);\n' +
      'h) a penhora dos direitos de LILIAN sobre o veículo Kia Sorento ETB9F33.';

    const pedidas = extrairPesquisasPedidas(textoPet);
    const dec = decidirPesquisasPatrimoniais(
      pedidas,
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-18T12:00:00Z'),
      { textoPeticao: textoPet },
    );

    expect(dec.deferiveis).toContain('sisbajud');
    expect(dec.deferirPenhoraVeiculo).toBe(true);
    expect(dec.placasPenhoraVeiculo).toEqual(['HHE4060', 'ETB9F33']);
    expect([dec.gigsObs, ...dec.gigsExtras]).toContain('Argos');
    expect([dec.gigsObs, ...dec.gigsExtras]).toContain('xs penhora veiculo');
    expect([dec.gigsObs, ...dec.gigsExtras]).toContain('xs sigilo');
    expect(dec.htmlCorpoAgrupado).toContain('Inclua-se restrição total');
  });

  it('consolida convênios ARGOS em 1,Ana,Argos e cria comentário Bianca - CCS (1000056-93.2022.5.02.0703)', () => {
    const aud = { ocorrenciasPorPesquisa: {}, relatorioAnterior: null };
    const dec = decidirPesquisasPatrimoniais(
      ['sisbajud', 'infojud', 'ccs'],
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
    );

    expect(dec.gigsAcoes).toEqual([
      { tipo: 'prazo', prazo: 1, responsavel: 'Ana', observacao: 'Argos' },
      { tipo: 'comentario', observacao: 'Bianca - CCS' },
      { tipo: 'prazo', prazo: 1, responsavel: '', observacao: 'xs sigilo' },
    ]);
    expect(dec.gigsAcoes.map((a) => a.observacao)).not.toContain('xs infojud');
    expect(dec.gigsAcoes.map((a) => a.observacao)).not.toContain('xs teimosinha');
    expect(dec.gigsAcoes.map((a) => a.observacao)).not.toContain('xs ccs');
  });

  it('deferimento isolado de CCS cria comentário Bianca - CCS', () => {
    const aud = { ocorrenciasPorPesquisa: {}, relatorioAnterior: null };
    const dec = decidirPesquisasPatrimoniais(
      ['ccs'],
      aud,
      CONFIG_PESQUISAS_PADRAO,
      new Date('2026-12-17T12:00:00Z'),
    );

    expect(dec.gigsAcoes).toEqual([
      { tipo: 'comentario', observacao: 'Bianca - CCS' },
    ]);
  });

  it('ignora menção descritiva a bases integradas e extrai apenas SNIPER pedido (1000832-88.2025.5.02.0703)', () => {
    const texto =
      'Entre as bases já integradas estão RenaJud (veículos automotores), AnacJud, SERP/ONR (imóveis) e SisbaJud (instituições financeiras). ' +
      'Além dessa ampliação, a principal novidade é a possibilidade de efetuar diretamente o bloqueio e a constrição de bens. ' +
      'Assim, requer o reclamante a pesquisa SNIPER, na versão atualizada.';
    expect(extrairPesquisasPedidas(texto)).toEqual(['sniper']);
  });
});
