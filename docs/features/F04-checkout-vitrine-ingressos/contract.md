# Contrato — F04: Checkout na Vitrine & Meus Ingressos

## 1. Pré-requisitos de ambiente

- `F01`, `F02` e `F03` implementadas e aprovadas.
- Ambiente rodando via `./scripts/up.sh` em `http://localhost:3000`.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F04-01` | Cadastrar participante novo em `/cadastro` (`POST /api/auth/register`), comprar ingresso de evento publicado com cartão `4000000000000001` na vitrine (`POST /api/events/:eventId/purchases`) e consultar `/meus-ingressos` (`GET /api/me/tickets`) imediatamente e novamente após ~4s | Compra responde `202` com `status: "pending"` sem esperar o gateway; redireciona para `/meus-ingressos` mostrando evento, status **`pendente`** e código único; ao recarregar em `<= 5s`, status passa a **`confirmado`**. |
| `IT-F04-02` | Consultar `GET /api/me/tickets` autenticado como o participante da seed (que não fez a compra do `IT-F04-01`) | Não retorna os ingressos do outro participante (lista isolada por conta). |
| `IT-F04-03` | Preencher todas as vagas de um evento (incluindo compra `pending` com cartão `0004`), abrir a vitrine `/` e tentar `POST /api/events/:eventId/purchases` | Vitrine exibe exatamente **`Ingressos esgotados`**; API retorna `409` com `{"error":"sold_out"}`. |
| `IT-F04-04` | Validar rótulos de status na UI (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e compra com cartão fora de 16 dígitos | Rótulos em português conferem com a tabela do brief; cartão inválido responde `422` antes de criar ingresso. |
| `IT-F04-05` | Executar `./scripts/gates.sh` | Typecheck, lint e testes incluindo `f04-storefront-checkout.test.ts` passam com código `0`. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F04-01` | `R06`, `R08`, `R09` | `IT-F04-01` |
| `CA-F04-02` | `R07` | `IT-F04-03` |
| `CA-F04-03` | `R09` | `IT-F04-01`, `IT-F04-02`, `IT-F04-04` |
| `CF-03` (`F04 -> F01`) | `R06`, `R09` | `IT-F04-01`, `IT-F04-02` |
| `CF-04` (`F04 -> F03`) | `R05`, `R06`, `R07`, `R08` | `IT-F04-01`, `IT-F04-03`, `IT-F04-04` |
