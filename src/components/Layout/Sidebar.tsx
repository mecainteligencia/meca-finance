'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LayoutDashboard, CreditCard, Target, Upload, Settings, LogOut, PanelLeftClose, PanelLeftOpen, CalendarCheck, TrendingUp, MessageCircle, ShoppingCart, Grid2x2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getPersonalizacaoCache, setPersonalizacaoCache, PERSONALIZACAO_EVENT, type PersonalizacaoValores } from '@/lib/personalizacao-store';

/** Fluxo do dinheiro: lançar, acompanhar, pagar. O uso do dia a dia. */
const links = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Visão Anual' },
  { href: '/chat', icon: MessageCircle, label: 'Chat' },
  { href: '/receitas', icon: TrendingUp, label: 'Receitas' },
  { href: '/cartoes', icon: CreditCard, label: 'Cartões' },
  { href: '/metas', icon: Target, label: 'Metas' },
  { href: '/painel', icon: Grid2x2, label: 'Dashboard' },
  { href: '/contas-a-pagar', icon: CalendarCheck, label: 'Contas a Pagar' },
];

/** Módulos à parte e ajustes — abertos pontualmente, não no acompanhamento. */
const linksSecundarios = [
  { href: '/compras', icon: ShoppingCart, label: 'Compras' },
  { href: '/importar', icon: Upload, label: 'Importar CSV' },
  { href: '/configuracoes', icon: Settings, label: 'Configurações' },
];

