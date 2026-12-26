'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { precisaSegundaEtapa } from '@/components/Auth/CodigoDuasEtapas';

type Pedido = { id: string; app: string; destino: string };

// Tela de autorização do conector (Claude, ChatGPT...). O Supabase manda para cá
// com ?authorization_id= (Authentication > OAuth Server > Authorization Path).
// Fica fora do layout do app: não tem menu, e o login volta para cá.
export default function AutorizarConectorPage() {
  const router = useRouter();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('authorization_id');
    if (!id) return setErro('Endereço de autorização incompleto. Comece de novo pelo app que pediu o acesso.');

    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session || await precisaSegundaEtapa()) {
        router.replace(`/login?voltar=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const { data: detalhes, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
      if (error || !detalhes) return setErro('Este pedido de acesso expirou ou é inválido. Comece de novo pelo app que pediu o acesso.');
      // Já autorizado antes: o Supabase devolve direto o endereço de volta.
      if (!('authorization_id' in detalhes)) return void window.location.assign(detalhes.redirect_url);
      setPedido({ id, app: detalhes.client.name, destino: new URL(detalhes.redirect_uri).host });
    });
  }, [router]);

  async function decidir(permitir: boolean) {
    if (!pedido) return;
    setEnviando(true);
    const { data, error } = permitir
      ? await supabase.auth.oauth.approveAuthorization(pedido.id)
      : await supabase.auth.oauth.denyAuthorization(pedido.id);
    if (error || !data) {
      setEnviando(false);
      return setErro('Não foi possível registrar a resposta. Comece de novo pelo app que pediu o acesso.');
    }
    window.location.assign(data.redirect_url);
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm animate-fade-in">
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-white text-center mb-8">Conectar app</h1>
        <div className="card p-8 text-sm text-zinc-600 dark:text-[#B8B8B8]">
          {erro ? (
            <p>{erro}</p>
          ) : !pedido ? (
            <div className="flex justify-center py-6">
              <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <div className="space-y-5">
              <p>
                <strong className="text-zinc-900 dark:text-white">{pedido.app}</strong> quer acessar o Financeiro:
                ler os saldos, gastos, receitas e contas a pagar, e lançar transações em seu nome.
              </p>
              {/* O nome qualquer um escolhe; o endereço de volta é o que identifica o app. */}
              <p>
                O acesso será entregue a <strong className="text-zinc-900 dark:text-white">{pedido.destino}</strong>.
                Só permita se foi você quem pediu agora e se reconhece esse endereço (ex.: claude.ai ou chatgpt.com).
              </p>
              <div className="flex gap-3">
                <button onClick={() => decidir(false)} disabled={enviando} className="btn-ghost flex-1 py-3">
                  Recusar
                </button>
                <button onClick={() => decidir(true)} disabled={enviando} className="btn-primary flex-1 py-3">
                  Permitir
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
