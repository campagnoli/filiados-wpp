import { createHash } from 'node:crypto';
import {
  buildAffiliateUrlMercadoLivre,
  consultarProdutoCatalogoMercadoLivre,
  obterAccessTokenMercadoLivre,
} from '@/services/marketplaces/mercadolivre';
import type { Marketplace } from '@/types/ofertas';

const SHOPEE_GRAPHQL_ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

export interface ProdutoExtraido {
  marketplace: Marketplace;
  item_id: string;
  titulo: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string | null;
  preco_anterior: number | null;
  preco_atual: number | null;
  percentual_desconto: number;
  avisos: string[];
}

function isHostPrivadoOuInvalido(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Bloqueia IPs privados IPv4
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

export function validarUrlProduto(rawUrl: string): URL {
  const limpa = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(limpa);
  } catch {
    throw new Error('Link inválido. Cole uma URL completa começando com https://');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Apenas links http:// ou https:// são permitidos.');
  }

  if (isHostPrivadoOuInvalido(parsed.hostname)) {
    throw new Error('Endereço não permitido.');
  }

  return parsed;
}

export function detectarMarketplacePorUrl(urlStr: string): Marketplace | null {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (
      host.includes('mercadolivre') ||
      host.includes('mercadolibre') ||
      host === 'meli.la' ||
      host.endsWith('.meli.la')
    ) {
      return 'mercadolivre';
    }
    if (
      host.includes('shopee') ||
      host === 'shp.ee' ||
      host.endsWith('.shp.ee')
    ) {
      return 'shopee';
    }
    if (
      host.includes('amazon.') ||
      host === 'amzn.to' ||
      host.endsWith('.amzn.to') ||
      host === 'a.co'
    ) {
      return 'amazon';
    }
    return null;
  } catch {
    return null;
  }
}

