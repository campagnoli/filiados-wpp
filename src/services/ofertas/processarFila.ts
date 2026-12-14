import {
  obterConfiguracoesAtivas,
  obterGruposParaHorarioEnvio,
  registrarErroGemini,
} from '@/lib/configuracoes';
import {
  selecionarLoteComDiversidade,
  type ItemFilaDiversidade,
} from '@/lib/diversidadeOfertas';
import { getSql } from '@/lib/db';
import { gerarChamadaGemini } from '@/services/ai/geminiCopy';
import { enviarMensagemWhatsApp } from '@/services/disparadores/whatsapp';
import type { FilaDisparoRow } from '@/types/ofertas';

const MAX_TENTATIVAS = 3;
const INTERVALO_PADRAO_MS = 1500;
const MAX_FALHAS_CONSECUTIVAS = 2;
/**
 * Orçamento máximo de tempo por chamada do cron (22s) para garantir resposta HTTP 200
 * bem abaixo do timeout de 30s do cron-job.org (evitando desativação automática do job).
 */
const ORCAMENTO_TEMPO_MS = 22_000;

export interface ResumoProcessamentoFila {
  faixaHorario: string;
  processadas: number;
  enviadas: number;
  falhas: number;
  puladosPorRepeticao: number;
  interrompidoPorErros: boolean;
  parcialPorTempo: boolean;
  duracaoMs: number;
  antiSpamAtivo: boolean;
  diversidadeAtiva: boolean;
}

