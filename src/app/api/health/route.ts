import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { getSql } from '@/lib/db';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    const sql = getSql();
    await sql`SELECT 1 FROM public.historico_ofertas LIMIT 1`;

    return NextResponse.json({
      status: 'ok',
      database: 'connected',
      timestamp,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      {
        status: 'error',
        database: 'disconnected',
        error: message,
        timestamp,
      },
      { status: 500 },
    );
  }
}
