/**
 * rateLimit.ts — limites de requisições por IP.
 *
 * Dois limitadores, com propósitos diferentes:
 *
 * - AUTH (cadastro, login, refresh, logout): 10 tentativas por 15
 *   minutos por IP. É restrito de propósito: um atacante tentando
 *   adivinhar senhas (força bruta) bate no teto rapidinho. Um usuário
 *   normal erra a senha no máximo umas 2 ou 3 vezes.
 * - VITRINE (GET /produtos): 100 requisições por 15 minutos por IP.
 *   É generoso: a vitrine é pública e qualquer visitante navegando
 *   (inclusive rolando páginas) não pode ser bloqueado à toa.
 *
 * Quando o limite estoura, a resposta é 429 com mensagem em pt-BR.
 *
 * Os valores vêm de `config.rateLimit` (ajustáveis por variável de
 * ambiente) e podem ser sobrescritos por `criarLimitadores()` — é
 * assim que os testes usam limites baixos para verificar o 429 sem
 * precisar de 100 requisições de verdade.
 *
 * Limitação conhecida: o armazenamento é em memória (padrão da
 * biblioteca). Com uma única instância (caso do Render gratuito)
 * funciona bem; com várias instâncias rodando ao mesmo tempo, cada
 * uma contaria separado — aí seria preciso um armazenamento
 * compartilhado (ex.: Redis).
 */
import rateLimit, { RateLimitRequestHandler } from 'express-rate-limit';
import { config } from './config';

export interface OpcoesLimitador {
  janelaMs?: number;
  max?: number;
}

export interface OpcoesLimitadores {
  auth?: OpcoesLimitador;
  vitrine?: OpcoesLimitador;
}

function criarLimitador(
  janelaMs: number,
  max: number,
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: janelaMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        erro: 'Muitas requisições. Tente novamente em alguns minutos.',
      });
    },
  });
}

export function criarLimitadores(opcoes: OpcoesLimitadores = {}): {
  auth: RateLimitRequestHandler;
  vitrine: RateLimitRequestHandler;
} {
  return {
    auth: criarLimitador(
      opcoes.auth?.janelaMs ?? config.rateLimit.janelaMs,
      opcoes.auth?.max ?? config.rateLimit.authMax,
    ),
    vitrine: criarLimitador(
      opcoes.vitrine?.janelaMs ?? config.rateLimit.janelaMs,
      opcoes.vitrine?.max ?? config.rateLimit.vitrineMax,
    ),
  };
}
