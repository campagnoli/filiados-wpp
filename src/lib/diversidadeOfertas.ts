import {
  classificarGruposDoItem,
  normalizarTextoBusca,
  type ItemClassificavel,
} from '@/lib/classificarGrupo';
import type { GrupoBusca } from '@/lib/configuracoes';

const STOPWORDS_PRODUTO = new Set([
  'a',
  'as',
  'o',
  'os',
  'de',
  'da',
  'das',
  'do',
  'dos',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'com',
  'sem',
  'para',
  'por',
  'pra',
  'e',
  'ou',
  'um',
  'uma',
  'uns',
  'umas',
  'kit',
  'jogo',
  'conjunto',
  'combo',
  'pack',
  'lote',
  'peca',
  'pecas',
  'unidade',
  'unidades',
  'un',
  'und',
  'unid',
  'pares',
  'par',
  'novo',
  'nova',
  'original',
  'oficial',
  'premium',
  'luxo',
  'super',
  'mega',
  'ultra',
  'pro',
  'max',
  'plus',
  'mini',
  'grande',
  'pequeno',
  'pequena',
  'medio',
  'media',
  'extra',
  'profissional',
  'domestico',
  'portatil',
  'promocao',
  'oferta',
  'desconto',
  'barato',
  'preto',
  'preta',
  'branco',
  'branca',
  'azul',
  'rosa',
  'vermelho',
  'vermelha',
  'verde',
  'cinza',
  'bege',
  'marrom',
  'dourado',
  'dourada',
  'prata',
  'roxo',
  'amarelo',
  'colorido',
  'sortido',
  'sortida',
  'transparente',
  'bivolt',
  '110v',
  '127v',
  '220v',
  'aco',
  'inox',
  'plastico',
  'silicone',
  'algodao',
  'casa',
  'cozinha',
  'banheiro',
  'quarto',
  'sala',
]);

export interface ItemFilaDiversidade extends ItemClassificavel {
  id: number;
  criado_em: string;
  enviado_em?: string | null;
  historico_ofertas?: {
    titulo?: string | null;
    item_id?: string | null;
    marketplace?: string | null;
  } | null;
}

export interface AssinaturaProduto {
  termoDetectado: string | null;
  grupoIds: string[];
  marketplace: string | null;
  tokens: Set<string>;
  nucleo: string | null;
}

function singularizarSimples(palavra: string): string {
  if (palavra.length <= 4) return palavra;
  if (palavra.endsWith('oes')) return `${palavra.slice(0, -3)}ao`;
  if (palavra.endsWith('ais') && palavra.length > 5)
    return `${palavra.slice(0, -3)}al`;
  if (palavra.endsWith('eis') && palavra.length > 5)
    return `${palavra.slice(0, -3)}el`;
  if (palavra.endsWith('s') && !palavra.endsWith('ss')) {
    return palavra.slice(0, -1);
  }
  return palavra;
}

function extrairTokensSignificativos(titulo: string): string[] {
  const normalizado = normalizarTextoBusca(titulo);
  const palavras = normalizado.split(/[^a-z0-9]+/).filter(Boolean);
  const resultado: string[] = [];

  for (const raw of palavras) {
    // Ignora números puros e medidas (ex: 24, 500ml, 200x150, 2l, 15cm)
    if (/^\d+(x\d+)?(ml|l|g|kg|cm|mm|m|w|v|mah|gb|tb|un|pcs?)?$/.test(raw)) {
      continue;
    }
    if (raw.length < 3) continue;
    if (STOPWORDS_PRODUTO.has(raw)) continue;

    const singular = singularizarSimples(raw);
    if (STOPWORDS_PRODUTO.has(singular)) continue;
    resultado.push(singular);
  }

  return resultado;
}

function detectarTermoNoItem(
  item: ItemClassificavel,
  grupos: readonly GrupoBusca[],
): string | null {
  const textoBase = normalizarTextoBusca(
    `${item.historico_ofertas?.titulo ?? ''} ${item.mensagem_formatada}`,
  );

  // Prioriza termos mais específicos (mais longos) para evitar colisões genéricas
  const todosTermos: string[] = [];
  for (const grupo of grupos) {
    for (const termo of grupo.termos) {
      if (termo.trim()) todosTermos.push(termo.trim());
    }
  }
  todosTermos.sort((a, b) => b.length - a.length);

  for (const termo of todosTermos) {
    const palavras = normalizarTextoBusca(termo)
      .split(/\s+/)
      .filter((p) => p.length >= 3);
    if (palavras.length === 0) continue;
    if (palavras.every((p) => textoBase.includes(p))) {
      return normalizarTextoBusca(termo);
    }
  }

  return null;
}

