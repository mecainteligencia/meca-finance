'use client';

import { useState, useEffect, useCallback } from 'react';
import { ShoppingCart, Plus } from 'lucide-react';
import AppLayout from '@/components/Layout/AppLayout';
import SeletorMesCompacto from '@/components/Compras/SeletorMesCompacto';
import ListaProdutos from '@/components/Compras/ListaProdutos';
import HistoricoProduto from '@/components/Compras/HistoricoProduto';
import RegistrarCompraModal from '@/components/Compras/RegistrarCompraModal';
import {
  listarProdutos,
  adicionarProduto,
  toggleComprar,
  renomearProduto,
  inativarProduto,
  ultimoValorPorProduto,
  totalMensal,
  listarListas,
  criarLista,
  excluirLista,
  definirListasDoProduto,
  incluirProdutoNaLista,
} from '@/lib/compras';
import { mesAtual, formatarMoeda } from '@/lib/dateUtils';
import type { ComprasProduto, ComprasLista, UltimoValor, FiltroMes } from '@/types';
import { confirmar } from '@/components/ui/confirmar';

export default function ComprasPage() {
  const [produtos, setProdutos] = useState<ComprasProduto[]>([]);
  const [listas, setListas] = useState<ComprasLista[]>([]);
  const [ultimoValores, setUltimoValores] = useState<Record<string, UltimoValor>>({});
  const [filtro, setFiltro] = useState<FiltroMes>(mesAtual);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [modalAberto, setModalAberto] = useState(false);
  const [historico, setHistorico] = useState<ComprasProduto | null>(null);

  const carregarLista = useCallback(async () => {
    const [prods, valores, ls] = await Promise.all([listarProdutos(), ultimoValorPorProduto(), listarListas()]);
    setProdutos(prods);
    setUltimoValores(valores);
    setListas(ls);
  }, []);

  const carregarTotal = useCallback(async () => {
    setTotal(await totalMensal(filtro.ano, filtro.mes));
  }, [filtro]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await carregarLista();
      setLoading(false);
    })();
  }, [carregarLista]);

  useEffect(() => { carregarTotal(); }, [carregarTotal]);

  async function handleAdicionar(nome: string, listaIds: string[]): Promise<ComprasProduto> {
    // Nome repetido devolve o produto existente: incluir (não substituir) para
    // não derrubar as outras listas em que ele já aparece.
    const produto = await adicionarProduto(nome);
    await Promise.all(listaIds.map(id => incluirProdutoNaLista(produto.id, id)));
    await carregarLista();
    return produto;
  }

  function handleToggle(id: string, precisa: boolean) {
    // Atualização otimista.
    setProdutos((prev) => prev.map((p) => (p.id === id ? { ...p, precisa_comprar: precisa } : p)));
    toggleComprar(id, precisa);
  }

  async function handleSalvarProduto(id: string, nome: string, listaIds: string[]) {
    // Em série, não em paralelo: se o nome for recusado (índice único), nada de
    // salvar as listas e deixar metade da edição aplicada.
    try {
      await renomearProduto(id, nome);
      await definirListasDoProduto(id, listaIds);
    } finally {
      await carregarLista();
    }
  }

  async function handleCriarLista(nome: string) {
    await criarLista(nome);
    await carregarLista();
  }

  async function handleExcluirLista(id: string) {
    const lista = listas.find((l) => l.id === id);
    if (!await confirmar(`Excluir a lista "${lista?.nome}"? Os produtos continuam na lista base.`)) return;
    await excluirLista(id);
    await carregarLista();
  }

  async function handleRemover(id: string) {
    if (!await confirmar('Remover este produto da lista? O histórico de compras é preservado.')) return;
    await inativarProduto(id);
    await carregarLista();
  }

  async function handleSalvo() {
    setModalAberto(false);
    await Promise.all([carregarLista(), carregarTotal()]);
  }

  return (
    <AppLayout>
      <div className="flex flex-col gap-5 p-5 lg:p-8 w-full min-w-0">
        {/* Toolbar */}
        <div className="flex items-center justify-end gap-2">
          <button onClick={() => setModalAberto(true)} className="btn-primary flex items-center gap-1.5 py-1.5 px-3.5 text-sm">
            <Plus size={14} />
            <span className="hidden sm:inline">Registrar compra</span>
            <span className="sm:hidden">Registrar</span>
          </button>
        </div>

        {/* Total do mês */}
        <div className="card p-5 flex items-center gap-4">
          <span className="p-3 rounded-2xl bg-[#B5ED7A]/15 text-[#5a8a2a] dark:text-[#B5ED7A] shrink-0">
            <ShoppingCart size={22} />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-zinc-500 dark:text-[#888]">Gasto em supermercado no mês</p>
            <p className="text-2xl font-display font-bold text-zinc-900 dark:text-white tabular-nums">
              {formatarMoeda(total)}
            </p>
          </div>
          <div className="ml-auto shrink-0">
            <SeletorMesCompacto filtro={filtro} onChange={setFiltro} />
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <div className="card p-5 space-y-2">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-[52px] rounded-2xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : (
          <ListaProdutos
            produtos={produtos}
            listas={listas}
            ultimoValores={ultimoValores}
            onAdicionar={handleAdicionar}
            onToggle={handleToggle}
            onSalvarProduto={handleSalvarProduto}
            onRemover={handleRemover}
            onVerHistorico={setHistorico}
            onCriarLista={handleCriarLista}
            onExcluirLista={handleExcluirLista}
          />
        )}
      </div>

      {modalAberto && (
        <RegistrarCompraModal
          produtos={produtos}
          onClose={() => setModalAberto(false)}
          onSalvo={handleSalvo}
        />
      )}

      {historico && (
        <HistoricoProduto
          produtoId={historico.id}
          produtoNome={historico.nome}
          onClose={() => setHistorico(null)}
        />
      )}
    </AppLayout>
  );
}
