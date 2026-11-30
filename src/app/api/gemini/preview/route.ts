import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { gerarChamadaGemini } from '@/services/ai/geminiCopy';

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      titulo?: string;
      instrucaoExtra?: string;
    };

    const titulo =
      body.titulo?.trim() || 'Jogo de Toalhas de Banho 4 Peças 100% Algodão';

    const resultado = await gerarChamadaGemini(titulo, body.instrucaoExtra);

    if (!resultado.texto) {
      return NextResponse.json(
        { error: resultado.erro ?? 'Não foi possível gerar a chamada.' },
        { status: 400 },
      );
    }

    return NextResponse.json({
      status: 'ok',
      tituloOriginal: titulo,
      chamadaGerada: resultado.texto,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
