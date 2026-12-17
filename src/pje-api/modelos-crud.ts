import type { CategoriaAcao } from '@/core/config/acoes-schema';
import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { escapeHtml } from '@/core/utils/formatacao';
import { limparCacheModelos, normalizarCompacto } from '@/pje-api/processo';

export interface PermissaoNodoModelo {
  podeEditar?: boolean;
  podeCompartilhar?: boolean;
  [chave: string]: unknown;
}

export interface NodoArvoreModeloApi {
  id?: number;
  idNodoPai?: number;
  titulo?: string;
  nodoPasta?: boolean;
  pastaSistema?: boolean;
  localizacao?: Record<string, unknown> | null;
  permissao?: PermissaoNodoModelo | null;
  nodosFilhos?: NodoArvoreModeloApi[];
  nodoReferenciado?: NodoArvoreModeloApi | null;
  [chave: string]: unknown;
}

export interface PastaModeloEditavel {
  id: number;
  titulo: string;
  caminho: string;
  localizacao: Record<string, unknown> | null;
  permissao: PermissaoNodoModelo;
  modelosTitulosNorm: string[];
}

export interface ModeloBaseItem {
  id: number;
  titulo: string;
  caminhoPasta: string;
  norm: string;
}

export interface ArvoreModelosCarregada {
  pastas: PastaModeloEditavel[];
  modelos: ModeloBaseItem[];
}

export interface CriarModeloDocumentoInput {
  pasta: Pick<PastaModeloEditavel, 'id' | 'localizacao' | 'permissao'>;
  titulo: string;
  corpoHtml: string;
}

export interface CriarModeloDocumentoResultado {
  id: number;
  titulo: string;
  idNodoPai: number;
  tamanhoHtmlConfirmado: number;
}

export interface OpcoesTemplatePadraoModelo {
  categoria: CategoriaAcao;
  tipoAto?: string;
  diretoNoEditor?: boolean;
  orgaoJulgador?: string;
  cidade?: string;
}

export const VARIAVEIS_NATIVAS_PJE: ReadonlyArray<{ valor: string; label: string }> = [
  { valor: '#{dataAtual}', label: 'Data atual (#{dataAtual})' },
  { valor: '#{usuarioLogado.nome}', label: 'Servidor logado (#{usuarioLogado.nome})' },
  { valor: '#{processoTrf.numeroProcesso}', label: 'Número do processo' },
  { valor: '#{processoTrf.orgaoJulgador}', label: 'Órgão julgador' },
  { valor: '#{processoTrf.poloAtivo}', label: 'Polo ativo' },
  { valor: '#{processoTrf.poloPassivo}', label: 'Polo passivo' },
];

const ESTILO_P_CENTRO =
  'font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:center;text-indent:4.5cm;';
const ESTILO_P_JUST =
  'font-size:12pt;line-height:1.5;margin-left:0 !important;text-align:justify;text-indent:4.5cm;';

function pCentro(conteudoHtml: string): string {
  return `<p class="corpo" style="${ESTILO_P_CENTRO}">${conteudoHtml}</p>`;
}

function pJust(conteudoHtml: string): string {
  return `<p class="corpo" style="${ESTILO_P_JUST}">${conteudoHtml}</p>`;
}

function tituloAtoJudicial(tipoAto?: string): 'DESPACHO' | 'DECISÃO' | 'SENTENÇA' {
  const n = normalizarCompacto(tipoAto ?? '');
  if (n.includes('sentenc')) return 'SENTENÇA';
  if (
    /decis|homolog|sobrest|suspens|bacen|idpj|extin|admiss|embarg|impugn|agrav|liminar|tutela/.test(
      n,
    )
  ) {
    return 'DECISÃO';
  }
  return 'DESPACHO';
}

/**
 * Gera o HTML inicial padrão do modelo conforme a categoria/tipo da ação do RoboPJE.
 */
export function gerarTemplatePadraoModelo(opts: OpcoesTemplatePadraoModelo): string {
  const cidade = (opts.cidade ?? '').trim() || 'São Paulo';
  const orgao = (opts.orgaoJulgador ?? '').trim();

  if (opts.categoria === 'despacho' || opts.categoria === 'peticao') {
    if (opts.diretoNoEditor) {
      return pJust('Digite aqui o texto complementar a ser inserido na sequência da minuta.');
    }
    const ato = tituloAtoJudicial(opts.tipoAto);
    const fraseOrgao = orgao ? ` da ${escapeHtml(orgao)}` : '';
    return [
      pCentro('<strong>CONCLUSÃO</strong>'),
      pJust(
        `Nesta data, faço os autos conclusos ao Exmo(a). Sr(a). Juiz(a) do Trabalho${fraseOrgao}.`,
      ),
      pJust(`${escapeHtml(cidade)}, #{dataAtual}.`),
      pCentro('#{usuarioLogado.nome}'),
      pCentro('Servidor Responsável'),
      pCentro('&nbsp;'),
      pCentro(`<strong>${ato}</strong>`),
      pJust('Vistos, etc.'),
      pJust('Digite aqui o texto do ato.'),
    ].join('');
  }

  if (opts.categoria === 'anexar') {
    const tipoDoc = (opts.tipoAto ?? 'Certidão').trim() || 'Certidão';
    const tituloUp = escapeHtml(tipoDoc.toUpperCase());
    return [
      pCentro(`<strong>${tituloUp}</strong>`),
      pJust('Certifico e dou fé que '),
      pJust(`${escapeHtml(cidade)}, #{dataAtual}.`),
      pCentro('#{usuarioLogado.nome}'),
      pCentro('Servidor Responsável'),
    ].join('');
  }

  if (opts.categoria === 'comunicacao') {
    const tipoExp = (opts.tipoAto ?? 'Intimação').trim() || 'Intimação';
    return [
      pCentro(`<strong>${escapeHtml(tipoExp.toUpperCase())}</strong>`),
      pJust('Fica V. Sa. intimado(a) para ciência e cumprimento no prazo legal.'),
    ].join('');
  }

  return pJust('Digite aqui o conteúdo do modelo.');
}

