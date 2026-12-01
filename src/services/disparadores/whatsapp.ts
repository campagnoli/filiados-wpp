export interface ResultadoEnvioWhatsApp {
  ok: boolean;
  erro?: string;
  tempoDigitacaoMs?: number;
}

export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  instance: string;
  targetJid: string;
}

export interface OpcoesEnvioWhatsApp {
  /** Simula estado "digitando..." na Evolution API antes de enviar. */
  simularDigitando?: boolean;
  /** Aplica micro-variação natural no CTA para evitar hash/texto idêntico (anti-spam). */
  variarTexto?: boolean;
}

const VARIACOES_CTA = [
  '🛒 *Compre aqui:*',
  '👉 *Garanta aqui:*',
  '🔗 *Link da oferta:*',
  '🛍️ *Aproveite aqui:*',
  '⚡ *Pegue aqui:*',
];

export function getEvolutionConfig(): EvolutionConfig | null {
  const baseUrl = process.env.EVOLUTION_API_URL?.trim().replace(/\/+$/, '');
  const apiKey = process.env.EVOLUTION_API_KEY?.trim();
  const instance = (
    process.env.EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE_NAME
  )?.trim();
  const targetJid = process.env.EVOLUTION_TARGET_JID?.trim() || '';

  if (!baseUrl || !apiKey || !instance) {
    return null;
  }

  return { baseUrl, apiKey, instance, targetJid };
}

/**
 * Calcula um tempo de digitação realista (2,2s a 5,2s) proporcional ao texto + jitter aleatório.
 */
export function calcularTempoDigitacaoMs(mensagem: string): number {
  const base = Math.min(3400, Math.max(1800, mensagem.length * 14));
  const jitter = Math.floor(Math.random() * 1800) + 400;
  return Math.min(5200, base + jitter);
}

/**
 * Aplica variação sutil na linha de chamada de link para evitar mensagens estruturalmente idênticas.
 */
export function aplicarVariacaoAntiSpam(mensagem: string): string {
  if (!mensagem.includes('🛒 *Compre aqui:*')) {
    return mensagem;
  }
  const escolhido =
    VARIACOES_CTA[Math.floor(Math.random() * VARIACOES_CTA.length)] ??
    '🛒 *Compre aqui:*';
  return mensagem.replace('🛒 *Compre aqui:*', escolhido);
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Envia presença "composing" ("digitando...") via Evolution API.
 * Falhas são ignoradas silenciosamente para nunca impedir o envio da mensagem.
 */
async function enviarPresencaDigitando(
  config: EvolutionConfig,
  targetJid: string,
  duracaoMs: number,
): Promise<void> {
  const url = `${config.baseUrl}/chat/sendPresence/${encodeURIComponent(config.instance)}`;

  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.apiKey,
      },
      body: JSON.stringify({
        number: targetJid,
        delay: duracaoMs,
        presence: 'composing',
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Algumas versões/configurações da Evolution API não expõem sendPresence; segue normalmente.
  }
}

async function postEvolution(
  config: EvolutionConfig,
  endpoint: 'sendMedia' | 'sendText',
  body: Record<string, unknown>,
): Promise<ResultadoEnvioWhatsApp> {
  const url = `${config.baseUrl}/message/${endpoint}/${encodeURIComponent(config.instance)}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const responseText = await response.text().catch(() => '');
      return {
        ok: false,
        erro: `HTTP ${response.status} (${endpoint}): ${responseText.slice(0, 300)}`,
      };
    }

    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, erro: `Erro de rede (${endpoint}): ${message}` };
  }
}

/**
 * Envia mensagem para o grupo/contato configurado na Evolution API.
 * Com proteção anti-spam: simula "digitando...", aplica variação natural no texto
 * e faz fallback automático de mídia (`sendMedia`) para texto (`sendText`).
 */
export async function enviarMensagemWhatsApp(
  mensagem: string,
  imagemUrl?: string | null,
  targetJidOverride?: string | null,
  opcoes?: OpcoesEnvioWhatsApp,
): Promise<ResultadoEnvioWhatsApp> {
  const config = getEvolutionConfig();
  const targetJid = targetJidOverride?.trim() || config?.targetJid;

  if (!config || !targetJid) {
    return {
      ok: false,
      erro: 'Variáveis da Evolution API (URL, KEY, INSTANCE ou TARGET_JID) não configuradas.',
    };
  }

  const textoFinal = opcoes?.variarTexto
    ? aplicarVariacaoAntiSpam(mensagem)
    : mensagem;

  let tempoDigitacaoMs = 0;

  if (opcoes?.simularDigitando) {
    tempoDigitacaoMs = calcularTempoDigitacaoMs(textoFinal);
    await enviarPresencaDigitando(config, targetJid, tempoDigitacaoMs);
    // Aguarda uma fração humana antes de disparar o payload (Evolution v2 também aplica `delay`)
    const pausaPreEnvio = Math.min(2500, Math.round(tempoDigitacaoMs * 0.55));
    await aguardar(pausaPreEnvio);
  }

  const delayEvolution = opcoes?.simularDigitando
    ? Math.max(1200, Math.round(tempoDigitacaoMs * 0.45))
    : undefined;

  if (imagemUrl?.trim()) {
    const mediaBody: Record<string, unknown> = {
      number: targetJid,
      mediatype: 'image',
      media: imagemUrl.trim(),
      caption: textoFinal,
    };
    if (delayEvolution) {
      mediaBody.delay = delayEvolution;
    }

    const mediaResult = await postEvolution(config, 'sendMedia', mediaBody);

    if (mediaResult.ok) {
      return { ...mediaResult, tempoDigitacaoMs };
    }

    console.warn(
      `[WhatsApp] Falha ao enviar mídia (${mediaResult.erro}). Tentando fallback em texto.`,
    );
  }

  const textBody: Record<string, unknown> = {
    number: targetJid,
    text: textoFinal,
  };
  if (delayEvolution) {
    textBody.delay = delayEvolution;
  }

  const textResult = await postEvolution(config, 'sendText', textBody);
  return { ...textResult, tempoDigitacaoMs };
}
