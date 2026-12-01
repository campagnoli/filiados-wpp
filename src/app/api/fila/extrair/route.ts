import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { extrairDadosDeLinkProduto } from '@/services/ofertas/extrairProdutoLink';
import type { Marketplace } from '@/types/ofertas';

const MARKETPLACES_VALIDOS: readonly Marketplace[] = [
  'mercadolivre',
  'shopee',
  'amazon',
];

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      url?: string;
      marketplace?: string;
    };

    const url = body.url?.trim();
    if (!url) {
      return NextResponse.json(
        { error: 'Informe o link do produto.' },
        { status: 400 },
      );
    }

    const marketplaceForcado =
      body.marketplace &&
      (MARKETPLACES_VALIDOS as readonly string[]).includes(body.marketplace)
        ? (body.marketplace as Marketplace)
        : undefined;

    const dados = await extrairDadosDeLinkProduto(url, marketplaceForcado);
    return NextResponse.json({ status: 'ok', produto: dados });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao extrair dados do link.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
