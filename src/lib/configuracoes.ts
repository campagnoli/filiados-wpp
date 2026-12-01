import {
  DESCONTO_MINIMO_PERCENTUAL,
  TERMOS_BUSCA,
  selecionarTermosDoCiclo,
} from '@/config/buscas';
import { supabaseAdmin } from '@/lib/supabase';
import type { Marketplace } from '@/types/ofertas';

const MARKETPLACES_VALIDOS: readonly Marketplace[] = [
  'mercadolivre',
  'shopee',
  'amazon',
];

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

export const REGRAS_HORARIO_PADRAO: RegraHorario[] = [
  {
    id: 'manha',
    nome: 'Manhã',
    horaInicio: 6,
    horaFim: 11,
    grupoIds: ['coisas-para-pets'],
    ativo: true,
  },
  {
    id: 'tarde',
    nome: 'Tarde',
    horaInicio: 12,
    horaFim: 17,
    grupoIds: ['coisas-para-casa'],
    ativo: true,
  },
  {
    id: 'noite',
    nome: 'Noite / Madrugada (Alternado)',
    horaInicio: 18,
    horaFim: 5,
    grupoIds: ['coisas-para-pets', 'coisas-para-casa'],
    ativo: true,
  },
];

export const GRUPOS_BUSCA_PADRAO: GrupoBusca[] = [
  {
    id: 'coisas-para-casa',
    nome: 'Casa e Decoração',
    ativo: true,
    termos: [
      'roupa de cama',
      'jogo de panelas',
      'air fryer',
      'aspirador robo',
      'organizador',
    ],
  },
  {
    id: 'coisas-para-pets',
    nome: 'Mundo Pet',
    ativo: true,
    termos: [
      'racao cachorro',
      'racao gato',
      'arranhador gato',
      'cama pet',
      'brinquedo cachorro',
    ],
  },
];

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
  origem: 'supabase' | 'padrao';
}

export function normalizarGruposBusca(raw: unknown): GrupoBusca[] {
  if (!Array.isArray(raw)) return [];

  const grupos: GrupoBusca[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const nome = typeof obj.nome === 'string' ? obj.nome.trim() : '';
    if (!nome) continue;

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : nome
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

    const ativo = typeof obj.ativo === 'boolean' ? obj.ativo : true;
    const termos = Array.isArray(obj.termos)
      ? Array.from(
          new Set(obj.termos.map((t) => String(t).trim()).filter(Boolean)),
        )
      : [];

    grupos.push({ id, nome, ativo, termos });
  }

  return grupos;
}

export function normalizarRegrasHorario(raw: unknown): RegraHorario[] {
  if (!Array.isArray(raw)) return [];

  const regras: RegraHorario[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const nome = typeof obj.nome === 'string' ? obj.nome.trim() : '';
    if (!nome) continue;

    const horaInicio = Number(obj.horaInicio);
    const horaFim = Number(obj.horaFim);
    if (
      !Number.isInteger(horaInicio) ||
      horaInicio < 0 ||
      horaInicio > 23 ||
      !Number.isInteger(horaFim) ||
      horaFim < 0 ||
      horaFim > 23
    ) {
      continue;
    }

    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `faixa-${regras.length + 1}`;
    const ativo = typeof obj.ativo === 'boolean' ? obj.ativo : true;
    const grupoIds = Array.isArray(obj.grupoIds)
      ? Array.from(new Set(obj.grupoIds.map((g) => String(g).trim()).filter(Boolean)))
      : [];

    regras.push({ id, nome, horaInicio, horaFim, grupoIds, ativo });
  }

  return regras;
}

