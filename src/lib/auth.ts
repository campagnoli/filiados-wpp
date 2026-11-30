import { timingSafeEqual } from 'node:crypto';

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
