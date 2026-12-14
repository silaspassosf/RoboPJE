import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  aplicarColarNoMarcador,
  buscarModeloPorNome,
  extrairLista,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  parseComandosEspeciais,
  type TopicoMinuta,
} from '@/pje-api/processo';
import { assinarMinutasComunicacaoApi, marcarAutoAssinaturaPec } from './assinatura';
import {
  limparRascunhosLocaisAtoAgrupado,
  listarMinutasTemporariasProcesso,
  salvarRascunhoAtoAgrupado,
} from './ato-agrupado';
import {
  MAPA_CHAVE_POLO,
  listarDestinatariosProcesso,
  resolverDestinatariosPorDocumento,
  resolverEnderecoTrt,
} from './destinatarios';
import type {
  ComunicacaoPecInput,
  ComunicacaoPecResultado,
  DestinatarioPec,
  MinutaTemporariaApi,
  ParametrosMinutaP,
  PoloPecCodigo,
  RascunhoAtoAgrupadoPec,
  UsuarioAssinaturaPec,
} from './tipos';

interface TipoExpedienteApi {
  codigo: string;
  descricao?: string;
  [k: string]: unknown;
}

interface TipoDocumentoPecApi {
  id: number;
  codigoDocumento?: string;
  nomeTipoProcessoDocumento?: string;
  tipoDocumentoProcesso?: TipoDocumentoPecApi;
  tipoDocumento?: TipoDocumentoPecApi;
  [k: string]: unknown;
}

interface PapelSignatarioApi {
  nome?: string;
  identificador?: string;
}

interface MeioExpedicaoApi {
  id: number;
  prioridade?: number;
  bloqueiaMeioExpedicao?: boolean;
  exclusivo?: boolean;
  idConfiguracaoExpedicaoSistemaExterno?: number;
  meioExpedicao?: {
    codigo?: string;
    descricao?: string;
    domicilioEletronico?: boolean;
    tipoExpedicao?: { codigo?: string };
  };
}

interface ExpedienteMateriaApi {
  id?: number;
  expedienteMateriaPadrao?: boolean;
  expedienteMeioExpedicao?: Record<string, unknown>;
  tipoPrazo?: string;
  bloqueiaPrazo?: boolean;
  [k: string]: unknown;
}

const cacheMateriasPorCliente = new WeakMap<PjeApiClient, Map<number, ExpedienteMateriaApi[]>>();

function obterMateriasCacheadas(
  client: PjeApiClient,
  meioId: number,
): ExpedienteMateriaApi[] | null {
  return cacheMateriasPorCliente.get(client)?.get(meioId) ?? null;
}

function salvarMateriasCacheadas(
  client: PjeApiClient,
  meioId: number,
  materias: ExpedienteMateriaApi[],
): void {
  let mapa = cacheMateriasPorCliente.get(client);
  if (!mapa) {
    mapa = new Map<number, ExpedienteMateriaApi[]>();
    cacheMateriasPorCliente.set(client, mapa);
  }
  mapa.set(meioId, materias);
}

function extrairTipoDocumentoPec(entry?: TipoDocumentoPecApi): TipoDocumentoPecApi | null {
  if (!entry) return null;
  return entry.tipoDocumentoProcesso ?? entry.tipoDocumento ?? entry;
}

/**
 * Executa elaboração de comunicação/PEC 100% via API REST:
 * - Resolve polos, destinatários e meios de expedição
 * - Reaproveita minutas temporárias existentes para evitar conflito `ARQ-516`
 * - Envia `POST /pje-comum-api/api/comunicacoesprocessuais` aceitando HTTP `204 No Content`
 */
