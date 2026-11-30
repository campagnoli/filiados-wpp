import { NextResponse } from 'next/server';
import { createFreshSupabaseClient, supabaseAdmin } from '@/lib/supabase';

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

    let userId: string | null = null;

    if (body.accessToken) {
      const { data, error } = await supabaseAdmin.auth.getUser(body.accessToken);
      if (!error && data.user) {
        userId = data.user.id;
      }
    } else if (body.tokenHash) {
      const authClient = createFreshSupabaseClient();
      const { data, error } = await authClient.auth.verifyOtp({
        token_hash: body.tokenHash,
        type: 'recovery',
      });
      if (!error && data.user) {
        userId = data.user.id;
      }
    }

    if (!userId) {
      return NextResponse.json(
        { error: 'Link de redefinição inválido ou expirado. Solicite um novo.' },
        { status: 401 },
      );
    }

    const { error: updateError } =
      await supabaseAdmin.auth.admin.updateUserById(userId, { password });

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 400 });
    }

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
