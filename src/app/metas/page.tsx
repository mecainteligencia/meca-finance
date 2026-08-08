'use client';

import { useState, useEffect } from 'react';
import { Plus, X, Check, Loader2 } from 'lucide-react';
import AppLayout from '@/components/Layout/AppLayout';
import BudgetProgress, { type GastoItem } from '@/components/Metas/BudgetProgress';
import MonthSelector from '@/components/Dashboard/MonthSelector';
import { supabase } from '@/lib/supabase';
import { mesAtual, mesCompetencia } from '@/lib/dateUtils';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';
import type { Categoria, FiltroMes } from '@/types';
import { confirmar } from '@/components/ui/confirmar';

export default function MetasPage() {
  const [filtro, setFiltro] = useState<FiltroMes>(mesAtual);
  const mostrarEmojis = useMostrarEmojis();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [gastos, setGastos] = useState<Record<string, number>>({});
  const [itens, setItens] = useState<Record<string, GastoItem[]>>({});
  const [gastosAnterior, setGastosAnterior] = useState<Record<string, number>>({});
  const [mediaReal, setMediaReal] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [formCatId, setFormCatId] = useState('');
  const [formCatBusca, setFormCatBusca] = useState('');
  const [formValor, setFormValor] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { carregarCategorias(); }, []);
  useEffect(() => { if (categorias.length > 0) carregarGastos(); }, [filtro, categorias]);

  async function carregarCategorias() {
    const { data } = await supabase.from('categorias').select('*').order('nome');
    setCategorias((data ?? []) as Categoria[]);
  }

  async function carregarGastos() {
    setLoading(true);
    // Metas usam regime de competência (mês do gasto), não de caixa (mês da fatura):
    // a meta serve para frear o gasto enquanto ele acontece. As demais telas seguem em caixa.
    const alvo = `${filtro.ano}-${String(filtro.mes).padStart(2, '0')}`;
    const ant = new Date(filtro.ano, filtro.mes - 2, 1);
    const anterior = `${ant.getFullYear()}-${String(ant.getMonth() + 1).padStart(2, '0')}`;
    const fim = `${alvo}-${new Date(filtro.ano, filtro.mes, 0).getDate()}`;
    // Uma compra em até 60x pode competir no mês anterior, então a janela recua 60 meses.
    const inicioJanela = new Date(filtro.ano, filtro.mes - 61, 1);
    const desde = `${inicioJanela.getFullYear()}-${String(inicioJanela.getMonth() + 1).padStart(2, '0')}-01`;

    // Uma query cobre os dois meses; a separação sai do mês de competência.
    const { data } = await supabase
      .from('transacoes')
      .select('categoria_id, valor, descricao, data_transacao, parcela_num')
      .gte('data_transacao', desde)
      .lte('data_transacao', fim)
      .lt('valor', 0)
      .order('valor') // mais negativo primeiro = maior gasto no topo
      .limit(5000);   // acima do teto padrão de 1000, que truncaria em silêncio

    // Os 3 meses completos antes do alvo: base para dizer se a meta é realista.
    const mesesMedia = [1, 2, 3].map(i => {
      const d = new Date(filtro.ano, filtro.mes - 1 - i, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });

    const mapa: Record<string, number> = {};
    const lista: Record<string, GastoItem[]> = {};
    const mapaAnt: Record<string, number> = {};
    // Soma e em quantos meses houve gasto — dividir sempre por 3 subestimaria
    // categorias com histórico mais curto e o alerta nunca dispararia.
    const somaMedia: Record<string, number> = {};
    const mesesComGasto: Record<string, Set<string>> = {};
    for (const t of data ?? []) {
      const mes = mesCompetencia(t.data_transacao, t.parcela_num);
      if (mes === alvo) {
        mapa[t.categoria_id] = (mapa[t.categoria_id] ?? 0) + Math.abs(t.valor);
        (lista[t.categoria_id] ??= []).push(t);
      } else if (mes === anterior) {
        mapaAnt[t.categoria_id] = (mapaAnt[t.categoria_id] ?? 0) + Math.abs(t.valor);
      }
      if (mesesMedia.includes(mes)) {
        somaMedia[t.categoria_id] = (somaMedia[t.categoria_id] ?? 0) + Math.abs(t.valor);
        (mesesComGasto[t.categoria_id] ??= new Set()).add(mes);
      }
    }
    setGastos(mapa);
    setItens(lista);
    setGastosAnterior(mapaAnt);
    setMediaReal(Object.fromEntries(
      Object.entries(somaMedia).map(([id, soma]) => [id, soma / (mesesComGasto[id]?.size || 1)]),
    ));
    setLoading(false);
  }

  function abrirNovo() {
    setFormCatId('');
    setFormCatBusca('');
    setFormValor('');
    setEditandoId('novo');
  }

  function abrirEdicao(cat: Categoria) {
    setFormCatId(cat.id);
    setFormValor(cat.limite_orcamento.toString());
    setEditandoId(cat.id);
  }

  function cancelar() {
    setEditandoId(null);
    setFormCatId('');
    setFormCatBusca('');
    setFormValor('');
  }

  async function salvar() {
    const id = editandoId === 'novo' ? formCatId : editandoId;
    if (!id || !formValor) return;
    setSalvando(true);
    await supabase
      .from('categorias')
      .update({ limite_orcamento: parseFloat(formValor.replace(',', '.')) })
      .eq('id', id);
    await carregarCategorias();
    setSalvando(false);
    cancelar();
  }

  async function excluir(cat: Categoria) {
    if (!await confirmar(`Remover a meta de "${cat.nome}"?`)) return;
    await supabase.from('categorias').update({ limite_orcamento: 0 }).eq('id', cat.id);
    await carregarCategorias();
  }

  const semMeta = categorias.filter(c => !(c.limite_orcamento > 0));
  const catEditando = categorias.find(c => c.id === editandoId);

  return (
    <AppLayout>
      <div className="flex flex-col gap-6 p-5 lg:p-8 max-w-5xl w-full mx-auto">
        <div className="flex items-center justify-end gap-2 flex-wrap">
          <MonthSelector filtro={filtro} onChange={setFiltro} />
          {editandoId !== 'novo' && semMeta.length > 0 && (
            <button onClick={abrirNovo} className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm whitespace-nowrap">
              <Plus size={14} /> Nova Meta
            </button>
          )}
        </div>

        {/* Form nova meta */}
        {editandoId === 'novo' && (
          <div className="card p-5 border border-[#B5ED7A]/20 dark:bg-[#B5ED7A]/5 space-y-4 animate-slide-up">
            <p className="text-sm font-semibold text-zinc-700 dark:text-[#B8B8B8]">Nova meta de orçamento</p>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="label">Categoria</label>
                {/* datalist = busca por nome de graça, sem combobox custom */}
                <input
                  className="input" list="cats-sem-meta" placeholder="Digite para buscar..."
                  value={formCatBusca}
                  onChange={e => {
                    const v = e.target.value.trim().toLowerCase();
                    setFormCatBusca(e.target.value);
                    // Casa pelo rótulo (com emoji, como vem do datalist) e também pelo
                    // nome puro, senão quem digita "Gasolina" na mão nunca seleciona nada.
                    setFormCatId(semMeta.find(c =>
                      rotuloCategoria(c, mostrarEmojis).trim().toLowerCase() === v
                      || c.nome.trim().toLowerCase() === v,
                    )?.id ?? '');
                  }}
                />
                <datalist id="cats-sem-meta">
                  {semMeta.map(c => (
                    <option key={c.id} value={rotuloCategoria(c, mostrarEmojis)} />
                  ))}
                </datalist>
              </div>
              <div className="flex-1">
                <label className="label">Limite mensal (R$)</label>
                <input
                  type="number" step="0.01" min="0" className="input"
                  placeholder="0,00" value={formValor}
                  onChange={e => setFormValor(e.target.value)}
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={cancelar} className="btn-ghost flex items-center gap-1.5 border border-zinc-200 py-2">
                <X size={14} /> Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={salvando || !formCatId || !formValor}
                className="btn-primary flex items-center gap-1.5 py-2"
              >
                {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
              </button>
            </div>
          </div>
        )}

        {/* Form edição */}
        {editandoId && editandoId !== 'novo' && catEditando && (
          <div className="card p-5 border border-[#B5ED7A]/20 dark:bg-[#B5ED7A]/5 space-y-4 animate-slide-up">
            <p className="text-sm font-semibold text-zinc-700 dark:text-[#B8B8B8]">
              Editar meta — {catEditando.nome}
            </p>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="label">Limite mensal (R$)</label>
                <input
                  type="number" step="0.01" min="0" className="input"
                  placeholder="0,00" value={formValor}
                  onChange={e => setFormValor(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={cancelar} className="btn-ghost flex items-center gap-1.5 border border-zinc-200 py-2">
                <X size={14} /> Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={salvando || !formValor}
                className="btn-primary flex items-center gap-1.5 py-2"
              >
                {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-28 bg-zinc-200 rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : (
          <BudgetProgress
            categorias={categorias}
            gastos={gastos}
            gastosAnterior={gastosAnterior}
            mediaReal={mediaReal}
            itens={itens}
            onEditar={abrirEdicao}
            onExcluir={excluir}
          />
        )}
      </div>
    </AppLayout>
  );
}
