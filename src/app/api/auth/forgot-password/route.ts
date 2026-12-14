import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hashResetToken } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { sendPasswordResetEmail } from '@/lib/mailer';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string };
    const email = body.email?.trim().toLowerCase();

    if (!email) {
      return NextResponse.json(
        { error: 'Informe o e-mail para redefinição.' },
        { status: 400 },
      );
    }

    const sql = getSql();
    const [user] = await sql<{ id: string }[]>`
      SELECT id FROM public.usuarios WHERE email = ${email} LIMIT 1
    `;

    if (user) {
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = hashResetToken(rawToken);
      const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      await sql`
        UPDATE public.usuarios
        SET reset_token_hash = ${tokenHash},
            reset_token_expira_em = ${expiraEm}
        WHERE id = ${user.id}
      `;

      const baseUrl = (
        process.env.NEXT_PUBLIC_APP_URL || 'https://achados.campagnoli.app.br'
      ).replace(/\/+$/, '');
      const resetUrl = `${baseUrl}/redefinir-senha?token_hash=${rawToken}`;

      await sendPasswordResetEmail({ to: email, resetUrl });
    }

    return NextResponse.json({
      status: 'ok',
      message:
        'Se o e-mail estiver cadastrado, enviaremos um link de redefinição válido por 1 hora. Verifique sua caixa de entrada e spam.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
