import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, getGeneralConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { getTermosTransferencia } from '@/lib/termos-transferencia';
import { extrairJson } from '@/lib/extrair-json';
import { acharRecorrentes, formatarParaPrompt, normalizar } from '@/lib/recorrentes';
import { hojeISO, dataPlausivel } from '@/lib/dateUtils';
import { casarNome } from '@/lib/casar-nome';

interface MensagemChat {
  role: 'user' | 'assistant';
  content: string;
}

interface ResumoMes {
  saldoAVista: number;
  totalFixos: number;
  totalVariaveis: number;
  totalFaturasCartao: number;
}

interface Lista { id: string; nome: string }

interface HistoricoItem {
  descricao: string;
  valor: number;
  categoria: string | null;
  metodo?: string | null;
  data: string; // mês da fatura
  mesGasto?: string; // mês da compra (AAAA-MM), como na tela Orçamento
}

interface Contexto {
  mes: number;
  ano: number;
  resumo: ResumoMes;
  resumoAnterior?: ResumoMes;
  transacoes: { descricao: string; valor: number; categoria: string | null; data: string }[];
  historico?: HistoricoItem[];
  historicoDesde?: string;
  categorias: (Lista & { orcamento?: number })[];
  metodos: Lista[];
  origens: Lista[];
  membros: string[];
}

// Resposta da IA (nomes, não IDs) — resolvida server-side para IDs.
interface PropostaIA {
  tipo: 'despesa' | 'receita';
  descricao: string;
  valor: number;
  data: string;
  categoria: string | null;
  metodo: string | null;
  origem: string | null;
  criado_por: string | null;
  parcelas: number;
  confianca?: 'alta' | 'media' | 'baixa';
}

