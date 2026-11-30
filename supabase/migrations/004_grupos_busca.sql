-- Migration: 004_grupos_busca
-- Descrição: Adiciona suporte a grupos de busca temáticos (ex: Coisas para casa, Coisas para pets)

ALTER TABLE configuracoes_sistema
  ADD COLUMN IF NOT EXISTS grupos_busca JSONB;

UPDATE configuracoes_sistema
SET grupos_busca = '[
  {
    "id": "coisas-para-casa",
    "nome": "Coisas para casa",
    "ativo": true,
    "termos": ["roupa de cama", "jogo de panelas", "air fryer", "aspirador robo", "organizador"]
  },
  {
    "id": "coisas-para-pets",
    "nome": "Coisas para pets",
    "ativo": true,
    "termos": ["racao cachorro", "racao gato", "arranhador gato", "cama pet", "brinquedo cachorro"]
  }
]'::jsonb
WHERE id = 1 AND grupos_busca IS NULL;
