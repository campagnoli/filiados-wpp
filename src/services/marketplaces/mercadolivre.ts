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

interface MercadoLivreProductPicture {
  id?: string;
  url?: string;
}

interface MercadoLivreCatalogProductRaw {
  id?: string;
  catalog_product_id?: string;
  status?: string;
  name?: string;
  family_name?: string;
  domain_id?: string;
  permalink?: string;
  pictures?: MercadoLivreProductPicture[];
  buy_box_winner?: {
    item_id?: string;
    price?: number;
    original_price?: number | null;
  } | null;
}

interface MercadoLivreProductSearchResponse {
  results?: MercadoLivreCatalogProductRaw[];
}

interface MercadoLivreHighlightsResponse {
  content?: Array<{
    id?: string;
    position?: number;
    type?: string;
  }>;
}

interface MercadoLivreTrendRaw {
  keyword?: string;
  url?: string;
}

export interface ProdutoCatalogoML {
  id: string;
  titulo: string;
  imagem_url: string | null;
  url_original: string;
  url_afiliado: string;
  domain_id: string | null;
  preco_atual: number | null;
  preco_anterior: number | null;
}

export interface TendenciaML {
  keyword: string;
  url: string;
}

export const CATEGORIAS_DESTAQUE_ML = [
  { id: 'MLB1574', nome: 'Casa, Móveis e Decoração' },
  { id: 'MLB5726', nome: 'Eletrodomésticos' },
  { id: 'MLB1000', nome: 'Eletrônicos, Áudio e Vídeo' },
  { id: 'MLB1051', nome: 'Celulares e Telefones' },
  { id: 'MLB1246', nome: 'Beleza e Cuidado Pessoal' },
  { id: 'MLB1384', nome: 'Bebês' },
  { id: 'MLB1276', nome: 'Esportes e Fitness' },
  { id: 'MLB1648', nome: 'Informática' },
] as const;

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
      console.warn(
        `[MercadoLivre] Falha ao gerar token OAuth (HTTP ${res.status}).`,
      );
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

function mapCatalogProduct(
  raw: MercadoLivreCatalogProductRaw,
): ProdutoCatalogoML | null {
  const id = (raw.id ?? raw.catalog_product_id)?.trim();
  const titulo = (raw.name ?? raw.family_name)?.trim();
  if (!id || !titulo) {
    return null;
  }

  const imagem = formatHighResImage(raw.pictures?.[0]?.url);
  const urlOriginal =
    raw.permalink && raw.permalink.startsWith('http')
      ? raw.permalink.split('?')[0]
      : `https://www.mercadolivre.com.br/p/${id}`;

  const precoAtual =
    typeof raw.buy_box_winner?.price === 'number' &&
    raw.buy_box_winner.price > 0
      ? Number(raw.buy_box_winner.price.toFixed(2))
      : null;

  const precoAnterior =
    typeof raw.buy_box_winner?.original_price === 'number' &&
    precoAtual &&
    raw.buy_box_winner.original_price > precoAtual
      ? Number(raw.buy_box_winner.original_price.toFixed(2))
      : null;

  return {
    id,
    titulo,
    imagem_url: imagem,
    url_original: urlOriginal,
    url_afiliado: buildAffiliateUrlMercadoLivre(urlOriginal),
    domain_id: raw.domain_id ?? null,
    preco_atual: precoAtual,
    preco_anterior: precoAnterior,
  };
}

/**
 * Consulta um produto no Catálogo oficial do Mercado Livre (`GET /products/{id}`).
 * Retorna título limpo, imagem HD (1200x1200) e link de afiliado.
 */
