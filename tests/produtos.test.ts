/**
 * tests/produtos.test.ts — produtos: criação, filtros e dono.
 *
 * Cobre: criação válida e inválida, proteção por login e por dono,
 * listagem pública com filtros (tipo, categoria, desconto, cidade),
 * ordenação (desconto e validade) e atualização/remoção.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { criarApp } from '../src/app';

const app = criarApp();

async function criarEstabelecimento(
  email: string,
  tipo = 'padaria',
  cidade = 'Brasília',
  bairro = 'Asa Sul',
): Promise<{ token: string; estabelecimento: { id: string } }> {
  const cadastro = await request(app)
    .post('/auth/cadastro')
    .send({ nome: `Loja ${email}`, email, senha: 'senha123', tipo: 'estabelecimento' });
  const token = cadastro.body.token as string;

  const res = await request(app)
    .post('/estabelecimentos')
    .set('Authorization', `Bearer ${token}`)
    .send({
      nome: `Loja ${email}`,
      tipo,
      endereco: 'Rua X, 1',
      cidade,
      bairro,
    });
  expect(res.status).toBe(201);
  return { token, estabelecimento: res.body };
}

function produtoValido() {
  return {
    nome: 'Pão francês (pacote com 10)',
    descricao: 'Pães do dia.',
    categoria: 'pães',
    preco_original: 20,
    preco_desconto: 10,
    quantidade: 5,
    data_validade: '2027-01-05',
  };
}

describe('POST /estabelecimentos/:id/produtos', () => {
  it('cria o produto com dados válidos (201)', async () => {
    const { token, estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');

    const res = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send(produtoValido());

    expect(res.status).toBe(201);
    expect(res.body.nome).toBe('Pão francês (pacote com 10)');
    expect(res.body.estabelecimento_id).toBe(estabelecimento.id);
  });

  it('rejeita desconto maior que o preço original (400)', async () => {
    const { token, estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');

    const res = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ...produtoValido(), preco_original: 10, preco_desconto: 12 });

    expect(res.status).toBe(400);
  });

  it('rejeita quantidade negativa (400)', async () => {
    const { token, estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');

    const res = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send({ ...produtoValido(), quantidade: -1 });

    expect(res.status).toBe(400);
  });

  it('rejeita criação sem token (401)', async () => {
    const { estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');

    const res = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .send(produtoValido());

    expect(res.status).toBe(401);
  });

  it('rejeita criação no estabelecimento de outro dono (403)', async () => {
    const { estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');
    const outro = await criarEstabelecimento('cafe@exemplo.com', 'cafeteria');

    const res = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${outro.token}`)
      .send(produtoValido());

    expect(res.status).toBe(403);
  });
});

describe('GET /produtos (vitrine pública)', () => {
  async function popular(): Promise<{
    tokenPadaria: string;
    idProdutoA: string;
    idProdutoB: string;
  }> {
    const padaria = await criarEstabelecimento('padaria@exemplo.com');
    const cafe = await criarEstabelecimento(
      'cafe@exemplo.com',
      'cafeteria',
      'Brasília',
      'Taguatinga',
    );

    // A: 50% de desconto, pães, validade 2027-01-05, Asa Sul.
    const a = await request(app)
      .post(`/estabelecimentos/${padaria.estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${padaria.token}`)
      .send(produtoValido());
    // B: 70% de desconto, bolos, validade 2027-01-02, Asa Sul.
    const b = await request(app)
      .post(`/estabelecimentos/${padaria.estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${padaria.token}`)
      .send({
        nome: 'Bolo de cenoura',
        categoria: 'bolos',
        preco_original: 10,
        preco_desconto: 3,
        quantidade: 2,
        data_validade: '2027-01-02',
      });
    // C: cafeteria de Taguatinga, 50% de desconto, sem estoque na vitrine.
    await request(app)
      .post(`/estabelecimentos/${cafe.estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${cafe.token}`)
      .send({
        nome: 'Café coado 500ml',
        categoria: 'bebidas',
        preco_original: 15,
        preco_desconto: 6,
        quantidade: 4,
        data_validade: '2027-01-03',
      });
    // D: quantidade zero — existe no banco, mas não aparece na vitrine.
    await request(app)
      .post(`/estabelecimentos/${padaria.estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${padaria.token}`)
      .send({
        ...produtoValido(),
        nome: 'Pão esgotado',
        quantidade: 0,
      });

    return {
      tokenPadaria: padaria.token,
      idProdutoA: a.body.id as string,
      idProdutoB: b.body.id as string,
    };
  }

  it('lista os produtos disponíveis, sem login', async () => {
    await popular();
    const res = await request(app).get('/produtos');

    expect(res.status).toBe(200);
    // A, B e C — o produto com quantidade 0 fica fora.
    expect(res.body.dados).toHaveLength(3);
  });

  it('filtra por tipo de estabelecimento', async () => {
    await popular();
    const res = await request(app).get(
      '/produtos?tipo_estabelecimento=cafeteria',
    );

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(1);
    expect(res.body.dados[0].estabelecimento_tipo).toBe('cafeteria');
  });

  it('filtra por categoria', async () => {
    await popular();
    const res = await request(app).get('/produtos?categoria=bolos');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(1);
    expect(res.body.dados[0].nome).toBe('Bolo de cenoura');
  });

  it('filtra por faixa de desconto', async () => {
    await popular();
    const res = await request(app).get('/produtos?desconto_min=65');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(1);
    expect(Number(res.body.dados[0].desconto_percentual)).toBe(70);
  });

  it('filtra por cidade e bairro', async () => {
    await popular();
    const res = await request(app).get('/produtos?bairro=Taguatinga');

    expect(res.status).toBe(200);
    expect(res.body.dados).toHaveLength(1);
    expect(res.body.dados[0].bairro).toBe('Taguatinga');
  });

  it('ordena por desconto (maior primeiro)', async () => {
    await popular();
    const res = await request(app).get('/produtos?ordenar=desconto');

    expect(res.status).toBe(200);
    // B = 70%, C = 60%, A = 50%.
    const descontos = res.body.dados.map((p: { desconto_percentual: string }) =>
      Number(p.desconto_percentual),
    );
    expect(descontos).toEqual([70, 60, 50]);
  });

  it('ordena por validade (mais próxima primeiro)', async () => {
    await popular();
    const res = await request(app).get('/produtos?ordenar=validade');

    expect(res.status).toBe(200);
    const validades = res.body.dados.map(
      (p: { data_validade: string }) => p.data_validade,
    );
    expect(validades).toEqual(['2027-01-02', '2027-01-03', '2027-01-05']);
  });

  it('traz o desconto calculado no detalhe do produto', async () => {
    const { idProdutoB } = await popular();
    const res = await request(app).get(`/produtos/${idProdutoB}`);

    expect(res.status).toBe(200);
    expect(Number(res.body.desconto_percentual)).toBe(70);
    expect(res.body.estabelecimento_nome).toBeDefined();
  });

  it('devolve 404 para produto inexistente', async () => {
    const res = await request(app).get(
      '/produtos/00000000-0000-0000-0000-000000000000',
    );
    expect(res.status).toBe(404);
  });
});

describe('PUT e DELETE /produtos/:id', () => {
  it('o dono atualiza o preço (200)', async () => {
    const { token, estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');
    const criado = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send(produtoValido());

    const res = await request(app)
      .put(`/produtos/${criado.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ preco_desconto: 8 });

    expect(res.status).toBe(200);
    expect(Number(res.body.preco_desconto)).toBe(8);
  });

  it('outro dono não atualiza (403) e o dono remove (204)', async () => {
    const { token, estabelecimento } =
      await criarEstabelecimento('padaria@exemplo.com');
    const outro = await criarEstabelecimento('cafe@exemplo.com', 'cafeteria');
    const criado = await request(app)
      .post(`/estabelecimentos/${estabelecimento.id}/produtos`)
      .set('Authorization', `Bearer ${token}`)
      .send(produtoValido());

    const bloqueado = await request(app)
      .put(`/produtos/${criado.body.id}`)
      .set('Authorization', `Bearer ${outro.token}`)
      .send({ preco_desconto: 8 });
    expect(bloqueado.status).toBe(403);

    const removido = await request(app)
      .delete(`/produtos/${criado.body.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(removido.status).toBe(204);

    const depois = await request(app).get(`/produtos/${criado.body.id}`);
    expect(depois.status).toBe(404);
  });
});
