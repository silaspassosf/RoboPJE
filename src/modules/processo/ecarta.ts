import { copiarParaClipboard } from '@/core/gm/sandbox';
import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  normalizarTexto,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { secureStorage } from '@/core/storage/store';
import { atualizarDomParcial } from '@/adapters/dom/pje-refresh';
import { criarCardProgresso, mostrarToast } from '@/ui/toasts-e-progresso';
import { obterDadosProcesso, obterTimelineCacheada } from '@/pje-api/processo';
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

declare const GM_openInTab:
  | ((url: string, opts?: { active?: boolean; insert?: boolean }) => void)
  | undefined;

export const STORAGE_KEY_ECARTA_USER = 'pjeplus_ecarta_user';
export const STORAGE_KEY_ECARTA_PASS = 'pjeplus_ecarta_pass';

export interface ExecutarEcartaProcessoOptions {
  idProcesso?: number | null;
  client?: PjeApiClient;
  ecartaTransport?: EcartaHttpTransport;
  juntarCertidao?: boolean;
  /** Permite informar credenciais explicitamente (senão lê do storage local se houver). */
  credenciais?: { usuario: string; senha: string } | null;
  /** Desativa card visual de progresso (útil em testes unitários). */
  silencioso?: boolean;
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

function abrirAbaLoginEcarta(url: string): void {
  if (typeof GM_openInTab === 'function') {
    try {
      GM_openInTab(url, { active: true, insert: true });
      return;
    } catch {
      // Fallback window.open
    }
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function obterCredenciaisEcartaLocais(): { usuario: string; senha: string } | null {
  try {
    const usuario = secureStorage.get<string>(STORAGE_KEY_ECARTA_USER, '').trim();
    const senha = secureStorage.get<string>(STORAGE_KEY_ECARTA_PASS, '');
    if (usuario && senha) return { usuario, senha };
  } catch {
    // Silencioso
  }
  return null;
}

/**
 * Inspeciona a timeline do processo via API do PJe para localizar intimações/notificações
 * recentes (espelho do passo inicial do `fluxos/pec/carta_execucao.py` + `carta_ecarta_api.py`).
 * Retorna `intimationIds` e `dataReferencia` (formato DD/MM/AAAA) quando encontradas.
 */
async function coletarReferenciaIntimacoesPjeApi(
  idProcesso: number,
  client: PjeApiClient,
): Promise<{ intimationIds: string[]; dataReferencia?: string }> {
  try {
    const timeline = await obterTimelineCacheada(
      idProcesso,
      {
        buscarMovimentos: false,
        buscarDocumentos: true,
        somenteDocumentosAssinados: false,
      },
      client,
    );
    if (!Array.isArray(timeline) || timeline.length === 0) {
      return { intimationIds: [] };
    }

    const candidatos = timeline.filter((it) => {
      if (!it || typeof it !== 'object') return false;
      const rec = it as Record<string, unknown>;
      const texto = normalizarTexto(`${String(rec.titulo ?? '')} ${String(rec.tipo ?? '')}`);
      return (
        texto.includes('intimacao') ||
        texto.includes('notificacao') ||
        texto.includes('citacao') ||
        texto.includes('ecarta') ||
        texto.includes('e-carta') ||
        texto.includes('correio')
      );
    });

    const ids: string[] = [];
    let dataMaisRecenteBr = '';
    for (const raw of candidatos.slice(0, 12)) {
      const rec = raw as Record<string, unknown>;
      const idStr = String(rec.id ?? rec.idDocumento ?? '').trim();
      if (idStr) ids.push(idStr);
      if (!dataMaisRecenteBr) {
        const dtRaw = String(rec.data ?? rec.dataJuntada ?? '').trim();
        const mIso = /^(\d{4})-(\d{2})-(\d{2})/.exec(dtRaw);
        const mBr = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(dtRaw);
        if (mIso) {
          dataMaisRecenteBr = `${mIso[3]}/${mIso[2]}/${mIso[1]}`;
        } else if (mBr) {
          dataMaisRecenteBr = `${mBr[1]}/${mBr[2]}/${mBr[3]}`;
        }
      }
    }

    // Não restringe por dataReferencia se não confirmarmos que a intimação foi via Correios
    // (evita filtrar fora cartas mais antigas quando houve intimação DEJT mais recente).
    const temCartaExplicita = candidatos.some((it) => {
      const rec = it as Record<string, unknown>;
      const t = normalizarTexto(`${String(rec.titulo ?? '')} ${String(rec.tipo ?? '')}`);
      return t.includes('ecarta') || t.includes('e-carta') || t.includes('correio') || t.includes('carta');
    });

    return {
      intimationIds: ids,
      dataReferencia: temCartaExplicita ? dataMaisRecenteBr || undefined : undefined,
    };
  } catch {
    return { intimationIds: [] };
  }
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
    // Paridade com pw.py (PEC): tenta primeiro o modelo `xs carta`; se não existir, junta HTML direto.
    try {
      const resModelo = await executarAnexarHtml(
        {
          idProcesso,
          tipo: 'certidão',
          descricao: 'Rastreamentos E-Carta',
          sigilo: 'não',
          modelo: 'xs carta',
          assinar: 'não',
          htmlConteudo: htmlJuntada,
          abrirAba: false,
        },
        client,
      );
      return resModelo.idDoc ?? null;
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
}

/**
 * Executa o fluxo completo E-Carta no processo atual (grupo Processo -> E-Carta) via API direta
 * (paridade com `pw.py` / `fluxos/pec/carta_ecarta_api.py`):
 * 1. Obtém CNJ e referência de intimações via API do PJe.
 * 2. Consulta o eCarta via `GM_xmlhttpRequest` (com paginação PrimeFaces e auditoria de falsos positivos).
 * 3. Para cada resultado positivo, lê a intimação via API do PJe e extrai o endereço usado.
 * 4. Ordena positivos primeiro e negativos depois, gera o relatório HTML + texto,
 *    copia para a área de transferência e junta certidão via API (modelo `xs carta`).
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

  const card =
    !opts.silencioso && typeof document !== 'undefined' && document.body
      ? criarCardProgresso('✉️ E-Carta (API direta)', [
          { id: 'processo', rotulo: 'Processo & intimações (API PJe)' },
          { id: 'ecarta', rotulo: 'Consulta & paginação no eCarta' },
          { id: 'auditoria', rotulo: 'Auditoria de rastreios / falsos positivos' },
          { id: 'enderecos', rotulo: 'Endereços usados (cartas positivas)' },
          { id: 'juntada', rotulo: 'Juntar certidão & copiar relatório' },
        ])
      : null;

  card?.setEtapa('processo', 'executando', 'obtendo CNJ e timeline...');

  let cnj = '';
  try {
    cnj = await obterCnjProcessoApi(idProcesso, client);
  } catch (err) {
    const motivo = `Falha ao obter número do processo: ${err instanceof Error ? err.message : String(err)}`;
    card?.setEtapa('processo', 'erro', motivo);
    card?.finalizar(false, `❌ ${motivo}`);
    mostrarToast(`❌ E-Carta: ${motivo}`, { tipo: 'erro', duracaoMs: 4000 });
    return { ok: false, itens: [], html: '', texto: '', motivo };
  }

  if (!cnj) {
    const motivo = 'Número CNJ do processo não encontrado via API.';
    card?.setEtapa('processo', 'erro', motivo);
    card?.finalizar(false, `⚠️ ${motivo}`);
    mostrarToast(`⚠️ E-Carta: ${motivo}`, { tipo: 'aviso', duracaoMs: 4000 });
    return { ok: false, itens: [], html: '', texto: '', motivo };
  }

  const refPje = await coletarReferenciaIntimacoesPjeApi(idProcesso, client);
  card?.setEtapa(
    'processo',
    'concluido',
    refPje.dataReferencia ? `${cnj} (ref. ${refPje.dataReferencia})` : cnj,
  );

  card?.setEtapa('ecarta', 'executando', 'consultando eCarta-web...');
  let resEcarta: ResultadoConsultaEcarta;
  try {
    resEcarta = await consultarEcartaProcesso(cnj, {
      transport: opts.ecartaTransport,
      dataReferencia: refPje.dataReferencia,
      intimationIds: refPje.dataReferencia ? refPje.intimationIds : undefined,
      credenciais: opts.credenciais ?? obterCredenciaisEcartaLocais(),
      onProgresso: (etapa, detalhe) => {
        if (etapa === 'auditoria') {
          card?.setEtapa('ecarta', 'concluido', 'tabela carregada');
          card?.setEtapa('auditoria', 'executando', detalhe);
        } else {
          card?.setEtapa('ecarta', 'executando', detalhe);
        }
      },
    });
  } catch (err) {
    const motivo = err instanceof Error ? err.message : String(err);
    card?.setEtapa('ecarta', 'erro', motivo);
    card?.finalizar(false, `❌ ${motivo}`);
    mostrarToast(`❌ E-Carta: ${motivo}`, { tipo: 'erro', duracaoMs: 4500 });
    return { ok: false, cnj, itens: [], html: '', texto: '', motivo };
  }

  if (resEcarta.sessaoExpirada) {
    card?.setEtapa('ecarta', 'erro', 'sessão expirada — abrindo login do eCarta');
    card?.finalizar(
      false,
      '⚠️ Faça login na aba do eCarta que foi aberta e clique em ✉️ E-Carta novamente.',
    );
    mostrarToast('⚠️ Sessão do eCarta expirada. Abrindo login do eCarta...', {
      tipo: 'aviso',
      duracaoMs: 4500,
    });
    if (resEcarta.loginUrl) {
      abrirAbaLoginEcarta(resEcarta.loginUrl);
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
    card?.setEtapa('ecarta', resEcarta.ok ? 'concluido' : 'erro', motivo);
    card?.setEtapa('auditoria', 'ignorado', 'sem itens');
    card?.setEtapa('enderecos', 'ignorado', 'sem itens');
    card?.setEtapa('juntada', 'ignorado', 'nada a juntar');
    card?.finalizar(false, `⚠️ ${motivo}`);
    mostrarToast(`⚠️ E-Carta: ${motivo}`, { tipo: 'aviso', duracaoMs: 4000 });
    return { ok: false, cnj, itens: [], html: '', texto: '', motivo };
  }

  const falsosPositivos = resEcarta.itens.filter((it) => it.falsoPositivo).length;
  card?.setEtapa(
    'ecarta',
    'concluido',
    `${resEcarta.totalLinhasBrutas} linha(s) lida(s), ${resEcarta.itens.length} selecionada(s)`,
  );
  card?.setEtapa(
    'auditoria',
    'concluido',
    falsosPositivos > 0
      ? `${falsosPositivos} falso(s) positivo(s) corrigido(s)`
      : 'rastreios auditados sem falsos positivos',
  );

  card?.setEtapa('enderecos', 'executando', 'lendo intimações positivas no PJe...');
  await enriquecerEnderecosPositivasPje(idProcesso, resEcarta.itens, client);
  const qtdEnderecos = resEcarta.itens.filter((it) => !ehItemEcartaNegativo(it) && it.enderecoUsado).length;
  card?.setEtapa(
    'enderecos',
    'concluido',
    qtdEnderecos > 0 ? `${qtdEnderecos} endereço(s) extraído(s)` : 'nenhum endereço extraído',
  );

  const itensOrdenados = ordenarItensEcarta(resEcarta.itens);
  const html = gerarHtmlCartaParaJuntada(itensOrdenados);
  const texto = gerarTextoCartaParaClipboard(itensOrdenados);

  await copiarParaClipboard({ texto, html }).catch(() => false);

  const qtdNegativas = itensOrdenados.filter((it) => ehItemEcartaNegativo(it)).length;
  const qtdPositivas = itensOrdenados.length - qtdNegativas;

  let idDocJuntado: number | string | null = null;
  if (opts.juntarCertidao !== false) {
    card?.setEtapa('juntada', 'executando', 'juntando certidão via API do PJe...');
    try {
      idDocJuntado = await juntarCertidaoEcarta(idProcesso, html, client);
      void atualizarDomParcial(['timeline'], idProcesso, client);
      const resumoMsg = `✉️ E-Carta: ${qtdPositivas} positiva(s), ${qtdNegativas} negativa(s) — certidão juntada${idDocJuntado ? ` (#${idDocJuntado})` : ''} e copiada!`;
      card?.setEtapa('juntada', 'concluido', idDocJuntado ? `certidão #${idDocJuntado} juntada` : 'juntada e copiada');
      card?.finalizar(true, `✅ ${resumoMsg}`);
      mostrarToast(resumoMsg, { tipo: 'sucesso', duracaoMs: 4000 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      card?.setEtapa('juntada', 'erro', msg);
      card?.finalizar(false, `⚠️ Copiado (${qtdPositivas}+/${qtdNegativas}-), mas falhou juntada: ${msg}`);
      mostrarToast(
        `✉️ E-Carta copiado (${qtdPositivas}+/${qtdNegativas}-), mas falhou juntada: ${msg}`,
        { tipo: 'aviso', duracaoMs: 5000 },
      );
    }
  } else {
    const resumoMsg = `✉️ E-Carta: ${qtdPositivas} positiva(s), ${qtdNegativas} negativa(s) — copiado para área de transferência!`;
    card?.setEtapa('juntada', 'ignorado', 'apenas cópia solicitada');
    card?.finalizar(true, `✅ ${resumoMsg}`);
    mostrarToast(resumoMsg, { tipo: 'sucesso', duracaoMs: 3500 });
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
