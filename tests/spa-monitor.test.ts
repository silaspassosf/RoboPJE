import { pjeClientPadrao } from '@/core/http/pje-client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { iniciarMonitorSpaPje } from '@/app/spa-monitor';
import * as atalhosMod from '@/modules/atalhos';
import * as audMod from '@/modules/aud';
import * as infojudMod from '@/modules/infojud';
import * as pecApi from '@/pje-api/pec';
import * as processo from '@/pje-api/processo';
import * as robo from '@/robo';

const moduloExecutor = vi.hoisted(() => vi.fn(async () => ({ ok: true })));

vi.mock('@/robo/peticao/coletor-executor', () => ({
  criarExecutorAcaoCatalogo: vi.fn(() => moduloExecutor),
}));

vi.mock('@/modules/aud', () => ({ instalarMarcadorDiaAudienciaDetalhe: vi.fn() }));
vi.mock('@/robo', async () => {
  const regras = await import('@/robo/regras-extras');
  return {
    ...regras,
    instalarBotaoAnalisarPeticoesTimeline: vi.fn(() => ({ desconectar: vi.fn() })),
    sincronizarBotoesLimparPeticoesTimeline: vi.fn(),
    pararSincronizacaoLimparPeticoesTimeline: vi.fn(),
    executarRegrasAoAbrir: vi.fn(),
  };
});

const push = history.pushState;
const replace = history.replaceState;
const detalhe = '/pjekz/processo/123/detalhe';
const fase = vi.fn();
const atualizar = vi.fn();
let pararListener: () => void;
let pop: EventListener;

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', detalhe);
  const registrar = robo.registrarListenerRascunhosDetectados;
  vi.spyOn(robo, 'registrarListenerRascunhosDetectados').mockImplementation(fn => {
    pararListener = registrar(fn);
    return pararListener;
  });
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((tipo, fn, opts) => {
    if (tipo === 'popstate') pop = fn as EventListener;
    add(tipo, fn, opts);
  });
  vi.spyOn(processo, 'obterDadosProcesso').mockResolvedValue({ id: 123, faseProcessual: 'Execução' });
  vi.spyOn(processo, 'obterTimeline').mockResolvedValue([]);
  vi.spyOn(pjeClientPadrao, 'request').mockRejectedValue(new Error('Sem minuta A'));
});

function observarLeiturasPendentes() {
  const sinaisFase: AbortSignal[] = [];
  const sinaisRascunhos: AbortSignal[] = [];
  vi.mocked(processo.obterDadosProcesso).mockImplementation((_id, _client, signal) =>
    new Promise((_, rejeitar) => {
      if (!signal) return;
      sinaisFase.push(signal);
      signal.addEventListener('abort', () => rejeitar(new DOMException('Cancelado', 'AbortError')), { once: true });
    }),
  );
  vi.spyOn(robo, 'executarReconhecerRascunhoTimeline').mockImplementation((_id, _client, opts) =>
    new Promise((_, rejeitar) => {
      if (!opts?.signal) return;
      sinaisRascunhos.push(opts.signal);
      opts.signal.addEventListener('abort', () => rejeitar(new DOMException('Cancelado', 'AbortError')), { once: true });
    }),
  );
  return { sinaisFase, sinaisRascunhos };
}

it('cancela leituras anteriores sem cancelar o próximo processo', async () => {
  const { sinaisFase, sinaisRascunhos } = observarLeiturasPendentes();
  iniciar();
  expect(sinaisFase).toHaveLength(1);
  expect(sinaisRascunhos).toHaveLength(1);
  history.pushState(null, '', '/processo/456/detalhe');
  await vi.advanceTimersByTimeAsync(100);
  expect(sinaisFase.map(s => s.aborted)).toEqual([true, false]);
  expect(sinaisRascunhos.map(s => s.aborted)).toEqual([true, false]);
  expect(atualizar).not.toHaveBeenCalled();
  history.pushState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(100);
  expect(sinaisFase.every(s => s.aborted)).toBe(true);
  expect(sinaisRascunhos.every(s => s.aborted)).toBe(true);
  expect(atualizar.mock.calls).toEqual([[[]]]);
});

it('revalidar substitui só os rascunhos e rota idêntica não cancela leituras', async () => {
  const { sinaisFase, sinaisRascunhos } = observarLeiturasPendentes();
  const revalidar = iniciar();
  history.replaceState(null, '', detalhe);
  await vi.advanceTimersByTimeAsync(100);
  expect(sinaisFase.map(s => s.aborted)).toEqual([false]);
  expect(sinaisRascunhos.map(s => s.aborted)).toEqual([false]);
  revalidar(123);
  expect(sinaisFase.map(s => s.aborted)).toEqual([false]);
  expect(sinaisRascunhos.map(s => s.aborted)).toEqual([true, false]);
  history.pushState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(100);
});

