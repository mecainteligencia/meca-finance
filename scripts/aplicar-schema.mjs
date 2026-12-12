#!/usr/bin/env node
/**
 * Roda o schema.sql no banco a cada publicação de produção na Vercel, para
 * atualizar o app não exigir colar SQL à mão. O schema.sql é feito para rodar
 * quantas vezes for preciso (cria o que falta, não apaga dado nenhum).
 *
 * Só roda com a variável SUPABASE_DB_URL (ou a POSTGRES_URL_NON_POOLING que a
 * integração Supabase da Vercel cria) e só na publicação de produção: versão de
 * teste e build no computador não mexem no banco. Para rodar agora, de qualquer
 * lugar: npm run aplicar-schema -- --agora
 *
 * Tudo numa transação: se algo falhar, nada muda no banco e o build para, então
 * a versão que já está no ar continua no ar.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.SUPABASE_DB_URL || process.env.POSTGRES_URL_NON_POOLING;
const agora = process.argv.includes('--agora');

if (!url) {
  console.log('aplicar-schema: sem SUPABASE_DB_URL, pulado. Rode o schema.sql no SQL Editor do Supabase quando atualizar.');
  process.exit(0);
}
if (!agora && process.env.VERCEL_ENV !== 'production') {
  console.log('aplicar-schema: só roda na publicação de produção da Vercel, pulado.');
  process.exit(0);
}

// O certificado do Supabase não está na lista padrão do Node: a conexão é
// cifrada, sem conferir a cadeia. O sslmode do endereço sairia por cima disso.
const endereco = new URL(url);
endereco.searchParams.delete('sslmode');

const sql = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql'), 'utf8');
const cliente = new pg.Client({
  connectionString: endereco.toString(),
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 20_000,
});

try {
  await cliente.connect();
  await cliente.query('begin');
  await cliente.query(sql);
  await cliente.query('commit');
  console.log('aplicar-schema: banco atualizado.');
} catch (e) {
  await cliente.query('rollback').catch(() => {});
  // Só a mensagem: o erro do pg pode trazer o endereço, que tem a senha.
  console.error(`aplicar-schema: falhou, nada foi alterado no banco. ${e.message}`);
  process.exitCode = 1;
} finally {
  await cliente.end().catch(() => {});
}
