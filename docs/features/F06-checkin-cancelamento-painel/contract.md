# Contrato — F06: Check-in, Cancelamento Irreversível & Painel do Organizador

## 1. Pré-requisitos de ambiente

- `F01`, `F02` e `F03` implementadas e aprovadas.
- Ambiente rodando via `./scripts/up.sh` em `http://localhost:3000`.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F06-01` | Em evento E1 publicado com 2 ingressos a R$ 100,00 (vitrine + API) e 1 ingresso a R$ 150,00 após edição de preço, consultar `GET /api/organizer/events/:id/dashboard` e abrir `/organizer/events/:id` | Painel exibe: `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 350,00` (`revenueCents: 35000`), `Estornados: 0`. |
| `IT-F06-02` | Exercitar `POST /api/organizer/events/:id/checkin` (e UI) para os 5 cenários de `R10`: (a) código confirmado válido `C1`; (b) `C1` novamente; (c) código `declined` ou `pending` `C2`; (d) código inexistente `ZZZZZZZZ` e código de outro evento `C3`; (e) código `C6` em evento cancelado | Mensagens exatas: (a) **`Entrada liberada`** (painel passa a `Check-ins: 1`, `Confirmados` continua incluindo `C1`); (b) **`Ingresso já utilizado`**; (c) **`Ingresso não confirmado`**; (d) **`Ingresso inválido para este evento`**; (e) **`Evento cancelado`**. |
| `IT-F06-03` | Em evento E3 publicado com 1 ingresso `pending` (`0003`, lento) e 1 ingresso `confirmed` (`0001`), executar `POST /api/organizer/events/:id/cancel` antes da resposta de `0003`, verificar vitrine, tentativa de edição/republicação, status dos ingressos em `<= 10s` e novamente após a resposta tardia do gateway | E3 sai de `GET /api/events`; edição e republicação retornam `409` (e UI bloqueia edição); em `<= 10s` o `confirmed` vira `refunded` e o `pending` vira `cancelled`; após resposta tardia de `0003`, continua `cancelled`; painel mostra `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00`, `Estornados: 1`. |
| `IT-F06-04` | Chamar `dashboard`, `checkin` e `cancel` de E1 autenticado como Organizador B, participante e visitante | Organizador B e participante recebem `403`, visitante recebe `401`, sem vazar nenhum dado de E1. |
| `IT-F06-05` | Executar `./scripts/gates.sh` | Typecheck, lint e testes incluindo `f06-operations.test.ts` passam com código `0`. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F06-01` | `R10` | `IT-F06-02` |
| `CA-F06-02` | `R11` | `IT-F06-03` |
| `CA-F06-03` | `R12` | `IT-F06-01`, `IT-F06-03` |
| `CA-F06-04` | `R13` | `IT-F06-04` |
| `CF-07` (`F06 -> F02`) | `R04`, `R11`, `R13` | `IT-F06-03`, `IT-F06-04` |
| `CF-08` (`F06 -> F03`) | `R03`, `R05`, `R10`, `R11`, `R12` | `IT-F06-01`, `IT-F06-02`, `IT-F06-03` |
