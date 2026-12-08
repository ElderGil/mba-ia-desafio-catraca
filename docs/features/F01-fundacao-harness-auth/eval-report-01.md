# Relatório de Avaliação Independente — F01 (Rodada 01)

- **Feature:** `F01` — Fundação, Harness, Autenticação & Seed
- **Data (UTC):** `2026-12-08T23:55:21Z`
- **Commit avaliado:** `0c61df28e9b9911977b72152d790333e654075fb`
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F01-01` | Subida limpa com seed (`./scripts/up.sh`, `/api/health`, `/`) | **APROVADO** |
| `C-F01-02` | Seed idempotente e contas padrão (`org-a`, `org-b`, `participante`) | **APROVADO** |
| `C-F01-03` | Derrubar (`./scripts/down.sh`) e subir novamente (`./scripts/up.sh`) com seed íntegra | **APROVADO** |
| `C-F01-04` | Gates isolados (`./scripts/gates.sh`) sem afetar stack principal nem deixar containers residuais | **APROVADO** |
| `C-F01-05` | Autocadastro de participante e isolamento de área de organizador (`R13`) | **APROVADO** |
| `C-F01-06` | Middleware `X-Api-Key` (`buildRequirePartnerApiKey`) retornando `401 {"error":"unauthorized"}` | **APROVADO** |

---

## Pré-verificação de Git

**Comando:**
```bash
git rev-parse HEAD && git status --short
```

**Saída observada (exit 0):**
```text
0c61df28e9b9911977b72152d790333e654075fb
```
Árvore de trabalho confirmada limpa no commit esperado.

---

## Evidências detalhadas por item

### `C-F01-01` — Subida limpa com seed

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
./scripts/up.sh
curl -sS -i http://localhost:3000/api/health
curl -sS -i http://localhost:3000/
```

**Saída observada:**
- `./scripts/up.sh` concluiu com **exit code `0`**, construindo as imagens `catraca-api` e `catraca-web`, subindo `catraca-postgres-1`, `catraca-api-1` e `catraca-web-1` (todos `Healthy`), e imprimindo o sumário esperado:
```text
[up] Aguardando verificação final de saúde em http://localhost:3000/api/health...

Catraca no ar:
  Produto ($WEB):     http://localhost:3000
  API parceiro ($API): http://localhost:3000
  Chave parceiro:     catraca-partner-dev-key-2026
  Organizador A:      org-a@catraca.dev / OrgA@1234
  Organizador B:      org-b@catraca.dev / OrgB@1234
  Participante seed:  participante@catraca.dev / Part@1234
```
- `GET http://localhost:3000/api/health` → **HTTP `200 OK`**:
```json
{"status":"ok","db":"ok"}
```
- `GET http://localhost:3000/` → **HTTP `200 OK`** (`Content-Type: text/html`), retornando o HTML da SPA React (`<title>Catraca — Ingressos para eventos pequenos</title>` e `<div id="root"></div>`).

---

### `C-F01-02` — Seed idempotente e contas padrão

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"org-a@catraca.dev","password":"OrgA@1234"}'
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"org-b@catraca.dev","password":"OrgB@1234"}'
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"participante@catraca.dev","password":"Part@1234"}'
```

**Saída observada:**
- `org-a@catraca.dev` → **HTTP `200`**:
```json
{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.dev","role":"organizer"}}
```
- `org-b@catraca.dev` → **HTTP `200`**:
```json
{"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.dev","role":"organizer"}}
```
- `participante@catraca.dev` → **HTTP `200`**:
```json
{"user":{"id":"usr_part_1","name":"Participante Seed","email":"participante@catraca.dev","role":"participant"}}
```

---

### `C-F01-03` — Derrubar e subir de novo

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
./scripts/down.sh
docker ps --filter name=catraca
curl -sS -m 5 http://localhost:3000/api/health; echo "CURL_EXIT:$?"
./scripts/up.sh
# Revalidação dos 3 logins da seed via POST /api/auth/login
```

