import {
  PjeApiClient,
  extrairIdProcessoDaUrl,
  pjeClientPadrao,
} from '@/core/http/pje-client';
import { obterPartes } from '@/pje-api/processo';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import {
  DadosDecjuiz,
  EnderecoComparacao,
  ResultadoCertidaoInfojud,
  enderecosEquivalentes,
  formatarDocumentoBr,
  normalizarLogradouro,
  similaridadeLogradouro,
} from './decjuiz';
import {
  GM_KEY_STATUS,
  InfojudHttpTransport,
  ResultadoConsultaInfojud,
  consultarDocumentoInfojud,
  gmGetValorInfojud,
  gmSetValorInfojud,
} from './ecac-client';
import { juntarCertidaoInfojudApi } from './index';

export interface MinutasWorkerOptions {
  client?: PjeApiClient;
  transport?: InfojudHttpTransport;
  idProcesso?: number | null;
}

type ModoMinutasInfojud = 'DADOS' | 'DIRETO' | 'COMPLETO';

interface ParteApiMinutas {
  idPessoa: number | null;
  nome: string;
  enderecoPadrao: EnderecoComparacao | null;
}

interface DadosCacheMinutas {
  tipoOrigem: 'CPF_DIRETO' | 'CNPJ_NORMAL';
  nome: string;
  empresaNome: string;
  cpf: string;
  cnpj: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  uf: string;
  cep: string;
  endRaw: string;
  empresaCep: string;
  empresaEnderecoRaw: string;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const apenasNumeros = (txt: unknown): string => String(txt ?? '').replace(/\D/g, '');
const normUpper = (txt: unknown): string =>
  String(txt ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

function limparBairroFuzzy(complemento: string, bairroPje: string): string {
  if (!bairroPje || !complemento) return complemento;
  const palavrasBairro = normUpper(bairroPje).split(' ').filter(Boolean);
  const palavrasComp = normUpper(complemento)
    .split(/[\s,.-]+/)
    .filter(Boolean);
  for (let i = 0; i <= palavrasComp.length - palavrasBairro.length; i++) {
    let matchCount = 0;
    for (let j = 0; j < palavrasBairro.length; j++) {
      const a = palavrasComp[i + j] ?? '';
      const b = palavrasBairro[j] ?? '';
      if (similaridadeLogradouro(a, b) > 0.8 || a === b) matchCount++;
    }
    if (palavrasBairro.length > 0 && matchCount / palavrasBairro.length > 0.7) {
      const trecho = palavrasComp.slice(i, i + palavrasBairro.length).join('.*?');
      const regexRemove = new RegExp(`${trecho}.*?(\\s|$)`, 'i');
      return complemento.replace(regexRemove, '').trim().replace(/^[-, .\s]+/, '');
    }
  }
  return complemento;
}

function normalizarNumeroComp(n: unknown): string {
  const s = normUpper(n);
  if (!s || s === 'SN' || s === 'S/N' || s === 'SEM NUMERO') return 'SN';
  const dig = apenasNumeros(s).replace(/^0+/, '');
  return dig || s;
}

function converterResultadoParaCache(
  res: ResultadoConsultaInfojud,
  doc: string,
): DadosCacheMinutas {
  const d: DadosDecjuiz | undefined = res.dados;
  const ehEmpresa = res.tipoDoc === 'CNPJ';
  return {
    tipoOrigem: ehEmpresa ? 'CNPJ_NORMAL' : 'CPF_DIRETO',
    nome: res.socio?.nome || (!ehEmpresa ? d?.nome || '' : ''),
    empresaNome: ehEmpresa ? d?.nome || '' : '',
    cpf: res.socio ? apenasNumeros(res.socio.cpf) : !ehEmpresa ? doc : '',
    cnpj: ehEmpresa ? doc : '',
    rua: d?.logradouro || '',
    numero: d?.numero || '',
    complemento: d?.complemento || '',
    bairro: d?.bairro || '',
    municipio: d?.municipio || '',
    uf: d?.uf || '',
    cep: d?.cep || '',
    endRaw: d?.enderecoRaw || '',
    empresaCep: ehEmpresa ? d?.cep || '' : '',
    empresaEnderecoRaw: ehEmpresa ? d?.enderecoRaw || '' : '',
  };
}

/**
 * Worker de ajuste automático de endereços em `/comunicacoesprocessuais/minutas` (porta `runInfojudWorker`).
 */
export function iniciarWorkerMinutasInfojud(opts: MinutasWorkerOptions = {}): boolean {
  const urlAtual = globalThis.location?.href ?? '';
  if (!urlAtual.includes('/minutas')) return false;

  const client = opts.client ?? pjeClientPadrao;

  let filaDocs: string[] = [];
  let rodando = false;
  let modoExecucao: ModoMinutasInfojud | '' = '';
  let dadosRelatorio: string[] = [];
  let dadosRelatorioKeys = new Set<string>();
  let itensCertidaoMinutas: ResultadoCertidaoInfojud[] = [];

  function listarLinhasPorDoc(): Map<string, HTMLTableRowElement[]> {
    const mapa = new Map<string, HTMLTableRowElement[]>();
    const spans = Array.from(document.querySelectorAll('span.pec-formatacao-padrao-dados-parte'));
    for (const s of spans) {
      const doc = apenasNumeros(s.textContent);
      if (doc.length !== 11 && doc.length !== 14) continue;
      const tr = s.closest<HTMLTableRowElement>('tr');
      if (!tr) continue;
      const arr = mapa.get(doc) ?? [];
      if (!arr.includes(tr)) arr.push(tr);
      mapa.set(doc, arr);
    }
    return mapa;
  }

  function obterEnderecoLinha(tr: HTMLTableRowElement | null): string {
    if (!tr) return '';
    const icone =
      tr.querySelector('.pec-icone-verde-endereco-tabela-destinatarios') ??
      tr.querySelector('pje-pec-coluna-endereco i[aria-label]');
    return (icone?.getAttribute('aria-label') ?? '').trim();
  }

  function enderecosCoincidemComCache(endRef: EnderecoComparacao, d: DadosCacheMinutas): boolean {
    if (!endRef) return false;
    const candidatos: EnderecoComparacao[] = [];
    if (d.cep || d.rua || d.endRaw) {
      candidatos.push({
        logradouro: d.rua || d.endRaw,
        numero: d.numero,
        complemento: d.complemento,
        cep: d.cep,
      });
    }
    if (d.empresaEnderecoRaw || d.empresaCep) {
      candidatos.push({
        logradouro: d.empresaEnderecoRaw || d.rua,
        numero: d.numero,
        complemento: d.complemento,
        cep: d.empresaCep || d.cep,
      });
    }
    return candidatos.some((c) => enderecosEquivalentes(endRef, c));
  }

  async function excluirLinhaExpediente(tr: HTMLTableRowElement | undefined): Promise<boolean> {
    if (!tr || !document.body.contains(tr)) return false;
    const btnExcluir =
      tr.querySelector<HTMLElement>(
        'button[aria-label="Excluir expediente."], button[mattooltip="Excluir expediente."]',
      ) ?? tr.querySelector('.fa-trash-alt')?.closest<HTMLElement>('button');
    if (!btnExcluir) return false;
    btnExcluir.click();
    await wait(350);
    const dialog = document.querySelector('mat-dialog-container');
    if (dialog) {
      const btnSim = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        /^(sim|confirmar|excluir|ok)$/i.test((b.textContent ?? '').trim()),
      );
      if (btnSim) {
        btnSim.click();
        await wait(400);
      }
    }
    for (let i = 0; i < 15; i++) {
      if (!document.body.contains(tr)) break;
      await wait(150);
    }
    return true;
  }

  async function fetchEnderecosPessoa(
    idPessoa: number,
    tamanhoPagina = 50,
  ): Promise<EnderecoComparacao[] | null> {
    try {
      const res = await client.request<unknown>(
        `/pje-comum-api/api/pessoas/${idPessoa}/enderecos`,
        {
          params: {
            somenteValidos: 'true',
            ordenacaoColuna: 'id',
            ordenacaoAscendente: 'false',
            pagina: 1,
            tamanhoPagina,
          },
        },
      );
      const data = res.data;
      if (Array.isArray(data)) return data as EnderecoComparacao[];
      if (data && typeof data === 'object' && Array.isArray((data as { resultado?: unknown }).resultado)) {
        return (data as { resultado: EnderecoComparacao[] }).resultado;
      }
      return null;
    } catch {
      return null;
    }
  }

  async function carregarMapaPartesApi(): Promise<Map<string, ParteApiMinutas>> {
    const mapa = new Map<string, ParteApiMinutas>();
    const idProc = opts.idProcesso ?? extrairIdProcessoDaUrl();
    if (!idProc) return mapa;
    try {
      const raw = await obterPartes(idProc, client);
      const todos = [
        ...(raw.PASSIVO ?? []),
        ...(raw.ATIVO ?? []),
        ...(raw.TERCEIROS ?? []),
      ];
      for (const p of todos) {
        const doc = apenasNumeros(p.documento ?? p.cpf ?? p.cnpj ?? '');
        if (doc.length !== 11 && doc.length !== 14) continue;
        const pRec = p as Record<string, unknown>;
        const pessoaObj = pRec.pessoa as { id?: number } | undefined;
        const idPessoaRaw = p.idPessoa ?? pessoaObj?.id ?? p.id ?? null;
        const idPessoa =
          idPessoaRaw && Number.isFinite(Number(idPessoaRaw)) ? Number(idPessoaRaw) : null;
        const enderecosArr = Array.isArray(pRec.enderecos)
          ? (pRec.enderecos as EnderecoComparacao[])
          : [];
        const enderecoPadrao =
          (pRec.endereco as EnderecoComparacao | undefined) ?? enderecosArr[0] ?? null;
        if (!mapa.has(doc)) {
          mapa.set(doc, { idPessoa, nome: String(p.nome ?? '').trim(), enderecoPadrao });
        }
      }
    } catch {
      // ignore
    }
    return mapa;
  }

  function esperarModal(seletor: string): Promise<void> {
    return new Promise((resolve, reject) => {
      let k = 0;
      const iv = setInterval(() => {
        if (document.querySelector(seletor)) {
          clearInterval(iv);
          resolve();
        }
        k++;
        if (k > 50) {
          clearInterval(iv);
          reject(new Error('Timeout Modal'));
        }
      }, 200);
    });
  }

  function buscarBotaoSelecaoNaPaginaAtual(d: DadosCacheMinutas): HTMLElement | null {
    const tabela =
      document.querySelector('pje-data-table[nametabela="Endereços do destinatário no sistema"] table') ??
      document.querySelector('table[name="Endereços do destinatário no sistema"]');
    if (!tabela) return null;

    const linhas = Array.from(tabela.querySelectorAll('tbody tr'));
    const cepNovo = apenasNumeros(d.cep || d.empresaCep);
    const ruaNova = normalizarLogradouro(d.rua || d.endRaw || d.empresaEnderecoRaw);
    const numNovo = normalizarNumeroComp(d.numero);

    for (const tr of linhas) {
      const colunas = tr.querySelectorAll('td');
      if (colunas.length < 5) continue;

      const cepTabela = apenasNumeros(colunas[1]?.textContent);
      const ruaTabela = normalizarLogradouro(colunas[2]?.textContent ?? '');
      const numTabela = normalizarNumeroComp(colunas[3]?.textContent);

      const matchCep = Boolean(cepTabela && cepNovo && cepTabela === cepNovo);
      const matchNum = numTabela === numNovo;
      const simRua = ruaTabela && ruaNova ? similaridadeLogradouro(ruaTabela, ruaNova) : 0;
      const matchRua =
        simRua >= 0.72 ||
        Boolean(ruaTabela && ruaNova && (ruaTabela.includes(ruaNova) || ruaNova.includes(ruaTabela)));

      if (matchCep && matchNum && matchRua) {
        const col0 = colunas[0];
        const btnSel =
          col0?.querySelector<HTMLElement>(
            'button[mattooltip="Selecionar endereço"], button[aria-label="Selecionar endereço"]',
          ) ??
          col0?.querySelector('.fa-arrow-up')?.closest<HTMLElement>('button') ??
          col0?.querySelector<HTMLElement>('.fa-arrow-up') ??
          null;
        if (btnSel) return btnSel;
      }
    }
    return null;
  }

  async function selecionarBotaoEConfirmar(btnSel: HTMLElement): Promise<boolean> {
    btnSel.click();
    await wait(600);
    const modal = document.querySelector('mat-dialog-container');
    const btnSubst = modal?.querySelector<HTMLButtonElement>(
      'button[mattooltip="Substituir o endereço no processo por este endereço"]',
    );
    if (btnSubst && !btnSubst.disabled) {
      btnSubst.click();
      await wait(500);
    }
    return true;
  }

  async function verificarExistenciaNaTabela(
    d: DadosCacheMinutas,
    paginaAlvo: number | null = null,
    idxNaPagina: number | null = null,
  ): Promise<boolean> {
    const tentarPorIndice = async (): Promise<boolean> => {
      if (idxNaPagina === null || idxNaPagina < 0) return false;
      const tabela =
        document.querySelector('pje-data-table[nametabela="Endereços do destinatário no sistema"] table') ??
        document.querySelector('table[name="Endereços do destinatário no sistema"]');
      const tr = tabela?.querySelectorAll('tbody tr')[idxNaPagina];
      const btnIdx =
        tr?.querySelector<HTMLElement>(
          'button[mattooltip="Selecionar endereço"], button[aria-label="Selecionar endereço"]',
        ) ?? tr?.querySelector('.fa-arrow-up')?.closest<HTMLElement>('button');
      if (btnIdx) return selecionarBotaoEConfirmar(btnIdx);
      return false;
    };

    if (paginaAlvo && paginaAlvo >= 1) {
      for (let p = 1; p < paginaAlvo; p++) {
        const modal = document.querySelector('mat-dialog-container');
        const btnProx = modal?.querySelector<HTMLButtonElement>('button[aria-label="Próximo"]');
        if (!btnProx || btnProx.disabled || btnProx.getAttribute('aria-disabled') === 'true') break;
        btnProx.click();
        await wait(650);
      }
      const btnSel = buscarBotaoSelecaoNaPaginaAtual(d);
      if (btnSel) return selecionarBotaoEConfirmar(btnSel);
      return tentarPorIndice();
    }

    for (let pag = 0; pag < 10; pag++) {
      const btnSel = buscarBotaoSelecaoNaPaginaAtual(d);
      if (btnSel) return selecionarBotaoEConfirmar(btnSel);
      const modal = document.querySelector('mat-dialog-container');
      const btnProx = modal?.querySelector<HTMLButtonElement>('button[aria-label="Próximo"]');
      if (!btnProx || btnProx.disabled || btnProx.getAttribute('aria-disabled') === 'true') break;
      btnProx.click();
      await wait(700);
    }
    return false;
  }

  async function aplicarAjusteDestinatario(
    linha: HTMLTableRowElement,
    d: DadosCacheMinutas,
    parteApi: ParteApiMinutas | null,
  ): Promise<void> {
    try {
      if (!linha || !document.body.contains(linha)) throw new Error('Linha não encontrada');

      let apiConsultada = false;
      let idxApi = -1;
      if (parteApi?.idPessoa) {
        const listaEndApi = await fetchEnderecosPessoa(parteApi.idPessoa, 50);
        if (Array.isArray(listaEndApi)) {
          apiConsultada = true;
          idxApi = listaEndApi.findIndex((endObj) => enderecosCoincidemComCache(endObj, d));
        }
      }

      const btnEnvelope =
        linha.querySelector<HTMLElement>(
          'button[aria-label="Alterar endereço"], button[mattooltip="Alterar endereço"]',
        ) ??
        linha.querySelector('.fa-envelope')?.closest<HTMLElement>('button') ??
        linha.querySelector<HTMLElement>('.fa-envelope');
      if (!btnEnvelope) throw new Error('Botão Alterar endereço não encontrado');

      btnEnvelope.click();
      await esperarModal('mat-dialog-container');
      await wait(1000);

      let jaExiste = false;
      if (apiConsultada) {
        if (idxApi >= 0) {
          const paginaAlvo = Math.floor(idxApi / 5) + 1;
          const idxNaPagina = idxApi % 5;
          jaExiste = await verificarExistenciaNaTabela(d, paginaAlvo, idxNaPagina);
        }
      } else {
        jaExiste = await verificarExistenciaNaTabela(d);
      }

      if (jaExiste) {
        await wait(600);
        const btnSalvar =
          document.querySelector<HTMLButtonElement>('.botao-salvar') ??
          document.querySelector<HTMLButtonElement>('button[mattooltip="Salva as alterações"]');
        if (btnSalvar && !btnSalvar.disabled && document.body.contains(btnSalvar)) {
          btnSalvar.click();
        }
      } else {
        const cepAlvo = apenasNumeros(d.cep || d.empresaCep);
        const cep = document.querySelector<HTMLInputElement>('#inputCep');
        if (cep && cepAlvo) {
          cep.value = '';
          cep.click();
          cep.focus();
          for (let i = 0; i < cepAlvo.length; i++) {
            await wait(50);
            cep.value += cepAlvo[i]!;
            cep.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));
            cep.dispatchEvent(
              new InputEvent('input', { bubbles: true, inputType: 'insertText', data: cepAlvo[i]! }),
            );
            cep.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
          }
        }

        await wait(1500);
        if (cepAlvo.length === 8) {
          const cepFmt = `${cepAlvo.substring(0, 5)}-${cepAlvo.substring(5)}`;
          const opt = Array.from(document.querySelectorAll<HTMLElement>('mat-option')).find((o) =>
            (o.textContent ?? '').includes(cepFmt),
          );
          opt?.click();
        }

        await wait(1800);
        let complFinal = d.complemento || '';
        const inputBairro = document.querySelector<HTMLInputElement>('#inputBairro');
        if (inputBairro?.value) {
          complFinal = limparBairroFuzzy(complFinal, inputBairro.value);
        }
        if (d.empresaNome && d.nome) {
          const sufixo = `N/P ${d.nome}`;
          complFinal = complFinal ? `${complFinal} ${sufixo}` : sufixo;
        }

        const n = document.querySelector<HTMLInputElement>('#inputNumero');
        const c = document.querySelector<HTMLInputElement>('#inputComplemento');
        if (n) {
          n.value = d.numero || '';
          n.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (c) {
          c.value = complFinal;
          c.dispatchEvent(new Event('input', { bubbles: true }));
        }

        await wait(500);
        const btnSalvar =
          document.querySelector<HTMLButtonElement>('.botao-salvar') ??
          document.querySelector<HTMLButtonElement>('button[mattooltip="Salva as alterações"]');
        if (btnSalvar && !btnSalvar.disabled) btnSalvar.click();

        await wait(900);
        const modalPos = document.querySelector('mat-dialog-container');
        const btnSubstPos = modalPos?.querySelector<HTMLButtonElement>(
          'button[mattooltip="Substituir o endereço no processo por este endereço"]',
        );
        if (btnSubstPos && !btnSubstPos.disabled) {
          btnSubstPos.click();
          await wait(500);
        }
      }

      await wait(800);
      const btnFechar =
        document.querySelector<HTMLElement>('mat-dialog-container a[mattooltip="Fechar"]') ??
        document.querySelector<HTMLElement>('mat-dialog-container .fa-window-close') ??
        document.querySelector<HTMLElement>('mat-dialog-container .btn-fechar');
      if (btnFechar && document.querySelector('mat-dialog-container')) btnFechar.click();

      for (let i = 0; i < 30; i++) {
        if (!document.querySelector('mat-dialog-container')) break;
        await wait(300);
      }
      await wait(500);

      if (modoExecucao === 'COMPLETO') {
        const btnConfec =
          linha.querySelector<HTMLElement>(
            'button[aria-label="Confeccionar ato"], button[mattooltip="Confeccionar ato"]',
          ) ?? linha.querySelector('.fa-edit')?.closest<HTMLElement>('button');

        if (btnConfec) {
          btnConfec.click();

          let editor: HTMLElement | null = null;
          let ckInstance: { getData?: () => string; setData?: (html: string) => void } | null = null;
          let html = '';

          for (let i = 0; i < 50; i++) {
            await wait(200);
            editor = document.querySelector<HTMLElement>(
              '.ck-editor__editable[contenteditable="true"], .ck-editor__editable, [contenteditable="true"]',
            );
            if (editor) {
              const edWithCk = editor as HTMLElement & {
                ckeditorInstance?: { getData?: () => string; setData?: (h: string) => void };
              };
              const parentCk = editor.closest('.ck-editor') as
                | (HTMLElement & {
                    ckeditorInstance?: { getData?: () => string; setData?: (h: string) => void };
                  })
                | null;
              const winCk = (
                globalThis as unknown as {
                  CKEDITOR?: {
                    instances?: Record<
                      string,
                      { getData?: () => string; setData?: (h: string) => void }
                    >;
                  };
                }
              ).CKEDITOR;

              ckInstance =
                edWithCk.ckeditorInstance ??
                parentCk?.ckeditorInstance ??
                (winCk?.instances ? Object.values(winCk.instances)[0] ?? null : null);

              html =
                ckInstance && typeof ckInstance.getData === 'function'
                  ? ckInstance.getData()
                  : editor.innerHTML || '';
              if (
                html &&
                (/DESTINAT[ÁA]RIO/i.test(html) ||
                  /endere[çc]o/i.test(html) ||
                  /\bcep\s*:?/i.test(html) ||
                  html.trim().length > 80)
              ) {
                break;
              }
            }
          }

          if (editor) {
            await wait(300);
            if (!html) {
              html =
                ckInstance && typeof ckInstance.getData === 'function'
                  ? ckInstance.getData()
                  : editor.innerHTML || '';
            }

            const variavelPje = '#{processo.comunicacaoProcessual.enderecoDestinatario}';
            let novoHtml: string | null = null;

            const patDestNext =
              /((?:<p[^>]*>|<div[^>]*>)[\s\S]*?DESTINAT[ÁA]RIO[\s\S]*?(?:<\/p>|<\/div>)\s*(?:<p[^>]*>|<div[^>]*>))([\s\S]*?)(<\/p>|<\/div>)/i;

            if (patDestNext.test(html)) {
              novoHtml = html.replace(
                patDestNext,
                (_m, prefix: string, pContent: string, closing: string) => {
                  const hasStrong = /<strong\b/i.test(pContent);
                  const hasB = /<b\b(?!r)/i.test(pContent);
                  const val = /ENDERE[ÇC]O/i.test(pContent)
                    ? `ENDEREÇO: ${variavelPje}`
                    : variavelPje;
                  const finalContent = hasStrong
                    ? `<strong>${val}</strong>`
                    : hasB
                      ? `<b>${val}</b>`
                      : val;
                  return `${prefix}${finalContent}${closing}`;
                },
              );
            } else {
              const regexEndereco =
                /((?:<(?:strong|b)[^>]*>)?\s*ENDERE[ÇC]O(?:\s+DO\s+DESTINAT[ÁA]RIO)?(?:\s*<\/(?:strong|b)>)?\s*:\s*(?:<\/(?:strong|b)>)?)(?:\s|&nbsp;|<br\s*\/?>)*(?:(?!<\/(?:p|div|td|li)>|<br\s*\/?>)[\s\S])*?(?=(?:<\/(?:strong|b)>)?\s*(?:<\/(?:p|div|td|li)>|<br\s*\/?>|$))/gi;
              const regexCepInicio =
                /((?:<p[^>]*>|<div[^>]*>|<br\s*\/?>|^)(?:\s|&nbsp;)*(?:<(?:strong|b)[^>]*>)?\s*CEP(?:\s*<\/(?:strong|b)>)?\s*:?\s*(?:<\/(?:strong|b)>)?)(?:\s|&nbsp;|<br\s*\/?>)*(?:(?!<\/(?:p|div|td|li)>|<br\s*\/?>)[\s\S])*?(?=(?:<\/(?:strong|b)>)?\s*(?:<\/(?:p|div|td|li)>|<br\s*\/?>|$))/gi;

              if (regexEndereco.test(html)) {
                novoHtml = html.replace(regexEndereco, (_m, p1: string) => {
                  let prefixo = p1.trim();
                  if (/<strong\b/i.test(prefixo) && !/<\/strong\b/i.test(prefixo)) {
                    prefixo += '</strong>';
                  } else if (/<b\b(?!r)/i.test(prefixo) && !/<\/b\b/i.test(prefixo)) {
                    prefixo += '</b>';
                  }
                  return `${prefixo} ${variavelPje}`;
                });
              } else if (regexCepInicio.test(html)) {
                novoHtml = html.replace(regexCepInicio, (_m, p1: string) => {
                  let prefixo = p1.trim();
                  if (/<strong\b/i.test(prefixo) && !/<\/strong\b/i.test(prefixo)) {
                    prefixo += '</strong>';
                  } else if (/<b\b(?!r)/i.test(prefixo) && !/<\/b\b/i.test(prefixo)) {
                    prefixo += '</b>';
                  }
                  return `${prefixo} ${variavelPje}`;
                });
              }
            }

            if (novoHtml) {
              if (ckInstance && typeof ckInstance.setData === 'function') {
                ckInstance.setData(novoHtml);
              } else {
                editor.focus();
                editor.innerHTML = novoHtml;
                editor.dispatchEvent(new Event('input', { bubbles: true }));
                editor.dispatchEvent(new Event('change', { bubbles: true }));
              }
              await wait(600);
            }

            const btnPena =
              document.querySelector<HTMLElement>('button[aria-label="Finalizar minuta"]') ??
              document.querySelector('.fa-pen-nib')?.closest<HTMLElement>('button');
            if (btnPena) {
              btnPena.click();
              for (let j = 0; j < 40; j++) {
                await wait(200);
                if (
                  !document.querySelector('.ck-editor__editable') &&
                  !document.querySelector('button[aria-label="Finalizar minuta"]')
                ) {
                  break;
                }
              }
            }
            await wait(600);
          }
        }
      }

      linha.style.backgroundColor = '#c8e6c9';
    } catch {
      if (linha && document.body.contains(linha)) {
        linha.style.backgroundColor = '#ef5350';
      }
    }
  }

