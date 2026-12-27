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
| Build & Minificação | `vite.config.ts`, `scripts/vite-inline-minify.ts`, `scripts/vite-string-pool.ts` | Bundle single-file via `vite-plugin-monkey` + Terser (`passes: 3`) + minificação segura de CSS/HTML inline + String/Prop/RegExp Pool (`deflate-raw` + `basE91`, 100% CSP-safe, zero `eval`) |

---

## 4. Distribuição & Evolução Dual-Target (Tampermonkey → WXT)

- **Alvo atual:** userscript único `dist/robopje.user.js` + `dist/robopje.meta.js` publicado via GitHub Actions Releases (nunca commitado no Git).
- **Evolução planejada:** como `src/core`, `src/pje-api`, `src/modules`, `src/robo` e `src/ui` são TypeScript puro e agnósticos de `GM_*` fora de `src/core/gm/sandbox.ts`, adicionar um entrypoint WXT permite gerar extensão assinada reutilizando quase 100% do código.
