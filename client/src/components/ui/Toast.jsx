import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const NOOP = Object.assign(() => {}, { error: () => {}, success: () => {} });
const ToastContext = createContext(NOOP);
/** `toast('Saved.')` for a plain message, `toast.success('Saved.')` and `toast.error(err)` for a green or red one. */
export const useToast = () => useContext(ToastContext);

/** An error from the server or the network, in words anyone can follow. */
export const errorText = (err, fallback = 'Something went wrong. Please try again.') => {
  if (typeof err === 'string') return err;
  if (!err) return fallback;
  if (err.status === 0 || err.code === 'network') return 'We cannot reach the server. Check your internet and try again.';
  return err.message || fallback;
};

const SHOW_MS = { info: 3600, success: 3600, error: 7000 }; // problems stay longer so they can be read

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const dismiss = useCallback((id) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback((message, kind = 'info') => {
    const text = kind === 'error' ? errorText(message) : message;
    if (!text) return;
    const id = Math.random();
    setItems((xs) => [...xs.filter((x) => x.message !== text).slice(-3), { id, message: text, kind }]);
    setTimeout(() => dismiss(id), SHOW_MS[kind] || SHOW_MS.info);
  }, [dismiss]);
  const api = useMemo(() => Object.assign((m) => push(m, 'info'), { success: (m) => push(m, 'success'), error: (m) => push(m, 'error') }), [push]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div id="toastHost" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
            <span className="toast-ico" aria-hidden="true">{t.kind === 'error' ? '!' : t.kind === 'success' ? '✓' : 'i'}</span>
            <span>{t.message}</span>
            <button type="button" className="toast-x" aria-label="Close message" onClick={() => dismiss(t.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
