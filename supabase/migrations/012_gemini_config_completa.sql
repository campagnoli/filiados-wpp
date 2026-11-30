-- Migration: 012_gemini_config_completa
-- Descrição: Modelo configurável, API key opcional no banco e registro do último erro do Gemini

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS gemini_modelo TEXT NOT NULL DEFAULT 'gemini-3.5-flash-lite',
  ADD COLUMN IF NOT EXISTS gemini_api_key TEXT,
  ADD COLUMN IF NOT EXISTS gemini_ultimo_erro TEXT;
