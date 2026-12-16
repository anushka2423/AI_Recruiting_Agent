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

/**
 * A throw-away client for signing people in. It is kept separate from the shared client above because
 * signing in makes a client act as that person, which must never happen to the service-role client.
 */
export function supabaseAuthClient() {
  if (!supabaseConfigured) {
    throw new AppError(503, 'supabase_not_configured', 'The database is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}
