import { obterConfiguracoesAtivas } from '@/lib/configuracoes';
import { supabaseAdmin } from '@/lib/supabase';
import { enviarMensagemWhatsApp } from '@/services/disparadores/whatsapp';
import type { FilaDisparoRow } from '@/types/ofertas';

const MAX_TENTATIVAS = 3;
const INTERVALO_ENTRE_MENSAGENS_MS = 1500;

export interface ResumoProcessamentoFila {
  processadas: number;
  enviadas: number;
  falhas: number;
}

function aguardar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Consome um lote da fila_disparos com status 'pendente' e envia via WhatsApp.
 */
export async function processarFilaDisparos(
  limite = 5,
): Promise<ResumoProcessamentoFila> {
  const limiteSeguro = Math.max(1, Math.min(limite, 15));

  const { data, error } = await supabaseAdmin
    .from('fila_disparos')
    .select('*')
    .eq('status', 'pendente')
    .order('criado_em', { ascending: true })
    .limit(limiteSeguro);

  if (error) {
    throw new Error(`Erro ao buscar fila_disparos: ${error.message}`);
  }

  const pendentes = (data ?? []) as FilaDisparoRow[];
  if (pendentes.length === 0) {
    return { processadas: 0, enviadas: 0, falhas: 0 };
  }

  const config = await obterConfiguracoesAtivas();
  let enviadas = 0;
  let falhas = 0;

  for (let i = 0; i < pendentes.length; i++) {
    const item = pendentes[i];
    const resultado = await enviarMensagemWhatsApp(
      item.mensagem_formatada,
      item.imagem_url,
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

    if (i < pendentes.length - 1) {
      await aguardar(INTERVALO_ENTRE_MENSAGENS_MS);
    }
  }

  return {
    processadas: pendentes.length,
    enviadas,
    falhas,
  };
}
