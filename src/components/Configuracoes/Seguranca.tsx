'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldOff, Loader2, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface Inscricao { id: string; qr: string; segredo: string }

export default function Seguranca() {
  const [carregando, setCarregando] = useState(true);
  const [fatorAtivo, setFatorAtivo] = useState<string | null>(null);
  const [inscricao, setInscricao] = useState<Inscricao | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  async function carregar() {
    const { data } = await supabase.auth.mfa.listFactors();
    setFatorAtivo(data?.totp[0]?.id ?? null);
    setCarregando(false);
  }

  useEffect(() => { carregar(); }, []);

  async function comecar() {
    setErro('');
    setOcupado(true);
    try {
      // Uma tentativa abandonada deixa um fator pela metade, que bloquearia a nova.
      const { data } = await supabase.auth.mfa.listFactors();
      for (const f of data?.all ?? []) {
        if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: novo, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Autenticador ${Date.now()}`,
      });
      if (error || !novo) throw error;
      setInscricao({ id: novo.id, qr: novo.totp.qr_code, segredo: novo.totp.secret });
    } catch {
      setErro('Não foi possível começar agora. Tente de novo em instantes.');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!inscricao) return;
    setErro('');
    setOcupado(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: inscricao.id, code: codigo });
    setOcupado(false);
    if (error) {
      setErro('Código inválido. Digite o código que aparece agora no app autenticador.');
      setCodigo('');
      return;
    }
    setInscricao(null);
    setCodigo('');
    await carregar();
  }

  async function desativar() {
    if (!fatorAtivo || !confirm('Desativar a verificação em duas etapas? Daí em diante, só a senha basta para entrar.')) return;
    setErro('');
    setOcupado(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: fatorAtivo });
    setOcupado(false);
    if (error) return setErro('Não foi possível desativar agora. Tente de novo em instantes.');
    await carregar();
  }

  if (carregando) {
    return <div className="card p-6 h-40 animate-pulse" />;
  }

  const botao = 'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60';

  return (
    <div className="space-y-5">
      <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
        <div className="flex items-start gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${fatorAtivo ? 'bg-primary/15' : 'bg-zinc-100 dark:bg-white/5'}`}>
            {fatorAtivo ? <ShieldCheck className="h-5 w-5 text-primary" /> : <ShieldOff className="h-5 w-5 text-zinc-500 dark:text-[#888]" />}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">
              Verificação em duas etapas {fatorAtivo ? 'ativa' : 'desativada'}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
              {fatorAtivo
                ? 'Para entrar, além da senha, é preciso o código do app autenticador. Quem descobrir a senha não vê seus dados.'
                : 'Além da senha, o app pede um código que muda a cada 30 segundos, gerado no seu celular. Funciona com Google Authenticator, Microsoft Authenticator ou o app de senhas do iPhone.'}
            </p>
          </div>
        </div>

        {fatorAtivo && (
          <button onClick={desativar} disabled={ocupado} className={`mt-5 ${botao} bg-zinc-100 dark:bg-white/5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/10`}>
            {ocupado && <Loader2 size={16} className="animate-spin" />}
            Desativar
          </button>
        )}

        {!fatorAtivo && !inscricao && (
          <button onClick={comecar} disabled={ocupado} className={`mt-5 ${botao} bg-primary text-[#131316] hover:brightness-95`}>
            {ocupado ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
            Ativar
          </button>
        )}

        {inscricao && (
          <form onSubmit={confirmar} className="mt-5 space-y-4">
            <ol className="text-sm text-zinc-600 dark:text-[#B8B8B8] space-y-1 list-decimal pl-5">
              <li>No app autenticador, toque em adicionar e escaneie o código abaixo.</li>
              <li>Se mais de uma pessoa usa este login, escaneiem agora em todos os celulares.</li>
              <li>Digite o código de 6 números que o app mostrar.</li>
            </ol>
            {/* Fundo branco: leitores de QR falham com o código sobre fundo escuro. */}
            <img src={inscricao.qr} alt="Código QR para o app autenticador" className="h-44 w-44 rounded-xl bg-white p-2" />
            <p className="text-xs text-zinc-500 dark:text-[#888] break-all">
              Sem câmera? Digite esta chave no app: <span className="font-mono text-zinc-700 dark:text-zinc-300 select-all">{inscricao.segredo}</span>
            </p>
            <input
              className="input max-w-[12rem] text-center text-lg tracking-[0.4em]"
              value={codigo}
              onChange={e => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="Código de 6 números"
              required
            />
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={ocupado || codigo.length !== 6} className={`${botao} bg-primary text-[#131316] hover:brightness-95`}>
                {ocupado && <Loader2 size={16} className="animate-spin" />}
                Confirmar e ativar
              </button>
              <button type="button" onClick={() => { setInscricao(null); setCodigo(''); setErro(''); }} className={`${botao} text-zinc-600 dark:text-[#B8B8B8] hover:text-zinc-900 dark:hover:text-white`}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      {erro && (
        <p className="flex items-start gap-2 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {erro}
        </p>
      )}

      <div className="card p-5 lg:p-6 border border-zinc-200 dark:border-white/5">
        <h2 className="font-display font-semibold text-zinc-900 dark:text-zinc-100">Instalação</h2>
        <p className="text-sm text-zinc-600 dark:text-[#B8B8B8] mt-0.5">
          Refaz a Configuração inicial: fecha o cadastro aberto, registra o endereço do app, liga o código por e-mail,
          cria um login novo e liga o envio pelo Gmail. Útil se você trocou o endereço do app ou quer dar acesso a mais alguém.
        </p>
        <a href="/instalacao" className={`mt-5 ${botao} bg-zinc-100 dark:bg-white/5 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-white/10`}>
          Abrir a Configuração inicial
        </a>
      </div>
    </div>
  );
}
