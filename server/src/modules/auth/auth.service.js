import { supabase, supabaseAuthClient } from '../../lib/supabase.js';
import { AppError } from '../../lib/errors.js';
import { loadActiveProfile, toUser } from '../../middleware/auth.js';
import { logEvent } from '../audit/audit.service.js';

const sessionOf = (s) => ({ accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at });

export async function login(email, password) {
  const { data, error } = await supabaseAuthClient().auth.signInWithPassword({ email, password });
  // Same message for a wrong email and a wrong password, so nobody can check who has an account.
  if (error || !data?.session) throw new AppError(401, 'invalid_credentials', 'The email or password is not right.');
  const user = toUser(await loadActiveProfile(data.user.id));
  return { session: sessionOf(data.session), user };
}

export async function refresh(refreshToken) {
  const { data, error } = await supabaseAuthClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data?.session) throw new AppError(401, 'invalid_session', 'Your session has expired. Please sign in again.');
  const user = toUser(await loadActiveProfile(data.user.id));
  return { session: sessionOf(data.session), user };
}

/** Best effort: end the session on the server too. The browser forgets it either way. */
export async function logout(accessToken) {
  if (!accessToken) return;
  await supabase().auth.admin.signOut(accessToken).catch(() => {});
}

export async function changePassword(user, currentPassword, newPassword) {
  const { error } = await supabaseAuthClient().auth.signInWithPassword({ email: user.email, password: currentPassword });
  if (error) throw new AppError(400, 'wrong_password', 'The current password is not right.');
  const { error: updateError } = await supabase().auth.admin.updateUserById(user.id, { password: newPassword });
  if (updateError) throw new AppError(400, 'password_rejected', updateError.message);
  await logEvent(user, { action: `${user.fullName} changed their password`, reason: 'Account security', entityType: 'profile', entityId: user.id });
}