  async function salvarGeralFinal(): Promise<void> {
    const btn = document.querySelector<HTMLButtonElement>('button[aria-label="Salva os expedientes"]');
    if (btn && !btn.disabled) btn.click();
  }

  function renderPainelRelatorioMinutas(): void {
    const panelId = 'god-relatorio-panel';
    document.getElementById(panelId)?.remove();

    const panel = document.createElement('div');
    panel.id = panelId;
    panel.style.cssText =
      'position:fixed;bottom:16px;right:16px;z-index:2147483640;width:440px;max-width:94vw;' +
      'max-height:70vh;background:#fff;border:2px solid #1d4ed8;border-radius:10px;' +
      'box-shadow:0 12px 36px rgba(15,23,42,.3);display:flex;flex-direction:column;' +
      'font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;overflow:hidden;';

    const hdr = document.createElement('div');
    hdr.style.cssText =
      'background:#1e3a8a;color:#fff;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;';
    const title = document.createElement('strong');
    title.textContent = `🏛️ Infojud Minutas (${dadosRelatorio.length})`;
    const btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.textContent = '✕';
    btnClose.style.cssText =
      'background:rgba(255,255,255,.2);border:none;color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer;';
    btnClose.onclick = () => panel.remove();
    hdr.append(title, btnClose);

    const body = document.createElement('div');
    body.style.cssText = 'padding:10px 12px;overflow-y:auto;white-space:pre-wrap;line-height:1.4;';
    body.textContent = dadosRelatorio.join('\n\n') || 'Nenhum resultado encontrado.';

    const ftr = document.createElement('div');
    ftr.style.cssText =
      'padding:8px 12px;border-top:1px solid #e2e8f0;background:#f8fafc;display:flex;gap:6px;flex-wrap:wrap;';

    const mkBtn = (label: string, bg: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = `background:${bg};color:#fff;border:none;border-radius:6px;padding:6px 10px;font-weight:700;font-size:11.5px;cursor:pointer;`;
      b.onclick = onClick;
      return b;
    };

    ftr.append(
      mkBtn('⚡ Infojud Direto', '#0284c7', () => void iniciarTrabalho('DIRETO')),
      mkBtn('🔧 Infojud Correção', '#7c3aed', () => void iniciarTrabalho('COMPLETO')),
    );

    const idProc = opts.idProcesso ?? extrairIdProcessoDaUrl();
    if (idProc && itensCertidaoMinutas.length > 0) {
      ftr.append(
        mkBtn('📎 Juntar Certidão', '#15803d', () => {
          void juntarCertidaoInfojudApi(idProc, itensCertidaoMinutas, client)
            .then(() => mostrarToast('Certidão INFOJUD juntada via API!', { tipo: 'sucesso' }))
            .catch((e) =>
              mostrarToast(
                `Erro ao juntar certidão: ${e instanceof Error ? e.message : String(e)}`,
                { tipo: 'erro' },
              ),
            );
        }),
      );
    }

    panel.append(hdr, body, ftr);
    document.body.appendChild(panel);
  }

