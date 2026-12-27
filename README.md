# RoboPJE

Automação **API-first** para **PJe-KZ** (Justiça do Trabalho, multi-TRT) e portais integrados (**SISCONDJ/SIF**, **SISBAJUD**, **Infojud/e-CAC**, **Argos**, **AUD**, **SIMBA/BCB**, **e-Carta**, **HCalc**), escrita em **TypeScript strict + Vite + `vite-plugin-monkey` + Vitest**.

> **100% independente de Python:** qualquer pessoa pode clonar, editar, testar, validar invariantes arquiteturais e gerar o userscript usando apenas **Node.js 20+**.

---

## Principais Características

- **Arquitetura API-First com Quarentena DOM:** comunicação direta com as APIs REST do PJe-KZ via `PjeApiClient` único (`X-XSRF-TOKEN`, `X-Grau-Instancia`, cache LRU + coalescência automática de `GET`s *in-flight*, proteção *same-origin*).
- **Interface isolada em Shadow DOM (`mode: 'closed'`):** Modal em **3 Blocos** + **Command Palette (`Ctrl+K`)**, sem conflitos com o CSS do Angular Material do PJe:
  1. **Bloco 1 — `⚡ Ações (+PJe)`**: automações isoladas (Despacho, GIGS, Anexar, PEC, Movimentos, Ferramentas), filtráveis por fase processual.
  2. **Bloco 2 — `🧩 Módulos`**: workbenches completos (Processo/Check, Alvará, HCalc, Argos, Auditoria de Execução, SISBAJUD, AUD, Infojud, SIMBA, Retificar, Pesquisa F2, Probe).
  3. **Bloco 3 — `🤖 Robô & Rotinas`**: rotinas automáticas orientadas a regras (**Petição** com 141 regras, roteador semântico por descrição e motor unificado de contexto/quórum; **Triagem** B1–B14; **Domicílio Eletrônico**; **Limpeza de Escaninho**; **Regras Extras**).
- **Zero dependências runtime & boot ultra-leve (Fase 1):** empacotado em um único `robopje.user.js` (~1,32 MB) com **Terser (`passes: 3`)**, minificador seguro de **CSS e HTML inline** (`scripts/vite-inline-minify.ts`), **String-Pool calibrado (Perfil B: strings/templates `>= 24` chars, sem indirection de props/regex, `deflate-raw` + `basE91`, 100% CSP-safe)**, inicialização **lazy** de catálogos/presets pesados, **hidratação lazy** do Modal 3 Blocos (`9` nós Shadow DOM no boot) e **`MutationObserver`s escopados por rota** (`13,8–14,2 ms` totais de decode+boot no PJe-KZ, `0` observers em `document.body` em `/detalhe`).
- **Qualidade travada no CI:** **zero importações circulares**, fronteiras de camada verificadas por teste (`tests/architecture-invariants.test.ts`), hardening de segurança (`tests/security-hardening.test.ts`) e bloqueio automático contra dados reais de processos (LGPD).

---

## Instalação (Usuário Final)

