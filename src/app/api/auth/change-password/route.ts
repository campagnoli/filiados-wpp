import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin, hashPassword } from '@/lib/auth';
import { getSql } from '@/lib/db';

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { password?: string };
    const password = body.password ?? '';

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'A nova senha deve ter no mínimo 6 caracteres.' },
        { status: 400 },
      );
    }

    const sql = getSql();
    const senhaHash = hashPassword(password);

    await sql`
      UPDATE public.usuarios
      SET senha_hash = ${senhaHash},
          must_change_password = false
      WHERE id = ${admin.id}
    `;

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
