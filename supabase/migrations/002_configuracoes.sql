-- Migration: 002_configuracoes
-- Descrição: Tabela de configurações dinâmicas editáveis pelo painel web

CREATE TABLE IF NOT EXISTS configuracoes_sistema (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  termos_busca TEXT[] NOT NULL DEFAULT ARRAY[
    'smart tv',
    'fone bluetooth',
    'air fryer',
    'ssd',
    'aspirador robo',
    'notebook',
    'monitor gamer',
    'cafeteira expresso'
  ],
  desconto_minimo_percentual INT NOT NULL DEFAULT 15 CHECK (desconto_minimo_percentual BETWEEN 1 AND 95),
  termos_por_ciclo INT NOT NULL DEFAULT 2 CHECK (termos_por_ciclo BETWEEN 1 AND 10),
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO configuracoes_sistema (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
