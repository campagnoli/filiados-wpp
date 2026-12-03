export const GEMINI_MODELO_PADRAO = 'gemini-3.5-flash-lite';

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

export interface OpcoesGemini {
  modelo?: string;
  apiKey?: string | null;
  instrucaoExtra?: string;
  precoAtual?: number | null;
  percentualDesconto?: number | null;
}

/**
 * Gera uma chamada curta, criativa e persuasiva para substituir o título bruto do marketplace,
 * usando o modelo Gemini configurado via REST nativo (`fetch`).
 */
export async function gerarChamadaGemini(
  tituloProduto: string,
  opcoes: OpcoesGemini = {},
): Promise<{ texto: string | null; modeloUsado: string; erro?: string }> {
  const apiKey =
    opcoes.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
  const modelo = opcoes.modelo?.trim() || GEMINI_MODELO_PADRAO;

  if (!apiKey) {
    return {
      texto: null,
      modeloUsado: modelo,
      erro: 'GEMINI_API_KEY não configurada (nem na Vercel nem no painel).',
    };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;

  const systemText = [
    'Você é a redatora oficial do grupo VIP de promoções "Tata Promos" no WhatsApp.',
    'Sua missão é transformar o título técnico de um produto em UMA chamada curta, humana, criativa e irresistível — como uma amiga indicando um achado real que vale muito a pena.',
    '',
    'Exemplos de chamadas excelentes:',
    '- Jogo de toalhas banhão -> "Aquele banho com cara de hotel sem sair de casa!"',
    '- Air Fryer 4L -> "Batata crocante em minutos e zero bagunça de óleo na cozinha!"',
    '- Arranhador para gatos -> "Sofá salvo e gatinho feliz o dia inteiro!"',
    '- Sérum Vitamina C -> "Pele iluminada e com viço de quem dormiu 8 horas!"',
    '- Mop Giratório -> "Casa limpinha sem precisar torcer pano na mão!"',
    '- Escova secadora rotativa -> "Efeito de salão em poucos minutos na frente do espelho!"',
    '',
    'Regras obrigatórias:',
    '- Responda APENAS com a frase final (máximo 105 caracteres).',
    '- Foque no benefício real, praticidade ou sensação de usar o produto.',
    '- PROIBIDO usar clichês robóticos como "Imperdível!", "Aproveite já!", "Compre agora!", "Não perca!", "Oferta incrível!".',
    '- Não coloque aspas, não coloque preços, não coloque links, não use asteriscos ou hashtags.',
    '- Use português do Brasil leve, natural e espontâneo (sem exagerar em emojis — no máximo 1 ou nenhum).',
    opcoes.instrucaoExtra?.trim()
      ? `Instrução adicional do administrador: ${opcoes.instrucaoExtra.trim()}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const contextoExtra: string[] = [];
  if (opcoes.percentualDesconto && opcoes.percentualDesconto >= 35) {
    contextoExtra.push(`Desconto forte de ${opcoes.percentualDesconto}% OFF.`);
  }
  if (opcoes.precoAtual && opcoes.precoAtual > 0) {
    contextoExtra.push(`Faixa de preço atual: R$ ${opcoes.precoAtual.toFixed(2)}.`);
  }

  const userPrompt = [
    `Produto: ${tituloProduto}`,
    contextoExtra.length > 0 ? `Contexto (não cite números na frase): ${contextoExtra.join(' ')}` : '',
    'Escreva apenas a chamada criativa:',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemText }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 80,
        },
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        texto: null,
        modeloUsado: modelo,
        erro: `HTTP ${response.status} (${modelo}): ${errText.slice(0, 220)}`,
      };
    }

    const json = (await response.json()) as GeminiGenerateResponse;
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!rawText) {
      return {
        texto: null,
        modeloUsado: modelo,
        erro: json.error?.message ?? 'Gemini retornou resposta vazia.',
      };
    }

    const limpo = rawText
      .replace(/^["'“”*]+|["'“”*]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return { texto: limpo || null, modeloUsado: modelo };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { texto: null, modeloUsado: modelo, erro: message };
  }
}
