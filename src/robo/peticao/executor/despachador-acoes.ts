import type { GrupoAcoes } from '@/core/config/acoes-schema';
import { carregarCatalogoUsuario } from '@/core/config/catalogo-padrao';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { registrarCustasAcordo } from '@/pje-api/acordo';
import { criarAtividadeGigs, excluirPostit, listarPostits } from '@/pje-api/gigs';
import {
  finalizarPericiaPorPerito,
  listarPericiasProcesso,
  solicitarEsclarecimentosPeritoApi,
} from '@/pje-api/pericias';
import {
  acharAcaoNoCatalogo,
  executarPipelineOndas,
  montarCatalogoPipeline,
  resolverAcaoCatalogoFlexivel,
} from '@/pje-api/pipeline';
import {
  TimelineItem,
  obterPartesPorPolo,
  obterTimelineCacheada,
} from '@/pje-api/processo';
import { prepararRemessaSegundoGrau, removerChipPorNome } from '@/pje-api/variados';
import { executarAuditoriaExecucaoNativa } from '@/modules/auditoria-execucao';
import { extrairNomeAssinante, normPeticao } from '../regras';
import {
  avaliarManifestacoesLaudoCompletas,
  normalizarPoloLaudo,
  parteHabilitadaLaudo,
  type DocumentoManifestacaoLaudo,
  type ParteHabilitadaLaudo,
} from '../manifestacoes-laudo';
import { detectarEhPerito, extrairTextoDocumentoApi } from './coletor-contexto';
import {
  tipoAtoJudicialDoc,
  type ExecutorAcaoNome,
  type LeituraUltimaPeticao,
} from './tipos';

const MARCADORES_LEMBRETE_CORREIOS_HAB = [
  'renovei via correios',
  'renovei por correios',
  'renovei por carreios',
  'renovei via correio',
  'renovei por correio',
  'renovado por correio',
  'renovado via correio',
  'domicilio eletronico - prazo de ciencia expirado',
  'prazo de ciencia expirado',
] as const;


