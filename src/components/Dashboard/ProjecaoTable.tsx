'use client';

import { valoresOcultos, MASCARA } from '@/lib/valores-ocultos';
import { useState, useEffect, useCallback } from 'react';
import { Loader2, TrendingUp, Pencil, Check, HelpCircle, ChevronDown, ChevronUp, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { carregarProjecao } from '@/lib/carregar-projecao';
import { montarProjecao, type DadosProjecao } from '@/lib/projecao';

/** Um item do bloco de ajuda: o que a linha é, e o que fazer para melhorá-la. */
function Explicacao({ titulo, acao, children }: {
  titulo: string; acao?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <p className="font-semibold text-zinc-800 dark:text-zinc-200">{titulo}</p>
      <p className="text-zinc-500 dark:text-[#B8B8B8] mt-0.5 leading-relaxed">{children}</p>
      {acao && (
        <p className="flex items-start gap-1.5 mt-1.5 text-[#5a7d2a] dark:text-primary">
          <ArrowRight size={12} className="mt-0.5 shrink-0" />
          <span>{acao}</span>
        </p>
      )}
    </div>
  );
}

const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const nfBase = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Mesma máscara do formatarMoeda quando "Esconder valores" está ligado.
const nf = { format: (v: number) => (valoresOcultos() ? MASCARA : nfBase.format(v)) };

export default function ProjecaoTable() {
  // Guarda os dados crus, não a projeção pronta: assim a estimativa editável
  // recompõe a tabela pela própria lib, sem duplicar a regra aqui na tela.
  const [dados, setDados] = useState<Omit<DadosProjecao, 'gastoVariavel'> | null>(null);
  const [loading, setLoading] = useState(true);
  const [gastoVariavel, setGastoVariavel] = useState(0);
  const [mediaSugerida, setMediaSugerida] = useState(0);
  const [receitaMedia, setReceitaMedia] = useState(0);
  const [mesesBase, setMesesBase] = useState(0);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState('');

  const carregar = useCallback(async () => {
    setLoading(true);
    const { dados, media, mediaReceita, mesesBase } = await carregarProjecao(supabase);
    setMediaSugerida(media);
    setReceitaMedia(mediaReceita);
    setMesesBase(mesesBase);
    // Só sobrescreve a estimativa enquanto o usuário não tiver ajustado à mão.
    setGastoVariavel(v => (v === 0 ? media : v));

    setDados(dados);
    setLoading(false);
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // A estimativa muda sem ir ao banco: a lib recompõe a tabela na hora.
  const projecao = dados ? montarProjecao({ ...dados, gastoVariavel }) : [];

  function salvarEstimativa() {
    const v = parseFloat(rascunho.replace(/\./g, '').replace(',', '.'));
    if (!isNaN(v) && v >= 0) setGastoVariavel(v);
    setEditando(false);
  }

  if (loading) {
    return (
      <div className="card p-5 h-40 flex items-center justify-center">
        <Loader2 className="animate-spin" style={{ color: 'rgb(var(--cor-primaria))' }} />
      </div>
    );
  }

  const fmt = (v: number) => (Math.abs(v) < 0.005 ? '—' : nf.format(v));
  const BG = 'var(--tabela-resumo)';

  function Linha({ label, valores, cor, forte, sub, estimado }: {
    label: string; valores: number[]; cor?: string; forte?: boolean; sub?: boolean;
    /** Marca as células que vieram de estimativa, não de registro. */
    estimado?: boolean[];
  }) {
    const pad = sub ? 'py-1.5' : 'py-2.5';
    return (
      <tr className="border-b border-zinc-200 dark:border-white/[0.04]" style={{ background: BG }}>
        <td className={`sticky left-0 px-3 ${pad} ${sub ? 'pl-6' : ''} border-r border-zinc-200 dark:border-white/5`} style={{ background: BG }}>
          <span className={sub
            ? 'text-[11px] font-medium text-zinc-500 dark:text-white/45'
            : `text-sm ${forte ? 'font-bold text-zinc-900 dark:text-white' : 'font-semibold text-zinc-700 dark:text-white/80'}`}>
            {label}
          </span>
        </td>
        {valores.map((v, i) => (
          <td key={i}
            className={`px-2 ${pad} text-right tabular-nums data-num ${sub ? 'text-[11px]' : 'text-xs'} ${
              forte ? 'font-bold' : 'font-medium'
            }`}
            title={estimado?.[i] ? 'Estimado pela sua média — não há recorrente cadastrada neste mês' : undefined}
            style={{
              color: cor ?? (v >= 0 ? 'rgb(var(--cor-primaria))' : 'rgb(var(--cor-negativa))'),
              // Estimado fica mais fraco que registrado: dá para ver de relance
              // o que é compromisso e o que é expectativa.
              opacity: Math.abs(v) < 0.005 ? 0.3 : estimado?.[i] ? 0.55 : 1,
            }}>
            {fmt(v)}{estimado?.[i] ? '*' : ''}
          </td>
        ))}
      </tr>
    );
  }

  return (
    <div className="card p-5 animate-fade-in">
      <div className="flex items-start gap-3 mb-4">
        <span className="p-2 rounded-xl bg-primary/10 shrink-0">
          <TrendingUp size={16} className="text-primary" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">
            Projeção dos próximos meses
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5">
            Quanto cada mês deve custar e render por inteiro, o corrente incluído. É estimativa, não histórico.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-white/5">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-zinc-50 dark:bg-[#1F2123] border-b border-zinc-200 dark:border-white/5">
              <th className="sticky left-0 bg-zinc-50 dark:bg-[#1F2123] px-3 py-3 text-left text-xs font-bold
                             text-zinc-600 dark:text-[#B8B8B8] uppercase tracking-wider z-10 border-r border-zinc-200 dark:border-white/5 min-w-[190px]">
                Projeção
              </th>
              {projecao.map(m => (
                <th key={`${m.ano}-${m.mes}`}
                  className="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-[#888] min-w-[80px]">
                  {MESES[m.mes - 1]}
                  {m.mes === 1 && <span className="text-zinc-400 dark:text-[#555]"> {String(m.ano).slice(2)}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-white/[0.04]">
            <>{Linha({ label: "Receita prevista", cor: "rgb(var(--cor-positiva))", valores: projecao.map(m => m.receitaPrevista), estimado: projecao.map(m => m.receitaEstimada) })}</>
            {/* Contas cadastradas e parcelas de cartão vão juntas: são a mesma
                natureza — despesa com registro, valor e data já conhecidos. */}
            <>{Linha({ label: "Contas e parcelas", cor: "rgb(var(--cor-gasto))", valores: projecao.map(m => m.contasFixas + m.parcelasCartao) })}</>
            <>{Linha({ label: "Gastos do dia a dia", cor: "rgb(var(--cor-alerta))", valores: projecao.map(m => m.gastoVariavel) })}</>
            <>{Linha({ label: "Sobra prevista", valores: projecao.map(m => m.sobra), forte: true })}</>
          </tbody>
        </table>
      </div>

      {/* Explicação sob demanda: a tabela é curta, mas cada linha vem de uma
          fonte diferente — e o que dá para fazer para melhorar cada uma muda. */}
      <button
        onClick={() => setAjudaAberta(v => !v)}
        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold
                   text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white transition-colors"
      >
        <HelpCircle size={13} />
        Como esta projeção é calculada
        {ajudaAberta ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>

      <div className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{ gridTemplateRows: ajudaAberta ? '1fr' : '0fr' }}>
        <div className="overflow-hidden">
          <div className="mt-3 rounded-xl border border-zinc-200/60 dark:border-white/5
                          bg-zinc-50 dark:bg-white/[0.02] p-4 space-y-4 text-xs">
            <Explicacao titulo="Receita prevista" acao="Cadastre em Receitas → Recorrente, com a duração no campo “meses”. Para uma entrada única no futuro, cadastre com meses = 1.">
              Recorrentes que valem naquele mês. Sem nenhuma cadastrada
              {projecao.some(m => m.receitaEstimada) && <> (meses com <strong>*</strong>)</>}, usa
              sua média de <strong>R$ {nf.format(receitaMedia)}</strong>.
            </Explicacao>

            <Explicacao titulo="Contas e parcelas" acao="Cadastre suas contas fixas em Contas a Pagar, com valor previsto.">
              Contas de <strong>Contas a Pagar</strong> que vencem no mês, mais parcelas de cartão já
              lançadas. Valores que o sistema já conhece.
            </Explicacao>

            <Explicacao titulo="Gastos do dia a dia" acao="Mantenha os lançamentos em dia. Edite o valor acima se souber que o padrão vai mudar.">
              Média do que você gastou fora disso, nos meses fechados.
              Base: <strong>{mesesBase} {mesesBase === 1 ? 'mês' : 'meses'}</strong>.
            </Explicacao>

            <Explicacao titulo="Sobra prevista">
              Receita menos as duas linhas acima, considerando o mês inteiro.
            </Explicacao>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3 text-xs text-zinc-500 dark:text-[#888]">
        <span>Gastos do dia a dia estimados em</span>
        {editando ? (
          <>
            <input
              autoFocus
              value={rascunho}
              onChange={e => setRascunho(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') salvarEstimativa(); if (e.key === 'Escape') setEditando(false); }}
              className="w-24 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#18181B]
                         px-2 py-1 text-xs text-zinc-900 dark:text-zinc-100 tabular-nums"
            />
            <button onClick={salvarEstimativa} className="p-1 rounded-lg text-primary hover:bg-primary/10">
              <Check size={13} />
            </button>
          </>
        ) : (
          <button
            onClick={() => { setRascunho(gastoVariavel.toFixed(2).replace('.', ',')); setEditando(true); }}
            className="inline-flex items-center gap-1.5 font-semibold text-zinc-700 dark:text-zinc-300 hover:text-primary tabular-nums"
          >
            R$ {nf.format(gastoVariavel)} <Pencil size={11} />
          </button>
        )}
        <span>
          por mês — sua média dos meses fechados
          {mediaSugerida > 0 && gastoVariavel !== mediaSugerida && (
            <button onClick={() => setGastoVariavel(mediaSugerida)} className="ml-1.5 underline hover:text-zinc-700 dark:hover:text-zinc-300">
              voltar para R$ {nf.format(mediaSugerida)}
            </button>
          )}
          {receitaMedia > 0 && projecao.some(m => m.receitaEstimada) && (
            <>. Meses marcados com <strong>*</strong> não têm receita recorrente cadastrada
            e usam sua média de R$ {nf.format(receitaMedia)}</>
          )}
        </span>
      </div>
    </div>
  );
}
