'use client';

import { useState, useEffect } from 'react';
import { Plus, CreditCard, Wallet, Pencil, Trash2, Check, X, Loader2 } from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import type { MetodoPagamento, TipoPagamento } from '@/types';
import { confirmar, falhou } from '@/components/ui/confirmar';
import { formatarMoeda, hojeISO, mesAtual, primeiroVencimento } from '@/lib/dateUtils';

interface FormState {
  nome: string;
  tipo: TipoPagamento;
  dia_fechamento: string;
  dia_vencimento: string;
  /** Saldo digitado à mão (conta à vista). Vazio = não mexe no saldo gravado. */
  saldo: string;
  /** Só para mostrar o último saldo conhecido no campo. */
  saldoAtual: string;
}

const vazio: FormState = { nome: '', tipo: 'cartao_credito', dia_fechamento: '', dia_vencimento: '', saldo: '', saldoAtual: '' };

interface FormCardProps {
  form: FormState;
  salvando: boolean;
  onChange: (f: FormState) => void;
  onSalvar: () => void;
  onCancelar: () => void;
}

interface ItemRowDisplayProps {
  m: MetodoPagamento;
  uso: number;
  onEdit: (m: MetodoPagamento) => void;
  onDelete: (m: MetodoPagamento) => void;
}

