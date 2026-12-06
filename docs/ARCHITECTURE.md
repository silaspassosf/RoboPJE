# Arquitetura do RoboPJE

## 1. Princípio Central: API-First com Quarentena DOM

Todo código de negócio e de comunicação com o PJe vive em `src/pje-api/` e **nunca** pode acessar `document` ou `window`. Isso garante:
- Estabilidade frente a mudanças de layout Angular/Material no PJe-KZ;
- Execução de 90% dos testes via **Vitest** em ~1 segundo sem abrir navegador nem logar no PJe.

Interações inevitáveis com o DOM ficam isoladas em `src/adapters/dom/`:
1. **Assinatura digital criptográfica (PJeOffice / token A3)**;
2. **Revisão manual em CKEditor** quando o usuário configura `abrirConferencia: 'sim'`;
3. **Refresh parcial leve** (`src/adapters/dom/pje-refresh.ts`) para sincronizar timeline/cabeçalho sem `location.reload()`;
4. **Leitura do documento ativo no visualizador** (Alvará/HCalc);
5. **Portais externos sem API aberta** (formulários SISCONDJ/SIF, telas SISBAJUD, BCB SAJ, SSO OTP).

---

## 2. Organização da Interface: 3 Blocos + Busca Global (`Ctrl+K`)

O modal principal (`src/ui/modal-shell.ts`) roda encapsulado em **Shadow DOM** (`#robopje-shadow-host`), impedindo conflitos com o CSS do Angular Material do PJe.

1. **Bloco 1 — `⚡ Ações (+PJe)`**: automações isoladas (Despacho, GIGS, Anexar, PEC, Movimentos, Ferramentas), filtráveis por fase processual e organizadas com **divisores nomeados de seção** (`{ tipo: 'divisor', rotulo: '...' }`).
2. **Bloco 2 — `🧩 Módulos`**: workbenches maiores em grid 2 colunas (`Alvará` unificado com Elaborar + Saldo, `HCalc`, `SISBAJUD`, `Argos`, `Infojud`, `AUD`, `Retificar Autuação`, etc.), todos registrados em um único `ModuleRegistry` (`src/core/registry/modules.ts`).
3. **Bloco 3 — `🤖 Robô & Rotinas`**: workspace dedicado às rotinas encadeadas (`Petição`, `Triagem`, `Domicílio Eletrônico`) e regras customizadas.

---

## 3. Camadas e Contratos

| Camada | Pasta | Regra |
|---|---|---|
| Transporte HTTP único | `src/core/http/pje-client.ts` | Única responsável por ler `Xsrf-Token`, injetar `X-XSRF-TOKEN` + `X-Grau-Instancia`, tratar `204` e lançar `PjeHttpError` |
| Persistência | `src/core/storage/store.ts` | Abstração sobre `GM_*` com fallback para `localStorage` (pronta para troca futura por `browser.storage.local` em extensão WXT) |
| Config regional | `src/core/config/regionais.ts` | Remove hardcodes de TRT-2 e nomes pessoais |
| Registry único | `src/core/registry/modules.ts` | Única fonte da verdade alimentando o Modal, a Busca Global e o Robô |
| Domínios REST | `src/pje-api/*.ts` | Recebem `client: PjeApiClient` por injeção de dependência (100% testáveis) |

---

## 4. Distribuição & Futuro Dual-Target (Tampermonkey → WXT)

- **Alvo atual:** userscript único `dist/robopje.user.js` gerado pelo Vite (`vite-plugin-monkey`) e publicado via GitHub Actions Releases (nunca commitado no Git).
- **Evolução planejada:** como `src/core`, `src/pje-api`, `src/modules`, `src/robo` e `src/ui` são TypeScript puro e agnósticos de `GM_*`, adicionar um entrypoint WXT no futuro permite gerar `.xpi` assinado para Firefox (unlisted AMO + `updates.json`) reutilizando 95% do código.
