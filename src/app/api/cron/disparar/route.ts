import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  horarioPertenceAFaixa,
  obterConfiguracoesAtivas,
  obterHoraAtualBrasilia,
} from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import { processarFilaDisparos } from '@/services/ofertas/processarFila';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const { searchParams } = new URL(request.url);
    const limiteParam = Number(searchParams.get('limite'));
    const ehManual = searchParams.get('manual') === '1';

    const limite =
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
        const proximoMs = ultimoMs + intervaloMs;

        if (Date.now() < proximoMs) {
          return NextResponse.json({
            status: 'ok',
            aguardandoIntervalo: true,
            intervaloMinutos: config.intervaloDisparoMinutos,
            proximoDisparoEm: new Date(proximoMs).toISOString(),
            processadas: 0,
            enviadas: 0,
            falhas: 0,
            timestamp: new Date().toISOString(),
          });
        }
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
