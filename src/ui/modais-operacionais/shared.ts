import { PjeApiClient, normalizarTexto } from '@/core/http/pje-client';
import {
  DestinatarioPec,
  DestinatarioSelecionadoPec,
  PoloPecCodigo,
} from '@/pje-api/pec';
import { injetarEstiloUnico } from '@/ui/dialog-kit';
import { MODAIS_OPERACIONAIS_CSS } from '../modais-operacionais-css';

export type MeioExpedicaoCodigo = '' | 'J' | 'P' | 'C' | 'E' | 'M' | 'S' | 'T';

export type ModoInsercaoModelo = 'substituir' | 'apos_vistos' | 'anexar_final';

export interface ResultadoModalAnexarPdf {
  nomeArquivo: string;
  conteudoBase64: string;
  tamanho: number;
  tipo: string;
  descricao: string;
  sigilo: string;
}

export interface AbrirModalAnexarPdfOptions {
  titulo?: string;
  tipo?: string;
  descricao?: string;
  sigilo?: string;
  shadowRoot?: ShadowRoot;
}

export interface DestinatarioSelecionado extends DestinatarioSelecionadoPec {
  dest: DestinatarioPec;
  qtd: number;
  meio: MeioExpedicaoCodigo | string | null;
}

export interface AbrirModalEscolherDestinatariosOptions {
  partes: readonly DestinatarioPec[];
  titulo?: string;
  permitirEscolhaMeio?: boolean;
  forcarCorreiosPadrao?: boolean;
  naoBloqueante?: boolean;
  shadowRoot?: ShadowRoot;
}

export interface AcaoCtrlComunicacao {
  id?: string;
  nm_botao?: string;
  nome?: string;
  modelo?: string;
  tipo?: string;
  subtipo?: string;
  tipo_prazo?: string;
  prazo?: string | number;
  descricao?: string;
  sigilo?: string | boolean;
  comandosEspeciais?: string;
  [chave: string]: unknown;
}

export interface ItemLoteCtrlComunicacao {
  acao: AcaoCtrlComunicacao;
  destinatarios: DestinatarioSelecionado[];
}

export interface AbrirCtrlComunicacaoOptions {
  acao: AcaoCtrlComunicacao;
  idProcesso?: number | null;
  partes?: readonly DestinatarioPec[];
  shadowRoot?: ShadowRoot;
  client?: PjeApiClient;
  onExecutarLote?: (itens: ItemLoteCtrlComunicacao[]) => void | Promise<unknown>;
}

export interface AbrirModalEscolherModoModeloOptions {
  titulo?: string;
  shadowRoot?: ShadowRoot;
}

export function garantirEstiloModaisOperacionais(shadowRoot?: ShadowRoot): void {
  injetarEstiloUnico('rp-modais-operacionais', MODAIS_OPERACIONAIS_CSS, shadowRoot ?? document);
}

export const MEIOS_EXPEDICAO: ReadonlyArray<{ codigo: MeioExpedicaoCodigo; label: string }> = [
  { codigo: '', label: 'Padrão do PJe' },
  { codigo: 'J', label: 'J — Domicílio Eletrônico' },
  { codigo: 'P', label: 'P — Diário Eletrônico' },
  { codigo: 'C', label: 'C — Correios / AR' },
  { codigo: 'E', label: 'E — Sistema' },
  { codigo: 'M', label: 'M — Mandado' },
  { codigo: 'S', label: 'S — Em Mãos' },
  { codigo: 'T', label: 'T — Telefone / WhatsApp' },
];

export const BADGE_POLO: Record<PoloPecCodigo, { txt: string; bg: string; fg: string }> = {
  A: { txt: 'Ativo', bg: '#dbeafe', fg: '#1d4ed8' },
  P: { txt: 'Passivo', bg: '#fee2e2', fg: '#b91c1c' },
  T: { txt: 'Terceiro', bg: '#fef3c7', fg: '#92400e' },
};

export function obterRaizModal(shadowRoot?: ShadowRoot): ParentNode {
  return shadowRoot ?? document.body;
}

export function removerExistente(id: string, shadowRoot?: ShadowRoot): void {
  const prev = shadowRoot?.getElementById(id) ?? document.getElementById(id);
  if (prev) prev.remove();
}

export function lerArquivoPdfComoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo PDF local'));
    reader.readAsDataURL(file);
  });
}

export function poloDeDestinatario(d: DestinatarioPec): PoloPecCodigo {
  const p = String(d._poloOrigem ?? '').toUpperCase();
  if (p === 'A' || p === 'P' || p === 'T') return p;
  return 'P';
}

export function temDomicilioParte(d: DestinatarioPec): boolean {
  return Boolean(d && (d.domicilioEletronico === true || d.ehDomicilioEletronico === true));
}

export function meioPadraoParte(d: DestinatarioPec, forcarCorreios = false): MeioExpedicaoCodigo {
  if (forcarCorreios) return 'C';
  if (d?.tipoDestinatario?.representado) return 'P';
  if (temDomicilioParte(d)) return 'J';
  return 'C';
}

export function acaoForcaCorreios(acao: AcaoCtrlComunicacao): boolean {
  const nm = normalizarTexto(acao.nm_botao ?? acao.nome ?? '');
  const mod = normalizarTexto(acao.modelo ?? '');
  const desc = normalizarTexto(acao.descricao ?? '');
  return (
    nm.includes('-ar') ||
    mod.startsWith('ar-') ||
    mod.startsWith('arv') ||
    nm === 'exeq' ||
    mod === 'xsexeq' ||
    desc.includes('correio') ||
    desc.includes('pessoal')
  );
}
