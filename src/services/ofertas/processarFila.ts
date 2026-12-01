import { itemPertenceAoGrupo } from '@/lib/classificarGrupo';
import {
  obterConfiguracoesAtivas,
  obterGruposParaHorarioEnvio,
  registrarErroGemini,
  type GrupoBusca,
} from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import { gerarChamadaGemini } from '@/services/ai/geminiCopy';
import { enviarMensagemWhatsApp } from '@/services/disparadores/whatsapp';
import type { FilaDisparoRow } from '@/types/ofertas';

const MAX_TENTATIVAS = 3;
const INTERVALO_ENTRE_MENSAGENS_MS = 1500;

export interface ResumoProcessamentoFila {
  faixaHorario: string;
  processadas: number;
  enviadas: number;
  falhas: number;
}

interface FilaComTitulo extends FilaDisparoRow {
  historico_ofertas?: { titulo?: string; item_id?: string } | null;
}

function ehItemManual(item: FilaComTitulo): boolean {
  return Boolean(item.historico_ofertas?.item_id?.startsWith('manual:'));
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function selecionarLotePorHorario(
  pendentes: FilaComTitulo[],
  gruposPermitidos: GrupoBusca[],
  limite: number,
): FilaComTitulo[] {
  // Garimpos manuais têm prioridade e nunca ficam bloqueados por regras de horário de grupos
  const manuais = pendentes.filter(ehItemManual);
  const automaticos = pendentes.filter((item) => !ehItemManual(item));

  const selecionados: FilaComTitulo[] = [];
  const idsUsados = new Set<number>();

  for (const item of manuais) {
    if (selecionados.length >= limite) break;
    idsUsados.add(item.id);
    selecionados.push(item);
  }

  if (selecionados.length >= limite) {
    return selecionados;
  }

  if (gruposPermitidos.length === 0) {
    for (const item of automaticos) {
      if (selecionados.length >= limite) break;
      selecionados.push(item);
    }
    return selecionados;
  }

  const buckets = gruposPermitidos.map((grupo) =>
    automaticos.filter((item) => itemPertenceAoGrupo(item, grupo)),
  );

  let idx = 0;

  while (selecionados.length < limite) {
    let adicionouNaRodada = false;
    for (const bucket of buckets) {
      if (idx < bucket.length) {
        const candidato = bucket[idx];
        if (!idsUsados.has(candidato.id)) {
          idsUsados.add(candidato.id);
          selecionados.push(candidato);
          if (selecionados.length >= limite) break;
        }
        adicionouNaRodada = true;
      }
    }
    if (!adicionouNaRodada) break;
    idx += 1;
  }

  return selecionados;
}

/**
 * Consome um lote da fila_disparos com status 'pendente', respeitando a programação
 * de grupos por horário do dia, e envia via WhatsApp.
 */
export async function processarFilaDisparos(
  limite = 5,
): Promise<ResumoProcessamentoFila> {
  const limiteSeguro = Math.max(1, Math.min(limite, 15));
  const config = await obterConfiguracoesAtivas();
  const { grupos: gruposPermitidos, faixaAtiva } = obterGruposParaHorarioEnvio(
    config.gruposBusca,
    config.regrasHorario,
  );
  const nomeFaixa = faixaAtiva?.nome ?? 'Todos os grupos';

  const { data, error } = await supabaseAdmin
    .from('fila_disparos')
    .select('*, historico_ofertas(titulo, item_id)')
    .eq('status', 'pendente')
    .order('criado_em', { ascending: true })
    .limit(60);

  if (error) {
    throw new Error(`Erro ao buscar fila_disparos: ${error.message}`);
  }

  const pendentes = (data ?? []) as FilaComTitulo[];
  const lote = selecionarLotePorHorario(pendentes, gruposPermitidos, limiteSeguro);

  if (lote.length === 0) {
    return {
      faixaHorario: nomeFaixa,
      processadas: 0,
      enviadas: 0,
      falhas: 0,
    };
  }

  let enviadas = 0;
  let falhas = 0;

  for (let i = 0; i < lote.length; i++) {
    const item = lote[i];
    let textoBase = item.mensagem_formatada;

    if (config.geminiCopyAtiva && item.historico_ofertas?.titulo) {
      const chamada = await gerarChamadaGemini(item.historico_ofertas.titulo, {
        modelo: config.geminiModelo,
        apiKey: config.geminiApiKey,
        instrucaoExtra: config.geminiInstrucaoExtra,
      });

      if (chamada.texto) {
        if (config.geminiUltimoErro) {
          void registrarErroGemini(null);
        }

        // Remove o selo genérico "🏷️ *OFERTA ENCONTRADA!* | *Loja*" e usa a chamada do Gemini direto com o nome da loja
        const linhas = textoBase.split('\n');
        const primeiraLinha = linhas[0] ?? '';
        const lojaMatch = primeiraLinha.match(/\|\s*(\*[^*]+\*)/);
        const lojaFormatada = lojaMatch ? ` | ${lojaMatch[1]}` : '';

        if (primeiraLinha.includes('OFERTA ENCONTRADA')) {
          const restante = textoBase.split('\n\n').slice(2).join('\n\n');
          textoBase = `✨ *${chamada.texto}*${lojaFormatada}${restante ? `\n\n${restante}` : ''}`;
        } else {
          const tituloOriginalFormatado = `*${item.historico_ofertas.titulo}*`;
          if (textoBase.includes(tituloOriginalFormatado)) {
            textoBase = textoBase.replace(
              tituloOriginalFormatado,
              `*${chamada.texto}*`,
            );
          }
        }
      } else if (chamada.erro) {
        void registrarErroGemini(chamada.erro);
      }
    }

    const mensagemFinal = config.rodapeMensagem
      ? `${textoBase}\n\n${config.rodapeMensagem}`
      : textoBase;
    const imagemFinal = config.enviarComImagem ? item.imagem_url : null;

    const resultado = await enviarMensagemWhatsApp(
      mensagemFinal,
      imagemFinal,
      config.whatsappTargetJid,
    );

    const tentativas = item.tentativas + 1;

    if (resultado.ok) {
      enviadas += 1;
      await supabaseAdmin
        .from('fila_disparos')
        .update({
          status: 'enviado',
          tentativas,
          erro_log: null,
          enviado_em: new Date().toISOString(),
        })
        .eq('id', item.id);
    } else {
      falhas += 1;
      const statusFinal = tentativas >= MAX_TENTATIVAS ? 'erro' : 'pendente';
      await supabaseAdmin
        .from('fila_disparos')
        .update({
          status: statusFinal,
          tentativas,
          erro_log: resultado.erro ?? 'Erro desconhecido ao enviar WhatsApp',
        })
        .eq('id', item.id);
    }

    if (i < lote.length - 1) {
      await aguardar(INTERVALO_ENTRE_MENSAGENS_MS);
    }
  }

  return {
    faixaHorario: nomeFaixa,
    processadas: lote.length,
    enviadas,
    falhas,
  };
}
