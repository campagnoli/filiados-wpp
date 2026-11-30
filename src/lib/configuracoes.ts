import {
  DESCONTO_MINIMO_PERCENTUAL,
  TERMOS_BUSCA,
  selecionarTermosDoCiclo,
} from '@/config/buscas';
import { supabaseAdmin } from '@/lib/supabase';

export interface ConfiguracoesAtivas {
  termosBusca: string[];
  descontoMinimoPercentual: number;
  termosPorCiclo: number;
  mensagensPorExecucao: number;
  intervaloDisparoMinutos: number;
  origem: 'supabase' | 'padrao';
}

/**
 * Seleciona termos rotativos a partir de uma lista configurável com base no minuto atual.
 */
export function selecionarTermosRotativos(
  termos: readonly string[],
  quantidade = 2,
): string[] {
  if (quantidade <= 0 || termos.length === 0) {
    return [];
  }

  if (quantidade >= termos.length) {
    return [...termos];
  }

  const minutoAtual = new Date().getMinutes();
  const inicio = (minutoAtual * quantidade) % termos.length;
  const selecionados: string[] = [];

  for (let i = 0; i < quantidade; i++) {
    selecionados.push(termos[(inicio + i) % termos.length]);
  }

  return selecionados;
}

/**
 * Lê as configurações dinâmicas do Supabase, com fallback seguro para src/config/buscas.ts
 * caso a migration 002_configuracoes.sql ainda não tenha sido executada.
 */
export async function obterConfiguracoesAtivas(): Promise<ConfiguracoesAtivas> {
  try {
    const { data, error } = await supabaseAdmin
      .from('configuracoes_sistema')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      return {
        termosBusca: [...TERMOS_BUSCA],
        descontoMinimoPercentual: DESCONTO_MINIMO_PERCENTUAL,
        termosPorCiclo: 2,
        mensagensPorExecucao: 5,
        intervaloDisparoMinutos: 1,
        origem: 'padrao',
      };
    }

    const termos = Array.isArray(data.termos_busca)
      ? data.termos_busca.map((t: unknown) => String(t).trim()).filter(Boolean)
      : [...TERMOS_BUSCA];

    const desconto = Number(data.desconto_minimo_percentual);
    const porCiclo = Number(data.termos_por_ciclo);
    const msgsPorExecucao = Number(data.mensagens_por_execucao);
    const intervaloMin = Number(data.intervalo_disparo_minutos);

    return {
      termosBusca: termos.length > 0 ? termos : [...TERMOS_BUSCA],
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
      origem: 'supabase',
    };
  } catch {
    return {
      termosBusca: [...TERMOS_BUSCA],
      descontoMinimoPercentual: DESCONTO_MINIMO_PERCENTUAL,
      termosPorCiclo: 2,
      mensagensPorExecucao: 5,
      intervaloDisparoMinutos: 1,
      origem: 'padrao',
    };
  }
}

export { selecionarTermosDoCiclo };
