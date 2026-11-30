export interface ResultadoEnvioWhatsApp {
  ok: boolean;
  erro?: string;
}

export interface EvolutionConfig {
  baseUrl: string;
  apiKey: string;
  instance: string;
  targetJid: string;
}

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
      signal: AbortSignal.timeout(10000),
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
 * Tenta enviar com imagem (`sendMedia`) quando disponível, com fallback automático para texto (`sendText`).
 */
export async function enviarMensagemWhatsApp(
  mensagem: string,
  imagemUrl?: string | null,
  targetJidOverride?: string | null,
): Promise<ResultadoEnvioWhatsApp> {
  const config = getEvolutionConfig();
  const targetJid = targetJidOverride?.trim() || config?.targetJid;

  if (!config || !targetJid) {
    return {
      ok: false,
      erro: 'Variáveis da Evolution API (URL, KEY, INSTANCE ou TARGET_JID) não configuradas.',
    };
  }

  if (imagemUrl?.trim()) {
    const mediaResult = await postEvolution(config, 'sendMedia', {
      number: targetJid,
      mediatype: 'image',
      media: imagemUrl.trim(),
      caption: mensagem,
    });

    if (mediaResult.ok) {
      return mediaResult;
    }

    console.warn(
      `[WhatsApp] Falha ao enviar mídia (${mediaResult.erro}). Tentando fallback em texto.`,
    );
  }

  return postEvolution(config, 'sendText', {
    number: targetJid,
    text: mensagem,
  });
}
