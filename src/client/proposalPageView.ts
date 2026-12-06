/** Pure helpers for the client's proposal page (`/p/<token>`). The worker uses `nameProblem` too, so the page and the server agree on what a name is. */

export const NAME_MIN = 2;
export const NAME_MAX = 120;

/**
 * Characters a typed signature may not hold: control characters (including the C1 range), line and paragraph separators, the bidi marks, embeddings,
 * overrides and isolates (which can make a name read as another), and every other format character (zero-width, word joiner, soft hyphen) plus the
 * fillers that draw nothing (Hangul and Khmer fillers, the combining grapheme joiner, the braille blank). The joiners U+200C and U+200D stay: some scripts need them.
 */
const UNSAFE = /(?![\u200c\u200d])\p{Cf}|[\p{Cc}\u2028\u2029\u3164\u115f\u1160\uffa0\u17b4\u17b5\u034f\u2800]/u;
/** Characters that draw nothing: stripped before the visible letters are counted. */
const INVISIBLE = /[\p{Cf}\p{Cc}\u3164\u115f\u1160\uffa0\u17b4\u17b5\u034f\u2800]/gu;

/** Why a typed name cannot be a signature, or null when it can. Judged on the trimmed name; length is in characters. */
export function nameProblem(name: string): string | null {
  const n = name.trim();
  const length = [...n].length;
  if (length < NAME_MIN) return "Type your full name to sign.";
  if (length > NAME_MAX) return "That name is too long.";
  if (UNSAFE.test(n)) return "Your name has hidden or control characters. Retype it with plain letters.";
  if ([...n.replace(INVISIBLE, "")].filter((c) => /\p{L}/u.test(c)).length < 2) return "Your name needs at least two letters.";
  return null;
}

/** The reason the Sign button is disabled, in the order the page asks for things, or null when the form is complete. */
export function signReady(f: { name: string; consent: boolean; authority: boolean }): string | null {
  if (!f.consent) return "Tick the box to agree to sign electronically.";
  if (!f.authority) return "Confirm you can sign for the business.";
  return nameProblem(f.name);
}

const DAY = 86_400_000;

/** "expires in 12 days", "expires in 1 day", "expires today" (less than a day left) or "expired" (the instant itself counts: signing is refused from then). */
export function formatExpiry(iso: string, now: Date): string {
  const left = Date.parse(iso) - now.getTime();
  if (!(left > 0)) return "expired";
  const days = Math.floor(left / DAY);
  if (days < 1) return "expires today";
  return `expires in ${days} ${days === 1 ? "day" : "days"}`;
}

/** What the page says when a sign attempt fails. Nothing the server sent is shown. */
export function signError(status: number): string {
  switch (status) {
    case 400: return "Check your name and both boxes, then try again.";
    case 404: return "This link is no longer available.";
    case 409: return "This proposal changed or is no longer open. We have reloaded it: read it again before you sign.";
    case 413: return "That name is too long. Check it and try again.";
    case 429: return "Too many tries. Wait a minute and try again.";
    case 0: return "We could not reach the server. Check your connection and try again.";
    default: return "Something went wrong on our side. Please try again.";
  }
}

/** What the page says when asking for the payment page fails. Nothing the server sent is shown. */
export function payError(status: number): string {
  switch (status) {
    case 404: return "This link is no longer available.";
    case 429: return "Too many tries. Wait a minute and try again.";
    case 0: return "We could not reach the server. Check your connection and try again.";
    default: return "We couldn't open the payment page. Try again.";
  }
}

/** The address when it is an https link, otherwise null: a payment link from the server is never put in an href unchecked. */
export function safeHttpsUrl(u: string): string | null {
  if (!u.startsWith("https://")) return null;
  try { return new URL(u).protocol === "https:" ? u : null; } catch { return null; }
}

/** A `mailto:` link for a plain address, or null (no spaces, brackets, quotes or query: nothing that adds a header or a recipient). */
export const mailtoOf = (email: string): string | null => (/^[^\s<>"'?&,;:@]+@[^\s<>"'?&,;:@]+\.[^\s<>"'?&,;:@]+$/.test(email) ? `mailto:${email}` : null);

/** The headline facts of a proposal, read back from the page the server rendered (the public route sends only that page). Every value is text, never markup. */
export interface ProposalSummary {
  reference: string | null; provider: string | null; contactName: string | null;
  packages: { name: string; price: string; includes: string[] }[];
  payments: { label: string; due: string; amount: string }[];
  recurring: { name: string; line: string }[];
  deposit: string | null;
  /** True for a Siteline plan proposal, whose first payment is the first month (the page then never says deposit). */
  plan: boolean;
}

const text = (n: Element | null | undefined): string => (n?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The lines of a cell whose lines are split by <br>: its own text nodes, in order. */
const cellLines = (td: Element | null | undefined): string[] => (td ? [...td.childNodes].filter((c) => c.nodeType === 3).map((c) => (c.textContent ?? "").trim()).filter(Boolean) : []);

/**
 * Reads the summary out of the proposal page (`renderProposalHtml`): the reference, who it is from and for, each package with its price and what it
 * includes, the payment schedule and the deposit. `root` is the page parsed as a document (DOMParser in the browser); nothing in it runs or is shown as HTML.
 * Anything missing comes back empty, so the page still shows the full proposal below.
 */
export function summaryOf(root: ParentNode): ProposalSummary {
  const kv = (label: string): Element | null => {
    for (const th of root.querySelectorAll(".head .kv th")) if (text(th) === label) return th.nextElementSibling;
    return null;
  };
  const by = cellLines(kv("Prepared by"));
  const packages = [...root.querySelectorAll(".pkg")].map((p) => ({ name: text(p.querySelector("h3")), price: text(p.querySelector(".price")), includes: [...p.querySelectorAll("li")].map(text).filter(Boolean) }));
  const payments: ProposalSummary["payments"] = [];
  const recurring: ProposalSummary["recurring"] = [];
  for (const tr of root.querySelectorAll(".grid tbody tr")) {
    const tds = tr.querySelectorAll("td");
    if (tds.length >= 3) payments.push({ label: text(tds[0]), due: text(tds[1]), amount: text(tds[2]) });
    else if (tds.length === 2) recurring.push({ name: text(tds[0]), line: text(tds[1]) });
  }
  return {
    reference: text(kv("Reference")) || null, provider: by[1] || by[0] || null, contactName: cellLines(kv("Prepared for"))[0] ?? null,
    packages, payments, recurring, deposit: text(root.querySelector(".grid tfoot td.num")) || null,
    plan: /^first month/i.test(text(root.querySelector(".grid tfoot th"))),
  };
}
