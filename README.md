# Sobra Boa — API

> Projeto acadêmico em desenvolvimento.

API REST da plataforma **Sobra Boa**: padarias, cafeterias, confeitarias e
empórios publicam alimentos excedentes com 50% a 70% de desconto, e
consumidores encontram essas ofertas com filtros por tipo de comércio,
categoria, desconto e localização.

## O que a API faz (fatias 1 e 2)

- **Autenticação**: cadastro e login com token JWT, **refresh token**
  (renova o login sem pedir a senha de novo) e logout (revoga o
  refresh).
- **Estabelecimentos**: CRUD completo (criar, listar, ver, atualizar,
  remover) — só o dono mexe no próprio comércio.
- **Produtos excedentes**: CRUD completo, sempre vinculado a um
  estabelecimento.
- **Vitrine pública**: lista de produtos disponíveis com filtros por tipo
  de estabelecimento, categoria, faixa de desconto, cidade e bairro,
  ordenação por desconto ou por validade, e **paginação**.
- **Seed**: popula o banco com 4 estabelecimentos fictícios de
  Brasília/DF e 12 produtos de exemplo.
- **Endurecimento**: rate limiting (teto de tentativas por IP),
  cabeçalhos de segurança (helmet), CORS configurável e `trust proxy`
  para rodar atrás do proxy do Render.

## Stack

| Tecnologia | Para quê |
|---|---|
| Node.js 20+ | Runtime |
| TypeScript (strict) | Tipagem e segurança em tempo de desenvolvimento |
| Express | Servidor HTTP e rotas |
| PostgreSQL 16 (`pg`) | Banco de dados relacional |
| JSON Web Token | Login por token (sem sessão no servidor) |
| bcryptjs | Hash de senha |
| Zod | Validação de tudo o que chega pela API |
| express-rate-limit | Limite de requisições por IP |
| helmet | Cabeçalhos HTTP de segurança |
| cors | Libera o frontend de chamar a API |
| Vitest + supertest | Testes automatizados |

## Estrutura do projeto

```
src/
├── index.ts                  # ponto de entrada: cria tabelas e sobe o servidor
├── app.ts                    # monta o Express (separado para os testes usarem)
├── config.ts                 # lê as variáveis de ambiente (e exige o JWT_SECRET)
├── db.ts                     # conexão com o Postgres + criação das tabelas
├── schemas.ts                # validação com Zod (cadastro, login, comércio, produto)
├── seed.ts                   # dados de exemplo (npm run seed)
├── tokens.ts                 # access token (JWT 1 dia) e refresh token (opaco, 30 dias)
├── rateLimit.ts              # limites de requisições por IP (auth e vitrine)
├── middleware/
│   └── auth.ts               # verifica o token JWT e identifica o usuário
└── routes/
    ├── auth.ts               # POST /auth/cadastro, /login, /refresh e /logout
    ├── estabelecimentos.ts  # CRUD de estabelecimentos
    └── produtos.ts           # CRUD de produtos + vitrine pública com filtros
render.yaml                   # deploy no Render (ainda não aplicado)
tests/
├── setup.ts                  # prepara o banco de testes
├── auth.test.ts              # testes de cadastro e login
├── produtos.test.ts          # testes de produtos, filtros e permissões
├── paginacao.test.ts         # testes de paginação da vitrine
├── refresh.test.ts           # testes de refresh token e logout
└── rate-limit.test.ts        # testes de rate limiting (429)
```

## Como rodar

### 1. Subir o banco de dados

**Opção A — Docker (recomendado):**

```bash
docker compose up -d
```

Isso sobe um PostgreSQL 16 na porta 5432, com o banco `sobra_boa`
criado. Para parar: `docker compose down`.

**Opção B — PostgreSQL instalado na máquina (Ubuntu/Debian):**

```bash
sudo apt install postgresql
sudo pg_ctlcluster 16 main start
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'postgres';"
sudo -u postgres psql -c "CREATE DATABASE sobra_boa;"
sudo -u postgres psql -c "CREATE DATABASE sobra_boa_teste;"
```

### 2. Configurar as variáveis de ambiente

```bash
cp .env.example .env
```

Depois edite o `.env` e preencha o `JWT_SECRET` com um valor aleatório
qualquer (ex.: uma sequência longa de letras e números). O servidor não
inicia sem ele — é de propósito: segredo nunca fica escrito no código.

Outras variáveis opcionais (ver `.env.example`): `CORS_ORIGIN` (origem
permitida pelo CORS, padrão `*`) e `RATE_LIMIT_AUTH_MAX` /
`RATE_LIMIT_VITRINE_MAX` (tetos de requisições por 15 minutos, padrões
10 e 100).

O `.env` já está no `.gitignore` e **nunca** deve ser enviado ao
repositório.

### 3. Instalar e rodar

```bash
npm install
npm run seed    # cria as tabelas e insere os dados de exemplo
npm run dev     # servidor em http://localhost:3000
```

Outros comandos: `npm test` (testes), `npm run build` (compila para
`dist/`) e `npm start` (roda a versão compilada).

### Contas de demonstração (seed)

