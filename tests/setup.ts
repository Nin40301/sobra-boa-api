import { beforeAll } from 'vitest';
import { criarTabelas, pool } from '../src/db';

// Setup global dos testes: executado antes de cada arquivo de teste.
// Garante que as tabelas existam e comeca com o banco limpo.
// Reconstruido a partir de vitest.config.ts, src/db.ts e dos testes.

beforeAll(async () => {
  await criarTabelas();
  await pool.query(
    'TRUNCATE TABLE refresh_tokens, produtos, estabelecimentos, usuarios RESTART IDENTITY CASCADE',
  );
});