function executarModuloPorId(idModulo: string): boolean {
  const w = globalThis as unknown as Record<string, unknown>;
  switch (idModulo) {
    case 'mod_check':
      if (typeof w.executarCheck === 'function') {
        (w.executarCheck as () => void)();
        return true;
      }
      return false;
    case 'mod_edital':
      if (typeof w.executarEdital === 'function') {
        (w.executarEdital as () => void)();
        return true;
      }
      return false;
    case 'mod_simba':
      if (typeof w.executarSimba === 'function') {
        (w.executarSimba as () => void)();
        return true;
      }
      return false;
    case 'mod_infojud':
      if (typeof w.executarInfojudDetalhe === 'function') {
        (w.executarInfojudDetalhe as () => void)();
        return true;
      }
      return false;
    case 'mod_sisb_extrair':
      if (typeof w.executarSisbajudPJe === 'function') {
        (w.executarSisbajudPJe as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_nova':
      if (typeof w.executarArgos === 'function') {
        (w.executarArgos as () => void)();
        return true;
      }
      return false;
    case 'mod_argos_poupa':
      if (typeof w.executarArgosPoupa === 'function') {
        (w.executarArgosPoupa as () => void)();
        return true;
      }
      return false;
    default:
      return false;
  }
}

/**
 * Para petições de Solicitação de Habilitação: verifica se ainda há parte no polo
 * passivo sem advogado (ignorando PJDP). Se todos já tiverem advogado, remove chips
 * de Domicílio Eletrônico e o lembrete post-it "renovei via/por correios" (se houver).
 */
export async function limparDomHabilitacao(
  idProcesso: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<Record<string, unknown>> {
  const partesPorPolo = await obterPartesPorPolo(idProcesso, client);
  const passivo = Array.isArray(partesPorPolo.passivo) ? partesPorPolo.passivo : [];

  const pjdp: string[] = [];
  const semAdvogado: string[] = [];

  for (const p of passivo) {
    const raw = p as unknown as Record<string, unknown>;
    if (raw.inativo === true || raw.ativo === false) continue;
    const nome = String(p.nome ?? raw.nomeParte ?? '').trim() || '<sem nome>';
    if (raw.procuradoria) {
      pjdp.push(nome);
      continue;
    }
    const reps = Array.isArray(p.representantes)
      ? p.representantes
      : Array.isArray(raw.procuradores)
        ? raw.procuradores
        : [];
    if (reps.length === 0) {
      semAdvogado.push(nome);
    }
  }

  if (semAdvogado.length > 0) {
    return {
      ok: true,
      pulado: true,
      motivo: 'polo_passivo_sem_advogado',
      semAdvogado,
      pjdp,
    };
  }

  const resChips = await removerChipPorNome(
    idProcesso,
    'Domicilio Eletronico',
    { correspondencia: 'contem' },
    client,
  );

  const postits = await listarPostits(idProcesso, client).catch(() => []);
  const postitsRemovidos: number[] = [];
  const postitsFalhas: number[] = [];

  for (const pt of postits) {
    const ptRec = pt as unknown as Record<string, unknown>;
    const blob = normPeticao(
      `${pt.titulo ?? ''} ${pt.textoPostit ?? pt.texto ?? pt.conteudo ?? ptRec.descricao ?? ptRec.mensagem ?? ''}`,
    );
    const idPostit = Number(pt.id ?? ptRec.idPostit ?? 0);
    const corresponde = MARCADORES_LEMBRETE_CORREIOS_HAB.some((m) => blob.includes(m));
    if (!corresponde || !idPostit) continue;
    try {
      await excluirPostit(idProcesso, idPostit, client);
      postitsRemovidos.push(idPostit);
    } catch {
      postitsFalhas.push(idPostit);
    }
  }

  return {
    ok: resChips.falhas.length === 0 && postitsFalhas.length === 0,
    pulado: false,
    pjdp,
    chipsRemovidos: resChips.removidas,
    chipsFalhas: resChips.falhas,
    postitsRemovidos,
    postitsFalhas,
  };
}

const RE_DESPACHO_CIENCIA_LAUDO =
  /\bintimem-?se\s+as\s+partes\s+para\s+(?:tomar\s+)?ciencia\s+d[eo]\s+laudo\b|\bintimacao\s+das\s+partes\s+para\s+(?:tomar\s+)?ciencia\s+d[eo]\s+laudo\b|\bciencia\s+d[eo]\s+laudo\s+(?:tecnico|pericial)\b/;

const TIPOS_INTERNOS_MANIFESTACAO_LAUDO = [
  'despacho', 'decisao', 'sentenca', 'certidao', 'intimacao', 'notificacao', 'ata',
  'apresentacao de laudo', 'apresentacao de esclarecimentos', 'indicacao de data',
];

function autorDoDocumentoLaudo(doc: TimelineItem): string {
  const rec = doc as unknown as Record<string, unknown>;
  for (const chave of [
    'signatario', 'criador', 'nomePessoaJuntada', 'nomeSignatario', 'nomeUsuario',
    'nomeResponsavel', 'usuarioCriacao', 'autor', 'nomeAutor',
  ]) {
    const valor = rec[chave];
    if (typeof valor === 'string' && valor.trim()) return valor.trim();
  }
  return '';
}

async function solicitarEsclarecimentosLaudoPeticao(
  idProcesso: number,
  ctx: { leitura?: LeituraUltimaPeticao },
  client: PjeApiClient,
): Promise<unknown> {
  const docs = await obterTimelineCacheada(
    idProcesso,
    { buscarDocumentos: true, buscarMovimentos: false, somenteDocumentosAssinados: false, forcarAtualizacao: true },
    client,
  ).catch(() => [] as TimelineItem[]);
  if (!docs.length) return { ok: true, pulado: true, motivo: 'Timeline vazia' };

  const atos = docs
    .filter((d) => {
      const t = tipoAtoJudicialDoc(d);
      return t === 'despacho' || t === 'decisao';
    })
    .slice(0, 3);
  let idDespLaudo = 0;
  for (const ato of atos) {
    const id = Number(ato.id ?? ato.idDocumento ?? 0);
    if (!id) continue;
    const texto =
      ctx.leitura?.idDoc === id
        ? String(ctx.leitura?.textoConteudo ?? ctx.leitura?.texto ?? '')
        : await extrairTextoDocumentoApi(idProcesso, id, client, 3).catch(() => '');
    if (RE_DESPACHO_CIENCIA_LAUDO.test(normPeticao(texto))) {
      idDespLaudo = id;
      break;
    }
  }
  if (!idDespLaudo) {
    return { ok: true, pulado: true, motivo: 'Sem despacho recente de ciência do laudo' };
  }

  const laudoDoc = docs.find((d) =>
    normPeticao(`${d.tipo ?? d.tipoDocumento ?? ''} ${d.titulo ?? d.descricao ?? ''}`).includes(
      'apresentacao de laudo pericial',
    ),
  );
  const idLaudo = Number(laudoDoc?.id ?? laudoDoc?.idDocumento ?? 0);
  if (!idLaudo) return { ok: true, pulado: true, motivo: 'Laudo pericial não localizado na timeline' };

  const partesPolo = await obterPartesPorPolo(idProcesso, client).catch(() => ({
    ativo: [],
    passivo: [],
    terceiros: [],
    todas: [],
  }));
  const partes: ParteHabilitadaLaudo[] = [];
  for (const p of partesPolo.ativo as Array<Record<string, unknown>>) {
    const h = parteHabilitadaLaudo('ativo', p);
    if (h) partes.push(h);
  }
  for (const p of partesPolo.passivo as Array<Record<string, unknown>>) {
    const h = parteHabilitadaLaudo('passivo', p);
    if (h) partes.push(h);
  }

  const docsManifestacao: DocumentoManifestacaoLaudo[] = [];
  for (const doc of docs) {
    const id = Number(doc.id ?? doc.idDocumento ?? 0);
    if (!id || id <= idDespLaudo) continue;
    const polo = normalizarPoloLaudo(doc.tipoPolo ?? doc.polo);
    if (!polo) continue;
    const tipo = normPeticao(doc.tipo ?? doc.tipoDocumento ?? '');
    if (TIPOS_INTERNOS_MANIFESTACAO_LAUDO.some((p) => tipo.startsWith(p))) continue;
    const texto =
      ctx.leitura?.idDoc === id
        ? String(ctx.leitura?.textoConteudo ?? ctx.leitura?.texto ?? '')
        : await extrairTextoDocumentoApi(idProcesso, id, client, 3).catch(() => '');
    let autor = autorDoDocumentoLaudo(doc);
    if (!autor && ctx.leitura?.idDoc === id) {
      autor = String(ctx.leitura?.nomeAutor ?? ctx.leitura?.assinante ?? '');
    }
    if (!autor) autor = extrairNomeAssinante(texto);
    docsManifestacao.push({
      id,
      tipo,
      titulo: String(doc.titulo ?? doc.descricao ?? ''),
      polo,
      ehPerito: detectarEhPerito(doc),
      autor,
      texto,
    });
  }

  if (!avaliarManifestacoesLaudoCompletas(partes, docsManifestacao)) {
    return {
      ok: true,
      pulado: true,
      motivo: 'Ainda faltam manifestações de partes com advogado/PJDP sobre o laudo',
      totalPartes: partes.length,
    };
  }

  const pericias = await listarPericiasProcesso(idProcesso, client);
  const candidatas = pericias.filter((p) => {
    const rec = p as unknown as Record<string, unknown>;
    const idDocLaudoP = Number(rec.idDocumentoLaudo ?? 0);
    return idDocLaudoP === idLaudo || (Boolean(rec.laudoJuntado) && idDocLaudoP === 0);
  });
  if (candidatas.length !== 1) {
    return {
      ok: true,
      pulado: true,
      motivo: 'Perícia do laudo não identificada de forma única',
      totalPericias: candidatas.length,
    };
  }
  const pericia = candidatas[0]!;
  const situacao = normPeticao(`${JSON.stringify(pericia.situacao ?? '')} ${pericia.situacaoPericia ?? ''}`);
  if (
    situacao.includes('aguardando esclarecimentos') ||
    situacao.includes('aguardando_esclarecimentos')
  ) {
    return {
      ok: true,
      pulado: true,
      jaSolicitado: true,
      motivo: 'Esclarecimentos já solicitados ao perito',
      idPericia: pericia.id,
    };
  }
  if (['finalizada', 'cancelada', 'recusada', 'substituida', 'excluida'].some((x) => situacao.includes(x))) {
    return { ok: true, pulado: true, motivo: 'Perícia encerrada', idPericia: pericia.id };
  }

  const res = await solicitarEsclarecimentosPeritoApi(
    idProcesso,
    pericia.id,
    String(pericia.nomePerito ?? ''),
    5,
    client,
  );
  return { ...res, idPericia: pericia.id, nomePerito: pericia.nomePerito, prazoDias: 5 };
}

/**
 * Cria um `ExecutorAcaoNome` real que resolve a ação no catálogo de botões do usuário
 * e a executa via `executarPipelineOndas` (100% API REST).
 */
export function criarExecutorAcaoCatalogo(
  client: PjeApiClient = pjeClientPadrao,
  gruposFornecidos?: readonly GrupoAcoes[],
): ExecutorAcaoNome {
  return async (acao, ctx) => {
    if (acao.origem === 'modulo' && acao.id) {
      if (acao.id === 'mod_finalizar_pericia') {
        const idsPerito = ctx.leitura?.idSignatario ? [ctx.leitura.idSignatario] : [];
        const nomesPerito = [ctx.leitura?.nomeAutor, ctx.leitura?.assinante].filter(
          (v): v is string => Boolean(v && v.trim()),
        );
        return finalizarPericiaPorPerito(
          ctx.idProcesso,
          {
            idDoc: ctx.leitura?.idDoc,
            idsPerito,
            nomesPerito,
          },
          client,
        );
      }
      if (acao.id === 'mod_solicitar_esclarecimentos_perito') {
        return solicitarEsclarecimentosLaudoPeticao(ctx.idProcesso, ctx, client);
      }
      if (acao.id === 'mod_limpar_dom_habilitacao') {
        return limparDomHabilitacao(ctx.idProcesso, client);
      }
      if (acao.id === 'mod_gigs_xs_sob_6') {
        return criarAtividadeGigs(
          {
            idProcesso: ctx.idProcesso,
            tipo: 'prazo',
            prazo: 1,
            responsavel: '',
            observacao: 'xs sob 6',
          },
          client,
        );
      }
      if (acao.id === 'mod_custas_acordo_exti') {
        const resAcordo = await registrarCustasAcordo(ctx.idProcesso, client);
        if (resAcordo.temAcordo && !resAcordo.todasCumpridas) {
          return {
            ok: true,
            acao: 'Registrar Custas no Acordo',
            idAcordo: resAcordo.idAcordo,
            custasRegistradas: resAcordo.custasRegistradas,
            pendentes: resAcordo.pendentes,
            aviso: `Custas registradas no acordo (${resAcordo.pendentes} obrigação(ões) ainda em aberto — sem extinção).`,
          };
        }

        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        const btnExti = acharAcaoNoCatalogo(catalogoMod, 'despacho', 'ExtiAcordo');
        if (btnExti) {
          return executarPipelineOndas({
            idProcesso: ctx.idProcesso,
            categoria: 'despacho',
            cfg: {
              ...btnExti,
              ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
            },
            catalogo: catalogoMod,
            client,
          });
        }
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_custas_acordo_exti',
            nm_botao: 'ExtiAcordo',
            nome: 'ExtiAcordo',
            acaoTipo: 'despacho',
            tipo: 'Sentença',
            descricao: 'Extinção de Acordo',
            modelo: 'extacor',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_sentenca_de_hte') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_sentenca_de_hte',
            nm_botao: 'Sentença HTE (de hte)',
            nome: 'Sentença HTE (de hte)',
            acaoTipo: 'despacho',
            tipo: 'Sentença',
            descricao: 'Homologação de HTE',
            modelo: 'de hte',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_ag_oficio30') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_ag_oficio30',
            nm_botao: 'Despacho Aguarda Ofício 30d',
            nome: 'Despacho Aguarda Ofício 30d',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Execução - Aguarde-se resposta ao OFÍCIO por TRINTA dias',
            modelo: 'por trinta dias',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:não;prazo:30;destinatario:Nenhum;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_parcelamento_916') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_parcelamento_916',
            nm_botao: 'Despacho Parcelamento 916',
            nome: 'Despacho Parcelamento 916',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Execução - Requerimento de PARCELAMENTO - Intimar exequente',
            modelo: 'requerimento de parcelamento',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_xsmeios') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_xsmeios',
            nm_botao: 'Despacho Meios (xsmeios)',
            nome: 'Despacho Meios (xsmeios)',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Execução - Indicar meios de prosseguimento (xsmeios)',
            modelo: 'xsmeios',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_inicialsub') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_inicialsub',
            nm_botao: 'Despacho Inicial Substitutiva (aditamento - a)',
            nome: 'Despacho Inicial Substitutiva (aditamento - a)',
            acaoTipo: 'despacho',
            tipo: 'Despacho',
            descricao: 'Conhecimento - intenção de aditamento - apresentar inicial substitutiva',
            modelo: 'aditamento - a',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais: '[intimar:sim;prazo:2;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_despacho_agp_idpj') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_despacho_agp_idpj',
            nm_botao: 'AGP IDPJ (em idpj)',
            nome: 'AGP IDPJ (em idpj)',
            acaoTipo: 'despacho',
            tipo: 'Admissibilidade',
            descricao: 'Recebimento de Agravo de Petição em IDPJ',
            modelo: 'em idpj',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (acao.id === 'mod_provgarantia') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        const resAto = await executarPipelineOndas({
          idProcesso: ctx.idProcesso,
          categoria: 'despacho',
          cfg: {
            id: 'mod_provgarantia',
            nm_botao: 'Provgarantia',
            nome: 'Provgarantia',
            acaoTipo: 'despacho',
            tipo: 'Suspensão',
            descricao: 'Aguarda principal',
            modelo: 'to da provisoria para',
            sigilo: 'nao',
            assinar: 'nao',
            comandosEspeciais:
              '[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
        let resGigs: unknown = null;
        try {
          resGigs = await criarAtividadeGigs(
            {
              idProcesso: ctx.idProcesso,
              tipo: 'prazo',
              prazo: 1,
              responsavel: '',
              observacao: 'xs sob chip (sem responsavel)',
            },
            client,
          );
        } catch (err) {
          resGigs = { ok: false, erro: err instanceof Error ? err.message : String(err) };
        }
        return { ...resAto, ato: 'provgarantia', gigs: resGigs };
      }
      if (acao.id === 'mod_despacho_idpjsusp') {
        const gruposMod = gruposFornecidos ?? carregarCatalogoUsuario();
        const catalogoMod = montarCatalogoPipeline(gruposMod);
        return executarPipelineOndas({
          idProcesso: ctx.idProcesso,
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
            comandosEspeciais: '[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]',
            ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
          },
          catalogo: catalogoMod,
          client,
        });
      }
      if (
        acao.id === 'mod_auditoria_pesquisas_patrimoniais' ||
        acao.id === 'mod_auditoria_execucao_contextual'
      ) {
        const tlDocsCache =
          Array.isArray(ctx.leitura?.timelineDocs) && ctx.leitura.timelineDocs.length > 0
            ? (ctx.leitura.timelineDocs as unknown as import('@/robo/peticao/auditoria-pesquisas').TimelineApiDocPesquisa[])
            : undefined;
        return executarAuditoriaExecucaoNativa({
          idProcesso: ctx.idProcesso,
          client,
          textoPeticao: ctx.leitura?.texto ?? '',
          polo: ctx.leitura?.polo,
          timelineDocs: tlDocsCache,
          anexarNaMinuta: ctx.anexarNaMinuta,
          substituirRascunhoExistente: !ctx.anexarNaMinuta,
          modoContextual: acao.id === 'mod_auditoria_execucao_contextual',
          gruposFornecidos,
        });
      }
      if (acao.id === 'mod_remessa_2_grau') {
        const resRem = await prepararRemessaSegundoGrau(ctx.idProcesso, client);
        return { ...resRem, modulo: 'mod_remessa_2_grau' };
      }
      if (executarModuloPorId(acao.id)) {
        return { ok: true, modulo: acao.id };
      }
      throw new Error(`Módulo "${acao.nome || acao.id}" indisponível neste contexto`);
    }

    const grupos = gruposFornecidos ?? carregarCatalogoUsuario();
    const catalogo = montarCatalogoPipeline(grupos);
    const acaoObj = acao as unknown as Record<string, unknown>;
    const tipoAcao =
      typeof acaoObj.tipoAcao === 'string'
        ? acaoObj.tipoAcao
        : acao.categoria ??
          (acao.id && acao.id.includes('::') ? acao.id.split('::')[0] ?? '' : '');
    const modelo = typeof acaoObj.modelo === 'string' ? acaoObj.modelo : undefined;

    const itemFlex = resolverAcaoCatalogoFlexivel(grupos, {
      id: acao.id,
      tipoAcao,
      nome: acao.nome,
      modelo,
    });
    if (itemFlex) {
      return executarPipelineOndas({
        idProcesso: ctx.idProcesso,
        categoria: itemFlex.categoria,
        cfg: {
          id: itemFlex.id,
          nm_botao: itemFlex.nome,
          nome: itemFlex.nome,
          acaoTipo: itemFlex.categoria,
          abrirConferencia: itemFlex.abrirConferencia,
          vinculo: itemFlex.vinculo,
          ...itemFlex.payload,
          ...(ctx.anexarNaMinuta ? { anexarNaMinuta: true } : {}),
        },
        catalogo,
        client,
      });
    }

    const encontrada = acharAcaoNoCatalogo(catalogo, tipoAcao, acao.nome);
    if (!encontrada) {
      throw new Error(
        `Ação "${acao.nome}"${modelo ? ` [modelo: ${modelo}]` : ''} não encontrada no catálogo`,
      );
    }

    return executarPipelineOndas({
      idProcesso: ctx.idProcesso,
      categoria: encontrada.categoria,
      cfg: ctx.anexarNaMinuta ? { ...encontrada.cfg, anexarNaMinuta: true } : encontrada.cfg,
      catalogo,
      client,
    });
  };
}

