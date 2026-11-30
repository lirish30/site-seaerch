# One plan, part 3: App (Agency OS Plan 18) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agency OS sells only the Siteline plan. The flow runs from audit to the first payment: one option, a drafted roadmap, a deck and a proposal for the plan, and a founding-spot gate. Upkeep runs through the Care SOPs, the client record holds a roadmap Logan maintains, and "Cancel plan" covers refunds, the export and the takedown. The money view shows how many clients are still needed.

**Architecture:**
- The plan is one new row in the existing versioned package catalog (`siteline_plan`).
- Every other package gets a new version that is switched off and not public. No rows are deleted.
- "Plan mode" is decided from the data:
  - The catalog has exactly one public offer, so the recap asks for one option.
  - A deal whose single option is `siteline_plan` gets the plan deck, plan proposal and plan clauses.
- Every legacy code path (three options, deposits, Care, Local SEO, the 24-month term) stays in place, unreachable for new sales.
- New code lives in `src/worker/plan/`:
  - `terms.ts`
  - `founding.ts`
  - `cancel.ts`
  - `priceStep.ts`
  - `src/worker/db/roadmap.ts`

**Tech Stack:** Cloudflare Worker with D1 (`migrations/`), Hono routes, zod, React and Vite client, Vitest with `@cloudflare/vitest-pool-workers` (`test/`).

**Spec:** `~/Project Sites/agency/docs/specs/2026-11-29-one-plan-offer-design.md`. §6.3 is the app section; §2 and §8 hold the calls this plan implements. Copy and numbers come from §2 and from the finished `~/Project Sites/agency/Logan Irish Web Kit/Siteline Plan - Pitch and FAQ.md`. Clause drafts come from `~/Project Sites/agency/docs/legal-setup-checklist.md`, under "Siteline plan clauses".

## Global Constraints

**Workspace**
- Repo `~/Project Sites/site-search`. Cut branch `feat/agency-os-one-plan` from `origin/main` (`d2a7996` on 2026-11-29) in a new worktree, for example:

  ```bash
  git -C ~/"Project Sites/site-search" worktree add ../site-search-one-plan -b feat/agency-os-one-plan origin/main
  ```

  See superpowers:using-git-worktrees.
- The main checkout is on `feat/google-places-listing-source` with an uncommitted `src/client/ui.css`. Do not touch it.
- Run `npm ci` in the worktree. The other checkout's `node_modules` is missing `@simplewebauthn/*`, which main needs.
- **First commit:** copy this plan to `docs/superpowers/plans/2026-11-29-agency-os-18-one-plan.md` and the spec to `docs/superpowers/specs/2026-11-29-one-plan-offer-design.md`, so the repo carries both.

**Database**
- The next migration is `0068` (latest is `0067_ad_tags.sql`). Never edit an applied migration.

**Exact values** (from spec §2). Code reads them from `src/worker/plan/terms.ts` and `TERMS` in `src/worker/documents/clauses.ts`. Nothing else spells them out.

| Value | Code |
|---|---|
| Plan key | `PLAN_KEY = "siteline_plan"` |
| Founding price | `FOUNDING_PRICE_CENTS = 12900` |
| Standard price | `STANDARD_PRICE_CENTS = 19900` |
| Founding spots | `FOUNDING_SPOTS = 10` |
| Offboarding window | `TERMS.planOffboardingDays = 30` |
| Edit allowance | `TERMS.planEditMinutes = 60` |
| Review-request texts a month | `TERMS.planReviewTexts = 50` |
| Google profile posts a month | `TERMS.planProfilePosts = 4` |
| Articles or pages a month | `TERMS.planArticles = 1` |

**Copy rules.** Every client-facing word on a plan deal (deck, proposal, mails, client page):
- Never "deposit", "kill fee", "change order", "24 months", "free", "$0 down" or "unlimited".
- Never a promise of calls, traffic or rankings.
- Never a client reference.
- The first payment is "your first month", and it "starts the work".
- "Founding" always comes with "first 10 clients" and the $199 price.
- Logan's voice: short sentences and everyday words.

**Rules that stay as they are**
- **Lawyer gate unchanged.** Real sends stay refused until the review is recorded.
- **Clause library version.** Bump `CLAUSE_LIBRARY_VERSION` to 3 with the plan clauses.
- **Stripe is test mode only.** Never use or add a live key.
- **Claude work** goes through the task queue on Logan's subscription. Never call the Anthropic API.

**UI**
- The app's screens are designed in Figma file `pSYn1a7EtoDH2bkonZ7Nfj`, page `2:4`. The relevant frames are:
  - Client Record `63:5152`
  - Proposal builder `61:4524`
  - Money Dashboard `65:5657`
- Before any UI step, screenshot the matching frame. New cards (Roadmap, Plan, founding spots) have no frame of their own: borrow the `Card` pattern from `src/client/components/ds.tsx` and the frame's card layout. Never restyle by guesswork.

**Legacy code and tests**
- Old packages are hidden, not deleted, and their code paths stay. Do not remove Website Subscription term code, convert-to-Care, early exit, term notices or `services/best-offer.ts` (spec §6.3 "Leave alone").
- `npm run typecheck` and `npx vitest run` pass at the end of every task. The known `billing-flow` timing flake does not count.
- Baseline on 2026-11-29: unmodified main passes all 401 files and 7,087 tests.

## Review Focus

1. **Two founding proposals approved at the same moment with one spot left:** exactly one is sent and the other stays a draft with the "founding spots" message. The test is in Task 8 (`markSent` guard).
2. **A plan proposal, its mail, its client page and its deposit invoice never show "deposit", "kill fee", "change order", "revision rounds" or "24 months".** The test is in Task 7 (render, mail and invoice description).
3. **A deal recapped before the switch** (three old options, old snapshot) still opens its deck with the old slides. Its proposal still builds from the frozen versions. The tests are in Task 2 (proposal) and Task 5 (deck).
4. **"Cancel plan" pressed twice, or after Stripe already cancelled:** one set of tasks and one notice, never two. The test is in Task 12.
5. **Logan edits the founding package's summary in Settings:** the new version is still founding at $129, and a price edit on it is refused. The test is in Task 1.

---

### Task 1: The plan in the catalog, old packages hidden, and every schema change

**Files:**
- Create: `migrations/0068_one_plan.sql`
- Create: `src/worker/plan/terms.ts`
- Modify: `src/worker/db/packages.ts`
- Test: `test/packages-db.test.ts` (update the seed test; add the plan tests)

**Interfaces:**
- Produces: `PLAN_KEY`, `FOUNDING_SPOTS`, `FOUNDING_PRICE_CENTS`, `STANDARD_PRICE_CENTS` and `isPlanKeys(keys: readonly string[]): boolean` from `plan/terms.ts`.
- Produces: `Package.founding: boolean`.
- Produces: `publishStandardPrice(db: D1Database): Promise<Package>` in `db/packages.ts`.
- Produces: the tables and columns below, used by Tasks 3, 8, 9, 11 and 12.

