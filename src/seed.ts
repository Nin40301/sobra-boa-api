/**
 * seed.ts — popula o banco com dados de exemplo (fictícios).
 *
 * Uso: npm run seed
 *
 * Cria 4 estabelecimentos de Brasília/DF e ~12 produtos excedentes,
 * além de 1 conta de cliente. As validades são calculadas a partir da
 * data de hoje, para o seed continuar válido quando for rodado de novo.
 *
 * ATENÇÃO: o script APAGA os dados das tabelas antes de inserir
 * (TRUNCATE). É para ambiente local de desenvolvimento, não produção.
 *
 * Contas criadas (só para demonstração local — senha: senha123):
 * - padaria@exemplo.com, cafe@exemplo.com, confeitaria@exemplo.com,
 *   emporio@exemplo.com (estabelecimentos)
 * - cliente@exemplo.com (cliente)
 */
import bcrypt from 'bcryptjs';
import { config } from './config';
import { criarTabelas, pool } from './db';

// Data de validade: hoje + N dias, no formato AAAA-MM-DD.
function validadeEm(dias: number): string {
  const data = new Date();
  data.setDate(data.getDate() + dias);
  return data.toISOString().slice(0, 10);
}

const ESTABELECIMENTOS = [
  {
    email: 'padaria@exemplo.com',
    nome: 'Padaria Pão Dourado',
    tipo: 'padaria',
    endereco: 'CLS 402, Bloco B, Loja 12',
    cidade: 'Brasília',
    bairro: 'Asa Sul',
    telefone: '(61) 3333-4002',
    horario_abertura: '06:00',
    horario_fechamento: '20:00',
  },
  {
    email: 'cafe@exemplo.com',
    nome: 'Café Aroma Central',
    tipo: 'cafeteria',
    endereco: 'QNA 12, Lote 4',
    cidade: 'Brasília',
    bairro: 'Taguatinga',
    telefone: '(61) 3333-1204',
    horario_abertura: '07:00',
    horario_fechamento: '19:00',
  },
  {
    email: 'confeitaria@exemplo.com',
    nome: 'Doce Encanto Confeitaria',
    tipo: 'confeitaria',
    endereco: 'Av. das Araucárias, Lote 8, Loja 3',
    cidade: 'Brasília',
    bairro: 'Águas Claras',
    telefone: '(61) 3333-0806',
    horario_abertura: '08:00',
    horario_fechamento: '19:00',
  },
  {
    email: 'emporio@exemplo.com',
    nome: 'Empório Sabor da Terra',
    tipo: 'emporio',
    endereco: 'QE 24, Conjunto A, Loja 5',
    cidade: 'Brasília',
    bairro: 'Guará',
    telefone: '(61) 3333-2408',
    horario_abertura: '08:00',
    horario_fechamento: '21:00',
  },
] as const;

// [nome, descrição, categoria, preço original, preço com desconto, qtd, validade em dias]
const PRODUTOS: Array<[string, string, string, number, number, number, number]> = [
  ['Pão francês (pacote com 10)', 'Pães do dia, assados pela manhã.', 'pães', 12.0, 5.0, 20, 1],
  ['Bolo de cenoura com chocolate', 'Bolo inteiro, fatia generosa.', 'bolos', 45.0, 18.0, 4, 1],
  ['Croissant de presunto e queijo', 'Folhado assado no dia.', 'salgados', 9.0, 4.0, 12, 1],
  ['Café coado 500ml', 'Garrafa térmica com café passado na hora.', 'bebidas', 15.0, 6.0, 6, 1],
  ['Torta de limão (fatia)', 'Fatia individual da torta do dia.', 'doces', 12.0, 5.0, 10, 2],
  ['Brigadeiro gourmet (caixa com 6)', 'Caixa com 6 unidades.', 'doces', 18.0, 7.0, 8, 2],
  ['Bolo de fubá com goiabada', 'Bolo caseiro, forma inteira.', 'bolos', 38.0, 15.0, 3, 2],
  ['Queijo minas frescal 500g', 'Peça inteira, produção local.', 'laticínios', 28.0, 12.0, 7, 3],
  ['Pão de queijo (pacote com 12)', 'Congelado, pronto para assar.', 'pães', 16.0, 7.0, 15, 4],
  ['Salgado assado sortido (10 un.)', 'Esfiha, empada e quibe assado.', 'salgados', 30.0, 12.0, 9, 2],
  ['Doce de leite caseiro 400g', 'Pote de vidro, produção artesanal.', 'doces', 22.0, 9.0, 5, 5],
  ['Biscoito amanteigado 300g', 'Pacote fechado, feito na semana.', 'pães', 14.0, 6.0, 11, 6],
];

async function seed(): Promise<void> {
  // O seed precisa do JWT_SECRET configurado (o config exige), mesmo
  // sem usar token aqui — é a mesma regra do servidor.
  void config;
  await criarTabelas();

  await pool.query(
    'TRUNCATE produtos, estabelecimentos, usuarios RESTART IDENTITY CASCADE',
  );

  const senhaHash = await bcrypt.hash('senha123', 10);
  const idsPorEmail = new Map<string, string>();

  for (const est of ESTABELECIMENTOS) {
    const usuario = await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, tipo)
       VALUES ($1, $2, $3, 'estabelecimento') RETURNING id`,
      [est.nome, est.email, senhaHash],
    );
    idsPorEmail.set(est.email, usuario.rows[0].id);
  }

  await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, tipo)
     VALUES ('Cliente Demonstração', 'cliente@exemplo.com', $1, 'cliente')`,
    [senhaHash],
  );

  const idsEstabelecimentos: string[] = [];
  for (const est of ESTABELECIMENTOS) {
    const resultado = await pool.query(
      `INSERT INTO estabelecimentos
         (usuario_id, nome, tipo, endereco, cidade, bairro, telefone,
          horario_abertura, horario_fechamento)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        idsPorEmail.get(est.email),
        est.nome,
        est.tipo,
        est.endereco,
        est.cidade,
        est.bairro,
        est.telefone,
        est.horario_abertura,
        est.horario_fechamento,
      ],
    );
    idsEstabelecimentos.push(resultado.rows[0].id);
  }

  // Distribui os produtos entre os 4 estabelecimentos, em rodízio.
  for (let i = 0; i < PRODUTOS.length; i++) {
    const [nome, descricao, categoria, original, desconto, qtd, dias] =
      PRODUTOS[i];
    await pool.query(
      `INSERT INTO produtos
         (estabelecimento_id, nome, descricao, categoria, preco_original,
          preco_desconto, quantidade, data_validade)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        idsEstabelecimentos[i % idsEstabelecimentos.length],
        nome,
        descricao,
        categoria,
        original,
        desconto,
        qtd,
        validadeEm(dias),
      ],
    );
  }

  console.log(
    `Seed concluído: ${ESTABELECIMENTOS.length} estabelecimentos, ${PRODUTOS.length} produtos, 1 cliente.`,
  );
  await pool.end();
}

seed().catch((erro) => {
  console.error('Falha no seed:', erro.message);
  process.exit(1);
});
