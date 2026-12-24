'use client';

import { Fragment, useState, useEffect } from 'react';
import { Plus, Loader2, Pencil, Trash2, X, Check, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CreditCard } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarMoeda, parcelaAtiva, parcelaEncerrada, labelParcela, primeiroVencimento } from '@/lib/dateUtils';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';
import type { Categoria, MetodoPagamento } from '@/types';
import { confirmar, falhou } from '@/components/ui/confirmar';
import RecorrentesNaoAgendadas from './RecorrentesNaoAgendadas';
import VincularLancamentosModal from './VincularLancamentosModal';
import CalendarioMes from './CalendarioMes';
import { recomputarValorPago, pagamentosVinculados } from '@/lib/pagamentos';
import { useTelaGrande } from '@/lib/useTelaGrande';

// ── Tipos ────────────────────────────────────────────────────────────────────
type TipoConta = 'fixo' | 'variavel' | 'fatura_cartao';

interface ContaAgendada {
  id: string;
  nome: string;
  valor_previsto: number | null;
  dia_vencimento: number;
  categoria_id: string | null;
  metodo_pagamento_id: string | null;
  tipo: TipoConta;
  ativo: boolean;
  total_parcelas: number | null;
  mes_inicio: number;
  ano_inicio: number;
  categorias?: Categoria | null;
  metodos_pagamento?: MetodoPagamento | null;
}

interface PagamentoMensal {
  id: string;
  conta_id: string;
  ano: number;
  mes: number;
  pago: boolean;
  /** Soma dos lançamentos vinculados; sem vínculo, o previsto da conta. */
  valor_pago: number | null;
}

interface FormConta {
  nome: string;
  valor_previsto: string;
  dia_vencimento: string;
  categoria_id: string;
  metodo_pagamento_id: string;
  tipo: TipoConta;
  total_parcelas: string;
  mes_inicio: string;
  ano_inicio: string;
  /** A pessoa escolheu o início: o dia de vencimento não o troca mais. */
  inicioManual?: boolean;
}

const VAZIO: FormConta = {
  nome: '',
  valor_previsto: '',
  dia_vencimento: '',
  categoria_id: '',
  metodo_pagamento_id: '',
  tipo: 'fixo',
  total_parcelas: '',
  mes_inicio: '',
  ano_inicio: '',
};

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES_NOME = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
// Ano de início: o passado serve para cadastrar parcelamento já em andamento.
const ANOS = Array.from({ length: 7 }, (_, i) => new Date().getFullYear() - 1 + i);

/** O que uma categoria oferece pronto para o formulário de conta agendada.
 *  Só `valor_previsto`: `limite_orcamento` é META (teto que dispara alerta),
 *  não expectativa de gasto — usar um no lugar do outro põe número errado no
 *  previsto do mês e contamina os totais da tela. */
function dadosDaCategoria(cat: Categoria | undefined, metodos: MetodoPagamento[]) {
  const metodoId = cat?.metodo_pagamento_id ?? '';
  const diaCartao = metodos.find(m => m.id === metodoId)?.dia_vencimento;
  return {
    nome: cat?.nome ?? '',
    previsto: cat?.valor_previsto ? String(cat.valor_previsto) : '',
    metodoId,
    dia: diaCartao ? String(diaCartao) : '',
  };
}

/**
 * A categoria já guarda classificação, previsto, forma de pagamento (e, se for
 * cartão, o dia de vencimento). Redigitar isso em cada conta agendada é cópia
 * manual do mesmo dado — então escolher a categoria traz tudo junto.
 *
 * Um campo só é considerado "do usuário" quando não bate com o que a categoria
 * ANTERIOR tinha entregue. Sem essa comparação, trocar de categoria carregaria
 * os números da anterior: escolher Energia (R$ 200) e mudar para Internet
 * deixaria os R$ 200 da Energia colados no formulário.
 */
function aplicarCategoria(
  f: FormConta,
  categoriaId: string,
  categorias: Categoria[],
  metodos: MetodoPagamento[],
): FormConta {
  const cat = categorias.find(c => c.id === categoriaId);
  if (!cat) return { ...f, categoria_id: '' };

  const novo = dadosDaCategoria(cat, metodos);
  const velho = dadosDaCategoria(categorias.find(c => c.id === f.categoria_id), metodos);
  const substituir = (atual: string, anterior: string) => !atual || atual === anterior;

  return {
    ...f,
    categoria_id: cat.id,
    nome: substituir(f.nome, velho.nome) ? novo.nome : f.nome,
    // Fatura de cartão é gerenciada pelo cartão: a classificação dela não se mexe.
    tipo: f.tipo === 'fatura_cartao' ? f.tipo : cat.tipo_custo,
    valor_previsto: substituir(f.valor_previsto, velho.previsto) ? novo.previsto : f.valor_previsto,
    metodo_pagamento_id: substituir(f.metodo_pagamento_id, velho.metodoId) ? novo.metodoId : f.metodo_pagamento_id,
    dia_vencimento: substituir(f.dia_vencimento, velho.dia) ? novo.dia : f.dia_vencimento,
  };
}

/** Campos que hoje batem com o cadastro da categoria. Serve para explicar de onde
 *  o valor veio — vale tanto no autofill quanto ao reabrir uma conta já salva,
 *  por isso a frase não afirma que acabou de preencher. */
function resumoHerdado(f: FormConta, categorias: Categoria[], metodos: MetodoPagamento[]): string[] {
  const cat = categorias.find(c => c.id === f.categoria_id);
  if (!cat) return [];
  const { previsto, metodoId } = dadosDaCategoria(cat, metodos);
  const itens: string[] = [];
  if (f.tipo !== 'fatura_cartao' && f.tipo === cat.tipo_custo) itens.push(cat.tipo_custo === 'fixo' ? 'fixo' : 'variável');
  if (previsto && f.valor_previsto === previsto) itens.push(formatarMoeda(Number(previsto)));
  const metodo = metodos.find(m => m.id === f.metodo_pagamento_id);
  if (metodo && metodo.id === metodoId) itens.push(metodo.nome);
  return itens;
}

