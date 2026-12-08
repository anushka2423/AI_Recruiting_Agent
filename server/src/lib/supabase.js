import { createClient } from '@supabase/supabase-js';
import { env, supabaseConfigured } from '../config/env.js';
import { AppError } from './errors.js';

let client;

/** Service-role client. Only ever used on the server; bypasses Row Level Security. */
export function supabase() {
  if (!supabaseConfigured) {
    throw new AppError(503, 'supabase_not_configured', 'The database is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  client ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
