export {
  CHAVE_STORAGE_FILTROS_ESCANINHO,
  ID_BARRA_FILTROS_ESCANINHO,
  ID_DIALOG_SALVAR_FILTRO,
  ROTA_ESCANINHO_PETICOES,
  abrirDialogNomeFiltro,
  aplicarFiltroSalvo,
  capturarFiltrosAtuaisTipoPeticao,
  carregarFiltrosSalvos,
  ehRotaEscaninhoPeticoes,
  instalarFiltrosSalvosEscaninho,
  lerChipsAtivosNoDom,
  limparCacheGlossarioTiposPeticao,
  montarBarraFiltrosEscaninho,
  obterGlossarioTiposPeticao,
  removerBarraFiltrosEscaninho,
  removerFiltroLocal,
  salvarFiltroLocal,
} from './filtros-peticoes';

export type {
  ControleFiltrosEscaninho,
  FiltroPeticaoSalvo,
  TipoDocumentoGlossario,
} from './filtros-peticoes';
