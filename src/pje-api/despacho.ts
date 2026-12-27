import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import {
  efetivarConclusaoMagistrado,
  nomeTransicaoDe,
  obterTarefaMaisRecente,
  transitarParaDestino,
  type TarefaProcesso,
  type TransicaoItemApi,
} from '@/pje-api/movimentos';
import {
  aplicarColarNoMarcador,
  buscarModeloPorNome,
  interpretarSim,
  montarUrlConferencia,
  normalizarCompacto,
  obterCorpoModelo,
  obterTemplateMinuta,
  type TopicoMinuta,
} from '@/pje-api/processo';
import { atribuirVisibilidadePolo } from '@/pje-api/variados';
import {
  cortarAposVistos,
  familiaEsperadaConclusao,
  injetarHtmlAposVistos,
  mesclarHtmlAtosMinuta,
  resolverAberturaConferencia,
  substituirCorpoHtmlAposVistos,
} from './despacho/html-minuta';
import {
  ehErroQuantidadePericias,
  lancarMovimentosMinuta,
} from './despacho/movimentos-minuta';
import type {
  ExecutarDespachoInput,
  ExecutarDespachoResultado,
  IntimacaoItemApi,
  IntimacoesRespostaApi,
  MetadadosMinutaM,
  MovimentoRespostaApi,
  ParametrosMinutaM,
  TarefaVistaResposta,
} from './despacho/tipos';

export * from './despacho/tipos';
export * from './despacho/html-minuta';
export * from './despacho/movimentos-minuta';
export * from './despacho/auto-assinatura';

export async function enviarMinutaParaAssinatura(
  idProcesso: number,
  idTarefa: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<TarefaVistaResposta> {
  const res = await client.request<TarefaVistaResposta>(
    `/pje-comum-api/api/processos/id/${idProcesso}/tarefas/${idTarefa}/conclusao/vista`,
    { method: 'POST' },
  );
  return res.data ?? {};
}


export async function concluirParaMinutar(
  idProcesso: number,
  conclusaoTipo = 'Despacho',
  client: PjeApiClient = pjeClientPadrao,
  juiz?: string,
): Promise<TarefaProcesso> {
  const base = `/pje-comum-api/api/processos/id/${idProcesso}`;
  let tarefa = await obterTarefaMaisRecente(idProcesso, client);
  if (!tarefa) {
    throw new Error('Tarefa atual não encontrada');
  }

  const ehElaborar = (nome: string): boolean => {
    const n = normalizarCompacto(nome);
    return (
      n.includes('elaborar despacho') ||
      n.includes('elaborar decisao') ||
      n.includes('elaborar sentenca')
    );
  };
  const ehAssinar = (nome: string): boolean => {
    const n = normalizarCompacto(nome);
    return (
      n.includes('assinar despacho') ||
      n.includes('assinar decisao') ||
      n.includes('assinar sentenca')
    );
  };

  let jaElaborar = ehElaborar(tarefa.nomeTarefa);

  if (ehAssinar(tarefa.nomeTarefa)) {
    const pos = await transitarParaDestino(idProcesso, 'Voltar para elaboração', client);
    const atualizada = pos.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
    if (atualizada) {
      tarefa = atualizada;
      jaElaborar = ehElaborar(tarefa.nomeTarefa);
    }
  }

  const famEsp = familiaEsperadaConclusao(conclusaoTipo);
  if (
    jaElaborar &&
    famEsp &&
    [503, 504, 505].includes(Number(tarefa.idTarefa)) &&
    Number(tarefa.idTarefa) !== famEsp
  ) {
    const idT = Number(tarefa.idTarefa);
    const rTr = await client
      .request<TransicaoItemApi[]>(`${base}/tarefas/${idT}/transicoes`)
      .catch(() => ({ data: [] as TransicaoItemApi[] }));
    const trs = (Array.isArray(rTr.data) ? rTr.data : []).filter(
      (t) => t && (typeof t === 'string' || t.transicaoDisponivel !== false),
    );
    const canc = trs.find((t) => /cancelar|analise|retornar/.test(normalizarCompacto(nomeTransicaoDe(t))));
    if (canc) {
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
          nomeTransicaoDestino: nomeTransicaoDe(canc),
        },
      });
      const atualizada = await obterTarefaMaisRecente(idProcesso, client);
      if (atualizada) tarefa = atualizada;
      jaElaborar = false;
    }
  }

  if (!jaElaborar) {
    for (let hop = 0; hop < 3 && Number(tarefa.idTarefa) !== 502; hop++) {
      await client
        .request(`${base}/tarefas/${tarefa.idTarefa}/`, {
          method: 'PUT',
          body: { idProcesso: Number(idProcesso) },
        })
        .catch(() => undefined);

      try {
        const resConc = await transitarParaDestino(idProcesso, 'Conclusão ao magistrado', client);
        const prox = resConc.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
        if (prox) tarefa = prox;
      } catch (errConc) {
        if (hop === 0 && Number(tarefa.idTarefa) !== 500) {
          const resAnalise = await transitarParaDestino(idProcesso, 'Análise', client);
          const viaAnalise =
            resAnalise.tarefaFinal ?? (await obterTarefaMaisRecente(idProcesso, client));
          if (viaAnalise) tarefa = viaAnalise;
        } else {
          throw errConc;
        }
      }
    }

    const resConc = await efetivarConclusaoMagistrado(
      idProcesso,
      conclusaoTipo || 'Despacho',
      { juiz, fallbackDespacho: true },
      client,
    );
    tarefa = resConc.tarefaFinal;
  }

  await client.request(`${base}/tarefas/${tarefa.idTarefa}/`, {
    method: 'PUT',
    body: { idProcesso: Number(idProcesso) },
  });

  return tarefa;
}


