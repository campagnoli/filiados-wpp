import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { getSql } from '@/lib/db';

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      capturaAtiva?: unknown;
      enviosAtivos?: unknown;
    };

    const capturaAtiva =
      typeof body.capturaAtiva === 'boolean' ? body.capturaAtiva : null;
    const enviosAtivos =
      typeof body.enviosAtivos === 'boolean' ? body.enviosAtivos : null;
    const agoraIso = new Date().toISOString();

    const sql = getSql();
    await sql`
      INSERT INTO public.configuracoes_sistema (id, captura_ativa, envios_ativos, atualizado_em)
      VALUES (
        1,
        COALESCE(${capturaAtiva}, true),
        COALESCE(${enviosAtivos}, true),
        ${agoraIso}
      )
      ON CONFLICT (id) DO UPDATE
      SET captura_ativa = COALESCE(${capturaAtiva}, public.configuracoes_sistema.captura_ativa),
          envios_ativos = COALESCE(${enviosAtivos}, public.configuracoes_sistema.envios_ativos),
          atualizado_em = EXCLUDED.atualizado_em
    `;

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
