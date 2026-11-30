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

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q')?.trim();
    const mp = searchParams.get('marketplace');

    let query = supabaseAdmin
      .from('historico_ofertas')
      .select('*')
      .order('atualizado_em', { ascending: false })
      .limit(50);

    if (mp && (MARKETPLACES_VALIDOS as readonly string[]).includes(mp)) {
      query = query.eq('marketplace', mp);
    }

    if (q) {
      query = query.ilike('titulo', `%${q}%`);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ itens: data ?? [] });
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
