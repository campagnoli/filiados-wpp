-- Migration: 008_melhorias_config
-- Descrição: Personalização da mensagem (imagem/rodapé) e atualização dos nomes padrão dos grupos

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS enviar_com_imagem BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS rodape_mensagem TEXT;
