# Relatório de Avaliação Independente — F02 (Rodada 01)

- **Feature:** `F02` — Eventos, Vitrine Pública & Gestão do Organizador
- **Data (UTC):** `2026-12-09T00:05:03Z`
- **Commit avaliado:** `6436d448a05e356f46c5a47a8e615e06c4b24d2f`
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F02-01` | Criação de evento válido (`201`, `draft`) e rejeição de data passada, lotação `0` ou preço `0` na criação e edição (`422`) — `R01` | **APROVADO** |
| `C-F02-02` | Rascunho fora da vitrine (`GET /api/events`) e visível após publicação (`POST /api/organizer/events/:id/publish`) — `R02` | **APROVADO** |
| `C-F02-03` | Edição de preço (`15000`) e lotação (`3`) via `PATCH /api/organizer/events/:id`, refletida na vitrine e na gestão — `R03` | **APROVADO** |
| `C-F02-04` | Página de gestão com URL própria (`/organizer/events/:eventId`), fluxos de edição/publicação e zero vazamento SSR — `R04` | **APROVADO** |
| `C-F02-05` | Isolamento estrito entre Organizador A, Organizador B (`403` sem dados de A), Participante (`403`) e Visitante (`401`) — `R13` / `CF-01` | **APROVADO** |
| `C-F02-06` | Gates verdes (`./scripts/gates.sh` exit `0` com todos os testes de `F01` e `F02` passando) | **APROVADO** |

---

## Pré-verificação de Git e subida do ambiente

**Comandos:**
```bash
git rev-parse HEAD && git status --short
./scripts/up.sh
```

**Saída observada:**
- `git rev-parse HEAD` retornou `6436d448a05e356f46c5a47a8e615e06c4b24d2f` e `git status --short` retornou vazio (árvore limpa).
- `./scripts/up.sh` concluiu com **exit code `0`**, construindo `catraca-api` e `catraca-web` e subindo `catraca-postgres-1`, `catraca-api-1` e `catraca-web-1` em estado `Healthy`, respondendo em `http://localhost:3000`.

---

## Evidências detalhadas por item

### `C-F02-01` — Criação e rejeição de data passada, lotação `0` e preço `0` (`R01`)

**Veredito:** **APROVADO**

**Comandos executados (autenticação e criação):**
```bash
COOKIE_A="/tmp/catraca_eval_f02_org_a.txt"
curl -sS -c "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"org-a@catraca.dev","password":"OrgA@1234"}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/organizer/events \
  -H 'Content-Type: application/json' \
  -d '{"name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":2,"priceCents":10000}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/organizer/events \
  -H 'Content-Type: application/json' \
  -d '{"name":"Evento Passado","startsAt":"2020-01-01T10:00:00.000Z","location":"Sala 1","capacity":2,"priceCents":10000}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/organizer/events \
  -H 'Content-Type: application/json' \
  -d '{"name":"Evento Lotacao Zero","startsAt":"2028-06-15T20:00:00.000Z","location":"Sala 1","capacity":0,"priceCents":10000}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/organizer/events \
  -H 'Content-Type: application/json' \
  -d '{"name":"Evento Preco Zero","startsAt":"2028-06-15T20:00:00.000Z","location":"Sala 1","capacity":2,"priceCents":0}'
```

**Saída observada (criação):**
1. Login Organizador A → **HTTP `200`**:
   ```json
   {"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.dev","role":"organizer"}}
   ```
2. Criação válida (data futura `2028-06-15T20:00:00.000Z`, `capacity: 2`, `priceCents: 10000`) → **HTTP `201`**:
   ```json
   {"event":{"id":"evt_7472ad9eeaba","organizerId":"usr_org_a","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":2,"priceCents":10000,"status":"draft","occupiedSeats":0,"availableSeats":2,"cancelledAt":null}}
   ```
3. Criação com data no passado (`2020-01-01T10:00:00.000Z`) → **HTTP `422`**:
   ```json
   {"error":"invalid_request","message":"A data de início deve estar no futuro"}
   ```
4. Criação com `capacity: 0` → **HTTP `422`**:
   ```json
   {"error":"invalid_request","message":"Lotação deve ser um número inteiro maior ou igual a 1"}
   ```
5. Criação com `priceCents: 0` → **HTTP `422`**:
   ```json
   {"error":"invalid_request","message":"Preço deve ser maior que zero"}
   ```

