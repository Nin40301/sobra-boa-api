/**
 * config.ts — centraliza a leitura das variáveis de ambiente.
 *
 * Regra de segurança: NENHUM segredo fica escrito no código.
 * O JWT_SECRET (chave que assina os tokens de login) só existe na
 * variável de ambiente. Se ela não estiver definida, o servidor nem
 * inicia — e avisa claramente o que falta.
 */
import 'dotenv/config';

function requireEnv(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(
      `Variável de ambiente ${nome} não definida. ` +
        `Crie um arquivo .env (veja o .env.example) com ${nome} preenchido.`,
    );
  }
  return valor;
}

export const config = {
  // Porta do servidor. Opcional: padrão 3000.
  port: Number(process.env.PORT ?? 3000),

  // Segredo do JWT (access token). Obrigatório — sem ele o servidor não sobe.
  jwtSecret: requireEnv('JWT_SECRET'),

  // Origem permitida pelo CORS (de onde o frontend pode chamar a API).
  // Opcional: padrão '*' (qualquer origem). Em produção, troque pelo
  // endereço do frontend, ex.: https://sobra-boa-frontend.onrender.com
  corsOrigin: process.env.CORS_ORIGIN ?? '*',

  // Rate limiting — limites por IP. Podem ser ajustados por variável de
  // ambiente; os padrões são os de produção.
  rateLimit: {
    // Janela de tempo (15 minutos) para os dois limitadores.
    janelaMs: 15 * 60 * 1000,
    // Rotas de autenticação (login, cadastro, refresh, logout): poucas
    // tentativas, para travar força bruta de senha.
    authMax: Number(process.env.RATE_LIMIT_AUTH_MAX ?? 10),
    // Vitrine pública: limite generoso, para não atrapalhar quem navega.
    vitrineMax: Number(process.env.RATE_LIMIT_VITRINE_MAX ?? 100),
  },

  // Conexão com o PostgreSQL. Padrão: banco local criado pelo docker-compose.
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgres://postgres:postgres@localhost:5432/sobra_boa',
};
