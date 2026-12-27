# Guia de Contribuição e Patches — RoboPJE

Qualquer pessoa (ou agente IA) pode lançar patches neste repositório **livremente**, **sem precisar de Python** e **sem ter acesso ao repositório `pjeplus`**.

> Antes de começar um patch maior, leia [docs/LLM_ARCHITECTURE_REFERENCE.md](docs/LLM_ARCHITECTURE_REFERENCE.md) para ter o mapa completo de camadas e contratos em 5 minutos.

---

## 1. Setup e Ciclo de Desenvolvimento

```bash
git clone https://github.com/silaspassosf/RoboPJE.git
cd RoboPJE
npm install
npm run check      # valida typecheck + testes + build (mesmo pipeline do CI)
npm run dev        # HMR ao vivo no Tampermonkey
```

### Convenções TypeScript Estritas (`tsconfig.json`)
O compilador rejeita:
- variáveis ou parâmetros não utilizados (`noUnusedLocals`, `noUnusedParameters`);
- acessos indexados sem guarda (`noUncheckedIndexedAccess` → trate `arr[0]` como `T | undefined`);
- `any` implícito (`strict: true`).

---

## 2. Fronteiras Arquiteturais (Verificadas no CI)

O teste [`tests/architecture-invariants.test.ts`](tests/architecture-invariants.test.ts) falha o build se qualquer patch quebrar estas regras:

1. **API-First:** `src/pje-api/` não importa `src/ui/`, `src/modules/`, `src/robo/` nem `src/app/`.
2. **Núcleo puro:** `src/core/` não importa `src/pje-api/`, `src/modules/`, `src/robo/`, `src/ui/` nem `src/app/`.
3. **Grafo acíclico:** **zero importações circulares** em todo `src/`. Se dois arquivos da mesma pasta precisarem compartilhar tipos ou helpers, extraia para `tipos.ts` ou `shared.ts`.
4. **Utilitários únicos:** nunca duplique `escapeHtml`, `normalizarTexto`, `normalizarCompacto`, `formatarMoedaBr`, `parseMoedaBr` (use `@/core/utils/formatacao`), nem `injetarEstiloUnico` / `observarMutacoesDebounced` (use `@/core/dom/helpers`).

---

## 3. Receitas Práticas para Lançar Patches

### A. Adicionar ou corrigir um endpoint REST do PJe-KZ
1. Crie/edite a função pura em `src/pje-api/<dominio>.ts` recebendo `client: PjeApiClient = pjeClientPadrao` como último argumento.
2. Para leituras idempotentes quentes, aceite/passe `cacheTtlMs` (o `PjeApiClient` já faz cache LRU + coalescência automática de `GET`s simultâneos e invalida automaticamente em `POST`/`PUT`/`PATCH`/`DELETE`).
3. **Como descobrir um novo endpoint (engenharia reversa segura):**
   - Ative o módulo **📡 PJe Probe** dentro do próprio RoboPJE ou capture o tráfego na aba Network do DevTools (HAR).
   - Identifique URL, método HTTP, parâmetros e payload mínimo.
   - **Nunca** salve o `.har` real no repositório — sanitise CPFs, CNPJs, nomes, números CNJ e tokens antes de criar fixtures em `tests/`.
4. Adicione um teste em `tests/pje-api-domains.test.ts` usando `new PjeApiClient({ fetchFn: mock })`.

### B. Adicionar ou alterar uma Regra de Petição (Bloco 3)
1. Escolha o arquivo do grupo correspondente em `src/robo/peticao/catalogo/`:
   - `grupo-apagar.ts` (precedência absoluta + Grupo 1 Apagar)
   - `grupo-pericias.ts` (Grupo 2 Perícias)
   - `grupo-recurso.ts` (Grupo 3 Recurso)
   - `grupo-diretos.ts` (Grupo 4 Diretos)
   - `grupo-analise.ts` (Grupo 5 Padrão Análise)
2. **Regras obrigatórias do catálogo:**
   - Toda regra deve ter `id` único e **`tooltip` claro (>10 caracteres)** explicando gatilho e ação (validado em `tests/robo-regras.test.ts` e `tests/architecture-invariants.test.ts`).
   - Se adicionar/remover uma regra do catálogo padrão, atualize a contagem esperada no teste golden (`tests/architecture-invariants.test.ts`).
   - Se a mudança precisar atualizar usuários que já têm regras salvas no `localStorage`, adicione uma migração *one-shot* em `src/robo/peticao/executor/storage-migracoes.ts` com chave única `CHAVE_MIG_*_V1`.
   - Se a regra se beneficiar de roteamento prioritário pela descrição da petição, revise os núcleos em `src/robo/peticao/roteador-descricao.ts`.
