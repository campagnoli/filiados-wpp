'use client';

import { useMemo, useState } from 'react';
import { CatalogoMercadoLivrePanel } from '@/components/CatalogoMercadoLivrePanel';
import type { ProdutoCatalogoML } from '@/services/marketplaces/mercadolivre';
import type { Marketplace } from '@/types/ofertas';

interface AdicionarLinkManualCardProps {
  onAdicionado: () => void;
}

interface ProdutoExtraidoResponse {
  marketplace: Marketplace;
  item_id: string;
  titulo: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string | null;
  preco_anterior: number | null;
  preco_atual: number | null;
  percentual_desconto: number;
  avisos: string[];
}

const MARKETPLACE_LABELS: Record<Marketplace, string> = {
  mercadolivre: 'Mercado Livre',
  shopee: 'Shopee',
  amazon: 'Amazon',
};

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function parsePrecoLocal(valor: string): number | null {
  const limpo = valor.replace(/[^\d.,]/g, '').trim();
  if (!limpo) return null;
  const normalizado =
    limpo.includes(',') && limpo.includes('.')
      ? limpo.replace(/\./g, '').replace(',', '.')
      : limpo.replace(',', '.');
  const num = Number(normalizado);
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
}

export function AdicionarLinkManualCard({
  onAdicionado,
}: AdicionarLinkManualCardProps) {
  const [url, setUrl] = useState('');
  const [urlAfiliado, setUrlAfiliado] = useState('');
  const [marketplace, setMarketplace] = useState<Marketplace>('mercadolivre');
  const [itemId, setItemId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [precoAtual, setPrecoAtual] = useState('');
  const [precoAnterior, setPrecoAnterior] = useState('');
  const [imagemUrl, setImagemUrl] = useState('');
  const [cupom, setCupom] = useState('');
  const [observacao, setObservacao] = useState('');
  const [mensagemCustom, setMensagemCustom] = useState('');
  const [editarMensagemLivre, setEditarMensagemLivre] = useState(false);

  const [expandido, setExpandido] = useState(false);
  const [mostrarCatalogoMl, setMostrarCatalogoMl] = useState(false);
  const [extraindo, setExtraindo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  const precoAtualNum = parsePrecoLocal(precoAtual);
  const precoAnteriorNum = parsePrecoLocal(precoAnterior);
  const percentualDesconto =
    precoAtualNum && precoAnteriorNum && precoAnteriorNum > precoAtualNum
      ? Math.round(((precoAnteriorNum - precoAtualNum) / precoAnteriorNum) * 100)
      : 0;

  const previaMensagem = useMemo(() => {
    const loja = MARKETPLACE_LABELS[marketplace];
    const linhas: string[] = [
      `🏷️ *OFERTA ENCONTRADA!* | *${loja}*`,
      '',
      `*${titulo.trim() || 'Título do produto'}*`,
      '',
    ];

    if (precoAnteriorNum && precoAtualNum && precoAnteriorNum > precoAtualNum) {
      linhas.push(`❌ De: ~${brlFormatter.format(precoAnteriorNum)}~`);
    }

    const sufixoDesc =
      percentualDesconto > 0 ? ` (*${percentualDesconto}% OFF*)` : '';
    linhas.push(
      `✅ Por: *${precoAtualNum ? brlFormatter.format(precoAtualNum) : 'R$ 0,00'}*${sufixoDesc}`,
    );

    if (cupom.trim()) {
      linhas.push(`🎟️ Cupom: *${cupom.trim()}*`);
    }
    if (observacao.trim()) {
      linhas.push(`💬 ${observacao.trim()}`);
    }

    linhas.push(
      '',
      '🛒 *Compre aqui:*',
      urlAfiliado.trim() || url.trim() || 'https://...',
    );

    return linhas.join('\n');
  }, [
    marketplace,
    titulo,
    precoAnteriorNum,
    precoAtualNum,
    percentualDesconto,
    cupom,
    observacao,
    urlAfiliado,
    url,
  ]);

  function limparFormulario() {
    setUrl('');
    setUrlAfiliado('');
    setItemId('');
    setTitulo('');
    setPrecoAtual('');
    setPrecoAnterior('');
    setImagemUrl('');
    setCupom('');
    setObservacao('');
    setMensagemCustom('');
    setEditarMensagemLivre(false);
    setAvisos([]);
    setErro(null);
  }

  function handleSelecionarCatalogoMl(produto: ProdutoCatalogoML) {
    setMarketplace('mercadolivre');
    setItemId(`manual:${produto.id}`);
    setUrl(produto.url_original);
    setUrlAfiliado(produto.url_afiliado);
    setTitulo(produto.titulo);
    setImagemUrl(produto.imagem_url ?? '');
    setPrecoAtual(
      produto.preco_atual ? String(produto.preco_atual).replace('.', ',') : '',
    );
    setPrecoAnterior(
      produto.preco_anterior
        ? String(produto.preco_anterior).replace('.', ',')
        : '',
    );
    setErro(null);
    setSucesso(null);
    setAvisos(
      produto.preco_atual
        ? []
        : [
            'Produto preenchido pelo Catálogo oficial do Mercado Livre. Confira o preço atual no ML e informe abaixo para entrar na fila.',
          ],
    );
    setMostrarCatalogoMl(false);
    setExpandido(true);
  }

  async function handleExtrairLink() {
    const linkLimpo = url.trim();
    if (!linkLimpo) {
      setErro('Cole o link do produto antes de buscar os dados.');
      return;
    }

    setExtraindo(true);
    setErro(null);
    setSucesso(null);
    setAvisos([]);

    try {
      const res = await fetch('/api/fila/extrair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: linkLimpo }),
      });

      const data = (await res.json()) as {
        produto?: ProdutoExtraidoResponse;
        error?: string;
      };

      if (!res.ok || !data.produto) {
        setErro(data.error ?? 'Não foi possível ler o link informado.');
        setExpandido(true);
        return;
      }

      const p = data.produto;
      setMarketplace(p.marketplace);
      setItemId(p.item_id);
      setTitulo(p.titulo || '');
      setPrecoAtual(p.preco_atual ? String(p.preco_atual).replace('.', ',') : '');
      setPrecoAnterior(
        p.preco_anterior ? String(p.preco_anterior).replace('.', ',') : '',
      );
      setImagemUrl(p.imagem_url ?? '');
      setUrlAfiliado(p.url_afiliado || linkLimpo);
      setAvisos(p.avisos ?? []);
      setExpandido(true);
    } catch {
      setErro('Erro de conexão ao extrair os dados do link.');
      setExpandido(true);
    } finally {
      setExtraindo(false);
    }
  }

  async function handleAdicionarFila(e: React.FormEvent) {
    e.preventDefault();
    const linkLimpo = url.trim();
    if (!linkLimpo) {
      setErro('Informe o link do produto.');
      return;
    }

    setEnviando(true);
    setErro(null);
    setSucesso(null);

    try {
      const res = await fetch('/api/fila', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: linkLimpo,
          url_afiliado: urlAfiliado.trim() || undefined,
          marketplace,
          item_id: itemId || undefined,
          titulo: titulo.trim() || undefined,
          preco_atual: precoAtual.trim() || undefined,
          preco_anterior: precoAnterior.trim() || null,
          imagem_url: imagemUrl.trim() || null,
          cupom: cupom.trim() || null,
          observacao: observacao.trim() || null,
          mensagem_customizada: editarMensagemLivre
            ? mensagemCustom.trim() || null
            : null,
        }),
      });

      const data = (await res.json()) as {
        status?: string;
        filaId?: number;
        error?: string;
      };

      if (!res.ok) {
        setErro(data.error ?? 'Falha ao adicionar oferta à fila.');
        setExpandido(true);
        return;
      }

      limparFormulario();
      setExpandido(false);
      setSucesso(
        `Oferta adicionada à fila com prioridade (#${data.filaId})! Ela será disparada no próximo envio.`,
      );
      onAdicionado();
    } catch {
      setErro('Erro de conexão ao adicionar oferta na fila.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleAdicionarFila(e)}
      className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4"
    >
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-900">
              Garimpo Manual — Adicionar Link à Fila
            </h3>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              Prioridade no envio
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Cole um link do Mercado Livre, Shopee ou Amazon (inclusive links encurtados como meli.la, s.shopee.com.br ou amzn.to).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMostrarCatalogoMl((v) => !v)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              mostrarCatalogoMl
                ? 'border-yellow-400 bg-yellow-100 text-yellow-900'
                : 'border-yellow-300 bg-yellow-50 text-yellow-900 hover:bg-yellow-100'
            }`}
          >
            {mostrarCatalogoMl ? 'Fechar Catálogo ML' : 'Explorar Catálogo ML'}
          </button>

          <button
            type="button"
            onClick={() => setExpandido((v) => !v)}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
          >
            {expandido ? 'Recolher campos' : 'Preencher manualmente'}
          </button>
        </div>
      </div>

      {mostrarCatalogoMl && (
        <CatalogoMercadoLivrePanel
          onSelecionarProduto={handleSelecionarCatalogoMl}
        />
      )}

      {/* Campo principal de Link */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (sucesso) setSucesso(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !expandido) {
              e.preventDefault();
              void handleExtrairLink();
            }
          }}
          placeholder="https://www.mercadolivre.com.br/... ou https://s.shopee.com.br/..."
          className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#162C4E] focus:outline-none"
        />

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleExtrairLink()}
            disabled={extraindo || !url.trim()}
            className="flex-1 rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-800 transition hover:bg-zinc-100 disabled:opacity-50 sm:flex-none"
          >
            {extraindo ? 'Buscando...' : 'Puxar dados'}
          </button>

          {!expandido && (
            <button
              type="submit"
              disabled={enviando || !url.trim()}
              className="flex-1 rounded-lg bg-[#162C4E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1e3a66] disabled:opacity-50 sm:flex-none"
            >
              {enviando ? 'Adicionando...' : 'Entrar na fila'}
            </button>
          )}
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {erro}
        </div>
      )}

      {sucesso && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
          {sucesso}
        </div>
      )}

      {avisos.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 space-y-1">
          {avisos.map((aviso, idx) => (
            <p key={idx}>• {aviso}</p>
          ))}
        </div>
      )}

      {expandido && (
        <div className="space-y-4 border-t border-zinc-100 pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Loja / Marketplace
              </label>
              <select
                value={marketplace}
                onChange={(e) => setMarketplace(e.target.value as Marketplace)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              >
                <option value="mercadolivre">Mercado Livre</option>
                <option value="shopee">Shopee</option>
                <option value="amazon">Amazon</option>
              </select>
            </div>

            <div className="sm:col-span-9">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Título do produto *
              </label>
              <input
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Fritadeira Air Fryer Mondial 4L Preta"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Preço atual (R$) *
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precoAtual}
                onChange={(e) => setPrecoAtual(e.target.value)}
                placeholder="Ex.: 199,90"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 flex items-center justify-between text-xs font-medium text-zinc-700">
                <span>Preço anterior (opcional)</span>
                {percentualDesconto > 0 && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    {percentualDesconto}% OFF
                  </span>
                )}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precoAnterior}
                onChange={(e) => setPrecoAnterior(e.target.value)}
                placeholder="Ex.: 299,90"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Cupom (opcional)
              </label>
              <input
                type="text"
                value={cupom}
                onChange={(e) => setCupom(e.target.value)}
                placeholder="Ex.: PROMO10"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                placeholder="Ex.: Menor preço do ano!"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Link de afiliado (gerado automaticamente se vazio)
              </label>
              <input
                type="url"
                value={urlAfiliado}
                onChange={(e) => setUrlAfiliado(e.target.value)}
                placeholder="Link que irá na mensagem do WhatsApp"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#162C4E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-6">
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                URL da imagem (opcional)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={imagemUrl}
                  onChange={(e) => setImagemUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#162C4E] focus:outline-none"
                />
                {imagemUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={imagemUrl}
                    alt="Prévia"
                    className="h-9 w-9 shrink-0 rounded-md border border-zinc-200 object-cover bg-zinc-50"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Prévia da mensagem */}
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700">
                Prévia da mensagem no WhatsApp
              </span>
              <label className="flex items-center gap-1.5 text-xs text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editarMensagemLivre}
                  onChange={(e) => {
                    const ativar = e.target.checked;
                    setEditarMensagemLivre(ativar);
                    if (ativar && !mensagemCustom) {
                      setMensagemCustom(previaMensagem);
                    }
                  }}
                  className="rounded border-zinc-300"
                />
                Editar texto livremente
              </label>
            </div>

            {editarMensagemLivre ? (
              <textarea
                rows={6}
                value={mensagemCustom}
                onChange={(e) => setMensagemCustom(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-xs font-mono text-zinc-800 focus:border-[#162C4E] focus:outline-none"
              />
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-700">
                {previaMensagem}
              </pre>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={limparFormulario}
              className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Limpar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="rounded-lg bg-[#162C4E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1e3a66] disabled:opacity-50"
            >
              {enviando ? 'Adicionando à fila...' : 'Adicionar à Fila de Disparos'}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
