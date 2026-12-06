---
type: design
date: 2026-11-29
status: approved by Logan 2026-11-29
replaces: design doc §8 (package catalog) in `2026-11-17-agency-os-design.md`, and the 2026-11-29 "Care and Pricing" pitch rewrite where they disagree
---

# One plan: Siteline at $129, then $199 a month

## 1. Intent and why

Siteline stops selling a ladder of packages (Quick Fix, Starter Site, Growth Site, Website Subscription, Care, Care Plus, Local SEO, Reviews add-on, hourly work) and sells **one monthly plan** to every client, whatever stage their website is at.

Logan's reasons, in his words where possible:
- "I want that to be really the only thing that I'm selling." One simple, productized offer is easier to sell to first-time clients than a menu.
- Because of AI, building is no longer the expensive part: "a new website shouldn't cost $7,000. It should just be baked into the monthly plan."
- The monthly fee is "the ongoing process of managing and updating their website." Conversion fixes, content, SEO and, when needed, a new site are all steps in that one process.
- No long-term contracts. A fixed term can't stop a client from walking, and it caps what a client is worth (decided earlier the same day, when the 24-month Website Subscription was dropped).

## 2. The offer **[Logan decided]**

| | |
|---|---|
| Name | Siteline plan (working name; builder may propose a better one, Logan picks) |
| Price | **$129 a month for the first 10 founding clients**, kept for as long as each stays subscribed. **$199 a month** for every client after the 10th. |
| Term | Month to month. No contract. |
| Every month, in the background ("upkeep") | Hosting, weekly updates, backups, uptime checks, a monthly report, small edits up to an allowance (today's Care). |
| Every month, one roadmap step | Siteline sets the order from the client's audit. One main step is done each month. |
| Things a step switches on keep running, with a cap | Examples: review-request texts after each job, Google Business Profile posts, one new article or page. |
| Cancelling | The client has 30 days to offboard and move to a new host, or the site is taken down. The final payment includes an export of the website and database, which they hand to their next developer. |

A typical roadmap (illustrative, not fixed):

| Month | Step |
|---|---|
| 1 | Audit and quick conversion fixes on the existing site |
| 2 | More fixes, or start content and SEO |
| 3 | New design, if the site needs one |
| 4 | Build and launch the new site |
| 5+ | Content, Google profile, reviews, city pages, one step at a time |

A client with no site starts at the design step.

### My calls inside the offer (Logan to check)

- **Rebuild no earlier than month 3** for a client with a working site. The first steps go to the existing site. This softens the walk-away risk (no contract, export on exit) without adding a term. **A client with no site is not held back:** month 1 is the design, month 2 the build and launch.
- **No setup fee.** The only charge at signing is the first month ($129 founding, $199 after).
- **Cancelling, in practice:** the client cancels at any time; billing stops at the end of the month they've paid for, and that last payment is the final payment. The export goes out once it's paid. The 30-day window to move hosts runs from the end of that last paid month; after it, the site is taken down.
- **Refunds [Logan decided]:** the first month is refunded in full if the client cancels before work starts. The welcome email names the date work starts. After that date there are no refunds; the paid month runs to its end and offboarding follows.
- **Founding spots are not refilled.** "The first 10 founding clients" means the first 10 ever; a founding client who leaves does not free a spot.
- **Steps that are too big for a month split** into several steps (e.g. a 20-page site is design, build part 1, build part 2, launch).
- **The client can ask for a step to move up; Siteline decides the order.**
- **Caps (starting numbers):** review texts up to 50 a month; Google profile posts up to 4 a month; 1 article or page a month; edits up to 1 hour a month, no rollover.
- **Siteline always hosts.** Upkeep and the 30-day offboarding need it. Taking over an existing site means moving it to Siteline hosting in month 1. The +$30/mo client-hosted surcharge is retired.
- **Founding price is kept while continuously subscribed.** A founding client who cancels and comes back later pays the current price.
- **"Founding" is a hard limit of 10 spots,** so the claim is true. Once the 10th founding client signs, the public price becomes $199.
- **Anything a client wants that isn't in the plan becomes a future roadmap step, not an invoice.** No hourly change orders. If something truly can't be a step (e.g. paid ad spend, a third-party license), it is passed through at cost and said so in writing first.
- **Per-client delivery cost budget: about $25–40 a month** (hosting, texts, tools), so the price is roughly 3 to 5 times the cost. The builder confirms real costs before launch.

## 3. Goals, non-goals, anti-goals

**Goals**
- One offer, one price, said the same way everywhere: website, pitch, call script, audit report, proposal, deck, app.
- A first-time client can say yes on a call without a large payment.
- A clean sale in the app from audit to first payment for the one plan.
- The money tracker shows the new math: clients needed for $5,000 a month and founding spots left.

**Non-goals (for this round)**
- A full roadmap engine in the app (choosing each month's step, counting caps, automating offboarding). Done by hand with existing projects and tasks until there are clients.
- Deleting old packages, SOPs or billing code. They are hidden, not removed.
- Changing anything for existing clients. There are none (only the test client "Rehearsal Co.").

**Anti-goals (would make this a failure even if it works)**
- Copy that promises results, "free", "$0 down", "unlimited edits", a free redesign, or rankings.
- A pricing page that still shows the old ladder anywhere, or two prices that contradict each other.
- A founding offer that isn't actually limited.
- Locking clients in by the back door (a minimum term in the contract, or keeping their site hostage on exit beyond the 30-day window).

## 4. Constraints

- Honesty rules from the homepage work still apply: no client logos, reviews or references until real ones exist; no promised calls, traffic or rankings.
- The Oregon lawyer review of the contract clauses is still open. New clauses are drafts until it is done, and the app keeps refusing real sends until the review is ticked.
- Claude work runs on Logan's subscription through the task queue, never the paid API.
- Running costs stay near zero before the first client.
- Prices end in 9 for monthly (the catalog rule): $129 and $199 both fit.

## 5. Approaches (how to roll it out) **[Logan picked 2]**

1. **Docs and Figma now, app later.** Only settings changes in the app. Fastest, but the app keeps steering every sale toward old offers (three-option decks, deposits, package names).
2. **Docs and Figma now, plus only the app changes a sale needs.** Picked. A clean sale from audit to first payment; the monthly delivery stays manual for now.
3. **Rework everything at once**, including a full roadmap engine. Most complete, but several plans of work before the first client while launch gates (warm-up, Stripe live, lawyer review) are already waiting.

**Order of work:** paper first, Figma second, app third. Each part gets its own implementation plan.

## 6. What changes

### 6.1 Paper (agency folder)

| File | Change |
|---|---|
| `docs/specs/2026-11-17-agency-os-design.md` §8 | Replace the package table with the one plan; keep the old table below a dated "retired" note. Update the freedom-number example (39 clients at $129, 26 at $199). |
| `Logan Irish Web Kit/Siteline Plan - Pitch and FAQ.md` | Rewrite around the one plan (rename to `Siteline Plan - Pitch and FAQ.md` and fix links). Price answer, "why monthly", "do I have to sign", "what if I leave" (30 days, export), "can you take over my site", "do I need a new site". Founding wording that is true. Website FAQ copy. |
| `Logan Irish Web Kit/Cold Call Script - Question-Led Openers.md` | Every "offer to have in mind" becomes the plan; Script C's Reviews add-on becomes "a review step in the plan". Section 3 price lines. |
| `docs/agency-os-playbook.md` | Packages line, sales steps, Gate wording that names packages, subscriptions note. |
| `docs/legal-setup-checklist.md` | New clauses to draft (see 6.4). |
| `docs/sops/*` video notes | Short dated note where they describe the old ladder. |
| `Website Audit Outreach Kit.md` (both copies) | Price line. |
| `Logan Irish Web Kit/Client Questionnaire - Discovery.md` | Check for package wording; no structural change. |

### 6.2 Figma (file `nkIJ8aqtAqQ2F7i0x2cpQx`)

- **v6 homepage pricing section (`72:2457`)**: one plan. The $129 band (`99:2720`) becomes the whole offer: founding price with spots-limited wording, then $199; upkeep list; "one step a month" with the typical roadmap; what keeps running and the caps; month to month and the 30-day export. Remove the three build cards and the add-on strip.
- **v6 hero laurels** ("UP FRONT fixed price"): replace with "MONTH TO MONTH / no contract", which is true. Any other homepage copy that names one-time pricing is reworded to match the plan.
- **Sweep for price copy:** before editing, search every text node in the v6 homepage (`69:1988`) and v4 hire page (`47:1684`) frames for `$`, "one time", "deposit", "package", "Quick Fix", "Starter", "Growth", "Local SEO", "Care" and "subscription", and fix every hit, visible or hidden.
- **v6 FAQ (`74:2483`) and hidden answers**: cost, contract, leaving, existing site. Same for the v4 hire page FAQ (`54:1816`) and the v4 hire page pricing, if it shows packages.
- **Services section**: the six rows become what a roadmap step can be, not separate products.
- Earlier versions (v1–v5) are left as history.

### 6.3 App (repo `~/Project Sites/site-search`, from `origin/main`)

Facts below come from a read of `origin/main` on 2026-11-29; file:line references are there for the builder.

**Catalog**
- Add a package key for the plan (e.g. `siteline_plan`, kind `monthly`, `term_months` NULL, `price_cents` 12900). Needs a migration and an edit to the closed list `PACKAGE_KEYS` (`src/worker/db/packages.ts:1-4`); Settings can't add packages.
- Hide every other package: `active = 0` and `public_offer = 0`. Do not delete rows: many places hard-code keys (`onboarding/templates.ts:56,91,93`, `studio/sources.ts:142`, `seo/content.ts:10-28`, `care/ledger.ts:9`, `clients/record.ts:27-28`, `billing/hourly.ts:20`, `sites/seed.ts:8`, `ProposalTab.tsx:31`, `stripe_products`).
- **Founding counter (new), a gate, not just a display:** a founding spot is taken by a signed founding deal, and held by a sent, unexpired founding proposal. The app refuses to send a founding proposal when no spot is free, so an 11th client can't land at $129 while two proposals race. Show "founding spots left: N" in Settings > Packages and on the money view. When the 10th spot is signed, the app raises an approval to publish the next package version at $199 (a price change already inserts a new version; signed deals keep their snapshot, so founding clients stay at $129). Logan approves it; nothing changes price silently. Spots are not refilled when a founding client leaves.
- **Stripe:** one product for the plan with one recurring price per package version ($129, $199), so a founding subscription keeps its own price when the public price changes. Build and test in Stripe test mode only; switching to live is the existing launch gate Logan runs.

**Sales: call recap, options and deck**
- `callRecap.ts:114-115` and `sales/options.ts:26-51` require exactly three options with b recommended. Change to allow **one option** when the catalog has one public offer.
- The recap also drafts the client's **first roadmap**: 3 to 6 ordered steps built from the audit findings and the call, each a short plain sentence, stored on the deal. Logan edits it before the deck or proposal goes out.
- The deck (`sales/deck.ts`) shows the one plan and the roadmap instead of three options. Slide keys hard-coded at `:14` (`quick_fix`, `care`, `local_seo`, `new_site`) are reworked into roadmap slides.
- Canned answers with `{{quick_fix}}` and `{{care}}` merge fields (`queue/callPrep.ts:50,172`, `sales/discovery.ts:32`) switch to the plan's price.

**Proposal and first payment**
- Add a `RULES` entry for the plan in `documents/schedule.ts:30-42`. Use the existing **first month prepaid** path (`schedule.ts:81`): the first month is charged at signing and counts as the deposit, and the subscription starts from month 2. This avoids relaxing the "no deposit" throw (`schedule.ts:87`, `proposal.ts:55`). In copy, say "your first month starts the work", never "deposit".
- The proposal shows the roadmap and the cancellation terms. The deposit clause (`clauses.ts:56`) and any 24-month `subscription_term` wording must not appear on a plan proposal.
- Builder verifies that the first-month invoice being paid sets `paidAt` so `startOne` (`billing/subscriptions.ts:143-158`) proposes `subscription.start`, and that month 2 is not double-billed.

**Delivery (minimal)**
- Add the plan key to the Care SOP `appliesTo` (CARE-0 onboarding, and the recurring CARE-1 weekly and CARE-4 monthly) so upkeep runs as it does for Care today. Add it to `CARE_KEYS`/`CARE_NAMES` and the edit allowance (60 minutes).
- The roadmap is a **living, ordered list** on the client record (drafted on the deal, carried to the client on signing). Logan can add, edit, reorder and tick off steps; a plain list editor is enough. No client-facing editor this round.
- Add one per-client monthly task, "Do this month's roadmap step", that names the next unticked step. Caps are tracked by hand this round.
- **Cancelling:** a "Cancel plan" action on the client sets the subscription to end at the close of the paid month and creates two dated tasks: "Send the site and database export" (after the final payment clears) and "Take the site down" (30 days after the last paid month). The client gets the dates in a fixed-template email, sent through an approval like all client mail.
- **Work-start date and refunds:** the welcome email carries a "work starts on" date, stored on the client. "Cancel plan" before that date instead ends the subscription now, skips the export and takedown tasks (there is nothing to move yet), and creates a task "Refund the first month in Stripe". Logan does the refund by hand in Stripe; the app does not issue refunds (and today a refund does not reverse a paid state, per the playbook).

**Lawyer-review gate:** unchanged. Real sends stay refused until the review is ticked; the plan's new clauses are what goes to the lawyer. There is no fallback to the old clause set for the plan.

**Money view**
- Keep the $5,000 target. Add "clients needed" = gap ÷ the plan's current price, and "founding spots left".

**Leave alone**
- Website Subscription term code, convert-to-Care, early exit, term notices: no new sales reach them once the package is hidden. Remove later.
- Audit "best offer" mapping (`services/best-offer.ts`) maps findings to agency services, not packages; it does not need to change for the sale to work. The roadmap draft in the recap is where findings become steps.

### 6.4 Contract clauses (drafts, pending the lawyer review)

- Retire for the plan: deposit before work, kill fee, hourly change orders, 24-month subscription term and early exit.
- Add: month to month, cancel any time; first month refunded in full if cancelled before the work-start date, no refunds after it; the 30-day offboarding window and the export with the final payment, then takedown; Siteline sets the roadmap order; the monthly caps and edit allowance, no rollover; founding price kept while continuously subscribed; what the client owns after the final payment (site files, content, database, domain) **[Confirm with the lawyer]**; pass-through costs only with written approval.

## 7. The numbers

| | At $129 | At $199 |
|---|---|---|
| Clients for $5,000 a month | 39 | 26 |
| Monthly revenue at 50 clients | $6,450 | $9,950 |
| Mix with 10 founding clients | 10 × $129 = $1,290, plus 19 at $199 = $5,071 from 29 clients | |

Market check (2026-11-29): upkeep-only plans run about $99–$129; site-plus-upkeep subscriptions about $99–$450, most agencies $199–$349, usually with a minimum term; local SEO alone commonly $500–$1,500. The plan is priced low for what it includes and carries no contract, which is the point of the founding price.

## 8. Calls I made (Logan to check while reading)

1. Rebuild no earlier than month 3 for a working site.
2. The caps: 50 review texts, 4 Google profile posts, 1 article or page, 1 hour of edits a month.
3. Siteline always hosts; the client-hosted surcharge is retired.
4. Founding price ends if a client cancels; a return pays the current price.
5. Out-of-plan requests become future steps; only true third-party costs are passed through, with written approval.
6. First month is paid at signing and counts as the deposit (no relaxing of the deposit rule in code).
7. The call recap drafts a 3–6 step roadmap from the audit; Logan edits it before it goes out.
8. Old packages are hidden, not deleted.
9. The plan's working name is "Siteline plan".
10. No setup fee; a client with no site goes live in month 2.
11. Cancelling stops billing at the end of the paid month; the export follows that final payment; the 30 days run from the end of the last paid month.
12. Founding spots are held by sent proposals, gate the 11th, and are never refilled.
13. Stripe: one product, one price per version; test mode only in this build.
14. The roadmap is a living list Logan edits; clients can't edit it this round.
15. The hero laurel becomes "MONTH TO MONTH / no contract".
16. Refunds before the work-start date are done by hand in Stripe from an app task; the app doesn't issue refunds.

## 9. Left to the builder

- Exact migration, key name and Settings UI for the founding counter.
- How the roadmap is stored on the deal and shown in the deck and proposal.
- Copy wording within the honesty rules, and Figma layout within the v6 system.
- Real per-client costs (hosting, texts, tools) to confirm the $25–40 budget.

## 10. Open items

- Lawyer review of the new clauses, especially ownership on exit and auto-renewal rules in Oregon.
- Whether Local SEO-level work (citations, rank tracking tools) fits inside the per-client cost budget at $129. If not, those steps stay out of the roadmap until the price is $199 or more.
