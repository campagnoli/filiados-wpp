import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  ensureBootstrapAdminIfEmpty,
  verifyPassword,
} from '@/lib/auth';
import { getSql } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? '';

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Informe e-mail e senha.' },
        { status: 400 },
      );
    }

    await ensureBootstrapAdminIfEmpty();

    const sql = getSql();
    const [user] = await sql<
      {
        id: string;
        email: string;
        senha_hash: string;
        must_change_password: boolean;
      }[]
    >`
      SELECT id, email, senha_hash, must_change_password
      FROM public.usuarios
      WHERE email = ${email}
      LIMIT 1
    `;

    if (!user || !verifyPassword(password, user.senha_hash)) {
      return NextResponse.json(
        { error: 'E-mail ou senha inválidos.' },
        { status: 401 },
      );
    }

    await sql`
      UPDATE public.usuarios
      SET ultimo_login_em = now()
      WHERE id = ${user.id}
    `;

    const token = createSessionToken({ id: user.id, email: user.email });

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        mustChangePassword: Boolean(user.must_change_password),
      },
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      sameSite: 'lax',
      secure:
        process.env.COOKIE_SECURE === 'true' ||
        (process.env.COOKIE_SECURE !== 'false' &&
          process.env.NODE_ENV === 'production'),
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    });

    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao autenticar';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