**Comandos executados (tentativas inválidas de edição via `PATCH`):**
```bash
EVT_ID="evt_7472ad9eeaba"
curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"startsAt":"2020-01-01T10:00:00.000Z"}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"capacity":0}'

curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"priceCents":0}'
```

**Saída observada (edição inválida):**
1. Edição com data passada → **HTTP `422`**: `{"error":"invalid_request","message":"A data de início deve estar no futuro"}`
2. Edição com `capacity: 0` → **HTTP `422`**: `{"error":"invalid_request","message":"Lotação deve ser um número inteiro maior ou igual a 1"}`
3. Edição com `priceCents: 0` → **HTTP `422`**: `{"error":"invalid_request","message":"Preço deve ser maior que zero"}`

---

### `C-F02-02` — Rascunho fora da vitrine e publicado visível (`R02`)

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
EVT_ID="evt_7472ad9eeaba"
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/events
curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X POST "http://localhost:3000/api/organizer/events/$EVT_ID/publish"
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/events
```

**Saída observada:**
1. `GET /api/events` (sem autenticação, com evento em `draft`) → **HTTP `200`**:
   ```json
   {"events":[]}
   ```
   Confirmado que o evento em rascunho não aparece na vitrine pública.
2. `POST /api/organizer/events/evt_7472ad9eeaba/publish` (Organizador A) → **HTTP `200`**:
   ```json
   {"event":{"id":"evt_7472ad9eeaba","organizerId":"usr_org_a","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":2,"priceCents":10000,"status":"published","occupiedSeats":0,"availableSeats":2,"cancelledAt":null}}
   ```
3. `GET /api/events` (sem autenticação, após publicação) → **HTTP `200`**:
   ```json
   {"events":[{"id":"evt_7472ad9eeaba","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":2,"priceCents":10000,"availableSeats":2}]}
   ```
   Confirmado que o evento publicado aparece na vitrine com `availableSeats: 2` e `priceCents: 10000`. Em `web/src/pages/ShowcasePage.tsx` (linhas 13–52), a rota `/` consome `/api/events` e renderiza nome, data, local, `formatBrl(evt.priceCents)` e `evt.availableSeats`.

---

### `C-F02-03` — Edição de preço e lotação (`R03`)

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
EVT_ID="evt_7472ad9eeaba"
curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' \
  -d '{"priceCents":15000,"capacity":3}'

curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/events
curl -sS -b "$COOKIE_A" -w "\nHTTP_STATUS:%{http_code}\n" "http://localhost:3000/api/organizer/events/$EVT_ID"
```

**Saída observada:**
1. `PATCH /api/organizer/events/evt_7472ad9eeaba` → **HTTP `200`**:
   ```json
   {"event":{"id":"evt_7472ad9eeaba","organizerId":"usr_org_a","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":3,"priceCents":15000,"status":"published","occupiedSeats":0,"availableSeats":3,"cancelledAt":null}}
   ```
2. `GET /api/events` (vitrine pública) → **HTTP `200`**:
   ```json
   {"events":[{"id":"evt_7472ad9eeaba","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":3,"priceCents":15000,"availableSeats":3}]}
   ```
3. `GET /api/organizer/events/evt_7472ad9eeaba` (gestão do Organizador A) → **HTTP `200`**:
   ```json
   {"event":{"id":"evt_7472ad9eeaba","organizerId":"usr_org_a","name":"Oficina Catraca F02","startsAt":"2028-06-15T20:00:00.000Z","location":"Auditório Central","capacity":3,"priceCents":15000,"status":"published","occupiedSeats":0,"availableSeats":3,"cancelledAt":null}}
   ```

---

### `C-F02-04` — Página de gestão com URL própria (`R04`)

**Veredito:** **APROVADO**

**Comando executado:**
```bash
curl -sS -i "http://localhost:3000/organizer/events/evt_7472ad9eeaba"
```

**Saída observada:**
- **HTTP `200 OK`** (`Content-Type: text/html`, `Content-Length: 431`), servindo exclusivamente o shell estático da SPA (`<div id="root"></div>`), sem qualquer dado de evento ou SSR embutido no HTML:
```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Catraca — Ingressos para eventos pequenos</title>
    <script type="module" crossorigin src="/assets/index-Dh8eN26u.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-DzUW2Es8.css">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
```