// ── FormCard ─────────────────────────────────────────────────────────────────
interface FormCardProps {
  form: FormConta;
  setForm: React.Dispatch<React.SetStateAction<FormConta>>;
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  onSalvar: () => void;
  onCancelar: () => void;
  salvando: boolean;
}

function FormCard({ form, setForm, categorias, metodos, onSalvar, onCancelar, salvando }: FormCardProps) {
  const mostrarEmojis = useMostrarEmojis();
  const herdado = resumoHerdado(form, categorias, metodos);

  return (
    <div className="rounded-xl p-5 border border-primary/20 dark:bg-primary/5 space-y-4">
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Conta / Categoria</label>
          <select className="input" value={form.categoria_id}
            onChange={e => setForm(f => aplicarCategoria(f, e.target.value, categorias, metodos))}>
            <option value="">Selecionar conta...</option>
            {categorias.map(c => <option key={c.id} value={c.id}>{rotuloCategoria(c, mostrarEmojis)}</option>)}
          </select>
          {herdado.length > 0 && (
            <p className="text-[11px] text-[#5a7d2a] dark:text-primary mt-1">
              Vem do cadastro da categoria: {herdado.join(' · ')}. Dá para ajustar abaixo.
            </p>
          )}
        </div>
        <div className="w-36">
          <label className="label">Dia de vencimento</label>
          <input type="number" min="1" max="31" className="input" placeholder="5"
            value={form.dia_vencimento}
            onChange={e => setForm(f => ({ ...f, dia_vencimento: e.target.value }))} />
        </div>
      </div>

      {form.categoria_id && (
        <div>
          <label className="label">Nome exibido (opcional)</label>
          <input className="input" placeholder="Ex: Aluguel, Energia..."
            value={form.nome}
            onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} />
        </div>
      )}

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Valor previsto (R$)</label>
          <input type="number" step="0.01" min="0" className="input"
            placeholder="Varia conforme mês" value={form.valor_previsto}
            onChange={e => setForm(f => ({ ...f, valor_previsto: e.target.value }))} />
        </div>
        <div className="flex-1">
          <label className="label">Tipo</label>
          <select className="input" value={form.tipo}
            onChange={e => setForm(f => ({ ...f, tipo: e.target.value as TipoConta }))}>
            <option value="fixo">Fixo</option>
            <option value="variavel">Variável</option>
            {form.tipo === 'fatura_cartao' && <option value="fatura_cartao">Fatura do Cartão</option>}
          </select>
        </div>
      </div>

      {form.tipo === 'fatura_cartao' && (
        <div className="flex items-start gap-2 rounded-lg
                        bg-sky-500/5 dark:bg-sky-500/10
                        border border-sky-500/20
                        p-3 text-xs text-sky-700 dark:text-sky-300">
          <CreditCard size={14} className="mt-0.5 shrink-0" />
          <span>
            Esta fatura é <strong>gerenciada automaticamente</strong> pelo cartão vinculado.
            Para alterar a data de vencimento, edite o cartão na aba <strong>Gerenciar → Cartões</strong>.
            A fatura <strong>não entra como gasto</strong> nos totais — é apenas um lembrete de pagamento.
          </span>
        </div>
      )}

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Método de pagamento</label>
          <select className="input" value={form.metodo_pagamento_id}
            onChange={e => setForm(f => ({ ...f, metodo_pagamento_id: e.target.value }))}>
            <option value="">—</option>
            {metodos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Mês de início</label>
          <select className="input" value={form.mes_inicio}
            onChange={e => setForm(f => ({ ...f, mes_inicio: e.target.value, inicioManual: true }))}>
            {MESES_NOME.map((nome, i) => (
              <option key={i + 1} value={i + 1}>{nome}</option>
            ))}
          </select>
        </div>
        <div className="w-28">
          <label className="label">Ano</label>
          <select className="input" value={form.ano_inicio}
            onChange={e => setForm(f => ({ ...f, ano_inicio: e.target.value, inicioManual: true }))}>
            {ANOS.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <div className="w-32">
          <label className="label">Parcelas</label>
          <input type="number" min="1" max="360" className="input"
            placeholder="Todo mês" value={form.total_parcelas}
            onChange={e => setForm(f => ({ ...f, total_parcelas: e.target.value }))} />
          <p className="text-[10px] text-zinc-400 dark:text-zinc-500 mt-1">Vazio = todo mês</p>
        </div>
      </div>

      <div className="flex gap-2 justify-end">
        <button onClick={onCancelar}
          className="btn-ghost flex items-center gap-1.5 border border-zinc-200 dark:border-zinc-600 py-2">
          <X size={14} /> Cancelar
        </button>
        <button onClick={onSalvar}
          disabled={salvando || !form.categoria_id || !form.dia_vencimento}
          className="btn-primary flex items-center gap-1.5 py-2">
          {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
        </button>
      </div>
    </div>
  );
}

// ── Componente principal ─────────────────────────────────────────────────────
export default function PaymentCalendar() {
  const telaGrande = useTelaGrande();
  const hoje = new Date();
  const ANO_ATUAL = hoje.getFullYear();
  const MES_ATUAL = hoje.getMonth() + 1;
  const MES_ATUAL_IDX = hoje.getMonth();

  const [ano, setAno] = useState(ANO_ATUAL);
  const ehAnoAtual = ano === ANO_ATUAL;

  // Mês de referência dos cards e das listas "pendente/pago": no ano corrente é
  // o mês de hoje; num ano passado é dezembro, o retrato de como o ano fechou.
  const MES_REF = ehAnoAtual ? MES_ATUAL : 12;

  // Preferência de quem usa: por padrão o ano corrente começa no mês de hoje,
  // mas os meses já fechados continuam a um clique. Ano passado é sempre inteiro.
  const [anoInteiro, setAnoInteiro] = useState(false);
  const mesesVisiveis = MESES_ABREV
    .map((m, mi) => ({ m, mi, mes: mi + 1 }))
    .filter(({ mi }) => !ehAnoAtual || anoInteiro || mi >= MES_ATUAL_IDX);

  const [contas, setContas] = useState<ContaAgendada[]>([]);
  const [pagamentos, setPagamentos] = useState<Record<string, Record<number, PagamentoMensal>>>({});
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);
  // Conta/mês aguardando a escolha do lançamento no modal.
  const [vinculando, setVinculando] = useState<{ conta: ContaAgendada; mes: number } | null>(null);

  const [editando, setEditando] = useState<string | null>(null);
  const [form, setForm] = useState<FormConta>(VAZIO);
  const [salvando, setSalvando] = useState(false);

  const [fixosAberto, setFixosAberto] = useState(false);
  const [variaveisAberto, setVariaveisAberto] = useState(false);
  const [faturasAberto, setFaturasAberto] = useState(false);
  const [pagoColapsado, setPagoColapsado] = useState(false);

  useEffect(() => { carregar(); }, []);
  // Trocar de ano só muda as marcações; as contas em si não dependem do ano.
  useEffect(() => { if (contas.length) carregarPagamentos(contas); }, [ano]);
  // Conta nova começa no primeiro vencimento que ainda não passou; dá para trocar depois.
  useEffect(() => {
    if (editando !== 'novo' || form.inicioManual || !form.dia_vencimento) return;
    const { ano, mes } = primeiroVencimento(Number(form.dia_vencimento));
    setForm(f => ({ ...f, mes_inicio: String(mes), ano_inicio: String(ano) }));
  }, [editando, form.dia_vencimento]);
  // Lido depois da montagem, não no useState, senão o servidor e o cliente
  // renderizam grades diferentes e o React reclama de hidratação.
  useEffect(() => {
    if (localStorage.getItem('pagamentos-ano-inteiro') === '1') setAnoInteiro(true);
  }, []);

  function toggleAnoInteiro() {
    setAnoInteiro(prev => {
      localStorage.setItem('pagamentos-ano-inteiro', prev ? '0' : '1');
      return !prev;
    });
  }

  async function sincronizarFaturasCartao() {
    const { data: cartoes } = await supabase
      .from('metodos_pagamento')
      .select('id, nome, dia_vencimento')
      .eq('tipo', 'cartao_credito')
      .not('dia_vencimento', 'is', null);

    if (!cartoes?.length) return;

    const { data: faturasExistentes } = await supabase
      .from('contas_agendadas')
      .select('id, metodo_pagamento_id')
      .eq('tipo', 'fatura_cartao')
      .eq('ativo', true);

    const idsComFatura = new Set((faturasExistentes ?? []).map(f => f.metodo_pagamento_id));

    const semFatura = cartoes.filter(c => !idsComFatura.has(c.id));
    if (!semFatura.length) return;

    await supabase.from('contas_agendadas').insert(
      semFatura.map(c => {
        const { ano, mes } = primeiroVencimento(c.dia_vencimento);
        return {
          nome: `Fatura ${c.nome}`,
          dia_vencimento: c.dia_vencimento,
          tipo: 'fatura_cartao',
          metodo_pagamento_id: c.id,
          ativo: true,
          valor_previsto: null,
          categoria_id: null,
          total_parcelas: null,
          ano_inicio: ano,
          mes_inicio: mes,
        };
      })
    );
  }

  async function carregar() {
    setLoading(true);
    await sincronizarFaturasCartao();
    const [{ data: cats }, { data: mets }, { data: conts }] = await Promise.all([
      supabase.from('categorias').select('*').order('nome'),
      supabase.from('metodos_pagamento').select('*').order('nome'),
      supabase.from('contas_agendadas')
        .select('*, categorias(*), metodos_pagamento(*)')
        .eq('ativo', true)
        .order('dia_vencimento'),
    ]);
    setCategorias((cats ?? []) as Categoria[]);
    setMetodos((mets ?? []) as MetodoPagamento[]);
    const contasLista = (conts ?? []) as ContaAgendada[];
    setContas(contasLista);
    await carregarPagamentos(contasLista);
    setLoading(false);
  }

  async function carregarPagamentos(contasLista: ContaAgendada[]) {
    const ids = contasLista.map(c => c.id);
    if (!ids.length) { setPagamentos({}); return; }
    const { data } = await supabase
      .from('pagamentos_mensais')
      .select('*')
      .in('conta_id', ids)
      .eq('ano', ano);

    const mapa: Record<string, Record<number, PagamentoMensal>> = {};
    for (const p of (data ?? []) as PagamentoMensal[]) {
      if (!mapa[p.conta_id]) mapa[p.conta_id] = {};
      mapa[p.conta_id][p.mes] = p;
    }
    setPagamentos(mapa);
  }

  /** Solta os vínculos antigos e prende os escolhidos. Idempotente.
   *  Um lançamento só pertence a uma conta: se vier de outra, aquela é recalculada. */
  async function definirVinculos(pagamentoId: string, ids: string[]) {
    const outros = (await pagamentosVinculados(ids)).filter(id => id !== pagamentoId);

    await supabase.from('transacoes')
      .update({ pagamento_mensal_id: null })
      .eq('pagamento_mensal_id', pagamentoId);
    if (ids.length) {
      await supabase.from('transacoes')
        .update({ pagamento_mensal_id: pagamentoId })
        .in('id', ids);
    }

    for (const id of outros) await recomputarValorPago(id);
    return outros;
  }

  /** Marcar abre o seletor de lançamentos; desmarcar é direto e solta os vínculos. */
  async function togglePago(conta: ContaAgendada, mes: number) {
    const pg = pagamentos[conta.id]?.[mes];

    if (pg?.pago) {
      setToggling(`${conta.id}-${mes}`);
      await definirVinculos(pg.id, []);
      if (await falhou(await supabase.from('pagamentos_mensais').update({
        pago: false, pago_em: null, valor_pago: null,
      }).eq('id', pg.id), 'desmarcar')) return setToggling(null);
      setPagamentos(prev => ({
        ...prev,
        [conta.id]: { ...prev[conta.id], [mes]: { ...pg, pago: false, valor_pago: null } },
      }));
      setToggling(null);
      return;
    }

    setVinculando({ conta, mes });
  }

  /** Grava a marcação. Com lançamentos, o valor pago é a soma deles; sem, o previsto. */
  async function confirmarPagamento(
    conta: ContaAgendada,
    mes: number,
    lancamentos: { id: string; valor: number }[],
  ) {
    setVinculando(null);
    setToggling(`${conta.id}-${mes}`);
    const pg = pagamentos[conta.id]?.[mes];
    // Em centavos: somar float acumula resto (0,1 + 0,2) e o resto ia gravado.
    const soma = lancamentos.reduce((s, l) => s + Math.round(Math.abs(l.valor) * 100), 0) / 100;
    const campos = {
      pago: true,
      pago_em: new Date().toISOString(),
      valor_pago: lancamentos.length ? soma : (conta.valor_previsto ?? null),
    };

    // Precisa da linha gravada antes de prender os lançamentos: o vínculo aponta para ela.
    let pagamentoId = pg?.id;
    if (pg) {
      if (await falhou(await supabase.from('pagamentos_mensais').update(campos).eq('id', pg.id), 'marcar como pago')) return setToggling(null);
      setPagamentos(prev => ({
        ...prev,
        [conta.id]: { ...prev[conta.id], [mes]: { ...pg, ...campos } },
      }));
    } else {
      const r = await supabase.from('pagamentos_mensais')
        .insert({ conta_id: conta.id, ano, mes, ...campos })
        .select().single();
      if (await falhou(r, 'marcar como pago')) return setToggling(null);
      const data = r.data;
      if (data) {
        pagamentoId = (data as PagamentoMensal).id;
        setPagamentos(prev => ({
          ...prev,
          [conta.id]: { ...prev[conta.id], [mes]: data as PagamentoMensal },
        }));
      }
    }

    if (pagamentoId) {
      const outros = await definirVinculos(pagamentoId, lancamentos.map(l => l.id));
      // Outra conta perdeu lançamentos e teve o valor recalculado: recarrega a grade.
      if (outros.length) await carregarPagamentos(contas);
    }
    setToggling(null);
  }

  // ── CRUD ──────────────────────────────────────────────────────────────────
  function abrirNovo() {
    // Conta nova começa hoje, mesmo que a grade esteja mostrando outro ano.
    setForm({ ...VAZIO, mes_inicio: String(MES_ATUAL), ano_inicio: String(ANO_ATUAL) });
    setEditando('novo');
  }
  function abrirEdicao(c: ContaAgendada) {
    setForm({
      nome: c.nome,
      valor_previsto: c.valor_previsto?.toString() ?? '',
      dia_vencimento: c.dia_vencimento.toString(),
      categoria_id: c.categoria_id ?? '',
      metodo_pagamento_id: c.metodo_pagamento_id ?? '',
      tipo: c.tipo ?? 'fixo',
      total_parcelas: c.total_parcelas?.toString() ?? '',
      mes_inicio: c.mes_inicio?.toString() ?? String(MES_ATUAL),
      ano_inicio: c.ano_inicio?.toString() ?? String(ANO_ATUAL),
    });
    setEditando(c.id);
  }
  function cancelar() { setEditando(null); setForm(VAZIO); }

  async function salvar() {
    if (!form.categoria_id || !form.dia_vencimento) return;
    setSalvando(true);
    const nomeUsado = form.nome.trim() || categorias.find(c => c.id === form.categoria_id)?.nome || '';
    const totalParcelas = form.total_parcelas ? parseInt(form.total_parcelas) : null;
    const mesInicio = form.mes_inicio ? parseInt(form.mes_inicio) : MES_ATUAL;
    const anoInicio = form.ano_inicio ? parseInt(form.ano_inicio) : ANO_ATUAL;
    const payload = {
      nome: nomeUsado,
      valor_previsto: form.valor_previsto ? parseFloat(form.valor_previsto.replace(',', '.')) : null,
      dia_vencimento: parseInt(form.dia_vencimento),
      categoria_id: form.categoria_id || null,
      metodo_pagamento_id: form.metodo_pagamento_id || null,
      tipo: form.tipo,
      total_parcelas: totalParcelas,
      mes_inicio: mesInicio,
      ano_inicio: anoInicio,
    };
    const erro = await falhou(editando === 'novo'
      ? await supabase.from('contas_agendadas').insert(payload)
      : await supabase.from('contas_agendadas').update(payload).eq('id', editando!));
    setSalvando(false);
    if (erro) return;
    cancelar();
    await carregar();
  }

  async function excluir(id: string) {
    if (!await confirmar('Excluir esta conta?')) return;
    await falhou(await supabase.from('contas_agendadas').delete().eq('id', id), 'excluir');
    await carregar();
  }

  // ── Agrupamento ──────────────────────────────────────────────────────────
  const isPago = (c: ContaAgendada) => pagamentos[c.id]?.[MES_REF]?.pago ?? false;
  const ativaNoMesAtual = (c: ContaAgendada) => parcelaAtiva(c, ano, MES_REF);

  const contasAtivasMesAtual = contas.filter(ativaNoMesAtual);
  const naoPagas = contasAtivasMesAtual.filter(c => !isPago(c));
  const pagas    = contasAtivasMesAtual.filter(c => isPago(c));
  // Parcelamento que já passou da última parcela não é pendência: vai para "Encerradas".
  const encerrada = (c: ContaAgendada) => parcelaEncerrada(c, ano, MES_REF);
  const encerradas = contas.filter(encerrada);
  const contasInativasMesAtual = contas.filter(c => !ativaNoMesAtual(c) && !encerrada(c));

  const fixasNaoPagas     = [...naoPagas.filter(c => c.tipo === 'fixo'),     ...contasInativasMesAtual.filter(c => c.tipo === 'fixo')];
  const variaveisNaoPagas = [...naoPagas.filter(c => c.tipo === 'variavel'), ...contasInativasMesAtual.filter(c => c.tipo === 'variavel')];
  const faturasNaoPagas   = [...naoPagas.filter(c => c.tipo === 'fatura_cartao'), ...contasInativasMesAtual.filter(c => c.tipo === 'fatura_cartao')];
  const upcomingIds       = new Set(contasInativasMesAtual.map(c => c.id));
  const todasPendentes    = [...naoPagas, ...contasInativasMesAtual];
  const fixasPagas        = pagas.filter(c => c.tipo === 'fixo');
  const variaveisPagas    = pagas.filter(c => c.tipo === 'variavel');
  const faturasPagas      = pagas.filter(c => c.tipo === 'fatura_cartao');

  const pagasFinanceiras        = pagas.filter(c => c.tipo !== 'fatura_cartao');
  const naoPagasFinanceiras     = naoPagas.filter(c => c.tipo !== 'fatura_cartao');
  const contasFinanceirasAtivas = contasAtivasMesAtual.filter(c => c.tipo !== 'fatura_cartao');

  const totalPrevisto = contasFinanceirasAtivas.reduce((s, c) => s + (c.valor_previsto ?? 0), 0);
  const totalPago     = pagasFinanceiras.reduce((s, c) => s + (pagamentos[c.id]?.[MES_REF]?.valor_pago ?? c.valor_previsto ?? 0), 0);
  const totalPendente = naoPagasFinanceiras.reduce((s, c) => s + (c.valor_previsto ?? 0), 0);

  const numCols = 1 + mesesVisiveis.length * 2;

  if (loading) {
    return <div className="h-64 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  // ── Linha de conta ────────────────────────────────────────────────────────
  function ContaRow({ conta, dimmed = false, upcoming = false }: { conta: ContaAgendada; dimmed?: boolean; upcoming?: boolean }) {
    const isFatura = conta.tipo === 'fatura_cartao';
    const temParcelas = !!conta.total_parcelas;

    return (
      <tr className={`group border-b border-zinc-100 dark:border-zinc-800
                      hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40
                      transition-colors ${dimmed ? 'opacity-60' : ''}`}>
        {/* Coluna sticky da conta */}
        <td className="sticky left-0
                       bg-white dark:bg-zinc-900
                       group-hover:bg-zinc-50 dark:group-hover:bg-zinc-800/60
                       px-4 py-3 border-r border-zinc-200 dark:border-zinc-700/60
                       transition-colors">
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                {isFatura && <CreditCard size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />}
                <p className={`text-sm font-medium truncate ${
                  dimmed ? 'line-through text-zinc-400 dark:text-zinc-400' : 'text-zinc-800 dark:text-zinc-200'
                }`}>
                  {conta.nome}
                </p>
                {upcoming && (
                  <span className="shrink-0 text-[10px] font-semibold
                                   bg-zinc-200 dark:bg-zinc-700/50 text-zinc-500 dark:text-zinc-400
                                   px-1.5 py-0.5 rounded-full whitespace-nowrap">
                    próx.
                  </span>
                )}
                {temParcelas && (
                  <span className="shrink-0 text-[10px] font-semibold
                                   bg-primary/10 dark:bg-primary/15
                                   text-[#131316] dark:text-primary
                                   px-1.5 py-0.5 rounded-full">
                    {labelParcela(conta, ano, MES_REF) ?? `${conta.total_parcelas}x`}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 dark:text-zinc-400">
                Dia {conta.dia_vencimento}
                {conta.valor_previsto && ` · ${formatarMoeda(conta.valor_previsto)}`}
                {isFatura && <span className="ml-1 text-sky-600/70 dark:text-sky-400/70">· fatura</span>}
              </p>
            </div>
            <div className="flex gap-0.5 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity shrink-0">
              <button onClick={() => abrirEdicao(conta)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-700
                           text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200
                           transition-colors">
                <Pencil size={12} />
              </button>
              <button onClick={() => excluir(conta.id)}
                className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10
                           text-zinc-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400
                           transition-colors">
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        </td>

        {mesesVisiveis.map(({ mi, mes }) => {
          const isAtual = ehAnoAtual && mes === MES_ATUAL;
          const ativo = parcelaAtiva(conta, ano, mes);
          const pg = pagamentos[conta.id]?.[mes];
          const isPg = pg?.pago ?? false;
          const key = `${conta.id}-${mes}`;
          const isToggling = toggling === key;
          const diaVenc = conta.dia_vencimento.toString().padStart(2, '0');
          const parcelaLabel = labelParcela(conta, ano, mes);

          const colBg = isAtual
            ? 'bg-primary/5 dark:bg-primary/[0.04]'
            : '';

          return (
            <>
              <td key={`v${mi}`}
                className={`px-2 py-3 text-center text-xs tabular-nums ${colBg} ${
                  ativo
                    ? 'text-zinc-400 dark:text-zinc-500'
                    : 'text-zinc-200 dark:text-zinc-700'
                }`}>
                {ativo ? diaVenc : '—'}
              </td>
              <td key={`c${mi}`}
                className={`px-2 py-3 text-center border-r border-zinc-100 dark:border-zinc-800 ${colBg}`}>
                {ativo ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <button
                      onClick={() => togglePago(conta, mes)}
                      disabled={isToggling}
                      title={isPg ? 'Marcar como não pago' : 'Marcar como pago'}
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md border-2
                                  transition-all duration-150 active:scale-90 disabled:opacity-50
                                  ${isPg
                                    ? 'bg-emerald-500 border-emerald-500 dark:bg-emerald-500 dark:border-emerald-500'
                                    : 'bg-transparent border-zinc-300 dark:border-zinc-600 hover:border-primary dark:hover:border-primary'
                                  }`}
                    >
                      {isToggling
                        ? <Loader2 size={9} className="animate-spin text-zinc-400 dark:text-zinc-500" />
                        : isPg
                          ? <Check size={10} className="text-white" strokeWidth={3} />
                          : null
                      }
                    </button>
                    {parcelaLabel && (
                      <span className="text-[8px] text-primary/70 tabular-nums leading-none">
                        {parcelaLabel}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-zinc-200 dark:text-zinc-700 text-xs">—</span>
                )}
              </td>
            </>
          );
        })}
      </tr>
    );
  }

  function TipoHeader({ titulo, aberto, onToggle, count }: { titulo: string; aberto: boolean; onToggle: () => void; count: number }) {
    return (
      <tr onClick={onToggle}
        className="cursor-pointer select-none
                   bg-zinc-50/80 dark:bg-zinc-800/50
                   hover:bg-zinc-100/80 dark:hover:bg-zinc-700/40
                   border-b border-zinc-200 dark:border-zinc-700/60
                   transition-colors">
        <td colSpan={numCols} className="px-4 py-1.5">
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest
                           text-zinc-500 dark:text-zinc-400">
            {aberto ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            {titulo} — {count} conta{count !== 1 ? 's' : ''}
          </span>
        </td>
      </tr>
    );
  }

  const formProps: FormCardProps = { form, setForm, categorias, metodos, onSalvar: salvar, onCancelar: cancelar, salvando };

  const calendario = (
    <CalendarioMes
      ano={ano}
      mes={MES_REF}
      contas={contasAtivasMesAtual}
      pagamento={c => pagamentos[c.id]?.[MES_REF]}
      toggling={toggling}
      onToggle={c => togglePago(c as ContaAgendada, MES_REF)}
    />
  );

  return (
    <div className="space-y-5">

      {vinculando && (
        <VincularLancamentosModal
          tipo="despesa"
          titulo={vinculando.conta.nome}
          afimId={vinculando.conta.categoria_id}
          valorPrevisto={vinculando.conta.valor_previsto}
          ano={ano}
          mes={vinculando.mes}
          vinculoId={pagamentos[vinculando.conta.id]?.[vinculando.mes]?.id}
          onConfirmar={l => confirmarPagamento(vinculando.conta, vinculando.mes, l)}
          onCancelar={() => setVinculando(null)}
        />
      )}

      {/* Recorrentes detectadas no histórico que ainda não viraram conta agendada */}
      {!loading && (
        <RecorrentesNaoAgendadas
          contas={contas}
          categorias={categorias}
          metodos={metodos}
          onCadastrada={carregar}
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-white dark:bg-[#18181B] border border-zinc-200 dark:border-white/10 rounded-full px-0.5 py-0.5">
            <button
              onClick={() => setAno(a => a - 1)}
              className="p-1 rounded-full text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs font-bold text-zinc-900 dark:text-white min-w-[44px] text-center tabular-nums">
              {ano}
            </span>
            <button
              onClick={() => setAno(a => a + 1)}
              disabled={ehAnoAtual}
              className="p-1 rounded-full text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <ChevronRight size={14} />
            </button>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {contas.length} conta{contas.length !== 1 ? 's' : ''}
            {!ehAnoAtual && <span className="ml-1.5 text-amber-600 dark:text-amber-400">· ano fechado</span>}
          </p>

          {/* Só na tabela (desktop) e só quando há mês fechado para revelar. */}
          {ehAnoAtual && MES_ATUAL_IDX > 0 && (
            <button
              onClick={toggleAnoInteiro}
              className="hidden lg:inline-flex items-center gap-1 rounded-full border border-zinc-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
            >
              {anoInteiro ? <ChevronsRight size={13} /> : <ChevronsLeft size={13} />}
              {anoInteiro
                ? 'Só o que falta'
                : `+ ${MES_ATUAL_IDX} ${MES_ATUAL_IDX === 1 ? 'mês anterior' : 'meses anteriores'}`}
            </button>
          )}
        </div>
        {editando !== 'novo' && (
          <button onClick={abrirNovo} className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm">
            <Plus size={14} /> Adicionar conta
          </button>
        )}
      </div>

      {editando === 'novo' && <FormCard {...formProps} />}

      {contas.length === 0 && editando !== 'novo' ? (
        <div className="text-center py-20 text-zinc-500 dark:text-zinc-400">
          <p className="text-4xl mb-3">📅</p>
          <p className="font-medium text-zinc-600 dark:text-zinc-300">Nenhuma conta agendada</p>
          <p className="text-sm mt-1">Adicione suas contas fixas com data de vencimento</p>
        </div>
      ) : (
        <>
          {/* ── Desktop: duas colunas ── (só um dos blocos é montado: a lista inteira ia duas vezes para a tela) */}
          {telaGrande === true && (
          <div className="hidden lg:grid grid-cols-[200px_1fr] gap-5 items-start">
            {/* Coluna esquerda: cards */}
            <div className="flex flex-col gap-3">
              <div className="card-glass p-4 border border-zinc-200/40 dark:border-zinc-700/30">
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-wider font-medium">
                  Previsto ({MESES_ABREV[MES_REF - 1]})
                </p>
                <p className="text-xl font-display font-bold text-zinc-900 dark:text-zinc-100">
                  {formatarMoeda(totalPrevisto)}
                </p>
              </div>
              <div className="card-glass p-4 border border-emerald-500/20 dark:border-emerald-500/15">
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mb-1.5 uppercase tracking-wider font-medium">
                  Pago
                </p>
                <p className="text-xl font-display font-bold text-emerald-600 dark:text-emerald-400">
                  {formatarMoeda(totalPago)}
                </p>
              </div>
              <div className={`card-glass p-4 border ${totalPendente > 0 ? 'border-amber-500/20 dark:border-amber-500/15' : 'border-zinc-200/40 dark:border-zinc-700/30'}`}>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-1.5 uppercase tracking-wider font-medium">
                  Pendente
                </p>
                <p className={`text-xl font-display font-bold ${totalPendente > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400 dark:text-zinc-600'}`}>
                  {formatarMoeda(totalPendente)}
                </p>
              </div>
            </div>

            {/* Coluna direita: calendário do mês + tabela */}
            <div className="space-y-5 min-w-0">
            {contasAtivasMesAtual.length > 0 && calendario}
            <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-700/60">
              <table className="w-full border-collapse text-sm" style={{ minWidth: 600 }}>
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-700/60
                                 bg-zinc-50 dark:bg-zinc-800/70">
                    <th className="sticky left-0
                                   bg-zinc-50 dark:bg-zinc-800/70
                                   px-4 py-2.5 text-left text-xs font-semibold
                                   text-zinc-500 dark:text-zinc-400
                                   uppercase tracking-wider
                                   border-r border-zinc-200 dark:border-zinc-700/60 w-48"
                      rowSpan={2}>
                      Conta
                    </th>
                    {mesesVisiveis.map(({ m, mi, mes }) => {
                      const isAtual = ehAnoAtual && mes === MES_ATUAL;
                      return (
                        <th key={mi} colSpan={2}
                          className={`px-2 py-2.5 text-center text-xs font-semibold uppercase tracking-wider
                                      border-r border-zinc-200 dark:border-zinc-700/60 ${
                            isAtual
                              ? 'bg-primary/5 dark:bg-primary/10 text-[#131316] dark:text-primary'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}>
                          {m}
                        </th>
                      );
                    })}
                  </tr>
                  <tr className="border-b-2 border-zinc-200 dark:border-zinc-700
                                 bg-zinc-50 dark:bg-zinc-800/70">
                    {mesesVisiveis.map(({ mi, mes }) => {
                      const isAtual = ehAnoAtual && mes === MES_ATUAL;
                      return (
                        <>
                          <th key={`v${mi}`}
                            className={`px-2 py-1.5 text-center text-[10px] font-medium
                                        text-zinc-400 dark:text-zinc-500 ${
                              isAtual ? 'bg-primary/5 dark:bg-primary/[0.04]' : ''
                            }`}>
                            Venc
                          </th>
                          <th key={`c${mi}`}
                            className={`px-2 py-1.5 text-center text-[10px] font-medium
                                        text-zinc-400 dark:text-zinc-500
                                        border-r border-zinc-200 dark:border-zinc-700/60 ${
                              isAtual ? 'bg-primary/5 dark:bg-primary/[0.04]' : ''
                            }`}>
                            ✓
                          </th>
                        </>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {todasPendentes.length > 0 && (
                    <>
                      <tr className="bg-amber-500/10 dark:bg-amber-500/[0.12] border-b border-amber-200/60 dark:border-amber-500/20">
                        <td colSpan={numCols} className="px-4 py-1.5
                                                          text-[10px] font-bold uppercase tracking-widest
                                                          text-amber-700 dark:text-amber-300">
                          Pendente — {todasPendentes.length} conta{todasPendentes.length !== 1 ? 's' : ''}
                        </td>
                      </tr>
                      {fixasNaoPagas.length > 0 && (
                        <>
                          <>{TipoHeader({ titulo: "Fixos", aberto: fixosAberto, onToggle: () => setFixosAberto(v => !v), count: fixasNaoPagas.length })}</>
                          {fixosAberto && fixasNaoPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, upcoming: upcomingIds.has(c.id) })}</Fragment>
                          )}
                        </>
                      )}
                      {variaveisNaoPagas.length > 0 && (
                        <>
                          <>{TipoHeader({ titulo: "Variáveis", aberto: variaveisAberto, onToggle: () => setVariaveisAberto(v => !v), count: variaveisNaoPagas.length })}</>
                          {variaveisAberto && variaveisNaoPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, upcoming: upcomingIds.has(c.id) })}</Fragment>
                          )}
                        </>
                      )}
                      {faturasNaoPagas.length > 0 && (
                        <>
                          <>{TipoHeader({ titulo: "Faturas do Cartão", aberto: faturasAberto, onToggle: () => setFaturasAberto(v => !v), count: faturasNaoPagas.length })}</>
                          {faturasAberto && faturasNaoPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, upcoming: upcomingIds.has(c.id) })}</Fragment>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {pagas.length > 0 && (
                    <>
                      <tr className="bg-emerald-500/10 dark:bg-emerald-500/[0.12] border-b border-emerald-200/60 dark:border-emerald-500/20
                                     cursor-pointer select-none"
                        onClick={() => setPagoColapsado(v => !v)}>
                        <td colSpan={numCols}
                          className="px-4 py-1.5 flex items-center gap-2
                                     text-[10px] font-bold uppercase tracking-widest
                                     text-emerald-700 dark:text-emerald-300">
                          {pagoColapsado ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                          Pago — {pagas.length} conta{pagas.length !== 1 ? 's' : ''}
                        </td>
                      </tr>
                      {!pagoColapsado && (
                        <>
                          {fixasPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, dimmed: true })}</Fragment>
                          )}
                          {variaveisPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, dimmed: true })}</Fragment>
                          )}
                          {faturasPagas.map(c => editando === c.id
                            ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                            : <Fragment key={c.id}>{ContaRow({ conta: c, dimmed: true })}</Fragment>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {encerradas.length > 0 && (
                    <>
                      <tr className="bg-zinc-100/60 dark:bg-zinc-800/40 border-b border-zinc-200/60 dark:border-zinc-700/40">
                        <td colSpan={numCols}
                          className="px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest
                                     text-zinc-500 dark:text-zinc-400">
                          Parcelas encerradas — {encerradas.length}
                        </td>
                      </tr>
                      {encerradas.map(c => editando === c.id
                        ? <tr key={c.id}><td colSpan={numCols} className="p-3"><FormCard {...formProps} /></td></tr>
                        : <Fragment key={c.id}>{ContaRow({ conta: c })}</Fragment>
                      )}
                    </>
                  )}
                </tbody>
              </table>
            </div>
            </div>
          </div>
          )}

          {/* ── Mobile: cards + lista ── */}
          {telaGrande === false && (
          <div className="lg:hidden space-y-4">
            {/* Cards 3-col no mobile */}
            <div className="grid grid-cols-3 gap-2">
              <div className="card-glass p-3 border border-zinc-200/40 dark:border-zinc-700/30">
                <p className="text-[10px] leading-tight text-zinc-500 dark:text-zinc-400 mb-1 uppercase tracking-wide font-medium">
                  Previsto ({MESES_ABREV[MES_REF - 1]})
                </p>
                <p className="text-base font-display font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                  {formatarMoeda(totalPrevisto, true)}
                </p>
              </div>
              <div className="card-glass p-3 border border-emerald-500/20 dark:border-emerald-500/15">
                <p className="text-[10px] leading-tight text-emerald-600 dark:text-emerald-400 mb-1 uppercase tracking-wide font-medium">
                  Pago
                </p>
                <p className="text-base font-display font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatarMoeda(totalPago, true)}
                </p>
              </div>
              <div className={`card-glass p-3 border ${totalPendente > 0 ? 'border-amber-500/20 dark:border-amber-500/15' : 'border-zinc-200/40 dark:border-zinc-700/30'}`}>
                <p className="text-[10px] leading-tight text-zinc-500 dark:text-zinc-400 mb-1 uppercase tracking-wide font-medium">
                  Pendente
                </p>
                <p className={`text-base font-display font-bold tabular-nums ${totalPendente > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400 dark:text-zinc-600'}`}>
                  {formatarMoeda(totalPendente, true)}
                </p>
              </div>
            </div>
            {contasAtivasMesAtual.length > 0 && calendario}
            {todasPendentes.length === 0 && pagas.length === 0 && (
              <p className="text-center py-6 text-zinc-400 dark:text-zinc-500 text-sm">Nenhuma conta neste mês</p>
            )}

            {todasPendentes.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400 px-1">
                  Pendente · {todasPendentes.length}
                </p>
                {todasPendentes.map(conta => {
                  const isUpcoming = upcomingIds.has(conta.id);
                  const key = `${conta.id}-${MES_REF}`;
                  const isTogg = toggling === key;
                  const isPg = pagamentos[conta.id]?.[MES_REF]?.pago ?? false;
                  return (
                    <div key={conta.id} className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#1F2123] border border-zinc-200/60 dark:border-white/5">
                      {isUpcoming ? (
                        <div className="w-6 h-6 rounded-lg border-2 border-zinc-600/50 flex items-center justify-center shrink-0">
                          <span className="text-[8px] text-zinc-500 font-bold">→</span>
                        </div>
                      ) : (
                        <button
                          onClick={() => togglePago(conta, MES_REF)}
                          disabled={isTogg}
                          className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all active:scale-90 ${
                            isPg ? 'bg-emerald-500 border-emerald-500' : 'border-zinc-300 dark:border-zinc-600 hover:border-primary'
                          }`}
                        >
                          {isTogg ? <Loader2 size={10} className="animate-spin text-zinc-400" /> : isPg ? <Check size={11} className="text-white" strokeWidth={3} /> : null}
                        </button>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {conta.tipo === 'fatura_cartao' && <CreditCard size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />}
                          <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{conta.nome}</p>
                          {isUpcoming && (
                            <span className="shrink-0 text-[10px] font-semibold bg-zinc-200 dark:bg-zinc-700/50 text-zinc-500 dark:text-zinc-400 px-1.5 py-0.5 rounded-full">
                              próx.
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 dark:text-zinc-400 mt-0.5">
                          {isUpcoming
                            ? `A partir de ${MESES_ABREV[conta.mes_inicio - 1]}${conta.ano_inicio !== ano ? `/${conta.ano_inicio}` : ''} · Dia ${conta.dia_vencimento}`
                            : `Vence dia ${conta.dia_vencimento}`}
                          {!isUpcoming && labelParcela(conta, ano, MES_REF) && <span className="ml-1.5 text-primary font-semibold">{labelParcela(conta, ano, MES_REF)}</span>}
                        </p>
                      </div>
                      {conta.valor_previsto != null && (
                        <span className="text-sm font-bold tabular-nums text-zinc-900 dark:text-white shrink-0">
                          {formatarMoeda(conta.valor_previsto)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {pagas.length > 0 && (
              <div className="space-y-2">
                <button
                  onClick={() => setPagoColapsado(v => !v)}
                  className="text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 flex items-center gap-1 px-1"
                >
                  {pagoColapsado ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                  Pago · {pagas.length}
                </button>
                {!pagoColapsado && pagas.map(conta => {
                  const key = `${conta.id}-${MES_REF}`;
                  const isTogg = toggling === key;
                  return (
                    <div key={conta.id} className="flex items-center gap-3 p-4 rounded-2xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-100 dark:border-white/5 opacity-60">
                      <button
                        onClick={() => togglePago(conta, MES_REF)}
                        disabled={isTogg}
                        className="w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 bg-emerald-500 border-emerald-500 active:scale-90 transition-transform"
                      >
                        {isTogg ? <Loader2 size={10} className="animate-spin text-white" /> : <Check size={11} className="text-white" strokeWidth={3} />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {conta.tipo === 'fatura_cartao' && <CreditCard size={11} className="text-sky-600 dark:text-sky-400 shrink-0" />}
                          <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 truncate line-through">{conta.nome}</p>
                        </div>
                        <p className="text-xs text-zinc-400 dark:text-[#888] mt-0.5">Pago</p>
                      </div>
                      {conta.valor_previsto != null && (
                        <span className="text-sm font-medium tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                          {formatarMoeda(conta.valor_previsto)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

        </>
      )}
    </div>
  );
}
