# Contrato — F02: Eventos, Vitrine Pública & Gestão do Organizador

## 1. Pré-requisitos de ambiente

- `F01` implementada e aprovada; ambiente rodando via `./scripts/up.sh` em `http://localhost:3000`.
- Contas da seed (`org-a@catraca.dev`, `org-b@catraca.dev`, `participante@catraca.dev`) ativas.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F02-01` | Como Organizador A, criar evento E1 válido (data futura, lotação 2, R$ 100,00) e tentar criar evento com data de ontem via `POST /api/organizer/events` e via UI; tentar também editar E1 colocando data no passado | Criação válida retorna `201` com `status: "draft"`; criação e edição com data passada retornam `422` e são rejeitadas na UI. |
| `IT-F02-02` | Com E1 em `draft`, consultar `GET /api/events` (deslogado) e abrir a vitrine `/`; em seguida chamar `POST /api/organizer/events/:id/publish` e repetir a consulta | Em `draft`, E1 não aparece em `GET /api/events` nem na vitrine; após publicar, E1 aparece com `priceCents: 10000` e `availableSeats: 2`. |
| `IT-F02-03` | Como Organizador A, editar E1 via `PATCH /api/organizer/events/:id` (e UI da página de gestão) aumentando lotação para 3 e mudando preço para R$ 150,00 | Retorna `200` com `capacity: 3` e `priceCents: 15000`, refletido na página `/organizer/events/:eventId` e na vitrine. |
| `IT-F02-04` | Verificar acesso à URL `/organizer/events/:eventId` de E1 como Organizador A | Página carrega os dados de E1 e oferece edição e publicação. |
| `IT-F02-05` | Como Organizador B, listar `/api/organizer/events` e acessar `/api/organizer/events/<E1>` e `/organizer/events/<E1>` diretamente; repetir como participante da seed e como visitante deslogado | Lista de B não contém E1; API retorna `403` para B e participante, `401` para visitante, sem qualquer campo de E1 no corpo; UI não exibe nome, números nem ingressos de E1. |
| `IT-F02-06` | Executar `./scripts/gates.sh` | Typecheck, lint e testes `f01` + `f02` passam com código `0`. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F02-01` | `R01` | `IT-F02-01` |
| `CA-F02-02` | `R02` | `IT-F02-02` |
| `CA-F02-03` | `R03` | `IT-F02-03` |
| `CA-F02-04` | `R04` | `IT-F02-04` |
| `CA-F02-05` | `R13` | `IT-F02-05` |
| `CF-01` (`F02 -> F01`) | `R01`, `R04`, `R13` | `IT-F02-01`, `IT-F02-04`, `IT-F02-05` |
