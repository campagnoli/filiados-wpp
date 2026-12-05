'use client';

interface PaginacaoBarProps {
  paginaAtual: number;
  totalPaginas: number;
  totalItens: number;
  itensPorPagina: number;
  carregando?: boolean;
  onChangePagina: (novaPagina: number) => void;
  onChangeItensPorPagina?: (novoTamanho: number) => void;
}

function gerarPaginasVisiveis(
  atual: number,
  total: number,
): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const paginas: Array<number | 'ellipsis'> = [1];

  if (atual > 3) {
    paginas.push('ellipsis');
  }

  const inicio = Math.max(2, atual - 1);
  const fim = Math.min(total - 1, atual + 1);

  for (let p = inicio; p <= fim; p++) {
    paginas.push(p);
  }

  if (atual < total - 2) {
    paginas.push('ellipsis');
  }

  paginas.push(total);
  return paginas;
}

export function PaginacaoBar({
  paginaAtual,
  totalPaginas,
  totalItens,
  itensPorPagina,
  carregando = false,
  onChangePagina,
  onChangeItensPorPagina,
}: PaginacaoBarProps) {
  if (totalItens === 0) return null;

  const inicio = (paginaAtual - 1) * itensPorPagina + 1;
  const fim = Math.min(paginaAtual * itensPorPagina, totalItens);
  const paginas = gerarPaginasVisiveis(paginaAtual, totalPaginas);

  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center">
      <div className="flex flex-wrap items-center gap-2 text-zinc-600">
        <span>
          Mostrando <strong className="text-zinc-900">{inicio}</strong>–
          <strong className="text-zinc-900">{fim}</strong> de{' '}
          <strong className="text-zinc-900">{totalItens}</strong>
        </span>

        {onChangeItensPorPagina && (
          <select
            value={itensPorPagina}
            disabled={carregando}
            onChange={(e) => onChangeItensPorPagina(Number(e.target.value))}
            aria-label="Itens por página"
            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-700 focus:border-[#162C4E] focus:outline-none"
          >
            <option value={20}>20 / pág</option>
            <option value={50}>50 / pág</option>
            <option value={100}>100 / pág</option>
          </select>
        )}
      </div>

      {totalPaginas > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={carregando || paginaAtual <= 1}
            onClick={() => onChangePagina(1)}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40"
            title="Primeira página"
          >
            «
          </button>
          <button
            type="button"
            disabled={carregando || paginaAtual <= 1}
            onClick={() => onChangePagina(paginaAtual - 1)}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40"
          >
            Anterior
          </button>

          {paginas.map((p, idx) =>
            p === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-zinc-400">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                disabled={carregando}
                onClick={() => onChangePagina(p)}
                className={`min-w-[28px] rounded-lg px-2 py-1 font-medium transition ${
                  p === paginaAtual
                    ? 'bg-[#162C4E] text-white'
                    : 'border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                {p}
              </button>
            ),
          )}

          <button
            type="button"
            disabled={carregando || paginaAtual >= totalPaginas}
            onClick={() => onChangePagina(paginaAtual + 1)}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40"
          >
            Próxima
          </button>
          <button
            type="button"
            disabled={carregando || paginaAtual >= totalPaginas}
            onClick={() => onChangePagina(totalPaginas)}
            className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40"
            title="Última página"
          >
            »
          </button>
        </div>
      )}
    </div>
  );
}
