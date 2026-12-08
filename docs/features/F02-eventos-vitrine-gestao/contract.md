# Contrato — F02: Eventos, Vitrine Pública & Gestão do Organizador

## Pré-requisitos de ambiente

- `F01` aprovada e ambiente no ar via `./scripts/up.sh`.

## Itens verificáveis

- **C-F02-01 (Criação e rejeição de data passada — R01):** Autenticado como Organizador A, criar evento com nome, data futura, local, lotação `2` e preço `10000` (`201`, status `draft`). Tentar criar e editar evento com data no passado, lotação `0` ou preço `0` → rejeitado com `422`.
- **C-F02-02 (Rascunho fora da vitrine e publicado visível — R02):** Com evento em `draft`, `GET /api/events` (sem login) não o inclui; após `POST /api/organizer/events/:id/publish` (`200`, `published`), `GET /api/events` e a vitrine `/` exibem o evento com `availableSeats: 2` e `priceCents: 10000`.
- **C-F02-03 (Edição de preço e lotação — R03):** Como Organizador A, atualizar preço para `15000` e lotação para `3` via `PATCH /api/organizer/events/:id` → `200`, refletindo na vitrine e na página de gestão.
- **C-F02-04 (Página de gestão com URL própria — R04):** A rota `/organizer/events/:eventId` abre para o Organizador A mostrando os dados do evento, formulário de edição e ação de publicação.
- **C-F02-05 (Isolamento entre organizadores e perfis — R13 / CF-01):**
  - Como Organizador B: `GET /api/organizer/events` não lista o evento de A; `GET/PATCH /api/organizer/events/:idDeA` retorna `403` sem nenhum campo de A; abrir `/organizer/events/:idDeA` no front não exibe nome, números ou dados de A.
  - Como Participante: `GET /api/organizer/events` e `GET /api/organizer/events/:idDeA` retornam `403`.
  - Como Visitante (sem cookie): retornam `401`.
- **C-F02-06 (Gates verdes):** `./scripts/gates.sh` sai com código `0` incluindo os testes de `F02`.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F02-01` (`R01`) | `C-F02-01` |
| `CA-F02-02` (`R02`) | `C-F02-02` |
| `CA-F02-03` (`R03`) | `C-F02-03` |
| `CA-F02-04` (`R04`) | `C-F02-04` |
| `CA-F02-05` (`R13`) | `C-F02-05` |
| `CF-01` (`F02 -> F01`) | `C-F02-05`, `C-F02-06` |
