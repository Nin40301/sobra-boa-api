/**
 * tests/setup.ts — preparação do banco de testes.
 *
 * Roda antes de cada arquivo de teste (ver vitest.config.ts):
 * 1. Define as variáveis de ambiente de teste (segredo de teste e
 *    banco `sobra_boa_teste` — separado do banco de desenvolvimento).
 * 2. Cria as tabelas.
 * 3. Limpa as tabelas antes de cada teste, para um teste nunca
 *    enxergar os dados do outro.
 *
 * ATENÇÃO (pegadinha real): os `import`s são içados (hoisting) e
 * executam ANTES das linhas de `process.env` abaixo. Por isso o
 * `../src/db` é importado de forma dinâmica dentro do `beforeAll` —
 * se fosse um import estático no topo, o `config.ts` carregaria
 * antes das variáveis de teste existirem e usaria os valores do
 * `.env` (ou os padrões) em vez dos valores de teste.
 */
import { beforeAll, beforeEach } from 'vitest';
import type { Pool } from 'pg';

process.env.JWT_SECRET = 'segredo-de-teste';
process.env.DATABASE_URL =
  'postgres://postgres:postgres@localhost:5432/sobra_boa_teste';
// Limites altos nos testes: os testes existentes fazem dezenas de
// requisições do mesmo IP (127.0.0.1) e não podem bater no rate limit.
// O rate limit em si é testado à parte, com limites baixos passados
// direto para criarApp() (ver tests/rate-limit.test.ts).
process.env.RATE_LIMIT_AUTH_MAX = '10000';
process.env.RATE_LIMIT_VITRINE_MAX = '10000';

let pool: Pool;
let criarTabelas: () => Promise<void>;

beforeAll(async () => {
  const db = await import('../src/db');
  pool = db.pool;
  criarTabelas = db.criarTabelas;
  await criarTabelas();
});

beforeEach(async () => {
  await pool.query(
    'TRUNCATE produtos, estabelecimentos, usuarios, refresh_tokens RESTART IDENTITY CASCADE',
  );
});
