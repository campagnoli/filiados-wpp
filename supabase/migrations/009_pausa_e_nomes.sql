-- Migration: 009_pausa_e_nomes
-- Descrição: Controles de pausa global (captura e envios) e atualização dos nomes dos grupos padrão

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS captura_ativa BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS envios_ativos BOOLEAN NOT NULL DEFAULT true;

UPDATE configuracoes_sistema
SET grupos_busca = replace(
  replace(grupos_busca::text, '"Coisas para casa"', '"Casa e Decoração"'),
  '"Coisas para pets"',
  '"Mundo Pet"'
)::jsonb
WHERE id = 1 AND grupos_busca IS NOT NULL;
