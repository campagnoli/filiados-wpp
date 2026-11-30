import {
  DESCONTO_MINIMO_PERCENTUAL,
  TERMOS_BUSCA,
  selecionarTermosDoCiclo,
} from '@/config/buscas';
import { supabaseAdmin } from '@/lib/supabase';

export interface GrupoBusca {
  id: string;
  nome: string;
  ativo: boolean;
  termos: string[];
}

export const GRUPOS_BUSCA_PADRAO: GrupoBusca[] = [
  {
    id: 'coisas-para-casa',
    nome: 'Coisas para casa',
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
    nome: 'Coisas para pets',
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
  termos: string[];
  analisadas: number;
  novas: number;
  quedasDePreco: number;
  ignoradas: number;
  enfileiradas: number;
}

export interface ConfiguracoesAtivas {
  gruposBusca: GrupoBusca[];
  termosBusca: string[];
  descontoMinimoPercentual: number;
  termosPorCiclo: number;
  mensagensPorExecucao: number;
  intervaloDisparoMinutos: number;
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

export function achatarTermosAtivos(grupos: GrupoBusca[]): string[] {
  const termos = new Set<string>();
  for (const grupo of grupos) {
    if (!grupo.ativo) continue;
    for (const termo of grupo.termos) {
      const limpo = termo.trim();
      if (limpo) termos.add(limpo);
    }
  }
  return Array.from(termos);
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
    termosBusca: achatarTermosAtivos(GRUPOS_BUSCA_PADRAO),
    descontoMinimoPercentual: DESCONTO_MINIMO_PERCENTUAL,
    termosPorCiclo: 2,
    mensagensPorExecucao: 5,
    intervaloDisparoMinutos: 1,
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
    const termosLegacy = Array.isArray(data.termos_busca)
      ? data.termos_busca.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [...TERMOS_BUSCA];

    const gruposBusca =
      gruposDoBanco.length > 0 ? gruposDoBanco : GRUPOS_BUSCA_PADRAO;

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
