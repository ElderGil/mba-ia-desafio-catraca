# Relatório de Avaliação Independente — F05 (Rodada 01)

- **Feature:** `F05` — API de Parceiros (Contrato Fixo)
- **Data (UTC):** `2026-12-09T00:33:44Z`
- **Commit avaliado:** `ad3723ea54786e5ac82a6cf21a7516ed627a428b` (branch `feat/f05-api-parceiros`)
- **Árvore Git no início da avaliação:** limpa (`git status --short` vazio)
- **Ferramenta:** `Antigravity — subagente avaliador independente`
- **Modelo:** `Gemini (sessão isolada de avaliação)`
- **Veredito geral:** **APROVADO**

---

## Resumo por item do contrato

| Item | Descrição | Veredito |
|---|---|---|
| `C-F05-01` | Autenticação `X-Api-Key` obrigatória nas 3 rotas (`/api/partner/events`, `/api/partner/events/:id/purchases` inclusive com JSON quebrado, `/api/partner/tickets/:id`) retornando `401 {"error":"unauthorized"}` sem cabeçalho e com chave errada (`CF-05`) | **APROVADO** |
| `C-F05-02` | `GET /api/partner/events` retorna `200` com array JSON na raiz contendo apenas eventos `published` (excluindo `draft` e `cancelled`) e exatamente as 5 chaves `id`, `name`, `startsAt`, `priceCents`, `availableSeats` (`R02`, `R05`) | **APROVADO** |
| `C-F05-03` | Ordem estrita de erros em `POST /api/partner/events/:id/purchases`: `422 invalid_request` antes de `404 event_not_available` (inexistente, `draft`, `cancelled`), depois `202 { ticketId, code, status: "pending" }` com `participant_id = NULL` e `409 sold_out` quando lotado (`R02`, `R06`, `R07`, `R11`) | **APROVADO** |
| `C-F05-04` | Rajada HTTP real de 30 `POST` simultâneos em dois eventos novos de lotação `5`: exatamente `5×202` e `25×409` (`{"error":"sold_out"}`) em ambas as rodadas; todos os 5 ingressos confirmados em `3s` (`<= 10s`) e `availableSeats = 0` (`R07`, `CF-06`) | **APROVADO** |
| `C-F05-05` | Recusa lenta (`4000000000000004`) ocupa vaga enquanto `pending`, transita para `declined` na janela real (`38s`) liberando `+1` em `availableSeats`; `GET /api/partner/tickets/:id` retorna os 5 campos exatos para ingressos de parceiro e de participante (cross-canal) e `404 {"error":"ticket_not_found"}` para IDs inexistentes (`R08`, `R09`, `CF-06`) | **APROVADO** |
| `C-F05-06` | `./scripts/gates.sh` sai com código `0` (4 suítes / 17 testes na API incluindo `test/partner.test.ts` + typecheck/lint/build no Web) sem contêineres residuais (`CF-06`) | **APROVADO** |

---

## Pré-verificação de Git, ambiente isolado e escopo do commit

**Comandos executados:**
```bash
git -C /private/tmp/catraca-wave4/f05 rev-parse HEAD
git -C /private/tmp/catraca-wave4/f05 rev-parse --abbrev-ref HEAD
git -C /private/tmp/catraca-wave4/f05 status --short
git -C /private/tmp/catraca-wave4/f05 show --stat HEAD
```

**Resultados observados:**
- `HEAD`: `ad3723ea54786e5ac82a6cf21a7516ed627a428b` (branch `feat/f05-api-parceiros`).
- `git status --short`: vazio (árvore limpa antes da avaliação).
- Arquivos alterados no commit:
  - `api/src/app.ts` (`+2`)
  - `api/src/routes/partner.ts` (`+124`)
  - `api/test/partner.test.ts` (`+519`)
- Ambiente ao vivo iniciado de forma isolada com `COMPOSE_PROJECT_NAME=catraca-f05 CATRACA_PORT=3105 ./scripts/up.sh` (`http://localhost:3105`, `X-Api-Key: catraca-partner-dev-key-2026`) e encerrado após os testes com `COMPOSE_PROJECT_NAME=catraca-f05 ./scripts/down.sh`.

---

## Evidências detalhadas por item

### `C-F05-01` — Autenticação `X-Api-Key` nas 3 rotas (`CF-05`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/routes/partner.ts:32-36`: o plugin escopado em `{ prefix: '/api/partner' }` registra `partnerApp.addHook('onRequest', requirePartnerApiKey)` usando `buildRequirePartnerApiKey(config.partnerApiKey)` de `F01` (`api/src/middleware/auth.ts:57-66` com `crypto.timingSafeEqual`), executando antes do parser de corpo JSON do Fastify.

