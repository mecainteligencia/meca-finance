'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Upload, Camera, Loader2, Check, X, RotateCcw,
  Sparkles, AlertCircle, CheckCircle2, AlertTriangle, Trash2, Copy,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { apagarTransacoes } from '@/lib/pagamentos';
import { apiFetch } from '@/lib/api-fetch';
import { dataFaturaDe, formatarMoeda, hojeISO, isoData } from '@/lib/dateUtils';
import { useMembros } from '@/lib/membros';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';
import type { Categoria, MetodoPagamento } from '@/types';
import type { ImageTransactionResult } from '@/app/api/read-image/route';
import { fileParaBase64 } from '@/lib/imagem';
import DateField from '@/components/ui/DateField';


interface Props {
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  onSalvo?: () => void;
}

interface DuplicataDetectada {
  id: string;
  descricao: string;
  valor: number;
  data_transacao: string;
  motivo: string;
}

type Etapa = 'upload' | 'analisando' | 'confirmar' | 'salvo';

function formatarData(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export default function ImageImport({ categorias, metodos, onSalvo }: Props) {
  const NOMES = useMembros();
  const [etapa, setEtapa] = useState<Etapa>('upload');
  const [previa, setPrevia] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ImageTransactionResult | null>(null);
  const [erro, setErro] = useState('');

  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const [data, setData] = useState('');
  const [tipo, setTipo] = useState<'despesa' | 'receita'>('despesa');
  const mostrarEmojis = useMostrarEmojis();
  const [categoriaId, setCategoriaId] = useState('');
  const [metodoId, setMetodoId] = useState('');
  const [criadoPor, setCriadoPor] = useState('');
  // Mês da fatura corrigido à mão ("YYYY-MM"). Vazio = usa o palpite do dia_fechamento.
  const [mesFatura, setMesFatura] = useState('');

  // Trocar data ou método invalida a correção manual: o palpite volta a valer.
  function trocarData(v: string) { setData(v); setMesFatura(''); }
  function trocarMetodo(v: string) { setMetodoId(v); setMesFatura(''); }

  const faturaEfetiva = () => dataFaturaDe(data, metodos.find(m => m.id === metodoId), mesFatura);

  const [salvando, setSalvando] = useState(false);
  const [verificandoDuplicatas, setVerificandoDuplicatas] = useState(false);
  const [duplicatasEncontradas, setDuplicatasEncontradas] = useState<DuplicataDetectada[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);

  function aplicarResultado(r: ImageTransactionResult) {
    setResultado(r);
    setDescricao(r.descricao ?? '');
    setValor(Math.abs(r.valor ?? 0).toString());
    setData(r.data ?? hojeISO());
    setTipo(r.tipo ?? 'despesa');

    if (r.categoria_sugerida) {
      const cat = categorias.find(c =>
        c.nome.toLowerCase().includes(r.categoria_sugerida!.toLowerCase()) ||
        r.categoria_sugerida!.toLowerCase().includes(c.nome.toLowerCase())
      );
      if (cat) setCategoriaId(cat.id);
    }

    if (r.metodo_sugerido) {
      const met = metodos.find(m =>
        m.nome.toLowerCase().includes(r.metodo_sugerido!.toLowerCase()) ||
        r.metodo_sugerido!.toLowerCase().includes(m.nome.toLowerCase())
      );
      if (met) setMetodoId(met.id);
    }
  }

  async function processar(file: File) {
    setErro('');

    const reader = new FileReader();
    reader.onload = e => setPrevia(e.target?.result as string);
    reader.readAsDataURL(file);

    setEtapa('analisando');

    try {
      const { base64, mimeType } = await fileParaBase64(file);
      const res = await apiFetch('/api/read-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64, mimeType,
          categorias: categorias.map(c => ({ id: c.id, nome: c.nome })),
          metodos: metodos.map(m => ({ id: m.id, nome: m.nome })),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? 'Falha na análise');
      }

      aplicarResultado(await res.json());
      setEtapa('confirmar');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao analisar imagem');
      setEtapa('upload');
    }
  }

  function handleFile(file: File) {
    if (!file.type.startsWith('image/')) { setErro('Selecione uma imagem (JPG, PNG, WEBP, etc.)'); return; }
    if (file.size > 10 * 1024 * 1024) { setErro('Imagem muito grande. Máximo 10MB.'); return; }
    processar(file);
  }

  // Comprovante vindo do "Compartilhar" do celular: o service worker guardou a
  // imagem no cache e abriu esta tela com ?compartilhado=1 (ver public/sw.js).
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('compartilhado') || !('caches' in window)) return;
    window.history.replaceState(null, '', '/importar?tab=imagem');
    (async () => {
      const cache = await caches.open('compartilhado');
      const res = await cache.match('/compartilhado/arquivo');
      if (!res) return;
      await cache.delete('/compartilhado/arquivo');
      const blob = await res.blob();
      const nome = decodeURIComponent(res.headers.get('X-Nome') ?? 'comprovante');
      handleFile(new File([blob], nome, { type: blob.type || 'image/jpeg' }));
    })().catch(() => setErro('Não consegui abrir a imagem compartilhada. Tente escolher o arquivo aqui.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- roda uma vez, ao abrir a tela
  }, []);

  // ── Persistência real no banco ───────────────────────────────────────────
  async function persistir() {
    setSalvando(true);
    const valorNum = parseFloat(valor.replace(',', '.'));
    const valorFinal = tipo === 'despesa' ? -Math.abs(valorNum) : Math.abs(valorNum);

    const dataFatura = faturaEfetiva();

    const { error } = await supabase.from('transacoes').insert({
      descricao: descricao.trim(), valor: valorFinal,
      data_transacao: data, data_fatura: dataFatura,
      categoria_id: categoriaId, metodo_pagamento_id: metodoId, criado_por: criadoPor || NOMES[0],
    });

    if (error) {
      setErro('Erro ao salvar. Tente novamente.');
      setSalvando(false);
      return;
    }

    await supabase.from('regras_categorizacao').upsert(
      { termo_busca: descricao.trim().toLowerCase(), categoria_id_sugerida: categoriaId, metodo_pagamento_id_sugerido: metodoId },
      { onConflict: 'termo_busca' }
    );

    setSalvando(false);
    setEtapa('salvo');
    onSalvo?.();
  }

  // ── Verifica duplicatas antes de salvar ──────────────────────────────────
  async function verificarESalvar() {
    if (!categoriaId || !metodoId || !descricao) {
      setErro('Preencha categoria, método e descrição.');
      return;
    }
    setErro('');
    setVerificandoDuplicatas(true);

    try {
      const valorNum = parseFloat(valor.replace(',', '.'));
      const valorFinal = tipo === 'despesa' ? -Math.abs(valorNum) : Math.abs(valorNum);

      // Janela de ±10 dias
      const [y, mo, d] = data.split('-').map(Number);
      const base = new Date(y, mo - 1, d);
      const dataMin = new Date(base); dataMin.setDate(dataMin.getDate() - 10);
      const dataMax = new Date(base); dataMax.setDate(dataMax.getDate() + 10);

      // Tolerância de 5% no valor
      const vMin = Math.min(valorFinal * 0.95, valorFinal * 1.05);
      const vMax = Math.max(valorFinal * 0.95, valorFinal * 1.05);

      const { data: candidatos } = await supabase
        .from('transacoes')
        .select('id, descricao, valor, data_transacao')
        .gte('data_transacao', isoData(dataMin))
        .lte('data_transacao', isoData(dataMax))
        .gte('valor', vMin)
        .lte('valor', vMax);

      if (!candidatos?.length) {
        setVerificandoDuplicatas(false);
        await persistir();
        return;
      }

      // Chama IA para confirmar duplicatas
      const pares = candidatos.map((c, i) => ({
        indice: i,
        novo: { descricao: descricao.trim(), valor: valorFinal, data },
        existente: { descricao: c.descricao, valor: c.valor, data: c.data_transacao },
      }));

      const res = await apiFetch('/api/detect-duplicates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pares }),
      });

      if (res.ok) {
        const { suspeitos } = await res.json();
        if (suspeitos?.length > 0) {
          const dups: DuplicataDetectada[] = suspeitos.map((s: { indice: number; motivo: string }) => ({
            id: candidatos[s.indice].id,
            descricao: candidatos[s.indice].descricao,
            valor: candidatos[s.indice].valor,
            data_transacao: candidatos[s.indice].data_transacao,
            motivo: s.motivo,
          }));
          setDuplicatasEncontradas(dups);
          setVerificandoDuplicatas(false);
          return;
        }
      }
    } catch { /* falha silenciosa — segue com o save */ }

    setVerificandoDuplicatas(false);
    await persistir();
  }

  // ── Ações de resolução de duplicata ─────────────────────────────────────
  async function substituirExistente(idExistente: string) {
    await apagarTransacoes('id', [idExistente]);
    setDuplicatasEncontradas([]);
    await persistir();
  }

  async function salvarMesmoAssim() {
    setDuplicatasEncontradas([]);
    await persistir();
  }

  function cancelarESomenteManter() {
    setDuplicatasEncontradas([]);
    recomecar();
  }

  function recomecar() {
    setEtapa('upload');
    setPrevia(null);
    setResultado(null);
    setErro('');
    setDuplicatasEncontradas([]);
    setDescricao(''); setValor(''); setData(''); setCategoriaId(''); setMetodoId(''); setMesFatura('');
    if (inputRef.current) inputRef.current.value = '';
  }

  // ── ETAPA: UPLOAD ────────────────────────────────────────────────────────
  if (etapa === 'upload') {
    return (
      <div className="space-y-4">
        {erro && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            <AlertCircle size={15} /> {erro}
          </div>
        )}
        <div
          className="card border-2 border-dashed border-zinc-300 dark:border-white/10 p-10 text-center cursor-pointer hover:border-primary/50 hover:bg-primary/5 transition-all"
          onClick={() => inputRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(f); }}
        >
          {/* Sem `capture`: com ele o iOS abre a câmera direto, sem oferecer a galeria. */}
          <input ref={inputRef} type="file" accept="image/*" className="hidden"
            onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])} />
          <div className="flex justify-center gap-4 mb-4">
            <Upload size={28} className="text-zinc-400" />
            <Camera size={28} className="text-zinc-400" />
          </div>
          <p className="font-semibold text-zinc-700">Arraste ou toque para enviar</p>
          <p className="text-sm text-zinc-500 mt-1">Foto de comprovante, boleto, recibo, extrato</p>
          <p className="text-xs text-zinc-400 mt-3">JPG, PNG, WEBP · até 10MB</p>
        </div>
        <div className="flex items-start gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs text-primary">
          <Sparkles size={13} className="mt-0.5 shrink-0" />
          <span>A IA lê os dados da imagem e preenche o formulário automaticamente. Para PIX e transferências genéricas, você escolhe a categoria.</span>
        </div>
      </div>
    );
  }

  // ── ETAPA: ANALISANDO ───────────────────────────────────────────────────
  if (etapa === 'analisando') {
    return (
      <div className="space-y-4">
        {previa && <img src={previa} alt="Prévia" className="rounded-xl max-h-64 object-contain mx-auto border border-zinc-200" />}
        <div className="flex flex-col items-center gap-3 py-8">
          <div className="w-10 h-10 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          <p className="text-sm font-medium text-zinc-600">Analisando imagem com IA...</p>
          <p className="text-xs text-zinc-400">Extraindo dados do comprovante</p>
        </div>
      </div>
    );
  }

  // ── ETAPA: CONFIRMAR ────────────────────────────────────────────────────
  if (etapa === 'confirmar') {
    const valorNum = parseFloat(valor.replace(',', '.')) || 0;
    const valorFinal = tipo === 'despesa' ? -Math.abs(valorNum) : Math.abs(valorNum);

    return (
      <div className="space-y-4 animate-fade-in">
        <div className="flex gap-4">
          {previa && (
            <img src={previa} alt="Comprovante" className="w-28 h-28 object-cover rounded-xl border border-zinc-200 shrink-0" />
          )}
          <div className="flex-1">
            {resultado?.transferencia_interna && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg text-xs mb-2 bg-sky-50 text-sky-700 border border-sky-200">
                <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                <span>
                  <strong>Transferência entre suas contas.</strong> Esse dinheiro já conta como receita
                  na conta de origem — não lance de novo, senão duplica.
                </span>
              </div>
            )}
            {resultado && (
              <div className={`flex items-start gap-2 p-2.5 rounded-lg text-xs mb-2 ${
                resultado.confianca === 'alta' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' :
                resultado.confianca === 'media' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20' :
                'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
              }`}>
                <Sparkles size={11} className="mt-0.5 shrink-0" />
                <span>
                  <strong>Confiança {resultado.confianca}.</strong>
                  {resultado.precisa_categoria && ' Parece PIX/transferência — selecione a categoria.'}
                  {resultado.observacoes && ` ${resultado.observacoes}`}
                </span>
              </div>
            )}
            <p className="text-xs text-zinc-500">Confira os dados extraídos e corrija se necessário:</p>
          </div>
        </div>

        {/* Tipo + Quem */}
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="label">Tipo</label>
            <div className="flex rounded-xl overflow-hidden border border-zinc-300 dark:border-white/10">
              <button type="button" onClick={() => setTipo('despesa')} className={`flex-1 py-2 text-sm font-medium ${tipo === 'despesa' ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' : 'bg-transparent text-zinc-500 dark:text-[#888]'}`}>Despesa</button>
              <button type="button" onClick={() => setTipo('receita')} className={`flex-1 py-2 text-sm font-medium ${tipo === 'receita' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-transparent text-zinc-500 dark:text-[#888]'}`}>Receita</button>
            </div>
          </div>
          <div className="flex-1">
            <label className="label">Lançado por</label>
            <select className="input" value={criadoPor || NOMES[0]} onChange={e => setCriadoPor(e.target.value)}>
              {NOMES.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="label">Descrição</label>
          <input className="input" value={descricao} onChange={e => setDescricao(e.target.value)} />
        </div>

        <div className="flex gap-3">
          <div className="flex-1">
            <label className="label">Valor (R$)</label>
            <input type="number" step="0.01" min="0" className="input" value={valor} onChange={e => setValor(e.target.value)} />
          </div>
          <div className="flex-1">
            <label className="label">Data</label>
            <DateField value={data} onChange={trocarData} />
          </div>
        </div>

        <div>
          <label className="label flex items-center gap-1.5">
            Categoria
            {resultado?.precisa_categoria && !categoriaId && (
              <span className="text-amber-600 text-[10px] font-bold uppercase tracking-wider">← obrigatório</span>
            )}
          </label>
          <select
            className={`input ${resultado?.precisa_categoria && !categoriaId ? 'ring-2 ring-amber-400 border-amber-300' : ''}`}
            value={categoriaId} onChange={e => setCategoriaId(e.target.value)}
          >
            <option value="">Selecionar...</option>
            {categorias.map(c => <option key={c.id} value={c.id}>{rotuloCategoria(c, mostrarEmojis)}</option>)}
          </select>
        </div>

        <div>
          <label className="label">Forma de pagamento</label>
          <select className="input" value={metodoId} onChange={e => trocarMetodo(e.target.value)}>
            <option value="">Selecionar...</option>
            {metodos.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
        </div>

        {metodos.find(m => m.id === metodoId)?.tipo === 'cartao_credito' && (
          <div>
            <label className="label">Cai na fatura de</label>
            <DateField mode="month" value={faturaEfetiva().slice(0, 7)} onChange={setMesFatura} />
          </div>
        )}

        {erro && <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{erro}</div>}

        {/* ── Card de duplicatas detectadas ── */}
        {duplicatasEncontradas.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3 animate-fade-in">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle size={16} className="shrink-0" />
              <p className="text-sm font-semibold">Possível duplicata detectada</p>
            </div>
            <p className="text-xs text-amber-700/80 dark:text-amber-300/80">{duplicatasEncontradas[0].motivo}</p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {/* Transação existente */}
              <div className="bg-white dark:bg-[#18181B] rounded-lg border border-amber-500/20 p-3 space-y-1">
                <p className="font-semibold text-zinc-600 uppercase tracking-wider text-[10px]">Existente no banco</p>
                <p className="font-medium text-zinc-800 dark:text-white leading-snug">{duplicatasEncontradas[0].descricao}</p>
                <p className="text-zinc-500">{formatarMoeda(Math.abs(duplicatasEncontradas[0].valor))}</p>
                <p className="text-zinc-400">{formatarData(duplicatasEncontradas[0].data_transacao)}</p>
              </div>
              {/* Nova transação */}
              <div className="bg-white dark:bg-[#18181B] rounded-lg border border-primary/20 p-3 space-y-1">
                <p className="font-semibold text-primary uppercase tracking-wider text-[10px]">Nova (da imagem)</p>
                <p className="font-medium text-zinc-800 dark:text-white leading-snug">{descricao}</p>
                <p className="text-zinc-500">{formatarMoeda(Math.abs(valorFinal))}</p>
                <p className="text-zinc-400">{formatarData(data)}</p>
              </div>
            </div>

            <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">O que deseja fazer?</p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => substituirExistente(duplicatasEncontradas[0].id)}
                disabled={salvando}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500 text-white text-xs font-medium hover:bg-rose-600 transition-colors"
              >
                <Trash2 size={13} />
                Excluir a existente e salvar a nova (da imagem)
              </button>
              <button
                onClick={cancelarESomenteManter}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500 text-white text-xs font-medium hover:bg-emerald-600 transition-colors"
              >
                <Check size={13} />
                Manter a existente e cancelar esta
              </button>
              <button
                onClick={salvarMesmoAssim}
                disabled={salvando}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-200 dark:bg-white/10 text-zinc-800 dark:text-zinc-200 text-xs font-medium hover:bg-zinc-300 dark:hover:bg-white/15 transition-colors"
              >
                <Copy size={13} />
                Salvar mesmo assim (manter as duas)
              </button>
            </div>
          </div>
        )}

        {/* Botões principais — ocultados durante resolução de duplicata */}
        {duplicatasEncontradas.length === 0 && (
          <div className="flex gap-3">
            <button onClick={recomecar} className="btn-ghost flex items-center gap-2 border border-zinc-200">
              <RotateCcw size={14} /> Nova imagem
            </button>
            <button
              onClick={verificarESalvar}
              disabled={salvando || verificandoDuplicatas || !descricao || !categoriaId || !metodoId}
              className="btn-primary flex-1 flex items-center justify-center gap-2"
            >
              {(salvando || verificandoDuplicatas) ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              {verificandoDuplicatas ? 'Verificando...' : salvando ? 'Salvando...' : 'Salvar lançamento'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // ── ETAPA: SALVO ────────────────────────────────────────────────────────
  return (
    <div className="text-center py-12 space-y-4 animate-fade-in">
      <CheckCircle2 size={44} className="mx-auto text-emerald-500" />
      <div>
        <p className="font-semibold text-zinc-800 dark:text-white">Lançamento salvo!</p>
        <p className="text-sm text-zinc-500 mt-1">{descricao}</p>
      </div>
      <button onClick={recomecar} className="btn-primary inline-flex items-center gap-2 mx-auto">
        <Camera size={15} /> Analisar outra imagem
      </button>
    </div>
  );
}
