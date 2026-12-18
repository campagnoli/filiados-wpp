'use client';

import { useEffect, useState } from 'react';
import type { ProdutoCatalogoML, TendenciaML } from '@/services/marketplaces/mercadolivre';

interface CategoriaOption {
  id: string;
  nome: string;
}

interface CatalogoMercadoLivrePanelProps {
  onSelecionarProduto: (produto: ProdutoCatalogoML) => void;
}

export function CatalogoMercadoLivrePanel({
  onSelecionarProduto,
}: CatalogoMercadoLivrePanelProps) {
  const [termo, setTermo] = useState('');
  const [categoria, setCategoria] = useState('MLB1574');
  const [categorias, setCategorias] = useState<CategoriaOption[]>([
    { id: 'MLB1574', nome: 'Casa, Móveis e Decoração' },
    { id: 'MLB5726', nome: 'Eletrodomésticos' },
    { id: 'MLB1000', nome: 'Eletrônicos, Áudio e Vídeo' },
    { id: 'MLB1051', nome: 'Celulares e Telefones' },
    { id: 'MLB1246', nome: 'Beleza e Cuidado Pessoal' },
    { id: 'MLB1384', nome: 'Bebês' },
    { id: 'MLB1276', nome: 'Esportes e Fitness' },
    { id: 'MLB1648', nome: 'Informática' },
  ]);
  const [produtos, setProdutos] = useState<ProdutoCatalogoML[]>([]);
  const [tendencias, setTendencias] = useState<TendenciaML[]>([]);
  const [tituloLista, setTituloLista] = useState('Mais vendidos na categoria');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function carregarMaisVendidos(catId: string) {
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch(
        `/api/mercadolivre/catalogo?modo=mais_vendidos&categoria=${encodeURIComponent(catId)}&limit=8`,
      );
      const data = (await res.json()) as {
        produtos?: ProdutoCatalogoML[];
        tendencias?: TendenciaML[];
        categorias?: CategoriaOption[];
        error?: string;
      };
      if (!res.ok) {
        setErro(data.error ?? 'Falha ao consultar mais vendidos do Mercado Livre.');
        return;
      }
      setProdutos(data.produtos ?? []);
      if (data.tendencias && data.tendencias.length > 0) {
        setTendencias(data.tendencias);
      }
      if (data.categorias && data.categorias.length > 0) {
        setCategorias(data.categorias);
      }
      const nomeCat =
        (data.categorias ?? categorias).find((c) => c.id === catId)?.nome ?? catId;
      setTituloLista(`Mais vendidos — ${nomeCat}`);
    } catch {
      setErro('Erro de conexão ao consultar o catálogo do Mercado Livre.');
    } finally {
      setCarregando(false);
    }
  }

  async function buscarNoCatalogo(q: string) {
    const limpo = q.trim();
    if (!limpo) return;
    setTermo(limpo);
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch(
        `/api/mercadolivre/catalogo?modo=busca&q=${encodeURIComponent(limpo)}&limit=8`,
      );
      const data = (await res.json()) as {
        produtos?: ProdutoCatalogoML[];
        error?: string;
      };
      if (!res.ok) {
        setErro(data.error ?? 'Falha ao buscar produtos no catálogo do ML.');
        return;
      }
      setProdutos(data.produtos ?? []);
      setTituloLista(`Resultados no catálogo para "${limpo}"`);
    } catch {
      setErro('Erro de conexão ao buscar no catálogo do Mercado Livre.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregarMaisVendidos('MLB1574');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="rounded-xl border border-yellow-200 bg-yellow-50/40 p-4 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h4 className="text-xs font-semibold text-zinc-900">
            Catálogo Oficial do Mercado Livre — Mais Vendidos & Tendências
          </h4>
          <p className="text-[11px] text-zinc-500">
            Escolha um produto para preencher título, foto HD e link de afiliado automaticamente; depois informe apenas o preço atual.
          </p>
        </div>

        <select
          value={categoria}
          onChange={(e) => {
            const nextCat = e.target.value;
            setCategoria(nextCat);
            void carregarMaisVendidos(nextCat);
          }}
          className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-[#162C4E] focus:outline-none"
        >
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>

      {/* Busca no Catálogo */}
      <div className="flex gap-2">
        <input
          type="text"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void buscarNoCatalogo(termo);
            }
          }}
          placeholder="Buscar no catálogo ML (ex: air fryer, fone bluetooth, cafeteira)..."
          className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#162C4E] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void buscarNoCatalogo(termo)}
          disabled={carregando || !termo.trim()}
          className="rounded-lg bg-[#162C4E] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1e3a66] disabled:opacity-50"
        >
          {carregando ? 'Buscando...' : 'Buscar ML'}
        </button>
      </div>

      {/* Tendências clicáveis */}
      {tendencias.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-zinc-500">
            Em alta no Brasil:
          </span>
          {tendencias.slice(0, 8).map((t) => (
            <button
              key={t.keyword}
              type="button"
              onClick={() => void buscarNoCatalogo(t.keyword)}
              className="rounded-full border border-yellow-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 transition hover:bg-yellow-100"
            >
              {t.keyword}
            </button>
          ))}
        </div>
      )}

      {erro && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {erro}
        </div>
      )}

      {/* Lista de produtos */}
      <div className="space-y-2">
        <p className="text-[11px] font-medium text-zinc-600">{tituloLista}</p>

        {carregando ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-20 animate-pulse rounded-lg border border-zinc-200 bg-white/70"
              />
            ))}
          </div>
        ) : produtos.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Nenhum produto encontrado para essa consulta.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {produtos.map((produto) => (
              <div
                key={produto.id}
                className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white p-2.5"
              >
                {produto.imagem_url ? (
                  <img
                    src={produto.imagem_url}
                    alt={produto.titulo}
                    className="h-14 w-14 shrink-0 rounded-md border border-zinc-100 object-contain bg-white"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-[10px] text-zinc-400">
                    Sem foto
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    className="line-clamp-2 text-xs font-medium text-zinc-900"
                    title={produto.titulo}
                  >
                    {produto.titulo}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelecionarProduto(produto)}
                      className="rounded-md bg-yellow-400 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 transition hover:bg-yellow-500"
                    >
                      Usar na fila
                    </button>
                    <a
                      href={produto.url_original}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-medium text-indigo-700 hover:underline"
                    >
                      Ver preço no ML ↗
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
