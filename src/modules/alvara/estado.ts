// Estado persistente do módulo Alvará (compartilhado entre PJe /detalhe, SISCONDJ e SIF).
// Usa GM_setValue/GM_getValue (cross-origin) com fallback em localStorage.

import type { ValoresExtraidosDecisao } from './extracao';
import { formatarMoedaComSimbolo } from './extracao';
import {
  type DadosProcessoAlvara,
  aplicarPreenchimentoAutomaticoAlvara,
  obterDadosProcessoAlvaraCache,
  obterProcessoIdAlvara,
} from './dados-processo';

export const ALVARA_STORAGE_KEY = 'pje_elaboracao_alvara_v1';
export const ALVARA_GM_ESTADO_KEY = 'pje_alvara_estado';
export const ALVARA_GM_PROCESSO_KEY = 'pje_alvara_processo';
export const ALVARA_OVERLAY_ID = 'pje-alvara-overlay';
/** Tempo máximo de validade do estado salvo em memória cross-domain (15 minutos). */
export const ALVARA_ESTADO_TTL_MS = 15 * 60 * 1000;

declare const GM_getValue: (<T>(key: string, defaultValue?: T) => T) | undefined;
declare const GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare const GM_deleteValue: ((key: string) => void) | undefined;

export interface DadosBancariosItem {
  banco: string;
  agencia: string;
  conta: string;
  tipoConta: string;
  codigoBanco?: string;
  contaJuridica?: boolean;
  razaoSocial?: string;
  cnpj?: string;
  advogadoNome?: string;
  advogadoCpf?: string;
  alternativas?: Array<{
    titulo?: string;
    banco?: string;
    agencia?: string;
    conta?: string;
    detailUrl?: string;
  }>;
}

export interface DepositoItem {
  detectado: boolean;
  id: string;
  banco: string;
  contaJudicial?: string;
  valor?: string;
  pendenteConsulta?: boolean;
}

export interface TransferenciaItem {
  processoDestino: string;
  tribunalDestino: string;
  unidadeDestino: string;
}

export interface ItemAlvara {
  id: string;
  tipo: string;
  origem?: string;
  valor: string;
  valorFixo?: boolean;
  valorPendente?: boolean;
  destinoTipo: string;
  destinatarioNome?: string;
  destinatarioDocumento?: string;
  perito?: string;
  banco?: string;
  codigoReceita?: string;
  dataApuracao?: string;
  deposito?: DepositoItem | null;
  transferencia?: TransferenciaItem | null;
  dados: DadosBancariosItem | null;
  siscon?: boolean;
}

export interface EstadoAlvara {
  versao: number;
  processoId: string;
  processo: {
    numero: string;
    partes: DadosProcessoAlvara['partes'];
    peritos: DadosProcessoAlvara['peritos'];
    consultadoEm: string;
  } | null;
  url: string;
  salvoEm: string;
  itens: ItemAlvara[];
}

