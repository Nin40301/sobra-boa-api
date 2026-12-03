/**
 * schemas.ts — validação de tudo o que chega pela API, com Zod.
 *
 * Cada rota valida o corpo da requisição contra um desses esquemas
 * ANTES de tocar no banco. Se algo estiver errado (campo faltando,
 * preço de desconto maior que o original, data inválida...), a API
 * responde 400 com a lista de problemas — em vez de quebrar ou salvar
 * dado inválido.
 */
import { z } from 'zod';

export const tipoUsuario = z.enum(['cliente', 'estabelecimento']);
export const tipoEstabelecimento = z.enum([
  'padaria',
  'cafeteria',
  'confeitaria',
  'emporio',
]);

const horario = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário no formato HH:MM (ex.: 07:00)')
  .optional();

export const cadastroSchema = z.object({
  nome: z.string().min(2, 'Nome precisa ter pelo menos 2 caracteres'),
  email: z.string().email('E-mail inválido'),
  senha: z.string().min(6, 'Senha precisa ter pelo menos 6 caracteres'),
  tipo: tipoUsuario,
});

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  senha: z.string().min(1, 'Senha é obrigatória'),
});

// Corpo do refresh e do logout: o refresh token em texto.
export const refreshSchema = z.object({
  refresh_token: z.string().min(1, 'Refresh token é obrigatório'),
});

export const estabelecimentoSchema = z.object({
  nome: z.string().min(2, 'Nome precisa ter pelo menos 2 caracteres'),
  tipo: tipoEstabelecimento,
  endereco: z.string().min(3, 'Endereço é obrigatório'),
  cidade: z.string().min(2, 'Cidade é obrigatória'),
  bairro: z.string().min(2, 'Bairro é obrigatório'),
  telefone: z.string().optional(),
  horario_abertura: horario,
  horario_fechamento: horario,
});

// Na atualização, todos os campos são opcionais — só muda o que vier.
export const estabelecimentoUpdateSchema = estabelecimentoSchema.partial();

const produtoBase = z.object({
  nome: z.string().min(2, 'Nome precisa ter pelo menos 2 caracteres'),
  descricao: z.string().optional(),
  categoria: z.string().min(2, 'Categoria é obrigatória'),
  preco_original: z
    .number()
    .positive('Preço original precisa ser maior que zero'),
  preco_desconto: z
    .number()
    .positive('Preço com desconto precisa ser maior que zero'),
  quantidade: z
    .number()
    .int('Quantidade precisa ser um número inteiro')
    .min(0, 'Quantidade não pode ser negativa'),
  // Aceita "2026-12-10" (o Zod valida o formato de data).
  data_validade: z.string().date('Data de validade inválida (use AAAA-MM-DD)'),
});

// Regra de negócio: o preço com desconto não pode passar do original.
export const produtoSchema = produtoBase.refine(
  (dados) => dados.preco_desconto <= dados.preco_original,
  {
    message: 'Preço com desconto não pode ser maior que o preço original',
    path: ['preco_desconto'],
  },
);

export const produtoUpdateSchema = produtoBase
  .partial()
  .refine(
    (dados) =>
      dados.preco_desconto === undefined ||
      dados.preco_original === undefined ||
      dados.preco_desconto <= dados.preco_original,
    {
      message: 'Preço com desconto não pode ser maior que o preço original',
      path: ['preco_desconto'],
    },
  );

// Filtros da listagem pública de produtos (tudo opcional, vem da query string).
export const filtrosProdutosSchema = z.object({
  tipo_estabelecimento: tipoEstabelecimento.optional(),
  categoria: z.string().optional(),
  desconto_min: z.coerce.number().min(0).max(100).optional(),
  desconto_max: z.coerce.number().min(0).max(100).optional(),
  cidade: z.string().optional(),
  bairro: z.string().optional(),
  ordenar: z.enum(['desconto', 'validade']).optional(),
  // Paginação: page começa em 1; limit é a quantidade por página.
  // O limite é cortado em 50 no código (ver produtos.ts) — pedir mais
  // que 50 não dá erro, só devolve 50 por página.
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).optional(),
});
