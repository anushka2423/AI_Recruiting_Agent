import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useDesignations, useEmployees, useRun } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import { PageHead } from '../../components/layout/PageHead';
import { Modal } from '../../components/ui/Modal';
import { Empty, QueryState } from '../../components/ui/Working';
import { LEVEL_LABEL } from '../../lib/constants';

const makePassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
};

function LevelPicker({ value, onChange, disabled }) {
  const toggle = (n) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n].sort());
  return (
    <fieldset className="f" style={{ border: 0, padding: 0, marginInline: 0, minWidth: 0 }}>
      <legend style={{ padding: 0 }}>Interview levels</legend>
      <div className="row" style={{ marginTop: 8, gap: 24 }}>
        {[1, 2].map((n) => (
          <label key={n} className="chk">
            <input type="checkbox" disabled={disabled} checked={value.includes(n)} onChange={() => toggle(n)} /> {LEVEL_LABEL[n]}
          </label>
        ))}
      </div>
      <span className="note">Decides who appears in the interviewer list for each round.</span>
    </fieldset>
  );
}

/** The designation list with a + button: it opens a small window to add a new designation, which then shows up selected here. */
function DesignationSelect({ value, onChange, designations, disabled, onAdd }) {
  return (
    <label className="f">Designation
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <select className="in" style={{ marginTop: 0 }} disabled={disabled} value={value || ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">None yet</option>
          {designations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button type="button" className="btn sm" style={{ flex: 'none' }} disabled={disabled} onClick={onAdd} aria-label="Add a new designation" title="Add a new designation">+</button>
      </div>
    </label>
  );
}

/** A small window with one field: the new designation is saved, then picked in the list behind it. */
function NewDesignationModal({ onClose, onCreated }) {
  const run = useRun();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError('');
    const r = await run(() => api.admin.createDesignation(name.trim()), (x) => `${x.designation.name} added.`, { onError: setError });
    setBusy(false);
    if (r) onCreated(r.designation.id);
  };
  return (
    <Modal small title="New designation" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {error && <div className="err card flat" role="alert">{error}</div>}
        <label className="f">Designation<input className="in" autoFocus required minLength={2} maxLength={80} disabled={busy} value={name} placeholder="For example, Engineering Manager" onChange={(e) => setName(e.target.value)} /></label>
        <button className="btn accent" disabled={busy || name.trim().length < 2}>{busy ? 'Adding…' : 'Add designation'}</button>
      </form>
    </Modal>
  );
}

/** Add a person (with a first password you hand to them) or edit one. */
function EmployeeModal({ employee, designations, onClose }) {
  const run = useRun();
  const { user } = useAuth();
  const editing = !!employee;
  const self = employee?.id === user?.id;
  const [fullName, setFullName] = useState(employee?.fullName || '');
  const [email, setEmail] = useState(employee?.email || '');
  const [password, setPassword] = useState(editing ? '' : makePassword());
  const [designationId, setDesignationId] = useState(employee?.designation?.id || null);
  const [addingDesignation, setAddingDesignation] = useState(false);
  const [levels, setLevels] = useState(employee?.interviewLevels || []);
  const [active, setActive] = useState(employee?.active ?? true);
  const isAdminUser = employee?.role === 'admin';
  const [appRole, setAppRole] = useState(employee?.role === 'interviewer' ? 'interviewer' : 'employee');
  const [approvalAccess, setApprovalAccess] = useState(employee?.approvalAccess ?? false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fail = (msg) => { setError(msg); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = editing
      ? await run(() => api.admin.updateEmployee(employee.id, { fullName, designationId, interviewLevels: levels, active, ...(isAdminUser ? {} : { appRole, approvalAccess }) }), `${fullName} updated.`, { onError: fail })
      : await run(() => api.admin.createEmployee({ fullName, email, password, designationId, interviewLevels: levels, appRole, approvalAccess }), `${fullName} added. Share the password with them.`, { onError: fail });
    setBusy(false);
    if (r) onClose();
  };

  const reset = async () => {
    const next = makePassword();
    setBusy(true);
    const r = await run(() => api.admin.resetPassword(employee.id, next), 'New password set.', { onError: fail });
    setBusy(false);
    if (r) setPassword(next);
  };

  return (
    <>
    <Modal small title={editing ? `Edit ${employee.fullName}` : 'Add an employee'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {error && <div className="err card flat" role="alert">{error}</div>}
        <label className="f">Full name<input className="in" required minLength={2} disabled={busy} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label className="f">Email<input className="in" type="email" required disabled={busy || editing} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {!editing && (
          <label className="f">First password
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="in" style={{ marginTop: 0 }} required minLength={10} disabled={busy} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn sm" disabled={busy} onClick={() => setPassword(makePassword())}>New</button>
            </div>
            <span className="note">Copy it now and give it to them; it is not shown again. They can change it after signing in.</span>
          </label>
        )}
        <DesignationSelect value={designationId} onChange={setDesignationId} designations={designations} disabled={busy} onAdd={() => setAddingDesignation(true)} />
        {!isAdminUser && (
          <fieldset className="f" style={{ border: 0, padding: 0, marginInline: 0, minWidth: 0 }}>
            <legend style={{ padding: 0 }}>Access</legend>
            <div className="stack" style={{ marginTop: 10 }}>
              <label className="chk"><input type="radio" name="access" disabled={busy} checked={appRole === 'employee'} onChange={() => setAppRole('employee')} /> Hiring team: sees and does everything except admin</label>
              <label className="chk"><input type="radio" name="access" disabled={busy} checked={appRole === 'interviewer'} onChange={() => setAppRole('interviewer')} /> Interviewer: sees only the roles and interviews assigned to them</label>
              {appRole === 'interviewer' && (
                <label className="chk" style={{ marginLeft: 30 }}><input type="checkbox" disabled={busy} checked={approvalAccess} onChange={(e) => setApprovalAccess(e.target.checked)} /> Approval access: sees every role and interview, and can approve</label>
              )}
            </div>
          </fieldset>
        )}
        <LevelPicker value={levels} onChange={setLevels} disabled={busy} />
        {editing && (
          <label className="chk">
            <input type="checkbox" checked={active} disabled={busy || self} onChange={(e) => setActive(e.target.checked)} />
            Can sign in{self && ' (you cannot switch off your own account)'}
          </label>
        )}
        <button className="btn accent" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add employee'}</button>
        {editing && (
          <div className="box">
            <b>Forgot password?</b>
            <p className="note" style={{ margin: '4px 0 10px' }}>Sets a new random password. Their current one stops working.</p>
            <button type="button" className="btn sm" disabled={busy} onClick={reset}>Set a new password</button>
            {password && <p style={{ margin: '10px 0 0' }}>New password: <code>{password}</code></p>}
          </div>
        )}
      </form>
    </Modal>
    {addingDesignation && <NewDesignationModal onClose={() => setAddingDesignation(false)} onCreated={(id) => { setDesignationId(id); setAddingDesignation(false); }} />}
    </>
  );
}

function EmployeesTab({ designations }) {
  const q = useEmployees();
  const [modal, setModal] = useState(null); // { employee? }
  return (
    <>
      <div className="row between" style={{ marginBottom: 12 }}>
        <p className="sub" style={{ margin: 0, flex: '1 1 320px' }}>Hiring-team members do all the hiring work. Interviewers only see their own interviews, unless given approval access. Only admins see this page.</p>
        <button className="btn accent" onClick={() => setModal({})}>+ Add employee</button>
      </div>
      <QueryState query={q}>
        {(people) => !people.length ? <Empty title="No one yet">Add your first employee.</Empty> : (
          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="tbl">
              <thead><tr><th>Name</th><th>Designation</th><th>Interview levels</th><th>Access</th><th /></tr></thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <td><b>{p.fullName}</b><div className="note">{p.email}</div></td>
                    <td>{p.designation?.name || <span className="note">None yet</span>}</td>
                    <td>{p.interviewLevels.length ? p.interviewLevels.map((n) => LEVEL_LABEL[n]).join(', ') : <span className="note">Not an interviewer</span>}</td>
                    <td><span className={`chip ${p.active ? 'ok' : 'bad'}`}>{p.role === 'admin' ? 'Admin' : p.active ? (p.role === 'interviewer' ? (p.approvalAccess ? 'Interviewer + approvals' : 'Interviewer') : 'Active') : 'Switched off'}</span></td>
                    <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => setModal({ employee: p })}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>
      {modal && <EmployeeModal employee={modal.employee} designations={designations} onClose={() => setModal(null)} />}
    </>
  );
}

/** A list of names an admin keeps: add, rename, remove. Used for designations and company branches. */
function NameListTab({ items, noun, placeholder, countLabel, countKey, onCreate, onRename, onDelete, emptyHint }) {
  const run = useRun();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await run(() => onCreate(name), `${name} added.`);
    setBusy(false);
    if (r) setName('');
  };
  const save = async () => {
    setBusy(true);
    const r = await run(() => onRename(editing.id, editing.name), `${noun} renamed.`);
    setBusy(false);
    if (r) setEditing(null);
  };

  return (
    <>
      <form className="row" onSubmit={add} style={{ marginBottom: 16, flexWrap: 'nowrap' }}>
        <input className="in" style={{ marginTop: 0, maxWidth: 360 }} required minLength={2} maxLength={80} placeholder={placeholder} disabled={busy} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn accent" disabled={busy || name.trim().length < 2}>+ Add</button>
      </form>
      {!items.length ? <Empty title={`No ${noun}s yet`}>{emptyHint}</Empty> : (
        <div className="card" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>{noun[0].toUpperCase() + noun.slice(1)}</th><th>{countLabel}</th><th /></tr></thead>
            <tbody>
              {items.map((d) => (
                <tr key={d.id}>
                  <td>{editing?.id === d.id
                    ? <input className="in" style={{ marginTop: 0 }} autoFocus value={editing.name} onChange={(e) => setEditing({ id: d.id, name: e.target.value })} />
                    : <b>{d.name}</b>}</td>
                  <td className="num">{d[countKey]}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      {editing?.id === d.id ? (
                        <>
                          <button className="btn sm" onClick={() => setEditing(null)}>Cancel</button>
                          <button className="btn sm accent" disabled={busy || editing.name.trim().length < 2} onClick={save}>Save</button>
                        </>
                      ) : (
                        <>
                          <button className="btn sm" onClick={() => setEditing({ id: d.id, name: d.name })}>Rename</button>
                          <button className="btn sm danger" disabled={busy || d[countKey] > 0} title={d[countKey] ? 'Still in use' : ''}
                            onClick={async () => { if (window.confirm(`Remove ${d.name}?`)) { setBusy(true); await run(() => onDelete(d.id), `${d.name} removed.`); setBusy(false); } }}>Remove</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Admin only: people, their designation and interview levels, and the list of designations. */
export function TeamPage() {
  const [tab, setTab] = useState('employees');
  const designationsQ = useDesignations();
  return (
    <>
      <PageHead over="Admin" title="Team" lede="Add employees, give them a designation and say which interview rounds they can take." />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'employees'} onClick={() => setTab('employees')}>Employees</button>
        <button role="tab" aria-selected={tab === 'designations'} onClick={() => setTab('designations')}>Designations</button>
      </div>
      <div style={{ marginTop: 20 }}>
        <QueryState query={designationsQ}>
          {(designations) => (tab === 'employees' ? <EmployeesTab designations={designations} /> : (
            <NameListTab items={designations} noun="designation" placeholder="New designation, for example Engineering Manager" countLabel="People" countKey="employeeCount" emptyHint="Create one, then assign it to an employee."
              onCreate={api.admin.createDesignation} onRename={api.admin.renameDesignation} onDelete={api.admin.deleteDesignation} />
          ))}
        </QueryState>
      </div>
    </>
  );
}
