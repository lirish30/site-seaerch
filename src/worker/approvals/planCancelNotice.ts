import { z } from "zod";
import { mainMailboxProblem } from "../booking/mail";
import { invoiceRecipient, longDate, signOff, type Recipient } from "../billing/mail";
import { checkConflict } from "../conflict";
import { logActivityOnce } from "../db/activity";
import type { Approval } from "../db/approvals";
import { getBusiness } from "../db/businesses";
import { getByApproval } from "../db/messages";
import { getPlanCancellation, type PlanCancellation } from "../db/planCancellations";
import { getSettings } from "../db/settings";
import { getSubscription, type Subscription } from "../db/subscriptions";
import type { Env } from "../env";
import { sendEmail } from "../mail/send";
import { registerHandler } from "./registry";

export const PLAN_CANCEL_NOTICE_KIND = "plan.cancel_notice";

const Payload = z.object({ cancellationId: z.string().min(1) });
export type PlanCancelNoticePayload = z.infer<typeof Payload>;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The client's notice that the plan is cancelled: fixed words, nothing written by a model. Before work starts it says the first month is refunded; after, it names the last paid day and
 * the takedown day (long dates). The contact's first name opens it and the sender's name closes it (none when a saved signature follows).
 */
export function renderPlanCancelNotice(c: Pick<PlanCancellation, "beforeWorkStart" | "paidThroughOn" | "takedownOn">, o: { contactName: string; yourName: string }): { subject: string; body: string } {
  const first = oneLine(o.contactName).split(" ")[0].slice(0, 60);
  const text = c.beforeWorkStart || !c.paidThroughOn || !c.takedownOn
    ? "I've cancelled your Siteline plan. Work had not started yet, so I'm refunding your first month in full. You'll see it on your card statement once it goes through."
    : `I've cancelled your Siteline plan. Billing stops at the end of your paid month, on ${longDate(c.paidThroughOn)}. I'm sending you a full export of your website and its database. You have until ${longDate(c.takedownOn)} to move it to a new host or hand it to another developer. After that date I take the site down. Thank you for working with me.`;
  const body = [first ? `Hi ${first},` : "Hi,", text, oneLine(o.yourName)].filter(Boolean).join("\n\n");
  return { subject: "Your Siteline plan is cancelled", body };
}

/** The approval card for a cancellation: who it goes to, the mail as it will be sent, and that nothing goes until Logan approves. */
export async function planCancelNoticeCard(env: Env, sub: Subscription, c: Pick<PlanCancellation, "beforeWorkStart" | "paidThroughOn" | "takedownOn">): Promise<{ title: string; preview: string }> {
  const settings = await getSettings(env.DB);
  let who: Recipient | null = null, problem = "";
  try { who = await invoiceRecipient(env, sub); } catch (e) { problem = e instanceof Error ? e.message : "no recipient"; }
  const clientName = who?.clientName || (await getBusiness(env.DB, sub.businessId))?.name || "the client";
  const mail = renderPlanCancelNotice(c, { contactName: who?.contactName ?? "", yourName: signOff(settings) });
  const toLine = !who ? `To: nobody yet (${problem})`
    : sub.test ? `To: ${settings.your_name.trim() || "You"} <${settings.contact_email.trim()}> (a test: nothing goes to ${who.to})`
    : `To: ${who.contactName ? `${who.contactName} <${who.to}>` : who.to}`;
  const preview = [toLine, `Subject: ${sub.test ? "[Test] " : ""}${mail.subject}`, "", mail.body, "", "Nothing is mailed until you approve."].join("\n");
  return { title: `Send plan cancellation notice to ${clientName}`.replace(/\s+/g, " ").slice(0, 200), preview };
}

registerHandler({
  kind: PLAN_CANCEL_NOTICE_KIND,
  label: "Send plan cancellation notice",
  parse: (p) => Payload.parse(p),
  /**
   * Only the cancellation id is trusted from the payload: the row, its subscription and the recipient are read again. The fixed notice goes to the client with the approval id as the
   * once-only key (a retry whose mail already went mails nothing), and a line is logged once. A test subscription goes to the owner only, with "[Test] " on the subject.
   */
  async execute(env: Env, p: PlanCancelNoticePayload, a: Approval) {
    const db = env.DB;
    const c = await getPlanCancellation(db, p.cancellationId);
    if (!c) throw new Error("This plan cancellation was not found.");
    const sub = await getSubscription(db, c.subscriptionId);
    if (!sub) throw new Error("This subscription was not found.");
    const note = (to: string) => logActivityOnce(db, sub.businessId, "note", `plan cancellation notice sent${sub.test ? " (test)" : ""} to ${to}`);
    const mailed = await getByApproval(db, a.id);
    if (mailed?.status === "sent") { await note(mailed.counterpart); return; }

    const settings = await getSettings(db);
    const mailbox = await mainMailboxProblem(env);
    if (mailbox) throw new Error(`The main mailbox cannot send: ${mailbox}`);
    const who = await invoiceRecipient(env, sub);
    const owner = settings.contact_email.trim();
    if (sub.test && !owner) throw new Error("Add your contact email in Settings first: a test notice goes to it.");
    if (!sub.test) {
      // The client has paid before, so the gate's "existing client" rule does not apply; a do-not-contact or suppression hit still blocks.
      const conflict = await checkConflict(db, { email: who.to, businessId: sub.businessId });
      if (conflict.blocked && conflict.source !== "client") throw new Error(`Blocked: ${conflict.reason}`);
    }
    const mail = renderPlanCancelNotice(c, { contactName: who.contactName, yourName: signOff(settings) });
    const to = sub.test ? owner : who.to;
    await sendEmail(env, {
      mailbox: "main", to, subject: `${sub.test ? "[Test] " : ""}${mail.subject}`, body: mail.body, includeFooter: false, ...(sub.test ? {} : { businessId: sub.businessId }),
    }, { approvalId: a.id, skipLimits: true });
    await note(to);
  },
});
