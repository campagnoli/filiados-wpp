import { supabaseAdmin } from '@/lib/supabase';
import { formatarMensagemOferta } from '@/services/formatador';
import type {
  HistoricoOfertaRow,
  Marketplace,
  OfertaCapturada,
} from '@/types/ofertas';

export interface ResumoDeduplicacao {
  analisadas: number;
  novas: number;
  quedasDePreco: number;
  ignoradas: number;
  enfileiradas: number;
}

interface NovaEntradaFila {
  oferta_id: number;
  mensagem_formatada: string;
  imagem_url: string | null;
  status: 'pendente';
}

async function buscarHistoricoExistente(
  ofertas: OfertaCapturada[],
): Promise<Map<string, HistoricoOfertaRow>> {
  const porMarketplace = new Map<Marketplace, string[]>();

  for (const oferta of ofertas) {
    const lista = porMarketplace.get(oferta.marketplace) ?? [];
    lista.push(oferta.item_id);
    porMarketplace.set(oferta.marketplace, lista);
  }

  const existentes = new Map<string, HistoricoOfertaRow>();

  const consultas = Array.from(porMarketplace.entries()).map(
    async ([marketplace, itemIds]) => {
      const { data, error } = await supabaseAdmin
        .from('historico_ofertas')
        .select('*')
        .eq('marketplace', marketplace)
        .in('item_id', itemIds);

      if (error) {
        throw new Error(
          `Erro ao consultar historico_ofertas (${marketplace}): ${error.message}`,
        );
      }

      for (const row of (data ?? []) as HistoricoOfertaRow[]) {
        existentes.set(`${row.marketplace}:${row.item_id}`, row);
      }
    },
  );

  await Promise.all(consultas);
  return existentes;
}

/**
 * Compara as ofertas capturadas com o histórico no Supabase, atualiza os preços
 * e enfileira apenas ofertas inéditas ou com queda real de preço.
 */
export async function processarEDeduplicarOfertas(
  ofertas: OfertaCapturada[],
): Promise<ResumoDeduplicacao> {
  if (ofertas.length === 0) {
    return {
      analisadas: 0,
      novas: 0,
      quedasDePreco: 0,
      ignoradas: 0,
      enfileiradas: 0,
    };
  }

  const existentes = await buscarHistoricoExistente(ofertas);
  const filaParaInserir: NovaEntradaFila[] = [];
  const agoraIso = new Date().toISOString();

  let novas = 0;
  let quedasDePreco = 0;
  let ignoradas = 0;

  for (const oferta of ofertas) {
    const chave = `${oferta.marketplace}:${oferta.item_id}`;
    const registro = existentes.get(chave);

    if (!registro) {
      const { data: inserido, error: erroInsert } = await supabaseAdmin
        .from('historico_ofertas')
        .insert({
          marketplace: oferta.marketplace,
          item_id: oferta.item_id,
          titulo: oferta.titulo,
          url_original: oferta.url_original,
          url_afiliado: oferta.url_afiliado,
          imagem_url: oferta.imagem_url,
          preco_anterior: oferta.preco_anterior,
          ultimo_preco: oferta.preco_atual,
          menor_preco_historico: oferta.preco_atual,
          percentual_desconto: oferta.percentual_desconto,
          atualizado_em: agoraIso,
        })
        .select('id')
        .single();

      if (erroInsert || !inserido) {
        console.warn(
          `[Deduplicador] Falha ao inserir ${chave}: ${erroInsert?.message ?? 'sem retorno'}`,
        );
        continue;
      }

      novas += 1;
      filaParaInserir.push({
        oferta_id: inserido.id as number,
        mensagem_formatada: formatarMensagemOferta(oferta),
        imagem_url: oferta.imagem_url,
        status: 'pendente',
      });
      continue;
    }

    const ultimoPreco = Number(registro.ultimo_preco);
    const menorHistorico = Number(registro.menor_preco_historico);
    const diferencaReais = ultimoPreco - oferta.preco_atual;
    const quedaPercentual =
      ultimoPreco > 0 ? (diferencaReais / ultimoPreco) * 100 : 0;
    // Só considera queda real digna de novo disparo se cair ao menos 5% ou R$ 3,00
    const caiuPreco =
      oferta.preco_atual < ultimoPreco &&
      (quedaPercentual >= 5 || diferencaReais >= 3);
    const ehMenorHistorico = oferta.preco_atual < menorHistorico;

    const { error: erroUpdate } = await supabaseAdmin
      .from('historico_ofertas')
      .update({
        titulo: oferta.titulo,
        url_original: oferta.url_original,
        url_afiliado: oferta.url_afiliado,
        imagem_url: oferta.imagem_url,
        preco_anterior: caiuPreco ? ultimoPreco : oferta.preco_anterior,
        ultimo_preco: oferta.preco_atual,
        menor_preco_historico: ehMenorHistorico ? oferta.preco_atual : menorHistorico,
        percentual_desconto: oferta.percentual_desconto,
        atualizado_em: agoraIso,
      })
      .eq('id', registro.id);

    if (erroUpdate) {
      console.warn(
        `[Deduplicador] Falha ao atualizar ${chave}: ${erroUpdate.message}`,
      );
      continue;
    }

    if (caiuPreco) {
      quedasDePreco += 1;
      filaParaInserir.push({
        oferta_id: registro.id,
        mensagem_formatada: formatarMensagemOferta(oferta, {
          ehMenorHistorico,
          quedaDePreco: true,
          precoAnteriorHistorico: ultimoPreco,
        }),
        imagem_url: oferta.imagem_url,
        status: 'pendente',
      });
    } else {
      ignoradas += 1;
    }
  }

  let enfileiradas = 0;
  if (filaParaInserir.length > 0) {
    const { error: erroFila } = await supabaseAdmin
      .from('fila_disparos')
      .insert(filaParaInserir);

    if (erroFila) {
      throw new Error(`Erro ao enfileirar disparos: ${erroFila.message}`);
    }
    enfileiradas = filaParaInserir.length;
  }

  return {
    analisadas: ofertas.length,
    novas,
    quedasDePreco,
    ignoradas,
    enfileiradas,
  };
}
