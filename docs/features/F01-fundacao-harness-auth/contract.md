# Contrato — F01: Fundação, Harness, Autenticação & Seed

## Pré-requisitos de ambiente

- Docker com Compose v2 e `curl` disponíveis.
- Nenhuma chave externa configurada.

## Itens verificáveis

- **C-F01-01 (Subida limpa com seed):** Executar `./scripts/up.sh`. Deve sair com código `0`, imprimir `$WEB`/`$API` (`http://localhost:3000`) e credenciais; `GET http://localhost:3000/api/health` retorna `200 {"status":"ok","db":"ok"}` e `GET http://localhost:3000/` retorna `200` (HTML da aplicação).
- **C-F01-02 (Seed idempotente e contas padrão):** Fazer `POST /api/auth/login` com `org-a@catraca.dev` / `OrgA@1234`, `org-b@catraca.dev` / `OrgB@1234` e `participante@catraca.dev` / `Part@1234` — todos retornam `200` com o papel correto (`organizer`, `organizer`, `participant`).
- **C-F01-03 (Derrubar e subir de novo):** Executar `./scripts/down.sh`; confirmar que `curl http://localhost:3000/api/health` falha (porta fechada) e `docker ps` não lista containers do projeto `catraca`. Executar `./scripts/up.sh` novamente; deve sair com código `0` e os 3 logins da seed continuam funcionando sem erro de duplicação.
- **C-F01-04 (Gates isolados):** Executar `./scripts/gates.sh`. Deve rodar typecheck, lint e testes automatizados em ambiente isolado, sair com código `0`, sem deixar containers `catraca-gates` em `docker ps` e sem derrubar a aplicação principal.
- **C-F01-05 (Autocadastro de participante e isolamento de área de organizador — R13):** Registrar novo participante via `POST /api/auth/register` (`201`, papel `participant`), consultar `GET /api/auth/me` (`200`) e fazer `POST /api/auth/logout` (`204`). Verificar que rota protegida de organizador retorna `401` sem login e `403` para participante autenticado.
- **C-F01-06 (Middleware `X-Api-Key`):** Testar rota/middleware de chave de parceiro sem cabeçalho `X-Api-Key` e com chave inválida; ambos retornam `401` com `{"error":"unauthorized"}`.

## Mapeamento PRD → Contrato

| Critério no PRD | Itens do contrato |
|---|---|
| `CA-F01-01` | `C-F01-01`, `C-F01-02` |
| `CA-F01-02` | `C-F01-03` |
| `CA-F01-03` | `C-F01-04` |
| `CA-F01-04` (`R13`) | `C-F01-05` |
| `CA-F01-05` | `C-F01-06` |
