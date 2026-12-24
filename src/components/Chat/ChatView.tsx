'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { Sparkles, PenLine, TrendingUp, HelpCircle, Trophy } from 'lucide-react';
import { apiFetch } from '@/lib/api-fetch';
import { inserirTransacao, inserirLote, montarPropostaImagem } from '@/lib/chatActions';
import { formatarMoeda } from '@/lib/dateUtils';
import { fileParaBase64 } from '@/lib/imagem';
import MessageBubble from './MessageBubble';
import ChatComposer from './ChatComposer';
import PropostaTransacaoCard from './PropostaTransacaoCard';
import PropostaLoteCard from './PropostaLoteCard';
import { useMembros } from '@/lib/membros';
import type {
  MensagemChat, PropostaTransacao, PropostaLote, ItemLote,
  Categoria, MetodoPagamento, OrigemReceita, ResumoDashboard, FiltroMes,
} from '@/types';

interface HistoricoItem { descricao: string; valor: number; data: string; mesGasto: string; dataCompra: string; quem: string | null; categoria: string | null; metodo: string | null }

/** Telas que o chat também enxerga: Livre (saldo − cartão não pago), Contas a Pagar do mês e Objetivos. */
export interface ExtrasChat {
  contas: { nome: string; saldo: number }[];
  cartaoNaoPago: { nome: string; valor: number }[];
  contasPagar: { nome: string; dia: number; valor: number; paga: boolean }[];
  objetivos: { nome: string; alvo: number; prazo: string | null; guardado: number | null }[];
}

interface Props {
  resumo: ResumoDashboard;
  resumoAnterior?: ResumoDashboard;
  extras?: ExtrasChat;
  historico?: HistoricoItem[];
  historicoDesde?: string;
  onAmpliarHistorico?: (desde: string) => Promise<HistoricoItem[]>;
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
  filtro: FiltroMes;
  onSalvo: () => void;
}

const SUGESTOES = [
  { icon: PenLine, texto: 'Gastei 45 no mercado hoje', hint: 'Cadastrar despesa' },
  { icon: TrendingUp, texto: 'Recebi 3200 de salário dia 5', hint: 'Cadastrar receita' },
  { icon: HelpCircle, texto: 'Quanto gastei esse mês?', hint: 'Consultar' },
  { icon: Trophy, texto: 'Qual foi minha maior despesa?', hint: 'Consultar' },
];

const uid = () => (globalThis.crypto?.randomUUID?.() ?? String(Math.random()));

const MAX_IMAGEM = 10 * 1024 * 1024;   // 10 MB

