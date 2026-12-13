# RoboPJE

Automação **API-first** para **PJe-KZ** (e portais integrados: SISCONDJ/SIF, SISBAJUD, Infojud/e-CAC, Argos, AUD, HCalc), escrita em **TypeScript + Vite + `vite-plugin-monkey` + Vitest**.

> Este repositório é **100% independente de Python**. Qualquer pessoa pode clonar, editar, testar e gerar o userscript usando apenas Node.js (v20+).

---

## Instalação (usuário final no Tampermonkey)

1. Instale a extensão [Tampermonkey](https://www.tampermonkey.net/) (ou Violentmonkey) no Firefox ou Chrome/Edge.
2. Abra o link da última release:
   `https://github.com/silaspassosf/RoboPJE/releases/latest/download/robopje.user.js`
3. Clique em **Instalar**. As atualizações futuras acontecem automaticamente via `@updateURL`.

---

## Setup rápido em um PC novo

### Pré-requisitos
- **Node.js v20+** (com `npm`)
- **Git**
- Navegador com **Tampermonkey** (ou Violentmonkey) para testar ao vivo

```powershell
git clone https://github.com/silaspassosf/RoboPJE.git
cd RoboPJE
npm install
npm run check
```

> **Dica Windows (`esbuild` / `%TEMP%`):** se `npm run check` ou `vite build` falhar com erro de acesso negado em `%TEMP%`, redirecione temporariamente `TEMP` e `TMP` para a pasta local:
> ```powershell
> New-Item -ItemType Directory -Force .scratch\tmp | Out-Null
> $env:TEMP = (Resolve-Path .scratch\tmp).Path
> $env:TMP  = $env:TEMP
> npm run check
> ```

### Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Sobe servidor local com **HMR**: o Tampermonkey carrega direto do seu `localhost` e recarrega instantaneamente ao salvar arquivos |
| `npm test` | Roda a suíte **Vitest** (~1–2s, zero navegador, zero login PJe) |
| `npm run test:watch` | Roda testes continuamente enquanto você edita |
| `npm run typecheck` | Valida todos os tipos TypeScript (`tsc --noEmit`) |
| `npm run build` | Gera `dist/robopje.user.js` e `dist/robopje.meta.js` (nunca commitados no Git) |
| `npm run check` | Executa `typecheck` + `test` + `build` (igual ao CI) |

---

## Fluxo de publicação (Release automático)

1. Atualize `"version"` em `package.json` e `package-lock.json` seguindo SemVer estável (ex.: `2.5.0` → `2.5.1`).
2. Valide localmente com `npm run check`.
3. Faça commit e push em `main` (sem incluir `dist/` ou `.scratch/`):
   ```powershell
   git push origin main
   ```
4. Crie e envie a tag correspondente para disparar o GitHub Actions (`release.yml`) e publicar `robopje.user.js`:
   ```powershell
   git tag v<versao>
   git push origin v<versao>
   ```

---

## Estrutura de Pastas

```text
RoboPJE/
├── src/
│   ├── app/             # Orquestração da app (host-router, executor-acoes, registrar-modulos, spa-monitor)
│   ├── core/            # Cliente HTTP único (XSRF), storage, config/catálogo, PDF, bridge e Registry
│   ├── pje-api/         # Motor 100% REST (gigs, despacho, movimentos, anexar, pec, pipeline, variados)
│   ├── adapters/dom/    # Quarentena DOM (apenas refresh leve, visualizador, assinatura)
│   ├── modules/         # Módulos de domínio (Alvará, Argos, AUD, HCalc, Infojud, Processo, SISBAJUD...)
│   ├── robo/            # Motor de rotinas automáticas (Petição, Triagem, Domicílio)
│   ├── ui/              # Modal 3 Blocos em Shadow DOM, editores, toasts e Command Palette (Ctrl+K)
│   └── main.ts          # Entrypoint do userscript
├── tests/               # Testes unitários/integração Vitest (fixtures sanitizadas)
├── docs/                # Documentação autocontida da API do PJe e regras de negócio
└── .github/workflows/   # CI automático em PRs + Release automático ao criar tag v*
```

---

## Documentação Completa

- **[INDEX.md](INDEX.md)** — Mapa completo de arquivos, módulos, APIs e checklist para novas sessões
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Organização dos 3 blocos, Shadow DOM e fronteira API vs DOM
- [docs/PJE_API_REFERENCE.md](docs/PJE_API_REFERENCE.md) — Referência completa da API REST do PJe-KZ e portais
- [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) — Especificação funcional das rotinas e fluxos jurídicos
- [docs/COMPANION_BRIDGE.md](docs/COMPANION_BRIDGE.md) — Contrato opcional da bridge local (`127.0.0.1:8765`) para OTP/PDF
- [docs/TESTING_AND_FIXTURES.md](docs/TESTING_AND_FIXTURES.md) — Como testar sem login real no PJe e sanitizar HARs
- [CONTRIBUTING.md](CONTRIBUTING.md) — Como adicionar novas ações, módulos, regras e abrir PRs
