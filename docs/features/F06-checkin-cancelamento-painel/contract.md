# Contrato — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

## Pré-requisitos de ambiente

- `F01`, `F02` e `F03` aprovadas; ambiente no ar via `./scripts/up.sh`.

## Itens verificáveis

- **C-F06-01 (Ordem estrita de check-in — R10, CF-08):** Testar as 5 situações em `POST /api/organizer/events/:id/checkin` e na UI de gestão:
  1. Código inexistente (`ZZZZZZZZ`) e código pertencente a outro evento → **`Ingresso inválido para este evento`**
  2. Ingresso do próprio evento já cancelado (mesmo com status `refunded`) → **`Evento cancelado`**
  3. Ingresso do evento em `pending` ou `declined` → **`Ingresso não confirmado`**
  4. Ingresso `confirmed` na primeira tentativa → **`Entrada liberada`** (`checkedIn` passa a `true`, `status` continua `confirmed`)
  5. Mesmo código na segunda tentativa → **`Ingresso já utilizado`**
- **C-F06-02 (Cancelamento irreversível + resposta tardia do gateway — R11, CF-07, CF-08):** Em evento publicado com 1 ingresso `confirmed` e 1 ingresso `pending` (cartão `0003` em voo): cancelar via `POST /api/organizer/events/:id/cancel`. Verificar:
  - evento sai da vitrine (`GET /api/events`) e recusa compras (`404 event_not_available`);
  - `PATCH /api/organizer/events/:id` e `POST /api/organizer/events/:id/publish` são rejeitados (`409`) e a UI bloqueia edição;
  - em `< 10s`, o `confirmed` vira `refunded` e o `pending` vira `cancelled`;
  - após a resposta tardia do gateway de `F03`, o ingresso `cancelled` continua `cancelled` (jamais vira `confirmed`).
- **C-F06-03 (Painel consolidado e receita histórica — R05, R12, CF-08):** Com 2 compras a `R$ 100,00` (vitrine + API) e 1 compra a `R$ 150,00` após reajuste (total 3 confirmados, 1 check-in): `GET /api/organizer/events/:id/dashboard` e a UI exibem `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 1`, `Vagas disponíveis: 0`, `Receita: R$ 350,00`, `Estornados: 0`. Em evento cancelado com 1 estornado e 1 cancelado, exibe `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00`, `Estornados: 1`.
- **C-F06-04 (Isolamento de acesso — R13, CF-07):** Organizador B, participante e visitante são bloqueados (`403`/`401`) nas rotas de check-in, cancelamento e painel de um evento de Organizador A, sem vazar nenhum dado.
- **C-F06-05 (Gates verdes):** `./scripts/gates.sh` sai com código `0` passando os testes de `F06`.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F06-01` (`R10`) | `C-F06-01` |
| `CA-F06-02` (`R11`) | `C-F06-02` |
| `CA-F06-03` (`R12`) | `C-F06-03` |
| `CA-F06-04` (`R13`) | `C-F06-04` |
| `CF-07` (`F06 -> F02`) | `C-F06-02`, `C-F06-04` |
| `CF-08` (`F06 -> F03`) | `C-F06-01`, `C-F06-02`, `C-F06-03`, `C-F06-05` |
