/**
 * Verificação das regras críticas da integração Pluggy (sem rede, sem banco).
 * Rodar com: npm run verificar-pluggy
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Resolve imports sem extensão usados pelo Next.js (`./contasInternas` → `./contasInternas.ts`).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) {
        return nextResolve(candidate.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  aplicarRegraCategoria,
  casarExistente,
  compararSegredo,
  converterValorPluggy,
  ehNaoContaPluggy,
  escolherHashLivre,
  extrairDataISO,
  prepararRegrasCategoria,
  resolverDataFaturaPluggy,
  validarAssinaturaWebhook,
} = await import('../src/lib/pluggy.ts');

// 1) Conversão de sinal: despesa < 0, receita > 0
assert.equal(converterValorPluggy({ amount: -120.5, type: 'DEBIT' }, 'BANK'), -120.5);
assert.equal(converterValorPluggy({ amount: 5000, type: 'CREDIT' }, 'BANK'), 5000);
// Cartão de crédito: vale o sinal de amount (compra positiva -> no app vira negativa)
assert.equal(converterValorPluggy({ amount: 89.9, type: 'DEBIT' }, 'CREDIT'), -89.9);
// Exemplo da própria documentação: compra parcelada no cartão com type CREDIT
assert.equal(converterValorPluggy({ amount: 159.2, type: 'CREDIT' }, 'CREDIT'), -159.2);
assert.equal(converterValorPluggy({ amount: 89.9, type: null }, 'CREDIT'), -89.9);
// Estorno/crédito no cartão: Pluggy manda negativo -> no app vira positivo
assert.equal(converterValorPluggy({ amount: -25, type: 'CREDIT' }, 'CREDIT'), 25);
assert.equal(converterValorPluggy({ amount: -25, type: null }, 'CREDIT'), 25);
assert.equal(converterValorPluggy({ amount: 0, type: 'DEBIT' }, 'BANK'), 0);

// 2) Datas ISO (meia-noite UTC não pode voltar 1 dia em UTC-3)
assert.equal(extrairDataISO('2026-12-15T00:00:00.000Z'), '2026-12-15');
assert.equal(extrairDataISO('2026-12-15'), '2026-12-15');
assert.equal(extrairDataISO('2026-12-16T01:30:00.000Z'), '2026-12-15'); // 22:30 BRT do dia 15

// 3) Resolução de data_fatura
const faturas = new Map([['bill-dez', '2026-12-10']]);
assert.equal(
  resolverDataFaturaPluggy('2026-11-28', 'CREDIT', 'bill-dez', faturas, { tipo: 'cartao_credito', dia_fechamento: 25 }),
  '2026-12-01',
);
assert.equal(
  resolverDataFaturaPluggy('2026-11-28', 'CREDIT', null, faturas, { tipo: 'cartao_credito', dia_fechamento: 25 }),
  '2027-01-01',
);
assert.equal(
  resolverDataFaturaPluggy('2026-11-28', 'BANK', null, faturas, { tipo: 'a_vista' }),
  '2026-11-28',
);

// 4) Transferências internas e pagamento de fatura (estornos reais devem passar!)
assert.equal(ehNaoContaPluggy({ description: 'PIX RECEBIDO', category: 'Same person transfer' }, 'BANK', []), 'transferencia');
assert.equal(ehNaoContaPluggy({ description: 'FATURA CARTAO', category: 'Credit card payment' }, 'BANK', []), 'fatura');
assert.equal(ehNaoContaPluggy({ description: 'Pagamento recebido', category: null }, 'CREDIT', []), 'fatura');
assert.equal(ehNaoContaPluggy({ description: 'Pgto fatura', category: null }, 'CREDIT', []), 'fatura');
assert.equal(ehNaoContaPluggy({ description: 'Pagamento de cartão', category: null }, 'CREDIT', []), 'fatura');
assert.equal(ehNaoContaPluggy({ description: 'NET PGTO RECORRENTE', category: null }, 'CREDIT', []), null);
assert.equal(ehNaoContaPluggy({ description: 'CLARO PGTO FATU MENSAL', category: null }, 'CREDIT', []), null);
assert.equal(ehNaoContaPluggy({ description: 'Pix para Maria Silva', category: null }, 'BANK', ['maria silva']), 'transferencia');
assert.equal(ehNaoContaPluggy({ description: 'ESTORNO UBER *TRIP', category: null }, 'CREDIT', []), null);
assert.equal(ehNaoContaPluggy({ description: 'SUPERMERCADO EXTRA', category: 'Groceries' }, 'CREDIT', []), null);

// 5) Regras de categorização por substring (termo mais longo vence; <3 letras ignorado)
const regras = prepararRegrasCategoria([
  { termo_busca: 'pa', categoria_id_sugerida: 'cat-curta' },
  { termo_busca: 'ifood', categoria_id_sugerida: 'cat-delivery' },
  { termo_busca: 'ifood mercado', categoria_id_sugerida: 'cat-mercado' },
]);
assert.equal(aplicarRegraCategoria('ifood *restaurante central', regras), 'cat-delivery');
assert.equal(aplicarRegraCategoria('ifood mercado atacadao', regras), 'cat-mercado');
assert.equal(aplicarRegraCategoria('padaria central', regras), null);

// 6) Deduplicação de compras idênticas no mesmo dia (ordinal livre + consumo 1-para-1 de manuais)
const hashes = new Set(['2026-12-15|-800|padaria|conta-1#1']);
const proximoHash = escolherHashLivre('2026-12-15|-800|padaria|conta-1', null, null, hashes);
assert.equal(proximoHash, '2026-12-15|-800|padaria|conta-1#2');

const padaria = {
  centavos: -800, dataTransacao: '2026-12-15', dataFatura: '2026-12-15',
  descricao: 'PADARIA CENTRAL LTDA', descNorm: 'padaria central ltda', parcelaNum: null, parcelaTotal: null,
};
const manuais = [{ descricao: 'Padaria Central', valor: -8, data_transacao: '2026-12-15', data_fatura: '2026-12-15', parcela_num: null, parcela_total: null }];
// 1ª compra casa com o lançamento manual e o consome
assert.ok(casarExistente(manuais, padaria));
// 2ª compra real idêntica no mesmo dia NÃO é descartada
assert.equal(casarExistente(manuais, padaria), null);

// Parcela futura gerada pelo CSV: data da compra original em data_transacao, mês na data_fatura,
// descrição diferente da Pluggy. Casa por nº/total + centavos + mês da fatura (±1).
const parcelasCsv = [
  { descricao: 'MAGALU LOJA 12', valor: -150, data_transacao: '2026-09-03', data_fatura: '2027-01-01', parcela_num: 4, parcela_total: 10 },
  { descricao: 'MAGALU LOJA 12', valor: -150, data_transacao: '2026-09-03', data_fatura: '2027-02-01', parcela_num: 5, parcela_total: 10 },
];
const parcelaPluggy = {
  centavos: -15000, dataTransacao: '2026-12-20', dataFatura: '2027-01-01',
  descricao: 'Magazine Luiza', descNorm: 'magazine luiza', parcelaNum: 4, parcelaTotal: 10,
};
assert.equal(casarExistente(parcelasCsv, parcelaPluggy)?.parcela_num, 4);
assert.equal(casarExistente(parcelasCsv, parcelaPluggy), null); // a 4/10 já foi consumida; a 5/10 não serve
// Compra à vista não casa com parcela, mesmo com mesmo valor e data
assert.equal(casarExistente(parcelasCsv, { ...padaria, centavos: -15000, dataTransacao: '2026-09-03' }), null);

// 7) Comparação em tempo constante e validação de assinatura HMAC-SHA256
assert.equal(compararSegredo('segredo-abc', 'segredo-abc'), true);
assert.equal(compararSegredo('segredo-abc', 'segredo-abd'), false);
assert.equal(compararSegredo('segredo-abc', 'curto'), false);
assert.equal(compararSegredo('', ''), false);

const secret = 'whsec_0123456789abcdef0123456789abcdef';
const rawBody = JSON.stringify({ event: 'item/updated', itemId: 'item-123' });
const agora = 1_750_000_000;
const assinar = (body: string, ts: number, sec = secret) =>
  `t=${ts},v1=${createHmac('sha256', sec).update(`${ts}.${body}`).digest('hex')}`;

assert.equal(validarAssinaturaWebhook(rawBody, assinar(rawBody, agora), secret, agora), true);
assert.equal(validarAssinaturaWebhook(rawBody, assinar(rawBody, agora - 299), secret, agora), true);
assert.equal(validarAssinaturaWebhook(rawBody, assinar(rawBody, agora - 301), secret, agora), false);
assert.equal(validarAssinaturaWebhook(rawBody + ' ', assinar(rawBody, agora), secret, agora), false);
assert.equal(validarAssinaturaWebhook(rawBody, assinar(rawBody, agora, 'whsec_errado'), secret, agora), false);
assert.equal(validarAssinaturaWebhook(rawBody, null, secret, agora), false);

console.log('OK: todas as verificacoes da integracao Pluggy passaram.');
