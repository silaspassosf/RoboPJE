# Arquitetura do RoboPJE

> Para o mapa completo de módulos, contratos detalhados, fluxos e guia "onde mexer", consulte [LLM_ARCHITECTURE_REFERENCE.md](LLM_ARCHITECTURE_REFERENCE.md).

## 1. Princípio Central: API-First com Quarentena DOM

Todo código de comunicação com o PJe vive em `src/pje-api/` e **nunca** importa `src/ui/`, `src/modules/`, `src/robo/` ou `src/app/` (invariante verificado automaticamente em `tests/architecture-invariants.test.ts`). Isso garante:
- Estabilidade frente a mudanças de layout Angular/Material no PJe-KZ;
- Execução da suíte Vitest sem abrir navegador nem logar no PJe;
- Grafo de dependências 100% acíclico (**0 importações circulares** em `src/`).

Interações inevitáveis com o DOM ficam isoladas em `src/adapters/dom/` e em workers pontuais:
1. **Assinatura digital criptográfica (PJeOffice / token A3)**;
2. **Revisão manual em CKEditor** quando o usuário configura `abrirConferencia: 'sim'`;
3. **Refresh parcial leve** (`src/adapters/dom/pje-refresh.ts`) para sincronizar timeline/cabeçalho sem `location.reload()`;
4. **Leitura do documento ativo no visualizador** (Alvará/HCalc);
5. **Portais externos sem API aberta** (formulários SISCONDJ/SIF, telas SISBAJUD, BCB SAJ, SSO OTP).

---

## 2. Organização da Interface: 3 Blocos + Busca Global (`Ctrl+K`)

O modal principal (`src/ui/modal-shell.ts`) roda encapsulado em **Shadow DOM fechado** (`mode: 'closed'`, `#robopje-shadow-host`), impedindo conflitos de estilo e acesso de scripts da página.

1. **Bloco 1 — `⚡ Ações (+PJe)`**: automações isoladas (Despacho, GIGS, Anexar, PEC, Movimentos, Ferramentas), filtráveis por fase processual e organizadas com **divisores nomeados de seção**.
2. **Bloco 2 — `🧩 Módulos`**: workbenches maiores em grid 2 colunas (`Processo`, `Alvará`, `HCalc`, `SISBAJUD`, `Argos`, `Auditoria de Execução`, `AUD`, `Pesquisa F2`, `Probe`), todos registrados em um único `ModuleRegistry` (`src/core/registry/modules.ts`).
3. **Bloco 3 — `🤖 Robô & Rotinas`**: workspace dedicado às rotinas encadeadas (**Petição** com catálogo modular em `catalogo/` e executor em `executor/`, **Triagem** B1–B14, **Domicílio Eletrônico**, **Limpeza de Escaninho** e **Regras Extras**).

---

## 3. Camadas e Contratos

| Camada | Pasta | Regra |
|---|---|---|
| Transporte HTTP único | `src/core/http/pje-client.ts` | Lê `Xsrf-Token`, injeta `X-XSRF-TOKEN` + `X-Grau-Instancia`, aplica same-origin, cache LRU por TTL, coalescência de `GET`s *in-flight* e invalidação automática em mutações |
| Persistência | `src/core/storage/store.ts` | `storage` (`GM_*` + fallback `localStorage`) e `secureStorage` (fail-closed sem `GM_*`) |
| Utilitários únicos | `src/core/utils/formatacao.ts`, `src/core/dom/helpers.ts` | Normalização, escape HTML, moeda BR, `injetarEstiloUnico` e `observarMutacoesDebounced` |
| Config & Registry | `src/core/config/`, `src/core/registry/modules.ts` | Schemas, resolução flexível de ações, regionais, estado de rotinas e Registry único |
| Domínios REST | `src/pje-api/` | Recebem `client: PjeApiClient` por injeção de dependência (`despacho/`, `pec/`, `variados/`, `audiencias`, `movimentos*`, `gigs`, `pericias`, `acordo`, `anexar`, `processo`, `pipeline`) |
| Build & Minificação | `vite.config.ts`, `scripts/vite-inline-minify.ts`, `scripts/vite-string-pool.ts` | Bundle single-file via `vite-plugin-monkey` + Terser (`passes: 3`) + minificação segura de CSS/HTML inline + String-Pool calibrado (Perfil B: strings/templates `>= 24` chars, sem prop/regex pooling, `deflate-raw` + `basE91`, 100% CSP-safe, zero `eval`) |

---

## 4. Performance em Runtime & Decisão sobre Code-Splitting (Fase 2)

Benchmark real (Firefox Developer Edition `153.0` headless via WebDriver BiDi, média de 5 reloads, modo 100% somente-leitura):

| Cenário | `v2.6.1` (Decode / Boot / Total) | Pós-Fase 1 (Decode / Boot / Total) | Observers `body+subtree` | Shadow DOM no boot |
|---|---:|---:|---:|---:|
| PJe-KZ `/escaninho/peticoes-juntadas` | `19,4 / 6,2 / 25,6 ms` | **`11,6 / 2,2 / 13,8 ms`** (−46,1%) | `2 → 1` | `42 → 9` |
| PJe-KZ `/detalhe` | `15,0 / 5,8 / 20,8 ms` | **`10,4 / 3,8 / 14,2 ms`** (−31,7%) | `2 → 0` | `42 → 9` (hidrata em `5 ms`) |
| AUD `/aud/#/pauta` | `14,2 / 14,0 / 28,2 ms` | **`10,8 / 11,4 / 22,2 ms`** (−21,3%) | `0 → 0` | N/A |

- **Complementar V8 (Node `v26.7.0`, 10 iterações):** parse `2,31 → 1,94 ms`, decode `Q` `15,55 → 10,6 ms` (−31,8%), entradas `8.463 → 4.020` (−52,5%), heap delta do pool `5,51 → 5,03 MB` (−8,7%).
- **Bundle final:** `1.324,81 kB` (`1.293,76 KiB`) — ainda `-259,9 kB` vs Terser puro (`1.590,69 kB`) e `-331,8 kB` vs `v2.5.130` (`1.656,63 kB`), com **zero** indirections `obj[Q[i]]` ou wrappers regex.
- **Decisão técnica sobre a Fase 2 (Code-Splitting):** **NÃO aplicada nesta rodada.** O tempo total de execução síncrona (decode + boot) pós-Fase 1 ficou entre `13,8 ms` e `22,2 ms` (muito abaixo do gatilho de `60 ms` da SPEC) e o delta de heap do pool em `5,03 MB` (abaixo de `25 MB`). Além disso, manter o userscript em arquivo único preserva manutenção trivial (release única, zero risco de falha de rede/cache por chunk e zero complexidade extra para contribuidores).

---

## 5. Distribuição & Evolução Dual-Target (Tampermonkey → WXT)

- **Alvo atual:** userscript único `dist/robopje.user.js` + `dist/robopje.meta.js` publicado via GitHub Actions Releases (nunca commitado no Git).
- **Evolução planejada:** como `src/core`, `src/pje-api`, `src/modules`, `src/robo` e `src/ui` são TypeScript puro e agnósticos de `GM_*` fora de `src/core/gm/sandbox.ts`, adicionar um entrypoint WXT permite gerar extensão assinada reutilizando quase 100% do código.
