# AGENTS.md — Diretrizes para Agentes IA no RoboPJE

> **Leitura obrigatória antes de editar:** [docs/LLM_ARCHITECTURE_REFERENCE.md](docs/LLM_ARCHITECTURE_REFERENCE.md) e [INDEX.md](INDEX.md).

## 1. Missão e Regras de Ouro

1. **API-First com Quarentena DOM:**
   - Toda leitura/escrita contra o PJe vive em `src/pje-api/` recebendo `client: PjeApiClient = pjeClientPadrao`.
   - **`src/core/`** nunca pode importar `src/pje-api/`, `src/modules/`, `src/robo/`, `src/ui/` ou `src/app/`.
   - **`src/pje-api/`** nunca pode importar `src/ui/`, `src/modules/`, `src/robo/` ou `src/app/`.
   - **Zero importações circulares** em todo `src/`.
   - Todas essas regras são travadas automaticamente por `tests/architecture-invariants.test.ts`.
2. **Repositório 100% independente de Python:**
   - Tudo roda com Node.js 20+, TypeScript strict, Vite (`vite-plugin-monkey`) e Vitest (`happy-dom`).
   - Nunca commitar `dist/`, `.scratch/`, `.har` ou dados reais de processos/partes (CNJ, CPF, CNPJ, nomes, tokens).
3. **Sem regressão de funcionalidade:**
   - Preserve retrocompatibilidade via barrels (`regras-catalogo.ts`, `coletor-executor.ts`, `despacho.ts`, `variados.ts`) ao refatorar.
   - Em `src/robo/peticao/`: **100% das regras padrão exigem `tooltip` descritivo** (>10 chars) e, ao alterar/adicionar regras padrão que impactem usuários com configuração salva no `localStorage`, adicione uma migração *one-shot* em `src/robo/peticao/executor/storage-migracoes.ts`.
4. **Build e Validação obrigatória:**
   - Sempre execute `npm run check` (`tsc --noEmit` + `vitest run` + `vite build`) antes de finalizar qualquer patch.
   - `tsconfig.json` usa `strict`, `noUnusedLocals`, `noUnusedParameters` e `noUncheckedIndexedAccess`.
5. **Versionamento e Release:**
   - Branch principal: `main`.
   - Ao publicar nova versão: atualize `"version"` em `package.json` (e `package-lock.json`), rode `npm run check`, faça commit limpo (sem `dist/`), `git push origin main` e crie/envie a tag `vX.Y.Z` para disparar `.github/workflows/release.yml`.
6. **Sincronização com PW (`pjeplus`):**
   - Sempre que uma mudança introduzir lógica de domínio/regras/performance reaproveitável no fluxo Playwright/Python (`pjeplus`), registre uma linha objetiva em [docs/SYNC_PW_BACKLOG.md](docs/SYNC_PW_BACKLOG.md).
