/**
 * routes/estabelecimentos.ts — CRUD de estabelecimentos.
 *
 * Regras:
 * - Listar e ver um estabelecimento é público (qualquer visitante vê).
 * - Criar, atualizar e remover exigem login E conta do tipo
 *   "estabelecimento".
 * - Cada usuário tem no máximo UM estabelecimento (o usuario_id é UNIQUE).
 * - Só o dono mexe no próprio estabelecimento: atualizar ou remover o
 *   de outra pessoa devolve 403.
 */
import { Router } from 'express';
import { pool } from '../db';
import { autenticar } from '../middleware/auth';
import {
  estabelecimentoSchema,
  estabelecimentoUpdateSchema,
} from '../schemas';

export const estabelecimentosRouter = Router();

// GET /estabelecimentos — lista pública de todos os comércios.
estabelecimentosRouter.get('/', async (_req, res) => {
  const resultado = await pool.query(
    `SELECT id, usuario_id, nome, tipo, endereco, cidade, bairro,
            telefone, horario_abertura, horario_fechamento, criado_em
     FROM estabelecimentos
     ORDER BY criado_em DESC`,
  );
  res.json(resultado.rows);
});

// GET /estabelecimentos/:id — detalhe de um comércio.
estabelecimentosRouter.get('/:id', async (req, res) => {
  const resultado = await pool.query(
    `SELECT id, usuario_id, nome, tipo, endereco, cidade, bairro,
            telefone, horario_abertura, horario_fechamento, criado_em
     FROM estabelecimentos WHERE id = $1`,
    [req.params.id],
  );
  if (resultado.rows.length === 0) {
    res.status(404).json({ erro: 'Estabelecimento não encontrado.' });
    return;
  }
  res.json(resultado.rows[0]);
});

// POST /estabelecimentos — cria o comércio do usuário logado.
estabelecimentosRouter.post('/', autenticar, async (req, res) => {
  if (req.usuario?.tipo !== 'estabelecimento') {
    res
      .status(403)
      .json({ erro: 'Só contas de estabelecimento podem criar um comércio.' });
    return;
  }

  const validacao = estabelecimentoSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }

  try {
    const resultado = await pool.query(
      `INSERT INTO estabelecimentos
         (usuario_id, nome, tipo, endereco, cidade, bairro, telefone,
          horario_abertura, horario_fechamento)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        req.usuario.id,
        validacao.data.nome,
        validacao.data.tipo,
        validacao.data.endereco,
        validacao.data.cidade,
        validacao.data.bairro,
        validacao.data.telefone ?? null,
        validacao.data.horario_abertura ?? null,
        validacao.data.horario_fechamento ?? null,
      ],
    );
    res.status(201).json(resultado.rows[0]);
  } catch (erro: unknown) {
    // 23505 = o usuário já tem um estabelecimento (usuario_id UNIQUE).
    if ((erro as { code?: string }).code === '23505') {
      res
        .status(409)
        .json({ erro: 'Esta conta já possui um estabelecimento cadastrado.' });
      return;
    }
    throw erro;
  }
});

// PUT /estabelecimentos/:id — atualiza (só o dono).
estabelecimentosRouter.put('/:id', autenticar, async (req, res) => {
  const validacao = estabelecimentoUpdateSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }

  const atual = await pool.query(
    'SELECT usuario_id FROM estabelecimentos WHERE id = $1',
    [req.params.id],
  );
  if (atual.rows.length === 0) {
    res.status(404).json({ erro: 'Estabelecimento não encontrado.' });
    return;
  }
  if (atual.rows[0].usuario_id !== req.usuario?.id) {
    res
      .status(403)
      .json({ erro: 'Você só pode alterar o seu próprio estabelecimento.' });
    return;
  }

  // Monta o UPDATE só com os campos enviados (atualização parcial).
  const campos = Object.entries(validacao.data);
  if (campos.length === 0) {
    res.status(400).json({ erro: 'Nenhum campo para atualizar.' });
    return;
  }
  const sets = campos.map(([chave], i) => `${chave} = $${i + 2}`).join(', ');
  const valores = campos.map(([, valor]) => valor ?? null);

  const resultado = await pool.query(
    `UPDATE estabelecimentos SET ${sets} WHERE id = $1 RETURNING *`,
    [req.params.id, ...valores],
  );
  res.json(resultado.rows[0]);
});

// DELETE /estabelecimentos/:id — remove (só o dono). Os produtos vão junto.
estabelecimentosRouter.delete('/:id', autenticar, async (req, res) => {
  const atual = await pool.query(
    'SELECT usuario_id FROM estabelecimentos WHERE id = $1',
    [req.params.id],
  );
  if (atual.rows.length === 0) {
    res.status(404).json({ erro: 'Estabelecimento não encontrado.' });
    return;
  }
  if (atual.rows[0].usuario_id !== req.usuario?.id) {
    res
      .status(403)
      .json({ erro: 'Você só pode remover o seu próprio estabelecimento.' });
    return;
  }

  await pool.query('DELETE FROM estabelecimentos WHERE id = $1', [req.params.id]);
  res.status(204).send();
});
