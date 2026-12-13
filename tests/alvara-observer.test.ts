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

it('chama observer.takeRecords() após montagem inicial e timer para evitar auto-mutação', async () => {
  vi.useFakeTimers();
  vi.resetModules();
  let mutacao!: () => void;
  const takeRecords = vi.fn(() => []);
  vi.stubGlobal('MutationObserver', class {
    constructor(fn: () => void) { mutacao = fn; }
    observe() {}
    disconnect() {}
    takeRecords = takeRecords;
  });

  try {
    const siscondjMod = await import('@/modules/alvara/preenchimento-siscondj');
    const estadoMod = await import('@/modules/alvara/estado');
    const extracaoMod = await import('@/modules/alvara/extracao');
    const dockMod = await import('@/modules/alvara/dock-painel2');

    vi.spyOn(siscondjMod, 'ehPaginaSiscondj').mockReturnValue(true);
    vi.spyOn(siscondjMod, 'iniciarAutomacaoSiscondj').mockImplementation(() => {});
    const dados = estadoMod.criarEstadoAlvara(
      extracaoMod.extrairValoresDecisao('R$ 889,35, referente ao IR'),
      null,
    );
    vi.spyOn(estadoMod, 'carregarEstadoAlvara').mockReturnValue(dados);

    expect(dockMod.iniciarModoAlvaraExterno()).toBe(true);
    expect(takeRecords).toHaveBeenCalledTimes(1);

    mutacao();
    await vi.advanceTimersByTimeAsync(60);
    expect(takeRecords).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  }
});
