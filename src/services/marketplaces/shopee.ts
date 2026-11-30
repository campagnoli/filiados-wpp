import { createHash } from 'node:crypto';
import { DESCONTO_MINIMO_PERCENTUAL } from '@/config/buscas';
import type { OfertaCapturada } from '@/types/ofertas';

const SHOPEE_GRAPHQL_ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

const PRODUCT_OFFER_QUERY = `
  query ProductOfferSearch($keyword: String!) {
    productOfferV2(keyword: $keyword, listType: 0, sortType: 2, limit: 15) {
      nodes {
        itemId
        productName
        priceMin
        priceMax
        priceDiscountRate
        imageUrl
        productLink
        offerLink
      }
    }
  }
`;

interface ShopeeProductNode {
  itemId: string | number;
  productName: string;
  priceMin: string | number;
  priceMax?: string | number;
  priceDiscountRate: string | number;
  imageUrl?: string | null;
  productLink?: string | null;
  offerLink?: string | null;
}

interface ShopeeGraphQLResponse {
  data?: {
    productOfferV2?: {
      nodes?: ShopeeProductNode[];
    };
  };
  errors?: Array<{ message?: string }>;
}

/**
 * Captura ofertas via Shopee Affiliate Open API (GraphQL com assinatura SHA256).
 */
export async function capturarShopee(
  termo: string,
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  const appId = process.env.SHOPEE_APP_ID?.trim();
  const appSecret = process.env.SHOPEE_APP_SECRET?.trim();

  if (!appId || !appSecret) {
    console.warn('[Shopee] Credenciais SHOPEE_APP_ID/SHOPEE_APP_SECRET não configuradas. Pulando.');
    return [];
  }

  const payloadString = JSON.stringify({
    query: PRODUCT_OFFER_QUERY,
    variables: { keyword: termo },
  });

  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHash('sha256')
    .update(`${appId}${timestamp}${payloadString}${appSecret}`)
    .digest('hex');

  try {
    const response = await fetch(SHOPEE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`,
      },
      body: payloadString,
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn(`[Shopee] Falha HTTP ${response.status} para termo "${termo}".`);
      return [];
    }

    const json = (await response.json()) as ShopeeGraphQLResponse;

    if (Array.isArray(json.errors) && json.errors.length > 0) {
      const msg = json.errors.map((e) => e.message ?? 'Erro GraphQL').join('; ');
      console.warn(`[Shopee] Erro GraphQL para "${termo}": ${msg}`);
      return [];
    }

    const nodes = json.data?.productOfferV2?.nodes ?? [];
    const ofertas: OfertaCapturada[] = [];

    for (const node of nodes) {
      const precoAtual = Number(node.priceMin);
      const percentualDesconto = Math.round(Number(node.priceDiscountRate));

      if (
        !node.itemId ||
        !node.productName ||
        !Number.isFinite(precoAtual) ||
        precoAtual <= 0 ||
        !Number.isFinite(percentualDesconto) ||
        percentualDesconto < descontoMinimo ||
        percentualDesconto >= 100
      ) {
        continue;
      }

      const precoAnterior = Number((precoAtual / (1 - percentualDesconto / 100)).toFixed(2));
      if (precoAnterior <= precoAtual) {
        continue;
      }

      const urlAfiliado = node.offerLink?.trim() || node.productLink?.trim();
      const urlOriginal = node.productLink?.trim() || urlAfiliado;
      if (!urlAfiliado || !urlOriginal) {
        continue;
      }

      ofertas.push({
        marketplace: 'shopee',
        item_id: String(node.itemId),
        titulo: node.productName.trim(),
        url_original: urlOriginal,
        url_afiliado: urlAfiliado,
        imagem_url: node.imageUrl?.trim() || null,
        preco_anterior: precoAnterior,
        preco_atual: Number(precoAtual.toFixed(2)),
        percentual_desconto: percentualDesconto,
      });
    }

    return ofertas;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Shopee] Erro ao capturar "${termo}": ${message}`);
    return [];
  }
}