interface FilaComDetalhes extends FilaDisparoRow {
  historico_ofertas?: {
    titulo?: string;
    item_id?: string;
    marketplace?: string;
    ultimo_preco?: number;
    percentual_desconto?: number;
  } | null;
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sortearAtrasoMs(minSegundos: number, maxSegundos: number): number {
  const minMs = Math.max(1000, minSegundos * 1000);
  const maxMs = Math.max(minMs, maxSegundos * 1000);
  return Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
}

function parseBRL(str: string): number | null {
  const limpo = str.replace(/[^\d.,]/g, '').trim();
  if (!limpo) return null;
  const num = Number(limpo.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Garante que o "% OFF" exibido na mensagem bata matematicamente com os valores
 * "De:" e "Por:" presentes no texto (corrige também itens antigos já enfileirados).
 */
function corrigirDescontoNaMensagem(mensagem: string): string {
  const deMatch = mensagem.match(/❌\s*De:\s*~R\$\s*([\d.,]+)~/i);
  const porMatch = mensagem.match(
    /✅\s*Por:\s*\*R\$\s*([\d.,]+)\*(?:\s*\(\*\d+%\s*OFF\*\))?/i,
  );

  if (!deMatch || !porMatch) return mensagem;

  const precoDe = parseBRL(deMatch[1]);
  const precoPor = parseBRL(porMatch[1]);

  if (!precoDe || !precoPor || precoDe <= precoPor) {
    return mensagem
      .replace(/❌\s*De:\s*~R\$\s*[\d.,]+~\n?/i, '')
      .replace(/\s*\(\*\d+%\s*OFF\*\)/i, '');
  }

  const pctReal = Math.round(((precoDe - precoPor) / precoDe) * 100);

  if (pctReal < 5) {
    return mensagem
      .replace(/❌\s*De:\s*~R\$\s*[\d.,]+~\n?/i, '')
      .replace(/\s*\(\*\d+%\s*OFF\*\)/i, '');
  }

  if (/\(\*\d+%\s*OFF\*\)/i.test(mensagem)) {
    return mensagem.replace(/\(\*\d+%\s*OFF\*\)/i, `(*${pctReal}% OFF*)`);
  }

  return mensagem;
}

/**
 * Consome um lote da fila_disparos com status 'pendente', respeitando:
 * - Programação de grupos por horário do dia
 * - Motor de diversidade / anti-repetição (não envia produtos semelhantes seguidos)
 * - Proteção anti-spam (simulação de "digitando...", atrasos aleatórios, variação de texto e circuit breaker)
 */
export async function processarFilaDisparos(
  limite = 5,
): Promise<ResumoProcessamentoFila> {
  const inicioMs = Date.now();
  const limiteSeguro = Math.max(1, Math.min(limite, 15));
  const config = await obterConfiguracoesAtivas();
  const { grupos: gruposPermitidos, faixaAtiva } = obterGruposParaHorarioEnvio(
    config.gruposBusca,
    config.regrasHorario,
  );
  const nomeFaixa = faixaAtiva?.nome ?? 'Todos os grupos';

  const sql = getSql();

  const [pendentesRecentes, pendentesAntigos, enviadosRecentes] =
    await Promise.all([
      // Busca os 800 pendentes mais recentes para garantir cobertura de todos os grupos
      // mesmo quando há milhares de itens antigos acumulados na fila.
      sql<FilaComDetalhes[]>`
        SELECT
          f.*,
          CASE
            WHEN h.id IS NOT NULL THEN json_build_object(
              'titulo', h.titulo,
              'item_id', h.item_id,
              'marketplace', h.marketplace,
              'ultimo_preco', h.ultimo_preco,
              'percentual_desconto', h.percentual_desconto
            )
            ELSE NULL
          END AS historico_ofertas
        FROM public.fila_disparos f
        LEFT JOIN public.historico_ofertas h ON h.id = f.oferta_id
        WHERE f.status = 'pendente'
        ORDER BY f.criado_em DESC
        LIMIT 800
      `,
      sql<FilaComDetalhes[]>`
        SELECT
          f.*,
          CASE
            WHEN h.id IS NOT NULL THEN json_build_object(
              'titulo', h.titulo,
              'item_id', h.item_id,
              'marketplace', h.marketplace,
              'ultimo_preco', h.ultimo_preco,
              'percentual_desconto', h.percentual_desconto
            )
            ELSE NULL
          END AS historico_ofertas
        FROM public.fila_disparos f
        LEFT JOIN public.historico_ofertas h ON h.id = f.oferta_id
        WHERE f.status = 'pendente'
        ORDER BY f.criado_em ASC
        LIMIT 200
      `,
      sql<ItemFilaDiversidade[]>`
        SELECT
          f.id,
          f.mensagem_formatada,
          f.criado_em,
          f.enviado_em,
          CASE
            WHEN h.id IS NOT NULL THEN json_build_object(
              'titulo', h.titulo,
              'item_id', h.item_id,
              'marketplace', h.marketplace
            )
            ELSE NULL
          END AS historico_ofertas
        FROM public.fila_disparos f
        LEFT JOIN public.historico_ofertas h ON h.id = f.oferta_id
        WHERE f.status = 'enviado'
        ORDER BY f.enviado_em DESC
        LIMIT 30
      `,
    ]);

  // Mescla pendentes recentes + antigos sem duplicar, priorizando ofertas mais frescas
  const pendentesMap = new Map<number, FilaComDetalhes>();
  for (const item of pendentesRecentes) {
    pendentesMap.set(item.id, item);
  }
  for (const item of pendentesAntigos) {
    if (!pendentesMap.has(item.id)) {
      pendentesMap.set(item.id, item);
    }
  }
  const pendentes = Array.from(pendentesMap.values());

  const { selecionados: lote, puladosPorRepeticao } =
    selecionarLoteComDiversidade(pendentes, {
      gruposTodos: config.gruposBusca,
      gruposPermitidos,
      enviadosRecentes,
      limite: limiteSeguro,
      diversidadeAtiva: config.diversidadeAtiva,
      cooldownProdutoHoras: config.cooldownProdutoHoras,
      janelaSemRepetir: config.janelaSemRepetir,
    });

  if (lote.length === 0) {
    return {
      faixaHorario: nomeFaixa,
      processadas: 0,
      enviadas: 0,
      falhas: 0,
      puladosPorRepeticao,
      interrompidoPorErros: false,
      parcialPorTempo: false,
      duracaoMs: Date.now() - inicioMs,
      antiSpamAtivo: config.antiSpamAtivo,
      diversidadeAtiva: config.diversidadeAtiva,
    };
  }

  // Gera todas as chamadas criativas do Gemini em paralelo (reduz de ~9s para ~2s no lote)
  const chamadasGemini = config.geminiCopyAtiva
    ? await Promise.all(
        lote.map((item) =>
          item.historico_ofertas?.titulo
            ? gerarChamadaGemini(item.historico_ofertas.titulo, {
                modelo: config.geminiModelo,
                apiKey: config.geminiApiKey,
                instrucaoExtra: config.geminiInstrucaoExtra,
                precoAtual: item.historico_ofertas.ultimo_preco,
                percentualDesconto: item.historico_ofertas.percentual_desconto,
              })
            : Promise.resolve(null),
        ),
      )
    : lote.map(() => null);

  let enviadas = 0;
  let falhas = 0;
  let falhasConsecutivas = 0;
  let interrompidoPorErros = false;
  let parcialPorTempo = false;
  let registrouOkGemini = false;
  let registrouErroGemini = false;

  for (let i = 0; i < lote.length; i++) {
    // Após enviar ao menos 1 mensagem, respeita o orçamento de 22s para não estourar
    // o timeout de 30s do cron-job.org (o restante fica pendente para o próximo ciclo).
    if (i > 0 && Date.now() - inicioMs >= ORCAMENTO_TEMPO_MS) {
      parcialPorTempo = true;
      break;
    }

    const item = lote[i];
    let textoBase = item.mensagem_formatada;
    const chamada = chamadasGemini[i];

    if (chamada && item.historico_ofertas?.titulo) {
      if (chamada.texto) {
        if (config.geminiUltimoErro && !registrouOkGemini) {
          registrouOkGemini = true;
          void registrarErroGemini(null);
        }

        // Mantém a chamada criativa do Gemini no topo + o título real do produto logo abaixo
        const linhas = textoBase.split('\n');
        const primeiraLinha = linhas[0] ?? '';
        const lojaMatch = primeiraLinha.match(/\|\s*(\*[^*]+\*)/);
        const lojaFormatada = lojaMatch ? ` | ${lojaMatch[1]}` : '';
        const tituloProduto = item.historico_ofertas.titulo.trim();

        if (
          primeiraLinha.includes('OFERTA ENCONTRADA') ||
          primeiraLinha.includes('MENOR PREÇO HISTÓRICO') ||
          primeiraLinha.includes('PREÇO CAIU')
        ) {
          const blocos = textoBase.split('\n\n');
          const restante = blocos.slice(2).join('\n\n');
          textoBase = [
            `✨ *${chamada.texto}*${lojaFormatada}`,
            `🛍️ *${tituloProduto}*`,
            restante,
          ]
            .filter(Boolean)
            .join('\n\n');
        } else {
          const tituloOriginalFormatado = `*${tituloProduto}*`;
          if (textoBase.includes(tituloOriginalFormatado)) {
            textoBase = textoBase.replace(
              tituloOriginalFormatado,
              `✨ *${chamada.texto}*\n\n🛍️ *${tituloProduto}*`,
            );
          } else {
            textoBase = `✨ *${chamada.texto}*${lojaFormatada}\n\n🛍️ *${tituloProduto}*\n\n${textoBase}`;
          }
        }
      } else if (chamada.erro && !registrouErroGemini) {
        registrouErroGemini = true;
        void registrarErroGemini(chamada.erro);
      }
    }

    textoBase = corrigirDescontoNaMensagem(textoBase);

    const mensagemFinal = config.rodapeMensagem
      ? `${textoBase}\n\n${config.rodapeMensagem}`
      : textoBase;
    const imagemFinal = config.enviarComImagem ? item.imagem_url : null;

    const resultado = await enviarMensagemWhatsApp(
      mensagemFinal,
      imagemFinal,
      config.whatsappTargetJid,
      {
        simularDigitando: config.antiSpamAtivo,
        variarTexto: config.antiSpamAtivo,
      },
    );

    const tentativas = item.tentativas + 1;

    if (resultado.ok) {
      enviadas += 1;
      falhasConsecutivas = 0;
      await sql`
        UPDATE public.fila_disparos
        SET status = 'enviado',
            tentativas = ${tentativas},
            erro_log = NULL,
            enviado_em = ${new Date().toISOString()}
        WHERE id = ${item.id}
      `;
    } else {
      falhas += 1;
      falhasConsecutivas += 1;
      const statusFinal = tentativas >= MAX_TENTATIVAS ? 'erro' : 'pendente';
      const erroLog = resultado.erro ?? 'Erro desconhecido ao enviar WhatsApp';
      await sql`
        UPDATE public.fila_disparos
        SET status = ${statusFinal},
            tentativas = ${tentativas},
            erro_log = ${erroLog}
        WHERE id = ${item.id}
      `;

      // Circuit breaker anti-bloqueio: interrompe o lote se a API falhar em sequência
      if (config.antiSpamAtivo && falhasConsecutivas >= MAX_FALHAS_CONSECUTIVAS) {
        interrompidoPorErros = true;
        console.warn(
          '[Anti-Spam] Lote interrompido automaticamente após falhas consecutivas no WhatsApp.',
        );
        break;
      }
    }

    if (i < lote.length - 1) {
      const esperaMs = config.antiSpamAtivo
        ? sortearAtrasoMs(config.delayMinSegundos, config.delayMaxSegundos)
        : INTERVALO_PADRAO_MS;
      const tempoRestanteMs = ORCAMENTO_TEMPO_MS - (Date.now() - inicioMs);

      // Se a espera + próximo envio (estimado em 4s) estourar o orçamento de 22s,
      // encerra limpo agora para devolver HTTP 200 rápido ao cron-job.org.
      if (tempoRestanteMs < esperaMs + 4000) {
        parcialPorTempo = true;
        break;
      }

      await aguardar(esperaMs);
    }
  }

  return {
    faixaHorario: nomeFaixa,
    processadas: enviadas + falhas,
    enviadas,
    falhas,
    puladosPorRepeticao,
    interrompidoPorErros,
    parcialPorTempo,
    duracaoMs: Date.now() - inicioMs,
    antiSpamAtivo: config.antiSpamAtivo,
    diversidadeAtiva: config.diversidadeAtiva,
  };
}
