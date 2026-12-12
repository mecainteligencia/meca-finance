'use client';

import { valoresOcultos, MASCARA } from '@/lib/valores-ocultos';
import { Fragment, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, ChevronsLeft, ChevronsRight, ChevronDown, ChevronRight, ChevronUp, Pencil, ListChecks } from 'lucide-react';
import Portal from '@/components/ui/Portal';
import { supabase, buscarTudo } from '@/lib/supabase';
import { formatarMoeda } from '@/lib/dateUtils';
import { ehPagamentoFatura } from '@/lib/contasInternas';
import { useMostrarEmojis } from '@/lib/emojis';
import type { Categoria, MetodoPagamento, ReceitaRecorrente } from '@/types';
import { PRIORIDADES } from '@/types';

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
type Matriz = Record<string, number[]>;

/**
 * Fluxo de caixa consolidado do ano — uma posição por mês (jan..dez).
 *
 * `recebidas` e `previstas` ficam separadas de propósito: somar as duas num número
 * só faria a tabela responder "tenho dinheiro?" com dinheiro que ainda não entrou.
 */
interface Fluxo {
  recebidas: number[];  // entradas que realmente caíram
  previstas: number[];  // recorrentes ainda não recebidas (mês corrente em diante)
  cartao: number[];     // gastos em cartão de crédito
  vista: number[];      // gastos em débito/pix/transferência
  previstoReceitas: number;
}

const zeros = () => Array(12).fill(0) as number[];
const nfBase = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Mesma máscara do formatarMoeda quando "Esconder valores" está ligado.
const nf = { format: (v: number) => (valoresOcultos() ? MASCARA : nfBase.format(v)) };

/** Recorrente vale no mês `mi` do ano? (inicio <= mês < inicio + meses) */
function valeNoMes(r: ReceitaRecorrente, ano: number, mi: number) {
  const [a, m] = r.inicio.split('-').map(Number);
  const diff = (ano - a) * 12 + (mi + 1 - m);
  return diff >= 0 && diff < r.meses;
}

interface Props {
  ano: number;
  /** Abre a aba Transações já filtrada nesta categoria. */
  onVerTransacoes?: (cat: Categoria) => void;
}

