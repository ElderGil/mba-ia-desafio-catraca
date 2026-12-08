# PRD — Catraca: venda de ingressos para eventos pequenos

## 1. Contexto e objetivo

A Catraca é um MVP de venda de ingressos para eventos pequenos (shows em bar, workshops, meetups) com quatro perfis de uso:

- **Visitante:** consulta a vitrine pública sem login.
- **Participante:** cria conta própria (nome, e-mail e senha), autentica, compra ingressos na vitrine e acompanha seus ingressos em "Meus ingressos".
- **Organizador:** conta criada pela seed (sem autocadastro). Cria, edita, publica, cancela, faz check-in e acompanha o painel apenas dos próprios eventos.
- **Parceiro:** sistema externo autenticado por `X-Api-Key` que consulta eventos à venda, realiza compras e consulta ingressos pela API de parceiros.

O foco arquitetural do produto é garantir que regras críticas continuem válidas quando as features se encontram: lotação sob picos simultâneos (**R07**), isolamento entre organizadores (**R13**), receita histórica após mudança de preço (**R03 + R12**), ordem estrita de validação no check-in (**R10**) e irreversibilidade do cancelamento contra respostas tardias do gateway (**R11**).

---

## 2. Catálogo de features (Provides / Consumes)

| ID | Feature | Wave | Consumes | Provides | Regras do brief |
|---|---|---|---|---|---|
| `F01` | Fundação, Harness, Autenticação & Seed | 1 | *(nenhuma)* | Stack Docker (`postgres`, `api`, `web`/Nginx na porta `3000`), runner de migrations SQL, seed idempotente (Organizador A, Organizador B, Participante, `PARTNER_API_KEY`), sessões HTTP (`register`, `login`, `logout`, `me`), guards de papel (`requireOrganizer`, `requireParticipant`), middleware `X-Api-Key`, scripts `up.sh`/`down.sh`/`gates.sh` e `AGENTS.md` | R13 (base de papéis) |
| `F02` | Eventos, Vitrine Pública & Gestão do Organizador | 2 | `F01` | Tabela `events` (`evt_...`), CRUD/publicação de eventos do organizador (`POST/GET/PATCH /api/organizer/events`, `POST /api/organizer/events/:id/publish`), validação de data futura e valores (`R01`), vitrine pública filtrando rascunho/cancelado (`GET /api/events`, UI `/`), página de gestão `/organizer/events/:eventId` com proteção de ownership (`R04`, `R13`) e gancho `getOccupiedSeatsCount` | R01, R02, R03 (base), R04, R13 |
| `F03` | Motor de Vagas, Compra Assíncrona & Gateway Simulado | 3 | `F02` | Tabelas `tickets` (`tkt_...`, `code` único, snapshot `price_cents`, `status`, `checked_in`) e `payment_jobs`, serviço atômico `createPurchase` com `SELECT ... FOR UPDATE` na linha do evento (`R05`, `R06`, `R07`), worker concorrente do gateway simulado (`0001`–`0004` + padrão) com atualização condicional `WHERE status = 'pending'` (`R08`, proteção `R11`), cálculo real de `availableSeats` (`R05`) e bloqueio de redução de lotação abaixo das vagas ocupadas (`R03`) | R03, R05, R06, R07, R08, R09 (código único) |
| `F04` | Checkout na Vitrine & Meus Ingressos | 4 (paralela) | `F01`, `F03` | Rota `POST /api/events/:eventId/purchases` (participante autenticado → `202 pending` ou `409 sold_out`), rota `GET /api/me/tickets`, fluxo de compra na vitrine exibindo **Ingressos esgotados** sem vaga, redirecionamento imediato para `/meus-ingressos` exibindo evento, rótulo de status em português e código único | R06, R07, R08, R09 |
| `F05` | API de Parceiros (Contrato Fixo) | 4 (paralela) | `F01`, `F03` | Rotas fixas `GET /api/partner/events`, `POST /api/partner/events/:eventId/purchases` e `GET /api/partner/tickets/:ticketId`, com autenticação `X-Api-Key` (`401 unauthorized`), validação estrita na ordem `401 -> 422 invalid_request -> 404 event_not_available -> 409 sold_out`, compras sem vínculo a conta de participante e consulta de ingressos de qualquer canal (`404 ticket_not_found`) | R02, R05, R06, R07, R08, R11 (recusa em cancelado) |
| `F06` | Check-in, Cancelamento Irreversível & Painel do Organizador | 4 (paralela) | `F02`, `F03` | Rota e UI de check-in com ordem estrita de 5 mensagens (`R10`), rota e UI de cancelamento irreversível sob `FOR UPDATE` transicionando `confirmed -> refunded` e `pending -> cancelled` em `< 10s` com bloqueio definitivo de edição/republicação/venda (`R11`), e painel consolidado do evento com as 6 métricas de `R12` unificando vitrine e API de parceiros | R05, R10, R11, R12, R13 |

