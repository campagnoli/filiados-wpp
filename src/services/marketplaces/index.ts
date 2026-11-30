import { DESCONTO_MINIMO_PERCENTUAL } from '@/config/buscas';
import { capturarAmazon } from '@/services/marketplaces/amazon';
import { capturarMercadoLivre } from '@/services/marketplaces/mercadolivre';
import { capturarShopee } from '@/services/marketplaces/shopee';
import type { Marketplace, OfertaCapturada } from '@/types/ofertas';

export interface OpcoesCaptura {
  marketplacesAtivos?: Marketplace[];
  precoMinimo?: number;
  precoMaximo?: number;
  palavrasProibidas?: string[];
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Executa os conectores habilitados em paralelo para os termos informados,
 * aplica filtros de preço/palavras proibidas e remove duplicatas.
 */
export async function capturarTodasOfertas(
  termos: string[],
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
  opcoes: OpcoesCaptura = {},
): Promise<OfertaCapturada[]> {
  const termosLimpos = termos.map((t) => t.trim()).filter(Boolean);
  if (termosLimpos.length === 0) {
    return [];
  }

  const ativos =
    opcoes.marketplacesAtivos && opcoes.marketplacesAtivos.length > 0
      ? opcoes.marketplacesAtivos
      : (['mercadolivre', 'shopee', 'amazon'] as Marketplace[]);

  const tarefas = termosLimpos.flatMap((termo) => {
    const chamadas: Promise<OfertaCapturada[]>[] = [];
    if (ativos.includes('mercadolivre')) {
      chamadas.push(capturarMercadoLivre(termo, descontoMinimo));
    }
    if (ativos.includes('shopee')) {
      chamadas.push(capturarShopee(termo, descontoMinimo));
    }
    if (ativos.includes('amazon')) {
      chamadas.push(capturarAmazon(termo, descontoMinimo));
    }
    return chamadas;
  });

  const resultados = await Promise.allSettled(tarefas);
  const ofertasUnicas = new Map<string, OfertaCapturada>();

  const precoMin = opcoes.precoMinimo && opcoes.precoMinimo > 0 ? opcoes.precoMinimo : 0;
  const precoMax = opcoes.precoMaximo && opcoes.precoMaximo > 0 ? opcoes.precoMaximo : 0;
  const proibidas = (opcoes.palavrasProibidas ?? [])
    .map((p) => normalizar(p.trim()))
    .filter(Boolean);

  for (const resultado of resultados) {
    if (resultado.status !== 'fulfilled') {
      continue;
    }

    for (const oferta of resultado.value) {
      if (precoMin > 0 && oferta.preco_atual < precoMin) continue;
      if (precoMax > 0 && oferta.preco_atual > precoMax) continue;

      if (proibidas.length > 0) {
        const tituloNorm = normalizar(oferta.titulo);
        if (proibidas.some((p) => tituloNorm.includes(p))) continue;
      }

      const chave = `${oferta.marketplace}:${oferta.item_id}`;
      if (!ofertasUnicas.has(chave)) {
        ofertasUnicas.set(chave, oferta);
      }
    }
  }

  return Array.from(ofertasUnicas.values());
}
