import { useState } from 'react';
import { Icon } from '../../../components/ui/Icon';
import { useToast } from '../../../components/ui/Toast';
import { splitLines } from '../../../lib/format';
import { useBusy } from '../../../lib/useBusy';
import { downloadJd } from './exportJd';

const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

/** The job description text itself, in the order people read it. Works on a finished or half-written body. */
export function JdBody({ body: b, changeNote }) {
  const intro = strs(b.intro).length ? strs(b.intro) : strs([b.about]);
  const resp = strs(b.responsibilities);
  const must = strs(b.mustHaves);
  const good = strs(b.goodToHave);
  const m = b.mindset && typeof b.mindset === 'object' ? b.mindset : {};
  const points = strs(m.points);
  const closing = strs(m.closing);
  const List = ({ items }) => <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
  return (
    <>
      {b.headline && <h3 className="jdhead">{b.headline}</h3>}
      {b.tagline && <p className="jdtag">{b.tagline}</p>}
      {!!intro.length && <>
        {b.introTitle && <h4>{b.introTitle}</h4>}
        {intro.map((x, i) => <p key={i}>{x}{i === intro.length - 1 && changeNote && <> <mark style={{ background: 'var(--accent-soft)' }}>Revised: {changeNote}.</mark></>}</p>)}
      </>}
      {!!resp.length && <><h4>What You Will Do</h4><List items={resp} /></>}
      {!!(must.length || good.length) && <h4>What We Look For</h4>}
      {!!must.length && <><h5>Must-Have</h5><List items={must} /></>}
      {!!good.length && <><h5>Good to Have</h5><List items={good} /></>}
      {!!(m.intro || points.length) && <h4>The Mindset We Hire For</h4>}
      {m.intro && <p>{m.intro}</p>}
      {!!points.length && <List items={points} />}
      {closing.map((x, i) => <p key={i}>{x}</p>)}
    </>
  );
}

/** Read-only job description, laid out as in the prototype. */
export function JdDocument({ version }) {
  return (
    <div className="doc">
      <JdBody body={version.body} changeNote={version.version > 1 ? version.change_note : ''} />
    </div>
  );
}

/** Profile discovery is a later phase (needs a separate privacy and product decision). */
export function ProfileDiscoveryPlaceholder() {
  return (
    <div className="card">
      <div className="row between"><h2>People who may fit</h2><span className="chip">Not turned on</span></div>
      <div className="kempty" style={{ marginTop: 14 }}>
        Finding people outside the company is not part of this version. It needs a separate privacy and product decision first. For now, add resumes you receive.
      </div>
    </div>
  );
}

export function DownloadButtons({ role, version }) {
  const toast = useToast();
  const go = (format) => { try { toast(`Saved ${downloadJd(role, version, format)}`); } catch { toast('Could not create the file.'); } };
  return (
    <div className="row">
      <button className="btn sm" type="button" onClick={() => go('pdf')}><Icon name="file" /> Download PDF</button>
      <button className="btn sm" type="button" onClick={() => go('docx')}><Icon name="file" /> Download Word (.docx)</button>
    </div>
  );
}

/** Edit the wording of a version that is waiting for approval. */
const Field = ({ label, value, set, rows = 4 }) => (
  <label className="f">{label}<textarea className="in" rows={rows} value={value} onChange={(e) => set(e.target.value)} /></label>
);
const Line = ({ label, value, set }) => <label className="f">{label}<input className="in" value={value} onChange={(e) => set(e.target.value)} /></label>;

export function JdEditor({ version, onSave, onCancel }) {
  const [saving, guard] = useBusy();
  const b = version.body;
  const m = b.mindset || {};
  const j = (a) => (Array.isArray(a) ? a.join('\n') : '');
  const [headline, setHeadline] = useState(b.headline || '');
  const [tagline, setTagline] = useState(b.tagline || '');
  const [introTitle, setIntroTitle] = useState(b.introTitle || '');
  const [intro, setIntro] = useState(j(b.intro) || b.about || '');
  const [resp, setResp] = useState(j(b.responsibilities));
  const [must, setMust] = useState(j(b.mustHaves));
  const [goodTo, setGoodTo] = useState(j(b.goodToHave));
  const [mIntro, setMIntro] = useState(m.intro || '');
  const [mPoints, setMPoints] = useState(j(m.points));
  const [mClosing, setMClosing] = useState(j(m.closing));
  const save = () => guard(() => onSave({
    headline: headline.trim(), tagline: tagline.trim(), introTitle: introTitle.trim(), intro: splitLines(intro),
    responsibilities: splitLines(resp), mustHaves: splitLines(must), goodToHave: splitLines(goodTo),
    mindset: { intro: mIntro.trim(), points: splitLines(mPoints), closing: splitLines(mClosing) },
  }));
  return (
    <fieldset className="stack" disabled={saving} aria-busy={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <Line label="Headline (job title and place)" value={headline} set={setHeadline} />
      <Line label="Second line (company, work mode)" value={tagline} set={setTagline} />
      <Line label="Heading above the introduction" value={introTitle} set={setIntroTitle} />
      <Field label="Introduction (one paragraph per line)" value={intro} set={setIntro} rows={7} />
      <Field label="What you will do (one per line)" value={resp} set={setResp} rows={7} />
      <Field label="Must-have (one per line)" value={must} set={setMust} />
      <Field label="Good to have (one per line)" value={goodTo} set={setGoodTo} rows={3} />
      <Line label="Mindset: lead-in line" value={mIntro} set={setMIntro} />
      <Field label="Mindset: points (one per line)" value={mPoints} set={setMPoints} />
      <Field label="Mindset: closing lines (one per line)" value={mClosing} set={setMClosing} rows={3} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn primary" disabled={!headline.trim() || !splitLines(intro).length} onClick={save}>{saving ? 'Saving…' : 'Save changes'}</button>
      </div>
    </fieldset>
  );
}
