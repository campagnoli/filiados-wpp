import { NextResponse } from 'next/server';
import { DESCONTO_MINIMO_PERCENTUAL, TERMOS_BUSCA } from '@/config/buscas';
import { isCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const integracoes = {
    supabase: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    ),
    mercadolivre: Boolean(
      process.env.ML_AFFILIATE_TAG?.trim() &&
        process.env.ML_AFFILIATE_TOOL?.trim(),
    ),
    shopee: Boolean(
      process.env.SHOPEE_APP_ID?.trim() &&
        process.env.SHOPEE_APP_SECRET?.trim(),
    ),
    amazon: Boolean(
      process.env.AMAZON_PARTNER_TAG?.trim() &&
        process.env.AMAZON_ACCESS_KEY?.trim() &&
        process.env.AMAZON_SECRET_KEY?.trim(),
    ),
    whatsapp: Boolean(
      process.env.EVOLUTION_API_URL?.trim() &&
        process.env.EVOLUTION_API_KEY?.trim() &&
        (process.env.EVOLUTION_INSTANCE || process.env.EVOLUTION_INSTANCE_NAME)?.trim() &&
        process.env.EVOLUTION_TARGET_JID?.trim(),
    ),
    telegram: Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() &&
        process.env.TELEGRAM_CHAT_ID?.trim(),
    ),
  };

  let metricas = {
    historicoTotal: 0,
    filaPendente: 0,
    filaEnviado: 0,
    filaErro: 0,
    bancoConectado: false,
  };

  try {
    const [historicoRes, pendenteRes, enviadoRes, erroRes] = await Promise.all([
      supabaseAdmin
        .from('historico_ofertas')
        .select('id', { count: 'exact', head: true }),
      supabaseAdmin
        .from('fila_disparos')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pendente'),
      supabaseAdmin
        .from('fila_disparos')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'enviado'),
      supabaseAdmin
        .from('fila_disparos')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'erro'),
    ]);

    if (!historicoRes.error) {
      metricas = {
        historicoTotal: historicoRes.count ?? 0,
        filaPendente: pendenteRes.count ?? 0,
        filaEnviado: enviadoRes.count ?? 0,
        filaErro: erroRes.count ?? 0,
        bancoConectado: true,
      };
    }
  } catch {
    metricas.bancoConectado = false;
  }

  return NextResponse.json({
    integracoes,
    metricas,
    regras: {
      descontoMinimoPercentual: DESCONTO_MINIMO_PERCENTUAL,
      termosBusca: TERMOS_BUSCA,
    },
  });
}