export function extrairAssinaturaProduto(
  item: ItemFilaDiversidade,
  grupos: readonly GrupoBusca[],
): AssinaturaProduto {
  const titulo = item.historico_ofertas?.titulo ?? '';
  const tokensArr = extrairTokensSignificativos(titulo);
  const gruposEncontrados = classificarGruposDoItem(item, grupos);

  return {
    termoDetectado: detectarTermoNoItem(item, grupos),
    grupoIds: gruposEncontrados.map((g) => g.id),
    marketplace: item.historico_ofertas?.marketplace ?? null,
    tokens: new Set(tokensArr),
    nucleo: tokensArr[0] ?? null,
  };
}

/**
 * Determina se duas ofertas representam o mesmo tipo de produto
 * (ex.: dois "jogos de talheres" ou dois "tapetes" diferentes).
 */
export function ofertasSaoSemelhantes(
  a: AssinaturaProduto,
  b: AssinaturaProduto,
): boolean {
  if (a.termoDetectado && b.termoDetectado && a.termoDetectado === b.termoDetectado) {
    return true;
  }

  if (a.nucleo && b.nucleo && a.nucleo === b.nucleo) {
    return true;
  }

  if (a.tokens.size === 0 || b.tokens.size === 0) {
    return false;
  }

  let intersecao = 0;
  for (const token of a.tokens) {
    if (b.tokens.has(token)) intersecao += 1;
  }

  if (intersecao === 0) return false;

  const uniao = a.tokens.size + b.tokens.size - intersecao;
  const jaccard = uniao > 0 ? intersecao / uniao : 0;

  if (jaccard >= 0.38) return true;
  if (intersecao >= 2 && Math.min(a.tokens.size, b.tokens.size) <= 4) {
    return true;
  }

  return false;
}

export interface OpcoesSelecaoDiversidade {
  gruposTodos: readonly GrupoBusca[];
  gruposPermitidos: readonly GrupoBusca[];
  enviadosRecentes: readonly ItemFilaDiversidade[];
  limite: number;
  diversidadeAtiva: boolean;
  cooldownProdutoHoras: number;
  janelaSemRepetir: number;
}

export interface ResultadoSelecaoDiversidade<T extends ItemFilaDiversidade> {
  selecionados: T[];
  puladosPorRepeticao: number;
}

/**
 * Seleciona o lote de disparo respeitando:
 * 1. Prioridade de garimpos manuais
 * 2. Grupos permitidos na faixa de horário atual
 * 3. Anti-repetição de produtos semelhantes (ex: não mandar 2x jogo de talheres ou tapete)
 * 4. Alternância inteligente entre grupos de busca e marketplaces
 */
