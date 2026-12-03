import { z } from 'zod';

// Schemas de validacao (Zod) usados pelas rotas da API.
// Reconstruidos a partir das rotas, do banco (db.ts) e dos testes do projeto.

export const cadastroSchema = z.object({
  nome: z.string().min(2),
  email: z.string().email(),
  senha: z.string().min(6),
  tipo: z.enum(['cliente', 'estabelecimento']),
});

export const loginSchema = z.object({
  email: z.string().email(),
  senha: z.string().min(1),
});

export const refreshSchema = z.object({
  refresh_token: z.string().min(1),
});

export const estabelecimentoSchema = z.object({
  nome: z.string().min(2),
  tipo: z.enum(['padaria', 'cafeteria', 'confeitaria', 'emporio']),
  endereco: z.string().min(1),
  cidade: z.string().min(1),
  bairro: z.string().min(1),
  telefone: z.string().min(1).optional(),
  horario_abertura: z.string().min(1).optional(),
  horario_fechamento: z.string().min(1).optional(),
});

export const estabelecimentoUpdateSchema = estabelecimentoSchema.partial();

const produtoBaseSchema = z.object({
  nome: z.string().min(1),
  descricao: z.string().min(1).optional(),
  categoria: z.string().min(1),
  preco_original: z.number().positive(),
  preco_desconto: z.number().positive(),
  quantidade: z.number().int().min(0),
  data_validade: z.string().min(1),
  estabelecimento_id: z.number().int().positive(),
});

export const produtoSchema = produtoBaseSchema.refine(
  (dados) => dados.preco_desconto <= dados.preco_original,
  { message: 'preco_desconto deve ser menor ou igual a preco_original' },
);

export const produtoUpdateSchema = produtoBaseSchema.partial();

export const filtrosProdutosSchema = z.object({
  tipo_estabelecimento: z.string().optional(),
  categoria: z.string().optional(),
  desconto_min: z.coerce.number().min(0).max(100).optional(),
  cidade: z.string().optional(),
  bairro: z.string().optional(),
  ordenar: z.enum(['desconto', 'validade']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).default(10),
});
