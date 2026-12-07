import { normalizarTexto } from '@/core/http/pje-client';
import { mostrarToast } from '@/ui/toasts-e-progresso';
import type { ParteAlvoArgos } from './index';

declare const unsafeWindow: (Window & Record<string, unknown>) | undefined;

export const ARGOS_SESSION_KEY = 'pjetools_argos_dados';
export const ARGOS_FLAG_CPF_KEY = 'pjetools_argos_tem_cpf';

export interface PayloadAbaArgos {
  numero: string;
  valor: number | null;
  ativo: ParteAlvoArgos[];
  passivo: ParteAlvoArgos[];
  docsAlvo?: string[] | null;
  poloAlvo?: 'ATIVO' | 'PASSIVO';
  conveniosExcluidos?: string[];
}

export interface LinhaExecutadoArgos {
  doc: string;
  nome: string;
  polo: string;
  row?: Element;
  cbInput?: HTMLInputElement | null;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function normUpper(s: unknown): string {
  return normalizarTexto(s).toUpperCase();
}

function tipoDoc(doc: string): 'CPF' | 'CNPJ' | null {
  const d = String(doc || '').replace(/\D/g, '');
  if (d.length === 11) return 'CPF';
  if (d.length === 14) return 'CNPJ';
  return null;
}

async function waitElementVisible(sel: string, timeout = 8000): Promise<HTMLElement | null> {
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const el = document.querySelector<HTMLElement>(sel);
    if (el) return el;
    await sleep(100);
  }
  return null;
}

async function clicarTexto(tag: string, textoNorm: string, timeout = 10000): Promise<boolean> {
  const alvo = normUpper(textoNorm);
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const els = Array.from(document.querySelectorAll<HTMLElement>(tag));
    const el = els.find((e) => normUpper(e.textContent).includes(alvo));
    if (el) {
      try {
        el.scrollIntoView({ block: 'nearest' });
      } catch {
        // Ignora
      }
      el.click();
      return true;
    }
    await sleep(150);
  }
  return false;
}

async function aguardarElementoPorTexto(
  tag: string,
  textoNorm: string,
  timeout = 10000,
): Promise<HTMLElement | null> {
  const alvo = normUpper(textoNorm);
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const els = Array.from(document.querySelectorAll<HTMLElement>(tag));
    const el = els.find((e) => normUpper(e.textContent).includes(alvo));
    if (el) return el;
    await sleep(150);
  }
  return null;
}

async function digitarMoeda(input: HTMLInputElement, digitos: string): Promise<void> {
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const inputCtor =
    (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ?? window.HTMLInputElement;
  const proto = inputCtor.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  input.focus();
  await sleep(80);
  if (setter) setter.call(input, '');
  else input.value = '';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  await sleep(40);
  for (const ch of digitos) {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
    input.dispatchEvent(
      new KeyboardEvent('keypress', {
        key: ch,
        bubbles: true,
        cancelable: true,
        charCode: ch.charCodeAt(0),
      }),
    );
    input.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }),
    );
    input.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    await sleep(30);
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function aguardarOpcaoAtivo(
  ativo: ParteAlvoArgos,
  timeout = 8000,
): Promise<HTMLElement | null> {
  const alvoNome = normUpper(ativo.nome);
  const alvoDoc = String(ativo.documento || '').replace(/\D/g, '');
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const opts = Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
    let opt = opts.find((o) => {
      const t = normUpper(o.textContent);
      if (!t.includes('POLO ATIVO')) return false;
      return Boolean((alvoDoc && t.includes(alvoDoc)) || (alvoNome && t.includes(alvoNome)));
    });
    if (!opt) opt = opts.find((o) => normUpper(o.textContent).includes('POLO ATIVO'));
    if (opt) {
      try {
        opt.scrollIntoView({ block: 'nearest' });
      } catch {
        // Ignora
      }
      return opt;
    }
    await sleep(150);
  }
  return null;
}

function clicarOpcao(opt: HTMLElement): void {
  try {
    opt.scrollIntoView({ block: 'nearest' });
  } catch {
    // Ignora
  }
  const evOpts = { bubbles: true, cancelable: true };
  try {
    opt.dispatchEvent(new MouseEvent('mousedown', evOpts));
    opt.dispatchEvent(new MouseEvent('mouseup', evOpts));
    opt.dispatchEvent(new MouseEvent('click', evOpts));
  } catch {
    // Fallback
  }
  try {
    opt.click();
  } catch {
    // Ignora
  }
}

