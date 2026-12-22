import { describe, expect, it } from 'vitest';
import { detectarParcela, nomeParecido, normalizarTexto, parseData, parseParcela, parseValor } from './csvImport';

describe('parseValor: formatos BR e US', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['1234.56', 1234.56],
    ['1,234.56', 1234.56],
    ['-50,00', -50],
    ['R$ 10', 10],
    ['-R$ 1.000,00', -1000],
    ['(50,00)', -50],
    ['0,1', 0.1],
  ])('%s → %d', (raw, esperado) => {
    expect(parseValor(raw)).toBe(esperado);
  });

  it('vazio ou texto não numérico é NaN', () => {
    expect(parseValor('')).toBeNaN();
    expect(parseValor('abc')).toBeNaN();
  });
});

describe('parseData', () => {
  it.each([
    ['01/02/2026', '2026-02-01'],
    ['1/2/2026', '2026-02-01'],
    ['01-02-26', '2026-02-01'],
    ['2026-02-01', '2026-02-01'],
    ['2026-02-01T10:00:00', '2026-02-01'],
  ])('%s → %s', (raw, esperado) => {
    expect(parseData(raw)).toBe(esperado);
  });

  it('formato desconhecido é null', () => {
    expect(parseData('')).toBeNull();
    expect(parseData('fev 2026')).toBeNull();
  });
});

describe('parcelas', () => {
  it.each([
    ['2 de 3', { num: 2, total: 3 }],
    ['02/12', { num: 2, total: 12 }],
    ['-', null],
    ['1 de 1', null],
    ['4/3', null],
    ['1/99', null],
  ])('parseParcela(%s)', (raw, esperado) => {
    expect(parseParcela(raw)).toEqual(esperado);
  });

  it('detecta parcela no fim da descrição', () => {
    expect(detectarParcela('AMAZON MARKETPLACE 02/12')).toEqual({ num: 2, total: 12, descricaoBase: 'AMAZON MARKETPLACE' });
    expect(detectarParcela('PADARIA 24/7')).toBeNull();
    expect(detectarParcela('MERCADO')).toBeNull();
  });
});

describe('texto', () => {
  it('normaliza acento, caixa e espaços', () => {
    expect(normalizarTexto('  Pão  de   Açúcar ')).toBe('pao de acucar');
  });

  it('nomeParecido reforça o casamento por lugar', () => {
    expect(nomeParecido('UBER *TRIP', 'Uber')).toBe(true);
    expect(nomeParecido('RAIADROGASIL SA', 'Droga Raia')).toBe(true);
    expect(nomeParecido('Padaria Central', 'Posto Shell')).toBe(false);
  });
});
