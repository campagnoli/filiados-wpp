'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

function parseRecoveryTokens(): { accessToken: string | null; tokenHash: string | null } {
  if (typeof window === 'undefined') {
    return { accessToken: null, tokenHash: null };
  }

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);

  return {
    accessToken: hashParams.get('access_token'),
    tokenHash: searchParams.get('token_hash'),
  };
}

export default function RedefinirSenhaPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [sucesso, setSucesso] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const tokensJson = useSyncExternalStore(
    () => () => {},
    () => JSON.stringify(parseRecoveryTokens()),
    () => JSON.stringify({ accessToken: null, tokenHash: null }),
  );
  const tokens = JSON.parse(tokensJson) as {
    accessToken: string | null;
    tokenHash: string | null;
  };
  const temToken = Boolean(tokens.accessToken || tokens.tokenHash);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    if (password.length < 6) {
      setErro('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErro('As senhas não coincidem.');
      return;
    }

    setEnviando(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: tokens.accessToken,
          tokenHash: tokens.tokenHash,
          password,
        }),
      });

      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErro(json.error ?? 'Erro ao redefinir senha.');
        return;
      }

      setSucesso(true);
    } catch {
      setErro('Falha de rede ao redefinir senha.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-xs font-bold text-white">
            FW
          </span>
          <h1 className="text-lg font-semibold text-zinc-900">
            Gestão Tata Promos — Redefinir Senha
          </h1>
        </div>

        {sucesso ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
              Senha atualizada com sucesso! Agora você já pode entrar no painel.
            </div>
            <Link
              href="/"
              className="block w-full rounded-lg bg-zinc-900 py-2.5 text-center text-sm font-medium text-white hover:bg-zinc-800"
            >
              Ir para o Login
            </Link>
          </div>
        ) : !temToken ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
              Link de recuperação ausente ou expirado. Volte à tela de login e clique em &ldquo;Esqueci minha senha&rdquo; para solicitar um novo e-mail.
            </div>
            <Link
              href="/"
              className="block w-full rounded-lg border border-zinc-200 py-2.5 text-center text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Voltar ao Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-zinc-800">
                Nova senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            {erro && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {erro}
              </div>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {enviando ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
