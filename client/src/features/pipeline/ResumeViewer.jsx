import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import { Modal } from '../../components/ui/Modal';

/** Opens a resume through a short-lived signed link from the API. PDFs show inline. */
export function ResumeViewer({ application, onClose }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api.applications.resumeUrl(application.id).then((r) => setState({ url: r.url })).catch((e) => setState({ error: e.message }));
  }, [application.id]);
  const isPdf = /\.pdf$/i.test(application.resume_filename || '');
  return (
    <Modal title={application.resume_filename || 'Resume'} onClose={onClose}>
      {state.loading && <div className="work"><span className="spin" />Opening…</div>}
      {state.error && <div className="kempty err">{state.error}</div>}
      {state.url && isPdf && <iframe className="rvf" src={state.url} title="Resume" />}
      {state.url && !isPdf && (
        <div className="kempty">Word files cannot be shown in the page. <a className="link" href={state.url} target="_blank" rel="noreferrer">Open the file</a></div>
      )}
    </Modal>
  );
}
