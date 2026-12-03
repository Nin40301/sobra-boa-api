/**
 * db.ts — conexão com o PostgreSQL e criação das tabelas.
 *
 * O projeto usa o driver `pg` (Pool de conexões). As tabelas são criadas
 * pela função `criarTabelas()`, chamada na inicialização do servidor e
 * nos testes — assim não é preciso rodar migração manual para começar.
 *
 * Esquema (3 tabelas):
 * - usuarios: quem usa a plataforma (cliente ou estabelecimento).
 * - estabelecimentos: o comércio (padaria, cafeteria, confeitaria ou
 *   empório). Cada estabelecimento pertence a um usuário.
 * - produtos: os alimentos excedentes publicados por um estabelecimento.
 */
import { Pool } from 'pg';
import { config } from './config';

export const pool = new Pool({ connectionString: config.databaseUrl });

export async function criarTabelas(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      nome VARCHAR(120) NOT NULL,
      email VARCHAR(160) NOT NULL UNIQUE,
      senha_hash VARCHAR(255) NOT NULL,
      tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('cliente', 'estabelecimento')),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS estabelecimentos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      usuario_id UUID NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
      nome VARCHAR(120) NOT NULL,
      tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('padaria', 'cafeteria', 'confeitaria', 'emporio')),
      endereco VARCHAR(255) NOT NULL,
      cidade VARCHAR(120) NOT NULL,
      bairro VARCHAR(120) NOT NULL,
      telefone VARCHAR(30),
      horario_abertura TIME,
      horario_fechamento TIME,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS produtos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      estabelecimento_id UUID NOT NULL REFERENCES estabelecimentos(id) ON DELETE CASCADE,
      nome VARCHAR(120) NOT NULL,
      descricao TEXT,
      categoria VARCHAR(60) NOT NULL,
      preco_original NUMERIC(10, 2) NOT NULL CHECK (preco_original > 0),
      preco_desconto NUMERIC(10, 2) NOT NULL CHECK (preco_desconto > 0),
      quantidade INT NOT NULL CHECK (quantidade >= 0),
      data_validade DATE NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_produtos_estabelecimento
      ON produtos (estabelecimento_id);
    CREATE INDEX IF NOT EXISTS idx_produtos_categoria
      ON produtos (categoria);
    CREATE INDEX IF NOT EXISTS idx_produtos_validade
      ON produtos (data_validade);

    -- Refresh tokens: permitem renovar o access token sem pedir a senha
    -- de novo. O token em si NUNCA é salvo em texto: o que vai ao banco
    -- é o hash SHA-256 dele. Se o banco vazar, o hash não serve para
    -- se passar pelo usuário. Um token pode ser revogado (logout) e
    -- expira em 30 dias. Rotação: a cada refresh, o token antigo é
    -- revogado e um novo é emitido.
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) NOT NULL UNIQUE,
      expira_em TIMESTAMPTZ NOT NULL,
      revogado BOOLEAN NOT NULL DEFAULT false,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_usuario
      ON refresh_tokens (usuario_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash
      ON refresh_tokens (token_hash);
  `);
}