- [ ] **Step 1: Write the failing tests** in `test/packages-db.test.ts`. Replace the "seed has every spec row at version 1" test with these:

```ts
it("the Siteline plan is the only package on sale", async () => {
  const rows = await listCurrentPackages(env.DB);
  expect(rows.filter((p) => p.active && p.publicOffer).map((p) => p.key)).toEqual(["siteline_plan"]);
  expect(rows[0]).toMatchObject({ key: "siteline_plan", version: 1, kind: "monthly", priceCents: 12900, setupCents: 0, termMonths: null, founding: true, wordpressOnly: false, fromPrice: false });
  expect(rows[0].includes.join(" ")).toMatch(/one roadmap step/i);
});
it("old packages are hidden by a new version, never deleted or changed", async () => {
  expect(await getPackage(env.DB, "quick_fix", 1)).toMatchObject({ priceCents: 79700, active: true, publicOffer: true });
  expect(await getPackage(env.DB, "quick_fix")).toMatchObject({ version: 2, priceCents: 79700, active: false, publicOffer: false, founding: false });
});
it("the founding price cannot be edited; other fields can", async () => {
  await expect(savePackage(env.DB, "siteline_plan", { priceCents: 19900 })).rejects.toBeInstanceOf(PackageInputError);
  expect(await savePackage(env.DB, "siteline_plan", { summary: "New words" })).toMatchObject({ version: 2, priceCents: 12900, founding: true });
});
it("publishStandardPrice publishes $199 once", async () => {
  const p = await publishStandardPrice(env.DB);
  expect(p).toMatchObject({ key: "siteline_plan", priceCents: 19900, founding: false });
  expect((await publishStandardPrice(env.DB)).version).toBe(p.version);
  expect((await getPackage(env.DB, "siteline_plan", 1))!.priceCents).toBe(12900);
});
```

  Each test file gets a fresh database, so the version numbers above hold.
- [ ] **Step 2: Run the tests and confirm they fail.**
  - Run: `npx vitest run test/packages-db.test.ts`
  - Expected: FAIL. `siteline_plan` is missing and `publishStandardPrice` is not exported.
- [ ] **Step 3: Write `migrations/0068_one_plan.sql`**, in this order:
  1. `ALTER TABLE packages ADD COLUMN founding INTEGER NOT NULL DEFAULT 0 CHECK (founding IN (0, 1));`
  2. Insert `pkg_siteline_plan_1` with these values:
     - key `siteline_plan`, version 1, name `Siteline plan`, kind `monthly`, price 12900, setup 0
     - term NULL, alt NULL, from_price 0, wordpress_only 0, public_offer 1, active 1, founding 1
     - created_at `2026-11-29T00:00:00.000Z`
     - summary: `One monthly plan: upkeep every month and one roadmap step.`
     - includes (JSON):
       ```
       ["Hosting, weekly updates, backups and uptime checks",
        "A monthly report",
        "Up to 1 hour of edits a month (no rollover)",
        "One roadmap step every month, in the order Siteline sets from your audit",
        "What a step switches on keeps running: up to 50 review-request texts, 4 Google profile posts and 1 article or page a month",
        "A new site when yours needs one",
        "Month to month, no contract, no setup fee"]
       ```
  3. For every other key, insert its next version. Copy every column from the current highest version, except:
     - `active = 0`, `public_offer = 0`, `founding = 0`
     - `id = 'pkg_' || key || '_' || (version + 1)`, `created_at = '2026-11-29T00:00:00.000Z'`
     - Use `INSERT … SELECT … WHERE version = (SELECT MAX(version) …) AND key != 'siteline_plan'`.
  4. `ALTER TABLE deals ADD COLUMN roadmap TEXT;` This holds a JSON array of step strings, or NULL.
  5. `ALTER TABLE onboardings ADD COLUMN work_starts_on TEXT;` This holds a `YYYY-MM-DD` date, or NULL.
  6. Create table `roadmap_steps`:
     - Columns: `id TEXT PRIMARY KEY`, `business_id TEXT NOT NULL`, `document_id TEXT`, `position INTEGER NOT NULL`, `text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300)`, `done_at TEXT`, `created_at TEXT NOT NULL`.
     - Index on `(business_id, position)`.
     - Copy the foreign-key style of `0055_projects.sql`.
  7. Create table `plan_cancellations`:
     - Columns: `id TEXT PRIMARY KEY`, `business_id TEXT NOT NULL`, `document_id TEXT NOT NULL UNIQUE`, `subscription_id TEXT NOT NULL`, `before_work_start INTEGER NOT NULL CHECK (before_work_start IN (0, 1))`, `paid_through_on TEXT`, `takedown_on TEXT`, `approval_id TEXT`, `created_at TEXT NOT NULL`.
  8. Add `siteline_plan` to `applies_to` for SOP keys `CARE-0`, `CARE-1`, `CARE-3`, `CARE-4` and `CARE-5`:
     ```sql
     UPDATE sop_templates SET applies_to = json_insert(applies_to, '$[#]', 'siteline_plan'), version = version + 1, updated_at = '2026-11-29T00:00:00.000Z'
     WHERE key IN ('CARE-0','CARE-1','CARE-3','CARE-4','CARE-5')
       AND NOT EXISTS (SELECT 1 FROM json_each(applies_to) WHERE value = 'siteline_plan');
     ```
     In a fresh test database the table is empty at migration time, and the seeds in Task 10 carry the key.
- [ ] **Step 4: Implement the code.**
  - Create `plan/terms.ts` with the constants in Global Constraints.
  - In `db/packages.ts`:
    - Add `"siteline_plan"` as the first entry of `PACKAGE_KEYS`.
    - Add `founding` to `Package`, `Row` and `toPackage`. `PackageSnapshot` does not change: stored snapshots keep their shape.
    - `savePackage` throws `PackageInputError("The founding price stays at $129. The $199 price is published by the approval raised when the 10th founding client signs.")` when `cur.founding` is true and `patch.priceCents` differs.
    - `savePackage` inserts `founding` (copied from `cur`).
    - Add `publishStandardPrice`:
      - It returns the current row unchanged when that row is not founding.
      - Otherwise it inserts the next version with `priceCents: STANDARD_PRICE_CENTS` and `founding: false`.
      - Share the INSERT with `savePackage` through one private helper.
- [ ] **Step 5: Run the tests and confirm they pass.**
  - Run: `npx vitest run test/packages-db.test.ts`
  - Expected: PASS.
- [ ] **Step 6: Commit.**
  - Stage the migration, `src/worker/plan/terms.ts`, `src/worker/db/packages.ts` and `test/packages-db.test.ts`.
  - Message: `feat(catalog): the Siteline plan is the one package on sale; old packages hidden`

### Task 2: Old deals and tests that relied on the old packages being on sale

