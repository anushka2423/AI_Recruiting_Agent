/**
 * Creates the first admin (or another one). Run from the repo root:
 *   npm run create-admin -w server -- you@company.com "Your Name" "a-long-password"
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env and migration 0004 applied.
 * If the email already has a Supabase account, it is promoted to admin and its password is left alone.
 */
import { supabase } from '../src/lib/supabase.js';

const [email, fullName, password] = process.argv.slice(2);
if (!email || !fullName || !password || password.length < 10) {
  console.error('Usage: npm run create-admin -w server -- <email> "<full name>" "<password, 10+ characters>"');
  process.exit(1);
}

const sb = supabase();
let userId;
const created = await sb.auth.admin.createUser({ email: email.toLowerCase(), password, email_confirm: true, user_metadata: { full_name: fullName } });
if (created.error) {
  if (!/already|registered|exists/i.test(created.error.message)) { console.error(created.error.message); process.exit(1); }
  const { data } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
  userId = data?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
  if (!userId) { console.error('That email exists but could not be found. Check the Supabase Auth users list.'); process.exit(1); }
} else {
  userId = created.data.user.id;
}

const { error } = await sb.from('profiles').upsert({ id: userId, full_name: fullName, email: email.toLowerCase(), app_role: 'admin', active: true });
if (error) { console.error(error.message); process.exit(1); }
console.log(`Admin ready: ${email}`);