export function achatarTermosAtivos(grupos: GrupoBusca[]): string[] {
  const ativos = grupos.filter((g) => g.ativo && g.termos.length > 0);
  if (ativos.length === 0) return [];

  const termos = new Set<string>();
  const maxLen = Math.max(...ativos.map((g) => g.termos.length));

  // Intercala os termos entre os grupos ativos para alternar automaticamente
  for (let i = 0; i < maxLen; i++) {
    for (const grupo of ativos) {
      const termo = grupo.termos[i]?.trim();
      if (termo) termos.add(termo);
    }
  }

  return Array.from(termos);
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

/**
 * Seleciona termos rotativos a partir de um cursor persistente (ou timestamp em segundos como fallback).
 */
export function selecionarTermosRotativos(
  termos: readonly string[],
  quantidade = 2,
  indiceInicial?: number,
): string[] {
  if (quantidade <= 0 || termos.length === 0) {
    return [];
  }

  if (quantidade >= termos.length) {
    return [...termos];
  }

  const base =
    typeof indiceInicial === 'number' && Number.isFinite(indiceInicial) && indiceInicial >= 0
      ? Math.floor(indiceInicial)
      : Math.floor(Date.now() / 1000);

  const inicio = base % termos.length;
  const selecionados: string[] = [];

  for (let i = 0; i < quantidade; i++) {
    selecionados.push(termos[(inicio + i) % termos.length]);
  }

  return selecionados;
}

/**
 * Seleciona 1 grupo ativo por execução (round-robin justo entre grupos)
 * e os próximos termos dentro desse grupo.
 */
export function selecionarGrupoETermosDaCaptura(
  gruposBusca: GrupoBusca[],
  termosPorCiclo: number,
  cicloAtual?: number,
): { grupo: GrupoBusca | null; termos: string[]; proximoCiclo: number } {
  const gruposAtivos = gruposBusca.filter((g) => g.ativo && g.termos.length > 0);
  if (gruposAtivos.length === 0) {
    return { grupo: null, termos: [], proximoCiclo: 0 };
  }

  const ciclo =
    typeof cicloAtual === 'number' && Number.isFinite(cicloAtual) && cicloAtual >= 0
      ? Math.floor(cicloAtual)
      : Math.floor(Date.now() / 1000);

  const grupoIndex = ciclo % gruposAtivos.length;
  const grupo = gruposAtivos[grupoIndex];
  const rodadaDoGrupo = Math.floor(ciclo / gruposAtivos.length);

  const termos = selecionarTermosRotativos(
    grupo.termos,
    termosPorCiclo,
    rodadaDoGrupo * termosPorCiclo,
  );

  return {
    grupo,
    termos,
    proximoCiclo: ciclo + 1,
  };
}

export async function registrarErroGemini(
  erro: string | null,
): Promise<void> {
  try {
    await supabaseAdmin
      .from('configuracoes_sistema')
      .update({ gemini_ultimo_erro: erro })
      .eq('id', 1);
  } catch {
    // Silencioso caso a migration 012 ainda não tenha sido executada
  }
}

export async function registrarExecucaoCaptura(
  proximoIndice: number,
  resumo: UltimaCapturaResumo,
): Promise<void> {
  try {
    await supabaseAdmin
      .from('configuracoes_sistema')
      .update({
        proximo_indice_busca: proximoIndice,
        ultima_captura_resumo: resumo,
      })
      .eq('id', 1);
  } catch {
    // Silencioso caso a migration 005 ainda não tenha sido executada
  }
}

/**
 * Lê as configurações dinâmicas do Supabase, com fallback seguro para os valores padrão.
 */
export async function obterConfiguracoesAtivas(): Promise<ConfiguracoesAtivas> {
  const fallback: ConfiguracoesAtivas = {
    gruposBusca: GRUPOS_BUSCA_PADRAO,
    regrasHorario: REGRAS_HORARIO_PADRAO,
    termosBusca: achatarTermosAtivos(GRUPOS_BUSCA_PADRAO),
    descontoMinimoPercentual: DESCONTO_MINIMO_PERCENTUAL,
    termosPorCiclo: 2,
    mensagensPorExecucao: 5,
    intervaloDisparoMinutos: 1,
    enviarComImagem: true,
    rodapeMensagem: '',
    capturaAtiva: true,
    enviosAtivos: true,
    precoMinimo: 0,
    precoMaximo: 0,
    palavrasProibidas: ['usado', 'reembalado', 'pelicula', 'capa protetora'],
    marketplacesAtivos: ['mercadolivre', 'shopee', 'amazon'],
    silencioAtivo: false,
    silencioInicio: 23,
    silencioFim: 7,
    antiSpamAtivo: true,
    delayMinSegundos: 4,
    delayMaxSegundos: 10,
    limiteHoraEnvios: 12,
    limiteDiarioEnvios: 80,
    diversidadeAtiva: true,
    cooldownProdutoHoras: 4,
    janelaSemRepetir: 8,
    geminiCopyAtiva: true,
    geminiInstrucaoExtra: '',
    geminiModelo: 'gemini-3.5-flash-lite',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    geminiKeyConfigurada: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiUltimoErro: null,
    proximoIndiceBusca: undefined,
    ultimaCapturaResumo: null,
    whatsappTargetJid: process.env.EVOLUTION_TARGET_JID?.trim() || null,
    origem: 'padrao',
  };

  try {
    const { data, error } = await supabaseAdmin
      .from('configuracoes_sistema')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return fallback;
    }

    const gruposDoBanco = normalizarGruposBusca(data.grupos_busca);
    const regrasHorarioDoBanco = normalizarRegrasHorario(data.regras_horario);
    const termosLegacy = Array.isArray(data.termos_busca)
      ? data.termos_busca.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [...TERMOS_BUSCA];

    const gruposBusca =
      gruposDoBanco.length > 0 ? gruposDoBanco : GRUPOS_BUSCA_PADRAO;
    const regrasHorario =
      regrasHorarioDoBanco.length > 0
        ? regrasHorarioDoBanco
        : REGRAS_HORARIO_PADRAO;

    const termosAtivosDosGrupos = achatarTermosAtivos(gruposBusca);
    const termosBusca =
      gruposDoBanco.length > 0
        ? termosAtivosDosGrupos
        : termosLegacy.length > 0
          ? termosLegacy
          : fallback.termosBusca;

    const desconto = Number(data.desconto_minimo_percentual);
    const porCiclo = Number(data.termos_por_ciclo);
    const msgsPorExecucao = Number(data.mensagens_por_execucao);
    const intervaloMin = Number(data.intervalo_disparo_minutos);
    const proximoIndice =
      data.proximo_indice_busca !== undefined && data.proximo_indice_busca !== null
        ? Number(data.proximo_indice_busca)
        : NaN;
    const ultimaCapturaResumo =
      data.ultima_captura_resumo && typeof data.ultima_captura_resumo === 'object'
        ? (data.ultima_captura_resumo as UltimaCapturaResumo)
        : null;

    return {
      gruposBusca,
      regrasHorario,
      termosBusca,
      descontoMinimoPercentual:
        Number.isFinite(desconto) && desconto >= 1 && desconto <= 95
          ? desconto
          : DESCONTO_MINIMO_PERCENTUAL,
      termosPorCiclo:
        Number.isFinite(porCiclo) && porCiclo >= 1 && porCiclo <= 10 ? porCiclo : 2,
      mensagensPorExecucao:
        Number.isFinite(msgsPorExecucao) && msgsPorExecucao >= 1 && msgsPorExecucao <= 15
          ? msgsPorExecucao
          : 5,
      intervaloDisparoMinutos:
        Number.isFinite(intervaloMin) && intervaloMin >= 0 && intervaloMin <= 60
          ? intervaloMin
          : 1,
      enviarComImagem:
        typeof data.enviar_com_imagem === 'boolean'
          ? data.enviar_com_imagem
          : true,
      rodapeMensagem:
        typeof data.rodape_mensagem === 'string'
          ? data.rodape_mensagem.trim()
          : '',
      capturaAtiva:
        typeof data.captura_ativa === 'boolean' ? data.captura_ativa : true,
      enviosAtivos:
        typeof data.envios_ativos === 'boolean' ? data.envios_ativos : true,
      precoMinimo:
        Number.isFinite(Number(data.preco_minimo)) && Number(data.preco_minimo) >= 0
          ? Number(data.preco_minimo)
          : 0,
      precoMaximo:
        Number.isFinite(Number(data.preco_maximo)) && Number(data.preco_maximo) >= 0
          ? Number(data.preco_maximo)
          : 0,
      palavrasProibidas: Array.isArray(data.palavras_proibidas)
        ? data.palavras_proibidas
            .map((p: unknown) => String(p).trim().toLowerCase())
            .filter(Boolean)
        : fallback.palavrasProibidas,
      marketplacesAtivos: Array.isArray(data.marketplaces_ativos)
        ? (data.marketplaces_ativos.filter((m: unknown) =>
            (MARKETPLACES_VALIDOS as readonly string[]).includes(String(m)),
          ) as Marketplace[])
        : fallback.marketplacesAtivos,
      silencioAtivo:
        typeof data.silencio_ativo === 'boolean' ? data.silencio_ativo : false,
      silencioInicio:
        Number.isInteger(Number(data.silencio_inicio)) &&
        Number(data.silencio_inicio) >= 0 &&
        Number(data.silencio_inicio) <= 23
          ? Number(data.silencio_inicio)
          : 23,
      silencioFim:
        Number.isInteger(Number(data.silencio_fim)) &&
        Number(data.silencio_fim) >= 0 &&
        Number(data.silencio_fim) <= 23
          ? Number(data.silencio_fim)
          : 7,
      antiSpamAtivo:
        typeof data.antispam_ativo === 'boolean' ? data.antispam_ativo : true,
      delayMinSegundos:
        Number.isInteger(Number(data.delay_min_segundos)) &&
        Number(data.delay_min_segundos) >= 1 &&
        Number(data.delay_min_segundos) <= 30
          ? Number(data.delay_min_segundos)
          : 4,
      delayMaxSegundos:
        Number.isInteger(Number(data.delay_max_segundos)) &&
        Number(data.delay_max_segundos) >= 2 &&
        Number(data.delay_max_segundos) <= 45
          ? Number(data.delay_max_segundos)
          : 10,
      limiteHoraEnvios:
        Number.isInteger(Number(data.limite_hora_envios)) &&
        Number(data.limite_hora_envios) >= 0 &&
        Number(data.limite_hora_envios) <= 120
          ? Number(data.limite_hora_envios)
          : 12,
      limiteDiarioEnvios:
        Number.isInteger(Number(data.limite_diario_envios)) &&
        Number(data.limite_diario_envios) >= 0 &&
        Number(data.limite_diario_envios) <= 500
          ? Number(data.limite_diario_envios)
          : 80,
      diversidadeAtiva:
        typeof data.diversidade_ativa === 'boolean'
          ? data.diversidade_ativa
          : true,
      cooldownProdutoHoras:
        Number.isInteger(Number(data.cooldown_produto_horas)) &&
        Number(data.cooldown_produto_horas) >= 0 &&
        Number(data.cooldown_produto_horas) <= 72
          ? Number(data.cooldown_produto_horas)
          : 4,
      janelaSemRepetir:
        Number.isInteger(Number(data.janela_sem_repetir)) &&
        Number(data.janela_sem_repetir) >= 0 &&
        Number(data.janela_sem_repetir) <= 40
          ? Number(data.janela_sem_repetir)
          : 8,
      geminiCopyAtiva:
        typeof data.gemini_copy_ativa === 'boolean'
          ? data.gemini_copy_ativa
          : true,
      geminiInstrucaoExtra:
        typeof data.gemini_instrucao_extra === 'string'
          ? data.gemini_instrucao_extra.trim()
          : '',
      geminiModelo:
        typeof data.gemini_modelo === 'string' && data.gemini_modelo.trim()
          ? data.gemini_modelo.trim()
          : 'gemini-3.5-flash-lite',
      geminiApiKey:
        typeof data.gemini_api_key === 'string' && data.gemini_api_key.trim()
          ? data.gemini_api_key.trim()
          : process.env.GEMINI_API_KEY?.trim() || null,
      geminiKeyConfigurada: Boolean(
        (typeof data.gemini_api_key === 'string' &&
          data.gemini_api_key.trim()) ||
          process.env.GEMINI_API_KEY?.trim(),
      ),
      geminiUltimoErro:
        typeof data.gemini_ultimo_erro === 'string' &&
        data.gemini_ultimo_erro.trim()
          ? data.gemini_ultimo_erro.trim()
          : null,
      proximoIndiceBusca:
        Number.isFinite(proximoIndice) && proximoIndice >= 0
          ? proximoIndice
          : undefined,
      ultimaCapturaResumo,
      whatsappTargetJid:
        typeof data.whatsapp_target_jid === 'string' &&
        data.whatsapp_target_jid.trim()
          ? data.whatsapp_target_jid.trim()
          : process.env.EVOLUTION_TARGET_JID?.trim() || null,
      origem: 'supabase',
    };
  } catch {
    return fallback;
  }
}

export { selecionarTermosDoCiclo };
