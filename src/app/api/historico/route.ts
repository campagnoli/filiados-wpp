import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { formatarMensagemOferta } from '@/services/formatador';
import type { HistoricoOfertaRow, Marketplace } from '@/types/ofertas';

const MARKETPLACES_VALIDOS: readonly Marketplace[] = [
  'mercadolivre',
  'shopee',
  'amazon',
];

export interface HistoricoComEnvioRow extends HistoricoOfertaRow {
  ultimo_envio_em: string | null;
}

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q')?.trim();
    const mp = searchParams.get('marketplace');
    const pageRaw = Number(searchParams.get('page'));
    const pageSizeRaw = Number(searchParams.get('pageSize'));

    const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const pageSize =
      Number.isInteger(pageSizeRaw) && pageSizeRaw >= 5 && pageSizeRaw <= 100
        ? pageSizeRaw
        : 20;

    const sql = getSql();
    const mpValido =
      mp && (MARKETPLACES_VALIDOS as readonly string[]).includes(mp)
        ? mp
        : null;
    const qPattern = q ? `%${q}%` : null;

    // 1. Busca o total filtrado e a página ordenada por último envio DESC NULLS LAST, atualizado_em DESC
    const [[countRow], itensPagina] = await Promise.all([
      sql<{ total: number }[]>`
        SELECT COUNT(*) AS total
        FROM public.historico_ofertas h
        WHERE (${mpValido}::text IS NULL OR h.marketplace = ${mpValido})
          AND (${qPattern}::text IS NULL OR h.titulo ILIKE ${qPattern})
      `,
      sql<HistoricoComEnvioRow[]>`
        WITH ultimos_envios AS (
          SELECT oferta_id, MAX(enviado_em) AS ultimo_envio_em
          FROM public.fila_disparos
          WHERE status = 'enviado' AND enviado_em IS NOT NULL
          GROUP BY oferta_id
        )
        SELECT
          h.*,
          u.ultimo_envio_em
        FROM public.historico_ofertas h
        LEFT JOIN ultimos_envios u ON u.oferta_id = h.id
        WHERE (${mpValido}::text IS NULL OR h.marketplace = ${mpValido})
          AND (${qPattern}::text IS NULL OR h.titulo ILIKE ${qPattern})
        ORDER BY u.ultimo_envio_em DESC NULLS LAST, h.atualizado_em DESC, h.id DESC
        LIMIT ${pageSize}
        OFFSET ${(page - 1) * pageSize}
      `,
    ]);

    const totalFiltrado = countRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalFiltrado / pageSize));
    const paginaSegura = Math.min(page, totalPages);

    return NextResponse.json({
      itens: itensPagina,
      total: totalFiltrado,
      page: paginaSegura,
      pageSize,
      totalPages,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { ofertaId?: number };
    const ofertaId = Number(body.ofertaId);

    if (!Number.isInteger(ofertaId) || ofertaId <= 0) {
      return NextResponse.json({ error: 'ofertaId inválido.' }, { status: 400 });
    }

    const sql = getSql();
    const [row] = await sql<HistoricoOfertaRow[]>`
      SELECT *
      FROM public.historico_ofertas
      WHERE id = ${ofertaId}
      LIMIT 1
    `;

    if (!row) {
      return NextResponse.json(
        { error: 'Oferta não encontrada no histórico.' },
        { status: 404 },
      );
    }

    const mensagem = formatarMensagemOferta({
      marketplace: row.marketplace,
      item_id: row.item_id,
      titulo: row.titulo,
      url_original: row.url_original,
      url_afiliado: row.url_afiliado,
      imagem_url: row.imagem_url,
      preco_anterior: row.preco_anterior ? Number(row.preco_anterior) : null,
      preco_atual: Number(row.ultimo_preco),
      percentual_desconto: row.percentual_desconto,
    });

    await sql`
      INSERT INTO public.fila_disparos (
        oferta_id,
        mensagem_formatada,
        imagem_url,
        status
      ) VALUES (
        ${row.id},
        ${mensagem},
        ${row.imagem_url},
        'pendente'
      )
    `;

    return NextResponse.json({ status: 'ok', ofertaId: row.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
