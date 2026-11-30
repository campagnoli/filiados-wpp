import { NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth';
import { createFreshSupabaseClient } from '@/lib/supabase';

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

    const authClient = createFreshSupabaseClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session || !data.user) {
      return NextResponse.json(
        { error: 'E-mail ou senha inválidos.' },
        { status: 401 },
      );
    }

    const response = NextResponse.json({
      user: {
        id: data.user.id,
        email: data.user.email,
        mustChangePassword: Boolean(data.user.user_metadata?.must_change_password),
      },
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: data.session.access_token,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: data.session.expires_in ?? 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao autenticar';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
