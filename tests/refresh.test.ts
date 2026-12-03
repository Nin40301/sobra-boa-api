/**
 * tests/refresh.test.ts — refresh token e logout.
 *
 * Cobre: login e cadastro devolvem o refresh token; refresh válido
 * devolve access novo (e o access novo funciona); rotação (o refresh
 * antigo para de valer depois de usado); refresh inválido e expirado
 * (401); logout revoga (204) e o refresh revogado não renova mais.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app';
import { pool } from '../src/db';
import { hashRefreshToken } from '../src/tokens';

const app = criarApp();

async function criarConta(email = 'maria@exemplo.com'): Promise<{
  usuarioId: string;
  token: string;
  refreshToken: string;
}> {
  const res = await request(app)
    .post('/auth/cadastro')
    .send({ nome: 'Dona Maria', email, senha: 'senha123', tipo: 'cliente' });
  expect(res.status).toBe(201);
  return {
    usuarioId: res.body.usuario.id as string,
    token: res.body.token as string,
    refreshToken: res.body.refresh_token as string,
  };
}

describe('refresh token', () => {
  it('login e cadastro devolvem o refresh token', async () => {
    const cadastro = await request(app)
      .post('/auth/cadastro')
      .send({
        nome: 'Dona Maria',
        email: 'maria@exemplo.com',
        senha: 'senha123',
        tipo: 'cliente',
      });
    expect(cadastro.status).toBe(201);
    expect(typeof cadastro.body.refresh_token).toBe('string');

    const login = await request(app)
      .post('/auth/login')
      .send({ email: 'maria@exemplo.com', senha: 'senha123' });
    expect(login.status).toBe(200);
    expect(typeof login.body.refresh_token).toBe('string');
    expect(login.body.refresh_token).not.toBe(cadastro.body.refresh_token);
  });

  it('refresh válido devolve access novo — e o access novo funciona', async () => {
    const { refreshToken } = await criarConta();
    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(typeof res.body.refresh_token).toBe('string');

    // O access novo abre rota protegida (conta é cliente: criar
    // estabelecimento dá 403 por tipo, não 401 — prova que o token
    // foi aceito; 401 significaria token inválido).
    const uso = await request(app)
      .post('/estabelecimentos')
      .set('Authorization', `Bearer ${res.body.token}`)
      .send({
        nome: 'Padaria X',
        tipo: 'padaria',
        endereco: 'Rua A',
        cidade: 'Brasília',
        bairro: 'Asa Sul',
      });
    expect(uso.status).toBe(403);
  });

  it('rotação: o refresh antigo para de valer depois de usado', async () => {
    const { refreshToken } = await criarConta();
    const primeiro = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });
    expect(primeiro.status).toBe(200);
    // O refresh novo também é diferente do antigo.
    expect(primeiro.body.refresh_token).not.toBe(refreshToken);

    const reutilizado = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });
    expect(reutilizado.status).toBe(401);
  });

  it('refresh inválido devolve 401', async () => {
    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: 'token-que-nao-existe' });
    expect(res.status).toBe(401);
  });

  it('refresh expirado devolve 401', async () => {
    const { usuarioId } = await criarConta();
    await pool.query(
      `INSERT INTO refresh_tokens (usuario_id, token_hash, expira_em)
       VALUES ($1, $2, now() - interval '1 day')`,
      [usuarioId, hashRefreshToken('token-expirado-teste')],
    );

    const res = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: 'token-expirado-teste' });
    expect(res.status).toBe(401);
  });

  it('refresh sem o campo devolve 400', async () => {
    const res = await request(app).post('/auth/refresh').send({});
    expect(res.status).toBe(400);
  });
});

describe('logout', () => {
  it('revoga o refresh: depois do logout ele não renova mais', async () => {
    const { refreshToken } = await criarConta();

    const saida = await request(app)
      .post('/auth/logout')
      .send({ refresh_token: refreshToken });
    expect(saida.status).toBe(204);

    const tentativa = await request(app)
      .post('/auth/refresh')
      .send({ refresh_token: refreshToken });
    expect(tentativa.status).toBe(401);
  });

  it('logout sem o campo devolve 400', async () => {
    const res = await request(app).post('/auth/logout').send({});
    expect(res.status).toBe(400);
  });
});