---

## 3. Grafo de dependências e waves

```mermaid
graph LR
  F01["F01: Fundação, Harness, Auth & Seed (Wave 1)"]
  F02["F02: Eventos, Vitrine & Gestão (Wave 2)"]
  F03["F03: Motor de Vagas, Compra & Gateway (Wave 3)"]
  F04["F04: Checkout Vitrine & Meus Ingressos (Wave 4)"]
  F05["F05: API de Parceiros (Wave 4)"]
  F06["F06: Check-in, Cancelamento & Painel (Wave 4)"]

  F02 --> F01
  F03 --> F02
  F04 --> F01
  F04 --> F03
  F05 --> F01
  F05 --> F03
  F06 --> F02
  F06 --> F03
```

### Arestas explícitas do grafo (8 dependências diretas)

1. `F02 -> F01`: `F02` consome autenticação, papéis e infraestrutura de banco/web de `F01`.
2. `F03 -> F02`: `F03` consome a tabela `events`, o ciclo `draft`/`published`/`cancelled` e o gancho de lotação de `F02`.
3. `F04 -> F01`: `F04` consome sessão e autocadastro de participante de `F01`.
4. `F04 -> F03`: `F04` consome `createPurchase`, tabela `tickets`, cálculo de vagas e transições do gateway de `F03`.
5. `F05 -> F01`: `F05` consome autenticação `X-Api-Key` (`401 unauthorized`) e infraestrutura HTTP de `F01`.
6. `F05 -> F03`: `F05` consome `createPurchase`, cálculo de `availableSeats` e consulta global de `tickets` de `F03`.
7. `F06 -> F02`: `F06` consome a página de gestão `/organizer/events/:eventId` e a guarda de ownership (`R13`) de `F02`.
8. `F06 -> F03`: `F06` consome `tickets` (`price_cents`, `status`, `checked_in`), o lock `FOR UPDATE` em `events` e o update condicional do gateway de `F03`.

### Cronograma de waves

- **Wave 1 (sequencial):** `F01`
- **Wave 2 (sequencial):** `F02`
- **Wave 3 (sequencial):** `F03`
- **Wave 4 (paralela — 3 worktrees e 3 PRs simultâneos):** `F04`, `F05`, `F06`

---

## 4. Critérios de aceite por feature

### F01 — Fundação, Harness, Autenticação & Seed
- **CA-F01-01:** `./scripts/up.sh` sobe Postgres, API e front (`http://localhost:3000`) a partir de clone limpo, aplica migrations e carrega a seed idempotente (2 organizadores + 1 participante) sem nenhum passo manual extra.
- **CA-F01-02:** `./scripts/down.sh` encerra todos os containers e portas da aplicação; rodar `./scripts/up.sh` novamente sobe sem erro e mantém as contas da seed funcionando.
- **CA-F01-03:** `./scripts/gates.sh` executa typecheck, lint e testes automatizados em Postgres efêmero isolado sem afetar os dados do ambiente principal.
- **CA-F01-04 (R13):** Participante cria conta própria (nome, e-mail, senha), entra e sai; organizadores não possuem autocadastro e entram com as contas da seed; rotas da área de organizador bloqueiam visitante (`401`) e participante (`403`).
- **CA-F01-05:** Middleware `X-Api-Key` rejeita requisições sem chave ou com chave inválida retornando `401` com `{"error":"unauthorized"}`.

