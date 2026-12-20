import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Icon } from '../../components/ui/Icon';

/** A small delete icon. Asks first, then deletes the application, its resume and its interviews for good. */
export function DeleteCandidateButton({ app }) {
  const run = useRun();
  const name = app.candidate.full_name;
  const stop = (e) => e.stopPropagation();
  const onClick = async (e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete ${name}?\n\nTheir application, resume and interviews are removed for good. This cannot be undone.`)) return;
    await run(() => api.applications.remove(app.id), `${name} deleted.`);
  };
  return (
    <button type="button" className="xbtn" title={`Delete ${name}`} aria-label={`Delete ${name}`} draggable={false}
      onClick={onClick} onKeyDown={stop} onMouseDown={stop}><Icon name="trash" /></button>
  );
}