Senha de todas: `senha123` — só para ambiente local.

| E-mail | Conta |
|---|---|
| `padaria@exemplo.com` | Padaria Pão Dourado (Asa Sul) |
| `cafe@exemplo.com` | Café Aroma Central (Taguatinga) |
| `confeitaria@exemplo.com` | Doce Encanto Confeitaria (Águas Claras) |
| `emporio@exemplo.com` | Empório Sabor da Terra (Guará) |
| `cliente@exemplo.com` | Cliente |

## Endpoints

Base: `http://localhost:3000`

### Saúde

| Método | Rota | Descrição |
|---|---|---|
| GET | `/saude` | Verifica se a API está no ar (`{"ok": true}`) |

### Autenticação

| Método | Rota | Descrição |
|---|---|---|
| POST | `/auth/cadastro` | Cria a conta e devolve access + refresh token |
| POST | `/auth/login` | Entra com e-mail e senha e devolve access + refresh token |
| POST | `/auth/refresh` | Troca um refresh token por access novo (+ refresh novo) |
| POST | `/auth/logout` | Revoga o refresh token (devolve 204) |

Corpo do cadastro: `{ "nome", "email", "senha", "tipo": "cliente" | "estabelecimento" }`.

Corpo do refresh e do logout: `{ "refresh_token": "..." }`.

### Estabelecimentos

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/estabelecimentos` | — | Lista todos os comércios |
| GET | `/estabelecimentos/:id` | — | Detalhe de um comércio |
| POST | `/estabelecimentos` | Sim | Cria o comércio da conta logada (uma por conta, tipo `estabelecimento`) |
| PUT | `/estabelecimentos/:id` | Sim (dono) | Atualiza o comércio |
| DELETE | `/estabelecimentos/:id` | Sim (dono) | Remove o comércio (e os produtos dele) |

### Produtos

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/produtos` | — | Vitrine pública, com filtros e ordenação |
| GET | `/produtos/:id` | — | Detalhe de um produto |
| POST | `/estabelecimentos/:id/produtos` | Sim (dono) | Publica um produto no comércio |
| PUT | `/produtos/:id` | Sim (dono) | Atualiza um produto |
| DELETE | `/produtos/:id` | Sim (dono) | Remove um produto |

**Filtros da vitrine** (query string, todos opcionais):

```
/produtos?tipo_estabelecimento=padaria&categoria=bolos&desconto_min=50&desconto_max=70&cidade=Brasília&bairro=Asa%20Sul&ordenar=desconto&page=2&limit=10
```

- `tipo_estabelecimento`: `padaria`, `cafeteria`, `confeitaria` ou `emporio`
- `categoria`: texto (ex.: `bolos`, `pães`, `doces`)
- `desconto_min` / `desconto_max`: números de 0 a 100
- `cidade` / `bairro`: busca parcial (não precisa escrever o nome todo)
- `ordenar`: `desconto` (maior desconto primeiro) ou `validade` (vence
  antes primeiro). Sem ele, mostra os mais recentes primeiro.
- `page`: número da página (começa em 1). `limit`: itens por página
  (padrão 10, máximo 50 — pedir mais que 50 devolve 50).

Só aparecem na vitrine os produtos com quantidade maior que zero.

**Resposta da vitrine** — os produtos vêm em `dados`, com os
metadados da paginação em `paginacao`:

```json
{
  "dados": [ { "id": "...", "nome": "Bolo de cenoura", "...": "..." } ],
  "paginacao": { "total": 12, "pagina": 1, "limite": 10, "total_paginas": 2 }
}
```

**Exemplo de criação de produto** (com o token no cabeçalho
`Authorization: Bearer <token>`):

```bash
curl -X POST http://localhost:3000/estabelecimentos/<id>/produtos \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "nome": "Bolo de cenoura",
    "categoria": "bolos",
    "preco_original": 45,
    "preco_desconto": 18,
    "quantidade": 4,
    "data_validade": "2026-12-10"
  }'
```

## Como o projeto funciona por dentro

### Autenticação (login com JWT + refresh token)

1. No cadastro, a senha passa pelo **bcrypt** e só o hash vai ao banco —
   a senha original nunca é guardada.
2. No login, a API compara a senha enviada com o hash. Se bater, ela
   cria dois tokens:
   - **Access token (JWT, 1 dia)**: o "crachá" que o cliente mostra
     nas rotas protegidas (`Authorization: Bearer <token>`). É curto
     de propósito: se vazar, só vale por 1 dia. Na fatia 1 ele durava
     7 dias — a mudança foi possível porque agora o refresh faz o
     trabalho de manter a sessão (ver abaixo).
   - **Refresh token (opaco, 30 dias)**: uma sequência aleatória que
     serve só para pedir um access novo, sem digitar a senha. Ele não
     é um JWT: o que vai ao banco (tabela `refresh_tokens`) é o **hash
     SHA-256** dele — nunca o token em texto. Se o banco vazar, o hash
     não serve para se passar pelo usuário (mesmo princípio do hash
     de senha).
