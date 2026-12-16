import { useState } from 'react';
import { api } from '../../../api/endpoints';
import { useRun } from '../../../api/hooks';
import { Icon } from '../../../components/ui/Icon';
import { useToast } from '../../../components/ui/Toast';

const KINDS = [['short', 'Short answer'], ['long', 'Paragraph'], ['yes_no', 'Yes / No'], ['date', 'Date']];
let counter = 0;
const withKey = (q) => ({ ...q, kind: q.kind === 'choice' ? 'short' : q.kind, _k: `${q.id || 'new'}-${counter++}` });

/** The questions applicants answer on the apply page. People edit them; suggestions are never saved on their own. */
export function QuestionsEditor({ role, onSaved, saveLabel = 'Save questions' }) {
  const run = useRun();
  const toast = useToast();
  const [items, setItems] = useState(() => (role.screening_questions || []).map(withKey));
  const [busy, setBusy] = useState('');
  const dirty = JSON.stringify(items.map(({ _k, ...q }) => q)) !== JSON.stringify(role.screening_questions || []);

  const patch = (k, change) => setItems((xs) => xs.map((x) => (x._k === k ? { ...x, ...change } : x)));
  const move = (i, d) => setItems((xs) => { const j = i + d; if (j < 0 || j >= xs.length) return xs; const c = [...xs]; [c[i], c[j]] = [c[j], c[i]]; return c; });
  const add = () => setItems((xs) => [...xs, withKey({ prompt: '', kind: 'short', required: true, options: [] })]);

  const suggest = async () => {
    setBusy('suggest');
    const r = await run(() => api.roles.suggestQuestions(role.id));
    setBusy('');
    if (!r) return;
    const have = new Set(items.map((x) => x.prompt.trim().toLowerCase()));
    const fresh = r.questions.filter((q) => !have.has(q.prompt.toLowerCase()));
    setItems((xs) => [...xs, ...fresh.map(withKey)].slice(0, 10));
    toast(r.source === 'ai' ? 'Suggested questions added. Edit or remove any.' : 'Standard questions added. Edit or remove any.');
  };

  const save = async () => {
    const questions = items.map((x) => ({
      ...(x.id ? { id: x.id } : {}), prompt: x.prompt.trim(), kind: x.kind, required: x.required,
      options: [],
    }));
    setBusy('save');
    const r = await run(() => api.roles.saveQuestions(role.id, questions), questions.length ? 'Questions saved.' : 'No questions. Applicants only send their details.');
    setBusy('');
    if (r) { setItems(r.questions.map(withKey)); onSaved?.(r.questions); }
  };

  return (
    <div className="card">
      <div className="row between">
        <div><h2>Questions for applicants</h2><p className="sub">Shown on the apply page, after name and resume. Keep them about the work: up to 10.</p></div>
        <button type="button" className="btn" disabled={!!busy || items.length >= 10} onClick={suggest}><Icon name="spark" /> {busy === 'suggest' ? 'Thinking…' : 'Suggest questions'}</button>
      </div>
      <div className="stack" style={{ marginTop: 16 }}>
        {!items.length && <p className="note">No questions yet. Applicants will only send their details and resume. Add your own or ask for suggestions.</p>}
        {items.map((q, i) => (
          <div key={q._k} className="box">
            <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <span className="chip">{i + 1}</span>
              <input className="in" style={{ marginTop: 0 }} aria-label={`Question ${i + 1}`} placeholder="Type the question" maxLength={300} value={q.prompt} onChange={(e) => patch(q._k, { prompt: e.target.value })} />
              <button type="button" className="btn sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="btn sm" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button type="button" className="btn sm danger" aria-label="Remove question" onClick={() => setItems((xs) => xs.filter((x) => x._k !== q._k))}><Icon name="x" /></button>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <select className="in" style={{ marginTop: 0, width: 'auto' }} aria-label="Answer type" value={q.kind} onChange={(e) => patch(q._k, { kind: e.target.value })}>
                {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={q.required} onChange={(e) => patch(q._k, { required: e.target.checked })} /> Required</label>
            </div>
          </div>
        ))}
        <div className="row between">
          <button type="button" className="btn" disabled={items.length >= 10} onClick={add}>+ Add a question</button>
          <button type="button" className="btn primary" disabled={!!busy || (!dirty && !onSaved)} onClick={save}>{busy === 'save' ? 'Saving…' : saveLabel}</button>
        </div>
      </div>
    </div>
  );
}
