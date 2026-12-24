import { describe, expect, it } from 'vitest';
import { lerOfx } from './ofx';
import { casarNome } from './casar-nome';
import { mediaMensal, montarProjecao, somarMeses } from './projecao';

describe('montarProjecao', () => {
  const dados = {
    ano: 2026, mes: 12, meses: 3,
    recorrentes: [{ valor: 5000, inicio: '2026-01-01', meses: 12 }], // vale até dez/2026
    contas: [
      { id: 'a', valor_previsto: 1000, tipo: 'fixa', ano_inicio: 2026, mes_inicio: 1, total_parcelas: null },
      { id: 'b', valor_previsto: 300, tipo: 'fixa', ano_inicio: 2026, mes_inicio: 12, total_parcelas: 2 },
      { id: 'c', valor_previsto: 900, tipo: 'fatura_cartao', ano_inicio: 2026, mes_inicio: 1, total_parcelas: null },
    ],
    parcelasPorMes: new Map([['2027-01', 200]]),
    gastoVariavel: 1500,
    jaGastoNoPrimeiroMes: 1800,
    receitaMedia: 4000,
  };
  const [dez, jan, fev] = montarProjecao(dados);

  it('atravessa a virada do ano', () => {
    expect([dez, jan, fev].map(m => `${m.ano}-${m.mes}`)).toEqual(['2026-12', '2027-1', '2027-2']);
  });
  it('receita: recorrente enquanto vale, depois a média como piso (sem somar)', () => {
    expect(dez).toMatchObject({ receitaPrevista: 5000, receitaEstimada: false });
    expect(jan).toMatchObject({ receitaPrevista: 4000, receitaEstimada: true });
  });
  it('contas: fatura de cartão fica de fora e parcelamento respeita a janela', () => {
    expect([dez.contasFixas, jan.contasFixas, fev.contasFixas]).toEqual([1300, 1300, 1000]);
  });
  it('conta repetida só conta do mês de início; já pago fora da agenda soma no primeiro mês', () => {
    const futura = { id: 'd', valor_previsto: 2000, tipo: 'fixa', ano_inicio: 2027, mes_inicio: 1, total_parcelas: null };
    const [d0, j0] = montarProjecao({ ...dados, contas: [...dados.contas, futura], contasForaDaAgendaNoPrimeiroMes: 2000 });
    expect([d0.contasFixas, j0.contasFixas]).toEqual([3300, 3300]);
  });
  it('gasto variável tem piso no que já saiu só no primeiro mês', () => {
    expect([dez.gastoVariavel, jan.gastoVariavel]).toEqual([1800, 1500]);
  });
  it('sobra', () => {
    expect(jan.parcelasCartao).toBe(200);
    expect(jan.sobra).toBe(4000 - 1300 - 200 - 1500);
  });
  it('auxiliares', () => {
    expect(somarMeses(2026, 11, 3)).toEqual({ ano: 2027, mes: 2 });
    expect(mediaMensal([])).toBe(0);
    expect(mediaMensal([100, 200])).toBe(150);
  });
});

describe('lerOfx', () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201120000[-3:BRT]<TRNAMT>-50.25<FITID>A1<MEMO>PADARIA &amp; CAFE</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261202<TRNAMT>1000.00<FITID>DUP<NAME>PIX RECEBIDO</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203<TRNAMT>-10.00<FITID>DUP<MEMO>TARIFA</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1234.56<DTASOF>20261203</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const r = lerOfx(ofx);

  it('lê data, descrição (MEMO ou NAME) e valor', () => {
    expect(r.linhas.map(l => [l['Data'], l['Descrição'], l['Valor']])).toEqual([
      ['2026-12-01', 'PADARIA & CAFE', '-50.25'],
      ['2026-12-02', 'PIX RECEBIDO', '1000.00'],
      ['2026-12-03', 'TARIFA', '-10.00'],
    ]);
  });
  it('FITID repetido não identifica nada e é descartado', () => {
    expect(r.linhas.map(l => l['__fitid'])).toEqual(['A1', '', '']);
  });
  it('saldo do fim do extrato', () => {
    expect(r.saldo).toEqual({ valor: '1234.56', data: '2026-12-03' });
  });
});

describe('casarNome (nomes vindos da IA)', () => {
  const id = (s: string) => s;
  it.each([
    [['Casa', 'Casamento'], 'casa', 'Casa'],
    [['Casamento', 'Transporte'], 'Casa', null],
    [['Alimentação'], 'alimentacao', 'Alimentação'],
    [['Cartão Nubank', 'Cartão XP'], 'Nubank', 'Cartão Nubank'],
    [['Cartão Nubank', 'Cartão XP'], 'Cartão', null],
    [['Mariana', 'João'], 'Ana', null],
    [['João', 'Ju'], 'João Silva', 'João'],
    [['Casa'], '', null],
  ])('%o + %s → %s', (lista, nome, esperado) => {
    expect(casarNome(lista, nome, id)).toBe(esperado);
  });
});
