import { classificarGruposDoItem } from '@/lib/classificarGrupo';
import {
  horarioPertenceAFaixa,
  obterGruposParaHorarioEnvio,
  type GrupoBusca,
  type RegraHorario,
} from '@/lib/configuracoesShared';

export interface ItemParaPrevisao {
  id: number;
  grupo_id?: string | null;
  status: string;
  criado_em: string;
  mensagem_formatada: string;
  historico_ofertas?: {
    titulo?: string | null;
    item_id?: string | null;
  } | null;
}

export interface ConfigPrevisaoEnvio {
  enviosAtivos: boolean;
  gruposBusca: GrupoBusca[];
  regrasHorario: RegraHorario[];
  mensagensPorExecucao: number;
  intervaloDisparoMinutos: number;
  silencioAtivo: boolean;
  silencioInicio: number;
  silencioFim: number;
  antiSpamAtivo: boolean;
  limiteHoraEnvios: number;
  limiteDiarioEnvios: number;
  enviadosNaHora: number;
  enviadosHoje: number;
  ultimoEnvioEm: string | null;
}

export interface PrevisaoItem {
  posicao: number | null;
  timestampMs: number | null;
  label: string;
  detalhe?: string;
  tipo: 'agendado' | 'pausado' | 'inativo' | 'distante';
}

function obterPartesBrasilia(ms: number): {
  ymd: string;
  hora: number;
  minuto: number;
  diaMes: string;
} {
  const dt = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);

  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const min = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  return {
    ymd: `${y}-${m}-${d}`,
    hora: Number.isFinite(h) ? h : 0,
    minuto: Number.isFinite(min) ? min : 0,
    diaMes: `${d}/${m}`,
  };
}

function avancarParaProximaHoraBrasilia(ms: number, horaAlvo: number): number {
  const atual = obterPartesBrasilia(ms);
  // Constrói ISO no fuso -03:00 (Brasília)
  const hojeAlvoMs = new Date(
    `${atual.ymd}T${String(horaAlvo).padStart(2, '0')}:00:00-03:00`,
  ).getTime();

  if (hojeAlvoMs > ms) {
    return hojeAlvoMs;
  }
  return hojeAlvoMs + 86_400_000;
}

function avancarParaProximoDiaBrasilia(
  ms: number,
  silencioAtivo: boolean,
  silencioInicio: number,
  silencioFim: number,
): number {
  const atual = obterPartesBrasilia(ms);
  const meiaNoiteHojeMs = new Date(`${atual.ymd}T00:00:00-03:00`).getTime();
  let proximoDiaMs = meiaNoiteHojeMs + 86_400_000;

  if (silencioAtivo && horarioPertenceAFaixa(0, silencioInicio, silencioFim)) {
    const horaRetoma = (silencioFim + 1) % 24;
    proximoDiaMs += horaRetoma * 3_600_000;
  }

  return proximoDiaMs;
}

function formatarPrevisaoLabel(
  targetMs: number,
  hojeYMD: string,
  amanhaYMD: string,
): string {
  const p = obterPartesBrasilia(targetMs);
  const hhmm = `${String(p.hora).padStart(2, '0')}:${String(p.minuto).padStart(2, '0')}`;
  if (p.ymd === hojeYMD) return `Hoje às ${hhmm}`;
  if (p.ymd === amanhaYMD) return `Amanhã às ${hhmm}`;
  return `${p.diaMes} às ${hhmm}`;
}

/**
 * Simula a ordem e o horário estimado de disparo para cada item pendente da fila,
 * respeitando prioridade manual, faixas de horário por grupo, horário de silêncio,
 * cadência (com jitter médio anti-spam) e limites por hora/dia.
 */
