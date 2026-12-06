'use client';

import Image from 'next/image';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { FilaDisparosTab, type ItemFila } from '@/components/FilaDisparosTab';
import { PaginacaoBar } from '@/components/PaginacaoBar';
import type {
  GrupoBusca,
  RegraHorario,
  UltimaCapturaResumo,
} from '@/lib/configuracoes';
import type {
  HistoricoOfertaRow,
  Marketplace,
  StatusDisparo,
} from '@/types/ofertas';

type AbaId =
  | 'visao-geral'
  | 'fila'
  | 'historico'
  | 'conexoes'
  | 'cadencia'
  | 'gemini'
  | 'busca'
  | 'desconto'
  | 'cron'
  | 'usuarios';

type SubAbaConexoes = 'whatsapp' | 'variaveis';
type SubAbaBusca = 'grupos' | 'horarios';

interface UsuarioAdmin {
  id: string;
  email: string;
  mustChangePassword?: boolean;
  role?: string;
  criadoEm?: string;
  ultimoLoginEm?: string | null;
}

interface WhatsAppStatusResponse {
  instancia?: string;
  conectado?: boolean;
  state?: string;
  qrCodeBase64?: string | null;
  pairingCode?: string | null;
  targetJidAtual?: string;
  grupos?: Array<{ id: string; subject: string }>;
  gruposErro?: string | null;
  error?: string;
}

interface StatusResponse {
  integracoes: {
    supabase: boolean;
    mercadolivre: boolean;
    shopee: boolean;
    amazon: boolean;
    whatsapp: boolean;
    telegram: boolean;
    gemini?: boolean;
  };
  metricas: {
    historicoTotal: number;
    filaPendente: number;
    filaEnviado: number;
    filaErro: number;
    enviadosNaHora?: number;
    enviadosHoje?: number;
    primeiroEnvioNaHoraEm?: string | null;
    ultimoEnvioEm: string | null;
    ultimaCapturaEm: string | null;
    bancoConectado: boolean;
  };
  diagnosticoDisparo?: {
    estado:
      | 'ativo'
      | 'pausado_manual'
      | 'silencio'
      | 'limite_hora'
      | 'limite_dia'
      | 'fila_vazia';
    mensagem: string;
  };
  regras: {
    gruposBusca: GrupoBusca[];
    regrasHorario?: RegraHorario[];
    descontoMinimoPercentual: number;
    termosBusca: string[];
    termosPorCiclo: number;
    mensagensPorExecucao: number;
    intervaloDisparoMinutos: number;
    enviarComImagem?: boolean;
    rodapeMensagem?: string;
    capturaAtiva?: boolean;
    enviosAtivos?: boolean;
    precoMinimo?: number;
    precoMaximo?: number;
    palavrasProibidas?: string[];
    marketplacesAtivos?: Marketplace[];
    silencioAtivo?: boolean;
    silencioInicio?: number;
    silencioFim?: number;
    antiSpamAtivo?: boolean;
    delayMinSegundos?: number;
    delayMaxSegundos?: number;
    limiteHoraEnvios?: number;
    limiteDiarioEnvios?: number;
    diversidadeAtiva?: boolean;
    cooldownProdutoHoras?: number;
    janelaSemRepetir?: number;
    geminiCopyAtiva?: boolean;
    geminiInstrucaoExtra?: string;
    geminiModelo?: string;
    geminiKeyConfigurada?: boolean;
    geminiUltimoErro?: string | null;
    ultimaCapturaResumo?: UltimaCapturaResumo | null;
    origem: 'supabase' | 'padrao';
  };
}

interface ResultadoTeste {
  rota: string;
  status: number;
  dados: unknown;
}

const ABAS: Array<{ id: AbaId; label: string }> = [
  { id: 'visao-geral', label: 'Visão Geral' },
  { id: 'fila', label: 'Fila de Disparos' },
  { id: 'historico', label: 'Histórico' },
  { id: 'conexoes', label: 'Conexões e WhatsApp' },
  { id: 'cadencia', label: 'Cadência e Mensagem' },
  { id: 'gemini', label: 'Gemini IA' },
  { id: 'busca', label: 'Grupos de Busca' },
  { id: 'desconto', label: 'Filtros e Preço' },
  { id: 'cron', label: 'Cron Job' },
  { id: 'usuarios', label: 'Usuários' },
];

