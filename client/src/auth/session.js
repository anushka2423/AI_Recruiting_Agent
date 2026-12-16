// The browser keeps the sign-in tokens in localStorage so a refresh does not sign the person out.
const KEY = 'ha.session';

export const getSession = () => {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
};
export const setSession = (s) => localStorage.setItem(KEY, JSON.stringify(s));
export const clearSession = () => localStorage.removeItem(KEY);
