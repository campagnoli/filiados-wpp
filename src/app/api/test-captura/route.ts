import { NextResponse } from 'next/server';
import { selecionarTermosDoCiclo } from '@/config/buscas';
import { isCronAuthorized } from '@/lib/auth';
import { capturarTodasOfertas } from '@/services/marketplaces';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const termoParam = searchParams.get('termo')?.trim();
  const termos = termoParam ? [termoParam] : selecionarTermosDoCiclo(1);

  const ofertas = await capturarTodasOfertas(termos);

  const porMarketplace = {
    mercadolivre: 0,
    shopee: 0,
    amazon: 0,
  };

  for (const oferta of ofertas) {
    porMarketplace[oferta.marketplace] += 1;
  }

  return NextResponse.json({
    dryRun: true,
    termos,
    total: ofertas.length,
    porMarketplace,
    amostra: ofertas.slice(0, 20),
  });
}
