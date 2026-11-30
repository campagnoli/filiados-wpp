'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { GrupoBusca, UltimaCapturaResumo } from '@/lib/configuracoes';
import type { StatusDisparo } from '@/types/ofertas';

type AbaId =
  | 'visao-geral'
  | 'fila'
  | 'cadencia'
  | 'busca'
  | 'desconto'
  | 'conexoes'
  | 'cron'
  | 'usuarios';

interface UsuarioAdmin {
  id: string;
  email: string;
  role?: string;
  criadoEm?: string;
  ultimoLoginEm?: string | null;
}

interface StatusResponse {
  integracoes: {
    supabase: boolean;
    mercadolivre: boolean;
    shopee: boolean;
    amazon: boolean;
    whatsapp: boolean;
    telegram: boolean;
  };
  metricas: {
    historicoTotal: number;
    filaPendente: number;
    filaEnviado: number;
    filaErro: number;
    ultimoEnvioEm: string | null;
    ultimaCapturaEm: string | null;
    bancoConectado: boolean;
  };
  regras: {
    gruposBusca: GrupoBusca[];
    descontoMinimoPercentual: number;
    termosBusca: string[];
    termosPorCiclo: number;
    mensagensPorExecucao: number;
    intervaloDisparoMinutos: number;
    ultimaCapturaResumo?: UltimaCapturaResumo | null;
    origem: 'supabase' | 'padrao';
  };
}

interface ItemFila {
  id: number;
  oferta_id: number;
  mensagem_formatada: string;
  imagem_url: string | null;
  status: StatusDisparo;
  tentativas: number;
  erro_log: string | null;
  criado_em: string;
  enviado_em: string | null;
  historico_ofertas?: {
    titulo?: string;
    marketplace?: string;
    ultimo_preco?: number;
    percentual_desconto?: number;
  } | null;
}

interface ResultadoTeste {
  rota: string;
  status: number;
  dados: unknown;
}

const ABAS: Array<{ id: AbaId; label: string }> = [
  { id: 'visao-geral', label: 'Visão Geral & Testes' },
  { id: 'fila', label: 'Fila de Disparos' },
  { id: 'cadencia', label: 'Cadência de Envios' },
  { id: 'busca', label: 'Busca' },
  { id: 'desconto', label: '% de Desconto' },
  { id: 'conexoes', label: 'Conexões' },
  { id: 'cron', label: 'Agendamento (Cron)' },
  { id: 'usuarios', label: 'Usuários' },
];

const INTEGRACOES_GUIA = [
  {
    chave: 'supabase' as const,
    nome: 'Supabase (Banco de Dados)',
    descricao:
      'Armazena o histórico de preços para evitar ofertas repetidas e gerencia a fila de envios.',
    variaveis: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    dica: 'Use a Project URL limpa (ex.: https://xxxx.supabase.co) sem /dashboard ou caminhos extras.',
  },
  {
    chave: 'whatsapp' as const,
    nome: 'WhatsApp (Evolution API)',
    descricao:
      'Envia as ofertas formatadas com imagem e fallback automático para texto no grupo alvo.',
    variaveis: [
      'EVOLUTION_API_URL',
      'EVOLUTION_API_KEY',
      'EVOLUTION_INSTANCE',
      'EVOLUTION_TARGET_JID',
    ],
    dica: 'Cada execução envia conforme a cadência configurada, com intervalo de 1,5s entre mensagens.',
  },
  {
    chave: 'shopee' as const,
    nome: 'Shopee Afiliados (Open API)',
    descricao:
      'Busca produtos em oferta via GraphQL oficial com assinatura SHA256 e link rastreado.',
    variaveis: ['SHOPEE_APP_ID', 'SHOPEE_APP_SECRET'],
    dica: 'Já retorna o offerLink pronto com seu ID de afiliado.',
  },
  {
    chave: 'mercadolivre' as const,
    nome: 'Mercado Livre Afiliados',
    descricao:
      'Captura ofertas públicas com desconto real e anexa seus parâmetros de afiliado na URL.',
    variaveis: ['ML_AFFILIATE_TAG', 'ML_AFFILIATE_TOOL'],
    dica: 'Se as variáveis ficarem vazias, o conector ainda funciona e retorna a URL limpa.',
  },
  {
    chave: 'amazon' as const,
    nome: 'Amazon PA-API 5.0',
    descricao:
      'Consulta itens com preço promocional (SavingBasis) usando assinatura AWS SigV4.',
    variaveis: ['AMAZON_PARTNER_TAG', 'AMAZON_ACCESS_KEY', 'AMAZON_SECRET_KEY'],
    dica: 'Requer conta ativa no Programa de Associados com acesso à PA-API 5.0.',
  },
  {
    chave: 'telegram' as const,
    nome: 'Telegram Bot (Opcional)',
    descricao: 'Reservado para envio futuro em canais ou grupos do Telegram.',
    variaveis: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
    dica: 'Atualmente o fluxo principal dispara somente via WhatsApp.',
  },
];

function BadgeStatus({ ativo }: { ativo: boolean }) {
  return ativo ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      Configurada
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      Pendente
    </span>
  );
}

function BadgeStatusFila({ status }: { status: StatusDisparo }) {
  if (status === 'enviado') {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
        Enviado
      </span>
    );
  }
  if (status === 'erro') {
    return (
      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
        Erro
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20">
      Pendente
    </span>
  );
}

