import { getSql } from '@/lib/db';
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

  const sql = getSql();

  const consultas = Array.from(porMarketplace.entries()).map(
    async ([marketplace, itemIds]) => {
      try {
        const data = await sql<HistoricoOfertaRow[]>`
          SELECT *
          FROM public.historico_ofertas
          WHERE marketplace = ${marketplace}
            AND item_id = ANY(${itemIds})
        `;

        for (const row of data) {
          existentes.set(`${row.marketplace}:${row.item_id}`, row);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(
          `Erro ao consultar historico_ofertas (${marketplace}): ${message}`,
        );
      }
    },
  );

  await Promise.all(consultas);
  return existentes;
}

/**
 * Compara as ofertas capturadas com o histórico no PostgreSQL, atualiza os preços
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

  const sql = getSql();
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
      let inseridoId: number | null = null;
      try {
        const [inserido] = await sql<{ id: number }[]>`
          INSERT INTO public.historico_ofertas (
            marketplace,
            item_id,
            titulo,
            url_original,
            url_afiliado,
            imagem_url,
            preco_anterior,
            ultimo_preco,
            menor_preco_historico,
            percentual_desconto,
            atualizado_em
          ) VALUES (
            ${oferta.marketplace},
            ${oferta.item_id},
            ${oferta.titulo},
            ${oferta.url_original},
            ${oferta.url_afiliado},
            ${oferta.imagem_url},
            ${oferta.preco_anterior},
            ${oferta.preco_atual},
            ${oferta.preco_atual},
            ${oferta.percentual_desconto},
            ${agoraIso}
          )
          RETURNING id
        `;
        inseridoId = inserido?.id ?? null;
      } catch (erroInsert) {
        const msg =
          erroInsert instanceof Error ? erroInsert.message : String(erroInsert);
        console.warn(`[Deduplicador] Falha ao inserir ${chave}: ${msg}`);
        continue;
      }

      if (!inseridoId) {
        console.warn(`[Deduplicador] Falha ao inserir ${chave}: sem retorno`);
        continue;
      }

      novas += 1;
      filaParaInserir.push({
        oferta_id: inseridoId,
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

    try {
      await sql`
        UPDATE public.historico_ofertas
        SET titulo = ${oferta.titulo},
            url_original = ${oferta.url_original},
            url_afiliado = ${oferta.url_afiliado},
            imagem_url = ${oferta.imagem_url},
            preco_anterior = ${caiuPreco ? ultimoPreco : oferta.preco_anterior},
            ultimo_preco = ${oferta.preco_atual},
            menor_preco_historico = ${ehMenorHistorico ? oferta.preco_atual : menorHistorico},
            percentual_desconto = ${oferta.percentual_desconto},
            atualizado_em = ${agoraIso}
        WHERE id = ${registro.id}
      `;
    } catch (erroUpdate) {
      const msg =
        erroUpdate instanceof Error ? erroUpdate.message : String(erroUpdate);
      console.warn(`[Deduplicador] Falha ao atualizar ${chave}: ${msg}`);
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
    try {
      await sql`
        INSERT INTO public.fila_disparos ${sql(
          filaParaInserir,
          'oferta_id',
          'mensagem_formatada',
          'imagem_url',
          'status',
        )}
      `;
      enfileiradas = filaParaInserir.length;
    } catch (erroFila) {
      const msg =
        erroFila instanceof Error ? erroFila.message : String(erroFila);
      throw new Error(`Erro ao enfileirar disparos: ${msg}`);
    }
  }

  return {
    analisadas: ofertas.length,
    novas,
    quedasDePreco,
    ignoradas,
    enfileiradas,
  };
}
