/**
 * index.ts — ponto de entrada: cria as tabelas e sobe o servidor.
 *
 * Ordem de inicialização:
 * 1. Lê a configuração (aqui o servidor falha se JWT_SECRET não existir).
 * 2. Cria as tabelas no PostgreSQL, se ainda não existirem.
 * 3. Sobe o Express na porta configurada.
 */
import { config } from './config';
import { criarTabelas } from './db';
import { criarApp } from './app';

async function iniciar(): Promise<void> {
  await criarTabelas();

  const app = criarApp();
  app.listen(config.port, () => {
    console.log(`Sobra Boa API no ar em http://localhost:${config.port}`);
  });
}

iniciar().catch((erro) => {
  console.error('Não foi possível iniciar a API:', erro.message);
  process.exit(1);
});
