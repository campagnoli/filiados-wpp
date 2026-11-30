import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  achatarTermosAtivos,
  normalizarGruposBusca,
  normalizarRegrasHorario,
} from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import type { Marketplace } from '@/types/ofertas';

const MARKETPLACES_VALIDOS: readonly Marketplace[] = [
  'mercadolivre',
  'shopee',
  'amazon',
];

interface AtualizarRegrasBody {
  gruposBusca?: unknown;
  regrasHorario?: unknown;
  termosBusca?: unknown;
  descontoMinimoPercentual?: unknown;
  termosPorCiclo?: unknown;
  mensagensPorExecucao?: unknown;
  intervaloDisparoMinutos?: unknown;
  enviarComImagem?: unknown;
  rodapeMensagem?: unknown;
  precoMinimo?: unknown;
  precoMaximo?: unknown;
  palavrasProibidas?: unknown;
  marketplacesAtivos?: unknown;
  silencioAtivo?: unknown;
  silencioInicio?: unknown;
  silencioFim?: unknown;
  geminiCopyAtiva?: unknown;
  geminiInstrucaoExtra?: unknown;
  geminiModelo?: unknown;
  geminiApiKey?: unknown;
}

export async function PUT(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as AtualizarRegrasBody;

    const grupos = normalizarGruposBusca(body.gruposBusca);
    const regrasHorario = normalizarRegrasHorario(body.regrasHorario);
    const termosDosGrupos = achatarTermosAtivos(grupos);

    const termosFallback = Array.isArray(body.termosBusca)
      ? Array.from(
          new Set(
            body.termosBusca
              .map((t) => String(t).trim())
              .filter((t) => t.length > 0),
          ),
        )
      : [];

    const termos = grupos.length > 0 ? termosDosGrupos : termosFallback;

    const desconto = Number(body.descontoMinimoPercentual);
    const porCiclo = Number(body.termosPorCiclo);
    const msgsPorExecucao =
      body.mensagensPorExecucao !== undefined ? Number(body.mensagensPorExecucao) : 5;
    const intervaloMin =
      body.intervaloDisparoMinutos !== undefined ? Number(body.intervaloDisparoMinutos) : 1;
    const enviarComImagem =
      typeof body.enviarComImagem === 'boolean' ? body.enviarComImagem : true;
    const rodapeMensagem =
      typeof body.rodapeMensagem === 'string' ? body.rodapeMensagem.trim() : '';

    const precoMinimo =
      body.precoMinimo !== undefined && Number(body.precoMinimo) >= 0
        ? Number(body.precoMinimo)
        : 0;
    const precoMaximo =
      body.precoMaximo !== undefined && Number(body.precoMaximo) >= 0
        ? Number(body.precoMaximo)
        : 0;

    const palavrasProibidas = Array.isArray(body.palavrasProibidas)
      ? Array.from(
          new Set(
            body.palavrasProibidas
              .map((p) => String(p).trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : [];

    const marketplacesAtivos = Array.isArray(body.marketplacesAtivos)
      ? (body.marketplacesAtivos.filter((m) =>
          (MARKETPLACES_VALIDOS as readonly string[]).includes(String(m)),
        ) as Marketplace[])
      : (['mercadolivre', 'shopee', 'amazon'] as Marketplace[]);

    const silencioAtivo =
      typeof body.silencioAtivo === 'boolean' ? body.silencioAtivo : false;
    const silencioInicio =
      body.silencioInicio !== undefined ? Number(body.silencioInicio) : 23;
    const silencioFim =
      body.silencioFim !== undefined ? Number(body.silencioFim) : 7;
    const geminiCopyAtiva =
      typeof body.geminiCopyAtiva === 'boolean' ? body.geminiCopyAtiva : true;
    const geminiInstrucaoExtra =
      typeof body.geminiInstrucaoExtra === 'string'
        ? body.geminiInstrucaoExtra.trim()
        : '';
    const geminiModelo =
      typeof body.geminiModelo === 'string' && body.geminiModelo.trim()
        ? body.geminiModelo.trim()
        : 'gemini-3.5-flash-lite';
    const geminiApiKey =
      typeof body.geminiApiKey === 'string' && body.geminiApiKey.trim()
        ? body.geminiApiKey.trim()
        : undefined;

    if (termos.length === 0) {
      return NextResponse.json(
        { error: 'Mantenha ao menos 1 grupo ativo com 1 termo de busca válido.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(desconto) || desconto < 1 || desconto > 95) {
      return NextResponse.json(
        { error: 'O percentual de desconto deve ser um inteiro entre 1 e 95.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(porCiclo) || porCiclo < 1 || porCiclo > 10) {
      return NextResponse.json(
        { error: 'Termos por ciclo deve ser um inteiro entre 1 e 10.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(msgsPorExecucao) || msgsPorExecucao < 1 || msgsPorExecucao > 15) {
      return NextResponse.json(
        { error: 'Mensagens por execução deve ser um inteiro entre 1 e 15.' },
        { status: 400 },
      );
    }

    if (!Number.isInteger(intervaloMin) || intervaloMin < 0 || intervaloMin > 60) {
      return NextResponse.json(
        { error: 'Intervalo em minutos deve ser um inteiro entre 0 e 60.' },
        { status: 400 },
      );
    }

    if (marketplacesAtivos.length === 0) {
      return NextResponse.json(
        { error: 'Mantenha ao menos 1 marketplace ativo.' },
        { status: 400 },
      );
    }

    if (precoMaximo > 0 && precoMaximo < precoMinimo) {
      return NextResponse.json(
        { error: 'O preço máximo deve ser maior ou igual ao preço mínimo.' },
        { status: 400 },
      );
    }

    const payload: Record<string, unknown> = {
      id: 1,
      termos_busca: termos,
      desconto_minimo_percentual: desconto,
      termos_por_ciclo: porCiclo,
      mensagens_por_execucao: msgsPorExecucao,
      intervalo_disparo_minutos: intervaloMin,
      enviar_com_imagem: enviarComImagem,
      rodape_mensagem: rodapeMensagem,
      preco_minimo: precoMinimo,
      preco_maximo: precoMaximo,
      palavras_proibidas: palavrasProibidas,
      marketplaces_ativos: marketplacesAtivos,
      silencio_ativo: silencioAtivo,
      silencio_inicio: Number.isInteger(silencioInicio) ? silencioInicio : 23,
      silencio_fim: Number.isInteger(silencioFim) ? silencioFim : 7,
      gemini_copy_ativa: geminiCopyAtiva,
      gemini_instrucao_extra: geminiInstrucaoExtra,
      gemini_modelo: geminiModelo,
      atualizado_em: new Date().toISOString(),
    };

    if (geminiApiKey) {
      payload.gemini_api_key = geminiApiKey;
    }

    if (grupos.length > 0) {
      payload.grupos_busca = grupos;
    }

    if (regrasHorario.length > 0) {
      payload.regras_horario = regrasHorario;
    }

    const { error } = await supabaseAdmin
      .from('configuracoes_sistema')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      const tabelaAusente =
        error.message.includes('configuracoes_sistema') ||
        error.message.includes('grupos_busca') ||
        error.message.includes('regras_horario') ||
        error.message.includes('enviar_com_imagem') ||
        error.message.includes('rodape_mensagem') ||
        error.message.includes('preco_minimo') ||
        error.message.includes('palavras_proibidas') ||
        error.message.includes('silencio_ativo') ||
        error.message.includes('mensagens_por_execucao') ||
        error.message.includes('intervalo_disparo_minutos') ||
        error.code === '42P01' ||
        error.code === 'PGRST204' ||
        error.code === 'PGRST205';

      return NextResponse.json(
        {
          error: tabelaAusente
            ? 'Execute as migrations 002 a 010 no SQL Editor do Supabase.'
            : error.message,
        },
        { status: tabelaAusente ? 400 : 500 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      regras: {
        gruposBusca: grupos,
        regrasHorario,
        termosBusca: termos,
        descontoMinimoPercentual: desconto,
        termosPorCiclo: porCiclo,
        mensagensPorExecucao: msgsPorExecucao,
        intervaloDisparoMinutos: intervaloMin,
        enviarComImagem,
        rodapeMensagem,
        precoMinimo,
        precoMaximo,
        palavrasProibidas,
        marketplacesAtivos,
        silencioAtivo,
        silencioInicio,
        silencioFim,
        geminiCopyAtiva,
        geminiInstrucaoExtra,
        geminiModelo,
        origem: 'supabase',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
