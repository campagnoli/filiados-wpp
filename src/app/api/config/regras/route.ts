import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  achatarTermosAtivos,
  normalizarGruposBusca,
  normalizarRegrasHorario,
} from '@/lib/configuracoes';
import { getSql } from '@/lib/db';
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
  antiSpamAtivo?: unknown;
  delayMinSegundos?: unknown;
  delayMaxSegundos?: unknown;
  limiteHoraEnvios?: unknown;
  limiteDiarioEnvios?: unknown;
  diversidadeAtiva?: unknown;
  cooldownProdutoHoras?: unknown;
  janelaSemRepetir?: unknown;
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
    const antiSpamAtivo =
      typeof body.antiSpamAtivo === 'boolean' ? body.antiSpamAtivo : true;
    const delayMinSegundos =
      body.delayMinSegundos !== undefined ? Number(body.delayMinSegundos) : 4;
    const delayMaxSegundos =
      body.delayMaxSegundos !== undefined ? Number(body.delayMaxSegundos) : 10;
    const limiteHoraEnvios =
      body.limiteHoraEnvios !== undefined ? Number(body.limiteHoraEnvios) : 12;
    const limiteDiarioEnvios =
      body.limiteDiarioEnvios !== undefined ? Number(body.limiteDiarioEnvios) : 80;
    const diversidadeAtiva =
      typeof body.diversidadeAtiva === 'boolean' ? body.diversidadeAtiva : true;
    const cooldownProdutoHoras =
      body.cooldownProdutoHoras !== undefined
        ? Number(body.cooldownProdutoHoras)
        : 4;
    const janelaSemRepetir =
      body.janelaSemRepetir !== undefined ? Number(body.janelaSemRepetir) : 8;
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

    if (
      !Number.isInteger(delayMinSegundos) ||
      delayMinSegundos < 1 ||
      delayMinSegundos > 30 ||
      !Number.isInteger(delayMaxSegundos) ||
      delayMaxSegundos < 2 ||
      delayMaxSegundos > 45 ||
      delayMaxSegundos < delayMinSegundos
    ) {
      return NextResponse.json(
        {
          error:
            'O atraso anti-spam deve estar entre 1s e 45s (com máximo maior ou igual ao mínimo).',
        },
        { status: 400 },
      );
    }

    if (
      !Number.isInteger(limiteHoraEnvios) ||
      limiteHoraEnvios < 0 ||
      limiteHoraEnvios > 120 ||
      !Number.isInteger(limiteDiarioEnvios) ||
      limiteDiarioEnvios < 0 ||
      limiteDiarioEnvios > 500
    ) {
      return NextResponse.json(
        { error: 'Limites por hora (0–120) ou por dia (0–500) inválidos.' },
        { status: 400 },
      );
    }

    if (
      !Number.isInteger(cooldownProdutoHoras) ||
      cooldownProdutoHoras < 0 ||
      cooldownProdutoHoras > 72 ||
      !Number.isInteger(janelaSemRepetir) ||
      janelaSemRepetir < 0 ||
      janelaSemRepetir > 40
    ) {
      return NextResponse.json(
        {
          error:
            'Configurações de diversidade inválidas (cooldown 0–72h, janela 0–40 msgs).',
        },
        { status: 400 },
      );
    }

    const sql = getSql();
    const agoraIso = new Date().toISOString();
    const silencioInicioVal = Number.isInteger(silencioInicio)
      ? silencioInicio
      : 23;
    const silencioFimVal = Number.isInteger(silencioFim) ? silencioFim : 7;
    const gruposJson = grupos.length > 0 ? sql.json(grupos as never) : null;
    const regrasHorarioJson =
      regrasHorario.length > 0 ? sql.json(regrasHorario as never) : null;

    await sql`
      INSERT INTO public.configuracoes_sistema (
        id,
        termos_busca,
        desconto_minimo_percentual,
        termos_por_ciclo,
        mensagens_por_execucao,
        intervalo_disparo_minutos,
        enviar_com_imagem,
        rodape_mensagem,
        preco_minimo,
        preco_maximo,
        palavras_proibidas,
        marketplaces_ativos,
        silencio_ativo,
        silencio_inicio,
        silencio_fim,
        antispam_ativo,
        delay_min_segundos,
        delay_max_segundos,
        limite_hora_envios,
        limite_diario_envios,
        diversidade_ativa,
        cooldown_produto_horas,
        janela_sem_repetir,
        gemini_copy_ativa,
        gemini_instrucao_extra,
        gemini_modelo,
        gemini_api_key,
        grupos_busca,
        regras_horario,
        atualizado_em
      ) VALUES (
        1,
        ${termos},
        ${desconto},
        ${porCiclo},
        ${msgsPorExecucao},
        ${intervaloMin},
        ${enviarComImagem},
        ${rodapeMensagem},
        ${precoMinimo},
        ${precoMaximo},
        ${palavrasProibidas},
        ${marketplacesAtivos},
        ${silencioAtivo},
        ${silencioInicioVal},
        ${silencioFimVal},
        ${antiSpamAtivo},
        ${delayMinSegundos},
        ${delayMaxSegundos},
        ${limiteHoraEnvios},
        ${limiteDiarioEnvios},
        ${diversidadeAtiva},
        ${cooldownProdutoHoras},
        ${janelaSemRepetir},
        ${geminiCopyAtiva},
        ${geminiInstrucaoExtra},
        ${geminiModelo},
        ${geminiApiKey ?? null},
        ${gruposJson},
        ${regrasHorarioJson},
        ${agoraIso}
      )
      ON CONFLICT (id) DO UPDATE SET
        termos_busca = EXCLUDED.termos_busca,
        desconto_minimo_percentual = EXCLUDED.desconto_minimo_percentual,
        termos_por_ciclo = EXCLUDED.termos_por_ciclo,
        mensagens_por_execucao = EXCLUDED.mensagens_por_execucao,
        intervalo_disparo_minutos = EXCLUDED.intervalo_disparo_minutos,
        enviar_com_imagem = EXCLUDED.enviar_com_imagem,
        rodape_mensagem = EXCLUDED.rodape_mensagem,
        preco_minimo = EXCLUDED.preco_minimo,
        preco_maximo = EXCLUDED.preco_maximo,
        palavras_proibidas = EXCLUDED.palavras_proibidas,
        marketplaces_ativos = EXCLUDED.marketplaces_ativos,
        silencio_ativo = EXCLUDED.silencio_ativo,
        silencio_inicio = EXCLUDED.silencio_inicio,
        silencio_fim = EXCLUDED.silencio_fim,
        antispam_ativo = EXCLUDED.antispam_ativo,
        delay_min_segundos = EXCLUDED.delay_min_segundos,
        delay_max_segundos = EXCLUDED.delay_max_segundos,
        limite_hora_envios = EXCLUDED.limite_hora_envios,
        limite_diario_envios = EXCLUDED.limite_diario_envios,
        diversidade_ativa = EXCLUDED.diversidade_ativa,
        cooldown_produto_horas = EXCLUDED.cooldown_produto_horas,
        janela_sem_repetir = EXCLUDED.janela_sem_repetir,
        gemini_copy_ativa = EXCLUDED.gemini_copy_ativa,
        gemini_instrucao_extra = EXCLUDED.gemini_instrucao_extra,
        gemini_modelo = EXCLUDED.gemini_modelo,
        gemini_api_key = COALESCE(${geminiApiKey ?? null}, public.configuracoes_sistema.gemini_api_key),
        grupos_busca = COALESCE(${gruposJson}, public.configuracoes_sistema.grupos_busca),
        regras_horario = COALESCE(${regrasHorarioJson}, public.configuracoes_sistema.regras_horario),
        atualizado_em = EXCLUDED.atualizado_em
    `;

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
        antiSpamAtivo,
        delayMinSegundos,
        delayMaxSegundos,
        limiteHoraEnvios,
        limiteDiarioEnvios,
        diversidadeAtiva,
        cooldownProdutoHoras,
        janelaSemRepetir,
        geminiCopyAtiva,
        geminiInstrucaoExtra,
        geminiModelo,
        origem: 'postgres',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
