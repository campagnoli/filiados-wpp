const DEFAULT_FROM = 'Achadinhos da Tata <noreply@campagnoli.app.br>';
const PLACEHOLDER_KEY = 'COLE_SUA_RESEND_API_KEY_AQUI';

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  sent: boolean;
  fallback?: boolean;
  id?: string;
  error?: string;
}

function getEmailFrom(): string {
  const raw = process.env.EMAIL_FROM?.trim();
  if (!raw) return DEFAULT_FROM;
  return raw.replace(/^["']|["']$/g, '').trim() || DEFAULT_FROM;
}

function getResendApiKey(): string | null {
  const raw = process.env.RESEND_API_KEY?.trim().replace(/^["']|["']$/g, '');
  if (!raw || raw.includes(PLACEHOLDER_KEY)) {
    return null;
  }
  return raw;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = getResendApiKey();
  const from = getEmailFrom();

  if (!apiKey) {
    console.info(
      `[Mailer][Achadinhos][Fallback] RESEND_API_KEY ausente ou placeholder. Destinatário: ${Array.isArray(input.to) ? input.to.join(', ') : input.to} | Assunto: ${input.subject}`,
    );
    if (input.text) {
      console.info(`[Mailer][Achadinhos][Fallback] Conteúdo:\n${input.text}`);
    }
    return { sent: false, fallback: true };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(
        `[Mailer][Achadinhos] Falha Resend (${response.status}): ${errorText}`,
      );
      return {
        sent: false,
        error: `Resend HTTP ${response.status}`,
      };
    }

    const data = (await response.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro desconhecido ao enviar e-mail';
    console.error('[Mailer][Achadinhos] Erro de rede ao chamar Resend:', message);
    return { sent: false, error: message };
  }
}

export async function sendPasswordResetEmail(params: {
  to: string;
  resetUrl: string;
}): Promise<SendEmailResult> {
  const { to, resetUrl } = params;

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Redefinição de senha — Achadinhos da Tata</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#18181b;padding:24px 28px;">
                <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#a1a1aa;">
                  Achadinhos da Tata
                </p>
                <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;color:#ffffff;">
                  Redefinição de senha
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#27272a;">
                  Recebemos uma solicitação para redefinir a senha da sua conta no painel <strong>Achadinhos da Tata</strong>.
                </p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#27272a;">
                  Clique no botão abaixo para criar uma nova senha. Este link é válido por <strong>1 hora</strong>:
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td align="center" style="border-radius:10px;background-color:#18181b;">
                      <a href="${resetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;">
                        Criar nova senha
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#52525b;">
                  Se o botão não funcionar, copie e cole o link abaixo no seu navegador:
                </p>
                <p style="margin:0 0 20px;font-size:12px;line-height:1.5;word-break:break-all;color:#3f3f46;">
                  <a href="${resetUrl}" style="color:#18181b;text-decoration:underline;">${resetUrl}</a>
                </p>
                <hr style="border:none;border-top:1px solid #e4e4e7;margin:20px 0;" />
                <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
                  Se você não solicitou esta alteração, pode ignorar este e-mail com segurança. Sua senha atual permanecerá inalterada.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    'Achadinhos da Tata — Redefinição de senha',
    '',
    'Recebemos uma solicitação para redefinir a senha da sua conta.',
    'Acesse o link abaixo (válido por 1 hora) para criar uma nova senha:',
    resetUrl,
    '',
    'Se você não solicitou esta alteração, ignore este e-mail.',
  ].join('\n');

  return sendEmail({
    to,
    subject: 'Redefinição de senha — Achadinhos da Tata',
    html,
    text,
  });
}