Probe on 2026-11-29: main with every old package hidden fails 83 tests in 16 files. Most of the failures (54) are `buildProposal` refusing "X is not offered publicly". `buildProposal` already treats a package switched off after the sale as active (`proposal.ts`, the `catalog` line with `active: true`). A package taken off sale after the deal snapshotted it is the same case.

**Files:**
- Modify: `src/worker/documents/proposal.ts`: the line that builds `catalog` from `rows` adds `publicOffer: true` next to `active: true`. Update the comment to say both.
- Create: `test/fixtures/legacyCatalog.ts`
- Modify: the failing test files that still exercise the old ladder (see Step 3).

**Interfaces:**
- Produces: `putLegacyCatalogOnSale(db: D1Database): Promise<void>`. It inserts an active, public next version of every key except `siteline_plan`, at the version-1 prices, so a test can run the old three-option flow.

- [ ] **Step 1: Write the failing test** in `test/documents-proposal.test.ts`: "a deal snapshotted before its packages were taken off sale still builds its proposal".
  - Use the file's existing deal fixture with a `starter_site` + `care` option, priced from version 1 rows.
  - Use the current (hidden) catalog.
  - Expect `buildProposal` not to throw, and `content.packages.map((p) => p.version)` to equal `[1, 1]`.
- [ ] **Step 2: Run the test** (`npx vitest run test/documents-proposal.test.ts`). Expected: FAIL with "Starter Site is not offered publicly". Then make the one-line change and rerun. Expected: PASS.
- [ ] **Step 3: Run the full suite** (`npx vitest run`) and fix each remaining failure. Expect the probe's files to remain:

  | Test file | Kind of fix |
  |---|---|
  | `call-recap.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `close-review-fixes.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `close-flow.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `deck-routes.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `capacity-routes.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `onboarding-test-lead.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `projects-flow.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `onboarding-flow.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `clients-flow.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `billing-flow.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `billing-subscriptions.test.ts` | Call `putLegacyCatalogOnSale(env.DB)` in `beforeEach` |
  | `packages-routes.test.ts` | Update the expected versions and keys: the plan is first, and the old keys are at version 2 |

  These files test the old ladder, which stays in the code. Do not rewrite their assertions to the plan; the plan gets its own tests in Tasks 3–13. A test that asserts a version number of a hidden package is the one kind of failure the helper does not fix: update the number instead.

  If a file not listed here fails, fix it the same way and add a ledger line.
- [ ] **Step 4: Confirm the suite and types are clean.**
  - Run: `npm run typecheck && npx vitest run`
  - Expected: PASS, except the known flake.
- [ ] **Step 5: Commit.** Message: `test: old-ladder tests put the legacy catalog on sale; old deals still build proposals`

### Task 3: One option and a drafted roadmap in the call recap

**Files:**
- Modify: `src/worker/sales/options.ts`
- Modify: `src/worker/queue/callRecap.ts`
- Modify: `src/worker/db/deals.ts`
- Modify: `src/worker/routes/deals.ts`
- Modify: `src/client/pages/Deal.tsx`
- Modify: `src/client/dealView.ts`
- Test: `test/sales-options.test.ts`, `test/call-recap.test.ts` (new `describe("plan mode")` without the legacy helper), `test/deals-routes.test.ts`

**Interfaces:**
- Produces: `saleOffers(catalog: Package[]): Package[]` in `sales/options.ts`. It returns the active, public, non-hourly packages; move `choosable` from `callRecap.ts` here.
- Produces: `optionCount(catalog: Package[]): 1 | 3`. It returns 1 when `saleOffers` has exactly one package.
- Produces: `Deal.roadmap: string[] | null`.
- Produces: `saveRoadmap(db, id, steps: string[]): Promise<void>`. It sets `updated_at` and clears `deck_frozen_at`.
- Produces: `CallRecapResult.roadmap: string[]` (schema `z.array(short(200)).max(6).default([])`).
- Produces: route `PUT /api/deals/:id/roadmap` with body `{ steps: string[] }`. The array holds 1 to 6 steps, each trimmed to 1–200 characters.

- [ ] **Step 1: Write the failing tests.**
  - `sales-options.test.ts`:
    - With a catalog holding only a `siteline_plan` package, `validateOptions([opt("a", [{ key: "siteline_plan" }], true)], …)` returns `[]`.
    - Two options against that catalog give a problem matching `/exactly one option/`.
    - The existing three-option tests still pass unchanged.
  - `call-recap.test.ts`, plan mode (migrated catalog, no helper):
    - `build` instructions contain `siteline_plan` and "roadmap", and do not contain `quick_fix`.
    - `apply` with one option `{ id: "a", recommended: true, items: [{ key: "siteline_plan" }] }` and a 4-step roadmap stores:
      - `deal.options.length === 1`
      - `deal.recommendedOptionId === "a"`
      - `deal.roadmap` equal to the 4 steps
      - `deal.valueCents === 12900 * 12`
    - `apply` with 2 steps throws `TaskRefused` matching `/3 to 6 roadmap steps/`.
    - `apply` with a step containing `$129` throws `TaskRefused`.
  - `deals-routes.test.ts`:
    - `PUT /api/deals/:id/roadmap` with 7 steps returns 400.
    - With 3 steps it returns 200, and the body's `roadmap` equals them.
    - On a closed deal it returns 409.
- [ ] **Step 2: Run the tests.** Run `npx vitest run test/sales-options.test.ts test/call-recap.test.ts test/deals-routes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **`validateOptions`**
    - It expects `optionCount(ctx.catalog)` options.
    - In single mode the message is `There must be exactly one option while the Siteline plan is the only offer (there are N).` The one option must be recommended.
    - The "middle one" rule applies only to three options.
  - **`offerOf` and `ctx.recommended` in the deck** use `options.find((o) => o.recommended) ?? options[0]`.
  - **`instructionsFor`**
    - In single mode, replace the "options: exactly three" bullet and the "The three options" section with this text, verbatim:

      ```
      - options: exactly one, as below.
      - roadmap: three to six steps, as below.

      The plan
      - There is one offer, the Siteline plan. Send exactly one option: id "a", recommended true, label "Siteline plan", and one item, {"key": "siteline_plan"}. tagline: one short line, at most 150 characters, saying what the first months do for this owner.
      - roadmap: three to six steps in the order Logan would do them, one a month. Each step is one short plain sentence, at most 200 characters, built from the audit findings and what the owner said. Start with what costs them calls. When their site works, a new design is never before step 3. When they have no website, step 1 is the design and step 2 is the build and launch.
      - No prices and no dollar signs in the roadmap, and no promise of rankings, calls or results.
      ```

    - Also change the intro sentence "and three options for the recommendation meeting" to "and the plan with a first roadmap for the recommendation meeting".
  - **`apply`**
    - In single mode:
      - Refuse fewer than 3 steps: `Send 3 to 6 roadmap steps, one a month, in the order Logan would do them.`
      - Refuse any currency in a step with `refuseCurrencyIn` using an empty set.
      - Store the roadmap through `saveRecapStmt`, which gains a `roadmap: string[] | null` argument.
    - In three-option mode, store `null`.
  - **`toDeal`** parses the column the way `options` is parsed (an array of strings, else null).
  - **`Deal.tsx`**
    - The options card title is "The plan" when there is one option.
    - Add a "First roadmap" card under it on the Recap tab: an ordered list with add, edit, remove, and move up and down, plus "Save roadmap" (PUT).
    - Hint text: `Steps go in the order you'd do them, one a month. The deck and the proposal show this list.`
    - Before writing it, screenshot Figma Proposal builder `61:4524` for the list styling.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Then run `npm run typecheck && npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(sales): one-option recap with a drafted roadmap for the Siteline plan`

