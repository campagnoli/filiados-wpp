import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      capturaAtiva?: unknown;
      enviosAtivos?: unknown;
    };

    const payload: Record<string, unknown> = {
      id: 1,
      atualizado_em: new Date().toISOString(),
    };

    if (typeof body.capturaAtiva === 'boolean') {
      payload.captura_ativa = body.capturaAtiva;
    }

    if (typeof body.enviosAtivos === 'boolean') {
      payload.envios_ativos = body.enviosAtivos;
    }

    const { error } = await supabaseAdmin
      .from('configuracoes_sistema')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      const colAusente =
        error.message.includes('captura_ativa') ||
        error.message.includes('envios_ativos') ||
        error.code === 'PGRST204' ||
        error.code === '42703';

      return NextResponse.json(
        {
          error: colAusente
            ? 'Execute a migration 009_pausa_e_nomes.sql no SQL Editor do Supabase.'
            : error.message,
        },
        { status: colAusente ? 400 : 500 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      capturaAtiva: body.capturaAtiva,
      enviosAtivos: body.enviosAtivos,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
