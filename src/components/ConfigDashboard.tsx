'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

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
    bancoConectado: boolean;
  };
  regras: {
    descontoMinimoPercentual: number;
    termosBusca: string[];
  };
}

interface ResultadoTeste {
  rota: string;
  status: number;
  dados: unknown;
}

const SESSION_KEY = 'filiados_wpp_cron_secret';

const INTEGRACOES_GUIA = [
  {
    chave: 'supabase' as const,
    nome: 'Supabase (Banco de Dados)',
    descricao: 'Armazena o histórico de preços para evitar ofertas repetidas e gerencia a fila de envios.',
    variaveis: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    dica: 'Use a Project URL limpa (ex.: https://xxxx.supabase.co) sem /dashboard ou caminhos extras.',
  },
  {
    chave: 'whatsapp' as const,
    nome: 'WhatsApp (Evolution API)',
    descricao: 'Envia as ofertas formatadas com imagem e fallback automático para texto no grupo alvo.',
    variaveis: [
      'EVOLUTION_API_URL',
      'EVOLUTION_API_KEY',
      'EVOLUTION_INSTANCE',
      'EVOLUTION_TARGET_JID',
    ],
    dica: 'Cada execução envia até 5 mensagens com intervalo de 1,5s para evitar bloqueios.',
  },
  {
    chave: 'shopee' as const,
    nome: 'Shopee Afiliados (Open API)',
    descricao: 'Busca produtos em oferta via GraphQL oficial com assinatura SHA256 e link rastreado.',
    variaveis: ['SHOPEE_APP_ID', 'SHOPEE_APP_SECRET'],
    dica: 'Já retorna o offerLink pronto com seu ID de afiliado.',
  },
  {
    chave: 'mercadolivre' as const,
    nome: 'Mercado Livre Afiliados',
    descricao: 'Captura ofertas públicas com desconto real e anexa seus parâmetros de afiliado na URL.',
    variaveis: ['ML_AFFILIATE_TAG', 'ML_AFFILIATE_TOOL'],
    dica: 'Se as variáveis ficarem vazias, o conector ainda funciona e retorna a URL limpa.',
  },
  {
    chave: 'amazon' as const,
    nome: 'Amazon PA-API 5.0',
    descricao: 'Consulta itens com preço promocional (SavingBasis) usando assinatura AWS SigV4.',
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

function BadgeStatus({ ativo, carregado }: { ativo?: boolean; carregado: boolean }) {
  if (!carregado) {
    return (
      <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-500">
        Desbloqueie para ver
      </span>
    );
  }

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

export function ConfigDashboard() {
  const [secretInput, setSecretInput] = useState('');
  const [secretAtivo, setSecretAtivo] = useState<string | null>(null);
  const [statusData, setStatusData] = useState<StatusResponse | null>(null);
  const [erroAuth, setErroAuth] = useState<string | null>(null);
  const [carregandoStatus, setCarregandoStatus] = useState(false);

  const [termoTeste, setTermoTeste] = useState('fone bluetooth');
  const [executandoAcao, setExecutandoAcao] = useState<string | null>(null);
  const [resultadoTeste, setResultadoTeste] = useState<ResultadoTeste | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);

  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => 'https://seu-projeto.vercel.app',
  );

  const carregarStatus = useCallback(async (secret: string) => {
    setCarregandoStatus(true);
    setErroAuth(null);

    try {
      const res = await fetch('/api/config/status', {
        headers: { Authorization: `Bearer ${secret}` },
      });

      if (res.status === 401) {
        setErroAuth('CRON_SECRET inválido. Verifique o valor configurado na Vercel.');
        setStatusData(null);
        setSecretAtivo(null);
        sessionStorage.removeItem(SESSION_KEY);
        return;
      }

      if (!res.ok) {
        setErroAuth(`Erro ao consultar status (HTTP ${res.status}).`);
        return;
      }

      const json = (await res.json()) as StatusResponse;
      setStatusData(json);
      setSecretAtivo(secret);
      sessionStorage.setItem(SESSION_KEY, secret);
    } catch {
      setErroAuth('Falha de conexão ao consultar /api/config/status.');
    } finally {
      setCarregandoStatus(false);
    }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(SESSION_KEY);
    if (!saved) return;

    let cancelled = false;
    fetch('/api/config/status', {
      headers: { Authorization: `Bearer ${saved}` },
    })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401) {
            sessionStorage.removeItem(SESSION_KEY);
          }
          return;
        }
        const json = (await res.json()) as StatusResponse;
        if (cancelled) return;
        setStatusData(json);
        setSecretAtivo(saved);
      })
      .catch(() => {
        // Ignora erro silenciosamente na restauração de sessão
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handleDesbloquear(e: React.FormEvent) {
    e.preventDefault();
    const limpo = secretInput.trim();
    if (!limpo) return;
    void carregarStatus(limpo);
  }

  function handleBloquear() {
    sessionStorage.removeItem(SESSION_KEY);
    setSecretAtivo(null);
    setSecretInput('');
    setStatusData(null);
    setResultadoTeste(null);
    setErroAuth(null);
  }

  async function executarRota(rota: string) {
    if (!secretAtivo) return;
    setExecutandoAcao(rota);

    try {
      const res = await fetch(rota, {
        headers: { Authorization: `Bearer ${secretAtivo}` },
      });
      const dados = await res.json().catch(() => ({ erro: 'Resposta não-JSON' }));
      setResultadoTeste({ rota, status: res.status, dados });
      await carregarStatus(secretAtivo);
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

  async function copiarTexto(id: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(id);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      // Clipboard indisponível em contextos não-seguros
    }
  }

  const termosExibidos = statusData?.regras.termosBusca ?? [
    'smart tv',
    'fone bluetooth',
    'air fryer',
    'ssd',
    'aspirador robo',
    'notebook',
    'monitor gamer',
    'cafeteira expresso',
  ];
  const descontoExibido = statusData?.regras.descontoMinimoPercentual ?? 15;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      {/* Cabeçalho */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
                FW
              </span>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-900">
                Filiados WPP — Central de Configurações
              </h1>
            </div>
            <p className="mt-1 text-sm text-zinc-500">
              Painel simples e didático para acompanhar integrações, testar rotas e configurar o cron.
            </p>
          </div>

          {secretAtivo ? (
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Painel desbloqueado
              </span>
              <button
                type="button"
                onClick={() => void carregarStatus(secretAtivo)}
                disabled={carregandoStatus}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
              >
                {carregandoStatus ? 'Atualizando...' : 'Atualizar'}
              </button>
              <button
                type="button"
                onClick={handleBloquear}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50"
              >
                Sair
              </button>
            </div>
          ) : (
            <form onSubmit={handleDesbloquear} className="flex items-center gap-2">
              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Digite seu CRON_SECRET"
                className="w-52 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={carregandoStatus || !secretInput.trim()}
                className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {carregandoStatus ? 'Validando...' : 'Desbloquear'}
              </button>
            </form>
          )}
        </div>
        {erroAuth && (
          <div className="border-t border-red-100 bg-red-50 px-6 py-2.5 text-center text-xs font-medium text-red-700">
            {erroAuth}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        {/* Seção 1: Resumo em Tempo Real */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
              1. Visão Geral do Sistema
            </h2>
            {!secretAtivo && (
              <span className="text-xs text-zinc-400">
                Informe o CRON_SECRET acima para carregar métricas reais
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Banco Supabase</p>
              <p className="mt-1 text-lg font-semibold text-zinc-900">
                {statusData
                  ? statusData.metricas.bancoConectado
                    ? 'Conectado'
                    : 'Desconectado'
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Ofertas no Histórico</p>
              <p className="mt-1 text-lg font-semibold text-zinc-900">
                {statusData ? statusData.metricas.historicoTotal : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Na Fila (Pendentes)</p>
              <p className="mt-1 text-lg font-semibold text-amber-600">
                {statusData ? statusData.metricas.filaPendente : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Disparos Enviados</p>
              <p className="mt-1 text-lg font-semibold text-emerald-600">
                {statusData ? statusData.metricas.filaEnviado : '—'}
              </p>
            </div>
          </div>
        </section>

        {/* Seção 2: Testes Rápidos */}
        <section className="rounded-xl border border-zinc-200 bg-white p-6">
          <h2 className="text-base font-semibold text-zinc-900">
            2. Testes Manuais (1 Clique)
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Valide cada etapa sem esperar o cron-job.org rodar. Requer painel desbloqueado.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!secretAtivo || executandoAcao !== null}
              onClick={() => void executarRota('/api/health')}
              className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {executandoAcao === '/api/health' ? 'Testando...' : 'Testar Saúde (/api/health)'}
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
                disabled={!secretAtivo || executandoAcao !== null}
                onClick={() =>
                  void executarRota(
                    `/api/test-captura?termo=${encodeURIComponent(termoTeste.trim() || 'fone')}`,
                  )
                }
                className="border-l border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {executandoAcao?.startsWith('/api/test-captura')
                  ? 'Buscando...'
                  : 'Testar Captura (Dry-Run)'}
              </button>
            </div>

            <button
              type="button"
              disabled={!secretAtivo || executandoAcao !== null}
              onClick={() => void executarRota('/api/cron/capturar')}
              className="rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {executandoAcao === '/api/cron/capturar'
                ? 'Capturando...'
                : 'Capturar e Enfileirar'}
            </button>

            <button
              type="button"
              disabled={!secretAtivo || executandoAcao !== null}
              onClick={() => void executarRota('/api/cron/disparar')}
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {executandoAcao === '/api/cron/disparar'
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
        </section>

        {/* Seção 3: Integrações e Variáveis de Ambiente */}
        <section>
          <div className="mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
              3. Integrações e Variáveis de Ambiente (Vercel / .env.local)
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Por segurança, chaves e tokens ficam nas variáveis de ambiente da Vercel (Settings → Environment Variables). Após alterar qualquer variável na Vercel, faça um Redeploy.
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
                    <BadgeStatus
                      ativo={statusData?.integracoes[item.chave]}
                      carregado={Boolean(statusData)}
                    />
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
        </section>

        {/* Seção 4: Regras de Busca e Desconto */}
        <section className="rounded-xl border border-zinc-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                4. Regras de Busca e Filtro de Ofertas
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Definidas no arquivo{' '}
                <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">
                  src/config/buscas.ts
                </code>
                . A cada execução do cron de captura, 2 termos são consultados em rotação.
              </p>
            </div>
            <span className="inline-flex w-fit items-center rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800">
              Desconto mínimo: {descontoExibido}% OFF
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {termosExibidos.map((termo) => (
              <span
                key={termo}
                className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700"
              >
                {termo}
              </span>
            ))}
          </div>
        </section>

        {/* Seção 5: Configuração do cron-job.org */}
        <section className="rounded-xl border border-zinc-200 bg-white p-6">
          <h2 className="text-base font-semibold text-zinc-900">
            5. Agendamento Automático (cron-job.org)
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Crie dois jobs do tipo <code className="font-mono text-xs">GET</code> enviando o header{' '}
            <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-700">
              Authorization: Bearer SEU_CRON_SECRET
            </code>
            .
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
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
                  Job 2 · A cada 2–5 min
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
        </section>
      </main>
    </div>
  );
}