### Task 4: Call prep and pushback answers use the plan's price

**Files:**
- Modify: `src/worker/queue/callPrep.ts` (the instructions line listing valid keys, and the merge check)
- Modify: `src/worker/sales/discovery.ts` (`BASE_PUSHBACKS`, `mergePrices`)
- Test: `test/sales-discovery.test.ts`, `test/call-prep.test.ts`

**Interfaces:**
- Consumes: `saleOffers` from Task 3.
- Produces: `mergePrices(text, catalog)`, unchanged signature. It now throws `Error("{{<key>}} is not on sale")` for a package that is not active and public.

- [ ] **Step 1: Write the failing tests.**
  - Every `BASE_PUSHBACKS` answer merges without error against the migrated catalog.
  - No answer matches `/quick fix|\bcare\b|local seo|starter|growth|subscription/i`.
  - The "That's more than I expected." answer merges to contain `$129/mo`.
  - `mergePrices("{{quick_fix}}", catalog)` throws `/not on sale/`.
  - The call-prep instructions list only `siteline_plan` as a valid key.
  - Update the existing tests that lean on `{{quick_fix}}` to `{{siteline_plan}}`: the fixtures and the instructions assertion (`:103`) in `test/call-prep.test.ts`, and `test/sales-discovery.test.ts:21`. Without the legacy helper, `{{quick_fix}}` is now refused.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The instructions name `{{siteline_plan}}` as the example field and list `saleOffers(catalog)` keys as the valid ones. `build` already loads the catalog; pass it in.
  - Rewrite the first pushback answer, verbatim: `That's fair. It's one plan, {{siteline_plan}}, with no contract and no setup fee. If it isn't worth it to you, you stop.`
  - Leave the other answers as they are, unless the test finds an old package name in one.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(sales): call prep and pushbacks quote the Siteline plan`

### Task 5: The deck for a plan deal

**Files:**
- Modify: `src/worker/sales/deck.ts`
- Modify: `src/worker/routes/deck.ts` (the catalog it passes carries `founding`; `deal.roadmap` reaches `DeckInput.deal`)
- Test: `test/sales-deck.test.ts`

**Interfaces:**
- Produces: `DeckSlideKey` gains `"roadmap" | "plan"`.
- Produces: `isPlanDeal(deal: Pick<Deal, "options">): boolean`. It is true when there is exactly one option and its only item is `PLAN_KEY`.
- Produces: `DeckPackage` gains `founding?: boolean`.

- [ ] **Step 1: Write the failing tests** for a plan deal (one plan option, roadmap `["Fix the call button on phones", "Add a page for each service", "New design"]`, lead type `wp_behind`):
  - The deck's slide keys include `roadmap` and `plan`, with `roadmap` straight before `plan`.
  - They exclude `quick_fix`, `care`, `local_seo`, `new_site`, `options` and `pay_new_site`.
  - The `roadmap` slide's list items are `[{ title: "Month 1", text: "Fix the call button on phones" }, …]`, in order.
  - The `plan` slide, with `founding: true`, has a text block equal to `Founding price for my first 10 clients, kept while you stay. $199 a month after that.` and a price block whose text is `$129/mo`.
  - With `founding: false`, the price is `$199/mo` and there is no founding line.
  - `JSON.stringify(deck)` does not match `/deposit|kill fee|change order/i`.
  - Review Focus 3: a legacy three-option deal (lead type `wp_behind`) still gives exactly the slide keys it gave before. Snapshot the key list in the test.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Which slides a plan deal keeps:** the lead type's `KEEP` set, minus the six package slides, plus `roadmap` and `plan`. Insert both right after `recommendation`. `DECK_ORDER` gains them at that point; `KEEP` stays as it is for legacy deals.
  - **The `roadmap` slide**
    - Title `Your first months.`, eyebrow `The roadmap`.
    - A list of `{ title: "Month N", text: step }`.
    - It returns null when the deal has no roadmap.
    - Speaker note: `This is the order I'd go in, from the audit and what you told me. You can ask for a step to move up; I set the order.`
  - **The `plan` slide**
    - Title `One plan.`, eyebrow `Investment`.
    - A `price` block with the snapshot's `formatPrice` text.
    - The founding line from the test, only when the catalog row has `founding: true`.
    - A list of the package `includes`.
    - The `lead` text `Month to month. No contract, no setup fee. Your first month starts the work.`
    - Speaker note: `Say the price once, then stop and let them react. If they cancel before work starts, the first month is refunded. After that they can stop any time and leave with an export of their site.`
  - **The `timeline` slide in plan mode** has three rows:
    1. `Week 1`: for lead type `new_site`, `Agreement and your first month. We start on the design.` Otherwise `Agreement and your first month. I move your site to my hosting and back it up before touching anything.`
    2. `Month 1`: the first roadmap step.
    3. `Every month`: `Upkeep runs in the background, and I do the next step on the roadmap.`
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(deck): roadmap and plan slides for a Siteline plan deal`

### Task 6: Plan clauses

**Files:**
- Modify: `src/worker/documents/clauses.ts`
- Test: `test/documents-clauses.test.ts`

**Interfaces:**
- Produces: `ClauseCtx.founding: boolean`. Callers pass `false` except Task 7's plan path.
- Produces: new `ClauseId`s: `plan_terms`, `plan_refund`, `plan_roadmap`, `plan_included`, `plan_costs`, `plan_leaving`, `plan_ownership` and `plan_founding`.
- Produces: `PLAN_CLAUSE_ORDER: ClauseId[]`.
- Produces: `CLAUSE_LIBRARY_VERSION = 3`.

- [ ] **Step 1: Write the failing tests.**
  - `clausesFor` with `keys: ["siteline_plan"]` and `founding: true` returns exactly these ids, in order:

    ```
    plan_terms, plan_refund, plan_roadmap, plan_included, plan_costs, plan_leaving, plan_ownership, plan_founding,
    late_fee, work_pause, client_content, ai_content, accessibility, site_credit, no_ranking
    ```

  - With `founding: false`, the same list without `plan_founding`.
  - No plan clause text matches `/deposit|kill fee|change order|revision round|24 months/i`.
  - `plan_included` contains `50`, `4`, `1 article or page` and `1 hour`.
  - `plan_leaving` contains `30 days`.
  - Legacy keys return the same ids as before (the existing tests).
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add `TERMS.planOffboardingDays`, `planEditMinutes`, `planReviewTexts`, `planProfilePosts` and `planArticles`.
  - `clausesFor`: when `isPlanKeys(ctx.keys)`, render `PLAN_CLAUSE_ORDER`, dropping `plan_founding` when `!ctx.founding`. Otherwise use the current library filter, where no plan clause applies.
  - Clause text, verbatim. `{p}` is the provider, `{c}` is the client, and numbers come from `TERMS`:
    - **plan_terms**, "Month to month": `The Siteline plan runs month to month. There is no minimum term. It is paid in advance each month by autopay. {c} may cancel at any time. Billing stops at the end of the month already paid for, and that last payment is the final payment.`
    - **plan_refund**, "Refund before work starts": `If {c} cancels before the work-start date named in the welcome email, {p} refunds the first month in full. After that date there are no refunds: the paid month runs to its end.`
    - **plan_roadmap**, "The roadmap": `Each month {p} completes one step from {c}'s roadmap, which starts from the list in this document and which {p} keeps up to date. {p} sets the order of the steps from the audit, and {c} may ask for a step to move up. A step too big for one month is split into several. Anything {c} asks for that is not in the plan becomes a future step, not an extra charge.`
    - **plan_included**, "What each month includes": `Each month the plan includes hosting, software updates, backups, uptime checks, a monthly report and up to {planEditMinutes/60} hour of edits. What a step switches on keeps running each month, up to {planReviewTexts} review-request texts, {planProfilePosts} Google Business Profile posts and {planArticles} article or page. Unused time and limits do not roll over.`
    - **plan_costs**, "Third-party costs": `Some costs are not part of the plan, such as paid advertising or a third-party license. {p} passes them through at cost, and only after {c} approves each one in writing.`
    - **plan_leaving**, "Leaving the plan": `With the final payment, {p} sends {c} an export of the website and its database. {c} then has {planOffboardingDays} days from the end of the last paid month to move the site to a new host or hand it to another developer. After that, {p} takes the site down.`
    - **plan_ownership**, "Ownership": `{c} owns its own content, logo and photos at all times. The website files and database made for {c} are delivered in the export with the final payment, for {c} to use with any host or developer. {p} keeps ownership of its own tools, templates and general know-how, and gives {c} a lasting right to use them as part of the site.`

      This is a draft for the lawyer; the domain question is still open (spec §10). It ships only behind the unchanged lawyer gate.
    - **plan_founding**, "Founding price": `{c} pays the founding price shown in the schedule for as long as the plan stays continuously active. If {c} cancels and later comes back, the price in effect at that time applies.`
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(documents): Siteline plan clauses (draft for the lawyer), library v3`

### Task 7: Plan proposal: first month at signing, roadmap, no deposit wording

**Files:**
- Modify: `src/worker/documents/schedule.ts` (`RULES`)
- Modify: `src/worker/documents/proposal.ts`
- Modify: `src/worker/documents/render.ts`
- Modify: `src/worker/documents/mail.ts`
- Modify: `src/worker/documents/deposit.ts` (invoice description and line only)
- Modify: `src/client/proposalView.ts`
- Modify: `src/client/pages/ProposalTab.tsx`
- Test: `test/documents-schedule.test.ts`, `test/documents-proposal.test.ts`, `test/documents-render.test.ts`, `test/documents-mail.test.ts`, `test/documents-deposit.test.ts`

**Interfaces:**
- Consumes: `ClauseCtx.founding` (Task 6) and `Deal.roadmap` (Task 3).
- Produces: `ProposalContent.plan?: { founding: boolean; roadmap: string[] } | null`. The schema is `.nullable().optional()`, so stored documents without it still parse.
- Produces: `proposalDefaults(isPlan: boolean): { assumptions: string[]; outOfScope: string[] }`. The client uses it instead of slicing `DEFAULT_*`.

- [ ] **Step 1: Write the failing tests.**
  - **Schedule:** `paymentSchedule` for `[{ key: "siteline_plan" }]` at a 12900 snapshot equals `{ milestones: [], recurring: [{ key: "siteline_plan", name: "Siteline plan", monthlyCents: 12900, startsOn: "signing", termMonths: null, firstMonthPrepaid: true }], depositCents: 12900 }`.
  - **Proposal**, from a plan deal with a 3-step roadmap:
    - `content.plan` equals `{ founding: true, roadmap }`.
    - `phases.map((p) => p.name)` equals `["Month 1", "Month 2", "Month 3", "Every month"]`.
    - `content.assumptions` equals `proposalDefaults(true).assumptions`.
    - Clause ids start with `plan_terms`.
    - A plan deal with no roadmap throws `ProposalError` matching `/Add the roadmap on the Recap tab/`.
  - **Review Focus 2:**
    - The rendered HTML of that proposal does not match `/deposit|kill fee|change order|revision round|24 months/i`, and contains `First month, due at signing`.
    - The proposal mail body does not match `/deposit/i`.
    - The deposit invoice description and line for a plan document equal `"<client> — first month (<ref> v<n>)"` and `"First month of the Siteline plan"`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Schedule:** add `siteline_plan: { start: "with_build" }` to `RULES`. A plan option has no build, so it starts at signing with its first month prepaid. The "no deposit" throw is untouched.
  - **`buildProposal` for a plan option:**
    - `plan = { founding: row.founding, roadmap: deal.roadmap ?? [] }`. Throw `ProposalError("Add the roadmap on the Recap tab first: the proposal shows it.")` when the roadmap is empty.
    - Phases are `Month N` per step (summary = step), then `{ name: "Every month", summary: "Upkeep runs in the background: hosting, updates, backups, uptime checks, a monthly report and up to an hour of edits.", milestoneId: null }`.
    - Assumptions and exclusions come from `proposalDefaults(true)`.
    - Pass `founding` to `clausesFor`.
    - Legacy options get `plan: null` and unchanged behaviour.
  - **`proposalDefaults(true)`**, verbatim:
    - assumptions:
      - `The client gives access to the website, domain and Google profile, and sends content and approvals on time.`
      - `Siteline hosts the website for as long as the plan runs.`
      - `The client owns, or has permission to use, everything it supplies.`
      - `Search rankings, traffic and leads are not promised.`
    - outOfScope:
      - `Third-party costs such as paid advertising or software licenses. These are passed through at cost, only with written approval.`
      - `Anything not on the roadmap yet. It becomes a future roadmap step, not an extra charge.`
  - **`render.ts`:** when `content.plan`, the schedule footer label is `First month, due at signing`. Any other "deposit" or legacy wording the test finds in the plan HTML gets plan wording from the copy rules.
  - **`mail.ts`:** for a plan, the line reads `Your first month is $X. You pay it after you sign, and it starts the work.`
  - **`deposit.ts`:** for a plan document (`content.plan`), use the description and line from the test. The invoice `kind` stays `deposit`, because it is internal.
  - **`proposalView.ts` and `ProposalTab.tsx`:**
    - Read extras by slicing `proposalDefaults(!!content.plan)`.
    - For a plan option, hide the Care section and the care-declined toggle, and show the deal's roadmap read-only with `Edit it on the Recap tab.`
    - Screenshot Figma `61:4524` first.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(documents): Siteline plan proposal (first month at signing, roadmap, plan clauses)`