function percorrerArvoreModelos(
  nodo: unknown,
  caminhoPai: string[],
  pastasOut: PastaModeloEditavel[],
  modelosOut: ModeloBaseItem[],
  modelosIdsVistos: Set<number>,
): void {
  if (Array.isArray(nodo)) {
    for (const item of nodo) {
      percorrerArvoreModelos(item, caminhoPai, pastasOut, modelosOut, modelosIdsVistos);
    }
    return;
  }
  if (!nodo || typeof nodo !== 'object') return;
  const n = nodo as NodoArvoreModeloApi;
  const titulo = String(n.titulo ?? '').trim();

  if (n.nodoPasta) {
    const novoCaminho = titulo ? [...caminhoPai, titulo] : caminhoPai;
    const filhos = Array.isArray(n.nodosFilhos) ? n.nodosFilhos : [];
    const podeEditar = n.permissao?.podeEditar !== false;
    if (typeof n.id === 'number' && n.id > 0 && titulo && podeEditar) {
      const modelosDiretosNorm = filhos
        .filter((f) => f && !f.nodoPasta && f.titulo)
        .map((f) => normalizarCompacto(f.titulo));
      pastasOut.push({
        id: n.id,
        titulo,
        caminho: novoCaminho.join(' / '),
        localizacao: n.localizacao && typeof n.localizacao === 'object' ? n.localizacao : null,
        permissao:
          n.permissao && typeof n.permissao === 'object'
            ? n.permissao
            : { podeEditar: true, podeCompartilhar: true },
        modelosTitulosNorm: modelosDiretosNorm,
      });
    }
    for (const filho of filhos) {
      percorrerArvoreModelos(filho, novoCaminho, pastasOut, modelosOut, modelosIdsVistos);
    }
    return;
  }

  const efetivo = n.nodoReferenciado && typeof n.nodoReferenciado === 'object' ? n.nodoReferenciado : n;
  const idModelo = Number(efetivo.id ?? n.id ?? 0);
  if (idModelo > 0 && titulo && !modelosIdsVistos.has(idModelo)) {
    modelosIdsVistos.add(idModelo);
    modelosOut.push({
      id: idModelo,
      titulo,
      caminhoPasta: caminhoPai.join(' / '),
      norm: normalizarCompacto(titulo),
    });
  }
}

/**
 * Carrega a árvore completa de pastas editáveis e modelos disponíveis no PJe
 * (`GET /pje-comum-api/api/modelosdocumentos/pastas/raiz`).
 */
export async function listarArvoreModelosEditaveis(
  client: PjeApiClient = pjeClientPadrao,
): Promise<ArvoreModelosCarregada> {
  const res = await client.request<unknown>('/pje-comum-api/api/modelosdocumentos/pastas/raiz');
  const pastas: PastaModeloEditavel[] = [];
  const modelos: ModeloBaseItem[] = [];
  percorrerArvoreModelos(res.data, [], pastas, modelos, new Set<number>());

  modelos.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
  return { pastas, modelos };
}

/**
 * Lê o HTML bruto de um modelo (sem `substituirVariaveis`), preservando `#{...}` e `[maisPje:...]`.
 */
export async function obterHtmlBrutoModelo(
  idModelo: number,
  client: PjeApiClient = pjeClientPadrao,
): Promise<string> {
  const res = await client.request<{ conteudo?: string } | string>(
    `/pje-comum-api/api/modelosdocumentos/modelos/${idModelo}/corpo`,
    {
      method: 'POST',
      body: '',
    },
  );
  if (typeof res.data === 'string') return res.data;
  return res.data?.conteudo ? String(res.data.conteudo) : '';
}

/**
 * Cria uma subpasta dentro de uma pasta pai (`POST /pje-comum-api/api/modelosdocumentos/pastas`).
 */
