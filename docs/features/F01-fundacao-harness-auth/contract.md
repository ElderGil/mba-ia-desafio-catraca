# Contrato — F01: Fundação, Harness, Autenticação & Seed

## 1. Pré-requisitos de ambiente

- Docker com Compose v2 disponível e em execução.
- Porta `3000` livre no host (ou `CATRACA_PORT` configurada).
- Nenhuma chave de pagamento real configurada no ambiente.

## 2. Itens verificáveis

| Item | Verificação (comando ou efeito observável) | Resultado esperado |
|---|---|---|
| `IT-F01-01` | Executar `./scripts/up.sh` e consultar `curl -s http://localhost:3000/api/health` e `curl -sI http://localhost:3000/` | `up.sh` sai com código `0`; `/api/health` responde `200 {"status":"ok","db":"ok"}`; `/` responde `200 text/html`. |
| `IT-F01-02` | Executar `./scripts/down.sh`, verificar `docker ps --filter "label=com.docker.compose.project=catraca"` e testar conexão em `http://localhost:3000/api/health`; em seguida rodar `./scripts/up.sh` novamente | Nenhum container do projeto ativo após `down.sh`; porta `3000` não responde; segundo `./scripts/up.sh` sai `0` sem erro de seed duplicada. |
| `IT-F01-03` | Executar `./scripts/gates.sh` enquanto o ambiente principal está de pé (ou parado) | Sai com código `0`, executa `tsc`, `eslint` e `vitest` em Postgres isolado e não deixa containers `catraca-gates` rodando ao final. |
| `IT-F01-04` | Testar login das 3 contas da seed (`org-a@catraca.dev`, `org-b@catraca.dev`, `participante@catraca.dev`), criar novo participante em `POST /api/auth/register`, conferir `/api/auth/me` e sair em `POST /api/auth/logout` | Logins da seed retornam `200` com papéis corretos; registro cria papel `participant`; logout invalida a sessão (`401` em `/api/auth/me`). |
| `IT-F01-05` | Acessar rota protegida de organizador sem login (`401`) e autenticado como participante (`403`); verificar que não há rota de cadastro de organizador | Visitante recebe `401`; participante recebe `403`; apenas organizadores têm acesso (`200`). |
| `IT-F01-06` | Testar middleware `requirePartnerApiKey` sem `X-Api-Key`, com chave inválida e com `catraca-partner-dev-key-2026` | Sem chave e chave inválida retornam `401` com `{"error":"unauthorized"}`; chave válida prossegue. |

## 3. Mapeamento PRD → Contrato

| Critério no PRD | Regras do brief | Itens do contrato |
|---|---|---|
| `CA-F01-01` | — | `IT-F01-01` |
| `CA-F01-02` | — | `IT-F01-02` |
| `CA-F01-03` | — | `IT-F01-03` |
| `CA-F01-04` | `R13` | `IT-F01-04`, `IT-F01-05` |
| `CA-F01-05` | — | `IT-F01-06` |
