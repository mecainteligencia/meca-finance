'use client';

import { useState, useEffect } from 'react';
import { Sparkles, Save, Check, X, Loader2, Eye, EyeOff, ExternalLink, ShieldAlert } from 'lucide-react';
import { falhou } from '@/components/ui/confirmar';
import { supabase } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';

type Provedor = 'gemini' | 'openrouter' | 'custom';

interface Preset {
  id: Provedor;
  label: string;
  baseUrl: string;
  modelos: { id: string; label: string }[];
  modelosVisao: { id: string; label: string }[];
  linkChave: string;
  labelChave: string;
  placeholderChave: string;
  /** O que o provedor pode fazer com o que é enviado. Conferir a política de cada um ao mexer aqui: elas mudam. */
  privacidade: string;
}

const PRESETS: Preset[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    // Chaves novas não acessam mais a família 2.5 (404 desde dez/2026); o próprio Google indica este.
    modelos: [{ id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (grátis) ⭐' }],
    modelosVisao: [{ id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (grátis, lê imagens) ⭐' }],
    linkChave: 'https://aistudio.google.com/apikey',
    labelChave: 'Gerar chave gratuita no Google AI Studio',
    placeholderChave: 'AIza...',
    privacidade: 'No plano gratuito, o Google pode usar o que você envia (descrições, valores, fotos de comprovantes) para melhorar os produtos dele, e pessoas da equipe podem ler esse conteúdo. Com faturamento ativado na chave, isso não acontece.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    // openrouter/free escolhe a cada pedido um modelo grátis que esteja no ar e saiba o que o pedido
    // precisa (inclusive ler imagem): a lista de grátis muda e assim ninguém fica com modelo tirado do ar.
    modelos: [
      { id: 'openrouter/free', label: 'Roteador grátis (escolhe sozinho) ⭐' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (grátis)' },
      { id: 'qwen/qwen3-next-80b-a3b-instruct:free', label: 'Qwen3 80B Instruct (grátis)' },
      { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (grátis, serve texto e imagem)' },
    ],
    modelosVisao: [
      { id: 'openrouter/free', label: 'Roteador grátis (escolhe sozinho) ⭐' },
      { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (grátis, lê imagens)' },
      { id: 'nvidia/nemotron-nano-12b-v2-vl:free', label: 'Nemotron Nano VL (grátis, rápido)' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (pago, melhor leitura)' },
    ],
    linkChave: 'https://openrouter.ai/keys',
    labelChave: 'Gerar chave gratuita no OpenRouter',
    placeholderChave: 'sk-or-v1-...',
    privacidade: 'Os modelos gratuitos do OpenRouter rodam em empresas que podem guardar e usar o que você envia (descrições, valores, fotos de comprovantes) para treinar modelos. Modelos pagos costumam não fazer isso; confira em openrouter.ai/settings/privacy.',
  },
  {
    id: 'custom',
    label: 'Outro',
    baseUrl: '',
    modelos: [],
    modelosVisao: [],
    linkChave: '',
    labelChave: '',
    placeholderChave: 'Chave de API...',
    privacidade: 'O que você envia (descrições, valores, fotos de comprovantes) vai para esse provedor. Confira na política dele se os dados podem ser usados para treinar modelos.',
  },
];

function detectarProvedor(baseUrl: string): Provedor {
  if (baseUrl.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (baseUrl.includes('openrouter.ai')) return 'openrouter';
  return 'custom';
}

export default function AIConfigForm() {
  // A chave salva nunca volta ao navegador: o campo só recebe uma chave nova.
  const [apiKey, setApiKey] = useState('');
  const [temChave, setTemChave] = useState(false);
  const [baseUrl, setBaseUrl] = useState('https://generativelanguage.googleapis.com/v1beta/openai');
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [modelVisao, setModelVisao] = useState('gemini-3.5-flash-lite');
  const [provedor, setProvedor] = useState<Provedor>('gemini');
  const [mostrarKey, setMostrarKey] = useState(false);

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [testando, setTestando] = useState(false);
  const [resultadoTeste, setResultadoTeste] = useState<{ ok: boolean; msg: string } | null>(null);
  const [modelosLiberados, setModelosLiberados] = useState<string[]>([]);

  /** Lista que o provedor libera para a chave salva; vira sugestão nos campos de modelo. */
  function carregarModelos() {
    apiFetch('/api/ai-models').then(r => r.ok ? r.json() : null).then(d => setModelosLiberados(d?.modelos ?? []));
  }

  useEffect(() => {
    apiFetch('/api/config/segredos').then(r => r.ok ? r.json() : null).then(d => setTemChave(!!d?.temChaveIA));
    carregarModelos();
    supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['ai_base_url', 'ai_model', 'ai_model_visao'])
      .then(({ data }) => {
        let temVisao = false;
        let modeloTexto = '';
        for (const row of data ?? []) {
          if (row.chave === 'ai_base_url' && row.valor) {
            setBaseUrl(row.valor);
            setProvedor(detectarProvedor(row.valor));
          }
          if (row.chave === 'ai_model' && row.valor) { setModel(row.valor); modeloTexto = row.valor; }
          if (row.chave === 'ai_model_visao' && row.valor) { setModelVisao(row.valor); temVisao = true; }
        }
        // Sem modelo de visão salvo: espelha o de texto (comportamento antigo).
        if (!temVisao && modeloTexto) setModelVisao(modeloTexto);
        setCarregando(false);
      });
  }, []);

  function aplicarPreset(preset: Preset) {
    setProvedor(preset.id);
    if (preset.baseUrl) setBaseUrl(preset.baseUrl);
    if (preset.modelos.length > 0 && preset.id !== 'custom') setModel(preset.modelos[0].id);
    if (preset.modelosVisao.length > 0 && preset.id !== 'custom') setModelVisao(preset.modelosVisao[0].id);
    setResultadoTeste(null);
  }

  /** Grava (ou, com '', remove) a chave pelo servidor. */
  async function gravarChave(valor: string): Promise<boolean> {
    const res = await apiFetch('/api/config/segredos', { method: 'POST', body: JSON.stringify({ acao: 'chave-ia', valor }) });
    if (!res.ok) { await falhou({ error: true }, 'salvar a chave'); return false; }
    setTemChave(!!valor.trim());
    setApiKey('');
    return true;
  }

  async function salvar() {
    setSalvando(true);
    setSalvo(false);
    if (apiKey.trim() && !(await gravarChave(apiKey))) return setSalvando(false);
    const now = new Date().toISOString();
    const erro = await falhou(await supabase.from('configuracoes').upsert(
      [
        { chave: 'ai_base_url', valor: baseUrl, updated_at: now },
        { chave: 'ai_model', valor: model, updated_at: now },
        { chave: 'ai_model_visao', valor: modelVisao, updated_at: now },
      ],
      { onConflict: 'chave' }
    ));
    setSalvando(false);
    if (erro) return;
    carregarModelos();
    setSalvo(true);
    setTimeout(() => setSalvo(false), 2500);
  }

  async function testar() {
    setTestando(true);
    setResultadoTeste(null);
    await salvar();
    const res = await apiFetch('/api/test-ai', { method: 'POST' });
    const data = await res.json();
    if (data.ok) setResultadoTeste({ ok: true, msg: `Conexão OK — modelo respondeu: "${data.resposta}"` });
    else setResultadoTeste({ ok: false, msg: data.error ?? 'Falha no teste' });
    setTestando(false);
  }

  if (carregando) {
    return <div className="h-64 flex items-center justify-center"><div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>;
  }

  const presetAtivo = PRESETS.find(p => p.id === provedor);

  return (
    <div className="card p-6 space-y-5">
      <div className="flex items-center gap-2 pb-2">
        <span className="p-2 rounded-xl bg-primary/10"><Sparkles size={16} className="text-primary" /></span>
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">Provedor de IA</p>
          <p className="text-xs text-zinc-500">Opcional. Liga as funções de IA dentro do app: sugerir categorias, ler comprovantes, chat. Sem chave, todo o resto funciona.</p>
        </div>
      </div>

      {/* Seleção de provedor */}
      <div>
        <label className="label">Provedor</label>
        <div className="flex gap-2 flex-wrap">
          {PRESETS.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => aplicarPreset(p)}
              className={`px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
                provedor === p.id
                  ? 'border-primary/40 text-[#131316] dark:text-[#131316]'
                  : 'bg-zinc-100 dark:bg-[#18181B] border-zinc-200 dark:border-white/5 text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-200 dark:hover:bg-white/5'
              }`}
              style={provedor === p.id ? { background: 'rgb(var(--cor-primaria))', boxShadow: '0 0 16px rgb(var(--cor-primaria)/0.3)' } : {}}
            >
              {p.id === 'gemini' && '🔷 '}
              {p.id === 'openrouter' && '🔀 '}
              {p.label}
            </button>
          ))}
        </div>
        {provedor === 'gemini' && (
          <p className="text-xs text-emerald-600 mt-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            O Gemini 3.5 Flash Lite é gratuito e suporta análise de imagens (comprovantes, boletos). Ideal para este app.
          </p>
        )}
      </div>

      {/* Chave de API */}
      <div>
        <label className="label">Chave de API</label>
        <div className="relative">
          <input
            type={mostrarKey ? 'text' : 'password'}
            className="input pr-10 font-mono text-sm"
            placeholder={temChave ? 'Chave salva. Cole outra só para trocar.' : (presetAtivo?.placeholderChave ?? 'Chave de API...')}
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
          />
          <button
            type="button"
            onClick={() => setMostrarKey(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-700"
          >
            {mostrarKey ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        {temChave && (
          <button type="button" onClick={() => gravarChave('')} className="text-xs text-zinc-500 hover:text-rose-500 mt-1.5 mr-3">
            Remover chave salva
          </button>
        )}
        {presetAtivo?.linkChave && (
          <a
            href={presetAtivo.linkChave}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary-hover mt-1.5"
          >
            {presetAtivo.labelChave} <ExternalLink size={11} />
          </a>
        )}
        {presetAtivo && (
          <div className="flex items-start gap-2 mt-3 p-3 rounded-xl text-xs bg-amber-500/10 text-amber-700/90 dark:text-amber-300/90 border border-amber-500/20">
            <ShieldAlert size={14} className="mt-0.5 shrink-0" />
            <span>
              <strong>Privacidade.</strong> {presetAtivo.privacidade} O app funciona sem IA: só a leitura de fotos, o chat, a análise do mês e as sugestões automáticas dependem dela.
            </span>
          </div>
        )}
      </div>

      {/* Base URL */}
      <div>
        <label className="label">Endpoint (Base URL)</label>
        <input
          type="text"
          className="input font-mono text-sm"
          value={baseUrl}
          onChange={e => {
            setBaseUrl(e.target.value);
            setProvedor(detectarProvedor(e.target.value));
          }}
        />
        <p className="text-xs text-zinc-400 mt-1">
          {provedor === 'gemini'
            ? 'URL compatível com OpenAI usada pelo Google AI Studio.'
            : provedor === 'openrouter'
            ? 'OpenRouter roteia para vários modelos com uma única chave.'
            : 'Qualquer provedor compatível com a API OpenAI.'}
        </p>
      </div>

      {/* Modelo de texto */}
      <div>
        <label className="label">Modelo de texto</label>
        <input
          type="text"
          className="input font-mono text-sm"
          value={model}
          onChange={e => setModel(e.target.value)}
        />
        {presetAtivo && presetAtivo.modelos.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {presetAtivo.modelos.map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModel(m.id)}
                className={`text-xs px-2 py-1 rounded-lg border transition-colors ${
                  model === m.id
                    ? 'border-primary/40 text-[#131316]'
                    : 'bg-zinc-100 dark:bg-[#18181B] border-zinc-200 dark:border-white/5 text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-200 dark:hover:bg-white/5'
                }`}
                style={model === m.id ? { background: 'rgb(var(--cor-primaria))' } : {}}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
        {modelosLiberados.length > 0 && (
          <select className="input text-sm mt-2" value="" onChange={e => e.target.value && setModel(e.target.value)}>
            <option value="">Outros modelos do provedor ({modelosLiberados.length})…</option>
            {modelosLiberados.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        )}
        <p className="text-xs text-zinc-400 mt-2">
          Chat, sugestões de categoria e classificação. Pode ser um modelo só de texto.
        </p>
      </div>

      {/* Modelo de visão */}
      <div>
        <label className="label">Modelo de visão (leitura de fotos)</label>
        <input
          type="text"
          className="input font-mono text-sm"
          value={modelVisao}
          onChange={e => setModelVisao(e.target.value)}
        />
        {presetAtivo && presetAtivo.modelosVisao.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {presetAtivo.modelosVisao.map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModelVisao(m.id)}
                className={`text-xs px-2 py-1 rounded-lg border transition-colors ${
                  modelVisao === m.id
                    ? 'border-primary/40 text-[#131316]'
                    : 'bg-zinc-100 dark:bg-[#18181B] border-zinc-200 dark:border-white/5 text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-200 dark:hover:bg-white/5'
                }`}
                style={modelVisao === m.id ? { background: 'rgb(var(--cor-primaria))' } : {}}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
        {modelosLiberados.length > 0 && (
          <select className="input text-sm mt-2" value="" onChange={e => e.target.value && setModelVisao(e.target.value)}>
            <option value="">Outros modelos do provedor ({modelosLiberados.length})…</option>
            {modelosLiberados.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        )}
        <p className="text-xs text-zinc-400 mt-2">
          Leitura de comprovantes, cupons e extratos por foto. <strong>Precisa ser um modelo multimodal (que enxerga imagens)</strong>, senão o envio de fotos falha.
        </p>
      </div>

      {resultadoTeste && (
        <div className={`flex items-start gap-2 p-3 rounded-xl text-xs ${
          resultadoTeste.ok
            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300'
            : 'bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300'
        }`}>
          {resultadoTeste.ok
            ? <Check size={14} className="mt-0.5 shrink-0" />
            : <X size={14} className="mt-0.5 shrink-0" />}
          <span>{resultadoTeste.msg}</span>
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <button
          onClick={salvar}
          disabled={salvando}
          className="btn-primary flex-1 flex items-center justify-center gap-2 py-2.5"
        >
          {salvando ? <Loader2 size={15} className="animate-spin" /> : salvo ? <Check size={15} /> : <Save size={15} />}
          {salvo ? 'Salvo!' : 'Salvar'}
        </button>
        <button
          onClick={testar}
          disabled={testando}
          className="btn-ghost flex items-center justify-center gap-2 py-2.5 px-4 border border-zinc-300"
        >
          {testando ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
          Testar conexão
        </button>
      </div>

      <p className="text-xs text-zinc-400 border-t border-zinc-200 pt-4">
        A chave fica salva no seu banco Supabase privado e é usada apenas no servidor — nunca aparece no navegador.
      </p>
    </div>
  );
}