export default function ChatView({ resumo, resumoAnterior, extras, historico = [], historicoDesde, onAmpliarHistorico, categorias, metodos, origens, filtro, onSalvo }: Props) {
  const membros = useMembros();
  const [mensagens, setMensagens] = useState<MensagemChat[]>([]);
  const [input, setInput] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [propostaAtivaId, setPropostaAtivaId] = useState<string | null>(null);
  const [salvandoProposta, setSalvandoProposta] = useState(false);
  const [loteAtivoId, setLoteAtivoId] = useState<string | null>(null);
  const [salvandoLote, setSalvandoLote] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const ocupado = enviando || salvandoProposta || salvandoLote;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [mensagens, salvandoProposta, salvandoLote]);

  function addAssistant(conteudo: string, extra?: Partial<MensagemChat>): string {
    const id = uid();
    setMensagens(prev => [...prev, { id, autor: 'assistant', conteudo, ...extra }]);
    return id;
  }

  async function confirmarProposta(proposta: PropostaTransacao) {
    setSalvandoProposta(true);
    setErro('');
    const { ok, erro } = await inserirTransacao(proposta, metodos);
    setSalvandoProposta(false);
    if (!ok) { setErro(erro ?? 'Erro ao salvar.'); return; }
    setPropostaAtivaId(null);
    const sinal = proposta.tipo === 'despesa' ? '-' : '+';
    addAssistant(`✅ Lançado: ${proposta.descricao} — ${sinal}${formatarMoeda(proposta.valor)}`);
    onSalvo();
  }

  function cancelarProposta() {
    setPropostaAtivaId(null);
    addAssistant('Ok, cancelei. 👍');
  }

  async function enviarExtrato(file: File) {
    if (ocupado) return;
    if (!file.type.startsWith('image/')) { setErro('Envie uma imagem do extrato (JPG ou PNG).'); return; }
    if (file.size > MAX_IMAGEM) { setErro('Imagem muito grande (máximo 10 MB).'); return; }

    setMensagens(prev => [...prev, { id: uid(), autor: 'user', conteudo: `📄 ${file.name}` }]);
    setErro('');
    setEnviando(true);
    try {
      const { base64, mimeType } = await fileParaBase64(file);
      const res = await apiFetch('/api/parse-extrato', {
        method: 'POST',
        body: JSON.stringify({ base64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErro(data.error ?? 'Não consegui ler o extrato. Tente outra imagem.');
      } else {
        const lancamentos: { descricao: string; valor: number; data: string; tipo: 'despesa' | 'receita' }[] = data.lancamentos ?? [];
        if (lancamentos.length === 0) {
          addAssistant('Não encontrei lançamentos nesse extrato. Tente uma imagem mais nítida ou envie por partes.');
        } else {
          const itens: ItemLote[] = lancamentos.map(l => ({
            descricao: l.descricao, valor: l.valor, data: l.data, tipo: l.tipo,
            hash: '', duplicado: false, removido: false,
          }));
          const lote: PropostaLote = {
            itens,
            quantidade: itens.length,
            total: itens.reduce((s, i) => s + i.valor, 0),
            ignorados: 0,
          };
          const id = addAssistant(`Encontrei ${itens.length} lançamento${itens.length !== 1 ? 's' : ''}. Escolha o pagamento e quem, confira a lista e importe.`, { lote });
          setLoteAtivoId(id);
        }
      }
    } catch {
      setErro('Erro ao processar o extrato. Tente novamente.');
    }
    setEnviando(false);
  }

  async function confirmarLote(itens: ItemLote[], metodoId: string, criadoPor: string) {
    setSalvandoLote(true);
    setErro('');
    const { ok, inseridos, ignorados, erro } = await inserirLote(itens, metodoId, criadoPor, metodos);
    setSalvandoLote(false);
    if (!ok) { setErro(erro ?? 'Erro ao importar.'); return; }
    setLoteAtivoId(null);
    const extra = ignorados > 0 ? ` ${ignorados} já existia${ignorados !== 1 ? 'm' : ''} e foi/foram ignorado${ignorados !== 1 ? 's' : ''}.` : '';
    addAssistant(`✅ Importado${inseridos !== 1 ? 's' : ''} ${inseridos} lançamento${inseridos !== 1 ? 's' : ''}.${extra}`);
    onSalvo();
  }

  function cancelarLote() {
    setLoteAtivoId(null);
    addAssistant('Ok, cancelei a importação. 👍');
  }

  async function enviarImagem(file: File) {
    if (ocupado) return;
    if (!file.type.startsWith('image/')) { setErro('Envie uma imagem (JPG ou PNG).'); return; }
    if (file.size > MAX_IMAGEM) { setErro('Imagem muito grande (máximo 10 MB).'); return; }

    setMensagens(prev => [...prev, { id: uid(), autor: 'user', conteudo: `📎 ${file.name}` }]);
    setErro('');
    setEnviando(true);
    try {
      const { base64, mimeType } = await fileParaBase64(file);
      const res = await apiFetch('/api/read-image', {
        method: 'POST',
        body: JSON.stringify({
          base64,
          mimeType,
          categorias: categorias.map(c => ({ nome: c.nome })),
          metodos: metodos.map(m => ({ nome: m.nome })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErro(data.error ?? 'Não consegui ler a imagem. Tente outra foto ou digite os dados.');
      } else {
        const proposta = montarPropostaImagem(data, categorias, metodos);
        if (proposta.valor <= 0) {
          addAssistant('Não consegui identificar o valor nesse comprovante. Pode enviar uma foto mais nítida ou digitar os dados?');
        } else {
          const id = addAssistant('Encontrei isto no comprovante. Confere e confirma?', { proposta });
          setPropostaAtivaId(id);
        }
      }
    } catch {
      setErro('Erro ao processar a imagem. Tente novamente.');
    }
    setEnviando(false);
  }

  async function enviar(texto?: string) {
    const msg = (texto ?? input).trim();
    if (!msg || ocupado) return;

    const userMsg: MensagemChat = { id: uid(), autor: 'user', conteudo: msg };
    const convo = [...mensagens, userMsg];
    setMensagens(convo);
    setInput('');
    setErro('');
    setEnviando(true);

    const perguntar = async (hist: HistoricoItem[], desde?: string) => {
      const res = await apiFetch('/api/assistant', {
        method: 'POST',
        body: JSON.stringify({
          mensagens: convo.map(m => ({ role: m.autor, content: m.conteudo })),
          contexto: {
            mes: filtro.mes,
            ano: filtro.ano,
            resumo,
            resumoAnterior,
            extras,
            historico: hist,
            historicoDesde: desde,
            categorias: categorias.map(c => ({ id: c.id, nome: c.nome, orcamento: c.limite_orcamento })),
            metodos: metodos.map(m => ({ id: m.id, nome: m.nome })),
            origens: origens.map(o => ({ id: o.id, nome: o.nome })),
            membros: [...membros],
          },
          temPropostaPendente: !!propostaAtivaId,
        }),
      });
      return { res, data: await res.json() };
    };

    try {
      let { res, data } = await perguntar(historico, historicoDesde);

      // A IA pediu um período fora da janela padrão: busca e refaz a pergunta (uma vez só).
      if (res.ok && data.tipo === 'buscar_historico' && onAmpliarHistorico) {
        const desde = `${data.desde ?? '2000-01'}-01`;
        ({ res, data } = await perguntar(await onAmpliarHistorico(desde), desde));
      }

      if (!res.ok) {
        setErro(data.error ?? 'Erro ao obter resposta.');
      } else if (data.tipo === 'proposta_transacao' && data.proposta) {
        const id = addAssistant(data.conteudo ?? '', { proposta: data.proposta });
        setPropostaAtivaId(id);
      } else if (data.tipo === 'confirmar') {
        const ativa = mensagens.find(m => m.id === propostaAtivaId)?.proposta;
        if (ativa) await confirmarProposta(ativa);
        else addAssistant('Não há nenhuma transação pendente para confirmar.');
      } else if (data.tipo === 'cancelar') {
        if (propostaAtivaId) cancelarProposta();
        else addAssistant('Não há nada pendente para cancelar.');
      } else {
        addAssistant(data.conteudo ?? 'Não entendi. Pode reformular?');
      }
    } catch {
      setErro('Erro de conexão. Tente novamente.');
    }

    setEnviando(false);
  }

  const vazio = mensagens.length === 0 && !ocupado;

  return (
    <div className="relative flex flex-col h-[calc(100dvh-var(--nav-mobile)-48px)] lg:h-[calc(100vh-120px)] max-w-2xl w-full mx-auto rounded-3xl border border-zinc-200/80 dark:border-white/[0.06] bg-white/90 dark:bg-[#141416]/95 shadow-xl shadow-black/[0.04] dark:shadow-black/40 overflow-hidden">
      {/* Brilho ambiente */}
      <div aria-hidden className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[440px] h-[240px] rounded-full opacity-[0.16] blur-3xl"
        style={{ background: 'radial-gradient(circle, rgb(var(--cor-primaria)), transparent 70%)' }} />

      {/* Header */}
      <div className="relative flex items-center gap-3 px-5 py-3.5 border-b border-zinc-100 dark:border-white/[0.06]">
        <span className="relative flex items-center justify-center w-9 h-9 rounded-xl shrink-0"
          style={{ background: 'linear-gradient(135deg, rgb(var(--cor-primaria)/0.28), rgb(var(--cor-primaria-escura)/0.08))' }}>
          <Sparkles size={16} className="text-primary" />
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-primary border-2 border-white dark:border-[#141416]" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-display font-bold text-zinc-900 dark:text-white tracking-tight">Assistente Financeiro</p>
          <p className="text-[11px] text-zinc-400 dark:text-[#888]">Cadastre, fotografe ou pergunte — conversando</p>
        </div>
      </div>

      {/* Mensagens */}
      <div ref={scrollRef} className="relative flex-1 overflow-y-auto px-4 py-4 space-y-3.5">
        {vazio ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-2 animate-fade-in">
            <span className="flex items-center justify-center w-16 h-16 rounded-2xl mb-4"
              style={{ background: 'linear-gradient(135deg, rgb(var(--cor-primaria)/0.22), rgb(var(--cor-primaria-escura)/0.06))' }}>
              <Sparkles size={26} className="text-primary" />
            </span>
            <h2 className="text-lg font-display font-bold text-zinc-900 dark:text-white tracking-tight">Como posso ajudar?</h2>
            <p className="text-xs text-zinc-500 dark:text-[#888] mt-1.5 max-w-xs leading-relaxed">
              Escreva um gasto, toque em <span className="font-semibold text-zinc-600 dark:text-[#aaa]">+</span> para anexar um comprovante ou extrato, ou faça uma pergunta.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6 w-full max-w-md">
              {SUGESTOES.map(({ icon: Icon, texto, hint }) => (
                <button key={texto} onClick={() => enviar(texto)}
                  className="group flex items-center gap-3 text-left p-3 rounded-2xl border border-zinc-200 dark:border-white/[0.06] bg-white dark:bg-white/[0.02] hover:border-primary/40 hover:bg-primary/[0.05] transition-all duration-150 active:scale-[0.98]">
                  <span className="flex items-center justify-center w-8 h-8 rounded-xl bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-[#888] group-hover:bg-primary/15 group-hover:text-primary transition-colors shrink-0">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-zinc-800 dark:text-white truncate">{texto}</span>
                    <span className="block text-[10px] uppercase tracking-wide text-zinc-400 dark:text-[#666]">{hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <Link href="/configuracoes?tab=ia" className="mt-5 text-xs text-zinc-500 dark:text-[#888] underline underline-offset-2 hover:text-zinc-800 dark:hover:text-white">
              Prefere conversar no Claude ou no ChatGPT? Veja como conectar
            </Link>
          </div>
        ) : (
          <>
            {mensagens.map(m => (
              <MessageBubble key={m.id} autor={m.autor} conteudo={m.conteudo}>
                {m.proposta && m.id === propostaAtivaId && (
                  <PropostaTransacaoCard
                    proposta={m.proposta}
                    categorias={categorias}
                    metodos={metodos}
                    origens={origens}
                    membros={membros}
                    salvando={salvandoProposta}
                    onConfirm={confirmarProposta}
                    onCancel={cancelarProposta}
                  />
                )}
                {m.lote && m.id === loteAtivoId && (
                  <PropostaLoteCard
                    lote={m.lote}
                    metodos={metodos}
                    membros={membros}
                    salvando={salvandoLote}
                    onConfirm={confirmarLote}
                    onCancel={cancelarLote}
                  />
                )}
              </MessageBubble>
            ))}

            {ocupado && (
              <div className="flex justify-start animate-fade-in">
                <div className="bg-zinc-100 dark:bg-white/[0.06] rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-1">
                  {[0, 150, 300].map(d => (
                    <span key={d} className="w-1.5 h-1.5 rounded-full bg-zinc-400 dark:bg-[#888] animate-bounce"
                      style={{ animationDelay: `${d}ms`, animationDuration: '1s' }} />
                  ))}
                  {(salvandoProposta || salvandoLote) && <span className="ml-1.5 text-[11px] text-zinc-400">Salvando…</span>}
                </div>
              </div>
            )}
          </>
        )}

        {erro && (
          <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-xl px-3 py-2 animate-fade-in">
            {erro}
          </div>
        )}
      </div>

      <ChatComposer value={input} onChange={setInput} onSend={() => enviar()} onImagem={enviarImagem} onExtrato={enviarExtrato} disabled={ocupado} />
    </div>
  );
}
