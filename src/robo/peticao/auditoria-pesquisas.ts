import { lerConteudoDocumentoPjeApi } from '@/core/docs/leitor-pdf-doc';
import { PjeApiClient, normalizarTexto, pjeClientPadrao } from '@/core/http/pje-client';
import { obterTimelineCacheada } from '@/pje-api/processo';
import { extrairBlocoPedidos } from './regras-motor';

/**
 * Auditoria reutilizável de pesquisas patrimoniais na timeline do processo (API-first).
 *
 * Baseada na lógica de reconhecimento de `modules/processo/check.ts` e expandida para todas as
 * pesquisas patrimoniais configuráveis pelo usuário (com prazo por pesquisa ou única vez),
 * gerando relatório inicial tagueado pós-Vistos (completo ou incremental/complementar sem repetir).
 */

export type PoliticaPrazoPesquisa = 'prazo_dias' | 'unica_vez';

export interface ConfigPesquisaMonitorada {
  id: string;
  nome: string;
  politica: PoliticaPrazoPesquisa;
  /** Quando `politica === 'prazo_dias'`, prazo mínimo em dias (ex.: 365 = 1 ano, 180 = 6 meses). */
  prazoDias: number | null;
  /** Padrões (termos ou regex simples) para identificar pedido da pesquisa na petição. */
  termosPeticao: string[];
  /** Padrões (termos ou regex simples) para identificar a pesquisa na timeline / anexos / certidões. */
  termosTimeline: string[];
  ativa: boolean;
}

export interface OcorrenciaPesquisaTimeline {
  pesquisaId: string;
  pesquisaNome: string;
  idUnico: string;
  idDoc: string;
  dataIso: string;
  dataBr: string;
  titulo: string;
  isAnexo: boolean;
  ehCertidaoPesquisa?: boolean;
}

export interface RelatorioAnteriorRef {
  idUnico: string;
  idDoc: string;
  dataIso: string;
  dataBr: string;
}

export interface ResultadoAuditoriaTimeline {
  ocorrenciasPorPesquisa: Record<string, OcorrenciaPesquisaTimeline>;
  relatorioAnterior: RelatorioAnteriorRef | null;
}

export type PlanoAcaoPesquisa =
  | 'conv'
  | 'censec'
  | 'ccs'
  | 'sniper'
  | 'infojud'
  | 'serp'
  | 'teim'
  | 'renajud'
  | 'penh_veic'
  | 'naocoaf'
  | 'naosimba'
  | 'menos1ano'
  | 'ja_realizados'
  | 'nenhum';

export interface AcaoGigsPesquisa {
  tipo: 'prazo' | 'comentario';
  prazo?: number;
  responsavel?: string;
  observacao: string;
}

export interface DecisaoPesquisasPatrimoniais {
  pedidas: string[];
  deferiveis: string[];
  indeferidasPrazo: Array<{
    config: ConfigPesquisaMonitorada;
    ocorrencia: OcorrenciaPesquisaTimeline;
    diasDecorridos: number;
  }>;
  indeferidasUnicaVez: Array<{
    config: ConfigPesquisaMonitorada;
    ocorrencia: OcorrenciaPesquisaTimeline;
  }>;
  relatorioItens: OcorrenciaPesquisaTimeline[];
  relatorioAnterior: RelatorioAnteriorRef | null;
  htmlBlocoPosVistos: string;
  htmlCorpoAgrupado: string | null;
  pedeChavePixSisbajud: boolean;
  temOutrosRequerimentos: boolean;
  deferirPenhoraVeiculo: boolean;
  placasPenhoraVeiculo: string[];
  especificarVeiculosPenhora: boolean;
  qtdVeiculosPenhora: number;
  pedePenhoraImovel: boolean;
  requerSigilo: boolean;
  idsIndeferidos: string[];
  planoAcao: PlanoAcaoPesquisa;
  gigsObs: string | null;
  gigsExtras: string[];
  gigsAcoes: AcaoGigsPesquisa[];
}

interface TimelineApiAnexo {
  id?: number | string;
  idUnicoDocumento?: string;
  titulo?: string;
  nomeDocumento?: string;
  descricao?: string;
  data?: string;
  atualizadoEm?: string;
}

export interface TimelineApiDocPesquisa extends TimelineApiAnexo {
  tipo?: string;
  tipoDocumento?: string;
  tipoPolo?: string;
  polo?: string;
  papelUsuarioDocumento?: string;
  dataInclusao?: string;
  anexos?: TimelineApiAnexo[];
}

export const TAG_RELATORIO_ATTR = 'data-pje-relatorio-pesquisas';
export const STORAGE_KEY_CONFIG_PESQUISAS = 'robopje_peticao_pesquisas_config_v1';

const RE_RELATORIO_ANTERIOR =
  /(?:data-pje-relatorio-pesquisas|compulsando\s+os\s+autos,\s+verifico\s+que\s+(?:ja\s+foram\s+realizadas\s+as\s+seguintes\s+pesquisas|ainda\s+nao\s+foram\s+realizadas\s+pesquisas\s+patrimoniais)|em\s+complemento\s+ao\s+relatorio\s+de\s+pesquisas\s+constante|conforme\s+relatorio\s+de\s+pesquisas\s+ja\s+constante)/i;

const RE_EXPEDICAO_OU_FALHA =
  /\b(?:expedicao|expedido|expedida|remessa\s+de\s+oficio|solicitacao\s+de\s+pesquisa|impossibilidade|problemas?\s+tecnicos?|indisponibilidade\s+do\s+sistema|nao\s+foi\s+possivel)\b/;

const RE_VERBO_PEDIDO_PESQ =
  /\b(?:requer\w*|solicit\w*|pleite\w*|pugn\w*|postul\w*|expedi\w*|ofici\w*|pesquis\w*|consult\w*|realiz\w*|determin\w*|defer\w*|utiliz\w*|ativ\w*|inclu\w*|cadastr\w*|bloque\w*|quebra|busca|diligenc\w*|convenios?|meios|prosseguimento)\b/;

const RE_NEGACAO_PEDIDO_PESQ =
  /\b(?:suspens\w*|cancel\w*|revog\w*|desbloque\w*|flexibiliz\w*|levantamento|nao\s+alcanca|ja\s+(?:realizad\w*|deferid\w*|determinad\w*|expedid\w*|ordenad\w*|efetuad\w*|cumprid\w*|deferiu|determinou|houve)|anteriormente\s+(?:requerid\w*|deferid\w*|determinad\w*|expedid\w*)|foi\s+cumprid\w*|ineficacia\s+(?:parcial\s+)?da\s+constricao|testamentos?\s+publicos?|registro\s+central\s+de\s+testamentos|rcto|colegio\s+notarial|inexistencia\s+de\s+testamento|sem\s+prejuizo\s+d[eo]s?\s+(?:regular\s+)?(?:cumprimento|pesquisas?|diligencias?|convenios?|consultas?))\b/;

const RE_MENCAO_DESCRITIVA_BASES_PESQ =
  /\b(?:entre\s+as\s+bases\s+(?:ja\s+)?integradas|bases\s+(?:de\s+dados\s+)?(?:ja\s+)?integradas|incorpora\s+bases\s+de\s+dados|sistemas?\s+integrad[oa]s?)\b/;

const RE_CHAVE_PIX = /\bchaves?\s+pix\b/g;
const RE_CHAVE_PIX_TEST = /\bchaves?\s+pix\b/;
const RE_PEDIDO_CHAVE_PIX_SISBAJUD =
  /(?:bloqueio|bloquear|expedicao|ordem|consulta|requer\w*|solicit\w*|pleite\w*|determin\w*|defer\w*)[^.;\n]{0,140}\bchaves?\s+pix\b|\bchaves?\s+pix\b[^.;\n]{0,140}(?:bloqueio|bloquear|sisbajud|modulo\s+de\s+localizacao|instituicoes\s+financeiras)/;
const RE_TEIMOSINHA_EXPLICITA =
  /\b(?:teimosinha|repeticao\s+programada|reiteracao\s+automatica|reiteracoes\s+automaticas|bloqueio\s+permanente)\b/;
const RE_OUTROS_REQUERIMENTOS =
  /\b(?:suspensao\s+da\s+cnh|apreensao\s+da\s+cnh|cnh\s+e\/?ou\s+passaporte|suspensao\s+d[eo]\s+passaporte|criptoativos?|abcripto|bitcoin|corretoras?\s+(?:de\s+)?cripto|protesto\s+da\s+decisao|certidao\s+para\s+protesto|protesto\s+judicial|protesto\s+d[eo]\s+credito|medidas?\s+coercitivas?\s+atipicas?|cartoes?\s+de\s+credito|operadoras?\s+de\s+cartao|maquininhas?|quebra\s+de\s+sigilo\s+bancario)\b/g;
const PESQUISAS_COM_COMANDO_PROPRIO = new Set([
  'sisbajud',
  'renajud',
  'arisp',
  'infojud',
  'cnib',
  'serasajud',
  'ccs',
  'censec',
  'crcjud',
  'sniper',
]);

export const CONFIG_PESQUISAS_PADRAO: readonly ConfigPesquisaMonitorada[] = [
  {
    id: 'sisbajud',
    nome: 'SISBAJUD / Teimosinha',
    politica: 'prazo_dias',
    prazoDias: 180,
    termosPeticao: ['sisbajud', 'teimosinha', 'bacenjud', 'repeticao programada'],
    termosTimeline: ['sisbajud', 'bacenjud', 'teimosinha', 'bloqueio parcial', 'consulta negativa sisbajud'],
    ativa: true,
  },
  {
    id: 'infojud',
    nome: 'INFOJUD',
    politica: 'prazo_dias',
    prazoDias: 365,
    termosPeticao: ['infojud', 'dirpf', 'decred', 'dimob', 'e-financeira', 'efinanceira'],
    termosTimeline: ['infojud', 'dirpf', 'decred', 'dimob', 'e-financeira', 'efinanceira'],
    ativa: true,
  },
  {
    id: 'renajud',
    nome: 'RENAJUD',
    politica: 'prazo_dias',
    prazoDias: 365,
    termosPeticao: ['renajud'],
    termosTimeline: ['renajud'],
    ativa: true,
  },
  {
    id: 'arisp',
    nome: 'ARISP / ONR',
    politica: 'prazo_dias',
    prazoDias: 365,
    termosPeticao: ['arisp', 'onr', 'srei', 'registro de imoveis'],
    termosTimeline: ['arisp', 'onr', 'srei', 'registro de imoveis'],
    ativa: true,
  },
  {
    id: 'ccs',
    nome: 'CCS',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['ccs', 'cadastro de clientes do sistema financeiro'],
    termosTimeline: ['ccs', 'cadastro de clientes do sistema financeiro'],
    ativa: true,
  },
  {
    id: 'censec',
    nome: 'CENSEC',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['censec', 'central notarial'],
    termosTimeline: ['censec', 'central notarial'],
    ativa: true,
  },
  {
    id: 'crcjud',
    nome: 'CRCJUD / SERPJUD',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['crcjud', 'crc-jud', 'crc jud', 'serpjud', 'serp-jud'],
    termosTimeline: ['crcjud', 'crc-jud', 'crc jud', 'serpjud', 'serp-jud'],
    ativa: true,
  },
  {
    id: 'sniper',
    nome: 'SNIPER',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['sniper'],
    termosTimeline: ['sniper'],
    ativa: true,
  },
  {
    id: 'cnib',
    nome: 'CNIB',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['cnib', 'indisponibilidade de bens'],
    termosTimeline: ['cnib', 'indisponibilidade de bens', 'indisponibilidade geral de bens', 'indisp'],
    ativa: true,
  },
  {
    id: 'serasajud',
    nome: 'SERASAJUD',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['serasajud', 'serasa'],
    termosTimeline: ['serasajud', 'serasa', 'apjur'],
    ativa: true,
  },
  {
    id: 'prevjud',
    nome: 'PREVJUD',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['prevjud'],
    termosTimeline: ['prevjud', 'dossie_extrato_cnis', 'dossie extrato cnis', 'extrato cnis'],
    ativa: true,
  },
  {
    id: 'cnseg',
    nome: 'CNSEG',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['cnseg'],
    termosTimeline: ['cnseg'],
    ativa: true,
  },
  {
    id: 'infoseg',
    nome: 'INFOSEG',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['infoseg'],
    termosTimeline: ['infoseg'],
    ativa: true,
  },
  {
    id: 'siscoaf',
    nome: 'SISCOAF / COAF',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['siscoaf', 'coaf'],
    termosTimeline: ['siscoaf', 'coaf'],
    ativa: true,
  },
  {
    id: 'simba',
    nome: 'SIMBA',
    politica: 'unica_vez',
    prazoDias: null,
    termosPeticao: ['simba'],
    termosTimeline: ['simba'],
    ativa: true,
  },
];

