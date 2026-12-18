import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import { criarCatalogoBasicoInstalacao } from '@/core/config/catalogo-padrao';
import { prepararSubstituicaoRascunhoParaDespacho } from '@/modules/auditoria-execucao';
import * as movimentosApi from '@/pje-api/movimentos';
import * as pecApi from '@/pje-api/pec';
import * as processoApi from '@/pje-api/processo';
import * as variadosApi from '@/pje-api/variados';

const client = {} as PjeApiClient;
const ID_PROCESSO = 123456;

describe('Auditoria de Execução — substituição de rascunho para Despacho', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Caso 1: Elaborar decisão (504) com rascunho de decisão → cancela conclusão e limpa rascunhos', async () => {
    let rascunhos: processoApi.TimelineItem[] = [
      { id: 9001, tipo: 'Decisão', titulo: 'Decisão' },
    ];
    const listarSpy = vi
      .spyOn(processoApi, 'listarRascunhosTimeline')
      .mockImplementation(async () => [...rascunhos]);
    const cancelarSpy = vi
      .spyOn(variadosApi, 'cancelarConclusao')
      .mockResolvedValue({ ok: true, etapas: [], tarefaAtual: 'Análise' });
    const limparSpy = vi
      .spyOn(processoApi, 'limparRascunhosTimeline')
      .mockImplementation(async () => {
        const removidos = rascunhos.length;
        rascunhos = [];
        return {
          ok: true,
          removidos,
          detalhes: [],
          falhas: [],
          restantes: [],
        };
      });
    vi.spyOn(processoApi, 'obterTimeline').mockResolvedValue([]);
    vi.spyOn(movimentosApi, 'obterTarefaMaisRecente').mockResolvedValue({
      idTarefa: 504,
      nomeTarefa: 'Elaborar decisão',
    });
    const limparLocaisSpy = vi
      .spyOn(pecApi, 'limparRascunhosLocaisAtoAgrupado')
      .mockReturnValue(0);

    const res = await prepararSubstituicaoRascunhoParaDespacho(ID_PROCESSO, client);

    expect(listarSpy).toHaveBeenCalledWith(ID_PROCESSO, client);
    expect(cancelarSpy).toHaveBeenCalledWith(ID_PROCESSO, client);
    expect(limparSpy).toHaveBeenCalledWith(ID_PROCESSO, client);
    expect(limparLocaisSpy).toHaveBeenCalledWith(ID_PROCESSO);
    expect(res).toEqual({ cancelouConclusao: true, rascunhosRemovidos: 1 });
    expect(rascunhos).toHaveLength(0);
  });

  it('Caso 2: Elaborar sentença (505) sem rascunho → cancela conclusão para rotear ao Despacho', async () => {
    vi.spyOn(processoApi, 'listarRascunhosTimeline').mockResolvedValue([]);
    const cancelarSpy = vi
      .spyOn(variadosApi, 'cancelarConclusao')
      .mockResolvedValue({ ok: true, etapas: [], tarefaAtual: 'Análise' });
    const limparSpy = vi.spyOn(processoApi, 'limparRascunhosTimeline').mockResolvedValue({
      ok: true,
      removidos: 0,
      detalhes: [],
      falhas: [],
      restantes: [],
    });
    vi.spyOn(processoApi, 'obterTimeline').mockResolvedValue([]);
    vi.spyOn(movimentosApi, 'obterTarefaMaisRecente').mockResolvedValue({
      idTarefa: 505,
      nomeTarefa: 'Elaborar sentença',
    });
    vi.spyOn(pecApi, 'limparRascunhosLocaisAtoAgrupado').mockReturnValue(0);

    const res = await prepararSubstituicaoRascunhoParaDespacho(ID_PROCESSO, client);

    expect(cancelarSpy).toHaveBeenCalledWith(ID_PROCESSO, client);
    expect(limparSpy).toHaveBeenCalledWith(ID_PROCESSO, client);
    expect(res).toEqual({ cancelouConclusao: true, rascunhosRemovidos: 0 });
  });

  it('Caso 3: Análise (500) sem rascunho de ato judicial → não cancela nem remove nada', async () => {
    vi.spyOn(processoApi, 'listarRascunhosTimeline').mockResolvedValue([]);
    const cancelarSpy = vi.spyOn(variadosApi, 'cancelarConclusao');
    const limparSpy = vi.spyOn(processoApi, 'limparRascunhosTimeline');
    vi.spyOn(processoApi, 'obterTimeline').mockResolvedValue([]);
    vi.spyOn(movimentosApi, 'obterTarefaMaisRecente').mockResolvedValue({
      idTarefa: 500,
      nomeTarefa: 'Análise',
    });
    const limparLocaisSpy = vi.spyOn(pecApi, 'limparRascunhosLocaisAtoAgrupado');

    const res = await prepararSubstituicaoRascunhoParaDespacho(ID_PROCESSO, client);

    expect(cancelarSpy).not.toHaveBeenCalled();
    expect(limparSpy).not.toHaveBeenCalled();
    expect(limparLocaisSpy).not.toHaveBeenCalled();
    expect(res).toEqual({ cancelouConclusao: false, rascunhosRemovidos: 0 });
  });
});

describe('Auditoria de Execução — botão nativo no catálogo', () => {
  it('ferramentas_auditoria_execucao está presente na aba ferramentas', () => {
    const grupos = criarCatalogoBasicoInstalacao('usuario.teste');
    const ferramentas = grupos.find((g) => g.id === 'ferramentas');
    expect(ferramentas).toBeTruthy();
    const botao = ferramentas?.itens.find(
      (it) => it.tipo === 'acao' && it.id === 'ferramentas_auditoria_execucao',
    );
    expect(botao).toBeTruthy();
    if (botao && botao.tipo === 'acao') {
      expect(botao.nome).toBe('Auditoria de Execução');
      expect(botao.payload).toEqual({
        tipo: 'modulo',
        moduloId: 'auditoria_execucao',
      });
    }
  });
});