  async function processarFilaAjuste(): Promise<void> {
    try {
      const mapaPartesApi = await carregarMapaPartesApi();
      for (let i = 0; i < filaDocs.length; i++) {
        const doc = filaDocs[i]!;
        const mapaAtual = listarLinhasPorDoc();
        const linhasDoc = mapaAtual.get(doc) ?? [];
        if (linhasDoc.length < 2) continue;

        const cachedRaw = gmGetValorInfojud(`GOD_DADOS_${doc}`, '');
        if (!cachedRaw) {
          mostrarToast(
            `Sem dados para ${formatarDocumentoBr(doc)}. Execute "Extrair Infojud" primeiro.`,
            { tipo: 'aviso' },
          );
          if (linhasDoc[0]) linhasDoc[0].style.backgroundColor = '#ffccbc';
          continue;
        }

        const linha = linhasDoc[0]!;
        linha.style.backgroundColor = '#fff9c4';
        linha.scrollIntoView({ block: 'center', behavior: 'smooth' });
        mostrarToast(`Ajustando (${i + 1}/${filaDocs.length}): ${formatarDocumentoBr(doc)}...`, {
          tipo: 'info',
        });

        const parteApi = mapaPartesApi.get(doc) ?? null;
        await aplicarAjusteDestinatario(linha, JSON.parse(cachedRaw) as DadosCacheMinutas, parteApi);
        await wait(600);
      }

      await salvarGeralFinal();
      mostrarToast('Ajuste de endereços finalizado!', { tipo: 'sucesso' });
    } finally {
      rodando = false;
    }
  }