### Task 8: Founding spots: counter, send gate and the $199 approval

**Files:**
- Create: `src/worker/plan/founding.ts`
- Create: `src/worker/plan/priceStep.ts` (approval kind `plan.price_step`)
- Modify: `src/worker/documents/service.ts` (`sendProblems`, `sealProposal`)
- Modify: `src/worker/db/documents.ts` (`markSent`)
- Modify: `src/worker/documents/public.ts` (`AFTER_SIGN_STEPS`)
- Modify: `src/worker/routes/packages.ts`
- Modify: `src/client/pages/settings/Packages.tsx`
- Test: `test/plan-founding.test.ts` (new). Reuse the deal and document fixtures from `test/documents-service.test.ts`.

**Interfaces:**
- Consumes: `ProposalContent.plan.founding` (Task 7) and `publishStandardPrice` (Task 1).
- Produces: `foundingSpots(db, now: Date, o?: { excludeDocumentId?: string }): Promise<{ total: number; signed: number; held: number; left: number }>`.
  - Count distinct `deal_id` among documents with `test = 0` and `json_extract(content, '$.plan.founding') = 1`.
  - **signed:** `status = 'signed'`, whatever happened after. A founding client who leaves never frees a spot.
  - **held:** `status IN ('sent', 'viewed') AND expires_at > now`.
  - `left = max(0, FOUNDING_SPOTS - signed - held)`.