### F02 — Eventos, Vitrine Pública & Gestão do Organizador
- **CA-F02-01 (R01):** Organizador cria e edita evento com nome, data/hora de início, local, lotação (inteiro `>= 1`) e preço (`> 0`); datas no passado são rejeitadas tanto na criação quanto na edição.
- **CA-F02-02 (R02):** Todo evento nasce como `draft` e não aparece na vitrine pública nem aceita compras até ser publicado; ao publicar, passa a aparecer na vitrine com seus dados e vagas disponíveis.
- **CA-F02-03 (R03):** Organizador consegue alterar preço e aumentar lotação de evento não cancelado (a restrição contra redução abaixo das vagas ocupadas integra com `F03`).
- **CA-F02-04 (R04):** Cada evento possui URL própria de gestão (`/organizer/events/:eventId`) onde o organizador dono edita e publica o evento (e que hospeda check-in, cancelamento e painel na `F06`).
- **CA-F02-05 (R13):** Organizador só lista os próprios eventos; acessar a URL direta `/organizer/events/:eventId` ou a API de um evento de outro organizador, de participante ou de visitante não expõe nenhum dado do evento.

### F03 — Motor de Vagas, Compra Assíncrona & Gateway Simulado
- **CA-F03-01 (R05, R06):** `createPurchase` cria o ingresso com status `pending`, código único (`R09`) e snapshot `price_cents` do evento no momento da compra, ocupando vaga imediatamente (`availableSeats = capacity - (pending + confirmed)`) e retornando sem esperar o gateway.
- **CA-F03-02 (R07):** Sob 30 chamadas simultâneas de compra para um evento com lotação 5 (em duas rodadas com eventos novos), exatamente 5 são aceitas (`pending`) e 25 retornam erro de esgotado (`sold_out`); `pending + confirmed` nunca ultrapassa `capacity`.
- **CA-F03-03 (R08):** O gateway simulado responde conforme o final do cartão de 16 dígitos (`0001` aprova em 2–5s; `0002` recusa em 2–5s; `0003` aprova em 30–40s; `0004` recusa em 30–40s; outros finais recusam em 2–5s); recusa libera a vaga e cartão fora de 16 dígitos é rejeitado antes de criar ingresso.
- **CA-F03-04 (R03):** Reduzir a lotação de um evento abaixo de `pending + confirmed` é rejeitado sob lock na linha do evento; aumentar a lotação é aceito e libera novas vagas.
- **CA-F03-05 (R06, R11):** O worker persiste `payment_jobs` no Postgres, processa pagamentos em paralelo (concorrência `>= 20`) e só transita o ingresso com `UPDATE ... WHERE id = $1 AND status = 'pending'`, preservando ingressos já `cancelled` ou `refunded`.

