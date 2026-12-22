import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  casarExistente, compararSegredo, converterValorPluggy, ehNaoContaPluggy, escolherHashLivre,
  extrairDataISO, resolverDataFaturaPluggy, validarAssinaturaWebhook,
} from './pluggy';

describe('converterValorPluggy: despesa < 0, receita > 0 no app', () => {
  it.each([
    [{ amount: 100, type: 'DEBIT' }, 'CREDIT', -100],   // compra no cartão vem positiva
    [{ amount: -100, type: 'CREDIT' }, 'CREDIT', 100],  // pagamento/estorno no cartão
    [{ amount: 100, type: 'CREDIT' }, 'CREDIT', -100],  // type não manda no cartão
    [{ amount: 50, type: 'DEBIT' }, 'BANK', -50],
    [{ amount: -50, type: 'CREDIT' }, 'BANK', 50],
    [{ amount: -30, type: undefined }, 'BANK', -30],
    [{ amount: 0, type: 'DEBIT' }, 'BANK', 0],
  ] as const)('%o em %s → %d', (tx, conta, esperado) => {
    expect(converterValorPluggy(tx as never, conta)).toBe(esperado);
  });
});

describe('extrairDataISO', () => {
  it('meia-noite UTC é data de calendário, não volta um dia', () => {
    expect(extrairDataISO('2026-03-01T00:00:00.000Z')).toBe('2026-03-01');
  });
  it('hora real é convertida para São Paulo', () => {
    expect(extrairDataISO('2026-03-01T02:00:00.000Z')).toBe('2026-02-28');
    expect(extrairDataISO('2026-03-01T15:00:00.000Z')).toBe('2026-03-01');
  });
});

describe('resolverDataFaturaPluggy', () => {
  const faturas = new Map([['bill-1', '2026-02-10T00:00:00.000Z']]);
  const cartao = { tipo: 'cartao_credito', dia_fechamento: 31 };
  it('conta corrente usa a data da transação', () => {
    expect(resolverDataFaturaPluggy('2026-01-20', 'BANK', 'bill-1', faturas, cartao)).toBe('2026-01-20');
  });
  it('cartão com fatura conhecida usa o mês de vencimento real', () => {
    expect(resolverDataFaturaPluggy('2025-12-31', 'CREDIT', 'bill-1', faturas, cartao)).toBe('2026-02-01');
  });
  it('sem fatura conhecida cai na regra do app', () => {
    expect(resolverDataFaturaPluggy('2026-01-20', 'CREDIT', 'outra', faturas, cartao)).toBe('2026-02-01');
  });
});

describe('ehNaoContaPluggy', () => {
  it('categoria da Pluggy manda', () => {
    expect(ehNaoContaPluggy({ description: 'X', category: 'Credit card payment' }, 'BANK', [])).toBe('fatura');
    expect(ehNaoContaPluggy({ description: 'X', category: 'Same person transfer' }, 'BANK', [])).toBe('transferencia');
  });
  it('quitação da fatura dentro do cartão', () => {
    expect(ehNaoContaPluggy({ description: 'Pgto fatura', category: null }, 'CREDIT', [])).toBe('fatura');
    expect(ehNaoContaPluggy({ description: 'Pagamento recebido', category: null }, 'CREDIT', [])).toBe('fatura');
  });
  it('estorno de compra continua contando', () => {
    expect(ehNaoContaPluggy({ description: 'ESTORNO UBER', category: null }, 'CREDIT', [])).toBeNull();
  });
});

describe('escolherHashLivre', () => {
  it('primeiro livre, com parcela no hash', () => {
    expect(escolherHashLivre('f', null, null, new Set())).toBe('f#1');
    expect(escolherHashLivre('f', null, null, new Set(['f#1']))).toBe('f#2');
    expect(escolherHashLivre('f', 2, 12, new Set())).toBe('f|2/12#1');
  });
});

describe('casarExistente: 1 para 1', () => {
  const base = { descricao: 'UBER TRIP', valor: -25.9, data_transacao: '2026-03-10', data_fatura: '2026-04-01', parcela_num: null, parcela_total: null };
  const alvo = { centavos: -2590, dataTransacao: '2026-03-11', dataFatura: '2026-04-01', descricao: 'Uber', descNorm: 'uber', parcelaNum: null, parcelaTotal: null };

  it('casa à vista com até 2 dias e nome parecido, e tira do pool', () => {
    const pool = [{ ...base }, { ...base }];
    expect(casarExistente(pool, alvo)).not.toBeNull();
    expect(pool).toHaveLength(1);
  });
  it('não casa com 3 dias de diferença nem centavo diferente', () => {
    expect(casarExistente([{ ...base, data_transacao: '2026-03-07' }], alvo)).toBeNull();
    expect(casarExistente([{ ...base, valor: -25.91 }], alvo)).toBeNull();
  });
  it('parcela casa por nº/total e fatura no mesmo mês ±1', () => {
    const parcela = { ...base, parcela_num: 3, parcela_total: 10, data_fatura: '2026-05-01' };
    const alvoParcela = { ...alvo, parcelaNum: 3, parcelaTotal: 10, dataFatura: '2026-06-01', dataTransacao: '2026-01-02' };
    expect(casarExistente([parcela], alvoParcela)).not.toBeNull();
    expect(casarExistente([{ ...parcela, data_fatura: '2026-03-01' }], alvoParcela)).toBeNull();
  });
});

describe('segredos', () => {
  it('compararSegredo', () => {
    expect(compararSegredo('abc', 'abc')).toBe(true);
    expect(compararSegredo('abc', 'abd')).toBe(false);
    expect(compararSegredo('', '')).toBe(false);
  });

  it('validarAssinaturaWebhook: HMAC, janela de 5 min e formato', () => {
    const corpo = '{"event":"item/updated"}';
    const t = 1_800_000_000;
    const v1 = createHmac('sha256', 'seg').update(`${t}.${corpo}`).digest('hex');
    expect(validarAssinaturaWebhook(corpo, `t=${t},v1=${v1}`, 'seg', t + 10)).toBe(true);
    expect(validarAssinaturaWebhook(corpo, `t=${t},v1=${v1}`, 'seg', t + 301)).toBe(false);
    expect(validarAssinaturaWebhook(corpo + ' ', `t=${t},v1=${v1}`, 'seg', t)).toBe(false);
    expect(validarAssinaturaWebhook(corpo, `t=${t},v1=${v1}`, 'outro', t)).toBe(false);
    expect(validarAssinaturaWebhook(corpo, null, 'seg', t)).toBe(false);
  });
});
