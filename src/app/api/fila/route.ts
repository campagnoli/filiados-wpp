import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { formatarMensagemOferta } from '@/services/formatador';
import {
  detectarMarketplacePorUrl,
  extrairDadosDeLinkProduto,
  validarUrlProduto,
} from '@/services/ofertas/extrairProdutoLink';
import type { Marketplace, StatusDisparo } from '@/types/ofertas';

const STATUS_VALIDOS: readonly StatusDisparo[] = ['pendente', 'enviado', 'erro'];
const MARKETPLACES_VALIDOS: readonly Marketplace[] = [
  'mercadolivre',
  'shopee',
  'amazon',
];

function isStatusValido(valor: string | null): valor is StatusDisparo {
  return valor !== null && (STATUS_VALIDOS as readonly string[]).includes(valor);
}

function isMarketplaceValido(valor: unknown): valor is Marketplace {
  return (
    typeof valor === 'string' &&
    (MARKETPLACES_VALIDOS as readonly string[]).includes(valor)
  );
}

function isDataIsoValida(valor: string | null): valor is string {
  return valor !== null && /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

export async function GET(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');
    const dataInicioParam = searchParams.get('dataInicio');
    const dataFimParam = searchParams.get('dataFim');
    const limitParam = Number(searchParams.get('limit'));
    const limit =
      Number.isInteger(limitParam) && limitParam >= 1 && limitParam <= 1000
        ? limitParam
        : 1000;

    const sql = getSql();
    const statusFiltro = isStatusValido(statusParam) ? statusParam : null;
    const dataInicioIso = isDataIsoValida(dataInicioParam)
      ? `${dataInicioParam}T00:00:00-03:00`
      : null;
    const dataFimIso = isDataIsoValida(dataFimParam)
      ? `${dataFimParam}T23:59:59.999-03:00`
      : null;

    const [itens, [countRow]] = await Promise.all([
      sql`
        SELECT
          f.id,
          f.oferta_id,
          f.grupo_id,
          f.mensagem_formatada,
          f.imagem_url,
          f.status,
          f.tentativas,
          f.erro_log,
          f.criado_em,
          f.enviado_em,
          CASE
            WHEN h.id IS NOT NULL THEN json_build_object(
              'titulo', h.titulo,
              'marketplace', h.marketplace,
              'preco_anterior', h.preco_anterior,
              'ultimo_preco', h.ultimo_preco,
              'menor_preco_historico', h.menor_preco_historico,
              'percentual_desconto', h.percentual_desconto,
              'item_id', h.item_id,
              'url_afiliado', h.url_afiliado
            )
            ELSE NULL
          END AS historico_ofertas
        FROM public.fila_disparos f
        LEFT JOIN public.historico_ofertas h ON h.id = f.oferta_id
        WHERE (${statusFiltro}::text IS NULL OR f.status = ${statusFiltro})
          AND (${dataInicioIso}::timestamptz IS NULL OR f.criado_em >= ${dataInicioIso}::timestamptz)
          AND (${dataFimIso}::timestamptz IS NULL OR f.criado_em <= ${dataFimIso}::timestamptz)
        ORDER BY f.criado_em DESC, f.id DESC
        LIMIT ${limit}
      `,
      sql<{ total: number }[]>`
        SELECT COUNT(*) AS total
        FROM public.fila_disparos f
        WHERE (${statusFiltro}::text IS NULL OR f.status = ${statusFiltro})
          AND (${dataInicioIso}::timestamptz IS NULL OR f.criado_em >= ${dataInicioIso}::timestamptz)
          AND (${dataFimIso}::timestamptz IS NULL OR f.criado_em <= ${dataFimIso}::timestamptz)
      `,
    ]);

    return NextResponse.json({
      itens,
      total: countRow?.total ?? itens.length,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface NovoItemManualBody {
  url?: string;
  url_afiliado?: string;
  marketplace?: string;
  item_id?: string;
  titulo?: string;
  preco_atual?: number | string;
  preco_anterior?: number | string | null;
  imagem_url?: string | null;
  cupom?: string | null;
  observacao?: string | null;
  mensagem_customizada?: string | null;
}

function parsePrecoInput(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor > 0 ? Number(valor.toFixed(2)) : null;
  }
  if (typeof valor === 'string') {
    const limpo = valor.replace(/[^\d.,]/g, '').trim();
    if (!limpo) return null;
    const normalizado =
      limpo.includes(',') && limpo.includes('.')
        ? limpo.replace(/\./g, '').replace(',', '.')
        : limpo.replace(',', '.');
    const num = Number(normalizado);
    return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
  }
  return null;
}

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as NovoItemManualBody;
    const rawUrl = body.url?.trim();

    if (!rawUrl) {
      return NextResponse.json(
        { error: 'Informe o link do produto.' },
        { status: 400 },
      );
    }

    const urlValidada = validarUrlProduto(rawUrl).toString();

    let titulo = body.titulo?.trim() ?? '';
    let precoAtual = parsePrecoInput(body.preco_atual);
    let precoAnterior = parsePrecoInput(body.preco_anterior);
    let imagemUrl = body.imagem_url?.trim() || null;
    let urlOriginal = urlValidada;
    let urlAfiliado = body.url_afiliado?.trim() || '';
    let marketplace: Marketplace = isMarketplaceValido(body.marketplace)
      ? body.marketplace
      : (detectarMarketplacePorUrl(urlValidada) ?? 'mercadolivre');
    let itemId = body.item_id?.trim() || '';

    // Se o usuário enviou apenas o link (sem título ou preço), tenta extrair automaticamente
    if (!titulo || !precoAtual) {
      const extraido = await extrairDadosDeLinkProduto(
        urlValidada,
        isMarketplaceValido(body.marketplace) ? body.marketplace : undefined,
      );
      if (!titulo) titulo = extraido.titulo;
      if (!precoAtual) precoAtual = extraido.preco_atual;
      if (!precoAnterior) precoAnterior = extraido.preco_anterior;
      if (!imagemUrl) imagemUrl = extraido.imagem_url;
      if (!urlAfiliado) urlAfiliado = extraido.url_afiliado;
      urlOriginal = extraido.url_original;
      marketplace = isMarketplaceValido(body.marketplace)
        ? body.marketplace
        : extraido.marketplace;
      if (!itemId) itemId = extraido.item_id;
    }

    if (!titulo) {
      return NextResponse.json(
        {
          error:
            'Não foi possível obter o título do produto automaticamente. Informe o título para adicionar à fila.',
        },
        { status: 400 },
      );
    }

    if (!precoAtual || precoAtual <= 0) {
      return NextResponse.json(
        {
          error:
            'Não foi possível obter o preço atual automaticamente. Informe o preço para adicionar à fila.',
        },
        { status: 400 },
      );
    }

    if (urlAfiliado) {
      urlAfiliado = validarUrlProduto(urlAfiliado).toString();
    } else {
      urlAfiliado = urlOriginal;
    }

    if (imagemUrl) {
      try {
        imagemUrl = validarUrlProduto(imagemUrl).toString();
      } catch {
        imagemUrl = null;
      }
    }

    if (!itemId) {
      const hash = createHash('sha1').update(urlOriginal).digest('hex').slice(0, 12);
      itemId = `manual:${hash}`;
    } else if (!itemId.startsWith('manual:')) {
      itemId = `manual:${itemId}`;
    }

    const precoAnteriorValido =
      precoAnterior && precoAnterior > precoAtual ? precoAnterior : null;

    const percentualDesconto = precoAnteriorValido
      ? Math.round(((precoAnteriorValido - precoAtual) / precoAnteriorValido) * 100)
      : 0;

    const sql = getSql();
    const agoraIso = new Date().toISOString();

    const [existente] = await sql<
      { id: number; menor_preco_historico: number }[]
    >`
      SELECT id, menor_preco_historico
      FROM public.historico_ofertas
      WHERE marketplace = ${marketplace}
        AND item_id = ${itemId}
      LIMIT 1
    `;

    let ofertaId: number;

    if (existente) {
      const menorAnterior = Number(existente.menor_preco_historico);
      const menorAtualizado =
        Number.isFinite(menorAnterior) && menorAnterior > 0
          ? Math.min(menorAnterior, precoAtual)
          : precoAtual;

      await sql`
        UPDATE public.historico_ofertas
        SET titulo = ${titulo},
            url_original = ${urlOriginal},
            url_afiliado = ${urlAfiliado},
            imagem_url = ${imagemUrl},
            preco_anterior = ${precoAnteriorValido},
            ultimo_preco = ${precoAtual},
            menor_preco_historico = ${menorAtualizado},
            percentual_desconto = ${percentualDesconto},
            atualizado_em = ${agoraIso}
        WHERE id = ${existente.id}
      `;
      ofertaId = existente.id;
    } else {
      const [inserida] = await sql<{ id: number }[]>`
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
          ${marketplace},
          ${itemId},
          ${titulo},
          ${urlOriginal},
          ${urlAfiliado},
          ${imagemUrl},
          ${precoAnteriorValido},
          ${precoAtual},
          ${precoAtual},
          ${percentualDesconto},
          ${agoraIso}
        )
        RETURNING id
      `;

      if (!inserida) {
        return NextResponse.json(
          { error: 'Falha ao salvar oferta manual.' },
          { status: 500 },
        );
      }
      ofertaId = inserida.id;
    }

    const mensagemCustom = body.mensagem_customizada?.trim();
    const mensagemFormatada =
      mensagemCustom ||
      formatarMensagemOferta(
        {
          marketplace,
          item_id: itemId,
          titulo,
          url_original: urlOriginal,
          url_afiliado: urlAfiliado,
          imagem_url: imagemUrl,
          preco_anterior: precoAnteriorValido,
          preco_atual: precoAtual,
          percentual_desconto: percentualDesconto,
        },
        {
          cupom: body.cupom,
          observacao: body.observacao,
        },
      );

    const [itemFila] = await sql<{ id: number }[]>`
      INSERT INTO public.fila_disparos (
        oferta_id,
        mensagem_formatada,
        imagem_url,
        status
      ) VALUES (
        ${ofertaId},
        ${mensagemFormatada},
        ${imagemUrl},
        'pendente'
      )
      RETURNING id
    `;

    if (!itemFila) {
      return NextResponse.json(
        { error: 'Falha ao inserir na fila de disparos.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      filaId: itemFila.id,
      ofertaId,
      mensagem_formatada: mensagemFormatada,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      id?: number;
      ids?: number[];
      grupoId?: string | null;
    };

    const listaBruta = Array.isArray(body.ids)
      ? body.ids
      : body.id !== undefined
        ? [body.id]
        : [];
    const ids = Array.from(
      new Set(
        listaBruta
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n > 0),
      ),
    ).slice(0, 200);

    if (ids.length === 0) {
      return NextResponse.json(
        { error: 'Informe ao menos um ID válido para mover de grupo.' },
        { status: 400 },
      );
    }

    const grupoId =
      typeof body.grupoId === 'string' && body.grupoId.trim()
        ? body.grupoId.trim()
        : null;

    const sql = getSql();
    await sql`
      UPDATE public.fila_disparos
      SET grupo_id = ${grupoId}
      WHERE id = ANY(${ids})
    `;

    return NextResponse.json({ status: 'ok', atualizadosIds: ids, grupoId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    const idsParam = searchParams.get('ids');
    const statusParam = searchParams.get('status');

    const sql = getSql();

    if (idsParam) {
      const ids = Array.from(
        new Set(
          idsParam
            .split(',')
            .map((v) => Number(v.trim()))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      ).slice(0, 200);

      if (ids.length === 0) {
        return NextResponse.json({ error: 'IDs inválidos.' }, { status: 400 });
      }

      await sql`
        DELETE FROM public.fila_disparos
        WHERE id = ANY(${ids})
      `;

      return NextResponse.json({ status: 'ok', removidosIds: ids });
    }

    if (idParam) {
      const id = Number(idParam);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
      }

      await sql`
        DELETE FROM public.fila_disparos
        WHERE id = ${id}
      `;

      return NextResponse.json({ status: 'ok', removidoId: id });
    }

    if (isStatusValido(statusParam)) {
      await sql`
        DELETE FROM public.fila_disparos
        WHERE status = ${statusParam}
      `;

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
