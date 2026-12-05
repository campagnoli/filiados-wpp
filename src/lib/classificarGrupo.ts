import type { GrupoBusca } from '@/lib/configuracoes';

export function normalizarTextoBusca(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const PALAVRAS_GENERICAS_TERMO = new Set([
  'kit',
  'jogo',
  'conjunto',
  'para',
  'com',
  'sem',
  'dos',
  'das',
  'uma',
  'uns',
  'masculino',
  'masculina',
  'feminino',
  'feminina',
  'eletrico',
  'eletrica',
  'portatil',
  'grande',
  'pequeno',
  'mini',
  'fio',
  'usb',
]);

function radicalPalavra(palavra: string): string {
  let p = palavra;
  if (p.length <= 3) return p;
  if (p.endsWith('oes')) return `${p.slice(0, -3)}ao`;
  if (p.endsWith('ais') && p.length > 5) return `${p.slice(0, -3)}al`;
  if (p.endsWith('eis') && p.length > 5) return `${p.slice(0, -3)}el`;
  if (p.endsWith('es') && p.length > 5 && !p.endsWith('tes')) {
    p = p.slice(0, -2);
  } else if (p.endsWith('s') && !p.endsWith('ss')) {
    p = p.slice(0, -1);
  }
  // Normaliza gênero simples (masculino/masculina, eletrico/eletrica, hermetico/hermetica)
  if (p.length >= 6 && (p.endsWith('o') || p.endsWith('a'))) {
    return p.slice(0, -1);
  }
  return p;
}

function extrairRadicais(texto: string): Set<string> {
  const tokens = normalizarTextoBusca(texto)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const set = new Set<string>();
  for (const t of tokens) {
    set.add(t);
    set.add(radicalPalavra(t));
  }
  return set;
}

/**
 * Palavras-chave semânticas por nicho/slug de grupo para classificar produtos mesmo quando
 * o título usa sinônimos, singular/plural ou variações (ex.: "Dry Fit", "Parafusadeira", "Chave de Precisão").
 */
const PISTAS_POR_NICHO: Array<{
  matchGrupo: (idENomeNorm: string) => boolean;
  palavrasForte: string[];
  palavrasMedia: string[];
  excluirSeContiver?: string[];
}> = [
  {
    matchGrupo: (g) => g.includes('pet'),
    palavrasForte: [
      'cachorro',
      'caes',
      'gato',
      'gatos',
      'pet',
      'pets',
      'racao',
      'arranhador',
      'vermifugo',
      'antipulga',
      'antiparasitario',
      'coleira',
      'peitoral',
      'comedouro',
      'petisco',
      'mordedor',
      'tosa',
      'tosar',
      'catnip',
      'areia silica',
      'areia higienica',
      'areia catbio',
      'special cat',
      'sache gato',
      'tapete higienico',
    ],
    palavrasMedia: ['caminha', 'bichano', 'canino', 'felino'],
  },
  {
    matchGrupo: (g) => g.includes('ferramenta') || g.includes('reparo'),
    palavrasForte: [
      'parafusadeira',
      'furadeira',
      'furadora',
      'ferramenta',
      'ferramentas',
      'chave de precisao',
      'chaves de precisao',
      'chaves precisao',
      'chave fenda',
      'chave de fenda',
      'chave philips',
      'chave phillips',
      'chave catraca',
      'soquete',
      'soquetes',
      'broca',
      'brocas',
      'manta antiestatica',
      'alicate',
      'martelo',
      'trena',
      'multimetro',
      'solda',
      'reparo eletronico',
      'manutencao eletronica',
      'bits magnetico',
    ],
    palavrasMedia: ['reparo', 'manutencao', 'conserto', 'eletronicos', 'bivolt'],
  },
  {
    matchGrupo: (g) => g.includes('roupas-masculin') || g.includes('roupas masculin'),
    palavrasForte: [
      'camiseta masculina',
      'camisetas masculina',
      'camisetas masculinas',
      'camisa masculina',
      'camisa social masculina',
      'calca jeans masculina',
      'bermuda masculina',
      'shorts tactel masculino',
      'regata masculina',
      'regatas masculinas',
      'dry fit masculina',
      'dry fit masculino',
      'dryfit masculina',
      'dryfit masculino',
      'cueca',
      'polo masculina',
    ],
    palavrasMedia: ['masculino', 'masculina', 'homem'],
    excluirSeContiver: ['feminina', 'feminino', 'vestido', 'cropped', 'baby look', 'legging'],
  },
  {
    matchGrupo: (g) => g === 'roupas' || (g.includes('roupa') && !g.includes('masculin') && !g.includes('guarda')),
    palavrasForte: [
      'camiseta',
      'camisetas',
      'camisa',
      'camisas',
      'vestido',
      'vestidos',
      'regata',
      'regatas',
      'dry fit',
      'dryfit',
      'baby look',
      'calca jeans',
      'calca pantalona',
      'blusa',
      'jaqueta',
      'moletom',
      'bermuda',
      'shorts',
      'tenis feminino',
      'tenis masculino',
    ],
    palavrasMedia: ['academia', 'treino', 'esportiva', 'algodao', 'midi'],
    excluirSeContiver: ['cesto de roupa', 'saco a vacuo', 'guarda roupa', 'varal', 'cabide', 'cachorro', 'pet'],
  },
  {
    matchGrupo: (g) => g.includes('organizacao') || g.includes('guarda-roupa') || g.includes('guarda roupa'),
    palavrasForte: [
      'saco a vacuo',
      'sacos a vacuo',
      'colmeia organizadora',
      'cabide',
      'cabides',
      'sapateira',
      'cesto de roupa',
      'carrinho organizador',
      'caixa organizadora',
      'organizador gaveta',
      'vac bag',
    ],
    palavrasMedia: ['organizador', 'organizadora', 'guarda roupa', 'dobravel'],
  },
  {
    matchGrupo: (g) => g.includes('cozinha') || g.includes('preparo'),
    palavrasForte: [
      'pote hermetico',
      'potes hermeticos',
      'pote vidro',
      'potes de vidro',
      'pote de vidro',
      'marmita',
      'air fryer',
      'fritadeira',
      'panela',
      'panelas',
      'frigideira',
      'chaleira',
      'garrafa termica',
      'copo termico',
      'stanley',
      'processador de alho',
      'triturador',
      'utensilios de silicone',
      'utensilios cozinha',
      'talheres',
      'faqueiro',
      'dispenser detergente',
      'cafeteira',
      'liquidificador',
    ],
    palavrasMedia: ['cozinha', 'antiaderente', 'micro-ondas', 'freezer', 'inox'],
  },
  {
    matchGrupo: (g) => g.includes('limpeza') || g.includes('lavanderia'),
    palavrasForte: [
      'mop',
      'rodo magico',
      'escova eletrica de limpeza',
      'escova de limpeza eletrica',
      'aspirador',
      'pano microfibra',
      'flanela microfibra',
      'varal',
      'papa bolinhas',
      'papa-bolinhas',
      'percarbonato',
      'lavadora',
      'vassoura',
    ],
    palavrasMedia: ['limpeza', 'lavanderia', 'microfibra', 'esfregao'],
  },
  {
    matchGrupo: (g) => g.includes('cama') || g.includes('banho') || g.includes('decoracao'),
    palavrasForte: [
      'lencol',
      'jogo de cama',
      'edredom',
      'cobertor',
      'toalha de banho',
      'toalhas de banho',
      'capa de almofada',
      'capas de almofadas',
      'manta',
      'tapete felpudo',
      'tapete sala',
      'cortina',
      'blackout',
      'difusor',
      'umidificador',
      'vela aromatica',
      'fita led',
      'luminaria',
    ],
    palavrasMedia: ['decorativa', 'decoracao', 'micropercal', 'travesseiro'],
    excluirSeContiver: ['tapete higienico', 'coletor de areia', 'pet', 'cachorro', 'gato'],
  },
  {
    matchGrupo: (g) => g.includes('skincare') || g.includes('faciais') || g.includes('facial'),
    palavrasForte: [
      'protetor solar',
      'serum',
      'vitamina c',
      'acido hialuronico',
      'acido mandelico',
      'gel de limpeza facial',
      'agua micelar',
      'mascara facial',
      'esponja facial',
      'niacinamida',
      'retinol',
      'hidratante facial',
    ],
    palavrasMedia: ['facial', 'oleosidade', 'pele', 'skincare'],
  },
  {
    matchGrupo: (g) => g.includes('cabelo') || g.includes('capilar'),
    palavrasForte: [
      'touca de cetim',
      'fronha de cetim',
      'cronograma capilar',
      'meu cronograma',
      'reparador de pontas',
      'escova secadora',
      'secador de cabelo',
      'chapinha',
      'modelador de cachos',
      'dabelle hair',
      'piranha de cabelo',
      'xuxinha',
      'scrunchie',
      'shampoo',
      'condicionador',
      'mascara capilar',
    ],
    palavrasMedia: ['cabelo', 'capilar', 'cetim', 'anti frizz'],
    excluirSeContiver: ['pet', 'cachorro', 'gato', 'clorexidina'],
  },
  {
    matchGrupo: (g) => g.includes('beleza') || g.includes('maquiagem'),
    palavrasForte: [
      'hidratante labial',
      'lip tint',
      'lip oil',
      'lip balm',
      'gloss',
      'batom',
      'corretivo',
      'base matte',
      'primer',
      'pinceis de maquiagem',
      'esponja de maquiagem',
      'rimel',
      'mascara de cilios',
      'extensao de cilios',
      'sobrancelha',
      'tinta facial',
      'blush',
      'paleta de sombras',
    ],
    palavrasMedia: ['maquiagem', 'labial', 'cobertura', 'glow'],
  },
  {
    matchGrupo: (g) => g.includes('bolsa') || g.includes('moda') || g.includes('acessorio'),
    palavrasForte: [
      'bolsa tote',
      'bolsa transversal',
      'bolsa feminina',
      'bolsa de praia',
      'bolsa multifuncional',
      'bolsa de moda',
      'ecobag',
      'sacolao bolsa',
      'sandalia',
      'sandalias',
      'rasteirinha',
      'mochila',
      'necessaire',
      'carteira',
      'cinta modeladora',
      'oculos de sol',
      'conjunto fitness',
      'legging',
      'cropped',
      'baby tee',
    ],
    palavrasMedia: ['bolsa', 'crossbody', 'acessorios'],
  },
];

export interface ItemClassificavel {
  grupo_id?: string | null;
  mensagem_formatada: string;
  historico_ofertas?: {
    titulo?: string | null;
  } | null;
}

export interface SugestaoGrupo {
  grupo: GrupoBusca;
  score: number;
  motivo: string;
}

function pontuarItemNoGrupo(
  item: ItemClassificavel,
  grupo: GrupoBusca,
): { score: number; motivo: string } {
  const tituloNorm = normalizarTextoBusca(item.historico_ofertas?.titulo ?? '');
  const textoBase = normalizarTextoBusca(
    `${item.historico_ofertas?.titulo ?? ''} ${item.mensagem_formatada}`,
  );
  const radicaisTexto = extrairRadicais(textoBase);
  const grupoKey = normalizarTextoBusca(`${grupo.id} ${grupo.nome}`);

  let melhorScore = 0;
  let melhorMotivo = '';

  // 1. Correspondência pelos termos cadastrados no grupo (exata ou por radical/plural)
  for (const termo of grupo.termos) {
    const palavras = normalizarTextoBusca(termo)
      .split(/\s+/)
      .filter((p) => p.length >= 3);
    if (palavras.length === 0) continue;

    // Match exato de todas as palavras (100 pts)
    if (palavras.every((p) => textoBase.includes(p))) {
      if (100 > melhorScore) {
        melhorScore = 100;
        melhorMotivo = `Termo "${termo}"`;
      }
      continue;
    }

    // Match por radical (singular/plural e gênero) em todas as palavras relevantes
    const palavrasRelevantes = palavras.filter(
      (p) => !PALAVRAS_GENERICAS_TERMO.has(p),
    );
    const alvo = palavrasRelevantes.length > 0 ? palavrasRelevantes : palavras;
    const acertos = alvo.filter((p) => radicaisTexto.has(radicalPalavra(p))).length;

    if (acertos === alvo.length && alvo.length >= 1) {
      // Para termo de 1 palavra relevante, exige que apareça no título (evita falso positivo no rodapé/mensagem)
      const ok =
        alvo.length >= 2 ||
        extrairRadicais(tituloNorm).has(radicalPalavra(alvo[0]));
      if (ok && 85 > melhorScore) {
        melhorScore = 85;
        melhorMotivo = `Semelhante a "${termo}"`;
      }
    } else if (alvo.length >= 3 && acertos >= alvo.length - 1) {
      if (65 > melhorScore) {
        melhorScore = 65;
        melhorMotivo = `Parcial "${termo}"`;
      }
    }
  }

  // 2. Pistas semânticas de nicho (cobre sinônimos, dry fit, parafusadeiras, etc.)
  for (const pista of PISTAS_POR_NICHO) {
    if (!pista.matchGrupo(grupoKey)) continue;

    if (
      pista.excluirSeContiver?.some((excl) => tituloNorm.includes(excl))
    ) {
      continue;
    }

    const forteHit = pista.palavrasForte.find((kw) => tituloNorm.includes(kw));
    if (forteHit) {
      const s = 80;
      if (s > melhorScore) {
        melhorScore = s;
        melhorMotivo = `Detectado "${forteHit}"`;
      }
    } else {
      const medias = pista.palavrasMedia.filter((kw) => tituloNorm.includes(kw));
      if (medias.length >= 2 && 55 > melhorScore) {
        melhorScore = 55;
        melhorMotivo = `Relacionado (${medias.slice(0, 2).join(', ')})`;
      }
    }
  }

  return { score: melhorScore, motivo: melhorMotivo };
}

/**
 * Verifica se um item da fila pertence a um GrupoBusca.
 * Se o item tiver `grupo_id` definido manualmente, respeita exclusivamente essa escolha.
 */
export function itemPertenceAoGrupo(
  item: ItemClassificavel,
  grupo: GrupoBusca,
): boolean {
  if (item.grupo_id) {
    return item.grupo_id === grupo.id;
  }
  const { score } = pontuarItemNoGrupo(item, grupo);
  return score >= 65;
}

/**
 * Retorna os grupos de busca aos quais o item pertence.
 * Quando há `grupo_id` manual, retorna apenas o grupo escolhido.
 */
export function classificarGruposDoItem(
  item: ItemClassificavel,
  grupos: readonly GrupoBusca[],
): GrupoBusca[] {
  if (item.grupo_id) {
    const manual = grupos.find((g) => g.id === item.grupo_id);
    return manual ? [manual] : [];
  }

  const pontuados = grupos
    .map((grupo) => ({ grupo, ...pontuarItemNoGrupo(item, grupo) }))
    .filter((r) => r.score >= 65)
    .sort((a, b) => b.score - a.score);

  if (pontuados.length === 0) return [];

  // Evita atribuir múltiplos grupos fracos quando há um match bem mais forte
  const topo = pontuados[0].score;
  return pontuados
    .filter((r) => r.score >= Math.max(65, topo - 15))
    .map((r) => r.grupo);
}

/**
 * Sugere os melhores grupos para mover um item (ordenados por relevância).
 */
export function sugerirGruposParaItem(
  item: ItemClassificavel,
  grupos: readonly GrupoBusca[],
  limite = 3,
): SugestaoGrupo[] {
  const atualId = item.grupo_id ?? null;

  return grupos
    .filter((g) => g.id !== atualId)
    .map((grupo) => {
      const { score, motivo } = pontuarItemNoGrupo(item, grupo);
      return { grupo, score, motivo };
    })
    .filter((s) => s.score >= 50)
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);
}
