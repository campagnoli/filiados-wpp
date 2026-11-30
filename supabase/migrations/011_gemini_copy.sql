-- Migration: 011_gemini_copy
-- Descrição: Ativa/desativa geração de copy criativa com Gemini 3.5 Flash-Lite e instrução de tom

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS gemini_copy_ativa BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS gemini_instrucao_extra TEXT;
