import { copiarParaClipboard } from '@/core/gm/sandbox';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import { obterDadosProcesso } from '@/pje-api/processo';
import {
  type EcartaHttpTransport,
  type ItemEcartaCompilado,
  type ResultadoConsultaEcarta,
  consultarEcartaProcesso,
  ehItemEcartaNegativo,
  extrairEnderecoIntimacao,
  gerarHtmlCartaParaJuntada,
  gerarTextoCartaParaClipboard,
  ordenarItensEcarta,
} from '@/modules/aud/ecarta-api';
import { juntarResultadoCartaViaApi } from '@/modules/aud/tempo-real-motor';
import { executarAnexarHtml } from '@/pje-api/anexar';
import { extrairDocumentoApi } from './extrator-doc';

export interface ExecutarEcartaProcessoOptions {
  idProcesso?: number | null;
  client?: PjeApiClient;
  ecartaTransport?: EcartaHttpTransport;
  juntarCertidao?: boolean;
}

export interface ResultadoEcartaProcesso {
  ok: boolean;
  cnj?: string;
  itens: ItemEcartaCompilado[];
  html: string;
  texto: string;
  idDocJuntado?: number | string | null;
  motivo?: string;
}

/**
 * Para cada item positivo do eCarta, lê o documento da intimação via API do PJe
 * e preenche `enderecoUsado` com a linha `ENDEREÇO:` abaixo de `DESTINATÁRIO:`.
 */
export async function enriquecerEnderecosPositivasPje(
  idProcesso: number,
  itens: ItemEcartaCompilado[],
  client: PjeApiClient = pjeClientPadrao,
): Promise<ItemEcartaCompilado[]> {
  const cache = new Map<string, string>();

  for (const item of itens) {
    if (ehItemEcartaNegativo(item) || !item.idPje || item.enderecoUsado) {
      continue;
    }
    const chave = item.idPje.trim().toLowerCase();
    if (cache.has(chave)) {
      const cached = cache.get(chave) ?? '';
      if (cached) item.enderecoUsado = cached;
      continue;
    }

    try {
      const resDoc = await extrairDocumentoApi(item.idPje, {
        idProcesso,
        client,
        incluirAssinatura: false,
        incluirAnexos: false,
        habilitarOcr: false,
      });
      const bruto = resDoc.conteudo_bruto || resDoc.conteudo || '';
      const endereco = extrairEnderecoIntimacao(bruto);
      cache.set(chave, endereco);
      if (endereco) {
        item.enderecoUsado = endereco;
      }
    } catch {
      cache.set(chave, '');
    }
  }

  return itens;
}

async function obterCnjProcessoApi(
  idProcesso: number,
  client: PjeApiClient,
): Promise<string> {
  const d = await obterDadosProcesso(idProcesso, client);
  const numero =
    (typeof d?.numero === 'string' && d.numero.trim()) ||
    (typeof d?.numeroProcesso === 'string' && d.numeroProcesso.trim()) ||
    '';
  return numero;
}

async function juntarCertidaoEcarta(
  idProcesso: number,
  htmlJuntada: string,
  client: PjeApiClient,
): Promise<number | string | null> {
  try {
    const res = await juntarResultadoCartaViaApi({
      idProcesso,
      htmlJuntada,
      client,
    });
    return res.idDoc ?? null;
  } catch {
    const res = await executarAnexarHtml(
      {
        idProcesso,
        tipo: 'certidão',
        descricao: 'Rastreamentos E-Carta',
        sigilo: 'não',
        modelo: '',
        assinar: 'não',
        htmlConteudo: htmlJuntada,
        abrirAba: false,
      },
      client,
    );
    return res.idDoc ?? null;
  }
}

/**
 * Executa o fluxo completo E-Carta no processo atual (grupo Processo -> E-Carta):
 * 1. Consulta o eCarta via API (com auditoria de falsos positivos).
 * 2. Para cada resultado positivo, lê a intimação via API do PJe e extrai o endereço usado.
 * 3. Ordena positivos primeiro e negativos depois, gera o relatório HTML + texto,
 *    copia para a área de transferência e junta certidão via API.
 */
