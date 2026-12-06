# Guia de Contribuição — RoboPJE

Qualquer pessoa pode contribuir neste repositório **sem precisar de Python** e **sem ter acesso ao repositório PJePlus**.

---

## 1. Setup Rápido

```bash
npm install
npm run check   # roda typecheck + testes + build
npm run dev     # desenvolvimento com HMR no Tampermonkey
```

---

## 2. Como Adicionar uma Nova Ação (Bloco 1 — Ações +PJe)

1. Se envolver um novo endpoint REST, adicione a função pura e tipada em `src/pje-api/<dominio>.ts` recebendo `client: PjeApiClient = pjeClientPadrao`.
2. Nunca acesse `document` ou `window` dentro de `src/pje-api/`.
3. Para agrupar botões visualmente em uma aba grande (`Despacho`, `GIGS`), insira um divisor nomeado:
   ```ts
   { tipo: 'divisor', id: 'div_pericia', rotulo: 'Perícia & Laudo', fase: 'conhecimento' }
   ```
4. Escreva um teste em `tests/` validando o payload enviado e o tratamento de erro.

---

## 3. Como Adicionar um Novo Módulo Maior (Bloco 2 — Módulos)

1. Crie uma pasta isolada em `src/modules/<nome-modulo>/`.
2. Registre o módulo uma única vez no `moduleRegistry` (`src/core/registry/modules.ts`):
   ```ts
   moduleRegistry.registrar({
     id: 'meu_modulo',
     bloco: 'modulo',
     nome: 'Meu Módulo',
     icone: '🛠️',
     descricao: 'Descrição curta exibida no card.',
     cor: '#0f766e',
     tags: ['palavra-chave-busca'],
     executar: async (ctx) => { /* ... */ },
   });
   ```
3. Ele passa a aparecer automaticamente na aba **Módulos**, na **Busca Global (`Ctrl+K`)** e como passo selecionável no **Robô**.
4. **Não injete botões flutuantes soltos no DOM do PJe** sem necessidade estrita.

---

## 4. Como Adicionar uma Nova Regra no Robô (Bloco 3)

1. Mantenha a regra como **função pura** em `src/robo/<rotina>/regras.ts` (recebe dados já lidos da API → devolve decisão estruturada).
2. Teste todos os cenários de borda em `tests/` usando fixtures JSON sanitizadas.

---

## 5. Checklist antes de abrir PR / Release

- [ ] `npm run check` passando 100% (`typecheck` + `vitest` + `vite build`).
- [ ] Nenhum arquivo de `dist/` ou `.har` commitado.
- [ ] Nenhum dado real de processo/parte (CPF, CNPJ, CNJ real, nome) em código, comentários ou fixtures.
- [ ] Para publicar uma nova versão no Tampermonkey dos usuários: atualizar `version` em `package.json`, criar tag `git tag v2.x.y && git push --tags` — o GitHub Actions gera e publica o `robopje.user.js` automaticamente.
