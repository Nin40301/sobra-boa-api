/**
 * tests/paginacao.test.ts — paginação da vitrine pública.
 *
 * Cobre: página padrão (10 por página), segunda página, limite
 * personalizado, limite acima de 50 (cortado para 50), página
 * inválida (400), paginação combinada com filtro e com ordenação.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app';

const app = criarApp();

async function popular(
  quantidade: number,
): Promise<{ token: string; estabelecimentoId: string }> {
  const cadastro = await request(app)
    .post('/auth/cadastro')
    .send({
      nome: 'Padaria Teste',
      email: 'padaria@exemplo.com',
      senha: 'senha123',
      tipo: 'estabelecimento',
    });
  const token = cadastro.body.token as string;

  const comercio = await request(app)
    .post('/estabelecimentos')
    .set('Authorization', `Bearer ${token}`)
    .send({
      nome: 'Padaria Teste',
      tipo: 'padaria',
      endereco: 'Rua X, 1',
      cidade: 'Brasília',
      bairro: 'Asa Sul',
    });
  const estabelecimentoId = comercio.body.id as string;

  // Descontos variados (50%, 60%, 70%...) para testar ordenação paginada.
  for (let i = 0; i < quantidade; i++) {
    const desconto = 50 + (i % 3) * 10;
    await request(app)
      .post(`/estabelecimentos/${estabelecimentoId}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nome: `Produto ${String(i + 1).padStart(2, '0')}`,
        categoria: i < 6 ? 'pães' : 'bolos',
        preco_original: 100,
        preco_desconto: 100 - desconto,
        quantidade: 5,
        data_validade: '2027-01-05',
      });
  }
  return { token, estabelecimentoId };
}

describe('GET /produtos — paginação', () => {
  it('devolve 10 por página por padrão, com metadados', async () => {
    await popular(12);
    const res = await request(app).get('/produtos');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(10);
    expect(res.body.paginacao).toEqual({
      total: 12,
      pagina: 1,
      limite: 10,
      total_paginas: 2,
    });
  });

  it('devolve a segunda página com o restante', async () => {
    await popular(12);
    const res = await request(app).get('/produtos?page=2');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(2);
    expect(res.body.paginacao.pagina).toBe(2);
    expect(res.body.paginacao.total).toBe(12);
  });

  it('respeita o limit e calcula o total de páginas', async () => {
    await popular(12);
    const res = await request(app).get('/produtos?limit=5&page=3');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(2);
    expect(res.body.paginacao).toEqual({
      total: 12,
      pagina: 3,
      limite: 5,
      total_paginas: 3,
    });
  });

  it('corta o limit em 50 quando pedem mais', async () => {
    await popular(12);
    const res = await request(app).get('/produtos?limit=100');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(12);
    expect(res.body.paginacao.limite).toBe(50);
    expect(res.body.paginacao.total_paginas).toBe(1);
  });

  it('rejeita página menor que 1 (400)', async () => {
    await popular(3);
    const res = await request(app).get('/produtos?page=0');

    expect(res.status).toBe(400);
  });

  it('pagina com filtro: o total conta só os filtrados', async () => {
    await popular(12);
    const res = await request(app).get('/produtos?categoria=bolos');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(6);
    expect(res.body.paginacao.total).toBe(6);
    expect(res.body.paginacao.total_paginas).toBe(1);
  });

  it('pagina com ordenação: a ordem se mantém entre as páginas', async () => {
    await popular(12);
    const primeira = await request(app).get(
      '/produtos?ordenar=desconto&limit=2&page=1',
    );
    const segunda = await request(app).get(
      '/produtos?ordenar=desconto&limit=2&page=2',
    );

    const descontosPrimeira = primeira.body.dados.map((p: { desconto_percentual: string }) =>
      Number(p.desconto_percentual),
    );
    const descontosSegunda = segunda.body.dados.map((p: { desconto_percentual: string }) =>
      Number(p.desconto_percentual),
    );
    // 4 produtos com 70%, 4 com 60%, 4 com 50%.
    expect(descontosPrimeira).toEqual([70, 70]);
    expect(descontosSegunda).toEqual([70, 70]);
    // Nenhum produto se repete entre as páginas.
    const idsPrimeira = primeira.body.dados.map((p: { id: string }) => p.id);
    const idsSegunda = segunda.body.dados.map((p: { id: string }) => p.id);
    expect(idsPrimeira.some((id: string) => idsSegunda.includes(id))).toBe(false);
  });
});