3. Quando o access expira, o cliente chama `POST /auth/refresh` com
   o refresh token e recebe um access novo **e um refresh novo**
   (rotação: o refresh antigo é revogado na hora — cada refresh só
   pode ser usado uma vez).
4. `POST /auth/logout` revoga o refresh token. Depois disso, ele não
   renova mais nada, mesmo dentro dos 30 dias.
5. Nas rotas protegidas, o middleware `auth.ts` verifica a assinatura
   do access token e coloca o usuário em `req.usuario`.
6. O segredo que assina o token (`JWT_SECRET`) existe **só** na variável
   de ambiente. Se ele não estiver definido, o servidor nem inicia.

### Banco de dados (4 tabelas)

- **usuarios**: `id`, `nome`, `email` (único), `senha_hash`,
  `tipo` (`cliente` ou `estabelecimento`).
- **estabelecimentos**: `id`, `usuario_id` (único — uma conta tem no
  máximo um comércio), `nome`, `tipo` (`padaria`, `cafeteria`,
  `confeitaria` ou `emporio`), `endereco`, `cidade`, `bairro`,
  `telefone`, `horario_abertura`, `horario_fechamento`.
- **produtos**: `id`, `estabelecimento_id`, `nome`, `descricao`,
  `categoria`, `preco_original`, `preco_desconto`, `quantidade`,
  `data_validade`.
- **refresh_tokens**: `id`, `usuario_id`, `token_hash` (SHA-256 do
  refresh token, único), `expira_em`, `revogado`, `criado_em`.

As tabelas são criadas automaticamente na inicialização (`criarTabelas()`
em `db.ts`), então não há migração manual para rodar. Apagar um
estabelecimento apaga os produtos dele (`ON DELETE CASCADE`); apagar
um usuário apaga os refresh tokens dele.

### O desconto

O desconto não é um campo salvo — ele é **calculado na consulta**:

```
desconto (%) = (preço original − preço com desconto) ÷ preço original × 100
```

Ele aparece na resposta como `desconto_percentual` e é usado para
filtrar (`desconto_min`/`desconto_max`) e ordenar (`ordenar=desconto`).

### Validação e segurança

- **Zod** valida corpo, query e regras de negócio antes de qualquer
  acesso ao banco (ex.: preço com desconto não pode passar do original).
- Todas as consultas usam **parâmetros** (`$1`, `$2`...) — texto enviado
  pelo usuário nunca é colado direto na query.
- Só o dono altera ou remove o próprio estabelecimento e os próprios
  produtos (a API compara o `usuario_id` com o do token e devolve 403
  se for outra pessoa).
- **Rate limiting**: no máximo 10 tentativas por IP a cada 15 minutos
  nas rotas de autenticação (`/auth/*`) e 100 na vitrine
  (`GET /produtos`). Quem passa do limite recebe 429 com a mensagem
  "Muitas requisições. Tente novamente em alguns minutos." O limite
  da autenticação é restrito para travar força bruta de senha; o da
  vitrine é generoso para não atrapalhar quem navega. Os valores
  podem ser ajustados por variável de ambiente (`RATE_LIMIT_AUTH_MAX`
  e `RATE_LIMIT_VITRINE_MAX`).
- **helmet**: cabeçalhos HTTP de segurança com os padrões da biblioteca.
- **CORS**: a origem permitida vem da variável `CORS_ORIGIN`
  (padrão `*` — em produção, trocar pelo endereço do frontend).
- **trust proxy**: o Express confia no proxy do Render para saber o
  IP real do cliente (sem isso, o rate limit contaria todos os
  visitantes como um único IP).

Limitação conhecida: o rate limit guarda os contadores em memória.
Com uma única instância (caso do Render gratuito) funciona bem; com
várias instâncias rodando ao mesmo tempo, cada uma contaria
separado — aí seria preciso um armazenamento compartilhado (ex.:
Redis).

### Preparo para produção

O arquivo `render.yaml` (Blueprint do Render) já está pronto — ele
cria o serviço web (Node) e o banco PostgreSQL. O deploy em si é
uma etapa separada: primeiro o código precisa estar no GitHub, e
depois o Render é conectado ao repositório. O `JWT_SECRET` não está
no arquivo: ele precisa ser preenchido no painel do Render
(`sync: false`).

### Testes

`npm test` roda 42 testes (Vitest + supertest) contra um banco separado
(`sobra_boa_teste`), cobrindo cadastro/login, refresh e logout
(rotação, token inválido/expirado, revogação), criação de produto
válida e inválida, permissões de dono, todos os filtros da vitrine,
paginação (página 2, limite, total, limite acima de 50, filtro +
paginação) e rate limiting (429 ao passar do teto). Os testes não
precisam do servidor rodando: eles importam o app diretamente.

## Status

Fatia 1 concluída: scaffold, autenticação, CRUD de estabelecimentos e
produtos, vitrine com filtros, seed e testes. Fatia 2 concluída:
rate limiting, paginação da vitrine, refresh token com rotação e
logout, helmet/CORS/trust proxy e `render.yaml`. Sem deploy e sem
demo online por enquanto — o próximo passo é colocar o código no
GitHub e fazer o deploy no Render.
