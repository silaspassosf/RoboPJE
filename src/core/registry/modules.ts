import { normalizarTexto } from '@/core/http/pje-client';

export type BlocoModulo = 'modulo' | 'robo';

export interface ContextoExecucao {
  idProcesso: number | null;
  origem: 'modal' | 'atalho' | 'robo';
}

export interface AcaoModuloSecundaria {
  id: string;
  label: string;
  executar: (ctx: ContextoExecucao) => void | Promise<unknown>;
}

export interface ModuloRegistrado {
  id: string;
  bloco: BlocoModulo;
  nome: string;
  icone: string;
  descricao: string;
  cor: string;
  tags: string[];
  /** Rótulo customizado do botão principal (padrão: "Abrir"). */
  labelPrincipal?: string;
  /** Quando true, exibe apenas `acoesSecundarias` como botões do grupo. */
  ocultarBotaoPrincipal?: boolean;
  /** Quando true, renderiza como botão solto no final do bloco, sem card de categoria. */
  semCategoria?: boolean;
  executar: (ctx: ContextoExecucao) => void | Promise<unknown>;
  acoesSecundarias?: AcaoModuloSecundaria[];
}

/**
 * Fonte única da verdade para Bloco 2 (Módulos), Bloco 3 (Robô) e Busca Global (Ctrl+K).
 * Elimina a triplicação entre painel.js, ui_dock.js e robo_pje.js.
 */
export class ModuleRegistry {
  private readonly mapa = new Map<string, ModuloRegistrado>();

  registrar(modulo: ModuloRegistrado): void {
    this.mapa.set(modulo.id, modulo);
  }

  obter(id: string): ModuloRegistrado | undefined {
    return this.mapa.get(id);
  }

  listar(bloco?: BlocoModulo): ModuloRegistrado[] {
    const todos = [...this.mapa.values()];
    return bloco ? todos.filter((m) => m.bloco === bloco) : todos;
  }

  buscar(termo: string): ModuloRegistrado[] {
    const q = normalizarTexto(termo);
    if (!q) return this.listar();
    return this.listar().filter((m) => {
      const alvo = normalizarTexto(`${m.nome} ${m.descricao} ${m.tags.join(' ')}`);
      return alvo.includes(q);
    });
  }
}

export const moduleRegistry = new ModuleRegistry();
