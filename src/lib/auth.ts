import { timingSafeEqual } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase';

export const SESSION_COOKIE_NAME = 'fw_session';

/**
 * Valida o header Authorization no formato `Bearer <CRON_SECRET>` em tempo constante.
 */
export function isCronAuthorized(authHeader: string | null): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || !authHeader) {
    return false;
  }

  const expected = `Bearer ${cronSecret}`;
  const receivedBuffer = Buffer.from(authHeader);
  const expectedBuffer = Buffer.from(expected);

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

export function getSessionTokenFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(';');
  for (const cookie of cookies) {
    const [rawName, ...rest] = cookie.trim().split('=');
    if (rawName === SESSION_COOKIE_NAME) {
      const value = rest.join('=').trim();
      return value ? decodeURIComponent(value) : null;
    }
  }

  return null;
}

export async function getAuthenticatedAdmin(
  request: Request,
): Promise<{ id: string; email: string; mustChangePassword: boolean } | null> {
  const token = getSessionTokenFromRequest(request);
  if (!token) return null;

  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user || !data.user.email) {
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email,
      mustChangePassword: Boolean(data.user.user_metadata?.must_change_password),
    };
  } catch {
    return null;
  }
}

/**
 * Autoriza requisições autenticadas via CRON_SECRET (cron-job.org)
 * ou via cookie de sessão de usuário admin logado no painel.
 */
export async function isAdminOrCronAuthorized(request: Request): Promise<boolean> {
  if (isCronAuthorized(request.headers.get('authorization'))) {
    return true;
  }

  const admin = await getAuthenticatedAdmin(request);
  return admin !== null;
}
