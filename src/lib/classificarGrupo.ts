import type { GrupoBusca } from '@/lib/configuracoes';

export function normalizarTextoBusca(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export interface ItemClassificavel {
  mensagem_formatada: string;
  historico_ofertas?: {
    titulo?: string | null;
  } | null;
}

/**
 * Verifica se um item da fila corresponde aos termos configurados de um GrupoBusca.
 * Compartilhado entre o disparador (regras de horário) e os filtros da Fila de Disparos.
 */
export function itemPertenceAoGrupo(
  item: ItemClassificavel,
  grupo: GrupoBusca,
): boolean {
  const textoBase = normalizarTextoBusca(
    `${item.historico_ofertas?.titulo ?? ''} ${item.mensagem_formatada}`,
  );
  return grupo.termos.some((termo) => {
    const palavras = normalizarTextoBusca(termo)
      .split(/\s+/)
      .filter((p) => p.length >= 3);
    if (palavras.length === 0) return false;
    return palavras.every((p) => textoBase.includes(p));
  });
}

/**
 * Retorna todos os grupos de busca aos quais o item pertence.
 */
export function classificarGruposDoItem(
  item: ItemClassificavel,
  grupos: readonly GrupoBusca[],
): GrupoBusca[] {
  return grupos.filter((grupo) => itemPertenceAoGrupo(item, grupo));
}