function ehLinkEncurtadoAfiliado(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'meli.la' ||
      host.endsWith('.meli.la') ||
      host === 'amzn.to' ||
      host.endsWith('.amzn.to') ||
      host === 's.shopee.com.br' ||
      host === 'shp.ee' ||
      host.endsWith('.shp.ee')
    ) {
      return true;
    }
    if (
      parsed.searchParams.has('matt_word') ||
      parsed.searchParams.has('tag') ||
      parsed.searchParams.has('af_siteid') ||
      parsed.searchParams.has('uls_trackid')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extrairMlbId(texto: string): string | null {
  const match = texto.match(/MLB-?(\d{6,14})/i);
  if (!match) return null;
  return `MLB${match[1]}`;
}

function extrairShopeeItemId(urlStr: string): string | null {
  const matchI = urlStr.match(/-i\.\d+\.(\d{6,20})/);
  if (matchI) return matchI[1];
  const matchProd = urlStr.match(/\/product\/\d+\/(\d{6,20})/);
  if (matchProd) return matchProd[1];
  return null;
}

function extrairAmazonAsin(urlStr: string): string | null {
  const match = urlStr.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
  return match ? match[1].toUpperCase() : null;
}

function gerarItemIdManual(urlStr: string, idExtraido: string | null): string {
  if (idExtraido) {
    return `manual:${idExtraido}`;
  }
  const hash = createHash('sha1').update(urlStr).digest('hex').slice(0, 12);
  return `manual:${hash}`;
}

function decodificarEntidadesHtml(texto: string): string {
  return texto
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumeroPreco(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) {
    return Number(valor.toFixed(2));
  }
  if (typeof valor !== 'string') return null;

  const limpo = valor.replace(/[^\d.,]/g, '').trim();
  if (!limpo) return null;

  // Formato brasileiro: 1.299,90
  if (limpo.includes(',') && limpo.includes('.')) {
    const ultimoPonto = limpo.lastIndexOf('.');
    const ultimaVirgula = limpo.lastIndexOf(',');
    const normalizado =
      ultimaVirgula > ultimoPonto
        ? limpo.replace(/\./g, '').replace(',', '.')
        : limpo.replace(/,/g, '');
    const num = Number(normalizado);
    return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
  }

  if (limpo.includes(',')) {
    const num = Number(limpo.replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
  }

  const num = Number(limpo);
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
}

function extrairMetaTag(html: string, chaves: string[]): string | null {
  for (const chave of chaves) {
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${chave}["'][^>]+content=["']([^"']+)["']`,
      'i',
    );
    const m1 = html.match(regex1);
    if (m1?.[1]) return decodificarEntidadesHtml(m1[1]);

    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${chave}["']`,
      'i',
    );
    const m2 = html.match(regex2);
    if (m2?.[1]) return decodificarEntidadesHtml(m2[1]);
  }
  return null;
}

interface DadosHtmlExtraidos {
  titulo: string | null;
  imagem_url: string | null;
  preco_atual: number | null;
  preco_anterior: number | null;
  finalUrl: string;
}

function extrairDeJsonLd(html: string): Partial<DadosHtmlExtraidos> {
  const resultado: Partial<DadosHtmlExtraidos> = {};
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(html)) !== null) {
    try {
      const raw = match[1].trim();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      const objetos = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed !== null && '@graph' in parsed && Array.isArray((parsed as { '@graph': unknown[] })['@graph'])
          ? (parsed as { '@graph': unknown[] })['@graph']
          : [parsed];

      for (const obj of objetos) {
        if (!obj || typeof obj !== 'object') continue;
        const rec = obj as Record<string, unknown>;
        const tipo = String(rec['@type'] ?? '').toLowerCase();
        if (!tipo.includes('product')) continue;

        if (!resultado.titulo && typeof rec.name === 'string') {
          resultado.titulo = decodificarEntidadesHtml(rec.name);
        }

        if (!resultado.imagem_url) {
          if (typeof rec.image === 'string') {
            resultado.imagem_url = rec.image;
          } else if (Array.isArray(rec.image) && typeof rec.image[0] === 'string') {
            resultado.imagem_url = rec.image[0];
          }
        }

        const offers = rec.offers;
        const offerObj = Array.isArray(offers)
          ? (offers[0] as Record<string, unknown> | undefined)
          : (offers as Record<string, unknown> | undefined);

        if (offerObj && typeof offerObj === 'object') {
          const preco =
            parseNumeroPreco(offerObj.price) ??
            parseNumeroPreco(offerObj.lowPrice);
          if (preco && !resultado.preco_atual) {
            resultado.preco_atual = preco;
          }
          const precoAlto = parseNumeroPreco(offerObj.highPrice);
          if (precoAlto && preco && precoAlto > preco && !resultado.preco_anterior) {
            resultado.preco_anterior = precoAlto;
          }
        }
      }
    } catch {
      // Ignora JSON-LD malformado
    }
  }

  return resultado;
}