- Produces: `class FoundingFullError extends DocumentStateError` and `FOUNDING_FULL_PROBLEM: string`.
- Produces: `proposePriceStep(env: Env): Promise<Approval | null>`.
- Produces: route `GET /api/packages/founding`, which returns `foundingSpots(…)`.

- [ ] **Step 1: Write the failing tests.**
  - 9 signed and 1 unexpired sent founding documents give `left: 0`. One more expired sent document changes nothing.
  - Test documents and a second version on the same deal are not counted twice.
  - `sendProblems` on an 11th founding draft includes `FOUNDING_FULL_PROBLEM`, which is exactly: `All 10 founding spots are signed or held by sent proposals. Approve the $199 price in Approvals, edit the options so the deal takes the new price, then draft the proposal again.`
  - A non-founding (`$199`) plan draft is never refused for spots.
  - **Review Focus 1:** with 9 signed and 1 held, `markSent(…, { foundingLimit: 10, now })` on another founding draft throws `FoundingFullError`, and the document is still `draft`. With 9 signed and 0 held, the same call succeeds.
  - `proposePriceStep` returns null with 9 signed. With 10 signed it creates one pending `plan.price_step` approval; a second call returns the same approval.
  - Executing the approval makes `getPackage(db, "siteline_plan")` cost 19900 with `founding: false`. Signed founding documents still read 12900.
  - `GET /api/packages/founding` returns `{ total: 10, … }`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **`markSent`** gains optional `foundingLimit?: number` and `now?: string`. When set, the `UPDATE … WHERE id = ? AND status = 'draft'` also requires the spots subquery (same rules, `d.id != documents.id`) to be `< ?`. Zero changes while the document is still a draft throws `FoundingFullError(FOUNDING_FULL_PROBLEM)`.
  - **`sealProposal`** passes the limit when `!o.test && frozen.plan?.founding`.
  - **`sendProblems`** adds the problem when the document is founding and `foundingSpots(db, now, { excludeDocumentId: doc.id }).left === 0`.
  - **`proposePriceStep`** follows the one-pending-approval pattern of `createWelcomeApproval`. It acts only when `signed >= FOUNDING_SPOTS` and the current plan package is founding.
    - Title: `Publish the Siteline plan at $199 a month`
    - Preview: `All 10 founding spots are signed. Approving publishes the next version of the Siteline plan at $199 a month. Founding clients keep $129. New deals take $199 from now on. A $129 proposal still in draft cannot be sent.`
    - Execute calls `publishStandardPrice`.
    - Register the kind the way `approvals/subscriptionStart.ts` does.
  - **`AFTER_SIGN_STEPS`:** add `{ name: "founding price step", run: (env) => proposePriceStep(env) }` before the deposit step.
  - **`Packages.tsx`:** above the list, show one line: `Founding spots left: N of 10 (S signed, H held by sent proposals).` Hidden packages show greyed with a "Not on sale" chip.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(plan): founding spots gate the send; the 10th signing raises the $199 approval`

### Task 9: The roadmap on the client record

**Files:**
- Create: `src/worker/db/roadmap.ts`
- Modify: `src/worker/documents/public.ts` (`AFTER_SIGN_STEPS`)
- Modify: `src/worker/clients/record.ts` (`ClientRecord.roadmap`)
- Modify: `src/worker/routes/clients.ts`
- Modify: `src/client/pages/Client.tsx`
- Test: `test/roadmap-db.test.ts` (new), `test/clients-routes.test.ts`

**Interfaces:**
- Produces: `RoadmapStep { id: string; businessId: string; position: number; text: string; doneAt: string | null; createdAt: string }`.
- Produces: `class RoadmapInputError extends Error`.
- Produces:

  ```
  listRoadmap(db, businessId): Promise<RoadmapStep[]>
  seedRoadmapFromDocument(db, doc: Document): Promise<number>
  addStep(db, businessId, text): Promise<RoadmapStep>
  editStep(db, businessId, id, patch: { text?: string; done?: boolean }): Promise<RoadmapStep>
  moveStep(db, businessId, id, dir: "up" | "down"): Promise<RoadmapStep[]>
  deleteStep(db, businessId, id): Promise<boolean>
  nextRoadmapStep(db, businessId): Promise<string | null>
  ```

  `seedRoadmapFromDocument` copies `doc.content.plan.roadmap` only when the business has no steps yet.
- Produces: routes `GET/POST /api/clients/:id/roadmap`, `PATCH/DELETE /api/clients/:id/roadmap/:stepId` and `POST /api/clients/:id/roadmap/:stepId/move`.

- [ ] **Step 1: Write the failing tests.**
  - Seeding from a plan document copies the steps in order with positions 0..n-1. A second seed adds nothing. A non-plan document seeds nothing.
  - `nextRoadmapStep` skips done steps, and returns null when all are done.
  - Moving the top step up is a no-op that keeps the order.
  - Text over 300 characters, or blank, throws `RoadmapInputError`.
  - A step id from another business is refused (`editStep` throws, route 404).
  - Routes return 404 for an unknown client and 400 for a bad body.
  - `GET /api/clients/:id` includes `roadmap`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add the after-sign step `{ name: "roadmap", run: (env, doc) => seedRoadmapFromDocument(env.DB, doc) }`. Test copies seed too, so a rehearsal shows the roadmap.
  - **Roadmap card on the client page (`Client.tsx`, overview, right column above "Edit time this month"):**
    - Each step is a numbered row with a tick box and inline edit, move up and down, and delete.
    - "Add a step" sits at the end.
    - Empty state: `No roadmap yet. It comes from the signed proposal, or add the first step here.`
    - Screenshot Figma Client Record `63:5152` first and reuse its card and row patterns.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(clients): the client's roadmap, seeded from the signed proposal and kept by Logan`

