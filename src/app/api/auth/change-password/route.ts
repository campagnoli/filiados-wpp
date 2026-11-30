import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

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

    const { data: userRes } = await supabaseAdmin.auth.admin.getUserById(admin.id);
    const metadataAtual = userRes?.user?.user_metadata ?? {};

    const { error } = await supabaseAdmin.auth.admin.updateUserById(admin.id, {
      password,
      user_metadata: {
        ...metadataAtual,
        role: 'admin',
        must_change_password: false,
      },
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
