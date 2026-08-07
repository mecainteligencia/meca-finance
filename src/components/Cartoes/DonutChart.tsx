'use client';

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { formatarMoeda } from '@/lib/dateUtils';
import { useMostrarEmojis } from '@/lib/emojis';
import type { GastoPorCategoria } from '@/types';

interface Props {
  dados: GastoPorCategoria[];
}

export default function DonutChart({ dados }: Props) {
  const mostrarEmojis = useMostrarEmojis();

  return (
    <div className="flex flex-col sm:flex-row gap-6 items-center">
      <div className="w-48 h-48 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={dados}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              paddingAngle={3}
              dataKey="total"
            >
              {dados.map((g, i) => (
                <Cell key={i} fill={g.categoria.cor_hex} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v: number) => formatarMoeda(v)}
              contentStyle={{
                backgroundColor: '#fff',
                border: '1px solid #e4e4e7',
                borderRadius: '12px',
                color: '#18181b',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="flex-1 space-y-2 w-full">
        {dados.map((g, i) => (
          <div key={i} className="flex items-center gap-3">
            {mostrarEmojis && g.categoria.icone && <span className="text-lg shrink-0">{g.categoria.icone}</span>}
            <div className="flex-1 min-w-0">
              <div className="flex justify-between mb-1">
                <span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">{g.categoria.nome}</span>
                <span className="text-xs text-zinc-500">{g.percentual.toFixed(0)}%</span>
              </div>
              <div className="h-1.5 bg-zinc-200 dark:bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${g.percentual}%`, backgroundColor: g.categoria.cor_hex }}
                />
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">{formatarMoeda(g.total)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
