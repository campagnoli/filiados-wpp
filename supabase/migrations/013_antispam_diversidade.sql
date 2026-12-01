-- Migration: 013_antispam_diversidade
-- Descrição: Proteção anti-bloqueio por spam no WhatsApp (digitando, delays aleatórios, limites por hora/dia)
--            e motor de diversidade / anti-repetição de produtos na fila de disparos.

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS antispam_ativo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS delay_min_segundos INT NOT NULL DEFAULT 4 CHECK (delay_min_segundos BETWEEN 1 AND 30),
  ADD COLUMN IF NOT EXISTS delay_max_segundos INT NOT NULL DEFAULT 10 CHECK (delay_max_segundos BETWEEN 2 AND 45),
  ADD COLUMN IF NOT EXISTS limite_hora_envios INT NOT NULL DEFAULT 12 CHECK (limite_hora_envios BETWEEN 0 AND 120),
  ADD COLUMN IF NOT EXISTS limite_diario_envios INT NOT NULL DEFAULT 80 CHECK (limite_diario_envios BETWEEN 0 AND 500),
  ADD COLUMN IF NOT EXISTS diversidade_ativa BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS cooldown_produto_horas INT NOT NULL DEFAULT 4 CHECK (cooldown_produto_horas BETWEEN 0 AND 72),
  ADD COLUMN IF NOT EXISTS janela_sem_repetir INT NOT NULL DEFAULT 8 CHECK (janela_sem_repetir BETWEEN 0 AND 40);
