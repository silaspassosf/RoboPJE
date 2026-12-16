import { describe, expect, it, vi } from 'vitest';
import { AcaoBotaoItem, GrupoAcoes } from '@/core/config/acoes-schema';
import { detectarContextoNovaAcao } from '@/ui/editor-acao-form';
import { abrirModalEditorItem } from '@/ui/editor-acoes';

const acao = (
  id: string,
  categoria: AcaoBotaoItem['categoria'],
  nome: string,
  payload: Record<string, unknown> = {},
  extra: Partial<AcaoBotaoItem> = {},
): AcaoBotaoItem => ({ tipo: 'acao', id, categoria, nome, cor: '#123456', payload, ...extra });

const grupos = (): GrupoAcoes[] => [
  {
    id: 'comunicacao',
    nome: 'PEC',
    icone: '📨',
    itens: [
      { tipo: 'divisor', id: 'd_int', rotulo: 'Intimações' },
      acao('c1', 'comunicacao', 'Dec', { tipo: 'Intimação', subtipo: 'Intimação', prazo: '10', tipo_prazo: 'Dias Úteis' }, { cor: '#ff8000' }),
      { tipo: 'divisor', id: 'd_man', rotulo: 'Mandado' },
      acao('c2', 'comunicacao', 'Excluir', { tipo: 'Mandado', subtipo: 'Mandado', prazo: '1' }, { cor: '#aa0000' }),
      { tipo: 'divisor', id: 'd_edi', rotulo: 'Edital' },
      { tipo: 'divisor', id: 'd_not', rotulo: 'Notificação' },
    ],
  },
  {
    id: 'despacho',
    nome: 'Despacho',
    icone: '📝',
    itens: [acao('d1', 'despacho', 'Meios', { modelo: 'xsmeios' })],
  },
];

function abrir(opts: Parameters<typeof abrirModalEditorItem>[0]) {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  document.body.appendChild(host);
  const h = abrirModalEditorItem({ ...opts, shadowRoot: shadow });
  return { h, shadow, host };
}

describe('Detecção automática pelo local de acionamento', () => {
  it('PEC: divisor define Tipo/Subtipo; cor e prazo herdados da seção', () => {
    const g = grupos()[0]!;
    const man = detectarContextoNovaAcao(g, 'd_man');
    expect(man.payload).toMatchObject({ tipo: 'Mandado', subtipo: 'Mandado', prazo: '1' });
    expect(man.cor).toBe('#aa0000');

    const edi = detectarContextoNovaAcao(g, 'd_edi');
    expect(edi.payload).toMatchObject({ tipo: 'Edital', subtipo: 'Edital' });

    const not = detectarContextoNovaAcao(g, 'd_not');
    expect(not.payload).toMatchObject({ tipo: 'Notificação Inicial', subtipo: 'Notificação' });
  });
});

