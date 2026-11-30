import { DESCONTO_MINIMO_PERCENTUAL } from '@/config/buscas';
import { capturarAmazon } from '@/services/marketplaces/amazon';
import { capturarMercadoLivre } from '@/services/marketplaces/mercadolivre';
import { capturarShopee } from '@/services/marketplaces/shopee';
import type { OfertaCapturada } from '@/types/ofertas';

/**
 * Executa os três conectores em paralelo para os termos informados,
 * consolida os resultados e remove duplicatas pelo par `${marketplace}:${item_id}`.
 */
export async function capturarTodasOfertas(
  termos: string[],
  descontoMinimo = DESCONTO_MINIMO_PERCENTUAL,
): Promise<OfertaCapturada[]> {
  const termosLimpos = termos.map((t) => t.trim()).filter(Boolean);
  if (termosLimpos.length === 0) {
    return [];
  }

  const tarefas = termosLimpos.flatMap((termo) => [
    capturarMercadoLivre(termo, descontoMinimo),
    capturarShopee(termo, descontoMinimo),
    capturarAmazon(termo, descontoMinimo),
  ]);

  const resultados = await Promise.allSettled(tarefas);
  const ofertasUnicas = new Map<string, OfertaCapturada>();

  for (const resultado of resultados) {
    if (resultado.status !== 'fulfilled') {
      continue;
    }

    for (const oferta of resultado.value) {
      const chave = `${oferta.marketplace}:${oferta.item_id}`;
      if (!ofertasUnicas.has(chave)) {
        ofertasUnicas.set(chave, oferta);
      }
    }
  }

  return Array.from(ofertasUnicas.values());
}
