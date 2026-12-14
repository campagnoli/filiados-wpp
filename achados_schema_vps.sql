--
-- Schema PostgreSQL 16 puro — Achadinhos da Tata / Tata Promos
-- Gerado a partir de achados_schema.sql (removendo RLS, meta-comandos do pg_dump 17
-- e referências exclusivas do Supabase, e adicionando tabela de usuários para auth local).
--

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

--
-- Tabela: configuracoes_sistema
--

CREATE TABLE IF NOT EXISTS public.configuracoes_sistema (
    id integer DEFAULT 1 NOT NULL,
    termos_busca text[] DEFAULT ARRAY['smart tv'::text, 'fone bluetooth'::text, 'air fryer'::text, 'ssd'::text, 'aspirador robo'::text, 'notebook'::text, 'monitor gamer'::text, 'cafeteira expresso'::text] NOT NULL,
    desconto_minimo_percentual integer DEFAULT 15 NOT NULL,
    termos_por_ciclo integer DEFAULT 2 NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now(),
    mensagens_por_execucao integer DEFAULT 5 NOT NULL,
    intervalo_disparo_minutos integer DEFAULT 1 NOT NULL,
    grupos_busca jsonb,
    whatsapp_target_jid text,
    regras_horario jsonb,
    enviar_com_imagem boolean DEFAULT true NOT NULL,
    rodape_mensagem text,
    captura_ativa boolean DEFAULT true NOT NULL,
    envios_ativos boolean DEFAULT true NOT NULL,
    preco_minimo numeric(10,2) DEFAULT 0 NOT NULL,
    preco_maximo numeric(10,2) DEFAULT 0 NOT NULL,
    palavras_proibidas text[] DEFAULT ARRAY['usado'::text, 'reembalado'::text, 'pelicula'::text, 'capa protetora'::text] NOT NULL,
    marketplaces_ativos text[] DEFAULT ARRAY['mercadolivre'::text, 'shopee'::text, 'amazon'::text] NOT NULL,
    silencio_ativo boolean DEFAULT false NOT NULL,
    silencio_inicio integer DEFAULT 23 NOT NULL,
    silencio_fim integer DEFAULT 7 NOT NULL,
    gemini_copy_ativa boolean DEFAULT true NOT NULL,
    gemini_instrucao_extra text,
    gemini_modelo text DEFAULT 'gemini-3.5-flash-lite'::text NOT NULL,
    gemini_api_key text,
    gemini_ultimo_erro text,
    antispam_ativo boolean DEFAULT true NOT NULL,
    delay_min_segundos integer DEFAULT 4 NOT NULL,
    delay_max_segundos integer DEFAULT 10 NOT NULL,
    limite_hora_envios integer DEFAULT 12 NOT NULL,
    limite_diario_envios integer DEFAULT 80 NOT NULL,
    diversidade_ativa boolean DEFAULT true NOT NULL,
    cooldown_produto_horas integer DEFAULT 4 NOT NULL,
    janela_sem_repetir integer DEFAULT 8 NOT NULL,
    proximo_indice_busca integer DEFAULT 0 NOT NULL,
    ultima_captura_resumo jsonb,
    CONSTRAINT configuracoes_sistema_pkey PRIMARY KEY (id),
    CONSTRAINT configuracoes_sistema_cooldown_produto_horas_check CHECK (((cooldown_produto_horas >= 0) AND (cooldown_produto_horas <= 72))),
    CONSTRAINT configuracoes_sistema_delay_max_segundos_check CHECK (((delay_max_segundos >= 2) AND (delay_max_segundos <= 45))),
    CONSTRAINT configuracoes_sistema_delay_min_segundos_check CHECK (((delay_min_segundos >= 1) AND (delay_min_segundos <= 30))),
    CONSTRAINT configuracoes_sistema_desconto_minimo_percentual_check CHECK (((desconto_minimo_percentual >= 1) AND (desconto_minimo_percentual <= 95))),
    CONSTRAINT configuracoes_sistema_id_check CHECK ((id = 1)),
    CONSTRAINT configuracoes_sistema_intervalo_disparo_minutos_check CHECK (((intervalo_disparo_minutos >= 0) AND (intervalo_disparo_minutos <= 60))),
    CONSTRAINT configuracoes_sistema_janela_sem_repetir_check CHECK (((janela_sem_repetir >= 0) AND (janela_sem_repetir <= 40))),
    CONSTRAINT configuracoes_sistema_limite_diario_envios_check CHECK (((limite_diario_envios >= 0) AND (limite_diario_envios <= 500))),
    CONSTRAINT configuracoes_sistema_limite_hora_envios_check CHECK (((limite_hora_envios >= 0) AND (limite_hora_envios <= 120))),
    CONSTRAINT configuracoes_sistema_mensagens_por_execucao_check CHECK (((mensagens_por_execucao >= 1) AND (mensagens_por_execucao <= 15))),
    CONSTRAINT configuracoes_sistema_silencio_fim_check CHECK (((silencio_fim >= 0) AND (silencio_fim <= 23))),
    CONSTRAINT configuracoes_sistema_silencio_inicio_check CHECK (((silencio_inicio >= 0) AND (silencio_inicio <= 23))),
    CONSTRAINT configuracoes_sistema_termos_por_ciclo_check CHECK (((termos_por_ciclo >= 1) AND (termos_por_ciclo <= 10)))
);