const STORAGE_KEY = 'sidebar-colapsado';

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [colapsado, setColapsado] = useState(false);
  const [nomePessoa1, setNomePessoa1] = useState('Pessoa 1');
  const [nomePessoa2, setNomePessoa2] = useState('Pessoa 2');
  const [iconeAppBase64, setIconeAppBase64] = useState('');

  useEffect(() => {
    const salvo = localStorage.getItem(STORAGE_KEY);
    if (salvo === '1') setColapsado(true);
  }, []);

  useEffect(() => {
    const cache = getPersonalizacaoCache();
    if (cache) {
      setNomePessoa1(cache.nomePessoa1);
      setNomePessoa2(cache.nomePessoa2);
      setIconeAppBase64(cache.iconeAppBase64);
      document.title = cache.nomeSistema;
      return;
    }
    supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['nome_sistema', 'nome_pessoa_1', 'nome_pessoa_2', 'icone_app_base64'])
      .then(({ data }) => {
        const valores = {
          nomeSistema: 'Financeiro',
          nomePessoa1: 'Pessoa 1',
          nomePessoa2: 'Pessoa 2',
          iconeAppBase64: '',
        };
        for (const row of data ?? []) {
          if (row.chave === 'nome_sistema' && row.valor) valores.nomeSistema = row.valor;
          if (row.chave === 'nome_pessoa_1' && row.valor) valores.nomePessoa1 = row.valor;
          if (row.chave === 'nome_pessoa_2' && row.valor) valores.nomePessoa2 = row.valor;
          if (row.chave === 'icone_app_base64' && row.valor) valores.iconeAppBase64 = row.valor;
        }
        setNomePessoa1(valores.nomePessoa1);
        setNomePessoa2(valores.nomePessoa2);
        setIconeAppBase64(valores.iconeAppBase64);
        document.title = valores.nomeSistema;
        setPersonalizacaoCache(valores);
      });
  }, []);

  // Reflete instantaneamente uma personalização salva em PersonalizacaoForm,
  // sem precisar remontar a Sidebar (navegar para outra página e voltar).
  useEffect(() => {
    function aoAtualizar(e: Event) {
      const valores = (e as CustomEvent<PersonalizacaoValores>).detail;
      setNomePessoa1(valores.nomePessoa1);
      setNomePessoa2(valores.nomePessoa2);
      setIconeAppBase64(valores.iconeAppBase64);
      document.title = valores.nomeSistema;
    }
    window.addEventListener(PERSONALIZACAO_EVENT, aoAtualizar);
    return () => window.removeEventListener(PERSONALIZACAO_EVENT, aoAtualizar);
  }, []);

  function toggle() {
    setColapsado(prev => {
      const novo = !prev;
      localStorage.setItem(STORAGE_KEY, novo ? '1' : '0');
      return novo;
    });
  }

  /** Um item do menu. Os dois grupos renderizam pela mesma função. */
  function item({ href, icon: Icon, label }: (typeof links)[number]) {
    const active = pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        title={colapsado ? label : undefined}
        className={`group relative flex items-center gap-3 rounded-xl text-sm font-medium transition-all duration-150 py-2.5
          ${colapsado ? 'justify-center px-0' : 'px-3'}
          ${active
            ? 'text-[#131316] dark:text-[#131316]'
            : 'text-zinc-500 dark:text-[#B8B8B8] hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
          }`}
      >
        {active && (
          <div
            className="absolute inset-0 rounded-xl"
            style={{
              background: '#B5ED7A',
              boxShadow: '0 0 20px rgba(181,237,122,0.25)',
            }}
          />
        )}
        <Icon size={18} className="relative z-10 shrink-0" />
        {!colapsado && <span className="relative z-10">{label}</span>}
      </Link>
    );
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <aside className={`hidden lg:flex flex-col h-screen sticky top-0 relative z-10
                       bg-zinc-50 dark:bg-[#0E0E10]/95
                       backdrop-blur-xl
                       border-r border-zinc-200/60 dark:border-white/5
                       py-5 transition-all duration-200
                       ${colapsado ? 'w-[68px] px-2' : 'w-60 px-3'}`}>

      {/* Logo + toggle */}
      <div className={`flex items-center mb-8 ${colapsado ? 'justify-center' : 'justify-between px-3'}`}>
        {!colapsado && (
          // A pílula (fundo + borda + padding) emoldura o logo em texto. Com
          // imagem ela só rouba espaço, então a foto ocupa a área sozinha.
          iconeAppBase64 ? (
            <img
              src={iconeAppBase64}
              alt="Logo"
              className="w-11 h-11 rounded-full object-cover ring-1 ring-zinc-200 dark:ring-white/10"
            />
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-white/5">
              <span className="font-display font-bold text-zinc-900 dark:text-white text-xs tracking-tight">
                {nomePessoa1}
              </span>
              <span className="font-display font-bold text-xs" style={{ color: '#B5ED7A' }}>
                {nomePessoa2}
              </span>
            </div>
          )
        )}
        <button
          onClick={toggle}
          className="p-1.5 rounded-lg text-zinc-400 dark:text-[#888]
                     hover:text-zinc-900 dark:hover:text-white
                     hover:bg-zinc-100 dark:hover:bg-white/5
                     transition-colors"
          title={colapsado ? 'Expandir menu' : 'Recolher menu'}
        >
          {colapsado ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      <nav className="flex-1 space-y-0.5">
        {!colapsado && (
          <p className="text-[10px] font-bold text-zinc-400 dark:text-[#555] uppercase tracking-widest px-3 mb-2">
            Menu
          </p>
        )}
        {links.map(item)}

        {/* Separa o fluxo do dinheiro dos módulos à parte. Mesmo traço do rodapé. */}
        <div className="!my-3 border-t border-zinc-200/60 dark:border-white/5" />

        {linksSecundarios.map(item)}
      </nav>

      {/* Footer */}
      <div className="mt-4 pt-4 border-t border-zinc-200/60 dark:border-white/5 space-y-0.5">
        <button
          onClick={handleLogout}
          title={colapsado ? 'Sair' : undefined}
          className={`flex w-full items-center gap-3 rounded-xl text-sm font-medium
                     text-zinc-500 dark:text-[#888]
                     hover:bg-zinc-100 dark:hover:bg-white/[0.04]
                     hover:text-zinc-800 dark:hover:text-white
                     transition-all duration-150 py-2.5
                     ${colapsado ? 'justify-center px-0' : 'px-3'}`}
        >
          <LogOut size={16} />
          {!colapsado && 'Sair'}
        </button>
      </div>
    </aside>
  );
}
