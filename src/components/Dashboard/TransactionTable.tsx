'use client';

import { useState, useMemo, useEffect } from 'react';
import { Trash2, Pencil, ArrowDownLeft, ArrowUpRight, ListFilter, X, CreditCard, Wallet, ArrowUp, ArrowDown, ArrowUpDown, Sparkles, Search, Loader2, FolderInput } from 'lucide-react';
import { formatarMoeda, formatarData } from '@/lib/dateUtils';
import { apiFetch } from '@/lib/api-fetch';
import { useMembros } from '@/lib/membros';
import Dropdown from '@/components/ui/Dropdown';
import { confirmar } from '@/components/ui/confirmar';
import type { Transacao, Categoria } from '@/types';
import type { FiltroBusca } from '@/app/api/buscar-filtro/route';

type FiltroTipo = 'todos' | 'saidas' | 'entradas';
type SortCol = 'data' | 'descricao' | 'quem' | 'categoria' | 'pagamento' | 'valor';
type Sort = { col: SortCol; dir: 'asc' | 'desc' } | null;

interface Props {
  transacoes: Transacao[];
  loading?: boolean;
  onDelete?: (t: Transacao) => void;
  onEdit?: (t: Transacao) => void;
  /** Categoria pré-selecionada no filtro (vem do clique na Visão Anual). */
  catInicial?: { id: string; nome: string } | null;
  /** Todas as categorias — destino possível da troca em massa. */
  categorias?: Categoria[];
  /** Sem isso a troca em massa não aparece. */
  onMoverCategoria?: (ids: string[], categoriaId: string) => Promise<void>;
}

function isPagamentoFatura(t: Transacao) {
  return t.valor > 0 && t.descricao.toLowerCase().includes('pagamento de fatura');
}

const SORT_GET: Record<SortCol, (t: Transacao) => string | number> = {
  data: t => t.data_transacao,
  descricao: t => t.descricao.toLowerCase(),
  quem: t => t.criado_por,
  categoria: t => t.categorias?.nome.toLowerCase() ?? '',
  pagamento: t => t.metodos_pagamento?.nome.toLowerCase() ?? '',
  valor: t => t.valor,
};

