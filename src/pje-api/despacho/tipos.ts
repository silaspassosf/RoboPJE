import type { TarefaProcesso } from '@/pje-api/movimentos';
import type { LeitorClipboardFn } from '@/pje-api/processo';

export interface DecisaoConferenciaInput {
  enviadoParaAssinatura: boolean;
  /** Magistrado opcional para conclusão na tarefa 502 (vazio = sugerido pelo PJe). */
  juiz?: string;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
}

export interface TarefaVistaResposta {
  idTarefa?: number;
  nomeTarefa?: string;
  caminhoRecursoTarefa?: string;
}

export interface DefinicaoMovimento {
  id?: number;
  codigo?: number | string;
  codEvento?: number | string;
  codigoEvento?: number | string;
  descricao?: string;
  nome?: string;
  textoFinal?: string;
  agrupamento?: boolean;
  possuiComplemento?: boolean;
  temComplemento?: boolean;
  exigeComplemento?: boolean;
  complementos?: unknown[];
  filhos?: DefinicaoMovimento[];
  movimentos?: DefinicaoMovimento[];
}

export interface ComplementoMovimentoPayload {
  id: number;
  idOpcao?: number;
  valor?: string;
  tipoComplemento?: string;
  tipoComplementoDinamico?: string;
}

export interface MovimentoLancamentoItem {
  id: number;
  complementos?: ComplementoMovimentoPayload[];
}

export interface LancamentoMovimentoBody {
  idProcessoDocumento: number;
  assinar: boolean;
  movimentos: MovimentoLancamentoItem[];
}

export interface LancarMovimentosMinutaInput {
  idProcesso: number;
  idDoc: number;
  movimentosPossiveis?: unknown[];
  movimentoRaw?: string;
  tipoConfig?: string;
  tipoDocumento?: { id?: number; nomeTipoProcessoDocumento?: string };
  tarefa?: Pick<TarefaProcesso, 'idTarefa' | 'nomeTarefa'>;
  querAssinar: boolean;
}

export interface LancarMovimentosMinutaResultado {
  movsLancados: Array<number | string>;
  movBodyEnviado: LancamentoMovimentoBody | null;
}

export type EscolhaModoModeloDespacho = 'com_conclusao' | 'sem_conclusao' | null;

export interface ExecutarDespachoInput {
  idProcesso: number;
  tipo?: string;
  modelo?: string;
  htmlConteudo?: string;
  descricao?: string;
  sigilo?: string | boolean;
  darVisibilidade?: string | boolean;
  visibilidadePolo?: 'ativo' | 'passivo' | 'todos' | string;
  assinar?: string | boolean;
  semConclusao?: string | boolean;
  /** Quando true, anexa o 2o+ ato no corpo pos-conclusao sem cabecalho, numerando sequencialmente e preservando intimacoes. */
  anexarNaMinuta?: boolean;
  /** Bloco HTML opcional inserido logo após o cabeçalho/conclusão/Vistos do despacho (ex.: relatório de pesquisas). */
  inserirAposVistosHtml?: string;
  /** Quando preenchido, preserva o cabeçalho oficial (CONCLUSÃO + DESPACHO + Vistos) e substitui o corpo posterior. */
  substituirCorpoAposVistosHtml?: string;
  /** Mapa opcional de termos a substituir no HTML do modelo (ex.: `{ XXXXXXX: 'e323ab0' }`). */
  substituirTermos?: Record<string, string>;
  /** Quando `'sim'` / `true`, adiciona apenas o conteúdo do modelo (sem conclusão) na sequência do editor/minuta já pronta, sem alterar conclusão, sigilo, intimações ou movimentos. */
  diretoNoEditor?: string | boolean;
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
  comandosEspeciais?: string;
  /** Magistrado opcional para conclusão na tarefa 502 (vazio = sugerido pelo PJe). */
  juiz?: string;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
  nomeBotao?: string;
  escolherModoModelo?: (titulo: string) => Promise<EscolhaModoModeloDespacho>;
  origin?: string;
}

export interface ExecutarDespachoResultado {
  ok: true;
  idDoc: number;
  idTarefa: number;
  tarefa: string;
  modelo: string;
  movimentos: Array<number | string>;
  assinarPendente: boolean;
  enviadoParaAssinatura: boolean;
  urlConferencia: string | null;
  urlConferenciaDisponivel: string;
  visibilidadesAplicadas?: number;
  diretoNoEditor?: 'dom' | 'api';
}

export interface ParametrosMinutaM {
  estruturasDocumento?: Array<{ id?: number; padraoFuncionalidade?: boolean; [k: string]: unknown }>;
  tiposDocumentoProcessoRecurso?: Array<{
    tipo?: { id: number; nomeTipoProcessoDocumento: string };
  }>;
  movimentosPossiveis?: unknown[];
  exibirCamposQuantidadesPericias?: boolean;
}

export interface MetadadosMinutaM {
  id: number;
  version?: number;
  idBin?: number;
  md5?: string;
  idProcesso?: number;
  estruturaDocumento?: { id?: number; [k: string]: unknown };
}

export interface IntimacaoItemApi {
  idTipoDestinatario?: number;
  tipoDestinatario?: string;
  descricaoTipoDestinatario?: string;
  parte?: boolean;
  domicilioEletronico?: boolean;
  ehDomicilioEletronico?: boolean;
  meioExpedicao?: string | { descricao?: string; sigla?: string } | null;
  descricaoMeioExpedicao?: string;
  tipoExpedicao?: string;
  marcado?: boolean;
  prazo?: number;
  [k: string]: unknown;
}

export interface IntimacoesRespostaApi {
  enviarPEC?: boolean;
  intimacoes?: IntimacaoItemApi[];
  [k: string]: unknown;
}

export interface ComplementoOpcaoApi {
  id?: number;
  codigo?: string | number;
  valor?: string;
}

export interface ComplementoDefinicaoApi {
  id?: number;
  descricao?: string;
  nomeParametrizado?: string;
  parExcludente?: string;
  tipoComplemento?: string;
  tipoComplementoDinamico?: string;
  opcoes?: ComplementoOpcaoApi[];
}

export interface MovimentoRespostaApi {
  id?: number;
  idEvento?: number;
  codigo?: number | string;
  codEvento?: number | string;
}

