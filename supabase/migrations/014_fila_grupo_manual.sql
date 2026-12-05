-- Migration: 014_fila_grupo_manual
-- Descrição: Permite mover/definir manualmente o grupo de produto de um item na fila de disparos.

ALTER TABLE fila_disparos
  ADD COLUMN IF NOT EXISTS grupo_id TEXT;

CREATE INDEX IF NOT EXISTS idx_fila_disparos_grupo_id
  ON fila_disparos (grupo_id)
  WHERE grupo_id IS NOT NULL;
