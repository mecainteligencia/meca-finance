'use client';

import { useRef, useState } from 'react';
import { X, Loader2, QrCode, PencilLine, Camera } from 'lucide-react';
import { apiFetch } from '@/lib/api-fetch';
import { aplicarApelidos, salvarCompra } from '@/lib/compras';
import type { ComprasProduto, NfceParseResult } from '@/types';
import ConferenciaItens, { type ItemConferencia } from './ConferenciaItens';
import SeletorProduto from './SeletorProduto';
import Portal from '@/components/ui/Portal';
import DateField from '@/components/ui/DateField';
import { fileParaBase64 } from '@/lib/imagem';

interface Props {
  produtos: ComprasProduto[];
  onClose: () => void;
  onSalvo: () => void;
}

type Aba = 'cupom' | 'foto' | 'manual';

function hoje(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Roda `fn` segurando o wake lock da tela. Com a tela apagada o celular congela
 * a página e a leitura do cupom morre no meio — manter a tela acesa enquanto a
 * IA responde é o que evita perder a importação. Sem suporte, roda normal.
 */
async function comTelaAcesa<T>(fn: () => Promise<T>): Promise<T> {
  let lock: WakeLockSentinel | null = null;
  try {
    lock = (await navigator.wakeLock?.request('screen')) ?? null;
  } catch {
    /* negado ou sem suporte: segue sem a trava */
  }
  try {
    return await fn();
  } finally {
    lock?.release().catch(() => {});
  }
}

export default function RegistrarCompraModal({ produtos, onClose, onSalvo }: Props) {
  const [aba, setAba] = useState<Aba>('cupom');
  const [erro, setErro] = useState<string | null>(null);
  const [processando, setProcessando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const fotoInputRef = useRef<HTMLInputElement>(null);

  // Conferência (compartilhada entre cupom e foto)
  const [itens, setItens] = useState<ItemConferencia[] | null>(null);
  const [dataCompra, setDataCompra] = useState(hoje());
  const [chaveNfe, setChaveNfe] = useState<string | null>(null);

  // Fluxo NFC-e (link)
  const [url, setUrl] = useState('');

  // Fluxo manual
  const [mProdutoId, setMProdutoId] = useState('');
  const [mValor, setMValor] = useState('');
  const [mData, setMData] = useState(hoje());

  const produtosPayload = produtos.map((p) => ({ id: p.id, nome: p.nome }));

  /** Recebe o resultado de qualquer fonte (link ou foto) e monta a conferência. */
  async function carregarConferencia(parsed: NfceParseResult) {
    const comApelidos = await aplicarApelidos(parsed.itens ?? []);
    setDataCompra(parsed.data || hoje());
    setChaveNfe(parsed.chave_nfe ?? null);
    setItens(
      comApelidos.map((it) => ({
        nome_cupom: it.nome_cupom,
        valor: it.valor,
        quantidade: it.quantidade ?? null,
        produto_id: it.produto_id_sugerido,
        novoProdutoNome: '',
        confianca: it.confianca,
      }))
    );
  }

  async function processarCupom() {
    if (!url.trim() || processando) return;
    setErro(null);
    setProcessando(true);
    try {
      await comTelaAcesa(async () => {
        const resp = await apiFetch('/api/compras/parse-nfce', {
          method: 'POST',
          body: JSON.stringify({ url: url.trim(), produtos: produtosPayload }),
        });
        const dados = await resp.json();
        if (!resp.ok) throw new Error(dados.error ?? 'Falha ao ler a nota.');
        await carregarConferencia(dados as NfceParseResult);
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao processar o cupom.');
    } finally {
      setProcessando(false);
    }
  }

  async function processarFoto(file: File) {
    setErro(null);
    setProcessando(true);
    try {
      await comTelaAcesa(async () => {
        const { base64, mimeType } = await fileParaBase64(file);
        const resp = await apiFetch('/api/compras/parse-cupom-imagem', {
          method: 'POST',
          body: JSON.stringify({ base64, mimeType, produtos: produtosPayload }),
        });
        const dados = await resp.json();
        if (!resp.ok) throw new Error(dados.error ?? 'Falha ao ler a foto.');
        await carregarConferencia(dados as NfceParseResult);
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao processar a foto.');
    } finally {
      setProcessando(false);
    }
  }

  async function confirmarConferencia() {
    if (!itens || salvando) return;
    setErro(null);
    setSalvando(true);
    try {
      await salvarCompra(
        {
          data: dataCompra,
          origem: 'cupom',
          total: itens.reduce((s, it) => s + (it.valor || 0), 0),
          chave_nfe: chaveNfe,
        },
        itens.map((it) => ({
          produto_id: it.produto_id,
          novoProdutoNome: it.novoProdutoNome || undefined,
          valor: it.valor,
          quantidade: it.quantidade,
          nome_cupom: it.nome_cupom,
        }))
      );
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar a compra.');
      setSalvando(false);
    }
  }

  async function salvarManual() {
    const valor = parseFloat(mValor);
    if (!mProdutoId || !valor || salvando) {
      setErro('Escolha o produto e informe um valor.');
      return;
    }
    setErro(null);
    setSalvando(true);
    try {
      await salvarCompra(
        { data: mData, origem: 'manual', total: valor },
        [{ produto_id: mProdutoId, valor }]
      );
      onSalvo();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao salvar a compra.');
      setSalvando(false);
    }
  }

  function trocarAba(nova: Aba) {
    setAba(nova);
    setErro(null);
    setItens(null);
  }

  /** Enquanto a IA lê o cupom, fechar o modal jogaria a leitura fora. */
  const ocupado = processando || salvando;

  const tabs: { id: Aba; label: string; icon: typeof QrCode }[] = [
    { id: 'cupom', label: 'Link', icon: QrCode },
    { id: 'foto', label: 'Foto', icon: Camera },
    { id: 'manual', label: 'Manual', icon: PencilLine },
  ];

  return (
    <Portal>
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => { if (!ocupado) onClose(); }}
    >
      <div
        className="card w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-display font-semibold text-zinc-900 dark:text-white">
            Registrar compra
          </h2>
          <button
            onClick={onClose}
            disabled={ocupado}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors disabled:opacity-30"
          >
            <X size={18} />
          </button>
        </div>

        {erro && (
          <div className="mb-3 text-sm text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
            {erro}
          </div>
        )}

        {processando && (
          <div className="mb-3 text-xs text-zinc-500 dark:text-[#888] bg-zinc-100 dark:bg-white/5 rounded-xl px-3 py-2">
            Mantenha o app aberto até terminar — se sair ou bloquear a tela, a leitura se perde.
          </div>
        )}

        {itens ? (
          /* Conferência (cupom ou foto) */
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs text-zinc-500 dark:text-[#888]">Data da compra</span>
              <DateField value={dataCompra} onChange={setDataCompra} className="input w-full mt-1" />
            </label>
            <ConferenciaItens itens={itens} produtos={produtos} onChange={setItens} />
            <div className="flex gap-2">
              <button
                onClick={() => setItens(null)}
                className="py-2.5 px-4 rounded-xl text-sm font-medium border border-zinc-200 dark:border-white/10
                           text-zinc-600 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors"
              >
                Voltar
              </button>
              <button
                onClick={confirmarConferencia}
                disabled={salvando || itens.length === 0}
                className="btn-primary flex-1 flex items-center justify-center gap-2 py-2.5 disabled:opacity-40"
              >
                {salvando ? <><Loader2 size={16} className="animate-spin" /> Salvando...</> : 'Confirmar compra'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Abas */}
            <div className="flex gap-1 p-1 rounded-2xl bg-zinc-100 dark:bg-white/5 mb-4">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => trocarAba(id)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                    aba === id ? 'bg-white dark:bg-white/10 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-500 dark:text-[#888]'
                  }`}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>

            {aba === 'cupom' && (
              <div className="space-y-3">
                <p className="text-sm text-zinc-500 dark:text-[#B8B8B8]">
                  Cole o link do QR Code do cupom fiscal (NFC-e).
                </p>
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://..."
                  className="input w-full"
                />
                <button
                  onClick={processarCupom}
                  disabled={processando || !url.trim()}
                  className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 disabled:opacity-40"
                >
                  {processando ? <><Loader2 size={16} className="animate-spin" /> Processando...</> : 'Ler nota'}
                </button>
              </div>
            )}

            {aba === 'foto' && (
              <div className="space-y-3">
                <p className="text-sm text-zinc-500 dark:text-[#B8B8B8]">
                  Tire uma foto do cupom fiscal ou escolha uma imagem. A IA lê os itens.
                </p>
                {/* Sem `capture`: com ele o iOS abre a câmera direto, sem oferecer a galeria. */}
                <input
                  ref={fotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) processarFoto(file);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => fotoInputRef.current?.click()}
                  disabled={processando}
                  className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 disabled:opacity-40"
                >
                  {processando ? <><Loader2 size={16} className="animate-spin" /> Lendo foto...</> : <><Camera size={16} /> Tirar foto / escolher</>}
                </button>
              </div>
            )}

            {aba === 'manual' && (
              <div className="space-y-3">
                <div>
                  <span className="text-xs text-zinc-500 dark:text-[#888]">Produto</span>
                  <div className="mt-1">
                    <SeletorProduto
                      produtos={produtos}
                      produtoId={mProdutoId || null}
                      novo={false}
                      onProduto={setMProdutoId}
                    />
                  </div>
                </div>
                <div className="flex gap-3">
                  <label className="block flex-1">
                    <span className="text-xs text-zinc-500 dark:text-[#888]">Valor</span>
                    <input
                      type="number"
                      step="0.01"
                      value={mValor}
                      onChange={(e) => setMValor(e.target.value)}
                      placeholder="0,00"
                      className="input w-full mt-1 tabular-nums"
                    />
                  </label>
                  <label className="block flex-1">
                    <span className="text-xs text-zinc-500 dark:text-[#888]">Data</span>
                    <DateField value={mData} onChange={setMData} className="input w-full mt-1" />
                  </label>
                </div>
                <button
                  onClick={salvarManual}
                  disabled={salvando}
                  className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 disabled:opacity-40"
                >
                  {salvando ? <><Loader2 size={16} className="animate-spin" /> Salvando...</> : 'Salvar compra'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
    </Portal>
  );
}
