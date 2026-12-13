// Construção do estado inicial e geração pura da minuta HTML de homologação de cálculos (HCalc).

import { normalizarTexto } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import type {
  DepositoRecursalItemHcalc,
  EstadoOverlayHcalc,
  PlanilhaCarregadaHcalc,
} from './draft-storage';
import { formatarMoedaBr, parseMoedaBr } from './parser';
import type { ResultadoExtracaoPlanilhaPdf } from './pdf-reader';
import type { DadosPrepHcalc } from './prep';

export type {
  DepositoRecursalItemHcalc,
  EstadoOverlayHcalc,
  PlanilhaCarregadaHcalc,
} from './draft-storage';

export function bold(texto: string): string {
  return `<strong>${escapeHtml(texto)}</strong>`;
}

export function sublinhado(texto: string): string {
  return `<u>${escapeHtml(texto)}</u>`;
}

export function formatarListaPt(itens: string[]): string {
  const limpos = itens.map((i) => i.trim()).filter(Boolean);
  if (limpos.length === 0) return '';
  if (limpos.length === 1) return limpos[0]!;
  if (limpos.length === 2) return `${limpos[0]} e ${limpos[1]}`;
  return `${limpos.slice(0, -1).join(', ')} e ${limpos[limpos.length - 1]}`;
}

export function normalizarMoedaTexto(val: string): string {
  const limpo = String(val || '').trim();
  if (!limpo || limpo === '[VALOR]') return limpo || '[VALOR]';
  const num = parseMoedaBr(limpo);
  if (num === 0 && !/^\s*0/.test(limpo)) return limpo;
  return `R$ ${formatarMoedaBr(num)}`;
}

/**
 * Constrói o estado inicial do overlay combinando dados da preparação (`prep.ts`) e planilha parseada (`parser.ts`).
 */