### Task 10: Delivery: the plan runs on the Care SOPs, plus a monthly roadmap task

**Files:**
- Modify: `src/worker/clients/record.ts` (`CARE_KEYS`, `CARE_NAMES`)
- Modify: `src/worker/care/ledger.ts` (`EDIT_ALLOWANCE_MINUTES`)
- Modify: `src/worker/projects/start.ts` (`CARE_KEYS`, and attach `PLAN-1`)
- Modify: `src/worker/sites/seed.ts`
- Modify: `src/client/clientView.ts`
- Modify: `src/worker/onboarding/templates.ts` (`JOB_KEYS`)
- Modify: `src/worker/sop/seeds.ts`
- Modify: `src/worker/projects/sweep.ts` (`generateRecurring`)
- Test: `test/plan-delivery.test.ts` (new), `test/sop-seeds.test.ts`, `test/subscription-start.test.ts`

**Interfaces:**
- Consumes: `nextRoadmapStep` (Task 9).
- Produces: SOP template `PLAN-1`:
  - name `Roadmap step`, kind `recurring`, cadence `monthly`, cadenceDay 1, appliesTo `["siteline_plan"]`, active
  - one step: key `1.1`, title `Do this month's roadmap step`, owner Logan, est 120, done `The step is done, ticked on the client's roadmap, and noted for the monthly report.`

- [ ] **Step 1: Write the failing tests.**
  - `SEED_SOPS` `CARE-0`, `CARE-1`, `CARE-3`, `CARE-4` and `CARE-5` include `siteline_plan` in `appliesTo`.
  - `startProjects` for a signed, paid plan document makes one `care_onboarding` project from `CARE-0` (no build or quick-fix project, no "no SOP" note). The project has cadence `PLAN-1` attached.
  - `ensureSite` for `["siteline_plan"]` makes a `logan_hosted` site.
  - The onboarding items for `["siteline_plan"]` are the six access items.
  - `generateRecurring` on a live plan client with roadmap `["A", "B"]` and A done makes one task titled `Roadmap step: B`.
  - With every step done, the title is `Roadmap step: add the next step to the roadmap`.
  - A rerun in the same month makes nothing.
  - The edit ledger for a live `siteline_plan` subscription has `allowanceMinutes: 60`.
  - `careLabel` reads `Siteline plan $129/mo`.
  - **Subscription start** (spec §6.3 builder check):
    - After the plan document's first-month invoice is paid on 2026-12-03 (owner zone), `startDueSubscriptions` proposes the `siteline_plan` subscription with `firstChargeOn: "2027-01-03"`.
    - A second sweep proposes nothing, so month 2 is not billed twice.
    - Approving the start creates a Checkout request whose `price_data.unit_amount` is 12900. Use the fake fetch from `test/subscription-public.test.ts`.
    - After `publishStandardPrice`, that founding subscription's Checkout is still 12900.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add `siteline_plan` to each Care key list named in Files. Do not add it to `sales/options.ts` or `documents/proposal.ts`, where Care means the old add-on.
  - Set `CARE_NAMES.siteline_plan = "Siteline plan"` and `EDIT_ALLOWANCE_MINUTES.siteline_plan = TERMS.planEditMinutes`.
  - In `startProjects`, after the Care project is begun for a document with `isPlanKeys(keys)`, call `addCadence(db, careProject.id, "PLAN-1")`. That way the roadmap task runs from month 1, not only after onboarding finishes.
  - In `generateRecurring`, for template key `PLAN-1`, the title is `Roadmap step: ${next ?? "add the next step to the roadmap"}`, cleaned to 120 characters.
  - No Stripe code change: Checkout already prices each subscription from its own frozen `monthlyCents`, under one product per package key. That gives a founding subscription its own $129 price.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(delivery): the Siteline plan runs on Care SOPs with a monthly roadmap-step task`

### Task 11: Work-start date and the welcome email

**Files:**
- Modify: `src/worker/db/onboardings.ts` (`Onboarding.workStartsOn`, `setOwnerFields`)
- Modify: `src/worker/routes/onboarding.ts` (owner PATCH schema; the owner payload gains `plan: boolean`)
- Modify: `src/worker/onboarding/mail.ts` (`renderWelcome`)
- Modify: `src/worker/approvals/onboardingWelcome.ts`
- Modify: `src/client/pages/onboarding/OwnerFields.tsx`
- Modify: `src/client/pages/OnboardingTab.tsx`
- Test: `test/onboarding-mail.test.ts`, `test/onboarding-routes.test.ts`

**Interfaces:**
- Produces: `Onboarding.workStartsOn: string | null` (`YYYY-MM-DD`).
- Produces: `renderWelcome(o, c, link, s, opts?: { plan?: boolean })`.
- Produces: `isPlanOnboarding(db, o: Onboarding): Promise<boolean>`, which reads the onboarding's document packages.

- [ ] **Step 1: Write the failing tests.**
  - A plan welcome with `workStartsOn: "2026-12-08"` contains, verbatim: `Work starts on Tuesday, December 8, 2026. If you change your mind before then, tell me and I will refund your first month in full.` Use the same long-date helper the other onboarding mails use, and match its exact output format.
  - A non-plan welcome is byte-for-byte unchanged.
  - Executing a plan welcome approval with no date throws `Set the work-start date on the Onboarding tab before this welcome goes out: the email names it.`
  - The approval preview contains `Work starts on: not set yet`.
  - `PATCH /api/onboardings/:id` accepts `workStartsOn: "2026-12-08"` and `null`, and rejects `"12/08/2026"` with 400.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The PATCH refine counts `workStartsOn` as a change. Saving it refreshes the waiting welcome preview, exactly as the video field does.
  - `OwnerFields` shows a date input `Work starts on`, only when the payload says `plan`.
  - The Onboarding tab summary shows `Work starts` next to `Kickoff`.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(onboarding): work-start date in the Siteline plan welcome`

### Task 12: Cancel plan: refund before work, else export and takedown

