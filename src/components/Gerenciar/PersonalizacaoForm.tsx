'use client';

import { useState, useEffect, useRef } from 'react';
import { Brush, Save, Check, X, Loader2, Image as ImageIcon, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fileParaIconeQuadrado } from '@/lib/imagem';
import { setPersonalizacaoCache } from '@/lib/personalizacao-store';
import { MEMBROS_PADRAO, parseMembros, setMembrosCache, detectarRenomeacao } from '@/lib/membros';
import { setMostrarEmojisCache } from '@/lib/emojis';
import { confirmar } from '@/components/ui/confirmar';

const PADRAO = {
  nomeSistema: 'Meca Finance',
  nomePessoa1: 'Pessoa 1',
  nomePessoa2: 'Pessoa 2',
  membros: MEMBROS_PADRAO.join(', '),
};

export default function PersonalizacaoForm() {
  const [nomeSistema, setNomeSistema] = useState('');
  const [nomePessoa1, setNomePessoa1] = useState('');
  const [nomePessoa2, setNomePessoa2] = useState('');
  const [membros, setMembros] = useState('');
  const [iconeAppBase64, setIconeAppBase64] = useState('');
  const [mostrarEmojis, setMostrarEmojis] = useState(true);
  // Últimos valores confirmados no banco — usados para não sobrescrever um nome
  // customizado com o padrão de fábrica quando o usuário limpa um campo sem querer.
  const valoresSalvosRef = useRef({ ...PADRAO });

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  const [erroImagem, setErroImagem] = useState('');
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['nome_sistema', 'nome_pessoa_1', 'nome_pessoa_2', 'icone_app_base64', 'membros', 'mostrar_emojis'])
      .then(({ data }) => {
        const valores = { ...PADRAO };
        for (const row of data ?? []) {
          if (row.chave === 'nome_sistema' && row.valor) valores.nomeSistema = row.valor;
          if (row.chave === 'nome_pessoa_1' && row.valor) valores.nomePessoa1 = row.valor;
          if (row.chave === 'nome_pessoa_2' && row.valor) valores.nomePessoa2 = row.valor;
          if (row.chave === 'membros' && row.valor) valores.membros = row.valor;
          if (row.chave === 'icone_app_base64' && row.valor) setIconeAppBase64(row.valor);
          if (row.chave === 'mostrar_emojis') setMostrarEmojis(row.valor !== '0');
        }
        valoresSalvosRef.current = valores;
        setNomeSistema(valores.nomeSistema);
        setNomePessoa1(valores.nomePessoa1);
        setNomePessoa2(valores.nomePessoa2);
        setMembros(valores.membros);
        setCarregando(false);
      });
  }, []);

  async function selecionarImagem(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErroImagem('');
    try {
      const { base64, mimeType } = await fileParaIconeQuadrado(file);
      setIconeAppBase64(`data:${mimeType};base64,${base64}`);
    } catch {
      setErroImagem('Não foi possível ler essa imagem. Tente outro arquivo.');
    } finally {
      e.target.value = '';
    }
  }

  function removerImagem() {
    setIconeAppBase64('');
  }

  async function salvar() {
    setSalvando(true);
    setSalvo(false);
    setErroSalvar('');

    // Campo deixado em branco: mantém o último valor salvo em vez de gravar
    // o padrão de fábrica por cima de um nome já customizado.
    const anteriores = valoresSalvosRef.current;
    const valorNomeSistema = nomeSistema.trim() || anteriores.nomeSistema;
    const valorNomePessoa1 = nomePessoa1.trim() || anteriores.nomePessoa1;
    const valorNomePessoa2 = nomePessoa2.trim() || anteriores.nomePessoa2;
    const valorMembros = membros.trim() || anteriores.membros;

    // Renomear um membro só troca o rótulo do dropdown — o nome antigo continua
    // gravado como texto em cada transação/receita já lançada. Sem esta etapa o
    // histórico ficaria órfão, como se fosse outra pessoa.
    const renomeacao = detectarRenomeacao(
      parseMembros(anteriores.membros),
      parseMembros(valorMembros),
    );
    if (renomeacao) {
      const { de, para } = renomeacao;
      const [{ count: qtdTransacoes }, { count: qtdReceitas }] = await Promise.all([
        supabase.from('transacoes').select('id', { count: 'exact', head: true }).eq('criado_por', de),
        supabase.from('receitas_recorrentes').select('id', { count: 'exact', head: true }).eq('criado_por', de),
      ]);
      const total = (qtdTransacoes ?? 0) + (qtdReceitas ?? 0);

      // Confirmação humana porque a intenção é indecidível pelo código: trocar
      // "Ana" por "Bruno" pode ser corrigir o nome da mesma pessoa (renomear o
      // histórico) ou substituir quem usa o app (preservar o histórico da Ana).
      if (total > 0) {
        const partes = [
          qtdTransacoes ? `${qtdTransacoes} transação${qtdTransacoes > 1 ? 'ões' : ''}` : '',
          qtdReceitas ? `${qtdReceitas} receita${qtdReceitas > 1 ? 's' : ''} recorrente${qtdReceitas > 1 ? 's' : ''}` : '',
        ].filter(Boolean).join(' e ');

        const aplicar = await confirmar(
          `${partes} ${total > 1 ? 'estão' : 'está'} lançad${total > 1 ? 'os' : 'o'} como "${de}".\n\n` +
          `Atualizar o histórico para "${para}", ou manter como "${de}" (use se "${para}" for outra pessoa)?`,
          {
            titulo: `Renomear "${de}" no histórico?`,
            rotulo: 'Atualizar histórico',
            rotuloCancelar: 'Manter',
            perigo: false,
          }
        );

        if (aplicar) {
          // Antes de gravar a configuração: se falhar, nada muda e o próximo
          // salvar detecta a renomeação de novo. Na ordem inversa, a lista já
          // teria mudado e a detecção nunca mais aconteceria.
          const [{ error: erroT }, { error: erroR }] = await Promise.all([
            supabase.from('transacoes').update({ criado_por: para }).eq('criado_por', de),
            supabase.from('receitas_recorrentes').update({ criado_por: para }).eq('criado_por', de),
          ]);
          if (erroT || erroR) {
            setSalvando(false);
            setErroSalvar('Não foi possível atualizar o histórico. Nada foi alterado — tente de novo.');
            return;
          }
        }
      }
    }

    const now = new Date().toISOString();
    const rows = [
      { chave: 'nome_sistema', valor: valorNomeSistema, updated_at: now },
      { chave: 'nome_pessoa_1', valor: valorNomePessoa1, updated_at: now },
      { chave: 'nome_pessoa_2', valor: valorNomePessoa2, updated_at: now },
      { chave: 'membros', valor: valorMembros, updated_at: now },
      { chave: 'icone_app_base64', valor: iconeAppBase64, updated_at: now },
      { chave: 'mostrar_emojis', valor: mostrarEmojis ? '1' : '0', updated_at: now },
    ];
    const { error } = await supabase.from('configuracoes').upsert(rows, { onConflict: 'chave' });
    setSalvando(false);

    if (error) {
      setErroSalvar('Não foi possível salvar. Tente novamente.');
      return;
    }

    valoresSalvosRef.current = {
      nomeSistema: valorNomeSistema,
      nomePessoa1: valorNomePessoa1,
      nomePessoa2: valorNomePessoa2,
      membros: valorMembros,
    };
    setNomeSistema(valorNomeSistema);
    setNomePessoa1(valorNomePessoa1);
    setNomePessoa2(valorNomePessoa2);
    setMembros(valorMembros);
    setMembrosCache(parseMembros(valorMembros));
    setMostrarEmojisCache(mostrarEmojis);
    setPersonalizacaoCache({
      nomeSistema: valorNomeSistema,
      nomePessoa1: valorNomePessoa1,
      nomePessoa2: valorNomePessoa2,
      iconeAppBase64,
    });
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2500);
  }

  if (carregando) {
    return <div className="h-64 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  return (
    <div className="card p-6 space-y-5">
      <div className="flex items-center gap-2 pb-2">
        <span className="p-2 rounded-xl bg-primary/10"><Brush size={16} className="text-primary" /></span>
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">Personalização</p>
          <p className="text-xs text-zinc-500">Nome do sistema, nomes exibidos no menu e logo.</p>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3">
        <div className="col-span-2 lg:col-span-1">
          <label className="label">Nome do sistema</label>
          <input
            type="text"
            className="input"
            placeholder="Meca Finance"
            value={nomeSistema}
            onChange={e => setNomeSistema(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Nome (1º)</label>
          <input
            type="text"
            className="input"
            placeholder="Pessoa 1"
            value={nomePessoa1}
            onChange={e => setNomePessoa1(e.target.value)}
          />
        </div>
        <div>
          <label className="label">Nome (2º, em destaque)</label>
          <input
            type="text"
            className="input"
            placeholder="Pessoa 2"
            value={nomePessoa2}
            onChange={e => setNomePessoa2(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="label">Membros da família</label>
        <input
          type="text"
          className="input"
          placeholder="Ana, João"
          value={membros}
          onChange={e => setMembros(e.target.value)}
        />
        <p className="text-xs text-zinc-500 mt-1.5">
          Separados por vírgula. São as opções do campo &quot;quem lançou&quot; ao cadastrar
          transações, receitas e importações.
        </p>
      </div>

      <div>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 accent-primary"
            checked={mostrarEmojis}
            onChange={e => setMostrarEmojis(e.target.checked)}
          />
          <span className="text-sm text-zinc-900 dark:text-white">Mostrar emojis das categorias</span>
        </label>
        <p className="text-xs text-zinc-500 mt-1.5">
          Desmarque para uma interface só com texto e cores. O ícone continua salvo em
          cada categoria, apenas deixa de aparecer.
        </p>
      </div>

      <div>
        <label className="label">Logo do menu (opcional)</label>
        <div className="flex items-center gap-3">
          <div className="w-14 h-14 rounded-xl border border-zinc-200 dark:border-white/5 bg-zinc-100 dark:bg-[#18181B] flex items-center justify-center overflow-hidden shrink-0">
            {iconeAppBase64
              ? <img src={iconeAppBase64} alt="Logo" className="w-full h-full object-cover" />
              : <ImageIcon size={20} className="text-zinc-400" />}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => inputArquivoRef.current?.click()}
              className="btn-ghost text-sm py-2 px-3 border border-zinc-300 dark:border-white/10"
            >
              Escolher imagem
            </button>
            {iconeAppBase64 && (
              <button
                type="button"
                onClick={removerImagem}
                className="btn-ghost text-sm py-2 px-3 border border-zinc-300 dark:border-white/10 flex items-center gap-1.5"
              >
                <Trash2 size={13} /> Remover
              </button>
            )}
          </div>
          <input
            ref={inputArquivoRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={selecionarImagem}
          />
        </div>
        <p className="text-xs text-zinc-500 mt-1.5">
          A imagem é cortada no centro em formato quadrado — é assim que ela aparece
          como ícone do app na tela inicial do celular.
        </p>
        {erroImagem && <p className="text-xs text-rose-500 mt-2">{erroImagem}</p>}
      </div>

      {erroSalvar && (
        <div className="flex items-center gap-2 p-3 rounded-xl text-xs bg-rose-500/10 border border-rose-500/20 text-rose-700">
          <X size={14} className="shrink-0" />
          <span>{erroSalvar}</span>
        </div>
      )}

      <div className="pt-2">
        <button
          onClick={salvar}
          disabled={salvando}
          className="btn-primary flex items-center justify-center gap-2 py-2.5 px-5"
        >
          {salvando ? <Loader2 size={15} className="animate-spin" /> : salvo ? <Check size={15} /> : <Save size={15} />}
          {salvo ? 'Salvo!' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}
