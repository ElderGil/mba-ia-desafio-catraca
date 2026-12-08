# Contrato — F03: Motor de Vagas, Compra Assíncrona & Gateway Simulado

## 1. Pré-requisitos de ambiente

- `F01` e `F02` implementadas e aprovadas.
- Docker disponível para `./scripts/gates.sh` e `./scripts/up.sh`.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F03-01` | Teste de integração criando compra em evento publicado via `createPurchase` | Retorna imediatamente com `status: "pending"`, `code` único de 8 caracteres e `priceCents` igual ao preço vigente; `availableSeats` cai em 1 na vitrine (`GET /api/events`). |
| `IT-F03-02` | Teste de integração tentando comprar em evento `draft` e com cartão fora de 16 dígitos | Evento `draft` rejeita com `EventNotAvailableError`; cartão inválido rejeita antes de criar ingresso ou ocupar vaga. |
| `IT-F03-03` | Teste de concorrência disparando 30 chamadas `Promise.all` de `createPurchase` em dois eventos novos com lotação 5 | Em ambas as rodadas: exatamente 5 compras criadas (`pending`), 25 rejeitadas com `SoldOutError`, e `COUNT(*)` no banco igual a 5. |
| `IT-F03-04` | Teste do gateway simulado para finais `0001`, `0002`, `0003`, `0004` e `9999`, validando também os intervalos padrão configurados (`2–5s` e `30–40s`) | `0001` e `0003` aprovam (`confirmed`); `0002`, `0004` e `9999` recusam (`declined`) e liberam a vaga (`availableSeats` volta a subir). |
| `IT-F03-05` | Com 2 vagas ocupadas (`pending`/`confirmed`), chamar `PATCH /api/organizer/events/:id` tentando reduzir lotação para 1 e depois aumentar para 3 | Redução para 1 retorna `409`; aumento para 3 retorna `200` e `availableSeats` aumenta em 1. |
| `IT-F03-06` | Marcar um ingresso `pending` como `cancelled` no banco enquanto seu `payment_job` (`0003`) ainda está pendente, deixar o worker processar o job e reler o ingresso | Ingresso permanece `cancelled` (atualização condicional `WHERE status = 'pending'` ignora a resposta tardia). |
| `IT-F03-07` | Executar `./scripts/gates.sh` | Typecheck, lint e todas as suítes (`f01`, `f02`, `f03`) passam com código `0`. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F03-01` | `R05`, `R06`, `R09` | `IT-F03-01` |
| `CA-F03-02` | `R07` | `IT-F03-03` |
| `CA-F03-03` | `R08` | `IT-F03-02`, `IT-F03-04` |
| `CA-F03-04` | `R03` | `IT-F03-05` |
| `CA-F03-05` | `R06`, `R11` | `IT-F03-06` |
| `CF-02` (`F03 -> F02`) | `R02`, `R03`, `R05` | `IT-F03-01`, `IT-F03-02`, `IT-F03-05` |