function clonarConfigPadrao(): ConfigPesquisaMonitorada[] {
  return CONFIG_PESQUISAS_PADRAO.map((c) => ({
    ...c,
    termosPeticao: [...c.termosPeticao],
    termosTimeline: [...c.termosTimeline],
  }));
}

function sanitizarConfigItem(raw: unknown): ConfigPesquisaMonitorada | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = String(o.id ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_');
  if (!id) return null;
  const nome = String(o.nome ?? id.toUpperCase()).trim() || id.toUpperCase();
  const politica: PoliticaPrazoPesquisa = o.politica === 'prazo_dias' ? 'prazo_dias' : 'unica_vez';
  const prazoNum = Number(o.prazoDias);
  const prazoDias =
    politica === 'prazo_dias' && Number.isFinite(prazoNum) && prazoNum > 0
      ? Math.round(prazoNum)
      : politica === 'prazo_dias'
        ? 365
        : null;
  const toList = (v: unknown): string[] => {
    if (Array.isArray(v)) {
      return v.map((x) => String(x ?? '').trim()).filter(Boolean);
    }
    if (typeof v === 'string') {
      return v
        .split(/[;\n,]+/)
        .map((x) => x.trim())
        .filter(Boolean);
    }
    return [];
  };
  const termosPeticao = toList(o.termosPeticao);
  const termosTimeline = toList(o.termosTimeline);
  return {
    id,
    nome,
    politica,
    prazoDias,
    termosPeticao: termosPeticao.length ? termosPeticao : [id],
    termosTimeline: termosTimeline.length ? termosTimeline : [id],
    ativa: o.ativa !== false,
  };
}

export function carregarConfigPesquisas(): ConfigPesquisaMonitorada[] {
  try {
    if (typeof localStorage === 'undefined') return clonarConfigPadrao();
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG_PESQUISAS);
    if (!raw) return clonarConfigPadrao();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return clonarConfigPadrao();
    const limpos = parsed
      .map(sanitizarConfigItem)
      .filter((x): x is ConfigPesquisaMonitorada => x !== null);
    return limpos.length ? limpos : clonarConfigPadrao();
  } catch {
    return clonarConfigPadrao();
  }
}

export function salvarConfigPesquisas(lista: ConfigPesquisaMonitorada[]): ConfigPesquisaMonitorada[] {
  const limpos = lista
    .map(sanitizarConfigItem)
    .filter((x): x is ConfigPesquisaMonitorada => x !== null);
  const final = limpos.length ? limpos : clonarConfigPadrao();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_CONFIG_PESQUISAS, JSON.stringify(final));
    }
  } catch {
    // ignore storage errors
  }
  return final;
}

export function resetarConfigPesquisas(): ConfigPesquisaMonitorada[] {
  const padrao = clonarConfigPadrao();
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_CONFIG_PESQUISAS);
    }
  } catch {
    // ignore
  }
  return padrao;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compilarTermoRegex(termo: string): RegExp | null {
  const norm = normalizarTexto(termo).trim();
  if (!norm) return null;
  try {
    const escaped = escapeRegex(norm).replace(/\s+/g, '\\s+');
    return new RegExp(`\\b${escaped}\\b`, 'g');
  } catch {
    return null;
  }
}

function extrairDataIsoBr(raw: unknown): { dataIso: string; dataBr: string } {
  const s = String(raw ?? '').trim();
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    return {
      dataIso: `${m[1]}-${m[2]}-${m[3]}`,
      dataBr: `${m[3]}/${m[2]}/${m[1]}`,
    };
  }
  const m2 = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  if (m2) {
    return {
      dataIso: `${m2[3]}-${m2[2]}-${m2[1]}`,
      dataBr: `${m2[1]}/${m2[2]}/${m2[3]}`,
    };
  }
  return { dataIso: '', dataBr: '' };
}