async function buscarHtmlPagina(urlStr: string): Promise<DadosHtmlExtraidos | null> {
  try {
    const res = await fetch(urlStr, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8',
      },
      signal: AbortSignal.timeout(9000),
    });

    const finalUrl = res.url || urlStr;
    if (!res.ok) {
      return {
        titulo: null,
        imagem_url: null,
        preco_atual: null,
        preco_anterior: null,
        finalUrl,
      };
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return {
        titulo: null,
        imagem_url: null,
        preco_atual: null,
        preco_anterior: null,
        finalUrl,
      };
    }

    const html = await res.text();
    const jsonLd = extrairDeJsonLd(html);

    let titulo =
      jsonLd.titulo ??
      extrairMetaTag(html, ['og:title', 'twitter:title']) ??
      null;

    if (!titulo) {
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch?.[1]) {
        titulo = decodificarEntidadesHtml(titleMatch[1]);
      }
    }

    // Limpa sufixos comuns de título de marketplaces
    if (titulo) {
      titulo = titulo
        .replace(/\s*\|\s*Mercado\s*Livre.*$/i, '')
        .replace(/\s*-\s*R\$\s*[\d.,]+.*$/i, '')
        .replace(/\s*:\s*Amazon\.com\.br.*$/i, '')
        .replace(/\s*\|\s*Shopee Brasil.*$/i, '')
        .trim();
    }

    const imagem_url =
      jsonLd.imagem_url ??
      extrairMetaTag(html, ['og:image', 'twitter:image']) ??
      null;

    const precoMeta = parseNumeroPreco(
      extrairMetaTag(html, [
        'product:price:amount',
        'og:price:amount',
        'twitter:data1',
      ]),
    );

    const preco_atual = jsonLd.preco_atual ?? precoMeta ?? null;
    const preco_anterior = jsonLd.preco_anterior ?? null;

    return {
      titulo: titulo && titulo.length >= 3 ? titulo : null,
      imagem_url: imagem_url && imagem_url.startsWith('http') ? imagem_url : null,
      preco_atual,
      preco_anterior,
      finalUrl,
    };
  } catch {
    return null;
  }
}

async function consultarApiMercadoLivre(mlbId: string): Promise<{
  titulo: string;
  preco_atual: number | null;
  preco_anterior: number | null;
  imagem_url: string | null;
  permalink: string;
} | null> {
  try {
    // 1. Tenta primeiro a API oficial de Catálogo (/products/{id}), que retorna título limpo e foto HD
    const produtoCatalogo = await consultarProdutoCatalogoMercadoLivre(mlbId);
    if (produtoCatalogo) {
      return {
        titulo: produtoCatalogo.titulo,
        preco_atual: produtoCatalogo.preco_atual,
        preco_anterior: produtoCatalogo.preco_anterior,
        imagem_url: produtoCatalogo.imagem_url,
        permalink: produtoCatalogo.url_original,
      };
    }

    // 2. Fallback para /items/{id} (funciona para anúncios próprios ou contas liberadas)
    const token = await obterAccessTokenMercadoLivre();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'GestaoTataPromos/1.0',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(`https://api.mercadolibre.com/items/${mlbId}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) return null;

    const data = (await res.json()) as {
      title?: string;
      price?: number;
      original_price?: number | null;
      permalink?: string;
      thumbnail?: string;
      pictures?: Array<{ secure_url?: string; url?: string }>;
    };

    if (!data.title) {
      return null;
    }

    const picture =
      data.pictures?.[0]?.secure_url ??
      data.pictures?.[0]?.url ??
      data.thumbnail
        ?.replace(/^http:\/\//i, 'https://')
        .replace(/-I\.(jpg|jpeg|webp)$/i, '-O.$1') ??
      null;

    const precoAtual =
      typeof data.price === 'number' && data.price > 0
        ? Number(data.price.toFixed(2))
        : null;

    const precoAnterior =
      typeof data.original_price === 'number' &&
      precoAtual &&
      data.original_price > precoAtual
        ? Number(data.original_price.toFixed(2))
        : null;

    return {
      titulo: data.title.trim(),
      preco_atual: precoAtual,
      preco_anterior: precoAnterior,
      imagem_url: picture,
      permalink: (data.permalink ?? '').split('?')[0],
    };
  } catch {
    return null;
  }
}

async function consultarApiShopee(
  itemId: string,
  originUrl: string,
): Promise<{
  titulo: string | null;
  preco_atual: number | null;
  preco_anterior: number | null;
  imagem_url: string | null;
  offerLink: string | null;
} | null> {
  const appId = process.env.SHOPEE_APP_ID?.trim();
  const appSecret = process.env.SHOPEE_APP_SECRET?.trim();
  if (!appId || !appSecret) return null;

  const query = `
    query ProductByItem($itemId: Int64) {
      productOfferV2(itemId: $itemId, limit: 1) {
        nodes {
          itemId
          productName
          priceMin
          priceDiscountRate
          imageUrl
          offerLink
        }
      }
    }
  `;

  try {
    const payloadString = JSON.stringify({
      query,
      variables: { itemId: Number(itemId) },
    });
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash('sha256')
      .update(`${appId}${timestamp}${payloadString}${appSecret}`)
      .digest('hex');

    const res = await fetch(SHOPEE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`,
      },
      body: payloadString,
      signal: AbortSignal.timeout(7000),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        data?: {
          productOfferV2?: {
            nodes?: Array<{
              productName?: string;
              priceMin?: string | number;
              priceDiscountRate?: string | number;
              imageUrl?: string | null;
              offerLink?: string | null;
            }>;
          };
        };
      };

      const node = json.data?.productOfferV2?.nodes?.[0];
      if (node) {
        const precoAtual = parseNumeroPreco(node.priceMin);
        const desc = Math.round(Number(node.priceDiscountRate ?? 0));
        const precoAnterior =
          precoAtual && desc > 0 && desc < 100
            ? Number((precoAtual / (1 - desc / 100)).toFixed(2))
            : null;

        return {
          titulo: node.productName?.trim() || null,
          preco_atual: precoAtual,
          preco_anterior: precoAnterior,
          imagem_url: node.imageUrl?.trim() || null,
          offerLink: node.offerLink?.trim() || null,
        };
      }
    }

    // Fallback: tenta apenas gerar link curto de afiliado Shopee se não veio no productOfferV2
    const shortMutation = `
      mutation GenShortLink($originUrl: String!) {
        generateShortLink(input: { originUrl: $originUrl }) {
          shortLink
        }
      }
    `;
    const shortPayload = JSON.stringify({
      query: shortMutation,
      variables: { originUrl },
    });
    const ts2 = Math.floor(Date.now() / 1000);
    const sig2 = createHash('sha256')
      .update(`${appId}${ts2}${shortPayload}${appSecret}`)
      .digest('hex');

    const resShort = await fetch(SHOPEE_GRAPHQL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `SHA256 Credential=${appId}, Timestamp=${ts2}, Signature=${sig2}`,
      },
      body: shortPayload,
      signal: AbortSignal.timeout(7000),
    });

    if (resShort.ok) {
      const jsonShort = (await resShort.json()) as {
        data?: { generateShortLink?: { shortLink?: string } };
      };
      const shortLink = jsonShort.data?.generateShortLink?.shortLink?.trim();
      if (shortLink) {
        return {
          titulo: null,
          preco_atual: null,
          preco_anterior: null,
          imagem_url: null,
          offerLink: shortLink,
        };
      }
    }
  } catch {
    // Ignora falha silenciosamente e segue com fallback
  }

  return null;
}

