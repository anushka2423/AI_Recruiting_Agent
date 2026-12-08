import { supabase } from '../../lib/supabase.js';
import { AppError, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';

export async function isPaused() {
  const row = unwrap(await supabase().from('app_settings').select('value').eq('key', 'paused').maybeSingle());
  return row?.value === true;
}

export async function setPaused(user, paused) {
  unwrap(await supabase().from('app_settings').upsert({ key: 'paused', value: paused, updated_at: new Date().toISOString() }));
  await logEvent(user, {
    action: paused ? 'Paused all emails, invites and posts' : 'Resumed emails, invites and posts',
    reason: 'Pause switch',
  });
  return paused;
}

/** Call before any action that would release something to a candidate or approve a gate. */
export async function assertNotPaused() {
  if (await isPaused()) throw new AppError(409, 'paused', 'Everything is paused. Switch the pause off to continue.');
}
