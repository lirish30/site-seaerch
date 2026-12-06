import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import BulkBar from "../components/BulkBar";
import Icon from "../components/Icon";
import { Badge, LeadScore, SiteHealth } from "../components/Score";
import { announceLeadsChanged } from "../components/Shell";
import { allSelected, pruneSelection, toggleId, togglePage } from "../bulkView";
import { rowStatuses, sortResults, type RowStatus } from "../searchView";
import type { LeadRow } from "../types";

const host = (u: string | null) => (u ?? "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function StatusCell({ status, error }: { status: RowStatus; error: string | null }) {
  if (status === "audited") return <Badge tone="positive" dot>Audited</Badge>;
  if (status === "failed") return <span title={error ?? undefined}><Badge tone="critical" dot>Couldn’t audit</Badge></span>;
  if (status === "auditing") return <span className="sp-auditing"><Icon name="refresh" size={13} className="sp-spin" />Auditing…</span>;
  if (status === "queued") return <span className="sp-queued">Queued</span>;
  return <span className="sp-queued">Not audited</span>;
}

/**
 * The search's leads as they arrive: audited ones by lead score, the rest as grey placeholders until their audit lands.
 * With `onChanged`, each row has a checkbox and a selection bar offers the same bulk actions as the Leads list (plus Mark as and Delete).
 */
export default function SearchResults({ rows, running, onChanged }: { rows: LeadRow[]; running: boolean; onChanged?: () => void | Promise<void> }) {
  const sorted = useMemo(() => sortResults(rows), [rows]);
  const statuses = useMemo(() => rowStatuses(sorted, running), [sorted, running]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const ids = useMemo(() => sorted.map((r) => r.business.id), [sorted]);
  // New results land while the search runs and archived or deleted leads leave the list: a selection only covers rows still shown.
  useEffect(() => { setSelected((s) => pruneSelection(s, ids)); }, [ids]);
  const selectedRows = sorted.filter((r) => selected.has(r.business.id));
  if (rows.length === 0) {
    return <div className="sp-none">{running ? "Businesses appear here as soon as Google Maps returns them." : "This search has no results."}</div>;
  }
  const sel = !!onChanged;
  return (
    <>
    {onChanged && <div className="sp-bulk"><BulkBar selected={[...selected]} allStarred={selectedRows.length > 0 && selectedRows.every((r) => !!r.business.starred_at)}
      onClear={() => setSelected(new Set())} onDone={async () => { await onChanged(); announceLeadsChanged(); }} /></div>}
    <div className="sp-scroll"><div className={`sp-table${sel ? " sp-sel" : ""}`} role="table" aria-label="Search results">
      <div className="sp-row sp-head" role="row">
        {sel && <span role="columnheader" className="sp-check"><input className="cb" type="checkbox" aria-label="Select all results" checked={allSelected(selected, ids)}
          onChange={() => setSelected(togglePage(selected, ids))} /></span>}
        <span role="columnheader">Business</span><span role="columnheader">Lead score</span><span role="columnheader">Site health</span>
        <span role="columnheader">Biggest problem</span><span role="columnheader">Status</span>
      </div>
      {sorted.map((r, i) => {
        const b = r.business, status = statuses[i], pending = status !== "audited" && status !== "failed";
        const site = host(b.website_url);
        return (
          <div key={b.id} className={`sp-row${selected.has(b.id) ? " selected" : ""}`} role="row">
            {sel && <span role="cell" className="sp-check"><input className="cb" type="checkbox" aria-label={`Select ${b.name}`} checked={selected.has(b.id)}
              onChange={() => setSelected(toggleId(selected, b.id))} /></span>}
            <span role="cell" className="sp-biz">
              <Link to={`/leads/${b.id}`} className="sp-name" title={b.name}>{b.name}</Link>
              <span className="sp-sub" title={b.website_url ?? ""}>{site || "No website · Google Maps only"}</span>
            </span>
            <span role="cell">{pending || status === "failed" ? <i className="sp-skel s60" /> : <LeadScore score={r.score} />}</span>
            <span role="cell">{pending || status === "failed" ? <i className="sp-skel s90" /> : <SiteHealth health={r.health} noSite={!b.website_url} partial={r.partial} />}</span>
            <span role="cell" className="sp-problem" title={r.topFinding ?? b.last_error ?? ""}>
              {pending ? <i className="sp-skel s200" /> : status === "failed" ? <span className="sp-err">{b.last_error}</span> : r.topFinding ?? <span className="sp-dash">—</span>}
            </span>
            <span role="cell"><StatusCell status={status} error={b.last_error} /></span>
          </div>
        );
      })}
    </div></div>
    </>
  );
}
