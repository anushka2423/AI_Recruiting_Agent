import { supabase } from '../../lib/supabase.js';
import { unwrap } from '../../lib/errors.js';

/** Record who did what and why. Every state change in the app goes through here. */
export async function logEvent(user, { action, reason = '', entityType, entityId, roleId, details = {}, agent }) {
  unwrap(
    await supabase().from('audit_events').insert({
      actor_type: agent ? 'agent' : user ? 'human' : 'system',
      actor_label: agent?.label || user?.label || 'System',
      action, reason,
      entity_type: entityType ?? null,
      entity_id: entityId ?? null,
      role_id: roleId ?? null,
      details,
    }),
  );
}

export async function listEvents({ limit = 100, roleId, entityId } = {}) {
  let q = supabase().from('audit_events').select('*').order('created_at', { ascending: false }).limit(limit);
  if (roleId) q = q.eq('role_id', roleId);
  if (entityId) q = q.eq('entity_id', entityId);
  return unwrap(await q);
}
