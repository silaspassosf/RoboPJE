import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iniciarAutoAssinaturaAnexarNaPagina } from '@/pje-api/anexar';
import { iniciarAutoAssinaturaAtoJudicialNaPagina } from '@/pje-api/despacho';
import { iniciarAutoAssinaturaPecNaPagina } from '@/pje-api/pec';

const fluxos = [
  { nome: 'Anexar', iniciar: iniciarAutoAssinaturaAnexarNaPagina, atraso: 500, limite: 15000, rota: '/documento/anexar' },
  { nome: 'Ato', iniciar: iniciarAutoAssinaturaAtoJudicialNaPagina, atraso: 400, limite: 20000, rota: '/tarefa/1/assinar' },
  { nome: 'PEC', iniciar: iniciarAutoAssinaturaPecNaPagina, atraso: 450, limite: 20000, rota: '/comunicacoesprocessuais/minutas' },
];
const sinal = { idProcesso: 123, search: '?robopje_assinar=1' };
const tabela = '<table><tbody class="cdk-drop-list"><tr class="cdk-drag"><td>Item</td></tr></tbody></table>';
const botao = '<button aria-label="Assinar documento(s)">Assinar documento(s)</button>';
const avancar = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(window, 'close').mockImplementation(() => {});
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

describe.each(fluxos)('$nome', ({ iniciar, atraso, limite, rota, nome }) => {
  let doc: Document;
  beforeEach(() => {
    history.replaceState(null, '', `/processo/123${rota}`);
    doc = document.implementation.createHTMLDocument('Assinatura simulada');
    doc.body.innerHTML = tabela + botao;
  });

  it('não inicia sem sinal', async () => {
    const disparo = vi.fn();
    iniciar({ ...sinal, doc, search: '', onDisparado: disparo });
    await avancar(limite);
    expect(disparo).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('respeita atraso, relocaliza botão e fecha só após confirmação', async () => {
    const antigo = doc.querySelector('button')!;
    const clique = vi.fn();
    const disparo = vi.fn();
    doc.body.addEventListener('click', clique);
    iniciar({ ...sinal, doc, onDisparado: disparo });
    antigo.outerHTML = botao;
    const novo = doc.querySelector('button')!;
    await avancar(atraso - 1);
    expect(clique).not.toHaveBeenCalled();
    await avancar(1);
    expect(disparo).toHaveBeenCalledExactlyOnceWith(novo);
    doc.body.insertAdjacentHTML('beforeend', '<div role="status">Erro na assinatura</div>');
    await avancar(2000);
    expect(window.close).not.toHaveBeenCalled();
    doc.querySelector('[role=status]')!.textContent = 'Documento assinado com sucesso';
    await avancar(1599);
    expect(window.close).not.toHaveBeenCalled();
    await avancar(1);
    expect(window.close).toHaveBeenCalledTimes(1);
    expect(clique).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('aguarda botão tardio por polling mesmo sem observer', async () => {
    vi.stubGlobal('MutationObserver', undefined);
    doc.querySelector('button')!.remove();
    const disparo = vi.fn();
    iniciar({ ...sinal, doc, onDisparado: disparo, atrasoCliqueMs: 10 });
    await avancar(100);
    doc.body.insertAdjacentHTML('beforeend', botao);
    await avancar(159);
    expect(disparo).not.toHaveBeenCalled();
    await avancar(1);
    expect(disparo).toHaveBeenCalledTimes(1);
  });

  it('cancelamento repetido interrompe clique pendente e timeout', async () => {
    const evento = vi.fn();
    const parar = iniciar({ ...sinal, doc, onDisparado: evento, onTimeout: evento });
    await avancar(atraso - 1);
    parar();
    parar();
    doc.body.insertAdjacentHTML('beforeend', botao);
    await avancar(limite);
    expect(evento).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('expira no limite do fluxo e ignora botão habilitado depois', async () => {
    const btn = doc.querySelector('button')!;
    btn.disabled = true;
    const timeout = vi.fn();
    const disparo = vi.fn();
    iniciar({ ...sinal, doc, onTimeout: timeout, onDisparado: disparo });
    await avancar(limite - 1);
    expect(timeout).not.toHaveBeenCalled();
    await avancar(1);
    btn.disabled = false;
    await avancar(1000);
    expect(timeout).toHaveBeenCalledTimes(1);
    expect(disparo).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('não clica se botão for desabilitado durante atrasoCliqueMs e dispara ao reabilitar', async () => {
    const btn = doc.querySelector('button')!;
    const clique = vi.fn();
    const disparo = vi.fn();
    const timeout = vi.fn();
    btn.addEventListener('click', clique);
    iniciar({ ...sinal, doc, onDisparado: disparo, onTimeout: timeout });
    await avancar(atraso - 10);
    btn.disabled = true;
    await avancar(10);
    expect(clique).not.toHaveBeenCalled();
    expect(disparo).not.toHaveBeenCalled();
    expect(timeout).not.toHaveBeenCalled();
    await avancar(300);
    expect(clique).not.toHaveBeenCalled();
    btn.disabled = false;
    await avancar(0);
    await avancar(atraso - 1);
    expect(clique).not.toHaveBeenCalled();
    await avancar(1);
    expect(clique).toHaveBeenCalledTimes(1);
    expect(disparo).toHaveBeenCalledExactlyOnceWith(btn);
    expect(timeout).not.toHaveBeenCalled();
  });

  it('expira no timeout se botão permanecer desabilitado durante atrasoCliqueMs', async () => {
    const btn = doc.querySelector('button')!;
    const clique = vi.fn();
    const disparo = vi.fn();
    const timeout = vi.fn();
    btn.addEventListener('click', clique);
    iniciar({ ...sinal, doc, onDisparado: disparo, onTimeout: timeout });
    await avancar(atraso - 10);
    btn.disabled = true;
    await avancar(limite - atraso + 9);
    expect(timeout).not.toHaveBeenCalled();
    expect(disparo).not.toHaveBeenCalled();
    await avancar(1);
    expect(timeout).toHaveBeenCalledTimes(1);
    expect(disparo).not.toHaveBeenCalled();
    expect(clique).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserva confirmação alternativa específica da tela', async () => {
    iniciar({ ...sinal, doc });
    await avancar(atraso);
    history.replaceState(null, '', '/processo/123/detalhe');
    if (nome === 'PEC') {
      await avancar(2000);
      expect(window.close).not.toHaveBeenCalled();
      doc.body.innerHTML = '<span>Não há expedientes sendo confeccionados</span>';
    }
    await avancar(1600);
    expect(window.close).toHaveBeenCalledTimes(1);
  });
});

it('PEC aguarda expedientes mesmo com botão habilitado', async () => {
  const doc = document.implementation.createHTMLDocument('PEC');
  doc.body.innerHTML = botao;
  const disparo = vi.fn();
  iniciarAutoAssinaturaPecNaPagina({ ...sinal, doc, onDisparado: disparo });
  await avancar(1000);
  expect(disparo).not.toHaveBeenCalled();
  doc.body.insertAdjacentHTML('beforeend', tabela);
  await avancar(750);
  expect(disparo).toHaveBeenCalledTimes(1);
});