export default function TransactionTable({ transacoes, loading, onDelete, onEdit, catInicial, categorias, onMoverCategoria }: Props) {
  const [movendo, setMovendo] = useState(false);
  const [erroMover, setErroMover] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todos');
  const [filtroCatId, setFiltroCatId] = useState<string>(catInicial?.id ?? '');
  // A tabela nem sempre remonta ao mudar de aba; sem isso o filtro poderia continuar
  // ativo com o dropdown mostrando "Todas as categorias".
  useEffect(() => { setFiltroCatId(catInicial?.id ?? ''); }, [catInicial]);
  const [filtroMetodoId, setFiltroMetodoId] = useState<string>('');
  const [filtroForma, setFiltroForma] = useState<string>('');
  const [sort, setSort] = useState<Sort>(null);

  // Busca em linguagem natural: a IA devolve um filtro, a tabela aplica.
  const [buscaTexto, setBuscaTexto] = useState('');
  const [buscaIA, setBuscaIA] = useState<FiltroBusca | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState('');
  const membros = useMembros();

  async function buscarComIA() {
    const pergunta = buscaTexto.trim();
    if (!pergunta || buscando) return;
    setBuscando(true);
    setErroBusca('');
    try {
      const res = await apiFetch('/api/buscar-filtro', {
        method: 'POST',
        body: JSON.stringify({
          pergunta,
          categorias: categoriasPresentes.map(([id, nome]) => ({ id, nome })),
          metodos: metodosPresentes.map(([id, nome]) => ({ id, nome })),
          membros: [...membros],
        }),
      });
      const data = await res.json();
      // Sem chave de IA (503), a busca vira texto simples na descrição.
      if (res.status === 503) setBuscaIA({ descricaoContem: pergunta });
      else if (!res.ok) setErroBusca(data.error ?? 'Não consegui interpretar a busca.');
      else setBuscaIA(data.filtro as FiltroBusca);
    } catch {
      setErroBusca('Erro de conexão.');
    }
    setBuscando(false);
  }

  function toggleSort(col: SortCol) {
    setSort(prev => prev?.col === col
      ? (prev.dir === 'asc' ? { col, dir: 'desc' } : null)
      : { col, dir: 'asc' });
  }

  // Categorias e métodos presentes nas transações (para os filtros)
  const categoriasPresentes = useMemo(() => {
    const map = new Map<string, string>();
    // A escolhida na Visão Anual entra mesmo sem gasto no mês, senão o filtro
    // ficaria ativo com o dropdown mostrando "Todas as categorias".
    if (catInicial) map.set(catInicial.id, catInicial.nome);
    for (const t of transacoes) {
      if (t.categorias) map.set(t.categorias.id ?? t.categoria_id, t.categorias.nome);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [transacoes, catInicial]);

  const metodosPresentes = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of transacoes) {
      if (t.metodos_pagamento) map.set(t.metodos_pagamento.id ?? t.metodo_pagamento_id, t.metodos_pagamento.nome);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [transacoes]);

  const filtradas = useMemo(() => {
    const lista = transacoes.filter(t => {
      const fatPag = isPagamentoFatura(t);
      if (filtroTipo === 'saidas' && (t.valor >= 0 || fatPag)) return false;
      if (filtroTipo === 'entradas' && (t.valor < 0 || fatPag)) return false;
      if (filtroCatId && t.categoria_id !== filtroCatId) return false;
      if (filtroMetodoId && t.metodo_pagamento_id !== filtroMetodoId) return false;
      if (filtroForma && t.metodos_pagamento?.tipo !== filtroForma) return false;
      if (buscaIA) {
        const abs = Math.abs(t.valor);
        if (buscaIA.tipo === 'saidas' && (t.valor >= 0 || fatPag)) return false;
        if (buscaIA.tipo === 'entradas' && (t.valor < 0 || fatPag)) return false;
        if (buscaIA.categoria_id && t.categoria_id !== buscaIA.categoria_id) return false;
        if (buscaIA.metodo_pagamento_id && t.metodo_pagamento_id !== buscaIA.metodo_pagamento_id) return false;
        if (buscaIA.forma && t.metodos_pagamento?.tipo !== buscaIA.forma) return false;
        if (buscaIA.criado_por && t.criado_por !== buscaIA.criado_por) return false;
        if (buscaIA.valorMin != null && abs < buscaIA.valorMin) return false;
        if (buscaIA.valorMax != null && abs > buscaIA.valorMax) return false;
        if (buscaIA.descricaoContem
          && !t.descricao.toLowerCase().includes(buscaIA.descricaoContem.toLowerCase())) return false;
      }
      return true;
    });
    if (!sort) return lista;
    const get = SORT_GET[sort.col];
    const mult = sort.dir === 'asc' ? 1 : -1;
    return [...lista].sort((a, b) => {
      const va = get(a), vb = get(b);
      const cmp = typeof va === 'number' && typeof vb === 'number'
        ? va - vb
        : String(va).localeCompare(String(vb));
      return cmp * mult;
    });
  }, [transacoes, filtroTipo, filtroCatId, filtroMetodoId, filtroForma, buscaIA, sort]);

  const temFiltro = filtroTipo !== 'todos' || !!filtroCatId || !!filtroMetodoId || !!filtroForma || !!buscaIA;

  // "Saídas" sozinho é o mês inteiro de despesas: largo demais para troca em massa.
  // A troca só aparece com um filtro que realmente recorta um subconjunto.
  const filtroSeletivo = !!filtroCatId || !!filtroMetodoId || !!filtroForma || !!buscaIA;

  // Categoria é coisa de despesa: receita guarda categoria_id nulo (ver TransactionForm).
  const moviveis = filtradas.filter(t => t.valor < 0 && !isPagamentoFatura(t));

  /** Troca a categoria de tudo que está filtrado. O filtro É a seleção. */
  async function moverFiltradas(categoriaId: string) {
    const alvo = categorias?.find(c => c.id === categoriaId);
    if (!alvo || !onMoverCategoria || movendo || !moviveis.length) return;
    const n = moviveis.length;
    if (!await confirmar(`Mover ${n} despesa${n > 1 ? 's' : ''} para "${alvo.nome}"?`)) return;
    setMovendo(true);
    setErroMover('');
    try {
      await onMoverCategoria(moviveis.map(t => t.id), categoriaId);
    } catch {
      setErroMover('Não consegui mover. Recarregue a página e tente de novo.');
    }
    setMovendo(false);
  }

  function limparFiltros() {
    setFiltroTipo('todos');
    setFiltroCatId('');
    setFiltroMetodoId('');
    setFiltroForma('');
    setBuscaIA(null);
    setBuscaTexto('');
    setErroBusca('');
  }

  function Th({ col, label, className = '', right = false }: { col: SortCol; label: string; className?: string; right?: boolean }) {
    const ativo = sort?.col === col;
    return (
      <th className={`pb-3 px-2 font-medium ${className}`}>
        <button
          onClick={() => toggleSort(col)}
          className={`group/th flex w-full items-center gap-1 uppercase tracking-wider transition-colors hover:text-zinc-800 dark:hover:text-zinc-200 ${
            right ? 'justify-end' : ''
          } ${ativo ? 'text-zinc-800 dark:text-zinc-200' : ''}`}
          title="Ordenar"
        >
          {label}
          {ativo
            ? (sort!.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)
            : <ArrowUpDown size={11} className="opacity-0 group-hover/th:opacity-50 transition-opacity" />}
        </button>
      </th>
    );
  }

  if (loading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-14 bg-zinc-200 dark:bg-white/5 rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Busca em linguagem natural — filtra o que já está carregado (o mês atual) */}
      <div className="space-y-1.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Sparkles size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-primary" />
            <input
              value={buscaTexto}
              onChange={e => setBuscaTexto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') buscarComIA(); }}
              placeholder="Buscar neste mês: “restaurante no cartão acima de 100”"
              className="w-full text-sm pl-8 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-white/10 dark:bg-[#18181B] dark:text-white outline-none focus:border-primary/50 transition-colors"
            />
          </div>
          <button
            onClick={buscarComIA}
            disabled={!buscaTexto.trim() || buscando}
            className="flex items-center justify-center w-9 rounded-xl text-[#131316] disabled:opacity-40 shrink-0"
            style={{ background: 'rgb(var(--cor-primaria))' }}
          >
            {buscando ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          </button>
        </div>
        {erroBusca && <p className="text-xs text-rose-600 dark:text-rose-400">{erroBusca}</p>}
        {buscaIA && (
          <p className="text-xs text-zinc-500 dark:text-[#888]">
            {filtradas.length} resultado{filtradas.length !== 1 ? 's' : ''} ·{' '}
            <button onClick={limparFiltros} className="underline hover:text-zinc-800 dark:hover:text-white">
              limpar busca
            </button>
          </p>
        )}
      </div>

      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Tipo */}
        <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-white/5 rounded-xl border border-zinc-200 dark:border-white/5">
          {([
            { id: 'todos',    label: 'Todos' },
            { id: 'saidas',   label: 'Saídas',  icon: <ArrowDownLeft size={12} /> },
            { id: 'entradas', label: 'Entradas', icon: <ArrowUpRight size={12} /> },
          ] as { id: FiltroTipo; label: string; icon?: React.ReactNode }[]).map(op => (
            <button
              key={op.id}
              onClick={() => setFiltroTipo(op.id)}
              className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                filtroTipo === op.id
                  ? 'bg-white dark:bg-[#131316] text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-[#888] hover:text-zinc-800 dark:hover:text-white'
              }`}
            >
              {op.icon}{op.label}
            </button>
          ))}
        </div>

        {/* Categoria */}
        {categoriasPresentes.length > 0 && (
          <Dropdown
            value={filtroCatId}
            onChange={setFiltroCatId}
            options={categoriasPresentes.map(([id, nome]) => ({ value: id, label: nome }))}
            placeholder="Todas as categorias"
            icon={<ListFilter size={13} className="text-zinc-400 dark:text-zinc-500" />}
          />
        )}

        {/* Método de pagamento */}
        {metodosPresentes.length > 0 && (
          <Dropdown
            value={filtroMetodoId}
            onChange={setFiltroMetodoId}
            options={metodosPresentes.map(([id, nome]) => ({ value: id, label: nome }))}
            placeholder="Todos os métodos"
            icon={<CreditCard size={13} className="text-zinc-400 dark:text-zinc-500" />}
          />
        )}

        {/* Forma de pagamento */}
        <Dropdown
          value={filtroForma}
          onChange={setFiltroForma}
          options={[
            { value: 'a_vista', label: 'À vista' },
            { value: 'cartao_credito', label: 'Cartão de crédito' },
          ]}
          placeholder="Todas as formas"
          icon={<Wallet size={13} className="text-zinc-400 dark:text-zinc-500" />}
        />

        {/* Limpar filtros */}
        {temFiltro && (
          <button
            onClick={limparFiltros}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 border border-zinc-200 dark:border-white/5 hover:border-zinc-300 dark:hover:border-white/15 transition-all"
          >
            <X size={11} /> Limpar
          </button>
        )}

        {/* Contador */}
        <span className="ml-auto text-xs text-zinc-400 dark:text-[#888] tabular-nums">
          {filtradas.length} de {transacoes.length}
        </span>
      </div>

      {/* Troca de categoria em massa — só com filtro ativo, senão pegaria o mês inteiro */}
      {filtroSeletivo && moviveis.length > 0 && (categorias?.length ?? 0) > 0 && onMoverCategoria && (
        <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.02]">
          <span className="text-xs text-zinc-500 dark:text-[#888]">
            {movendo
              ? 'Movendo...'
              : <>As <b className="text-zinc-700 dark:text-white tabular-nums">{moviveis.length}</b> despesas filtradas →</>}
          </span>
          {movendo
            ? <Loader2 size={13} className="animate-spin text-primary" />
            : (
              <Dropdown
                value=""
                onChange={moverFiltradas}
                options={categorias!.map(c => ({ value: c.id, label: c.nome }))}
                placeholder="Mover para categoria..."
                icon={<FolderInput size={13} className="text-zinc-400 dark:text-zinc-500" />}
              />
            )}
          {erroMover && <span className="text-xs text-rose-600 dark:text-rose-400">{erroMover}</span>}
        </div>
      )}

      {/* Tabela */}
      {filtradas.length === 0 ? (
        <div className="text-center py-12 text-zinc-500">
          <p className="text-3xl mb-2">🔍</p>
          <p className="font-medium text-sm">Nenhuma transação com esse filtro</p>
          <button onClick={limparFiltros} className="text-xs text-primary mt-1 hover:underline">
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <>{Th({ col: "data", label: "Data" })}</>
                <>{Th({ col: "descricao", label: "Descrição" })}</>
                <>{Th({ col: "quem", label: "Quem", className: "hidden sm:table-cell" })}</>
                <>{Th({ col: "categoria", label: "Categoria", className: "hidden md:table-cell" })}</>
                <>{Th({ col: "pagamento", label: "Pagamento", className: "hidden lg:table-cell" })}</>
                <>{Th({ col: "valor", label: "Valor", className: "text-right", right: true })}</>
                <th className="pb-3 px-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/60 dark:divide-zinc-700/40">
              {filtradas.map(t => {
                const isFatPag = isPagamentoFatura(t);
                return (
                  <tr
                    key={t.id}
                    className="group transition-colors hover:bg-zinc-100/60 dark:hover:bg-zinc-800/30"
                  >
                    <td className="py-3 px-2 text-sm whitespace-nowrap text-zinc-600 dark:text-zinc-300">
                      {formatarData(t.data_transacao)}
                    </td>

                    <td className="py-3 px-2">
                      <p className="text-sm font-medium max-w-[200px] truncate text-zinc-900 dark:text-zinc-100"
                        title={t.descricao}>
                        {t.descricao}
                      </p>
                      {t.parcela_total && t.parcela_total > 1 && (
                        <span className="text-[10px] text-primary bg-primary/10 px-1.5 rounded border border-primary/20">
                          {t.parcela_num}/{t.parcela_total}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-2 hidden sm:table-cell">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700/60 text-zinc-600 dark:text-zinc-300">
                        {t.criado_por}
                      </span>
                    </td>

                    <td className="py-3 px-2 hidden md:table-cell">
                      {t.categorias ? (
                        <span
                          className="badge text-xs font-medium"
                          style={{
                            backgroundColor: `${t.categorias.cor_hex}20`,
                            color: t.categorias.cor_hex,
                            border: '1px solid',
                            borderColor: `${t.categorias.cor_hex}30`,
                          }}
                        >
                          {t.categorias.nome}
                        </span>
                      ) : (
                        <span className="text-zinc-400 text-xs">—</span>
                      )}
                    </td>

                    <td className="py-3 px-2 hidden lg:table-cell">
                      <span className="text-xs text-zinc-600 dark:text-zinc-300">
                        {t.metodos_pagamento?.nome ?? '—'}
                      </span>
                    </td>

                    <td className="py-3 px-2 text-right">
                      <span className={`text-sm font-semibold tabular-nums ${
                        isFatPag ? 'text-zinc-400 dark:text-zinc-500' :
                        t.valor >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-100'
                      }`}>
                        {!isFatPag && t.valor >= 0 ? '+' : ''}{formatarMoeda(t.valor)}
                      </span>
                    </td>

                    <td className="py-3 px-2">
                      <div className="flex gap-0.5 lg:opacity-0 lg:group-hover:opacity-100 transition-all">
                        {onEdit && (
                          <button
                            onClick={() => onEdit(t)}
                            className="p-1.5 rounded-lg hover:bg-primary/15 text-zinc-400 dark:text-zinc-500 hover:text-primary transition-colors"
                            title="Editar transação"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {onDelete && (
                          <button
                            onClick={() => onDelete(t)}
                            className="p-1.5 rounded-lg hover:bg-rose-500/20 dark:hover:bg-rose-500/15 text-zinc-400 dark:text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                            title="Excluir transação"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
