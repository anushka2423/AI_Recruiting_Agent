import { useEffect, useRef } from 'react';
import { Icon } from './Icon';

const open = []; // modals currently showing; Escape closes only the top one

export function Modal({ title, onClose, small = false, children }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const me = {};
    open.push(me);
    const onKey = (e) => e.key === 'Escape' && open[open.length - 1] === me && close.current();
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); open.splice(open.indexOf(me), 1); };
  }, []);
  return (
    <div className="rv" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`rvbox ${small ? 'sm' : ''}`} role="dialog" aria-label={title}>
        <div className="row between"><b>{title}</b><button className="btn sm" onClick={onClose}><Icon name="x" /> Close</button></div>
        {children}
      </div>
    </div>
  );
}
