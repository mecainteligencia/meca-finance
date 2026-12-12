'use client';

import { useState, useEffect, useRef } from 'react';
import { Sparkles, Check, X, Loader2 } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import { dataFaturaDe, hojeISO } from '@/lib/dateUtils';
import type { Categoria, MetodoPagamento, AISugestao, FiltroMes, OrigemReceita, RegraCategorizacao, Transacao } from '@/types';
import { useMembros } from '@/lib/membros';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';
import DateField from '@/components/ui/DateField';

interface Props {
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
  filtroMes: FiltroMes;
  onSalvo: () => void;
  transacaoEditar?: Transacao;
  tipoInicial?: 'despesa' | 'receita';
}

function addMonthsISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const data = new Date(y, m - 1 + n, d);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`;
}

export default function TransactionForm({ categorias, metodos, origens: origensIniciais, filtroMes, onSalvo, transacaoEditar, tipoInicial }: Props) {
  const editando = !!transacaoEditar;
  const nomes = useMembros();

  const [descricao, setDescricao] = useState(transacaoEditar?.descricao ?? '');
  const [valor, setValor] = useState(transacaoEditar ? String(Math.abs(transacaoEditar.valor)) : '');
  const [dataTransacao, setDataTransacao] = useState(
    transacaoEditar?.data_transacao ?? hojeISO()
  );
  // Vazio até o usuário escolher: a lista de membros chega do banco depois da
  // primeira renderização, então o padrão é resolvido na hora de exibir/salvar.
  const [criadoPor, setCriadoPor] = useState(transacaoEditar?.criado_por ?? '');
  const mostrarEmojis = useMostrarEmojis();
  const [categoriaId, setCategoriaId] = useState(transacaoEditar?.categoria_id ?? '');
  const [metodoId, setMetodoId] = useState(transacaoEditar?.metodo_pagamento_id ?? '');
  const [tipoValor, setTipoValor] = useState<'despesa' | 'receita'>(
    transacaoEditar ? (transacaoEditar.valor >= 0 ? 'receita' : 'despesa') : (tipoInicial ?? 'despesa')
  );
  const [parcelas, setParcelas] = useState('1');
  // Mês da fatura escolhido à mão ("YYYY-MM"). Vazio = usa o palpite do dia_fechamento.
  // Cartão cujo fechamento muda de mês para mês joga as compras de borda na fatura
  // errada; corrigir aqui sai mais barato que cadastrar o fechamento real de cada mês.
  // Ao editar, parte do que já está gravado — senão o palpite sobrescreveria a correção.
  const [mesFatura, setMesFatura] = useState(transacaoEditar?.data_fatura?.slice(0, 7) ?? '');

  // Trocar data ou método invalida a correção manual — o palpite volta a valer. Sem isto,
  // editar a data de uma transação deixaria a fatura pinada no mês antigo, e um lançamento
  // à vista virado para cartão herdaria o mês da compra como se fosse o da fatura.
  // Compara com o valor inicial (em vez de "pular o 1º render") para ser idempotente:
  // o StrictMode roda o efeito duas vezes na montagem e não pode limpar o mês gravado.
  const inicial = useRef({ data: dataTransacao, metodo: metodoId });
  useEffect(() => {
    if (dataTransacao !== inicial.current.data || metodoId !== inicial.current.metodo) setMesFatura('');
  }, [dataTransacao, metodoId]);
  const [origens, setOrigens] = useState<OrigemReceita[]>(origensIniciais);
  const [origemId, setOrigemId] = useState(transacaoEditar?.origem_receita_id ?? '');
  const [novaOrigem, setNovaOrigem] = useState('');
  const [criandoOrigem, setCriandoOrigem] = useState(false);

  const [sugestaoIA, setSugestaoIA] = useState<AISugestao | null>(null);
  const [buscandoIA, setBuscandoIA] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const descricaoTimer = useRef<ReturnType<typeof setTimeout>>();
  const regrasCache = useRef<Promise<RegraCategorizacao[]>>();

  async function buscarSugestao(desc: string) {
    if (!desc.trim() || desc.trim().length < 3) return;

    // Camada 1: regras rígidas, no mesmo sentido da importação: o termo da regra
    // dentro da descrição, e o mais longo (mais específico) vence. Carregadas uma
    // vez por formulário, não a cada tecla. csvImport sob demanda: ele traz o
    // papaparse, que não precisa pesar no painel. Termo com menos de 3 letras
    // fica de fora, como na importação. Falha de rede aqui não trava a sugestão:
    // segue para a IA e tenta as regras de novo na próxima digitação.
    let regra: RegraCategorizacao | undefined;
    try {
      const { normalizarTexto } = await import('@/lib/csvImport');
      regrasCache.current ??= buscarTudo<RegraCategorizacao>((de, ate) =>
        supabase.from('regras_categorizacao').select('*').order('id').range(de, ate)
      ).then(({ data, error }) => {
        if (error) throw error;
        return (data ?? [])
          .map(r => ({ ...r, termo_busca: normalizarTexto(r.termo_busca) }))
          .filter(r => r.termo_busca.length >= 3)
          .sort((a, b) => b.termo_busca.length - a.termo_busca.length);
      });
      const descNorm = normalizarTexto(desc);
      regra = (await regrasCache.current).find(r => descNorm.includes(r.termo_busca));
    } catch {
      regrasCache.current = undefined;
    }

    if (regra) {
      if (regra.categoria_id_sugerida) setCategoriaId(regra.categoria_id_sugerida);
      if (regra.metodo_pagamento_id_sugerido) setMetodoId(regra.metodo_pagamento_id_sugerido);
      setSugestaoIA(null);
      return;
    }

    // Camada 2: IA
    setBuscandoIA(true);
    try {
      // Histórico largo: a rota resolve pela memória o que já foi categorizado antes.
      const { data: historico } = await supabase
        .from('transacoes')
        .select('descricao, categoria_id')
        .not('categoria_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1000);

      const res = await apiFetch('/api/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          descricao: desc,
          historico: (historico ?? []).map((t) => ({
            descricao: (t as { descricao: string }).descricao,
            categoria_id: (t as { categoria_id: string }).categoria_id,
          })),
          categorias: categorias.map(c => ({ id: c.id, nome: c.nome, tipo_custo: c.tipo_custo })),
          metodos: metodos.map(m => ({ id: m.id, nome: m.nome, tipo: m.tipo })),
        }),
      });

      if (res.ok) {
        // A rota responde {sugestoes:[{i, categoria_id}]} — aqui só existe o índice 0.
        const { sugestoes } = await res.json() as { sugestoes?: { i: number; categoria_id?: string }[] };
        const escolhida = sugestoes?.[0]?.categoria_id;
        const cat = categorias.find(c => c.id === escolhida);
        setSugestaoIA(cat ? { categoria_id: cat.id, categoria_nome: cat.nome, confianca: 'media' } : null);
      }
    } finally {
      setBuscandoIA(false);
    }
  }

  async function criarOrigem() {
    if (!novaOrigem.trim()) return;
    const { data, error } = await supabase
      .from('origens_receita')
      .insert({ nome: novaOrigem.trim() })
      .select()
      .single();
    if (!error && data) {
      const nova = data as OrigemReceita;
      setOrigens(prev => [...prev, nova]);
      setOrigemId(nova.id);
      setNovaOrigem('');
      setCriandoOrigem(false);
    }
  }

  function handleDescricaoBlur() {
    clearTimeout(descricaoTimer.current);
    descricaoTimer.current = setTimeout(() => buscarSugestao(descricao), 400);
  }

  function aceitarSugestao() {
    if (!sugestaoIA) return;
    if (sugestaoIA.categoria_id) setCategoriaId(sugestaoIA.categoria_id);
    if (sugestaoIA.metodo_pagamento_id) setMetodoId(sugestaoIA.metodo_pagamento_id);
    setSugestaoIA(null);
  }

  /** data_fatura do lançamento: o mês escolhido à mão vence o palpite do dia_fechamento. */
  function dataFaturaEfetiva(): string {
    return dataFaturaDe(dataTransacao, metodos.find(m => m.id === metodoId), mesFatura);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro('');

    if (tipoValor === 'despesa' && (!categoriaId || !metodoId)) {
      setErro('Selecione a categoria e o método de pagamento.');
      return;
    }

    const valorNum = parseFloat(valor.replace(',', '.'));
    if (isNaN(valorNum) || valorNum <= 0) {
      setErro('Valor inválido.');
      return;
    }

    const valorFinal = tipoValor === 'despesa' ? -Math.abs(valorNum) : Math.abs(valorNum);
    const dataFaturaBase = dataFaturaEfetiva();
    const metodo = metodos.find(m => m.id === metodoId);
    const ehCartao = metodo?.tipo === 'cartao_credito';

    // Parcelamento: só para despesa em cartão de crédito
    const numParcelas = (tipoValor === 'despesa' && ehCartao) ? Math.max(1, Math.min(parseInt(parcelas) || 1, 60)) : 1;

    setSalvando(true);

    const baseFields = {
      data_transacao: dataTransacao,
      categoria_id: tipoValor === 'despesa' ? (categoriaId || null) : null,
      metodo_pagamento_id: metodoId || null,
      criado_por: criadoPor || nomes[0],
      origem_receita_id: tipoValor === 'receita' && origemId ? origemId : null,
    };

    let registros;
    if (numParcelas > 1) {
      const grupo = crypto.randomUUID();
      const valorParcela = Math.round((valorFinal / numParcelas) * 100) / 100;
      let acumulado = 0;
      registros = Array.from({ length: numParcelas }, (_, i) => {
        // última parcela ajusta os centavos para fechar o total exato
        const ultima = i === numParcelas - 1;
        const valorEsta = ultima ? Math.round((valorFinal - acumulado) * 100) / 100 : valorParcela;
        acumulado = Math.round((acumulado + valorEsta) * 100) / 100;
        return {
          ...baseFields,
          descricao: `${descricao.trim()} (${i + 1}/${numParcelas})`,
          valor: valorEsta,
          data_fatura: addMonthsISO(dataFaturaBase, i),
          parcela_num: i + 1,
          parcela_total: numParcelas,
          grupo_parcela: grupo,
        };
      });
    } else {
      registros = [{
        ...baseFields,
        descricao: descricao.trim(),
        valor: valorFinal,
        data_fatura: dataFaturaBase,
        parcela_num: null as number | null,
        parcela_total: null as number | null,
        grupo_parcela: null as string | null,
      }];
    }

    let dbError;
    if (editando && transacaoEditar) {
      // Modo edição: UPDATE em apenas este registro
      const { error } = await supabase
        .from('transacoes')
        .update({
          descricao: descricao.trim(),
          valor: valorFinal,
          data_transacao: dataTransacao,
          data_fatura: dataFaturaBase,
          categoria_id: tipoValor === 'despesa' ? (categoriaId || null) : null,
          metodo_pagamento_id: metodoId || null,
          criado_por: criadoPor || nomes[0],
          origem_receita_id: tipoValor === 'receita' && origemId ? origemId : null,
        })
        .eq('id', transacaoEditar.id);
      dbError = error;
    } else {
      const { error } = await supabase.from('transacoes').insert(registros);
      dbError = error;
    }

    if (dbError) {
      setErro('Erro ao salvar. Tente novamente.');
      setSalvando(false);
      return;
    }

    // Auto-aprendizado: salvar na tabela de regras (só para despesas)
    if (tipoValor === 'despesa' && categoriaId && metodoId) {
      await supabase.from('regras_categorizacao').upsert(
        {
          termo_busca: descricao.trim().toLowerCase(),
          categoria_id_sugerida: categoriaId,
          metodo_pagamento_id_sugerido: metodoId,
        },
        { onConflict: 'termo_busca' }
      );
    }

    // Nada de marcar conta agendada aqui: a conciliação do calendário é manual.
    // O antigo auto-marcar casava só por categoria, então qualquer gasto em
    // "Moradia" quitava o IPTU sozinho. Agora o vínculo se faz em Contas a Pagar,
    // escolhendo o lançamento — veja VincularPagamentoModal.

    setSalvando(false);
    setDescricao('');
    setValor('');
    setCategoriaId('');
    setMetodoId('');
    setOrigemId('');
    setParcelas('1');
    setSugestaoIA(null);
    onSalvo();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 animate-slide-up">
      {/* Tipo + Quem */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Tipo</label>
          <div className="flex rounded-xl overflow-hidden border border-zinc-300 dark:border-white/10">
            <button
              type="button"
              onClick={() => setTipoValor('despesa')}
              className={`flex-1 py-2 text-sm font-medium transition-colors
                ${tipoValor === 'despesa' ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400' : 'bg-zinc-200 dark:bg-[#131316] text-zinc-500 dark:text-[#B8B8B8] hover:bg-zinc-300 dark:hover:bg-white/5'}`}
            >
              Despesa
            </button>
            <button
              type="button"
              onClick={() => {
                setTipoValor('receita');
                // Receita só cai em conta à vista — descarta cartão herdado do modo despesa,
                // que sumiria da lista mas continuaria no estado e seria gravado.
                if (metodos.find(m => m.id === metodoId)?.tipo !== 'a_vista') setMetodoId('');
              }}
              className={`flex-1 py-2 text-sm font-medium transition-colors
                ${tipoValor === 'receita' ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-zinc-200 dark:bg-[#131316] text-zinc-500 dark:text-[#B8B8B8] hover:bg-zinc-300 dark:hover:bg-white/5'}`}
            >
              Receita
            </button>
          </div>
        </div>

        <div className="flex-1">
          <label className="label">Lançado por</label>
          <select
            className="input"
            value={criadoPor || nomes[0]}
            onChange={e => setCriadoPor(e.target.value)}
          >
            {nomes.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>

      {/* Origem — só para receita */}
      {tipoValor === 'receita' && (
        <div>
          <label className="label">Origem</label>
          {!criandoOrigem ? (
            <div className="flex gap-2">
              <select
                className="input flex-1"
                value={origemId}
                onChange={e => setOrigemId(e.target.value)}
              >
                <option value="">Selecionar...</option>
                {origens.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
              <button
                type="button"
                onClick={() => setCriandoOrigem(true)}
                className="btn-ghost px-3 py-2 rounded-xl border border-zinc-300 dark:border-white/10 text-sm text-zinc-600 dark:text-[#B8B8B8] hover:text-zinc-900 dark:hover:text-white whitespace-nowrap"
              >
                + Nova
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                className="input flex-1"
                placeholder="Ex: Salário, Freelance..."
                value={novaOrigem}
                onChange={e => setNovaOrigem(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), criarOrigem())}
                autoFocus
              />
              <button
                type="button"
                onClick={criarOrigem}
                disabled={!novaOrigem.trim()}
                className="btn-primary px-3 py-2 rounded-xl text-sm"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => { setCriandoOrigem(false); setNovaOrigem(''); }}
                className="btn-ghost px-3 py-2 rounded-xl border border-zinc-300 dark:border-white/10 text-sm"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Descrição */}
      <div>
        <label className="label">Descrição</label>
        <div className="relative">
          <input
            type="text"
            className="input pr-8"
            placeholder="Ex: Uber, Supermercado, Conta de Luz..."
            value={descricao}
            onChange={e => setDescricao(e.target.value)}
            onBlur={handleDescricaoBlur}
            required
          />
          {buscandoIA && (
            <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-primary animate-spin" />
          )}
        </div>
      </div>

      {/* Sugestão IA — só para despesas */}
      {sugestaoIA && tipoValor === 'despesa' && (
        <div className="flex items-start gap-3 p-3 rounded-xl bg-primary/10 border border-primary/20 animate-fade-in">
          <Sparkles size={16} className="text-primary mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary">Sugestão da IA</p>
            <p className="text-xs text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
              {sugestaoIA.categoria_nome} {sugestaoIA.metodo_nome ? `· ${sugestaoIA.metodo_nome}` : ''}
            </p>
            {sugestaoIA.raciocinio && (
              <p className="text-xs text-zinc-500 dark:text-[#888] mt-1 italic">{sugestaoIA.raciocinio}</p>
            )}
          </div>
          <div className="flex gap-1 shrink-0">
            <button type="button" onClick={aceitarSugestao}
              className="p-1.5 rounded-lg bg-primary/20 hover:bg-primary/30 text-primary transition-colors"
              title="Aceitar">
              <Check size={14} />
            </button>
            <button type="button" onClick={() => setSugestaoIA(null)}
              className="p-1.5 rounded-lg hover:bg-zinc-300 dark:hover:bg-white/10 text-zinc-500 hover:text-zinc-700 dark:hover:text-white transition-colors"
              title="Ignorar">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Valor + Data */}
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Valor (R$)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            className="input"
            placeholder="0,00"
            value={valor}
            onChange={e => setValor(e.target.value)}
            required
          />
        </div>
        <div className="flex-1">
          <label className="label">Data</label>
          <DateField value={dataTransacao} onChange={setDataTransacao} />
        </div>
      </div>

      {/* Categoria (só despesa) + conta. Receita também tem conta: é onde o dinheiro caiu. */}
      <div className="flex gap-3">
        {tipoValor === 'despesa' && (
          <div className="flex-1">
            <label className="label">Categoria</label>
            <select
              className="input"
              value={categoriaId}
              onChange={e => setCategoriaId(e.target.value)}
            >
              <option value="">Selecionar...</option>
              {categorias.map(c => (
                <option key={c.id} value={c.id}>{rotuloCategoria(c, mostrarEmojis)}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex-1">
          <label className="label">
            {tipoValor === 'despesa' ? 'Pagamento' : 'Banco de recebimento'}
          </label>
          <select
            className="input"
            value={metodoId}
            onChange={e => setMetodoId(e.target.value)}
          >
            <option value="">Selecionar...</option>
            {(tipoValor === 'despesa' ? metodos : metodos.filter(m => m.tipo === 'a_vista')).map(m => (
              <option key={m.id} value={m.id}>{m.nome}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Parcelas — só para cartão de crédito em despesa e ao criar (não ao editar) */}
      {(() => {
        const metodo = metodos.find(m => m.id === metodoId);
        if (editando || !metodo || metodo.tipo !== 'cartao_credito' || tipoValor !== 'despesa') return null;
        return (
          <div>
            <label className="label">Parcelas</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="1"
                max="60"
                className="input w-24"
                value={parcelas}
                onChange={e => setParcelas(e.target.value)}
              />
              <div className="flex flex-wrap gap-1">
                {[1, 2, 3, 6, 10, 12].map(n => (
                  <button key={n} type="button" onClick={() => setParcelas(String(n))}
                    className={`text-xs px-2 py-1.5 rounded-lg border transition-colors ${
                      parseInt(parcelas) === n ? 'border-primary/40 text-[#131316]' : 'bg-zinc-200 dark:bg-[#18181B] border-zinc-300 dark:border-white/10 text-zinc-600 dark:text-[#B8B8B8] hover:text-zinc-800 dark:hover:text-white'
                    }`}
                    style={parseInt(parcelas) === n ? { background: 'rgb(var(--cor-primaria))' } : {}}>
                    {n}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Mês da fatura (editável) + projeção de parcelas */}
      {(() => {
        const metodo = metodos.find(m => m.id === metodoId);
        if (!metodo || metodo.tipo !== 'cartao_credito') return null;
        const df = dataFaturaEfetiva();
        const nomesMeses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
        const n = tipoValor === 'despesa' ? Math.max(1, Math.min(parseInt(parcelas) || 1, 60)) : 1;
        const valorNum = parseFloat(valor.replace(',', '.'));
        const valorParcela = !isNaN(valorNum) && valorNum > 0 ? valorNum / n : 0;
        const [yf, mof] = addMonthsISO(df, n - 1).split('-');

        return (
          <div className="text-xs text-zinc-500 dark:text-[#B8B8B8] bg-zinc-200/50 dark:bg-white/5 rounded-lg px-3 py-2 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span>📅 {n > 1 ? '1ª parcela na fatura de' : 'Cai na fatura de'}</span>
              <DateField
                mode="month"
                value={df.slice(0, 7)}
                onChange={setMesFatura}
                className="px-2 py-1 rounded-md bg-white dark:bg-white/10 border border-zinc-300 dark:border-white/15 text-zinc-700 dark:text-white font-semibold"
              />
              {metodo.dia_vencimento ? <span>· Venc. dia {metodo.dia_vencimento}</span> : null}
            </div>
            {n > 1 && (
              <p>
                💳 <strong className="text-zinc-700 dark:text-white">{n}x</strong>
                {valorParcela > 0 && <> de <strong className="text-zinc-700 dark:text-white">{valorParcela.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></>}
                {' '}— até <strong className="text-zinc-700 dark:text-white">{nomesMeses[parseInt(mof)-1]}/{yf}</strong>
              </p>
            )}
          </div>
        );
      })()}

      {erro && (
        <p className="text-sm text-rose-600 dark:text-rose-400 bg-rose-400/10 rounded-xl px-3 py-2">{erro}</p>
      )}

      <button
        type="submit"
        disabled={salvando}
        className="btn-primary w-full py-3 flex items-center justify-center gap-2"
      >
        {salvando && <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
        {salvando ? 'Salvando...' : editando ? 'Salvar Alterações' : 'Lançar Transação'}
      </button>
    </form>
  );
}
