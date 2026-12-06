import { NextResponse } from 'next/server';
import { isAdminOrCronAuthorized } from '@/lib/auth';
import { obterConfiguracoesAtivas } from '@/lib/configuracoes';
import { gerarChamadaGemini } from '@/services/ai/geminiCopy';

export async function POST(request: Request) {
  if (!(await isAdminOrCronAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const config = await obterConfiguracoesAtivas();
    const body = (await request.json()) as {
      titulo?: string;
      modelo?: string;
      apiKey?: string;
      instrucaoExtra?: string;
    };

    const titulo =
      body.titulo?.trim() || 'Jogo de Toalhas de Banho 4 Peças 100% Algodão';
    const modelo = body.modelo?.trim() || config.geminiModelo;
    const apiKey = body.apiKey?.trim() || config.geminiApiKey;
    const instrucaoExtra =
      body.instrucaoExtra !== undefined
        ? body.instrucaoExtra
        : config.geminiInstrucaoExtra;

    const resultado = await gerarChamadaGemini(titulo, {
      modelo,
      apiKey,
      instrucaoExtra,
    });

    if (!resultado.texto) {
      return NextResponse.json(
        {
          error: resultado.erro ?? 'Não foi possível gerar a chamada.',
          modeloUsado: resultado.modeloUsado,
        },
        { status: 400 },
      );
    }

    const rodape = config.rodapeMensagem ? `\n\n${config.rodapeMensagem}` : '';
    const mensagemCompletaPreview = [
      `✨ *${resultado.texto}* | *Shopee*`,
      '',
      `🛍️ *${titulo}*`,
      '',
      '❌ De: ~R$ 129,90~',
      '✅ Por: *R$ 69,90* (*46% OFF*)',
      '💸 Economia de *R$ 60,00*',
      '',
      '🛒 *Compre aqui:*',
      `https://shope.ee/exemplo${rodape}`,
    ].join('\n');

    return NextResponse.json({
      status: 'ok',
      modeloUsado: resultado.modeloUsado,
      tituloOriginal: titulo,
      chamadaGerada: resultado.texto,
      mensagemCompletaPreview,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
