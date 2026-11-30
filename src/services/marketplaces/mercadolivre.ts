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

function buildAffiliateUrl(cleanUrl: string): string {
  const tag = process.env.ML_AFFILIATE_TAG?.trim();
  const tool = process.env.ML_AFFILIATE_TOOL?.trim();

  if (!tag || !tool) {
    return cleanUrl;
  }

  return `${cleanUrl}?matt_word=${encodeURIComponent(tag)}&matt_tool=${encodeURIComponent(tool)}`;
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
 * Captura ofertas com desconto real na API pública do Mercado Livre (MLB).
 */
export async function capturarMercadoLivre(
  termo: string,
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(termo)}&limit=20&sort=relevance`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'FiliadosWppBot/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn(`[MercadoLivre] Falha HTTP ${response.status} para termo "${termo}".`);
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
        url_afiliado: buildAffiliateUrl(urlOriginal),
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
