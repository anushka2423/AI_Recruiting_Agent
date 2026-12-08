import { useEffect } from 'react';
import { Icon } from './Icon';

export function Modal({ title, onClose, small = false, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="rv" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`rvbox ${small ? 'sm' : ''}`} role="dialog" aria-label={title}>
        <div className="row between"><b>{title}</b><button className="btn sm" onClick={onClose}><Icon name="x" /> Close</button></div>
        {children}
      </div>
    </div>
  );
}