const acharId = (lista: Lista[], nome: string | null) => casarNome(lista, nome, l => l.nome)?.id ?? null;
const acharMembro = (membros: string[], nome: string | null) => casarNome(membros, nome, m => m);

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { mensagens, contexto, temPropostaPendente }: {
      mensagens: MensagemChat[];
      contexto: Contexto;
      temPropostaPendente?: boolean;
    } = await req.json();

    if (!mensagens || mensagens.length === 0) {
      return NextResponse.json({ error: 'Mensagem obrigatória' }, { status: 400 });
    }

    const { apiKey, baseUrl, model } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json({ error: 'Chave de IA não configurada. Vá em Configurações e cadastre sua API key.' }, { status: 503 });
    }

    const { nomePessoa1, nomePessoa2 } = await getGeneralConfig();
    const contasInternas = await getTermosTransferencia();
    const hoje = hojeISO();
    const nomeMes = new Date(contexto.ano, contexto.mes - 1, 1).toLocaleString('pt-BR', { month: 'long' });
    const totalGastos = contexto.resumo.totalFixos + contexto.resumo.totalVariaveis + contexto.resumo.totalFaturasCartao;

    // Histórico da janela recebida → totais por mês + maiores despesas + recorrentes.
    // Períodos mais antigos são pedidos ao front com {"tipo":"buscar_historico"}.
    const historico = contexto.historico ?? [];
    const brl = (v: number) => `R$ ${v.toFixed(2)}`;

    // "Quanto gastei" responde pelo mês da compra, com os números da tela Orçamento.
    // Fatura e o que sai da conta continuam pelo mês da fatura (TOTAIS POR MÊS).
    const ymAtual = `${contexto.ano}-${String(contexto.mes).padStart(2, '0')}`;
    const ymDesde = (contexto.historicoDesde ?? '').slice(0, 7);
    const gastoMes: Record<string, Record<string, number>> = {};
    for (const t of historico) {
      const ym = t.mesGasto ?? t.data.slice(0, 7);
      if (t.valor >= 0 || ym > ymAtual || ym < ymDesde) continue;
      const cats = (gastoMes[ym] ??= {});
      const cat = t.categoria ?? 'Sem categoria';
      cats[cat] = (cats[cat] ?? 0) + Math.abs(t.valor);
    }
    const doMes = gastoMes[ymAtual] ?? {};
    const orcamento = Object.fromEntries(contexto.categorias.map(c => [c.nome, c.orcamento ?? 0]));
    const linhasOrcamento = [...new Set([...Object.keys(doMes), ...contexto.categorias.filter(c => c.orcamento).map(c => c.nome)])]
      .sort((a, b) => (doMes[b] ?? 0) - (doMes[a] ?? 0))
      .map(nome => {
        const g = doMes[nome] ?? 0, o = orcamento[nome] ?? 0;
        if (!o) return `${nome}: gasto ${brl(g)} | sem orçamento`;
        return `${nome}: gasto ${brl(g)} | orçamento ${brl(o)} | ${g <= o ? `disponível ${brl(o - g)}` : `passou ${brl(g - o)}`}`;
      });
    const linhasGastoMes = Object.entries(gastoMes)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ym, cats]) => `${ym}: total ${brl(Object.values(cats).reduce((s, v) => s + v, 0))} — ${Object.entries(cats)
        .sort(([, a], [, b]) => b - a).map(([n, v]) => `${n} ${brl(v)}`).join('; ')}`);

    const totaisMes: Record<string, { receitas: number; despesas: number }> = {};
    for (const t of historico) {
      const ym = t.data.slice(0, 7);
      const b = (totaisMes[ym] ??= { receitas: 0, despesas: 0 });
      if (t.valor >= 0) b.receitas += t.valor;
      else b.despesas += Math.abs(t.valor);
    }
    const linhasMes = Object.entries(totaisMes)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([ym, v]) => `${ym}: gastos R$ ${v.despesas.toFixed(2)} | entradas R$ ${v.receitas.toFixed(2)}`);
    const maioresDespesas = historico
      .filter(t => t.valor < 0)
      .sort((a, b) => a.valor - b.valor)
      .slice(0, 20)
      .map(t => `${t.mesGasto ?? t.data.slice(0, 7)} | ${t.descricao} | R$ ${Math.abs(t.valor).toFixed(2)}${t.categoria ? ` | ${t.categoria}` : ''}`);

    const recorrentes = formatarParaPrompt(acharRecorrentes(historico));

    const blocoHistorico = historico.length
      ? `
HISTÓRICO CARREGADO — a partir de ${contexto.historicoDesde ?? linhasMes[linhasMes.length - 1]?.slice(0, 7) ?? '?'}. Use para perguntas de qualquer mês DENTRO dessa janela.
GASTOS PELO MÊS DA COMPRA (AAAA-MM: total — por categoria; mesmos números da tela Orçamento):
${linhasGastoMes.join('\n')}
TOTAIS POR MÊS DA FATURA (AAAA-MM; o que foi pago ou vai ser pago naquele mês: faturas de cartão + gastos à vista):
${linhasMes.join('\n')}
MAIORES DESPESAS DA JANELA (mês da compra | descrição | valor | categoria):
${maioresDespesas.join('\n')}
${recorrentes.length ? `
DESPESAS RECORRENTES (o que costuma se repetir — use para sugerir valor, categoria e método):
${recorrentes.join('\n')}
` : ''}`
      : '';

    const acoesPendentes = temPropostaPendente
      ? `HÁ UMA PROPOSTA DE TRANSAÇÃO AGUARDANDO CONFIRMAÇÃO. Se a última mensagem do usuário for uma confirmação ("sim", "ok", "pode", "confirma", "isso"), responda {"tipo":"confirmar"}. Se for um cancelamento ("não", "cancela", "deixa"), responda {"tipo":"cancelar"}. Se for um ajuste (mudar valor/categoria/data/etc.), responda com "proposta_transacao" já com os campos corrigidos.`
      : '';

    const systemPrompt = `Você é o assistente financeiro da família ${nomePessoa1} ${nomePessoa2}. Responda SEMPRE e SOMENTE com um objeto JSON válido (sem markdown, sem texto fora do JSON), em português.

DATA DE HOJE: ${hoje}. Converta datas relativas ("hoje","ontem","dia 5") para YYYY-MM-DD. Interprete valores no formato brasileiro (vírgula decimal).

LISTAS DISPONÍVEIS (use exatamente esses nomes):
- Categorias: ${contexto.categorias.map(c => c.nome).join(', ') || '(nenhuma)'}
- Métodos de pagamento: ${contexto.metodos.map(m => m.nome).join(', ') || '(nenhum)'}
- Origens de receita: ${contexto.origens.map(o => o.nome).join(', ') || '(nenhuma)'}
- Membros: ${contexto.membros.join(', ')}

MÊS ATUAL — ${nomeMes}/${contexto.ano}, pelo mês da fatura (o que vai ser pago):
- Total a pagar: R$ ${totalGastos.toFixed(2)} (fixos R$ ${contexto.resumo.totalFixos.toFixed(2)}, variáveis R$ ${contexto.resumo.totalVariaveis.toFixed(2)}, faturas R$ ${contexto.resumo.totalFaturasCartao.toFixed(2)})
- Receitas − despesas à vista do mês (não é saldo de conta): R$ ${contexto.resumo.saldoAVista.toFixed(2)}
ORÇAMENTO DE ${nomeMes.toUpperCase()} (gasto pelo mês da compra, como na tela Orçamento):
${linhasOrcamento.join('\n') || 'Nenhum gasto registrado'}
${blocoHistorico}
CLASSIFIQUE a intenção da última mensagem e responda com UM destes formatos JSON:

1) Pergunta/conversa sobre as finanças:
{"tipo":"resposta","conteudo":"<responda usando os dados, conforme a regra QUAL NÚMERO USAR; se não houver dado, diga que não há registros>"}

2) Cadastro de transação (o usuário descreveu um gasto/entrada):
{"tipo":"proposta_transacao","conteudo":"<confirmação curta, ex: 'Registrar esta despesa?'>","proposta":{"tipo":"despesa"|"receita","descricao":"...","valor":<número positivo>,"data":"YYYY-MM-DD","categoria":<nome ou null>,"metodo":<nome ou null>,"origem":<nome ou null se receita>,"criado_por":<nome do membro ou null>,"parcelas":<inteiro, default 1>}}

3) Falta informação essencial (sem valor, ou tipo ambíguo despesa/receita):
{"tipo":"precisa_info","conteudo":"<pergunte objetivamente só o que falta, ex: 'Qual foi o valor?'>"}

4) A pergunta é sobre um mês/período ANTERIOR à janela de histórico carregada:
{"tipo":"buscar_historico","desde":"AAAA-MM","conteudo":"Buscando os dados desse período..."}

${acoesPendentes}

REGRAS:
- QUAL NÚMERO USAR: pergunta sobre quanto gastou (no mês, numa categoria, qual mês gastou mais, se está dentro do orçamento, quanto ainda pode gastar) → use ORÇAMENTO e GASTOS PELO MÊS DA COMPRA. Pergunta sobre fatura, cartão a pagar ou quanto saiu/vai sair da conta → use o MÊS ATUAL e os TOTAIS POR MÊS DA FATURA. Não misture os dois numa mesma resposta.
- SUGESTÃO POR RECORRÊNCIA: se a descrição do usuário casar com uma DESPESA RECORRENTE e ele NÃO disser o valor, NÃO pergunte o valor — proponha o último valor e deixe explícito no "conteudo" (ex: "Luz — R$ 187,40, igual ao mês passado. Confirma?").
- PREENCHIMENTO POR HÁBITO: quando o usuário não indicar categoria ou método, use os da recorrente correspondente. Só deixe null se não houver recorrente parecida.
- ALERTA DE VARIAÇÃO: se o valor informado estiver mais de 30% acima ou abaixo da média da recorrente, avise no "conteudo" (ex: "Atenção: R$ 260,00 está 45% acima da média de R$ 179,20. Confirma mesmo assim?"). Nunca altere o valor que o usuário deu.
${contasInternas.length ? `- CONTAS PRÓPRIAS DO USUÁRIO: ${contasInternas.join(', ')}. Se a mensagem descrever uma transferência (Pix/TED) entre essas contas, NÃO proponha transação — responda {"tipo":"resposta","conteudo":"Isso é transferência entre suas contas, não vou lançar pra não duplicar a receita."}. O dinheiro só conta uma vez, na conta onde entrou de fora.\n` : ''}
- Só use "buscar_historico" se o período perguntado for ANTERIOR ao início da janela carregada. Se estiver DENTRO da janela e não houver registros, responda que não há registros.
- NUNCA invente valor. Sem valor claro e sem recorrente correspondente → "precisa_info".
- Não invente categoria/método/origem fora das listas; se não houver correspondência, use null.
- Só proponha membro (criado_por) se o usuário indicar quem foi; senão null.`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model,
        max_tokens: 2000,
        temperature: 0.2,
        messages: [{ role: 'system', content: systemPrompt }, ...mensagens],
      }),
    });

    if (!response.ok) {
      const err = await response.text().catch(() => '');
      console.error('Erro API assistant:', response.status, err);
      return NextResponse.json({ error: 'Falha na API de IA' }, { status: 502 });
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    // Extrai o JSON final, descartando qualquer raciocínio (chain-of-thought) do modelo.
    const parsed = extrairJson<{ tipo: string; conteudo?: string; desde?: string; proposta?: PropostaIA }>(content);
    if (!parsed) {
      // Nunca vaza o raciocínio do modelo para o usuário.
      return NextResponse.json({ tipo: 'resposta', conteudo: 'Não entendi. Pode reformular?' });
    }

    if (parsed.tipo === 'confirmar' || parsed.tipo === 'cancelar') {
      return NextResponse.json({ tipo: parsed.tipo });
    }

    // Só faz sentido pedir histórico mais antigo se ainda não pedimos nesta pergunta.
    if (parsed.tipo === 'buscar_historico' && /^\d{4}-\d{2}$/.test(parsed.desde ?? '')) {
      return NextResponse.json({
        tipo: 'buscar_historico',
        desde: parsed.desde,
        conteudo: parsed.conteudo ?? 'Não tenho esse período carregado.',
      });
    }

    if (parsed.tipo === 'proposta_transacao' && parsed.proposta) {
      const p = parsed.proposta;
      if (p.tipo !== 'despesa' && p.tipo !== 'receita') {
        return NextResponse.json({ tipo: 'precisa_info', conteudo: 'Foi um gasto ou uma entrada?' });
      }
      const categoria_id = p.tipo === 'despesa' ? acharId(contexto.categorias, p.categoria) : null;
      // Vale para os dois tipos: na despesa é por onde saiu, na receita é onde caiu.
      const metodo_pagamento_id = acharId(contexto.metodos, p.metodo);
      const origem_receita_id = p.tipo === 'receita' ? acharId(contexto.origens, p.origem) : null;
      const criado_por = acharMembro(contexto.membros, p.criado_por);

      const camposFaltando: string[] = [];
      if (!criado_por) camposFaltando.push('criado_por');
      if (p.tipo === 'despesa') {
        if (!categoria_id) camposFaltando.push('categoria_id');
        if (!metodo_pagamento_id) camposFaltando.push('metodo_pagamento_id');
      } else {
        if (!origem_receita_id) camposFaltando.push('origem_receita_id');
      }

      const valor = Math.abs(Number(p.valor) || 0);
      if (valor <= 0) {
        return NextResponse.json({ tipo: 'precisa_info', conteudo: 'Qual foi o valor?' });
      }

      const descricao = (p.descricao ?? '').trim() || 'Transação';
      // Data que não existe ou cai longe de hoje é invenção da IA: vale hoje, com aviso.
      const dataOk = dataPlausivel(p.data);
      const data = dataOk ? p.data : hoje;

      // Mesma descrição e mesmo valor a até 3 dias de distância: provável relançamento.
      const chave = normalizar(descricao);
      const gemea = contexto.transacoes.find(t =>
        normalizar(t.descricao) === chave &&
        Math.abs(Math.abs(t.valor) - valor) < 0.01 &&
        Math.abs(new Date(t.data).getTime() - new Date(data).getTime()) <= 3 * 864e5
      );

      const conteudo = (dataOk || !p.data ? '' : '⚠️ Não entendi a data, usei hoje: confira. ')
        + (parsed.conteudo ?? (p.tipo === 'despesa' ? 'Registrar esta despesa?' : 'Registrar esta receita?'));

      return NextResponse.json({
        tipo: 'proposta_transacao',
        conteudo: gemea
          ? `⚠️ Já existe "${gemea.descricao}" de R$ ${Math.abs(gemea.valor).toFixed(2)} em ${gemea.data}. ${conteudo}`
          : conteudo,
        proposta: {
          tipo: p.tipo,
          descricao,
          valor,
          data,
          categoria_id,
          metodo_pagamento_id,
          origem_receita_id,
          criado_por,
          parcelas: Math.max(1, Math.min(Number(p.parcelas) || 1, 60)),
          camposFaltando,
          confianca: p.confianca,
        },
      });
    }

    // resposta ou precisa_info
    return NextResponse.json({
      tipo: parsed.tipo === 'precisa_info' ? 'precisa_info' : 'resposta',
      conteudo: parsed.conteudo ?? 'Não entendi. Pode reformular?',
    });
  } catch (err) {
    console.error('Erro assistant:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