export async function criarSubpastaModeloApi(
  pastaPai: Pick<PastaModeloEditavel, 'id' | 'caminho' | 'localizacao'>,
  nomeSubpasta: string,
  client: PjeApiClient = pjeClientPadrao,
): Promise<PastaModeloEditavel> {
  const tituloLimpo = String(nomeSubpasta ?? '').trim();
  if (!tituloLimpo) {
    throw new Error('Informe o nome da nova subpasta.');
  }
  const idPai = Number(pastaPai.id);
  const payload = {
    id: -idPai,
    idNodoPai: idPai,
    localizacao: pastaPai.localizacao,
    nodoPasta: true,
    nodosFilhos: [],
    pastaSistema: false,
    permissao: { podeEditar: true, podeCompartilhar: true },
    titulo: tituloLimpo,
    filtrado: false,
  };
  const res = await client.request<NodoArvoreModeloApi>(
    '/pje-comum-api/api/modelosdocumentos/pastas',
    {
      method: 'POST',
      body: payload,
    },
  );
  const criada = res.data ?? {};
  const idNovo = Number(criada.id ?? 0);
  if (!Number.isFinite(idNovo) || idNovo <= 0) {
    throw new Error(`API não retornou ID válido ao criar a pasta "${tituloLimpo}".`);
  }
  return {
    id: idNovo,
    titulo: String(criada.titulo ?? tituloLimpo),
    caminho: pastaPai.caminho ? `${pastaPai.caminho} / ${tituloLimpo}` : tituloLimpo,
    localizacao:
      (criada.localizacao && typeof criada.localizacao === 'object' ? criada.localizacao : null) ??
      pastaPai.localizacao,
    permissao:
      (criada.permissao && typeof criada.permissao === 'object' ? criada.permissao : null) ?? {
        podeEditar: true,
        podeCompartilhar: true,
      },
    modelosTitulosNorm: [],
  };
}

/**
 * Cria um novo modelo de documento no PJe via API REST pura:
 * 1) `POST /pje-comum-api/api/modelosdocumentos/modelos`
 * 2) `PATCH /pje-comum-api/api/modelosdocumentos/modelos/{id}` (grava `corpo.conteudo`)
 * 3) `POST /pje-comum-api/api/modelosdocumentos/modelos/{id}/corpo` (confirma persistência)
 * 4) Invalida o cache local de modelos (`limparCacheModelos`).
 */
export async function criarModeloDocumentoApi(
  input: CriarModeloDocumentoInput,
  client: PjeApiClient = pjeClientPadrao,
): Promise<CriarModeloDocumentoResultado> {
  const titulo = String(input.titulo ?? '').trim();
  if (!titulo) {
    throw new Error('Informe o título do modelo.');
  }
  const idPai = Number(input.pasta?.id ?? 0);
  if (!Number.isFinite(idPai) || idPai <= 0) {
    throw new Error('Selecione uma pasta destino válida no PJe.');
  }
  const corpoHtml = String(input.corpoHtml ?? '').trim() || '<p></p>';
  const localizacao = input.pasta.localizacao ?? null;
  const permissao = input.pasta.permissao ?? { podeEditar: true, podeCompartilhar: true };

  const resCreate = await client.request<NodoArvoreModeloApi>(
    '/pje-comum-api/api/modelosdocumentos/modelos',
    {
      method: 'POST',
      body: {
        id: -idPai,
        idNodoPai: idPai,
        localizacao,
        nodoPasta: false,
        permissao,
        titulo,
        filtrado: false,
      },
    },
  );
  const criado = resCreate.data ?? {};
  const idNovo = Number(criado.id ?? 0);
  if (!Number.isFinite(idNovo) || idNovo <= 0) {
    throw new Error(`API não retornou ID válido ao criar o modelo "${titulo}".`);
  }

  const idNodoPaiEfetivo = Number(criado.idNodoPai ?? idPai);
  const localizacaoEfetiva =
    (criado.localizacao && typeof criado.localizacao === 'object' ? criado.localizacao : null) ??
    localizacao;
  const permissaoEfetiva =
    (criado.permissao && typeof criado.permissao === 'object' ? criado.permissao : null) ??
    permissao;
  const tituloEfetivo = String(criado.titulo ?? titulo).trim() || titulo;

  await client.request<unknown>(`/pje-comum-api/api/modelosdocumentos/modelos/${idNovo}`, {
    method: 'PATCH',
    body: {
      id: idNovo,
      corpo: { conteudo: corpoHtml },
      idNodoPai: idNodoPaiEfetivo,
      localizacao: localizacaoEfetiva,
      nodoPasta: false,
      permissao: permissaoEfetiva,
      titulo: tituloEfetivo,
      filtrado: false,
    },
  });

  let tamanhoHtmlConfirmado = 0;
  try {
    const htmlConf = await obterHtmlBrutoModelo(idNovo, client);
    tamanhoHtmlConfirmado = htmlConf.length;
  } catch {
    tamanhoHtmlConfirmado = corpoHtml.length;
  }

  limparCacheModelos(client);

  return {
    id: idNovo,
    titulo: tituloEfetivo,
    idNodoPai: idNodoPaiEfetivo,
    tamanhoHtmlConfirmado,
  };
}