**Files:**
- Create: `src/worker/plan/cancel.ts`
- Create: `src/worker/approvals/planCancelNotice.ts` (follow `approvals/termNotice.ts`)
- Modify: `src/worker/routes/clients.ts`
- Modify: `src/worker/clients/record.ts` (`ClientRecord.plan`)
- Modify: `src/client/pages/Client.tsx`
- Test: `test/plan-cancel.test.ts` (new). Use the fake Stripe fetch from `test/billing-terms.test.ts`.

**Interfaces:**
- Consumes: `cancelSubscription` (`billing/terms.ts`), `retrieveSubscription` (`stripe/client.ts`), `Onboarding.workStartsOn` (Task 11), `insertTasks` and `createApproval`.
- Produces: `cancelPlan(env: Env, businessId: string, now: Date): Promise<PlanCancellation>`, where `PlanCancellation` is the `plan_cancellations` row in camelCase.
- Produces: `class PlanCancelError extends Error`. The route maps it to 409.
- Produces: `ClientRecord.plan: { subscriptionId: string; monthlyCents: number; founding: boolean; workStartsOn: string | null; cancellation: PlanCancellation | null } | null`.
- Produces: route `POST /api/clients/:id/plan/cancel`, which returns `{ cancellation }`.

- [ ] **Step 1: Write the failing tests.**
  - **Before work starts** (today is before `workStartsOn`, or the date is not set):
    - The subscription ends up `cancelled`.
    - One task `Refund the first month in Stripe` is due today, owned by Logan, in the plan's Care project.
    - No export or takedown task is made.
    - One `plan.cancel_notice` approval exists, and its preview contains `refunding your first month in full`.
  - **After work starts, subscription never active** (first month paid 2026-12-03, cancelled 2026-12-20):
    - `paidThroughOn` is `2027-01-03` and `takedownOn` is `2027-02-02`.
    - Task `Send the site and database export` is due 2026-12-20, with done-when `Only once the last payment shows paid in Billing.`
    - Task `Take the site down` is due 2027-02-02.
    - The notice preview contains both long dates.
  - **Active subscription:** Stripe receives `cancel_at_period_end=true`, and `paidThroughOn` is the period end Stripe reports, as a date in the owner's zone.
  - **Review Focus 4:**
    - A second `cancelPlan` returns the same row and makes no new task or approval.
    - Cancelling when Stripe already shows the subscription cancelled still returns one row.
  - No live plan returns 409 `This client has no Siteline plan to cancel.`
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Finding the plan:** the client's newest `siteline_plan` subscription that is not `ended`. If the document already has a `plan_cancellations` row, return that row first.
  - **Before work starts** = `workStartsOn === null || today < workStartsOn`, where `today` is in the owner's zone. A null date counts as before, because work has not started without a date.
    - An `active` subscription here throws `PlanCancelError("This plan is already billing monthly, so work has started.")`.
    - Otherwise call `cancelSubscription`. Its never-active branch closes the row without calling Stripe.
  - **After work starts:**
    - Call `cancelSubscription`, which cancels at the period end in Stripe for an active subscription.
    - `paidThroughOn` is the Stripe `currentPeriodEnd` date for an active one, else `addMonths(calendarDateIn(doc.paidAt), 1)`.
    - `takedownOn = paidThroughOn + TERMS.planOffboardingDays` days.
  - **Tasks** go in the Care project for the document (`care_onboarding` kind, any status), with `phaseKey: "plan_exit"` and `phaseTitle: "Leaving the plan"`.
  - **The row:** insert it with `INSERT OR IGNORE` on `document_id`, then re-read. A concurrent second call ends at the same row, and only the call whose insert took makes the tasks and the approval.
  - **Notice mail**, verbatim (`{date}` is the long date):
    - Before work starts:
      - Subject: `Your Siteline plan is cancelled`
      - Body: `I've cancelled your Siteline plan. Work had not started yet, so I'm refunding your first month in full. You'll see it on your card statement once it goes through.`
    - After work starts:
      - Subject: `Your Siteline plan is cancelled`
      - Body: `I've cancelled your Siteline plan. Billing stops at the end of your paid month, on {paidThrough}. I'm sending you a full export of your website and its database. You have until {takedown} to move it to a new host or hand it to another developer. After that date I take the site down. Thank you for working with me.`
    - It goes through an approval, like all client mail. Nothing is mailed until Logan approves.
  - **Plan card on the client page** (overview, right column, top):
    - It shows the price, a `Founding` chip when founding, and `Work starts {date}` or `Work-start date not set`.
    - The "Cancel plan" button confirms with the path that will run, either `Work hasn't started, so this ends the plan now and adds a task to refund the first month.` or `This stops billing at the end of the paid month and adds the export and takedown tasks.`
    - After cancelling, the card shows the dates.
- [ ] **Step 4: Run the tests again.** Expected: PASS, and the whole suite passes.
- [ ] **Step 5: Commit.** Message: `feat(plan): Cancel plan with refund-before-work, export and 30-day takedown`

### Task 13: Money view: clients needed and founding spots left

**Files:**
- Modify: `src/worker/money/figures.ts`
- Modify: `src/worker/money/dashboard.ts`
- Modify: `src/client/moneyView.ts`
- Modify: `src/client/pages/Money.tsx`
- Modify: `src/client/pages/Clients.tsx`
- Test: `test/money-figures.test.ts`, `test/money-dashboard.test.ts`, `test/money-view.test.ts`

**Interfaces:**
- Consumes: `foundingSpots` (Task 8).
- Produces: `clientsNeeded(gapCents: number, priceCents: number): number | null`. It returns null when the price is 0 or less, and otherwise `Math.ceil(gap / price)`.
- Produces: `MoneyDashboard.plan: { priceCents: number | null; clientsNeeded: number | null; foundingSpotsLeft: number }`. The price is the current `siteline_plan` version's.
- Produces: `planLine(p): string` in `moneyView.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `clientsNeeded(500000, 12900) === 39`
  - `clientsNeeded(500000, 19900) === 26`
  - `clientsNeeded(0, 12900) === 0`
  - `clientsNeeded(100, 0) === null`
  - The dashboard on the migrated database gives `plan: { priceCents: 12900, clientsNeeded: 39, foundingSpotsLeft: 10 }`.
  - `planLine` gives `39 more clients at $129 a month · 10 founding spots left`. With 0 left it gives `26 more clients at $199 a month`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Show `planLine` under the freedom meter on Money (screenshot Figma Money Dashboard `65:5657` first) and under the monthly-income meter on Clients.
  - The $5,000 target is unchanged.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Then run `npm run typecheck && npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(money): clients needed at the plan price, and founding spots left`

---

## Not in this plan

These are spec non-goals or Logan's own gates:
- Applying migration 0068 to the live database, and deploying.
- Switching Stripe to live.
- The lawyer review.
- Counting the caps automatically.
- A client-facing roadmap.
- Deleting the old packages and code.

After Logan deploys, the "(Until part 3 of the one-plan rollout ships…)" notes in `~/Project Sites/agency/docs/agency-os-playbook.md` §4 and the "the app counts" line in the pitch doc can come out.