export function criarEstadoInicialOverlayHcalc(
  idProcesso: number | string,
  prep: DadosPrepHcalc | null,
  extracao?: ResultadoExtracaoPlanilhaPdf | null,
): EstadoOverlayHcalc {
  const resumo = extracao?.resumo;
  const passivo = prep?.partes.passivo ?? [];
  const temEdital = (prep?.documentos.editais.length ?? 0) > 0;
  const peritoLiq = prep?.peritosLiquidacao[0];
  const peritosConh = prep?.peritosConhecimento ?? [];

  const planilhas: PlanilhaCarregadaHcalc[] = resumo
    ? [
        {
          id: resumo.idPlanilha || extracao?.idArquivo || 'planilha-1',
          label: `#${resumo.idPlanilha || extracao?.idArquivo || '1'} (${resumo.dataAtualizacao || 's/ data'})`,
          resumo,
          viaOcr: extracao?.viaOcr,
        },
      ]
    : [];

  // Extrai depósitos e apólices de seguro garantia anexados aos recursos de reclamadas ATIVAS
  // (recursos marcados como parteInativa ficam apenas nos atalhos e não vão para Depósitos Recursais)
  const depositosDeRecursos: DepositoRecursalItemHcalc[] = [];
  const recursosCandidatos = (prep?.atalhos.recursosComAnexos ?? []).filter(
    (r) => !r.parteInativa && r.polo === 'PASSIVO' && r.anexos.length > 0,
  );

  for (const [rIdx, rec] of recursosCandidatos.entries()) {
    const depNome = rec.depositante || passivo[0]?.nome || '';

    const anexosDeposito = rec.anexos.filter((a) => a.tipo === 'Depósito');
    for (const [aIdx, an] of anexosDeposito.entries()) {
      const norm = normalizarTexto(an.titulo);
      depositosDeRecursos.push({
        id: `dep-rec-${rIdx}-${aIdx}`,
        tipo: norm.includes('sif') || norm.includes('caixa') ? 'sif' : 'bb',
        depositante: depNome,
        idGuia: an.uid || an.id || '',
        principal: true,
        liberacao: 'reclamante',
      });
    }

    const anexosGarantia = rec.anexos.filter((a) => a.tipo === 'Garantia');
    if (anexosGarantia.length > 0) {
      // Prioriza a apólice principal (evita duplicar com certidão SUSEP/registro do mesmo recurso)
      const principalGarantia =
        anexosGarantia.find((a) => {
          const norm = normalizarTexto(a.titulo);
          return (
            (norm.includes('apolice') || norm.includes('seguro') || norm.includes('garantia')) &&
            !norm.includes('certidao') &&
            !norm.includes('registro') &&
            !norm.includes('regularidade')
          );
        }) ??
        anexosGarantia.find((a) => {
          const norm = normalizarTexto(a.titulo);
          return !norm.includes('certidao') && !norm.includes('regularidade');
        }) ??
        anexosGarantia[0];

      if (principalGarantia) {
        depositosDeRecursos.push({
          id: `gar-rec-${rIdx}`,
          tipo: 'garantia',
          depositante: depNome,
          idGuia: principalGarantia.uid || principalGarantia.id || '',
          principal: true,
          liberacao: 'reclamante',
        });
      }
    }
  }

  // Depósitos Recursais só existem quando há recurso ATIVO da reclamada (polo passivo) com pelo
  // menos um indício de depósito/garantia na leitura dos anexos (`depositosDeRecursos`).
  // Recursos só do polo ativo ou sem indício nos anexos => nenhum depósito é pré-povoado.
  const depositosIniciais: DepositoRecursalItemHcalc[] =
    depositosDeRecursos.length === 0
      ? []
      : [
          ...(resumo?.depositos ?? []).map((d, idx) => ({
            id: `dep-res-${idx}`,
            tipo: (d.tipo === 'garantia' ? 'garantia' : 'bb') as 'bb' | 'sif' | 'garantia',
            depositante: passivo[0]?.nome || '',
            idGuia: d.idDocumento || '',
            principal: true,
            liberacao: 'reclamante' as const,
          })),
          ...depositosDeRecursos,
          ...(prep?.documentos.depositos ?? []).slice(0, 4).map((d, idx) => ({
            id: `dep-tl-${idx}`,
            tipo: (d.titulo.toLowerCase().includes('garantia')
              ? 'garantia'
              : d.titulo.toLowerCase().includes('sif') || d.titulo.toLowerCase().includes('caixa')
                ? 'sif'
                : 'bb') as 'bb' | 'sif' | 'garantia',
            depositante: passivo[0]?.nome || d.responsavel || '',
            idGuia: d.uid || d.id || '',
            principal: true,
            liberacao: 'reclamante' as const,
          })),
        ];

  // Deduplica depósitos pelo idGuia
  const depositosDedup: DepositoRecursalItemHcalc[] = [];
  const guiasVistas = new Set<string>();
  for (const dep of depositosIniciais) {
    const k = dep.idGuia || dep.id;
    if (dep.idGuia && guiasVistas.has(k)) continue;
    if (dep.idGuia) guiasVistas.add(k);
    depositosDedup.push(dep);
  }

  const pericialPlanilhaLiq = resumo?.honorariosPericiais.find((h) => h.fase === 'liquidacao');
  const pericialPlanilhaConh = resumo?.honorariosPericiais.find((h) => h.fase === 'conhecimento');

  return {
    idProcesso: String(idProcesso),
    savedAt: new Date().toISOString(),
    planilhaAtivaId: planilhas[0]?.id ?? '',
    planilhas,
    cumprimentoSentenca: false,
    cumprimentoDepositosAtivo: false,
    cumprimentoDepositos: [],
    processoPrincipalId: '',
    idPlanilha: resumo?.idPlanilha || extracao?.idArquivo || '',
    dataAtualizacao: resumo?.dataAtualizacao || '',
    periodoCalculo: resumo?.periodoCalculo || '',
    autoria: peritoLiq || resumo?.esclarecimentos.encontrado ? 'perito' : 'autor',
    concordancia: 'tacita',
    esclarecimentosAtivo: Boolean(
      prep?.esclarecimentoPerito || resumo?.esclarecimentos.encontrado,
    ),
    esclarecimentosId:
      prep?.esclarecimentoPerito?.uid || resumo?.esclarecimentos.idPeca || '',
    origemCalculo: 'pjecalc',
    arquivoPjcAnexado: Boolean(prep?.temCalculoPje),
    indice: 'lei14905',
    dataIngresso: '',
    verbas: resumo?.verbas || '',
    fgtsSeparado: Boolean(resumo && resumo.fgtsValor > 0),
    fgts: resumo?.fgts || '0,00',
    fgtsTipo: 'devido',
    fgtsAlvaraImotivada: false,
    ignorarInss: Boolean(resumo && resumo.inssTotalValor <= 0),
    inssTotal: resumo?.inssTotal || '0,00',
    inssAutor: resumo?.inssAutor || '0,00',
    irrfTipo: resumo && !resumo.irrfIsento && resumo.irrfValor > 0 ? 'tributavel' : 'isento',
    irrfBase: resumo?.irrf || '0,00',
    irrfMeses: '',
    honAutor: resumo?.honAutor || '0,00',
    semHonReu: Boolean(!resumo || resumo.honReuValor <= 0),
    honReuTipo: 'valor',
    honReuValor: resumo?.honReu || '0,00',
    honReuPerc: '5%',
    honReuSuspensiva: true,
    peritoContabilNome: peritoLiq?.nome || pericialPlanilhaLiq?.nome || '',
    peritoContabilValor: pericialPlanilhaLiq?.valor || '',
    peritoConhAtivo: peritosConh.length > 0 || Boolean(pericialPlanilhaConh),
    peritoConhNomes:
      peritosConh.map((p) => p.nome).join(', ') || pericialPlanilhaConh?.nome || '',
    peritoConhTipoPag: pericialPlanilhaConh?.pagoPeloTrt ? 'trt' : 'reclamada',
    peritoConhValor: pericialPlanilhaConh?.valor || '',
    peritoConhData: resumo?.dataAtualizacao || prep?.sentencaPrincipal?.data || '',
    custasStatus: resumo && resumo.custasValor > 0 ? 'devidas' : 'isentas',
    custasValor: resumo?.custas || '0,00',
    custasOrigem: prep && prep.documentos.acordaos.length > 0 ? 'acordao' : 'sentenca',
    custasData:
      prep?.documentos.acordaos[0]?.data ||
      prep?.sentencaPrincipal?.data ||
      resumo?.dataAtualizacao ||
      '',
    custasAcordaoId: prep?.documentos.acordaos[0]?.uid || '',
    tipoResponsabilidade: passivo.length > 1 ? 'subsidiarias' : 'unica',
    recJudicialUnica: false,
    responsabilidadesExtras: passivo.slice(1).map((r) => ({
      nome: r.nome,
      tipo: 'subsidiaria',
      periodoTipo: 'integral',
      periodoTexto: '',
      idPlanilha: '',
    })),
    intimacoes: passivo.map((r, idx) => ({
      nome: r.nome,
      principal: idx === 0,
      modo: temEdital ? 'edital' : 'diario',
      recJudicial: false,
    })),
    depositosAtivo: depositosDedup.length > 0,
    depositos: depositosDedup,
    pagamentosAtivo: false,
    pagamentos: [],
  };
}

