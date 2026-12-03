/**
 * routes/produtos.ts — CRUD de produtos e listagem pública com filtros.
 *
 * Regras:
 * - A vitrine (GET /produtos) é pública: qualquer visitante lista e
 *   filtra os produtos disponíveis (quantidade > 0).
 * - Criar, atualizar e remover exigem login de conta "estabelecimento"
 *   E ser o dono do estabelecimento do produto (403 caso contrário).
 * - O desconto é calculado no banco: (original - com desconto) / original.
 *   Ele aparece na resposta como `desconto_percentual` e pode ser usado
 *   para filtrar e ordenar.
 */
import { Router } from 'express';
import { pool } from '../db';
import { autenticar } from '../middleware/auth';
import { filtrosProdutosSchema, produtoSchema, produtoUpdateSchema } from '../schemas';

export const produtosRouter = Router();

// Colunas da vitrine: dados do produto + dados do estabelecimento + desconto.
const COLUNAS_VITRINE = `
  p.id, p.estabelecimento_id, p.nome, p.descricao, p.categoria,
  p.preco_original, p.preco_desconto, p.quantidade, p.data_validade,
  p.criado_em,
  e.nome AS estabelecimento_nome,
  e.tipo AS estabelecimento_tipo,
  e.cidade, e.bairro,
  ROUND(((p.preco_original - p.preco_desconto) / p.preco_original * 100)::numeric, 1)
    AS desconto_percentual
`;

// A validade é uma DATA (AAAA-MM-DD), não um instante: o driver do Postgres
// devolve DATE como Date à meia-noite local, e o JSON serializaria isso como
// um timestamp com fuso (ex.: 2027-01-02T03:00:00.000Z). Normaliza para
// AAAA-MM-DD usando as partes locais da data, para não depender do fuso
// do servidor onde a API estiver rodando.
function formatarData(valor: unknown): unknown {
  if (valor instanceof Date) {
    const ano = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, '0');
    const dia = String(valor.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
  }
  return valor;
}

function formatarProduto<T extends { data_validade?: unknown }>(linha: T): T {
  return { ...linha, data_validade: formatarData(linha.data_validade) };
}

