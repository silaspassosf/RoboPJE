# Contrato da Bridge Local Opcional (`127.0.0.1:8765`)

## B.1. Propósito, Arquitetura e Segurança

A bridge (`tools/otp_bridge.py`) é um micro-servidor HTTP **estritamente local** (`ThreadingHTTPServer` em `127.0.0.1:8765`, configurável via `--host` / `--port`) que atua como ponte opcional entre o **Windows Credential Manager (`keyring`) / pasta `~/Downloads`** e os userscripts no navegador:

- **Zero exposição de segredos TOTP:** nunca retorna a chave Base32 do TOTP; devolve apenas o código temporário de 6 dígitos e os segundos restantes da janela de 30s.
- **Execução silenciosa opcional:** suporta `--instalar-startup`, que cria um launcher `.vbs` em `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\PJePlus_OTP_Bridge.vbs` executando `pythonw.exe` sem janela de console. Se a porta já estiver em uso (`EADDRINUSE` / WinError `10048`/`10013`), encerra silenciosamente sem erro.

## B.2. Headers HTTP & CORS

- **Todas as respostas JSON (`GET`):**
  - `Content-Type: application/json; charset=utf-8`
  - `Content-Length: <bytes>`
  - `Access-Control-Allow-Origin: *`
  - `Cache-Control: no-store`
- **Preflight (`OPTIONS *`):**
  - Status: `204 No Content`
  - `Access-Control-Allow-Origin: *`
  - `Access-Control-Allow-Methods: GET, OPTIONS`
  - `Access-Control-Allow-Headers: Content-Type`

## B.3. Catálogo de Rotas

### 1. `GET /health`
Verificação de disponibilidade da bridge.
- **200 OK:** `{"ok": true}`

### 2. `GET /otp/pje` e `GET /otp/sisb`
Gera o código TOTP atual (6 dígitos, janela de 30s) lendo a chave do keyring do sistema operacional.
- **200 OK:**
  ```json
  {
    "ok": true,
    "tipo": "pje",
    "codigo": "123456",
    "restante": 17,
    "origem": "keyring"
  }
  ```
  *(Para `/otp/sisb`, `"tipo": "sisb"`).*
- **404 Not Found** (chave não cadastrada no keyring):
  ```json
  {
    "ok": false,
    "tipo": "pje",
    "erro": "Chave TOTP (PJE) não encontrada no keyring"
  }
  ```

### 3. `GET /cred/sisb-senha`
Retorna a senha de protocolo do SISBAJUD armazenada no keyring (procura a chave `SISB_SENHA` e aliases `PJE_SENHA`, `PJE_PASSWORD`, `BP_PASS`, `SENHA`, `PASSWORD` nos serviços `pjeplus`, `pje`, `sisbajud`, `SISB`).
- **200 OK:**
  ```json
  {
    "ok": true,
    "senha": "<senha_do_keyring>",
    "origem": "keyring"
  }
  ```
- **404 Not Found:**
  ```json
  {
    "ok": false,
    "erro": "Credencial de senha SISBAJUD/PJe não encontrada no keyring"
  }
  ```

### 4. `GET /downloads/pdf?processo={numero_cnj}`
Localiza na pasta `~/Downloads` o arquivo `.pdf` mais recente (entre os 80 mais recentes por `mtime`) cujo nome contenha o número do processo (com ou sem máscara) e retorna seu conteúdo em Base64.
- **Validação de entrada:** exige ao menos 20 dígitos numéricos no parâmetro `processo`.
- **Limite de tamanho:** `30 MB` (`30 * 1024 * 1024` bytes).
- **200 OK (encontrado):**
  ```json
  {
    "ok": true,
    "encontrado": true,
    "arquivo": {
      "nome": "minuta_0000001-00.2025.5.02.0001.pdf",
      "tamanho": 148290,
      "mtime": 1765040000.12,
      "base64": "JVBERi0xLjQK..."
    }
  }
  ```
- **200 OK (não encontrado ou pasta `Downloads` inexistente):**
  ```json
  {"ok": true, "encontrado": false}
  ```
  *(ou `{"ok": true, "encontrado": false, "erro": "Pasta Downloads não encontrada"}`)*.
- **400 Bad Request:** `{"ok": false, "erro": "Informe o número completo do processo (20 dígitos)"}`
- **413 Payload Too Large:** `{"ok": false, "erro": "PDF excede 30 MB"}`
- **500 Internal Server Error:** `{"ok": false, "erro": "<mensagem>"}`

### 5. Qualquer outra rota
- **404 Not Found:** `{"ok": false, "erro": "Rota não encontrada"}`

## B.4. Fallbacks no Navegador (Quando a Bridge está Offline)

A bridge é **100% opcional** — todos os módulos do navegador funcionam sem ela:

| Rota / Recurso | Chamada Preferencial | Timeout | Fallback no Navegador |
|---|---|---|---|
| `/otp/pje` e `/otp/sisb` | `GM_xmlhttpRequest` GET | `1800 ms` | Lê seed Base32 (ou URI `otpauth://`) salva localmente em `GM_getValue` / `localStorage` (`pjeplus_totp_secret_pje` / `pjeplus_totp_secret_sisb`) e calcula TOTP RFC 6238 (HMAC-SHA1, 30s, 6 dígitos) via **Web Crypto API** (`crypto.subtle`). Se não configurada, orienta o usuário a configurar no botão `⚙` ou subir a bridge. |
| `/cred/sisb-senha` | `GM_xmlhttpRequest` GET | `1500 ms` | 1º fallback: `GM_getValue('pjeplus_sisb_senha')`.<br>2º fallback: `window.prompt(...)` pedindo a senha uma única vez e salvando localmente no storage do Tampermonkey. |
| `/downloads/pdf` | `GM_xmlhttpRequest` GET (ou `fetch` + `AbortController`) | `3500 ms` | Se offline, timeout ou `encontrado: false`, abre `<input type="file" accept=".pdf">` para o usuário selecionar manualmente o(s) PDF(s) do computador. |
