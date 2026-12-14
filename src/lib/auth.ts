import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { getSql } from '@/lib/db';

export const SESSION_COOKIE_NAME = 'fw_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 dias

interface SessionPayload {
  sub: string;
  email: string;
  exp: number;
}

function getAuthSecret(): string {
  const secret =
    process.env.AUTH_SECRET?.trim() || process.env.CRON_SECRET?.trim();
  if (!secret) {
    throw new Error(
      'Variável de ambiente AUTH_SECRET (ou CRON_SECRET) não configurada.',
    );
  }
  return secret;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;

  return timingSafeEqual(derived, expected);
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createSessionToken(user: {
  id: string;
  email: string;
}): string {
  const secret = getAuthSecret();
  const payload: SessionPayload = {
    sub: user.id,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  );
  const signature = createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  try {
    const secret = getAuthSecret();
    const expectedSig = createHmac('sha256', secret)
      .update(encodedPayload)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as Partial<SessionPayload>;

    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.email !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }

    if (decoded.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      sub: decoded.sub,
      email: decoded.email,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Se a tabela `usuarios` estiver vazia e ADMIN_EMAIL/ADMIN_PASSWORD estiverem no .env,
 * cria automaticamente o primeiro usuário administrador.
 */
export async function ensureBootstrapAdminIfEmpty(): Promise<void> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 6) {
    return;
  }

  const sql = getSql();
  const [{ total }] = await sql<{ total: number }[]>`
    SELECT COUNT(*) AS total FROM public.usuarios
  `;

  if (total === 0) {
    const senhaHash = hashPassword(adminPassword);
    await sql`
      INSERT INTO public.usuarios (email, senha_hash, role, must_change_password)
      VALUES (${adminEmail}, ${senhaHash}, 'admin', false)
      ON CONFLICT (email) DO NOTHING
    `;
  }
}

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

  const payload = verifySessionToken(token);
  if (!payload) return null;

  try {
    const sql = getSql();
    const [user] = await sql<
      { id: string; email: string; must_change_password: boolean }[]
    >`
      SELECT id, email, must_change_password
      FROM public.usuarios
      WHERE id = ${payload.sub}
      LIMIT 1
    `;

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      mustChangePassword: Boolean(user.must_change_password),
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
