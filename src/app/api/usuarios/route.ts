import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin, isCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

async function autorizar(request: Request) {
  const admin = await getAuthenticatedAdmin(request);
  if (admin) return { ok: true as const, admin };
  if (isCronAuthorized(request.headers.get('authorization'))) {
    return { ok: true as const, admin: null };
  }
  return { ok: false as const, admin: null };
}

export async function GET(request: Request) {
  const auth = await autorizar(request);
  if (!auth.ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 100,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const usuarios = (data.users ?? []).map((u) => ({
      id: u.id,
      email: u.email ?? '',
      role: 'admin',
      criadoEm: u.created_at,
      ultimoLoginEm: u.last_sign_in_at ?? null,
    }));

    return NextResponse.json({ usuarios });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await autorizar(request);
  if (!auth.ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = body.email?.trim().toLowerCase();
    const password = body.password ?? '';

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'E-mail inválido.' }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'A senha deve ter no mínimo 6 caracteres.' },
        { status: 400 },
      );
    }

    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'admin', must_change_password: true },
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message ?? 'Erro ao criar usuário.' },
        { status: 400 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      usuario: {
        id: data.user.id,
        email: data.user.email ?? email,
        role: 'admin',
        criadoEm: data.user.created_at,
        ultimoLoginEm: null,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await autorizar(request);
  if (!auth.ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim();

    if (!id) {
      return NextResponse.json(
        { error: 'Informe o ID do usuário.' },
        { status: 400 },
      );
    }

    if (auth.admin && auth.admin.id === id) {
      return NextResponse.json(
        { error: 'Você não pode excluir seu próprio usuário logado.' },
        { status: 400 },
      );
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ status: 'ok', removidoId: id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
