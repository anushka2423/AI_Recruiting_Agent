import { Icon } from './Icon';

/** The "needs your approval" / "approved" banner used wherever a person must decide. */
export const Gate = ({ title, sub, ok = false, children }) => (
  <div className={`gate ${ok ? 'cleared' : ''}`}>
    <div className="t">
      <div className="lock"><Icon name={ok ? 'check' : 'lock'} /></div>
      <div><b>{title}</b><span className="s">{sub}</span></div>
    </div>
    <div className="row">{children}</div>
  </div>
);