**Evidência ao vivo (`http://localhost:3105`):**
```text
[GET events sem chave] HTTP:401 BODY={"error":"unauthorized"}
[GET events chave errada] HTTP:401 BODY={"error":"unauthorized"}
[POST purchases JSON quebrado sem chave] HTTP:401 BODY={"error":"unauthorized"}
[POST purchases JSON quebrado chave errada] HTTP:401 BODY={"error":"unauthorized"}
[POST purchases body inválido chave errada] HTTP:401 BODY={"error":"unauthorized"}
[GET ticket sem chave] HTTP:401 BODY={"error":"unauthorized"}
[GET ticket chave errada] HTTP:401 BODY={"error":"unauthorized"}
```

---

### `C-F05-02` — Listagem `GET /api/partner/events` (`R02`, `R05`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/routes/partner.ts:48-58`: chama `listPublicEvents(pool)` (que filtra `status = 'published'` e calcula `availableSeats` com base em `pending + confirmed`) e projeta explicitamente o array raiz com exatamente os 5 campos `{ id, name, startsAt, priceCents, availableSeats }`.

**Evidência ao vivo (`http://localhost:3105`):**
- Autenticação como Organizador A (`org-a@catraca.dev` → `HTTP:200`), criação de evento em rascunho `evt_35bbfd1954d7` (`status: "draft"`):
  - Antes da publicação: `GET /api/partner/events` retornou array na raiz (`isArray=true`) sem o evento rascunho (`found=false`).
  - Após `POST /api/organizer/events/evt_35bbfd1954d7/publish` (`status: "published"`):
```text
LIST_AFTER_CODE=HTTP:200
isArray=true
item={"id":"evt_35bbfd1954d7","name":"Eval F05 Evento Lista","startsAt":"2027-06-15T20:00:00.000Z","priceCents":5000,"availableSeats":10}
sortedKeys=["availableSeats","id","name","priceCents","startsAt"]
```
- Exclusão de evento cancelado: criado e publicado evento dedicado, marcado `status = 'cancelled'` no Postgres do stack `catraca-f05`, e verificado `CANCELLED_IN_LIST=false` em `GET /api/partner/events`.

---

### `C-F05-03` — Ordem de erros na compra (`R02`, `R06`, `R07`, `R11`)

**Veredito:** **APROVADO**

**Inspeção de código:**
- `api/src/routes/partner.ts:38-46, 60-103`:
  1. `onRequest` (`401 unauthorized`).
  2. `setErrorHandler` escopado converte erros de parse (`FST_ERR_CTP_INVALID_JSON_BODY`, `FST_ERR_CTP_EMPTY_JSON_BODY`, `FST_ERR_CTP_INVALID_MEDIA_TYPE`, `FST_ERR_CTP_INVALID_CONTENT_LENGTH`, `statusCode === 400`) em `422 {"error":"invalid_request"}`; handler valida objeto plano, `buyerEmail` (`isValidEmail`) e `cardNumber` (`isValidCardNumber`) antes de chamar `createPurchase`.
  3. `createPurchase` trava o evento com `FOR UPDATE`, retorna `EventNotAvailableError` → `404 {"error":"event_not_available"}` para evento inexistente, `draft` ou `cancelled`.
  4. Se `occupied >= capacity`, retorna `SoldOutError` → `409 {"error":"sold_out"}`.
  5. Com vaga, grava ingresso com `participantId: null` e responde `202 {"ticketId","code","status":"pending"}`.

**Evidência ao vivo (`http://localhost:3105`):**
```text
[422 cardNumber=123 em evento inexistente] HTTP:422 BODY={"error":"invalid_request"}
[422 email inválido em evento inexistente] HTTP:422 BODY={"error":"invalid_request"}
[422 campo ausente em evento inexistente] HTTP:422 BODY={"error":"invalid_request"}
[422 JSON mal formado em evento inexistente] HTTP:422 BODY={"error":"invalid_request"}
[404 evento inexistente com body válido] HTTP:404 BODY={"error":"event_not_available"}
[404 evento draft com body válido] HTTP:404 BODY={"error":"event_not_available"}
[404 evento cancelled com body válido] HTTP:404 BODY={"error":"event_not_available"}
[202 compra com vaga] HTTP:202 BODY={"ticketId":"tkt_972f45f51af9","code":"RB8D2A9P","status":"pending"}
[409 evento lotado (sold_out)] HTTP:409 BODY={"error":"sold_out"}
PARTNER_TICKET_PARTICIPANT_ID=NULL
```

---

