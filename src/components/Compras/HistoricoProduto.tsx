'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { historicoProduto } from '@/lib/compras';
import { formatarMoeda, formatarData, nomeMes } from '@/lib/dateUtils';
import type { HistoricoMes } from '@/types';
import Portal from '@/components/ui/Portal';

interface Props {
  produtoId: string;
  produtoNome: string;
  onClose: () => void;
}

function rotuloMes(mes: string): string {
  const [ano, m] = mes.split('-').map(Number);
  return nomeMes(m, ano);
}

export default function HistoricoProduto({ produtoId, produtoNome, onClose }: Props) {
  const [historico, setHistorico] = useState<HistoricoMes[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    historicoProduto(produtoId).then((h) => {
      setHistorico(h);
      setLoading(false);
    });
  }, [produtoId]);

  return (
    <Portal>
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="card w-full sm:max-w-md max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">
              Histórico de {produtoNome}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-[#888]">Valores por mês</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-16 rounded-2xl bg-zinc-100 dark:bg-white/5 animate-pulse" />
            ))}
          </div>
        ) : historico.length === 0 ? (
          <div className="text-center py-10 text-zinc-400 dark:text-[#555] text-sm">
            Sem histórico de compras para este produto
          </div>
        ) : (
          <div className="space-y-4">
            {historico.map((mes) => (
              <div key={mes.mes}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-zinc-400 dark:text-[#666]">
                    {rotuloMes(mes.mes)}
                  </span>
                  <span className="text-xs font-semibold text-zinc-500 dark:text-[#B8B8B8] tabular-nums">
                    {formatarMoeda(mes.subtotal)}
                  </span>
                </div>
                <div className="space-y-1">
                  {mes.compras.map((c, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between rounded-xl bg-zinc-50 dark:bg-white/5 border border-zinc-100 dark:border-white/5 px-3 py-2"
                    >
                      <span className="text-sm text-zinc-500 dark:text-[#B8B8B8]">
                        {formatarData(c.data)}
                      </span>
                      <span className="text-sm font-semibold text-zinc-900 dark:text-white tabular-nums">
                        {formatarMoeda(c.valor)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    </Portal>
  );
}
