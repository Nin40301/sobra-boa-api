/**
 * routes/auth.ts — cadastro, login, refresh e logout.
 *
 * Fluxo:
 * - Cadastro: recebe nome, e-mail, senha e tipo (cliente ou
 *   estabelecimento). A senha NUNCA é salva como texto: ela passa pelo
 *   bcrypt, que gera um hash (senha_hash) — é o hash que vai ao banco.
 *   O e-mail é único: se já existir, a resposta é 409.
 * - Login: confere e-mail + senha. Se bater, devolve um access token
 *   JWT (1 dia) E um refresh token (30 dias).
 * - Refresh: troca um refresh token válido por um access token novo.
 *   O refresh antigo é revogado e um refresh novo é emitido (rotação:
 *   cada refresh só pode ser usado uma vez — se alguém roubar um
 *   refresh e tentar reutilizá-lo, ele já estará revogado).
 * - Logout: revoga o refresh token. Depois disso, ele não renova
 *   mais nada, mesmo dentro do prazo de 30 dias.
 *
 * Por que o access token dura só 1 dia (antes eram 7)? Porque o
 * refresh faz o trabalho de manter a sessão: um access curto limita
 * o dano se ele vazar (só vale por 1 dia), e quem está usando o app
 * renova sem perceber — o cliente chama /auth/refresh quando o
 * access expira. O refresh, por sua vez, fica guardado no banco e
 * pode ser revogado a qualquer momento (logout).
 */
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pool } from '../db';
import { cadastroSchema, loginSchema, refreshSchema } from '../schemas';
import {
  expiracaoRefreshToken,
  gerarAccessToken,
  gerarRefreshToken,
  hashRefreshToken,
} from '../tokens';

export const authRouter = Router();

interface UsuarioPublico {
  id: string;
  nome: string;
  email: string;
  tipo: string;
}

// Cria um refresh token para o usuário, guarda o HASH no banco e
// devolve o token em texto (só nesta hora ele existe em texto).
async function emitirRefreshToken(usuarioId: string): Promise<string> {
  const refreshToken = gerarRefreshToken();
  await pool.query(
    `INSERT INTO refresh_tokens (usuario_id, token_hash, expira_em)
     VALUES ($1, $2, $3)`,
    [usuarioId, hashRefreshToken(refreshToken), expiracaoRefreshToken()],
  );
  return refreshToken;
}

// POST /auth/cadastro — cria a conta e já devolve os dois tokens.
authRouter.post('/cadastro', async (req, res) => {
  const validacao = cadastroSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }
  const { nome, email, senha, tipo } = validacao.data;

  // 10 é o "custo" do bcrypt: quanto maior, mais lento (e mais seguro).
  const senhaHash = await bcrypt.hash(senha, 10);

  try {
    const resultado = await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, tipo)
       VALUES ($1, $2, $3, $4)
       RETURNING id, nome, email, tipo, criado_em`,
      [nome, email, senhaHash, tipo],
    );
    const usuario = resultado.rows[0] as UsuarioPublico;
    const refreshToken = await emitirRefreshToken(usuario.id);
    res.status(201).json({
      usuario,
      token: gerarAccessToken(usuario),
      refresh_token: refreshToken,
    });
  } catch (erro: unknown) {
    // Código 23505 do Postgres = violação de UNIQUE (e-mail já existe).
    if ((erro as { code?: string }).code === '23505') {
      res.status(409).json({ erro: 'Já existe uma conta com este e-mail.' });
      return;
    }
    throw erro;
  }
});

// POST /auth/login — confere as credenciais e devolve os dois tokens.
authRouter.post('/login', async (req, res) => {
  const validacao = loginSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }
  const { email, senha } = validacao.data;

  const resultado = await pool.query(
    'SELECT id, nome, email, senha_hash, tipo FROM usuarios WHERE email = $1',
    [email],
  );
  const usuario = resultado.rows[0];

  // Mensagem genérica de propósito: não revela se o e-mail existe ou não.
  if (!usuario) {
    res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
    return;
  }

  const senhaConfere = await bcrypt.compare(senha, usuario.senha_hash);
  if (!senhaConfere) {
    res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
    return;
  }

  const { senha_hash: _removido, ...usuarioPublico } = usuario;
  const refreshToken = await emitirRefreshToken(usuario.id);
  res.json({
    usuario: usuarioPublico,
    token: gerarAccessToken(usuario),
    refresh_token: refreshToken,
  });
});

// POST /auth/refresh — troca um refresh token por um access token novo
// (e um refresh token novo — rotação).
authRouter.post('/refresh', async (req, res) => {
  const validacao = refreshSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }
  const { refresh_token } = validacao.data;

  // Mensagem única para todos os casos de falha: não revela se o token
  // existe, se expirou ou se foi revogado.
  const falha = () =>
    res.status(401).json({ erro: 'Refresh token inválido ou expirado.' });

  const registro = await pool.query(
    `SELECT id, usuario_id, expira_em, revogado
     FROM refresh_tokens WHERE token_hash = $1`,
    [hashRefreshToken(refresh_token)],
  );
  const salvo = registro.rows[0];
  if (!salvo || salvo.revogado || new Date(salvo.expira_em) < new Date()) {
    falha();
    return;
  }

  const usuarioRes = await pool.query(
    'SELECT id, nome, email, tipo FROM usuarios WHERE id = $1',
    [salvo.usuario_id],
  );
  const usuario = usuarioRes.rows[0] as UsuarioPublico | undefined;
  if (!usuario) {
    falha();
    return;
  }

  // Rotação em transação: revoga o refresh antigo e cria o novo juntos.
  // Se uma das duas falhar, nenhuma acontece — o refresh antigo
  // continua válido e o cliente pode tentar de novo.
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(
      'UPDATE refresh_tokens SET revogado = true WHERE id = $1',
      [salvo.id],
    );
    const novoRefreshToken = gerarRefreshToken();
    await cliente.query(
      `INSERT INTO refresh_tokens (usuario_id, token_hash, expira_em)
       VALUES ($1, $2, $3)`,
      [
        usuario.id,
        hashRefreshToken(novoRefreshToken),
        expiracaoRefreshToken(),
      ],
    );
    await cliente.query('COMMIT');
    res.json({
      token: gerarAccessToken(usuario),
      refresh_token: novoRefreshToken,
    });
  } catch (erro) {
    await cliente.query('ROLLBACK');
    throw erro;
  } finally {
    cliente.release();
  }
});

// POST /auth/logout — revoga o refresh token. Idempotente: revogar um
// token que não existe (ou já revogado) também devolve 204, sem revelar
// se o token existia.
authRouter.post('/logout', async (req, res) => {
  const validacao = refreshSchema.safeParse(req.body);
  if (!validacao.success) {
    res.status(400).json({ erro: 'Dados inválidos', detalhes: validacao.error.issues });
    return;
  }
  await pool.query(
    'UPDATE refresh_tokens SET revogado = true WHERE token_hash = $1',
    [hashRefreshToken(validacao.data.refresh_token)],
  );
  res.status(204).send();
});
