import { NextRequest, NextResponse } from 'next/server';
import { getAIConfig, buildAIHeaders } from '@/lib/config';
import { requireAuth } from '@/lib/api-auth';
import { ehTransferenciaInterna } from '@/lib/contasInternas';
import { getTermosTransferencia } from '@/lib/termos-transferencia';
import { extrairJson } from '@/lib/extrair-json';
import { hojeISO, dataPlausivel } from '@/lib/dateUtils';

export interface ImageTransactionResult {
  descricao: string;
  valor: number;
  data: string;          // YYYY-MM-DD
  tipo: 'despesa' | 'receita';
  categoria_sugerida: string | null;  // nome da categoria
  precisa_categoria: boolean;         // true se for PIX/transferência genérica
  metodo_sugerido: string | null;
  confianca: 'alta' | 'media' | 'baixa';
  observacoes: string | null;
  transferencia_interna: boolean;     // transferência entre contas próprias — não lançar
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ('error' in auth) return auth.error;

  try {
    const { base64, mimeType, categorias, metodos } = await req.json();

    if (!base64) return NextResponse.json({ error: 'Imagem obrigatória' }, { status: 400 });

    const { apiKey, baseUrl, modelVisao } = await getAIConfig();
    if (!apiKey) {
      return NextResponse.json({ error: 'Chave de IA não configurada. Configure nas Configurações → Inteligência (IA).' }, { status: 503 });
    }

    const MODEL_VISAO = modelVisao || 'gemini-2.5-flash';
    const contasInternas = await getTermosTransferencia();

    const sistemaMsg = `Você é um extrator de dados financeiros. Responda SEMPRE e SOMENTE com um objeto JSON válido, sem texto antes ou depois, sem blocos de código markdown, sem explicações. Apenas o JSON puro.`;

    const prompt = `Analise esta imagem de comprovante, extrato, nota fiscal ou recibo bancário e extraia os dados da transação financeira.

CATEGORIAS DISPONÍVEIS: ${categorias.map((c: { nome: string }) => c.nome).join(', ')}
MÉTODOS DISPONÍVEIS: ${metodos.map((m: { nome: string }) => m.nome).join(', ')}

CONTAS PRÓPRIAS DO USUÁRIO: ${contasInternas.join(', ') || '(nenhuma cadastrada)'}

Responda APENAS com este JSON (sem markdown, sem texto adicional):
{"descricao":"nome do estabelecimento ou transação","valor":123.45,"data":"${hojeISO()}","tipo":"despesa","categoria_sugerida":null,"precisa_categoria":false,"metodo_sugerido":null,"confianca":"alta","observacoes":null,"transferencia_interna":false}

Regras:
- "precisa_categoria": true para PIX, TED, DOC, transferências sem estabelecimento claro
- "transferencia_interna": true se for Pix/TED/transferência em que o remetente OU o destinatário é uma das CONTAS PRÓPRIAS acima (não é receita/despesa real, é só o dinheiro trocando de conta). Inclua o nome da contraparte na "descricao".
- "valor": sempre número positivo; "tipo" define se é despesa ou receita
- "data": data da transação no formato YYYY-MM-DD
- "confianca": "alta" leitura clara | "media" alguma incerteza | "baixa" difícil de ler`;

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(apiKey, baseUrl),
      body: JSON.stringify({
        model: MODEL_VISAO,
        max_tokens: 1024,
        temperature: 0,
        messages: [
          { role: 'system', content: sistemaMsg },
          {
            role: 'user',
            content: [
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType ?? 'image/jpeg'};base64,${base64}`,
                },
              },
              { type: 'text', text: prompt },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      let errBody = '';
      try { errBody = await response.text(); } catch { /* ignore */ }
      console.error('Erro API visão:', response.status, errBody);

      let mensagem: string;
      if (response.status === 400) {
        mensagem = 'Requisição inválida (400) — o modelo configurado pode não suportar análise de imagens. Verifique o modelo nas Configurações.';
      } else if (response.status === 401) {
        mensagem = 'Chave de API inválida ou expirada (401). Atualize a chave de API nas Configurações.';
      } else if (response.status === 403) {
        mensagem = 'Sem permissão para usar este modelo (403). Verifique se sua chave de API tem acesso ao modelo configurado.';
      } else if (response.status === 404) {
        mensagem = 'Modelo de IA não encontrado (404). O modelo pode estar desatualizado ou fora de uso — atualize o modelo nas Configurações.';
      } else if (response.status === 429) {
        mensagem = 'Limite de requisições atingido (429). Aguarde alguns instantes e tente novamente.';
      } else {
        mensagem = `Erro na IA (${response.status} ${response.statusText}). Verifique as Configurações ou tente novamente.`;
      }

      return NextResponse.json({ error: mensagem }, { status: 502 });
    }

    const data = await response.json();
    const content = (data.choices?.[0]?.message?.content ?? '').trim();

    // Extrai o JSON final, descartando raciocínio (chain-of-thought) que modelos de reasoning vazam.
    const resultado = extrairJson<ImageTransactionResult>(content);
    if (!resultado) {
      console.error('JSON não encontrado. Resposta do modelo:', content);
      return NextResponse.json(
        { error: 'O modelo não retornou dados válidos. O modelo configurado pode não entender imagens — verifique em Configurações → Inteligência (IA).' },
        { status: 502 }
      );
    }
    // A IA lê errado ou inventa: sem valor não há lançamento, e uma data que não
    // existe ou cai longe de hoje vira hoje, com a confiança rebaixada para a pessoa conferir.
    resultado.valor = Math.abs(Number(resultado.valor));
    if (!resultado.valor) {
      return NextResponse.json({ error: 'Não consegui ler o valor na imagem. Tente uma foto mais nítida.' }, { status: 422 });
    }
    if (resultado.tipo !== 'receita') resultado.tipo = 'despesa';
    if (!['alta', 'media', 'baixa'].includes(resultado.confianca)) resultado.confianca = 'baixa';
    if (!dataPlausivel(resultado.data, 3650)) {
      resultado.data = hojeISO();
      resultado.confianca = 'baixa';
      resultado.observacoes = [resultado.observacoes, 'Data não lida com segurança: confira.'].filter(Boolean).join(' ');
    }
    // Rede de segurança determinística: mesmo que o modelo não marque, o nome da conta
    // própria na descrição/observações já garante a detecção.
    resultado.transferencia_interna = resultado.transferencia_interna
      || ehTransferenciaInterna(`${resultado.descricao ?? ''} ${resultado.observacoes ?? ''}`, contasInternas);
    return NextResponse.json(resultado);
  } catch (err) {
    console.error('Erro read-image:', err);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}
