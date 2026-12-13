# RoboPJE — INDEX (Mapa Rápido para Novas Sessões)

> Guia de navegação direta do repositório **RoboPJE** (`github.com/silaspassosf/RoboPJE`) para iniciar rapidamente em outro PC ou nova sessão de desenvolvimento/IA.

---

## 1. Checklist de início em novo PC / nova sessão

1. Confirmar repositório e branch: `git branch --show-current` → **`main`**.
2. Instalar dependências (se novo PC): `npm install`.
3. Validar ambiente local: `npm run check` (`tsc --noEmit` + `vitest run` + `vite build`).
   - Se `esbuild` falhar com acesso negado em `%TEMP%`, aponte `TEMP`/`TMP` para `.scratch/tmp`.
4. Para testar ao vivo no navegador com HMR: `npm run dev`.
5. **Publicação obrigatória** após qualquer edição:
   - Bump SemVer estável em `package.json` e `package-lock.json` (ex.: `2.5.0` → `2.5.1`) → `npm run check` → commit (sem `dist/`) → `git push origin main` → `git tag v<versao> && git push origin v<versao>`.

---

## 2. Entrypoint e Camada de Aplicação (`src/main.ts`, `src/app/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/main.ts` | Bootstrap do userscript (`vite-plugin-monkey`), inicialização por host |
| `src/app/host-router.ts` | Roteamento por domínio (PJe-KZ, SISBAJUD, SISCONDJ/SIF, e-CAC/Infojud, Argos, AUD, HCalc) |
| `src/app/registrar-modulos.ts` | Registro central de todos os módulos no Registry |
| `src/app/executor-acoes.ts` | Executor de ações configuráveis/pipelines |
| `src/app/spa-monitor.ts` | Observador de navegação SPA do PJe-KZ |

---

## 3. Núcleo e Infraestrutura (`src/core/`, `src/adapters/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/core/http/pje-client.ts` | Cliente HTTP único com XSRF e sessão do PJe |
| `src/core/http/cep.ts` | Consulta de CEP |
| `src/core/storage/store.ts` | Persistência local (GM storage / fallback) |
| `src/core/gm/sandbox.ts` | Camada de abstração de APIs Tampermonkey (`GM_*`) |
| `src/core/registry/modules.ts` | Registry único de módulos e ações |
| `src/core/config/acoes-schema.ts` | Schema tipado das ações |
| `src/core/config/catalogo-padrao.ts` | Catálogo base seco (estrutura 7 abas + `ferramentas`), persistência local e migração (alimentado por importação JSON do usuário) |
| `src/core/config/importador.ts` | Importação/exportação de configurações |
| `src/core/config/regionais.ts` | Configurações por TRT/regional |
| `src/core/config/vinculos-modulos.ts` | Vínculos entre ações e módulos |
| `src/core/docs/leitor-pdf-doc.ts` | Leitura de PDFs/documentos do processo |
| `src/core/bridge/companion-client.ts` | Cliente opcional da bridge local (`127.0.0.1:8765`, OTP/PDF) |
| `src/core/updater.ts` | Verificação de atualização do userscript |
| `src/core/utils/formatacao.ts` | Formatação de datas, CNJ, valores e textos |
| `src/adapters/dom/pje-refresh.ts` | Quarentena DOM — refresh leve da UI do PJe |

---

## 4. Motor REST PJe-KZ (`src/pje-api/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/pje-api/processo.ts` | Consulta de dados básicos, partes, audiências, timeline e documentos |
| `src/pje-api/gigs.ts` | Criação, leitura e gestão de atividades/comentários GIGS |
| `src/pje-api/despacho.ts` | Minutas, conclusões e despachos via API |
| `src/pje-api/movimentos.ts` | Transição de tarefas/movimentos processuais |
| `src/pje-api/anexar.ts` | Juntada e anexação de documentos |
| `src/pje-api/pec.ts` | Barrel fino de expedição de comunicações/PEC (`src/pje-api/pec/{tipos,destinatarios,ato-agrupado,assinatura,execucao}.ts`) |
| `src/pje-api/assinatura-espera.ts` | Espera/coordenação de assinatura |
| `src/pje-api/pipeline.ts` | Composição sequencial de etapas API |
| `src/pje-api/fechar-aba.ts` | Encerramento seguro de aba após ação |
| `src/pje-api/variados.ts` | Endpoints auxiliares do PJe-KZ |

---

## 5. Módulos de Domínio (`src/modules/`)