// GET /produtos — vitrine pública com filtros, ordenação e paginação.
// Ex.: /produtos?tipo_estabelecimento=padaria&desconto_min=50&ordenar=validade&page=2&limit=10
// A resposta é { dados: [...], paginacao: { total, pagina, limite, total_paginas } }.
produtosRouter.get('/produtos', async (req, res) => {
  const validacao = filtrosProdutosSchema.safeParse(req.query);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Filtros inválidos', detalhes: validacao.error.issues });
    return;
  }
  const filtros = validacao.data;

  // Monta o WHERE aos poucos, com parâmetros ($1, $2...) — nunca concatena
  // texto do usuário na query (isso evita SQL injection).
  // ATENÇÃO: o valor é adicionado a `valores` ANTES de montar a condição,
  // então o placeholder do valor recém-adicionado é $valores.length.
  const condicoes: string[] = ['p.quantidade > 0'];
  const valores: unknown[] = [];
  const proximo = (): string => `$${valores.length}`;

  if (filtros.tipo_estabelecimento) {
    valores.push(filtros.tipo_estabelecimento);
    condicoes.push(`e.tipo = ${proximo()}`);
  }
  if (filtros.categoria) {
    valores.push(filtros.categoria);
    condicoes.push(`p.categoria ILIKE ${proximo()}`);
  }
  if (filtros.desconto_min !== undefined) {
    valores.push(filtros.desconto_min);
    condicoes.push(
      `((p.preco_original - p.preco_desconto) / p.preco_original * 100) >= ${proximo()}`,
    );
  }
  if (filtros.desconto_max !== undefined) {
    valores.push(filtros.desconto_max);
    condicoes.push(
      `((p.preco_original - p.preco_desconto) / p.preco_original * 100) <= ${proximo()}`,
    );
  }
  if (filtros.cidade) {
    valores.push(`%${filtros.cidade}%`);
    condicoes.push(`e.cidade ILIKE ${proximo()}`);
  }
  if (filtros.bairro) {
    valores.push(`%${filtros.bairro}%`);
    condicoes.push(`e.bairro ILIKE ${proximo()}`);
  }

  // O `p.id` no fim de cada ordenação é o desempate: sem ele, produtos
  // empatados (mesmo desconto e mesma validade) poderiam trocar de
  // ordem entre duas páginas — e a paginação mostraria o mesmo produto
  // em duas páginas ou pularia algum.
  const ordem =
    filtros.ordenar === 'desconto'
      ? 'desconto_percentual DESC, p.data_validade ASC, p.id ASC'
      : filtros.ordenar === 'validade'
        ? 'p.data_validade ASC, p.id ASC'
        : 'p.criado_em DESC, p.id ASC';

  // Paginação: page começa em 1; limit padrão é 10 e no máximo 50.
  // O total é contado com os MESMOS filtros da listagem, para a
  // paginação bater com o que aparece na página.
  const pagina = filtros.page ?? 1;
  const limite = Math.min(filtros.limit ?? 10, 50);
  const deslocamento = (pagina - 1) * limite;

  const totalRes = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM produtos p
     JOIN estabelecimentos e ON e.id = p.estabelecimento_id
     WHERE ${condicoes.join(' AND ')}`,
    valores,
  );
  const total = totalRes.rows[0].total as number;

  valores.push(limite, deslocamento);
  const resultado = await pool.query(
    `SELECT ${COLUNAS_VITRINE}
     FROM produtos p
     JOIN estabelecimentos e ON e.id = p.estabelecimento_id
     WHERE ${condicoes.join(' AND ')}
     ORDER BY ${ordem}
     LIMIT $${valores.length - 1} OFFSET $${valores.length}`,
    valores,
  );
  res.json({
    dados: resultado.rows.map(formatarProduto),
    paginacao: {
      total,
      pagina,
      limite,
      total_paginas: Math.ceil(total / limite),
    },
  });
});

// GET /produtos/:id — detalhe de um produto (público).
produtosRouter.get('/produtos/:id', async (req, res) => {
  const resultado = await pool.query(
    `SELECT ${COLUNAS_VITRINE}
     FROM produtos p
     JOIN estabelecimentos e ON e.id = p.estabelecimento_id
     WHERE p.id = $1`,
    [req.params.id],
  );
  if (resultado.rows.length === 0) {
    res.status(404).json({ erro: 'Produto não encontrado.' });
    return;
  }
  res.json(formatarProduto(resultado.rows[0]));
});

// POST /estabelecimentos/:estabelecimentoId/produtos — publica um produto.
produtosRouter.post(
  '/estabelecimentos/:estabelecimentoId/produtos',
  autenticar,
  async (req, res) => {
    if (req.usuario?.tipo !== 'estabelecimento') {
      res
        .status(403)
        .json({ erro: 'Só contas de estabelecimento podem publicar produtos.' });
      return;
    }

    const validacao = produtoSchema.safeParse(req.body);
    if (!validacao.success) {
      res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
      return;
    }

    // Só o dono do estabelecimento pode publicar nele.
    const dono = await pool.query(
      'SELECT usuario_id FROM estabelecimentos WHERE id = $1',
      [req.params.estabelecimentoId],
    );
    if (dono.rows.length === 0) {
      res.status(404).json({ erro: 'Estabelecimento não encontrado.' });
      return;
    }
    if (dono.rows[0].usuario_id !== req.usuario.id) {
      res
        .status(403)
        .json({ erro: 'Você só pode publicar produtos no seu estabelecimento.' });
      return;
    }

    const dados = validacao.data;
    const resultado = await pool.query(
      `INSERT INTO produtos
         (estabelecimento_id, nome, descricao, categoria, preco_original,
          preco_desconto, quantidade, data_validade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        req.params.estabelecimentoId,
        dados.nome,
        dados.descricao ?? null,
        dados.categoria,
        dados.preco_original,
        dados.preco_desconto,
        dados.quantidade,
        dados.data_validade,
      ],
    );
    res.status(201).json(formatarProduto(resultado.rows[0]));
  },
);

// PUT /produtos/:id — atualiza um produto (só o dono do estabelecimento).
produtosRouter.put('/produtos/:id', autenticar, async (req, res) => {
  const validacao = produtoUpdateSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }

  const atual = await pool.query(
    `SELECT e.usuario_id FROM produtos p
     JOIN estabelecimentos e ON e.id = p.estabelecimento_id
     WHERE p.id = $1`,
    [req.params.id],
  );
  if (atual.rows.length === 0) {
    res.status(404).json({ erro: 'Produto não encontrado.' });
    return;
  }
  if (atual.rows[0].usuario_id !== req.usuario?.id) {
    res
      .status(403)
      .json({ erro: 'Você só pode alterar produtos do seu estabelecimento.' });
    return;
  }

  const campos = Object.entries(validacao.data);
  if (campos.length === 0) {
    res.status(400).json({ erro: 'Nenhum campo para atualizar.' });
    return;
  }
  const sets = campos.map(([chave], i) => `${chave} = $${i + 2}`).join(', ');
  const valores = campos.map(([, valor]) => valor ?? null);

  const resultado = await pool.query(
    `UPDATE produtos SET ${sets} WHERE id = $1 RETURNING *`,
    [req.params.id, ...valores],
  );
  res.json(formatarProduto(resultado.rows[0]));
});

// DELETE /produtos/:id — remove um produto (só o dono do estabelecimento).
produtosRouter.delete('/produtos/:id', autenticar, async (req, res) => {
  const atual = await pool.query(
    `SELECT e.usuario_id FROM produtos p
     JOIN estabelecimentos e ON e.id = p.estabelecimento_id
     WHERE p.id = $1`,
    [req.params.id],
  );
  if (atual.rows.length === 0) {
    res.status(404).json({ erro: 'Produto não encontrado.' });
    return;
  }
  if (atual.rows[0].usuario_id !== req.usuario?.id) {
    res
      .status(403)
      .json({ erro: 'Você só pode remover produtos do seu estabelecimento.' });
    return;
  }

  await pool.query('DELETE FROM produtos WHERE id = $1', [req.params.id]);
  res.status(204).send();
});
