import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import {
  obterConfiguracoesAtivas,
  selecionarTermosRotativos,
} from '@/lib/configuracoes';
import { capturarTodasOfertas } from '@/services/marketplaces';
import { processarEDeduplicarOfertas } from '@/services/ofertas/deduplicador';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const { searchParams } = new URL(request.url);
    const termoParam = searchParams.get('termo')?.trim();
    const termos = termoParam
      ? [termoParam]
      : selecionarTermosRotativos(config.termosBusca, config.termosPorCiclo);

    const ofertas = await capturarTodasOfertas(termos, config.descontoMinimoPercentual);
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