**Inspeção de código (`web/src/App.tsx` e `web/src/pages/OrganizerEventManagePage.tsx`):**
- `web/src/App.tsx` (linha 59) registra a rota `/organizer/events/:eventId` apontando para `<OrganizerEventManagePage />`, com link direto a partir de `/organizer` (`web/src/pages/OrganizerEventsPage.tsx`, linha 195).
- `web/src/pages/OrganizerEventManagePage.tsx`:
  - **Proteção sem vazamento:** se `!user`, renderiza apenas aviso genérico + link `/login` (linhas 65–75); se `user.role !== 'organizer'`, renderiza apenas bloqueio genérico sem sequer disparar fetch do evento (linhas 53–59 e 77–84); se a API responde `403`/`404` (ex.: Organizador B acessando evento de A), zera `event` (`setEvent(null)`) e exibe mensagem genérica `"Acesso negado ou evento não encontrado."` sem exibir nome, números ou dados do evento (linhas 41–47 e 86–96).
  - **Exibição e fluxos do dono:** exibe nome, ID, data, local, preço formatado e status (linhas 150–160); exibe botão `"Publicar evento"` quando `event.status === 'draft'` disparando `POST /api/organizer/events/${event.id}/publish` (linhas 126–140 e 162–168); exibe formulário completo de edição (`name`, `startsAt`, `location`, `capacity`, `priceBrl`) enviando `PATCH /api/organizer/events/${event.id}` (linhas 98–124 e 174–239).

---

### `C-F02-05` — Isolamento entre organizadores e perfis (`R13` / `CF-01`)

**Veredito:** **APROVADO**

**Comandos executados:**
```bash
COOKIE_B="/tmp/catraca_eval_f02_org_b.txt"
COOKIE_P="/tmp/catraca_eval_f02_part.txt"
EVT_ID="evt_7472ad9eeaba"

# Organizador B
curl -sS -c "$COOKIE_B" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"org-b@catraca.dev","password":"OrgB@1234"}'
curl -sS -b "$COOKIE_B" -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/organizer/events
curl -sS -b "$COOKIE_B" -w "\nHTTP_STATUS:%{http_code}\n" "http://localhost:3000/api/organizer/events/$EVT_ID"
curl -sS -b "$COOKIE_B" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"name":"Hackeado","priceCents":100}'
curl -sS -b "$COOKIE_B" -w "\nHTTP_STATUS:%{http_code}\n" -X POST "http://localhost:3000/api/organizer/events/$EVT_ID/publish"

# Participante
curl -sS -c "$COOKIE_P" -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"participante@catraca.dev","password":"Part@1234"}'
curl -sS -b "$COOKIE_P" -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/organizer/events
curl -sS -b "$COOKIE_P" -w "\nHTTP_STATUS:%{http_code}\n" "http://localhost:3000/api/organizer/events/$EVT_ID"
curl -sS -b "$COOKIE_P" -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"priceCents":100}'

# Visitante (sem cookie)
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/organizer/events
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" "http://localhost:3000/api/organizer/events/$EVT_ID"
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X PATCH "http://localhost:3000/api/organizer/events/$EVT_ID" \
  -H 'Content-Type: application/json' -d '{"priceCents":100}'
curl -sS -w "\nHTTP_STATUS:%{http_code}\n" -X POST "http://localhost:3000/api/organizer/events/$EVT_ID/publish"
```

**Saída observada:**
- **Como Organizador B (`usr_org_b`):**
  - `POST /api/auth/login` → **HTTP `200`**: `{"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.dev","role":"organizer"}}`
  - `GET /api/organizer/events` → **HTTP `200`**: `{"events":[]}` (omite completamente o evento de Organizador A)
  - `GET /api/organizer/events/evt_7472ad9eeaba` → **HTTP `403`**: `{"error":"forbidden","message":"Acesso negado"}` (zero campos do evento de A)
  - `PATCH /api/organizer/events/evt_7472ad9eeaba` → **HTTP `403`**: `{"error":"forbidden","message":"Acesso negado"}` (zero campos do evento de A)
  - `POST /api/organizer/events/evt_7472ad9eeaba/publish` → **HTTP `403`**: `{"error":"forbidden","message":"Acesso negado"}`
- **Como Participante (`usr_part_1`):**
  - `POST /api/auth/login` → **HTTP `200`**: `{"user":{"id":"usr_part_1","name":"Participante Seed","email":"participante@catraca.dev","role":"participant"}}`
  - `GET /api/organizer/events` → **HTTP `403`**: `{"error":"forbidden"}`
  - `GET /api/organizer/events/evt_7472ad9eeaba` → **HTTP `403`**: `{"error":"forbidden"}`
  - `PATCH /api/organizer/events/evt_7472ad9eeaba` → **HTTP `403`**: `{"error":"forbidden"}`
