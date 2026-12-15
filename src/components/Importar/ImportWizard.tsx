'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Upload, FileText, ArrowRight, ArrowLeft, Check, AlertTriangle,
  Loader2, CheckCircle2, Copy, Ban, RotateCcw, ArrowLeftRight,
} from 'lucide-react';
import { supabase, buscarTudo } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-fetch';
import { formatarMoeda, formatarData, calcularDataFatura, isoData } from '@/lib/dateUtils';
import { useMembros } from '@/lib/membros';
import { useMostrarEmojis, rotuloCategoria } from '@/lib/emojis';
import {
  lerCsv, detectarMapeamento, processarLinhas, normalizarTexto, parseData, CAMPO_FITID, nomeParecido,
  type MapeamentoColunas, type LinhaImportada,
} from '@/lib/csvImport';
import { extrairContraparte } from '@/lib/contasInternas';
import { pareceOfx, decodificarOfx, lerOfx } from '@/lib/ofx';
import DateField from '@/components/ui/DateField';
import type { Categoria, MetodoPagamento, OrigemReceita, RegraCategorizacao } from '@/types';

interface Props {
  categorias: Categoria[];
  metodos: MetodoPagamento[];
  origens: OrigemReceita[];
}

type Etapa = 'upload' | 'mapear' | 'revisar' | 'concluido';
type TipoImportacao = 'extrato' | 'fatura' | null;

// Suspeita de duplicata que NÃO foi pega pelo hash (ex: lançamento manual, que não tem hash).
// 'regra' = determinística (valor + data próxima + descrição). 'ia' = desempate semântico.
// 'fraca' = só valor e data batem, sem IA para desempatar: aviso para conferir.
interface Suspeita {
  motivo: string;
  origem: 'regra' | 'ia' | 'fraca';
  existente: { descricao: string; valor: number; data: string; conta?: string };
}


// ── Dropdown customizado (evita o picker nativo do Mac com emojis) ──
interface OpcaoDropdown { id: string; label: string; icone?: string }

