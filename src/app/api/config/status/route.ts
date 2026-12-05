import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  horarioPertenceAFaixa,
  obterConfiguracoesAtivas,
  obterHoraAtualBrasilia,
} from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';

function obterInicioDiaBrasiliaIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}T00:00:00-03:00`;
}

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
    enviadosNaHora: 0,
    enviadosHoje: 0,
    primeiroEnvioNaHoraEm: null as string | null,
    ultimoEnvioEm: null as string | null,
    ultimaCapturaEm: null as string | null,
    bancoConectado: false,
  };

  try {
    const umaHoraAtrasIso = new Date(Date.now() - 3_600_000).toISOString();
    const inicioDiaIso = obterInicioDiaBrasiliaIso();

    const [
      historicoRes,
      pendenteRes,
      enviadoRes,
      erroRes,
      ultimoEnvioRes,
      ultimaCapturaRes,
      enviadosHoraRes,
      enviadosDiaRes,
      primeiroHoraRes,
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
      supabaseAdmin
        .from('fila_disparos')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'enviado')
        .gte('enviado_em', umaHoraAtrasIso),
      supabaseAdmin
        .from('fila_disparos')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'enviado')
        .gte('enviado_em', inicioDiaIso),
      supabaseAdmin
        .from('fila_disparos')
        .select('enviado_em')
        .eq('status', 'enviado')
        .gte('enviado_em', umaHoraAtrasIso)
        .order('enviado_em', { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!historicoRes.error) {
      metricas = {
        historicoTotal: historicoRes.count ?? 0,
        filaPendente: pendenteRes.count ?? 0,
        filaEnviado: enviadoRes.count ?? 0,
        filaErro: erroRes.count ?? 0,
        enviadosNaHora: enviadosHoraRes.count ?? 0,
        enviadosHoje: enviadosDiaRes.count ?? 0,
        primeiroEnvioNaHoraEm:
          (primeiroHoraRes.data?.enviado_em as string | null) ?? null,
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

  let diagnosticoDisparo: {
    estado:
      | 'ativo'
      | 'pausado_manual'
      | 'silencio'
      | 'limite_hora'
      | 'limite_dia'
      | 'fila_vazia';
    mensagem: string;
  } = {
    estado: 'ativo',
    mensagem: `Pronto para disparar (${metricas.enviadosNaHora}/${regrasCompletas.limiteHoraEnvios || '∞'} na última hora · ${metricas.enviadosHoje}/${regrasCompletas.limiteDiarioEnvios || '∞'} hoje).`,
  };

  if (!regrasCompletas.enviosAtivos) {
    diagnosticoDisparo = {
      estado: 'pausado_manual',
      mensagem: 'Envios pausados manualmente no painel.',
    };
  } else if (
    regrasCompletas.silencioAtivo &&
    horarioPertenceAFaixa(
      obterHoraAtualBrasilia(),
      regrasCompletas.silencioInicio,
      regrasCompletas.silencioFim,
    )
  ) {
    const retomaHora = (regrasCompletas.silencioFim + 1) % 24;
    diagnosticoDisparo = {
      estado: 'silencio',
      mensagem: `Horário de silêncio ativo (${regrasCompletas.silencioInicio}h às ${regrasCompletas.silencioFim}h59 Brasília). Envios retomam às ${String(retomaHora).padStart(2, '0')}h.`,
    };
  } else if (
    regrasCompletas.antiSpamAtivo &&
    regrasCompletas.limiteDiarioEnvios > 0 &&
    metricas.enviadosHoje >= regrasCompletas.limiteDiarioEnvios
  ) {
    diagnosticoDisparo = {
      estado: 'limite_dia',
      mensagem: `Limite diário anti-spam atingido (${metricas.enviadosHoje}/${regrasCompletas.limiteDiarioEnvios} hoje). Aumente o teto em Cadência e Mensagem ou aguarde virar o dia.`,
    };
  } else if (
    regrasCompletas.antiSpamAtivo &&
    regrasCompletas.limiteHoraEnvios > 0 &&
    metricas.enviadosNaHora >= regrasCompletas.limiteHoraEnvios
  ) {
    diagnosticoDisparo = {
      estado: 'limite_hora',
      mensagem: `Limite por hora atingido (${metricas.enviadosNaHora}/${regrasCompletas.limiteHoraEnvios} na última hora). Retoma automaticamente assim que liberar vaga.`,
    };
  } else if (metricas.filaPendente === 0) {
    diagnosticoDisparo = {
      estado: 'fila_vazia',
      mensagem: 'Fila de disparos vazia no momento.',
    };
  }

  return NextResponse.json({
    integracoes,
    metricas,
    diagnosticoDisparo,
    regras: regrasSeguras,
  });
}