### `C-F05-04` — Concorrência via HTTP em 2 rodadas de 30 requisições sobre lotação 5 (`R07`, `CF-06`)

**Veredito:** **APROVADO**

**Comando executado nas duas rodadas (eventos novos de lotação `5` contra `http://localhost:3105`):**
```bash
seq 30 | xargs -P 30 -n 1 sh -c '
  n="$1"
  curl -sS -w " HTTP:%{http_code}\n" -X POST \
    -H "X-Api-Key: catraca-partner-dev-key-2026" \
    -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"blast-r<R>-${n}@example.com\",\"cardNumber\":\"4000000000000001\"}" \
    "http://localhost:3105/api/partner/events/<EVENT_ID>/purchases"
' _
```

**Evidência ao vivo — Rodada 1 (`eventId=evt_eb837e7553b6`):**
```text
Distribuição de status HTTP (Rodada 1):
   5 HTTP:202
  25 HTTP:409
Respostas 202 (Rodada 1):
{"ticketId":"tkt_3141c247ac14","code":"UA2K7JTF","status":"pending"} HTTP:202
{"ticketId":"tkt_d5b728ea0ade","code":"N2JPGK7X","status":"pending"} HTTP:202
{"ticketId":"tkt_a4b87f8bec2d","code":"397TNQKN","status":"pending"} HTTP:202
{"ticketId":"tkt_ba4f67e9429b","code":"NP39B897","status":"pending"} HTTP:202
{"ticketId":"tkt_e40bd1aca600","code":"QASRYLL4","status":"pending"} HTTP:202
Contagem exata de 409 com {"error":"sold_out"} (Rodada 1):
25
Todos os 5 ingressos da Rodada 1 confirmados em 3s!
Consulta GET /api/partner/tickets/:id dos 5 ingressos da Rodada 1:
{"ticketId":"tkt_3141c247ac14","code":"UA2K7JTF","eventId":"evt_eb837e7553b6","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_d5b728ea0ade","code":"N2JPGK7X","eventId":"evt_eb837e7553b6","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_a4b87f8bec2d","code":"397TNQKN","eventId":"evt_eb837e7553b6","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_ba4f67e9429b","code":"NP39B897","eventId":"evt_eb837e7553b6","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_e40bd1aca600","code":"QASRYLL4","eventId":"evt_eb837e7553b6","status":"confirmed","checkedIn":false}
availableSeats após confirmação (Rodada 1): 0
```

**Evidência ao vivo — Rodada 2 (`eventId=evt_705d30684693`):**
```text
Distribuição de status HTTP (Rodada 2):
   5 HTTP:202
  25 HTTP:409
Respostas 202 (Rodada 2):
{"ticketId":"tkt_f7c2b5fd5a3a","code":"YH82P7JB","status":"pending"} HTTP:202
{"ticketId":"tkt_3043a16e7099","code":"SC42BCQA","status":"pending"} HTTP:202
{"ticketId":"tkt_bdd6b2b48d16","code":"AUDYKQMJ","status":"pending"} HTTP:202
{"ticketId":"tkt_cd15cdd278b3","code":"J6DAPZEK","status":"pending"} HTTP:202
{"ticketId":"tkt_1ff50a06a9ad","code":"MAWA3EPZ","status":"pending"} HTTP:202
Contagem exata de 409 com {"error":"sold_out"} (Rodada 2):
25
Todos os 5 ingressos da Rodada 2 confirmados em 3s!
Consulta GET /api/partner/tickets/:id dos 5 ingressos da Rodada 2:
{"ticketId":"tkt_f7c2b5fd5a3a","code":"YH82P7JB","eventId":"evt_705d30684693","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_3043a16e7099","code":"SC42BCQA","eventId":"evt_705d30684693","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_bdd6b2b48d16","code":"AUDYKQMJ","eventId":"evt_705d30684693","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_cd15cdd278b3","code":"J6DAPZEK","eventId":"evt_705d30684693","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_1ff50a06a9ad","code":"MAWA3EPZ","eventId":"evt_705d30684693","status":"confirmed","checkedIn":false}
availableSeats após confirmação (Rodada 2): 0
```

---

### `C-F05-05` — Recusa libera vaga (`0004`) e consulta cross-canal (`R08`, `R09`, `CF-06`)

**Veredito:** **APROVADO**

