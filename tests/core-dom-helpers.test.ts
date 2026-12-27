import { describe, expect, it, vi } from 'vitest';
import { injetarEstiloUnico, observarMutacoesDebounced } from '@/core/dom/helpers';
import { normalizarCompacto, normalizarTexto } from '@/core/utils/formatacao';

describe('core/dom/helpers e formatacao centralizada', () => {
  it('normalizarTexto e normalizarCompacto removem acentos, case e espaços extras', () => {
    expect(normalizarTexto('  Execução   Fiscal  ')).toBe('execucao   fiscal');
    expect(normalizarCompacto('  Execução   Fiscal \n\t Ágil ')).toBe('execucao fiscal agil');
  });

  it('injetarEstiloUnico é idempotente e atualiza CSS sem duplicar <style>', () => {
    const id = 'robopje-test-style-unico';
    document.getElementById(id)?.remove();

    const s1 = injetarEstiloUnico(id, '.a{color:red}');
    const s2 = injetarEstiloUnico(id, '.a{color:blue}');
    expect(s1).toBe(s2);
    expect(document.querySelectorAll(`style#${id}`).length).toBe(1);
    expect(s2.textContent).toBe('.a{color:blue}');

    s1.remove();
  });

  it('observarMutacoesDebounced agrupa rajadas de mutações e limpa timer ao desconectar', async () => {
    vi.useFakeTimers();
    try {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const cb = vi.fn();

      const desconectar = observarMutacoesDebounced(container, cb, {
        debounceMs: 50,
        executarInicial: true,
      });
      expect(cb).toHaveBeenCalledTimes(1);

      // Simula rajada de mutações DOM
      container.appendChild(document.createElement('span'));
      container.appendChild(document.createElement('span'));
      container.appendChild(document.createElement('span'));
      await Promise.resolve();

      vi.advanceTimersByTime(49);
      expect(cb).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect(cb).toHaveBeenCalledTimes(2);

      // Mutações após desconectar não disparam mais
      container.appendChild(document.createElement('span'));
      desconectar();
      vi.advanceTimersByTime(100);
      expect(cb).toHaveBeenCalledTimes(2);

      container.remove();
    } finally {
      vi.useRealTimers();
    }
  });
});
