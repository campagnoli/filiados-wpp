import type { Marketplace, OfertaCapturada } from '@/types/ofertas';

const MARKETPLACE_LABELS: Record<Marketplace, string> = {
  mercadolivre: 'Mercado Livre',
  shopee: 'Shopee',
  amazon: 'Amazon',
};

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatarMoedaBRL(valor: number): string {
  return brlFormatter.format(valor);
}

export interface OpcoesFormatacao {
  ehMenorHistorico?: boolean;
  quedaDePreco?: boolean;
  precoAnteriorHistorico?: number | null;
  cupom?: string | null;
  observacao?: string | null;
}

/**
 * Formata uma oferta capturada em mensagem otimizada para WhatsApp.
 */
export function formatarMensagemOferta(
  oferta: OfertaCapturada,
  opcoes: OpcoesFormatacao = {},
): string {
  const loja = MARKETPLACE_LABELS[oferta.marketplace];

  let selo = '🏷️ *OFERTA ENCONTRADA!*';
  if (opcoes.ehMenorHistorico) {
    selo = '🔥 *MENOR PREÇO HISTÓRICO!*';
  } else if (opcoes.quedaDePreco) {
    selo = '📉 *PREÇO CAIU!*';
  }

  const linhas: string[] = [
    `${selo} | *${loja}*`,
    '',
    `*${oferta.titulo}*`,
    '',
  ];

  const precoDe =
    opcoes.quedaDePreco &&
    opcoes.precoAnteriorHistorico &&
    opcoes.precoAnteriorHistorico > oferta.preco_atual
      ? opcoes.precoAnteriorHistorico
      : oferta.preco_anterior;

  // Calcula o percentual REAL exibido com base exatamente no "De" e "Por" mostrados na mensagem,
  // evitando divergências absurdas (ex.: De R$ 37,99 Por R$ 36,99 dizendo 75% OFF).
  const percentualReal =
    precoDe && precoDe > oferta.preco_atual
      ? Math.round(((precoDe - oferta.preco_atual) / precoDe) * 100)
      : 0;

  if (precoDe && precoDe > oferta.preco_atual && percentualReal >= 5) {
    linhas.push(`❌ De: ~${formatarMoedaBRL(precoDe)}~`);
  }

  const sufixoDesconto =
    percentualReal >= 5 ? ` (*${percentualReal}% OFF*)` : '';

  linhas.push(`✅ Por: *${formatarMoedaBRL(oferta.preco_atual)}*${sufixoDesconto}`);

  if (precoDe && precoDe - oferta.preco_atual >= 5 && percentualReal >= 5) {
    const economia = precoDe - oferta.preco_atual;
    linhas.push(`💸 Economia de *${formatarMoedaBRL(economia)}*`);
  }

  const cupomLimpo = opcoes.cupom?.trim();
  if (cupomLimpo) {
    linhas.push(`🎟️ Cupom: *${cupomLimpo}*`);
  }

  const obsLimpa = opcoes.observacao?.trim();
  if (obsLimpa) {
    linhas.push(`💬 ${obsLimpa}`);
  }

  linhas.push('', `🛒 *Compre aqui:*`, oferta.url_afiliado);

  return linhas.join('\n');
}