export async function consultarProdutoCatalogoMercadoLivre(
  mlbId: string,
): Promise<ProdutoCatalogoML | null> {
  const accessToken = await obterAccessTokenMercadoLivre();
  if (!accessToken) {
    return null;
  }

  try {
    const res = await fetch(
      `https://api.mercadolibre.com/products/${encodeURIComponent(mlbId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'GestaoTataPromos/1.0',
        },
        signal: AbortSignal.timeout(7000),
      },
    );

    if (!res.ok) {
      return null;
    }

    const raw = (await res.json()) as MercadoLivreCatalogProductRaw;
    if (raw.status && raw.status !== 'active') {
      return null;
    }

    return mapCatalogProduct(raw);
  } catch {
    return null;
  }
}

/**
 * Busca produtos ativos no Catálogo oficial do Mercado Livre (`GET /products/search`).
 */
export async function buscarCatalogoMercadoLivre(
  termo: string,
  limit = 12,
): Promise<ProdutoCatalogoML[]> {
  const q = termo.trim();
  if (!q) {
    return [];
  }

  const accessToken = await obterAccessTokenMercadoLivre();
  if (!accessToken) {
    return [];
  }

  const clampedLimit = Math.max(1, Math.min(20, Math.round(limit)));
  const url = `https://api.mercadolibre.com/products/search?status=active&site_id=MLB&q=${encodeURIComponent(q)}&limit=${clampedLimit}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'GestaoTataPromos/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      console.warn(
        `[MercadoLivre] Falha HTTP ${res.status} ao buscar catálogo para "${q}".`,
      );
      return [];
    }

    const data = (await res.json()) as MercadoLivreProductSearchResponse;
    const results = Array.isArray(data.results) ? data.results : [];

    return results
      .map(mapCatalogProduct)
      .filter((item): item is ProdutoCatalogoML => item !== null);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[MercadoLivre] Erro ao buscar catálogo "${q}": ${message}`);
    return [];
  }
}

/**
 * Lista os termos em alta no Mercado Livre Brasil (`GET /trends/MLB`).
 */
export async function listarTendenciasMercadoLivre(
  limit = 12,
): Promise<TendenciaML[]> {
  const accessToken = await obterAccessTokenMercadoLivre();
  if (!accessToken) {
    return [];
  }

  try {
    const res = await fetch('https://api.mercadolibre.com/trends/MLB', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'GestaoTataPromos/1.0',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as MercadoLivreTrendRaw[];
    if (!Array.isArray(data)) {
      return [];
    }

    return data
      .filter(
        (t): t is { keyword: string; url: string } =>
          typeof t.keyword === 'string' &&
          t.keyword.trim().length > 0 &&
          typeof t.url === 'string',
      )
      .slice(0, Math.max(1, Math.min(20, limit)))
      .map((t) => ({
        keyword: t.keyword.trim(),
        url: t.url.trim(),
      }));
  } catch {
    return [];
  }
}

/**
 * Lista os produtos mais vendidos de uma categoria do Mercado Livre Brasil
 * combinando `GET /highlights/MLB/category/{id}` + `GET /products/{id}`.
 */
export async function listarMaisVendidosMercadoLivre(
  categoryId: string,
  limit = 10,
): Promise<ProdutoCatalogoML[]> {
  const accessToken = await obterAccessTokenMercadoLivre();
  if (!accessToken) {
    return [];
  }

  const cat = categoryId.trim() || 'MLB1574';
  const clampedLimit = Math.max(1, Math.min(15, Math.round(limit)));

  try {
    const res = await fetch(
      `https://api.mercadolibre.com/highlights/MLB/category/${encodeURIComponent(cat)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'GestaoTataPromos/1.0',
        },
        signal: AbortSignal.timeout(8000),
      },
    );

    if (!res.ok) {
      return [];
    }

    const data = (await res.json()) as MercadoLivreHighlightsResponse;
    const productIds = (data.content ?? [])
      .filter((entry) => entry.type === 'PRODUCT' && typeof entry.id === 'string')
      .map((entry) => entry.id as string)
      .slice(0, clampedLimit);

    if (productIds.length === 0) {
      return [];
    }

    const produtos = await Promise.all(
      productIds.map((id) => consultarProdutoCatalogoMercadoLivre(id)),
    );

    return produtos.filter((p): p is ProdutoCatalogoML => p !== null);
  } catch {
    return [];
  }
}

/**
 * Captura ofertas com desconto real na API do Mercado Livre (MLB).
 *
 * Nota: o Mercado Livre restringiu o endpoint público `/sites/MLB/search` (HTTP 403)
 * para aplicações padrão e não expõe preço de terceiros em `/products/{id}`.
 * Por padrão, o cron automático evita chamadas 403 desnecessárias e retorna `[]`;
 * defina `ML_ENABLE_LEGACY_SEARCH=true` caso a conta tenha liberação comercial para `/sites/MLB/search`.
 */
export async function capturarMercadoLivre(
  termo: string,
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  if (process.env.ML_ENABLE_LEGACY_SEARCH !== 'true') {
    return [];
  }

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
        `[MercadoLivre] Falha HTTP ${response.status} para termo "${termo}".`,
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
