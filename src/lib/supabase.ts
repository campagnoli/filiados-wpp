import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl) {
  throw new Error('Variável de ambiente NEXT_PUBLIC_SUPABASE_URL não configurada.');
}

if (!supabaseServiceRoleKey) {
  throw new Error('Variável de ambiente SUPABASE_SERVICE_ROLE_KEY não configurada.');
}

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});
