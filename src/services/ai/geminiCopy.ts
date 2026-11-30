const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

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

/**
 * Gera uma chamada curta, criativa e persuasiva para substituir o título bruto do marketplace,
 * usando o modelo `gemini-3.5-flash-lite` via REST nativo (`fetch`).
 */
export async function gerarChamadaGemini(
  tituloProduto: string,
  instrucaoExtra?: string,
): Promise<{ texto: string | null; erro?: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { texto: null, erro: 'GEMINI_API_KEY não configurada.' };
  }

  const systemText = [
    'Você é um especialista em copywriting para grupos de promoções no WhatsApp (Gestão Tata Promos).',
    'Sua tarefa é transformar o título técnico de um produto em UMA frase curta, criativa, natural e chamativa que desperte desejo e agregue valor.',
    'Exemplos de estilo:',
    '- Jogo de toalhas -> "Para sair sequinho e confortável do banho!"',
    '- Air Fryer -> "Batata crocante e refeições rápidas sem usar óleo!"',
    '- Arranhador para gatos -> "Diversão garantida para o seu bichano e sofá protegido!"',
    'Regras obrigatórias:',
    '- Responda APENAS com a frase final (máximo 110 caracteres).',
    '- Não coloque aspas, não coloque preços, não coloque links, não use asteriscos.',
    '- Escreva em português do Brasil natural e empolgante.',
    instrucaoExtra?.trim() ? `Instrução adicional do administrador: ${instrucaoExtra.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const response = await fetch(GEMINI_ENDPOINT, {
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
            parts: [
              {
                text: `Crie uma chamada criativa para divulgar este produto: ${tituloProduto}`,
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        texto: null,
        erro: `HTTP ${response.status}: ${errText.slice(0, 200)}`,
      };
    }

    const json = (await response.json()) as GeminiGenerateResponse;
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!rawText) {
      return {
        texto: null,
        erro: json.error?.message ?? 'Gemini retornou resposta vazia.',
      };
    }

    const limpo = rawText
      .replace(/^["'“”*]+|["'“”*]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return { texto: limpo || null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { texto: null, erro: message };
  }
}
