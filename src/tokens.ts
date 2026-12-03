/**
 * tokens.ts — criação e verificação dos tokens de autenticação.
 *
 * Dois tipos de token, com papéis diferentes:
 *
 * - ACCESS token (JWT, 1 dia): o "crachá" que o cliente mostra nas
 *   rotas protegidas. É curto de propósito: se vazar, só vale por 1
 *   dia. Assinado com JWT_SECRET.
 * - REFRESH token (opaco, 30 dias): serve só para pedir um access
 *   token novo, sem digitar a senha de novo. Não é um JWT — é uma
 *   sequência aleatória de 64 caracteres hexadecimais. O que vai ao
 *   banco é o HASH SHA-256 dele (nunca o token em texto): se o banco
 *   vazar, o hash não serve para se passar pelo usuário. A validade
 *   dele é conferida no banco (expiração + revogação), não por
 *   assinatura — por isso ele não precisa de um segundo segredo.
 *   Guardar o hash em vez do token é o mesmo princípio do hash de
 *   senha: o banco nunca guarda um segredo utilizável.
 *
 * Fluxo:
 * 1. Login/cadastro devolve os dois tokens.
 * 2. Quando o access expira, o cliente chama POST /auth/refresh com
 *    o refresh token e recebe um access novo + um refresh novo
 *    (rotação: o refresh antigo é revogado na hora).
 * 3. Logout revoga o refresh token — depois disso, ele não renova
 *    mais nada, mesmo dentro do prazo de 30 dias.
 */
import { randomBytes, createHash } from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from './config';

export interface DadosUsuarioToken {
  id: string;
  email: string;
  tipo: string;
}

// Access token: JWT válido por 1 dia.
export function gerarAccessToken(usuario: DadosUsuarioToken): string {
  return jwt.sign(
    { id: usuario.id, email: usuario.email, tipo: usuario.tipo },
    config.jwtSecret,
    { expiresIn: '1d' },
  );
}

// Refresh token: 32 bytes aleatórios (64 caracteres hex). O valor
// devolvido ao cliente; no banco só guardamos o hash (ver abaixo).
export function gerarRefreshToken(): string {
  return randomBytes(32).toString('hex');
}

// Hash SHA-256 do refresh token — é isto que fica salvo no banco.
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Validade do refresh token: 30 dias a partir de agora.
export function expiracaoRefreshToken(): Date {
  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
}
