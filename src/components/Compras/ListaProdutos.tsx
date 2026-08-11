'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Check, Pencil, Trash2, History, ChevronDown, ChevronRight,
  ShoppingBasket, X, Tags,
} from 'lucide-react';
import { formatarMoeda, formatarData } from '@/lib/dateUtils';
import type { ComprasProduto, ComprasLista, UltimoValor } from '@/types';

// ── Linha de produto ─────────────────────────────────────────────────────────
interface LinhaProps {
  produto: ComprasProduto;
  ultimo?: UltimoValor;
  listas: ComprasLista[];
  onToggle: (id: string, precisa: boolean) => void;
  onSalvar: (id: string, nome: string, listaIds: string[]) => Promise<void>;
  onRemover: (id: string) => void;
  onVerHistorico: (produto: ComprasProduto) => void;
}

/**
 * Componente de módulo, não função declarada dentro do pai: assim o React
 * mantém a identidade da linha entre renders e o input de edição não perde
 * o foco a cada tecla.
 */
function LinhaProduto({ produto, ultimo, listas, onToggle, onSalvar, onRemover, onVerHistorico }: LinhaProps) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(produto.nome);
  const [marcadas, setMarcadas] = useState<string[]>(produto.listas ?? []);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  function abrirEdicao() {
    setNome(produto.nome);
    setMarcadas(produto.listas ?? []);
    setErro('');
    setEditando(true);
  }

  async function salvar() {
    const limpo = nome.trim();
    if (!limpo || salvando) return;
    setSalvando(true);
    setErro('');
    try {
      await onSalvar(produto.id, limpo, marcadas);
      setEditando(false);
    } catch (e) {
      // Sem isto a promessa rejeitada morria no console: a linha continuava em
      // edição e o nome voltava ao antigo sem dizer por quê.
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  }

  const doProduto = listas.filter((l) => (produto.listas ?? []).includes(l.id));

  if (editando) {
    return (
      <div className="rounded-2xl border border-[#B5ED7A]/30 bg-[#B5ED7A]/[0.06] px-3 py-3 space-y-3">
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') salvar();
              if (e.key === 'Escape') setEditando(false);
            }}
            className="input flex-1 py-1.5"
          />
          <button onClick={salvar} disabled={salvando || !nome.trim()} className="btn-primary py-1.5 px-3 disabled:opacity-40">
            <Check size={15} />
          </button>
          <button
            onClick={() => setEditando(false)}
            className="btn-ghost py-1.5 px-3 rounded-xl border border-zinc-200 dark:border-white/10 text-zinc-500"
          >
            <X size={15} />
          </button>
        </div>

        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-[#888] mb-1.5">
            <Tags size={12} /> Aparece nas listas
          </p>
          {listas.length === 0 ? (
            <p className="text-xs text-zinc-400 dark:text-[#666]">
              Nenhuma lista criada ainda — crie uma acima para organizar os produtos.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {listas.map((l) => {
                const dentro = marcadas.includes(l.id);
                return (
                  <button
                    key={l.id}
                    onClick={() =>
                      setMarcadas((prev) => (dentro ? prev.filter((x) => x !== l.id) : [...prev, l.id]))
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      dentro
                        ? 'border-transparent text-[#131316]'
                        : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-[#888] hover:border-zinc-300 dark:hover:border-white/25'
                    }`}
                    style={dentro ? { backgroundColor: l.cor_hex } : undefined}
                  >
                    {dentro && <Check size={11} strokeWidth={3} />}
                    {l.nome}
                  </button>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-zinc-400 dark:text-[#666] mt-2">
            Um produto pode ficar em várias listas ao mesmo tempo.
          </p>
          {erro && <p className="text-xs text-rose-500 mt-2">{erro}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-100 dark:border-white/5 bg-zinc-50 dark:bg-white/[0.03] px-3 py-2.5">
      {/* Checkbox: marcado = precisa comprar (e o produto muda de painel) */}
      <button
        onClick={() => onToggle(produto.id, !produto.precisa_comprar)}
        aria-label={produto.precisa_comprar ? 'Tirar do carrinho' : 'Marcar para comprar'}
        className={`shrink-0 w-6 h-6 rounded-lg border flex items-center justify-center transition-colors
          ${produto.precisa_comprar
            ? 'bg-[#B5ED7A] border-[#B5ED7A] text-[#131316]'
            : 'border-zinc-300 dark:border-white/15 text-transparent hover:border-[#B5ED7A]'
          }`}
      >
        <Check size={14} strokeWidth={3} />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <p
            className={`text-sm truncate ${
              produto.precisa_comprar
                ? 'font-semibold text-zinc-900 dark:text-white'
                : 'text-zinc-600 dark:text-[#B8B8B8]'
            }`}
          >
            {produto.nome}
          </p>
          {doProduto.map((l) => (
            <span
              key={l.id}
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
              style={{ backgroundColor: `${l.cor_hex}26`, color: l.cor_hex }}
            >
              {l.nome}
            </span>
          ))}
        </div>
        {ultimo ? (
          <p className="text-[11px] text-zinc-400 dark:text-[#666] tabular-nums">
            {formatarMoeda(ultimo.valor)} · {formatarData(ultimo.data)}
            {/* Só destaca variação relevante — ruído de centavos não ajuda. */}
            {ultimo.variacao !== undefined && Math.abs(ultimo.variacao) >= 5 && (
              <span
                title={`Preço por unidade: ${formatarMoeda(ultimo.anterior!)} na compra anterior`}
                className={ultimo.variacao > 0
                  ? 'ml-1.5 text-rose-500 dark:text-rose-400'
                  : 'ml-1.5 text-emerald-600 dark:text-emerald-400'}>
                {ultimo.variacao > 0 ? '▲' : '▼'}{Math.abs(ultimo.variacao).toFixed(0)}% un.
              </span>
            )}
          </p>
        ) : (
          <p className="text-[11px] text-zinc-300 dark:text-[#444]">sem histórico</p>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          onClick={() => onVerHistorico(produto)}
          title="Histórico"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
        >
          <History size={15} />
        </button>
        <button
          onClick={abrirEdicao}
          title="Editar produto e listas"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
        >
          <Pencil size={15} />
        </button>
        <button
          onClick={() => onRemover(produto.id)}
          title="Remover da lista"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}

// ── Painel ───────────────────────────────────────────────────────────────────
interface Props {
  produtos: ComprasProduto[];
  listas: ComprasLista[];
  ultimoValores: Record<string, UltimoValor>;
  /** Devolve o produto gravado — pode ser um já existente, quando o nome se repete. */
  onAdicionar: (nome: string, listaIds: string[]) => Promise<ComprasProduto>;
  onToggle: (id: string, precisa: boolean) => void;
  onSalvarProduto: (id: string, nome: string, listaIds: string[]) => Promise<void>;
  onRemover: (id: string) => void;
  onVerHistorico: (produto: ComprasProduto) => void;
  onCriarLista: (nome: string) => Promise<void>;
  onExcluirLista: (id: string) => void;
}

export default function ListaProdutos({
  produtos,
  listas,
  ultimoValores,
  onAdicionar,
  onToggle,
  onSalvarProduto,
  onRemover,
  onVerHistorico,
  onCriarLista,
  onExcluirLista,
}: Props) {
  const [novo, setNovo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [listaAtiva, setListaAtiva] = useState('');
  const [novaLista, setNovaLista] = useState<string | null>(null);
  const [erroLista, setErroLista] = useState('');
  const [erroNovo, setErroNovo] = useState('');
  const [criandoLista, setCriandoLista] = useState(false);
  // O carrinho começa fechado: no dia a dia o que se mexe é o catálogo.
  const [carrinhoAberto, setCarrinhoAberto] = useState(false);

  // A lista filtrada sumiu (excluída aqui ou em outra sessão): volta para "Todos",
  // senão o catálogo fica vazio filtrando por um id que não existe mais. Reagir ao
  // sumiço em vez de limpar no clique é o que faz o "cancelar" do confirm valer.
  useEffect(() => {
    if (listaAtiva && !listas.some((l) => l.id === listaAtiva)) setListaAtiva('');
  }, [listas, listaAtiva]);

  // Um produto está OU no carrinho OU no catálogo — nunca nos dois.
  const carrinho = useMemo(
    () => produtos.filter((p) => p.precisa_comprar).sort((a, b) => a.nome.localeCompare(b.nome)),
    [produtos],
  );
  const base = useMemo(
    () =>
      produtos
        .filter((p) => !p.precisa_comprar && (!listaAtiva || (p.listas ?? []).includes(listaAtiva)))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [produtos, listaAtiva],
  );

  const contarNaLista = (listaId: string) => produtos.filter((p) => (p.listas ?? []).includes(listaId)).length;

  async function adicionar() {
    const nome = novo.trim();
    if (!nome || salvando) return;
    setSalvando(true);
    setErroNovo('');
    try {
      // Adicionando com uma lista aberta, o produto já entra nela.
      const produto = await onAdicionar(nome, listaAtiva ? [listaAtiva] : []);
      setNovo('');
      // Nome que já existe e está marcado devolve o produto do carrinho: sem abrir
      // o painel, o campo limpava e nada aparecia na tela — parecia que sumiu.
      if (produto.precisa_comprar) setCarrinhoAberto(true);
    } catch (e) {
      setErroNovo(e instanceof Error ? e.message : 'Não foi possível adicionar o produto.');
    } finally {
      setSalvando(false);
    }
  }

  async function confirmarNovaLista() {
    const nome = (novaLista ?? '').trim();
    if (!nome || criandoLista) { if (!nome) setNovaLista(null); return; }
    setCriandoLista(true);
    setErroLista('');
    try {
      await onCriarLista(nome);
      setNovaLista(null);
    } catch (e) {
      setErroLista(e instanceof Error ? e.message : 'Não foi possível criar a lista.');
    } finally {
      setCriandoLista(false);
    }
  }

  const linhaProps = { listas, onToggle, onSalvar: onSalvarProduto, onRemover, onVerHistorico };

  return (
    <div className="space-y-4">
      {/* ── Para comprar (carrinho) ── */}
      <div className="card p-0 overflow-hidden">
        <button
          onClick={() => setCarrinhoAberto((v) => !v)}
          className="w-full flex items-center gap-2.5 px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.02] transition-colors"
        >
          {carrinhoAberto ? <ChevronDown size={16} className="text-zinc-400" /> : <ChevronRight size={16} className="text-zinc-400" />}
          <ShoppingBasket size={17} className="text-[#5a8a2a] dark:text-[#B5ED7A]" />
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">Para comprar</h2>
          <span className="ml-auto text-xs font-semibold px-3 py-1 rounded-full bg-[#B5ED7A]/15 text-[#5a8a2a] dark:text-[#B5ED7A]">
            {carrinho.length}
          </span>
        </button>

        {carrinhoAberto && (
          <div className="px-5 pb-5">
            {carrinho.length === 0 ? (
              <p className="text-center py-6 text-sm text-zinc-400 dark:text-[#555]">
                Nada marcado. Marque produtos na lista base e eles vêm para cá.
              </p>
            ) : (
              <div className="space-y-1.5">
                {carrinho.map((p) => (
                  <LinhaProduto key={p.id} produto={p} ultimo={ultimoValores[p.id]} {...linhaProps} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Lista base (catálogo) ── */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">Lista base</h2>
          <span className="text-xs text-zinc-500 dark:text-[#B8B8B8] bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/5 px-3 py-1 rounded-full font-semibold">
            {base.length} produto{base.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Filtro por lista */}
        <div className="flex flex-wrap items-center gap-1.5 mb-4">
          <button
            onClick={() => setListaAtiva('')}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              listaAtiva === ''
                ? 'border-transparent bg-zinc-900 text-white dark:bg-white dark:text-[#131316]'
                : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-[#888] hover:border-zinc-300 dark:hover:border-white/25'
            }`}
          >
            Todos
          </button>

          {listas.map((l) => {
            const ativa = listaAtiva === l.id;
            return (
              // Borda, fundo e arredondamento ficam no container, não em cada
              // botão: dois botões com bordas próprias desalinham em altura e
              // deixam a emenda entre eles à mostra.
              <span
                key={l.id}
                className={`inline-flex items-center rounded-full border text-xs font-semibold transition-colors ${
                  ativa
                    ? 'border-transparent text-[#131316]'
                    : 'border-zinc-200 dark:border-white/10 text-zinc-500 dark:text-[#888] hover:border-zinc-300 dark:hover:border-white/25'
                }`}
                style={ativa ? { backgroundColor: l.cor_hex } : undefined}
              >
                <button
                  onClick={() => setListaAtiva(ativa ? '' : l.id)}
                  className={`py-1 pl-3 ${ativa ? 'pr-1.5' : 'pr-3'}`}
                >
                  {l.nome} <span className="opacity-60">{contarNaLista(l.id)}</span>
                </button>
                {ativa && (
                  <button
                    onClick={() => onExcluirLista(l.id)}
                    title="Excluir lista (os produtos continuam)"
                    className="py-1 pr-2.5 pl-0.5 opacity-45 hover:opacity-100 transition-opacity"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </span>
            );
          })}

          {novaLista === null ? (
            <button
              onClick={() => setNovaLista('')}
              className="flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border border-dashed border-zinc-300 dark:border-white/15 text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white hover:border-zinc-400 transition-colors"
            >
              <Plus size={12} /> Nova lista
            </button>
          ) : (
            <input
              autoFocus
              value={novaLista}
              onChange={(e) => setNovaLista(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmarNovaLista();
                if (e.key === 'Escape') setNovaLista(null);
              }}
              onBlur={confirmarNovaLista}
              placeholder="Nome da lista..."
              className="input py-1 px-3 text-xs w-40 rounded-full"
            />
          )}

          {erroLista && <span className="text-xs text-rose-500 w-full">{erroLista}</span>}
        </div>

        {/* Adicionar produto */}
        <div className="flex items-center gap-2 mb-4">
          <input
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && adicionar()}
            placeholder={listaAtiva
              ? `Adicionar em "${listas.find((l) => l.id === listaAtiva)?.nome}"...`
              : 'Adicionar produto...'}
            className="input flex-1"
          />
          <button
            onClick={adicionar}
            disabled={salvando || !novo.trim()}
            className="btn-primary flex items-center gap-1 py-2.5 px-4 disabled:opacity-40"
          >
            <Plus size={16} />
          </button>
        </div>

        {erroNovo && <p className="text-xs text-rose-500 -mt-2 mb-3">{erroNovo}</p>}

        {base.length === 0 ? (
          <div className="text-center py-12 text-zinc-400 dark:text-[#555] text-sm">
            {produtos.length === 0
              ? 'Nenhum produto cadastrado'
              : listaAtiva
                ? 'Nenhum produto nesta lista. Edite um produto para incluí-lo aqui.'
                : 'Tudo que existe já está marcado para comprar'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {base.map((p) => (
              <LinhaProduto key={p.id} produto={p} ultimo={ultimoValores[p.id]} {...linhaProps} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