async function confirmarPoloAtivoPreenchido(
  input: HTMLInputElement,
  ativo: ParteAlvoArgos,
  timeout = 6000,
): Promise<boolean> {
  const alvoNome = normUpper(ativo.nome);
  const alvoDoc = String(ativo.documento || '').replace(/\D/g, '');
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const valor = normUpper(input.value || '');
    if (valor && ((alvoDoc && valor.includes(alvoDoc)) || (alvoNome && valor.includes(alvoNome)))) {
      return true;
    }
    await sleep(150);
  }
  return false;
}

/**
 * Decisão pura de seleção de executados:
 * - Considera apenas linhas do polo PASSIVO.
 * - Marca o grupo líder do mesmo tipo de documento (CPF ou CNPJ).
 */
export function decidirSelecaoExecutadosArgos<T extends LinhaExecutadoArgos>(
  linhas: ReadonlyArray<T>,
): T[] {
  const executados = (linhas ?? []).filter((l) => normUpper(l.polo).includes('PASSIVO'));
  const tipados = executados
    .map((l) => ({ l, tipo: tipoDoc(l.doc) }))
    .filter((x): x is { l: T; tipo: 'CPF' | 'CNPJ' } => Boolean(x.tipo));
  if (!tipados.length) return [];
  const primeiroTipo = tipados[0]!.tipo;
  const selecionados: T[] = [];
  for (const t of tipados) {
    if (t.tipo !== primeiroTipo) break;
    selecionados.push(t.l);
  }
  return selecionados;
}

async function selecionarExecutados(timeout: number, dados: PayloadAbaArgos): Promise<boolean> {
  const tab = await waitElementVisible(
    '.executados app-tabela-executados table, mat-dialog-container table',
    timeout,
  );
  if (!tab) {
    mostrarToast('Argos: tabela de executados não encontrada', { tipo: 'erro' });
    return false;
  }

  const rows = Array.from(tab.querySelectorAll('tr[data-cy^="executado-"], tr.cdk-row')).filter(
    (row) => {
      const poloEl = row.querySelector('td.mat-column-polo label') || row.querySelectorAll('td')[3];
      return Boolean(poloEl);
    },
  );

  const linhas: LinhaExecutadoArgos[] = rows.map((row) => {
    const tds = row.querySelectorAll('td');
    const docEl = row.querySelector('td.mat-column-documento label') || tds[1];
    const nomeEl = row.querySelector('td.mat-column-nome label') || tds[2];
    const poloEl = row.querySelector('td.mat-column-polo label') || tds[3];
    const cbInput = row.querySelector<HTMLInputElement>('input[type="checkbox"]');
    return {
      row,
      cbInput,
      doc: (docEl?.textContent ?? '').trim(),
      nome: (nomeEl?.textContent ?? '').trim(),
      polo: normUpper(poloEl?.textContent ?? ''),
    };
  });

  let selecionados: LinhaExecutadoArgos[];
  if (Array.isArray(dados.docsAlvo) && dados.docsAlvo.length > 0) {
    const alvoSet = new Set(dados.docsAlvo.map((d) => String(d || '').replace(/\D/g, '')).filter(Boolean));
    selecionados = linhas.filter((l) => alvoSet.has(String(l.doc || '').replace(/\D/g, '')));
  } else {
    selecionados = decidirSelecaoExecutadosArgos(linhas);
  }

  if (!selecionados.length) {
    mostrarToast('Argos: nenhum executado com CPF/CNPJ na tabela', { tipo: 'erro' });
    return false;
  }

  let marcados = 0;
  for (const l of selecionados) {
    const cb = l.cbInput;
    if (cb) {
      if (cb.checked) continue;
      try {
        cb.scrollIntoView({ block: 'nearest' });
      } catch {
        // Ignora
      }
      cb.click();
      marcados++;
      await sleep(120);
      continue;
    }
    const mcb = l.row?.querySelector<HTMLElement>('mat-checkbox');
    if (!mcb) continue;
    const inp = mcb.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (inp?.checked) continue;
    try {
      mcb.scrollIntoView({ block: 'nearest' });
    } catch {
      // Ignora
    }
    mcb.click();
    marcados++;
    await sleep(120);
  }

  const temCpf = selecionados.some((l) => tipoDoc(l.doc) === 'CPF');
  try {
    sessionStorage.setItem(ARGOS_FLAG_CPF_KEY, temCpf ? '1' : '0');
  } catch {
    // Ignora
  }

  mostrarToast(`Argos: ${marcados} executado(s) selecionado(s)`, {
    tipo: marcados ? 'sucesso' : 'erro',
  });
  return temCpf;
}