**Saída observada:**
- `./scripts/down.sh` saiu com **exit code `0`**, removendo `catraca-web-1`, `catraca-api-1`, `catraca-postgres-1` e a rede `catraca_default`.
- `docker ps --filter name=catraca` retornou lista vazia (nenhum container em execução).
- `curl -sS -m 5 http://localhost:3000/api/health` falhou conforme esperado:
```text
curl: (7) Failed to connect to localhost port 3000 after 0 ms: Couldn't connect to server
CURL_EXIT:7
```
- Segunda execução de `./scripts/up.sh` concluiu com **exit code `0`**, todos os 3 serviços voltaram `Healthy`, sem erro de duplicação na seed/migrations.
- Os 3 logins da seed retornaram novamente **HTTP `200`** com os mesmos IDs e papéis (`usr_org_a`/`organizer`, `usr_org_b`/`organizer`, `usr_part_1`/`participant`).

---

### `C-F01-04` — Gates isolados

**Veredito:** **APROVADO**

**Comandos executados (com a aplicação principal em execução na porta `3000`):**
```bash
./scripts/gates.sh
docker ps -a --filter name=catraca-gates
docker ps --filter name=catraca
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/health
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"eval-part-1796773614@example.com","password":"Senha@1234"}'
```

**Saída observada:**
- `./scripts/gates.sh` saiu com **exit code `0`**, subindo `catraca-gates-postgres-gates-1` (com `tmpfs` em `/var/lib/postgresql/data`, verificado em `docker-compose.gates.yml`) e executando:
  - API: `tsc --noEmit` (ok), `eslint src test` (ok), `vitest run` (`Test Files 1 passed (1)`, `Tests 4 passed (4)`).
  - Web: `tsc --noEmit` (ok), `eslint src` (ok), `vite build` (ok, `✓ built in 751ms`).
  - Mensagem final: `[gates] Todos os gates passaram (zero violações).`
- `docker ps -a --filter name=catraca-gates` retornou vazio (o `trap cleanup EXIT` removeu todos os containers e volumes do projeto `catraca-gates`).
- `docker ps --filter name=catraca` confirmou os 3 containers principais (`catraca-web-1`, `catraca-api-1`, `catraca-postgres-1`) ativos e `healthy`.
- `GET http://localhost:3000/api/health` continuou respondendo **HTTP `200`** `{"status":"ok","db":"ok"}`.
- O usuário participante criado antes da execução dos gates (`eval-part-1796773614@example.com`) continuou autenticando com **HTTP `200`**, comprovando que os gates não interferiram nos dados do ambiente principal.

---

