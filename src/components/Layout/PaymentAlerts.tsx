'use client';

import { useState, useEffect } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatarMoeda, parcelaAtiva } from '@/lib/dateUtils';

interface ContaAlert {
  id: string;
  nome: string;
  valor_previsto: number | null;
  dia_vencimento: number;
  total_parcelas: number | null;
  mes_inicio: number;
  ano_inicio: number;
}

type StatusAlerta = 'atrasado' | 'hoje' | 'amanha';

export default function PaymentAlerts() {
  const hoje = new Date();
  const ANO = hoje.getFullYear();
  const MES_ATUAL = hoje.getMonth() + 1;
  const DIA_ATUAL = hoje.getDate();

  const [alertas, setAlertas] = useState<{ conta: ContaAlert; status: StatusAlerta }[]>([]);

  useEffect(() => {
    async function carregar() {
      const [{ data: contas }, { data: pagamentos }] = await Promise.all([
        supabase
          .from('contas_agendadas')
          .select('id, nome, valor_previsto, dia_vencimento, total_parcelas, mes_inicio, ano_inicio')
          .eq('ativo', true),
        supabase
          .from('pagamentos_mensais')
          .select('conta_id')
          .eq('ano', ANO)
          .eq('mes', MES_ATUAL)
          .eq('pago', true),
      ]);

      if (!contas) return;

      const pagoIds = new Set((pagamentos ?? []).map(p => p.conta_id));

      const resultado = (contas as ContaAlert[])
        .filter(c => parcelaAtiva(c, ANO, MES_ATUAL) && !pagoIds.has(c.id))
        .map(c => {
          const diff = c.dia_vencimento - DIA_ATUAL;
          if (diff < 0) return { conta: c, status: 'atrasado' as StatusAlerta };
          if (diff === 0) return { conta: c, status: 'hoje' as StatusAlerta };
          if (diff === 1) return { conta: c, status: 'amanha' as StatusAlerta };
          return null;
        })
        .filter((a): a is { conta: ContaAlert; status: StatusAlerta } => a !== null)
        .sort((a, b) => a.conta.dia_vencimento - b.conta.dia_vencimento);

      setAlertas(resultado);
    }

    carregar();
  }, []);

  if (!alertas.length) return null;

  // No mobile mostra no máximo 2 alertas para não empurrar o conteúdo
  const alertasMobile = alertas.slice(0, 2);
  const extras = alertas.length - alertasMobile.length;

  return (
    <div className="sticky top-0 z-40 transform-gpu border-b border-zinc-200/60 dark:border-white/5
                    bg-white/90 dark:bg-[#0E0E10]/90 backdrop-blur-sm
                    px-3 lg:px-8 py-2 lg:py-2.5 space-y-1.5 overflow-hidden">
      {alertasMobile.map(({ conta, status }) => (
        <div
          key={conta.id}
          className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs lg:text-sm border font-medium min-w-0 ${
            status === 'atrasado'
              ? 'bg-rose-500/10 border-rose-500/20 text-rose-300'
              : status === 'hoje'
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                : 'bg-[#B5ED7A]/10 border-[#B5ED7A]/20 text-[#B5ED7A]'
          }`}
        >
          {status === 'amanha'
            ? <Clock size={13} className="shrink-0" style={{ color: '#B5ED7A' }} />
            : <AlertTriangle size={13} className={`shrink-0 ${status === 'atrasado' ? 'text-rose-400' : 'text-amber-400'}`} />
          }
          <span className="flex-1 min-w-0 truncate">
            <strong>{conta.nome}</strong>
            {' — '}
            {status === 'atrasado'
              ? `Em atraso (dia ${conta.dia_vencimento})`
              : status === 'hoje'
                ? 'Vence hoje'
                : 'Vence amanhã'
            }
            {conta.valor_previsto ? ` · ${formatarMoeda(conta.valor_previsto)}` : ''}
          </span>
        </div>
      ))}
      {extras > 0 && (
        <p className="text-xs text-zinc-400 dark:text-[#555] px-1">
          +{extras} mais conta{extras > 1 ? 's' : ''} pendente{extras > 1 ? 's' : ''}
        </p>
      )}
    </div>
  );
}