export function ConfigDashboard() {
  // Autenticação
  const [verificandoSessao, setVerificandoSessao] = useState(true);
  const [usuarioLogado, setUsuarioLogado] = useState<UsuarioAdmin | null>(null);
  const [modoEsqueciSenha, setModoEsqueciSenha] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginSenha, setLoginSenha] = useState('');
  const [enviandoAuth, setEnviandoAuth] = useState(false);
  const [mensagemAuth, setMensagemAuth] = useState<{
    tipo: 'ok' | 'erro';
    texto: string;
  } | null>(null);

  // Dashboard
  const [abaAtiva, setAbaAtiva] = useState<AbaId>('visao-geral');
  const [statusData, setStatusData] = useState<StatusResponse | null>(null);
  const [carregandoStatus, setCarregandoStatus] = useState(false);

  // Testes
  const [termoTeste, setTermoTeste] = useState('fone bluetooth');
  const [executandoAcao, setExecutandoAcao] = useState<string | null>(null);
  const [resultadoTeste, setResultadoTeste] = useState<ResultadoTeste | null>(null);

  // Fila
  const [filtroFila, setFiltroFila] = useState<'todos' | StatusDisparo>('pendente');
  const [itensFila, setItensFila] = useState<ItemFila[]>([]);
  const [carregandoFila, setCarregandoFila] = useState(false);
  const [removendoId, setRemovendoId] = useState<number | null>(null);
  const [mensagemFila, setMensagemFila] = useState<string | null>(null);

  // Regras editáveis
  const [gruposEditaveis, setGruposEditaveis] = useState<GrupoBusca[]>([
    {
      id: 'coisas-para-casa',
      nome: 'Coisas para casa',
      ativo: true,
      termos: ['roupa de cama', 'jogo de panelas', 'air fryer', 'aspirador robo', 'organizador'],
    },
    {
      id: 'coisas-para-pets',
      nome: 'Coisas para pets',
      ativo: true,
      termos: ['racao cachorro', 'racao gato', 'arranhador gato', 'cama pet', 'brinquedo cachorro'],
    },
  ]);
  const [novoGrupoNome, setNovoGrupoNome] = useState('');
  const [novosTermosPorGrupo, setNovosTermosPorGrupo] = useState<Record<string, string>>({});
  const [termosPorCiclo, setTermosPorCiclo] = useState(2);
  const [descontoMinimo, setDescontoMinimo] = useState(15);
  const [mensagensPorExecucao, setMensagensPorExecucao] = useState(5);
  const [intervaloDisparoMinutos, setIntervaloDisparoMinutos] = useState(1);
  const [salvandoRegras, setSalvandoRegras] = useState(false);
  const [feedbackRegras, setFeedbackRegras] = useState<{
    tipo: 'ok' | 'erro';
    texto: string;
  } | null>(null);

  // Usuários
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [carregandoUsuarios, setCarregandoUsuarios] = useState(false);
  const [novoUsuarioEmail, setNovoUsuarioEmail] = useState('');
  const [novoUsuarioSenha, setNovoUsuarioSenha] = useState('');
  const [criandoUsuario, setCriandoUsuario] = useState(false);
  const [feedbackUsuario, setFeedbackUsuario] = useState<{
    tipo: 'ok' | 'erro';
    texto: string;
  } | null>(null);

  const [copiado, setCopiado] = useState<string | null>(null);

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => 'https://seu-projeto.vercel.app',
  );

  const aplicarStatus = useCallback((json: StatusResponse) => {
    setStatusData(json);
    if (Array.isArray(json.regras.gruposBusca) && json.regras.gruposBusca.length > 0) {
      setGruposEditaveis(json.regras.gruposBusca);
    }
    setTermosPorCiclo(json.regras.termosPorCiclo);
    setDescontoMinimo(json.regras.descontoMinimoPercentual);
    setMensagensPorExecucao(json.regras.mensagensPorExecucao);
    setIntervaloDisparoMinutos(json.regras.intervaloDisparoMinutos);
  }, []);

  const carregarStatus = useCallback(async () => {
    setCarregandoStatus(true);
    try {
      const res = await fetch('/api/config/status', { credentials: 'same-origin' });
      if (res.status === 401) {
        setUsuarioLogado(null);
        setStatusData(null);
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as StatusResponse;
      aplicarStatus(json);
    } finally {
      setCarregandoStatus(false);
    }
  }, [aplicarStatus]);

  const carregarFila = useCallback(async (status: 'todos' | StatusDisparo) => {
    setCarregandoFila(true);
    setMensagemFila(null);

    try {
      const query = status === 'todos' ? '' : `?status=${status}`;
      const res = await fetch(`/api/fila${query}`, { credentials: 'same-origin' });
      const json = (await res.json()) as { itens?: ItemFila[]; error?: string };
      if (!res.ok) {
        setMensagemFila(json.error ?? 'Erro ao carregar fila.');
        return;
      }
      setItensFila(json.itens ?? []);
    } catch {
      setMensagemFila('Falha de rede ao buscar itens da fila.');
    } finally {
      setCarregandoFila(false);
    }
  }, []);

  const carregarUsuarios = useCallback(async () => {
    setCarregandoUsuarios(true);
    try {
      const res = await fetch('/api/usuarios', { credentials: 'same-origin' });
      const json = (await res.json()) as { usuarios?: UsuarioAdmin[]; error?: string };
      if (res.ok && json.usuarios) {
        setUsuarios(json.usuarios);
      }
    } finally {
      setCarregandoUsuarios(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          setUsuarioLogado(null);
          return;
        }
        const json = (await res.json()) as { user?: UsuarioAdmin };
        if (cancelled || !json.user) return;
        setUsuarioLogado(json.user);

        const statusRes = await fetch('/api/config/status', {
          credentials: 'same-origin',
        });
        if (!cancelled && statusRes.ok) {
          const statusJson = (await statusRes.json()) as StatusResponse;
          if (!cancelled) aplicarStatus(statusJson);
        }
      })
      .catch(() => {
        if (!cancelled) setUsuarioLogado(null);
      })
      .finally(() => {
        if (!cancelled) setVerificandoSessao(false);
      });

    return () => {
      cancelled = true;
    };
  }, [aplicarStatus]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setEnviandoAuth(true);
    setMensagemAuth(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: loginEmail, password: loginSenha }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        user?: UsuarioAdmin;
        error?: string;
      };

      if (!res.ok || !json.user) {
        setMensagemAuth({
          tipo: 'erro',
          texto: json.error ?? 'E-mail ou senha inválidos.',
        });
        return;
      }

      setUsuarioLogado(json.user);
      setLoginSenha('');
      await carregarStatus();
    } catch {
      setMensagemAuth({ tipo: 'erro', texto: 'Falha de rede ao fazer login.' });
    } finally {
      setEnviandoAuth(false);
    }
  }

  async function handleEsqueciSenha(e: React.FormEvent) {
    e.preventDefault();
    setEnviandoAuth(true);
    setMensagemAuth(null);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setMensagemAuth({
          tipo: 'erro',
          texto: json.error ?? 'Erro ao solicitar redefinição.',
        });
        return;
      }

      setMensagemAuth({
        tipo: 'ok',
        texto:
          json.message ??
          'Se o e-mail estiver cadastrado, enviaremos o link de redefinição.',
      });
    } catch {
      setMensagemAuth({
        tipo: 'erro',
        texto: 'Falha de rede ao solicitar redefinição.',
      });
    } finally {
      setEnviandoAuth(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    setUsuarioLogado(null);
    setStatusData(null);
    setResultadoTeste(null);
    setItensFila([]);
    setUsuarios([]);
    setMensagemAuth(null);
  }

  function handleTrocarAba(novaAba: AbaId) {
    setAbaAtiva(novaAba);
    if (novaAba === 'fila') {
      void carregarFila(filtroFila);
    } else if (novaAba === 'usuarios') {
      void carregarUsuarios();
    }
  }

  async function executarRota(rota: string) {
    setExecutandoAcao(rota);
    try {
      const res = await fetch(rota, { credentials: 'same-origin' });
      const dados = await res.json().catch(() => ({ erro: 'Resposta não-JSON' }));
      setResultadoTeste({ rota, status: res.status, dados });
      await carregarStatus();
    } catch (err) {
      setResultadoTeste({
        rota,
        status: 0,
        dados: { erro: err instanceof Error ? err.message : 'Erro de rede' },
      });
    } finally {
      setExecutandoAcao(null);
    }
  }

  async function excluirItemFila(id: number) {
    setRemovendoId(id);
    setMensagemFila(null);

    try {
      const res = await fetch(`/api/fila?id=${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setMensagemFila(json.error ?? 'Erro ao excluir item.');
        return;
      }
      setItensFila((prev) => prev.filter((item) => item.id !== id));
      await carregarStatus();
    } finally {
      setRemovendoId(null);
    }
  }

  async function limparFilaPorStatus(status: StatusDisparo) {
    setCarregandoFila(true);
    setMensagemFila(null);

    try {
      const res = await fetch(`/api/fila?status=${status}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setMensagemFila(json.error ?? 'Erro ao limpar fila.');
        return;
      }
      await Promise.all([carregarFila(filtroFila), carregarStatus()]);
      setMensagemFila(`Itens com status "${status}" removidos da fila.`);
    } finally {
      setCarregandoFila(false);
    }
  }

  function criarSlugGrupo(nome: string): string {
    return nome
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  function adicionarGrupo() {
    const nome = novoGrupoNome.trim();
    if (!nome) return;
    const baseId = criarSlugGrupo(nome) || 'grupo';
    const idUnico = gruposEditaveis.some((g) => g.id === baseId)
      ? `${baseId}-${Date.now()}`
      : baseId;

    setGruposEditaveis((prev) => [
      ...prev,
      { id: idUnico, nome, ativo: true, termos: [] },
    ]);
    setNovoGrupoNome('');
  }

  function alternarGrupoAtivo(grupoId: string) {
    setGruposEditaveis((prev) =>
      prev.map((g) => (g.id === grupoId ? { ...g, ativo: !g.ativo } : g)),
    );
  }

  function excluirGrupo(grupoId: string) {
    setGruposEditaveis((prev) => prev.filter((g) => g.id !== grupoId));
  }

  function adicionarTermoAoGrupo(grupoId: string) {
    const limpo = (novosTermosPorGrupo[grupoId] ?? '').trim().toLowerCase();
    if (!limpo) return;

    setGruposEditaveis((prev) =>
      prev.map((g) => {
        if (g.id !== grupoId || g.termos.includes(limpo)) return g;
        return { ...g, termos: [...g.termos, limpo] };
      }),
    );
    setNovosTermosPorGrupo((prev) => ({ ...prev, [grupoId]: '' }));
  }

  function removerTermoDoGrupo(grupoId: string, termo: string) {
    setGruposEditaveis((prev) =>
      prev.map((g) =>
        g.id === grupoId
          ? { ...g, termos: g.termos.filter((t) => t !== termo) }
          : g,
      ),
    );
  }

  const totalTermosAtivos = gruposEditaveis
    .filter((g) => g.ativo)
    .reduce((acc, g) => acc + g.termos.length, 0);

  async function salvarRegras() {
    setSalvandoRegras(true);
    setFeedbackRegras(null);

    try {
      const res = await fetch('/api/config/regras', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          gruposBusca: gruposEditaveis,
          descontoMinimoPercentual: descontoMinimo,
          termosPorCiclo,
          mensagensPorExecucao,
          intervaloDisparoMinutos,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        regras?: StatusResponse['regras'];
      };

      if (!res.ok) {
        setFeedbackRegras({
          tipo: 'erro',
          texto: json.error ?? `Erro ao salvar (HTTP ${res.status}).`,
        });
        return;
      }

      if (json.regras) {
        if (Array.isArray(json.regras.gruposBusca) && json.regras.gruposBusca.length > 0) {
          setGruposEditaveis(json.regras.gruposBusca);
        }
        setTermosPorCiclo(json.regras.termosPorCiclo);
        setDescontoMinimo(json.regras.descontoMinimoPercentual);
        setMensagensPorExecucao(json.regras.mensagensPorExecucao);
        setIntervaloDisparoMinutos(json.regras.intervaloDisparoMinutos);
      }

      setFeedbackRegras({
        tipo: 'ok',
        texto: 'Configurações salvas no Supabase e já ativas!',
      });
      await carregarStatus();
    } catch {
      setFeedbackRegras({
        tipo: 'erro',
        texto: 'Falha de rede ao salvar configurações.',
      });
    } finally {
      setSalvandoRegras(false);
    }
  }

  async function handleCriarUsuario(e: React.FormEvent) {
    e.preventDefault();
    setCriandoUsuario(true);
    setFeedbackUsuario(null);

    try {
      const res = await fetch('/api/usuarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: novoUsuarioEmail,
          password: novoUsuarioSenha,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        usuario?: UsuarioAdmin;
      };

      if (!res.ok) {
        setFeedbackUsuario({
          tipo: 'erro',
          texto: json.error ?? 'Erro ao criar usuário.',
        });
        return;
      }

      setNovoUsuarioEmail('');
      setNovoUsuarioSenha('');
      setFeedbackUsuario({
        tipo: 'ok',
        texto: `Administrador ${json.usuario?.email ?? ''} criado com sucesso!`,
      });
      await carregarUsuarios();
    } catch {
      setFeedbackUsuario({
        tipo: 'erro',
        texto: 'Falha de rede ao criar usuário.',
      });
    } finally {
      setCriandoUsuario(false);
    }
  }

  async function handleExcluirUsuario(id: string, email: string) {
    setFeedbackUsuario(null);
    const res = await fetch(`/api/usuarios?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setFeedbackUsuario({
        tipo: 'erro',
        texto: json.error ?? 'Erro ao excluir usuário.',
      });
      return;
    }

    setFeedbackUsuario({
      tipo: 'ok',
      texto: `Usuário ${email} removido.`,
    });
    await carregarUsuarios();
  }

  async function copiarTexto(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      // Clipboard indisponível
    }
  }

  if (verificandoSessao) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
        Verificando sessão...
      </div>
    );
  }

  if (!usuarioLogado) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
              FW
            </span>
            <div>
              <h1 className="text-lg font-semibold text-zinc-900">Filiados WPP</h1>
              <p className="text-xs text-zinc-500">
                {modoEsqueciSenha
                  ? 'Recuperação de senha administrativa'
                  : 'Acesso administrativo ao painel'}
              </p>
            </div>
          </div>

          {modoEsqueciSenha ? (
            <form onSubmit={handleEsqueciSenha} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-800">
                  E-mail cadastrado
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              {mensagemAuth && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    mensagemAuth.tipo === 'ok'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {mensagemAuth.texto}
                </div>
              )}

              <button
                type="submit"
                disabled={enviandoAuth}
                className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {enviandoAuth ? 'Enviando...' : 'Enviar Link de Redefinição'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setModoEsqueciSenha(false);
                  setMensagemAuth(null);
                }}
                className="w-full text-center text-xs font-medium text-zinc-600 hover:text-zinc-900"
              >
                Voltar para o login
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-zinc-800">
                  E-mail
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="admin@seudominio.com"
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-zinc-800">
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setModoEsqueciSenha(true);
                      setMensagemAuth(null);
                    }}
                    className="text-xs font-medium text-zinc-600 hover:text-zinc-900"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <input
                  type="password"
                  required
                  value={loginSenha}
                  onChange={(e) => setLoginSenha(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              {mensagemAuth && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    mensagemAuth.tipo === 'ok'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {mensagemAuth.texto}
                </div>
              )}

              <button
                type="submit"
                disabled={enviandoAuth}
                className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {enviandoAuth ? 'Entrando...' : 'Entrar'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      {/* Cabeçalho */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
                FW
              </span>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-900">
                Filiados WPP — Configurações &amp; Fila
              </h1>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Conectado como <strong className="text-zinc-700">{usuarioLogado.email}</strong> (Admin)
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void carregarStatus()}
              disabled={carregandoStatus}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
            >
              {carregandoStatus ? 'Atualizando...' : 'Atualizar'}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50"
            >
              Sair
            </button>
          </div>
        </div>

        {/* Navegação por Abas */}
        <div className="mx-auto max-w-5xl px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Abas de configuração">
            {ABAS.map((aba) => {
              const ativa = abaAtiva === aba.id;
              return (
                <button
                  key={aba.id}
                  type="button"
                  onClick={() => handleTrocarAba(aba.id)}
                  className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${
                    ativa
                      ? 'border-zinc-900 text-zinc-900'
                      : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800'
                  }`}
                >
                  {aba.label}
                  {aba.id === 'fila' && statusData && statusData.metricas.filaPendente > 0 && (
                    <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      {statusData.metricas.filaPendente}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {/* ABA 1: VISÃO GERAL & TESTES */}
        {abaAtiva === 'visao-geral' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Banco Supabase</p>
                <p className="mt-1 text-base font-semibold text-zinc-900">
                  {statusData
                    ? statusData.metricas.bancoConectado
                      ? 'Conectado'
                      : 'Desconectado'
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Histórico</p>
                <p className="mt-1 text-base font-semibold text-zinc-900">
                  {statusData ? statusData.metricas.historicoTotal : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Na Fila</p>
                <p className="mt-1 text-base font-semibold text-amber-600">
                  {statusData ? statusData.metricas.filaPendente : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Enviados</p>
                <p className="mt-1 text-base font-semibold text-emerald-600">
                  {statusData ? statusData.metricas.filaEnviado : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Última Captura</p>
                <p className="mt-1 text-xs font-semibold text-zinc-900">
                  {statusData?.metricas.ultimaCapturaEm
                    ? new Date(statusData.metricas.ultimaCapturaEm).toLocaleString('pt-BR')
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <p className="text-xs text-zinc-500">Último Envio</p>
                <p className="mt-1 text-xs font-semibold text-zinc-900">
                  {statusData?.metricas.ultimoEnvioEm
                    ? new Date(statusData.metricas.ultimoEnvioEm).toLocaleString('pt-BR')
                    : '—'}
                </p>
              </div>
            </div>

            {statusData?.regras.ultimaCapturaResumo && (
              <div className="rounded-xl border border-zinc-200 bg-white px-5 py-3.5 text-xs text-zinc-600">
                <span className="font-semibold text-zinc-900">
                  Última captura registrada (
                  {new Date(
                    statusData.regras.ultimaCapturaResumo.executadoEm,
                  ).toLocaleString('pt-BR')}
                  ):
                </span>{' '}
                termos{' '}
                <span className="font-mono text-zinc-800">
                  {statusData.regras.ultimaCapturaResumo.termos.join(', ')}
                </span>{' '}
                · {statusData.regras.ultimaCapturaResumo.analisadas} analisadas ·{' '}
                <strong className="text-emerald-700">
                  {statusData.regras.ultimaCapturaResumo.novas} novas
                </strong>{' '}
                · {statusData.regras.ultimaCapturaResumo.quedasDePreco} quedas ·{' '}
                {statusData.regras.ultimaCapturaResumo.ignoradas} já conhecidas ·{' '}
                <strong>
                  {statusData.regras.ultimaCapturaResumo.enfileiradas} enfileiradas
                </strong>
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <h2 className="text-base font-semibold text-zinc-900">
                Testes Manuais (1 Clique)
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Valide cada etapa manualmente sem esperar o cron-job.org.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/health')}
                  className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
                >
                  {executandoAcao === '/api/health' ? 'Testando...' : 'Testar Saúde'}
                </button>

                <div className="flex items-center overflow-hidden rounded-lg border border-zinc-200">
                  <input
                    type="text"
                    value={termoTeste}
                    onChange={(e) => setTermoTeste(e.target.value)}
                    placeholder="termo (ex: fone)"
                    className="w-40 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={executandoAcao !== null}
                    onClick={() =>
                      void executarRota(
                        `/api/test-captura?termo=${encodeURIComponent(termoTeste.trim() || 'fone')}`,
                      )
                    }
                    className="border-l border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50"
                  >
                    {executandoAcao?.startsWith('/api/test-captura')
                      ? 'Buscando...'
                      : 'Testar Captura (Dry-Run)'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/cron/capturar')}
                  className="rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {executandoAcao === '/api/cron/capturar'
                    ? 'Capturando...'
                    : 'Capturar e Enfileirar'}
                </button>

                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/cron/disparar?manual=1')}
                  className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {executandoAcao?.startsWith('/api/cron/disparar')
                    ? 'Disparando...'
                    : 'Disparar Fila WhatsApp'}
                </button>
              </div>

              {resultadoTeste && (
                <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-950 p-4 text-zinc-100">
                  <div className="mb-2 flex items-center justify-between text-xs text-zinc-400">
                    <span className="font-mono">{resultadoTeste.rota}</span>
                    <span
                      className={
                        resultadoTeste.status >= 200 && resultadoTeste.status < 300
                          ? 'font-semibold text-emerald-400'
                          : 'font-semibold text-red-400'
                      }
                    >
                      HTTP {resultadoTeste.status}
                    </span>
                  </div>
                  <pre className="max-h-72 overflow-auto font-mono text-xs leading-relaxed">
                    {JSON.stringify(resultadoTeste.dados, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 2: FILA DE DISPAROS */}
        {abaAtiva === 'fila' && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Gerenciar Fila de Disparos
                </h2>
                <p className="mt-0.5 text-sm text-zinc-500">
                  Visualize e exclua ofertas pendentes antes do envio, ou limpe registros antigos.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['pendente', 'enviado', 'erro', 'todos'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setFiltroFila(st);
                      void carregarFila(st);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                      filtroFila === st
                        ? 'bg-zinc-900 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void carregarFila(filtroFila)}
                disabled={carregandoFila}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                {carregandoFila ? 'Carregando...' : 'Recarregar Lista'}
              </button>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void limparFilaPorStatus('pendente')}
                  disabled={carregandoFila}
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                >
                  Limpar pendentes
                </button>
                <button
                  type="button"
                  onClick={() => void limparFilaPorStatus('enviado')}
                  disabled={carregandoFila}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Limpar enviados
                </button>
                <button
                  type="button"
                  onClick={() => void limparFilaPorStatus('erro')}
                  disabled={carregandoFila}
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  Limpar erros
                </button>
              </div>
            </div>

            {mensagemFila && (
              <div className="rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700">
                {mensagemFila}
              </div>
            )}

            {itensFila.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
                Nenhum item encontrado na fila para o filtro &ldquo;{filtroFila}&rdquo;.
              </div>
            ) : (
              <div className="space-y-3">
                {itensFila.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-start"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-zinc-400">#{item.id}</span>
                        <BadgeStatusFila status={item.status} />
                        {item.historico_ofertas?.marketplace && (
                          <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-medium uppercase text-zinc-700">
                            {item.historico_ofertas.marketplace}
                          </span>
                        )}
                        <span className="text-xs text-zinc-400">
                          Tentativas: {item.tentativas} · Criado em{' '}
                          {new Date(item.criado_em).toLocaleString('pt-BR')}
                        </span>
                      </div>

                      {item.historico_ofertas?.titulo && (
                        <p className="text-sm font-semibold text-zinc-900">
                          {item.historico_ofertas.titulo}
                        </p>
                      )}

                      <p className="whitespace-pre-line rounded-lg bg-zinc-50 p-2.5 text-xs text-zinc-600">
                        {item.mensagem_formatada}
                      </p>

                      {item.erro_log && (
                        <p className="text-xs font-medium text-red-600">
                          Erro: {item.erro_log}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={removendoId === item.id}
                      onClick={() => void excluirItemFila(item.id)}
                      className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      {removendoId === item.id ? 'Excluindo...' : 'Excluir'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ABA 3: CADÊNCIA DE ENVIOS */}
        {abaAtiva === 'cadencia' && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Cadência de Envios (Mensagens por Minuto)
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Controle quantas mensagens são enviadas automaticamente por ciclo e o intervalo mínimo entre disparos.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5">
                <label
                  htmlFor="msgs-por-execucao"
                  className="block text-sm font-medium text-zinc-800"
                >
                  Mensagens por disparo (1 a 15)
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Quantidade máxima de ofertas enviadas de cada vez ao grupo do WhatsApp.
                </p>
                <input
                  id="msgs-por-execucao"
                  type="number"
                  min={1}
                  max={15}
                  value={mensagensPorExecucao}
                  onChange={(e) => setMensagensPorExecucao(Number(e.target.value))}
                  className="mt-3 w-28 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5">
                <label
                  htmlFor="intervalo-minutos"
                  className="block text-sm font-medium text-zinc-800"
                >
                  Intervalo mínimo em minutos (0 a 60)
                </label>
                <p className="mt-1 text-xs text-zinc-500">
                  Tempo de espera entre disparos automáticos. Use 0 para enviar sempre que o cron chamar.
                </p>
                <input
                  id="intervalo-minutos"
                  type="number"
                  min={0}
                  max={60}
                  value={intervaloDisparoMinutos}
                  onChange={(e) => setIntervaloDisparoMinutos(Number(e.target.value))}
                  className="mt-3 w-28 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white p-4 text-xs text-zinc-600 space-y-1">
              <p className="font-semibold text-zinc-800">Resumo da regra configurada:</p>
              <p>
                Enviar até <strong>{mensagensPorExecucao}</strong> mensagem(ns) a cada{' '}
                <strong>
                  {intervaloDisparoMinutos === 0
                    ? 'chamada do cron'
                    : `${intervaloDisparoMinutos} minuto(s)`}
                </strong>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
              <button
                type="button"
                disabled={salvandoRegras}
                onClick={() => void salvarRegras()}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {salvandoRegras ? 'Salvando...' : 'Salvar Cadência de Envios'}
              </button>
            </div>

            {feedbackRegras && (
              <div
                className={`rounded-lg px-4 py-3 text-xs font-medium ${
                  feedbackRegras.tipo === 'ok'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {feedbackRegras.texto}
              </div>
            )}
          </div>
        )}

        {/* ABA 4: GRUPOS DE BUSCA */}
        {abaAtiva === 'busca' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  Grupos de Busca
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  Organize seus produtos por categoria (ex.: &ldquo;Coisas para casa&rdquo;, &ldquo;Coisas para pets&rdquo;). Você pode pausar um grupo inteiro ou editar os itens dentro dele.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={novoGrupoNome}
                  onChange={(e) => setNovoGrupoNome(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      adicionarGrupo();
                    }
                  }}
                  placeholder="Nome do novo grupo (ex.: Cozinha, Jardim...)"
                  className="w-full max-w-sm rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={adicionarGrupo}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
                >
                  Criar Grupo
                </button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {gruposEditaveis.map((grupo) => (
                <div
                  key={grupo.id}
                  className={`flex flex-col justify-between rounded-xl border p-5 transition ${
                    grupo.ativo
                      ? 'border-zinc-200 bg-white'
                      : 'border-zinc-200 bg-zinc-50/70 opacity-75'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-900">
                          {grupo.nome}
                        </h3>
                        <p className="text-xs text-zinc-500">
                          {grupo.termos.length}{' '}
                          {grupo.termos.length === 1 ? 'item' : 'itens'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => alternarGrupoAtivo(grupo.id)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                            grupo.ativo
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                              : 'bg-zinc-200 text-zinc-600'
                          }`}
                        >
                          {grupo.ativo ? 'Ativo' : 'Pausado'}
                        </button>
                        <button
                          type="button"
                          onClick={() => excluirGrupo(grupo.id)}
                          className="rounded-lg px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50"
                        >
                          Excluir
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {grupo.termos.length === 0 ? (
                        <span className="text-xs text-zinc-400">
                          Nenhum item neste grupo ainda.
                        </span>
                      ) : (
                        grupo.termos.map((termo) => (
                          <span
                            key={termo}
                            className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-800"
                          >
                            {termo}
                            <button
                              type="button"
                              onClick={() => removerTermoDoGrupo(grupo.id, termo)}
                              className="ml-0.5 text-zinc-400 hover:text-red-600"
                              title={`Remover ${termo}`}
                            >
                              ×
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex gap-2 border-t border-zinc-100 pt-3">
                    <input
                      type="text"
                      value={novosTermosPorGrupo[grupo.id] ?? ''}
                      onChange={(e) =>
                        setNovosTermosPorGrupo((prev) => ({
                          ...prev,
                          [grupo.id]: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          adicionarTermoAoGrupo(grupo.id);
                        }
                      }}
                      placeholder={`Adicionar item em "${grupo.nome}"...`}
                      className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => adicionarTermoAoGrupo(grupo.id)}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                    >
                      Adicionar
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <label
                    htmlFor="termos-por-ciclo"
                    className="block text-sm font-medium text-zinc-800"
                  >
                    Termos consultados por execução do cron (1 a 10)
                  </label>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    Total de termos ativos nos grupos: <strong>{totalTermosAtivos}</strong>. Recomendado: 2 por ciclo.
                  </p>
                </div>
                <input
                  id="termos-por-ciclo"
                  type="number"
                  min={1}
                  max={10}
                  value={termosPorCiclo}
                  onChange={(e) => setTermosPorCiclo(Number(e.target.value))}
                  className="w-24 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  disabled={salvandoRegras || totalTermosAtivos === 0}
                  onClick={() => void salvarRegras()}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {salvandoRegras ? 'Salvando...' : 'Salvar Grupos de Busca'}
                </button>
              </div>

              {feedbackRegras && (
                <div
                  className={`rounded-lg px-4 py-3 text-xs font-medium ${
                    feedbackRegras.tipo === 'ok'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {feedbackRegras.texto}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 5: % DE DESCONTO */}
        {abaAtiva === 'desconto' && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Configurações de % de Desconto
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Apenas produtos com desconto real igual ou superior a este percentual entram no histórico e vão para a fila do WhatsApp.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-800">
                  Desconto mínimo exigido
                </span>
                <span className="rounded-lg bg-zinc-900 px-3 py-1 text-sm font-bold text-white">
                  {descontoMinimo}% OFF
                </span>
              </div>

              <input
                type="range"
                min={5}
                max={80}
                step={1}
                value={descontoMinimo}
                onChange={(e) => setDescontoMinimo(Number(e.target.value))}
                className="mt-4 w-full accent-zinc-900"
              />

              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="desconto-numero" className="text-xs text-zinc-600">
                  Ou digite o valor exato (1% a 95%):
                </label>
                <input
                  id="desconto-numero"
                  type="number"
                  min={1}
                  max={95}
                  value={descontoMinimo}
                  onChange={(e) => setDescontoMinimo(Number(e.target.value))}
                  className="w-20 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white p-4 text-xs text-zinc-600 space-y-1">
              <p className="font-semibold text-zinc-800">Como o filtro funciona:</p>
              <p>1. O produto precisa ter preço atual maior que zero e preço anterior maior que o atual.</p>
              <p>2. Se o percentual calculado for menor que {descontoMinimo}%, ele é descartado.</p>
              <p>3. Se o produto já foi enviado antes, ele só volta para a fila se o preço cair novamente.</p>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
              <button
                type="button"
                disabled={salvandoRegras}
                onClick={() => void salvarRegras()}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {salvandoRegras ? 'Salvando...' : 'Salvar % de Desconto'}
              </button>
            </div>

            {feedbackRegras && (
              <div
                className={`rounded-lg px-4 py-3 text-xs font-medium ${
                  feedbackRegras.tipo === 'ok'
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'bg-red-50 text-red-700'
                }`}
              >
                {feedbackRegras.texto}
              </div>
            )}
          </div>
        )}

        {/* ABA 6: CONEXÕES */}
        {abaAtiva === 'conexoes' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <h2 className="text-base font-semibold text-zinc-900">
                Conexões e Variáveis de Ambiente
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Por segurança, chaves e tokens são configurados na Vercel (Settings → Environment Variables). Após alterar qualquer variável na Vercel, faça um Redeploy.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {INTEGRACOES_GUIA.map((item) => (
                <div
                  key={item.chave}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-900">{item.nome}</h3>
                      <BadgeStatus ativo={Boolean(statusData?.integracoes[item.chave])} />
                    </div>
                    <p className="mt-1.5 text-sm text-zinc-600">{item.descricao}</p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.variaveis.map((v) => (
                        <code
                          key={v}
                          className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs text-zinc-700"
                        >
                          {v}
                        </code>
                      ))}
                    </div>
                  </div>

                  <p className="mt-4 border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                    {item.dica}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ABA 7: AGENDAMENTO (CRON) */}
        {abaAtiva === 'cron' && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Agendamento Automático (cron-job.org)
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Configure dois jobs do tipo <code className="font-mono text-xs">GET</code> enviando o header{' '}
                <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">
                  Authorization: Bearer SEU_CRON_SECRET
                </code>
                .
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Job 1 · A cada 10–15 min
                  </span>
                  <button
                    type="button"
                    onClick={() => void copiarTexto('job1', `${origin}/api/cron/capturar`)}
                    className="text-xs font-medium text-zinc-700 underline hover:text-zinc-900"
                  >
                    {copiado === 'job1' ? 'Copiado!' : 'Copiar URL'}
                  </button>
                </div>
                <p className="mt-1 text-sm font-medium text-zinc-900">Capturar e Deduplicar</p>
                <code className="mt-2 block break-all rounded bg-white p-2 font-mono text-xs text-zinc-700 ring-1 ring-zinc-200">
                  {origin}/api/cron/capturar
                </code>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Job 2 · A cada 1–2 min
                  </span>
                  <button
                    type="button"
                    onClick={() => void copiarTexto('job2', `${origin}/api/cron/disparar`)}
                    className="text-xs font-medium text-zinc-700 underline hover:text-zinc-900"
                  >
                    {copiado === 'job2' ? 'Copiado!' : 'Copiar URL'}
                  </button>
                </div>
                <p className="mt-1 text-sm font-medium text-zinc-900">Disparar Fila WhatsApp</p>
                <code className="mt-2 block break-all rounded bg-white p-2 font-mono text-xs text-zinc-700 ring-1 ring-zinc-200">
                  {origin}/api/cron/disparar
                </code>
              </div>
            </div>
          </div>
        )}

        {/* ABA 8: USUÁRIOS (TODOS SÃO ADMIN) */}
        {abaAtiva === 'usuarios' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <h2 className="text-base font-semibold text-zinc-900">
                Novo Usuário Administrador
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Todo usuário cadastrado tem acesso completo ao painel (Admin).
              </p>

              <form
                onSubmit={handleCriarUsuario}
                className="mt-4 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={novoUsuarioEmail}
                    onChange={(e) => setNovoUsuarioEmail(e.target.value)}
                    placeholder="novo@admin.com"
                    className="mt-1 w-64 rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    Senha (mín. 6 caracteres)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={novoUsuarioSenha}
                    onChange={(e) => setNovoUsuarioSenha(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1 w-52 rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={criandoUsuario}
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {criandoUsuario ? 'Criando...' : 'Criar Usuário'}
                </button>
              </form>

              {feedbackUsuario && (
                <div
                  className={`mt-4 rounded-lg px-4 py-2.5 text-xs font-medium ${
                    feedbackUsuario.tipo === 'ok'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {feedbackUsuario.texto}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Usuários Cadastrados ({usuarios.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void carregarUsuarios()}
                  disabled={carregandoUsuarios}
                  className="rounded-lg border border-zinc-200 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  {carregandoUsuarios ? 'Atualizando...' : 'Atualizar'}
                </button>
              </div>

              <div className="divide-y divide-zinc-100">
                {usuarios.map((u) => {
                  const ehVoce = u.id === usuarioLogado.id;
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between py-3 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-zinc-900">{u.email}</span>
                          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            Admin
                          </span>
                          {ehVoce && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Você
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400">
                          Último login:{' '}
                          {u.ultimoLoginEm
                            ? new Date(u.ultimoLoginEm).toLocaleString('pt-BR')
                            : 'Nunca'}
                        </p>
                      </div>

                      {!ehVoce && (
                        <button
                          type="button"
                          onClick={() => void handleExcluirUsuario(u.id, u.email)}
                          className="rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