export function calcularPrevisoesEnvio(
  itens: readonly ItemParaPrevisao[],
  config: ConfigPrevisaoEnvio,
  agoraMs = Date.now(),
): Map<number, PrevisaoItem> {
  const resultado = new Map<number, PrevisaoItem>();
  const pendentes = itens.filter((i) => i.status === 'pendente');

  if (pendentes.length === 0) return resultado;

  if (!config.enviosAtivos) {
    for (const item of pendentes) {
      resultado.set(item.id, {
        posicao: null,
        timestampMs: null,
        label: 'Envios pausados',
        tipo: 'pausado',
      });
    }
    return resultado;
  }

  const hojeParts = obterPartesBrasilia(agoraMs);
  const amanhaParts = obterPartesBrasilia(agoraMs + 86_400_000);

  // Classifica cada item pendente (manuais têm prioridade; automáticos seguem ordem mais recente primeiro como no disparador)
  const enriquecidos = pendentes.map((item) => {
    const ehManual = Boolean(item.historico_ofertas?.item_id?.startsWith('manual:'));
    const gruposTodos = classificarGruposDoItem(item, config.gruposBusca);
    const gruposAtivosIds = gruposTodos.filter((g) => g.ativo).map((g) => g.id);
    const temApenasGrupoInativo =
      !ehManual && gruposTodos.length > 0 && gruposAtivosIds.length === 0;

    return {
      item,
      ehManual,
      gruposAtivosIds,
      temApenasGrupoInativo,
      criadoMs: new Date(item.criado_em).getTime() || 0,
    };
  });

  // Marca imediatamente itens que pertencem apenas a grupos inativos
  const restantes = enriquecidos.filter((e) => {
    if (e.temApenasGrupoInativo) {
      resultado.set(e.item.id, {
        posicao: null,
        timestampMs: null,
        label: 'Grupo inativo',
        tipo: 'inativo',
      });
      return false;
    }
    return true;
  });

  // Ordena: manuais primeiro, depois ofertas mais frescas (igual ao processarFila)
  restantes.sort((a, b) => {
    if (a.ehManual !== b.ehManual) return a.ehManual ? -1 : 1;
    return b.criadoMs - a.criadoMs;
  });

  const passoBaseMin = Math.max(1, config.intervaloDisparoMinutos || 1);
  // Jitter médio anti-spam (~12%)
  const passoMs = Math.round(
    passoBaseMin * 60_000 * (config.antiSpamAtivo ? 1.12 : 1),
  );
  const porLote = Math.max(1, Math.min(config.mensagensPorExecucao || 1, 15));

  // Calcula o próximo horário inicial de disparo
  let cursorMs = agoraMs + 60_000;
  if (config.ultimoEnvioEm && config.intervaloDisparoMinutos > 0) {
    const ultimoMs = new Date(config.ultimoEnvioEm).getTime();
    if (Number.isFinite(ultimoMs)) {
      const proximoAposUltimo = ultimoMs + passoMs;
      if (proximoAposUltimo > cursorMs) {
        cursorMs = proximoAposUltimo;
      }
    }
  }

  let diaAtualYMD = obterPartesBrasilia(cursorMs).ymd;
  let horaAtualKey = `${diaAtualYMD}-${obterPartesBrasilia(cursorMs).hora}`;
  let enviadosNoDiaSim = diaAtualYMD === hojeParts.ymd ? config.enviadosHoje : 0;
  let enviadosNaHoraSim =
    horaAtualKey === `${hojeParts.ymd}-${hojeParts.hora}`
      ? config.enviadosNaHora
      : 0;

  let posicao = 1;
  let ultimoGrupoId: string | null = null;
  let iteracoesSeguranca = 0;
  const MAX_ITERACOES = 1200;
  const MAX_DIAS_HORIZONTE_MS = agoraMs + 14 * 86_400_000;

  while (
    restantes.length > 0 &&
    iteracoesSeguranca < MAX_ITERACOES &&
    cursorMs <= MAX_DIAS_HORIZONTE_MS
  ) {
    iteracoesSeguranca += 1;

    const p = obterPartesBrasilia(cursorMs);

    // 1. Verifica horário de silêncio
    if (
      config.silencioAtivo &&
      horarioPertenceAFaixa(p.hora, config.silencioInicio, config.silencioFim)
    ) {
      const horaRetoma = (config.silencioFim + 1) % 24;
      cursorMs = avancarParaProximaHoraBrasilia(cursorMs, horaRetoma);
      continue;
    }

    // Atualiza contadores ao virar dia ou hora
    if (p.ymd !== diaAtualYMD) {
      diaAtualYMD = p.ymd;
      enviadosNoDiaSim = 0;
    }
    const novaHoraKey = `${p.ymd}-${p.hora}`;
    if (novaHoraKey !== horaAtualKey) {
      horaAtualKey = novaHoraKey;
      enviadosNaHoraSim = 0;
    }

    // 2. Verifica limite diário anti-spam
    if (
      config.antiSpamAtivo &&
      config.limiteDiarioEnvios > 0 &&
      enviadosNoDiaSim >= config.limiteDiarioEnvios
    ) {
      cursorMs = avancarParaProximoDiaBrasilia(
        cursorMs,
        config.silencioAtivo,
        config.silencioInicio,
        config.silencioFim,
      );
      continue;
    }

    // 3. Verifica limite por hora anti-spam
    if (
      config.antiSpamAtivo &&
      config.limiteHoraEnvios > 0 &&
      enviadosNaHoraSim >= config.limiteHoraEnvios
    ) {
      const proximaHora = (p.hora + 1) % 24;
      cursorMs = avancarParaProximaHoraBrasilia(cursorMs, proximaHora);
      continue;
    }

    // 4. Descobre quais grupos são permitidos nesta hora
    const { grupos: gruposPermitidos, faixaAtiva } = obterGruposParaHorarioEnvio(
      config.gruposBusca,
      config.regrasHorario,
      p.hora,
    );
    const permitidosSet = new Set(gruposPermitidos.map((g) => g.id));

    let vagasLote = porLote;
    if (config.antiSpamAtivo && config.limiteHoraEnvios > 0) {
      vagasLote = Math.min(vagasLote, config.limiteHoraEnvios - enviadosNaHoraSim);
    }
    if (config.antiSpamAtivo && config.limiteDiarioEnvios > 0) {
      vagasLote = Math.min(vagasLote, config.limiteDiarioEnvios - enviadosNoDiaSim);
    }

    let enviouNesteCiclo = 0;

    for (let v = 0; v < vagasLote; v++) {
      // Escolhe o próximo elegível (priorizando alternar grupo como no motor de diversidade)
      let idxEscolhido = -1;
      let idxFallbackMesmoGrupo = -1;

      for (let i = 0; i < restantes.length; i++) {
        const cand = restantes[i];
        const elegivel =
          cand.ehManual ||
          permitidosSet.size === 0 ||
          cand.gruposAtivosIds.some((gid) => permitidosSet.has(gid));

        if (!elegivel) continue;

        const grupoPrincipal = cand.gruposAtivosIds[0] ?? null;
        if (cand.ehManual || !ultimoGrupoId || grupoPrincipal !== ultimoGrupoId) {
          idxEscolhido = i;
          break;
        }
        if (idxFallbackMesmoGrupo === -1) {
          idxFallbackMesmoGrupo = i;
        }
      }

      if (idxEscolhido === -1) idxEscolhido = idxFallbackMesmoGrupo;
      if (idxEscolhido === -1) break;

      const [escolhido] = restantes.splice(idxEscolhido, 1);
      const label = formatarPrevisaoLabel(cursorMs, hojeParts.ymd, amanhaParts.ymd);

      resultado.set(escolhido.item.id, {
        posicao,
        timestampMs: cursorMs,
        label,
        detalhe: faixaAtiva?.nome,
        tipo: 'agendado',
      });

      posicao += 1;
      enviadosNaHoraSim += 1;
      enviadosNoDiaSim += 1;
      enviouNesteCiclo += 1;
      ultimoGrupoId = escolhido.gruposAtivosIds[0] ?? ultimoGrupoId;
    }

    if (enviouNesteCiclo === 0) {
      // Nenhum item restante pertence aos grupos desta hora: pula para a próxima hora
      const proximaHora = (p.hora + 1) % 24;
      cursorMs = avancarParaProximaHoraBrasilia(cursorMs, proximaHora);
    } else {
      cursorMs += passoMs;
    }
  }

  // Qualquer item que ficou além do horizonte de 14 dias (ou sem grupo compatível nas faixas)
  for (const sobra of restantes) {
    resultado.set(sobra.item.id, {
      posicao: null,
      timestampMs: null,
      label:
        sobra.gruposAtivosIds.length === 0
          ? 'Sem grupo / fora da faixa'
          : 'Mais de 14 dias',
      tipo: 'distante',
    });
  }

  return resultado;
}
