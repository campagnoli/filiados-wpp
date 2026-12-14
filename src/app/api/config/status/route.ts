import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import {
  horarioPertenceAFaixa,
  obterConfiguracoesAtivas,
  obterHoraAtualBrasilia,
} from '@/lib/configuracoes';
import { getSql, isDatabaseConfigured } from '@/lib/db';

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
    postgres: isDatabaseConfigured(),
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
    const sql = getSql();
    const umaHoraAtrasIso = new Date(Date.now() - 3_600_000).toISOString();
    const inicioDiaIso = obterInicioDiaBrasiliaIso();

    const [
      [historicoRow],
      [filaResumo],
      [ultimoEnvioRow],
      [ultimaCapturaRow],
      [primeiroHoraRow],
    ] = await Promise.all([
      sql<{ total: number }[]>`
        SELECT COUNT(*) AS total FROM public.historico_ofertas
      `,
      sql<{
        pendente: number;
        enviado: number;
        erro: number;
        enviados_hora: number;
        enviados_dia: number;
      }[]>`
        SELECT
          COUNT(*) FILTER (WHERE status = 'pendente') AS pendente,
          COUNT(*) FILTER (WHERE status = 'enviado') AS enviado,
          COUNT(*) FILTER (WHERE status = 'erro') AS erro,
          COUNT(*) FILTER (WHERE status = 'enviado' AND enviado_em >= ${umaHoraAtrasIso}) AS enviados_hora,
          COUNT(*) FILTER (WHERE status = 'enviado' AND enviado_em >= ${inicioDiaIso}) AS enviados_dia
        FROM public.fila_disparos
      `,
      sql<{ enviado_em: string }[]>`
        SELECT enviado_em
        FROM public.fila_disparos
        WHERE status = 'enviado' AND enviado_em IS NOT NULL
        ORDER BY enviado_em DESC
        LIMIT 1
      `,
      sql<{ atualizado_em: string }[]>`
        SELECT atualizado_em
        FROM public.historico_ofertas
        WHERE atualizado_em IS NOT NULL
        ORDER BY atualizado_em DESC
        LIMIT 1
      `,
      sql<{ enviado_em: string }[]>`
        SELECT enviado_em
        FROM public.fila_disparos
        WHERE status = 'enviado' AND enviado_em >= ${umaHoraAtrasIso}
        ORDER BY enviado_em ASC
        LIMIT 1
      `,
    ]);

    metricas = {
      historicoTotal: historicoRow?.total ?? 0,
      filaPendente: filaResumo?.pendente ?? 0,
      filaEnviado: filaResumo?.enviado ?? 0,
      filaErro: filaResumo?.erro ?? 0,
      enviadosNaHora: filaResumo?.enviados_hora ?? 0,
      enviadosHoje: filaResumo?.enviados_dia ?? 0,
      primeiroEnvioNaHoraEm: primeiroHoraRow?.enviado_em ?? null,
      ultimoEnvioEm: ultimoEnvioRow?.enviado_em ?? null,
      ultimaCapturaEm: ultimaCapturaRow?.atualizado_em ?? null,
      bancoConectado: true,
    };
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