function ItemRowDisplay({ m, uso, onEdit, onDelete }: ItemRowDisplayProps) {
  return (
    <div className="card p-4 flex items-center gap-3 group">
      <span className={`p-2 rounded-xl ${m.tipo === 'cartao_credito' ? 'bg-rose-400/10 text-rose-600' : 'bg-emerald-400/10 text-emerald-600'}`}>
        {m.tipo === 'cartao_credito' ? <CreditCard size={16} /> : <Wallet size={16} />}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-zinc-900 dark:text-white">{m.nome}</p>
        <p className="text-xs text-zinc-500 dark:text-[#B8B8B8]">
          {m.tipo === 'cartao_credito'
            ? `Fecha ~dia ${m.dia_fechamento ?? '—'} · Vence dia ${m.dia_vencimento ?? '—'}`
            : 'Pagamento à vista'}
          {uso > 0 && ` · ${uso} transação(ões)`}
        </p>
      </div>
      <div className="flex gap-1 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
        <button onClick={() => onEdit(m)} className="p-2 rounded-lg hover:bg-zinc-200 dark:hover:bg-white/5 text-zinc-500 dark:text-[#888] hover:text-zinc-900 dark:hover:text-white">
          <Pencil size={14} />
        </button>
        <button onClick={() => onDelete(m)} className="p-2 rounded-lg hover:bg-rose-500/20 text-zinc-500 dark:text-[#888] hover:text-rose-600 dark:hover:text-rose-400">
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

function FormCard({ form, salvando, onChange, onSalvar, onCancelar }: FormCardProps) {
  return (
    <div className="col-span-full card p-4 border border-primary/20 dark:bg-primary/5 space-y-3">
      <div className="flex gap-3">
        <div className="flex-1">
          <label className="label">Nome</label>
          <input className="input" value={form.nome} autoFocus
            onChange={e => onChange({ ...form, nome: e.target.value })}
            placeholder="Ex: Nubank, Inter, Carteira..." />
        </div>
        <div className="w-44">
          <label className="label">Tipo</label>
          <select className="input" value={form.tipo}
            onChange={e => onChange({ ...form, tipo: e.target.value as TipoPagamento })}>
            <option value="cartao_credito">Cartão de crédito</option>
            <option value="a_vista">À vista / Conta</option>
          </select>
        </div>
      </div>

      {form.tipo === 'cartao_credito' && (
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="label">Dia de fechamento</label>
            <input type="number" min="1" max="31" className="input" value={form.dia_fechamento}
              onChange={e => onChange({ ...form, dia_fechamento: e.target.value })}
              placeholder="1 a 31" />
            <p className="text-[11px] text-zinc-500 dark:text-[#888] mt-1">
              Aproximado. Só sugere o mês da fatura no lançamento — dá pra corrigir na hora.
            </p>
          </div>
          <div className="flex-1">
            <label className="label">Dia de vencimento</label>
            <input type="number" min="1" max="31" className="input" value={form.dia_vencimento}
              onChange={e => onChange({ ...form, dia_vencimento: e.target.value })}
              placeholder="1 a 31" />
          </div>
        </div>
      )}

      {form.tipo === 'a_vista' && (
        <div>
          <label className="label">Saldo de hoje (opcional)</label>
          <input type="number" step="0.01" inputMode="decimal" className="input" value={form.saldo}
            onChange={e => onChange({ ...form, saldo: e.target.value })}
            placeholder={form.saldoAtual || 'Ex: 1520.35'} />
          <p className="text-[11px] text-zinc-500 dark:text-[#888] mt-1">
            Para banco que não exporta OFX: o valor que o app do banco mostra agora. O painel soma os lançamentos a partir de amanhã. Um OFX mais novo substitui este valor.
          </p>
        </div>
      )}

      <div className="flex gap-2 justify-end pt-1">
        <button onClick={onCancelar} className="btn-ghost flex items-center gap-1.5 border border-zinc-300 py-2">
          <X size={14} /> Cancelar
        </button>
        <button onClick={onSalvar} disabled={salvando || !form.nome.trim()} className="btn-primary flex items-center gap-1.5 py-2">
          {salvando ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar
        </button>
      </div>
    </div>
  );
}

export default function MetodosManager() {
  const [metodos, setMetodos] = useState<MetodoPagamento[]>([]);
  const [usos, setUsos] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState(true);
  const [editando, setEditando] = useState<string | null>(null); // id ou 'novo'
  const [form, setForm] = useState<FormState>(vazio);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { carregar(); }, []);

  async function carregar() {
    setCarregando(true);
    const [{ data: mets }, { data: trans }] = await Promise.all([
      supabase.from('metodos_pagamento').select('*').order('tipo').order('nome'),
      // Paginado: acima de 1000 transações a contagem vinha cortada e o aviso de exclusão mentia.
      buscarTudo<{ metodo_pagamento_id: string | null }>((de, ate) => supabase.from('transacoes').select('metodo_pagamento_id').order('id').range(de, ate)),
    ]);
    setMetodos((mets ?? []) as MetodoPagamento[]);
    const contagem: Record<string, number> = {};
    for (const t of trans ?? []) {
      if (t.metodo_pagamento_id) contagem[t.metodo_pagamento_id] = (contagem[t.metodo_pagamento_id] ?? 0) + 1;
    }
    setUsos(contagem);
    setCarregando(false);
  }

  function abrirNovo() {
    setForm(vazio);
    setEditando('novo');
  }

  function abrirEdicao(m: MetodoPagamento) {
    setForm({
      nome: m.nome,
      tipo: m.tipo,
      dia_fechamento: m.dia_fechamento?.toString() ?? '',
      dia_vencimento: m.dia_vencimento?.toString() ?? '',
      saldo: '',
      saldoAtual: m.saldo_banco != null && m.saldo_banco_em
        ? `Último: ${formatarMoeda(Number(m.saldo_banco))} em ${m.saldo_banco_em.split('-').reverse().join('/')}`
        : '',
    });
    setEditando(m.id);
  }

  function cancelar() {
    setEditando(null);
    setForm(vazio);
  }

  async function sincronizarFaturaConta(cartaoId: string, nome: string, diaVencimento: number | null) {
    const { data: existente } = await supabase
      .from('contas_agendadas')
      .select('id, ativo, ano_inicio, mes_inicio, dia_vencimento')
      .eq('metodo_pagamento_id', cartaoId)
      .eq('tipo', 'fatura_cartao')
      .maybeSingle();

    if (diaVencimento) {
      const { ano, mes } = primeiroVencimento(diaVencimento);
      const atual = mesAtual();
      const { count: pagas } = existente?.ativo
        ? await supabase.from('pagamentos_mensais').select('id', { count: 'exact', head: true })
            .eq('conta_id', existente.id).eq('pago', true)
        : { count: 0 };
      // Fatura nova ou reativada começa no primeiro vencimento (reativada com o início
      // antigo mostraria em atraso os meses em que ficou desligada). A ativa guarda o
      // início, a não ser que o dia mudou, ela não tem mês pago e ainda não começou:
      // corrigir o dia logo após cadastrar não gera "em atraso".
      const manterInicio = !!existente?.ativo && (!!pagas
        || existente.dia_vencimento === diaVencimento
        || existente.ano_inicio * 12 + existente.mes_inicio < atual.ano * 12 + atual.mes);
      const contaPayload = {
        nome: `Fatura ${nome}`,
        dia_vencimento: diaVencimento,
        tipo: 'fatura_cartao',
        metodo_pagamento_id: cartaoId,
        ativo: true,
        valor_previsto: null,
        categoria_id: null,
        total_parcelas: null,
        ...(manterInicio ? {} : { ano_inicio: ano, mes_inicio: mes }),
      };
      if (existente) {
        await supabase.from('contas_agendadas').update(contaPayload).eq('id', existente.id);
      } else {
        await supabase.from('contas_agendadas').insert(contaPayload);
      }
    } else if (existente) {
      await supabase.from('contas_agendadas').update({ ativo: false }).eq('id', existente.id);
    }
  }

  async function salvar() {
    if (!form.nome.trim()) return;
    setSalvando(true);

    const payload = {
      nome: form.nome.trim(),
      tipo: form.tipo,
      dia_fechamento: form.tipo === 'cartao_credito' && form.dia_fechamento ? parseInt(form.dia_fechamento) : null,
      dia_vencimento: form.tipo === 'cartao_credito' && form.dia_vencimento ? parseInt(form.dia_vencimento) : null,
      ...(form.tipo === 'a_vista' && form.saldo.trim() !== '' && Number.isFinite(Number(form.saldo))
        ? { saldo_banco: Number(form.saldo), saldo_banco_em: hojeISO() }
        : {}),
    };

    let cartaoId: string | null = editando !== 'novo' ? editando : null;

    const r = editando === 'novo'
      ? await supabase.from('metodos_pagamento').insert(payload).select('id').single()
      : await supabase.from('metodos_pagamento').update(payload).eq('id', editando!);
    if (await falhou(r)) return setSalvando(false);
    if (editando === 'novo') cartaoId = (r.data as { id: string } | null)?.id ?? null;

    if (form.tipo === 'cartao_credito' && cartaoId) {
      await sincronizarFaturaConta(cartaoId, payload.nome, payload.dia_vencimento);
    }

    setSalvando(false);
    cancelar();
    carregar();
  }

  async function excluir(m: MetodoPagamento) {
    const uso = usos[m.id] ?? 0;
    const aviso = uso > 0
      ? `"${m.nome}" tem ${uso} transação(ões). Elas NÃO serão apagadas, mas ficarão sem método. Continuar?`
      : `Excluir "${m.nome}"?`;
    if (!await confirmar(aviso)) return;
    // A fatura agendada sai antes do cartão: o FK é ON DELETE SET NULL, então
    // apagar o cartão primeiro zerava o metodo_pagamento_id e este filtro não
    // achava mais nada — a fatura órfã ficava viva em Contas a Pagar.
    if (m.tipo === 'cartao_credito') {
      await supabase.from('contas_agendadas')
        .delete()
        .eq('metodo_pagamento_id', m.id)
        .eq('tipo', 'fatura_cartao');
    }
    const { error } = await supabase.from('metodos_pagamento').delete().eq('id', m.id);
    // receitas_recorrentes referencia o método sem ON DELETE: o banco recusa.
    if (error) await confirmar(`Não foi possível excluir "${m.nome}". Ele ainda é usado por uma receita recorrente — troque o método dela antes.`, { titulo: 'Exclusão bloqueada', rotulo: 'Entendi', perigo: false });
    carregar();
  }

  const cartoes = metodos.filter(m => m.tipo === 'cartao_credito');
  const contas = metodos.filter(m => m.tipo === 'a_vista');

  if (carregando) {
    return <div className="h-40 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-600">Cartões de crédito e contas à vista</p>
        {editando !== 'novo' && (
          <button onClick={abrirNovo} className="btn-primary flex items-center gap-2 py-2">
            <Plus size={15} /> Adicionar
          </button>
        )}
      </div>

      {editando === 'novo' && (
        <FormCard form={form} salvando={salvando} onChange={setForm} onSalvar={salvar} onCancelar={cancelar} />
      )}

      {cartoes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Cartões de crédito</p>
          <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {cartoes.map(m => editando === m.id
              ? <FormCard key={m.id} form={form} salvando={salvando} onChange={setForm} onSalvar={salvar} onCancelar={cancelar} />
              : <ItemRowDisplay key={m.id} m={m} uso={usos[m.id] ?? 0} onEdit={abrirEdicao} onDelete={excluir} />
            )}
          </div>
        </div>
      )}

      {contas.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">Contas à vista</p>
          <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {contas.map(m => editando === m.id
              ? <FormCard key={m.id} form={form} salvando={salvando} onChange={setForm} onSalvar={salvar} onCancelar={cancelar} />
              : <ItemRowDisplay key={m.id} m={m} uso={usos[m.id] ?? 0} onEdit={abrirEdicao} onDelete={excluir} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