| Módulo | Pasta | Arquivos-chave / Função |
|---|---|---|
| **Alvará** | `src/modules/alvara/` | `index.ts`, `dados-processo.ts`, `leitor-decisao.ts`, `minuta.ts`, `siscondj.ts`, `preenchimento-siscondj.ts`, `preenchimento-sif.ts`, `siscon-contas*.ts`, `overlay-painel1.ts`, `dock-painel2.ts` |
| **Argos** | `src/modules/argos/` | `index.ts`, `argos-modals.ts`, `argos-tab-worker.ts`, `poupa-pdf.ts` |
| **Atalhos** | `src/modules/atalhos/` | `index.ts` — atalhos de teclado e produtividade |
| **AUD** | `src/modules/aud/` | `index.ts`, `marcar-modal.ts`, `tempo-real-motor.ts`, `tempo-real-ui.ts`, `tempo-real-editor.ts`, `tempo-real-css.ts`, `ecarta-api.ts`, `detalhe-badge.ts` |
| **Carta** | `src/modules/carta/` | `index.ts` — expedição de cartas |
| **HCalc** | `src/modules/hcalc/` | `index.ts`, `parser.ts`, `pdf-reader.ts`, `prep.ts`, `overlay.ts`, `overlay-css.ts`, `draft-storage.ts`, `minuta-generator.ts`, `timeline-dom.ts` |
| **Infojud / e-CAC** | `src/modules/infojud/` | `index.ts`, `ecac-client.ts`, `ecac-tab-worker.ts`, `infojud-modal.ts`, `minutas-worker.ts`, `decjuiz.ts` |
| **PDF** | `src/modules/pdf/` | `compress.ts` — compressão/manipulação de PDF |
| **Pesquisa F1** | `src/modules/pesquisa-f1/` | `index.ts` — pesquisa rápida |
| **Probe** | `src/modules/probe/` | `index.ts`, `pje-probe-core.ts` — captura/inspeção de chamadas REST |
| **Processo** | `src/modules/processo/` | `index.ts`, `check.ts`, `debito.ts`, `ecarta.ts`, `edital.ts`, `extrator-doc.ts`, `pgto.ts` |
| **Retificar** | `src/modules/retificar/` | `index.ts` — retificação de autuação/dados |
| **SIMBA** | `src/modules/simba/` | `index.ts` — integração SIMBA |
| **SISBAJUD** | `src/modules/sisbajud/` | `index.ts`, `minuta-auto.ts`, `series.ts`, `extrair-pdf.ts`, `requisicao-dados.ts`, `tab-bridge.ts`, `host-ui.ts` |

---

## 6. Rotinas Automáticas (`src/robo/`) e UI (`src/ui/`)

### `src/robo/`
- `src/robo/index.ts`, `src/robo/regras-extras.ts` (`src/robo/regras-extras/{rascunhos,motor,modal-ui}.ts`), `src/robo/ui-helpers.ts` — registro, regras compartilhadas e helpers de UI
- `src/robo/domicilio/` — `rotina.ts`, `regras.ts`, `modal-ui.ts` (Domicílio Eletrônico)
- `src/robo/peticao/` — `coletor-executor.ts`, `limpeza-escaninho.ts`, `regras.ts` (`regras-motor.ts`, `regras-catalogo.ts`), `modal-ui.ts` (Petição)
- `src/robo/triagem/` — `analise.ts`, `coletor-executor.ts`, `modal-ui.ts` (Triagem)

### `src/ui/`
- `modal-shell.ts`, `modal-shell-css.ts`, `modal-shell-palette.ts` — Modal 3 Blocos em Shadow DOM + Command Palette (`Ctrl+K`)
- `dialog-kit.ts`, `modais-operacionais.ts` (`src/ui/modais-operacionais/{shared,anexar-pdf,escolher-destinatarios,ctrl-comunicacao,modo-modelo}.ts`), `modais-operacionais-css.ts`, `toasts-e-progresso.ts` — componentes de diálogo e feedback
- `editor-acoes.ts`, `editor-acao-form.ts`, `importador-modal.ts`, `vinculos-modulo-ui.ts` — UI de configuração

---

## 7. Documentação, Build e Testes

- **[README.md](README.md)** — Instalação, setup rápido, comandos e release
- **[CONTRIBUTING.md](CONTRIBUTING.md)** — Convenções para novos módulos, ações e PRs
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Arquitetura 3 Blocos, Shadow DOM e fronteira API vs DOM
- **[docs/PJE_API_REFERENCE.md](docs/PJE_API_REFERENCE.md)** — Endpoints REST do PJe-KZ e portais
- **[docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md)** — Regras funcionais das rotinas
- **[docs/COMPANION_BRIDGE.md](docs/COMPANION_BRIDGE.md)** — Contrato da bridge local (`127.0.0.1:8765`)
- **[docs/TESTING_AND_FIXTURES.md](docs/TESTING_AND_FIXTURES.md)** — Testes Vitest e sanitização de fixtures
- `vite.config.ts`, `vitest.config.ts`, `tsconfig.json` — configuração de build/testes/TS
- `tests/` — suíte Vitest (fixtures sanitizadas, sem login real)
