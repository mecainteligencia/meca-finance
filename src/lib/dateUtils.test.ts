import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  addMonthsISO, calcularDataFatura, dataFaturaDe, dataPlausivel, isoData,
  labelParcela, mesAtual, mesCompetencia, parcelaAtiva, parcelaEncerrada, primeiroVencimento,
} from './dateUtils';

const fatura = (iso: string, fecha: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return isoData(calcularDataFatura(new Date(y, m - 1, d), fecha));
};

describe('calcularDataFatura: data_fatura é o mês em que a fatura vence', () => {
  it.each([
    // cartão que fecha no fim do mês e vence no seguinte (XP 31→10, Nubank 30→8)
    ['2026-01-15', 31, '2026-02-01'],
    ['2026-01-31', 31, '2026-02-01'],
    ['2026-08-25', 30, '2026-09-01'],
    ['2026-01-31', 30, '2026-03-01'], // depois do fechamento: fatura seguinte
    // fecha 28, vence 5
    ['2026-01-10', 28, '2026-02-01'],
    ['2026-01-28', 28, '2026-02-01'], // no dia do fechamento ainda entra na atual
    ['2026-01-30', 28, '2026-03-01'],
    // virada do ano
    ['2026-12-10', 28, '2027-01-01'],
    ['2026-12-30', 28, '2027-02-01'],
  ])('compra %s, fecha dia %i → %s', (compra, fecha, esperado) => {
    expect(fatura(compra, fecha)).toBe(esperado);
  });
});

describe('dataFaturaDe', () => {
  const cartao = { tipo: 'cartao_credito', dia_fechamento: 30 };
  it('fora do cartão é a própria data', () => {
    expect(dataFaturaDe('2026-05-20', { tipo: 'conta_corrente' })).toBe('2026-05-20');
    expect(dataFaturaDe('2026-05-20', null)).toBe('2026-05-20');
  });
  it('o mês corrigido à mão vence o dia de fechamento', () => {
    expect(dataFaturaDe('2026-05-20', cartao, '2026-07')).toBe('2026-07-01');
  });
  it('cartão sem dia de fechamento usa a data da compra', () => {
    expect(dataFaturaDe('2026-05-20', { tipo: 'cartao_credito', dia_fechamento: null })).toBe('2026-05-20');
  });
  it('cartão com fechamento usa a regra', () => {
    expect(dataFaturaDe('2026-05-20', cartao)).toBe('2026-06-01');
  });
  it('data inválida volta como veio, sem lançar', () => {
    expect(dataFaturaDe('lixo', cartao)).toBe('lixo');
  });
});

describe('addMonthsISO trava no fim do mês', () => {
  it.each([
    ['2027-01-31', 1, '2027-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2026-01-31', 2, '2026-03-31'],
    ['2026-12-01', 1, '2027-01-01'],
    ['2026-08-01', 11, '2027-07-01'],
  ])('%s + %i → %s', (iso, n, esperado) => {
    expect(addMonthsISO(iso, n)).toBe(esperado);
  });
});

describe('mesCompetencia: parcela N compete N-1 meses após a compra', () => {
  it.each([
    ['2026-07-13', null, '2026-07'],
    ['2026-07-13', 1, '2026-07'],
    ['2026-07-13', 6, '2026-12'],
    ['2026-07-13', 7, '2027-01'],
    ['2026-12-05', 2, '2027-01'],
  ])('%s parcela %s → %s', (data, parcela, esperado) => {
    expect(mesCompetencia(data, parcela)).toBe(esperado);
  });
});

describe('parcelaAtiva e labelParcela', () => {
  const conta = { ano_inicio: 2026, mes_inicio: 11, total_parcelas: 3 };
  it('vale do mês de início até o último, atravessando o ano', () => {
    expect(parcelaAtiva(conta, 2026, 10)).toBe(false);
    expect(parcelaAtiva(conta, 2026, 11)).toBe(true);
    expect(parcelaAtiva(conta, 2027, 1)).toBe(true);
    expect(parcelaAtiva(conta, 2027, 2)).toBe(false);
  });
  it('sem total de parcelas repete do início em diante', () => {
    expect(parcelaAtiva({ ...conta, total_parcelas: null }, 2030, 1)).toBe(true);
    expect(parcelaAtiva({ ...conta, total_parcelas: null }, 2026, 10)).toBe(false);
    expect(labelParcela({ ...conta, total_parcelas: null }, 2030, 1)).toBeNull();
  });
  it('encerrada só depois da última parcela; repetida nunca encerra', () => {
    expect(parcelaEncerrada(conta, 2027, 1)).toBe(false);
    expect(parcelaEncerrada(conta, 2027, 2)).toBe(true);
    expect(parcelaEncerrada(conta, 2026, 10)).toBe(false);
    expect(parcelaEncerrada({ ...conta, total_parcelas: null }, 2030, 1)).toBe(false);
  });
  it('rótulo da parcela do mês', () => {
    expect(labelParcela(conta, 2026, 12)).toBe('2/3x');
    expect(labelParcela(conta, 2027, 2)).toBeNull();
  });
});

describe('datas no fuso de São Paulo', () => {
  afterEach(() => vi.useRealTimers());

  it('mesAtual: 31/12 às 22h em São Paulo ainda é dezembro (já é janeiro em UTC)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T01:00:00Z'));
    expect(mesAtual()).toEqual({ ano: 2026, mes: 12 });
  });

  it('dataPlausivel recusa data que não existe e data longe de hoje', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
    expect(dataPlausivel('2026-12-20')).toBe(true);
    expect(dataPlausivel('2026-02-31')).toBe(false);
    expect(dataPlausivel('2024-12-20')).toBe(false);
    expect(dataPlausivel('2027-03-01')).toBe(false);
    expect(dataPlausivel('20/12/2026')).toBe(false);
  });

  it('primeiroVencimento: dia já passado vai para o mês seguinte, virando o ano', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T01:00:00Z')); // 31/12/2026 em São Paulo
    expect(primeiroVencimento(31)).toEqual({ ano: 2026, mes: 12 });
    expect(primeiroVencimento(7)).toEqual({ ano: 2027, mes: 1 });
    vi.setSystemTime(new Date('2026-12-24T15:00:00Z'));
    expect(primeiroVencimento(24)).toEqual({ ano: 2026, mes: 12 });
    expect(primeiroVencimento(7)).toEqual({ ano: 2027, mes: 1 });
    vi.setSystemTime(new Date('2026-06-24T15:00:00Z'));
    expect(primeiroVencimento(7)).toEqual({ ano: 2026, mes: 7 });
  });
});
