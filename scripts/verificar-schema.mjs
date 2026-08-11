#!/usr/bin/env node
/**
 * Confere o schema.sql antes de publicar.
 *
 * Não acessa banco nenhum: lê o próprio arquivo e o código-fonte. Isso é de
 * propósito — roda sem credencial, em qualquer máquina, e o que ele verifica
 * são justamente as três falhas que já quebraram instalação nova aqui:
 *
 *   1. Tabela referenciada por chave estrangeira antes de existir
 *      (o Postgres recusa; só aparece em banco vazio, nunca no seu já criado).
 *   2. Tabela criada mas esquecida no bloco de RLS
 *      (dados ficariam acessíveis sem política).
 *   3. Coluna que o código consulta mas o schema.sql não cria
 *      (o app quebra no primeiro acesso de quem instalou).
 *
 * Uso: npm run verificar-schema
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const sql = readFileSync(join(raiz, 'schema.sql'), 'utf8');

const problemas = [];
const aviso = (check, msg) => problemas.push(`${check}: ${msg}`);

// ── Lê as tabelas do schema.sql, na ordem em que aparecem ────────────────
const tabelas = new Map(); // nome -> { ordem, colunas:Set, refs:[] }
const reTabela = /create table if not exists (\w+) \(([\s\S]*?)\n\);/g;
let m, ordem = 0;
while ((m = reTabela.exec(sql))) {
  const [, nome, corpo] = m;
  const colunas = new Set();
  for (const linha of corpo.split('\n')) {
    // Coluna = linha indentada que começa com identificador. Pula comentários
    // e cláusulas de tabela (primary key, unique, check).
    const c = linha.match(/^\s{2,}(\w+)\s+\S/);
    if (!c) continue;
    if (['primary', 'unique', 'check', 'foreign', 'constraint'].includes(c[1])) continue;
    colunas.add(c[1]);
  }
  const refs = [...corpo.matchAll(/references\s+(\w+)\s*\(/g)].map(r => r[1]);
  tabelas.set(nome, { ordem: ordem++, colunas, refs });
}

// ── 1. Ordem das chaves estrangeiras ─────────────────────────────────────
for (const [nome, t] of tabelas) {
  for (const alvo of t.refs) {
    if (alvo === nome) continue; // auto-referência é válida
    const destino = tabelas.get(alvo);
    if (!destino) {
      aviso('FK', `${nome} referencia "${alvo}", que o schema.sql não cria`);
    } else if (destino.ordem > t.ordem) {
      aviso('FK', `${nome} referencia "${alvo}", criada depois — falha em banco vazio`);
    }
  }
}

// ── 2. Cobertura de RLS ──────────────────────────────────────────────────
// Duas formas válidas: dentro do array do bloco DO, ou com política própria.
const noArray = new Set(
  [...sql.matchAll(/'(\w+)'/g)].map(x => x[1]).filter(n => tabelas.has(n)),
);
const comPoliticaPropria = new Set(
  [...sql.matchAll(/alter table (\w+) enable row level security/g)].map(x => x[1]),
);
for (const nome of tabelas.keys()) {
  if (!noArray.has(nome) && !comPoliticaPropria.has(nome)) {
    aviso('RLS', `tabela "${nome}" não aparece no bloco de RLS`);
  }
}

// ── 3. O código consulta coluna que o schema.sql não cria ────────────────
/**
 * Separa as colunas de um `.select()` nas vírgulas de primeiro nível.
 * Um split simples quebraria joins como `compras(data, created_at)` no meio e
 * trataria "created_at)" como coluna da tabela de fora.
 */
function separarColunas(selecao) {
  const partes = [];
  let atual = '', profundidade = 0;
  for (const ch of selecao) {
    if (ch === '(') profundidade++;
    else if (ch === ')') profundidade--;
    if (ch === ',' && profundidade === 0) { partes.push(atual); atual = ''; continue; }
    atual += ch;
  }
  partes.push(atual);
  return partes;
}

function arquivosFonte(dir) {
  const saida = [];
  for (const item of readdirSync(dir)) {
    const caminho = join(dir, item);
    if (statSync(caminho).isDirectory()) saida.push(...arquivosFonte(caminho));
    else if (/\.tsx?$/.test(item)) saida.push(caminho);
  }
  return saida;
}

for (const arquivo of arquivosFonte(join(raiz, 'src'))) {
  const codigo = readFileSync(arquivo, 'utf8');
  const rel = arquivo.slice(raiz.length + 1);
  // .from('tabela') ... .select('a, b, c') — só o par imediato, sem atravessar
  // outra chamada .from(), para não casar seleção de uma tabela com outra.
  const re = /\.from\('(\w+)'\)((?:(?!\.from\()[\s\S]){0,400}?)\.select\('([^']*)'\)/g;
  let q;
  while ((q = re.exec(codigo))) {
    const [, tabela, , selecao] = q;
    const t = tabelas.get(tabela);
    if (!t) {
      aviso('CÓDIGO', `${rel} consulta a tabela "${tabela}", que o schema.sql não cria`);
      continue;
    }
    for (const bruto of separarColunas(selecao)) {
      const col = bruto.trim();
      // Pula '*', joins aninhados e apelidos — só valida nome simples.
      if (!col || col === '*' || col.includes('(') || col.includes(':')) continue;
      if (!t.colunas.has(col)) {
        aviso('CÓDIGO', `${rel} consulta ${tabela}.${col}, que o schema.sql não cria`);
      }
    }
  }
}

// ── Resultado ────────────────────────────────────────────────────────────
console.log(`schema.sql: ${tabelas.size} tabelas\n`);
if (problemas.length === 0) {
  console.log('✓ Nenhum problema encontrado.');
  process.exit(0);
}
for (const p of problemas) console.log(`✗ ${p}`);
console.log(`\n${problemas.length} problema(s).`);
process.exit(1);