function diasEntre(dataIso: string, hoje = new Date()): number | null {
  if (!dataIso || dataIso.length < 10) return null;
  const dt = new Date(`${dataIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return null;
  const ref = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
  return Math.max(0, Math.floor((ref.getTime() - dt.getTime()) / 86_400_000));
}

function ehCertidaoDevolucaoPesquisa(doc: TimelineApiDocPesquisa): boolean {
  const titulo = normalizarTexto(doc.titulo);
  const desc = normalizarTexto(`${doc.nomeDocumento ?? ''} ${doc.descricao ?? ''}`);
  const low = `${titulo} ${desc}`.trim();
  if (RE_EXPEDICAO_OU_FALHA.test(low)) return false;
  if (
    low.includes('devolucao de ordem') ||
    low.includes('devolucao de pesquisa') ||
    low.includes('ordem de pesquisa') ||
    low.includes('pesquisa patrimonial') ||
    low.includes('certidao de devolucao') ||
    low.includes('certidao de oficial') ||
    low.includes('oficial de justica') ||
    /\bargos\b/.test(low)
  ) {
    return true;
  }
  return false;
}

function registrarOcorrenciaMaisRecente(
  mapa: Record<string, OcorrenciaPesquisaTimeline>,
  oc: OcorrenciaPesquisaTimeline,
): void {
  const prev = mapa[oc.pesquisaId];
  if (!prev) {
    mapa[oc.pesquisaId] = oc;
    return;
  }
  if (oc.dataIso > prev.dataIso) {
    mapa[oc.pesquisaId] = oc;
  } else if (oc.dataIso === prev.dataIso) {
    if (oc.ehCertidaoPesquisa && !prev.ehCertidaoPesquisa) {
      mapa[oc.pesquisaId] = oc;
    } else if (!prev.ehCertidaoPesquisa && oc.isAnexo && !prev.isAnexo) {
      mapa[oc.pesquisaId] = oc;
    }
  }
}

function casarPesquisasEmTexto(
  textoNorm: string,
  config: readonly ConfigPesquisaMonitorada[],
): ConfigPesquisaMonitorada[] {
  if (!textoNorm) return [];
  const achadas: ConfigPesquisaMonitorada[] = [];
  for (const cfg of config) {
    if (!cfg.ativa) continue;
    const bateu = cfg.termosTimeline.some((termo) => {
      const rx = compilarTermoRegex(termo);
      return rx ? rx.test(textoNorm) : false;
    });
    if (bateu) achadas.push(cfg);
  }
  return achadas;
}

export async function lerTextoDocumentoSimples(
  idProcesso: number,
  idDoc: string,
  client: PjeApiClient,
): Promise<string> {
  try {
    const resHtml = await client.request<unknown>(
      `/pje-comum-api/api/processos/id/${idProcesso}/documentos/id/${idDoc}/html`,
    );
    const d = resHtml.data;
    if (typeof d === 'string' && d.trim()) return d;
    if (d && typeof d === 'object') {
      const o = d as Record<string, unknown>;
      for (const k of ['modeloDocumento', 'html', 'conteudo', 'texto']) {
        if (typeof o[k] === 'string' && String(o[k]).trim()) {
          return String(o[k]);
        }
      }
    }
  } catch {
    // tenta leitor completo PDF/HTML
  }
  try {
    const lido = await lerConteudoDocumentoPjeApi(idProcesso, idDoc, {
      client,
      maxPaginas: 4,
    });
    if (lido.texto && lido.texto.trim()) {
      return lido.texto;
    }
  } catch {
    // ignore
  }
  return '';
}

export interface AuditarPesquisasOptions {
  config?: readonly ConfigPesquisaMonitorada[];
  timeline?: readonly TimelineApiDocPesquisa[];
  lerTextoDocumento?: (idDoc: string) => Promise<string>;
  maxCertidoesLer?: number;
  maxDespachosRelatorio?: number;
  client?: PjeApiClient;
}

const RE_INSTAURACAO_IDPJ =
  /\b(?:defiro\s+a\s+instauracao\s+do\s+incidente\s+de\s+desconsideracao|instauracao\s+do\s+incidente\s+de\s+desconsideracao\s+da\s+personalidade|instauro\s+o\s+incidente\s+de\s+desconsideracao|instauracao\s+d[eo]\s+idpj|(?:idpj|desconsideracao\s+da\s+personalidade)[^.\n]{0,180}suspendendo\s+o\s+feito|art\.?\s*855[\-\s]*a,\s*§?\s*2[ºo°]?\s+da\s+clt)\b/;
const RE_SENTENCA_IDPJ_CONTEUDO =
  /\b(?:incidente\s+de\s+desconsideracao|desconsideracao\s+da\s+personalidade|idpj|julgo\s+(?:procedente|improcedente|parcialmente\s+procedente)\s+o\s+incidente)\b/;
const RE_TRANSITO_JULGADO = /\btransito\s+em\s+julgado\b/;
const RE_MOV_JULG_IDPJ =
  /\b(?:julgad[oa]s?\s+(?:procedente|improcedente)|procedencia|improcedencia|extint[oa])\b.{0,160}\b(?:incidente\s+de\s+desconsideracao|desconsideracao\s+da\s+personalidade|idpj)\b|\b(?:incidente\s+de\s+desconsideracao|desconsideracao\s+da\s+personalidade|idpj)\b.{0,160}\b(?:julgad[oa]s?\s+(?:procedente|improcedente)|procedencia|improcedencia)\b/;
const QUANT_VEIC_OPT =
  '(?:(?:todos\\s+os|referidos?|citados?|mencionados?|indicados?|supracitados?|' +
  'dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|' +
  'dezesseis|dezessete|dezoito|dezenove|vinte|\\d{1,3})\\s+)?';
const RE_PLACA_VEICULO = /\b([A-Z]{3}-?[0-9][A-Z0-9][0-9]{2})\b/g;
const RE_PEDIDO_PENHORA_VEICULO = new RegExp(
  `\\b(?:penhora(?:,\\s*avaliacao(?:\\s+e\\s+remocao)?)?\\s+d[eo]s?\\s+${QUANT_VEIC_OPT}veiculos?` +
    `|penhorar(?:,\\s*avaliar(?:\\s+e\\s+(?:nomear\\s+depositario|remover))?)?\\s+(?:d[eo]s?\\s+|os?\\s+)?${QUANT_VEIC_OPT}veiculos?` +
    `|penhora\\s+sobre\\s+(?:os?\\s+)?${QUANT_VEIC_OPT}veiculos?` +
    `|penhora\\s+(?:dos?\\s+)?direitos.{0,45}sobre\\s+(?:os?\\s+)?${QUANT_VEIC_OPT}veiculos?` +
    `|mandado\\s+de\\s+penhora.{0,60}veiculos?` +
    `|restricao\\s+de\\s+circulacao` +
    `|restricao\\s+total\\s+(?:sobre|no|nos)\\s+(?:o\\s+|os\\s+)?${QUANT_VEIC_OPT}veiculos?` +
    `|penhora\\s+d[eo]\\s+veiculo` +
    `|remocao\\s+d[eo]s?\\s+${QUANT_VEIC_OPT}veiculos?)\\b`,
);
const RE_RENAJUD_CONSTRICAO_CONCRETA = new RegExp(
  `\\b(?:restricao\\s+de\\s+circulacao|restricao\\s+total|restricao\\s+de\\s+transferencia` +
    `|bloqueio\\s+de\\s+circulacao|veiculos?\\s+de\\s+placas?|placa\\s+[a-z]{3}-?[0-9][a-z0-9][0-9]{2}` +
    `|ambos\\s+os\\s+veiculos` +
    `|penhora(?:,\\s*avaliacao(?:\\s+e\\s+remocao)?)?\\s+d[eo]s?\\s+${QUANT_VEIC_OPT}veiculos?` +
    `|veiculos?\\s+indicados?\\s+na\\s+pesquisa\\s+renajud)\\b`,
);
const RE_ARISP_PENHORA_CONCRETA =
  /\b(?:penhora\s+d[eo]s?\s+(?:direitos\s+aquisitivos|imoveis|imovel|apartamentos?|terrenos?|matriculas?)[^.;\n]{0,80}(?:indicad[oa]s?\s+na\s+pesquisa\s+arisp|pesquisa\s+arisp|arisp\s+(?:de\s+)?id)|imoveis?\s+indicados?\s+na\s+pesquisa\s+arisp)\b/;
const RE_INFOJUD_REFERENCIA_EXISTENTE =
  /\b(?:(?:com\s+fundamento|com\s+base|conforme|segundo)\s+nos?\s+dados\s+d[ao]\s+(?:e-?financeira|infojud)|(?:dados|extrato|informacoes)\s+d[ao]\s+(?:e-?financeira|infojud)\s+(?:de\s+)?id)\b/;
const NUMEROS_EXTENSO_VEIC: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3,
  quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15,
  dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20,
  trinta: 30, quarenta: 40, cinquenta: 50,
};
const RE_QTD_VEIC_NUM = /\b(\d{1,3})\s*(?:\([^)]{1,25}\)\s*)?(?:veiculos?|automoveis?|carros?)\b/g;
const RE_QTD_VEIC_EXT = new RegExp(
  `\\b(${Object.keys(NUMEROS_EXTENSO_VEIC).join('|')})\\s+(?:veiculos?|automoveis?|carros?)\\b`,
  'g',
);
const RE_PEDIDO_PENHORA_IMOVEL =
  /\b(?:penhora\s+d[eo]s?\s+(?:direitos\s+aquisitivos|imovel|imoveis|apartamento|fracao\s+ideal|terreno)|penhora\s+(?:sobre|do)\s+(?:o\s+)?(?:imovel|apartamento|bem\s+imovel)|averbacao\s+da\s+penhora\s+na\s+(?:referida\s+)?matricula)\b/;
const PREFIXOS_NAO_PLACA = new Set([
  'OAB', 'CPF', 'CEP', 'ART', 'CID', 'CNJ', 'TRT', 'TST', 'CPC', 'CLT', 'IDP', 'PJE', 'TRF', 'STJ', 'STF',
]);
const MAPA_GIGS_PESQUISA: Record<string, string> = {
  sisbajud: 'xs teimosinha',
  infojud: 'xs infojud',
  renajud: 'xs renajud',
  arisp: 'xs arisp',
  cnib: 'xs cnib',
  serasajud: 'xs serasajud',
  ccs: 'xs ccs',
  censec: 'xs censec',
  crcjud: 'xs serp',
  sniper: 'xs sniper',
  penhora_veiculo: 'xs penhora veiculo',
};
export const PESQUISAS_SIGILOSAS = new Set(['sisbajud', 'sniper', 'infojud']);

export function extrairPedidoPenhoraVeiculo(textoPeticao: string): { pede: boolean; placas: string[] } {
  if (!textoPeticao) return { pede: false, placas: [] };
  const bloco = extrairBlocoPedidos(textoPeticao);
  if (!RE_PEDIDO_PENHORA_VEICULO.test(bloco)) {
    return { pede: false, placas: [] };
  }
  const placas: string[] = [];
  const vistas = new Set<string>();
  const rx = new RegExp(RE_PLACA_VEICULO.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = rx.exec(textoPeticao)) !== null) {
    const raw = m[1]!.toUpperCase().replace(/-/g, '');
    if (PREFIXOS_NAO_PLACA.has(raw.slice(0, 3))) continue;
    const antesCurto = normalizarTexto(textoPeticao.slice(Math.max(0, m.index - 25), m.index));
    if (antesCurto.includes('placa anterior') || antesCurto.includes('placa antiga')) continue;
    const ini = Math.max(0, m.index - 180);
    const fim = Math.min(textoPeticao.length, m.index + m[0].length + 180);
    const ctx = normalizarTexto(textoPeticao.slice(ini, fim));
    const temCtx = [
      'placa', 'veiculo', 'renajud', 'chassi', 'ford', 'kia', 'fiat', 'honda',
      'toyota', 'volkswagen', 'chevrolet', 'hyundai', 'renault', 'circulacao', 'transferencia', 'penhora',
    ].some((k) => ctx.includes(k));
    if (!temCtx) continue;
    if (!vistas.has(raw)) {
      vistas.add(raw);
      placas.push(raw);
    }
  }
  return { pede: true, placas };
}

export function extrairQtdVeiculosPenhora(textoPeticao: string, placas: readonly string[] = []): number {
  let maior = placas.filter((p) => String(p ?? '').trim()).length;
  if (!textoPeticao) return maior;
  const textoNorm = normalizarTexto(textoPeticao);
  const bloco = extrairBlocoPedidos(textoPeticao);
  for (const alvo of [bloco, textoNorm]) {
    let achouNoAlvo = false;
    const rxNum = new RegExp(RE_QTD_VEIC_NUM.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = rxNum.exec(alvo)) !== null) {
      const v = Number.parseInt(m[1]!, 10);
      if (Number.isFinite(v) && v > 0 && v <= 200) {
        if (v > maior) maior = v;
        achouNoAlvo = true;
      }
    }
    const rxExt = new RegExp(RE_QTD_VEIC_EXT.source, 'g');
    while ((m = rxExt.exec(alvo)) !== null) {
      const v = NUMEROS_EXTENSO_VEIC[m[1]!] ?? 0;
      if (v > 0) {
        if (v > maior) maior = v;
        achouNoAlvo = true;
      }
    }
    if (achouNoAlvo) break;
  }
  return maior;
}

export function pedePenhoraImovelTexto(textoPeticao: string): boolean {
  if (!textoPeticao) return false;
  const bloco = extrairBlocoPedidos(textoPeticao);
  return RE_PEDIDO_PENHORA_IMOVEL.test(bloco);
}

export interface ExpedienteApiResumo {
  id?: number | string;
  idDocumento?: number | string;
  idDocumentoExpediente?: number | string;
  cancelado?: boolean;
  fechado?: boolean;
  prazoVencido?: boolean;
  dataPrazoLegal?: string;
  prazoLegal?: string;
  dataFinalPrazo?: string;
  dataPrazo?: string;
  dataCriacao?: string;
  dataExpedicao?: string;
  data?: string;
}

export interface ResultadoVerificacaoIdpjSusp {
  suspende: boolean;
  motivo: string;
  idDecisaoIdpj?: string;
  idSentencaIdpj?: string;
}

function expedienteVencidoOuFechado(exp: ExpedienteApiResumo, hojeIso: string): boolean {
  if (!exp || typeof exp !== 'object') return false;
  if (exp.fechado === true || exp.prazoVencido === true) return true;
  if (exp.prazoVencido === false) return false;
  for (const val of [exp.dataPrazoLegal, exp.prazoLegal, exp.dataFinalPrazo, exp.dataPrazo]) {
    const s = String(val ?? '').trim();
    if (s.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(s)) {
      return s.slice(0, 10) < hojeIso;
    }
  }
  return false;
}

export interface VerificarIdpjSuspOptions {
  timeline?: readonly TimelineApiDocPesquisa[];
  expedientes?: readonly ExpedienteApiResumo[];
  lerTextoDocumento?: (idDoc: string) => Promise<string>;
  maxAtosLer?: number;
  hoje?: Date;
  client?: PjeApiClient;
}

export async function verificarIdpjSuspendeExecucao(
  idProcesso: number,
  opts: VerificarIdpjSuspOptions = {},
): Promise<ResultadoVerificacaoIdpjSusp> {
  const client = opts.client ?? pjeClientPadrao;
  const maxAtosLer = opts.maxAtosLer ?? 8;
  const lerDoc =
    opts.lerTextoDocumento ?? ((idDoc: string) => lerTextoDocumentoSimples(idProcesso, idDoc, client));

  let tl: readonly TimelineApiDocPesquisa[] = opts.timeline ?? [];
  let tlTemMovimentos = Boolean(opts.timeline);
  if (!opts.timeline) {
    try {
      // Usa timeline leve (sem movimentos, já cacheada pela leitura das petições) primeiro;
      // só busca movimentos (mais lento em processos antigos) se de fato houver decisão instaurando IDPJ.
      const raw = await obterTimelineCacheada(
        idProcesso,
        { buscarMovimentos: false, buscarDocumentos: true, somenteDocumentosAssinados: false },
        client,
      );
      tl = raw as unknown as TimelineApiDocPesquisa[];
    } catch {
      return { suspende: false, motivo: '' };
    }
  }
  if (!tl.length) return { suspende: false, motivo: '' };

  const chaveOrd = (doc: TimelineApiDocPesquisa): { iso: string; numId: number } => {
    const { dataIso } = extrairDataIsoBr(doc.data || doc.dataInclusao || doc.atualizadoEm);
    const n = Number(doc.id ?? 0);
    return { iso: dataIso || '', numId: Number.isFinite(n) ? n : 0 };
  };
  const cmpDesc = (a: TimelineApiDocPesquisa, b: TimelineApiDocPesquisa): number => {
    const ca = chaveOrd(a);
    const cb = chaveOrd(b);
    const c = cb.iso.localeCompare(ca.iso);
    return c !== 0 ? c : cb.numId - ca.numId;
  };
  const ehPosterior = (a: TimelineApiDocPesquisa, b: TimelineApiDocPesquisa): boolean => {
    const ca = chaveOrd(a);
    const cb = chaveOrd(b);
    if (ca.iso !== cb.iso) return ca.iso > cb.iso;
    return ca.numId > cb.numId;
  };

  const atosJudiciais: TimelineApiDocPesquisa[] = [];
  const certidoesTransito: TimelineApiDocPesquisa[] = [];
  const movsJulgamentoIdpj: TimelineApiDocPesquisa[] = [];
  const coletarMarcadoresTl = (lista: readonly TimelineApiDocPesquisa[]) => {
    for (const doc of lista) {
      if (!doc || typeof doc !== 'object') continue;
      const tipoNorm = normalizarTexto(doc.tipo || doc.tipoDocumento || '');
      const titNorm = normalizarTexto(`${doc.titulo || ''} ${doc.descricao || ''}`);
      const rotulo = `${tipoNorm} ${titNorm}`;
      if (RE_TRANSITO_JULGADO.test(rotulo)) {
        certidoesTransito.push(doc);
      }
      if (RE_MOV_JULG_IDPJ.test(rotulo)) {
        movsJulgamentoIdpj.push(doc);
      }
    }
  };
  for (const doc of tl) {
    if (!doc || typeof doc !== 'object') continue;
    const tipoNorm = normalizarTexto(doc.tipo || doc.tipoDocumento || '');
    const uid = String(doc.idUnicoDocumento ?? '').trim();
    if (!uid) continue;
    if (tipoNorm.includes('decisao') || tipoNorm.includes('sentenca') || tipoNorm.includes('despacho')) {
      atosJudiciais.push(doc);
    }
  }
  coletarMarcadoresTl(tl);
  atosJudiciais.sort(cmpDesc);

  const candidatosLer: Array<{ doc: TimelineApiDocPesquisa; tipoNorm: string; idDoc: string }> = [];
  for (const doc of atosJudiciais) {
    if (candidatosLer.length >= maxAtosLer) break;
    const tipoNorm = normalizarTexto(doc.tipo || doc.tipoDocumento || '');
    const idDoc = String(doc.id ?? '').trim();
    if (!idDoc) continue;
    if (tipoNorm.includes('despacho')) {
      const titNorm = normalizarTexto(doc.titulo || '');
      if (!titNorm.includes('idpj') && !titNorm.includes('desconsideracao')) continue;
    }
    candidatosLer.push({ doc, tipoNorm, idDoc });
  }

  const textosAtos = await Promise.all(
    candidatosLer.map(async (item) => {
      try {
        return await lerDoc(item.idDoc);
      } catch {
        return '';
      }
    }),
  );

  let decisaoIdpj: TimelineApiDocPesquisa | null = null;
  let sentencaIdpj: TimelineApiDocPesquisa | null = null;

  for (let i = 0; i < candidatosLer.length; i++) {
    const { doc, tipoNorm } = candidatosLer[i]!;
    const txt = textosAtos[i] ?? '';
    if (!txt) continue;
    const txtNorm = normalizarTexto(txt.replace(/<[^>]+>/g, ' '));
    if (tipoNorm.includes('sentenca') && RE_SENTENCA_IDPJ_CONTEUDO.test(txtNorm)) {
      if (!sentencaIdpj) sentencaIdpj = doc;
      continue;
    }
    if (RE_INSTAURACAO_IDPJ.test(txtNorm)) {
      decisaoIdpj = doc;
      break;
    }
  }

  if (!decisaoIdpj) return { suspende: false, motivo: '' };

  // Só agora (quando há IDPJ real) busca movimentos na timeline se ainda não foram carregados
  if (!tlTemMovimentos) {
    try {
      const rawMov = await obterTimelineCacheada(
        idProcesso,
        { buscarMovimentos: true, buscarDocumentos: true, somenteDocumentosAssinados: false },
        client,
      );
      tlTemMovimentos = true;
      coletarMarcadoresTl(rawMov as unknown as TimelineApiDocPesquisa[]);
    } catch {
      // segue com o que já tem na timeline de documentos
    }
  }
  movsJulgamentoIdpj.sort(cmpDesc);

  const uidDec = String(decisaoIdpj.idUnicoDocumento || decisaoIdpj.id || '').trim();
  const chaveDec = chaveOrd(decisaoIdpj);
  const movJulgPost =
    movsJulgamentoIdpj.find((m) => chaveOrd(m).iso >= chaveDec.iso && ehPosterior(m, decisaoIdpj!)) ?? null;
  const sentPost = sentencaIdpj && ehPosterior(sentencaIdpj, decisaoIdpj) ? sentencaIdpj : null;

  if (!sentPost && !movJulgPost) {
    return {
      suspende: true,
      motivo: `IDPJ instaurado na decisão ID ${uidDec} ainda sem sentença de julgamento`,
      idDecisaoIdpj: uidDec,
    };
  }

  const refJulg = (sentPost ?? movJulgPost)!;
  let chaveJulg = chaveOrd(refJulg);
  if (movJulgPost && chaveOrd(movJulgPost).iso > chaveJulg.iso) {
    chaveJulg = chaveOrd(movJulgPost);
  }

  const idSent = sentPost ? String(sentPost.id ?? '').trim() : '';
  const uidSent = String((sentPost ?? refJulg).idUnicoDocumento || idSent || refJulg.id || '').trim();
  if (
    certidoesTransito.some((c) => {
      const cc = chaveOrd(c);
      return cc.iso !== chaveJulg.iso ? cc.iso > chaveJulg.iso : cc.numId > chaveJulg.numId;
    })
  ) {
    return { suspende: false, motivo: '' };
  }

  const hoje = opts.hoje ?? new Date();
  const hojeIso = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, '0')}-${String(hoje.getUTCDate()).padStart(2, '0')}`;
  const diasDesdeJulg = chaveJulg.iso ? diasEntre(chaveJulg.iso, hoje) : null;

  let expsRaw: readonly ExpedienteApiResumo[] = opts.expedientes ?? [];
  if (!opts.expedientes) {
    try {
      const res = await client.request<ExpedienteApiResumo[]>(
        `/pje-comum-api/api/processos/id/${idProcesso}/expedientes`,
      );
      expsRaw = Array.isArray(res.data) ? res.data : [];
    } catch {
      expsRaw = [];
    }
  }

  const expsAtivos = expsRaw.filter((e) => e && typeof e === 'object' && !e.cancelado);
  const expsSentDiretos = idSent
    ? expsAtivos.filter((e) => String(e.idDocumento ?? e.idDocumentoExpediente ?? '').trim() === idSent)
    : [];

  if (expsSentDiretos.length > 0) {
    if (!expsSentDiretos.every((e) => expedienteVencidoOuFechado(e, hojeIso))) {
      return {
        suspende: true,
        motivo: `Prazo da sentença de IDPJ ID ${uidSent} ainda em curso`,
        idDecisaoIdpj: uidDec,
        idSentencaIdpj: uidSent,
      };
    }
    return { suspende: false, motivo: '' };
  }

  // Sem expediente vinculado diretamente ao ID da sentença:
  // Se o julgamento (sentença/movimento de procedência/improcedência) ocorreu há > 30 dias -> NUNCA acusa prazo em aberto!
  if (diasDesdeJulg !== null && diasDesdeJulg > 30) {
    return { suspende: false, motivo: '' };
  }

  // Julgamento recente (<= 30d): aceita apenas expedientes criados numa janela de 0..15 dias após o julgamento
  const expsJanela: ExpedienteApiResumo[] = [];
  if (chaveJulg.iso) {
    const dtJulg = new Date(`${chaveJulg.iso.slice(0, 10)}T00:00:00Z`).getTime();
    for (const e of expsAtivos) {
      const eIso = extrairDataIsoBr(e.dataCriacao || e.dataExpedicao || e.data).dataIso;
      if (!eIso || eIso < chaveJulg.iso) continue;
      const dtExp = new Date(`${eIso.slice(0, 10)}T00:00:00Z`).getTime();
      const deltaExp = Math.floor((dtExp - dtJulg) / 86_400_000);
      if (deltaExp >= 0 && deltaExp <= 15) {
        expsJanela.push(e);
      }
    }
  }

  if (expsJanela.length > 0) {
    if (!expsJanela.every((e) => expedienteVencidoOuFechado(e, hojeIso))) {
      return {
        suspende: true,
        motivo: `Prazo da sentença de IDPJ ID ${uidSent} ainda em curso`,
        idDecisaoIdpj: uidDec,
        idSentencaIdpj: uidSent,
      };
    }
    return { suspende: false, motivo: '' };
  }

  if (diasDesdeJulg !== null && diasDesdeJulg <= 15) {
    return {
      suspende: true,
      motivo: `Sentença de IDPJ ID ${uidSent} recente (${diasDesdeJulg}d) ainda sem expediente vencido`,
      idDecisaoIdpj: uidDec,
      idSentencaIdpj: uidSent,
    };
  }

  return { suspende: false, motivo: '' };
}

export async function auditarPesquisasTimeline(
  idProcesso: number,
  opts: AuditarPesquisasOptions = {},
): Promise<ResultadoAuditoriaTimeline> {
  const client = opts.client ?? pjeClientPadrao;
  const config = opts.config ?? carregarConfigPesquisas();
  const maxCertidoes = opts.maxCertidoesLer ?? 4;
  const maxDespachos = opts.maxDespachosRelatorio ?? 5;
  const lerDoc =
    opts.lerTextoDocumento ?? ((idDoc: string) => lerTextoDocumentoSimples(idProcesso, idDoc, client));

  let tl: readonly TimelineApiDocPesquisa[] = opts.timeline ?? [];
  if (!opts.timeline) {
    try {
      const raw = await obterTimelineCacheada(
        idProcesso,
        { buscarMovimentos: false, buscarDocumentos: true, somenteDocumentosAssinados: false },
        client,
      );
      tl = raw as unknown as TimelineApiDocPesquisa[];
    } catch {
      return { ocorrenciasPorPesquisa: {}, relatorioAnterior: null };
    }
  }
  if (!tl.length) {
    return { ocorrenciasPorPesquisa: {}, relatorioAnterior: null };
  }

  const mapa: Record<string, OcorrenciaPesquisaTimeline> = {};
  const certidoesParaLer: Array<{ dataIso: string; doc: TimelineApiDocPesquisa }> = [];
  const despachosCandidatos: TimelineApiDocPesquisa[] = [];

  for (const doc of tl) {
    if (!doc || typeof doc !== 'object') continue;
    const uid = String(doc.idUnicoDocumento ?? '').trim();
    const idDoc = String(doc.id ?? '').trim();
    const tipoNorm = normalizarTexto(doc.tipo || doc.tipoDocumento || '');
    const tituloRaw = String(doc.titulo ?? '').trim();
    const tituloNorm = normalizarTexto(tituloRaw);
    const descNorm = normalizarTexto(`${doc.nomeDocumento ?? ''} ${doc.descricao ?? ''}`);
    const poloNorm = normalizarTexto(doc.tipoPolo || doc.polo || '');
    const papelNorm = normalizarTexto(doc.papelUsuarioDocumento || '');
    const { dataIso, dataBr } = extrairDataIsoBr(doc.data || doc.dataInclusao || doc.atualizadoEm);

    // 1) Despachos/decisões assinados (para detectar relatório anterior tagueado)
    if (uid && dataIso && (tipoNorm.includes('despacho') || tipoNorm.includes('decisao'))) {
      despachosCandidatos.push(doc);
      continue;
    }

    // 2) Ignora petições das partes / advogados
    if (poloNorm === 'ativo' || poloNorm === 'passivo' || papelNorm === 'advogado') {
      continue;
    }

    const low = `${tipoNorm} ${tituloNorm} ${descNorm}`.trim();

    // 3) Anexos (ex.: Restrição no SERASAJUD, CNIB, SISBAJUD, DOSSIE_Extrato_CNIS)
    const ehCertPesqPai = Boolean(uid && ehCertidaoDevolucaoPesquisa(doc));
    const anexos = Array.isArray(doc.anexos) ? doc.anexos : [];
    for (const ax of anexos) {
      if (!ax || typeof ax !== 'object') continue;
      const axTit = String(ax.titulo || ax.nomeDocumento || '').trim();
      const axNorm = normalizarTexto(`${axTit} ${ax.descricao ?? ''}`);
      if (!axNorm || RE_EXPEDICAO_OU_FALHA.test(axNorm)) continue;
      // Quando o documento pai é certidão de pesquisa/devolução, usa o ID e data da certidão pai para agrupar no relatório
      const axUid = ehCertPesqPai ? uid : String(ax.idUnicoDocumento || uid || idDoc).trim();
      const axId = ehCertPesqPai ? idDoc : String(ax.id || idDoc).trim();
      const axDt = extrairDataIsoBr(ax.data || ax.atualizadoEm || dataIso);
      const ocIso = ehCertPesqPai ? dataIso || axDt.dataIso : axDt.dataIso || dataIso;
      const ocBr = ehCertPesqPai ? dataBr || axDt.dataBr : axDt.dataBr || dataBr;
      for (const cfg of casarPesquisasEmTexto(axNorm, config)) {
        registrarOcorrenciaMaisRecente(mapa, {
          pesquisaId: cfg.id,
          pesquisaNome: cfg.nome,
          idUnico: axUid,
          idDoc: axId,
          dataIso: ocIso,
          dataBr: ocBr,
          titulo: ehCertPesqPai ? tituloRaw : axTit || tituloRaw,
          isAnexo: true,
          ehCertidaoPesquisa: ehCertPesqPai,
        });
      }
    }

    // 4) Ignora certidões de expedição ou impossibilidade/problemas técnicos
    if (RE_EXPEDICAO_OU_FALHA.test(low)) continue;

    // 5) Match direto no título/descrição do documento principal
    if (uid && dataIso) {
      for (const cfg of casarPesquisasEmTexto(low, config)) {
        registrarOcorrenciaMaisRecente(mapa, {
          pesquisaId: cfg.id,
          pesquisaNome: cfg.nome,
          idUnico: uid,
          idDoc,
          dataIso,
          dataBr,
          titulo: tituloRaw,
          isAnexo: false,
          ehCertidaoPesquisa: ehCertPesqPai,
        });
      }
    }

    // 6) Marca certidões de devolução de ordem de pesquisa / mandado de oficial para leitura de corpo
    if (idDoc && uid && dataIso && ehCertidaoDevolucaoPesquisa(doc)) {
      certidoesParaLer.push({ dataIso, doc });
    }
  }

  certidoesParaLer.sort((a, b) => b.dataIso.localeCompare(a.dataIso));
  const certidoesAlvo = certidoesParaLer.slice(0, maxCertidoes);

  despachosCandidatos.sort((a, b) => {
    const da = extrairDataIsoBr(a.data || a.dataInclusao || a.atualizadoEm).dataIso;
    const db = extrairDataIsoBr(b.data || b.dataInclusao || b.atualizadoEm).dataIso;
    return db.localeCompare(da);
  });
  const despachosAlvo = despachosCandidatos.slice(0, maxDespachos);

  // Lê certidões e últimos despachos em paralelo para evitar latência acumulada em processos antigos
  const [textosCerts, textosDesps] = await Promise.all([
    Promise.all(
      certidoesAlvo.map(async ({ doc }) => {
        const idDoc = String(doc.id ?? '').trim();
        if (!idDoc) return '';
        try {
          return await lerDoc(idDoc);
        } catch {
          return '';
        }
      }),
    ),
    Promise.all(
      despachosAlvo.map(async (doc) => {
        const idDoc = String(doc.id ?? '').trim();
        const uid = String(doc.idUnicoDocumento ?? '').trim();
        if (!idDoc || !uid) return '';
        try {
          return await lerDoc(idDoc);
        } catch {
          return '';
        }
      }),
    ),
  ]);

  for (let i = 0; i < certidoesAlvo.length; i++) {
    const { dataIso, doc } = certidoesAlvo[i]!;
    const txtCert = textosCerts[i] ?? '';
    if (!txtCert) continue;
    const idDoc = String(doc.id ?? '').trim();
    const uid = String(doc.idUnicoDocumento ?? '').trim();
    const { dataBr } = extrairDataIsoBr(dataIso);
    const tituloRaw = String(doc.titulo ?? '').trim();
    const txtNorm = normalizarTexto(txtCert.replace(/<[^>]+>/g, ' '));
    if (normalizarTexto(tituloRaw).includes('oficial de justica')) {
      const temTermoPesq = [
        'ferramentas digitais',
        'pesquisa patrimonial',
        'sisbajud',
        'renajud',
        'infojud',
        'cnib',
        'serasajud',
        'arisp',
      ].some((k) => txtNorm.includes(k));
      if (!temTermoPesq) continue;
    }
    for (const cfg of casarPesquisasEmTexto(txtNorm, config)) {
      registrarOcorrenciaMaisRecente(mapa, {
        pesquisaId: cfg.id,
        pesquisaNome: cfg.nome,
        idUnico: uid,
        idDoc,
        dataIso,
        dataBr,
        titulo: tituloRaw,
        isAnexo: false,
        ehCertidaoPesquisa: true,
      });
    }
  }

  // Detecta relatório anterior tagueado nos últimos despachos/decisões
  let relatorioAnterior: RelatorioAnteriorRef | null = null;
  for (let i = 0; i < despachosAlvo.length; i++) {
    const doc = despachosAlvo[i]!;
    const txtDesp = textosDesps[i] ?? '';
    if (!txtDesp) continue;
    const idDoc = String(doc.id ?? '').trim();
    const uid = String(doc.idUnicoDocumento ?? '').trim();
    const { dataIso, dataBr } = extrairDataIsoBr(doc.data || doc.dataInclusao || doc.atualizadoEm);
    if (RE_RELATORIO_ANTERIOR.test(txtDesp) || RE_RELATORIO_ANTERIOR.test(normalizarTexto(txtDesp.replace(/<[^>]+>/g, ' ')))) {
      relatorioAnterior = { idUnico: uid, idDoc, dataIso, dataBr };
      break;
    }
  }

  return { ocorrenciasPorPesquisa: mapa, relatorioAnterior };
}

export function ehPedidoBloqueioChavePixSisbajud(textoPeticao: string): boolean {
  if (!textoPeticao) return false;
  const bloco = extrairBlocoPedidos(textoPeticao);
  if (!RE_CHAVE_PIX_TEST.test(bloco)) return false;
  if (!bloco.includes('sisbajud') && !bloco.includes('modulo de localizacao') && !bloco.includes('bloqueio')) {
    return false;
  }
  const rx = new RegExp(RE_CHAVE_PIX.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = rx.exec(bloco)) !== null) {
    const ini = Math.max(0, m.index - 220);
    const fim = Math.min(bloco.length, m.index + m[0].length + 220);
    const trecho = bloco.slice(ini, fim);
    if (/\b(?:desbloque\w*|cancel\w*|revog\w*|suspens\w*)\s+(?:de\s+|das?\s+)?chaves?\s+pix\b/.test(trecho)) {
      continue;
    }
    if (RE_PEDIDO_CHAVE_PIX_SISBAJUD.test(trecho)) return true;
  }
  return false;
}

