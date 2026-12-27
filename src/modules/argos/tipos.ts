export interface ConvenioArgos {
  id: number;
  sigla: string;
  nome: string;
  descricao?: string;
}

export interface TarefaReaproveitavelArgos {
  idTarefa: number | null;
  idResultado: number | null;
  idConvenio: number | null;
  documentoExecutado: string;
  nomeExecutado: string;
  executadoPessoaFisica: boolean;
  numeroProcessoOrigem: string;
  nomeOrgaoJulgador: string;
  tipoTarefa: string;
  nomeTarefa: string;
  rotuloTarefa: string;
  anoDocumentoInfojud: number | null;
  dataFinalizacao: string;
  resultadoPositivo: boolean;
  possuiAnexo: boolean;
  reaproveitamento: boolean;
  sempreReaproveitavel: boolean;
  diasReaproveitamento: number | null;
  ocultaAnoNaExibicao: boolean;
  statusTarefa: string;
}

export interface ParteAlvoArgos {
  nome: string;
  documento: string;
}