**Evidência ao vivo (`http://localhost:3105`):**
- IDs inexistentes (incluindo strings arbitrárias não-UUID) respondem `404 {"error":"ticket_not_found"}` sem erro `500`.
- `GET /api/partner/tickets/:id` retorna exatamente as 5 chaves `["checkedIn","code","eventId","status","ticketId"]` tanto para ingresso de parceiro (`tkt_972f45f51af9`) quanto para ingresso vinculado ao participante da seed (`usr_part_1`, `tkt_part_cross01`).
- Compra com cartão de recusa lenta (`4000000000000004`) em evento publicado de lotação `1` (`evt_9be174978c84`):
  - Ocupou a vaga imediatamente (`availableSeats: 0`) e bloqueou uma segunda compra com `409 {"error":"sold_out"}`.
  - Transitou para `declined` em **`38s`** (dentro da janela real de `30–40s`) e devolveu `availableSeats: 1` (`+1` vaga liberada).
```text
[404 ticket inexistente] HTTP:404 BODY={"error":"ticket_not_found"}
[404 ticket string arbitrária] HTTP:404 BODY={"error":"ticket_not_found"}
[GET ticket parceiro] HTTP:200 BODY={"ticketId":"tkt_972f45f51af9","code":"RB8D2A9P","eventId":"evt_801459262b4e","status":"confirmed","checkedIn":false}
sortedKeys=["checkedIn","code","eventId","status","ticketId"]
[GET ticket cross-canal (participante)] HTTP:200 BODY={"ticketId":"tkt_part_cross01","code":"CROSS123","eventId":"evt_35bbfd1954d7","status":"confirmed","checkedIn":false}
[Compra 0004] HTTP:202 BODY={"ticketId":"tkt_ae1f3b075271","code":"56PGGQ6X","status":"pending"}
availableSeats enquanto pending (0004): 0
[409 enquanto 0004 pending] HTTP:409 BODY={"error":"sold_out"}
[GET ticket 0004 enquanto pending] HTTP:200 BODY={"ticketId":"tkt_ae1f3b075271","code":"56PGGQ6X","eventId":"evt_9be174978c84","status":"pending","checkedIn":false}
Ticket 0004 transitou para declined em 38s! BODY={"ticketId":"tkt_ae1f3b075271","code":"56PGGQ6X","eventId":"evt_9be174978c84","status":"declined","checkedIn":false}
availableSeats após declined (0004): 1
```
- Adicionalmente, `api/test/partner.test.ts:379-518` cobre automatizadamente o ciclo `0004` (`pending` → `declined` + liberação de vaga), a criação via `createPurchase` com `participantId: 'usr_part_1'` consultada em `GET /api/partner/tickets/:id` e `404 ticket_not_found`.

---

### `C-F05-06` — Gates verdes (`CF-06`)

**Veredito:** **APROVADO**

**Comando executado:**
```bash
cd /private/tmp/catraca-wave4/f05 && GATES_COMPOSE_PROJECT=catraca-gates-eval-f05 ./scripts/gates.sh
```

**Saída resumida (código de saída `0`):**
```text
> catraca-api@1.0.0 typecheck -> tsc --noEmit (OK)
> catraca-api@1.0.0 lint -> eslint src test (OK)
> catraca-api@1.0.0 test -> vitest run
 ✓ test/partner.test.ts (6 tests) 1832ms
 ✓ test/purchase-engine.test.ts (4 tests) 2537ms
 ✓ test/events.test.ts (3 tests) 234ms
 ✓ test/auth-and-health.test.ts (4 tests) 516ms
 Test Files  4 passed (4)
      Tests  17 passed (17)

> catraca-web@1.0.0 typecheck -> tsc --noEmit (OK)
> catraca-web@1.0.0 lint -> eslint src (OK)
> catraca-web@1.0.0 build -> vite build (built in 772ms)
[gates] Todos os gates passaram (zero violações).
```

**Limpeza pós-avaliação:**
- `COMPOSE_PROJECT_NAME=catraca-f05 ./scripts/down.sh` encerrado com código `0`.
- `docker ps -a --filter "name=catraca-f05" --filter "name=catraca-gates-eval-f05"` retornou vazio (zero contêineres residuais).

---

## Rastreabilidade PRD → Contrato → Avaliação

| Critério no PRD | Regras / Aresta | Itens do contrato | Status na avaliação |
|---|---|---|---|
| `CA-F05-01` | `R02`, `R05` | `C-F05-02` | **APROVADO** |
| `CA-F05-02` | `R06`, `R07`, `R08`, `R11` | `C-F05-03`, `C-F05-04`, `C-F05-05` | **APROVADO** |
| `CA-F05-03` | `R08`, `R09` | `C-F05-05` | **APROVADO** |
| `CF-05` | `F05 -> F01` (`R02`, `R06`) | `C-F05-01` | **APROVADO** |
| `CF-06` | `F05 -> F03` (`R05`, `R07`, `R08`) | `C-F05-04`, `C-F05-05`, `C-F05-06` | **APROVADO** |
