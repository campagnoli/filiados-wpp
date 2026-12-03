import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  obterConfiguracoesAtivas,
  registrarExecucaoCaptura,
  selecionarGrupoETermosDaCaptura,
} from '@/lib/configuracoes';
import { capturarTodasOfertas } from '@/services/marketplaces';
import { processarEDeduplicarOfertas } from '@/services/ofertas/deduplicador';

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const { searchParams } = new URL(request.url);
    const termoParam = searchParams.get('termo')?.trim();
    const ehManual = searchParams.get('manual') === '1';

    if (!ehManual && !config.capturaAtiva) {
      return NextResponse.json({
        status: 'ok',
        pausado: true,
        mensagem: 'Captura automática pausada nas configurações.',
        termos: [],
        analisadas: 0,
        novas: 0,
        quedasDePreco: 0,
        ignoradas: 0,
        enfileiradas: 0,
        timestamp: new Date().toISOString(),
      });
    }

    const selecao = selecionarGrupoETermosDaCaptura(
      config.gruposBusca,
      config.termosPorCiclo,
      config.proximoIndiceBusca,
    );

    const termos = termoParam
      ? [termoParam]
      : selecao.termos.length > 0
        ? selecao.termos
        : config.termosBusca.slice(0, config.termosPorCiclo);

    const grupoNome = termoParam ? 'Busca manual' : selecao.grupo?.nome;

    const ofertas = await capturarTodasOfertas(
      termos,
      config.descontoMinimoPercentual,
      {
        marketplacesAtivos: config.marketplacesAtivos,
        precoMinimo: config.precoMinimo,
        precoMaximo: config.precoMaximo,
        palavrasProibidas: config.palavrasProibidas,
      },
    );
    const resumo = await processarEDeduplicarOfertas(ofertas);
    const timestamp = new Date().toISOString();

    const proximoIndice = termoParam
      ? (config.proximoIndiceBusca ?? 0)
      : selecao.proximoCiclo;

    await registrarExecucaoCaptura(proximoIndice, {
      executadoEm: timestamp,
      grupoNome,
      termos,
      ...resumo,
    });

    return NextResponse.json({
      status: 'ok',
      grupo: grupoNome ?? null,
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