export async function executarEcartaProcesso(
  opts: ExecutarEcartaProcessoOptions = {},
): Promise<ResultadoEcartaProcesso> {
  const client = opts.client ?? pjeClientPadrao;
  const idProcesso = opts.idProcesso ?? extrairIdProcessoDaUrl();

  if (!idProcesso || !Number.isFinite(idProcesso)) {
    const motivo = 'Abra um processo em /detalhe para executar E-Carta.';
    mostrarToast(motivo, { tipo: 'aviso' });
    return { ok: false, itens: [], html: '', texto: '', motivo };
  }

  mostrarToast('✉️ Consultando E-Carta...', { tipo: 'info', duracaoMs: 2500 });

  let cnj = '';
  try {
    cnj = await obterCnjProcessoApi(idProcesso, client);
  } catch (err) {
    const motivo = `Falha ao obter número do processo: ${err instanceof Error ? err.message : String(err)}`;
    mostrarToast(`❌ E-Carta: ${motivo}`, { tipo: 'erro', duracaoMs: 4000 });
    return { ok: false, itens: [], html: '', texto: '', motivo };
  }

  if (!cnj) {
    const motivo = 'Número CNJ do processo não encontrado via API.';
    mostrarToast(`⚠️ E-Carta: ${motivo}`, { tipo: 'aviso', duracaoMs: 4000 });
    return { ok: false, itens: [], html: '', texto: '', motivo };
  }

  let resEcarta: ResultadoConsultaEcarta;
  try {
    resEcarta = await consultarEcartaProcesso(cnj, {
      transport: opts.ecartaTransport,
    });
  } catch (err) {
    const motivo = err instanceof Error ? err.message : String(err);
    mostrarToast(`❌ E-Carta: ${motivo}`, { tipo: 'erro', duracaoMs: 4500 });
    return { ok: false, cnj, itens: [], html: '', texto: '', motivo };
  }

  if (resEcarta.sessaoExpirada) {
    mostrarToast('⚠️ Sessão do eCarta expirada. Abrindo login do eCarta...', {
      tipo: 'aviso',
      duracaoMs: 4500,
    });
    if (resEcarta.loginUrl && typeof window !== 'undefined') {
      window.open(resEcarta.loginUrl, '_blank', 'noopener,noreferrer');
    }
    return {
      ok: false,
      cnj,
      itens: [],
      html: '',
      texto: '',
      motivo: resEcarta.motivo,
    };
  }

  if (!resEcarta.ok || resEcarta.itens.length === 0) {
    const motivo = resEcarta.motivo || 'Nenhuma carta encontrada no eCarta para este processo.';
    mostrarToast(`⚠️ E-Carta: ${motivo}`, { tipo: 'aviso', duracaoMs: 4000 });
    return { ok: false, cnj, itens: [], html: '', texto: '', motivo };
  }

  await enriquecerEnderecosPositivasPje(idProcesso, resEcarta.itens, client);

  const itensOrdenados = ordenarItensEcarta(resEcarta.itens);
  const html = gerarHtmlCartaParaJuntada(itensOrdenados);
  const texto = gerarTextoCartaParaClipboard(itensOrdenados);

  await copiarParaClipboard({ texto, html }).catch(() => false);

  const qtdNegativas = itensOrdenados.filter((it) => ehItemEcartaNegativo(it)).length;
  const qtdPositivas = itensOrdenados.length - qtdNegativas;

  let idDocJuntado: number | string | null = null;
  if (opts.juntarCertidao !== false) {
    try {
      idDocJuntado = await juntarCertidaoEcarta(idProcesso, html, client);
      void atualizarDomParcial(['timeline'], idProcesso, client);
      mostrarToast(
        `✉️ E-Carta: ${qtdPositivas} positiva(s), ${qtdNegativas} negativa(s) — certidão juntada${idDocJuntado ? ` (#${idDocJuntado})` : ''} e copiada!`,
        { tipo: 'sucesso', duracaoMs: 4000 },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      mostrarToast(
        `✉️ E-Carta copiado (${qtdPositivas}+/${qtdNegativas}-), mas falhou juntada: ${msg}`,
        { tipo: 'aviso', duracaoMs: 5000 },
      );
    }
  } else {
    mostrarToast(
      `✉️ E-Carta: ${qtdPositivas} positiva(s), ${qtdNegativas} negativa(s) — copiado para área de transferência!`,
      { tipo: 'sucesso', duracaoMs: 3500 },
    );
  }

  return {
    ok: true,
    cnj,
    itens: itensOrdenados,
    html,
    texto,
    idDocJuntado,
  };
}
