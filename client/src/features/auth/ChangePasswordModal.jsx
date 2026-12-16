import { useState } from 'react';
import { api } from '../../api/endpoints';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/ui/Toast';

export function ChangePasswordModal({ onClose }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== again) { setError('The two new passwords do not match.'); return; }
    setBusy(true);
    setError('');
    try {
      await api.auth.changePassword(current, next);
      toast('Password changed.');
      onClose();
    } catch (err) {
      setError(err.details?.newPassword?.[0] || err.message);
      setBusy(false);
    }
  };

  return (
    <Modal small title="Change password" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {error && <div className="err card flat" role="alert">{error}</div>}
        <label className="f">Current password<input className="in" type="password" autoComplete="current-password" required disabled={busy} value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="f">New password (10 or more characters)<input className="in" type="password" autoComplete="new-password" minLength={10} required disabled={busy} value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <label className="f">New password again<input className="in" type="password" autoComplete="new-password" minLength={10} required disabled={busy} value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        <button className="btn accent" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
    </Modal>
  );
}
