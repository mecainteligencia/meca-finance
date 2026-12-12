'use client';

import { valoresOcultos, MASCARA } from '@/lib/valores-ocultos';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { TrendingUp } from 'lucide-react';
import { formatarMoeda } from '@/lib/dateUtils';
import type { PontoHistoricoPrioridade } from '@/lib/painel';
import { PRIORIDADES } from '@/types';

interface Props {
  historicoFixo: PontoHistoricoPrioridade[];
  historicoVariavel: PontoHistoricoPrioridade[];
}

function tickValor(v: number) {
  if (valoresOcultos()) return MASCARA;
  return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `${v}`;
}

function Grafico({ titulo, dados }: { titulo: string; dados: PontoHistoricoPrioridade[] }) {
  const semDados = dados.every(d => d.essencial + d.importante + d.superfluo === 0);

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-zinc-500 dark:text-[#aaa] mb-3">
        {titulo}
      </p>
      {semDados ? (
        <div className="h-56 flex items-center justify-center text-xs text-zinc-400 dark:text-[#888]">
          Sem gastos no período
        </div>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dados} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-zinc-200 dark:stroke-white/5" vertical={false} />
              <XAxis
                dataKey="mes"
                tick={{ fontSize: 11, fill: 'currentColor' }}
                className="text-zinc-400 dark:text-[#888]"
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: 'currentColor' }}
                className="text-zinc-400 dark:text-[#888]"
                axisLine={false}
                tickLine={false}
                width={38}
                tickFormatter={tickValor}
              />
              <Tooltip
                formatter={(v: number) => formatarMoeda(v, true)}
                contentStyle={{
                  backgroundColor: '#18181b',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 12,
                  fontSize: 12,
                  color: '#fff',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
              {PRIORIDADES.map(p => (
                <Line
                  key={p.id}
                  type="monotone"
                  dataKey={p.id}
                  name={p.label}
                  stroke={p.cor}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  activeDot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export default function HistoricoPrioridade({ historicoFixo, historicoVariavel }: Props) {
  return (
    <div className="card p-5 mt-4">
      <div className="flex items-center gap-2.5 mb-5">
        <span className="p-2 rounded-xl bg-zinc-100 dark:bg-white/5">
          <TrendingUp size={15} className="text-zinc-600 dark:text-primary" />
        </span>
        <div>
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white leading-tight">
            Histórico por prioridade
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#888] mt-0.5">Últimos 6 meses</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Grafico titulo="Fixo" dados={historicoFixo} />
        <Grafico titulo="Variável" dados={historicoVariavel} />
      </div>
    </div>
  );
}