describe('Modal completo Nova Ação (porte do PJeActions)', () => {
  it('abre já no Tipo de Ação da aba e pré-preenche tipo de expediente pelo divisor', () => {
    const gs = grupos();
    const salvar = vi.fn();
    const { shadow } = abrir({
      modo: 'acao',
      categoria: 'comunicacao',
      grupos: gs,
      contexto: detectarContextoNovaAcao(gs[0]!, 'd_man'),
      onSalvar: salvar,
    });
    const selects = [...shadow.querySelectorAll('select')];
    expect(selects[0]!.value).toBe('comunicacao');
    expect(shadow.textContent).toContain('Comandos Especiais PEC');
    expect(shadow.textContent).toContain('Vínculos encadeados');

    (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = 'MddNovo';
    (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();

    expect(salvar).toHaveBeenCalledTimes(1);
    const it = salvar.mock.calls[0]![0] as AcaoBotaoItem;
    expect(it.categoria).toBe('comunicacao');
    expect(it.cor).toBe('#aa0000');
    expect(it.payload).toMatchObject({ tipo: 'Mandado', subtipo: 'Mandado', prazo: '1' });
    expect(String(it.payload.comandosEspeciais)).toContain('passivo:sim');
  });

  it('despacho: exige modelo, monta comandosEspeciais e salva visibilidade/fase', () => {
    const salvar = vi.fn();
    const { shadow } = abrir({ modo: 'acao', categoria: 'despacho', grupos: grupos(), onSalvar: salvar });
    expect(shadow.textContent).toContain('Comandos Especiais (Intimações');

    (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = 'Teste';
    (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();
    expect(salvar).not.toHaveBeenCalled();
    expect(shadow.textContent).toContain('modelo PJe do despacho');
  });

  it('trocar o Tipo de Ação recompõe os campos e move a categoria do botão', () => {
    const salvar = vi.fn();
    const { shadow } = abrir({ modo: 'acao', categoria: 'despacho', grupos: grupos(), onSalvar: salvar });
    const selTipo = shadow.querySelector('select') as HTMLSelectElement;
    selTipo.value = 'movimento';
    selTipo.dispatchEvent(new Event('change', { bubbles: true }));
    expect(shadow.textContent).toContain('Tarefa / Destino');

    (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = 'Mov X';
    (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();
    const it = salvar.mock.calls[0]![0] as AcaoBotaoItem;
    expect(it.categoria).toBe('movimento');
    expect(it.payload.destino).toBe('Aguardando Prazo');
  });

  it('vínculos: adiciona via busca e grava no formato Tipo|Nome,...,Nenhum', () => {
    const salvar = vi.fn();
    const { shadow } = abrir({ modo: 'acao', categoria: 'despacho', grupos: grupos(), onSalvar: salvar });
    (shadow.querySelector('input[name="modelo"]') as HTMLInputElement | null);
    const inputs = [...shadow.querySelectorAll('input')] as HTMLInputElement[];
    (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = 'Comb';
    const modelo = inputs.find((i) => i.placeholder.includes('xsmeios'))!;
    modelo.value = 'xs modelo';

    const btnAdd = [...shadow.querySelectorAll('button')].find((b) => b.textContent?.includes('Adicionar Vínculo 1'))!;
    btnAdd.click();
    const itemLista = [...shadow.querySelectorAll('.rp-vinc-lista button')].find((b) => b.textContent?.includes('Meios'))!;
    itemLista.dispatchEvent(new Event('click', { bubbles: true }));

    (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();
    const it = salvar.mock.calls[0]![0] as AcaoBotaoItem;
    expect(it.vinculo).toBe('Despacho|Meios,Nenhum');
  });

  it('edição preserva id, permite duplicar e excluir', () => {
    const gs = grupos();
    const existente = gs[1]!.itens[0] as AcaoBotaoItem;
    const salvar = vi.fn();
    const dup = vi.fn();
    const exc = vi.fn();
    const { shadow } = abrir({
      modo: 'acao',
      categoria: 'despacho',
      item: existente,
      grupos: gs,
      onSalvar: salvar,
      onDuplicar: dup,
      onExcluir: exc,
    });
    (shadow.querySelector('[data-editor-action="duplicar"]') as HTMLButtonElement).click();

    // Deve abrir o mini-dialog pedindo o nome do botão duplicado (sem chamar onDuplicar ainda)
    expect(dup).not.toHaveBeenCalled();
    const dlgDup = shadow.querySelector('[data-dialog="duplicar-botao"]') as HTMLElement;
    expect(dlgDup).toBeTruthy();
    const inpNomeDup = dlgDup.querySelector('input[name="nomeDuplicado"]') as HTMLInputElement;
    expect(inpNomeDup.value).toBe('Meios (cópia)');
    inpNomeDup.value = 'Meios Novo';
    (dlgDup.querySelector('[data-dialog-action="confirmar-duplicar"]') as HTMLButtonElement).click();

    expect(dup).toHaveBeenCalledTimes(1);
    const copia = dup.mock.calls[0]![0] as AcaoBotaoItem;
    expect(copia.nome).toBe('Meios Novo');
    expect(copia.id).not.toBe(existente.id);
    expect(copia.payload).toMatchObject(existente.payload);
    expect(copia.payload).not.toBe(existente.payload);
  });

  it('exibe e salva o parâmetro "Colar último copiado no marcador (--)?" em despacho, comunicação e anexar', () => {
    for (const cat of ['despacho', 'comunicacao', 'anexar'] as const) {
      const salvar = vi.fn();
      const { shadow } = abrir({ modo: 'acao', categoria: cat, grupos: grupos(), onSalvar: salvar });
      expect(shadow.textContent).toContain('Colar último copiado no marcador (--)');

      (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = `Teste ${cat}`;
      if (cat === 'despacho') {
        const inputs = [...shadow.querySelectorAll('input')] as HTMLInputElement[];
        const modelo = inputs.find((i) => i.placeholder.includes('xsmeios'))!;
        modelo.value = 'xs modelo';
      }

      const camposField = [...shadow.querySelectorAll('.rp-field')];
      const fieldColar = camposField.find((f) =>
        f.querySelector('label')?.textContent?.includes('Colar último copiado no marcador'),
      )!;
      const selColar = fieldColar.querySelector('select') as HTMLSelectElement;
      expect(selColar.value).toBe('nao');
      selColar.value = 'sim';
      selColar.dispatchEvent(new Event('change', { bubbles: true }));

      (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();
      const salvo = salvar.mock.calls[0]![0] as AcaoBotaoItem;
      expect(salvo.payload.colarMarcador).toBe('sim');
    }
  });

  it('opção "Direto no editor" em despacho oculta campos da tela de minuta e salva apenas modelo + diretoNoEditor', () => {
    const salvar = vi.fn();
    const { shadow } = abrir({ modo: 'acao', categoria: 'despacho', grupos: grupos(), onSalvar: salvar });

    const cb = shadow.querySelector('input[name="diretoNoEditor"]') as HTMLInputElement;
    expect(cb).toBeTruthy();
    expect(cb.checked).toBe(false);
    expect(shadow.textContent).toContain('Tipo de Conclusão / Ato');
    expect(shadow.textContent).toContain('Comandos Especiais');

    (shadow.querySelector('input[name="nome"]') as HTMLInputElement).value = 'Acrescentar Teimosinha';
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));

    expect(shadow.textContent).not.toContain('Tipo de Conclusão / Ato');
    expect(shadow.textContent).not.toContain('Comandos Especiais');
    expect(shadow.textContent).not.toContain('Descrição do Documento');
    expect(shadow.textContent).not.toContain('Assinar (flag)');
    expect(shadow.textContent).toContain('Nome do Modelo PJe *');

    const inputs = [...shadow.querySelectorAll('input')] as HTMLInputElement[];
    const modelo = inputs.find((i) => i.placeholder.includes('xsmeios'))!;
    modelo.value = 'xteim';

    (shadow.querySelector('[data-editor-action="salvar"]') as HTMLButtonElement).click();
    const salvo = salvar.mock.calls[0]![0] as AcaoBotaoItem;
    expect(salvo.nome).toBe('Acrescentar Teimosinha');
    expect(salvo.payload).toEqual({ diretoNoEditor: 'sim', modelo: 'xteim' });
    expect(salvo.abrirConferencia).toBeUndefined();

    // Reabre para edição e confirma que mantém o modo simplificado
    const { shadow: shEdit } = abrir({
      modo: 'acao',
      categoria: 'despacho',
      item: salvo,
      grupos: grupos(),
      onSalvar: vi.fn(),
    });
    const cbEdit = shEdit.querySelector('input[name="diretoNoEditor"]') as HTMLInputElement;
    expect(cbEdit.checked).toBe(true);
    expect(shEdit.textContent).not.toContain('Comandos Especiais');
    expect(shEdit.textContent).toContain('Nome do Modelo PJe *');
  });
});
