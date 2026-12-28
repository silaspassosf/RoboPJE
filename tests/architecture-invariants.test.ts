import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REGRAS_PRONTAS_PETICAO,
  obterRegrasProntasPeticao,
} from '@/robo/peticao/regras-catalogo';
import type { ContextoPeticao } from '@/robo/peticao/regras-motor';
import {
  diagnosticarNucleosDescricao,
  selecionarRegraComRoteadorDescricao,
} from '@/robo/peticao/roteador-descricao';

const SRC_ROOT = path.resolve(process.cwd(), 'src');

function listarArquivosTs(dir: string): string[] {
  const saida: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      saida.push(...listarArquivosTs(full));
    } else if (entry.name.endsWith('.ts')) {
      saida.push(full);
    }
  }
  return saida.sort();
}

function extrairImportsInternos(arquivoAbs: string): string[] {
  const conteudo = fs.readFileSync(arquivoAbs, 'utf8');
  const encontrados: string[] = [];
  const re = /(?:import|export)\s+(?:type\s+)?[\s\S]*?\s+from\s+['"](@\/[^'"]+|\.\.?\/[^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(conteudo)) !== null) {
    const raw = match[1]!;
    const base = raw.startsWith('@/')
      ? path.join(SRC_ROOT, raw.slice(2))
      : path.resolve(path.dirname(arquivoAbs), raw);
    const candidatos = [`${base}.ts`, path.join(base, 'index.ts'), base];
    const resolvido = candidatos.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
    if (resolvido) {
      encontrados.push(path.relative(SRC_ROOT, resolvido).replace(/\\/g, '/'));
    }
  }
  return [...new Set(encontrados)];
}

export function detectarCiclosDeImportacao(): string[] {
  const arquivos = listarArquivosTs(SRC_ROOT);
  const grafo = new Map<string, string[]>();
  for (const arq of arquivos) {
    const rel = path.relative(SRC_ROOT, arq).replace(/\\/g, '/');
    grafo.set(rel, extrairImportsInternos(arq));
  }

  const visitados = new Set<string>();
  const naPilha = new Set<string>();
  const ciclos = new Set<string>();

  function dfs(no: string, caminho: string[]): void {
    visitados.add(no);
    naPilha.add(no);
    for (const viz of grafo.get(no) ?? []) {
      if (naPilha.has(viz)) {
        const idx = caminho.indexOf(viz);
        ciclos.add([...caminho.slice(idx), viz].join(' -> '));
      } else if (!visitados.has(viz)) {
        dfs(viz, [...caminho, viz]);
      }
    }
    naPilha.delete(no);
  }

  for (const no of grafo.keys()) {
    if (!visitados.has(no)) dfs(no, [no]);
  }
  return [...ciclos].sort();
}

describe('Invariantes Arquiteturais (API-First & Fronteiras de Camada)', () => {
  const arquivosSrc = listarArquivosTs(SRC_ROOT);

  it('src/core/ nunca importa camadas superiores (ui, modules, robo, app, pje-api)', () => {
    const violacoes: string[] = [];
    for (const arq of arquivosSrc) {
      const rel = path.relative(SRC_ROOT, arq).replace(/\\/g, '/');
      if (!rel.startsWith('core/')) continue;
      for (const dep of extrairImportsInternos(arq)) {
        if (
          dep.startsWith('ui/') ||
          dep.startsWith('modules/') ||
          dep.startsWith('robo/') ||
          dep.startsWith('app/') ||
          dep.startsWith('pje-api/')
        ) {
          violacoes.push(`${rel} -> ${dep}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('src/pje-api/ nunca importa módulos de domínio, robô ou app', () => {
    const violacoes: string[] = [];
    for (const arq of arquivosSrc) {
      const rel = path.relative(SRC_ROOT, arq).replace(/\\/g, '/');
      if (!rel.startsWith('pje-api/')) continue;
      for (const dep of extrairImportsInternos(arq)) {
        if (dep.startsWith('modules/') || dep.startsWith('robo/') || dep.startsWith('app/')) {
          violacoes.push(`${rel} -> ${dep}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });

  it('src/pje-api/ permanece isolado de src/ui/ (API-first sem acoplamento a componentes visuais)', () => {
    const violacoes: string[] = [];
    for (const arq of arquivosSrc) {
      const rel = path.relative(SRC_ROOT, arq).replace(/\\/g, '/');
      if (!rel.startsWith('pje-api/')) continue;
      for (const dep of extrairImportsInternos(arq)) {
        if (dep.startsWith('ui/')) {
          violacoes.push(`${rel} -> ${dep}`);
        }
      }
    }
    expect(violacoes).toEqual([]);
  });
  it('não possui nenhuma importação circular em todo src/', () => {
    expect(detectarCiclosDeImportacao()).toEqual([]);
  });
});

describe('Contrato Golden do Catálogo de Petições (defesa contra regressão na modularização)', () => {
  it('preserva integridade estrutural de todas as 143 regras padrão (IDs únicos, grupos e tooltips)', () => {
    expect(Array.isArray(REGRAS_PRONTAS_PETICAO)).toBe(true);
    expect(obterRegrasProntasPeticao()).toBe(obterRegrasProntasPeticao());
    expect(REGRAS_PRONTAS_PETICAO.length).toBe(143);

    const ids = REGRAS_PRONTAS_PETICAO.map((r) => r.id);
    expect(new Set(ids).size).toBe(REGRAS_PRONTAS_PETICAO.length);

    const contagemPorGrupo: Record<string, number> = {};
    for (const regra of REGRAS_PRONTAS_PETICAO) {
      contagemPorGrupo[regra.grupo] = (contagemPorGrupo[regra.grupo] ?? 0) + 1;
      expect(typeof regra.tooltip).toBe('string');
      expect((regra.tooltip ?? '').trim().length).toBeGreaterThan(10);
      expect(Array.isArray(regra.acoes)).toBe(true);
      expect(regra.analise).toBeTruthy();
    }

    expect(Object.keys(contagemPorGrupo).sort()).toEqual([
      'analise',
      'apagar',
      'diretos',
      'pericias',
      'recurso',
    ]);
    expect(REGRAS_PRONTAS_PETICAO[REGRAS_PRONTAS_PETICAO.length - 1]?.id).toBe(
      'pet_analise_auditoria_pos_indicacao_meios',
    );
  });

  it('mantém comportamento canônico do motor e roteador por descrição em cenários representativos', () => {
    const ctxAcordo: ContextoPeticao = {
      tipo: 'Manifestação',
      descricao: 'Petição de homologação de acordo trabalhista',
      texto: 'As partes requerem a homologação de acordo celebrado entre reclamante e reclamada.',
      fase: 'conhecimento',
      tarefa: 'Análise',
      polo: 'ativo',
    };
    const diag = diagnosticarNucleosDescricao(ctxAcordo);
    expect(diag.nucleos.map((n) => n.id)).toContain('acordo_homologacao');

    const sel = selecionarRegraComRoteadorDescricao(ctxAcordo, REGRAS_PRONTAS_PETICAO);
    expect(sel.regra).not.toBeNull();
  });
});
