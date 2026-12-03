/**
 * app.ts — monta o aplicativo Express (sem subir o servidor).
 *
 * Separar o `app` do `index.ts` (que sobe o servidor) é de propósito:
 * os testes importam o app e fazem requisições com o supertest sem
 * precisar abrir porta nenhuma.
 *
 * Camadas de proteção ligadas aqui (fatia 2):
 * - `trust proxy`: o Render (e qualquer proxy reverso) repassa o IP
 *   real do cliente no cabeçalho X-Forwarded-For. Sem isso, o
 *   Express veria o IP do proxy em todas as requisições — e o rate
 *   limit contaria todo mundo como um único IP. O valor 1 significa
 *   "confie em 1 proxy na frente" (o do Render).
 * - `helmet`: cabeçalhos HTTP de segurança (ex.: X-Content-Type-Options,
 *   X-Frame-Options) com os padrões recomendados da biblioteca.
 * - `cors`: libera o frontend de chamar a API. A origem permitida
 *   vem da variável CORS_ORIGIN (padrão: qualquer origem).
 * - Rate limiting: limite de tentativas nas rotas de autenticação
 *   (restrito) e na vitrine pública (generoso) — ver rateLimit.ts.
 */
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config';
import { criarLimitadores, OpcoesLimitadores } from './rateLimit';
import { authRouter } from './routes/auth';
import { estabelecimentosRouter } from './routes/estabelecimentos';
import { produtosRouter } from './routes/produtos';

export interface OpcoesApp {
  // Permite sobrescrever os limites (usado nos testes de rate limit).
  limitadores?: OpcoesLimitadores;
}

export function criarApp(opcoes: OpcoesApp = {}): express.Express {
  const app = express();
  // Confia no proxy reverso (Render) para o IP real do cliente.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json());

  const limitadores = criarLimitadores(opcoes.limitadores);

  // Checagem rápida de saúde (para saber se a API está no ar).
  app.get('/saude', (_req, res) => res.json({ ok: true }));

  // Autenticação com limite restrito (força bruta de senha).
  app.use('/auth', limitadores.auth, authRouter);
  app.use('/estabelecimentos', estabelecimentosRouter);
  // Vitrine pública com limite generoso: o limitador vale só para a
  // listagem (GET /produtos); detalhe, criação, edição e remoção de
  // produtos não passam por ele.
  app.get('/produtos', limitadores.vitrine, (_req, _res, next) => next());
  // O router de produtos usa caminhos completos (/produtos... e
  // /estabelecimentos/:id/produtos), por isso é registrado na raiz.
  app.use(produtosRouter);

  // Tratamento central de erros: qualquer erro não tratado nas rotas
  // cai aqui e vira uma resposta 500 padronizada (sem vazar detalhes).
  app.use(
    (
      erro: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error(erro);
      res.status(500).json({ erro: 'Erro interno do servidor.' });
    },
  );

  return app;
}