/**
 * Gera a minuta HTML completa da decisão de homologação de cálculos com todos os blocos jurídicos
 * de `88c540e:Script/calc/BASE/hcalc-overlay-decisao.js` + `hcalc-overlay-responsabilidades.js`.
 */
export function gerarMinutaDecisaoHcalc(estado: EstadoOverlayHcalc): string {
  const pStyle = 'style="text-align:justify; text-indent: 4.5cm; font-size:12pt;"';
  const p = (html: string) => `<p ${pStyle}>${html}</p>`;
  const blocos: string[] = [];

  const idRef = estado.idPlanilha.trim() || '[ID DA PLANILHA]';
  const valData = estado.dataAtualizacao.trim() || '[DATA]';
  const valCredito = estado.verbas.trim() || '[VALOR]';
  const valFgts = estado.fgts.trim() || '[VALOR FGTS]';
  const passivoTotal = estado.intimacoes.length;
  const primeiraReclamada = estado.intimacoes[0]?.nome || '';

  const autoriaRotulo =
    estado.autoria === 'reclamada'
      ? 'Reclamada'
      : estado.autoria === 'perito'
        ? 'Perito'
        : 'Reclamante';

  blocos.push(p('Vistos.'));

  // 1. Introdução / Concordância / Esclarecimentos + Principal + FGTS + Índice
  let intro = '';
  if (estado.autoria === 'perito' && estado.esclarecimentosAtivo) {
    const idEsc = estado.esclarecimentosId.trim() || '[ID PEÇA]';
    intro += `As impugnações apresentadas já foram objeto de esclarecimentos pelo Sr. Perito sob o #${bold(idEsc)}, nada havendo a ser reparado no laudo. Portanto, HOMOLOGO os cálculos do expert (#${bold(idRef)}), `;
  } else {
    const tipoConc = estado.concordancia === 'expressa' ? 'expressa' : 'tácita';
    if (estado.autoria === 'reclamada') {
      intro += `Tendo em vista a concordância ${tipoConc} do(a) Reclamante, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else if (estado.concordancia === 'ambas') {
      intro += `Tendo em vista a concordância expressa da __ reclamada(s) e tácita da __ reclamada(s), HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else if (estado.autoria === 'perito') {
      intro += `Tendo em vista a concordância ${tipoConc} das partes, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    } else {
      const parteRec =
        passivoTotal > 1
          ? 'das reclamadas'
          : passivoTotal === 1
            ? 'da reclamada'
            : 'da(s) reclamada(s)';
      intro += `Tendo em vista a concordância ${tipoConc} ${parteRec}, HOMOLOGO os cálculos apresentados pelo(a) ${sublinhado(autoriaRotulo)} (#${bold(idRef)}), `;
    }
  }

  if (estado.fgtsSeparado) {
    intro += `fixando o crédito do autor em ${bold(`R$ ${valCredito}`)} relativo ao principal, e ${bold(`R$ ${valFgts}`)} relativo ao ${bold('FGTS')} a ser recolhido em conta vinculada, para ${bold(valData)}. `;
  } else {
    intro += `fixando o crédito em ${bold(`R$ ${valCredito}`)}, referente ao valor principal, atualizado para ${bold(valData)}. `;
  }

  if (estado.indice === 'adc58') {
    intro +=
      'Atualização: pelo IPCA-E na fase pré-judicial e, a partir do ajuizamento da ação, pela taxa SELIC (art. 406 do Código Civil), conforme decisão do E. Supremo Tribunal Federal nas ADCs 58 e 59 e ADI 5867, de 18/12/2020.';
  } else if (estado.indice === 'tr') {
    const dtIng = estado.dataIngresso.trim() || '[DATA INGRESSO]';
    intro += `Atualização: pela TR/IPCA-E, conforme sentença transitada em julgado. Juros legais a partir de ${bold(dtIng)}.`;
  } else {
    intro +=
      'Atualização na forma da Lei 14.905/2024 e da decisão proferida pela SDI-1 do C. TST, ou seja, a correção monetária será feita pelo IPCA-E até a distribuição da ação; taxa Selic do ajuizamento até 29/08/2024, e, a partir de 30/08/2024, atualização pelo IPCA, com juros de mora correspondentes à diferença entre a SELIC e o IPCA, conforme o artigo 406 do Código Civil.';
  }

  if (estado.tipoResponsabilidade === 'subsidiarias' && primeiraReclamada) {
    intro += ` O crédito é devido pela 1ª reclamada, ${escapeHtml(primeiraReclamada)}.`;
  }
  blocos.push(p(intro));

  if (estado.fgtsTipo === 'depositado') {
    blocos.push(p('FGTS já depositado e guias apresentadas.'));
  }

  // 2. Honorários contábeis (logo após introdução)
  if (estado.peritoContabilNome.trim() && estado.peritoContabilValor.trim()) {
    blocos.push(
      p(
        `Honorários contábeis em favor de ${bold(estado.peritoContabilNome.trim())}, ora arbitrados em ${bold(normalizarMoedaTexto(estado.peritoContabilValor))}.`,
      ),
    );
  }

  // 3. Responsabilidades solidárias / subsidiárias
  if (estado.tipoResponsabilidade !== 'unica' && passivoTotal > 1) {
    const principais = estado.intimacoes
      .filter((i) => i.principal)
      .map((i) => i.nome);
    const extrasSol = estado.responsabilidadesExtras
      .filter((r) => r.tipo === 'solidaria')
      .map((r) => r.nome);
    const todasPrincipais = Array.from(
      new Set([...(principais.length ? principais : [primeiraReclamada]), ...extrasSol].filter(Boolean)),
    );
    const subsIntegrais = estado.responsabilidadesExtras
      .filter((r) => r.tipo === 'subsidiaria' && r.periodoTipo === 'integral')
      .map((r) => r.nome);
    const subsParciais = estado.responsabilidadesExtras.filter(
      (r) => r.tipo === 'subsidiaria' && r.periodoTipo === 'diverso',
    );

    if (todasPrincipais.length > 0) {
      blocos.push(
        p(
          `São devedoras principais/solidárias: ${escapeHtml(formatarListaPt(todasPrincipais))}. Portanto, apenas estas respondem pelo montante neste ato.`,
        ),
      );
    }
    if (subsIntegrais.length > 0) {
      blocos.push(
        p(
          `São devedoras subsidiárias pelo período integral do contrato: ${escapeHtml(formatarListaPt(subsIntegrais))}.`,
        ),
      );
    }
    if (subsParciais.length > 0) {
      const desc = subsParciais
        .map((s) => {
          const per = s.periodoTexto ? ` (${s.periodoTexto})` : '';
          const plan = s.idPlanilha ? ` — planilha #${s.idPlanilha}` : '';
          return `${s.nome}${per}${plan}`;
        })
        .join('; ');
      blocos.push(
        p(`São devedoras subsidiárias por período parcial do contrato: ${escapeHtml(desc)}.`),
      );
    }
  }

  // 4. Alvará FGTS e arquivo .PJC
  if (estado.fgtsSeparado && estado.fgtsAlvaraImotivada) {
    blocos.push(
      p(
        'Após o recolhimento do FGTS pela reclamada, deverá a Secretaria providenciar a liberação ao autor, por meio de expedição de alvará, ante o término do contrato de forma imotivada.',
      ),
    );
  }
  if (estado.origemCalculo === 'pjecalc' && !estado.arquivoPjcAnexado) {
    blocos.push(
      p(
        `Considerando a ausência do arquivo de origem, <u>deverá a parte apresentar novamente a planilha ora homologada, acompanhada obrigatoriamente do respectivo arquivo ${bold('.PJC')} no prazo de 05 dias</u>.`,
      ),
    );
  }

  // 5. Contribuições Previdenciárias (INSS) + DCTF-Web / e-Social
  const inssTotNum = parseMoedaBr(estado.inssTotal);
  const inssAutNum = parseMoedaBr(estado.inssAutor);
  const inssRecNum =
    estado.origemCalculo === 'pjecalc'
      ? Math.max(0, Number((inssTotNum - inssAutNum).toFixed(2)))
      : inssTotNum;

  if (estado.ignorarInss || (inssTotNum <= 0 && inssAutNum <= 0)) {
    blocos.push(p('Pela natureza do crédito, não há contribuições previdenciárias devidas.'));
  } else {
    blocos.push(
      p(
        `A reclamada deverá pagar o valor de sua cota-parte no INSS, a saber, ${bold(`R$ ${formatarMoedaBr(inssRecNum)}`)}, para ${bold(valData)}.`,
      ),
    );
    blocos.push(
      p(
        `Desde já, ficam autorizados os descontos previdenciários (cota do reclamante) ora fixados em ${bold(`R$ ${formatarMoedaBr(inssAutNum)}`)}, para ${bold(valData)}, devendo, para as retenções, serem observados os termos da Súmula 368, C. TST e da Instrução Normativa RFB nº 1.500, de 29/10/2014.`,
      ),
    );
    blocos.push(
      p(
        'Os valores relativos às contribuições previdenciárias devidas em decorrência de decisões proferidas pela Justiça do Trabalho a partir de 1º de outubro de 2023, inclusive acordos homologados, devem ser recolhidos pelo(a) reclamado(a) por meio da DCTF-Web, depois de serem informados os dados da reclamatória trabalhista no e-Social. Atente-se que os registros no e-Social serão feitos por meio dos eventos: "S-2500 - Processos Trabalhistas" e "S-2501 - Informações de Tributos Decorrentes de Processo Trabalhista".',
      ),
    );
    blocos.push(
      p(
        'Nos casos em que os recolhimentos forem efetuados diretamente pela Justiça do Trabalho, o reclamado deverá enviar através do e-Social somente o evento "S-2500 – Processos Trabalhistas".',
      ),
    );
  }

  // 6. Imposto de Renda (IRRF)
  if (estado.irrfTipo === 'isento') {
    blocos.push(p('Não há deduções fiscais cabíveis.'));
  } else {
    const vBase = estado.irrfBase.trim() || '[VALOR]';
    if (estado.origemCalculo === 'pjecalc') {
      const vMes = estado.irrfMeses.trim() || '[X]';
      blocos.push(
        p(
          `Ficam autorizados os descontos fiscais, calculados sobre as verbas tributáveis (${bold(`R$ ${vBase}`)}), pelo período de ${bold(`${vMes} meses`)}.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Para as deduções fiscais de Imposto de Renda, fixadas em ${bold(`R$ ${vBase}`)} para ${bold(valData)}, observem-se a Súmula 368 do TST e IN RFB 1500/2014.`,
        ),
      );
    }
  }

  // 7. Honorários Advocatícios (Autor e Réu)
  blocos.push(
    p(
      `Honorários advocatícios sucumbenciais pela reclamada, no importe de ${bold(normalizarMoedaTexto(estado.honAutor))}, para ${bold(valData)}.`,
    ),
  );
  if (estado.semHonReu) {
    blocos.push(p('Não foram arbitrados honorários ao advogado do réu.'));
  } else if (estado.honReuTipo === 'percentual') {
    const perc = estado.honReuPerc.trim() || '5%';
    if (estado.honReuSuspensiva) {
      blocos.push(
        p(
          `Honorários advocatícios pela reclamante sob condição suspensiva, na ordem de ${bold(perc)}, diante da gratuidade deferida.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Honorários advocatícios sucumbenciais em favor da reclamada na ordem de ${bold(perc)}, a serem descontados do crédito do autor.`,
        ),
      );
    }
  } else {
    const vHonR = normalizarMoedaTexto(estado.honReuValor);
    if (estado.honReuSuspensiva) {
      blocos.push(
        p(
          `Honorários advocatícios pela reclamante sob condição suspensiva, no importe de ${bold(vHonR)}, para ${bold(valData)}, diante da gratuidade deferida.`,
        ),
      );
    } else {
      blocos.push(
        p(
          `Honorários advocatícios sucumbenciais em favor da reclamada, no importe de ${bold(vHonR)}, para ${bold(valData)}, a serem descontados do crédito do autor.`,
        ),
      );
    }
  }

  // 8. Disposições Finais
  blocos.push(p('<strong>Disposições finais:</strong>'));

  // Peritos de conhecimento
  const nomesPeritosConh = estado.peritoConhNomes
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (estado.peritoConhAtivo && nomesPeritosConh.length > 0) {
    const vP = estado.peritoConhValor.trim() || '[VALOR/ID]';
    const dtP = estado.peritoConhData.trim() || valData;
    blocos.push(p('Honorários periciais da fase de conhecimento assim estabelecidos:'));
    for (const nomePerito of nomesPeritosConh) {
      if (estado.peritoConhTipoPag === 'trt') {
        blocos.push(
          p(
            `- Em favor de ${bold(nomePerito)}, pagos pelo TRT, considerando a sucumbência do autor no objeto da perícia (#${bold(vP)}).`,
          ),
        );
      } else {
        blocos.push(
          p(
            `- Em favor de ${bold(nomePerito)}, pagamento de ${bold(normalizarMoedaTexto(vP))} pela reclamada, para ${bold(dtP)}.`,
          ),
        );
      }
    }
  }

  // Recuperação Judicial / Custas
  const temRecJudicial =
    (passivoTotal <= 1 && estado.recJudicialUnica) ||
    estado.intimacoes.some((i) => i.recJudicial);
  const isUnicaRecJudicial = temRecJudicial && passivoTotal <= 1;

  if (estado.custasStatus === 'recurso') {
    blocos.push(p('Custas pagas no feito principal, em razão de recurso.'));
  } else if (estado.custasStatus === 'pagas') {
    blocos.push(p('Custas pagas em razão de recurso.'));
  } else if (estado.custasStatus === 'devidas') {
    const vC = estado.custasValor.trim();
    if (vC && vC !== '0,00' && vC !== '0') {
      const termoResp = isUnicaRecJudicial
        ? ', isentas, diante da recuperação judicial/falência,'
        : ' pela reclamada,';
      if (estado.custasOrigem === 'acordao') {
        const idTxt = estado.custasAcordaoId.trim() ? ` #${bold(estado.custasAcordaoId.trim())}` : '';
        const dtAc = estado.custasData.trim() || '[DATA ACÓRDÃO]';
        blocos.push(
          p(
            `Custas definidas em acórdão${idTxt}${termoResp} no valor de ${bold(`R$ ${vC}`)} para ${bold(dtAc)}.`,
          ),
        );
      } else {
        const dtCustas = estado.custasData.trim() || valData;
        blocos.push(p(`Custas de ${bold(`R$ ${vC}`)}${termoResp} para ${bold(dtCustas)}.`));
      }
    }
  }

  if (temRecJudicial && passivoTotal > 1) {
    blocos.push(
      p(
        'Considerando o notório estado de insolvência da devedora principal, direciono a execução neste ato.',
      ),
    );
  }

  // Helper interno para gerar bloco de liberação detalhada (usado por depósitos recursais e por cumprimento de sentença)
  const gerarBlocoLiberacaoDetalhada = (descricaoDepositoHtml: string) => {
    blocos.push(p(`Passo à liberação de valores conforme planilha #${bold(idRef)}:`));
    let numLib = 1;
    blocos.push(
      p(
        `${numLib++}) Libere-se ao reclamante ${descricaoDepositoHtml}, no valor de ${bold(`R$ ${valCredito}`)}, expedindo-se alvará eletrônico.`,
      ),
    );
    if (!estado.ignorarInss && inssTotNum > 0) {
      blocos.push(
        p(
          `${numLib++}) Proceda a Secretaria à transferência de valores ao órgão competente, via Siscondj, sendo: ${bold(`R$ ${formatarMoedaBr(inssAutNum)}`)} referente às contribuições previdenciárias parte empregado e ${bold(`R$ ${formatarMoedaBr(inssRecNum)}`)} no que concernem às contribuições patronais (total de ${bold(`R$ ${formatarMoedaBr(inssTotNum)}`)}).`,
        ),
      );
    }
    if (estado.peritoContabilNome.trim() && estado.peritoContabilValor.trim()) {
      blocos.push(
        p(
          `${numLib++}) Libere-se ao perito ${bold(estado.peritoContabilNome.trim())} seus honorários, no valor de ${bold(normalizarMoedaTexto(estado.peritoContabilValor))}.`,
        ),
      );
    }
    if (parseMoedaBr(estado.honAutor) > 0) {
      blocos.push(
        p(
          `${numLib++}) Libere-se ao patrono da parte autora seus honorários, no valor de ${bold(normalizarMoedaTexto(estado.honAutor))}.`,
        ),
      );
    }
  };

  // 9. Cumprimento de Sentença — Depósitos do feito principal já transferidos
  let houveLiberacaoDetalhada = false;
  let houveDepositoDireto = false;

  if (estado.cumprimentoSentenca && Array.isArray(estado.cumprimentoDepositos)) {
    const transferidos = estado.cumprimentoDepositos
      .filter((item) => item.transferido)
      .map((item) => {
        const ids = (item.idTransferencia || '[ID]')
          .split(/[,;\n]+/)
          .map((id) => id.trim())
          .filter(Boolean);
        return {
          ids: ids.length > 0 ? ids : ['[ID]'],
          liberacao: item.liberacao || 'direta',
        };
      });

    const idsTransferencia = transferidos.flatMap((item) => item.ids);
    if (idsTransferencia.length > 0) {
      const idsTexto =
        idsTransferencia.length === 1
          ? `id ${bold(idsTransferencia[0]!)}`
          : `ids ${formatarListaPt(idsTransferencia.map((id) => bold(id)))}`;
      blocos.push(p(`Depósitos recursais do feito principal já transferidos: ${idsTexto}.`));

      const transferidosDiretos = transferidos.filter((item) => item.liberacao === 'direta');
      if (transferidosDiretos.length > 0) {
        houveDepositoDireto = true;
        blocos.push(
          p('Libere-se o depósito recursal em favor do reclamante. Após, apure-se o remanescente devido.'),
        );
      }

      const transferidosDetalhados = transferidos.filter((item) => item.liberacao === 'detalhada');
      if (transferidosDetalhados.length > 0) {
        houveLiberacaoDetalhada = true;
        const idsDetalhados = transferidosDetalhados.flatMap((item) => item.ids);
        const rotuloDep =
          idsDetalhados.length > 1 ? 'os depósitos recursais' : 'o depósito recursal';
        gerarBlocoLiberacaoDetalhada(
          `${rotuloDep} transferidos (${idsDetalhados.map((id) => bold(id)).join(', ')})`,
        );
      }
    }
  }

  // 9B. Depósitos Recursais
  if (estado.depositosAtivo && estado.depositos.length > 0) {
    for (const dep of estado.depositos) {
      const bancoTxt =
        dep.tipo === 'bb'
          ? 'Banco do Brasil'
          : dep.tipo === 'sif'
            ? 'Caixa Econômica Federal (SIF)'
            : 'seguro garantia regular';
      const idGuiaTxt = dep.idGuia.trim() || '[ID]';
      const depNome = dep.depositante.trim() || primeiraReclamada || '[RECLAMADA]';

      if (dep.tipo === 'garantia') {
        blocos.push(
          p(
            `Há nos autos apólice de ${bancoTxt} (#${bold(idGuiaTxt)}) apresentada por ${bold(depNome)}.`,
          ),
        );
      } else if (dep.liberacao === 'detalhada') {
        houveLiberacaoDetalhada = true;
        gerarBlocoLiberacaoDetalhada(`o depósito recursal (${bancoTxt}, #${bold(idGuiaTxt)})`);
      } else if (dep.liberacao === 'reclamante' && dep.principal) {
        houveDepositoDireto = true;
        blocos.push(
          p(
            `Libere-se em favor do(a) reclamante o depósito recursal existente nos autos junto ao ${bancoTxt} (#${bold(idGuiaTxt)}), efetuado por ${bold(depNome)}. Após, apure-se o remanescente devido.`,
          ),
        );
      } else {
        blocos.push(
          p(
            `Mantenha-se nos autos o depósito recursal junto ao ${bancoTxt} (#${bold(idGuiaTxt)}), efetuado por ${bold(depNome)}, à disposição do Juízo.`,
          ),
        );
      }
    }
  }

  // 10. Pagamentos Antecipados
  if (estado.pagamentosAtivo && estado.pagamentos.length > 0) {
    for (const pag of estado.pagamentos) {
      const idDep = pag.idDeposito.trim() || '[ID DEPÓSITO]';
      if (pag.tipoLib === 'remanescente') {
        blocos.push(
          p(
            `Verifico depósito/pagamento antecipado (#${bold(idDep)}). Libere-se o valor remanescente de ${bold(normalizarMoedaTexto(pag.remValor))} a título de ${escapeHtml(pag.remTitulo || 'crédito remanescente')}.`,
          ),
        );
      } else if (pag.tipoLib === 'devolucao') {
        blocos.push(
          p(
            `Verifico depósito/pagamento antecipado (#${bold(idDep)}). Após quitação integral, devolva-se o saldo remanescente de ${bold(normalizarMoedaTexto(pag.devValor))} à reclamada depositante.`,
          ),
        );
      } else {
        blocos.push(p(`Considero o pagamento antecipado comprovado sob o #${bold(idDep)}.`));
      }
    }
  }

  // 11. Intimações das Reclamadas (Diário / Edital / Oficial)
  const intimar = estado.intimacoes.filter((i) => !i.recJudicial && (i.principal || estado.tipoResponsabilidade === 'solidarias'));
  const porDiario = intimar.filter((i) => i.modo === 'diario').map((i) => i.nome);
  const porEdital = intimar.filter((i) => i.modo === 'edital').map((i) => i.nome);
  const porOficial = intimar.filter((i) => i.modo === 'oficial').map((i) => i.nome);

  if (!houveLiberacaoDetalhada) {
    if (porDiario.length > 0) {
      const verboComAdv = porDiario.length > 1 ? 'Intimem-se as reclamadas' : 'Intime-se a reclamada';
      const patronoTxt = porDiario.length > 1 ? 'seus patronos' : 'seu patrono';
      const tipoValores = houveDepositoDireto ? 'valores remanescentes' : 'valores acima indicados';
      const verboPagamento = estado.cumprimentoSentenca ? 'para GARANTIR(em) os' : 'para que pague(m) os';
      const prefixo = houveDepositoDireto ? 'Após referida atualização, ' : '';
      blocos.push(
        p(
          `${prefixo}${verboComAdv} ${bold(formatarListaPt(porDiario))}, na pessoa de ${patronoTxt}, ${verboPagamento} ${tipoValores} em 15 dias, na forma do art. 523, caput, do CPC, sob pena de penhora.`,
        ),
      );
    }
    if (porEdital.length > 0) {
      const verboEdit = porEdital.length > 1 ? 'Citem-se as reclamadas' : 'Cite-se a reclamada';
      blocos.push(
        p(
          `${verboEdit} ${bold(formatarListaPt(porEdital))}, por ${bold('edital')}, para pagamento dos valores acima em 48 (quarenta e oito) horas, sob pena de penhora.`,
        ),
      );
    }
    if (porOficial.length > 0) {
      const verboMand = porOficial.length > 1 ? 'Intimem-se as reclamadas' : 'Intime-se a reclamada';
      blocos.push(
        p(
          `${verboMand} ${bold(formatarListaPt(porOficial))} para pagamento dos valores acima em 48 (quarenta e oito) horas, sob pena de penhora, expedindo-se o competente ${bold('mandado')}.`,
        ),
      );
    }
    blocos.push(
      p(
        sublinhado(
          'Ficam as partes cientes de que qualquer questionamento acerca desta decisão, salvo erro material, será apreciado após a garantia do juízo.',
        ),
      ),
    );
  }

  return blocos.join('');
}
