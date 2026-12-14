import type { Marketplace } from '@/types/ofertas';

export interface GrupoBusca {
  id: string;
  nome: string;
  ativo: boolean;
  termos: string[];
}

export interface RegraHorario {
  id: string;
  nome: string;
  horaInicio: number;
  horaFim: number;
  grupoIds: string[];
  ativo: boolean;
}

export interface UltimaCapturaResumo {
  executadoEm: string;
  grupoNome?: string;
  termos: string[];
  analisadas: number;
  novas: number;
  quedasDePreco: number;
  ignoradas: number;
  enfileiradas: number;
}

export interface ConfiguracoesAtivas {
  gruposBusca: GrupoBusca[];
  regrasHorario: RegraHorario[];
  termosBusca: string[];
  descontoMinimoPercentual: number;
  termosPorCiclo: number;
  mensagensPorExecucao: number;
  intervaloDisparoMinutos: number;
  enviarComImagem: boolean;
  rodapeMensagem: string;
  capturaAtiva: boolean;
  enviosAtivos: boolean;
  precoMinimo: number;
  precoMaximo: number;
  palavrasProibidas: string[];
  marketplacesAtivos: Marketplace[];
  silencioAtivo: boolean;
  silencioInicio: number;
  silencioFim: number;
  antiSpamAtivo: boolean;
  delayMinSegundos: number;
  delayMaxSegundos: number;
  limiteHoraEnvios: number;
  limiteDiarioEnvios: number;
  diversidadeAtiva: boolean;
  cooldownProdutoHoras: number;
  janelaSemRepetir: number;
  geminiCopyAtiva: boolean;
  geminiInstrucaoExtra: string;
  geminiModelo: string;
  geminiApiKey?: string | null;
  geminiKeyConfigurada: boolean;
  geminiUltimoErro: string | null;
  proximoIndiceBusca?: number;
  ultimaCapturaResumo: UltimaCapturaResumo | null;
  whatsappTargetJid: string | null;
  origem: 'postgres' | 'padrao';
}

export function obterHoraAtualBrasilia(): number {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour: 'numeric',
    hour12: false,
  }).format(new Date());
  const hora = Number(formatted) % 24;
  return Number.isFinite(hora) ? hora : new Date().getUTCHours();
}

export function horarioPertenceAFaixa(
  hora: number,
  inicio: number,
  fim: number,
): boolean {
  if (inicio <= fim) {
    return hora >= inicio && hora <= fim;
  }
  return hora >= inicio || hora <= fim;
}

export function obterFaixaAtivaBrasilia(
  regrasHorario: RegraHorario[],
  horaAtual = obterHoraAtualBrasilia(),
): RegraHorario | null {
  const faixasAtivas = regrasHorario.filter((r) => r.ativo);
  return (
    faixasAtivas.find((r) =>
      horarioPertenceAFaixa(horaAtual, r.horaInicio, r.horaFim),
    ) ?? null
  );
}

/**
 * Retorna os grupos ativos permitidos para a faixa de horário atual (Brasília).
 */
export function obterGruposParaHorarioEnvio(
  gruposBusca: GrupoBusca[],
  regrasHorario: RegraHorario[],
  horaAtual = obterHoraAtualBrasilia(),
): { grupos: GrupoBusca[]; faixaAtiva: RegraHorario | null } {
  const faixaAtiva = obterFaixaAtivaBrasilia(regrasHorario, horaAtual);

  if (faixaAtiva && faixaAtiva.grupoIds.length > 0) {
    const gruposDaFaixa = gruposBusca.filter(
      (g) => g.ativo && faixaAtiva.grupoIds.includes(g.id),
    );
    if (gruposDaFaixa.length > 0) {
      return { grupos: gruposDaFaixa, faixaAtiva };
    }
  }

  return {
    grupos: gruposBusca.filter((g) => g.ativo),
    faixaAtiva,
  };
}
