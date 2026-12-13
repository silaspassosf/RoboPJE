import { afterEach, expect, it, vi } from 'vitest';
import { instalarMarcadorDiaAudienciaDetalhe } from '@/modules/aud/detalhe-badge';

function preparar() {
  vi.useFakeTimers();
  let mutacao!: () => void;
  vi.stubGlobal('MutationObserver', class {
    constructor(fn: () => void) { mutacao = fn; }
    observe() {}
    disconnect() {}
  });
  const doc = document.implementation.createHTMLDocument('Detalhe');
  const html = '<dd class="campo-informacao-icone">Dia 11/06/2026</dd>';
  doc.body.innerHTML = html;
  const controle = instalarMarcadorDiaAudienciaDetalhe({ doc, forcarRota: true });
  const buscar = vi.spyOn(doc, 'querySelectorAll');
  const buscas = () => buscar.mock.calls.filter(([s]) => s === 'dd.campo-informacao-icone').length;
  return { doc, controle, mutacao, buscas, html };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('agrupa 100 notificações sem perder o cabeçalho recriado com a mesma data', () => {
  const { doc, controle, mutacao, buscas, html } = preparar();
  for (let i = 0; i < 100; i++) mutacao();
  vi.advanceTimersByTime(60);
  expect(buscas()).toBe(1);
  doc.body.innerHTML = html;
  mutacao();
  vi.advanceTimersByTime(60);
  expect(doc.querySelectorAll('[data-robopje-dia-aud]')).toHaveLength(1);
  controle.desconectar();
});

it('desconectar cancela tanto a atualização pendente quanto as tentativas', () => {
  const { controle, mutacao, buscas } = preparar();
  mutacao();
  controle.desconectar();
  vi.advanceTimersByTime(3000);
  expect(buscas()).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

it('não cria setInterval quando o cabeçalho já existe na montagem inicial e ignora auto-mutação', async () => {
  vi.useFakeTimers();
  const spyInterval = vi.spyOn(window, 'setInterval');
  const doc = document.implementation.createHTMLDocument('Detalhe');
  doc.body.innerHTML = '<dd class="campo-informacao-icone">Dia 11/06/2026</dd>';

  const controle = instalarMarcadorDiaAudienciaDetalhe({ doc, forcarRota: true });
  expect(spyInterval).not.toHaveBeenCalled();
  expect(doc.querySelectorAll('[data-robopje-dia-aud]')).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);

  // Simula recriação do cabeçalho pelo Angular e verifica que a reinserção não agenda nova varredura.
  doc.body.innerHTML = '<dd class="campo-informacao-icone">Dia 12/06/2026</dd>';
  await vi.advanceTimersByTimeAsync(0);
  const buscar = vi.spyOn(doc, 'querySelectorAll');
  await vi.advanceTimersByTimeAsync(60);
  expect(buscar.mock.calls.filter(([s]) => s === 'dd.campo-informacao-icone')).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(buscar.mock.calls.filter(([s]) => s === 'dd.campo-informacao-icone')).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);

  controle.desconectar();
});
