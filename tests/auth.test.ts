/**
 * tests/auth.test.ts — autenticação: cadastro e login.
 *
 * Cobre: cadastro válido, e-mail duplicado, login válido,
 * login com senha errada, login com e-mail inexistente e
 * acesso a rota protegida sem token.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app';

const app = criarApp();

const NOVO_USUARIO = {
  nome: 'Dona Maria',
  email: 'maria@exemplo.com',
  senha: 'senha123',
  tipo: 'estabelecimento',
};

describe('POST /auth/cadastro', () => {
  it('cria a conta e devolve o token (201)', async () => {
    const res = await request(app).post('/auth/cadastro').send(NOVO_USUARIO);

    expect(res.status).toBe(201);
    expect(res.body.usuario.email).toBe('maria@exemplo.com');
    expect(res.body.usuario.tipo).toBe('estabelecimento');
    // A senha nunca volta na resposta, nem como hash.
    expect(res.body.usuario.senha_hash).toBeUndefined();
    expect(typeof res.body.token).toBe('string');
  });

  it('rejeita e-mail duplicado (409)', async () => {
    await request(app).post('/auth/cadastro').send(NOVO_USUARIO);
    const res = await request(app).post('/auth/cadastro').send(NOVO_USUARIO);

    expect(res.status).toBe(409);
  });

  it('rejeita dados inválidos (400)', async () => {
    const res = await request(app)
      .post('/auth/cadastro')
      .send({ nome: 'A', email: 'nao-e-email', senha: '123', tipo: 'cliente' });

    expect(res.status).toBe(400);
    expect(res.body.detalhes).toBeDefined();
  });
});

describe('POST /auth/login', () => {
  it('devolve o token com credenciais válidas (200)', async () => {
    await request(app).post('/auth/cadastro').send(NOVO_USUARIO);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'maria@exemplo.com', senha: 'senha123' });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.usuario.email).toBe('maria@exemplo.com');
  });

  it('rejeita senha errada (401)', async () => {
    await request(app).post('/auth/cadastro').send(NOVO_USUARIO);

    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'maria@exemplo.com', senha: 'senha-errada' });

    expect(res.status).toBe(401);
  });

  it('rejeita e-mail inexistente (401)', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'ninguem@exemplo.com', senha: 'senha123' });

    expect(res.status).toBe(401);
  });
});

describe('rotas protegidas', () => {
  it('devolve 401 ao criar estabelecimento sem token', async () => {
    const res = await request(app).post('/estabelecimentos').send({
      nome: 'Padaria X',
      tipo: 'padaria',
      endereco: 'Rua A',
      cidade: 'Brasília',
      bairro: 'Asa Sul',
    });

    expect(res.status).toBe(401);
  });

  it('devolve 401 com token inválido', async () => {
    const res = await request(app)
      .post('/estabelecimentos')
      .set('Authorization', 'Bearer token-falso')
      .send({
        nome: 'Padaria X',
        tipo: 'padaria',
        endereco: 'Rua A',
        cidade: 'Brasília',
        bairro: 'Asa Sul',
      });

    expect(res.status).toBe(401);
  });
});
