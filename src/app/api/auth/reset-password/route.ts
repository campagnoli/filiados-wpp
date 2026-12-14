import { NextResponse } from 'next/server';
import { hashPassword, hashResetToken } from '@/lib/auth';
import { getSql } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      accessToken?: string;
      tokenHash?: string;
      password?: string;
    };

    const password = body.password ?? '';
    if (password.length < 6) {
      return NextResponse.json(
        { error: 'A nova senha deve ter no mínimo 6 caracteres.' },
        { status: 400 },
      );
    }

    const rawToken = (body.tokenHash || body.accessToken || '').trim();
    if (!rawToken) {
      return NextResponse.json(
        { error: 'Link de redefinição inválido ou expirado. Solicite um novo.' },
        { status: 401 },
      );
    }

    const sql = getSql();
    const tokenHash = hashResetToken(rawToken);

    const [user] = await sql<{ id: string }[]>`
      SELECT id
      FROM public.usuarios
      WHERE reset_token_hash = ${tokenHash}
        AND reset_token_expira_em > now()
      LIMIT 1
    `;

    if (!user) {
      return NextResponse.json(
        { error: 'Link de redefinição inválido ou expirado. Solicite um novo.' },
        { status: 401 },
      );
    }

    const senhaHash = hashPassword(password);

    await sql`
      UPDATE public.usuarios
      SET senha_hash = ${senhaHash},
          must_change_password = false,
          reset_token_hash = NULL,
          reset_token_expira_em = NULL
      WHERE id = ${user.id}
    `;

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