1. Instale a extensão [Tampermonkey](https://www.tampermonkey.net/) (ou Violentmonkey) no Firefox, Chrome ou Edge.
2. Abra o link da última release:
   `https://github.com/silaspassosf/RoboPJE/releases/latest/download/robopje.user.js`
3. Clique em **Instalar**. As atualizações futuras ocorrem automaticamente via `@updateURL` (ou pelo botão **Atualizar** no cabeçalho do modal).

---

## Setup Rápido para Desenvolvimento

### Pré-requisitos
- **Node.js v20+** (com `npm`)
- **Git**
- Navegador com **Tampermonkey** (opcional, apenas para testar ao vivo com HMR)

```bash
git clone https://github.com/silaspassosf/RoboPJE.git
cd RoboPJE
npm install
npm run check
```

> **Windows (`esbuild` / `%TEMP%`):** se `npm run check` ou `vite build` falhar com acesso negado em `%TEMP%`:
> ```powershell
> New-Item -ItemType Directory -Force .scratch\tmp | Out-Null
> $env:TEMP = (Resolve-Path .scratch\tmp).Path
> $env:TMP  = $env:TEMP
> npm run check
> ```

### Comandos Disponíveis

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe servidor local com **HMR**: o Tampermonkey carrega direto do `localhost` e recarrega ao salvar |
| `npm test` | Roda toda a suíte **Vitest** (`happy-dom`, zero navegador, zero login PJe) |
| `npm run test:watch` | Executa testes continuamente enquanto você edita |
| `npm run typecheck` | Valida tipagem estrita (`tsc --noEmit` com `noUnusedLocals` e `noUncheckedIndexedAccess`) |
| `npm run build` | Executa `typecheck` + gera `dist/robopje.user.js` e `dist/robopje.meta.js` (nunca commitados) |
| `npm run check` | Pipeline completo igual ao CI: `typecheck` + `test` + `build:bundle` |

---

## Como Lançar Patches e Releases

Qualquer pessoa pode abrir PRs ou publicar patches seguindo [CONTRIBUTING.md](CONTRIBUTING.md):

1. Leia o mapa de camadas em **[docs/LLM_ARCHITECTURE_REFERENCE.md](docs/LLM_ARCHITECTURE_REFERENCE.md)** (útil tanto para humanos quanto para LLMs) ou **[INDEX.md](INDEX.md)**.
2. Implemente sua alteração + testes unitários com fixtures sanitizadas (sem dados reais).
3. Rode `npm run check` e garanta 100% verde (inclusive `tests/architecture-invariants.test.ts`).
4. **Para publicar uma release oficial:**
   ```bash
   # 1. Atualize "version" em package.json e package-lock.json (SemVer, ex.: 2.6.0 -> 2.6.1)
   # 2. Valide localmente:
   npm run check
   # 3. Commit e push na main (sem dist/ ou .scratch/):
   git push origin main
   # 4. Crie e envie a tag para disparar .github/workflows/release.yml:
   git tag v<versao>
   git push origin v<versao>
   ```

---

## Estrutura de Pastas

```text
RoboPJE/
├── src/
│   ├── main.ts                 # Bootstrap do userscript (@run-at document-idle)
│   ├── app/                    # Orquestração (host-router, spa-monitor, executor-acoes, registrar-modulos, robo-bridge)
│   ├── core/                   # Infra pura (PjeApiClient LRU+coalescing, storage, gm/sandbox, config, utils, dom/helpers, registry, updater)
│   ├── pje-api/                # Camada 100% REST (processo, audiencias, despacho/, gigs, movimentos, pec/, pericias, acordo, anexar, variados/, pipeline)
│   ├── adapters/dom/           # Quarentena DOM (refresh parcial leve e botão atualizar tarefa)
│   ├── modules/                # Módulos de domínio (alvara, argos, aud, auditoria-execucao, hcalc, infojud, processo, sisbajud...)
│   ├── robo/                   # Rotinas automáticas (peticao/{catalogo,executor}, triagem, domicilio, mandado, shared, regras-extras)
│   └── ui/                     # Modal 3 Blocos em Shadow DOM closed, editores, modais operacionais, toasts e Ctrl+K
├── scripts/
│   ├── vite-inline-minify.ts   # Plugin Vite de minificação segura de CSS e HTML inline
│   └── vite-string-pool.ts     # Plugin Vite de String/Prop/RegExp Pool (deflate-raw + basE91, 100% CSP-safe)
├── tests/                      # Suíte Vitest (contratos API, regras, UI, segurança, invariantes arquiteturais)
├── docs/                       # Documentação técnica autocontida
└── .github/workflows/          # CI em PR/push + Release automático ao criar tag v*
```

---

## Mapa da Documentação

| Documento | Para quem / Quando usar |
|---|---|
| **[docs/LLM_ARCHITECTURE_REFERENCE.md](docs/LLM_ARCHITECTURE_REFERENCE.md)** | Referência estrutural completa para LLMs e novos contribuidores entenderem todo o escopo rapidamente |
| **[AGENTS.md](AGENTS.md)** | Regras curtas e invariantes obrigatórios para sessões assistidas por agentes IA |
| **[CONTRIBUTING.md](CONTRIBUTING.md)** | Guia passo a passo para criar patches, novas regras, módulos, endpoints e releases |
| **[INDEX.md](INDEX.md)** | Mapa tabular de arquivos, domínios REST e checklist de sessão |
| **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** | Princípio API-first, Shadow DOM, 3 Blocos e evolução dual-target |
| **[docs/PJE_API_REFERENCE.md](docs/PJE_API_REFERENCE.md)** | Referência dos endpoints REST do PJe-KZ e portais externos |
| **[docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md)** | Especificação funcional das rotinas e fluxos jurídicos |
| **[docs/TESTING_AND_FIXTURES.md](docs/TESTING_AND_FIXTURES.md)** | Como testar sem login PJe e regras LGPD de sanitização de fixtures |
| **[docs/COMPANION_BRIDGE.md](docs/COMPANION_BRIDGE.md)** | Contrato opcional da bridge local (`127.0.0.1:8765`) para OTP/PDF |
| **[docs/SYNC_PW_BACKLOG.md](docs/SYNC_PW_BACKLOG.md)** | Registro conciso das melhorias do RoboPJE para futura transposição ao PW (`pjeplus`) |