### F04 — Checkout na Vitrine & Meus Ingressos
- **CA-F04-01 (R06, R08, R09):** Participante autenticado compra um ingresso na vitrine com cartão de 16 dígitos (`4000000000000001`), recebe resposta imediata (`202`), é levado para `/meus-ingressos` onde vê o ingresso como `pendente` com nome do evento e código único, e ao recarregar em até 5 segundos vê o status `confirmado`.
- **CA-F04-02 (R07):** Quando o evento não tem vaga disponível (inclusive enquanto há compras `pending` de outros canais), a vitrine exibe exatamente **Ingressos esgotados** e a rota de checkout responde `409` com `{"error":"sold_out"}`.
- **CA-F04-03 (R09):** Em "Meus ingressos", cada participante enxerga apenas os próprios ingressos com rótulos de status em português (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`), nome do evento e código único.

### F05 — API de Parceiros (Contrato Fixo)
- **CA-F05-01 (R02, R05):** `GET /api/partner/events` retorna `200` com array JSON na raiz contendo apenas eventos publicados e não cancelados, com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` conforme `R05`.
- **CA-F05-02 (R06, R07, R08, R11):** `POST /api/partner/events/:eventId/purchases` valida estritamente na ordem `401 unauthorized` → `422 invalid_request` → `404 event_not_available` (inexistente, rascunho ou cancelado) → `409 sold_out` → `202 { ticketId, code, status: "pending" }`, incluindo 30 requisições simultâneas sobre lotação 5 retornando exatamente `5×202` e `25×409`.
- **CA-F05-03 (R08, R09):** `GET /api/partner/tickets/:ticketId` retorna `200 { ticketId, code, eventId, status, checkedIn }` para ingressos comprados pela API ou pela vitrine, e `404 {"error":"ticket_not_found"}` para ID inexistente (sem erro `500` para strings arbitrárias).

### F06 — Check-in, Cancelamento Irreversível & Painel do Organizador
- **CA-F06-01 (R10):** Na página de gestão do evento, o check-in aplica a lista de prioridade exata: (1) `Ingresso inválido para este evento` (inexistente ou de outro evento), (2) `Evento cancelado`, (3) `Ingresso não confirmado`, (4) `Ingresso já utilizado`, (5) `Entrada liberada`; o check-in grava `checked_in = true` atomicamente sem mudar o status `confirmed`.
- **CA-F06-02 (R11):** O organizador dono pode cancelar um evento publicado; o cancelamento é irreversível (bloqueia edição, republicação e novas compras), retira o evento da vitrine e da API, converte `confirmed -> refunded` e `pending -> cancelled` em até 10 segundos e mantém esses status mesmo após resposta tardia do gateway (`0003`/`0004`).
- **CA-F06-03 (R12):** O painel do evento exibe os 6 indicadores exatos — **Confirmados** (incluindo quem já fez check-in), **Pendentes**, **Check-ins**, **Vagas disponíveis** (`0` se cancelado), **Receita** (soma de `price_cents` vigente na compra dos `confirmed`, nunca somando `refunded`) e **Estornados** — somando vendas da vitrine e da API de parceiros.
- **CA-F06-04 (R13):** As rotas de check-in, cancelamento e painel exigem sessão do organizador dono do evento; outro organizador, participante ou visitante não acessam nem operam os dados.

---

## 5. Critérios cross-feature (1 por aresta do grafo)

| ID | Aresta | Regras | Critério verificável de integração entre features | Coberto no contrato de |
|---|---|---|---|---|
| `CF-01` | `F02 -> F01` | R01, R04, R13 | Organizador autenticado via sessão de `F01` cria/edita/publica evento em `F02`; visitante (`401`), participante (`403`) e o segundo organizador da seed (`403`) são bloqueados nas rotas e na URL direta `/organizer/events/:eventId` sem vazar dados. | `F02` |
| `CF-02` | `F03 -> F02` | R02, R03, R05 | Compra em `F03` rejeita evento `draft` criado em `F02`, aceita após publicação, reduz `availableSeats` refletido na vitrine de `F02` e bloqueia em `F02` a redução de lotação abaixo de `pending + confirmed`. | `F03` |
| `CF-03` | `F04 -> F01` | R06, R09 | Participante recém-cadastrado pelo fluxo de registro de `F01` realiza compra autenticada na vitrine (`F04`) e vê o ingresso vinculado à própria conta em `/meus-ingressos`, enquanto outro participante não o vê. | `F04` |
| `CF-04` | `F04 -> F03` | R05, R06, R07, R08 | Compra pela vitrine (`F04`) aciona o motor atômico e o gateway simulado de `F03`: nasce `pendente`, passa a `confirmado` em `<= 5s` (cartão `0001`), e exibe **Ingressos esgotados** quando compras `pending`/`confirmed` em `F03` zeram as vagas. | `F04` |
| `CF-05` | `F05 -> F01` | R02, R06 | As três rotas de `F05` consomem o middleware `X-Api-Key` de `F01`, devolvendo `401 {"error":"unauthorized"}` sem chave ou com chave errada antes de qualquer validação de payload ou consulta de evento. | `F05` |
| `CF-06` | `F05 -> F03` | R05, R07, R08 | Compras simultâneas via `F05` (30 requisições em lotação 5) usam o lock transacional de `F03` resultando exatamente em `5×202` e `25×409 sold_out`; compra recusada (`0004`) libera vaga em `GET /api/partner/events`; `GET /api/partner/tickets/:id` enxerga ingressos criados tanto por `F05` quanto pela vitrine (`F04`/`F03`). | `F05` |
| `CF-07` | `F06 -> F02` | R04, R11, R13 | Painel, check-in e cancelamento de `F06` operam dentro da página `/organizer/events/:eventId` de `F02` respeitando ownership de `R13`; após cancelar em `F06`, `F02` remove o evento da vitrine e bloqueia edição e republicação. | `F06` |
| `CF-08` | `F06 -> F03` | R03, R05, R10, R11, R12 | Painel de `F06` soma vendas da vitrine e da API gravadas por `F03` usando o `price_cents` histórico (Receita `R$ 350,00` após reajuste); check-in valida códigos de ambos os canais e atualiza `checkedIn`; cancelamento em `F06` marca `pending -> cancelled` e `confirmed -> refunded` e o worker de `F03` não altera o ingresso quando o cartão `0003` responde após 30–40s. | `F06` |

### Rastreabilidade completa de R01 a R13

| Regra | Critérios no PRD |
|---|---|
| `R01` | `CA-F02-01`, `CF-01` |
| `R02` | `CA-F02-02`, `CA-F05-01`, `CF-02`, `CF-05` |
| `R03` | `CA-F02-03`, `CA-F03-04`, `CF-02`, `CF-08` |
| `R04` | `CA-F02-04`, `CF-01`, `CF-07` |
| `R05` | `CA-F03-01`, `CA-F05-01`, `CF-02`, `CF-04`, `CF-06`, `CF-08` |
| `R06` | `CA-F03-01`, `CA-F03-05`, `CA-F04-01`, `CA-F05-02`, `CF-03`, `CF-04`, `CF-05` |
| `R07` | `CA-F03-02`, `CA-F04-02`, `CA-F05-02`, `CF-04`, `CF-06` |
| `R08` | `CA-F03-03`, `CA-F04-01`, `CA-F05-02`, `CA-F05-03`, `CF-04`, `CF-06` |
| `R09` | `CA-F03-01`, `CA-F04-01`, `CA-F04-03`, `CA-F05-03`, `CF-03` |
| `R10` | `CA-F06-01`, `CF-08` |
| `R11` | `CA-F03-05`, `CA-F05-02`, `CA-F06-02`, `CF-07`, `CF-08` |
| `R12` | `CA-F06-03`, `CF-08` |
| `R13` | `CA-F01-04`, `CA-F02-05`, `CA-F06-04`, `CF-01`, `CF-07` |

---

## 6. Fora de escopo

- Deploy em nuvem, CI remoto ou qualquer ambiente além do ambiente local via Docker.
- Integração com gateway de pagamento real, envio de e-mails, SMS ou notificações push.
- Aplicativo mobile nativo ou refinamento estético/design system avançado.
- Cadastro de contas de organizador pela interface do produto (organizadores vêm exclusivamente da seed).
- Compra de múltiplos ingressos por transação, mapa de assentos numerados, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real por WebSocket/SSE (recarregar a página para consultar novo status atende ao produto).
- Suporte avançado a múltiplos fusos horários (datas usadas no fluxo têm folga de dias).
