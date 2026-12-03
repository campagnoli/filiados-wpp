import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  horarioPertenceAFaixa,
  obterConfiguracoesAtivas,
  obterHoraAtualBrasilia,
} from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import { processarFilaDisparos } from '@/services/ofertas/processarFila';

export const maxDuration = 60;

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

/**
 * Calcula um jitter determinístico (0% a +25%, máx +3min) baseado no timestamp do último envio,
 * evitando disparos em ritmo mecânico exato (proteção anti-spam).
 */
function calcularJitterIntervaloMs(ultimoMs: number, intervaloMs: number): number {
  const semente = Math.abs(Math.floor(ultimoMs / 1000) * 2654435761) % 100;
  const fator = (semente / 100) * 0.25;
  return Math.min(180_000, Math.round(intervaloMs * fator));
}

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const { searchParams } = new URL(request.url);
    const limiteParam = Number(searchParams.get('limite'));
    const ehManual = searchParams.get('manual') === '1';

    let limite =
      Number.isFinite(limiteParam) && limiteParam > 0
        ? limiteParam
        : config.mensagensPorExecucao;

    if (!ehManual && !config.enviosAtivos) {
      return NextResponse.json({
        status: 'ok',
        pausado: true,
        mensagem: 'Envios automáticos pausados nas configurações.',
        processadas: 0,
        enviadas: 0,
        falhas: 0,
        timestamp: new Date().toISOString(),
      });
    }

    if (
      !ehManual &&
      config.silencioAtivo &&
      horarioPertenceAFaixa(
        obterHoraAtualBrasilia(),
        config.silencioInicio,
        config.silencioFim,
      )
    ) {
      return NextResponse.json({
        status: 'ok',
        pausadoSilencio: true,
        mensagem: `Horário de silêncio ativo (${config.silencioInicio}h às ${config.silencioFim}h).`,
        processadas: 0,
        enviadas: 0,
        falhas: 0,
        timestamp: new Date().toISOString(),
      });
    }

    // Controle de intervalo mínimo (+ jitter anti-spam)
    if (!ehManual && config.intervaloDisparoMinutos > 0) {
      const { data: ultimoEnvio } = await supabaseAdmin
        .from('fila_disparos')
        .select('enviado_em')
        .eq('status', 'enviado')
        .not('enviado_em', 'is', null)
        .order('enviado_em', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (ultimoEnvio?.enviado_em) {
        const ultimoMs = new Date(ultimoEnvio.enviado_em).getTime();
        const intervaloMs = config.intervaloDisparoMinutos * 60_000;
        const jitterMs = config.antiSpamAtivo
          ? calcularJitterIntervaloMs(ultimoMs, intervaloMs)
          : 0;
        const proximoMs = ultimoMs + intervaloMs + jitterMs;

        if (Date.now() < proximoMs) {
          return NextResponse.json({
            status: 'ok',
            aguardandoIntervalo: true,
            intervaloMinutos: config.intervaloDisparoMinutos,
            jitterSegundos: Math.round(jitterMs / 1000),
            proximoDisparoEm: new Date(proximoMs).toISOString(),
            processadas: 0,
            enviadas: 0,
            falhas: 0,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }

    // Controle de limite por hora e limite diário (proteção anti-bloqueio)
    if (
      !ehManual &&
      config.antiSpamAtivo &&
      (config.limiteHoraEnvios > 0 || config.limiteDiarioEnvios > 0)
    ) {
      const umaHoraAtrasIso = new Date(Date.now() - 3_600_000).toISOString();
      const inicioDiaIso = obterInicioDiaBrasiliaIso();

      const [horaRes, diaRes] = await Promise.all([
        config.limiteHoraEnvios > 0
          ? supabaseAdmin
              .from('fila_disparos')
              .select('id', { count: 'exact', head: true })
              .eq('status', 'enviado')
              .gte('enviado_em', umaHoraAtrasIso)
          : Promise.resolve({ count: 0 }),
        config.limiteDiarioEnvios > 0
          ? supabaseAdmin
              .from('fila_disparos')
              .select('id', { count: 'exact', head: true })
              .eq('status', 'enviado')
              .gte('enviado_em', inicioDiaIso)
          : Promise.resolve({ count: 0 }),
      ]);

      const enviadosNaHora = horaRes.count ?? 0;
      const enviadosHoje = diaRes.count ?? 0;

      if (
        config.limiteHoraEnvios > 0 &&
        enviadosNaHora >= config.limiteHoraEnvios
      ) {
        return NextResponse.json({
          status: 'ok',
          pausadoAntiSpam: true,
          mensagem: `Limite anti-spam de ${config.limiteHoraEnvios} envios por hora atingido (${enviadosNaHora} na última hora).`,
          enviadosNaHora,
          enviadosHoje,
          processadas: 0,
          enviadas: 0,
          falhas: 0,
          timestamp: new Date().toISOString(),
        });
      }

      if (
        config.limiteDiarioEnvios > 0 &&
        enviadosHoje >= config.limiteDiarioEnvios
      ) {
        return NextResponse.json({
          status: 'ok',
          pausadoAntiSpam: true,
          mensagem: `Limite anti-spam de ${config.limiteDiarioEnvios} envios por dia atingido (${enviadosHoje} hoje).`,
          enviadosNaHora,
          enviadosHoje,
          processadas: 0,
          enviadas: 0,
          falhas: 0,
          timestamp: new Date().toISOString(),
        });
      }

      if (config.limiteHoraEnvios > 0) {
        limite = Math.min(limite, config.limiteHoraEnvios - enviadosNaHora);
      }
      if (config.limiteDiarioEnvios > 0) {
        limite = Math.min(limite, config.limiteDiarioEnvios - enviadosHoje);
      }
    }

    const resumo = await processarFilaDisparos(limite);

    return NextResponse.json({
      status: 'ok',
      limiteAplicado: limite,
      ...resumo,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json(
      { status: 'error', error: message },
      { status: 500 },
    );
  }
}