  async function executarExtracaoMinutasApi(): Promise<void> {
    let pendentesAjuste = 0;
    const docsParaCorrecaoAuto: string[] = [];

    try {
      const mapaPartesApi = await carregarMapaPartesApi();

      for (let i = 0; i < filaDocs.length; i++) {
        const doc = filaDocs[i]!;
        const mapaAtual = listarLinhasPorDoc();
        const linhasDoc = mapaAtual.get(doc) ?? [];
        const linhaPrincipal = linhasDoc[0] ?? null;

        if (linhaPrincipal) {
          linhaPrincipal.style.backgroundColor = '#fff9c4';
          linhaPrincipal.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }

        mostrarToast(
          `Infojud API (${i + 1}/${filaDocs.length}): Consultando ${formatarDocumentoBr(doc)}...`,
          { tipo: 'info' },
        );

        if (i > 0) {
          await wait(400 + Math.floor(Math.random() * 500));
        }

        const res = await consultarDocumentoInfojud(doc, {
          consultarSocio: true,
          transport: opts.transport,
        });

        if (!res.ok || !res.dados) {
          if (linhaPrincipal) linhaPrincipal.style.backgroundColor = '#ffccbc';
          continue;
        }

        const cacheObj = converterResultadoParaCache(res, doc);
        gmSetValorInfojud(`GOD_DADOS_${doc}`, JSON.stringify(cacheObj));

        const parteApi = mapaPartesApi.get(doc) ?? null;
        let igualPje = false;
        if (parteApi?.enderecoPadrao) {
          igualPje = enderecosCoincidemComCache(parteApi.enderecoPadrao, cacheObj);
        }
        if (!igualPje) {
          const endPje = obterEnderecoLinha(linhaPrincipal);
          igualPje = enderecosCoincidemComCache(endPje, cacheObj);
        }

        if (igualPje) {
          if (linhasDoc.length >= 2) {
            await excluirLinhaExpediente(linhasDoc[1]);
          }
          if (linhaPrincipal) linhaPrincipal.style.backgroundColor = '#c8e6c9';

          if (!dadosRelatorioKeys.has(doc)) {
            dadosRelatorioKeys.add(doc);
            if (res.certidaoItem) itensCertidaoMinutas.push(res.certidaoItem);
            dadosRelatorio.push(
              `${res.tipoDoc === 'CNPJ' ? 'Empresa' : 'Nome'}: ${res.certidaoItem?.nome || doc}\n` +
                `${res.tipoDoc}: ${res.documento}\nEndereço: Endereço API = INFOJUD`,
            );
          }
        } else {
          if (linhasDoc.length >= 2) {
            pendentesAjuste++;
            if (!docsParaCorrecaoAuto.includes(doc)) docsParaCorrecaoAuto.push(doc);
          }
          if (linhaPrincipal) linhaPrincipal.style.backgroundColor = '#ffe082';

          if (!dadosRelatorioKeys.has(doc)) {
            dadosRelatorioKeys.add(doc);
            if (res.certidaoItem) itensCertidaoMinutas.push(res.certidaoItem);
            dadosRelatorio.push(
              `${res.tipoDoc === 'CNPJ' ? 'Empresa' : 'Nome'}: ${res.certidaoItem?.nome || doc}\n` +
                `${res.tipoDoc}: ${res.documento}\nEndereço: ${res.certidaoItem?.endereco || '(sem endereço)'}`,
            );
          }
        }
      }

      renderPainelRelatorioMinutas();

      if (docsParaCorrecaoAuto.length > 0) {
        mostrarToast(
          `Infojud concluído! Aplicando correção automática em ${docsParaCorrecaoAuto.length} destinatário(s)...`,
          { tipo: 'info' },
        );
        modoExecucao = 'COMPLETO';
        filaDocs = docsParaCorrecaoAuto.slice();
        await processarFilaAjuste();
      } else {
        mostrarToast(
          pendentesAjuste > 0
            ? `Infojud concluído! ${pendentesAjuste} destinatário(s) com endereço diferente.`
            : 'Infojud concluído! Todos os endereços coincidem (API = INFOJUD).',
          { tipo: 'sucesso' },
        );
      }
    } finally {
      rodando = false;
    }
  }