function ehIntimacaoPerito(item: IntimacaoItemApi): boolean {
  if (Number(item.idTipoDestinatario) === 7) return true;
  const td = normalizarCompacto(item.tipoDestinatario ?? item.descricaoTipoDestinatario ?? '');
  if (td.includes('perito')) return true;
  return item.parte === false && !Number(item.idTipoDestinatario);
}

function ehIntimacaoDomicilio(item: IntimacaoItemApi): boolean {
  if (item.domicilioEletronico === true || item.ehDomicilioEletronico === true) return true;
  const meioRaw =
    item.meioExpedicao && typeof item.meioExpedicao === 'object'
      ? (item.meioExpedicao.descricao ?? item.meioExpedicao.sigla ?? '')
      : (item.meioExpedicao ?? '');
  const meio = normalizarCompacto(
    meioRaw || item.descricaoMeioExpedicao || item.tipoExpedicao || '',
  );
  if (
    meio === 't' ||
    meio === 'domicilio' ||
    meio.includes('domicilio') ||
    meio.includes('domic.')
  ) {
    return true;
  }
  const td = normalizarCompacto(item.tipoDestinatario ?? item.descricaoTipoDestinatario ?? '');
  return td.includes('domicilio');
}

function parseComandosInterno(raw?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  const inner = String(raw).trim().replace(/^\[|\]$/g, '');
  for (const part of inner.split(';')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const k = normalizarCompacto(part.slice(0, idx));
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function escreverHtmlNoEditorDom(
  html: string,
  modo: 'anexar' | 'mesclar' | 'substituir' = 'mesclar',
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): boolean {
  if (!rootDoc) return false;

  const combinar = (atual: string): string => {
    if (modo === 'substituir') return html;
    if (modo === 'mesclar') return mesclarHtmlAtosMinuta(atual, html);
    return atual.trim() ? `${atual}\n${html}` : html;
  };

  const tentarEmDoc = (doc: Document): boolean => {
    try {
      const editable = doc.querySelector<HTMLElement>(
        '.ck-editor__editable[contenteditable="true"], .ck-editor__editable, [contenteditable="true"].cke_editable',
      );
      if (editable) {
        const edCk = editable as HTMLElement & {
          ckeditorInstance?: { getData?: () => string; setData?: (d: string) => void };
        };
        const parentCk = editable.closest('.ck-editor') as
          | (HTMLElement & {
              ckeditorInstance?: { getData?: () => string; setData?: (d: string) => void };
            })
          | null;
        const inst = edCk.ckeditorInstance ?? parentCk?.ckeditorInstance;
        if (inst && typeof inst.setData === 'function') {
          const atual = typeof inst.getData === 'function' ? String(inst.getData() ?? '') : '';
          inst.setData(combinar(atual));
          return true;
        }
        editable.focus();
        const atual = editable.innerHTML ?? '';
        editable.innerHTML = combinar(atual);
        editable.dispatchEvent(new Event('input', { bubbles: true }));
        editable.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      const win = doc.defaultView as unknown as {
        CKEDITOR?: {
          instances?: Record<
            string,
            { getData?: () => string; setData?: (h: string) => void; insertHtml?: (h: string) => void }
          >;
        };
      } | null;
      const ck =
        win?.CKEDITOR ??
        (globalThis as unknown as {
          CKEDITOR?: {
            instances?: Record<
              string,
              { getData?: () => string; setData?: (h: string) => void; insertHtml?: (h: string) => void }
            >;
          };
        }).CKEDITOR;
      if (ck?.instances) {
        const inst = Object.values(ck.instances)[0];
        if (inst) {
          if (typeof inst.setData === 'function') {
            const atual = typeof inst.getData === 'function' ? String(inst.getData() ?? '') : '';
            inst.setData(combinar(atual));
            return true;
          }
          if (modo !== 'substituir' && typeof inst.insertHtml === 'function') {
            inst.insertHtml(html);
            return true;
          }
        }
      }
    } catch {
      // ignora erro de acesso em iframe/editor
    }
    return false;
  };

  if (tentarEmDoc(rootDoc)) return true;

  try {
    const iframes = rootDoc.querySelectorAll<HTMLIFrameElement>(
      'iframe.cke_wysiwyg_frame, iframe[title*="Editor"], iframe',
    );
    for (const ifr of Array.from(iframes)) {
      try {
        const idoc = ifr.contentDocument;
        if (idoc && tentarEmDoc(idoc)) return true;
      } catch {
        // cross-origin
      }
    }
  } catch {
    // sem iframes acessíveis
  }
  return false;
}

function anexarHtmlNaSequenciaEditorDom(
  htmlSemConclusao: string,
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): boolean {
  return escreverHtmlNoEditorDom(htmlSemConclusao, 'mesclar', rootDoc);
}

export interface ContextoEditorMinutar {
  idProcesso: number;
  idTarefaUrl: number;
  familia: 503 | 504 | 505;
  nomeTarefa: string;
  url: string;
}

function familiaDeNomeTarefaMinutar(texto?: string | null): 503 | 504 | 505 | null {
  const norm = normalizarCompacto(texto || '');
  if (!norm) return null;
  if (norm.includes('elaborar despacho') || norm.includes('minutar despacho')) return 503;
  if (norm.includes('elaborar sentenca') || norm.includes('minutar sentenca')) return 505;
  if (norm.includes('elaborar decisao') || norm.includes('minutar decisao')) return 504;
  return null;
}

function nomePadraoFamiliaConclusao(fam: 503 | 504 | 505): string {
  if (fam === 505) return 'Elaborar sentença';
  if (fam === 504) return 'Elaborar decisão';
  return 'Elaborar despacho';
}

function detectarFamiliaEditorDom(doc?: Document): 503 | 504 | 505 | null {
  if (!doc) return null;
  try {
    const seletores = [
      'h1',
      'h2',
      'h3',
      '.titulo-tarefa',
      '.nome-tarefa',
      '[class*="titulo-tarefa"]',
      '[class*="nome-tarefa"]',
      'mat-toolbar',
    ];
    for (const sel of seletores) {
      const els = doc.querySelectorAll(sel);
      for (const el of Array.from(els)) {
        const fam = familiaDeNomeTarefaMinutar(el.textContent);
        if (fam) return fam;
      }
    }
    const famTitle = familiaDeNomeTarefaMinutar(doc.title);
    if (famTitle) return famTitle;
  } catch {
    // ignora falha de leitura de DOM
  }
  return null;
}

/**
 * Verifica se a janela atual já está em `/processo/{idProcesso}/tarefa/{id}/minutar`
 * para o mesmo processo e com a conclusão (503 Despacho / 504 Decisão / 505 Sentença)
 * compatível com a ação solicitada.
 */
export async function detectarEditorMinutarCompativel(
  idProcesso: number,
  conclusaoTipo: string | undefined,
  client: PjeApiClient = pjeClientPadrao,
  urlAtual: string = typeof location !== 'undefined' ? location.href : '',
  rootDoc: Document | undefined = typeof document !== 'undefined' ? document : undefined,
): Promise<ContextoEditorMinutar | null> {
  if (!urlAtual) return null;
  const m = /\/processo\/(\d+)\/tarefa\/(\d+)\/minutar(?:[/?#]|$)/i.exec(urlAtual);
  if (!m) return null;

  const idProcUrl = Number(m[1]);
  const idTarefaUrl = Number(m[2]);
  if (!Number.isFinite(idProcUrl) || idProcUrl !== Number(idProcesso)) return null;

  const famEsperada = familiaEsperadaConclusao(conclusaoTipo || 'Despacho');
  if (!famEsperada) return null;

  // 1) Se o segmento /tarefa/{id}/minutar já for 503/504/505, valida direto
  if (idTarefaUrl === 503 || idTarefaUrl === 504 || idTarefaUrl === 505) {
    if (idTarefaUrl !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: idTarefaUrl,
      nomeTarefa: nomePadraoFamiliaConclusao(idTarefaUrl),
      url: urlAtual,
    };
  }

  // 2) Tenta identificar a tarefa pelo cabeçalho/título da página /minutar no DOM
  const famDom = detectarFamiliaEditorDom(rootDoc);
  if (famDom) {
    if (famDom !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: famDom,
      nomeTarefa: nomePadraoFamiliaConclusao(famDom),
      url: urlAtual,
    };
  }

  // 3) Fallback leve (somente leitura): consulta a tarefa atual do processo via API
  try {
    const tarefa = await obterTarefaMaisRecente(idProcesso, client);
    if (!tarefa) return null;
    const idT = Number(tarefa.idTarefa);
    const famApi: 503 | 504 | 505 | null =
      idT === 503 || idT === 504 || idT === 505
        ? idT
        : familiaDeNomeTarefaMinutar(tarefa.nomeTarefa);
    if (!famApi || famApi !== famEsperada) return null;
    return {
      idProcesso: idProcUrl,
      idTarefaUrl,
      familia: famApi,
      nomeTarefa: tarefa.nomeTarefa || nomePadraoFamiliaConclusao(famApi),
      url: urlAtual,
    };
  } catch {
    return null;
  }
}

/**
 * Modo "Direto no editor": busca apenas o modelo, remove a conclusão (após "Vistos")
 * e adiciona o conteúdo na sequência do editor aberto (DOM) ou da minuta M já pronta (API),
 * sem alterar conclusão, sigilo, intimações, prazos, movimentos ou assinatura.
 */
export async function executarDespachoDiretoNoEditor(
  input: ExecutarDespachoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExecutarDespachoResultado> {
  const { idProcesso } = input;
  let htmlBruto = '';
  let modeloTitulo = '';
  if (input.modelo && input.modelo.trim()) {
    const modelo = await buscarModeloPorNome(input.modelo, client);
    if (!modelo) {
      throw new Error(`Modelo "${input.modelo}" não encontrado`);
    }
    modeloTitulo = modelo.titulo;
    htmlBruto = await obterCorpoModelo(modelo.id, idProcesso, client);
  } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
    htmlBruto = input.htmlConteudo;
    modeloTitulo = (input.descricao || 'Despacho').trim();
  } else {
    throw new Error('Informe o nome do modelo PJe para a ação "Direto no editor".');
  }

  const htmlSemConclusao = cortarAposVistos(htmlBruto).trim();
  if (!htmlSemConclusao) {
    throw new Error(`Modelo "${modeloTitulo}" não retornou conteúdo após a conclusão.`);
  }

  // 1) Prioridade: inserir diretamente na sequência do editor já aberto no DOM
  if (anexarHtmlNaSequenciaEditorDom(htmlSemConclusao)) {
    return {
      ok: true,
      idDoc: 0,
      idTarefa: 0,
      tarefa: 'Editor aberto',
      modelo: modeloTitulo,
      movimentos: [],
      assinarPendente: false,
      enviadoParaAssinatura: false,
      urlConferencia: null,
      urlConferenciaDisponivel: '',
      diretoNoEditor: 'dom',
    };
  }

  // 2) Fallback API: adiciona na sequência da minuta M já pronta sem alterar metadados/intimações/movimentos
  let existing: MetadadosMinutaM | null = null;
  try {
    const rEx = await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
    );
    if (rEx.data && rEx.data.id) {
      existing = rEx.data;
    }
  } catch {
    // Sem minuta M existente
  }

  if (!existing?.id) {
    throw new Error('Nenhuma minuta pronta encontrada no editor aberto ou no processo.');
  }

  const idEstruturaEfetiva = existing.estruturaDocumento?.id;
  const tmpl = await obterTemplateMinuta(idProcesso, 'M', idEstruturaEfetiva, existing.id, client);
  const topicos: TopicoMinuta[] = tmpl.topicos.map((t) => ({
    ...t,
    ...(!t.somenteLeitura && t.conteudo === undefined ? { conteudo: '' } : {}),
  }));
  if (topicos.length === 0) {
    topicos.push({
      tipo: 'TEXTO',
      titulo: 'Fundamentação',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  const alvoTopico = topicos.find((t) => !t.somenteLeitura) ?? topicos[0]!;
  const atual = String(alvoTopico.conteudo ?? '');
  const atualTxt = atual.replace(/<[^>]+>/g, '').replace(/\u00a0/g, ' ').trim();
  alvoTopico.conteudo = atualTxt
    ? mesclarHtmlAtosMinuta(atual, htmlSemConclusao)
    : htmlSemConclusao;

  const putBody: Record<string, unknown> = { topicos };
  const ver = tmpl.version !== undefined ? tmpl.version : existing.version;
  const md5 = tmpl.md5 || existing.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${existing.id}`, {
    method: 'PUT',
    body: putBody,
  });

  return {
    ok: true,
    idDoc: existing.id,
    idTarefa: 0,
    tarefa: 'Minuta existente',
    modelo: modeloTitulo,
    movimentos: [],
    assinarPendente: false,
    enviadoParaAssinatura: false,
    urlConferencia: null,
    urlConferenciaDisponivel: '',
    diretoNoEditor: 'api',
  };
}

export async function executarDespacho(
  input: ExecutarDespachoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<ExecutarDespachoResultado> {
  if (interpretarSim(input.diretoNoEditor)) {
    return executarDespachoDiretoNoEditor(input, client);
  }
  const { idProcesso } = input;
  const cmd = parseComandosInterno(input.comandosEspeciais);
  const anexarNaMinuta = Boolean(input.anexarNaMinuta);
  let modoSemConclusao = anexarNaMinuta;
  if (!anexarNaMinuta && (interpretarSim(cmd.semconclusao) || interpretarSim(input.semConclusao))) {
    if (typeof input.escolherModoModelo === 'function') {
      const escolha = await input.escolherModoModelo(
        input.nomeBotao || input.modelo || input.descricao || 'Despacho',
      );
      if (!escolha) {
        const errCanc = new Error('Cancelado pelo usuário') as Error & { cancelado?: boolean };
        errCanc.cancelado = true;
        throw errCanc;
      }
      modoSemConclusao = escolha === 'sem_conclusao';
    } else {
      modoSemConclusao = true;
    }
  }

  // Se já estamos na tela `/processo/{id}/tarefa/*/minutar` com a conclusão correta,
  // não lança novo ato via API — apenas busca o modelo e preenche diretamente no editor aberto.
  if (!anexarNaMinuta && typeof document !== 'undefined') {
    const ctxEditor = await detectarEditorMinutarCompativel(
      idProcesso,
      input.tipo || 'Despacho',
      client,
    );
    if (ctxEditor) {
      let htmlEditor = '';
      let modeloTituloEditor = '';
      if (input.modelo && input.modelo.trim()) {
        const modelo = await buscarModeloPorNome(input.modelo, client);
        if (!modelo) {
          throw new Error(`Modelo "${input.modelo}" não encontrado`);
        }
        modeloTituloEditor = modelo.titulo;
        htmlEditor = await obterCorpoModelo(modelo.id, idProcesso, client);
      } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
        htmlEditor = input.htmlConteudo;
        modeloTituloEditor = (input.descricao || 'Despacho').trim();
      }

      if (htmlEditor) {
        const querColarMarcador =
          input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
        const colado = await aplicarColarNoMarcador(htmlEditor, querColarMarcador, {
          leitorClipboard: input.leitorClipboard,
        });
        htmlEditor = colado.html;
        const conteudoFinal = modoSemConclusao ? cortarAposVistos(htmlEditor).trim() : htmlEditor;
        if (conteudoFinal && escreverHtmlNoEditorDom(conteudoFinal, 'mesclar')) {
          return {
            ok: true,
            idDoc: 0,
            idTarefa: ctxEditor.familia,
            tarefa: ctxEditor.nomeTarefa,
            modelo: modeloTituloEditor,
            movimentos: [],
            assinarPendente: false,
            enviadoParaAssinatura: false,
            urlConferencia: null,
            urlConferenciaDisponivel: ctxEditor.url,
            diretoNoEditor: 'dom',
          };
        }
      }
    }
  }

  const tarefa = await concluirParaMinutar(
    idProcesso,
    input.tipo || 'Despacho',
    client,
    input.juiz,
  );

  const paramsRes = await client.request<ParametrosMinutaM>(
    `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/parametros`,
  );
  const params = paramsRes.data ?? {};
  const estruturas = params.estruturasDocumento ?? [];
  const estrutura = estruturas.find((e) => e.padraoFuncionalidade) ?? estruturas[0];
  const tipoObj = params.tiposDocumentoProcessoRecurso?.[0]?.tipo ?? {
    id: 63,
    nomeTipoProcessoDocumento: 'Despacho',
  };

  let existing: MetadadosMinutaM | null = null;
  try {
    const rEx = await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
    );
    if (rEx.data && rEx.data.id) {
      existing = rEx.data;
    }
  } catch {
    // Sem minuta M existente
  }

  let htmlBruto = '';
  let modeloTitulo = '';
  if (input.modelo && input.modelo.trim()) {
    const modelo = await buscarModeloPorNome(input.modelo, client);
    if (!modelo) {
      throw new Error(`Modelo "${input.modelo}" não encontrado`);
    }
    modeloTitulo = modelo.titulo;
    htmlBruto = await obterCorpoModelo(modelo.id, idProcesso, client);
  } else if (typeof input.htmlConteudo === 'string' && input.htmlConteudo.trim()) {
    htmlBruto = input.htmlConteudo;
    modeloTitulo = (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Despacho').trim();
  } else {
    htmlBruto = '<p></p>';
    modeloTitulo = '(sem modelo)';
  }

  const querColarMarcador =
    input.colarMarcador !== undefined ? input.colarMarcador : cmd.colarmarcador;
  const colado = await aplicarColarNoMarcador(htmlBruto, querColarMarcador, {
    leitorClipboard: input.leitorClipboard,
  });
  let htmlProcessado = colado.html;
  if (input.substituirTermos && typeof input.substituirTermos === 'object') {
    for (const [de, para] of Object.entries(input.substituirTermos)) {
      if (de) {
        htmlProcessado = htmlProcessado.split(de).join(String(para ?? ''));
      }
    }
  }
  if (
    typeof input.substituirCorpoAposVistosHtml === 'string' &&
    input.substituirCorpoAposVistosHtml.trim()
  ) {
    htmlProcessado = substituirCorpoHtmlAposVistos(
      htmlProcessado,
      input.substituirCorpoAposVistosHtml,
    );
  } else if (typeof input.inserirAposVistosHtml === 'string' && input.inserirAposVistosHtml.trim()) {
    htmlProcessado = injetarHtmlAposVistos(htmlProcessado, input.inserirAposVistosHtml);
  }
  const html = modoSemConclusao ? cortarAposVistos(htmlProcessado) : htmlProcessado;
  const sigiloOn = interpretarSim(input.sigilo);

  const metaPayload: Record<string, unknown> = {
    responder: true,
    estruturaDocumento: estrutura,
    numComentariosNaoLidos: 0,
    tipoArquivo: 'HTML',
    tipo: tipoObj.nomeTipoProcessoDocumento,
    anexos: [],
    idTipo: Number(tipoObj.id),
    titulo: (input.descricao || tipoObj.nomeTipoProcessoDocumento || 'Despacho').trim(),
    sigiloso: sigiloOn,
  };
  if (existing) {
    for (const chave of ['id', 'version', 'idBin', 'md5', 'idProcesso'] as const) {
      const val = existing[chave];
      if (val !== undefined && val !== null) {
        metaPayload[chave] = val;
      }
    }
  }

  const metaRes = (
    await client.request<MetadadosMinutaM>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
      {
        method: 'POST',
        body: metaPayload,
      },
    )
  ).data;

  const idEstruturaEfetiva = metaRes.estruturaDocumento?.id ?? estrutura?.id;
  const tmpl = await obterTemplateMinuta(idProcesso, 'M', idEstruturaEfetiva, metaRes.id, client);
  const topicos: TopicoMinuta[] = tmpl.topicos.map((t) => {
    const copia: TopicoMinuta = { ...t };
    if (!copia.somenteLeitura && copia.conteudo === undefined) {
      copia.conteudo = '';
    }
    return copia;
  });
  if (topicos.length === 0) {
    topicos.push({
      tipo: 'TEXTO',
      titulo: 'Fundamentação',
      exibirTitulo: false,
      somenteLeitura: false,
      numerado: false,
      conteudo: '',
    });
  }

  const alvoTopico = topicos.find((t) => !t.somenteLeitura) ?? topicos[0]!;
  const conteudoAtualTxt = String(alvoTopico.conteudo ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\u00a0/g, ' ')
    .trim();

  if ((anexarNaMinuta || modoSemConclusao) && conteudoAtualTxt) {
    alvoTopico.conteudo = mesclarHtmlAtosMinuta(String(alvoTopico.conteudo ?? ''), htmlProcessado);
  } else {
    alvoTopico.conteudo = html || '<p></p>';
  }

  const putBody: Record<string, unknown> = { topicos };
  const ver = tmpl.version !== undefined ? tmpl.version : metaRes.version;
  const md5 = tmpl.md5 || metaRes.md5;
  if (ver !== undefined) putBody.version = ver;
  if (md5) putBody.md5 = md5;

  await client.request(`/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${metaRes.id}`, {
    method: 'PUT',
    body: putBody,
  });

  // Intimações / Prazos / PEC / Perito / Domicílio Eletrônico
  try {
    const intRes = await client.request<IntimacoesRespostaApi>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/${metaRes.id}/intimacoes/`,
    );
    const intData = intRes.data;
    if (intData && Array.isArray(intData.intimacoes)) {
      intData.enviarPEC = interpretarSim(cmd.enviarpec);
      const intimarOn = cmd.intimar === undefined ? true : interpretarSim(cmd.intimar);
      const prazoNum = cmd.prazo && /^\d+$/.test(cmd.prazo.trim()) ? Number(cmd.prazo.trim()) : null;
      const destNorm = normalizarCompacto(cmd.destinatario ?? '');
      const querPeritoFlag = interpretarSim(cmd.perito) || destNorm.includes('perito');
      const querDomicilioFlag = interpretarSim(cmd.domicilio);

      let primeiroSelecionado = false;
      for (const item of intData.intimacoes) {
        const ehPerito = ehIntimacaoPerito(item);
        const ehDomicilio = ehIntimacaoDomicilio(item);
        const jaMarcado = anexarNaMinuta ? Boolean(item.marcado) : false;

        if (!intimarOn) {
          item.marcado = jaMarcado;
        } else if (ehPerito) {
          item.marcado = jaMarcado || querPeritoFlag;
        } else if (destNorm) {
          if (destNorm === 'todos') {
            item.marcado = jaMarcado || Boolean(item.parte);
          } else if (destNorm.includes('primeiro')) {
            const querAtivo = destNorm.includes('ativo');
            const querPassivo = destNorm.includes('passivo');
            const casaPolo =
              querAtivo || querPassivo
                ? (querAtivo && Number(item.idTipoDestinatario) === 1) ||
                  (querPassivo && Number(item.idTipoDestinatario) === 2)
                : Boolean(item.parte) ||
                  Number(item.idTipoDestinatario) === 1 ||
                  Number(item.idTipoDestinatario) === 2;
            const elegivelDom = !ehDomicilio || querDomicilioFlag;
            if (!primeiroSelecionado && casaPolo && elegivelDom) {
              item.marcado = true;
              primeiroSelecionado = true;
            } else {
              item.marcado = jaMarcado;
            }
          } else {
            const querAtivo = destNorm.includes('ativo');
            const querPassivo = destNorm.includes('passivo');
            item.marcado =
              jaMarcado ||
              (querAtivo && Number(item.idTipoDestinatario) === 1) ||
              (querPassivo && Number(item.idTipoDestinatario) === 2);
          }
        }

        if (intimarOn && ehDomicilio && !querDomicilioFlag && !jaMarcado) {
          item.marcado = false;
        }

        if (prazoNum !== null && item.marcado) {
          const prazoAtual = typeof item.prazo === 'number' ? item.prazo : null;
          if (!anexarNaMinuta || prazoAtual === null || prazoNum > prazoAtual) {
            item.prazo = prazoNum;
          }
        }
      }

      await client.request(
        `/pje-comum-api/api/processos/id/${idProcesso}/documentos/${metaRes.id}/intimacoes/`,
        {
          method: 'POST',
          body: intData,
        },
      );
    }
  } catch {
    // Intimações são opcionais e não devem interromper a gravação da minuta
  }

  const querAssinar = interpretarSim(input.assinar !== undefined ? input.assinar : cmd.assinar);
  let { movsLancados, movBodyEnviado } = await lancarMovimentosMinuta(
    {
      idProcesso,
      idDoc: metaRes.id,
      movimentosPossiveis: params.movimentosPossiveis,
      movimentoRaw: cmd.movimento,
      tipoConfig: input.tipo,
      tipoDocumento: tipoObj,
      tarefa,
      querAssinar,
    },
    client,
  );

  // Sentença (tarefa 505 / conclusão Sentença), minutas com campos de quantidade de perícias,
  // ou falha de persistência verificada em /movimentos/temporario: recarrega metadados,
  // regrava movimentos e ressalva minuta (com retry se ocorrer "erro ao salvar quantidade de pericias").
  const ehSentenca =
    Number(tarefa.idTarefa) === 505 ||
    normalizarCompacto(input.tipo).includes('sentenc') ||
    normalizarCompacto(tarefa.nomeTarefa).includes('sentenc');

  let precisaCicloReload =
    Boolean(movBodyEnviado) &&
    movsLancados.length > 0 &&
    (ehSentenca || Boolean(params.exibirCamposQuantidadesPericias));

  if (!precisaCicloReload && movBodyEnviado && movsLancados.length > 0) {
    const temComplementos = movBodyEnviado.movimentos.some(
      (m) => Array.isArray(m.complementos) && m.complementos.length > 0,
    );
    if (temComplementos) {
      try {
        const rVerif = await client.request<
          Array<{ id?: number; complementos?: unknown[] }>
        >(
          `/pje-comum-api/api/processos/id/${idProcesso}/movimentos/temporario/documento/${metaRes.id}`,
        );
        const salvos = Array.isArray(rVerif.data) ? rVerif.data : [];
        for (const mEsp of movBodyEnviado.movimentos) {
          const mSalvo = salvos.find((x) => Number(x.id) === Number(mEsp.id));
          const qtdEsp = mEsp.complementos?.length ?? 0;
          if (!mSalvo || (qtdEsp > 0 && (mSalvo.complementos?.length ?? 0) < qtdEsp)) {
            precisaCicloReload = true;
            break;
          }
        }
      } catch {
        // Segue sem forçar reload quando endpoint de conferência não responde
      }
    }
  }

  if (precisaCicloReload && movBodyEnviado) {
    for (let tentativaRe = 1; tentativaRe <= 2; tentativaRe++) {
      try {
        const rMetaRe = await client.request<MetadadosMinutaM>(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/M/metadados`,
        );
        const metaRe = rMetaRe.data ?? ({} as Partial<MetadadosMinutaM>);
        const rMov2 = await client.request<MovimentoRespostaApi[]>(
          `/pje-comum-api/api/lancadormovimentos/${idProcesso}`,
          {
            method: 'POST',
            body: movBodyEnviado,
          },
        );
        if (Array.isArray(rMov2.data)) {
          movsLancados = rMov2.data
            .map((m) => m.codEvento ?? m.codigo ?? m.id)
            .filter((v): v is number | string => v !== undefined && v !== null);
        }
        const putRe: Record<string, unknown> = { topicos };
        if (metaRe.version !== undefined) putRe.version = metaRe.version;
        if (metaRe.md5) putRe.md5 = metaRe.md5;
        await client.request(
          `/pje-comum-api/api/processos/id/${idProcesso}/documentos/minuta/${metaRes.id}`,
          {
            method: 'PUT',
            body: putRe,
          },
        );
        break;
      } catch (err) {
        if (tentativaRe === 1 && ehErroQuantidadePericias(err)) {
          continue;
        }
        // Aviso não fatal no ciclo extra de persistência
        break;
      }
    }
  }

  let tarefaFinal: TarefaProcesso = tarefa;
  let enviadoParaAssinatura = false;
  if (
    querAssinar &&
    tarefa.idTarefa &&
    !normalizarCompacto(tarefa.nomeTarefa).includes('assinar')
  ) {
    const rVista = await enviarMinutaParaAssinatura(idProcesso, tarefa.idTarefa, client);
    if (rVista.idTarefa) {
      tarefaFinal = {
        idTarefa: rVista.idTarefa,
        nomeTarefa: rVista.nomeTarefa ?? tarefa.nomeTarefa,
        caminhoRecursoTarefa: rVista.caminhoRecursoTarefa ?? tarefa.caminhoRecursoTarefa,
      };
    }
    enviadoParaAssinatura = true;
  }

  // Atribuir visibilidade quando Sigilo = Sim (sempre após finalizar o despacho/decisão/sentença)
  let visibilidadesAplicadas: number | undefined;
  if (sigiloOn && Number(metaRes.id) > 0) {
    const darVisib =
      input.darVisibilidade === undefined || String(input.darVisibilidade).trim() === ''
        ? true
        : interpretarSim(input.darVisibilidade);
    if (darVisib) {
      const poloNorm = normalizarCompacto(input.visibilidadePolo ?? 'ativo');
      const poloAlvo: 'ATIVO' | 'PASSIVO' | 'TODOS' = poloNorm.includes('todo')
        ? 'TODOS'
        : poloNorm.includes('passiv')
          ? 'PASSIVO'
          : 'ATIVO';
      try {
        visibilidadesAplicadas = await atribuirVisibilidadePolo(
          idProcesso,
          [Number(metaRes.id)],
          poloAlvo,
          client,
        );
      } catch {
        // Visibilidade de sigilo não deve invalidar a minuta já salva
        visibilidadesAplicadas = 0;
      }
    }
  }

  const rotaConferencia = enviadoParaAssinatura
    ? (tarefaFinal.caminhoRecursoTarefa || 'assinar')
    : 'minutar';
  const urlConferenciaDisponivel = montarUrlConferencia(
    `/pjekz/processo/${idProcesso}/tarefa/${tarefaFinal.idTarefa}/${rotaConferencia}`,
    input.origin,
  );

  const abrirConfRaw =
    input.abrirConferencia !== undefined && String(input.abrirConferencia).trim() !== ''
      ? input.abrirConferencia
      : (cmd.abrirconferencia as '' | 'sim' | 'nao' | undefined);

  const deveAbrirConferencia = resolverAberturaConferencia({
    enviadoParaAssinatura,
    abrirConferencia: abrirConfRaw,
  });

  return {
    ok: true,
    idDoc: metaRes.id,
    idTarefa: tarefaFinal.idTarefa,
    tarefa: tarefaFinal.nomeTarefa,
    modelo: modeloTitulo,
    movimentos: movsLancados,
    assinarPendente: querAssinar,
    enviadoParaAssinatura,
    urlConferencia: deveAbrirConferencia ? urlConferenciaDisponivel : null,
    urlConferenciaDisponivel,
    ...(visibilidadesAplicadas !== undefined ? { visibilidadesAplicadas } : {}),
  };
}

// ── Auto-assinatura na tela /tarefa/{idTarefa}/assinar (PJeOffice / Shodo) ──

