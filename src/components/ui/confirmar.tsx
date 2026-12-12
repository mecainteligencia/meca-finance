'use client';

import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle } from 'lucide-react';

interface Opcoes {
  titulo?: string;
  rotulo?: string;
  /** Vazio esconde o botão: vira um aviso só com "Entendi". */
  rotuloCancelar?: string;
  /** Ação destrutiva — botão vermelho. Padrão: true. */
  perigo?: boolean;
  /** Terceira opção, quando a pergunta tem duas respostas afirmativas.
   *  Resolve com 'alt' em vez de true, e empilha os botões. */
  rotuloAlternativo?: string;
}

/**
 * Confirmação no padrão visual do sistema. Substitui o confirm() nativo, que
 * é desenhado pelo navegador e ignora o tema da aplicação.
 * Uso: `if (!await confirmar('Excluir esta receita?')) return;`
 */
export function confirmar(mensagem: string, opcoes: Opcoes = {}): Promise<boolean | 'alt'> {
  return new Promise(resolve => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      <Dialogo
        mensagem={mensagem}
        {...opcoes}
        onResolver={r => {
          resolve(r);
          setTimeout(() => { root.unmount(); host.remove(); }); // fora do ciclo de render do próprio root
        }}
      />
    );
  });
}

/**
 * Avisa quando uma gravação no banco falha e devolve true. Sem isso o erro some
 * e a pessoa acha que salvou. Uso: `if (await falhou(await supabase.from(...).insert(...))) return;`
 */
export async function falhou(r: { error: unknown }, acao = 'salvar'): Promise<boolean> {
  if (!r.error) return false;
  await confirmar(`Não foi possível ${acao}. Confira a internet e tente de novo.`, { titulo: 'Não deu certo', rotulo: 'Entendi', rotuloCancelar: '', perigo: false });
  return true;
}

function Dialogo({ mensagem, titulo = 'Confirmar', rotulo = 'Confirmar', rotuloCancelar = 'Cancelar', perigo = true, rotuloAlternativo, onResolver }: Opcoes & {
  mensagem: string;
  onResolver: (r: boolean | 'alt') => void;
}) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape') onResolver(false);
    }
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onResolver]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onMouseDown={e => { if (e.target === e.currentTarget) onResolver(false); }}
    >
      <div className="card-glass w-full max-w-sm p-5 animate-slide-up">
        <div className="flex items-start gap-3">
          <span className={`flex items-center justify-center w-9 h-9 shrink-0 rounded-xl ${
            perigo ? 'bg-rose-500/10 text-rose-500' : 'bg-primary/10 text-[#7BA84E] dark:text-primary'
          }`}>
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-display font-semibold text-zinc-900 dark:text-white">{titulo}</h3>
            <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-[#B8B8B8] whitespace-pre-line">{mensagem}</p>
          </div>
        </div>

        {/* Com três opções os rótulos não cabem em uma linha: empilha. */}
        <div className={`mt-5 gap-2 ${rotuloAlternativo ? 'flex flex-col-reverse' : 'flex'}`}>
          {rotuloCancelar && (
            <button
              type="button"
              onClick={() => onResolver(false)}
              className="flex-1 py-2.5 rounded-full text-sm font-medium border border-zinc-200 dark:border-white/10
                         text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5
                         transition-colors active:scale-95"
            >
              {rotuloCancelar}
            </button>
          )}
          {rotuloAlternativo && (
            <button
              type="button"
              onClick={() => onResolver('alt')}
              className="flex-1 py-2.5 rounded-full text-sm font-medium border border-zinc-300 dark:border-white/20
                         text-zinc-700 dark:text-white hover:bg-zinc-100 dark:hover:bg-white/5
                         transition-colors active:scale-95"
            >
              {rotuloAlternativo}
            </button>
          )}
          <button
            ref={okRef}
            type="button"
            onClick={() => onResolver(true)}
            className={`flex-1 py-2.5 rounded-full text-sm font-bold transition-all active:scale-95
              focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-transparent ${
              perigo
                ? 'bg-rose-500 hover:bg-rose-600 text-white focus:ring-rose-500/40'
                : 'bg-primary hover:bg-primary-hover text-[#131316] focus:ring-primary/40'
            }`}
          >
            {rotulo}
          </button>
        </div>
      </div>
    </div>
  );
}
