import { NextResponse } from 'next/server';
import {
  getAuthenticatedAdmin,
  hashPassword,
  isCronAuthorized,
} from '@/lib/auth';
import { getSql } from '@/lib/db';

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
    const sql = getSql();
    const rows = await sql<
      {
        id: string;
        email: string;
        role: string;
        criado_em: string;
        ultimo_login_em: string | null;
      }[]
    >`
      SELECT id, email, role, criado_em, ultimo_login_em
      FROM public.usuarios
      ORDER BY criado_em ASC
      LIMIT 100
    `;

    const usuarios = rows.map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role || 'admin',
      criadoEm: u.criado_em,
      ultimoLoginEm: u.ultimo_login_em ?? null,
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

    const sql = getSql();
    const senhaHash = hashPassword(password);

    const [created] = await sql<
      { id: string; email: string; role: string; criado_em: string }[]
    >`
      INSERT INTO public.usuarios (email, senha_hash, role, must_change_password)
      VALUES (${email}, ${senhaHash}, 'admin', true)
      RETURNING id, email, role, criado_em
    `;

    return NextResponse.json({
      status: 'ok',
      usuario: {
        id: created.id,
        email: created.email,
        role: created.role,
        criadoEm: created.criado_em,
        ultimoLoginEm: null,
      },
    });
  } catch (error) {
    const pgErr = error as { code?: string; message?: string };
    if (pgErr?.code === '23505') {
      return NextResponse.json(
        { error: 'Já existe um usuário cadastrado com este e-mail.' },
        { status: 400 },
      );
    }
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

    const sql = getSql();
    await sql`DELETE FROM public.usuarios WHERE id = ${id}`;

    return NextResponse.json({ status: 'ok', removidoId: id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
