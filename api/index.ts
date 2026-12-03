/**
 * api/index.ts — adaptador serverless para a Vercel (plano Hobby).
 *
 * A Vercel não roda um servidor persistente: ela executa o código
 * como função serverless, uma invocação por requisição. Este arquivo
 * expõe o MESMO app Express do projeto (`criarApp()`) como função,
 * sem abrir porta nenhuma. O `vercel.json` redireciona todas as
 * rotas para cá.
 *
 * Na primeira requisição de cada "cold start", as tabelas são
 * criadas se ainda não existirem — o mesmo `criarTabelas()` que o
 * `src/index.ts` chama na inicialização do servidor normal.
 * Se a criação falhar (banco fora do ar, por exemplo), a próxima
 * requisição tenta de novo em vez de ficar presa no erro.
 */
import { criarApp } from '../src/app';
import { criarTabelas } from '../src/db';

const app = criarApp();

let tabelasProntas: Promise<void> | null = null;

export default async function handler(req: any, res: any): Promise<void> {
  if (!tabelasProntas) {
    tabelasProntas = criarTabelas().catch((erro: Error) => {
      tabelasProntas = null;
      throw erro;
    });
  }
  await tabelasProntas;
  return app(req, res);
}