3. Cubra os cenários positivos e negativos (falsos positivos!) em `tests/robo-regras.test.ts`.

### C. Adicionar uma Nova Ação (Bloco 1 — Ações +PJe)
1. Se envolver novo endpoint, siga o item **A** acima.
2. Para agrupar botões visualmente em uma aba grande (`Despacho`, `GIGS`), insira um divisor nomeado:
   ```ts
   { tipo: 'divisor', id: 'div_pericia', rotulo: 'Perícia & Laudo', fase: 'conhecimento' }
   ```
3. Valide payload e tratamento de erro em `tests/`.

### D. Adicionar um Novo Módulo Maior (Bloco 2 — Módulos)
1. Crie uma pasta isolada em `src/modules/<nome-modulo>/` (se tiver UI + API + tipos, separe em `tipos.ts`, `api.ts`, `modal.ts`, `index.ts` para manter zero ciclos).
2. Registre o módulo uma única vez em `src/app/registrar-modulos.ts` via `moduleRegistry.registrar(...)`.
   - Ele passa a aparecer automaticamente na aba **Módulos**, na **Busca Global (`Ctrl+K`)** e como ação selecionável no **Robô**.
3. Não injete botões flutuantes soltos no DOM do PJe sem necessidade real; quando precisar observar mutações Angular/Material, use `observarMutacoesDebounced()` de `@/core/dom/helpers` e desconecte ao sair da rota no `src/app/spa-monitor.ts`.

### E. Otimizar UI / CSS / HTML Inline
- O plugin [`scripts/vite-inline-minify.ts`](scripts/vite-inline-minify.ts) minifica automaticamente CSS e HTML em template literals durante `vite build`.
- Sempre proteja strings interpoladas com `escapeHtml()` (`@/core/utils/formatacao`).
- Se adicionar novos padrões ao minificador, adicione casos de regressão em `tests/inline-minify.test.ts`.

---

## 4. Sanitização LGPD e Segurança

O CI (`.github/workflows/ci.yml`) bloqueia automaticamente qualquer PR que contenha número de processo real em `tests/` ou `docs/`. Sempre substitua por:
- Processo: `0000001-00.2025.5.02.0001` ou `0000002-00.2025.5.02.0001`
- IDs: `123456`, `654321`
- CPF/CNPJ: `000.000.000-00` / `00.000.000/0001-00`
- Nomes: `Parte Autora Exemplo`, `Empresa Ré Ltda`, `Perito Exemplo`
- Tokens: `token-ficticio`

Detalhes completos em [docs/TESTING_AND_FIXTURES.md](docs/TESTING_AND_FIXTURES.md).

---

## 5. Checklist de PR e Publicação de Release

### Antes de abrir Pull Request
- [ ] `npm run check` passando 100% (`tsc --noEmit` + `vitest run` + `vite build`).
- [ ] Zero arquivos de `dist/`, `.scratch/` ou `.har` no diff.
- [ ] Zero dados reais de processos/partes (LGPD).
- [ ] Mensagem de commit clara no padrão Conventional Commits (`feat(...)`, `fix(...)`, `refactor(...)`, `docs(...)`, `perf(...)`).
- [ ] Se o patch trouxe melhoria de domínio/regras reaproveitável no `pjeplus` (Python/Playwright), registre uma entrada curta em [docs/SYNC_PW_BACKLOG.md](docs/SYNC_PW_BACKLOG.md).

### Publicação de Release (Mantenedores)
1. Atualize `"version"` em `package.json` e `package-lock.json` (SemVer: `patch` para correções/regras, `minor` para novas features/arquitetura).
2. Rode `npm run check`.
3. Faça commit e push em `main`:
   ```bash
   git push origin main
   ```
4. Crie e envie a tag correspondente — o GitHub Actions (`.github/workflows/release.yml`) gera e publica automaticamente `robopje.user.js` e `robopje.meta.js` em **GitHub Releases**:
   ```bash
   git tag v2.x.y
   git push origin v2.x.y
   ```

---

## 6. Troubleshooting Rápido

- **Erro `esbuild` / acesso negado em `%TEMP%` no Windows:** redirecione `TEMP` e `TMP` para `.scratch\tmp` antes de rodar `npm run check`.
- **Conflito de cache do `vite-plugin-monkey`:** limpe `node_modules/.vite` e rode `npm run build`.
- **Teste `tests/spa-monitor.test.ts` falhando após importar algo novo em `spa-monitor.ts`:** lembre que o teste faz `vi.mock('@/robo', ...)` parcial; importe utilitários específicos direto do submódulo ou atualize o mock do teste.