export function temOutrosRequerimentosSemComando(
  textoPeticao: string,
  deferiveis: readonly string[],
  pedidas: readonly string[],
): boolean {
  if (deferiveis.some((pid) => !PESQUISAS_COM_COMANDO_PROPRIO.has(pid))) return true;
  if (pedidas.some((pid) => !PESQUISAS_COM_COMANDO_PROPRIO.has(pid))) return true;
  if (!textoPeticao) return false;
  const bloco = extrairBlocoPedidos(textoPeticao);
  const rx = new RegExp(RE_OUTROS_REQUERIMENTOS.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = rx.exec(bloco)) !== null) {
    const ini = Math.max(0, m.index - 200);
    const fim = Math.min(bloco.length, m.index + m[0].length + 200);
    if (RE_VERBO_PEDIDO_PESQ.test(bloco.slice(ini, fim))) return true;
  }
  return false;
}

function extrairSentencaAoRedor(texto: string, start: number, end: number, maxDist = 200): string {
  const limEsq = Math.max(0, start - maxDist);
  const limDir = Math.min(texto.length, end + maxDist);
  const subEsq = texto.slice(limEsq, start);
  const idxP = subEsq.lastIndexOf('.');
  const idxNl = subEsq.lastIndexOf('\n');
  const maxSep = Math.max(idxP, idxNl);
  const ini = maxSep >= 0 ? limEsq + maxSep + 1 : limEsq;

  const subDir = texto.slice(end, limDir);
  const dirP = subDir.indexOf('.');
  const dirNl = subDir.indexOf('\n');
  const cands = [dirP, dirNl].filter((p) => p >= 0);
  const fim = cands.length > 0 ? end + Math.min(...cands) : limDir;
  return texto.slice(ini, fim);
}

