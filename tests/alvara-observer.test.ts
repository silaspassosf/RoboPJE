import { expect, it, vi } from 'vitest';
import * as siscondj from '@/modules/alvara/preenchimento-siscondj';
import * as estado from '@/modules/alvara/estado';
import { extrairValoresDecisao } from '@/modules/alvara/extracao';
import { DOCK_ALVARA_ID, iniciarModoAlvaraExterno } from '@/modules/alvara/dock-painel2';

it('agrupa mutações e recupera o painel removido sem reinstalar o monitor', async () => {
  vi.useFakeTimers();
  let mutacao!: () => void;
  vi.stubGlobal('MutationObserver', class {
    constructor(fn: () => void) { mutacao = fn; }
    observe() {}
    disconnect() {}
  });
  try {
    vi.spyOn(siscondj, 'ehPaginaSiscondj').mockReturnValue(true);
    vi.spyOn(siscondj, 'iniciarAutomacaoSiscondj').mockImplementation(() => {});
    const dados = estado.criarEstadoAlvara(extrairValoresDecisao('R$ 889,35, referente ao IR'), null);
    const ler = vi.spyOn(estado, 'carregarEstadoAlvara').mockReturnValue(dados);
    expect(iniciarModoAlvaraExterno()).toBe(true);
    expect(iniciarModoAlvaraExterno()).toBe(true);
    const painel = document.getElementById(DOCK_ALVARA_ID)!;
    expect(painel).toBeTruthy();
    painel.remove();
    ler.mockClear();
    for (let i = 0; i < 20; i++) mutacao();
    await vi.advanceTimersByTimeAsync(60);
    expect(ler).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(`#${DOCK_ALVARA_ID}`)).toHaveLength(1);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  }
});