export async function executarComunicacaoPec(
  input: ComunicacaoPecInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ComunicacaoPecResultado> {
  const { idProcesso } = input;
  const cmd = parseComandosEspeciais(input.comandosEspeciais);
  const nmNorm = normalizarCompacto(input.nomeBotao ?? '');
  const modNorm = normalizarCompacto(input.modelo);
  const descNorm = normalizarCompacto(input.descricao ?? '');

  const preSelecionados =
    Array.isArray(input.destinatariosPreSelecionados) &&
    input.destinatariosPreSelecionados.length > 0
      ? input.destinatariosPreSelecionados
      : null;
  const forcarEscolher = !preSelecionados && Boolean(input.forcarEscolherDestinatarios);
  const modoDestInit = forcarEscolher ? 'escolher' : normalizarCompacto(cmd.destinatarios ?? '');

  const polosAlvo: PoloPecCodigo[] = [];
  if (!forcarEscolher && !preSelecionados) {
    if (interpretarSim(cmd.ativo)) polosAlvo.push('A');
    if (interpretarSim(cmd.passivo)) polosAlvo.push('P');
    if (interpretarSim(cmd.terceiros)) polosAlvo.push('T');
  }
  if (polosAlvo.length === 0) {
    if (modoDestInit === 'escolher' || preSelecionados) {
      polosAlvo.push('A', 'P', 'T');
    } else if (nmNorm === 'exeq' || modNorm === 'xsexeq' || descNorm.includes('exequente')) {
      polosAlvo.push('A');
    } else {
      polosAlvo.push('P');
    }
  }

  const modelo = await buscarModeloPorNome(input.modelo, client);
  if (!modelo) {
    throw new Error(`Modelo PEC "${input.modelo}" não encontrado`);
  }

  const qsMinutas = new URLSearchParams();
  qsMinutas.set('idProcesso', String(idProcesso));
  qsMinutas.set('temporario', 'true');
  qsMinutas.append('origemExpedientes', 'PEC_MENU');
  qsMinutas.append('origemExpedientes', 'NOTIFICACAO_EXPRESSA');

  const [teRes, minExistRes, paramPRes, destLista] = await Promise.all([
    client.request<TipoExpedienteApi[]>('/pje-comum-api/api/tiposexpediente/', {
      params: { apenasUsuarioAssina: 'true', atoAgrupado: 'true' },
    }),
    client
      .request<unknown>(`/pje-comum-api/api/comunicacoesprocessuais/minutas/?${qsMinutas.toString()}`)
      .catch(() => ({ data: [] as MinutaTemporariaApi[] })),
    client.request<ParametrosMinutaP>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/P/parametros`,
    ),
    listarDestinatariosProcesso(idProcesso, polosAlvo, client),
  ]);

  const teLista = extrairLista<TipoExpedienteApi>(teRes.data);
  const teAlvo = normalizarCompacto(input.tipo || 'Intimação');
  const teObj =
    teLista.find((t) => normalizarCompacto(t.descricao) === teAlvo) ??
    teLista.find(
      (t) =>
        normalizarCompacto(t.descricao).includes(teAlvo) ||
        teAlvo.includes(normalizarCompacto(t.descricao)),
    );
  if (!teObj) {
    throw new Error(`Tipo expediente "${input.tipo || 'Intimação'}" não encontrado`);
  }

  const [docsTeRes, papeisRes] = await Promise.all([
    client.request<TipoDocumentoPecApi[]>(`/pje-comum-api/api/expedientesdocumento/${teObj.codigo}`),
    client
      .request<PapelSignatarioApi[]>(`/pje-comum-api/api/papelsignatarioexpediente/${teObj.codigo}/`, {
        params: { idTarefa: 0 },
      })
      .catch(() => ({ data: [] as PapelSignatarioApi[] })),
  ]);

  const docsTe = extrairLista<TipoDocumentoPecApi>(docsTeRes.data);
  const subAlvo = normalizarCompacto(input.subtipo ?? input.tipo ?? '');
  const docEntry =
    docsTe.find(
      (d) =>
        normalizarCompacto(extrairTipoDocumentoPec(d)?.nomeTipoProcessoDocumento) === subAlvo,
    ) ??
    docsTe.find((d) =>
      normalizarCompacto(extrairTipoDocumentoPec(d)?.nomeTipoProcessoDocumento).includes(subAlvo),
    ) ??
    docsTe[0];
  const tipoDocObj = extrairTipoDocumentoPec(docEntry);
  if (!tipoDocObj || !tipoDocObj.id) {
    throw new Error(`Subtipo "${input.subtipo ?? input.tipo ?? ''}" inválido`);
  }

  const papeis = extrairLista<PapelSignatarioApi>(papeisRes.data);
  const papelNome = papeis[0]?.nome ?? papeis[0]?.identificador ?? 'USUARIO';

  if (destLista.length === 0 && !preSelecionados) {
    throw new Error(
      `Sem destinatário no(s) polo(s) ${polosAlvo.map((p) => MAPA_CHAVE_POLO[p]).join(', ')}`,
    );
  }

  const paramP = paramPRes.data ?? {};
  const estP =
    (paramP.estruturasDocumento ?? []).find((e) => e.padraoFuncionalidade) ??
    paramP.estruturasDocumento?.[0] ?? { id: 70 };

  const [htmlBruto, tmplP] = await Promise.all([
    obterCorpoModelo(modelo.id, idProcesso, client),
    obterTemplateMinuta(idProcesso, 'P', estP.id, null, client),
  ]);
  const querColarMarcador =
    input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
  const html = (
    await aplicarColarNoMarcador(htmlBruto, querColarMarcador, {
      leitorClipboard: input.leitorClipboard,
    })
  ).html;

  const minutasExistentes: MinutaTemporariaApi[] =
    forcarEscolher || preSelecionados ? [] : extrairLista<MinutaTemporariaApi>(minExistRes.data);

  const tpNorm = normalizarCompacto(input.tipoPrazo || 'Dias Úteis');
  const codPrazoBase =
    tpNorm.includes('sem') || String(teObj.codigo).toUpperCase() === 'M'
      ? 'S'
      : tpNorm.includes('corrid')
        ? 'X'
        : tpNorm.includes('certa')
          ? 'C'
          : 'D';

  const forcarCorreios =
    nmNorm.includes('-ar') ||
    modNorm.startsWith('ar-') ||
    modNorm.startsWith('arv') ||
    nmNorm === 'exeq' ||
    modNorm === 'xsexeq' ||
    descNorm.includes('correio') ||
    descNorm.includes('pessoal');

  const sigiloOn = interpretarSim(input.sigilo);
  const tituloDoc = (
    input.descricao ||
    tipoDocObj.nomeTipoProcessoDocumento ||
    input.subtipo ||
    'Expediente'
  ).trim();
  const prazoCfg = Number(
    input.prazo !== undefined && String(input.prazo).trim() !== '' ? input.prazo : 5,
  );

  const modoDest = forcarEscolher ? 'escolher' : normalizarCompacto(cmd.destinatarios ?? '');
  const proxCustom = (cmd.proximidade ?? '').trim();

  let alvosComQtd: Array<{ dest: DestinatarioPec; qtd: number; meio: string | null }> =
    destLista.map((d) => ({ dest: d, qtd: 1, meio: null }));
  let avisoModoDest = '';

  if (preSelecionados) {
    alvosComQtd = preSelecionados.map((s) => ({
      dest: s.dest,
      qtd: Math.max(1, Math.min(10, Number(s.qtd) || 1)),
      meio: s.meio ?? null,
    }));
    const totalInt = alvosComQtd.reduce((acc, s) => acc + s.qtd, 0);
    avisoModoDest = `${alvosComQtd.length} parte(s), ${totalInt} intimação(ões)`;
  } else if (modoDest === 'escolher') {
    if (typeof input.selecionarDestinatarios !== 'function') {
      throw new Error('Callback selecionarDestinatarios não fornecido para modo "escolher"');
    }
    const tipoExpNorm = normalizarCompacto(teObj.descricao ?? input.tipo ?? '');
    const permitirEscolhaMeio =
      tipoExpNorm.includes('notifica') || tipoExpNorm.includes('intima');
    const selecionados = await input.selecionarDestinatarios(destLista, {
      titulo: input.nomeBotao || tituloDoc,
      permitirEscolhaMeio,
      forcarCorreiosPadrao: forcarCorreios,
    });
    if (!selecionados || selecionados.length === 0) {
      throw new Error('Seleção de destinatários cancelada');
    }
    alvosComQtd = selecionados.map((s) => ({
      dest: s.dest,
      qtd: Math.max(1, Math.min(10, Number(s.qtd) || 1)),
      meio: s.meio ?? null,
    }));
    const totalInt = alvosComQtd.reduce((acc, s) => acc + s.qtd, 0);
    avisoModoDest = `${alvosComQtd.length} parte(s), ${totalInt} intimação(ões)`;
  } else if (modoDest.startsWith('informado')) {
    let tipoDocBusca = 'decisao';
    if (modoDest.includes('despacho')) tipoDocBusca = 'despacho';
    else if (modoDest.includes('sentenca')) tipoDocBusca = 'sentenca';

    let regexProx: string | null = null;
    if (proxCustom) {
      regexProx = `\\b${proxCustom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-zà-ú]*\\b`;
    } else if (modoDest.includes('suscitad')) {
      regexProx = '\\b(?:suscitad[oas]{1,2})\\b';
    }

    const rDoc = await resolverDestinatariosPorDocumento(
      idProcesso,
      tipoDocBusca,
      destLista,
      regexProx,
      client,
    );
    if (rDoc.ok && rDoc.destinatarios.length > 0) {
      alvosComQtd = rDoc.destinatarios.map((d) => ({ dest: d, qtd: 1, meio: null }));
      avisoModoDest = `extraído(s) de ${rDoc.tipoDoc ?? tipoDocBusca} #${rDoc.idDoc ?? ''}`;
    } else {
      throw new Error(
        `Nenhum destinatário encontrado no(a) último(a) ${tipoDocBusca}` +
          (regexProx ? ` com padrão "${proxCustom || 'suscitado(a)(s)'}"` : ''),
      );
    }
  } else if (modoDest === 'somente_domicilio' || modoDest === 'domicilio') {
    const comDom = destLista.filter(
      (d) =>
        d.domicilioEletronico === true ||
        d.ehDomicilioEletronico === true ||
        Number(d.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0,
    );
    if (comDom.length === 0) {
      throw new Error('Nenhum destinatário do polo possui Domicílio Eletrônico habilitado.');
    }
    alvosComQtd = comDom.map((d) => ({ dest: d, qtd: 1, meio: 'J' }));
    avisoModoDest = `${comDom.length} parte(s) com Domicílio Eletrônico`;
  } else if (modoDest === 'sem_domicilio') {
    const semDom = destLista.filter(
      (d) =>
        !(
          d.domicilioEletronico === true ||
          d.ehDomicilioEletronico === true ||
          Number(d.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0
        ),
    );
    if (semDom.length === 0) {
      throw new Error('Todos os destinatários do polo possuem Domicílio Eletrônico.');
    }
    alvosComQtd = semDom.map((d) => ({ dest: d, qtd: 1, meio: 'C' }));
    avisoModoDest = `${semDom.length} parte(s) sem Domicílio (Correio)`;
  } else if (interpretarSim(cmd.primeiro) || modoDest === 'primeiro') {
    const primeiroDest = destLista[0];
    if (primeiroDest) {
      alvosComQtd = [{ dest: primeiroDest, qtd: 1, meio: null }];
    }
  }

  const usuarioAssinaturaEfetivo: UsuarioAssinaturaPec | null =
    input.usuarioAssinatura ?? client.obterUsuarioJwt();

  const expedientes: Array<Record<string, unknown>> = [];
  const nomesDest: string[] = [];
  const puladosSemEnd: string[] = [];
  const minutasUsadasIdx = new Set<number>();
  let minutasReaproveitadas = 0;

  for (const alvoItem of alvosComQtd) {
    const { dest } = alvoItem;
    const qtdInt = Math.max(1, Number(alvoItem.qtd) || 1);
    const poloDest = dest._poloOrigem ?? polosAlvo[0] ?? 'P';
    const idTipoDest = dest.tipoDestinatario?.id ?? (poloDest === 'P' ? 2 : 1);
    const idPessoa = dest.idPessoa ?? 0;
    const meioEscolha = String(alvoItem.meio ?? '').toUpperCase().trim();

    const habDom = Boolean(
      dest.domicilioEletronico ||
        dest.ehDomicilioEletronico ||
        Number(dest.idDestinatarioExpedienteDomicilioEletronico ?? 0) > 0 ||
        meioEscolha === 'J' ||
        meioEscolha === 'G',
    );

    const meiosBrutos = extrairLista<MeioExpedicaoApi>(
      (
        await client.request<unknown>(
          `/pje-comum-api/api/expedientesmeioexpedicao/${idTipoDest}/${teObj.codigo}`,
          {
            params: {
              idPessoaDestinatario: idPessoa,
              pessoaHabilitadaMeioExpedicao: String(habDom),
              idProcesso,
            },
          },
        )
      ).data,
    );

    const meios = [...meiosBrutos].sort((a, b) => {
      const pa = Number(a.prioridade ?? 0) > 0 ? Number(a.prioridade) : 999;
      const pb = Number(b.prioridade ?? 0) > 0 ? Number(b.prioridade) : 999;
      return pa - pb;
    });

    if (meios.length === 0) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem meio)`);
      continue;
    }

    const buscarMeioPorCodigo = (codAlvo: string): MeioExpedicaoApi | undefined => {
      const cod = codAlvo.toUpperCase();
      if (cod === 'J' || cod === 'G') {
        return meios.find(
          (m) =>
            Boolean(m.meioExpedicao?.domicilioEletronico) ||
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'J' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('domicilio'),
        );
      }
      if (cod === 'C') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'C' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('correio'),
        );
      }
      if (cod === 'P') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'P' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('diario'),
        );
      }
      if (cod === 'E') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'E' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('sistema'),
        );
      }
      if (cod === 'M') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'M' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('mandado') ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('oficial'),
        );
      }
      if (cod === 'S') {
        return meios.find(
          (m) =>
            String(m.meioExpedicao?.codigo ?? '').toUpperCase() === 'S' ||
            normalizarCompacto(m.meioExpedicao?.descricao).includes('maos'),
        );
      }
      return meios.find((m) => String(m.meioExpedicao?.codigo ?? '').toUpperCase() === cod);
    };

    let meioObj: MeioExpedicaoApi | undefined;
    if (meioEscolha) {
      meioObj = buscarMeioPorCodigo(meioEscolha) ?? meios[0];
    } else if (forcarCorreios) {
      meioObj = buscarMeioPorCodigo('C') ?? meios[0];
    } else {
      meioObj = meios[0];
    }

    if (!meioObj) continue;

    let materias = obterMateriasCacheadas(client, Number(meioObj.id));
    if (!materias) {
      materias = extrairLista<ExpedienteMateriaApi>(
        (
          await client.request<unknown>(`/pje-comum-api/api/expedientesmateria/${meioObj.id}`, {
            params: { idTarefa: 0 },
          })
        ).data,
      );
      if (materias.length) {
        salvarMateriasCacheadas(client, Number(meioObj.id), materias);
      }
    }
    const materiaRaw =
      materias.find((m) => m.expedienteMateriaPadrao === true) ?? materias[0];
    if (!materiaRaw) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem matéria)`);
      continue;
    }

    const meioInner = meioObj.meioExpedicao ?? {};
    const codMeio = String(meioInner.codigo ?? '').toUpperCase();
    const ehDomicilio =
      Boolean(meioInner.domicilioEletronico) ||
      codMeio === 'J' ||
      codMeio === 'G' ||
      normalizarCompacto(meioInner.descricao).includes('domicilio');
    const tipoExpCod = String(meioInner.tipoExpedicao?.codigo ?? '').toUpperCase();
    const ehFisico = tipoExpCod === 'F' || codMeio === 'M' || codMeio === 'C';

    const materiaObj: ExpedienteMateriaApi =
      ehDomicilio && meioObj.idConfiguracaoExpedicaoSistemaExterno !== undefined
        ? {
            ...materiaRaw,
            expedienteMeioExpedicao: {
              ...(materiaRaw.expedienteMeioExpedicao ?? {}),
              idConfiguracaoExpedicaoSistemaExterno: meioObj.idConfiguracaoExpedicaoSistemaExterno,
              ...(meioObj.prioridade !== undefined ? { prioridade: meioObj.prioridade } : {}),
            },
          }
        : materiaRaw;

    if (ehFisico && !dest.endereco) {
      puladosSemEnd.push(`${dest.nome ?? idPessoa} (sem endereço)`);
      continue;
    }

    const usarTrt = interpretarSim(cmd.trt) || normalizarCompacto(cmd.endereco) === 'trt';
    const endTrtCache =
      ehFisico && usarTrt ? await resolverEnderecoTrt(idPessoa, input.cepTrt, client) : null;

    for (let rep = 0; rep < qtdInt; rep++) {
      let existente: MinutaTemporariaApi | null = null;
      for (let idxM = 0; idxM < minutasExistentes.length; idxM++) {
        if (minutasUsadasIdx.has(idxM)) continue;
        const m = minutasExistentes[idxM];
        if (!m) continue;
        const idPesEx = m.expedienteParteProcessual?.pessoaParte?.id;
        if (idPesEx === idPessoa && m.tipoDocumento?.id === tipoDocObj.id) {
          existente = m;
          minutasUsadasIdx.add(idxM);
          minutasReaproveitadas++;
          break;
        }
      }

      const docMinBase = existente?.documentoMinuta ?? {};
      const topicosFonte =
        Array.isArray(docMinBase.topicos) && docMinBase.topicos.length > 0
          ? docMinBase.topicos
          : tmplP.topicos;
      const topicosP: TopicoMinuta[] = topicosFonte.map((t) => ({ ...t }));
      if (topicosP.length === 0) {
        topicosP.push({
          tipo: 'TEXTO',
          titulo: 'Conteúdo principal',
          exibirTitulo: false,
          somenteLeitura: false,
          numerado: false,
          conteudo: '',
        });
      }

      const alvoTp = topicosP.find((t) => !t.somenteLeitura) ?? topicosP[0]!;
      alvoTp.conteudo = html || '<p></p>';
      alvoTp.dataModificacao = new Date().toISOString();

      const semPrazo =
        codPrazoBase === 'S' ||
        (materiaObj.tipoPrazo === 'SEM_PRAZO' && Boolean(materiaObj.bloqueiaPrazo)) ||
        prazoCfg <= 0;
      const codigoTipoPrazo = semPrazo ? 'S' : codPrazoBase;
      const multAuto = Number(dest.prazoExpedienteAutomatico ?? 1);
      const prazoLegal = semPrazo ? 0 : prazoCfg * (multAuto > 0 ? multAuto : 1);

      const epp: Record<string, unknown> = {
        codigoTipoPrazo,
        fechado: false,
        nomeParte: dest.nome ?? '',
        prazoLegal,
        prazoExpedienteAutomatico: multAuto,
        pessoaParte: {
          id: idPessoa,
          ...(dest.documento ? { documentoIdentificacaoPrincipal: dest.documento } : {}),
        },
        idDestinatarioExpedienteDomicilioEletronico: ehDomicilio
          ? Number(dest.idDestinatarioExpedienteDomicilioEletronico ?? 0)
          : -1,
        idDestinatarioExpedienteCorreiosEcarta: codMeio === 'C' ? -1 : 0,
      };

      if (ehDomicilio && meioObj.idConfiguracaoExpedicaoSistemaExterno !== undefined) {
        epp.idConfiguracaoExpedicaoSistemaExterno = meioObj.idConfiguracaoExpedicaoSistemaExterno;
      }

      const idParteProc =
        dest.parteProcessualResumo?.idProcessoParte ?? dest.idParteProcesso ?? dest.id;
      if (idParteProc !== undefined && idParteProc !== null) {
        epp.idParteProcessual = idParteProc;
      }

      if (ehFisico) {
        if (usarTrt && endTrtCache) {
          epp.endereco = endTrtCache;
        } else if (dest.endereco) {
          epp.endereco = dest.endereco;
        }
      }
      if (dest.email) epp.email = dest.email;
      if (dest.nomeFantasia) epp.nomeFantasia = dest.nomeFantasia;
      if (dest.procuradoria) epp.procuradoria = dest.procuradoria;

      if (existente?.expedienteParteProcessual) {
        const eppAnt = existente.expedienteParteProcessual;
        if (eppAnt.idProcessoParteExpediente) {
          epp.idProcessoParteExpediente = eppAnt.idProcessoParteExpediente;
        }
        if (ehFisico && eppAnt.idProcessoParteExpedienteEndereco) {
          epp.idProcessoParteExpedienteEndereco = eppAnt.idProcessoParteExpedienteEndereco;
        }
      }

      let docPdf: Record<string, unknown>;
      if (existente?.documentoProcessualPDF && existente.documentoProcessualPDF.id) {
        docPdf = {
          ...existente.documentoProcessualPDF,
          idTipoDocumento: Number(tipoDocObj.id),
          idTipo: Number(tipoDocObj.id),
          codigoTipoDocumento: tipoDocObj.codigoDocumento,
          tipo: tipoDocObj.nomeTipoProcessoDocumento,
          titulo: tituloDoc,
          sigiloso: sigiloOn,
        };
      } else {
        docPdf = {
          idProcesso: Number(idProcesso),
          tipoArquivo: 'HTML',
          sigiloso: sigiloOn,
          anexos: [],
          responder: true,
          numComentariosNaoLidos: 0,
          estruturaDocumento: estP,
          idTipoDocumento: Number(tipoDocObj.id),
          idTipo: Number(tipoDocObj.id),
          codigoTipoDocumento: tipoDocObj.codigoDocumento,
          tipo: tipoDocObj.nomeTipoProcessoDocumento,
          titulo: tituloDoc,
        };
      }

      const docMinuta: Record<string, unknown> = {
        ...docMinBase,
        topicos: topicosP,
      };
      if (tmplP.conteudoCabecalho && !docMinuta.conteudoCabecalho) {
        docMinuta.conteudoCabecalho = tmplP.conteudoCabecalho;
      }

      const exp: Record<string, unknown> = {
        processo: { id: Number(idProcesso) },
        enviadoParaCentralPje2: false,
        tipoDocumento: tipoDocObj,
        temporario: true,
        origemExpediente: 'PEC_MENU',
        expedienteMateria: materiaObj,
        urgencia: false,
        papelAssinatura: { identificador: papelNome },
        impresso: false,
        expedienteParteProcessual: epp,
        documentoProcessualPDF: docPdf,
        documentoMinuta: docMinuta,
        anexosPdf: existente?.anexosPdf ?? [],
      };
      if (existente && existente.id !== undefined && existente.id !== null) {
        exp.id = existente.id;
      }
      if (usuarioAssinaturaEfetivo) {
        exp.usuarioAssinatura = {
          id: Number(usuarioAssinaturaEfetivo.id),
          nome: usuarioAssinaturaEfetivo.nome ?? '',
          login: usuarioAssinaturaEfetivo.login ?? '',
        };
      }

      expedientes.push(exp);
      nomesDest.push(dest.nome ?? '');
    }
  }

  if (expedientes.length === 0) {
    throw new Error(
      `Nenhum destinatário apto para expedição (${puladosSemEnd.join('; ') || 'lista vazia'})`,
    );
  }

  const resPost = await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais', {
    method: 'POST',
    body: { expedientes },
  });

  const topicosLote: TopicoMinuta[] = tmplP.topicos.map((t) => ({ ...t }));
  if (topicosLote.length > 0) {
    const alvoLote = topicosLote.find((t) => !t.somenteLeitura) ?? topicosLote[0]!;
    alvoLote.conteudo = html || '<p></p>';
    alvoLote.dataModificacao = new Date().toISOString();
  }
  const semPrazoLote = codPrazoBase === 'S' || prazoCfg <= 0;
  const rascunhoAtoAgrupado: RascunhoAtoAgrupadoPec = {
    codigoTipoExpediente: teObj.codigo || 'I',
    codigoTipoPrazo: semPrazoLote ? 'S' : codPrazoBase,
    prazoDiasUteis: semPrazoLote ? undefined : prazoCfg,
    tipoDocumento: { ...tipoDocObj },
    documento: {
      idProcesso: Number(idProcesso),
      tipoArquivo: 'HTML',
      sigiloso: sigiloOn,
      anexos: [],
      responder: true,
      numComentariosNaoLidos: 0,
      estruturaDocumento: estP,
      idTipoDocumento: Number(tipoDocObj.id),
      idTipo: Number(tipoDocObj.id),
      codigoTipoDocumento: tipoDocObj.codigoDocumento,
      tipo: tipoDocObj.nomeTipoProcessoDocumento,
      titulo: tituloDoc,
    },
    documentoMinuta: {
      topicos: topicosLote,
      ...(tmplP.conteudoCabecalho ? { conteudoCabecalho: tmplP.conteudoCabecalho } : {}),
    },
  };

  salvarRascunhoAtoAgrupado(idProcesso, rascunhoAtoAgrupado);

  const avisos: string[] = [];
  if (avisoModoDest) avisos.push(avisoModoDest);
  if (puladosSemEnd.length > 0) avisos.push(`ignorado(s): ${puladosSemEnd.join(', ')}`);

  const querAssinar = interpretarSim(
    input.assinar !== undefined ? input.assinar : cmd.assinar,
  );
  let assinadoViaApi = false;
  if (querAssinar) {
    // A UI exige "salvar de novo" a minuta antes de assinar: o 1º POST ainda não gera o
    // documentoProcessualPDF.id. Re-salvamos (POST com ids existentes) e assinamos via API.
    const salvarNovamente = async (): Promise<void> => {
      const existentes = await listarMinutasTemporariasProcesso(idProcesso, client).catch(
        () => [] as MinutaTemporariaApi[],
      );
      if (existentes.length === 0) return;
      const usadas = new Set<number>();
      const reexp = expedientes.map((exp) => {
        const eppE = (exp.expedienteParteProcessual ?? {}) as {
          pessoaParte?: { id?: number };
        };
        const tdId = (exp.tipoDocumento as { id?: number } | undefined)?.id;
        const idx = existentes.findIndex(
          (m, i) =>
            !usadas.has(i) &&
            m.expedienteParteProcessual?.pessoaParte?.id === eppE.pessoaParte?.id &&
            m.tipoDocumento?.id === tdId,
        );
        if (idx < 0) return exp;
        usadas.add(idx);
        const m = existentes[idx]!;
        const novo: Record<string, unknown> = { ...exp };
        if (m.id !== undefined && m.id !== null) novo.id = m.id;
        if (m.documentoProcessualPDF?.id) {
          novo.documentoProcessualPDF = {
            ...m.documentoProcessualPDF,
            ...(exp.documentoProcessualPDF as Record<string, unknown>),
            id: m.documentoProcessualPDF.id,
          };
        }
        const eppAnt = m.expedienteParteProcessual;
        if (eppAnt?.idProcessoParteExpediente) {
          novo.expedienteParteProcessual = {
            ...(exp.expedienteParteProcessual as Record<string, unknown>),
            idProcessoParteExpediente: eppAnt.idProcessoParteExpediente,
            ...(eppAnt.idProcessoParteExpedienteEndereco
              ? { idProcessoParteExpedienteEndereco: eppAnt.idProcessoParteExpedienteEndereco }
              : {}),
          };
        }
        if (m.anexosPdf && m.anexosPdf.length > 0) novo.anexosPdf = m.anexosPdf;
        return novo;
      });
      await client.request<unknown>('/pje-comum-api/api/comunicacoesprocessuais', {
        method: 'POST',
        body: { expedientes: reexp },
      });
    };

    let resAss = await assinarMinutasComunicacaoApi(idProcesso, { client });
    if (!resAss.ok) {
      try {
        await salvarNovamente();
        resAss = await assinarMinutasComunicacaoApi(idProcesso, { client });
      } catch (e) {
        avisos.push(`re-salvar minuta falhou: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (resAss.ok) {
      assinadoViaApi = true;
      limparRascunhosLocaisAtoAgrupado(idProcesso);
      avisos.push(`assinado via API (${resAss.quantidade})`);
    } else {
      if (resAss.motivo) avisos.push(`assinatura via API falhou: ${resAss.motivo}`);
      marcarAutoAssinaturaPec(idProcesso);
    }
  }

  const deveAbrir = assinadoViaApi
    ? false
    : querAssinar
      ? true
      : input.abrirConferencia === undefined || String(input.abrirConferencia).trim() === ''
        ? true
        : interpretarSim(input.abrirConferencia);

  return {
    ok: true,
    destinatario: nomesDest.filter(Boolean).join(', '),
    modelo: modelo.titulo,
    quantidade: expedientes.length,
    minutasReaproveitadas,
    httpStatus: resPost.status,
    aviso: avisos.length > 0 ? avisos.join(' | ') : undefined,
    urlConferencia: deveAbrir
      ? montarUrlConferencia(
          `/pjekz/processo/${idProcesso}/comunicacoesprocessuais/minutas`,
          input.origin,
        )
      : null,
    rascunhoAtoAgrupado,
  };
}
