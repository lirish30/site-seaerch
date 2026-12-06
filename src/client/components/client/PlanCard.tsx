import { useState } from "react";
import { clientsApi } from "../../api";
import { shortDate } from "../../billingView";
import { moneyLabel, planCancelConfirm, planWorkLine, problemText } from "../../clientView";
import { Card, Chip, Facts } from "../ds";
import type { ClientPlan } from "../../../worker/clients/record";

/**
 * The client's Siteline plan on the Overview: the price, Founding when the signed proposal was at the founding price, and the work-start date. "Cancel plan" says which path it will take
 * before it runs; once cancelled the card shows the dates instead. Nothing here mails the client: the notice waits in Approvals.
 */
export default function PlanCard({ businessId, plan, today, onChanged }: { businessId: string; plan: ClientPlan; today: string; onChanged: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const c = plan.cancellation;
  async function cancel() {
    if (!window.confirm(planCancelConfirm(plan.workStartsOn, today))) return;
    setBusy(true); setError("");
    try { await clientsApi.cancelPlan(businessId); await onChanged(); }
    catch (e) { setError(problemText(e, "Could not cancel the plan.")); }
    finally { setBusy(false); }
  }
  const rows = [
    { label: "Price", value: `${moneyLabel(plan.monthlyCents)} a month` },
    { label: "Work", value: planWorkLine(plan.workStartsOn) },
    ...(c ? [
      ...(c.beforeWorkStart
        ? [{ label: "Cancelled", value: "Before work started: the first month is to be refunded" }]
        : [{ label: "Cancelled", value: "Billing stops at the end of the paid month" }, { label: "Paid through", value: shortDate(c.paidThroughOn, true) }, { label: "Site comes down", value: shortDate(c.takedownOn, true) }]),
    ] : []),
  ];
  return (
    <Card icon="card" title="Siteline plan" note={plan.founding ? <Chip tone="signal">Founding</Chip> : undefined}>
      <Facts rows={rows} footnote={c ? "The client notice waits in Approvals until you send it." : undefined} />
      {error && <p className="error small" role="alert">{error}</p>}
      {!c && <p><button type="button" className="btn sm" disabled={busy} onClick={() => void cancel()}>Cancel plan</button></p>}
    </Card>
  );
}