export function extrairPesquisasPedidas(
  textoPeticao: string,
  config: readonly ConfigPesquisaMonitorada[] = carregarConfigPesquisas(),
  opcoes: { modoContextual?: boolean } = {},
): string[] {
  if (!textoPeticao) return [];
  const textoNorm = normalizarTexto(textoPeticao).replace(/\s+/g, ' ').trim();
  const bloco = extrairBlocoPedidos(textoPeticao);

  const varrer = (alvo: string, exigirVerbo: boolean): string[] => {
    const encontradas: string[] = [];
    for (const cfg of config) {
      if (!cfg.ativa) continue;
      let encontrou = false;
      for (const termo of cfg.termosPeticao) {
        const rx = compilarTermoRegex(termo);
        if (!rx) continue;
        let m: RegExpExecArray | null;
        while ((m = rx.exec(alvo)) !== null) {
          const sentenca = extrairSentencaAoRedor(alvo, m.index, m.index + m[0].length, 200);
          if (RE_NEGACAO_PEDIDO_PESQ.test(sentenca)) continue;
          if (RE_MENCAO_DESCRITIVA_BASES_PESQ.test(sentenca)) continue;
          if (cfg.id === 'sisbajud' && RE_CHAVE_PIX_TEST.test(sentenca) && !RE_TEIMOSINHA_EXPLICITA.test(sentenca)) {
            continue;
          }
          if (cfg.id === 'renajud' && RE_RENAJUD_CONSTRICAO_CONCRETA.test(sentenca)) {
            continue;
          }
          if (cfg.id === 'arisp' && RE_ARISP_PENHORA_CONCRETA.test(sentenca)) {
            continue;
          }
          if (cfg.id === 'infojud' && RE_INFOJUD_REFERENCIA_EXISTENTE.test(sentenca)) {
            continue;
          }
          if (!exigirVerbo) {
            encontrou = true;
            break;
          }
          if (cfg.id === 'sisbajud') {
            if (RE_VERBO_PEDIDO_PESQ.test(sentenca)) {
              encontrou = true;
              break;
            }
            continue;
          }
          const ini = Math.max(0, m.index - 220);
          const fim = Math.min(alvo.length, m.index + m[0].length + 220);
          const trecho = alvo.slice(ini, fim);
          if (RE_VERBO_PEDIDO_PESQ.test(trecho)) {
            encontrou = true;
            break;
          }
        }
        if (encontrou) break;
      }
      if (encontrou) encontradas.push(cfg.id);
    }
    return encontradas;
  };

  let pedidas = varrer(bloco, true);
  if (!pedidas.length && opcoes.modoContextual) {
    pedidas = varrer(textoNorm, true);
    if (!pedidas.length) {
      pedidas = varrer(textoNorm, false);
    }
  }
  return pedidas;
}

