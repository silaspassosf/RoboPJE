import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PjeApiClient } from '@/core/http/pje-client';
import {
  ID_CONTAINER_VARIAVEIS_MODELO,
  ID_SELECT_VARIAVEIS_MODELO,
  iniciarBarraVariaveisModelos,
  pararBarraVariaveisModelos,
  sincronizarBarraVariaveisModelos,
} from '@/modules/modelos/variaveis-ui';
import { invalidarCacheTimeline, obterCorpoModelo } from '@/pje-api/processo';
import {
  VARIAVEIS_MODELO_MAISPJE,
  obterCodigoValidacaoDocumento,
  resolverVariaveisModelo,
} from '@/pje-api/variaveis-modelo';

function criarClientMock(
  rotas: Record<string, unknown>,
): { client: PjeApiClient; chamadas: string[] } {
  const chamadas: string[] = [];
  const fetchMock = vi.fn(async (url: string) => {
    const parsed = new URL(url);
    const key = `${parsed.pathname}${parsed.search}`;
    chamadas.push(key);

    for (const [pattern, payload] of Object.entries(rotas)) {
      if (key === pattern || parsed.pathname === pattern) {
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
    }
    return new Response(JSON.stringify({ erro: 'não encontrado' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  });

  const client = new PjeApiClient({
    baseUrl: 'https://pje.trt2.jus.br',
    fetchFn: fetchMock as unknown as typeof fetch,
    getCookieString: () => 'Xsrf-Token=tok',
  });
  return { client, chamadas };
}

describe('Catálogo e resolução de variáveis [maisPje:...] via API', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    invalidarCacheTimeline();
  });

  it('replica todas as 43 variáveis esperadas do seletor +PJe', () => {
    expect(VARIAVEIS_MODELO_MAISPJE).toHaveLength(43);
    const valores = VARIAVEIS_MODELO_MAISPJE.map((v) => v.valor);
    expect(valores[0]).toBe('[maisPje:exequente]');
    expect(valores).toContain('[maisPje:justiçagratuita]');
    expect(valores).toContain('[maisPje:justiçagratuitaData]');
    expect(valores).toContain('[maisPje:transitoJulgado]');
    expect(valores).toContain('[maisPje:custasArbitradas]');
    expect(valores).toContain('[maisPje:último:anexos]');
    expect(valores).toContain('[maisPje:exequente:telefone]');
    expect(valores).toContain('[maisPje:perguntar:texto]');
    expect(valores).toContain('[maisPje:perguntar:data]');
    expect(valores).toContain('[maisPje:perguntar:valor]');
    expect(valores[valores.length - 1]).toBe('[maisPje:magistrado:modulo8]');
  });

  it('calcula código de validação (:chave) a partir de dataInclusaoBin e idBin', async () => {
    const { client } = criarClientMock({
      '/pje-comum-api/api/processos/id/999/documentos/id/555': {
        id: 555,
        dataInclusaoBin: '2026-04-10T14:25:33.123-03:00',
        idBin: 123456,
      },
    });
    const chave = await obterCodigoValidacaoDocumento(999, 555, client);
    expect(chave).toBe('26041014253312300000000123456');
  });

  it('resolve todas as variáveis de processo, partes, dívida, audiência, perito, magistrado e timeline via API', async () => {
    const { client } = criarClientMock({
      '/pje-comum-api/api/processos/id/100': {
        id: 100,
        numero: '1000123-45.2025.5.02.0703',
        dataTransitoJulgado: '2025-11-20T00:00:00',
        justicaGratuita: true,
        dataJusticaGratuita: '2025-05-10T00:00:00',
        custasArbitradas: 350.5,
      },
      '/pje-comum-api/api/processos/id/100/partes': {
        ATIVO: [{ idPessoa: 11, nome: 'MARIA SILVA & CIA', telefoneCelular: '11998765432' }],
        PASSIVO: [{ idPessoa: 22, nome: 'EMPRESA REU LTDA' }],
        TERCEIROS: [],
      },
      '/pje-gigs-api/api/execucao/processo/100': [
        { valorExecucao: 15432.1, dataAtualizacao: '2026-02-01' },
      ],
      '/pje-comum-api/api/processos/id/100/audiencias': [
        {
          id: 77,
          dataInicio: '2026-06-15T14:30:00',
          status: 'DESIGNADA',
        },
      ],
      '/pje-comum-api/api/processos/id/100/peritos': [{ nome: 'DR. CARLOS PERITO' }],
      '/pje-comum-api/api/processos/id/100/tarefas/502/conclusao/magistrados': {
        idMagistradoSugerido: 2,
        magistrados: [
          { id: 1, nome: 'JUIZ A' },
          { id: 2, nome: 'DRA. HELENA MAGISTRADA' },
        ],
      },
      '/pje-comum-api/api/processos/id/100/timeline': [
        {
          id: 901,
          idUnicoDocumento: 'docUlt1',
          tipo: 'Certidão',
          titulo: 'Certidão',
          anexos: [{ id: 902, idUnicoDocumento: 'anx1' }, { id: 903, idUnicoDocumento: 'anx2' }],
        },
        { id: 801, idUnicoDocumento: 'chave1', tipo: 'Chave de Acesso', titulo: 'Chave de Acesso' },
        { id: 802, idUnicoDocumento: 'sent1', tipo: 'Sentença', titulo: 'Sentença' },
        { id: 803, idUnicoDocumento: 'desp1', tipo: 'Despacho', titulo: 'Despacho' },
        { id: 804, idUnicoDocumento: 'dec1', tipo: 'Decisão', titulo: 'Decisão' },
        { id: 805, idUnicoDocumento: 'acord1', tipo: 'Acórdão', titulo: 'Acórdão' },
        { id: 806, idUnicoDocumento: 'ata1', tipo: 'Ata da Audiência', titulo: 'Ata da Audiência' },
        { id: 807, idUnicoDocumento: 'calc1', tipo: 'Planilha de Cálculos', titulo: 'Planilha de Cálculos' },
        { id: 808, idUnicoDocumento: 'alv1', tipo: 'Alvará', titulo: 'Alvará Judicial' },
        { id: 809, idUnicoDocumento: 'cont1', tipo: 'Contestação', titulo: 'Contestação' },
        { id: 810, idUnicoDocumento: 'man1', tipo: 'Manifestação', titulo: 'Manifestação' },
        { id: 811, idUnicoDocumento: 'ini1', tipo: 'Petição Inicial', titulo: 'Petição Inicial' },
      ],
      '/pje-comum-api/api/processos/id/100/documentos/id/802': {
        id: 802,
        dataInclusaoBin: '2025-10-01T10:00:00.000-03:00',
        idBin: 42,
      },
      '/pje-comum-api/api/processos/id/100/documentos/id/901': {
        id: 901,
        dataInclusaoBin: '2026-01-05T09:15:00.000-03:00',
        idBin: 99,
      },
    });

    const template = [
      'Exeq=[maisPje:exequente]',
      'Exec=[maisPje:executado]',
      'Tel=[maisPje:exequente:telefone]',
      'Div=[maisPje:valorDivida]',
      'DtDiv=[maisPje:dataDaDivida]',
      'JG=[maisPje:justiçagratuita]',
      'JGDt=[maisPje:justiçagratuitaData]',
      'TJ=[maisPje:transitoJulgado]',
      'Custas=[maisPje:custasArbitradas]',
      'AudDt=[maisPje:audiencia:data]',
      'AudHr=[maisPje:audiencia:hora]',
      'Per=[maisPje:perito]',
      'Mag=[maisPje:magistrado:modulo8]',
      'ChId=[maisPje:chaveDeAcesso:id]',
      'IniId=[maisPje:petiçãoInicial:id]',
      'ContId=[maisPje:últimaContestação:id]',
      'ManId=[maisPje:últimaManifestação:id]',
      'SentId=[maisPje:últimaSentença:id]',
      'SentCh=[maisPje:últimaSentença:chave]',
      'AcordId=[maisPje:últimoAcórdão:id]',
      'DespId=[maisPje:últimoDespacho:id]',
      'DecId=[maisPje:últimaDecisão:id]',
      'AtaId=[maisPje:últimaAta:id]',
      'CertId=[maisPje:últimaCertidão:id]',
      'CalcId=[maisPje:últimoCálculo:id]',
      'AlvId=[maisPje:últimoAlvará:id]',
      'UltId=[maisPje:último:id]',
      'UltCh=[maisPje:último:chave]',
      'UltAnx=[maisPje:último:anexos]',
      'AskT=[maisPje:perguntar:texto]',
      'AskD=[maisPje:perguntar:data]',
      'AskV=[maisPje:perguntar:valor]',
    ].join(' | ');

    const saida = await resolverVariaveisModelo(template, 100, client, {
      resolverPergunta: ({ tipo }) =>
        tipo === 'texto' ? 'obs ok' : tipo === 'data' ? '10/12/2026' : 'R$ 500,00',
    });

    expect(saida).toContain('Exeq=MARIA SILVA &amp; CIA');
    expect(saida).toContain('Exec=EMPRESA REU LTDA');
    expect(saida).toContain('Tel=(11) 99876-5432');
    expect(saida).toContain('Div=R$ 15.432,10');
    expect(saida).toContain('DtDiv=01/02/2026');
    expect(saida).toContain('JG=Sim');
    expect(saida).toContain('JGDt=10/05/2025');
    expect(saida).toContain('TJ=20/11/2025');
    expect(saida).toContain('Custas=R$ 350,50');
    expect(saida).toContain('AudDt=15/06/2026');
    expect(saida).toContain('AudHr=14:30');
    expect(saida).toContain('Per=DR. CARLOS PERITO');
    expect(saida).toContain('Mag=DRA. HELENA MAGISTRADA');
    expect(saida).toContain('ChId=chave1');
    expect(saida).toContain('IniId=ini1');
    expect(saida).toContain('ContId=cont1');
    expect(saida).toContain('ManId=man1');
    expect(saida).toContain('SentId=sent1');
    expect(saida).toContain('SentCh=25100110000000000000000000042');
    expect(saida).toContain('AcordId=acord1');
    expect(saida).toContain('DespId=desp1');
    expect(saida).toContain('DecId=dec1');
    expect(saida).toContain('AtaId=ata1');
    expect(saida).toContain('CertId=docUlt1');
    expect(saida).toContain('CalcId=calc1');
    expect(saida).toContain('AlvId=alv1');
    expect(saida).toContain('UltId=docUlt1');
    expect(saida).toContain('UltCh=26010509150000000000000000099');
    expect(saida).toContain('UltAnx=#id:anx1, #id:anx2');
    expect(saida).toContain('AskT=obs ok');
    expect(saida).toContain('AskD=10/12/2026');
    expect(saida).toContain('AskV=R$ 500,00');
  });

  it('obterCorpoModelo resolve variáveis automaticamente apenas quando há [maisPje:...]', async () => {
    const { client, chamadas } = criarClientMock({
      '/pje-comum-api/api/modelosdocumentos/modelos/50/corpo': {
        conteudo: '<p>Sem variaveis do maisPje</p>',
      },
      '/pje-comum-api/api/modelosdocumentos/modelos/51/corpo': {
        conteudo: '<p>Intime-se [maisPje:exequente].</p>',
      },
      '/pje-comum-api/api/processos/id/200/partes': {
        ATIVO: [{ nome: 'JOAO DA SILVA' }],
        PASSIVO: [],
      },
    });

    const semVars = await obterCorpoModelo(50, 200, client);
    expect(semVars).toBe('<p>Sem variaveis do maisPje</p>');
    expect(chamadas).toHaveLength(1);

    const comVars = await obterCorpoModelo(51, 200, client);
    expect(comVars).toBe('<p>Intime-se JOAO DA SILVA.</p>');
    expect(chamadas.some((c) => c.includes('/partes'))).toBe(true);
  });
});

describe('UI Variáveis via RoboPJE na tela de edição de modelos', () => {
  beforeEach(() => {
    pararBarraVariaveisModelos();
    document.body.innerHTML = '';
    history.replaceState(null, '', '/pjekz/configuracao/modelos-documentos');
  });

  it('injeta seletor Variáveis via RoboPJE e insere a variável selecionada no CKEditor 5', () => {
    const textosInseridos: string[] = [];
    let focoChamado = false;

    document.body.innerHTML = `
      <pje-modelos-documentos>
        <pje-editor id="editor">
          <div class="editor-wrapper">
            <div class="topo-fixo-editor"></div>
            <div class="ck-editor">
              <div class="ck-editor__editable" contenteditable="true"></div>
            </div>
          </div>
        </pje-editor>
      </pje-modelos-documentos>
    `;

    const editable = document.querySelector<HTMLElement>('.ck-editor__editable')! as HTMLElement & {
      ckeditorInstance?: unknown;
    };
    editable.ckeditorInstance = {
      model: {
        document: {
          selection: {
            getFirstPosition: () => ({ offset: 0 }),
          },
        },
        change: (cb: (writer: { insertText: (t: string, p: unknown) => void }) => void) => {
          cb({
            insertText: (txt: string) => {
              textosInseridos.push(txt);
            },
          });
        },
      },
      editing: {
        view: {
          focus: () => {
            focoChamado = true;
          },
        },
      },
    };

    const ok = sincronizarBarraVariaveisModelos(document);
    expect(ok).toBe(true);

    const container = document.getElementById(ID_CONTAINER_VARIAVEIS_MODELO);
    const select = document.getElementById(ID_SELECT_VARIAVEIS_MODELO) as HTMLSelectElement | null;
    expect(container).not.toBeNull();
    expect(select).not.toBeNull();
    expect(select?.options).toHaveLength(44); // 1 placeholder disabled + 43 variáveis
    expect(select?.options[0]?.textContent).toBe('Variáveis via RoboPJE');

    select!.value = '[maisPje:valorDivida]';
    select!.dispatchEvent(new Event('change', { bubbles: true }));

    expect(textosInseridos).toEqual(['[maisPje:valorDivida]']);
    expect(focoChamado).toBe(true);
    expect(select!.value).toBe('');
  });

  it('remove a barra ao desconectar o controle', () => {
    document.body.innerHTML = `
      <pje-modelos-documentos>
        <pje-editor id="editor">
          <div class="topo-fixo-editor"></div>
        </pje-editor>
      </pje-modelos-documentos>
    `;
    const ctrl = iniciarBarraVariaveisModelos(document);
    expect(document.getElementById(ID_CONTAINER_VARIAVEIS_MODELO)).not.toBeNull();
    ctrl.desconectar();
    expect(document.getElementById(ID_CONTAINER_VARIAVEIS_MODELO)).toBeNull();
  });
});
