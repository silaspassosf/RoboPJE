# Testes Sem Login Real no PJe (Vitest + Fixtures Sanitizadas)

## 1. Pirâmide de Testes

| Camada | Ferramenta | Tempo | Precisa de login no PJe? | O que testa |
|---|---|---|---|---|
| **1. Unitário & Contrato API** (~90%) | `Vitest` + `fetchFn` mock / JSON fixtures | ~1–2s | **Não** | Payloads REST, XSRF, 204/409, regras de Robô/Triagem/Petição/Domicílio, regex Alvará/HCalc |
| **2. UI em Shadow DOM** (~7%) | `Vitest` + `happy-dom` | ~1–2s | **Não** | Renderização do modal 3 blocos, divisores, filtro por fase, busca `Ctrl+K`, eventos |
| **3. Smoke / Probe real** (~3%) | `npm run dev` (HMR no Tampermonkey) ou Playwright local | Sob demanda | Sim (sessão local) | Descobrir novos endpoints ou validar após atualização de versão do PJe |

---

## 2. Como Escrever um Teste de Endpoint PJe

Todos os módulos em `src/pje-api/` aceitam `client: PjeApiClient` como último parâmetro. Basta passar um `fetchFn` fake:

```ts
import { PjeApiClient } from '@/core/http/pje-client';
import { criarPostit } from '@/pje-api/gigs';

const client = new PjeApiClient({
  baseUrl: 'https://pje.trt2.jus.br',
  fetchFn: vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200 })) as unknown as typeof fetch,
  getCookieString: () => 'Xsrf-Token=token-ficticio',
});

const out = await criarPostit({ idProcesso: 123456, titulo: 'Teste', texto: 'OK' }, client);
```

---

## 3. Regra Obrigatória de Sanitização (LGPD / Sigilo)

**NUNCA** commite arquivos `.har`, dumps HTML ou fixtures JSON contendo dados reais de processos ou partes!

Antes de salvar qualquer fixture em `tests/fixtures/`, substitua obrigatoriamente:
- Números de processo → `0000001-00.2025.5.02.0001` ou `0000002-00.2025.5.02.0001`
- IDs internos de processo → `123456`, `654321`
- CPFs / CNPJs → `000.000.000-00` / `00.000.000/0001-00`
- Nomes de reclamantes, reclamadas, advogados, peritos e magistrados → `Parte Autora Exemplo`, `Empresa Ré Ltda`, `Advogado Exemplo`
- Tokens de sessão / cookies (`JSESSIONID`, `Xsrf-Token`, `Authorization`) → `token-ficticio`

O CI (`.github/workflows/ci.yml`) bloqueia automaticamente PRs com padrão de número de processo real em `tests/` ou `docs/`.
