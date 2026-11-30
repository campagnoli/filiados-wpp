import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

interface AtualizarRegrasBody {
  termosBusca?: unknown;
  descontoMinimoPercentual?: unknown;
  termosPorCiclo?: unknown;
}

export async function PUT(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as AtualizarRegrasBody;

    const termos = Array.isArray(body.termosBusca)
      ? Array.from(
          new Set(
            body.termosBusca
              .map((t) => String(t).trim())
              .filter((t) => t.length > 0),
          ),
        )
      : null;

    const desconto = Number(body.descontoMinimoPercentual);
    const porCiclo = Number(body.termosPorCiclo);

    if (!termos || termos.length === 0) {
      return NextResponse.json(
        { error: 'Informe ao menos 1 termo de busca válido.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(desconto) || desconto < 1 || desconto > 95) {
      return NextResponse.json(
        { error: 'O percentual de desconto deve ser um inteiro entre 1 e 95.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(porCiclo) || porCiclo < 1 || porCiclo > 10) {
      return NextResponse.json(
        { error: 'Termos por ciclo deve ser um inteiro entre 1 e 10.' },
        { status: 400 },
      );
    }

    const { error } = await supabaseAdmin.from('configuracoes_sistema').upsert(
      {
        id: 1,
        termos_busca: termos,
        desconto_minimo_percentual: desconto,
        termos_por_ciclo: porCiclo,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (error) {
      const tabelaAusente =
        error.message.includes('configuracoes_sistema') ||
        error.code === '42P01' ||
        error.code === 'PGRST205';

      return NextResponse.json(
        {
          error: tabelaAusente
            ? 'Tabela configuracoes_sistema ainda não existe no Supabase. Execute a migration 002_configuracoes.sql no SQL Editor.'
            : error.message,
        },
        { status: tabelaAusente ? 400 : 500 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      regras: {
        termosBusca: termos,
        descontoMinimoPercentual: desconto,
        termosPorCiclo: porCiclo,
        origem: 'supabase',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
