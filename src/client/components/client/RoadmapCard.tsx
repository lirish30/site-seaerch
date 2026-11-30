import { useState, type FormEvent } from "react";
import { clientsApi } from "../../api";
import { problemText } from "../../clientView";
import { Card } from "../ds";
import Icon from "../Icon";
import type { RoadmapStep } from "../../../worker/db/roadmap";

const MAX = 300;

/** One step: a tick box, its number and text (or the edit box), and move up, move down, edit and delete. Every text is a React text node. */
function Step({ step, n, last, busy, onRun, businessId }: {
  step: RoadmapStep; n: number; last: boolean; busy: boolean; businessId: string; onRun: (job: () => Promise<unknown>, fail: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(step.text);
  const done = step.doneAt !== null;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (await onRun(() => clientsApi.editStep(businessId, step.id, { text }), "Could not save that step.")) setEditing(false);
  }
  return (
    <li className={`clx-lad${done ? "" : " open"}`}>
      <input type="checkbox" checked={done} disabled={busy} aria-label={`Done: ${step.text}`} onChange={() => void onRun(() => clientsApi.editStep(businessId, step.id, { done: !done }), "Could not update that step.")} />
      <div className="clx-lad-main">
        {editing ? (
          <form className="clx-inline-form" onSubmit={(e) => void save(e)}>
            <label className="deal-field" htmlFor={`rm-${step.id}`}><span>Step {n}</span>
              <input id={`rm-${step.id}`} type="text" value={text} maxLength={MAX + 20} autoFocus onChange={(e) => setText(e.target.value)} />
            </label>
            <button type="submit" className="btn sm" disabled={busy || text.trim() === ""}>Save</button>
            <button type="button" className="btn-ghost-sm" disabled={busy} onClick={() => { setEditing(false); setText(step.text); }}>Cancel</button>
          </form>
        ) : <span className="clx-setup-text"><b>{n}. {step.text}</b></span>}
      </div>
      {!editing && (
        <div className="ds-row">
          <button type="button" className="ds-icon-btn" disabled={busy || n === 1} aria-label={`Move up: ${step.text}`} title="Move up" onClick={() => void onRun(() => clientsApi.moveStep(businessId, step.id, "up"), "Could not move that step.")}><Icon name="chevron-up" size={14} /></button>
          <button type="button" className="ds-icon-btn" disabled={busy || last} aria-label={`Move down: ${step.text}`} title="Move down" onClick={() => void onRun(() => clientsApi.moveStep(businessId, step.id, "down"), "Could not move that step.")}><Icon name="chevron-down" size={14} /></button>
          <button type="button" className="ds-icon-btn" disabled={busy} aria-label={`Edit: ${step.text}`} title="Edit" onClick={() => { setText(step.text); setEditing(true); }}><Icon name="pen" size={14} /></button>
          <button type="button" className="ds-icon-btn" disabled={busy} aria-label={`Delete: ${step.text}`} title="Delete" onClick={() => void onRun(() => clientsApi.deleteStep(businessId, step.id), "Could not delete that step.")}><Icon name="x" size={14} /></button>
        </div>
      )}
    </li>
  );
}

/**
 * The client's roadmap on the Overview: the plan's steps of work in order. It comes from the roadmap the client signed; Logan ticks steps off, edits them, reorders them and adds more.
 * Nothing here is sent to the client.
 */
export default function RoadmapCard({ businessId, steps, onChanged }: { businessId: string; steps: RoadmapStep[]; onChanged: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  async function run(job: () => Promise<unknown>, fail: string): Promise<boolean> {
    setBusy(true); setError("");
    try { await job(); await onChanged(); return true; }
    catch (e) { setError(problemText(e, fail)); return false; }
    finally { setBusy(false); }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    if (await run(() => clientsApi.addStep(businessId, text), "Could not add that step.")) { setText(""); setAdding(false); }
  }
  const done = steps.filter((s) => s.doneAt !== null).length;
  return (
    <Card icon="list" title="Roadmap" note={steps.length ? `${done} of ${steps.length} done` : undefined} flush>
      {steps.length === 0 && !adding && <p className="clx-help clx-rm-pad">No roadmap yet. It comes from the signed proposal, or add the first step here.</p>}
      {steps.length > 0 && <ul className="clx-lad-list">{steps.map((s, i) => <Step key={s.id} step={s} n={i + 1} last={i === steps.length - 1} busy={busy} businessId={businessId} onRun={run} />)}</ul>}
      {error && <p className="error small clx-lad-err" role="alert">{error}</p>}
      <div className="clx-rm-pad">
        {adding ? (
          <form className="clx-inline-form" onSubmit={(e) => void add(e)}>
            <label className="deal-field" htmlFor="rm-new"><span>New step</span>
              <input id="rm-new" type="text" value={text} maxLength={MAX + 20} autoFocus onChange={(e) => setText(e.target.value)} />
            </label>
            <button type="submit" className="btn sm" disabled={busy || text.trim() === ""}>Add</button>
            <button type="button" className="btn-ghost-sm" disabled={busy} onClick={() => { setAdding(false); setText(""); }}>Cancel</button>
          </form>
        ) : <button type="button" className="btn sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} />Add a step</button>}
      </div>
    </Card>
  );
}
