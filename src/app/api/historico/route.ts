import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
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

    // 1. Busca o mapa de último envio por oferta_id (do último enviado até o primeiro enviado)
    const { data: enviosData } = await supabaseAdmin
      .from('fila_disparos')
      .select('oferta_id, enviado_em')
      .eq('status', 'enviado')
      .not('enviado_em', 'is', null)
      .order('enviado_em', { ascending: false })
      .limit(1000);

    const ultimoEnvioPorOferta = new Map<number, string>();
    for (const row of enviosData ?? []) {
      const ofertaId = Number(row.oferta_id);
      const enviadoEm = row.enviado_em as string | null;
      if (ofertaId && enviadoEm && !ultimoEnvioPorOferta.has(ofertaId)) {
        ultimoEnvioPorOferta.set(ofertaId, enviadoEm);
      }
    }

    // 2. Busca as ofertas do histórico aplicando filtros de título e marketplace
    // Carrega em blocos de até 1000 (até 2000 registros) para ordenar com precisão
    // do último enviado até o primeiro enviado, seguido pelos demais mais recentes.
    const montarQuery = (from: number, to: number) => {
      let query = supabaseAdmin
        .from('historico_ofertas')
        .select('*', { count: 'exact' })
        .order('atualizado_em', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);

      if (mp && (MARKETPLACES_VALIDOS as readonly string[]).includes(mp)) {
        query = query.eq('marketplace', mp);
      }
      if (q) {
        query = query.ilike('titulo', `%${q}%`);
      }
      return query;
    };

    const primeiroBloco = await montarQuery(0, 999);
    if (primeiroBloco.error) {
      return NextResponse.json(
        { error: primeiroBloco.error.message },
        { status: 500 },
      );
    }

    const total = primeiroBloco.count ?? (primeiroBloco.data?.length ?? 0);
    let todos = (primeiroBloco.data ?? []) as HistoricoOfertaRow[];

    if (total > 1000) {
      const segundoBloco = await montarQuery(1000, 1999);
      if (!segundoBloco.error && segundoBloco.data) {
        todos = todos.concat(segundoBloco.data as HistoricoOfertaRow[]);
      }
    }

    // 3. Anexa ultimo_envio_em e ordena: último enviado -> primeiro enviado, depois capturados não enviados
    const enriquecidos: HistoricoComEnvioRow[] = todos.map((item) => ({
      ...item,
      ultimo_envio_em: ultimoEnvioPorOferta.get(item.id) ?? null,
    }));

    enriquecidos.sort((a, b) => {
      if (a.ultimo_envio_em && b.ultimo_envio_em) {
        return (
          new Date(b.ultimo_envio_em).getTime() -
          new Date(a.ultimo_envio_em).getTime()
        );
      }
      if (a.ultimo_envio_em && !b.ultimo_envio_em) return -1;
      if (!a.ultimo_envio_em && b.ultimo_envio_em) return 1;
      return (
        new Date(b.atualizado_em).getTime() - new Date(a.atualizado_em).getTime()
      );
    });

    const totalFiltrado = enriquecidos.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltrado / pageSize));
    const paginaSegura = Math.min(page, totalPages);
    const inicio = (paginaSegura - 1) * pageSize;
    const itensPagina = enriquecidos.slice(inicio, inicio + pageSize);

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

    const { data: oferta, error: erroBusca } = await supabaseAdmin
      .from('historico_ofertas')
      .select('*')
      .eq('id', ofertaId)
      .single();

    if (erroBusca || !oferta) {
      return NextResponse.json(
        { error: 'Oferta não encontrada no histórico.' },
        { status: 404 },
      );
    }

    const row = oferta as HistoricoOfertaRow;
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

    const { error: erroInsert } = await supabaseAdmin.from('fila_disparos').insert({
      oferta_id: row.id,
      mensagem_formatada: mensagem,
      imagem_url: row.imagem_url,
      status: 'pendente',
    });

    if (erroInsert) {
      return NextResponse.json({ error: erroInsert.message }, { status: 500 });
    }

    return NextResponse.json({ status: 'ok', ofertaId: row.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
