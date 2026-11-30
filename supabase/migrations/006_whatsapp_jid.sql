-- Migration: 006_whatsapp_jid
-- Descrição: Permite trocar o JID do grupo alvo do WhatsApp pelo painel

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS whatsapp_target_jid TEXT;