function construirUrlAfiliadoAmazon(urlOriginal: string, asin: string | null): string {
  const partnerTag = process.env.AMAZON_PARTNER_TAG?.trim();
  if (!partnerTag) return urlOriginal;

  if (asin) {
    return `https://www.amazon.com.br/dp/${asin}?tag=${encodeURIComponent(partnerTag)}`;
  }

  try {
    const parsed = new URL(urlOriginal);
    parsed.searchParams.set('tag', partnerTag);
    return parsed.toString();
  } catch {
    return urlOriginal;
  }
}

/**
 * Extrai informações de um link de produto (Mercado Livre, Shopee ou Amazon)
 * combinando APIs oficiais configuradas + leitura de metadados HTML (JSON-LD / OpenGraph).
 */
export async function extrairDadosDeLinkProduto(
  rawUrl: string,
  marketplaceForcado?: Marketplace,
): Promise<ProdutoExtraido> {
  const parsed = validarUrlProduto(rawUrl);
  const urlInformada = parsed.toString();
  const avisos: string[] = [];
  const jaEhAfiliado = ehLinkEncurtadoAfiliado(urlInformada);

  // Busca HTML e resolve redirecionamentos (essencial para meli.la, amzn.to, s.shopee.com.br)
  const dadosHtml = await buscarHtmlPagina(urlInformada);
  const urlFinal = dadosHtml?.finalUrl || urlInformada;

  const marketplaceDetectado =
    marketplaceForcado ??
    detectarMarketplacePorUrl(urlFinal) ??
    detectarMarketplacePorUrl(urlInformada);

  const marketplace: Marketplace = marketplaceDetectado ?? 'mercadolivre';
  if (!marketplaceDetectado) {
    avisos.push(
      'Marketplace não identificado automaticamente pela URL. Selecione a loja correta abaixo.',
    );
  }

  let titulo = dadosHtml?.titulo ?? '';
  let preco_atual = dadosHtml?.preco_atual ?? null;
  let preco_anterior = dadosHtml?.preco_anterior ?? null;
  let imagem_url = dadosHtml?.imagem_url ?? null;
  let url_original = urlFinal.split('#')[0];
  let url_afiliado = jaEhAfiliado ? urlInformada : url_original;
  let idExtraido: string | null = null;

  if (marketplace === 'mercadolivre') {
    const mlbId = extrairMlbId(urlFinal) ?? extrairMlbId(urlInformada);
    if (mlbId) {
      idExtraido = mlbId;
      const dadosApi = await consultarApiMercadoLivre(mlbId);
      if (dadosApi) {
        titulo = dadosApi.titulo || titulo;
        preco_atual = dadosApi.preco_atual ?? preco_atual;
        preco_anterior = dadosApi.preco_anterior ?? preco_anterior;
        imagem_url = dadosApi.imagem_url ?? imagem_url;
        if (dadosApi.permalink) {
          url_original = dadosApi.permalink;
        }
      }
    }

    if (!jaEhAfiliado) {
      const limpa = url_original.split('?')[0];
      url_afiliado = buildAffiliateUrlMercadoLivre(limpa);
    }
  } else if (marketplace === 'shopee') {
    const shopeeId = extrairShopeeItemId(urlFinal) ?? extrairShopeeItemId(urlInformada);
    if (shopeeId) {
      idExtraido = shopeeId;
      const dadosShopee = await consultarApiShopee(shopeeId, url_original);
      if (dadosShopee) {
        titulo = dadosShopee.titulo || titulo;
        preco_atual = dadosShopee.preco_atual ?? preco_atual;
        preco_anterior = dadosShopee.preco_anterior ?? preco_anterior;
        imagem_url = dadosShopee.imagem_url ?? imagem_url;
        if (!jaEhAfiliado && dadosShopee.offerLink) {
          url_afiliado = dadosShopee.offerLink;
        }
      }
    }
  } else if (marketplace === 'amazon') {
    const asin = extrairAmazonAsin(urlFinal) ?? extrairAmazonAsin(urlInformada);
    if (asin) {
      idExtraido = asin;
      url_original = `https://www.amazon.com.br/dp/${asin}`;
    }
    if (!jaEhAfiliado) {
      url_afiliado = construirUrlAfiliadoAmazon(url_original, asin);
    }
  }

  if (!titulo) {
    avisos.push(
      'Não foi possível ler o título automaticamente (a loja pode bloquear leitura direta). Preencha o título manualmente.',
    );
  }
  if (!preco_atual) {
    avisos.push(
      'Preço atual não encontrado automaticamente. Informe o preço para entrar na fila.',
    );
  }

  const percentual_desconto =
    preco_atual && preco_anterior && preco_anterior > preco_atual
      ? Math.round(((preco_anterior - preco_atual) / preco_anterior) * 100)
      : 0;

  return {
    marketplace,
    item_id: gerarItemIdManual(url_original, idExtraido),
    titulo,
    url_original,
    url_afiliado,
    imagem_url,
    preco_anterior,
    preco_atual,
    percentual_desconto,
    avisos,
  };
}
