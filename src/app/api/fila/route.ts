import { NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase';
import type { StatusDisparo } from '@/types/ofertas';

const STATUS_VALIDOS: readonly StatusDisparo[] = ['pendente', 'enviado', 'erro'];

function isStatusValido(valor: string | null): valor is StatusDisparo {
  return valor !== null && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');

    let query = supabaseAdmin
      .from('fila_disparos')
      .select(
        'id, oferta_id, mensagem_formatada, imagem_url, status, tentativas, erro_log, criado_em, enviado_em, historico_ofertas(titulo, marketplace, ultimo_preco, percentual_desconto)',
      )
      .order('criado_em', { ascending: false })
      .limit(60);

    if (isStatusValido(statusParam)) {
      query = query.eq('status', statusParam);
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

export async function DELETE(request: Request) {
  if (!isCronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    const statusParam = searchParams.get('status');

    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
      }

      const { error } = await supabaseAdmin
        .from('fila_disparos')
        .delete()
        .eq('id', id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ status: 'ok', removidoId: id });
    }

    if (isStatusValido(statusParam)) {
      const { error } = await supabaseAdmin
        .from('fila_disparos')
        .delete()
        .eq('status', statusParam);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ status: 'ok', limpoStatus: statusParam });
    }

    return NextResponse.json(
      { error: 'Informe ?id=<numero> ou ?status=pendente|enviado|erro.' },
      { status: 400 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
