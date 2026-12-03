import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // O setup prepara o banco de testes antes de cada arquivo de teste.
    setupFiles: ['./tests/setup.ts'],
    // Testes de API com banco local: 10s por teste é suficiente.
    testTimeout: 10_000,
    // Roda os arquivos de teste em sequência (evita disputa pelo mesmo
    // banco de testes quando dois arquivos limpam as tabelas ao mesmo tempo).
    sequence: { shuffle: false },
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
});
