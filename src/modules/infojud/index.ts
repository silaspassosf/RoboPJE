import { PjeApiClient, pjeClientPadrao } from '@/core/http/pje-client';
import { ContextoExecucao, ModuleRegistry } from '@/core/registry/modules';
import { executarAnexarHtml, type AnexarResultado } from '@/pje-api/anexar';
import {
  montarHtmlCertidaoInfojud,
  montarTituloCertidaoInfojud,
  type ResultadoCertidaoInfojud,
} from './decjuiz';

export * from './decjuiz';
export * from './ecac-client';
export * from './infojud-modal';
export * from './ecac-tab-worker';
export * from './minutas-worker';

export interface JuntarCertidaoInfojudOptions {
  tipo?: string;
  modelo?: string;
  sigilo?: boolean | string;
  assinar?: boolean | string;
  abrirAba?: boolean;
  origin?: string;
}

export interface InfojudHandlers {
  onAbrir?: (ctx: ContextoExecucao) => void | Promise<unknown>;
  onJuntarCertidao?: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

/**
 * Junta certidão HTML de pesquisa INFOJUD 100% via API (`minuta/A`),
 * eliminando o fluxo legado via DOM (`/anexar` + CKEditor).
 * O título inclui exclusivamente as partes pesquisadas do processo (nunca sócios).
 */
export async function juntarCertidaoInfojudApi(
  idProcesso: number,
  resultados: ReadonlyArray<ResultadoCertidaoInfojud>,
  client: PjeApiClient = pjeClientPadrao,
  opts: JuntarCertidaoInfojudOptions = {},
): Promise<AnexarResultado> {
  const pid = Number(idProcesso);
  if (!Number.isFinite(pid) || pid <= 0) {
    throw new Error('ID do processo inválido para juntada de certidão INFOJUD.');
  }
  if (!Array.isArray(resultados) || resultados.length === 0) {
    throw new Error('Nenhum resultado INFOJUD informado para gerar certidão.');
  }

  const descricao = montarTituloCertidaoInfojud(resultados);
  const temModelo = Boolean(opts.modelo && opts.modelo.trim());
  const htmlConteudo = montarHtmlCertidaoInfojud(resultados, {
    incluirCabecalho: !temModelo,
  });

  return executarAnexarHtml(
    {
      idProcesso: pid,
      tipo: opts.tipo ?? 'Certidão',
      modelo: opts.modelo,
      descricao,
      htmlConteudo,
      sigilo: opts.sigilo ?? false,
      assinar: opts.assinar ?? false,
      abrirAba: opts.abrirAba ?? false,
      origin: opts.origin,
    },
    client,
  );
}

/**
 * Registra o card único do módulo Infojud no Bloco 2 (`bloco: 'modulo'`) do ModuleRegistry.
 */
export function registrarModuloInfojud(
  registry: ModuleRegistry,
  handlers: InfojudHandlers = {},
): void {
  registry.registrar({
    id: 'infojud',
    bloco: 'modulo',
    nome: '🏛️ Infojud',
    icone: '🏛️',
    descricao:
      'Pesquisa de endereços Decjuiz/e-CAC com deduplicação inteligente e juntada automática de certidão via API.',
    cor: '#1d4ed8',
    tags: ['infojud', 'decjuiz', 'ecac', 'endereco', 'receita', 'certidao', 'cpf', 'cnpj'],
    executar: (ctx) => handlers.onAbrir?.(ctx),
    acoesSecundarias: [
      {
        id: 'infojud_juntar_certidao',
        label: '📎 Juntar Certidão INFOJUD (API)',
        executar: (ctx) => handlers.onJuntarCertidao?.(ctx),
      },
    ],
  });
}
