import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { SIGNED_OUT_EVENT } from '../api/client';
import { clearSession, getSession, setSession } from './session';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

/** Knows who is signed in. `status` is 'loading' until the saved session has been checked once. */
export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(getSession() ? 'loading' : 'out');

  useEffect(() => {
    if (!getSession()) return undefined;
    let live = true;
    api.auth.me()
      .then((r) => { if (live) { setUser(r.user); setStatus('in'); } })
      .catch(() => { if (live) { clearSession(); setStatus('out'); } });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const onOut = () => { qc.clear(); setUser(null); setStatus('out'); };
    window.addEventListener(SIGNED_OUT_EVENT, onOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onOut);
  }, [qc]);

  const login = useCallback(async (email, password) => {
    const r = await api.auth.login(email, password);
    qc.clear();
    setSession(r.session);
    setUser(r.user);
    setStatus('in');
  }, [qc]);

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => {});
    clearSession();
    qc.clear(); // nothing from this person's session stays in memory
    setUser(null);
    setStatus('out');
  }, [qc]);

  const value = useMemo(() => ({ user, status, isAdmin: !!user?.isAdmin, restricted: !!user?.restricted, login, logout }), [user, status, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
