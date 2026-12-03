/**
 * middleware/auth.ts — protege as rotas que exigem login.
 *
 * Como funciona:
 * 1. O cliente envia o token no cabeçalho: Authorization: Bearer <token>
 * 2. O token é verificado com o JWT_SECRET (só existe na variável de
 *    ambiente — nunca no código).
 * 3. Se for válido, os dados do usuário vão para `req.usuario` e a rota
 *    continua. Se não, a resposta é 401 e a rota nem é executada.
 */
import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface UsuarioToken {
  id: string;
  email: string;
  tipo: 'cliente' | 'estabelecimento';
}

// Estende o Request do Express para carregar o usuário autenticado.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: UsuarioToken;
    }
  }
}

export function autenticar(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const cabecalho = req.headers.authorization;

  if (!cabecalho || !cabecalho.startsWith('Bearer ')) {
    res.status(401).json({ erro: 'Token não enviado. Faça login primeiro.' });
    return;
  }

  const token = cabecalho.slice(7); // remove o "Bearer "

  try {
    const dados = jwt.verify(token, config.jwtSecret) as UsuarioToken;
    req.usuario = dados;
    next();
  } catch {
    res.status(401).json({ erro: 'Token inválido ou expirado.' });
  }
}
