import { createHash, createHmac } from 'node:crypto';
import { DESCONTO_MINIMO_PERCENTUAL } from '@/config/buscas';
import type { OfertaCapturada } from '@/types/ofertas';

const AMAZON_HOST = 'webservices.amazon.com.br';
const AMAZON_PATH = '/paapi5/searchitems';
const AMAZON_REGION = 'us-east-1';
const AMAZON_SERVICE = 'ProductAdvertisingAPI';
const AMAZON_TARGET = 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems';

interface AmazonSearchItem {
  ASIN?: string;
  DetailPageURL?: string;
  Images?: {
    Primary?: {
      Large?: {
        URL?: string;
      };
    };
  };
  ItemInfo?: {
    Title?: {
      DisplayValue?: string;
    };
  };
  Offers?: {
    Listings?: Array<{
      Price?: {
        Amount?: number;
      };
      SavingBasis?: {
        Amount?: number;
      };
    }>;
  };
}

interface AmazonSearchResponse {
  SearchResult?: {
    Items?: AmazonSearchItem[];
  };
  Errors?: Array<{ Code?: string; Message?: string }>;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function buildAwsSigV4Headers(
  payloadString: string,
  accessKey: string,
  secretKey: string,
  now = new Date(),
): Record<string, string> {
  const { amzDate, dateStamp } = formatAmzDate(now);
  const contentEncoding = 'amz-1.0';
  const contentType = 'application/json; charset=utf-8';

  const canonicalHeaders =
    `content-encoding:${contentEncoding}\n` +
    `content-type:${contentType}\n` +
    `host:${AMAZON_HOST}\n` +
    `x-amz-date:${amzDate}\n` +
    `x-amz-target:${AMAZON_TARGET}\n`;

  const signedHeaders = 'content-encoding;content-type;host;x-amz-date;x-amz-target';
  const payloadHash = sha256Hex(payloadString);

  const canonicalRequest = [
    'POST',
    AMAZON_PATH,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${AMAZON_REGION}/${AMAZON_SERVICE}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, AMAZON_REGION);
  const kService = hmacSha256(kRegion, AMAZON_SERVICE);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    'content-encoding': contentEncoding,
    'content-type': contentType,
    host: AMAZON_HOST,
    'x-amz-date': amzDate,
    'x-amz-target': AMAZON_TARGET,
    Authorization: authorization,
  };
}

/**
 * Captura ofertas via Amazon PA-API 5.0 assinada nativamente com AWS Signature Version 4.
 */
export async function capturarAmazon(
  termo: string,
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  const partnerTag = process.env.AMAZON_PARTNER_TAG?.trim();
  const accessKey = process.env.AMAZON_ACCESS_KEY?.trim();
  const secretKey = process.env.AMAZON_SECRET_KEY?.trim();

  if (!partnerTag || !accessKey || !secretKey) {
    console.warn(
      '[Amazon] Credenciais AMAZON_PARTNER_TAG/AMAZON_ACCESS_KEY/AMAZON_SECRET_KEY não configuradas. Pulando.',
    );
    return [];
  }

  const payloadString = JSON.stringify({
    Keywords: termo,
    PartnerTag: partnerTag,
    PartnerType: 'Associates',
    Marketplace: 'www.amazon.com.br',
    ItemCount: 10,
    Resources: [
      'Images.Primary.Large',
      'ItemInfo.Title',
      'Offers.Listings.Price',
      'Offers.Listings.SavingBasis',
    ],
  });

  const headers = buildAwsSigV4Headers(payloadString, accessKey, secretKey);

  try {
    const response = await fetch(`https://${AMAZON_HOST}${AMAZON_PATH}`, {
      method: 'POST',
      headers,
      body: payloadString,
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn(`[Amazon] Falha HTTP ${response.status} para termo "${termo}".`);
      return [];
    }

    const json = (await response.json()) as AmazonSearchResponse;

    if (Array.isArray(json.Errors) && json.Errors.length > 0) {
      const msg = json.Errors.map((e) => `${e.Code ?? 'Error'}: ${e.Message ?? ''}`).join('; ');
      console.warn(`[Amazon] Erro PA-API para "${termo}": ${msg}`);
      return [];
    }

    const items = json.SearchResult?.Items ?? [];
    const ofertas: OfertaCapturada[] = [];

    for (const item of items) {
      const listing = item.Offers?.Listings?.[0];
      const precoAtual = listing?.Price?.Amount;
      const precoAnterior = listing?.SavingBasis?.Amount;
      const titulo = item.ItemInfo?.Title?.DisplayValue?.trim();

      if (
        !item.ASIN ||
        !item.DetailPageURL ||
        !titulo ||
        typeof precoAtual !== 'number' ||
        typeof precoAnterior !== 'number' ||
        precoAtual <= 0 ||
        precoAnterior <= precoAtual
      ) {
        continue;
      }

      const percentualDesconto = Math.round(((precoAnterior - precoAtual) / precoAnterior) * 100);
      if (percentualDesconto < descontoMinimo) {
        continue;
      }

      ofertas.push({
        marketplace: 'amazon',
        item_id: item.ASIN,
        titulo,
        url_original: item.DetailPageURL,
        url_afiliado: item.DetailPageURL,
        imagem_url: item.Images?.Primary?.Large?.URL ?? null,
        preco_anterior: Number(precoAnterior.toFixed(2)),
        preco_atual: Number(precoAtual.toFixed(2)),
        percentual_desconto: percentualDesconto,
      });
    }

    return ofertas;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[Amazon] Erro ao capturar "${termo}": ${message}`);
    return [];
  }
}
