import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { obterConfiguracoesAtivas } from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const integracoes = {
    supabase: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    ),
    mercadolivre: Boolean(
      process.env.ML_AFFILIATE_TAG?.trim() &&
        process.env.ML_AFFILIATE_TOOL?.trim() &&
        ((process.env.ML_CLIENT_ID?.trim() &&
          process.env.ML_CLIENT_SECRET?.trim()) ||
          process.env.ML_ACCESS_TOKEN?.trim()),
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
    gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };

  let metricas = {
    historicoTotal: 0,
    filaPendente: 0,
    filaEnviado: 0,
    filaErro: 0,
    ultimoEnvioEm: null as string | null,
    ultimaCapturaEm: null as string | null,
    bancoConectado: false,
  };

  try {
    const [
      historicoRes,
      pendenteRes,
      enviadoRes,
      erroRes,
      ultimoEnvioRes,
      ultimaCapturaRes,
    ] = await Promise.all([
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
      supabaseAdmin
        .from('fila_disparos')
        .select('enviado_em')
        .eq('status', 'enviado')
        .not('enviado_em', 'is', null)
        .order('enviado_em', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('historico_ofertas')
        .select('atualizado_em')
        .not('atualizado_em', 'is', null)
        .order('atualizado_em', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!historicoRes.error) {
      metricas = {
        historicoTotal: historicoRes.count ?? 0,
        filaPendente: pendenteRes.count ?? 0,
        filaEnviado: enviadoRes.count ?? 0,
        filaErro: erroRes.count ?? 0,
        ultimoEnvioEm: (ultimoEnvioRes.data?.enviado_em as string | null) ?? null,
        ultimaCapturaEm:
          (ultimaCapturaRes.data?.atualizado_em as string | null) ?? null,
        bancoConectado: true,
      };
    }
  } catch {
    metricas.bancoConectado = false;
  }

  const regrasCompletas = await obterConfiguracoesAtivas();
  const { geminiApiKey: _omitKey, ...regrasSeguras } = regrasCompletas;
  void _omitKey;

  integracoes.gemini = regrasCompletas.geminiKeyConfigurada;

  return NextResponse.json({
    integracoes,
    metricas,
    regras: regrasSeguras,
  });
}
