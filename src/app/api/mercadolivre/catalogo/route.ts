import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  buscarCatalogoMercadoLivre,
  CATEGORIAS_DESTAQUE_ML,
  listarMaisVendidosMercadoLivre,
  listarTendenciasMercadoLivre,
} from '@/services/marketplaces/mercadolivre';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const modo = searchParams.get('modo')?.trim() || 'mais_vendidos';
    const q = searchParams.get('q')?.trim() || '';
    const categoria = searchParams.get('categoria')?.trim() || 'MLB1574';
    const limitParam = Number(searchParams.get('limit') || '10');
    const limit = Number.isFinite(limitParam) ? limitParam : 10;

    if (modo === 'tendencias') {
      const tendencias = await listarTendenciasMercadoLivre(limit);
      return NextResponse.json({
        status: 'ok',
        modo,
        tendencias,
        categorias: CATEGORIAS_DESTAQUE_ML,
      });
    }

    if (modo === 'busca' || q) {
      const produtos = await buscarCatalogoMercadoLivre(q, limit);
      return NextResponse.json({
        status: 'ok',
        modo: 'busca',
        termo: q,
        produtos,
        categorias: CATEGORIAS_DESTAQUE_ML,
      });
    }

    const [produtos, tendencias] = await Promise.all([
      listarMaisVendidosMercadoLivre(categoria, limit),
      listarTendenciasMercadoLivre(10),
    ]);

    return NextResponse.json({
      status: 'ok',
      modo: 'mais_vendidos',
      categoria,
      produtos,
      tendencias,
      categorias: CATEGORIAS_DESTAQUE_ML,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Erro ao consultar catálogo do Mercado Livre.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