function criarIdItem(prefixo: string): string {
  return `${prefixo}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function valorInicial(valor: string): string {
  return valor ? `R$ ${valor}` : 'R$ 0,00';
}

function criarItemDevolucaoReclamada(valores: ValoresExtraidosDecisao): ItemAlvara {
  return {
    id: criarIdItem('devolucao-reclamada'),
    tipo: 'Devolução à reclamada',
    origem: 'extraído da decisão',
    valor: valorInicial(valores.devolucaoReclamadaValor),
    valorPendente: !valores.devolucaoReclamadaValor && Boolean(valores.devolucaoReclamadaDeposito?.id),
    destinoTipo: 'Conta da reclamada',
    destinatarioNome: '',
    destinatarioDocumento: '',
    deposito: valores.devolucaoReclamadaDeposito
      ? { ...valores.devolucaoReclamadaDeposito, valor: '', pendenteConsulta: false }
      : { detectado: false, id: '', banco: '', valor: '', pendenteConsulta: false },
    dados: { banco: '', agencia: '', conta: '', tipoConta: '' },
    siscon: true,
  };
}

function criarItemTransferenciaOutroProcesso(valores: ValoresExtraidosDecisao): ItemAlvara {
  return {
    id: criarIdItem('transferencia-outro-processo'),
    tipo: 'Transferência para outro processo',
    origem: 'extraído da decisão',
    valor: valorInicial(valores.transferenciaOutroProcessoValor),
    valorPendente:
      !valores.transferenciaOutroProcessoValor &&
      Boolean(valores.transferenciaOutroProcessoDeposito?.id),
    destinoTipo: 'Novo depósito em outro processo',
    destinatarioNome: '',
    destinatarioDocumento: '',
    deposito: valores.transferenciaOutroProcessoDeposito
      ? { ...valores.transferenciaOutroProcessoDeposito, valor: '', pendenteConsulta: false }
      : { detectado: false, id: '', banco: '', valor: '', pendenteConsulta: false },
    transferencia: {
      processoDestino: valores.transferenciaProcessoDestino || '',
      tribunalDestino: '',
      unidadeDestino: '',
    },
    dados: null,
    siscon: true,
  };
}

export function criarItemManualAlvara(
  tipo: string,
  dadosProcesso?: DadosProcessoAlvara | null,
): ItemAlvara {
  const base: ItemAlvara = {
    id: criarIdItem('manual'),
    tipo,
    origem: 'adicionado manualmente',
    valor: 'R$ 0,00',
    valorPendente: false,
    destinoTipo: '',
    destinatarioNome: '',
    destinatarioDocumento: '',
    deposito: null,
    dados: null,
    siscon: true,
  };

  if (tipo === 'Crédito do exequente') {
    base.destinoTipo = 'Transferência para conta do advogado';
    base.dados = { banco: '', agencia: '', conta: '', tipoConta: '' };
  }

  if (tipo === 'INSS' || tipo === 'Contribuições previdenciárias — INSS') {
    base.tipo = 'Contribuições previdenciárias — INSS';
    base.destinoTipo = 'DARF';
    base.siscon = false;
  }

  if (tipo === 'Custas') {
    base.destinoTipo = 'GRU';
    base.siscon = false;
  }

  if (tipo === 'Imposto de Renda') {
    base.destinoTipo = 'DARF';
    base.siscon = false;
  }

  if (tipo === 'Honorários advocatícios' || tipo === 'Honorários advocatícios (autor)') {
    base.tipo = 'Honorários advocatícios (autor)';
    base.destinoTipo = 'Conta do advogado autor';
    base.dados = { banco: '', agencia: '', conta: '', tipoConta: '' };
  }

  if (tipo === 'Honorários advocatícios (reclamada)') {
    base.destinoTipo = 'Conta do advogado da reclamada';
    base.dados = { banco: '', agencia: '', conta: '', tipoConta: '' };
  }

  if (tipo === 'Honorários periciais') {
    base.destinoTipo = 'Conta do perito';
    base.perito = '';
    base.dados = { banco: '', agencia: '', conta: '', tipoConta: '' };
  }

  if (tipo === 'FGTS') {
    base.destinoTipo = 'Ofício de transferência';
    base.banco = 'Banco do Brasil';
    base.dados = null;
    base.siscon = false;
  }

  if (tipo === 'Devolução à reclamada') {
    base.destinoTipo = 'Conta da reclamada';
    base.dados = { banco: '', agencia: '', conta: '', tipoConta: '' };
    base.deposito = { detectado: false, id: '', banco: '', valor: '', pendenteConsulta: false };
  }

  if (tipo === 'Transferência para outro processo') {
    base.destinoTipo = 'Novo depósito em outro processo';
    base.dados = null;
    base.transferencia = { processoDestino: '', tribunalDestino: '', unidadeDestino: '' };
    base.deposito = { detectado: false, id: '', banco: '', valor: '', pendenteConsulta: false };
  }

  const cache = dadosProcesso ?? obterDadosProcessoAlvaraCache();
  return aplicarPreenchimentoAutomaticoAlvara(base, cache);
}

export function criarEstadoAlvara(
  valores: ValoresExtraidosDecisao,
  dadosProcesso: DadosProcessoAlvara | null,
): EstadoAlvara {
  const itens: ItemAlvara[] = [];

  if (valores.credito || valores.creditoPorDepositoSemValor) {
    itens.push(
      aplicarPreenchimentoAutomaticoAlvara(
        {
          id: 'credito',
          tipo: 'Crédito do exequente',
          valor: valores.creditoParcialDeposito
            ? 'Depósito integral atualizado'
            : valorInicial(valores.credito),
          valorFixo: valores.creditoParcialDeposito === true,
          valorPendente:
            !valores.credito &&
            valores.creditoPorDepositoSemValor === true &&
            valores.creditoParcialDeposito !== true,
          origem: valores.creditoOrigem || '',
          deposito: valores.deposito
            ? { ...valores.deposito }
            : { detectado: false, id: '', banco: '' },
          destinoTipo: 'Transferência para conta do advogado',
          destinatarioNome: '',
          destinatarioDocumento: '',
          dados: { banco: '', agencia: '', conta: '', tipoConta: '' },
          siscon: true,
        },
        dadosProcesso,
      ),
    );
  }

  if (valores.inss) {
    itens.push({
      id: 'inss',
      tipo: 'Contribuições previdenciárias — INSS',
      valor: valorInicial(valores.inss),
      destinoTipo: 'DARF',
      dados: null,
      siscon: false,
    });
  }

  if (valores.impostoRenda) {
    itens.push({
      id: 'imposto-renda',
      tipo: 'Imposto de Renda',
      valor: valorInicial(valores.impostoRenda),
      destinoTipo: 'DARF',
      dados: null,
      siscon: false,
    });
  }

  if (valores.custas) {
    itens.push({
      id: 'custas',
      tipo: 'Custas',
      valor: valorInicial(valores.custas),
      destinoTipo: 'GRU',
      dados: null,
      siscon: false,
    });
  }

  const honAutor = valores.honorariosAdvocaticiosAutor || valores.honorariosAdvocaticios;
  if (honAutor) {
    itens.push(
      aplicarPreenchimentoAutomaticoAlvara(
        {
          id: 'honorarios-advocaticios-autor',
          tipo: 'Honorários advocatícios (autor)',
          valor: valorInicial(honAutor),
          destinoTipo: 'Conta do advogado autor',
          destinatarioNome: '',
          destinatarioDocumento: '',
          dados: { banco: '', agencia: '', conta: '', tipoConta: '' },
          siscon: true,
        },
        dadosProcesso,
      ),
    );
  }

  if (valores.honorariosAdvocaticiosReclamada) {
    itens.push(
      aplicarPreenchimentoAutomaticoAlvara(
        {
          id: 'honorarios-advocaticios-reclamada',
          tipo: 'Honorários advocatícios (reclamada)',
          valor: valorInicial(valores.honorariosAdvocaticiosReclamada),
          destinoTipo: 'Conta do advogado da reclamada',
          destinatarioNome: '',
          destinatarioDocumento: '',
          dados: { banco: '', agencia: '', conta: '', tipoConta: '' },
          siscon: true,
        },
        dadosProcesso,
      ),
    );
  }

  if (valores.fgts) {
    itens.push({
      id: 'fgts',
      tipo: 'FGTS',
      valor: valorInicial(valores.fgts),
      banco: valores.fgtsBanco || 'Banco do Brasil',
      destinoTipo: 'Ofício de transferência',
      destinatarioNome: '',
      destinatarioDocumento: '',
      dados: null,
      siscon: false,
    });
  }

  if (valores.honorariosPericiais) {
    itens.push(
      aplicarPreenchimentoAutomaticoAlvara(
        {
          id: 'honorarios-periciais',
          tipo: 'Honorários periciais',
          valor: valorInicial(valores.honorariosPericiais),
          destinoTipo: 'Conta do perito',
          perito: valores.peritoNome || '',
          dados: { banco: '', agencia: '', conta: '', tipoConta: '' },
          siscon: false,
        },
        dadosProcesso,
      ),
    );
  }

  if (valores.devolucaoReclamada) {
    itens.push(
      aplicarPreenchimentoAutomaticoAlvara(criarItemDevolucaoReclamada(valores), dadosProcesso),
    );
  }

  if (valores.transferenciaOutroProcesso) {
    itens.push(criarItemTransferenciaOutroProcesso(valores));
  }

  return {
    versao: 1,
    processoId: dadosProcesso?.processoId || obterProcessoIdAlvara(),
    processo: dadosProcesso
      ? {
          numero: dadosProcesso.numero || '',
          partes: dadosProcesso.partes,
          peritos: dadosProcesso.peritos,
          consultadoEm: dadosProcesso.consultadoEm,
        }
      : null,
    url: typeof window !== 'undefined' ? window.location.href : '',
    salvoEm: new Date().toISOString(),
    itens,
  };
}

export function normalizarNumeroProcessoAlvara(numero: string | null | undefined): string {
  return String(numero ?? '').replace(/\D/g, '');
}

export function estadoAlvaraExpirado(
  estado: Pick<EstadoAlvara, 'salvoEm'> | null | undefined,
  agoraMs: number = Date.now(),
  ttlMs: number = ALVARA_ESTADO_TTL_MS,
): boolean {
  if (!estado || !estado.salvoEm) return true;
  const salvoMs = Date.parse(estado.salvoEm);
  if (!Number.isFinite(salvoMs)) return true;
  return agoraMs - salvoMs > ttlMs;
}

export function limparEstadoAlvara(): void {
  try {
    globalThis.localStorage?.removeItem(ALVARA_STORAGE_KEY);
  } catch {
    // Silencioso
  }

  try {
    if (typeof GM_deleteValue === 'function') {
      GM_deleteValue(ALVARA_GM_ESTADO_KEY);
      GM_deleteValue(ALVARA_GM_PROCESSO_KEY);
    } else if (typeof GM_setValue === 'function') {
      GM_setValue(ALVARA_GM_ESTADO_KEY, '');
      GM_setValue(ALVARA_GM_PROCESSO_KEY, '');
    }
  } catch (err) {
    console.warn('[RoboPJE][alvara] erro ao limpar estado via GM:', err);
  }
}

export function salvarEstadoAlvara(estado: EstadoAlvara): void {
  estado.salvoEm = new Date().toISOString();
  const json = JSON.stringify(estado);

  try {
    globalThis.localStorage?.setItem(ALVARA_STORAGE_KEY, json);
  } catch {
    // Silencioso
  }

  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(ALVARA_GM_ESTADO_KEY, json);
      const numProc = estado.processo?.numero?.trim() || '';
      if (numProc) {
        GM_setValue(ALVARA_GM_PROCESSO_KEY, numProc);
      } else if (typeof GM_deleteValue === 'function') {
        GM_deleteValue(ALVARA_GM_PROCESSO_KEY);
      } else {
        GM_setValue(ALVARA_GM_PROCESSO_KEY, '');
      }
    }
  } catch (err) {
    console.warn('[RoboPJE][alvara] erro ao salvar estado via GM_setValue:', err);
  }
}

export interface CarregarEstadoAlvaraOptions {
  ttlMs?: number;
  limparSeExpirado?: boolean;
  agoraMs?: number;
}

export function carregarEstadoAlvara(opts: CarregarEstadoAlvaraOptions = {}): EstadoAlvara | null {
  const ttlMs = opts.ttlMs ?? ALVARA_ESTADO_TTL_MS;
  const limparSeExpirado = opts.limparSeExpirado ?? true;
  const agoraMs = opts.agoraMs ?? Date.now();

  let estado: EstadoAlvara | null = null;

  try {
    // Prioridade 1: GM_getValue (cross-domain: funciona em alvaraeletronico.trt2.jus.br e /sif)
    if (typeof GM_getValue === 'function') {
      const rawGm = GM_getValue<string | EstadoAlvara | null>(ALVARA_GM_ESTADO_KEY, null);
      if (rawGm) {
        estado = typeof rawGm === 'string' ? (JSON.parse(rawGm) as EstadoAlvara) : rawGm;
      }
    }
  } catch (err) {
    console.warn('[RoboPJE][alvara] erro ao ler estado via GM_getValue:', err);
  }

  if (!estado) {
    try {
      const raw = globalThis.localStorage?.getItem(ALVARA_STORAGE_KEY);
      estado = raw ? (JSON.parse(raw) as EstadoAlvara) : null;
    } catch {
      estado = null;
    }
  }

  if (!estado) return null;

  if (estadoAlvaraExpirado(estado, agoraMs, ttlMs)) {
    if (limparSeExpirado) {
      limparEstadoAlvara();
    }
    return null;
  }

  return estado;
}

export function obterNumeroProcessoSalvoAlvara(): string {
  const estado = carregarEstadoAlvara();
  if (!estado) return '';

  const doEstado = estado.processo?.numero?.trim() || '';
  if (doEstado) return doEstado;

  try {
    if (typeof GM_getValue === 'function') {
      const n = GM_getValue<string>(ALVARA_GM_PROCESSO_KEY, '');
      if (n) return String(n).trim();
    }
  } catch {
    // Silencioso
  }
  return '';
}

export function aplicarMascaraMonetariaInput(input: HTMLInputElement): void {
  const somenteDigitos = input.value.replace(/\D/g, '');
  if (!somenteDigitos) {
    input.value = 'R$ 0,00';
    return;
  }
  const valor = Number.parseInt(somenteDigitos, 10) / 100;
  input.value = formatarMoedaComSimbolo(valor);
}