### `C-F01-05` — Autocadastro de participante e isolamento de área de organizador (`R13`)

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
COOKIE_JAR="/tmp/catraca_eval_cookies_$$.txt"
EMAIL="eval-part-1796773614@example.com"
curl -sS -c "$COOKIE_JAR" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d "{\"name\":\"Avaliador Teste\",\"email\":\"$EMAIL\",\"password\":\"Senha@1234\"}"
curl -sS -b "$COOKIE_JAR" -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/auth/me
curl -sS -b "$COOKIE_JAR" -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/organizer/me
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/organizer/me
curl -sS -b "$COOKIE_JAR" -c "$COOKIE_JAR" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/logout
curl -sS -b "$COOKIE_JAR" -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/auth/me
```

**Saída observada:**
1. `POST /api/auth/register` → **HTTP `201`**:
   `{"user":{"id":"usr_aa461e365e7d","name":"Avaliador Teste","email":"eval-part-1796773614@example.com","role":"participant"}}`
2. `GET /api/auth/me` (autenticado com cookie) → **HTTP `200`**:
   `{"user":{"id":"usr_aa461e365e7d","name":"Avaliador Teste","email":"eval-part-1796773614@example.com","role":"participant"}}`
3. `GET /api/organizer/me` (como participante autenticado) → **HTTP `403`**:
   `{"error":"forbidden"}`
4. `GET /api/organizer/me` (sem autenticação) → **HTTP `401`**:
   `{"error":"unauthorized"}`
5. `POST /api/auth/logout` → **HTTP `204`** (corpo vazio).
6. `GET /api/auth/me` (após logout) → **HTTP `401`**:
   `{"error":"unauthorized"}`

**Checagens complementares de `R13`:**
- Login como `org-a@catraca.dev` seguido de `GET /api/organizer/me` → **HTTP `200`**:
  `{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.dev","role":"organizer"}}`
- Tentativa de escalação de papel via `POST /api/auth/register` enviando `"role":"organizer"` criou o usuário estritamente com `"role":"participant"` (**HTTP `201`**):
  `{"user":{"id":"usr_fbe6e0fd6c31","name":"Tentativa Org","email":"eval-attempt-1796773624@example.com","role":"participant"}}`

---

### `C-F01-06` — Middleware `X-Api-Key`

**Veredito:** **APROVADO**

**Inspeção de implementação (`api/src/middleware/auth.ts`, linhas 50–66):**
- `buildRequirePartnerApiKey(expectedApiKey: string)` lê `request.headers['x-api-key']` (tratando array ou string), compara com `expectedApiKey` via `safeCompare` usando `crypto.timingSafeEqual` (após validar comprimento de buffer UTF-8), e quando ausente ou divergente responde `await reply.code(401).send({ error: 'unauthorized' })`.

**Verificação automatizada (`api/test/auth-and-health.test.ts`, linhas 23–28 e 118–137), executada em `./scripts/gates.sh`:**
- O teste registra rota protegida com `onRequest: buildRequirePartnerApiKey(config.partnerApiKey)` e valida os três casos:
  1. Sem cabeçalho `X-Api-Key` → `401` com `{"error":"unauthorized"}`.
  2. Cabeçalho `x-api-key: errada` → `401` com `{"error":"unauthorized"}`.
  3. Cabeçalho `x-api-key: catraca-partner-dev-key-2026` → `200`.
- Resultado observado no Vitest durante `./scripts/gates.sh`:
```text
 ✓ test/auth-and-health.test.ts (4 tests) 312ms
   ✓ F01 — Fundação, Auth, Seed e Guards > GET /api/health responde 200 com banco saudável 8ms
   ✓ F01 — Fundação, Auth, Seed e Guards > contas da seed fazem login com os papéis corretos (idempotente) 72ms
   ✓ F01 — Fundação, Auth, Seed e Guards > participante cria conta, autentica, sai e é bloqueado na área de organizador (R13) 27ms
   ✓ F01 — Fundação, Auth, Seed e Guards > middleware X-Api-Key rejeita ausência ou chave inválida com 401 unauthorized 1ms
```

---

## Limpeza pós-avaliação

**Comando:**
```bash
./scripts/down.sh && docker ps -a --filter name=catraca
```

**Saída observada (exit 0):**
Todos os containers (`catraca-web-1`, `catraca-api-1`, `catraca-postgres-1`) e a rede `catraca_default` foram removidos; `docker ps -a --filter name=catraca` retornou vazio.

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério PRD | Itens do Contrato | Status na Avaliação | Evidência principal |
|---|---|---|---|
| `CA-F01-01` | `C-F01-01`, `C-F01-02` | **ATENDIDO** | `./scripts/up.sh` (exit 0), `/api/health` 200 `{"status":"ok","db":"ok"}`, `/` 200 HTML, logins da seed 200 com papéis corretos |
| `CA-F01-02` | `C-F01-03` | **ATENDIDO** | `./scripts/down.sh` encerra containers e porta 3000 (`curl` exit 7); novo `./scripts/up.sh` sobe limpo e preserva os 3 logins da seed |
| `CA-F01-03` | `C-F01-04` | **ATENDIDO** | `./scripts/gates.sh` (exit 0) roda typecheck, lint, Vitest e build em Postgres `tmpfs` isolado, limpa `catraca-gates` e mantém app principal e dados intactos |
| `CA-F01-04` (`R13`) | `C-F01-05` | **ATENDIDO** | Registro `201` sempre como `participant` (mesmo tentando enviar `role=organizer`), `/api/auth/me` `200`, logout `204` -> `401`, `/api/organizer/me` bloqueia visitante (`401`) e participante (`403`) e libera organizador (`200`) |
| `CA-F01-05` | `C-F01-06` | **ATENDIDO** | `buildRequirePartnerApiKey` usa `crypto.timingSafeEqual` e devolve `401 {"error":"unauthorized"}` para chave ausente ou inválida (verificado via inspeção e Vitest) |
