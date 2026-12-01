import { DESCONTO_MINIMO_PERCENTUAL } from '@/config/buscas';
import type { OfertaCapturada } from '@/types/ofertas';

interface MercadoLivreSearchItem {
  id: string;
  title: string;
  price: number;
  original_price: number | null;
  permalink: string;
  thumbnail: string;
}

interface MercadoLivreSearchResponse {
  results?: MercadoLivreSearchItem[];
}

interface MercadoLivreTokenCache {
  token: string;
  expiresAtMs: number;
}

let cachedMlToken: MercadoLivreTokenCache | null = null;

export async function obterAccessTokenMercadoLivre(): Promise<string | null> {
  const staticToken = process.env.ML_ACCESS_TOKEN?.trim();
  if (staticToken) {
    return staticToken;
  }

  const clientId = process.env.ML_CLIENT_ID?.trim();
  const clientSecret = process.env.ML_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }

  if (cachedMlToken && Date.now() < cachedMlToken.expiresAtMs - 60_000) {
    return cachedMlToken.token;
  }

  try {
    const res = await fetch('https://api.mercadolibre.com/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(`[MercadoLivre] Falha ao gerar token OAuth (HTTP ${res.status}).`);
      return null;
    }

    const json = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!json.access_token) {
      return null;
    }

    cachedMlToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + (json.expires_in ?? 21600) * 1000,
    };

    return cachedMlToken.token;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[MercadoLivre] Erro ao obter token OAuth: ${message}`);
    return null;
  }
}

export function buildAffiliateUrlMercadoLivre(cleanUrl: string): string {
  const tag = process.env.ML_AFFILIATE_TAG?.trim();
  const tool = process.env.ML_AFFILIATE_TOOL?.trim();

  if (!tag || !tool) {
    return cleanUrl;
  }

  const separador = cleanUrl.includes('?') ? '&' : '?';
  return `${cleanUrl}${separador}matt_word=${encodeURIComponent(tag)}&matt_tool=${encodeURIComponent(tool)}`;
}

function formatHighResImage(thumbnail: string | undefined): string | null {
  if (!thumbnail) {
    return null;
  }

  return thumbnail
    .replace(/^http:\/\//i, 'https://')
    .replace(/-I\.(jpg|jpeg|webp)$/i, '-O.$1');
}

/**
 * Captura ofertas com desconto real na API do Mercado Livre (MLB).
 * Suporta autenticação OAuth oficial via ML_CLIENT_ID/ML_CLIENT_SECRET ou ML_ACCESS_TOKEN.
 */
export async function capturarMercadoLivre(
  termo: string,
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(termo)}&limit=20&sort=relevance`;
  const accessToken = await obterAccessTokenMercadoLivre();

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'GestaoTataPromos/1.0',
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn(
        `[MercadoLivre] Falha HTTP ${response.status} para termo "${termo}".${
          response.status === 403 && !accessToken
            ? ' Configure ML_CLIENT_ID e ML_CLIENT_SECRET (OAuth) para autorizar a API.'
            : ''
        }`,
      );
      return [];
    }

    const data = (await response.json()) as MercadoLivreSearchResponse;
    const results = Array.isArray(data.results) ? data.results : [];
    const ofertas: OfertaCapturada[] = [];

    for (const item of results) {
      if (
        !item.id ||
        !item.title ||
        !item.permalink ||
        typeof item.price !== 'number' ||
        typeof item.original_price !== 'number' ||
        item.price <= 0 ||
        item.original_price <= item.price
      ) {
        continue;
      }

      const percentualDesconto = Math.round(
        ((item.original_price - item.price) / item.original_price) * 100,
      );

      if (percentualDesconto < descontoMinimo) {
        continue;
      }

      const urlOriginal = item.permalink.split('?')[0];

      ofertas.push({
        marketplace: 'mercadolivre',
        item_id: item.id,
        titulo: item.title.trim(),
        url_original: urlOriginal,
        url_afiliado: buildAffiliateUrlMercadoLivre(urlOriginal),
        imagem_url: formatHighResImage(item.thumbnail),
        preco_anterior: Number(item.original_price.toFixed(2)),
        preco_atual: Number(item.price.toFixed(2)),
        percentual_desconto: percentualDesconto,
      });
    }

    return ofertas;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[MercadoLivre] Erro ao capturar "${termo}": ${message}`);
    return [];
  }
}
