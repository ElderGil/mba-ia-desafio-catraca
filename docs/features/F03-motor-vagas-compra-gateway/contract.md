# Contrato — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

## Pré-requisitos de ambiente

- `F01` e `F02` aprovadas; Postgres disponível via `./scripts/gates.sh` e `./scripts/up.sh`.

## Itens verificáveis

- **C-F03-01 (Criação assíncrona com snapshot e vaga ocupada — R05, R06, R09):** `createPurchase` em evento publicado retorna imediatamente (`< 500ms`) com `status = 'pending'`, `code` único de 8 chars e `price_cents` igual ao preço vigente do evento; `availableSeats` cai em 1 imediatamente (incluindo na listagem de `GET /api/events`). Cartão fora de 16 dígitos é rejeitado antes de criar registro em `tickets`.
- **C-F03-02 (Rejeição em rascunho e bloqueio de redução de lotação — R02, R03, CF-02):** `createPurchase` em evento `draft` de `F02` falha com `event_not_available`; após publicar e ocupar 2 vagas, `PATCH /api/organizer/events/:id` tentando reduzir `capacity` para `1` falha com `409`, enquanto aumentar para `3` e mudar o preço funciona (e nova compra grava o novo `price_cents` sem alterar os anteriores).
- **C-F03-03 (Concorrência sob 30 compras simultâneas — R07):** Em duas rodadas independentes com eventos novos de lotação `5`, disparar 30 chamadas simultâneas de `createPurchase`; em ambas as rodadas, exatamente `5` criam ingressos `pending` e `25` falham com `sold_out`, e o banco contém exatamente `5` registros `pending`/`confirmed` por evento.
- **C-F03-04 (Gateway simulado e liberação de vaga — R08):** Verificar mapeamento dos 5 casos do gateway (`0001` aprova 2–5s, `0002`/outros recusam 2–5s, `0003` aprova 30–40s, `0004` recusa 30–40s) e confirmar que recusa muda status para `declined` e devolve `+1` em `availableSeats`.
- **C-F03-05 (Proteção contra resposta tardia e durabilidade — R06, R11):** Marcar um ingresso `pending` como `cancelled` antes do `payment_job` concluir; quando o worker processa o job `approved`, o ingresso permanece `cancelled` (jamais volta a `confirmed`).
- **C-F03-06 (Gates verdes):** `./scripts/gates.sh` sai com código `0` executando todos os testes acima sem erro.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F03-01` (`R05`, `R06`, `R09`) | `C-F03-01` |
| `CA-F03-02` (`R07`) | `C-F03-03` |
| `CA-F03-03` (`R08`) | `C-F03-04` |
| `CA-F03-04` (`R03`) | `C-F03-02` |
| `CA-F03-05` (`R06`, `R11`) | `C-F03-05` |
| `CF-02` (`F03 -> F02`) | `C-F03-01`, `C-F03-02`, `C-F03-06` |
