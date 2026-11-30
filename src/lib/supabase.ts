import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function getSupabaseCredentials(): { url: string; serviceRoleKey: string } {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl) {
    throw new Error('Variável de ambiente NEXT_PUBLIC_SUPABASE_URL não configurada.');
  }

  if (!supabaseServiceRoleKey) {
    throw new Error('Variável de ambiente SUPABASE_SERVICE_ROLE_KEY não configurada.');
  }

  return { url: supabaseUrl, serviceRoleKey: supabaseServiceRoleKey };
}

/**
 * Cria uma instância isolada para operações de login/OTP sem contaminar
 * o header Authorization do cliente singleton `supabaseAdmin`.
 */
export function createFreshSupabaseClient(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseCredentials();
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createFreshSupabaseClient();
  return cachedClient;
}

export const supabaseAdmin: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabaseAdmin();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
