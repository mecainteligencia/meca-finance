import type { Transacao } from '@/types';

export type TipoCompra = 'andamento' | 'novas' | 'vista';
export type PorTipo = Record<TipoCompra, number>;

// Parcela sem número conta como em andamento: não dá para afirmar que começou agora.
export function tipoCompra(t: Pick<Transacao, 'parcela_num' | 'parcela_total'>): TipoCompra {
  if ((t.parcela_total ?? 1) <= 1) return 'vista';
  return t.parcela_num === 1 ? 'novas' : 'andamento';
}

export const TIPOS: { id: TipoCompra; label: string; cor: string }[] = [
  { id: 'andamento', label: 'Em andamento', cor: 'rgb(var(--cor-primaria)/0.4)' },
  { id: 'novas', label: 'Parcelas novas', cor: 'rgb(var(--cor-primaria))' },
  { id: 'vista', label: 'À vista', cor: 'rgb(161 161 170/0.45)' },
];

export const vazio = (): PorTipo => ({ andamento: 0, novas: 0, vista: 0 });
export const somaTipos = (p: PorTipo) => p.andamento + p.novas + p.vista;

export function BarraTipos({ valores, altura = 'h-2' }: { valores: PorTipo; altura?: string }) {
  const total = somaTipos(valores);
  if (total <= 0) return null;
  return (
    <div className={`flex ${altura} rounded-full overflow-hidden gap-px`}>
      {TIPOS.map(({ id, cor }) => valores[id] > 0 && (
        <div key={id} className="h-full transition-all duration-500"
          style={{ width: `${(valores[id] / total) * 100}%`, background: cor }} />
      ))}
    </div>
  );
}

export function LegendaTipos() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-[#888]">
      {TIPOS.map(({ id, label, cor }) => (
        <span key={id} className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm" style={{ background: cor }} />{label}
        </span>
      ))}
    </div>
  );
}
