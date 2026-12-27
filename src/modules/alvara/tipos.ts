export interface DadosBancariosItem {
  banco: string;
  agencia: string;
  conta: string;
  tipoConta: string;
  codigoBanco?: string;
  contaJuridica?: boolean;
  razaoSocial?: string;
  cnpj?: string;
  advogadoNome?: string;
  advogadoCpf?: string;
  alternativas?: Array<{
    titulo?: string;
    banco?: string;
    agencia?: string;
    conta?: string;
    detailUrl?: string;
  }>;
}

export interface DepositoItem {
  detectado: boolean;
  id: string;
  banco: string;
  contaJudicial?: string;
  valor?: string;
  pendenteConsulta?: boolean;
}

export interface TransferenciaItem {
  processoDestino: string;
  tribunalDestino: string;
  unidadeDestino: string;
}

export interface ItemAlvara {
  id: string;
  tipo: string;
  origem?: string;
  valor: string;
  valorFixo?: boolean;
  valorPendente?: boolean;
  destinoTipo: string;
  destinatarioNome?: string;
  destinatarioDocumento?: string;
  perito?: string;
  banco?: string;
  codigoReceita?: string;
  dataApuracao?: string;
  deposito?: DepositoItem | null;
  transferencia?: TransferenciaItem | null;
  dados: DadosBancariosItem | null;
  siscon?: boolean;
}
