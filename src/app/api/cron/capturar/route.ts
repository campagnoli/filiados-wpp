import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  obterConfiguracoesAtivas,
  obterTermosParaHorario,
  registrarExecucaoCaptura,
  selecionarTermosRotativos,
} from '@/lib/configuracoes';
import { capturarTodasOfertas } from '@/services/marketplaces';
import { processarEDeduplicarOfertas } from '@/services/ofertas/deduplicador';

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const { searchParams } = new URL(request.url);
    const termoParam = searchParams.get('termo')?.trim();

    const { termos: termosDaFaixa, faixaAtiva } = obterTermosParaHorario(
      config.gruposBusca,
      config.regrasHorario,
    );
    const poolDeTermos =
      termosDaFaixa.length > 0 ? termosDaFaixa : config.termosBusca;

    const termos = termoParam
      ? [termoParam]
      : selecionarTermosRotativos(
          poolDeTermos,
          config.termosPorCiclo,
          config.proximoIndiceBusca,
        );

    const ofertas = await capturarTodasOfertas(termos, config.descontoMinimoPercentual);
    const resumo = await processarEDeduplicarOfertas(ofertas);
    const timestamp = new Date().toISOString();

    const indiceAtual = config.proximoIndiceBusca ?? 0;
    const totalTermos = Math.max(1, poolDeTermos.length);
    const proximoIndice = termoParam
      ? indiceAtual
      : (indiceAtual + termos.length) % totalTermos;

    await registrarExecucaoCaptura(proximoIndice, {
      executadoEm: timestamp,
      termos,
      ...resumo,
    });

    return NextResponse.json({
      status: 'ok',
      faixaHorario: faixaAtiva?.nome ?? 'Padrão (Todos ativos)',
      termos,
      ...resumo,
      timestamp,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json(
      { status: 'error', error: message },
      { status: 500 },
    );
  }
}
