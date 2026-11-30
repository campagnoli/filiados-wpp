import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  obterConfiguracoesAtivas,
  selecionarTermosRotativos,
} from '@/lib/configuracoes';
import { capturarTodasOfertas } from '@/services/marketplaces';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const config = await obterConfiguracoesAtivas();
  const { searchParams } = new URL(request.url);
  const termoParam = searchParams.get('termo')?.trim();
  const termos = termoParam
    ? [termoParam]
    : selecionarTermosRotativos(config.termosBusca, 1);

  const ofertas = await capturarTodasOfertas(termos, config.descontoMinimoPercentual);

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