export default function AnnualTable({ ano, onVerTransacoes }: Props) {
  const router = useRouter();
  const mostrarEmojis = useMostrarEmojis();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [matriz, setMatriz] = useState<Matriz>({});
  const [fluxo, setFluxo] = useState<Fluxo>({ recebidas: zeros(), previstas: zeros(), cartao: zeros(), vista: zeros(), previstoReceitas: 0 });
  const [previstoMap, setPrevistoMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  // Menu de ações da categoria; ancorado no botão clicado (a tabela rola, então vai por Portal).
  const [menu, setMenu] = useState<{ cat: Categoria; x: number; y: number } | null>(null);

  const mesAtualIdx = new Date().getMonth();

  const [passadosVisiveis, setPassadosVisiveis] = useState(false);
  const [fluxoAberto, setFluxoAberto] = useState(true);
  const [fixosAberto, setFixosAberto] = useState(true);
  const [variaveisAberto, setVariaveisAberto] = useState(true);
  // sub-grupos de prioridade abertos: chave = "tipo_custo:prioridade"
  const [subAbertos, setSubAbertos] = useState<Record<string, boolean>>({});

  function toggleSub(key: string) {
    setSubAbertos(prev => ({ ...prev, [key]: !(prev[key] ?? true) }));
  }

  useEffect(() => {
    if (localStorage.getItem('annual-fluxo') === '0') setFluxoAberto(false);
  }, []);

  function toggleFluxo() {
    setFluxoAberto(prev => {
      localStorage.setItem('annual-fluxo', prev ? '0' : '1');
      return !prev;
    });
  }

  useEffect(() => { carregar(); }, [ano]);

  async function carregar() {
    setLoading(true);
    const [{ data: cats }, { data: trans }, { data: mets }, { data: contas }, { data: recs }] = await Promise.all([
      supabase.from('categorias').select('*').order('nome'),
      // Paginado: o banco devolve no máximo 1000 linhas por consulta, e um ano passa disso.
      buscarTudo((de, ate) => supabase.from('transacoes')
        .select('categoria_id, valor, data_fatura, descricao, metodo_pagamento_id, receita_recorrente_id')
        .gte('data_fatura', `${ano}-01-01`)
        .lte('data_fatura', `${ano}-12-31`)
        .order('id')
        .range(de, ate)),
      supabase.from('metodos_pagamento').select('*').order('nome'),
      supabase.from('contas_agendadas')
        .select('categoria_id, valor_previsto')
        .eq('ativo', true)
        .not('categoria_id', 'is', null)
        .not('valor_previsto', 'is', null),
      supabase.from('receitas_recorrentes').select('*').eq('ativo', true),
    ]);

    const lista = (cats ?? []) as Categoria[];
    setCategorias(lista);
    setMetodos((mets ?? []) as MetodoPagamento[]);

    const pMap: Record<string, number> = {};
    for (const c of (contas ?? []) as { categoria_id: string; valor_previsto: number }[]) {
      if (c.categoria_id) pMap[c.categoria_id] = c.valor_previsto;
    }
    setPrevistoMap(pMap);

    const cartaoIds = new Set(((mets ?? []) as MetodoPagamento[]).filter(x => x.tipo === 'cartao_credito').map(x => x.id));

    const m: Matriz = {};
    for (const c of lista) m[c.id] = Array(12).fill(0);
    const f: Fluxo = { recebidas: zeros(), previstas: zeros(), cartao: zeros(), vista: zeros(), previstoReceitas: 0 };
    // recorrentes já confirmadas no mês — não somam duas vezes com a previsão
    const confirmadas: Set<string>[] = Array.from({ length: 12 }, () => new Set<string>());

    for (const t of trans ?? []) {
      // pagamento de fatura é movimento interno: as compras já estão lançadas na fatura
      if (!t.data_fatura || ehPagamentoFatura(t.descricao ?? '')) continue;
      const mi = parseInt(t.data_fatura.split('-')[1]) - 1;
      if (t.valor > 0) {
        f.recebidas[mi] += t.valor;
        if (t.receita_recorrente_id) confirmadas[mi].add(t.receita_recorrente_id);
        continue;
      }
      const abs = Math.abs(t.valor);
      if (cartaoIds.has(t.metodo_pagamento_id)) f.cartao[mi] += abs;
      else f.vista[mi] += abs;
      if (t.categoria_id) {
        if (!m[t.categoria_id]) m[t.categoria_id] = Array(12).fill(0);
        m[t.categoria_id][mi] += abs;
      }
    }

    // Receitas recorrentes ainda não recebidas entram como previsão — mas só do mês
    // corrente em diante. Em mês passado, o que não entrou não entrou: projetar ali
    // inventaria receita que nunca caiu, e o histórico ainda mudaria sozinho a cada
    // edição de uma recorrente, já que a projeção é recalculada a cada carregamento.
    const anoAtual = new Date().getFullYear();
    const primeiroMesProjetavel = ano < anoAtual ? 12 : ano > anoAtual ? 0 : mesAtualIdx;
    for (const r of (recs ?? []) as ReceitaRecorrente[]) {
      for (let mi = primeiroMesProjetavel; mi < 12; mi++) {
        if (valeNoMes(r, ano, mi) && !confirmadas[mi].has(r.id)) f.previstas[mi] += r.valor;
      }
      if (ano === anoAtual && valeNoMes(r, ano, mesAtualIdx)) f.previstoReceitas += r.valor;
    }

    setMatriz(m);
    setFluxo(f);
    setLoading(false);
  }

  if (loading) {
    return (
      <div className="card p-5 h-40 flex items-center justify-center">
        <Loader2 className="animate-spin" style={{ color: 'rgb(var(--cor-primaria))' }} />
      </div>
    );
  }

  const fixas = categorias.filter(c => c.tipo_custo === 'fixo');
  const variaveis = categorias.filter(c => c.tipo_custo === 'variavel');
  const temGasto = (c: Categoria) => (matriz[c.id] ?? []).some(v => v > 0);
  const fixasAtivas = fixas.filter(temGasto);
  const variaveisAtivas = variaveis.filter(temGasto);

  const mesesVisiveis = MESES.map((m, mi) => ({ m, mi })).filter(({ mi }) => {
    if (mi < mesAtualIdx) return passadosVisiveis;
    return true;
  });

  const totalMes = (cats: Categoria[]) =>
    MESES.map((_, mi) => cats.reduce((s, c) => s + (matriz[c.id]?.[mi] ?? 0), 0));

  const totFixas = totalMes(fixasAtivas);
  const totVariaveis = totalMes(variaveisAtivas);

  // Fluxo de caixa: gastos vêm das transações (inclui gasto sem categoria), não da matriz
  const totGastos = MESES.map((_, mi) => fluxo.cartao[mi] + fluxo.vista[mi]);

  // Sobra e Acúmulo são realizado puro: só valem até o mês corrente, e só em mês que
  // teve movimento. Mês futuro tem gasto já comprometido (parcela lançada) mas nenhuma
  // receita ainda — calcular ali produziria um prejuízo que não existe, e o Acúmulo,
  // que soma desde janeiro, viraria projeção disfarçada de dinheiro guardado.
  const anoCorrente = new Date().getFullYear();
  const ultimoMesRealizado = ano < anoCorrente ? 11 : ano > anoCorrente ? -1 : mesAtualIdx;
  const sobra = MESES.map((_, mi) => {
    if (mi > ultimoMesRealizado) return null;
    if (fluxo.recebidas[mi] === 0 && totGastos[mi] === 0) return null;
    return fluxo.recebidas[mi] - totGastos[mi];
  });
  let acc = 0;
  const acumulo = sobra.map(v => (v === null ? null : (acc += v)));
  // O total da linha é a última posição conhecida, não a de dezembro (que pode ser nula).
  const acumuloFinal = [...acumulo].reverse().find(v => v !== null) ?? 0;

  const getPrevisto = (c: Categoria) => previstoMap[c.id] ?? c.valor_previsto ?? 0;
  const totalPrevisto = (cats: Categoria[]) =>
    cats.reduce((s, c) => s + getPrevisto(c), 0);

  function fmt(v: number) {
    return v > 0 ? formatarMoeda(v).replace('R$ ', '').replace('R$', '').trim() : '—';
  }

  /** Como fmt, mas aceita negativo (sobra/acúmulo podem ficar no vermelho). */
  const fmtN = (v: number) => (Math.abs(v) < 0.005 ? '—' : nf.format(v));

  const BG_RESUMO = 'var(--tabela-resumo)';

  /**
   * Linha do bloco de fluxo de caixa, no topo da tabela.
   * `null` numa posição = mês sem valor apurável (não é zero) e sai como "—".
   */
  function ResumoRow({ label, valores, previsto, cor, forte, total, sub }: {
    label: string; valores: (number | null)[]; previsto?: number; cor?: string;
    forte?: boolean; total?: number; sub?: boolean;
  }) {
    const corDe = (v: number) => cor ?? (v >= 0 ? 'rgb(var(--cor-primaria))' : 'rgb(var(--cor-negativa))');
    const tot = total ?? valores.reduce((s: number, v) => s + (v ?? 0), 0);
    const pad = sub ? 'py-1.5' : 'py-2.5';
    return (
      <tr className="border-b border-zinc-200 dark:border-white/[0.04]" style={{ background: BG_RESUMO }}>
        <td className={`sticky left-0 px-3 ${pad} ${sub ? 'pl-6' : ''} border-r border-zinc-200 dark:border-white/5`} style={{ background: BG_RESUMO }}>
          <span className={sub
            ? 'text-[11px] font-medium text-zinc-500 dark:text-white/45'
            : `text-sm ${forte ? 'font-bold text-zinc-900 dark:text-white' : 'font-semibold text-zinc-700 dark:text-white/80'}`}>
            {label}
          </span>
        </td>
        <td className={`px-2 ${pad} text-right text-xs tabular-nums data-num text-emerald-600 dark:text-emerald-400 bg-emerald-500/5`}>
          {previsto === undefined ? '—' : fmtN(previsto)}
        </td>
        {mesesVisiveis.map(({ mi }) => (
          <td key={mi}
            className={`px-2 ${pad} text-right tabular-nums data-num ${sub ? 'text-[11px]' : 'text-xs'} ${
              forte ? 'font-bold' : 'font-medium'
            } ${mi === mesAtualIdx ? 'bg-primary/8' : ''}`}
            style={{
              color: corDe(valores[mi] ?? 0),
              opacity: valores[mi] === null || Math.abs(valores[mi]!) < 0.005 ? 0.3 : 1,
            }}>
            {valores[mi] === null ? '—' : fmtN(valores[mi]!)}
          </td>
        ))}
        {passadosVisiveis && (
          <td className={`px-3 ${pad} text-right text-xs font-bold tabular-nums data-num bg-zinc-50 dark:bg-white/[0.02] border-l border-zinc-200 dark:border-white/5`}
            style={{ color: corDe(tot) }}>
            {fmtN(tot)}
          </td>
        )}
      </tr>
    );
  }

  function MetodoBadge({ categoriaId }: { categoriaId: string }) {
    const cat = categorias.find(c => c.id === categoriaId);
    if (!cat?.metodo_pagamento_id) return null;
    const m = metodos.find(x => x.id === cat.metodo_pagamento_id);
    if (!m) return null;
    return (
      <span className={`ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap ${
        m.tipo === 'cartao_credito'
          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
          : 'bg-primary/10 text-primary border border-primary/20'
      }`}>
        {m.nome}
      </span>
    );
  }

  function CatRow({ c }: { c: Categoria }) {
    const linha = matriz[c.id] ?? Array(12).fill(0);
    const totalLinha = linha.reduce((s, v) => s + v, 0);
    return (
      <tr className="hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors group/row border-b border-zinc-200 dark:border-white/[0.04]">
        <td className="sticky left-0 bg-white dark:bg-[#18181B] group-hover/row:bg-zinc-50 dark:group-hover/row:bg-[#1F2123] px-3 py-2 whitespace-nowrap overflow-hidden border-r border-zinc-200 dark:border-white/5 transition-colors pl-6">
          <button
            onClick={e => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ cat: c, x: r.left, y: r.bottom + 4 });
            }}
            className="text-sm font-medium text-zinc-700 dark:text-white/80 hover:text-primary hover:underline text-left transition-colors"
          >
            {mostrarEmojis && c.icone ? `${c.icone} ${c.nome}` : c.nome}
          </button>
          <>{MetodoBadge({ categoriaId: c.id })}</>
        </td>
        <td className="px-2 py-2 text-right text-xs tabular-nums data-num text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
          {getPrevisto(c) > 0 ? fmt(getPrevisto(c)) : '—'}
        </td>
        {mesesVisiveis.map(({ mi }) => (
          <td key={mi} className={`px-2 py-2 text-right text-xs tabular-nums data-num ${
            linha[mi] > 0 ? 'text-zinc-800 dark:text-white/90 font-medium' : 'text-zinc-300 dark:text-white/20'
          } ${mi === mesAtualIdx ? 'bg-primary/5' : ''}`}>
            {fmt(linha[mi])}
          </td>
        ))}
        {passadosVisiveis && (
          <td className="px-3 py-2 text-right text-xs font-semibold tabular-nums data-num text-zinc-700 dark:text-white/80 bg-zinc-50 dark:bg-white/[0.02] border-l border-zinc-200 dark:border-white/5">
            {fmt(totalLinha)}
          </td>
        )}
      </tr>
    );
  }

  // Fundos sólidos para as linhas de título, sólidos para funcionarem também na
  // célula sticky durante o scroll. Valores por tema em globals.css.
  const BG_TITULO: Record<string, string> = {
    fixo: 'var(--tabela-grupo)', variavel: 'var(--tabela-grupo)',
    essencial: 'var(--tabela-essencial)', importante: 'var(--tabela-importante)', superfluo: 'var(--tabela-superfluo)',
  };

  function SubGrupoRows({ tipoCusto, prioridade, cats }: { tipoCusto: string; prioridade: typeof PRIORIDADES[0]; cats: Categoria[] }) {
    if (!cats.length) return null;
    const key = `${tipoCusto}:${prioridade.id}`;
    const aberto = subAbertos[key] ?? true;
    const totSubMes = mesesVisiveis.map(({ mi }) => cats.reduce((s, c) => s + (matriz[c.id]?.[mi] ?? 0), 0));
    const totSubTotal = totSubMes.reduce((s, v) => s + v, 0);
    const bg = BG_TITULO[prioridade.id];
    return (
      <>
        <tr
          onClick={() => toggleSub(key)}
          className="cursor-pointer select-none transition-colors border-b border-zinc-200 dark:border-white/[0.03]"
          style={{ background: bg }}
        >
          <td colSpan={2} className="sticky left-0 px-3 py-1.5 border-r border-zinc-200 dark:border-white/5" style={{ background: bg }}>
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest pl-2"
              style={{ color: prioridade.cor, opacity: 0.85 }}>
              {aberto ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
              {prioridade.label}
              <span className="text-[10px] font-normal opacity-60 normal-case tracking-normal">
                ({cats.length})
              </span>
            </span>
          </td>
          {mesesVisiveis.map(({ mi }, i) => (
            <td key={mi} className={`px-2 py-1.5 text-right text-[11px] tabular-nums data-num ${
              mi === mesAtualIdx ? 'bg-primary/5' : ''
            }`} style={{ color: prioridade.cor, opacity: totSubMes[i] > 0 ? 0.7 : 0.25 }}>
              {fmt(totSubMes[i])}
            </td>
          ))}
          {passadosVisiveis && (
            <td className="px-3 py-1.5 text-right text-[11px] tabular-nums data-num bg-zinc-50 dark:bg-white/[0.02] border-l border-zinc-200 dark:border-white/5"
              style={{ color: prioridade.cor, opacity: 0.7 }}>
              {fmt(totSubTotal)}
            </td>
          )}
        </tr>
        {aberto && cats.map(c => <Fragment key={c.id}>{CatRow({ c: c })}</Fragment>)}
      </>
    );
  }

  function GrupoRows({
    titulo, tipoCusto, cats, totais, cor, aberto, onToggle,
  }: {
    titulo: string; tipoCusto: string; cats: Categoria[]; totais: number[]; cor: string; aberto: boolean; onToggle: () => void;
  }) {
    if (!cats.length) return null;
    const totalLinhaTot = totais.reduce((s, v) => s + v, 0);
    const prevGrupo = totalPrevisto(cats);
    const bg = BG_TITULO[tipoCusto];

    return (
      <>
        {/* Header do grupo (carrega o total e o previsto do grupo) */}
        <tr onClick={onToggle} className="cursor-pointer select-none transition-colors border-b border-zinc-200 dark:border-white/5" style={{ background: bg }}>
          <td className="sticky left-0 px-3 py-2.5 border-r border-zinc-200 dark:border-white/5" style={{ background: bg }}>
            <span className="flex items-center gap-1.5 text-base font-bold uppercase tracking-widest" style={{ color: cor }}>
              {aberto ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              {titulo}
            </span>
          </td>
          <td className="px-2 py-2.5 text-right text-xs font-semibold tabular-nums data-num text-emerald-600 dark:text-emerald-400">
            {prevGrupo > 0 ? fmt(prevGrupo) : '—'}
          </td>
          {mesesVisiveis.map(({ mi }) => (
            <td key={mi} className="px-2 py-2.5 text-right text-xs font-semibold tabular-nums data-num" style={{ color: cor }}>
              {fmt(totais[mi])}
            </td>
          ))}
          {passadosVisiveis && (
            <td className="px-3 py-2.5 text-right text-xs font-bold tabular-nums data-num border-l border-zinc-200 dark:border-white/5" style={{ color: cor }}>
              {fmt(totalLinhaTot)}
            </td>
          )}
        </tr>

        {/* Sub-grupos de prioridade */}
        {aberto && PRIORIDADES.map(prio => (
          <Fragment key={prio.id}>{SubGrupoRows({ tipoCusto: tipoCusto, prioridade: prio, cats: cats.filter(c => c.prioridade === prio.id) })}</Fragment>
        ))}
      </>
    );
  }

  const totalPrevistoGeral = totalPrevisto([...fixasAtivas, ...variaveisAtivas]);
  const semGastos = !fixasAtivas.length && !variaveisAtivas.length;

  // Larguras fixas nas duas tabelas: é o que faz as colunas de mês dos dois cards se alinharem.
  function Colunas() {
    return (
      <colgroup>
        <col style={{ width: 320 }} />
        <col style={{ width: 84 }} />
        {mesesVisiveis.map(({ mi }) => <col key={mi} style={{ width: 72 }} />)}
        {passadosVisiveis && <col style={{ width: 84 }} />}
      </colgroup>
    );
  }

  function Cabecalho({ primeira }: { primeira: string }) {
    return (
      <thead>
        <tr className="bg-zinc-50 dark:bg-[#1F2123] border-b border-zinc-200 dark:border-white/5">
          <th className="sticky left-0 bg-zinc-50 dark:bg-[#1F2123] px-3 py-3
                         text-left text-xs font-bold text-zinc-600 dark:text-[#B8B8B8]
                         uppercase tracking-wider z-10 border-r border-zinc-200 dark:border-white/5">
            {primeira}
          </th>
          <th className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider
                         text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
            Previsto
          </th>
          {mesesVisiveis.map(({ m, mi }) => {
            const isAtual = mi === mesAtualIdx;
            return (
              <th key={mi}
                className={`px-3 py-3 text-center text-xs font-bold uppercase tracking-wider ${
                  isAtual ? 'text-[#131316] font-extrabold' : 'text-zinc-500 dark:text-[#888]'
                }`}
                style={isAtual ? { background: 'rgb(var(--cor-primaria))' } : {}}>
                {m}
              </th>
            );
          })}
          {passadosVisiveis && (
            <th className="px-3 py-3 text-right text-xs font-bold uppercase tracking-wider
                           text-zinc-600 dark:text-[#B8B8B8] bg-zinc-50 dark:bg-white/[0.02] border-l border-zinc-200 dark:border-white/5">
              Total
            </th>
          )}
        </tr>
      </thead>
    );
  }

  const sobraMes = sobra[mesAtualIdx];

  return (
    <div className="flex flex-col gap-4">
      {mesAtualIdx > 0 && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPassadosVisiveis(v => !v)}
            className="flex items-center gap-1.5 text-xs font-semibold
                       text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white
                       border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/20
                       bg-zinc-50 dark:bg-white/[0.02] hover:bg-zinc-100 dark:hover:bg-white/[0.05]
                       rounded-xl px-3 py-1.5 transition-all"
          >
            {passadosVisiveis
              ? <><ChevronsLeft size={13} /> Recolher meses anteriores</>
              : <><ChevronsRight size={13} /> Expandir meses anteriores</>
            }
          </button>
        </div>
      )}

      {/* ── Card 1: fluxo de caixa consolidado (minimizável para cima) ───── */}
      <div className="card p-5 animate-fade-in">
        <button
          onClick={toggleFluxo}
          className="w-full flex items-center justify-between gap-3 text-left group"
        >
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">
              Fluxo de Caixa
            </h2>
            <span className="text-xs text-zinc-400 dark:text-[#555]">{ano}</span>
            {!fluxoAberto && sobraMes !== null && (
              <span className="text-xs font-semibold tabular-nums data-num truncate"
                style={{ color: sobraMes >= 0 ? 'rgb(var(--cor-primaria))' : 'rgb(var(--cor-negativa))' }}>
                · sobra {MESES[mesAtualIdx]} {fmtN(sobraMes)}
              </span>
            )}
          </div>
          <span className="p-1.5 rounded-lg text-zinc-400 dark:text-[#888]
                           group-hover:text-zinc-900 dark:group-hover:text-white
                           group-hover:bg-zinc-100 dark:group-hover:bg-white/5 transition-colors">
            {fluxoAberto ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        </button>

        <div className="grid transition-[grid-template-rows] duration-300 ease-in-out"
          style={{ gridTemplateRows: fluxoAberto ? '1fr' : '0fr' }}>
          <div className="overflow-hidden">
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-white/5 mt-4">
              <table className="w-full table-fixed border-collapse text-sm">
                <>{Colunas()}</>
                <>{Cabecalho({ primeira: "Consolidado" })}</>
                <tbody className="divide-y divide-zinc-200 dark:divide-white/[0.04]">
                  <>{ResumoRow({ label: "Receitas recebidas", valores: fluxo.recebidas, cor: "rgb(var(--cor-positiva))" })}</>
                  <>{ResumoRow({ label: "Receitas previstas", valores: fluxo.previstas, previsto: fluxo.previstoReceitas, cor: "rgb(var(--cor-alerta))", sub: true })}</>
                  <>{ResumoRow({ label: "Gastos", valores: totGastos, previsto: totalPrevistoGeral, cor: "rgb(var(--cor-gasto))" })}</>
                  {/* Sobra e Acúmulo só existem onde há realizado — ver o cálculo acima. */}
                  <>{ResumoRow({ label: "Sobra", valores: sobra, forte: true, previsto: fluxo.previstoReceitas > 0 ? fluxo.previstoReceitas - totalPrevistoGeral : undefined })}</>
                  <>{ResumoRow({ label: "Acúmulo no ano", valores: acumulo, total: acumuloFinal, forte: true })}</>
                  <>{ResumoRow({ label: "Cartão de crédito", valores: fluxo.cartao, cor: "rgb(var(--cor-negativa))", sub: true })}</>
                  <>{ResumoRow({ label: "Débito/Pix/Transferências", valores: fluxo.vista, cor: "rgb(var(--cor-neutra))", sub: true })}</>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-zinc-400 dark:text-[#555] px-1 pt-2">
              Sobra = recebidas − gastos do mês; Acúmulo = sobra somada desde janeiro.
              Ambas contam só o que já entrou, então aparecem como “—” nos meses futuros.
              Receitas previstas são as recorrentes que ainda não caíram.
              Pagamento de fatura não conta como gasto (as compras já estão na fatura).
            </p>
          </div>
        </div>
      </div>

      {/* ── Card 2: gastos por categoria ──────────────────────────────────── */}
      <div className="card p-5 animate-fade-in">
        {semGastos ? (
          <div className="text-center py-16 text-zinc-500 dark:text-[#888]">
            <p className="font-medium">Sem gastos lançados em {ano}</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-white/5">
              <table className="w-full table-fixed border-collapse text-sm">
                <>{Colunas()}</>
                <>{Cabecalho({ primeira: "Categoria" })}</>
                <tbody className="divide-y divide-zinc-200 dark:divide-white/[0.04]">
                  <>{GrupoRows({ titulo: "Fixos", tipoCusto: "fixo", cats: fixasAtivas, totais: totFixas, cor: "#60a5fa", aberto: fixosAberto, onToggle: () => setFixosAberto(v => !v) })}</>
                  <>{GrupoRows({ titulo: "Variáveis", tipoCusto: "variavel", cats: variaveisAtivas, totais: totVariaveis, cor: "#60a5fa", aberto: variaveisAberto, onToggle: () => setVariaveisAberto(v => !v) })}</>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-zinc-400 dark:text-[#555] px-1 pt-2">
              Valores em R$. Clique em Fixos ou Variáveis para minimizar o grupo.
            </p>
          </>
        )}
      </div>

      {/* Menu de ações da categoria */}
      {menu && (
        <Portal>
          <div className="fixed inset-0 z-50" onClick={() => setMenu(null)}>
            <div
              onClick={e => e.stopPropagation()}
              className="absolute w-60 py-1 rounded-xl bg-zinc-50 dark:bg-[#1F2123] border border-zinc-200 dark:border-white/10 shadow-2xl overflow-hidden"
              // clamp nos dois eixos: perto da borda o menu ficaria fora da tela,
              // e o overlay é fixed (não rola) — as opções ficariam inalcançáveis.
              style={{
                left: Math.min(menu.x, window.innerWidth - 250),
                top: Math.min(menu.y, window.innerHeight - 140),
              }}
            >
              <p className="px-3 py-2 text-[11px] uppercase tracking-wider text-zinc-400 dark:text-white/40 truncate border-b border-zinc-200 dark:border-white/5">
                {menu.cat.nome}
              </p>
              <button
                onClick={() => router.push(`/configuracoes?tab=categorias&edit=${menu.cat.id}`)}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-zinc-700 dark:text-white/80 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white text-left transition-colors"
              >
                <Pencil size={13} /> Editar categoria
              </button>
              <button
                onClick={() => { onVerTransacoes?.(menu.cat); setMenu(null); }}
                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-zinc-700 dark:text-white/80 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white text-left transition-colors"
              >
                <ListChecks size={13} /> Ver transações
              </button>
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}