INSERT INTO public.configuracoes_sistema (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

--
-- Tabela: historico_ofertas
--

CREATE TABLE IF NOT EXISTS public.historico_ofertas (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    marketplace text NOT NULL,
    item_id text NOT NULL,
    titulo text NOT NULL,
    url_original text NOT NULL,
    url_afiliado text NOT NULL,
    imagem_url text,
    preco_anterior numeric(10,2),
    ultimo_preco numeric(10,2) NOT NULL,
    menor_preco_historico numeric(10,2) NOT NULL,
    percentual_desconto integer DEFAULT 0 NOT NULL,
    atualizado_em timestamp with time zone DEFAULT now(),
    CONSTRAINT historico_ofertas_pkey PRIMARY KEY (id),
    CONSTRAINT uq_historico_ofertas_marketplace_item UNIQUE (marketplace, item_id),
    CONSTRAINT historico_ofertas_marketplace_check CHECK ((marketplace = ANY (ARRAY['mercadolivre'::text, 'shopee'::text, 'amazon'::text])))
);

CREATE INDEX IF NOT EXISTS idx_historico_ofertas_marketplace_item
    ON public.historico_ofertas USING btree (marketplace, item_id);

--
-- Tabela: fila_disparos
--

CREATE TABLE IF NOT EXISTS public.fila_disparos (
    id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
    oferta_id bigint,
    mensagem_formatada text NOT NULL,
    imagem_url text,
    status text DEFAULT 'pendente'::text NOT NULL,
    tentativas integer DEFAULT 0 NOT NULL,
    erro_log text,
    criado_em timestamp with time zone DEFAULT now(),
    enviado_em timestamp with time zone,
    grupo_id text,
    CONSTRAINT fila_disparos_pkey PRIMARY KEY (id),
    CONSTRAINT fila_disparos_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'enviado'::text, 'erro'::text]))),
    CONSTRAINT fila_disparos_oferta_id_fkey FOREIGN KEY (oferta_id)
        REFERENCES public.historico_ofertas(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_fila_disparos_grupo_id
    ON public.fila_disparos USING btree (grupo_id)
    WHERE (grupo_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_fila_disparos_pendente
    ON public.fila_disparos USING btree (status, criado_em)
    WHERE (status = 'pendente'::text);

--
-- Tabela: usuarios (autenticação local substituindo Supabase Auth)
--

CREATE TABLE IF NOT EXISTS public.usuarios (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    senha_hash text NOT NULL,
    role text DEFAULT 'admin'::text NOT NULL,
    must_change_password boolean DEFAULT false NOT NULL,
    reset_token_hash text,
    reset_token_expira_em timestamp with time zone,
    criado_em timestamp with time zone DEFAULT now() NOT NULL,
    ultimo_login_em timestamp with time zone,
    CONSTRAINT usuarios_pkey PRIMARY KEY (id),
    CONSTRAINT uq_usuarios_email UNIQUE (email)
);