function IconeAba({ id }: { id: AbaId }) {
  const cls = 'h-4 w-4 shrink-0';
  switch (id) {
    case 'visao-geral':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z" />
        </svg>
      );
    case 'fila':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
        </svg>
      );
    case 'historico':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
          <path d="M12 7v5l4 2" />
        </svg>
      );
    case 'conexoes':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      );
    case 'cadencia':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6l4 2" />
        </svg>
      );
    case 'gemini':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3Z" />
        </svg>
      );
    case 'busca':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      );
    case 'desconto':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M19 5 5 19M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm11 11a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" />
        </svg>
      );
    case 'cron':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      );
    case 'usuarios':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
  }
}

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
      'Captura ofertas com desconto real e anexa seus parâmetros de afiliado na URL.',
    variaveis: [
      'ML_AFFILIATE_TAG',
      'ML_AFFILIATE_TOOL',
      'ML_CLIENT_ID',
      'ML_CLIENT_SECRET',
    ],
    dica: 'O endpoint de busca exige OAuth (ML_CLIENT_ID e ML_CLIENT_SECRET de developers.mercadolivre.com.br).',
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
  {
    chave: 'gemini' as const,
    nome: 'Google Gemini (gemini-3.5-flash-lite)',
    descricao:
      'Gera chamadas criativas e persuasivas no lugar do título bruto do produto.',
    variaveis: ['GEMINI_API_KEY'],
    dica: 'Configure a chave do Google AI Studio na Vercel para ativar as chamadas por IA.',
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
  const [subAbaConexoes, setSubAbaConexoes] = useState<SubAbaConexoes>('whatsapp');
  const [subAbaBusca, setSubAbaBusca] = useState<SubAbaBusca>('grupos');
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
      nome: 'Casa e Decoração',
      ativo: true,
      termos: ['roupa de cama', 'jogo de panelas', 'air fryer', 'aspirador robo', 'organizador'],
    },
    {
      id: 'coisas-para-pets',
      nome: 'Mundo Pet',
      ativo: true,
      termos: ['racao cachorro', 'racao gato', 'arranhador gato', 'cama pet', 'brinquedo cachorro'],
    },
  ]);
  const [novoGrupoNome, setNovoGrupoNome] = useState('');
  const [editandoGrupoId, setEditandoGrupoId] = useState<string | null>(null);
  const [novosTermosPorGrupo, setNovosTermosPorGrupo] = useState<Record<string, string>>({});
  const [regrasHorarioEditaveis, setRegrasHorarioEditaveis] = useState<RegraHorario[]>([
    {
      id: 'manha',
      nome: 'Manhã',
      horaInicio: 6,
      horaFim: 11,
      grupoIds: ['coisas-para-pets'],
      ativo: true,
    },
    {
      id: 'tarde',
      nome: 'Tarde',
      horaInicio: 12,
      horaFim: 17,
      grupoIds: ['coisas-para-casa'],
      ativo: true,
    },
    {
      id: 'noite',
      nome: 'Noite / Madrugada (Alternado)',
      horaInicio: 18,
      horaFim: 5,
      grupoIds: ['coisas-para-pets', 'coisas-para-casa'],
      ativo: true,
    },
  ]);
  const [termosPorCiclo, setTermosPorCiclo] = useState(2);
  const [descontoMinimo, setDescontoMinimo] = useState(15);
  const [mensagensPorExecucao, setMensagensPorExecucao] = useState(5);
  const [intervaloDisparoMinutos, setIntervaloDisparoMinutos] = useState(1);
  const [enviarComImagem, setEnviarComImagem] = useState(true);
  const [rodapeMensagem, setRodapeMensagem] = useState('');
  const [capturaAtiva, setCapturaAtiva] = useState(true);
  const [enviosAtivos, setEnviosAtivos] = useState(true);
  const [precoMinimo, setPrecoMinimo] = useState(0);
  const [precoMaximo, setPrecoMaximo] = useState(0);
  const [palavrasProibidas, setPalavrasProibidas] = useState<string[]>([
    'usado',
    'reembalado',
    'pelicula',
    'capa protetora',
  ]);
  const [novaPalavraProibida, setNovaPalavraProibida] = useState('');
  const [marketplacesAtivos, setMarketplacesAtivos] = useState<Marketplace[]>([
    'mercadolivre',
    'shopee',
    'amazon',
  ]);
  const [silencioAtivo, setSilencioAtivo] = useState(false);
  const [silencioInicio, setSilencioInicio] = useState(23);
  const [silencioFim, setSilencioFim] = useState(7);
  const [antiSpamAtivo, setAntiSpamAtivo] = useState(true);
  const [delayMinSegundos, setDelayMinSegundos] = useState(4);
  const [delayMaxSegundos, setDelayMaxSegundos] = useState(10);
  const [limiteHoraEnvios, setLimiteHoraEnvios] = useState(12);
  const [limiteDiarioEnvios, setLimiteDiarioEnvios] = useState(80);
  const [diversidadeAtiva, setDiversidadeAtiva] = useState(true);
  const [cooldownProdutoHoras, setCooldownProdutoHoras] = useState(4);
  const [janelaSemRepetir, setJanelaSemRepetir] = useState(8);
  const [geminiCopyAtiva, setGeminiCopyAtiva] = useState(true);
  const [geminiInstrucaoExtra, setGeminiInstrucaoExtra] = useState('');
  const [geminiModelo, setGeminiModelo] = useState('gemini-3.5-flash-lite');
  const [geminiApiKeyInput, setGeminiApiKeyInput] = useState('');
  const [geminiTituloTeste, setGeminiTituloTeste] = useState(
    'Jogo de Toalhas de Banho 4 Peças 100% Algodão',
  );
  const [testandoGemini, setTestandoGemini] = useState(false);
  const [resultadoGemini, setResultadoGemini] = useState<{
    ok: boolean;
    chamada?: string;
    preview?: string;
    erro?: string;
    modelo?: string;
  } | null>(null);

  // Histórico de Ofertas
  const [historicoItens, setHistoricoItens] = useState<
    Array<HistoricoOfertaRow & { ultimo_envio_em?: string | null }>
  >([]);
  const [historicoPage, setHistoricoPage] = useState(1);
  const [historicoPageSize, setHistoricoPageSize] = useState(20);
  const [historicoTotal, setHistoricoTotal] = useState(0);
  const [historicoTotalPages, setHistoricoTotalPages] = useState(1);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [filtroHistoricoQ, setFiltroHistoricoQ] = useState('');
  const [filtroHistoricoMp, setFiltroHistoricoMp] = useState<'todos' | Marketplace>('todos');
  const [reenviandoId, setReenviandoId] = useState<number | null>(null);
  const [feedbackHistorico, setFeedbackHistorico] = useState<string | null>(null);

  const [alterandoPausa, setAlterandoPausa] = useState<'captura' | 'envios' | null>(null);
  const [erroPausa, setErroPausa] = useState<string | null>(null);
  const [salvandoRegras, setSalvandoRegras] = useState(false);
  const [feedbackRegras, setFeedbackRegras] = useState<{
    tipo: 'ok' | 'erro';
    texto: string;
  } | null>(null);

  // Usuários & Primeiro Acesso
  const [novaSenhaPrimeiroAcesso, setNovaSenhaPrimeiroAcesso] = useState('');
  const [confirmarSenhaPrimeiroAcesso, setConfirmarSenhaPrimeiroAcesso] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const [erroTrocaSenha, setErroTrocaSenha] = useState<string | null>(null);

  // WhatsApp & QR Code
  const [whatsStatus, setWhatsStatus] = useState<WhatsAppStatusResponse | null>(null);
  const [carregandoWhats, setCarregandoWhats] = useState(false);
  const [filtroGrupoWhats, setFiltroGrupoWhats] = useState('');
  const [targetJidInput, setTargetJidInput] = useState('');
  const [salvandoJid, setSalvandoJid] = useState(false);
  const [feedbackWhats, setFeedbackWhats] = useState<{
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
  const [agoraTickMs, setAgoraTickMs] = useState<number>(0);

  useEffect(() => {
    const atualizar = () => setAgoraTickMs(Date.now());
    atualizar();
    const timer = window.setInterval(atualizar, 15_000);
    return () => window.clearInterval(timer);
  }, []);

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
    if (Array.isArray(json.regras.regrasHorario) && json.regras.regrasHorario.length > 0) {
      setRegrasHorarioEditaveis(json.regras.regrasHorario);
    }
    setTermosPorCiclo(json.regras.termosPorCiclo);
    setDescontoMinimo(json.regras.descontoMinimoPercentual);
    setMensagensPorExecucao(json.regras.mensagensPorExecucao);
    setIntervaloDisparoMinutos(json.regras.intervaloDisparoMinutos);
    if (typeof json.regras.enviarComImagem === 'boolean') {
      setEnviarComImagem(json.regras.enviarComImagem);
    }
    if (typeof json.regras.rodapeMensagem === 'string') {
      setRodapeMensagem(json.regras.rodapeMensagem);
    }
    if (typeof json.regras.capturaAtiva === 'boolean') {
      setCapturaAtiva(json.regras.capturaAtiva);
    }
    if (typeof json.regras.enviosAtivos === 'boolean') {
      setEnviosAtivos(json.regras.enviosAtivos);
    }
    if (typeof json.regras.precoMinimo === 'number') {
      setPrecoMinimo(json.regras.precoMinimo);
    }
    if (typeof json.regras.precoMaximo === 'number') {
      setPrecoMaximo(json.regras.precoMaximo);
    }
    if (Array.isArray(json.regras.palavrasProibidas)) {
      setPalavrasProibidas(json.regras.palavrasProibidas);
    }
    if (Array.isArray(json.regras.marketplacesAtivos) && json.regras.marketplacesAtivos.length > 0) {
      setMarketplacesAtivos(json.regras.marketplacesAtivos);
    }
    if (typeof json.regras.silencioAtivo === 'boolean') {
      setSilencioAtivo(json.regras.silencioAtivo);
    }
    if (typeof json.regras.silencioInicio === 'number') {
      setSilencioInicio(json.regras.silencioInicio);
    }
    if (typeof json.regras.silencioFim === 'number') {
      setSilencioFim(json.regras.silencioFim);
    }
    if (typeof json.regras.antiSpamAtivo === 'boolean') {
      setAntiSpamAtivo(json.regras.antiSpamAtivo);
    }
    if (typeof json.regras.delayMinSegundos === 'number') {
      setDelayMinSegundos(json.regras.delayMinSegundos);
    }
    if (typeof json.regras.delayMaxSegundos === 'number') {
      setDelayMaxSegundos(json.regras.delayMaxSegundos);
    }
    if (typeof json.regras.limiteHoraEnvios === 'number') {
      setLimiteHoraEnvios(json.regras.limiteHoraEnvios);
    }
    if (typeof json.regras.limiteDiarioEnvios === 'number') {
      setLimiteDiarioEnvios(json.regras.limiteDiarioEnvios);
    }
    if (typeof json.regras.diversidadeAtiva === 'boolean') {
      setDiversidadeAtiva(json.regras.diversidadeAtiva);
    }
    if (typeof json.regras.cooldownProdutoHoras === 'number') {
      setCooldownProdutoHoras(json.regras.cooldownProdutoHoras);
    }
    if (typeof json.regras.janelaSemRepetir === 'number') {
      setJanelaSemRepetir(json.regras.janelaSemRepetir);
    }
    if (typeof json.regras.geminiCopyAtiva === 'boolean') {
      setGeminiCopyAtiva(json.regras.geminiCopyAtiva);
    }
    if (typeof json.regras.geminiInstrucaoExtra === 'string') {
      setGeminiInstrucaoExtra(json.regras.geminiInstrucaoExtra);
    }
    if (typeof json.regras.geminiModelo === 'string' && json.regras.geminiModelo) {
      setGeminiModelo(json.regras.geminiModelo);
    }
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

  const carregarFila = useCallback(
    async (
      status: 'todos' | StatusDisparo,
      opcoes?: { dataInicio?: string; dataFim?: string },
    ) => {
      setCarregandoFila(true);
      setMensagemFila(null);

      try {
        const params = new URLSearchParams();
        if (status !== 'todos') params.set('status', status);
        if (opcoes?.dataInicio) params.set('dataInicio', opcoes.dataInicio);
        if (opcoes?.dataFim) params.set('dataFim', opcoes.dataFim);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`/api/fila${query}`, {
          credentials: 'same-origin',
        });
        const json = (await res.json()) as {
          itens?: ItemFila[];
          error?: string;
        };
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
    },
    [],
  );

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

  const carregarWhatsApp = useCallback(async () => {
    setCarregandoWhats(true);
    setFeedbackWhats(null);
    try {
      const res = await fetch('/api/whatsapp', { credentials: 'same-origin' });
      const json = (await res.json()) as WhatsAppStatusResponse;
      setWhatsStatus(json);
      if (json.targetJidAtual !== undefined) {
        setTargetJidInput(json.targetJidAtual);
      }
      if (!res.ok && json.error) {
        setFeedbackWhats({ tipo: 'erro', texto: json.error });
      }
    } catch {
      setFeedbackWhats({
        tipo: 'erro',
        texto: 'Falha de rede ao consultar WhatsApp.',
      });
    } finally {
      setCarregandoWhats(false);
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

  const carregarHistorico = useCallback(
    async (
      q = '',
      mp: 'todos' | Marketplace = 'todos',
      page = 1,
      pageSize = 20,
    ) => {
      setCarregandoHistorico(true);
      setFeedbackHistorico(null);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (mp !== 'todos') params.set('marketplace', mp);
        params.set('page', String(page));
        params.set('pageSize', String(pageSize));
        const res = await fetch(`/api/historico?${params.toString()}`, {
          credentials: 'same-origin',
        });
        const json = (await res.json()) as {
          itens?: Array<HistoricoOfertaRow & { ultimo_envio_em?: string | null }>;
          total?: number;
          page?: number;
          totalPages?: number;
          error?: string;
        };
        if (res.ok && json.itens) {
          setHistoricoItens(json.itens);
          setHistoricoTotal(json.total ?? json.itens.length);
          setHistoricoPage(json.page ?? page);
          setHistoricoTotalPages(json.totalPages ?? 1);
        } else if (json.error) {
          setFeedbackHistorico(json.error);
        }
      } finally {
        setCarregandoHistorico(false);
      }
    },
    [],
  );

  function handleTrocarAba(novaAba: AbaId) {
    setAbaAtiva(novaAba);
    if (novaAba === 'fila') {
      void carregarFila(filtroFila);
    } else if (novaAba === 'historico') {
      void carregarHistorico(filtroHistoricoQ, filtroHistoricoMp, 1, historicoPageSize);
    } else if (novaAba === 'usuarios') {
      void carregarUsuarios();
    } else if (novaAba === 'conexoes') {
      void carregarWhatsApp();
    }
  }

  async function handleTrocarSenhaPrimeiroAcesso(e: React.FormEvent) {
    e.preventDefault();
    setErroTrocaSenha(null);

    if (novaSenhaPrimeiroAcesso.length < 6) {
      setErroTrocaSenha('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (novaSenhaPrimeiroAcesso !== confirmarSenhaPrimeiroAcesso) {
      setErroTrocaSenha('As senhas não coincidem.');
      return;
    }

    setTrocandoSenha(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ password: novaSenhaPrimeiroAcesso }),
      });

      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErroTrocaSenha(json.error ?? 'Erro ao atualizar senha.');
        return;
      }

      setUsuarioLogado((prev) =>
        prev ? { ...prev, mustChangePassword: false } : null,
      );
      setNovaSenhaPrimeiroAcesso('');
      setConfirmarSenhaPrimeiroAcesso('');
      await carregarStatus();
    } catch {
      setErroTrocaSenha('Falha de rede ao atualizar senha.');
    } finally {
      setTrocandoSenha(false);
    }
  }

  async function salvarTargetJid(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoJid(true);
    setFeedbackWhats(null);

    try {
      const res = await fetch('/api/whatsapp', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ targetJid: targetJidInput }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        targetJid?: string;
      };
      if (!res.ok) {
        setFeedbackWhats({
          tipo: 'erro',
          texto: json.error ?? 'Erro ao salvar JID.',
        });
        return;
      }
      setFeedbackWhats({
        tipo: 'ok',
        texto: `Grupo atualizado para ${json.targetJid}!`,
      });
      await carregarWhatsApp();
    } catch {
      setFeedbackWhats({ tipo: 'erro', texto: 'Falha de rede ao salvar JID.' });
    } finally {
      setSalvandoJid(false);
    }
  }

  async function acaoWhatsApp(action: 'logout' | 'restart') {
    setCarregandoWhats(true);
    setFeedbackWhats(null);
    try {
      await fetch('/api/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action }),
      });
      await carregarWhatsApp();
    } finally {
      setCarregandoWhats(false);
    }
  }

  async function alternarPausa(tipo: 'captura' | 'envios') {
    setAlterandoPausa(tipo);
    setErroPausa(null);

    const payload =
      tipo === 'captura'
        ? { capturaAtiva: !capturaAtiva }
        : { enviosAtivos: !enviosAtivos };

    try {
      const res = await fetch('/api/config/pausa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErroPausa(json.error ?? 'Erro ao atualizar estado de pausa.');
        return;
      }

      if (tipo === 'captura') {
        setCapturaAtiva((prev) => !prev);
      } else {
        setEnviosAtivos((prev) => !prev);
      }
      await carregarStatus();
    } catch {
      setErroPausa('Falha de rede ao alterar pausa.');
    } finally {
      setAlterandoPausa(null);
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

  async function excluirItensFilaEmLote(ids: number[]) {
    if (ids.length === 0) return;
    setMensagemFila(null);

    try {
      const res = await fetch(`/api/fila?ids=${ids.join(',')}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setMensagemFila(json.error ?? 'Erro ao excluir itens selecionados.');
        return;
      }
      const removidos = new Set(ids);
      setItensFila((prev) => prev.filter((item) => !removidos.has(item.id)));
      setMensagemFila(
        `${ids.length} ${ids.length === 1 ? 'item removido' : 'itens removidos'} da fila.`,
      );
      await carregarStatus();
    } catch {
      setMensagemFila('Falha de rede ao excluir itens selecionados.');
    }
  }

  async function moverItensFilaGrupo(
    ids: number[],
    grupoId: string | null,
  ): Promise<boolean> {
    if (ids.length === 0) return false;
    setMensagemFila(null);

    try {
      const res = await fetch('/api/fila', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ ids, grupoId }),
      });

      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMensagemFila(json.error ?? 'Erro ao mover item de grupo.');
        return false;
      }

      const alterados = new Set(ids);
      setItensFila((prev) =>
        prev.map((item) =>
          alterados.has(item.id) ? { ...item, grupo_id: grupoId } : item,
        ),
      );
      const nomeGrupo = grupoId
        ? (gruposEditaveis.find((g) => g.id === grupoId)?.nome ?? grupoId)
        : 'classificação automática';
      setMensagemFila(
        `${ids.length} ${ids.length === 1 ? 'oferta movida' : 'ofertas movidas'} para "${nomeGrupo}".`,
      );
      return true;
    } catch {
      setMensagemFila('Falha de rede ao mover oferta de grupo.');
      return false;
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
    const entrada = novosTermosPorGrupo[grupoId] ?? '';
    const novosItens = Array.from(
      new Set(
        entrada
          .split(/[,;\n]+/)
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      ),
    );
    if (novosItens.length === 0) return;

    setGruposEditaveis((prev) =>
      prev.map((g) => {
        if (g.id !== grupoId) return g;
        const apenasNovos = novosItens.filter((item) => !g.termos.includes(item));
        if (apenasNovos.length === 0) return g;
        return { ...g, termos: [...g.termos, ...apenasNovos] };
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

  function adicionarFaixaHorario() {
    setRegrasHorarioEditaveis((prev) => [
      ...prev,
      {
        id: `faixa-${Date.now()}`,
        nome: 'Nova Faixa',
        horaInicio: 8,
        horaFim: 12,
        grupoIds: gruposEditaveis.filter((g) => g.ativo).map((g) => g.id),
        ativo: true,
      },
    ]);
  }

  function atualizarFaixaHorario(
    faixaId: string,
    patch: Partial<RegraHorario>,
  ) {
    setRegrasHorarioEditaveis((prev) =>
      prev.map((f) => (f.id === faixaId ? { ...f, ...patch } : f)),
    );
  }

  function alternarGrupoNaFaixa(faixaId: string, grupoId: string) {
    setRegrasHorarioEditaveis((prev) =>
      prev.map((f) => {
        if (f.id !== faixaId) return f;
        const existe = f.grupoIds.includes(grupoId);
        return {
          ...f,
          grupoIds: existe
            ? f.grupoIds.filter((id) => id !== grupoId)
            : [...f.grupoIds, grupoId],
        };
      }),
    );
  }

  function excluirFaixaHorario(faixaId: string) {
    setRegrasHorarioEditaveis((prev) => prev.filter((f) => f.id !== faixaId));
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
          regrasHorario: regrasHorarioEditaveis,
          descontoMinimoPercentual: descontoMinimo,
          termosPorCiclo,
          mensagensPorExecucao,
          intervaloDisparoMinutos,
          enviarComImagem,
          rodapeMensagem,
          precoMinimo,
          precoMaximo,
          palavrasProibidas,
          marketplacesAtivos,
          silencioAtivo,
          silencioInicio,
          silencioFim,
          antiSpamAtivo,
          delayMinSegundos,
          delayMaxSegundos,
          limiteHoraEnvios,
          limiteDiarioEnvios,
          diversidadeAtiva,
          cooldownProdutoHoras,
          janelaSemRepetir,
          geminiCopyAtiva,
          geminiInstrucaoExtra,
          geminiModelo,
          geminiApiKey: geminiApiKeyInput.trim() || undefined,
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
        if (Array.isArray(json.regras.regrasHorario) && json.regras.regrasHorario.length > 0) {
          setRegrasHorarioEditaveis(json.regras.regrasHorario);
        }
        setTermosPorCiclo(json.regras.termosPorCiclo);
        setDescontoMinimo(json.regras.descontoMinimoPercentual);
        setMensagensPorExecucao(json.regras.mensagensPorExecucao);
        setIntervaloDisparoMinutos(json.regras.intervaloDisparoMinutos);
        if (typeof json.regras.enviarComImagem === 'boolean') {
          setEnviarComImagem(json.regras.enviarComImagem);
        }
        if (typeof json.regras.rodapeMensagem === 'string') {
          setRodapeMensagem(json.regras.rodapeMensagem);
        }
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

  async function reenviarOfertaHistorico(ofertaId: number, titulo: string) {
    setReenviandoId(ofertaId);
    setFeedbackHistorico(null);
    try {
      const res = await fetch('/api/historico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ ofertaId }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedbackHistorico(json.error ?? 'Erro ao reenviar oferta para a fila.');
        return;
      }
      setFeedbackHistorico(`"${titulo}" adicionada novamente na Fila de Disparos!`);
      await carregarStatus();
    } finally {
      setReenviandoId(null);
    }
  }

  function adicionarPalavraProibida() {
    const limpo = novaPalavraProibida.trim().toLowerCase();
    if (!limpo) return;
    if (!palavrasProibidas.includes(limpo)) {
      setPalavrasProibidas((prev) => [...prev, limpo]);
    }
    setNovaPalavraProibida('');
  }

  function removerPalavraProibida(palavra: string) {
    setPalavrasProibidas((prev) => prev.filter((p) => p !== palavra));
  }

  function alternarMarketplaceAtivo(mp: Marketplace) {
    setMarketplacesAtivos((prev) => {
      if (prev.includes(mp)) {
        return prev.length > 1 ? prev.filter((m) => m !== mp) : prev;
      }
      return [...prev, mp];
    });
  }

  async function testarGeminiCopy() {
    setTestandoGemini(true);
    setResultadoGemini(null);
    try {
      const res = await fetch('/api/gemini/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          titulo: geminiTituloTeste,
          modelo: geminiModelo,
          apiKey: geminiApiKeyInput.trim() || undefined,
          instrucaoExtra: geminiInstrucaoExtra,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        chamadaGerada?: string;
        mensagemCompletaPreview?: string;
        modeloUsado?: string;
        error?: string;
      };
      if (!res.ok) {
        setResultadoGemini({
          ok: false,
          erro: json.error ?? 'Falha ao testar Gemini.',
          modelo: json.modeloUsado,
        });
        return;
      }
      setResultadoGemini({
        ok: true,
        chamada: json.chamadaGerada,
        preview: json.mensagemCompletaPreview,
        modelo: json.modeloUsado,
      });
    } finally {
      setTestandoGemini(false);
    }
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
            <Image
              src="/icone.jpg"
              alt="Filiados WPP"
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg object-cover"
            />
            <div>
              <h1 className="text-lg font-semibold text-zinc-900">
                Gestão Tata Promos
              </h1>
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

  if (usuarioLogado.mustChangePassword) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <Image
              src="/icone.jpg"
              alt="Filiados WPP"
              width={36}
              height={36}
              className="h-9 w-9 rounded-lg object-cover"
            />
            <div>
              <h1 className="text-lg font-semibold text-zinc-900">
                Primeiro Acesso
              </h1>
              <p className="text-xs text-zinc-500">
                Defina sua senha definitiva para continuar ({usuarioLogado.email})
              </p>
            </div>
          </div>

          <form onSubmit={handleTrocarSenhaPrimeiroAcesso} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-zinc-800">
                Nova senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={novaSenhaPrimeiroAcesso}
                onChange={(e) => setNovaSenhaPrimeiroAcesso(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-800">
                Confirmar nova senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmarSenhaPrimeiroAcesso}
                onChange={(e) => setConfirmarSenhaPrimeiroAcesso(e.target.value)}
                placeholder="Repita a nova senha"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            {erroTrocaSenha && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {erroTrocaSenha}
              </div>
            )}

            <button
              type="submit"
              disabled={trocandoSenha}
              className="w-full rounded-lg bg-[#162C4E] py-2.5 text-sm font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50"
            >
              {trocandoSenha ? 'Salvando...' : 'Salvar Nova Senha e Entrar'}
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-800"
            >
              Sair da conta
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      {/* Cabeçalho fixo com efeito vidro */}
      <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src="/icone.jpg"
              alt="Gestão Tata Promos"
              width={38}
              height={38}
              className="h-9.5 w-9.5 shrink-0 rounded-xl object-cover ring-1 ring-zinc-200"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 sm:text-lg">
                  Gestão Tata Promos
                </h1>
                {statusData?.diagnosticoDisparo && (
                  <span
                    className={`hidden items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline-flex ${
                      statusData.diagnosticoDisparo.estado === 'ativo'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                        : statusData.diagnosticoDisparo.estado === 'silencio'
                          ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20'
                          : 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        statusData.diagnosticoDisparo.estado === 'ativo'
                          ? 'bg-emerald-500'
                          : statusData.diagnosticoDisparo.estado === 'silencio'
                            ? 'bg-indigo-500'
                            : 'bg-amber-500'
                      }`}
                    />
                    {statusData.diagnosticoDisparo.estado === 'ativo'
                      ? 'Operando'
                      : statusData.diagnosticoDisparo.estado === 'silencio'
                        ? 'Silêncio'
                        : statusData.diagnosticoDisparo.estado === 'limite_dia'
                          ? 'Meta do dia batida'
                          : statusData.diagnosticoDisparo.estado === 'limite_hora'
                            ? 'Aguardando hora'
                            : statusData.diagnosticoDisparo.estado === 'pausado_manual'
                              ? 'Pausado'
                              : 'Fila vazia'}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-zinc-500">
                Conectado como <strong className="text-zinc-700">{usuarioLogado.email}</strong> (Admin)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
            <a
              href="/Manual-Gestao-Tata-Promos.pdf"
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir manual ilustrado de utilização em PDF"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#162C4E]/20 bg-[#162C4E]/5 px-3 py-1.5 text-xs font-medium text-[#162C4E] transition hover:bg-[#162C4E]/10"
            >
              <svg
                className="h-3.5 w-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
              </svg>
              Manual (PDF)
            </a>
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
      </header>

      {/* Navegação em Pílulas (responsiva: grade 2 colunas no mobile, pílulas no desktop) */}
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        <nav
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-white p-2 shadow-2xs sm:flex sm:flex-wrap sm:items-center"
          aria-label="Abas de configuração"
        >
          {ABAS.map((aba) => {
            const ativa = abaAtiva === aba.id;
            return (
              <button
                key={aba.id}
                type="button"
                onClick={() => handleTrocarAba(aba.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wide transition sm:justify-start sm:gap-2 sm:px-3.5 sm:text-xs ${
                  ativa
                    ? 'bg-[#162C4E] text-white shadow-xs'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                <IconeAba id={aba.id} />
                <span className="truncate">{aba.label}</span>
                {aba.id === 'fila' && statusData && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:text-[11px] ${
                      ativa
                        ? 'bg-white/20 text-white'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {statusData.metricas.filaPendente}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        {/* ABA 1: VISÃO GERAL E TESTES */}
        {abaAtiva === 'visao-geral' && (
          <div className="space-y-6">
            {/* Controle Rápido de Pausa */}
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        Captura Automática
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          capturaAtiva
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                            : 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20'
                        }`}
                      >
                        {capturaAtiva ? 'Ativa' : 'Pausada'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {capturaAtiva
                        ? 'Buscando novas ofertas nos ciclos do cron.'
                        : 'Cron de captura ignorado até você retomar.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={alterandoPausa !== null}
                    onClick={() => void alternarPausa('captura')}
                    className={`w-full shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:w-auto ${
                      capturaAtiva
                        ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    } disabled:opacity-50`}
                  >
                    {alterandoPausa === 'captura'
                      ? 'Salvando...'
                      : capturaAtiva
                        ? 'Pausar Captura'
                        : 'Retomar Captura'}
                  </button>
                </div>

                <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-900">
                        Envios no WhatsApp
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          enviosAtivos
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                            : 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20'
                        }`}
                      >
                        {enviosAtivos ? 'Ativos' : 'Pausados'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {enviosAtivos
                        ? 'Disparando mensagens da fila para o grupo.'
                        : 'Disparos automáticos parados até você retomar.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={alterandoPausa !== null}
                    onClick={() => void alternarPausa('envios')}
                    className={`w-full shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:w-auto ${
                      enviosAtivos
                        ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    } disabled:opacity-50`}
                  >
                    {alterandoPausa === 'envios'
                      ? 'Salvando...'
                      : enviosAtivos
                        ? 'Pausar Envios'
                        : 'Retomar Envios'}
                  </button>
                </div>
              </div>

              {statusData?.diagnosticoDisparo && (
                <div
                  className={`flex flex-col justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center ${
                    statusData.diagnosticoDisparo.estado === 'ativo'
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                      : statusData.diagnosticoDisparo.estado === 'silencio' ||
                          statusData.diagnosticoDisparo.estado === 'limite_hora' ||
                          statusData.diagnosticoDisparo.estado === 'limite_dia'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700'
                  }`}
                >
                  <span>
                    <strong>Status do disparador:</strong>{' '}
                    {statusData.diagnosticoDisparo.mensagem}
                  </span>
                  {(statusData.diagnosticoDisparo.estado === 'limite_hora' ||
                    statusData.diagnosticoDisparo.estado === 'limite_dia' ||
                    statusData.diagnosticoDisparo.estado === 'silencio') && (
                    <button
                      type="button"
                      onClick={() => handleTrocarAba('cadencia')}
                      className="w-fit shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Ajustar em Cadência
                    </button>
                  )}
                </div>
              )}

              {erroPausa && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {erroPausa}
                </div>
              )}
            </div>

            {/* Barras de progresso de ritmo diário e por hora */}
            {statusData && (limiteDiarioEnvios > 0 || limiteHoraEnvios > 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {limiteDiarioEnvios > 0 && (
                  <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-zinc-800">
                        Meta de envios hoje
                      </span>
                      <span className="font-mono font-semibold text-[#162C4E]">
                        {statusData.metricas.enviadosHoje ?? 0} / {limiteDiarioEnvios}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#162C4E] to-emerald-600 transition-all duration-500"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((statusData.metricas.enviadosHoje ?? 0) /
                                limiteDiarioEnvios) *
                                100,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      Distribuído ao longo do dia até o horário de silêncio ({silencioAtivo ? `${silencioInicio}h` : 'desativado'}).
                    </p>
                  </div>
                )}

                {limiteHoraEnvios > 0 && (() => {
                  const primeiroIso = statusData.metricas.primeiroEnvioNaHoraEm;
                  const inicioHoraMs = primeiroIso ? new Date(primeiroIso).getTime() : NaN;
                  const fimHoraMs = Number.isFinite(inicioHoraMs)
                    ? inicioHoraMs + 3_600_000
                    : NaN;
                  const restanteMs =
                    Number.isFinite(fimHoraMs) && agoraTickMs > 0
                      ? Math.max(0, fimHoraMs - agoraTickMs)
                      : 0;
                  const minutosRestantes = Math.ceil(restanteMs / 60_000);
                  const formatarHoraBR = (ms: number) =>
                    new Intl.DateTimeFormat('pt-BR', {
                      timeZone: 'America/Sao_Paulo',
                      hour: '2-digit',
                      minute: '2-digit',
                    }).format(new Date(ms));

                  return (
                    <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-2xs">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-800">
                          Ritmo na última hora (anti-spam)
                        </span>
                        <span className="font-mono font-semibold text-indigo-700">
                          {statusData.metricas.enviadosNaHora ?? 0} / {limiteHoraEnvios}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-500 transition-all duration-500"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                ((statusData.metricas.enviadosNaHora ?? 0) /
                                  limiteHoraEnvios) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        {Number.isFinite(inicioHoraMs) && restanteMs > 0 ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-800 ring-1 ring-inset ring-indigo-600/20">
                            <svg
                              className="h-3.5 w-3.5 shrink-0 text-indigo-600"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <path d="M12 6v6l4 2" />
                            </svg>
                            <span>
                              Iniciou às <strong>{formatarHoraBR(inicioHoraMs)}</strong> ·{' '}
                              <strong>
                                {minutosRestantes <= 1
                                  ? 'falta menos de 1 min'
                                  : `faltam ${minutosRestantes} min`}
                              </strong>{' '}
                              (renova às {formatarHoraBR(fimHoraMs)})
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-0.5 font-medium text-zinc-600">
                            <svg
                              className="h-3.5 w-3.5 shrink-0 text-zinc-500"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <path d="M12 6v6l4 2" />
                            </svg>
                            Janela livre · inicia no próximo envio
                          </span>
                        )}
                        <span className="text-zinc-500">
                          {mensagensPorExecucao} msg(s) / {intervaloDisparoMinutos} min
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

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
                {statusData.regras.ultimaCapturaResumo.grupoNome && (
                  <>
                    grupo{' '}
                    <strong className="text-zinc-900">
                      {statusData.regras.ultimaCapturaResumo.grupoNome}
                    </strong>{' '}
                    ·{' '}
                  </>
                )}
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

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/health')}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50 sm:w-auto"
                >
                  {executandoAcao === '/api/health' ? 'Testando...' : 'Testar Saúde'}
                </button>

                <div className="flex w-full items-center overflow-hidden rounded-lg border border-zinc-200 sm:w-auto">
                  <input
                    type="text"
                    value={termoTeste}
                    onChange={(e) => setTermoTeste(e.target.value)}
                    placeholder="termo (ex: fone)"
                    className="min-w-0 flex-1 bg-white px-3 py-2 text-sm text-zinc-900 focus:outline-none sm:w-40 sm:flex-none"
                  />
                  <button
                    type="button"
                    disabled={executandoAcao !== null}
                    onClick={() =>
                      void executarRota(
                        `/api/test-captura?termo=${encodeURIComponent(termoTeste.trim() || 'fone')}`,
                      )
                    }
                    className="shrink-0 border-l border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50"
                  >
                    {executandoAcao?.startsWith('/api/test-captura')
                      ? 'Buscando...'
                      : 'Dry-Run'}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/cron/capturar?manual=1')}
                  className="w-full rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50 sm:w-auto"
                >
                  {executandoAcao?.startsWith('/api/cron/capturar')
                    ? 'Capturando...'
                    : 'Capturar e Enfileirar'}
                </button>

                <button
                  type="button"
                  disabled={executandoAcao !== null}
                  onClick={() => void executarRota('/api/cron/disparar?manual=1')}
                  className="w-full rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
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
          <FilaDisparosTab
            itensFila={itensFila}
            gruposBusca={gruposEditaveis}
            configPrevisao={{
              enviosAtivos,
              gruposBusca: gruposEditaveis,
              regrasHorario: regrasHorarioEditaveis,
              mensagensPorExecucao,
              intervaloDisparoMinutos,
              silencioAtivo,
              silencioInicio,
              silencioFim,
              antiSpamAtivo,
              limiteHoraEnvios,
              limiteDiarioEnvios,
              enviadosNaHora: statusData?.metricas.enviadosNaHora ?? 0,
              enviadosHoje: statusData?.metricas.enviadosHoje ?? 0,
              ultimoEnvioEm: statusData?.metricas.ultimoEnvioEm ?? null,
            }}
            filtroStatus={filtroFila}
            carregando={carregandoFila}
            removendoId={removendoId}
            mensagemFila={mensagemFila}
            onChangeStatus={(st) => {
              setFiltroFila(st);
              void carregarFila(st);
            }}
            onRecarregar={(opts) => {
              const st = opts?.status ?? filtroFila;
              void carregarFila(st, {
                dataInicio: opts?.dataInicio,
                dataFim: opts?.dataFim,
              });
            }}
            onExcluirItem={excluirItemFila}
            onExcluirVarios={excluirItensFilaEmLote}
            onMoverGrupo={moverItensFilaGrupo}
            onLimparPorStatus={limparFilaPorStatus}
            onAdicionadoManual={() => {
              setFiltroFila('pendente');
              void carregarFila('pendente');
              void carregarStatus();
            }}
          />
        )}

        {/* ABA: HISTÓRICO DE OFERTAS */}
        {abaAtiva === 'historico' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-zinc-900">
                    Histórico de Ofertas Capturadas
                  </h2>
                  <p className="mt-0.5 text-sm text-zinc-500">
                    Consulte ofertas já registradas, acompanhe o menor preço histórico e reenvie qualquer promoção para a fila com 1 clique.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void carregarHistorico(
                      filtroHistoricoQ,
                      filtroHistoricoMp,
                      historicoPage,
                      historicoPageSize,
                    )
                  }
                  disabled={carregandoHistorico}
                  className="w-full shrink-0 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 sm:w-auto"
                >
                  {carregandoHistorico ? 'Buscando...' : 'Atualizar Histórico'}
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={filtroHistoricoQ}
                  onChange={(e) => setFiltroHistoricoQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void carregarHistorico(
                        filtroHistoricoQ,
                        filtroHistoricoMp,
                        1,
                        historicoPageSize,
                      );
                    }
                  }}
                  placeholder="Buscar oferta por título..."
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
                <select
                  value={filtroHistoricoMp}
                  onChange={(e) => {
                    const mp = e.target.value as 'todos' | Marketplace;
                    setFiltroHistoricoMp(mp);
                    void carregarHistorico(filtroHistoricoQ, mp, 1, historicoPageSize);
                  }}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
                >
                  <option value="todos">Todos os marketplaces</option>
                  <option value="shopee">Shopee</option>
                  <option value="mercadolivre">Mercado Livre</option>
                  <option value="amazon">Amazon</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    void carregarHistorico(
                      filtroHistoricoQ,
                      filtroHistoricoMp,
                      1,
                      historicoPageSize,
                    )
                  }
                  className="rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e3a66]"
                >
                  Filtrar
                </button>
              </div>
            </div>

            {feedbackHistorico && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
                {feedbackHistorico}
              </div>
            )}

            {historicoItens.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
                Nenhuma oferta encontrada no histórico para esse filtro.
              </div>
            ) : (
              <div className="space-y-3">
                <PaginacaoBar
                  paginaAtual={historicoPage}
                  totalPaginas={historicoTotalPages}
                  totalItens={historicoTotal}
                  itensPorPagina={historicoPageSize}
                  carregando={carregandoHistorico}
                  onChangePagina={(p) => {
                    void carregarHistorico(
                      filtroHistoricoQ,
                      filtroHistoricoMp,
                      p,
                      historicoPageSize,
                    );
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onChangeItensPorPagina={(tam) => {
                    setHistoricoPageSize(tam);
                    void carregarHistorico(filtroHistoricoQ, filtroHistoricoMp, 1, tam);
                  }}
                />

                {historicoItens.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs font-semibold uppercase text-zinc-700">
                          {item.marketplace}
                        </span>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          {item.percentual_desconto}% OFF
                        </span>
                        {item.ultimo_envio_em ? (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                            Enviado em{' '}
                            {new Date(item.ultimo_envio_em).toLocaleString('pt-BR')}
                          </span>
                        ) : (
                          <span className="text-xs text-zinc-400">
                            Capturado em{' '}
                            {new Date(item.atualizado_em).toLocaleString('pt-BR')}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-semibold text-zinc-900">
                        {item.titulo}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-600">
                        <span>
                          Preço atual:{' '}
                          <strong className="text-zinc-900">
                            R$ {Number(item.ultimo_preco).toFixed(2).replace('.', ',')}
                          </strong>
                        </span>
                        <span>
                          Menor histórico:{' '}
                          <strong>
                            R$ {Number(item.menor_preco_historico).toFixed(2).replace('.', ',')}
                          </strong>
                        </span>
                        <a
                          href={item.url_afiliado}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[#162C4E] underline"
                        >
                          Abrir link afiliado
                        </a>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={reenviandoId === item.id}
                      onClick={() => void reenviarOfertaHistorico(item.id, item.titulo)}
                      className="w-full shrink-0 rounded-lg bg-[#162C4E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
                    >
                      {reenviandoId === item.id ? 'Enfileirando...' : 'Reenviar para Fila'}
                    </button>
                  </div>
                ))}

                {historicoTotalPages > 1 && (
                  <PaginacaoBar
                    paginaAtual={historicoPage}
                    totalPaginas={historicoTotalPages}
                    totalItens={historicoTotal}
                    itensPorPagina={historicoPageSize}
                    carregando={carregandoHistorico}
                    onChangePagina={(p) => {
                      void carregarHistorico(
                        filtroHistoricoQ,
                        filtroHistoricoMp,
                        p,
                        historicoPageSize,
                      );
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onChangeItensPorPagina={(tam) => {
                      setHistoricoPageSize(tam);
                      void carregarHistorico(filtroHistoricoQ, filtroHistoricoMp, 1, tam);
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ABA: CONEXÕES E WHATSAPP (COM SUB-ABAS) */}
        {abaAtiva === 'conexoes' && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2 rounded-xl border border-zinc-200 bg-white p-1.5 w-full sm:w-fit">
              <button
                type="button"
                onClick={() => setSubAbaConexoes('whatsapp')}
                className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  subAbaConexoes === 'whatsapp'
                    ? 'bg-[#162C4E] text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                WhatsApp e QR Code
              </button>
              <button
                type="button"
                onClick={() => setSubAbaConexoes('variaveis')}
                className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  subAbaConexoes === 'variaveis'
                    ? 'bg-[#162C4E] text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                Variáveis e Integrações
              </button>
            </div>

            {subAbaConexoes === 'whatsapp' && (
              <div className="space-y-6">
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold text-zinc-900">
                      Conexão WhatsApp (Evolution API)
                    </h2>
                    {whatsStatus && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          whatsStatus.conectado
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                            : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20'
                        }`}
                      >
                        {whatsStatus.conectado
                          ? 'Conectado'
                          : `Desconectado (${whatsStatus.state ?? 'aguardando'})`}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-zinc-500">
                    Instância:{' '}
                    <span className="font-mono text-xs text-zinc-700">
                      {whatsStatus?.instancia ?? 'Carregando...'}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={carregandoWhats}
                    onClick={() => void carregarWhatsApp()}
                    className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    {carregandoWhats ? 'Verificando...' : 'Atualizar / Gerar QR'}
                  </button>
                  <button
                    type="button"
                    disabled={carregandoWhats}
                    onClick={() => void acaoWhatsApp('restart')}
                    className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    Reiniciar
                  </button>
                  {whatsStatus?.conectado && (
                    <button
                      type="button"
                      disabled={carregandoWhats}
                      onClick={() => void acaoWhatsApp('logout')}
                      className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      Desconectar
                    </button>
                  )}
                </div>
              </div>

              {whatsStatus && !whatsStatus.conectado && (
                <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-6 text-center">
                  {whatsStatus.qrCodeBase64 ? (
                    <>
                      <p className="mb-3 text-sm font-medium text-zinc-800">
                        Escaneie o QR Code com seu WhatsApp (Aparelhos conectados → Conectar aparelho)
                      </p>
                      <div className="rounded-xl bg-white p-3 shadow-xs">
                        <Image
                          src={whatsStatus.qrCodeBase64}
                          alt="QR Code WhatsApp"
                          width={224}
                          height={224}
                          unoptimized
                          className="h-56 w-56"
                        />
                      </div>
                      {whatsStatus.pairingCode && (
                        <p className="mt-3 text-xs text-zinc-600">
                          Código de pareamento:{' '}
                          <strong className="font-mono">{whatsStatus.pairingCode}</strong>
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-zinc-500">
                      Nenhum QR Code disponível no momento. Clique em &ldquo;Atualizar / Gerar QR&rdquo; ou &ldquo;Reiniciar&rdquo;.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900">
                    Grupo de Destino (JID)
                  </h3>
                  <p className="mt-1 text-sm text-zinc-500">
                    Escolha um grupo da lista abaixo para pegar o JID automaticamente ou informe o JID manualmente.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={carregandoWhats}
                  onClick={() => void carregarWhatsApp()}
                  className="w-full shrink-0 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 sm:w-auto"
                >
                  {carregandoWhats ? 'Buscando grupos...' : 'Listar Meus Grupos'}
                </button>
              </div>

              {whatsStatus?.gruposErro && (
                <div className="rounded-lg bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
                  {whatsStatus.gruposErro}
                </div>
              )}

              {whatsStatus?.conectado && (
                <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <span className="text-xs font-semibold uppercase tracking-wide text-zinc-600">
                      Meus Grupos ({whatsStatus.grupos?.length ?? 0})
                    </span>
                    <input
                      type="text"
                      value={filtroGrupoWhats}
                      onChange={(e) => setFiltroGrupoWhats(e.target.value)}
                      placeholder="Filtrar grupo por nome..."
                      className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none sm:w-64"
                    />
                  </div>

                  {!whatsStatus.grupos || whatsStatus.grupos.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Nenhum grupo retornado ainda. Clique em &ldquo;Listar Meus Grupos&rdquo; para buscar na Evolution API.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {whatsStatus.grupos
                        .filter((g) => {
                          const q = filtroGrupoWhats.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            g.subject.toLowerCase().includes(q) ||
                            g.id.toLowerCase().includes(q)
                          );
                        })
                        .map((g) => {
                          const selecionado = targetJidInput.trim() === g.id;
                          return (
                            <div
                              key={g.id}
                              className={`flex flex-col justify-between gap-2 rounded-lg border p-3 sm:flex-row sm:items-center ${
                                selecionado
                                  ? 'border-[#162C4E] bg-white ring-1 ring-[#162C4E]'
                                  : 'border-zinc-200 bg-white'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-zinc-900">
                                  {g.subject}
                                </p>
                                <p className="truncate font-mono text-xs text-zinc-500">
                                  {g.id}
                                </p>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void copiarTexto(`jid-${g.id}`, g.id)}
                                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                                >
                                  {copiado === `jid-${g.id}` ? 'Copiado!' : 'Copiar JID'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTargetJidInput(g.id)}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                                    selecionado
                                      ? 'bg-[#162C4E] text-white'
                                      : 'bg-zinc-900 text-white hover:bg-zinc-800'
                                  }`}
                                >
                                  {selecionado ? 'Selecionado' : 'Usar este'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={salvarTargetJid} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700">
                    JID do Grupo / Destino
                  </label>
                  <input
                    type="text"
                    required
                    value={targetJidInput}
                    onChange={(e) => setTargetJidInput(e.target.value)}
                    placeholder="Ex.: 5511963366484-1438434793@g.us"
                    className="mt-1.5 w-full max-w-md rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={salvandoJid || !targetJidInput.trim()}
                  className="w-full rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
                >
                  {salvandoJid ? 'Salvando...' : 'Salvar Grupo (JID)'}
                </button>
              </form>

              {feedbackWhats && (
                <div
                  className={`rounded-lg px-4 py-2.5 text-xs font-medium ${
                    feedbackWhats.tipo === 'ok'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-red-50 text-red-700'
                  }`}
                >
                  {feedbackWhats.texto}
                </div>
              )}
            </div>
              </div>
            )}

            {subAbaConexoes === 'variaveis' && (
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

            <div className="rounded-lg border border-zinc-200 bg-white p-4 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-zinc-800">
                    Enviar mensagens com imagem do produto
                  </p>
                  <p className="text-xs text-zinc-500">
                    Desative para enviar apenas texto (mais rápido e limpo no grupo).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEnviarComImagem((prev) => !prev)}
                  className={`w-fit rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    enviarComImagem
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                      : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {enviarComImagem ? 'Com imagem (Ativo)' : 'Somente texto'}
                </button>
              </div>

              <div>
                <label
                  htmlFor="rodape-mensagem"
                  className="block text-sm font-medium text-zinc-800"
                >
                  Rodapé personalizado (opcional)
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Texto adicionado automaticamente ao final de cada oferta enviada no WhatsApp.
                </p>
                <input
                  id="rodape-mensagem"
                  type="text"
                  value={rodapeMensagem}
                  onChange={(e) => setRodapeMensagem(e.target.value)}
                  placeholder="Ex.: ⚡ Preço sujeito a alteração sem aviso prévio!"
                  className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="border-t border-zinc-100 pt-4 space-y-3">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-medium text-zinc-800">
                      Horário de Silêncio (Não Perturbe)
                    </p>
                    <p className="text-xs text-zinc-500">
                      Pausa os envios automáticos no WhatsApp durante a madrugada (as ofertas continuam sendo capturadas e ficam na fila).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSilencioAtivo((prev) => !prev)}
                    className={`w-fit rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      silencioAtivo
                        ? 'bg-[#162C4E] text-white'
                        : 'bg-zinc-200 text-zinc-700'
                    }`}
                  >
                    {silencioAtivo ? 'Silêncio Ativo' : 'Desativado'}
                  </button>
                </div>

                {silencioAtivo && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-700">
                    <span>Não enviar das</span>
                    <select
                      value={silencioInicio}
                      onChange={(e) => setSilencioInicio(Number(e.target.value))}
                      className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}h
                        </option>
                      ))}
                    </select>
                    <span>até</span>
                    <select
                      value={silencioFim}
                      onChange={(e) => setSilencioFim(Number(e.target.value))}
                      className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                    >
                      {Array.from({ length: 24 }, (_, h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, '0')}h59
                        </option>
                      ))}
                    </select>
                    <span className="text-zinc-500">(Horário de Brasília)</span>
                  </div>
                )}
              </div>
            </div>

            {/* PROTEÇÃO ANTI-BLOQUEIO (ANTI-SPAM WHATSAPP) */}
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-5 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-zinc-900">
                      Proteção Anti-Bloqueio (Anti-Spam WhatsApp)
                    </p>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      Recomendado
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-600">
                    Simula &ldquo;digitando...&rdquo; proporcional ao texto, usa atrasos aleatórios (jitter), varia chamadas de link e interrompe o lote automaticamente em caso de falhas consecutivas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAntiSpamAtivo((prev) => !prev)}
                  className={`w-fit shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    antiSpamAtivo
                      ? 'bg-emerald-700 text-white'
                      : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {antiSpamAtivo ? 'Proteção Ativa' : 'Desativada'}
                </button>
              </div>

              {antiSpamAtivo && (
                <div className="grid gap-4 border-t border-emerald-200/60 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label
                      htmlFor="delay-min-seg"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Atraso mínimo entre msgs (s)
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Pausa mínima aleatória (1–30s).
                    </p>
                    <input
                      id="delay-min-seg"
                      type="number"
                      min={1}
                      max={30}
                      value={delayMinSegundos}
                      onChange={(e) => setDelayMinSegundos(Number(e.target.value))}
                      className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="delay-max-seg"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Atraso máximo entre msgs (s)
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Pausa máxima aleatória (2–45s).
                    </p>
                    <input
                      id="delay-max-seg"
                      type="number"
                      min={2}
                      max={45}
                      value={delayMaxSegundos}
                      onChange={(e) => setDelayMaxSegundos(Number(e.target.value))}
                      className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="limite-hora"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Limite de envios por hora
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Use 0 para ilimitado (rec.: 8–15).
                    </p>
                    <input
                      id="limite-hora"
                      type="number"
                      min={0}
                      max={120}
                      value={limiteHoraEnvios}
                      onChange={(e) => setLimiteHoraEnvios(Number(e.target.value))}
                      className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="limite-dia"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Limite de envios por dia
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Use 0 para ilimitado (rec.: 50–100).
                    </p>
                    <input
                      id="limite-dia"
                      type="number"
                      min={0}
                      max={500}
                      value={limiteDiarioEnvios}
                      onChange={(e) => setLimiteDiarioEnvios(Number(e.target.value))}
                      className="mt-2 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* DIVERSIDADE E ANTI-REPETIÇÃO DE OFERTAS */}
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-5 space-y-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-zinc-900">
                      Diversidade e Anti-Repetição de Ofertas
                    </p>
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                      Vitrine Variada
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-600">
                    Evita enviar promoções repetidas em sequência (ex.: vários jogos de talheres ou tapetes seguidos), alternando automaticamente produtos, grupos e marketplaces.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDiversidadeAtiva((prev) => !prev)}
                  className={`w-fit shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    diversidadeAtiva
                      ? 'bg-[#162C4E] text-white'
                      : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {diversidadeAtiva ? 'Diversidade Ativa' : 'Desativada'}
                </button>
              </div>

              {diversidadeAtiva && (
                <div className="grid gap-4 border-t border-indigo-200/60 pt-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="cooldown-produto"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Cooldown para repetir produto semelhante (horas)
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Tempo mínimo antes de enviar outro item do mesmo termo/tipo (0–72h).
                    </p>
                    <input
                      id="cooldown-produto"
                      type="number"
                      min={0}
                      max={72}
                      value={cooldownProdutoHoras}
                      onChange={(e) =>
                        setCooldownProdutoHoras(Number(e.target.value))
                      }
                      className="mt-2 w-32 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="janela-sem-repetir"
                      className="block text-xs font-medium text-zinc-800"
                    >
                      Mínimo de mensagens diferentes antes de repetir
                    </label>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Quantas outras ofertas devem sair antes de repetir o mesmo produto (0–40).
                    </p>
                    <input
                      id="janela-sem-repetir"
                      type="number"
                      min={0}
                      max={40}
                      value={janelaSemRepetir}
                      onChange={(e) =>
                        setJanelaSemRepetir(Number(e.target.value))
                      }
                      className="mt-2 w-32 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Prévia realista da mensagem no WhatsApp */}
            <div className="rounded-xl border border-zinc-200 bg-[#EFEAE2] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-700">
                  Prévia no WhatsApp
                </span>
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium text-zinc-600">
                  {enviarComImagem ? 'Foto + Legenda' : 'Somente texto'}
                </span>
              </div>
              <div className="max-w-md rounded-xl rounded-tl-none bg-white p-3 shadow-xs space-y-2 text-xs text-zinc-800">
                {enviarComImagem && (
                  <div className="flex h-28 items-center justify-center rounded-lg bg-zinc-100 text-[11px] font-medium text-zinc-400">
                    📷 Imagem do produto (ex.: Air Fryer 4L)
                  </div>
                )}
                <div className="whitespace-pre-line leading-relaxed">
                  {geminiCopyAtiva ? (
                    <>
                      <p className="font-semibold text-zinc-900">
                        ✨ Batata crocante em minutos e zero bagunça de óleo na cozinha! | Shopee
                      </p>
                      <p className="mt-1.5 font-semibold text-zinc-800">
                        🛍️ Fritadeira Air Fryer 4L Preta Antiaderente
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-zinc-900">
                        🏷️ OFERTA ENCONTRADA! | Shopee
                      </p>
                      <p className="mt-1.5 font-semibold text-zinc-800">
                        Fritadeira Air Fryer 4L Preta Antiaderente
                      </p>
                    </>
                  )}
                  <p className="mt-1.5 text-zinc-500 line-through">
                    ❌ De: R$ 349,90
                  </p>
                  <p className="font-semibold text-zinc-900">
                    ✅ Por: R$ 219,90 (37% OFF)
                  </p>
                  <p className="text-emerald-700 font-medium">
                    💸 Economia de R$ 130,00
                  </p>
                  <p className="mt-1.5 font-semibold text-zinc-900">
                    {antiSpamAtivo ? '👉 Garanta aqui:' : '🛒 Compre aqui:'}
                  </p>
                  <p className="text-sky-700 underline">
                    https://s.shopee.com.br/exemplo-oferta
                  </p>
                  {rodapeMensagem.trim() && (
                    <p className="mt-2 border-t border-zinc-100 pt-1.5 text-zinc-600">
                      {rodapeMensagem.trim()}
                    </p>
                  )}
                </div>
                <div className="text-right text-[10px] text-zinc-400">
                  09:14 ✓✓
                </div>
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
                </strong>{' '}
                ({enviarComImagem ? 'com foto' : 'somente texto'}).
              </p>
              <p>
                Anti-bloqueio:{' '}
                <strong>
                  {antiSpamAtivo
                    ? `Ativo (digitando..., pausa ${delayMinSegundos}–${delayMaxSegundos}s, máx. ${limiteHoraEnvios || '∞'}/h e ${limiteDiarioEnvios || '∞'}/dia)`
                    : 'Desativado'}
                </strong>{' '}
                · Diversidade:{' '}
                <strong>
                  {diversidadeAtiva
                    ? `Ativa (cooldown ${cooldownProdutoHoras}h ou ${janelaSemRepetir} msgs)`
                    : 'Desativada'}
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

        {/* ABA: GEMINI IA */}
        {abaAtiva === 'gemini' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-semibold text-zinc-900">
                      Copy Criativa com Google Gemini
                    </h2>
                    <BadgeStatus
                      ativo={Boolean(
                        statusData?.regras.geminiKeyConfigurada ||
                          statusData?.integracoes.gemini ||
                          geminiApiKeyInput.trim(),
                      )}
                    />
                  </div>
                  <p className="mt-1 text-sm text-zinc-500">
                    Gera uma chamada envolvente no lugar de &ldquo;OFERTA ENCONTRADA!&rdquo; e do título bruto do marketplace.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setGeminiCopyAtiva((prev) => !prev)}
                  className={`w-fit shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    geminiCopyAtiva
                      ? 'bg-[#162C4E] text-white'
                      : 'bg-zinc-200 text-zinc-700'
                  }`}
                >
                  {geminiCopyAtiva ? 'Gemini Ativo' : 'Gemini Desativado'}
                </button>
              </div>

              {statusData?.regras.geminiUltimoErro && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  <strong>Último erro registrado no envio automático:</strong>{' '}
                  {statusData.regras.geminiUltimoErro}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="gemini-modelo-select"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Modelo do Gemini
                  </label>
                  <select
                    id="gemini-modelo-select"
                    value={
                      [
                        'gemini-3.5-flash-lite',
                        'gemini-3.1-flash-lite',
                        'gemini-2.5-flash-lite',
                        'gemini-2.5-flash',
                      ].includes(geminiModelo)
                        ? geminiModelo
                        : 'custom'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'custom') {
                        setGeminiModelo(e.target.value);
                      }
                    }}
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
                  >
                    <option value="gemini-3.5-flash-lite">
                      gemini-3.5-flash-lite (Recomendado)
                    </option>
                    <option value="gemini-3.1-flash-lite">
                      gemini-3.1-flash-lite
                    </option>
                    <option value="gemini-2.5-flash-lite">
                      gemini-2.5-flash-lite
                    </option>
                    <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                    <option value="custom">Outro modelo (digitar abaixo)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="gemini-modelo-texto"
                    className="block text-xs font-medium text-zinc-700"
                  >
                    Código exato do modelo (editável)
                  </label>
                  <input
                    id="gemini-modelo-texto"
                    type="text"
                    value={geminiModelo}
                    onChange={(e) => setGeminiModelo(e.target.value)}
                    placeholder="Ex.: gemini-3.5-flash-lite"
                    className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="gemini-api-key"
                  className="block text-xs font-medium text-zinc-700"
                >
                  API Key do Google Gemini (opcional se já estiver na Vercel)
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {statusData?.regras.geminiKeyConfigurada
                    ? 'Já existe uma chave configurada. Só preencha abaixo se quiser substituir.'
                    : 'Cole sua chave do Google AI Studio (aistudio.google.com) para salvar direto pelo painel.'}
                </p>
                <input
                  id="gemini-api-key"
                  type="password"
                  value={geminiApiKeyInput}
                  onChange={(e) => setGeminiApiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="mt-1.5 w-full max-w-md rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="gemini-instrucao-tab"
                  className="block text-xs font-medium text-zinc-700"
                >
                  Instrução de tom / estilo para a IA
                </label>
                <textarea
                  id="gemini-instrucao-tab"
                  rows={3}
                  value={geminiInstrucaoExtra}
                  onChange={(e) => setGeminiInstrucaoExtra(e.target.value)}
                  placeholder="Ex.: Tom divertido, direto e acolhedor para promoções de casa, beleza e pets."
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  disabled={salvandoRegras}
                  onClick={() => void salvarRegras()}
                  className="w-full rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
                >
                  {salvandoRegras ? 'Salvando...' : 'Salvar Configurações do Gemini'}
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

            {/* Teste Interativo do Gemini */}
            <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-zinc-900">
                  Testar Gemini na Prática
                </h3>
                <p className="mt-1 text-sm text-zinc-500">
                  Digite o título de qualquer produto para testar sua chave, o modelo escolhido e ver como a mensagem final chegará no WhatsApp.
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={geminiTituloTeste}
                  onChange={(e) => setGeminiTituloTeste(e.target.value)}
                  placeholder="Título do produto para testar..."
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={testandoGemini || !geminiTituloTeste.trim()}
                  onClick={() => void testarGeminiCopy()}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {testandoGemini ? 'Gerando...' : 'Testar Gemini'}
                </button>
              </div>

              {resultadoGemini && (
                <div
                  className={`rounded-xl border p-4 space-y-3 ${
                    resultadoGemini.ok
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-red-200 bg-red-50'
                  }`}
                >
                  {resultadoGemini.ok ? (
                    <>
                      <p className="text-xs font-semibold text-emerald-800">
                        Sucesso com {resultadoGemini.modelo} — Chamada gerada:
                      </p>
                      <p className="text-sm font-bold text-zinc-900">
                        {resultadoGemini.chamada}
                      </p>
                      {resultadoGemini.preview && (
                        <div>
                          <p className="mb-1 text-xs font-medium text-zinc-500">
                            Prévia no WhatsApp:
                          </p>
                          <pre className="whitespace-pre-wrap rounded-lg border border-zinc-200 bg-white p-3 font-sans text-xs text-zinc-800">
                            {resultadoGemini.preview}
                          </pre>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-xs font-medium text-red-700">
                      Erro ao chamar Gemini ({resultadoGemini.modelo ?? geminiModelo}):{' '}
                      {resultadoGemini.erro}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA 4: GRUPOS DE BUSCA E HORÁRIOS */}
        {abaAtiva === 'busca' && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2 rounded-xl border border-zinc-200 bg-white p-1.5 w-full sm:w-fit">
              <button
                type="button"
                onClick={() => setSubAbaBusca('grupos')}
                className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  subAbaBusca === 'grupos'
                    ? 'bg-[#162C4E] text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                Grupos e Itens
              </button>
              <button
                type="button"
                onClick={() => setSubAbaBusca('horarios')}
                className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-xs font-semibold transition ${
                  subAbaBusca === 'horarios'
                    ? 'bg-[#162C4E] text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                }`}
              >
                Horários de Envio
              </button>
            </div>

            {subAbaBusca === 'grupos' && (
              <>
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
                      : 'border-dashed border-zinc-300 bg-zinc-50/80 opacity-80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {editandoGrupoId === grupo.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={grupo.nome}
                              onChange={(e) =>
                                setGruposEditaveis((prev) =>
                                  prev.map((g) =>
                                    g.id === grupo.id
                                      ? { ...g, nome: e.target.value }
                                      : g,
                                  ),
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  setEditandoGrupoId(null);
                                }
                              }}
                              aria-label={`Editar nome do grupo ${grupo.nome}`}
                              className="w-full rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm font-semibold text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setEditandoGrupoId(null)}
                              className="shrink-0 rounded-md bg-[#162C4E] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#1e3a66]"
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <h3 className="truncate text-sm font-semibold text-zinc-900">
                              {grupo.nome}
                            </h3>
                            <button
                              type="button"
                              onClick={() => setEditandoGrupoId(grupo.id)}
                              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
                              title="Editar título do grupo"
                            >
                              Editar
                            </button>
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              grupo.ativo
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                                : 'bg-zinc-200 text-zinc-700'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                grupo.ativo ? 'bg-emerald-500' : 'bg-zinc-500'
                              }`}
                            />
                            {grupo.ativo ? 'Ativo' : 'Inativo'}
                          </span>
                          <span className="text-xs text-zinc-500">
                            · {grupo.termos.length}{' '}
                            {grupo.termos.length === 1 ? 'item' : 'itens'}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => alternarGrupoAtivo(grupo.id)}
                          title={
                            grupo.ativo
                              ? 'Inativar grupo (para de capturar e enviar sem perder os termos)'
                              : 'Reativar grupo'
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                            grupo.ativo
                              ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {grupo.ativo ? 'Inativar' : 'Reativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => excluirGrupo(grupo.id)}
                          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100"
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
                      placeholder={`Adicionar itens em "${grupo.nome}" (separe por vírgula)...`}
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
              </>
            )}

            {subAbaBusca === 'horarios' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900">
                        Programação de Envios no WhatsApp (Horário de Brasília)
                      </h2>
                      <p className="mt-1 text-sm text-zinc-500">
                        A captura continua coletando ofertas de todos os grupos ativos. Aqui você define quais grupos serão enviados no WhatsApp em cada horário (marcando mais de um, o envio alterna entre eles).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={adicionarFaixaHorario}
                      className="w-full shrink-0 rounded-lg bg-[#162C4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1e3a66] sm:w-auto"
                    >
                      + Adicionar Faixa
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {regrasHorarioEditaveis.map((faixa) => (
                    <div
                      key={faixa.id}
                      className={`rounded-xl border p-5 space-y-4 transition ${
                        faixa.ativo
                          ? 'border-zinc-200 bg-white'
                          : 'border-zinc-200 bg-zinc-50/70 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="flex flex-1 flex-wrap items-center gap-3">
                          <input
                            type="text"
                            value={faixa.nome}
                            onChange={(e) =>
                              atualizarFaixaHorario(faixa.id, { nome: e.target.value })
                            }
                            placeholder="Nome da faixa (ex.: Manhã)"
                            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none sm:w-64"
                          />

                          <div className="flex items-center gap-2 text-xs text-zinc-700">
                            <span>Das</span>
                            <select
                              value={faixa.horaInicio}
                              onChange={(e) =>
                                atualizarFaixaHorario(faixa.id, {
                                  horaInicio: Number(e.target.value),
                                })
                              }
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                            >
                              {Array.from({ length: 24 }, (_, h) => (
                                <option key={h} value={h}>
                                  {String(h).padStart(2, '0')}h
                                </option>
                              ))}
                            </select>
                            <span>às</span>
                            <select
                              value={faixa.horaFim}
                              onChange={(e) =>
                                atualizarFaixaHorario(faixa.id, {
                                  horaFim: Number(e.target.value),
                                })
                              }
                              className="rounded-lg border border-zinc-300 bg-white px-2 py-1.5 font-mono text-xs text-zinc-900"
                            >
                              {Array.from({ length: 24 }, (_, h) => (
                                <option key={h} value={h}>
                                  {String(h).padStart(2, '0')}h59
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              atualizarFaixaHorario(faixa.id, { ativo: !faixa.ativo })
                            }
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              faixa.ativo
                                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
                                : 'bg-zinc-200 text-zinc-600'
                            }`}
                          >
                            {faixa.ativo ? 'Ativa' : 'Pausada'}
                          </button>
                          <button
                            type="button"
                            onClick={() => excluirFaixaHorario(faixa.id)}
                            className="rounded-lg px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 text-xs font-medium text-zinc-600">
                          Grupos que serão buscados nesta faixa:
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {gruposEditaveis.map((grupo) => {
                            const marcado = faixa.grupoIds.includes(grupo.id);
                            return (
                              <button
                                key={grupo.id}
                                type="button"
                                onClick={() => alternarGrupoNaFaixa(faixa.id, grupo.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                                  marcado
                                    ? 'border-[#162C4E] bg-[#162C4E] text-white'
                                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                                }`}
                              >
                                <span>{marcado ? '✓' : '+'}</span>
                                <span>{grupo.nome}</span>
                                {!grupo.ativo && (
                                  <span className="opacity-70">(inativo)</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <button
                    type="button"
                    disabled={salvandoRegras || totalTermosAtivos === 0}
                    onClick={() => void salvarRegras()}
                    className="w-full rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
                  >
                    {salvandoRegras ? 'Salvando...' : 'Salvar Programação de Horários'}
                  </button>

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
          </div>
        )}

        {/* ABA 5: FILTROS INTELIGENTES E PREÇO */}
        {abaAtiva === 'desconto' && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                Filtros Inteligentes, Preço e Desconto
              </h2>
              <p className="mt-1 text-sm text-zinc-500">
                Refine a curadoria automática para evitar itens baratos demais (acessórios/capas), produtos fora da faixa ou lojas desativadas.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-zinc-800">
                  Desconto mínimo exigido
                </span>
                <span className="rounded-lg bg-[#162C4E] px-3 py-1 text-sm font-bold text-white">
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
                className="mt-4 w-full accent-[#162C4E]"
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <label
                  htmlFor="preco-minimo"
                  className="block text-sm font-medium text-zinc-800"
                >
                  Preço mínimo (R$)
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Evita acessórios baratos. Use 0 para não limitar.
                </p>
                <input
                  id="preco-minimo"
                  type="number"
                  min={0}
                  step="1"
                  value={precoMinimo}
                  onChange={(e) => setPrecoMinimo(Number(e.target.value))}
                  className="mt-2 w-32 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <label
                  htmlFor="preco-maximo"
                  className="block text-sm font-medium text-zinc-800"
                >
                  Preço máximo (R$)
                </label>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Teto de valor para o público do grupo. Use 0 para ilimitado.
                </p>
                <input
                  id="preco-maximo"
                  type="number"
                  min={0}
                  step="1"
                  value={precoMaximo}
                  onChange={(e) => setPrecoMaximo(Number(e.target.value))}
                  className="mt-2 w-32 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
              <div>
                <p className="text-sm font-medium text-zinc-800">
                  Marketplaces ativos na captura
                </p>
                <p className="text-xs text-zinc-500">
                  Ative ou pause lojas individualmente sem precisar apagar chaves na Vercel.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'shopee', label: 'Shopee' },
                    { id: 'mercadolivre', label: 'Mercado Livre' },
                    { id: 'amazon', label: 'Amazon' },
                  ] as const
                ).map((mp) => {
                  const ativo = marketplacesAtivos.includes(mp.id);
                  return (
                    <button
                      key={mp.id}
                      type="button"
                      onClick={() => alternarMarketplaceAtivo(mp.id)}
                      className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                        ativo
                          ? 'border-[#162C4E] bg-[#162C4E] text-white'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100'
                      }`}
                    >
                      {ativo ? '✓ ' : ''}
                      {mp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
              <div>
                <p className="text-sm font-medium text-zinc-800">
                  Palavras proibidas (Lista Negra)
                </p>
                <p className="text-xs text-zinc-500">
                  Qualquer produto cujo título contenha uma dessas palavras é descartado automaticamente.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={novaPalavraProibida}
                  onChange={(e) => setNovaPalavraProibida(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      adicionarPalavraProibida();
                    }
                  }}
                  placeholder="Ex.: recondicionado, parafuso..."
                  className="w-full max-w-xs rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={adicionarPalavraProibida}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                >
                  Adicionar
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {palavrasProibidas.map((palavra) => (
                  <span
                    key={palavra}
                    className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700"
                  >
                    {palavra}
                    <button
                      type="button"
                      onClick={() => removerPalavraProibida(palavra)}
                      className="ml-0.5 text-red-400 hover:text-red-700"
                      title={`Remover ${palavra}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4">
              <button
                type="button"
                disabled={salvandoRegras}
                onClick={() => void salvarRegras()}
                className="w-full rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
              >
                {salvandoRegras ? 'Salvando...' : 'Salvar Filtros e Preço'}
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
                className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
              >
                <div className="w-full sm:w-64">
                  <label className="block text-xs font-medium text-zinc-700">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={novoUsuarioEmail}
                    onChange={(e) => setNovoUsuarioEmail(e.target.value)}
                    placeholder="novo@admin.com"
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <div className="w-full sm:w-52">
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
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={criandoUsuario}
                  className="w-full rounded-lg bg-[#162C4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50 sm:w-auto"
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