  async function iniciarTrabalho(modo: ModoMinutasInfojud): Promise<void> {
    if (rodando) {
      mostrarToast('Infojud já está em execução...', { tipo: 'aviso' });
      return;
    }
    modoExecucao = modo;
    const mapaLinhas = listarLinhasPorDoc();
    const todosDocs = Array.from(mapaLinhas.keys());
    if (!todosDocs.length) {
      mostrarToast('Nenhum documento encontrado na página de minutas!', { tipo: 'aviso' });
      return;
    }

    if (modo === 'DADOS') {
      filaDocs = todosDocs;
      document.getElementById('god-relatorio-panel')?.remove();
      dadosRelatorio = [];
      dadosRelatorioKeys = new Set();
      itensCertidaoMinutas = [];
    } else {
      filaDocs = todosDocs.filter((doc) => (mapaLinhas.get(doc)?.length ?? 0) >= 2);
      if (!filaDocs.length) {
        mostrarToast(
          'Nenhum destinatário com 2 linhas pendente de ajuste (endereços OK).',
          { tipo: 'sucesso' },
        );
        return;
      }
    }

    rodando = true;
    gmSetValorInfojud(GM_KEY_STATUS, 'STANDBY');
    const labelModo =
      modo === 'DADOS'
        ? 'Extrair Infojud (API)'
        : modo === 'COMPLETO'
          ? 'Infojud Correção'
          : 'Infojud Direto';
    mostrarToast(`Iniciando ${labelModo} (${filaDocs.length} destinatário(s))...`, {
      tipo: 'info',
    });

    if (modo === 'DADOS') {
      await executarExtracaoMinutasApi();
    } else {
      await processarFilaAjuste();
    }
  }