const ESTILO_P_JUST = 'text-align: justify; text-indent: 2em; margin-bottom: 8px;';
const ESTILO_P_LISTA = 'text-align: justify; margin-left: 2em; margin-bottom: 8px;';

function pJust(conteudo: string): string {
  return `<p style="${ESTILO_P_JUST}">${conteudo}</p>`;
}

function formatarPontosLetras(pontos: readonly string[]): string[] {
  const limpos = pontos.map((p) => p.trim()).filter(Boolean);
  if (limpos.length === 0) return [];
  if (limpos.length === 1) return [pJust(limpos[0]!)];
  return limpos.map((txt, idx) => {
    const letra = idx < 26 ? String.fromCharCode(97 + idx) : String(idx + 1);
    return pJust(`<strong>${letra})</strong> ${txt}`);
  });
}

function formatarLinhasRelatorioPesquisas(ocs: readonly OcorrenciaPesquisaTimeline[]): string[] {
  const grupos: Array<{ idUnico: string; dataBr: string; itens: OcorrenciaPesquisaTimeline[] }> = [];
  const idxPorChave = new Map<string, number>();
  for (const oc of ocs) {
    const idU = oc.idUnico || '';
    const dtB = oc.dataBr || '';
    const chave = `${idU}||${dtB}`;
    const idx = idxPorChave.get(chave);
    if (idx !== undefined) {
      grupos[idx]!.itens.push(oc);
    } else {
      idxPorChave.set(chave, grupos.length);
      grupos.push({ idUnico: idU, dataBr: dtB, itens: [oc] });
    }
  }
  return grupos.map((g, idx) => {
    const nomes = Array.from(new Set(g.itens.map((o) => escapeHtml(o.pesquisaNome)))).join(', ');
    const ehCert = g.itens.some((o) => o.ehCertidaoPesquisa) || g.itens.length > 1;
    if (ehCert) {
      return `${idx + 1}. ${nomes} - certidão ID ${escapeHtml(g.idUnico)} - ${escapeHtml(g.dataBr)}`;
    }
    return `${idx + 1}. ${nomes}, ID ${escapeHtml(g.idUnico)}, ${escapeHtml(g.dataBr)}`;
  });
}

