-- Migration: 005_rotacao_busca
-- Descrição: Cursor persistente de rotação dos termos de busca e resumo da última captura

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS proximo_indice_busca INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ultima_captura_resumo JSONB;
