import { NextResponse } from 'next/server';
import { selecionarTermosDoCiclo } from '@/config/buscas';
import { isCronAuthorized } from '@/lib/auth';
import { capturarTodasOfertas } from '@/services/marketplaces';
import { processarEDeduplicarOfertas } from '@/services/ofertas/deduplicador';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const termoParam = searchParams.get('termo')?.trim();
    const termos = termoParam ? [termoParam] : selecionarTermosDoCiclo(2);

    const ofertas = await capturarTodasOfertas(termos);
    const resumo = await processarEDeduplicarOfertas(ofertas);

    return NextResponse.json({
      status: 'ok',
      termos,
      ...resumo,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json(
      { status: 'error', error: message },
      { status: 500 },
    );
  }
}
