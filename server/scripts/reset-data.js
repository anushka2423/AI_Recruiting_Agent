/**
 * Deletes all hiring data and every non-admin account. Admins, their logins and app_settings are kept.
 *   npm run reset-data -w server            shows what would be deleted, deletes nothing
 *   npm run reset-data -w server -- --yes   deletes it (cannot be undone)
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env.
 */
import { supabase } from '../src/lib/supabase.js';
import { env } from '../src/config/env.js';

const apply = process.argv.includes('--yes');
const sb = supabase();
// Children first, so foreign keys never block a delete.
const TABLES = ['messages', 'interviews', 'approvals', 'audit_events', 'suggested_profiles', 'discovery_searches', 'criteria', 'applications', 'jd_versions', 'candidates', 'roles'];

const count = async (t) => {
  const { count: n, error } = await sb.from(t).select('*', { count: 'exact', head: true });
  if (error) throw new Error(`${t}: ${error.message}`);
  return n;
};
async function listFiles(prefix = '') {
  const { data, error } = await sb.storage.from(env.RESUME_BUCKET).list(prefix, { limit: 1000 });
  if (error) throw new Error(`storage: ${error.message}`);
  const out = [];
  for (const f of data) {
    const path = prefix ? `${prefix}/${f.name}` : f.name;
    if (f.id === null) out.push(...(await listFiles(path))); else out.push(path);
  }
  return out;
}

const { data: profiles, error: pe } = await sb.from('profiles').select('id, email, app_role');
if (pe) { console.error(pe.message); process.exit(1); }
const keep = profiles.filter((p) => p.app_role === 'admin');
const drop = profiles.filter((p) => p.app_role !== 'admin');
const { count: designations } = await sb.from('designations').select('*', { count: 'exact', head: true });
const files = await listFiles();

console.log(apply ? 'DELETING:' : 'Would delete (add --yes to do it):');
for (const t of TABLES) console.log(`  ${t.padEnd(20)} ${await count(t)} rows`);
console.log(`  ${'designations'.padEnd(20)} ${designations} rows`);
console.log(`  ${'resume files'.padEnd(20)} ${files.length}`);
console.log(`  non-admin accounts   ${drop.length}: ${drop.map((p) => p.email).join(', ') || 'none'}`);
console.log(`Keeping admins: ${keep.map((p) => p.email).join(', ')}; app_settings untouched.`);
if (!apply) process.exit(0);

const must = (r, what) => { if (r.error) { console.error(`${what}: ${r.error.message}`); process.exit(1); } };
for (const t of TABLES) must(await sb.from(t).delete().not('id', 'is', null), t);
for (let i = 0; i < files.length; i += 100) must(await sb.storage.from(env.RESUME_BUCKET).remove(files.slice(i, i + 100)), 'storage');
must(await sb.from('profiles').update({ designation_id: null }).in('id', keep.map((p) => p.id)), 'admin designation');
for (const p of drop) {
  must(await sb.auth.admin.deleteUser(p.id), `account ${p.email}`); // removes the profile with it
}
must(await sb.from('profiles').delete().in('id', drop.map((p) => p.id)), 'profiles');
must(await sb.from('designations').delete().not('id', 'is', null), 'designations');

console.log('\nAfter:');
for (const t of [...TABLES, 'designations']) console.log(`  ${t.padEnd(20)} ${await count(t)} rows`);
console.log(`  resume files         ${(await listFiles()).length}`);
const { data: left } = await sb.from('profiles').select('email, app_role');
console.log(`  accounts left        ${left.map((p) => `${p.email} (${p.app_role})`).join(', ')}`);
