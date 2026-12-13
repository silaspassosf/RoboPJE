import type { LeitorClipboardFn, TopicoMinuta } from '@/pje-api/processo';

export type PoloPecCodigo = 'A' | 'P' | 'T';

export interface EnderecoDestinatarioPec {
  id?: number;
  idPessoa?: number;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  idMunicipio?: number;
  municipio?: string;
  estado?: { id: number; sigla: string; descricao: string };
  pais?: { id: number; codigo: string; descricao: string };
  nroCep?: string;
  correspondencia?: boolean;
  situacao?: string;
  [chave: string]: unknown;
}

export interface DestinatarioPec {
  id?: number;
  idPessoa?: number;
  idParteProcesso?: number;
  nome?: string;
  nomeParte?: string;
  documento?: string;
  cpf?: string;
  cnpj?: string;
  email?: string;
  nomeFantasia?: string;
  procuradoria?: unknown;
  domicilioEletronico?: boolean;
  ehDomicilioEletronico?: boolean;
  prazoExpedienteAutomatico?: number;
  idDestinatarioExpedienteDomicilioEletronico?: number;
  tipoDestinatario?: { id?: number; descricao?: string; representado?: boolean; parteComProcuradoria?: boolean };
  parteProcessualResumo?: { idProcessoParte?: number };
  endereco?: EnderecoDestinatarioPec | null;
  _poloOrigem?: PoloPecCodigo;
  [chave: string]: unknown;
}

export interface DestinatarioSelecionadoPec {
  dest: DestinatarioPec;
  qtd?: number;
  meio?: string | null;
}

export interface UsuarioAssinaturaPec {
  id: number;
  nome?: string;
  login?: string;
}

export interface ComunicacaoPecInput {
  idProcesso: number;
  modelo: string;
  tipo?: string;
  subtipo?: string;
  descricao?: string;
  prazo?: number | string;
  tipoPrazo?: string;
  sigilo?: string | boolean;
  assinar?: string | boolean;
  colarMarcador?: string | boolean;
  leitorClipboard?: LeitorClipboardFn;
  comandosEspeciais?: string;
  nomeBotao?: string;
  destinatariosPreSelecionados?: DestinatarioSelecionadoPec[];
  forcarEscolherDestinatarios?: boolean;
  selecionarDestinatarios?: (
    destinatarios: DestinatarioPec[],
    contexto: {
      titulo: string;
      permitirEscolhaMeio: boolean;
      forcarCorreiosPadrao: boolean;
    },
  ) => Promise<DestinatarioSelecionadoPec[] | null>;
  usuarioAssinatura?: UsuarioAssinaturaPec;
  cepTrt?: string;
  abrirConferencia?: '' | 'sim' | 'nao' | boolean;
  origin?: string;
}

export interface RascunhoAtoAgrupadoPec {
  codigoTipoExpediente: string;
  codigoTipoPrazo: string;
  prazoDiasUteis?: number;
  tipoDocumento: Record<string, unknown>;
  documento: Record<string, unknown>;
  documentoMinuta: {
    topicos: TopicoMinuta[];
    conteudoCabecalho?: string;
  };
}

export interface ComunicacaoPecResultado {
  ok: true;
  destinatario: string;
  modelo: string;
  quantidade: number;
  minutasReaproveitadas: number;
  httpStatus: number;
  aviso?: string;
  urlConferencia: string | null;
  rascunhoAtoAgrupado: RascunhoAtoAgrupadoPec;
}

export interface MinutaTemporariaApi {
  id?: number;
  tipoDocumento?: { id?: number };
  expedienteParteProcessual?: {
    pessoaParte?: { id?: number };
    idProcessoParteExpediente?: number;
    idProcessoParteExpedienteEndereco?: number;
  };
  documentoProcessualPDF?: Record<string, unknown> & { id?: number };
  documentoMinuta?: {
    topicos?: TopicoMinuta[];
    conteudoCabecalho?: string;
    [k: string]: unknown;
  };
  anexosPdf?: unknown[];
}

export interface ParametrosMinutaP {
  estruturasDocumento?: Array<{ id?: number; padraoFuncionalidade?: boolean; [k: string]: unknown }>;
}
