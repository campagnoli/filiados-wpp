import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    const { error } = await supabaseAdmin
      .from('historico_ofertas')
      .select('id')
      .limit(1);

    if (error) {
      return NextResponse.json(
        {
          status: 'error',
          database: 'disconnected',
          error: error.message,
          timestamp,
        },
        { status: 500 },
      );
    }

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