function DropdownSeletor({
  opcoes, valor, placeholder, corVazia, corSelecionada,
  onSelecionar, onCriarNovo,
}: {
  opcoes: OpcaoDropdown[];
  valor: string | null;
  placeholder: string;
  corVazia: string;
  corSelecionada: string;
  onSelecionar: (id: string) => void;
  onCriarNovo?: (nome: string) => Promise<void>;
}) {
  const [aberto, setAberto] = useState(false);
  const [sheet, setSheet] = useState(false); // no celular abre como painel fixo no rodapé
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0, abrirParaCima: false });
  const [busca, setBusca] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [criando, setCriando] = useState(false);
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function fechar(e: MouseEvent) {
      if (
        panelRef.current && !panelRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        setAberto(false);
        setBusca('');
        setCriando(false);
        setNovoNome('');
      }
    }
    if (aberto) document.addEventListener('mousedown', fechar);
    return () => document.removeEventListener('mousedown', fechar);
  }, [aberto]);

  // Reposiciona para cima se não couber abaixo (usa altura real após render)
  useEffect(() => {
    if (!aberto || sheet || !panelRef.current || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const alturaReal = panelRef.current.offsetHeight;
    const espacoAbaixo = window.innerHeight - r.bottom;
    if (espacoAbaixo < alturaReal && r.top > alturaReal) {
      setPos(p => ({ ...p, top: r.top + window.scrollY - alturaReal - 4 }));
    }
  }, [aberto, sheet]);

  function abrir() {
    if (!btnRef.current) return;
    const noCelular = window.matchMedia('(max-width: 639px)').matches;
    setSheet(noCelular);
    if (noCelular) {
      setAberto(v => !v);
      setBusca('');
      return;
    }
    const r = btnRef.current.getBoundingClientRect();
    const alturaDropdown = 280; // estimativa: input busca + itens + botão criar
    const espacoAbaixo = window.innerHeight - r.bottom;
    const abrirParaCima = espacoAbaixo < alturaDropdown && r.top > alturaDropdown;
    const top = abrirParaCima
      ? r.top + window.scrollY - alturaDropdown - 4
      : r.bottom + window.scrollY + 4;
    setPos({ top, left: r.right - 224 + window.scrollX, width: 224, abrirParaCima });
    setAberto(v => !v);
    setBusca('');
  }

  const selecionado = opcoes.find(o => o.id === valor);
  const filtradas = opcoes.filter(o =>
    o.label.toLowerCase().includes(busca.toLowerCase())
  );

  async function handleCriar() {
    if (!novoNome.trim() || !onCriarNovo) return;
    setSalvandoNovo(true);
    await onCriarNovo(novoNome.trim());
    setSalvandoNovo(false);
    setCriando(false);
    setNovoNome('');
    setAberto(false);
  }

  return (
    <div className="relative shrink-0 w-full sm:w-auto">
      <button
        ref={btnRef}
        type="button"
        onClick={abrir}
        className={`text-xs rounded-lg border px-2 py-2 sm:py-1.5 w-full sm:w-40 text-left truncate flex items-center gap-1 ${
          selecionado ? corSelecionada : corVazia
        }`}
      >
        {selecionado ? (
          <span className="truncate">{selecionado.label}</span>
        ) : (
          <span className="truncate">{placeholder}</span>
        )}
      </button>

      {aberto && sheet && <div className="fixed inset-0 z-[9998] bg-black/40" />}

      {aberto && (
        <div
          ref={panelRef}
          style={sheet ? undefined : { position: 'fixed', top: pos.top, left: pos.left, width: pos.width }}
          className={`z-[9999] bg-white dark:bg-[#1F2123] border border-zinc-200 dark:border-white/10 shadow-xl overflow-hidden ${
            sheet ? 'fixed inset-x-2 bottom-2 rounded-2xl' : 'rounded-xl'
          }`}>
          <div className="p-2 border-b border-zinc-100 dark:border-white/5">
            <input
              autoFocus={!sheet}
              type="text"
              placeholder="Buscar..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
              className="w-full text-xs px-2 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/5 dark:text-white border-0 outline-none placeholder:text-zinc-400"
            />
          </div>
          <div className="max-h-[50vh] sm:max-h-48 overflow-y-auto">
            <button
              type="button"
              onClick={() => { onSelecionar(''); setAberto(false); }}
              className={`w-full text-left text-xs px-3 py-3 sm:py-2 text-zinc-700 dark:text-[#B8B8B8] hover:bg-zinc-100 dark:hover:bg-white/5 ${!valor ? 'bg-zinc-100 dark:bg-white/5 font-medium' : ''}`}
            >
              {placeholder}
            </button>
            {filtradas.map(o => (
              <button
                key={o.id}
                type="button"
                onClick={() => { onSelecionar(o.id); setAberto(false); setBusca(''); }}
                className={`w-full text-left text-xs px-3 py-3 sm:py-2 hover:bg-zinc-100 dark:hover:bg-white/5 flex items-center gap-2 ${valor === o.id ? 'bg-primary/10 text-[#131316] dark:text-primary font-medium' : 'text-zinc-700 dark:text-[#B8B8B8]'}`}
              >
                <span className="truncate">{o.label}</span>
              </button>
            ))}
            {filtradas.length === 0 && !criando && (
              <p className="text-xs text-zinc-400 dark:text-[#555] px-3 py-2">Nenhum resultado</p>
            )}
          </div>
          {onCriarNovo && (
            <div className="border-t border-zinc-100 dark:border-white/5">
              {!criando ? (
                <button
                  type="button"
                  onClick={() => setCriando(true)}
                  className="w-full text-left text-xs px-3 py-2 text-primary hover:bg-primary/5 font-medium flex items-center gap-1"
                >
                  <span>+</span> Criar novo
                </button>
              ) : (
                <div className="p-2 flex gap-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder="Nome..."
                    value={novoNome}
                    onChange={e => setNovoNome(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleCriar()}
                    className="flex-1 text-xs px-2 py-1.5 rounded-lg bg-zinc-100 dark:bg-white/5 dark:text-white border-0 outline-none placeholder:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={handleCriar}
                    disabled={!novoNome.trim() || salvandoNovo}
                    className="text-xs px-2 py-1 rounded-lg text-[#131316] disabled:opacity-50"
                    style={{ background: 'rgb(var(--cor-primaria))' }}
                  >
                    {salvandoNovo ? '...' : 'OK'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ImportWizard({ categorias: categoriasProp, metodos, origens: origensProp }: Props) {
  const nomes = useMembros();
  const mostrarEmojis = useMostrarEmojis();
  const [categorias, setCategorias] = useState<Categoria[]>(categoriasProp);
  const [origens, setOrigens] = useState<OrigemReceita[]>(origensProp);
  const [etapa, setEtapa] = useState<Etapa>('upload');
  const [tipoImportacao, setTipoImportacao] = useState<TipoImportacao>(null);
  const [nomeArquivo, setNomeArquivo] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [linhasCruas, setLinhasCruas] = useState<Record<string, string>[]>([]);
  const [mapa, setMapa] = useState<Partial<MapeamentoColunas>>({});
  const [contaId, setContaId] = useState('');
  const [criadoPor, setCriadoPor] = useState('');
  const [mesFatura, setMesFatura] = useState(''); // "YYYY-MM" — só usado em tipoImportacao === 'fatura'

  const [linhas, setLinhas] = useState<LinhaImportada[]>([]);
  const [processando, setProcessando] = useState(false);
  const [resultado, setResultado] = useState({ inseridas: 0, ignoradas: 0, regras: 0 });
  // Saldo que o banco informa no OFX (LEDGERBAL). Gravado na conta ao concluir: é o saldo real.
  const [saldoOfx, setSaldoOfx] = useState<{ valor: string; data: string } | null>(null);
  const [saldoGravado, setSaldoGravado] = useState<{ valor: number; data: string } | null>(null);
  const [erroMsg, setErroMsg] = useState('');
  const [suspeitas, setSuspeitas] = useState<Record<number, Suspeita>>({});
  const [paresNaoChecados, setParesNaoChecados] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);

  const nomeConta = (id: string) => metodos.find(m => m.id === id)?.nome ?? 'Conta';

  // ---------------- Etapa 1: upload ----------------
  function handleArquivo(file: File) {
    setErroMsg('');
    setNomeArquivo(file.name);

    // Auto-detecta mês da fatura pelo nome do arquivo (ex: "Fatura2026-07-10.csv" → "2026-07")
    if (tipoImportacao === 'fatura') {
      const m = file.name.match(/(\d{4})[^0-9](\d{2})[^0-9](\d{2})/);
      if (m) setMesFatura(`${m[1]}-${m[2]}`);
    }

    // Lido em bytes: o OFX de banco brasileiro costuma vir em Windows-1252, e o
    // decodificador certo só se escolhe depois de ver o cabeçalho.
    file.arrayBuffer().then(bytes => {
      const inicio = new TextDecoder('latin1').decode(bytes.slice(0, 2000));
      const ofx = pareceOfx(file.name, inicio);
      // OFX vira as mesmas colunas Data/Descrição/Valor do CSV: o resto do fluxo é o mesmo.
      const { headers, linhas, saldo } = ofx
        ? lerOfx(decodificarOfx(bytes))
        : { ...lerCsv(new TextDecoder('utf-8').decode(bytes)), saldo: null };
      setSaldoOfx(saldo);
      if (!headers.length || !linhas.length) {
        setErroMsg(ofx
          ? 'Não encontrei lançamentos nesse OFX. Confira se o período exportado tem movimentação.'
          : 'Não consegui ler linhas desse arquivo. Confira se é um CSV válido.');
        return;
      }
      setHeaders(headers);
      setLinhasCruas(linhas);
      setMapa(detectarMapeamento(headers));
      setEtapa('mapear');
    });
  }

  // ---------------- Etapa 2 → 3: processar ----------------
  async function processar() {
    if (!mapa.data || !mapa.descricao || !mapa.valor || !contaId) {
      setErroMsg('Selecione a conta e mapeie as 3 colunas.');
      return;
    }
    if (tipoImportacao === 'fatura' && !mesFatura) {
      setErroMsg('Informe o mês desta fatura antes de continuar.');
      return;
    }
    setErroMsg('');
    setProcessando(true);

    // Período coberto por este arquivo. O fingerprint é `data|valor|descrição|conta`,
    // então só transações da MESMA conta dentro do MESMO período podem ter hash igual.
    // Buscar só essa fatia (em vez do banco inteiro) e paginar evita o teto de 1000
    // linhas do PostgREST, que silenciosamente quebraria a deduplicação.
    const datasArq = linhasCruas
      .map(l => parseData(l[mapa.data!] ?? ''))
      .filter((d): d is string => !!d)
      .sort();
    const dataMinArq = datasArq[0];
    const dataMaxArq = datasArq[datasArq.length - 1];

    const queryHashes = buscarTudo((de, ate) => {
      let q = supabase
        .from('transacoes')
        .select('hash_importacao')
        .eq('metodo_pagamento_id', contaId)
        .not('hash_importacao', 'is', null);
      if (dataMinArq && dataMaxArq) q = q.gte('data_transacao', dataMinArq).lte('data_transacao', dataMaxArq);
      return q.order('id').range(de, ate);
    });

    // 1) Carrega hashes existentes (anti-duplicata), parcelas já inseridas, regras (auto-categoria)
    //    e termos de transferência aprendidos (marcados pelo usuário em imports anteriores)
    const [{ data: existentes }, { data: parcelasExistentes }, { data: regras }, { data: termos }, { data: receitasAntigas }] = await Promise.all([
      queryHashes,
      buscarTudo((de, ate) => supabase.from('transacoes')
        .select('descricao, parcela_num, parcela_total, data_fatura')
        .eq('metodo_pagamento_id', contaId)
        .not('parcela_num', 'is', null)
        .order('id')
        .range(de, ate)),
      // As regras crescem a cada importação: paginado para não perder as passadas de 1000.
      buscarTudo((de, ate) => supabase.from('regras_categorizacao').select('*').order('id').range(de, ate)),
      supabase.from('transferencia_termos').select('termo'),
      // memória das receitas: mesma descrição → mesma origem da última vez
      supabase.from('transacoes').select('descricao, origem_receita_id')
        .not('origem_receita_id', 'is', null)
        .order('data_transacao', { ascending: false })
        .limit(1000),
    ]);
    const termosTransferencia = (termos ?? []).map(t => t.termo as string);

    const hashSet = new Set((existentes ?? []).map(r => r.hash_importacao as string));

    // FITIDs já gravados nesta conta (só OFX traz). Consulta à parte: num banco que
    // ainda não rodou o schema.sql novo, a coluna falta e só esta camada se perde.
    // Mesmo período do arquivo, como os hashes: uma lista de FITIDs na URL estouraria o tamanho.
    const fitidSet = new Set<string>();
    if (linhasCruas.some(l => l[CAMPO_FITID]) && dataMinArq && dataMaxArq) {
      const { data: comFitid } = await buscarTudo((de, ate) => supabase.from('transacoes')
        .select('fitid').eq('metodo_pagamento_id', contaId).not('fitid', 'is', null)
        .gte('data_transacao', dataMinArq).lte('data_transacao', dataMaxArq)
        .order('id').range(de, ate));
      for (const r of comFitid ?? []) fitidSet.add(r.fitid as string);
    }

    // Índice de parcelas pré-geradas: "descricaoNorm|num|total|aaaa-mm" → true
    const parcelasIdx = new Set(
      (parcelasExistentes ?? []).map(r =>
        `${normalizarTexto(r.descricao as string)}|${r.parcela_num}|${r.parcela_total}|${(r.data_fatura as string).slice(0, 7)}`
      )
    );

    // 2) Processa linhas (fingerprint + ordinal + duplicata)
    const { resultado: processadas } = processarLinhas(
      linhasCruas,
      mapa as MapeamentoColunas,
      contaId,
      hashSet,
      termosTransferencia,
      fitidSet,
    );

    // 3) Se fatura do cartão, inverter sinal: cobranças (positivo CSV) → despesa (negativo); extornos (negativo CSV) → receita (positivo)
    if (tipoImportacao === 'fatura') {
      for (const linha of processadas) {
        linha.valor = -linha.valor;
      }
    }

    // 3b) Cross-check por descrição+parcela+mês — authoritative para parcelados.
    // Parcelas diferentes de uma mesma compra têm o mesmo hash base (mesma data/valor/desc),
    // então o hash check sozinho não distingue "AMAZON 2/12" de "AMAZON 3/12".
    // Aqui usamos a chave descricao+num+total+mês como fonte de verdade:
    //  • se linha.duplicada=true mas esta combinação NÃO existe no banco → hash collision com
    //    parcela diferente → desmarcar como duplicata.
    //  • se linha.duplicada=false mas esta combinação JÁ existe → pre-gerada → marcar como duplicata.
    {
      const metodo = metodos.find(m => m.id === contaId);
      for (const linha of processadas) {
        if (!linha.parcelaNum || !linha.parcelaTotal) continue;

        let mesChave: string;
        if (mesFatura) {
          mesChave = mesFatura;
        } else {
          let dataFatura = linha.dataTransacao;
          if (metodo?.tipo === 'cartao_credito' && metodo.dia_fechamento) {
            const [y, mo, d] = linha.dataTransacao.split('-').map(Number);
            dataFatura = isoData(calcularDataFatura(new Date(y, mo - 1, d), metodo.dia_fechamento));
          }
          if (linha.parcelaNum > 1) {
            const [fy, fm] = dataFatura.split('-').map(Number);
            const totalMeses = (fm - 1) + (linha.parcelaNum - 1);
            const anoFat = fy + Math.floor(totalMeses / 12);
            const mesFat = (totalMeses % 12) + 1;
            dataFatura = `${anoFat}-${String(mesFat).padStart(2, '0')}-01`;
          }
          mesChave = dataFatura.slice(0, 7);
        }

        const chave = `${linha.descricaoNorm}|${linha.parcelaNum}|${linha.parcelaTotal}|${mesChave}`;
        if (linha.duplicada && !(linha.fitid && fitidSet.has(linha.fitid))) {
          // Hash bateu em algo no banco — verifica se é realmente ESTA parcela+mês.
          // Se não encontrar no índice, a colisão foi com parcela de número diferente → não é duplicata.
          if (!parcelasIdx.has(chave)) {
            linha.duplicada = false;
            linha.incluir = true;
          }
        } else {
          // Sem conflito de hash — ainda verifica se foi pré-gerada para este mês.
          if (parcelasIdx.has(chave)) {
            linha.duplicada = true;
            linha.incluir = false;
          }
        }
      }
    }

    // 4) Auto-categorização por regras (termo contido na descrição).
    // A mais específica vence: com "ifood" e "ifood mercado", o termo mais longo
    // decide. Pela ordem do id (UUID) o vencedor era sorteio. Termo com menos de
    // 3 letras ("pa") casaria com "padaria" e "papelaria": fica de fora.
    const regrasList = ((regras ?? []) as RegraCategorizacao[])
      .map(r => ({ ...r, termo_busca: normalizarTexto(r.termo_busca) }))
      .filter(r => r.termo_busca.length >= 3)
      .sort((a, b) => b.termo_busca.length - a.termo_busca.length);
    for (const linha of processadas) {
      for (const regra of regrasList) {
        if (linha.descricaoNorm.includes(regra.termo_busca)) {
          linha.categoriaId = regra.categoria_id_sugerida;
          linha.origemCategoria = 'regra';
          break;
        }
      }
    }

    // 4b) Origem das receitas pelo histórico (a mais recente vence)
    const origemPorDesc = new Map<string, string>();
    for (const r of receitasAntigas ?? []) {
      const norm = normalizarTexto(r.descricao as string);
      if (!origemPorDesc.has(norm)) origemPorDesc.set(norm, r.origem_receita_id as string);
    }
    for (const linha of processadas) {
      if (linha.valor >= 0) linha.origemReceita = origemPorDesc.get(linha.descricaoNorm) ?? null;
    }

    // 5) Sugestão de categoria via IA para transações sem regra
    const semCategoria = processadas.filter(l => !l.categoriaId && l.valor < 0 && !l.naoConta);
    if (semCategoria.length > 0) {
      try {
        // Histórico largo: a rota usa isto como memória de categorização e resolve
        // localmente tudo que já foi classificado antes, sem gastar chamada de IA.
        const { data: historicoBruto } = await supabase
          .from('transacoes')
          .select('descricao, categoria_id')
          .not('categoria_id', 'is', null)
          .order('data_transacao', { ascending: false })
          .limit(1000);

        const historico = (historicoBruto ?? []).map(t => ({
          descricao: t.descricao,
          categoria_id: t.categoria_id,
        }));

        // Dedup: índice → { descricaoNorm, descricao }
        const uniqMap = new Map<string, { norm: string; orig: string }>(); // norm → orig
        for (const l of semCategoria) {
          if (!uniqMap.has(l.descricaoNorm)) uniqMap.set(l.descricaoNorm, { norm: l.descricaoNorm, orig: l.descricao });
        }
        const uniqList = [...uniqMap.values()]; // índice i corresponde ao prompt
        const catPayload = categorias.map(c => ({ id: c.id, nome: c.nome }));
        const metPayload = metodos.map(m => ({ id: m.id, nome: m.nome, tipo: m.tipo }));

        // UMA única chamada batch — retorno por índice, sem ambiguidade de texto
        try {
          const res = await apiFetch('/api/suggest', {
            method: 'POST',
            body: JSON.stringify({
              descricoes: uniqList.map(u => u.orig),
              historico,
              categorias: catPayload,
              metodos: metPayload,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            console.error('[ImportWizard] Falha na sugestão IA (batch):', res.status, JSON.stringify(errData).slice(0, 1000));
          } else {
            const { sugestoes } = await res.json() as { sugestoes: { i: number; categoria_id?: string }[] };
            for (const s of sugestoes ?? []) {
              if (s.i == null || !s.categoria_id) continue;
              if (!categorias.some(c => c.id === s.categoria_id)) {
                console.warn('[ImportWizard] categoria_id inválida da IA:', s.categoria_id);
                continue;
              }
              const uniq = uniqList[s.i];
              if (!uniq) continue;
              // Aplica a sugestão a todas as linhas com a mesma descricaoNorm
              for (const l of processadas) {
                if (l.descricaoNorm === uniq.norm && !l.categoriaId) {
                  l.categoriaId = s.categoria_id;
                  l.origemCategoria = 'ia';
                }
              }
            }
          }
        } catch (err) {
          console.error('[ImportWizard] Erro na chamada batch de sugestão IA:', err);
        }
      } catch (err) {
        console.error('[ImportWizard] Erro no bloco de sugestão IA:', err);
      }
    }

    // 6) Possíveis duplicatas que o hash NÃO pega (ex: lançamento manual por foto/chat,
    //    que é gravado sem hash_importacao). Duas camadas:
    //    (a) determinística — valor + data próxima + descrição igual, contida ou com
    //        palavra em comum (nomeParecido). Sem IA, sem custo.
    //    (b) IA — só desempata o que sobrou (valor/data batem mas a descrição difere).
    //        Sem chave de IA, o que sobrou com data até 1 dia vira aviso fraco.
    const novasSuspeitas: Record<number, Suspeita> = {};
    let naoChecados = 0;
    try {
      if (processadas.length > 0) {
        const dataMin = processadas.reduce((m, l) => l.dataTransacao < m ? l.dataTransacao : m, processadas[0].dataTransacao);
        const dataMax = processadas.reduce((m, l) => l.dataTransacao > m ? l.dataTransacao : m, processadas[0].dataTransacao);
        const dMin = new Date(dataMin); dMin.setDate(dMin.getDate() - 3);
        const dMax = new Date(dataMax); dMax.setDate(dMax.getDate() + 3);

        // Sem filtro de conta de propósito: o hash inclui o metodo_pagamento_id, então
        // o mesmo extrato importado na conta errada passa batido pela deduplicação por hash.
        // Aqui é a única camada que enxerga esse caso.
        const { data: transacoesExistentes } = await buscarTudo((de, ate) => supabase
          .from('transacoes')
          .select('descricao, valor, data_transacao, metodo_pagamento_id, origem_importacao, parcela_num')
          .gte('data_transacao', dMin.toISOString().split('T')[0])
          .lte('data_transacao', dMax.toISOString().split('T')[0])
          .order('id')
          .range(de, ate));

        if (transacoesExistentes && transacoesExistentes.length > 0) {
          const centavos = (v: number) => Math.round(Math.abs(v) * 100);
          const diasEntre = (a: string, b: string) =>
            Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;

          const paresAmbiguos: Array<{
            indice: number;
            novo: { descricao: string; valor: number; data: string };
            existente: { descricao: string; valor: number; data: string; conta?: string };
          }> = [];

          for (let i = 0; i < processadas.length; i++) {
            const l = processadas[i];
            if (l.duplicada || l.naoConta) continue;

            // candidatos: mesmo valor (ao centavo) e até 3 dias de diferença
            const candidatos = transacoesExistentes.filter(t =>
              centavos(t.valor) === centavos(l.valor) && diasEntre(t.data_transacao, l.dataTransacao) <= 3
            );
            if (!candidatos.length) continue;

            // (a) descrição também bate → duplicata quase certa, sem precisar de IA
            const mesmaDescricao = (t: { descricao: string }) => {
              const tn = normalizarTexto(t.descricao);
              return tn === l.descricaoNorm || tn.includes(l.descricaoNorm) || l.descricaoNorm.includes(tn);
            };
            const igual = candidatos.find(mesmaDescricao);
            const exato = igual ?? candidatos.find(t => nomeParecido(t.descricao, l.descricao));
            if (exato) {
              const outraConta = exato.metodo_pagamento_id !== contaId;
              const nome = igual ? 'mesma descrição' : 'nome parecido';
              novasSuspeitas[i] = {
                origem: 'regra',
                motivo: (diasEntre(exato.data_transacao, l.dataTransacao) === 0
                  ? `Mesmo valor, mesma data e ${nome}`
                  : `Mesmo valor e ${nome}, data próxima`)
                  + (outraConta ? ' — lançada em OUTRA conta' : ''),
                existente: {
                  descricao: exato.descricao,
                  valor: exato.valor,
                  data: exato.data_transacao,
                  conta: nomeConta(exato.metodo_pagamento_id),
                },
              };
              // Já veio pelo Open Finance nesta conta: o texto do banco difere do CSV e o
              // hash não pega. Desmarca (parcela só com o mesmo número, senão a 3/10 do
              // CSV some por causa da 2/10 da Pluggy, que tem a mesma data de compra).
              if (!outraConta && exato.origem_importacao === 'pluggy'
                && (exato.parcela_num ?? null) === (l.parcelaNum ?? null)) {
                l.incluir = false;
                novasSuspeitas[i].motivo += ' — já veio pelo Open Finance, desmarcado';
              }
              continue;
            }

            // (b) valor e data batem, descrição difere → a IA decide
            paresAmbiguos.push({
              indice: i,
              novo: { descricao: l.descricao, valor: l.valor, data: l.dataTransacao },
              existente: {
                descricao: candidatos[0].descricao,
                valor: candidatos[0].valor,
                data: candidatos[0].data_transacao,
                conta: nomeConta(candidatos[0].metodo_pagamento_id),
              },
            });
          }

          // IA em lotes: o limite não é de negócio, é o prompt/token que não aguenta tudo
          // de uma vez. MAX_LOTES é uma guarda de custo — o que sobrar é reportado, não sumido.
          const LOTE = 20;
          const MAX_LOTES = 8;
          const lotes: (typeof paresAmbiguos)[] = [];
          for (let i = 0; i < paresAmbiguos.length; i += LOTE) lotes.push(paresAmbiguos.slice(i, i + LOTE));
          if (lotes.length > MAX_LOTES) {
            naoChecados = paresAmbiguos.length - MAX_LOTES * LOTE;
            lotes.length = MAX_LOTES;
          }

          for (const lote of lotes) {
            const res = await apiFetch('/api/detect-duplicates', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pares: lote }),
            });
            if (!res.ok) continue;
            const { suspeitos, semIA } = await res.json();
            if (semIA) {
              for (const par of lote) {
                if (diasEntre(par.existente.data, par.novo.data) > 1) continue;
                novasSuspeitas[par.indice] = { origem: 'fraca', motivo: 'Mesmo valor e data, mas outro nome. Confira', existente: par.existente };
              }
              continue;
            }
            for (const s of suspeitos ?? []) {
              const par = lote.find(p => p.indice === s.indice);
              if (!par) continue;
              novasSuspeitas[s.indice] = { origem: 'ia', motivo: s.motivo, existente: par.existente };
            }
          }
        }
      }
    } catch { /* silencioso — detecção extra nunca bloqueia o import */ }
    setSuspeitas(novasSuspeitas);
    setParesNaoChecados(naoChecados);

    setLinhas(processadas);
    setProcessando(false);
    setEtapa('revisar');
  }

  // ---------------- Etapa 3: edição da revisão ----------------
  function setCategoria(idx: number, categoriaId: string) {
    setLinhas(prev => {
      const descNorm = prev[idx].descricaoNorm;
      return prev.map((l, i) => {
        if (i === idx) return { ...l, categoriaId: categoriaId || null, origemCategoria: categoriaId ? 'manual' : 'nenhuma' };
        // propaga para outros itens com mesma descrição que não foram categorizados manualmente
        if (categoriaId && l.descricaoNorm === descNorm && l.origemCategoria !== 'manual' && l.valor < 0) {
          return { ...l, categoriaId, origemCategoria: 'regra' };
        }
        return l;
      });
    });
  }

  function setOrigemReceita(idx: number, origemId: string) {
    // propaga para as outras entradas com a mesma descrição ainda sem origem
    setLinhas(prev => prev.map((l, i) =>
      i === idx || (origemId && !l.origemReceita && l.valor >= 0 && l.descricaoNorm === prev[idx].descricaoNorm)
        ? { ...l, origemReceita: origemId || null } : l
    ));
  }

  async function criarCategoria(nome: string) {
    const { data } = await supabase
      .from('categorias')
      // icone explícito: a coluna tem default no banco, e omitir aqui faria a
      // categoria nascer com um emoji que ninguém escolheu.
      .insert({ nome, tipo_custo: 'variavel', prioridade: 'importante', icone: '' })
      .select().single();
    if (data) setCategorias(prev => [...prev, data as Categoria]);
  }

  async function criarOrigem(nome: string) {
    const { data } = await supabase
      .from('origens_receita')
      .insert({ nome })
      .select().single();
    if (data) setOrigens(prev => [...prev, data as OrigemReceita]);
  }

  function toggleIncluir(idx: number) {
    setLinhas(prev => prev.map((l, i) => (i === idx ? { ...l, incluir: !l.incluir } : l)));
  }

  // Marca/desmarca manualmente uma linha como transferência interna. O termo é aprendido
  // ao confirmar, então nas próximas importações essa contraparte já vem detectada.
  function toggleTransferencia(idx: number) {
    setLinhas(prev => prev.map((l, i) => {
      if (i !== idx) return l;
      const virarTransf = l.naoConta !== 'transferencia';
      return { ...l, naoConta: virarTransf ? 'transferencia' : null, incluir: !virarTransf };
    }));
  }

  // ---------------- Etapa 3 → 4: gravar ----------------
  async function confirmar() {
    setProcessando(true);
    setErroMsg('');

    try {
      const metodo = metodos.find(m => m.id === contaId);
      const aInserir = linhas.filter(l => l.incluir);

      // helper: data_fatura para uma linha
      // Quando importando fatura com mês explícito, TODAS as linhas recebem esse mês —
      // o CSV já sabe a qual fatura cada compra pertence, independente da data da compra.
      function resolverDataFatura(dataTransacao: string): string {
        if (tipoImportacao === 'fatura' && mesFatura) {
          return `${mesFatura}-01`;
        }
        if (metodo?.tipo === 'cartao_credito' && metodo.dia_fechamento) {
          const [y, mo, d] = dataTransacao.split('-').map(Number);
          return isoData(calcularDataFatura(new Date(y, mo - 1, d), metodo.dia_fechamento));
        }
        return dataTransacao;
      }

      // helper: avança data_fatura N meses
      function avancarMes(dataFatura: string, n: number): string {
        const [y, m, d] = dataFatura.split('-').map(Number);
        const totalMeses = (m - 1) + n;
        const novoAno = y + Math.floor(totalMeses / 12);
        const novoMes = (totalMeses % 12) + 1;
        const ultimoDia = new Date(novoAno, novoMes, 0).getDate();
        return `${novoAno}-${String(novoMes).padStart(2, '0')}-${String(Math.min(d, ultimoDia)).padStart(2, '0')}`;
      }

      // monta as transações
      const registros = aInserir.map(l => {
        // data_fatura desta linha: quando importando fatura com mês explícito, é sempre esse mês
        // (o CSV já definiu a qual fatura esta compra pertence). Para extratos, calcula pela data.
        const dataFatura = resolverDataFatura(l.dataTransacao);
        // Parcelados recebem o número da parcela no hash para evitar colisão entre installments
        // diferentes da mesma compra (ex: 2/10 e 3/10 teriam o mesmo fingerprint base).
        // A chave fica: fingerprint|parcelaNum/parcelaTotal#ordinal
        const hashBase = (l.parcelaNum && l.parcelaTotal)
          ? `${l.fingerprint}|${l.parcelaNum}/${l.parcelaTotal}#${l.ordinal}`
          : l.hash;
        const hash = l.duplicada ? `${l.hash}@${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : hashBase;
        return {
          descricao: l.descricao,
          valor: l.valor,
          data_transacao: l.dataTransacao,
          data_fatura: dataFatura,
          categoria_id: l.valor < 0 ? (l.categoriaId || null) : null,
          origem_receita_id: l.valor >= 0 ? l.origemReceita : null,
          metodo_pagamento_id: contaId,
          criado_por: criadoPor || nomes[0],
          hash_importacao: hash,
          origem_importacao: nomeArquivo,
          ...(l.fitid ? { fitid: l.fitid } : {}),
          parcela_num: l.parcelaNum ?? null,
          parcela_total: l.parcelaTotal ?? null,
          grupo_parcela: (l.parcelaNum && l.parcelaTotal) ? l.fingerprint : null,
        };
      });

      let inseridas = 0;
      if (registros.length) {
        const { error, count } = await supabase
          .from('transacoes')
          .insert(registros, { count: 'exact' });
        if (error) {
          setErroMsg('Não foi possível salvar os lançamentos. Verifique as categorias e tente novamente.');
          setProcessando(false);
          return;
        }
        inseridas = count ?? registros.length;
      }

      // parcelas futuras: gera registros para as parcelas ainda não ocorridas
      const parcFuturas: typeof registros = [];
      for (const l of aInserir) {
        if (!l.parcelaNum || !l.parcelaTotal || l.parcelaNum >= l.parcelaTotal) continue;
        // Base = fatura desta parcela (já resolvida corretamente por resolverDataFatura)
        const dataFaturaBase = resolverDataFatura(l.dataTransacao);
        for (let p = l.parcelaNum + 1; p <= l.parcelaTotal; p++) {
          const offset = p - l.parcelaNum;
          const novaDataFatura = avancarMes(dataFaturaBase, offset);
          const hashFutura = `parcela|${l.fingerprint}|${p}`;
          parcFuturas.push({
            descricao: l.descricao,
            valor: l.valor,
            data_transacao: l.dataTransacao,
            data_fatura: novaDataFatura,
            categoria_id: l.valor < 0 ? (l.categoriaId || null) : null,
            origem_receita_id: l.valor >= 0 ? l.origemReceita : null,
            metodo_pagamento_id: contaId,
            criado_por: criadoPor || nomes[0],
            hash_importacao: hashFutura,
            origem_importacao: 'parcela_auto',
            parcela_num: p,
            parcela_total: l.parcelaTotal,
            grupo_parcela: l.fingerprint,
          });
        }
      }
      if (parcFuturas.length) {
        // Em blocos: a lista de hashes vai no endereço da requisição, e centenas de parcelas
        // estouravam o tamanho — a checagem falhava e a gravação das parcelas também.
        const hashsJaExistem = new Set<string>();
        let falhou = false;
        for (let i = 0; i < parcFuturas.length; i += 50) {
          const { data, error } = await supabase
            .from('transacoes')
            .select('hash_importacao')
            .in('hash_importacao', parcFuturas.slice(i, i + 50).map(p => p.hash_importacao));
          if (error) falhou = true;
          for (const r of data ?? []) hashsJaExistem.add(r.hash_importacao as string);
        }
        const parcNovas = parcFuturas.filter(p => !hashsJaExistem.has(p.hash_importacao!));
        if (!falhou && parcNovas.length) falhou = !!(await supabase.from('transacoes').insert(parcNovas)).error;
        if (falhou) setErroMsg('Os lançamentos foram salvos, mas as parcelas dos próximos meses não. Elas entram normalmente quando você importar a fatura de cada mês.');
      }

      // auto-aprendizado: salva regras das categorizadas manualmente ou confirmadas pela IA
      const novasRegras = aInserir
        .filter(l => (l.origemCategoria === 'manual' || l.origemCategoria === 'ia') && l.categoriaId)
        .map(l => ({
          termo_busca: l.descricaoNorm,
          categoria_id_sugerida: l.categoriaId!,
          metodo_pagamento_id_sugerido: contaId,
        }));

      const regrasUnicas = Array.from(
        new Map(novasRegras.map(r => [r.termo_busca, r])).values()
      );

      if (regrasUnicas.length) {
        await supabase.from('regras_categorizacao').upsert(regrasUnicas, { onConflict: 'termo_busca' });
      }

      // aprende os termos das linhas marcadas como transferência → reconhece nos próximos extratos
      const termosTransf = Array.from(new Set(
        linhas
          .filter(l => l.naoConta === 'transferencia')
          .map(l => extrairContraparte(l.descricao))
          .filter(t => t.length >= 3)
      )).map(termo => ({ termo }));
      if (termosTransf.length) {
        await supabase.from('transferencia_termos').upsert(termosTransf, { onConflict: 'termo' });
      }

      await supabase.from('importacoes').insert({
        nome_arquivo: nomeArquivo,
        metodo_pagamento_id: contaId,
        total_linhas: linhas.length,
        total_inseridas: inseridas,
        total_ignoradas: linhas.length - inseridas,
      });

      // Saldo da conta: só para conta comum (no cartão o OFX traz a fatura) e só se
      // for mais novo que o guardado, para um extrato antigo não voltar o saldo.
      setSaldoGravado(null);
      const saldoValor = saldoOfx ? Number(saldoOfx.valor.replace(',', '.')) : NaN;
      if (saldoOfx?.data && Number.isFinite(saldoValor) && metodos.find(m => m.id === contaId)?.tipo === 'a_vista') {
        const { data: gravou } = await supabase
          .from('metodos_pagamento')
          .update({ saldo_banco: saldoValor, saldo_banco_em: saldoOfx.data })
          .eq('id', contaId)
          .or(`saldo_banco_em.is.null,saldo_banco_em.lte.${saldoOfx.data}`)
          .select('id');
        if (gravou?.length) setSaldoGravado({ valor: saldoValor, data: saldoOfx.data });
      }

      setResultado({ inseridas, ignoradas: linhas.length - inseridas, regras: regrasUnicas.length });
      setEtapa('concluido');
    } catch {
      setErroMsg('Erro inesperado ao salvar. Corrija as categorias e tente novamente.');
    } finally {
      setProcessando(false);
    }
  }

  function recomecar() {
    setEtapa('upload');
    setTipoImportacao(null);
    setNomeArquivo('');
    setHeaders([]);
    setLinhasCruas([]);
    setMapa({});
    setContaId('');
    setMesFatura('');
    setLinhas([]);
    setErroMsg('');
    setSuspeitas({});
    setParesNaoChecados(0);
    if (inputRef.current) inputRef.current.value = '';
  }

  const totalIncluir = linhas.filter(l => l.incluir).length;
  const totalDuplicadas = linhas.filter(l => l.duplicada).length;
  const totalNaoConta = linhas.filter(l => l.naoConta).length;
  const totalSuspeitas = linhas.filter((l, i) => suspeitas[i] && !l.duplicada).length;
  const totalSemCategoria = linhas.filter(l => l.incluir && l.valor < 0 && !l.categoriaId).length;

  // ============================================================
  return (
    <div className="space-y-6">
      {/* Indicador de etapas */}
      <div className="flex items-center gap-2 text-xs">
        {(['upload', 'mapear', 'revisar', 'concluido'] as Etapa[]).map((e, i) => {
          const ordem = ['upload', 'mapear', 'revisar', 'concluido'];
          const atual = ordem.indexOf(etapa);
          const ativo = i <= atual;
          const labels = ['Arquivo', 'Mapear', 'Revisar', 'Concluído'];
          return (
            <div key={e} className="flex items-center gap-2">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center font-medium ${
                ativo ? 'text-[#131316]' : 'bg-zinc-200 dark:bg-white/5 text-zinc-500 dark:text-[#888]'
              }`}
              style={ativo ? { background: 'rgb(var(--cor-primaria))' } : {}}
              >{i + 1}</span>
              <span className={ativo ? "text-zinc-900 dark:text-white" : "text-zinc-400 dark:text-[#555]"}>{labels[i]}</span>
              {i < 3 && <span className="w-6 h-px bg-zinc-300" />}
            </div>
          );
        })}
      </div>

      {erroMsg && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 text-sm">
          <AlertTriangle size={15} /> {erroMsg}
        </div>
      )}

      {/* ---------------- ETAPA 1: UPLOAD ---------------- */}
      {etapa === 'upload' && (
        <div className="space-y-4">
          {/* Seleção do tipo de arquivo */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTipoImportacao('extrato')}
              className={`card p-5 text-left transition-all border-2 ${
                tipoImportacao === 'extrato'
                  ? 'border-primary/50 dark:bg-primary/5'
                  : 'border-transparent hover:border-zinc-300 dark:hover:border-white/10'
              }`}
            >
              <div className="flex items-center gap-3 mb-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  tipoImportacao === 'extrato' ? 'text-[#131316]' : 'bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-[#888]'
                }`}
                style={tipoImportacao === 'extrato' ? { background: 'rgb(var(--cor-primaria))' } : {}}>
                  <FileText size={16} />
                </div>
                <p className="font-medium text-zinc-900 dark:text-white text-sm">Extrato Bancário</p>
              </div>
              <p className="text-xs text-zinc-500 dark:text-[#B8B8B8]">Conta corrente ou poupança. Tem entradas e saídas.</p>
            </button>

            <button
              type="button"
              onClick={() => setTipoImportacao('fatura')}
              className={`card p-5 text-left transition-all border-2 ${
                tipoImportacao === 'fatura'
                  ? 'border-primary/50 dark:bg-primary/5'
                  : 'border-transparent hover:border-zinc-300 dark:hover:border-white/10'
              }`}
            >
              <div className="flex items-center gap-3 mb-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  tipoImportacao === 'fatura' ? 'text-[#131316]' : 'bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-[#888]'
                }`}
                style={tipoImportacao === 'fatura' ? { background: 'rgb(var(--cor-primaria))' } : {}}>
                  <FileText size={16} />
                </div>
                <p className="font-medium text-zinc-900 dark:text-white text-sm">Fatura do Cartão</p>
              </div>
              <p className="text-xs text-zinc-500 dark:text-[#B8B8B8]">Só despesas (exceto extornos). Sem entradas de receita.</p>
            </button>
          </div>

          {/* Área de drop — aparece após selecionar tipo */}
          {tipoImportacao && (
            <div
              className={`card border-2 border-dashed p-10 text-center cursor-pointer transition-colors ${
                tipoImportacao === 'fatura'
                  ? 'border-primary/30 hover:border-primary/50'
                  : 'border-zinc-300 dark:border-white/10 hover:border-primary/50'
              }`}
              onClick={() => inputRef.current?.click()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); if (e.dataTransfer.files[0]) handleArquivo(e.dataTransfer.files[0]); }}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.ofx,.txt,text/csv,text/plain,text/comma-separated-values,application/csv,application/vnd.ms-excel,application/x-ofx"
                className="hidden"
                onChange={e => e.target.files?.[0] && handleArquivo(e.target.files[0])}
              />
              <Upload size={32} className={`mx-auto mb-3 ${tipoImportacao === 'fatura' ? 'text-primary/70' : 'text-zinc-400 dark:text-[#888]'}`} />
              <p className="text-zinc-800 dark:text-white font-medium">Arraste o CSV ou OFX, ou clique para selecionar</p>
              <p className="text-zinc-500 text-sm mt-1">
                {tipoImportacao === 'fatura'
                  ? 'Fatura do cartão de crédito em CSV ou OFX'
                  : 'Extrato bancário em CSV ou OFX'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ---------------- ETAPA 2: MAPEAR ---------------- */}
      {etapa === 'mapear' && (
        <div className="space-y-5">
          <div className="card p-5 flex items-center gap-3">
            <FileText size={18} className="text-primary" />
            <div className="flex-1">
              <p className="text-sm font-medium text-zinc-900 dark:text-white">{nomeArquivo}</p>
              <p className="text-xs text-zinc-500">{linhasCruas.length} linhas detectadas</p>
            </div>
          </div>

          <div className="card p-5 space-y-4">
            <div className="flex gap-3">
              <div className="flex-1">
                <label className="label">
                  {tipoImportacao === 'fatura' ? 'Cartão de Crédito' : 'Conta Bancária'}
                </label>
                {(() => {
                  const opcoes = metodos.filter(m =>
                    tipoImportacao === 'fatura'
                      ? m.tipo === 'cartao_credito'
                      : m.tipo === 'a_vista'
                  );
                  return opcoes.length === 0 ? (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {tipoImportacao === 'fatura'
                        ? 'Nenhum cartão de crédito cadastrado. Adicione em Configurações → Cartões & Contas.'
                        : 'Nenhuma conta bancária cadastrada. Adicione em Configurações → Cartões & Contas.'}
                    </p>
                  ) : (
                    <select className="input" value={contaId} onChange={e => setContaId(e.target.value)}>
                      <option value="">Selecionar...</option>
                      {opcoes.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                    </select>
                  );
                })()}
              </div>
              {tipoImportacao === 'fatura' && (
                <div className="flex-1">
                  <label className="label">
                    Mês desta fatura
                    {(() => {
                      const cartao = metodos.find(m => m.id === contaId);
                      return cartao?.dia_vencimento
                        ? <span className="ml-1 text-zinc-400 font-normal">(vence dia {cartao.dia_vencimento})</span>
                        : null;
                    })()}
                  </label>
                  <DateField mode="month" value={mesFatura} onChange={setMesFatura} placeholder="AAAA-MM" />
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-1">
                    Confirme o mês de vencimento desta fatura. Todas as transações serão atribuídas a ele.
                  </p>
                </div>
              )}
              <div className="flex-1">
                <label className="label">Importado por</label>
                <select className="input" value={criadoPor || nomes[0]} onChange={e => setCriadoPor(e.target.value)}>
                  {nomes.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <p className="text-xs text-zinc-500 mb-3">Confirme quais colunas do arquivo correspondem a cada campo:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(['data', 'descricao', 'valor'] as const).map(campo => (
                  <div key={campo}>
                    <label className="label">{campo === 'data' ? 'Data' : campo === 'descricao' ? 'Descrição' : 'Valor'}</label>
                    <select
                      className="input"
                      value={mapa[campo] ?? ''}
                      onChange={e => setMapa(prev => ({ ...prev, [campo]: e.target.value }))}
                    >
                      <option value="">Selecionar coluna...</option>
                      {headers.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                ))}
                <div>
                  <label className="label">Parcela <span className="text-zinc-400 font-normal">(opcional)</span></label>
                  <select
                    className="input"
                    value={mapa.parcela ?? ''}
                    onChange={e => setMapa(prev => ({ ...prev, parcela: e.target.value || undefined }))}
                  >
                    <option value="">Sem coluna de parcela</option>
                    {headers.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Prévia */}
            {mapa.data && mapa.descricao && mapa.valor && (
              <div className="border-t border-zinc-200 pt-4">
                <p className="text-xs text-zinc-500 mb-2">Prévia (3 primeiras linhas):</p>
                <div className="space-y-1">
                  {linhasCruas.slice(0, 3).map((l, i) => (
                    <div key={i} className="flex items-center justify-between text-xs bg-zinc-200/50 dark:bg-white/5 rounded-lg px-3 py-2">
                      <span className="text-zinc-600 dark:text-[#888]">{l[mapa.data!]}</span>
                      <span className="text-zinc-800 dark:text-white flex-1 mx-3 truncate">{l[mapa.descricao!]}</span>
                      <span className="text-zinc-700 dark:text-[#B8B8B8] font-mono">{l[mapa.valor!]}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <button onClick={recomecar} className="btn-ghost flex items-center gap-2 border border-zinc-300">
              <ArrowLeft size={15} /> Voltar
            </button>
            <button onClick={processar} disabled={processando} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {processando ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
              Processar e revisar
            </button>
          </div>
        </div>
      )}

      {/* ---------------- ETAPA 3: REVISAR ---------------- */}
      {etapa === 'revisar' && (
        <div className="space-y-4">
          {/* Badge de tipo */}
          {tipoImportacao === 'fatura' && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary/5 border border-primary/20 text-[#131316] dark:text-primary text-xs">
              <FileText size={13} />
              <span>Importando como <strong>Fatura do Cartão</strong> — todos os lançamentos são despesas, exceto extornos (valores positivos).</span>
            </div>
          )}

          {/* Resumo */}
          <div className="grid grid-cols-3 gap-3">
            <div className="card p-4">
              <p className="text-xs text-zinc-500">A importar</p>
              <p className="text-xl font-bold text-emerald-600">{totalIncluir}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-zinc-500">Duplicadas</p>
              <p className="text-xl font-bold text-amber-600">{totalDuplicadas}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs text-zinc-500">Sem categoria</p>
              <p className="text-xl font-bold text-zinc-700 dark:text-[#B8B8B8]">{totalSemCategoria}</p>
            </div>
          </div>

          {totalDuplicadas > 0 && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 text-xs">
              <Copy size={14} className="mt-0.5 shrink-0" />
              <span>
                {totalDuplicadas} lançamento(s) já existem no banco e estão desmarcados.
                Se algum for legítimo (ex: duas compras iguais no mesmo dia), marque manualmente para importar.
              </span>
            </div>
          )}

          {totalSuspeitas > 0 && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-700 text-xs">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                {totalSuspeitas} lançamento(s) parecem já existir (mesmo valor e data próxima) —
                o motivo e a transação parecida estão em cada linha. Os que já vieram pelo Open Finance
                nesta conta vêm desmarcados; os demais seguem <strong>marcados</strong>: confira e desmarque os que forem repetidos.
              </span>
            </div>
          )}

          {paresNaoChecados > 0 && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-zinc-500/10 border border-zinc-500/20 text-zinc-600 dark:text-zinc-400 text-xs">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                {paresNaoChecados} caso(s) ambíguo(s) não foram checados pela IA (limite de custo por importação).
                Confira esses manualmente.
              </span>
            </div>
          )}

          {totalNaoConta > 0 && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-700 text-xs">
              <Ban size={14} className="mt-0.5 shrink-0" />
              <span>
                {totalNaoConta} lançamento(s) foram desmarcados por serem movimentação interna
                (transferência entre suas contas ou pagamento de fatura) — esse dinheiro já é
                contado em outro lugar. Deixe assim para não duplicar.
              </span>
            </div>
          )}

          {/* Lista */}
          <div className="card overflow-hidden">
            <div className="max-h-[480px] overflow-y-auto divide-y divide-zinc-200/60">
              {linhas.map((l, idx) => {
                const isEntrada = l.valor >= 0;
                return (
                  <div key={idx} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${l.incluir ? '' : 'opacity-40'}`}>
                    <input
                      type="checkbox"
                      checked={l.incluir}
                      onChange={() => toggleIncluir(idx)}
                      className="w-4 h-4 rounded accent-primary shrink-0 order-1"
                    />
                    <div className="w-20 text-xs text-zinc-500 shrink-0 order-2">{formatarData(l.dataTransacao)}</div>
                    <div className="order-5 w-full sm:order-3 sm:w-auto sm:flex-1 min-w-0 group/desc relative">
                      <p className="text-sm text-zinc-900 dark:text-white flex flex-wrap items-center gap-1.5 cursor-default sm:flex-nowrap sm:truncate">
                        {l.duplicada && <Copy size={11} className="text-amber-600 shrink-0" />}
                        {l.naoConta && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 shrink-0">
                            {l.naoConta === 'fatura' ? 'Pgto fatura' : 'Transf. interna'}
                          </span>
                        )}
                        {suspeitas[idx] && !l.duplicada && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 shrink-0">
                            <AlertTriangle size={9} /> Poss. duplicata{suspeitas[idx].origem === 'ia' ? ' (IA)' : suspeitas[idx].origem === 'fraca' ? ' (conferir)' : ''}
                          </span>
                        )}
                        {tipoImportacao === 'fatura' && isEntrada && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 shrink-0">Extorno</span>
                        )}
                        {l.parcelaNum && l.parcelaTotal && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-[#131316] dark:text-primary shrink-0 tabular-nums">
                            {l.parcelaNum}/{l.parcelaTotal}
                          </span>
                        )}
                        <span className="min-w-0 break-words sm:truncate">{l.descricao}</span>
                      </p>

                      {/* Motivo visível na própria linha — sem depender de hover (funciona no celular) */}
                      {suspeitas[idx] && !l.duplicada && (
                        <p className="mt-0.5 text-[10px] leading-snug text-orange-700 dark:text-orange-400 flex items-start gap-1">
                          <AlertTriangle size={9} className="mt-[3px] shrink-0" />
                          <span className="min-w-0">
                            {suspeitas[idx].motivo}. Já existe:{' '}
                            <strong className="font-medium">{suspeitas[idx].existente.descricao}</strong>
                            {' · '}{formatarMoeda(Math.abs(suspeitas[idx].existente.valor))}
                            {' · '}{formatarData(suspeitas[idx].existente.data)}
                            {suspeitas[idx].existente.conta ? ` · ${suspeitas[idx].existente.conta}` : ''}
                          </span>
                        </p>
                      )}

                      <div className="pointer-events-none absolute bottom-full left-0 mb-1.5 hidden sm:group-hover/desc:block z-[9999]">
                        <div className="bg-zinc-900 text-white text-xs rounded-lg px-3 py-2 max-w-xs whitespace-normal shadow-lg">
                          {l.descricao}
                        </div>
                      </div>
                    </div>

                    <div className="order-6 w-full sm:order-4 sm:w-auto">
                    {isEntrada ? (
                      <DropdownSeletor
                        opcoes={origens.map(o => ({ id: o.id, label: o.nome }))}
                        valor={l.origemReceita}
                        placeholder="Sem origem"
                        corVazia="border-emerald-500/30 text-emerald-700 bg-emerald-50"
                        corSelecionada="border-emerald-500/40 text-emerald-700 bg-emerald-50"
                        onSelecionar={id => setOrigemReceita(idx, id)}
                        onCriarNovo={criarOrigem}
                      />
                    ) : (
                      <DropdownSeletor
                        opcoes={categorias.map(c => ({ id: c.id, label: rotuloCategoria(c, mostrarEmojis) }))}
                        valor={l.categoriaId}
                        placeholder="Sem categoria"
                        corVazia="border-rose-500/30 text-rose-500 dark:text-rose-400 bg-transparent dark:bg-white/5"
                        corSelecionada={
                          l.origemCategoria === 'regra'
                            ? 'border-primary/40 text-[#131316] bg-primary/10 dark:text-primary dark:bg-primary/5'
                            : l.origemCategoria === 'ia'
                              ? 'border-blue-400/40 text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-500/10'
                              : 'border-zinc-300 dark:border-white/20 text-zinc-800 dark:text-white bg-zinc-50 dark:bg-white/5'
                        }
                        onSelecionar={id => setCategoria(idx, id)}
                        onCriarNovo={criarCategoria}
                      />
                    )}
                    </div>

                    <div className={`order-3 ml-auto sm:order-5 sm:ml-0 w-24 text-right text-sm font-semibold tabular-nums shrink-0 ${isEntrada ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-white'}`}>
                      {formatarMoeda(l.valor)}
                    </div>

                    {l.naoConta !== 'fatura' && (
                      <button
                        type="button"
                        onClick={() => toggleTransferencia(idx)}
                        title={l.naoConta === 'transferencia'
                          ? 'É transferência interna (não conta). Clique para voltar a contar.'
                          : 'Marcar como transferência entre suas contas (não conta e fica aprendido)'}
                        className={`order-4 sm:order-6 shrink-0 w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
                          l.naoConta === 'transferencia'
                            ? 'border-sky-500/40 bg-sky-100 text-sky-700'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-400 hover:text-sky-600 hover:border-sky-400/40'
                        }`}
                      >
                        <ArrowLeftRight size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex gap-3">
            <button onClick={() => setEtapa('mapear')} className="btn-ghost flex items-center gap-2 border border-zinc-300">
              <ArrowLeft size={15} /> Voltar
            </button>
            <button onClick={confirmar} disabled={processando || totalIncluir === 0} className="btn-primary flex-1 flex items-center justify-center gap-2">
              {processando ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              Importar {totalIncluir} lançamento{totalIncluir !== 1 ? 's' : ''}
            </button>
          </div>
        </div>
      )}

      {/* ---------------- ETAPA 4: CONCLUÍDO ---------------- */}
      {etapa === 'concluido' && (
        <div className="card p-10 text-center space-y-4">
          <CheckCircle2 size={40} className="mx-auto text-emerald-600" />
          <div>
            <p className="text-lg font-semibold text-zinc-900 dark:text-white">Importação concluída!</p>
            <p className="text-sm text-zinc-600 mt-1">{nomeArquivo}</p>
          </div>
          <div className="flex justify-center gap-6 text-sm">
            <div>
              <p className="text-2xl font-bold text-emerald-600">{resultado.inseridas}</p>
              <p className="text-xs text-zinc-500">inseridas</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-amber-600">{resultado.ignoradas}</p>
              <p className="text-xs text-zinc-500">ignoradas</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-primary">{resultado.regras}</p>
              <p className="text-xs text-zinc-500">regras aprendidas</p>
            </div>
          </div>
          {erroMsg && <p className="text-sm text-red-600">{erroMsg}</p>}
          {saldoGravado && (
            <p className="text-sm text-zinc-600 dark:text-[#B8B8B8]">
              Saldo da conta informado pelo banco em {saldoGravado.data.split('-').reverse().join('/')}:{' '}
              <strong className="text-zinc-900 dark:text-white">{formatarMoeda(saldoGravado.valor)}</strong>. Aparece no Início.
            </p>
          )}
          <button onClick={recomecar} className="btn-primary inline-flex items-center gap-2 mx-auto">
            <RotateCcw size={15} /> Importar outro arquivo
          </button>
        </div>
      )}
    </div>
  );
}
