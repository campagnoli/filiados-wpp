import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { processarFilaDisparos } from '@/services/ofertas/processarFila';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const limiteParam = Number(searchParams.get('limite'));
    const limite = Number.isFinite(limiteParam) && limiteParam > 0 ? limiteParam : 5;

    const resumo = await processarFilaDisparos(limite);

    return NextResponse.json({
      status: 'ok',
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
