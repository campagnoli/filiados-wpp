'use client';

import { useMemo, useState } from 'react';
import { AdicionarLinkManualCard } from '@/components/AdicionarLinkManualCard';
import { PaginacaoBar } from '@/components/PaginacaoBar';
import {
  classificarGruposDoItem,
  normalizarTextoBusca,
  sugerirGruposParaItem,
} from '@/lib/classificarGrupo';
import type { GrupoBusca } from '@/lib/configuracoes';
import {
  calcularPrevisoesEnvio,
  type ConfigPrevisaoEnvio,
} from '@/lib/previsaoEnvio';
import type { Marketplace, StatusDisparo } from '@/types/ofertas';

export interface ItemFila {
  id: number;
  oferta_id: number;
  grupo_id?: string | null;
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
    preco_anterior?: number | null;
    ultimo_preco?: number;
    menor_preco_historico?: number;
    percentual_desconto?: number;
    item_id?: string;
    url_afiliado?: string;
  } | null;
}

type FiltroPeriodo =
  | 'todos'
  | 'hoje'
  | 'ontem'
  | '3dias'
  | '7dias'
  | 'personalizado';
type FiltroOrigem = 'todos' | 'automatica' | 'manual';
type FiltroTurno = 'todos' | 'manha' | 'tarde' | 'noite' | 'madrugada';
type FiltroFaixaPreco = 'todos' | 'ate50' | '50a150' | '150a500' | 'acima500';
type FiltroImagem = 'todos' | 'com' | 'sem';
type OrdenacaoFila =
  | 'recentes'
  | 'disparo-asc'
  | 'disparo-desc'
  | 'antigos'
  | 'maior-desconto'
  | 'menor-preco'
  | 'maior-preco';

interface FilaDisparosTabProps {
  itensFila: ItemFila[];
  gruposBusca: GrupoBusca[];
  configPrevisao?: ConfigPrevisaoEnvio;
  filtroStatus: 'todos' | StatusDisparo;
  carregando: boolean;
  removendoId: number | null;
  mensagemFila: string | null;
  onChangeStatus: (status: 'todos' | StatusDisparo) => void;
  onRecarregar: (opts?: {
    status?: 'todos' | StatusDisparo;
    dataInicio?: string;
    dataFim?: string;
  }) => void;
  onExcluirItem: (id: number) => Promise<void>;
  onExcluirVarios: (ids: number[]) => Promise<void>;
  onMoverGrupo: (ids: number[], grupoId: string | null) => Promise<boolean>;
  onLimparPorStatus: (status: StatusDisparo) => Promise<void>;
  onAdicionadoManual: () => void;
}

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const MARKETPLACE_LABELS: Record<Marketplace, string> = {
  mercadolivre: 'Mercado Livre',
  shopee: 'Shopee',
  amazon: 'Amazon',
};

const MARKETPLACE_BADGE_STYLES: Record<string, string> = {
  mercadolivre:
    'bg-yellow-50 text-yellow-800 ring-1 ring-inset ring-yellow-600/20',
  shopee: 'bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20',
  amazon: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20',
};

const GRUPO_CORES = [
  'bg-teal-50 text-teal-700 ring-teal-600/20',
  'bg-violet-50 text-violet-700 ring-violet-600/20',
  'bg-rose-50 text-rose-700 ring-rose-600/20',
  'bg-cyan-50 text-cyan-700 ring-cyan-600/20',
  'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-600/20',
  'bg-lime-50 text-lime-800 ring-lime-600/20',
];

function obterDataBrasiliaYMD(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function obterHoraBrasilia(date: Date): number {
  const h = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      hour: 'numeric',
      hour12: false,
    }).format(date),
  );
  return Number.isFinite(h) ? h % 24 : date.getUTCHours();
}

function adicionarDiasYMD(ymd: string, deltaDias: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDias));
  return dt.toISOString().slice(0, 10);
}

function formatarDataAmigavel(iso: string, hojeYMD: string, ontemYMD: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const ymd = obterDataBrasiliaYMD(dt);
  const hora = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);

  if (ymd === hojeYMD) return `Hoje às ${hora}`;
  if (ymd === ontemYMD) return `Ontem às ${hora}`;

  const dataCurta = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
  }).format(dt);
  return `${dataCurta} às ${hora}`;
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