export function selecionarLoteComDiversidade<T extends ItemFilaDiversidade>(
  pendentes: readonly T[],
  opcoes: OpcoesSelecaoDiversidade,
): ResultadoSelecaoDiversidade<T> {
  const {
    gruposTodos,
    gruposPermitidos,
    enviadosRecentes,
    limite,
    diversidadeAtiva,
    cooldownProdutoHoras,
    janelaSemRepetir,
  } = opcoes;

  const ehManual = (item: T) =>
    Boolean(item.historico_ofertas?.item_id?.startsWith('manual:'));

  const manuais = pendentes.filter(ehManual);
  const automaticosBrutos = pendentes.filter((item) => !ehManual(item));

  const selecionados: T[] = [];
  const assinaturasSelecionadas: AssinaturaProduto[] = [];
  const idsUsados = new Set<number>();

  // 1. Garimpos manuais têm prioridade absoluta
  for (const item of manuais) {
    if (selecionados.length >= limite) break;
    idsUsados.add(item.id);
    selecionados.push(item);
    assinaturasSelecionadas.push(extrairAssinaturaProduto(item, gruposTodos));
  }

  if (selecionados.length >= limite) {
    return { selecionados, puladosPorRepeticao: 0 };
  }

  // Filtra automáticos pelos grupos permitidos na faixa de horário
  const permitidosIds = new Set(gruposPermitidos.map((g) => g.id));
  const candidatos = automaticosBrutos
    .map((item, ordemFila) => ({
      item,
      ordemFila,
      assinatura: extrairAssinaturaProduto(item, gruposTodos),
    }))
    .filter((entry) => {
      if (permitidosIds.size === 0) return true;
      return entry.assinatura.grupoIds.some((gid) => permitidosIds.has(gid));
    });

  if (candidatos.length === 0) {
    return { selecionados, puladosPorRepeticao: 0 };
  }

  // Pré-calcula assinaturas e recência dos envios recentes (ordenados do mais recente ao mais antigo)
  const agoraMs = Date.now();
  const cooldownMs = Math.max(0, cooldownProdutoHoras) * 3_600_000;

  const recentesEnriquecidos = enviadosRecentes.map((item, indiceRecencia) => {
    const enviadoMs = item.enviado_em
      ? new Date(item.enviado_em).getTime()
      : new Date(item.criado_em).getTime();
    const assinatura = extrairAssinaturaProduto(item, gruposTodos);
    const dentroJanelaMsgs = janelaSemRepetir > 0 && indiceRecencia < janelaSemRepetir;
    const dentroCooldownHoras =
      cooldownMs > 0 &&
      Number.isFinite(enviadoMs) &&
      agoraMs - enviadoMs < cooldownMs;

    return {
      indiceRecencia,
      enviadoMs: Number.isFinite(enviadoMs) ? enviadoMs : 0,
      assinatura,
      emCooldown: dentroJanelaMsgs || dentroCooldownHoras,
    };
  });

  // Frequência recente por grupo (para favorecer grupos menos enviados recentemente)
  const freqGrupo = new Map<string, number>();
  for (const rec of recentesEnriquecidos.slice(0, 15)) {
    for (const gid of rec.assinatura.grupoIds) {
      freqGrupo.set(gid, (freqGrupo.get(gid) ?? 0) + 1);
    }
  }

  let ultimoGrupo =
    assinaturasSelecionadas[assinaturasSelecionadas.length - 1]?.grupoIds[0] ??
    recentesEnriquecidos[0]?.assinatura.grupoIds[0] ??
    null;
  let ultimoMarketplace =
    assinaturasSelecionadas[assinaturasSelecionadas.length - 1]?.marketplace ??
    recentesEnriquecidos[0]?.assinatura.marketplace ??
    null;

  let puladosPorRepeticao = 0;

  while (selecionados.length < limite) {
    const disponiveis = candidatos.filter((c) => !idsUsados.has(c.item.id));
    if (disponiveis.length === 0) break;

    // Nunca repete produto semelhante dentro do mesmo lote
    const semDuplicarNoLote = diversidadeAtiva
      ? disponiveis.filter(
          (c) =>
            !assinaturasSelecionadas.some((sel) =>
              ofertasSaoSemelhantes(c.assinatura, sel),
            ),
        )
      : disponiveis;

    if (semDuplicarNoLote.length === 0) {
      // Todos os restantes são do mesmo produto já selecionado neste lote:
      // melhor encerrar o lote do que enviar 2 produtos iguais em sequência.
      puladosPorRepeticao += disponiveis.length;
      break;
    }

    // Separa os que estão 100% fora da janela de cooldown recente
    const foraDoCooldown = diversidadeAtiva
      ? semDuplicarNoLote.filter(
          (c) =>
            !recentesEnriquecidos.some(
              (rec) =>
                rec.emCooldown &&
                ofertasSaoSemelhantes(c.assinatura, rec.assinatura),
            ),
        )
      : semDuplicarNoLote;

    if (diversidadeAtiva && foraDoCooldown.length < semDuplicarNoLote.length) {
      puladosPorRepeticao += semDuplicarNoLote.length - foraDoCooldown.length;
    }

    // Se houver candidatos fora do cooldown, escolhe entre eles;
    // senão (fila só tem produtos repetidos), escolhe o que foi enviado há MAIS tempo.
    const pool = foraDoCooldown.length > 0 ? foraDoCooldown : semDuplicarNoLote;

    let melhor = pool[0];
    let melhorScore = -Infinity;

    for (const cand of pool) {
      let score = 0;

      // 1. Penaliza se o produto semelhante foi enviado recentemente (relevante no fallback)
      const matchRecente = recentesEnriquecidos.find((rec) =>
        ofertasSaoSemelhantes(cand.assinatura, rec.assinatura),
      );
      if (matchRecente) {
        // Quanto mais antigo o último envio semelhante, menos penalizado
        score -= Math.max(10, 200 - matchRecente.indiceRecencia * 10);
      }

      // 2. Evita repetir o mesmo grupo da mensagem imediatamente anterior
      const grupoPrincipal = cand.assinatura.grupoIds[0] ?? null;
      if (grupoPrincipal && grupoPrincipal !== ultimoGrupo) {
        score += 45;
      }

      // 3. Favorece grupos que apareceram menos nos últimos envios
      if (grupoPrincipal) {
        const usos = freqGrupo.get(grupoPrincipal) ?? 0;
        score += Math.max(0, 30 - usos * 6);
      }

      // 4. Bônus leve por alternar marketplace (ex: Shopee -> ML -> Amazon)
      if (
        cand.assinatura.marketplace &&
        cand.assinatura.marketplace !== ultimoMarketplace
      ) {
        score += 12;
      }

      // 5. Desempate preserva ordem FIFO (itens mais antigos na fila primeiro)
      score -= cand.ordemFila * 0.05;

      if (score > melhorScore) {
        melhorScore = score;
        melhor = cand;
      }
    }

    idsUsados.add(melhor.item.id);
    selecionados.push(melhor.item);
    assinaturasSelecionadas.push(melhor.assinatura);

    const grupoEscolhido = melhor.assinatura.grupoIds[0] ?? null;
    if (grupoEscolhido) {
      ultimoGrupo = grupoEscolhido;
      freqGrupo.set(grupoEscolhido, (freqGrupo.get(grupoEscolhido) ?? 0) + 1);
    }
    if (melhor.assinatura.marketplace) {
      ultimoMarketplace = melhor.assinatura.marketplace;
    }
  }

  return { selecionados, puladosPorRepeticao };
}
