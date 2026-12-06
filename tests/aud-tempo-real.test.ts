import { describe, expect, it, vi } from 'vitest';
import type { StorageAdapter } from '@/core/storage/store';
import {
  GerenciadorSequenciaJulgamento,
  calcularHoraEncerramento,
  calcularSegundaSextaSeguinte,
  criarConfigAudPadrao,
  expandirEncerramento,
  filtrarItensAud,
  importarPerfisAudJson,
  prepararHtmlParaInsercao,
} from '@/modules/aud/tempo-real-motor';
import {
  EditorElementLike,
  montarPainelAudTempoReal,
} from '@/modules/aud/tempo-real-ui';

function criarStoreMemoria(): StorageAdapter {
  const map = new Map<string, unknown>();
  return {
    get<T>(k: string, fb: T): T {
      return map.has(k) ? (map.get(k) as T) : fb;
    },
    set<T>(k: string, v: T): void {
      map.set(k, v);
    },
    remove(k: string): void {
      map.delete(k);
    },
  };
}

function criarEditorCkMock(comRange = true) {
  const inseridos: Array<{ html: string; range: unknown }> = [];
  const el = document.createElement('div') as EditorElementLike;
  el.setAttribute('contenteditable', 'true');
  el.className = 'ck-editor__editable';
  const focusSpy = vi.fn();
  el.focus = focusSpy;

  el.ckeditorInstance = {
    data: {
      processor: { toView: (html: string) => ({ viewHtml: html }) },
      toModel: (v: unknown) => v,
    },
    model: {
      document: {
        selection: { getRanges: () => (comRange ? [{ start: 0 }] : []) },
        getRoot: () => ({ isRoot: true }),
      },
      change: (cb) => cb({}),
      insertContent: (content, range) => {
        inseridos.push({ html: (content as { viewHtml: string }).viewHtml, range });
      },
      createPositionAt: (_root, offset) => ({ fallbackOffset: offset }),
    },
  };

  return { el, inseridos, focusSpy };
}

describe('AUD Tempo Real — Motor Puro', () => {
  it('calcula hora de encerramento (+12 min) e expande %HEC%', () => {
    const base = new Date(2026, 4, 11, 14, 50, 0).getTime(); // 14:50 -> 15:02
    expect(calcularHoraEncerramento(base, 12)).toBe('15:02');
    expect(expandirEncerramento('<p>Audiência encerrada às %HEC%.</p>', base, 12)).toBe(
      '<p>Audiência encerrada às 15:02.</p>',
    );
  });

  it('calcula segunda sexta-feira seguinte corretamente', () => {
    // 2026-05-11 é segunda-feira -> 1ª sexta = 15/05/2026 -> 2ª sexta = 22/05/2026
    expect(calcularSegundaSextaSeguinte(new Date(2026, 4, 11))).toBe('22/05/2026');
    // 2026-05-15 é sexta-feira -> nunca hoje -> 1ª = 22/05 -> 2ª = 29/05/2026
    expect(calcularSegundaSextaSeguinte(new Date(2026, 4, 15))).toBe('29/05/2026');
  });

  it('NÃO consome %JHORA% ao prever; só avança +5 min após confirmarConsumo()', () => {
    const seq = new GerenciadorSequenciaJulgamento(criarStoreMemoria());
    const data = '22/05/2026';

    const p1 = prepararHtmlParaInsercao('<p>Julgamento %JDATA% às %JHORA%</p>', {
      agoraMs: new Date(2026, 4, 11, 10, 0).getTime(),
      sequencia: seq,
    });
    expect(p1.horaJulgamentoPrevista).toBe('13h00');
    // Sem chamar confirmarConsumo (ex.: editor falhou), continua 13h00!
    expect(seq.preverProximoHorario(data)).toBe('13h00');

    seq.confirmarConsumo(data);
    expect(seq.preverProximoHorario(data)).toBe('13h05');

    seq.resetar(data);
    expect(seq.preverProximoHorario(data)).toBe('13h00');
  });

  it('importa formato legado AUD_DATA (perfis + S2) e filtra itens sem acentos', () => {
    const legado = {
      perfis: {
        sala1: { title: 'Sala 1', S1: [{ t: 'Instrução', h: '<p>Base</p>' }] },
      },
      S2: [{ t: 'Testemunha', h: '<p>Testem</p>' }],
    };
    const cfg = importarPerfisAudJson(legado);
    expect(cfg.perfis).toHaveLength(1);
    expect(cfg.perfis[0]?.itens).toHaveLength(2);
    expect(filtrarItensAud(cfg.perfis[0]!, 'instrucao')).toHaveLength(1);
  });
});

describe('AUD Tempo Real — UI Shadow DOM (Audiência ao Vivo)', () => {
  it('renderiza em Shadow DOM closed, NÃO consome %JHORA% se editor ausente, e insere via Enter na busca sem alert()', () => {
    const seq = new GerenciadorSequenciaJulgamento(criarStoreMemoria());
    let editorAtual: EditorElementLike | null = null;

    const handle = montarPainelAudTempoReal({
      config: criarConfigAudPadrao(),
      sequencia: seq,
      localizarEditorFn: () => editorAtual,
    });

    // Shadow DOM fechado contra scripts da página
    expect(handle.host.shadowRoot).toBeNull();
    const badge = handle.shadow.querySelector<HTMLElement>('[data-role="aud-julg-badge"]')!;
    expect(badge.textContent).toBe('Julg: 13h00');

    // Tentativa sem editor aberto: falha graciosamente (sem alert) e NÃO avança 13h00!
    const btnInstr = handle.shadow.querySelector<HTMLButtonElement>('[data-aud-item-id="aud_instrucao_base"]')!;
    btnInstr.click();
    expect(badge.textContent).toBe('Julg: 13h00');

    // Agora com CKEditor 5 aberto: busca rápida + Enter insere e avança para 13h05
    const mock = criarEditorCkMock(true);
    editorAtual = mock.el;

    const busca = handle.shadow.querySelector<HTMLInputElement>('[data-role="aud-busca"]')!;
    busca.value = 'oitiva';
    busca.dispatchEvent(new Event('input'));
    busca.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));

    expect(mock.inseridos).toHaveLength(1);
    expect(mock.inseridos[0]?.html).toContain('13h00');
    expect(mock.focusSpy).toHaveBeenCalled();
    expect(badge.textContent).toBe('Julg: 13h05');

    // Botão reset volta para 13h00 em 1 clique
    handle.shadow.querySelector<HTMLButtonElement>('[data-role="aud-julg-reset"]')!.click();
    expect(badge.textContent).toBe('Julg: 13h00');

    handle.destruir();
  });
});
