-- Migration: 010_tata_promos_pro
-- Descrição: Filtros avançados (preço mín/máx, palavras proibidas, marketplaces ativos) e horário de silêncio

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS preco_minimo NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS preco_maximo NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS palavras_proibidas TEXT[] NOT NULL DEFAULT ARRAY['usado', 'reembalado', 'pelicula', 'capa protetora'],
  ADD COLUMN IF NOT EXISTS marketplaces_ativos TEXT[] NOT NULL DEFAULT ARRAY['mercadolivre', 'shopee', 'amazon'],
  ADD COLUMN IF NOT EXISTS silencio_ativo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS silencio_inicio INT NOT NULL DEFAULT 23 CHECK (silencio_inicio BETWEEN 0 AND 23),
  ADD COLUMN IF NOT EXISTS silencio_fim INT NOT NULL DEFAULT 7 CHECK (silencio_fim BETWEEN 0 AND 23);
