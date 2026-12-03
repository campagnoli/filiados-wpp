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

  if (precoDe && precoDe > oferta.preco_atual) {
    linhas.push(`❌ De: ~${formatarMoedaBRL(precoDe)}~`);
  }

  const sufixoDesconto =
    oferta.percentual_desconto > 0
      ? ` (*${oferta.percentual_desconto}% OFF*)`
      : '';

  linhas.push(`✅ Por: *${formatarMoedaBRL(oferta.preco_atual)}*${sufixoDesconto}`);

  if (precoDe && precoDe - oferta.preco_atual >= 5) {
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
