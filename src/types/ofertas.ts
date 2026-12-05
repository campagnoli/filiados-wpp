export type Marketplace = 'mercadolivre' | 'shopee' | 'amazon';

export type StatusDisparo = 'pendente' | 'enviado' | 'erro';

export interface OfertaCapturada {
  marketplace: Marketplace;
  item_id: string;
  titulo: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string | null;
  preco_anterior: number | null;
  preco_atual: number;
  percentual_desconto: number;
}

export interface HistoricoOfertaRow {
  id: number;
  marketplace: Marketplace;
  item_id: string;
  titulo: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string | null;
  preco_anterior: number | null;
  ultimo_preco: number;
  menor_preco_historico: number;
  percentual_desconto: number;
  atualizado_em: string;
}

export interface FilaDisparoRow {
  id: number;
  oferta_id: number;
  grupo_id?: string | null;
  mensagem_formatada: string;
  imagem_url: string | null;
  status: StatusDisparo;
  tentativas: number;
  erro_log: string | null;
  criado_em: string;
  enviado_em: string | null;
}
