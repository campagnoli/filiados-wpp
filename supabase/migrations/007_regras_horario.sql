-- Migration: 007_regras_horario
-- Descrição: Programação de grupos de busca por faixa de horário do dia (America/Sao_Paulo)

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS regras_horario JSONB;
