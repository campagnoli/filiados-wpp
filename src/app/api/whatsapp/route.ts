import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { obterConfiguracoesAtivas } from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import { getEvolutionConfig } from '@/services/disparadores/whatsapp';

interface EvolutionGroup {
  id: string;
  subject: string;
}

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const evo = getEvolutionConfig();
  const config = await obterConfiguracoesAtivas();
  const targetJidAtual = config.whatsappTargetJid ?? '';

  if (!evo) {
    return NextResponse.json(
      {
        error:
          'Variáveis da Evolution API (URL, KEY, INSTANCE) não configuradas na Vercel.',
        targetJidAtual,
      },
      { status: 400 },
    );
  }

  const instanceEncoded = encodeURIComponent(evo.instance);
  const headers = { apikey: evo.apiKey };

  let state = 'unknown';
  let conectado = false;
  let qrCodeBase64: string | null = null;
  let pairingCode: string | null = null;
  let grupos: EvolutionGroup[] = [];
  let gruposErro: string | null = null;

  try {
    const stateRes = await fetch(
      `${evo.baseUrl}/instance/connectionState/${instanceEncoded}`,
      { headers, signal: AbortSignal.timeout(8000) },
    );
    if (stateRes.ok) {
      const stateJson = (await stateRes.json()) as {
        instance?: { state?: string };
        state?: string;
      };
      state = stateJson.instance?.state ?? stateJson.state ?? 'unknown';
      conectado = state === 'open';
    }
  } catch {
    state = 'error';
  }

  if (!conectado) {
    try {
      const connectRes = await fetch(
        `${evo.baseUrl}/instance/connect/${instanceEncoded}`,
        { headers, signal: AbortSignal.timeout(10000) },
      );
      if (connectRes.ok) {
        const connectJson = (await connectRes.json()) as {
          base64?: string;
          pairingCode?: string;
          qrcode?: { base64?: string; pairingCode?: string };
        };
        const rawBase64 =
          connectJson.base64 ?? connectJson.qrcode?.base64 ?? null;
        if (rawBase64) {
          qrCodeBase64 = rawBase64.startsWith('data:image')
            ? rawBase64
            : `data:image/png;base64,${rawBase64}`;
        }
        pairingCode =
          connectJson.pairingCode ?? connectJson.qrcode?.pairingCode ?? null;
      }
    } catch {
      // Ignora erro ao buscar QR code
    }
  } else {
    try {
      const groupsRes = await fetch(
        `${evo.baseUrl}/group/fetchAllGroups/${instanceEncoded}?getParticipants=false`,
        { headers, signal: AbortSignal.timeout(15000) },
      );
      if (groupsRes.ok) {
        const rawJson = (await groupsRes.json()) as unknown;
        const lista = Array.isArray(rawJson)
          ? rawJson
          : rawJson && typeof rawJson === 'object'
            ? ((rawJson as { groups?: unknown[]; data?: unknown[] }).groups ??
              (rawJson as { data?: unknown[] }).data ??
              [])
            : [];

        grupos = lista
          .map((item) => {
            const g = item as {
              id?: string;
              jid?: string;
              subject?: string;
              name?: string;
            };
            const id = (g.id ?? g.jid ?? '').trim();
            const subject = (g.subject ?? g.name ?? '').trim();
            return id && subject ? { id, subject } : null;
          })
          .filter((g): g is EvolutionGroup => g !== null)
          .sort((a, b) => a.subject.localeCompare(b.subject));
      } else {
        gruposErro = `Evolution API retornou HTTP ${groupsRes.status} ao listar grupos.`;
      }
    } catch (err) {
      gruposErro =
        err instanceof Error
          ? `Erro ao buscar grupos: ${err.message}`
          : 'Erro ao buscar grupos na Evolution API.';
    }
  }

  return NextResponse.json({
    instancia: evo.instance,
    conectado,
    state,
    qrCodeBase64,
    pairingCode,
    targetJidAtual,
    grupos,
    gruposErro,
  });
}

export async function PUT(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { targetJid?: string };
    const targetJid = body.targetJid?.trim();

    if (!targetJid) {
      return NextResponse.json(
        { error: 'Informe um JID válido (ex.: 5511999999999-123456@g.us).' },
        { status: 400 },
      );
    }

    const { error } = await supabaseAdmin.from('configuracoes_sistema').upsert(
      {
        id: 1,
        whatsapp_target_jid: targetJid,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (error) {
      const colAusente =
        error.message.includes('whatsapp_target_jid') ||
        error.code === 'PGRST204' ||
        error.code === '42703';

      return NextResponse.json(
        {
          error: colAusente
            ? 'Execute a migration 006_whatsapp_jid.sql no SQL Editor do Supabase.'
            : error.message,
        },
        { status: colAusente ? 400 : 500 },
      );
    }

    return NextResponse.json({ status: 'ok', targetJid });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const evo = getEvolutionConfig();
  if (!evo) {
    return NextResponse.json(
      { error: 'Evolution API não configurada.' },
      { status: 400 },
    );
  }

  try {
    const body = (await request.json()) as { action?: 'logout' | 'restart' };
    const instanceEncoded = encodeURIComponent(evo.instance);

    if (body.action === 'logout') {
      await fetch(`${evo.baseUrl}/instance/logout/${instanceEncoded}`, {
        method: 'DELETE',
        headers: { apikey: evo.apiKey },
        signal: AbortSignal.timeout(8000),
      });
    } else if (body.action === 'restart') {
      await fetch(`${evo.baseUrl}/instance/restart/${instanceEncoded}`, {
        method: 'POST',
        headers: { apikey: evo.apiKey },
        signal: AbortSignal.timeout(8000),
      });
    }

    return NextResponse.json({ status: 'ok' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
