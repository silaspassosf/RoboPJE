import {
  type DocCheckItem,
  type LerTimelineCheckOptions,
  byDataDesc,
  encontrarElementoPorUid,
  lerTimelineCheck,
  renderTabelaFlutuante,
  resolverElementoCheck,
  scrollElementoNaTimeline,
} from './check';

function injetarEstiloDestaqueEdital(): void {
  if (document.getElementById('pjetools-destaque-edital-style')) return;
  const style = document.createElement('style');
  style.id = 'pjetools-destaque-edital-style';
  style.textContent = `
    .pjetools-destaque-edital {
      outline: 3px solid #28a745 !important;
      background-color: #d4edda !important;
      transition: background-color 0.3s ease, outline-color 0.3s ease !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

/**
 * Filtra os editais na timeline do processo e exibe tabela flutuante com scroll e destaque verde.
 */
export async function executarEditalProcesso(
  opts: LerTimelineCheckOptions = {},
): Promise<DocCheckItem[]> {
  injetarEstiloDestaqueEdital();
  const docs = await lerTimelineCheck(opts);
  const editais = docs.filter((d) => d.tipo === 'Edital').sort(byDataDesc);
  const saida: DocCheckItem[] = editais.map((e) => ({ ...e, _label: 'Edital' }));

  renderTabelaFlutuante(
    'listaDocsEditalSimples',
    '📣 Relatório de Editais',
    '#28a745',
    saida,
    async (doc) => {
      const elem = resolverElementoCheck(doc) || encontrarElementoPorUid(doc.id, doc.idDoc);
      if (elem) {
        if (!scrollElementoNaTimeline(elem, true)) {
          elem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        elem.classList.add('pjetools-destaque-edital');
        setTimeout(() => elem.classList.remove('pjetools-destaque-edital'), 3000);
      }
    },
  );

  return saida;
}