export function FilaDisparosTab({
  itensFila,
  gruposBusca,
  configPrevisao,
  filtroStatus,
  carregando,
  removendoId,
  mensagemFila,
  onChangeStatus,
  onRecarregar,
  onExcluirItem,
  onExcluirVarios,
  onMoverGrupo,
  onLimparPorStatus,
  onAdicionadoManual,
}: FilaDisparosTabProps) {
  // Filtros locais
  const [buscaTexto, setBuscaTexto] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>('todos'); // 'todos' | 'sem-grupo' | grupo.id
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('todos');
  const [dataInicioCustom, setDataInicioCustom] = useState('');
  const [dataFimCustom, setDataFimCustom] = useState('');
  const [filtroMarketplace, setFiltroMarketplace] = useState<
    'todos' | Marketplace
  >('todos');
  const [filtroOrigem, setFiltroOrigem] = useState<FiltroOrigem>('todos');
  const [filtroDescontoMin, setFiltroDescontoMin] = useState<number>(0);
  const [filtroFaixaPreco, setFiltroFaixaPreco] =
    useState<FiltroFaixaPreco>('todos');
  const [filtroTurno, setFiltroTurno] = useState<FiltroTurno>('todos');
  const [filtroHoraDisparo, setFiltroHoraDisparo] = useState<string>('todos'); // 'todos' | '0'..'23'
  const [filtroImagem, setFiltroImagem] = useState<FiltroImagem>('todos');
  const [apenasMenorHistorico, setApenasMenorHistorico] = useState(false);
  const [apenasComRetentativa, setApenasComRetentativa] = useState(false);
  const [ordenacao, setOrdenacao] = useState<OrdenacaoFila>('recentes');
  const [mostrarAvancados, setMostrarAvancados] = useState(false);
  const [mostrarPrevisao, setMostrarPrevisao] = useState(true);

  // Paginação e seleção em massa & UI de cartões
  const [paginaAtual, setPaginaAtual] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(20);
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [excluindoLote, setExcluindoLote] = useState(false);
  const [movendoIds, setMovendoIds] = useState<Set<number>>(new Set());
  const [itemMovendoAbertoId, setItemMovendoAbertoId] = useState<number | null>(
    null,
  );
  const [copiadoId, setCopiadoId] = useState<number | null>(null);

  const hojeYMD = useMemo(() => obterDataBrasiliaYMD(new Date()), []);
  const ontemYMD = useMemo(() => adicionarDiasYMD(hojeYMD, -1), [hojeYMD]);
  const tresDiasAtrasYMD = useMemo(
    () => adicionarDiasYMD(hojeYMD, -2),
    [hojeYMD],
  );
  const seteDiasAtrasYMD = useMemo(
    () => adicionarDiasYMD(hojeYMD, -6),
    [hojeYMD],
  );

  // Previsão de horário de envio para itens pendentes (calculada sempre que configPrevisao existir,
  // para alimentar tanto o selo quanto o filtro/ordenação por hora do disparo)
  const previsoesPorId = useMemo(() => {
    if (!configPrevisao) return new Map();
    return calcularPrevisoesEnvio(itensFila, configPrevisao);
  }, [configPrevisao, itensFila]);

  // Mapa de cores por grupo
  const corPorGrupoId = useMemo(() => {
    const mapa = new Map<string, string>();
    gruposBusca.forEach((g, idx) => {
      mapa.set(g.id, GRUPO_CORES[idx % GRUPO_CORES.length]);
    });
    return mapa;
  }, [gruposBusca]);

  // Enriquece cada item uma única vez com grupos, data YMD e hora de Brasília
  const itensEnriquecidos = useMemo(() => {
    return itensFila.map((item) => {
      const dt = new Date(item.criado_em);
      const grupos = classificarGruposDoItem(item, gruposBusca);
      const dataYMD = Number.isNaN(dt.getTime())
        ? ''
        : obterDataBrasiliaYMD(dt);
      const horaBR = Number.isNaN(dt.getTime()) ? 0 : obterHoraBrasilia(dt);
      const ehManual = Boolean(
        item.historico_ofertas?.item_id?.startsWith('manual:'),
      );
      const precoAtual = Number(item.historico_ofertas?.ultimo_preco ?? 0);
      const precoAnterior =
        item.historico_ofertas?.preco_anterior !== null &&
        item.historico_ofertas?.preco_anterior !== undefined
          ? Number(item.historico_ofertas.preco_anterior)
          : null;
      const menorHistorico =
        item.historico_ofertas?.menor_preco_historico !== undefined
          ? Number(item.historico_ofertas.menor_preco_historico)
          : null;
      const desconto = Number(item.historico_ofertas?.percentual_desconto ?? 0);
      const ehMenorHistorico =
        precoAtual > 0 &&
        menorHistorico !== null &&
        menorHistorico > 0 &&
        precoAtual <= menorHistorico &&
        desconto > 0;

      // Horário do disparo: usa enviado_em real para já enviados, ou previsão para pendentes
      const prevItem = previsoesPorId.get(item.id);
      const disparoMs: number | null = item.enviado_em
        ? new Date(item.enviado_em).getTime()
        : (prevItem?.timestampMs ?? null);
      const horaDisparoBR: number | null =
        disparoMs !== null && Number.isFinite(disparoMs)
          ? obterHoraBrasilia(new Date(disparoMs))
          : null;

      return {
        item,
        grupos,
        grupoIds: grupos.map((g) => g.id),
        dataYMD,
        horaBR,
        disparoMs:
          disparoMs !== null && Number.isFinite(disparoMs) ? disparoMs : null,
        horaDisparoBR,
        ehManual,
        precoAtual,
        precoAnterior,
        desconto,
        ehMenorHistorico,
      };
    });
  }, [itensFila, gruposBusca, previsoesPorId]);

  // Contagens rápidas por grupo, marketplace e origem (sobre os itens carregados)
  const contagens = useMemo(() => {
    const porGrupo: Record<string, number> = {};
    let semGrupo = 0;
    const porMarketplace: Record<string, number> = {
      mercadolivre: 0,
      shopee: 0,
      amazon: 0,
    };
    let manual = 0;
    let automatica = 0;
    const porHoraDisparo: Record<number, number> = {};

    for (const entry of itensEnriquecidos) {
      if (entry.grupoIds.length === 0) {
        semGrupo += 1;
      } else {
        for (const gid of entry.grupoIds) {
          porGrupo[gid] = (porGrupo[gid] ?? 0) + 1;
        }
      }
      const mp = entry.item.historico_ofertas?.marketplace;
      if (mp && mp in porMarketplace) {
        porMarketplace[mp] += 1;
      }
      if (entry.ehManual) manual += 1;
      else automatica += 1;
      if (entry.horaDisparoBR !== null) {
        porHoraDisparo[entry.horaDisparoBR] =
          (porHoraDisparo[entry.horaDisparoBR] ?? 0) + 1;
      }
    }

    const horasDisparoDisponiveis = Object.keys(porHoraDisparo)
      .map(Number)
      .sort((a, b) => a - b);

    return {
      porGrupo,
      semGrupo,
      porMarketplace,
      manual,
      automatica,
      porHoraDisparo,
      horasDisparoDisponiveis,
    };
  }, [itensEnriquecidos]);

  // Aplicação de todos os filtros + ordenação
  const itensFiltrados = useMemo(() => {
    const termoNorm = normalizarTextoBusca(buscaTexto.trim());

    const filtrados = itensEnriquecidos.filter((entry) => {
      const { item } = entry;

      // 1. Busca livre
      if (termoNorm) {
        const alvo = normalizarTextoBusca(
          `#${item.id} ${item.historico_ofertas?.titulo ?? ''} ${item.mensagem_formatada} ${item.historico_ofertas?.marketplace ?? ''} ${item.erro_log ?? ''}`,
        );
        if (!alvo.includes(termoNorm)) return false;
      }

      // 2. Grupo de produto
      if (filtroGrupo === 'sem-grupo') {
        if (entry.grupoIds.length > 0) return false;
      } else if (filtroGrupo !== 'todos') {
        if (!entry.grupoIds.includes(filtroGrupo)) return false;
      }

      // 3. Dia da captura
      if (filtroPeriodo === 'hoje' && entry.dataYMD !== hojeYMD) return false;
      if (filtroPeriodo === 'ontem' && entry.dataYMD !== ontemYMD) return false;
      if (filtroPeriodo === '3dias' && entry.dataYMD < tresDiasAtrasYMD)
        return false;
      if (filtroPeriodo === '7dias' && entry.dataYMD < seteDiasAtrasYMD)
        return false;
      if (filtroPeriodo === 'personalizado') {
        if (dataInicioCustom && entry.dataYMD < dataInicioCustom) return false;
        if (dataFimCustom && entry.dataYMD > dataFimCustom) return false;
      }

      // 4. Marketplace
      if (
        filtroMarketplace !== 'todos' &&
        item.historico_ofertas?.marketplace !== filtroMarketplace
      ) {
        return false;
      }

      // 5. Origem
      if (filtroOrigem === 'manual' && !entry.ehManual) return false;
      if (filtroOrigem === 'automatica' && entry.ehManual) return false;

      // 6. Desconto mínimo
      if (filtroDescontoMin > 0 && entry.desconto < filtroDescontoMin) {
        return false;
      }

      // 7. Faixa de preço
      if (filtroFaixaPreco !== 'todos') {
        if (entry.precoAtual <= 0) return false;
        if (filtroFaixaPreco === 'ate50' && entry.precoAtual > 50) return false;
        if (
          filtroFaixaPreco === '50a150' &&
          (entry.precoAtual <= 50 || entry.precoAtual > 150)
        )
          return false;
        if (
          filtroFaixaPreco === '150a500' &&
          (entry.precoAtual <= 150 || entry.precoAtual > 500)
        )
          return false;
        if (filtroFaixaPreco === 'acima500' && entry.precoAtual <= 500)
          return false;
      }

      // 8. Turno da captura
      if (filtroTurno !== 'todos') {
        const h = entry.horaBR;
        if (filtroTurno === 'manha' && (h < 6 || h > 11)) return false;
        if (filtroTurno === 'tarde' && (h < 12 || h > 17)) return false;
        if (filtroTurno === 'noite' && (h < 18 || h > 23)) return false;
        if (filtroTurno === 'madrugada' && h > 5) return false;
      }

      // 8b. Hora do disparo (real ou previsto)
      if (filtroHoraDisparo !== 'todos') {
        const horaAlvo = Number(filtroHoraDisparo);
        if (entry.horaDisparoBR !== horaAlvo) return false;
      }

      // 9. Imagem
      if (filtroImagem === 'com' && !item.imagem_url) return false;
      if (filtroImagem === 'sem' && Boolean(item.imagem_url)) return false;

      // 10. Menor preço histórico
      if (apenasMenorHistorico && !entry.ehMenorHistorico) return false;

      // 11. Com erro / retentativa
      if (
        apenasComRetentativa &&
        !(item.tentativas > 0 || Boolean(item.erro_log))
      ) {
        return false;
      }

      return true;
    });

    // Ordenação
    const ordenados = [...filtrados];
    ordenados.sort((a, b) => {
      switch (ordenacao) {
        case 'disparo-asc': {
          const ta = a.disparoMs ?? Number.MAX_SAFE_INTEGER;
          const tb = b.disparoMs ?? Number.MAX_SAFE_INTEGER;
          if (ta !== tb) return ta - tb;
          const pa = previsoesPorId.get(a.item.id)?.posicao ?? Number.MAX_SAFE_INTEGER;
          const pb = previsoesPorId.get(b.item.id)?.posicao ?? Number.MAX_SAFE_INTEGER;
          if (pa !== pb) return pa - pb;
          return a.item.id - b.item.id;
        }
        case 'disparo-desc': {
          const ta = a.disparoMs ?? -1;
          const tb = b.disparoMs ?? -1;
          if (ta !== tb) return tb - ta;
          const pa = previsoesPorId.get(a.item.id)?.posicao ?? -1;
          const pb = previsoesPorId.get(b.item.id)?.posicao ?? -1;
          if (pa !== pb) return pb - pa;
          return b.item.id - a.item.id;
        }
        case 'antigos':
          return (
            new Date(a.item.criado_em).getTime() -
            new Date(b.item.criado_em).getTime()
          );
        case 'maior-desconto':
          return b.desconto - a.desconto;
        case 'menor-preco':
          return (
            (a.precoAtual || Number.MAX_SAFE_INTEGER) -
            (b.precoAtual || Number.MAX_SAFE_INTEGER)
          );
        case 'maior-preco':
          return b.precoAtual - a.precoAtual;
        case 'recentes':
        default: {
          const diffTempo =
            new Date(b.item.criado_em).getTime() -
            new Date(a.item.criado_em).getTime();
          return diffTempo !== 0 ? diffTempo : b.item.id - a.item.id;
        }
      }
    });

    return ordenados;
  }, [
    itensEnriquecidos,
    buscaTexto,
    filtroGrupo,
    filtroPeriodo,
    dataInicioCustom,
    dataFimCustom,
    filtroMarketplace,
    filtroOrigem,
    filtroDescontoMin,
    filtroFaixaPreco,
    filtroTurno,
    filtroHoraDisparo,
    filtroImagem,
    apenasMenorHistorico,
    apenasComRetentativa,
    ordenacao,
    previsoesPorId,
    hojeYMD,
    ontemYMD,
    tresDiasAtrasYMD,
    seteDiasAtrasYMD,
  ]);

  // Estatísticas dos resultados filtrados
  const resumoFiltrados = useMemo(() => {
    const comDesconto = itensFiltrados.filter((e) => e.desconto > 0);
    const descontoMedio =
      comDesconto.length > 0
        ? Math.round(
            comDesconto.reduce((acc, e) => acc + e.desconto, 0) /
              comDesconto.length,
          )
        : 0;
    const comPreco = itensFiltrados.filter((e) => e.precoAtual > 0);
    const precoMedio =
      comPreco.length > 0
        ? comPreco.reduce((acc, e) => acc + e.precoAtual, 0) / comPreco.length
        : 0;

    return { descontoMedio, precoMedio };
  }, [itensFiltrados]);

  const qtdFiltrosAvancadosAtivos =
    (filtroDescontoMin > 0 ? 1 : 0) +
    (filtroFaixaPreco !== 'todos' ? 1 : 0) +
    (filtroTurno !== 'todos' ? 1 : 0) +
    (filtroImagem !== 'todos' ? 1 : 0) +
    (apenasMenorHistorico ? 1 : 0) +
    (apenasComRetentativa ? 1 : 0);

  const temFiltroAtivo =
    Boolean(buscaTexto.trim()) ||
    filtroGrupo !== 'todos' ||
    filtroPeriodo !== 'todos' ||
    filtroMarketplace !== 'todos' ||
    filtroOrigem !== 'todos' ||
    filtroHoraDisparo !== 'todos' ||
    qtdFiltrosAvancadosAtivos > 0;

  function limparTodosFiltros() {
    const tinhaCustomServer =
      filtroPeriodo === 'personalizado' &&
      Boolean(dataInicioCustom || dataFimCustom);
    setBuscaTexto('');
    setFiltroGrupo('todos');
    setFiltroPeriodo('todos');
    setDataInicioCustom('');
    setDataFimCustom('');
    setFiltroMarketplace('todos');
    setFiltroOrigem('todos');
    setFiltroDescontoMin(0);
    setFiltroFaixaPreco('todos');
    setFiltroTurno('todos');
    setFiltroHoraDisparo('todos');
    setFiltroImagem('todos');
    setApenasMenorHistorico(false);
    setApenasComRetentativa(false);
    setSelecionados(new Set());
    if (tinhaCustomServer) {
      onRecarregar({ status: filtroStatus });
    }
  }

  function handleAplicarPeriodoPersonalizado() {
    onRecarregar({
      status: filtroStatus,
      dataInicio: dataInicioCustom || undefined,
      dataFim: dataFimCustom || undefined,
    });
  }

  function toggleSelecionarItem(id: number) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const totalPaginas = Math.max(
    1,
    Math.ceil(itensFiltrados.length / itensPorPagina),
  );
  const paginaSegura = Math.min(paginaAtual, totalPaginas);

  const itensPagina = useMemo(() => {
    const inicio = (paginaSegura - 1) * itensPorPagina;
    return itensFiltrados.slice(inicio, inicio + itensPorPagina);
  }, [itensFiltrados, paginaSegura, itensPorPagina]);

  const idsVisiveis = useMemo(
    () => itensPagina.map((e) => e.item.id),
    [itensPagina],
  );

  const todosVisiveisSelecionados =
    idsVisiveis.length > 0 && idsVisiveis.every((id) => selecionados.has(id));

  const selecionadosVisiveis = useMemo(
    () => idsVisiveis.filter((id) => selecionados.has(id)),
    [idsVisiveis, selecionados],
  );

  function toggleSelecionarTodosVisiveis() {
    if (todosVisiveisSelecionados) {
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const id of idsVisiveis) next.delete(id);
        return next;
      });
    } else {
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const id of idsVisiveis) next.add(id);
        return next;
      });
    }
  }

  async function handleExcluirSelecionados() {
    if (selecionadosVisiveis.length === 0) return;
    const confirmar = window.confirm(
      `Deseja remover ${selecionadosVisiveis.length} ${selecionadosVisiveis.length === 1 ? 'item selecionado' : 'itens selecionados'} da fila de disparos?`,
    );
    if (!confirmar) return;

    setExcluindoLote(true);
    try {
      await onExcluirVarios(selecionadosVisiveis);
      setSelecionados((prev) => {
        const next = new Set(prev);
        for (const id of selecionadosVisiveis) next.delete(id);
        return next;
      });
    } finally {
      setExcluindoLote(false);
    }
  }

  async function handleMoverItens(ids: number[], grupoId: string | null) {
    if (ids.length === 0) return;
    setMovendoIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return next;
    });
    try {
      const ok = await onMoverGrupo(ids, grupoId);
      if (ok) {
        if (ids.length === 1 && itemMovendoAbertoId === ids[0]) {
          setItemMovendoAbertoId(null);
        }
        if (ids.length > 1) {
          setSelecionados((prev) => {
            const next = new Set(prev);
            for (const id of ids) next.delete(id);
            return next;
          });
        }
      }
    } finally {
      setMovendoIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    }
  }

  function copiarMensagem(id: number, texto: string) {
    void navigator.clipboard.writeText(texto);
    setCopiadoId(id);
    window.setTimeout(() => {
      setCopiadoId((atual) => (atual === id ? null : atual));
    }, 1800);
  }

  // Chips de filtros ativos para remoção com 1 clique
  const chipsAtivos: Array<{ id: string; label: string; onRemove: () => void }> =
    [];
  if (buscaTexto.trim()) {
    chipsAtivos.push({
      id: 'busca',
      label: `Busca: "${buscaTexto.trim()}"`,
      onRemove: () => setBuscaTexto(''),
    });
  }
  if (filtroGrupo !== 'todos') {
    const nomeGrupo =
      filtroGrupo === 'sem-grupo'
        ? 'Sem grupo'
        : (gruposBusca.find((g) => g.id === filtroGrupo)?.nome ?? filtroGrupo);
    chipsAtivos.push({
      id: 'grupo',
      label: `Grupo: ${nomeGrupo}`,
      onRemove: () => setFiltroGrupo('todos'),
    });
  }
  if (filtroPeriodo !== 'todos') {
    const labelPeriodo =
      filtroPeriodo === 'hoje'
        ? 'Hoje'
        : filtroPeriodo === 'ontem'
          ? 'Ontem'
          : filtroPeriodo === '3dias'
            ? 'Últimos 3 dias'
            : filtroPeriodo === '7dias'
              ? 'Últimos 7 dias'
              : `${dataInicioCustom || '...'} até ${dataFimCustom || '...'}`;
    chipsAtivos.push({
      id: 'periodo',
      label: `Captura: ${labelPeriodo}`,
      onRemove: () => {
        const recarregar =
          filtroPeriodo === 'personalizado' &&
          Boolean(dataInicioCustom || dataFimCustom);
        setFiltroPeriodo('todos');
        setDataInicioCustom('');
        setDataFimCustom('');
        if (recarregar) onRecarregar({ status: filtroStatus });
      },
    });
  }
  if (filtroMarketplace !== 'todos') {
    chipsAtivos.push({
      id: 'mp',
      label: `Loja: ${MARKETPLACE_LABELS[filtroMarketplace]}`,
      onRemove: () => setFiltroMarketplace('todos'),
    });
  }
  if (filtroOrigem !== 'todos') {
    chipsAtivos.push({
      id: 'origem',
      label:
        filtroOrigem === 'manual' ? 'Origem: Garimpo Manual' : 'Origem: Automática',
      onRemove: () => setFiltroOrigem('todos'),
    });
  }
  if (filtroDescontoMin > 0) {
    chipsAtivos.push({
      id: 'desc',
      label: `Desconto: ${filtroDescontoMin}%+`,
      onRemove: () => setFiltroDescontoMin(0),
    });
  }
  if (filtroFaixaPreco !== 'todos') {
    const mapPreco: Record<FiltroFaixaPreco, string> = {
      todos: '',
      ate50: 'Até R$ 50',
      '50a150': 'R$ 50 – R$ 150',
      '150a500': 'R$ 150 – R$ 500',
      acima500: 'Acima de R$ 500',
    };
    chipsAtivos.push({
      id: 'preco',
      label: `Preço: ${mapPreco[filtroFaixaPreco]}`,
      onRemove: () => setFiltroFaixaPreco('todos'),
    });
  }
  if (filtroTurno !== 'todos') {
    const mapTurno: Record<FiltroTurno, string> = {
      todos: '',
      manha: 'Manhã (06–11h)',
      tarde: 'Tarde (12–17h)',
      noite: 'Noite (18–23h)',
      madrugada: 'Madrugada (00–05h)',
    };
    chipsAtivos.push({
      id: 'turno',
      label: `Turno: ${mapTurno[filtroTurno]}`,
      onRemove: () => setFiltroTurno('todos'),
    });
  }
  if (filtroHoraDisparo !== 'todos') {
    chipsAtivos.push({
      id: 'hora-disparo',
      label: `Hora do disparo: ${String(Number(filtroHoraDisparo)).padStart(2, '0')}h`,
      onRemove: () => setFiltroHoraDisparo('todos'),
    });
  }
  if (filtroImagem !== 'todos') {
    chipsAtivos.push({
      id: 'img',
      label: filtroImagem === 'com' ? 'Com imagem' : 'Sem imagem',
      onRemove: () => setFiltroImagem('todos'),
    });
  }
  if (apenasMenorHistorico) {
    chipsAtivos.push({
      id: 'menor-hist',
      label: 'Menor preço histórico',
      onRemove: () => setApenasMenorHistorico(false),
    });
  }
  if (apenasComRetentativa) {
    chipsAtivos.push({
      id: 'retentativa',
      label: 'Com erro / retentativa',
      onRemove: () => setApenasComRetentativa(false),
    });
  }

  return (
    <div className="space-y-4">
      <AdicionarLinkManualCard onAdicionado={onAdicionadoManual} />

      {/* Cabeçalho + Status */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">
              Gerenciar Fila de Disparos
            </h2>
            <p className="mt-0.5 text-sm text-zinc-500">
              Filtre por grupo de produto, dia da captura, loja, desconto ou turno antes de disparar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['pendente', 'enviado', 'erro', 'todos'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setSelecionados(new Set());
                  onChangeStatus(st);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  filtroStatus === st
                    ? 'bg-[#162C4E] text-white'
                    : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Linha 1: Busca + Ordenação + Filtros Avançados */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              placeholder="Buscar por título, #ID, texto da mensagem ou erro..."
              className="w-full rounded-lg border border-zinc-300 bg-white py-2 pl-9 pr-8 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#162C4E] focus:outline-none"
            />
            {buscaTexto && (
              <button
                type="button"
                onClick={() => setBuscaTexto('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700"
                title="Limpar busca"
              >
                ×
              </button>
            )}
          </div>

          <select
            value={ordenacao}
            onChange={(e) => {
              setOrdenacao(e.target.value as OrdenacaoFila);
              setPaginaAtual(1);
            }}
            aria-label="Ordenar fila"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 focus:border-[#162C4E] focus:outline-none"
          >
            <option value="recentes">Ordenar: Último capturado</option>
            <option value="disparo-asc">Disparo: Primeiro ao último</option>
            <option value="disparo-desc">Disparo: Último ao primeiro</option>
            <option value="antigos">Ordenar: Primeiro capturado</option>
            <option value="maior-desconto">Ordenar: Maior desconto (%)</option>
            <option value="menor-preco">Ordenar: Menor preço (R$)</option>
            <option value="maior-preco">Ordenar: Maior preço (R$)</option>
          </select>

          {configPrevisao && (
            <button
              type="button"
              onClick={() => setMostrarPrevisao((v) => !v)}
              title="Mostrar ou ocultar previsão de envio em cada oferta pendente"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                mostrarPrevisao
                  ? 'border-sky-300 bg-sky-50 text-sky-800'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              Previsão de envio
            </button>
          )}

          <button
            type="button"
            onClick={() => setMostrarAvancados((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              mostrarAvancados || qtdFiltrosAvancadosAtivos > 0
                ? 'border-[#162C4E]/30 bg-[#162C4E]/5 text-[#162C4E]'
                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <svg
              className="h-3.5 w-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M3 6h18M7 12h10M10 18h4" />
            </svg>
            Filtros avançados
            {qtdFiltrosAvancadosAtivos > 0 && (
              <span className="rounded-full bg-[#162C4E] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {qtdFiltrosAvancadosAtivos}
              </span>
            )}
          </button>
        </div>

        {/* Linha 2: Grupo de Produto */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
            Grupo de produto
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setFiltroGrupo('todos')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                filtroGrupo === 'todos'
                  ? 'bg-zinc-900 text-white'
                  : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              Todos os grupos
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  filtroGrupo === 'todos'
                    ? 'bg-white/20 text-white'
                    : 'bg-zinc-200/80 text-zinc-600'
                }`}
              >
                {itensFila.length}
              </span>
            </button>

            {gruposBusca.map((grupo) => {
              const ativo = filtroGrupo === grupo.id;
              const qtd = contagens.porGrupo[grupo.id] ?? 0;
              return (
                <button
                  key={grupo.id}
                  type="button"
                  onClick={() => setFiltroGrupo(ativo ? 'todos' : grupo.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                    ativo
                      ? 'bg-[#162C4E] text-white'
                      : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  <span>{grupo.nome}</span>
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      ativo
                        ? 'bg-white/20 text-white'
                        : 'bg-zinc-100 text-zinc-600'
                    }`}
                  >
                    {qtd}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setFiltroGrupo(
                  filtroGrupo === 'sem-grupo' ? 'todos' : 'sem-grupo',
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                filtroGrupo === 'sem-grupo'
                  ? 'bg-zinc-900 text-white'
                  : 'border border-dashed border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50'
              }`}
            >
              Sem grupo
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  filtroGrupo === 'sem-grupo'
                    ? 'bg-white/20 text-white'
                    : 'bg-zinc-100 text-zinc-500'
                }`}
              >
                {contagens.semGrupo}
              </span>
            </button>
          </div>
        </div>

        {/* Linha 3: Dia da Captura + Loja + Origem */}
        <div className="grid grid-cols-1 gap-3 border-t border-zinc-100 pt-3 lg:grid-cols-12">
          {/* Dia da Captura */}
          <div className="space-y-1.5 lg:col-span-6">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Dia da captura
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todos', label: 'Qualquer dia' },
                  { id: 'hoje', label: 'Hoje' },
                  { id: 'ontem', label: 'Ontem' },
                  { id: '3dias', label: '3 dias' },
                  { id: '7dias', label: '7 dias' },
                  { id: 'personalizado', label: 'Escolher data' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const saindoCustom =
                      filtroPeriodo === 'personalizado' &&
                      p.id !== 'personalizado' &&
                      Boolean(dataInicioCustom || dataFimCustom);
                    setFiltroPeriodo(p.id);
                    if (p.id !== 'personalizado') {
                      setDataInicioCustom('');
                      setDataFimCustom('');
                      if (saindoCustom) {
                        onRecarregar({ status: filtroStatus });
                      }
                    } else if (!dataInicioCustom) {
                      setDataInicioCustom(hojeYMD);
                      setDataFimCustom(hojeYMD);
                    }
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    filtroPeriodo === p.id
                      ? 'bg-zinc-900 text-white'
                      : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {filtroPeriodo === 'personalizado' && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5">
                <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                  <span>De:</span>
                  <input
                    type="date"
                    value={dataInicioCustom}
                    onChange={(e) => setDataInicioCustom(e.target.value)}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-xs text-zinc-600">
                  <span>Até:</span>
                  <input
                    type="date"
                    value={dataFimCustom}
                    onChange={(e) => setDataFimCustom(e.target.value)}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleAplicarPeriodoPersonalizado}
                  disabled={carregando}
                  className="rounded-md bg-[#162C4E] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1e3a66] disabled:opacity-50"
                >
                  Buscar no banco
                </button>
              </div>
            )}
          </div>

          {/* Marketplace */}
          <div className="space-y-1.5 lg:col-span-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Marketplace
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'mercadolivre', label: 'ML' },
                  { id: 'shopee', label: 'Shopee' },
                  { id: 'amazon', label: 'Amazon' },
                ] as const
              ).map((mp) => {
                const qtd =
                  mp.id === 'todos'
                    ? itensFila.length
                    : (contagens.porMarketplace[mp.id] ?? 0);
                return (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => setFiltroMarketplace(mp.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      filtroMarketplace === mp.id
                        ? 'bg-zinc-900 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {mp.label}
                    <span
                      className={`text-[10px] ${
                        filtroMarketplace === mp.id
                          ? 'text-zinc-300'
                          : 'text-zinc-400'
                      }`}
                    >
                      {qtd}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Origem */}
          <div className="space-y-1.5 lg:col-span-3">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
              Origem
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todos', label: 'Todas', qtd: itensFila.length },
                  {
                    id: 'automatica',
                    label: 'Automática',
                    qtd: contagens.automatica,
                  },
                  { id: 'manual', label: 'Manual', qtd: contagens.manual },
                ] as const
              ).map((orig) => (
                <button
                  key={orig.id}
                  type="button"
                  onClick={() => setFiltroOrigem(orig.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    filtroOrigem === orig.id
                      ? 'bg-zinc-900 text-white'
                      : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {orig.label}
                  <span
                    className={`text-[10px] ${
                      filtroOrigem === orig.id
                        ? 'text-zinc-300'
                        : 'text-zinc-400'
                    }`}
                  >
                    {orig.qtd}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Linha 3b: Hora do disparo (real ou previsto) */}
        {contagens.horasDisparoDisponiveis.length > 0 && (
          <div className="space-y-1.5 border-t border-zinc-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Hora do disparo (Brasília)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOrdenacao('disparo-asc');
                    setPaginaAtual(1);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    ordenacao === 'disparo-asc'
                      ? 'bg-[#162C4E] text-white'
                      : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  Primeiro → Último
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOrdenacao('disparo-desc');
                    setPaginaAtual(1);
                  }}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    ordenacao === 'disparo-desc'
                      ? 'bg-[#162C4E] text-white'
                      : 'border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  Último → Primeiro
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setFiltroHoraDisparo('todos');
                  setPaginaAtual(1);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filtroHoraDisparo === 'todos'
                    ? 'bg-zinc-900 text-white'
                    : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                Todas as horas
              </button>
              {contagens.horasDisparoDisponiveis.map((h) => {
                const key = String(h);
                const ativo = filtroHoraDisparo === key;
                const qtd = contagens.porHoraDisparo[h] ?? 0;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      setFiltroHoraDisparo(ativo ? 'todos' : key);
                      setPaginaAtual(1);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      ativo
                        ? 'bg-sky-700 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <span>{String(h).padStart(2, '0')}h</span>
                    <span
                      className={`text-[10px] ${
                        ativo ? 'text-sky-100' : 'text-zinc-400'
                      }`}
                    >
                      {qtd}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Painel expansível: Filtros Avançados */}
        {mostrarAvancados && (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Desconto mínimo */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Desconto mínimo
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[0, 15, 30, 50, 70].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setFiltroDescontoMin(pct)}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                      filtroDescontoMin === pct
                        ? 'bg-emerald-700 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {pct === 0 ? 'Qualquer' : `${pct}%+`}
                  </button>
                ))}
              </div>
            </div>

            {/* Faixa de preço */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Faixa de preço
              </span>
              <select
                value={filtroFaixaPreco}
                onChange={(e) =>
                  setFiltroFaixaPreco(e.target.value as FiltroFaixaPreco)
                }
                className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
              >
                <option value="todos">Qualquer preço</option>
                <option value="ate50">Até R$ 50</option>
                <option value="50a150">R$ 50 – R$ 150</option>
                <option value="150a500">R$ 150 – R$ 500</option>
                <option value="acima500">Acima de R$ 500</option>
              </select>
            </div>

            {/* Turno da captura */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Turno da captura (Brasília)
              </span>
              <select
                value={filtroTurno}
                onChange={(e) => setFiltroTurno(e.target.value as FiltroTurno)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
              >
                <option value="todos">Qualquer turno</option>
                <option value="manha">Manhã (06h – 11h)</option>
                <option value="tarde">Tarde (12h – 17h)</option>
                <option value="noite">Noite (18h – 23h)</option>
                <option value="madrugada">Madrugada (00h – 05h)</option>
              </select>
            </div>

            {/* Mídia & Destaques */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                Mídia e destaques
              </span>
              <div className="flex flex-wrap gap-1.5">
                <select
                  value={filtroImagem}
                  onChange={(e) =>
                    setFiltroImagem(e.target.value as FiltroImagem)
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800"
                >
                  <option value="todos">Com ou sem imagem</option>
                  <option value="com">Somente com imagem</option>
                  <option value="sem">Sem imagem</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 pt-1 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={apenasMenorHistorico}
                    onChange={(e) => setApenasMenorHistorico(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Menor preço histórico
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={apenasComRetentativa}
                    onChange={(e) => setApenasComRetentativa(e.target.checked)}
                    className="rounded border-zinc-300"
                  />
                  Com erro / retentativa
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Chips de filtros ativos + resumo numérico */}
        <div className="flex flex-col justify-between gap-2 border-t border-zinc-100 pt-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
            <span className="font-semibold text-zinc-900">
              {itensFiltrados.length}
            </span>
            <span>
              {itensFiltrados.length === 1 ? 'item exibido' : 'itens exibidos'}
              {temFiltroAtivo ? ` de ${itensFila.length} carregados` : ''}
            </span>
            {resumoFiltrados.descontoMedio > 0 && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Média {resumoFiltrados.descontoMedio}% OFF
              </span>
            )}
            {resumoFiltrados.precoMedio > 0 && (
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                Ticket médio {brlFormatter.format(resumoFiltrados.precoMedio)}
              </span>
            )}
          </div>

          {chipsAtivos.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {chipsAtivos.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.onRemove}
                  className="inline-flex items-center gap-1 rounded-full bg-[#162C4E]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#162C4E] hover:bg-[#162C4E]/20"
                >
                  <span>{chip.label}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              <button
                type="button"
                onClick={limparTodosFiltros}
                className="text-xs font-medium text-red-600 hover:underline"
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Barra de ações: Seleção em massa + Recarregar + Limpeza por status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onRecarregar({
                status: filtroStatus,
                dataInicio:
                  filtroPeriodo === 'personalizado'
                    ? dataInicioCustom || undefined
                    : undefined,
                dataFim:
                  filtroPeriodo === 'personalizado'
                    ? dataFimCustom || undefined
                    : undefined,
              })
            }
            disabled={carregando}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            {carregando ? 'Carregando...' : 'Recarregar Lista'}
          </button>

          {itensPagina.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
              <input
                type="checkbox"
                checked={todosVisiveisSelecionados}
                onChange={toggleSelecionarTodosVisiveis}
                className="rounded border-zinc-300"
              />
              Selecionar página ({itensPagina.length})
            </label>
          )}

          {selecionadosVisiveis.length > 0 && (
            <>
              <select
                value=""
                disabled={movendoIds.size > 0}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  void handleMoverItens(
                    selecionadosVisiveis,
                    val === '__auto__' ? null : val,
                  );
                }}
                aria-label="Mover selecionados para grupo"
                className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800 focus:border-[#162C4E] focus:outline-none disabled:opacity-50"
              >
                <option value="">
                  Mover selecionados ({selecionadosVisiveis.length}) para...
                </option>
                {gruposBusca.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nome}
                    {!g.ativo ? ' (inativo)' : ''}
                  </option>
                ))}
                <option value="__auto__">Voltar para classificação automática</option>
              </select>

              <button
                type="button"
                onClick={() => void handleExcluirSelecionados()}
                disabled={excluindoLote}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {excluindoLote
                  ? 'Excluindo...'
                  : `Excluir selecionados (${selecionadosVisiveis.length})`}
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onLimparPorStatus('pendente')}
            disabled={carregando}
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          >
            Limpar pendentes
          </button>
          <button
            type="button"
            onClick={() => void onLimparPorStatus('enviado')}
            disabled={carregando}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            Limpar enviados
          </button>
          <button
            type="button"
            onClick={() => void onLimparPorStatus('erro')}
            disabled={carregando}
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

      {/* Lista de itens */}
      {itensFiltrados.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-700">
            Nenhum item encontrado na fila para os filtros selecionados.
          </p>
          {temFiltroAtivo ? (
            <button
              type="button"
              onClick={limparTodosFiltros}
              className="rounded-lg bg-[#162C4E] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1e3a66]"
            >
              Limpar todos os filtros
            </button>
          ) : (
            <p className="text-xs text-zinc-500">
              Status atual: &ldquo;{filtroStatus}&rdquo;.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <PaginacaoBar
            paginaAtual={paginaSegura}
            totalPaginas={totalPaginas}
            totalItens={itensFiltrados.length}
            itensPorPagina={itensPorPagina}
            carregando={carregando}
            onChangePagina={(p) => {
              setPaginaAtual(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onChangeItensPorPagina={(tam) => {
              setItensPorPagina(tam);
              setPaginaAtual(1);
            }}
          />

          {itensPagina.map(
            ({
              item,
              grupos,
              ehManual,
              precoAtual,
              precoAnterior,
              desconto,
              ehMenorHistorico,
            }) => {
              const mp = item.historico_ofertas?.marketplace ?? '';
              const mpLabel =
                mp in MARKETPLACE_LABELS
                  ? MARKETPLACE_LABELS[mp as Marketplace]
                  : mp;
              const mpBadgeCls =
                MARKETPLACE_BADGE_STYLES[mp] ?? 'bg-zinc-100 text-zinc-700';
              const selecionado = selecionados.has(item.id);
              const previsao =
                mostrarPrevisao && item.status === 'pendente'
                  ? previsoesPorId.get(item.id)
                  : undefined;

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between gap-4 rounded-xl border bg-white p-4 transition sm:flex-row sm:items-start ${
                    selecionado
                      ? 'border-[#162C4E] ring-1 ring-[#162C4E]/20'
                      : 'border-zinc-200'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selecionado}
                      onChange={() => toggleSelecionarItem(item.id)}
                      aria-label={`Selecionar item #${item.id}`}
                      className="mt-1 rounded border-zinc-300"
                    />

                    {item.imagem_url && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={item.imagem_url}
                        alt={item.historico_ofertas?.titulo ?? 'Produto'}
                        className="hidden h-14 w-14 shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 object-cover sm:block"
                        loading="lazy"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs text-zinc-400">
                          #{item.id}
                        </span>
                        <BadgeStatusFila status={item.status} />

                        {ehManual && (
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                            Garimpo Manual
                          </span>
                        )}

                        {mp && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${mpBadgeCls}`}
                          >
                            {mpLabel}
                          </span>
                        )}

                        {grupos.map((g) => (
                          <span
                            key={g.id}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                              corPorGrupoId.get(g.id) ??
                              'bg-zinc-100 text-zinc-700 ring-zinc-300'
                            }`}
                          >
                            {g.nome}
                          </span>
                        ))}

                        {ehMenorHistorico && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                            Menor preço
                          </span>
                        )}

                        {previsao && (
                          <span
                            title={
                              previsao.detalhe
                                ? `Faixa prevista: ${previsao.detalhe}`
                                : undefined
                            }
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                              previsao.tipo === 'agendado'
                                ? 'bg-sky-50 text-sky-800 ring-sky-600/20'
                                : previsao.tipo === 'pausado'
                                  ? 'bg-amber-50 text-amber-800 ring-amber-600/20'
                                  : 'bg-zinc-100 text-zinc-600 ring-zinc-300'
                            }`}
                          >
                            <svg
                              className="h-3 w-3 shrink-0"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            >
                              <circle cx="12" cy="12" r="10" />
                              <path d="M12 6v6l4 2" />
                            </svg>
                            <span>
                              {previsao.tipo === 'agendado'
                                ? `Previsto: ${previsao.label}${previsao.posicao ? ` (#${previsao.posicao})` : ''}`
                                : previsao.label}
                            </span>
                          </span>
                        )}

                        <span className="text-xs text-zinc-400">
                          · {formatarDataAmigavel(item.criado_em, hojeYMD, ontemYMD)}
                          {item.tentativas > 0
                            ? ` · ${item.tentativas} tent.`
                            : ''}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        {item.historico_ofertas?.titulo && (
                          <p className="text-sm font-semibold text-zinc-900">
                            {item.historico_ofertas.titulo}
                          </p>
                        )}

                        {precoAtual > 0 && (
                          <div className="flex items-center gap-1.5">
                            {precoAnterior && precoAnterior > precoAtual && (
                              <span className="text-xs text-zinc-400 line-through">
                                {brlFormatter.format(precoAnterior)}
                              </span>
                            )}
                            <span className="text-sm font-bold text-zinc-900">
                              {brlFormatter.format(precoAtual)}
                            </span>
                            {desconto > 0 && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                -{desconto}%
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="whitespace-pre-line rounded-lg bg-zinc-50 p-2.5 text-xs text-zinc-600">
                        {item.mensagem_formatada}
                      </p>

                      {item.erro_log && (
                        <p className="text-xs font-medium text-red-600">
                          Erro: {item.erro_log}
                        </p>
                      )}

                      {itemMovendoAbertoId === item.id && (() => {
                        const sugestoes = sugerirGruposParaItem(item, gruposBusca, 3);
                        const movendoEste = movendoIds.has(item.id);

                        return (
                          <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-indigo-950">
                                Mover oferta para outro grupo
                              </span>
                              <button
                                type="button"
                                onClick={() => setItemMovendoAbertoId(null)}
                                className="text-xs text-zinc-500 hover:text-zinc-800"
                              >
                                Fechar
                              </button>
                            </div>

                            {sugestoes.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="block text-[11px] font-medium text-indigo-800">
                                  ✨ Sugestões para este produto:
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {sugestoes.map((sug) => (
                                    <button
                                      key={sug.grupo.id}
                                      type="button"
                                      disabled={movendoEste}
                                      onClick={() =>
                                        void handleMoverItens([item.id], sug.grupo.id)
                                      }
                                      title={sug.motivo}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-indigo-300 bg-white px-2.5 py-1 text-xs font-medium text-indigo-900 shadow-2xs transition hover:bg-[#162C4E] hover:text-white disabled:opacity-50"
                                    >
                                      <span>{sug.grupo.nome}</span>
                                      <span className="text-[10px] opacity-70">
                                        ({sug.motivo})
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                defaultValue={item.grupo_id ?? ''}
                                disabled={movendoEste}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (!val) return;
                                  void handleMoverItens(
                                    [item.id],
                                    val === '__auto__' ? null : val,
                                  );
                                }}
                                className="flex-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-[#162C4E] focus:outline-none"
                              >
                                <option value="">
                                  Escolher qualquer grupo...
                                </option>
                                {gruposBusca.map((g) => (
                                  <option key={g.id} value={g.id}>
                                    {g.nome}
                                    {!g.ativo ? ' (inativo)' : ''}
                                  </option>
                                ))}
                                {item.grupo_id && (
                                  <option value="__auto__">
                                    Voltar para classificação automática
                                  </option>
                                )}
                              </select>
                              {movendoEste && (
                                <span className="text-xs font-medium text-indigo-700">
                                  Movendo...
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-row flex-wrap gap-1.5 sm:flex-col">
                    <button
                      type="button"
                      onClick={() =>
                        setItemMovendoAbertoId((atual) =>
                          atual === item.id ? null : item.id,
                        )
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        itemMovendoAbertoId === item.id
                          ? 'border-[#162C4E] bg-[#162C4E] text-white'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                      }`}
                    >
                      Mover grupo
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        copiarMensagem(item.id, item.mensagem_formatada)
                      }
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
                    >
                      {copiadoId === item.id ? 'Copiado!' : 'Copiar texto'}
                    </button>

                    {item.historico_ofertas?.url_afiliado && (
                      <a
                        href={item.historico_ofertas.url_afiliado}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-center text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
                      >
                        Abrir oferta
                      </a>
                    )}

                    <button
                      type="button"
                      disabled={removendoId === item.id}
                      onClick={() => void onExcluirItem(item.id)}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                    >
                      {removendoId === item.id ? 'Excluindo...' : 'Excluir'}
                    </button>
                  </div>
                </div>
              );
            },
          )}

          {totalPaginas > 1 && (
            <PaginacaoBar
              paginaAtual={paginaSegura}
              totalPaginas={totalPaginas}
              totalItens={itensFiltrados.length}
              itensPorPagina={itensPorPagina}
              carregando={carregando}
              onChangePagina={(p) => {
                setPaginaAtual(p);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onChangeItensPorPagina={(tam) => {
                setItensPorPagina(tam);
                setPaginaAtual(1);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