export function gerarHtmlRelatorioPesquisas(
  auditoria: ResultadoAuditoriaTimeline,
  opts: {
    indeferidasUnicaVez?: Array<{ config: ConfigPesquisaMonitorada; ocorrencia: OcorrenciaPesquisaTimeline }>;
    indeferidasPrazo?: Array<{
      config: ConfigPesquisaMonitorada;
      ocorrencia: OcorrenciaPesquisaTimeline;
      diasDecorridos: number;
    }>;
    incluirIndeferimentoParcial?: boolean;
    hoje?: Date;
  } = {},
): { html: string; itensExibidos: OcorrenciaPesquisaTimeline[] } {
  const hoje = opts.hoje ?? new Date();
  const refHoje = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, '0')}-${String(hoje.getUTCDate()).padStart(2, '0')}`;
  const todasOcs = Object.values(auditoria.ocorrenciasPorPesquisa).sort((a, b) => {
    const cmp = (b.dataIso || '').localeCompare(a.dataIso || '');
    return cmp !== 0 ? cmp : a.pesquisaNome.localeCompare(b.pesquisaNome);
  });

  const relAnt = auditoria.relatorioAnterior;
  const partesHtml: string[] = [];
  let itensExibidos: OcorrenciaPesquisaTimeline[] = [];

  if (relAnt) {
    const novas = todasOcs.filter((o) => o.dataIso && relAnt.dataIso && o.dataIso > relAnt.dataIso);
    itensExibidos = novas;
    const attrRef = ` data-pje-relatorio-ref="${escapeHtml(relAnt.idUnico)}"`;
    if (novas.length) {
      const linhas = formatarLinhasRelatorioPesquisas(novas);
      partesHtml.push(
        `<div ${TAG_RELATORIO_ATTR}="1" data-pje-relatorio-modo="complementar"${attrRef} data-pje-relatorio-data="${refHoje}">` +
          `<p style="${ESTILO_P_JUST}">Em complemento ao relatório de pesquisas constante do despacho de ID ${escapeHtml(relAnt.idUnico)} (${escapeHtml(relAnt.dataBr)}), verifico que foram realizadas posteriormente as seguintes pesquisas:</p>` +
          `<p style="${ESTILO_P_LISTA}">${linhas.join(';<br/>')}.</p>` +
          `</div>`,
      );
    } else {
      partesHtml.push(
        `<div ${TAG_RELATORIO_ATTR}="1" data-pje-relatorio-modo="complementar"${attrRef} data-pje-relatorio-data="${refHoje}">` +
          `<p style="${ESTILO_P_JUST}">Conforme relatório de pesquisas já constante do despacho de ID ${escapeHtml(relAnt.idUnico)} (${escapeHtml(relAnt.dataBr)}), não houve novas pesquisas realizadas posteriormente nos autos.</p>` +
          `</div>`,
      );
    }
  } else {
    itensExibidos = todasOcs;
    if (todasOcs.length) {
      const linhas = formatarLinhasRelatorioPesquisas(todasOcs);
      partesHtml.push(
        `<div ${TAG_RELATORIO_ATTR}="1" data-pje-relatorio-modo="completo" data-pje-relatorio-data="${refHoje}">` +
          `<p style="${ESTILO_P_JUST}">Compulsando os autos, verifico que já foram realizadas as seguintes pesquisas:</p>` +
          `<p style="${ESTILO_P_LISTA}">${linhas.join(';<br/>')}.</p>` +
          `</div>`,
      );
    } else {
      partesHtml.push(
        `<div ${TAG_RELATORIO_ATTR}="1" data-pje-relatorio-modo="completo" data-pje-relatorio-data="${refHoje}">` +
          `<p style="${ESTILO_P_JUST}">Compulsando os autos, verifico que ainda não foram realizadas pesquisas patrimoniais anteriores nos autos.</p>` +
          `</div>`,
      );
    }
  }

  if (opts.incluirIndeferimentoParcial) {
    if (opts.indeferidasUnicaVez?.length) {
      const desc = opts.indeferidasUnicaVez
        .map(({ config, ocorrencia }) => `${escapeHtml(config.nome)} (ID ${escapeHtml(ocorrencia.idUnico)}, ${escapeHtml(ocorrencia.dataBr)})`)
        .join(', ');
      partesHtml.push(
        `<p>Indefiro a reiteração de ${desc}, por se tratar de expediente(s) já realizado(s) nos autos, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC.</p>`,
      );
    }
    if (opts.indeferidasPrazo?.length) {
      const desc = opts.indeferidasPrazo
        .map(
          ({ config, ocorrencia }) =>
            `${escapeHtml(config.nome)} (ID ${escapeHtml(ocorrencia.idUnico)}, ${escapeHtml(ocorrencia.dataBr)} — prazo mínimo de ${config.prazoDias} dias)`,
        )
        .join(', ');
      partesHtml.push(
        `<p>Indefiro, por ora, a reiteração de ${desc}, uma vez que realizado(s) há menos do lapso temporal aplicável, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC.</p>`,
      );
    }
  }

  return { html: partesHtml.join('\n'), itensExibidos };
}

const ORDEM_ARGOS: ReadonlyArray<readonly [string, string]> = [
  ['sisbajud', 'SISBAJUD'],
  ['renajud', 'RENAJUD'],
  ['arisp', 'ARISP'],
  ['infojud', 'INFOJUD'],
  ['cnib', 'CNIB'],
  ['serasajud', 'SERASAJUD'],
];

const CLAUSULA_SIGILO_DADOS =
  'juntando-se aos autos os documentos obtidos com visibilidade apenas aos advogados habilitados, ' +
  'ficando, desde já, proibida a sua reprodução, total ou parcial, inclusive para utilização em outros processos, ' +
  'sob as penas do art. 153, § 1-A, do Código Penal combinado com o art. 198 do CTN, ' +
  'ressaltando-se que os litigantes responderão legalmente em caso de divulgação e/ou disponibilização indevida ' +
  'de dados protegidos por sigilo.';

function formatarListaPt(itens: readonly string[]): string {
  if (itens.length === 0) return '';
  if (itens.length === 1) return itens[0]!;
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

const TEXTO_INDEF_CHAVE_PIX =
  'Indefiro o bloqueio de chave pix via SISBAJUD, pois não se trata de funcionalidade presente no sistema.';
const TEXTO_DEMAIS_REQUERIMENTOS =
  'Demais requerimentos poderão ser reiterados caso infrutífera(s) a(s) medida(s).';
const TEXTO_ADVERTENCIA_SUBROGATORIA =
  'Informo, ainda, reiteração de medida sub-rogatória já empregada, desprovido de novo fundamento, ' +
  'será apenas juntado independente de despacho, em respeito ao art. 878 da CLT, eis que é obrigação ' +
  'da parte promover a execução.';
const TEXTO_PRAZO_8_DIAS_MEIOS =
  'Concedo o prazo de OITO dias para apresentação de meios eficazes para prosseguimento, ' +
  'sob pena de sobrestamento do feito e fluência do prazo prescricional.';

export function detectarInversaoPoloExecucao(textoPeticao = '', poloPeticao = ''): boolean {
  const pNorm = normalizarTexto(poloPeticao);
  if (['p', 'passivo', 'reu', 'reclamada', 'reclamado'].includes(pNorm)) return true;
  const tNorm = normalizarTexto(textoPeticao);
  if (!tNorm) return false;
  return (
    (tNorm.includes('requerente/exequente') || tNorm.includes('exequente')) &&
    (tNorm.includes('a reclamada') ||
      tNorm.includes('pela reclamada') ||
      tNorm.includes('honorarios sucumbenciais')) &&
    tNorm.includes('reclamante')
  );
}

export function montarHtmlDespachoAgrupado(
  htmlRelatorio: string,
  deferiveis: readonly string[],
  indeferidasUnicaVez: DecisaoPesquisasPatrimoniais['indeferidasUnicaVez'],
  indeferidasPrazo: DecisaoPesquisasPatrimoniais['indeferidasPrazo'],
  opts: {
    pedeChavePixSisbajud?: boolean;
    temOutrosRequerimentos?: boolean;
    poloInvertido?: boolean;
    deferirPenhoraVeiculo?: boolean;
    placasPenhoraVeiculo?: readonly string[];
    especificarVeiculosPenhora?: boolean;
    pedePenhoraImovel?: boolean;
  } = {},
): string | null {
  const pedePix = Boolean(opts.pedeChavePixSisbajud);
  const outrosReq = Boolean(opts.temOutrosRequerimentos);
  const poloInv = Boolean(opts.poloInvertido);
  const deferirVeic = Boolean(opts.deferirPenhoraVeiculo);
  const especificarVeic = Boolean(opts.especificarVeiculosPenhora);
  const pedeImovel = Boolean(opts.pedePenhoraImovel);
  const temDeferimento = deferiveis.length > 0 || deferirVeic;
  if (
    !temDeferimento &&
    indeferidasUnicaVez.length === 0 &&
    indeferidasPrazo.length === 0 &&
    !pedePix
  ) {
    return null;
  }

  const refExequentePela = poloInv ? 'pela reclamada exequente' : 'pela parte exequente';
  const refExequenteArt = poloInv ? 'A reclamada exequente' : 'A parte exequente';
  const refExecutadoGen = poloInv ? 'da parte reclamante executada' : 'das executadas';
  const refExecutadoSig = poloInv ? 'do(a) reclamante executado(a)' : 'do(s) executado(s)';
  const refEndExecutado = poloInv ? 'do(a) reclamante executado(a)' : 'do executado';

  const defSet = new Set(deferiveis);
  const blocos: string[] = [htmlRelatorio];
  const pontos: string[] = [];

  if (temDeferimento) {
    const argosDeferidos = ORDEM_ARGOS.filter(([pid]) => defSet.has(pid)).map(([, label]) => label);
    const temSisbajud = defSet.has('sisbajud');
    let sigiloDadosInserido = false;
    const houvePesquisaDeferida = deferiveis.length > 0;

    // Grupo 1 — Novas pesquisas ARGOS
    if (
      argosDeferidos.length >= 2 ||
      defSet.has('arisp') ||
      defSet.has('cnib') ||
      defSet.has('serasajud')
    ) {
      const listaStr = formatarListaPt(argosDeferidos);
      const substantivo = argosDeferidos.length > 1 ? 'aos convênios' : 'ao convênio';
      pontos.push(
        `Em que pese a ausência de comprovação, ${refExequentePela}, de alteração da situação ` +
          `fática/financeira ${refExecutadoGen}, diante do lapso temporal decorrido desde a realização ` +
          'da última tentativa de penhora de bens, defiro o pedido, devendo a Secretaria providenciar ' +
          `consulta ${substantivo} ${listaStr} através do sistema ARGOS, ${CLAUSULA_SIGILO_DADOS}`,
      );
      sigiloDadosInserido = true;
    } else if (argosDeferidos.length === 1) {
      const unico = ORDEM_ARGOS.find(([pid]) => defSet.has(pid))?.[0];
      if (unico === 'sisbajud') {
        pontos.push(
          'Defiro a realização da pesquisa através do convênio SISBAJUD, desta feita com ' +
            'cadastramento da opção &ldquo;TEIMOSINHA&rdquo;. Ressalto que a Secretaria está ' +
            'autorizada, desde já, a cadastrar quantas ordens forem necessárias para melhor eficácia da medida.',
        );
      } else if (unico === 'infojud') {
        pontos.push(
          `Realize-se a pesquisa INFOJUD (DIRPF, ECF, DECRED, DOI, DIMOB e E-FINANCEIRA) através do sistema ARGOS, ${CLAUSULA_SIGILO_DADOS}`,
        );
        sigiloDadosInserido = true;
      } else if (unico === 'renajud') {
        pontos.push(
          `Em que pese a ausência de comprovação, ${refExequentePela}, de alteração da situação ` +
            `fática/financeira ${refExecutadoGen}, diante do lapso temporal decorrido desde a realização ` +
            'da última tentativa, defiro o pedido para realização de pesquisa através do convênio ' +
            'RENAJUD, devendo a Secretaria providenciá-lo através do sistema ARGOS, incluindo-se ' +
            'restrição total nos veículos em caso de resultado positivo.',
        );
      }
    }

    // Grupo 2 — Complementares (CCS, SNIPER, CENSEC, SERPJUD) encadeados sem repetir cláusula de sigilo
    const complementaresDesc: string[] = [];
    let compPrecisaSigilo = false;
    if (defSet.has('ccs')) {
      complementaresDesc.push('CCS');
      compPrecisaSigilo = true;
    }
    if (defSet.has('sniper')) {
      complementaresDesc.push('SNIPER (ANACJUD, EMBARCAÇÕES, BEM DECLARADO, SNGB e SANÇÕES)');
      compPrecisaSigilo = true;
    }
    if (defSet.has('censec')) {
      complementaresDesc.push('CENSEC');
    }
    if (defSet.has('crcjud')) {
      complementaresDesc.push(
        'SERPJUD (RCPN - Busca de Registro Civil, ONR - Pesquisa Nacional de Bens Imóveis - PNB, ' +
          'Pesquisa RCPJ e Consulta Nacional SERP &ndash; CNG RTDPJ &ndash; Bens Móveis)',
      );
    }

    if (complementaresDesc.length > 0) {
      const verboComp = argosDeferidos.length > 0 ? 'Providencie ainda a Secretaria' : 'Providencie a Secretaria';
      const substComp =
        complementaresDesc.length > 1 ? 'as pesquisas junto aos convênios' : 'a pesquisa junto ao convênio';
      const listaComp = formatarListaPt(complementaresDesc);
      if (compPrecisaSigilo && !sigiloDadosInserido) {
        pontos.push(`${verboComp} ${substComp} ${listaComp}, ${CLAUSULA_SIGILO_DADOS}`);
        sigiloDadosInserido = true;
      } else if (compPrecisaSigilo && sigiloDadosInserido) {
        pontos.push(`${verboComp} ${substComp} ${listaComp}, observadas as mesmas regras de sigilo acima.`);
      } else {
        pontos.push(`${verboComp} ${substComp} ${listaComp}, conforme solicitado.`);
      }
    }

    // Grupo 3 — Penhora concreta de veículo(s) (baseada em pesquisa RENAJUD anterior)
    if (deferirVeic) {
      if (especificarVeic) {
        const sujExeq = poloInv ? 'a reclamada exequente' : 'o exequente';
        pontos.push(
          `Especifique ${sujExeq}, inicialmente, 03 (três) veículos para penhora, ` +
            'com a devida qualificação de endereço. Poderá indicar mais, ' +
            'se o total de localidades não ultrapassar três.',
        );
      } else {
        const placasLimpas = (opts.placasPenhoraVeiculo ?? [])
          .map((p) => escapeHtml(String(p ?? '').trim().toUpperCase()))
          .filter(Boolean);
        if (placasLimpas.length > 0) {
          const placasStr = formatarListaPt(placasLimpas);
          pontos.push(
            `Inclua-se restrição total sobre o(s) veículo(s) placa(s) ${placasStr} junto ao RENAJUD ` +
              `e expeça-se mandado para sua penhora e avaliação, a ser cumprido no endereço ` +
              `${refEndExecutado} cadastrado na autuação.`,
          );
        } else {
          pontos.push(
            `Inclua-se restrição total sobre o(s) veículo(s) indicado(s) junto ao RENAJUD ` +
              `e expeça-se mandado para sua penhora e avaliação, a ser cumprido no endereço ` +
              `${refEndExecutado} cadastrado na autuação.`,
          );
        }
      }
    }

    // Item único agrupando todos os indeferimentos (PIX, única vez, prazo e imóvel)
    const partesIndef: string[] = [];
    if (pedePix) {
      partesIndef.push(
        'o bloqueio de chave pix via SISBAJUD, pois não se trata de funcionalidade presente no sistema',
      );
    }
    if (indeferidasUnicaVez.length > 0) {
      const desc = indeferidasUnicaVez
        .map(
          ({ config, ocorrencia }) =>
            `${escapeHtml(config.nome)} (ID ${escapeHtml(ocorrencia.idUnico)}, ${escapeHtml(ocorrencia.dataBr)})`,
        )
        .join(', ');
      partesIndef.push(
        `a reiteração de ${desc}, por se tratar de expediente(s) já realizado(s) nos autos, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC`,
      );
    }
    if (indeferidasPrazo.length > 0) {
      const desc = indeferidasPrazo
        .map(
          ({ config, ocorrencia }) =>
            `${escapeHtml(config.nome)} (ID ${escapeHtml(ocorrencia.idUnico)}, ${escapeHtml(ocorrencia.dataBr)} — prazo mínimo de ${config.prazoDias} dias)`,
        )
        .join(', ');
      partesIndef.push(
        `por ora, a reiteração de ${desc}, uma vez que realizado(s) há menos do lapso temporal aplicável, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC`,
      );
    }
    if (pedeImovel) {
      partesIndef.push(partesIndef.length > 0 ? 'o pedido de penhora de imóvel' : 'por ora, o pedido de penhora de imóvel');
    }

    if (partesIndef.length > 0) {
      const prefixo = partesIndef[0]!.startsWith('por ora, ') ? 'Indefiro, ' : 'Indefiro ';
      if (partesIndef.length === 1) {
        pontos.push(`${prefixo}${partesIndef[0]!}.`);
      } else {
        const corpoIndef = `${partesIndef.slice(0, -1).join('; ')}; bem como ${partesIndef[partesIndef.length - 1]!}`;
        pontos.push(`${prefixo}${corpoIndef}.`);
      }
    }

    blocos.push(...formatarPontosLetras(pontos));

    // Fechamento único (prazo de cumprimento + sigilo de decisão + reiteração por último)
    if (houvePesquisaDeferida) {
      blocos.push(pJust('Aguarde-se o cumprimento por trinta dias.'));
    }
    if (temSisbajud) {
      blocos.push(
        pJust(
          'Esta decisão permanecerá em sigilo até o encerramento da pesquisa SISBAJUD, ' +
            `com vistas a se evitar tentativa de frustração da execução por parte ${refExecutadoSig}, ` +
            'com fundamento no art. 765 da CLT.',
        ),
      );
    }
    if (pedeImovel || outrosReq) {
      if (partesIndef.length > 0) {
        blocos.push(
          pJust(
            'Os pedidos indeferidos por ora e os demais requerimentos poderão ser reiterados ' +
              'caso infrutíferas as medidas ora deferidas.',
          ),
        );
      } else {
        blocos.push(pJust(TEXTO_DEMAIS_REQUERIMENTOS));
      }
    }
  } else {
    if (indeferidasPrazo.length > 0) {
      const idsPr = Array.from(
        new Set(indeferidasPrazo.map((x) => escapeHtml(x.ocorrencia.idUnico)).filter(Boolean)),
      ).join(', ');
      pontos.push(
        `Indefiro a realização de expediente realizado há menos de um ano, conforme certidão ID ${idsPr}, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC.`,
      );
    }
    if (indeferidasUnicaVez.length > 0) {
      const idsUn = Array.from(
        new Set(indeferidasUnicaVez.map((x) => escapeHtml(x.ocorrencia.idUnico)).filter(Boolean)),
      ).join(', ');
      pontos.push(
        `${refExequenteArt} solicita expedientes já realizados e frustrados, conforme certidão ID ${idsUn}, e não indica meios efetivos, nem sequer fundamentando os seus requerimentos, razão pela qual indefiro os pedidos formulados, nos termos do art. 765 da CLT e parágrafo único do art. 370 do CPC.`,
      );
    }
    if (pedePix) {
      pontos.push(TEXTO_INDEF_CHAVE_PIX);
    }

    blocos.push(...formatarPontosLetras(pontos));

    if (indeferidasPrazo.length > 0 || indeferidasUnicaVez.length > 0) {
      blocos.push(pJust(TEXTO_ADVERTENCIA_SUBROGATORIA));
    }
    blocos.push(pJust(TEXTO_PRAZO_8_DIAS_MEIOS));
  }

  return blocos.filter(Boolean).join('\n');
}

export interface DecidirPesquisasOptions {
  textoPeticao?: string;
  pedeChavePixSisbajud?: boolean;
  temOutrosRequerimentos?: boolean;
  poloInvertido?: boolean;
  poloPeticao?: string;
}

export function decidirPesquisasPatrimoniais(
  pesquisasPedidas: readonly string[],
  auditoria: ResultadoAuditoriaTimeline,
  config: readonly ConfigPesquisaMonitorada[] = carregarConfigPesquisas(),
  hoje = new Date(),
  opts: DecidirPesquisasOptions = {},
): DecisaoPesquisasPatrimoniais {
  const porId = new Map<string, ConfigPesquisaMonitorada>(config.map((c) => [c.id, c]));

  const deferiveis: string[] = [];
  const indeferidasPrazo: DecisaoPesquisasPatrimoniais['indeferidasPrazo'] = [];
  const indeferidasUnicaVez: DecisaoPesquisasPatrimoniais['indeferidasUnicaVez'] = [];

  for (const pid of pesquisasPedidas) {
    const cfg = porId.get(pid);
    if (!cfg || !cfg.ativa) continue;
    const oc = auditoria.ocorrenciasPorPesquisa[pid];
    if (!oc) {
      deferiveis.push(pid);
      continue;
    }
    if (cfg.politica === 'prazo_dias' && cfg.prazoDias && cfg.prazoDias > 0) {
      const dias = diasEntre(oc.dataIso, hoje);
      if (dias !== null && dias < cfg.prazoDias) {
        indeferidasPrazo.push({ config: cfg, ocorrencia: oc, diasDecorridos: dias });
      } else {
        deferiveis.push(pid);
      }
    } else {
      indeferidasUnicaVez.push({ config: cfg, ocorrencia: oc });
    }
  }

  const idsIndeferidos: string[] = [];
  for (const item of indeferidasPrazo) {
    if (item.ocorrencia.idUnico && !idsIndeferidos.includes(item.ocorrencia.idUnico)) {
      idsIndeferidos.push(item.ocorrencia.idUnico);
    }
  }
  for (const item of indeferidasUnicaVez) {
    if (item.ocorrencia.idUnico && !idsIndeferidos.includes(item.ocorrencia.idUnico)) {
      idsIndeferidos.push(item.ocorrencia.idUnico);
    }
  }

  const textoPet = opts.textoPeticao ?? '';
  const pedePix =
    opts.pedeChavePixSisbajud !== undefined
      ? opts.pedeChavePixSisbajud
      : ehPedidoBloqueioChavePixSisbajud(textoPet);
  const { pede: pedePenhoraVeic, placas: placasVeic } = extrairPedidoPenhoraVeiculo(textoPet);
  const deferirPenhoraVeiculo = Boolean(pedePenhoraVeic && auditoria.ocorrenciasPorPesquisa.renajud);
  const qtdVeiculosPenhora = deferirPenhoraVeiculo ? extrairQtdVeiculosPenhora(textoPet, placasVeic) : 0;
  const especificarVeiculosPenhora = Boolean(deferirPenhoraVeiculo && qtdVeiculosPenhora > 3);
  const pedePenhoraImovel = pedePenhoraImovelTexto(textoPet);
  const outrosReq =
    opts.temOutrosRequerimentos !== undefined
      ? opts.temOutrosRequerimentos
      : pedePenhoraImovel || temOutrosRequerimentosSemComando(textoPet, deferiveis, pesquisasPedidas);

  const defSet = new Set(deferiveis);
  let planoAcao: PlanoAcaoPesquisa = 'nenhum';
  const gigsLista: string[] = [];
  const gigsAcoes: AcaoGigsPesquisa[] = [];

  if (deferiveis.length === 0 && !deferirPenhoraVeiculo) {
    if (indeferidasPrazo.length > 0) planoAcao = 'menos1ano';
    else if (indeferidasUnicaVez.length > 0 || pedePix) planoAcao = 'ja_realizados';
  } else {
    const IDS_ARGOS = new Set(['sisbajud', 'renajud', 'arisp', 'cnib', 'serasajud', 'infojud']);
    const argosDefCount = Array.from(IDS_ARGOS).filter((k) => defSet.has(k)).length;
    const usaParagrafoArgos =
      argosDefCount >= 2 ||
      defSet.has('arisp') ||
      defSet.has('cnib') ||
      defSet.has('serasajud') ||
      (argosDefCount === 1 && defSet.has('renajud'));
    const adicionarAcao = (acao: AcaoGigsPesquisa) => {
      if (gigsLista.includes(acao.observacao)) return;
      gigsAcoes.push(acao);
      gigsLista.push(acao.observacao);
    };

    if (usaParagrafoArgos) {
      adicionarAcao({ tipo: 'prazo', prazo: 1, responsavel: 'Ana', observacao: 'Argos' });
    }
    for (const pid of deferiveis) {
      if (usaParagrafoArgos && IDS_ARGOS.has(pid)) continue;
      if (pid === 'ccs') {
        adicionarAcao({ tipo: 'comentario', observacao: 'Bianca - CCS' });
        continue;
      }
      const gObs = MAPA_GIGS_PESQUISA[pid];
      if (gObs) adicionarAcao({ tipo: 'prazo', prazo: 1, responsavel: '', observacao: gObs });
    }
    if (deferirPenhoraVeiculo && !especificarVeiculosPenhora) {
      const gVeic = MAPA_GIGS_PESQUISA.penhora_veiculo!;
      adicionarAcao({ tipo: 'prazo', prazo: 1, responsavel: '', observacao: gVeic });
    }
    if ((defSet.has('sisbajud') || defSet.has('sniper')) && !gigsLista.includes('xs sigilo')) {
      adicionarAcao({ tipo: 'prazo', prazo: 1, responsavel: '', observacao: 'xs sigilo' });
    }

    const qtdConvPrincipais = ['infojud', 'renajud', 'arisp', 'sisbajud', 'ccs', 'censec', 'crcjud'].filter((k) =>
      defSet.has(k),
    ).length;
    if (deferiveis.length === 0 && deferirPenhoraVeiculo) {
      planoAcao = 'penh_veic';
    } else if ((defSet.has('ccs') && defSet.has('censec') && defSet.has('infojud')) || qtdConvPrincipais >= 2) {
      planoAcao = 'conv';
    } else if (defSet.has('censec') && !defSet.has('ccs')) {
      planoAcao = 'censec';
    } else if (defSet.has('ccs')) {
      planoAcao = 'ccs';
    } else if (defSet.has('sniper')) {
      planoAcao = 'sniper';
    } else if (defSet.has('infojud')) {
      planoAcao = 'infojud';
    } else if (defSet.has('crcjud')) {
      planoAcao = 'serp';
    } else if (defSet.has('sisbajud')) {
      planoAcao = 'teim';
    } else if (defSet.has('renajud')) {
      planoAcao = 'renajud';
    } else if (defSet.has('siscoaf')) {
      planoAcao = 'naocoaf';
    } else if (defSet.has('simba')) {
      planoAcao = 'naosimba';
    } else {
      planoAcao = 'conv';
    }
  }

  const gigsObs = gigsLista.length > 0 ? gigsLista[0]! : null;
  const gigsExtras = gigsLista.slice(1);

  const { html: htmlRelatorioPuro, itensExibidos } = gerarHtmlRelatorioPesquisas(auditoria, {
    indeferidasUnicaVez,
    indeferidasPrazo,
    incluirIndeferimentoParcial: false,
    hoje,
  });
  const poloInv =
    typeof opts.poloInvertido === 'boolean'
      ? opts.poloInvertido
      : detectarInversaoPoloExecucao(opts.textoPeticao ?? '', opts.poloPeticao ?? '');
  const htmlCorpoAgrupado = montarHtmlDespachoAgrupado(
    htmlRelatorioPuro,
    deferiveis,
    indeferidasUnicaVez,
    indeferidasPrazo,
    {
      pedeChavePixSisbajud: pedePix,
      temOutrosRequerimentos: outrosReq,
      poloInvertido: poloInv,
      deferirPenhoraVeiculo,
      placasPenhoraVeiculo: placasVeic,
      especificarVeiculosPenhora,
      pedePenhoraImovel,
    },
  );

  return {
    pedidas: [...pesquisasPedidas],
    deferiveis,
    indeferidasPrazo,
    indeferidasUnicaVez,
    relatorioItens: itensExibidos,
    relatorioAnterior: auditoria.relatorioAnterior,
    htmlBlocoPosVistos: htmlRelatorioPuro,
    htmlCorpoAgrupado,
    pedeChavePixSisbajud: pedePix,
    temOutrosRequerimentos: outrosReq,
    deferirPenhoraVeiculo,
    placasPenhoraVeiculo: placasVeic,
    especificarVeiculosPenhora,
    qtdVeiculosPenhora,
    pedePenhoraImovel,
    requerSigilo: deferiveis.some((pid) => PESQUISAS_SIGILOSAS.has(pid)),
    idsIndeferidos,
    planoAcao,
    gigsObs,
    gigsExtras,
    gigsAcoes,
  };
}
