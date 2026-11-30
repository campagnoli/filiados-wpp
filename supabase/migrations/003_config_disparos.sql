-- Migration: 003_config_disparos
-- Descrição: Adiciona controle de cadência de disparos (mensagens por execução e intervalo em minutos)

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS mensagens_por_execucao INT NOT NULL DEFAULT 5
    CHECK (mensagens_por_execucao BETWEEN 1 AND 15),
  ADD COLUMN IF NOT EXISTS intervalo_disparo_minutos INT NOT NULL DEFAULT 1
    CHECK (intervalo_disparo_minutos BETWEEN 0 AND 60);