function iniciar() {
  return iniciarMonitorSpaPje({
    modal: { definirFaseAtual: fase, registrarStatusRobo: vi.fn(), atualizarRascunhosDetectados: atualizar },
    executarAcaoPorNomeOuChave: vi.fn(),
  });
}

afterEach(() => {
  pararListener?.();
  window.removeEventListener('popstate', pop);
  history.pushState = push;
  history.replaceState = replace;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('mantém uma consulta por entrada e não repete leituras em repouso ou rota idêntica', async () => {
  iniciar();
  for (let i = 0; i < 10; i++) {
    history.replaceState(null, '', detalhe);
    await vi.advanceTimersByTimeAsync(100);
  }
  await vi.advanceTimersByTimeAsync(10_000);
  expect(processo.obterDadosProcesso).toHaveBeenCalledTimes(1);
  expect(processo.obterDadosProcesso).toHaveBeenCalledWith(
    123,
    pjeClientPadrao,
    expect.any(AbortSignal),
    { cacheTtlMs: 3000 },
  );
  expect(processo.obterTimeline).toHaveBeenCalledTimes(1);
  expect(pjeClientPadrao.request).toHaveBeenCalledTimes(1);
  expect(robo.executarRegrasAoAbrir).toHaveBeenCalledTimes(1);
  expect(atualizar).toHaveBeenCalledTimes(1);
});

it('não acumula consultas nem agendamentos em trocas rápidas de detalhe', async () => {
  iniciar();
  for (let i = 1; i <= 20; i++) {
    history.pushState(null, '', `/pjekz/processo/${i}/detalhe`);
    await vi.advanceTimersByTimeAsync(100);
  }
  await vi.advanceTimersByTimeAsync(1000);
  expect(processo.obterDadosProcesso).toHaveBeenCalledTimes(21);
  expect(processo.obterTimeline).toHaveBeenCalledTimes(21);
  expect(pjeClientPadrao.request).toHaveBeenCalledTimes(21);
  expect(robo.executarRegrasAoAbrir).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ idProcesso: 20 }));
  expect(vi.getTimerCount()).toBe(0);
});

it('cancela a execução ao sair do detalhe antes dos 600 ms', async () => {
  iniciar();
  history.pushState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(700);
  expect(robo.executarRegrasAoAbrir).not.toHaveBeenCalled();
});

it('revalida a URL mesmo nos 80 ms antes da reação SPA', async () => {
  iniciar();
  await vi.advanceTimersByTimeAsync(590);
  history.replaceState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(20);
  expect(robo.executarRegrasAoAbrir).not.toHaveBeenCalled();
});

it('aplica somente a fase e as regras do segundo processo', async () => {
  let resolver!: (dados: processo.DadosProcesso) => void;
  vi.mocked(processo.obterDadosProcesso).mockImplementationOnce(() => new Promise(r => { resolver = r; }));
  iniciar();
  history.pushState(null, '', '/pjekz/processo/456/detalhe');
  await vi.advanceTimersByTimeAsync(100);
  resolver({ id: 123, faseProcessual: 'Liquidação' });
  await vi.advanceTimersByTimeAsync(650);
  expect(fase.mock.calls).toEqual([['execucao']]);
  expect(robo.executarRegrasAoAbrir).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ idProcesso: 456 }));
});

it('publica uma vez a lista vazia e aceita eventos externos só do processo atual', async () => {
  iniciar();
  await vi.advanceTimersByTimeAsync(0);
  expect(atualizar.mock.calls).toEqual([[[]]]);
  robo.notificarRascunhosDetectados(456, []);
  expect(atualizar).toHaveBeenCalledTimes(1);
  robo.notificarRascunhosDetectados(123, []);
  expect(atualizar).toHaveBeenCalledTimes(2);
});

it('revalida após assinatura sem duplicar a notificação de lista preenchida', async () => {
  const revalidar = iniciar();
  await vi.advanceTimersByTimeAsync(0);
  atualizar.mockClear();
  vi.mocked(processo.obterTimeline).mockResolvedValue([{ id: 12, tipo: 'Certidão' }]);
  revalidar(123);
  await vi.advanceTimersByTimeAsync(0);
  expect(atualizar).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: 12 })]);
  revalidar(456);
  await vi.advanceTimersByTimeAsync(0);
  expect(atualizar).toHaveBeenCalledTimes(1);
});