async function marcarCheckboxPorLabel(
  scopeSel: string,
  nome: string,
  timeout = 10000,
): Promise<boolean> {
  const alvo = normUpper(nome);
  const inicio = Date.now();
  while (Date.now() - inicio < timeout) {
    const escopo = document.querySelector(scopeSel);
    if (escopo) {
      const cb = Array.from(escopo.querySelectorAll('mat-checkbox')).find((el) => {
        const lbl = el.querySelector('.mat-checkbox-label');
        const txt = normUpper(lbl ? lbl.textContent : el.textContent);
        return txt.includes(alvo);
      });
      if (cb) {
        const input = cb.querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (input) {
          if (input.checked) return true;
          try {
            input.scrollIntoView({ block: 'nearest' });
          } catch {
            // Ignora
          }
          input.click();
          await sleep(250);
          return Boolean(input.checked);
        }
      }
    }
    await sleep(150);
  }
  return false;
}

async function marcarConvenio(nome: string, timeout = 10000): Promise<boolean> {
  return marcarCheckboxPorLabel('app-escolher-convenios, .convenios', nome, timeout);
}

/**
 * Executa o preenchimento completo do formulário Angular em `/argos/home-servidor/processos/{num}`
 * e fecha a aba ao concluir.
 */
export async function executarFluxoArgos(dados: PayloadAbaArgos): Promise<void> {
  mostrarToast('Argos: iniciando fluxo de "Nova Pesquisa"...', { tipo: 'info' });

  // 1. "Ordens em cumprimento"
  if (!(await clicarTexto('mat-panel-title', 'ordens em cumprimento', 20000))) {
    mostrarToast('Argos: painel "Ordens em cumprimento" não encontrado', { tipo: 'erro' });
    return;
  }
  await sleep(700);

  // 2. "Nova ordem"
  if (!(await clicarTexto('button', 'nova ordem', 15000))) {
    mostrarToast('Argos: botão "Nova ordem" não encontrado', { tipo: 'erro' });
    return;
  }
  await sleep(900);

  // 3. Diálogo "Nova Pesquisa"
  const h = await waitElementVisible(
    'mat-dialog-container[role="dialog"], h1.titulo-nova-ordem',
    12000,
  );
  if (!h) {
    mostrarToast('Argos: diálogo "Nova Pesquisa" não abriu', { tipo: 'erro' });
    return;
  }
  await sleep(500);

  // 4. Valor da execução (digitado dígito a dígito)
  if (dados.valor && dados.valor > 0) {
    const inValor = (await waitElementVisible(
      'input[data-cy="input-valor-execucao"], input[aria-label="Digite o valor da execução"]',
      8000,
    )) as HTMLInputElement | null;
    if (inValor) {
      const centavos = String(Math.round(dados.valor * 100));
      await digitarMoeda(inValor, centavos);
    }
  } else {
    mostrarToast('Argos: valor da execução não detectado — preencher manualmente', {
      tipo: 'aviso',
    });
  }

  // 5. Selecionar o POLO ATIVO
  let poloAtivoOk = false;
  const ativo = dados.ativo?.[0];
  if (ativo) {
    const inDoc = (await waitElementVisible(
      'input[aria-label="Digite o documento ou o nome"], input[data-placeholder="Digite o documento ou o nome"]',
      8000,
    )) as HTMLInputElement | null;
    if (inDoc) {
      for (let tentativa = 0; tentativa < 2 && !poloAtivoOk; tentativa++) {
        inDoc.click();
        const opt = await aguardarOpcaoAtivo(ativo, 8000);
        if (opt) {
          clicarOpcao(opt);
          poloAtivoOk = await confirmarPoloAtivoPreenchido(inDoc, ativo, 6000);
        } else {
          mostrarToast('Argos: opção do polo ativo não encontrada no dropdown', { tipo: 'aviso' });
          break;
        }
      }
      if (!poloAtivoOk) {
        mostrarToast('Argos: não foi possível confirmar o polo ativo no campo', { tipo: 'erro' });
      }
    }
  } else {
    mostrarToast('Argos: polo ativo não identificado', { tipo: 'aviso' });
  }

  // 6. Selecionar executados
  let temCpf = false;
  if (poloAtivoOk) {
    temCpf = await selecionarExecutados(12000, dados);
  }

  // 7. Aguardar clique manual em "Prosseguir"
  mostrarToast('Argos: clique em "Prosseguir" para continuar', { tipo: 'info', duracaoMs: 6000 });
  const convenios = await waitElementVisible('app-escolher-convenios, .convenios', 60000);
  if (!convenios) {
    mostrarToast('Argos: dialog de convênios não carregou', { tipo: 'erro' });
    return;
  }
  await sleep(500);

  // 8. Marcar convênios (respeitando exclusões do Poupa e flag CPF)
  try {
    if (!temCpf && sessionStorage.getItem(ARGOS_FLAG_CPF_KEY) === '1') {
      temCpf = true;
    }
  } catch {
    // Ignora
  }
  const ordemBase = temCpf
    ? ['SISBAJUD', 'RENAJUD', 'CNIB', 'SERASAJUD', 'ARISP', 'INFOJUD', 'DIRPF', 'DECRED', 'DOI', 'DIMOB']
    : ['SISBAJUD', 'RENAJUD', 'CNIB', 'SERASAJUD', 'ARISP', 'INFOJUD', 'DECRED', 'DOI', 'DIMOB'];
  const excluidosSet = new Set((dados.conveniosExcluidos ?? []).map((n) => normUpper(n)));
  const ordem = ordemBase.filter((nome) => !excluidosSet.has(normUpper(nome)));
  if (excluidosSet.size) {
    mostrarToast(`Poupa: excluindo já válidas — ${Array.from(excluidosSet).join(', ')}`, {
      tipo: 'info',
      duracaoMs: 5000,
    });
  }

  let marcados = 0;
  for (const nome of ordem) {
    if (await marcarConvenio(nome, 10000)) {
      marcados++;
      await sleep(250);
    }
  }
  mostrarToast(`Argos: ${marcados} convênio(s) marcado(s)`, {
    tipo: marcados ? 'sucesso' : 'erro',
  });

  // 9. Aguardar clique manual em "Encaminhar ordem de pesquisa"
  mostrarToast('Argos: clique em "Encaminhar ordem de pesquisa" para continuar', {
    tipo: 'info',
    duracaoMs: 6000,
  });
  const confirma = await waitElementVisible(
    'app-confirmacao-criacao-ordem, .paragrafo-detalhamento',
    60000,
  );
  if (!confirma) {
    mostrarToast('Argos: dialog de confirmação da ordem não abriu', { tipo: 'erro' });
    return;
  }
  await sleep(500);

  // 9.1 Marcar sigilo
  await marcarCheckboxPorLabel(
    'app-confirmacao-criacao-ordem',
    'Atribuir sigilo aos documentos juntados',
    8000,
  );

  // 9.2 Confirmar
  if (!(await clicarTexto('button', 'confirmar', 10000))) {
    mostrarToast('Argos: botão "Confirmar" não encontrado', { tipo: 'erro' });
    return;
  }

  // 9.3 Aguardar snackbar de sucesso e fechar
  const snack = await aguardarElementoPorTexto(
    'simple-snack-bar',
    'ordem de pesquisa(s) criada com sucesso',
    20000,
  );
  if (snack) {
    const fecharBtn = snack.querySelector<HTMLButtonElement>('.mat-simple-snackbar-action button, button');
    fecharBtn?.click();
    await sleep(600);
  }

  // 9.4 Fechar aba ARGOS
  try {
    window.close();
  } catch {
    // Ignora bloqueio de fechamento
  }
}

/**
 * Boot para a aba `/argos/home-servidor/processos/{num}`:
 * lê payload do `sessionStorage`, remove a chave e inicia `executarFluxoArgos`.
 */
export async function iniciarWorkerAbaArgos(): Promise<boolean> {
  if (typeof window === 'undefined' || !/\/argos\//i.test(window.location.href)) {
    return false;
  }
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(ARGOS_SESSION_KEY);
  } catch {
    return false;
  }
  if (!raw) return false;
  try {
    sessionStorage.removeItem(ARGOS_SESSION_KEY);
  } catch {
    // Ignora
  }
  let dados: PayloadAbaArgos;
  try {
    dados = JSON.parse(raw) as PayloadAbaArgos;
  } catch {
    return false;
  }
  await waitElementVisible('mat-panel-title, .mat-expansion-panel', 20000);
  await executarFluxoArgos(dados);
  return true;
}