  if (!document.getElementById('god-btn-wrapper')) {
    const alvo = document.querySelector('div.pec-item-botoes-ato-agrupado');
    const wrapper = document.createElement('div');
    wrapper.id = 'god-btn-wrapper';
    wrapper.style.cssText = 'display:flex;flex-direction:row;gap:8px;align-items:center;';

    const btnExtrair = document.createElement('button');
    btnExtrair.id = 'god-btn-extrair';
    btnExtrair.type = 'button';
    btnExtrair.textContent = 'Extrair Infojud';
    btnExtrair.style.cssText =
      'padding:8px 14px;color:white;font-weight:700;cursor:pointer;border-radius:6px;border:none;' +
      'box-shadow:0 2px 6px rgba(0,0,0,0.18);font-size:13px;background:#d32f2f;';
    btnExtrair.onclick = () => void iniciarTrabalho('DADOS');
    wrapper.appendChild(btnExtrair);

    if (alvo?.parentElement) {
      alvo.parentElement.insertBefore(wrapper, alvo.nextSibling);
      wrapper.style.marginLeft = '8px';
    } else {
      wrapper.style.position = 'fixed';
      wrapper.style.top = '100px';
      wrapper.style.right = '20px';
      wrapper.style.zIndex = '9999';
      document.body.appendChild(wrapper);
    }
  }

  return true;
}

export const runInfojudWorker = iniciarWorkerMinutasInfojud;
