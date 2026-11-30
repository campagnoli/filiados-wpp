-- Migration: 001_initial_schema
-- Descrição: Criação das tabelas iniciais para histórico de ofertas e fila de disparos

CREATE TABLE IF NOT EXISTS historico_ofertas (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  marketplace TEXT NOT NULL CHECK (marketplace IN ('mercadolivre', 'shopee', 'amazon')),
  item_id TEXT NOT NULL,
  titulo TEXT NOT NULL,
  url_original TEXT NOT NULL,
  url_afiliado TEXT NOT NULL,
  imagem_url TEXT,
  preco_anterior NUMERIC(10,2),
  ultimo_preco NUMERIC(10,2) NOT NULL,
  menor_preco_historico NUMERIC(10,2) NOT NULL,
  percentual_desconto INT NOT NULL DEFAULT 0,
  atualizado_em TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_historico_ofertas_marketplace_item UNIQUE (marketplace, item_id)
);

CREATE INDEX IF NOT EXISTS idx_historico_ofertas_marketplace_item
  ON historico_ofertas (marketplace, item_id);

CREATE TABLE IF NOT EXISTS fila_disparos (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  oferta_id BIGINT REFERENCES historico_ofertas(id) ON DELETE CASCADE,
  mensagem_formatada TEXT NOT NULL,
  imagem_url TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'enviado', 'erro')),
  tentativas INT NOT NULL DEFAULT 0,
  erro_log TEXT,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  enviado_em TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fila_disparos_pendente
  ON fila_disparos (status, criado_em)
  WHERE status = 'pendente';