it('ignora a consulta antiga de rascunhos ao trocar a rota do mesmo processo', async () => {
  let resolver!: (itens: processo.TimelineItem[]) => void;
  vi.mocked(processo.obterTimeline).mockImplementationOnce(() => new Promise(r => { resolver = r; }));
  iniciar();
  history.replaceState(null, '', detalhe + '?aba=2');
  await vi.advanceTimersByTimeAsync(100);
  resolver([{ id: 17, tipo: 'Certidão' }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(atualizar.mock.calls).toEqual([[[]]]);
});

it('desconecta marcador/escaninho ao sair de /detalhe e limpa vigia/auto-assinatura ao sair de /minutas', async () => {
  const desconectarAud = vi.fn();
  const limparAutoAssinatura = vi.fn();
  vi.mocked(audMod.instalarMarcadorDiaAudienciaDetalhe).mockReturnValue({
    atualizar: vi.fn(() => true),
    desconectar: desconectarAud,
  });
  vi.spyOn(pecApi, 'iniciarAutoAssinaturaPecNaPagina').mockReturnValue(limparAutoAssinatura);
  vi.spyOn(pecApi, 'hidratarAtoAgrupadoPec').mockResolvedValue({
    hidratado: false,
    motivo: 'teste',
  } as never);
  vi.spyOn(pecApi, 'iniciarVigiaAtoAgrupadoPec').mockReturnValue(() => undefined);
  vi.spyOn(pecApi, 'iniciarListenerMovimentoPosAssinaturaPec').mockReturnValue(() => undefined);
  const spyPararVigia = vi.spyOn(pecApi, 'pararVigiaAtoAgrupadoPec');
  vi.spyOn(infojudMod, 'iniciarWorkerMinutasInfojud').mockReturnValue(false);
  vi.spyOn(atalhosMod, 'iniciarSeletorRapidoTribunal').mockReturnValue(false);

  iniciar();
  expect(audMod.instalarMarcadorDiaAudienciaDetalhe).toHaveBeenCalledTimes(1);
  expect(desconectarAud).not.toHaveBeenCalled();

  const pararSync = vi.mocked(robo.pararSincronizacaoLimparPeticoesTimeline);
  pararSync.mockClear();

  history.pushState(null, '', '/pjekz/processo/123/comunicacoesprocessuais/minutas');
  await vi.advanceTimersByTimeAsync(100);

  expect(desconectarAud).toHaveBeenCalledTimes(1);
  expect(pararSync).toHaveBeenCalledTimes(1);
  expect(pecApi.iniciarAutoAssinaturaPecNaPagina).toHaveBeenCalledTimes(1);
  expect(limparAutoAssinatura).not.toHaveBeenCalled();

  spyPararVigia.mockClear();
  history.pushState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(100);

  expect(spyPararVigia).toHaveBeenCalledTimes(1);
  expect(limparAutoAssinatura).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('encaminha ações de módulo do disparo automático ao executor de catálogo', async () => {
  iniciar();
  await vi.advanceTimersByTimeAsync(700);

  const chamada = vi.mocked(robo.executarRegrasAoAbrir).mock.calls[0]?.[0];
  expect(chamada).toBeTruthy();

  await chamada!.executarAcaoNome?.(
    {
      origem: 'modulo',
      id: 'mod_solicitar_esclarecimentos_perito',
      nome: 'Solicitar Esclarecimentos ao Perito',
    },
    { idProcesso: 123 },
  );

  expect(moduloExecutor).toHaveBeenCalledWith(
    expect.objectContaining({
      origem: 'modulo',
      id: 'mod_solicitar_esclarecimentos_perito',
    }),
    expect.objectContaining({ idProcesso: 123 }),
  );
});

it('coalesce múltiplos eventos de rota em 80 ms com timer único', async () => {
  iniciar();
  history.pushState(null, '', '/pjekz/processo/201/detalhe');
  history.replaceState(null, '', '/pjekz/processo/202/detalhe');
  history.pushState(null, '', '/pjekz/processo/203/detalhe');
  await vi.advanceTimersByTimeAsync(80);
  await vi.advanceTimersByTimeAsync(600);
  expect(processo.obterDadosProcesso).toHaveBeenCalledTimes(2);
  expect(robo.executarRegrasAoAbrir).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ idProcesso: 203 }));
});

it('escopa iniciarBotaoTrocarJuizNaMinuta apenas à rota /minutar', async () => {
  const trocarJuiz = await import('@/modules/trocar-juiz');
  const spyIniciar = vi.spyOn(trocarJuiz, 'iniciarBotaoTrocarJuizNaMinuta');
  const spyParar = vi.spyOn(trocarJuiz, 'pararBotaoTrocarJuizNaMinuta');

  iniciar();
  // Em /detalhe não deve iniciar trocar-juiz
  expect(spyIniciar).not.toHaveBeenCalled();
  expect(spyParar).toHaveBeenCalledTimes(1);

  spyParar.mockClear();
  history.pushState(null, '', '/pjekz/processo/123/tarefa/503/minutar');
  await vi.advanceTimersByTimeAsync(100);
  expect(spyIniciar).toHaveBeenCalledTimes(1);

  history.pushState(null, '', '/painel');
  await vi.advanceTimersByTimeAsync(100);
  expect(spyParar).toHaveBeenCalledTimes(1);
});
