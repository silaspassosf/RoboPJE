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

## Desenvolvimento local (sem precisar commitar para testar)

```bash
git clone https://github.com/silaspassosf/RoboPJE.git
cd RoboPJE
npm install
```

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

## Estrutura de Pastas

```text
RoboPJE/
├── src/
│   ├── core/            # Cliente HTTP único (XSRF), storage, config regional e Registry único
│   ├── pje-api/         # Motor 100% REST (gigs, despacho, movimentos, anexar, pec, variados)
│   ├── adapters/dom/    # Quarentena DOM (apenas refresh leve, visualizador, assinatura)
│   ├── modules/         # Módulos maiores (Alvará, HCalc, SISBAJUD, Infojud, Argos, AUD...)
│   ├── robo/            # Motor de rotinas automáticas (Petição, Triagem, Domicílio)
│   ├── ui/              # Modal 3 Blocos em Shadow DOM + Command Palette (Ctrl+K)
│   └── main.ts          # Entrypoint do userscript
├── tests/               # Testes unitários/integração Vitest (fixtures sanitizadas)
├── docs/                # Documentação autocontida da API do PJe e regras de negócio
└── .github/workflows/   # CI automático em PRs + Release automático ao criar tag v*
```

---

## Documentação Completa

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Organização dos 3 blocos, Shadow DOM e fronteira API vs DOM
- [docs/PJE_API_REFERENCE.md](docs/PJE_API_REFERENCE.md) — Referência completa da API REST do PJe-KZ e portais
- [docs/BUSINESS_RULES.md](docs/BUSINESS_RULES.md) — Especificação funcional das rotinas e fluxos jurídicos
- [docs/COMPANION_BRIDGE.md](docs/COMPANION_BRIDGE.md) — Contrato opcional da bridge local (`127.0.0.1:8765`) para OTP/PDF
- [docs/TESTING_AND_FIXTURES.md](docs/TESTING_AND_FIXTURES.md) — Como testar sem login real no PJe e sanitizar HARs
- [CONTRIBUTING.md](CONTRIBUTING.md) — Como adicionar novas ações, módulos, regras e abrir PRs
