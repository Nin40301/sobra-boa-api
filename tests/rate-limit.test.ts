/**
 * tests/rate-limit.test.ts — rate limiting.
 *
 * Cobre: passar do limite de autenticação devolve 429; passar do
 * limite da vitrine devolve 429 com mensagem em pt-BR; dentro do
 * limite, as respostas continuam normais.
 *
 * Cada teste cria o próprio app com limites baixos (3 por minuto) —
 * é a opção `limitadores` do criarApp(). Sem ela, o app usa os
 * limites de produção (10 e 100 por 15 minutos), que os testes não
 * conseguiriam estourar em tempo razoável.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app';

const LIMITES_BAIXOS = {
  limitadores: {
    auth: { janelaMs: 60_000, max: 3 },
    vitrine: { janelaMs: 60_000, max: 3 },
  },
};

describe('rate limit de autenticação', () => {
  it('dentro do limite responde normal; passou do limite, 429', async () => {
    const app = criarApp(LIMITES_BAIXOS);
    // 3 tentativas de login com senha errada: 401 (credenciais),
    // sem bater no rate limit.
    for (let i = 0; i < 3; i++) {
      const res = await request(app)
        .post('/auth/login')
        .send({ email: 'ninguem@exemplo.com', senha: 'senha123' });
      expect(res.status).toBe(401);
    }
    // A 4ª tentativa, dentro da mesma janela, é barrada pelo limite.
    const barrada = await request(app)
      .post('/auth/login')
      .send({ email: 'ninguem@exemplo.com', senha: 'senha123' });
    expect(barrada.status).toBe(429);
    expect(barrada.body.erro).toMatch(/Muitas requisições/);
  });
});

describe('rate limit da vitrine', () => {
  it('dentro do limite responde 200; passou do limite, 429', async () => {
    const app = criarApp(LIMITES_BAIXOS);
    for (let i = 0; i < 3; i++) {
      const res = await request(app).get('/produtos');
      expect(res.status).toBe(200);
    }
    const barrada = await request(app).get('/produtos');
    expect(barrada.status).toBe(429);
    expect(barrada.body.erro).toMatch(/Muitas requisições/);
  });

  it('o limite da vitrine não afeta outras rotas', async () => {
    const app = criarApp(LIMITES_BAIXOS);
    for (let i = 0; i < 3; i++) {
      await request(app).get('/produtos');
    }
    // Vitrine estourada, mas o cadastro (outro limitador) responde.
    const cadastro = await request(app)
      .post('/auth/cadastro')
      .send({
        nome: 'Dona Maria',
        email: 'maria@exemplo.com',
        senha: 'senha123',
        tipo: 'cliente',
      });
    expect(cadastro.status).toBe(201);
  });
});