- **Como Visitante (sem cookie):**
  - `GET /api/organizer/events` → **HTTP `401`**: `{"error":"unauthorized"}`
  - `GET /api/organizer/events/evt_7472ad9eeaba` → **HTTP `401`**: `{"error":"unauthorized"}`
  - `PATCH /api/organizer/events/evt_7472ad9eeaba` → **HTTP `401`**: `{"error":"unauthorized"}`
  - `POST /api/organizer/events/evt_7472ad9eeaba/publish` → **HTTP `401`**: `{"error":"unauthorized"}`

---

### `C-F02-06` — Gates verdes

**Veredito:** **APROVADO**

**Comando executado:**
```bash
./scripts/gates.sh
```

**Saída observada (exit code `0`):**
- Banco efêmero isolado `catraca-gates-postgres-gates-1` subiu saudável (`Healthy`).
- **API (`api-gates`):**
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src test`): passou sem violações.
  - `npm test` (`vitest run`):
    ```text
     ✓ test/events.test.ts (3 tests) 241ms
     ✓ test/auth-and-health.test.ts (4 tests) 326ms

     Test Files  2 passed (2)
          Tests  7 passed (7)
    ```
    Todos os testes de `F01` (`auth-and-health.test.ts`) e `F02` (`events.test.ts`) passaram.
- **Web (`web-gates`):**
  - `npm run typecheck` (`tsc --noEmit`): passou sem erros.
  - `npm run lint` (`eslint src`): passou sem violações.
  - `npm run build` (`vite build`): `✓ built in 997ms` (`dist/index.html`, `dist/assets/index-DzUW2Es8.css`, `dist/assets/index-Dh8eN26u.js`).
- Mensagem final: `[gates] Todos os gates passaram (zero violações).`

---

## Limpeza pós-avaliação

**Comando executado:**
```bash
./scripts/down.sh && docker ps -a --filter name=catraca
```

**Saída observada (exit code `0`):**
- `catraca-web-1`, `catraca-api-1`, `catraca-postgres-1` e a rede `catraca_default` removidos.
- `docker ps -a --filter name=catraca` retornou vazio (zero containers residuais).

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério PRD | Itens do Contrato | Status na Avaliação | Evidência principal |
|---|---|---|---|
| `CA-F02-01` (`R01`) | `C-F02-01` | **ATENDIDO** | Criação válida (`201`, `draft`, `capacity: 2`, `priceCents: 10000`) e rejeição `422` para data passada, lotação `0` e preço `0` tanto em `POST` quanto em `PATCH` |
| `CA-F02-02` (`R02`) | `C-F02-02` | **ATENDIDO** | Evento em `draft` omitido em `GET /api/events` (`{"events":[]}`); após `POST /api/organizer/events/:id/publish` (`200`, `published`), exibido em `GET /api/events` com `availableSeats: 2` e `priceCents: 10000` |
| `CA-F02-03` (`R03`) | `C-F02-03` | **ATENDIDO** | `PATCH /api/organizer/events/:id` atualizou `priceCents: 15000` e `capacity: 3` (`200`), refletido em `GET /api/events` (`availableSeats: 3`) e `GET /api/organizer/events/:id` |
| `CA-F02-04` (`R04`) | `C-F02-04` | **ATENDIDO** | `GET /organizer/events/:id` retorna `200` com SPA HTML sem vazamento SSR; `OrganizerEventManagePage.tsx` implementa visualização, edição (`PATCH`) e publicação (`POST /publish`) sob a rota própria |
| `CA-F02-05` (`R13`) | `C-F02-05` | **ATENDIDO** | Organizador B recebe lista vazia (`{"events":[]}`) e `403` sem campos de A em `GET/PATCH/POST publish`; Participante recebe `403`; Visitante recebe `401`; front exibe erro genérico sem dados de A |
| `CF-01` (`F02 -> F01`) | `C-F02-05`, `C-F02-06` | **ATENDIDO** | Isolamento de autenticação/papéis (`401`/`403`) validado ao vivo e `./scripts/gates.sh` verde (exit `0`) com todos os 7 testes (`F01` + `F02`) passando |
