# Ad Signals (ad tags + ad-library links) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show, per lead, whether the site has Google Ads or Meta ad tags installed, add one-click links to the public Google and Meta ad libraries already searched for that business, and let the leads table filter on the tag flag.

**Architecture:** A pure detector reads the HTML the crawler already fetches (no new requests, no cost) and stores a JSON list on the `audits` row, exactly like `platform`. The list rides the existing `LeadRow` / `Audit` objects to the client. The ad-library links are built client-side from the lead's name and website. Nothing here is scored, and nothing claims a lead is running ads.

**Tech Stack:** Cloudflare Worker + D1 (`migrations/`), node-html-parser (crawler), React + Vite client, Vitest (`test/`).

**Spec:** the 2026-11-29 chat request ("scan to see if a lead is running ads on Google or Facebook", answered with the "flag + library links now, automated scan later" recommendation), plus `docs/superpowers/plans/2026-10-04-product-opportunity-roadmap.md` item 7c (the automated library lookup stays parked behind its own spike).

## Global Constraints

- Branch: cut `feat/agency-os-ad-signals` from main. The next migration number is `0067` (latest is `0066_traffic.sql`). Never edit an applied migration.
- $0 running cost: detection reads HTML the crawl already has. No Meta or Google API call, no scraper, no Bright Data/Apify call in this plan.
- Copy rule: an installed tag is never described as "running ads". Use "Ad tags" for the signal and put "Tags on the site. Doesn't prove ads are running now." in the tooltip. Do not use the words "advertising now", "spending" or "active ads" anywhere.
- Only two tag families: `google_ads` and `meta_pixel`. A GA4-only site (`G-…`) and a Google Tag Manager-only site get NO flag.
- `ad_tags` is `NULL` when the site was not crawled, `'[]'` when crawled with none found. The UI and the filter must keep those two apart.
- Ad tags never change the lead score, findings, offer or drafts. `score()` is untouched.
- No backfill: existing audits stay `NULL` until the lead is re-audited.
- `npm run typecheck` and `npx vitest run` pass at the end of every task. The known `billing-flow` timing flake does not count.

## Review Focus

- A site with only GA4 (`gtag/js?id=G-…`) or only Google Tag Manager must show no ad flag. Test: detector returns `[]` for both.
- A blog post whose visible text says "install the Facebook pixel / fbq('init')" must not flag. Only `<script>` contents and script/img URLs count.
- A lead with no website still gets the Meta link (name search) and no Google link. Names with `&`, quotes, `#` and accents are URL-encoded.
- Old audits (`null`) vs checked-none (`[]`): the detail page shows nothing for `null`; the filter's "No ad tags" excludes `null`.
- A saved view or bookmarked URL from before this change loads with `adTags` = "any" and no error; a garbage `adTags` value falls back to "any".
- A 2 MB page full of inline script must not stall the crawl: the script scan is bounded.

---

### Task 1: Ad-tag detector

**Files:**
- Create: `src/worker/crawler/adTags.ts`
- Test: `test/ad-tags.test.ts`

**Interfaces:**
- Consumes: `HTMLElement` from `node-html-parser` (the parsed root `extract.ts` already builds) and the raw `html: string`.
- Produces: `export type AdTag = "google_ads" | "meta_pixel"`, `export const AD_TAG_LABEL: Record<AdTag, string>` (`"Google Ads"`, `"Meta Pixel"`), `export function detectAdTags(root: HTMLElement, html: string): AdTag[]` (de-duplicated, order `google_ads` then `meta_pixel`).

- [ ] **Step 1: Write the failing tests** in `test/ad-tags.test.ts`, parsing small HTML strings with `parse` from `node-html-parser`:
  - `detects the standard Meta Pixel snippet` — inline script containing `fbq('init', '123')` and `connect.facebook.net/en_US/fbevents.js` → `["meta_pixel"]`.
  - `detects Meta Pixel from a script src` → `["meta_pixel"]`.
  - `detects a Google Ads conversion tag` — `<script src="https://www.googletagmanager.com/gtag/js?id=AW-1234567890">` → `["google_ads"]`; same result for inline `gtag('config', 'AW-1234567890')`.
  - `detects googleadservices and doubleclick scripts` → `["google_ads"]`.
  - `returns both, de-duplicated, in a stable order` for a page with both families twice.
  - `GA4-only and GTM-only pages return []` (`gtag/js?id=G-ABC123`, `googletagmanager.com/gtm.js?id=GTM-XXXX`).
  - `ignores visible text and links that merely mention the tags` — `<p>Add fbq('init') to your site</p>` and `<a href="https://facebook.com/acme">` → `[]`.
  - `stays bounded on huge inline scripts` — a 2 MB inline script with no tag finishes under 200 ms (assert `performance.now()` delta).

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run test/ad-tags.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `detectAdTags(root: HTMLElement, html: string): AdTag[]` in `src/worker/crawler/adTags.ts`.** Two sources. (a) URLs: every `script[src]` and `img[src]` host/path, matched against `connect.facebook.net`, `www.facebook.com/tr`, `googleadservices.com`, `googleads.g.doubleclick.net`, and `googletagmanager.com/gtag/js` with `id=AW-`. (b) Inline code: the main parse drops script text (see the comment above `detectPlatform`), so pull `<script>` bodies from the raw `html` with one linear pass, at most 200 scripts and 20,000 chars each, and test them for `fbq(` + `init`, `fbevents.js`, and `'AW-\d+'`. Plain `String.indexOf`/anchored regexes only, no nested quantifiers.

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run test/ad-tags.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/worker/crawler/adTags.ts test/ad-tags.test.ts
git commit -m "feat(crawler): detect Google Ads and Meta Pixel tags"
```

### Task 2: Store ad tags on the audit and expose them

**Files:**
- Create: `migrations/0067_ad_tags.sql`
- Modify: `src/worker/crawler/extract.ts` (page facts, ~L9 type and ~L492 return), `src/worker/crawler/crawl.ts` (~L235-290: site-wide union + `mergeFacts`), `src/worker/scoring/scorer.ts` (`CrawlFacts`), `src/worker/types.ts` (`Audit`, ~L148), `src/worker/db/audits.ts` (`fromRow` ~L28, `insertAudit` ~L40), `src/worker/pipeline/lead.ts` (~L139), `src/worker/routes/leads.ts` (`leadRows`, ~L55), `src/worker/mcp/server.ts` (`get_lead`, ~L80), `src/client/types.ts` (`Audit`, `LeadRow`)
- Test: `test/extract.test.ts`, `test/crawl.test.ts`, `test/pipeline-lead.test.ts`, `test/migrations.test.ts` (follow the existing pattern in each)

**Interfaces:**
- Consumes: `detectAdTags`, `AdTag` from Task 1.
- Produces: `audits.ad_tags TEXT` (JSON array, nullable); `Audit.ad_tags: AdTag[] | null` (worker and client types); `CrawlFacts.adTags?: AdTag[]` (optional so old stored score inputs in R2 still parse); `LeadRow.adTags: AdTag[] | null`; `get_lead` MCP audit object gains `ad_tags`.

- [ ] **Step 1: Write the failing tests.**
  - `extract.test.ts`: `extractPage(html, url)` on HTML with the standard Meta snippet returns `adTags: ["meta_pixel"]`; on plain HTML returns `[]`.
  - `crawl.test.ts`: a site whose Meta Pixel appears only on the contact page still reports `adTags: ["meta_pixel"]` in the merged facts; raw-HTML tag plus rendered-DOM tag de-duplicate.
  - `pipeline-lead.test.ts`: a crawled lead's stored audit has `ad_tags` equal to the detected array, and a lead that was not crawled has `ad_tags === null`.
  - `migrations.test.ts` pattern: `audits.ad_tags` exists after migration and old rows read back as `null`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run test/extract.test.ts test/crawl.test.ts test/pipeline-lead.test.ts test/migrations.test.ts`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the path end to end.**
  - `migrations/0067_ad_tags.sql`: `ALTER TABLE audits ADD COLUMN ad_tags TEXT;` (copy the style of `0007_platform.sql`).
  - `extract.ts`: add `adTags: AdTag[]` to the page-facts type and set `adTags: detectAdTags(root, html)` in the returned object next to `platform`.
  - `crawl.ts`: site-wide `adTags` is the union across every crawled page's facts (same shape as `schemaTypes`); `mergeFacts` unions raw and rendered.
  - `scorer.ts`: add `adTags?: AdTag[]` to `CrawlFacts` and do NOT read it in `score()`.
  - `audits.ts`: `fromRow` parses `ad_tags` with the existing `json` helper, `null` stays `null`; `insertAudit` adds the column and binds `a.ad_tags ? JSON.stringify(a.ad_tags) : null` (an empty array must store `'[]'`, not `NULL`, so test `[]` explicitly).
  - `lead.ts`: `ad_tags: f ? (f.adTags ?? []) : null`, next to `platform`.
  - `leads.ts` `leadRows`: `adTags: audit?.ad_tags ?? null`. `mcp/server.ts`: add `ad_tags: audit.ad_tags` to the `get_lead` audit object.
  - `src/client/types.ts`: add `ad_tags: AdTag[] | null` to `Audit` and `adTags: AdTag[] | null` to `LeadRow`; re-export `AdTag` and `AD_TAG_LABEL` for the client by importing from a client-safe path (if importing from `src/worker/crawler/adTags.ts` pulls in `node-html-parser`, move the type and label map to `src/worker/adTagTypes.ts`, import that from both sides, and have `adTags.ts` re-export it).

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run test/extract.test.ts test/crawl.test.ts test/pipeline-lead.test.ts test/migrations.test.ts && npm run typecheck`
Expected: PASS, no type errors. `tsconfig.json` includes `test/`, so any existing test that builds a `LeadRow` or `Audit` literal (e.g. `test/leadfilters.test.ts` line 13) needs `adTags: null` / `ad_tags: null` added; `AuditInsert` is `Omit<Audit, …>` in `src/worker/types.ts`, so it picks up the new field automatically.

- [ ] **Step 5: Commit**

```bash
git add migrations/0067_ad_tags.sql src test
git commit -m "feat(audit): store detected ad tags on the audit and lead rows"
```

### Task 3: Ad-library link builder

**Files:**
- Create: `src/client/adLinks.ts`
- Test: `test/ad-links.test.ts`

**Interfaces:**
- Consumes: `safeHttpUrl` from `src/client/links.ts`; `Business` from `src/client/types.ts`.
- Produces: `export function adLibraryLinks(b: Pick<Business, "name" | "website_url">): { google: string | null; meta: string }`.

- [ ] **Step 1: Confirm both URL shapes by hand, once.** Open `https://adstransparency.google.com/?region=US&domain=nike.com` and `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&q=nike&search_type=keyword_unordered` in a browser. Both must open a results page for the search. If either parameter name has changed, use the shape the page produces when you search by hand, and put that shape in Step 3's tests. Record what you saw in the commit message.

- [ ] **Step 2: Write the failing tests** in `test/ad-links.test.ts`:
  - `google link searches by bare domain` — `website_url: "https://www.acme-plumbing.com/contact"` → `google` contains `domain=acme-plumbing.com` and `region=US`, and no `www.` or path.
  - `google link is null with no website or an unusable url` — `null`, `""`, `"not a url"`.
  - `meta link searches by business name` — contains `q=Acme%20Plumbing`.
  - `meta link encodes awkward names` — `"Bob's A&B #1 Café"` round-trips through `new URL(link).searchParams.get("q")`.
  - `meta link still works with no website` — non-empty string.

- [ ] **Step 3: Run to verify failure**, then implement `adLibraryLinks` using `URL` + `searchParams` (never string concatenation) and the URL shapes confirmed in Step 1. Domain = `new URL(safeHttpUrl(website)).hostname` without a leading `www.`.

Run: `npx vitest run test/ad-links.test.ts`
Expected: FAIL first, then PASS.

- [ ] **Step 4: Commit**

```bash
git add src/client/adLinks.ts test/ad-links.test.ts
git commit -m "feat(client): build Google and Meta ad-library search links"
```

### Task 4: Lead page chips and tag label

**Files:**
- Modify: `src/client/pages/LeadDetail.tsx` (meta line ~L293, chip row ~L329)
- Test: component tests live in `test/` only for pure helpers in this repo, so put the visible-text rule in a pure helper `adTagSummary(tags: AdTag[] | null): string | null` in `src/client/adLinks.ts` and test it in `test/ad-links.test.ts`.

**Interfaces:**
- Consumes: `Audit.ad_tags` (Task 2), `adLibraryLinks` (Task 3), `AD_TAG_LABEL`.
- Produces: `export function adTagSummary(tags: AdTag[] | null): string | null`.

- [ ] **Step 1: Write the failing tests** for `adTagSummary`: `null` → `null`; `[]` → `null`; `["meta_pixel"]` → `"Meta Pixel"`; `["google_ads","meta_pixel"]` → `"Google Ads, Meta Pixel"`.

- [ ] **Step 2: Run to verify failure**, then implement `adTagSummary` (join `AD_TAG_LABEL`).

Run: `npx vitest run test/ad-links.test.ts`
Expected: FAIL first, then PASS.

- [ ] **Step 3: Edit `LeadDetail.tsx`.** In the `meta-line` (next to the platform span) render `<span title="Tags on the site. Doesn't prove ads are running now."><Icon name="…" size={14} />Ad tags: {summary}</span>` only when `adTagSummary(a?.ad_tags ?? null)` is non-null. After the `links.map(...)` chips add two `chip-link` anchors, "Google ads" (only when `adLibraryLinks(b).google` is non-null) and "Meta ads", both `target="_blank" rel="noreferrer"`, with `title="Opens the public ad library with the search filled in"`. Reuse an existing `Icon` name; do not add icons.

- [ ] **Step 4: Verify.**

Run: `npm run typecheck && npx vitest run test/ad-links.test.ts`
Expected: PASS. Then run the app (`npm run dev`), open a lead whose site has a Meta Pixel, and confirm the label, tooltip, and that both chips open the right libraries. Say plainly in the PR if this browser check was not done.

- [ ] **Step 5: Commit**

```bash
git add src/client
git commit -m "feat(client): show ad tags and ad-library links on the lead page"
```

### Task 5: Leads table filter and marker

**Files:**
- Modify: `src/client/leadFilters.ts` (`LeadFilters`, `defaultFilters`, `activeExtraFilters`, `applyLeadFilters`), `src/client/savedFilters.ts` (`serializeView`, `parseView`), `src/client/pages/LeadTable.tsx` (More filters block ~L152-170, name cell ~L222)
- Test: `test/leadfilters.test.ts`, plus `test/bulk-view.test.ts`, the file that already covers `serializeView`/`parseView`

**Interfaces:**
- Consumes: `LeadRow.adTags` (Task 2).
- Produces: `LeadFilters.adTags: "any" | "yes" | "no"` exported as `AD_TAG_OPTIONS = ["any", "yes", "no"] as const`; URL key `adTags`.

- [ ] **Step 1: Write the failing tests.**
  - `leadfilters.test.ts`: `adTags: "yes"` keeps rows with a non-empty list and drops `[]` and `null`; `"no"` keeps only `[]` (drops `null`); `"any"` keeps all; a starred lead is still filtered by it (it names what the user is looking for); `activeExtraFilters` counts it.
  - `bulk-view.test.ts`: `serializeView` omits the key at the default and writes `adTags=yes`; `parseView("adTags=yes")` restores it; `parseView("adTags=banana")` and a query with no `adTags` both give `"any"`.

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run test/leadfilters.test.ts test/bulk-view.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** `leadFilters.ts`: add `AD_TAG_OPTIONS`, the field (default `"any"`), the `activeExtraFilters` entry, and the `applyLeadFilters` clause beside the `scan` clause; update the comment at ~L60 listing filters that still apply to starred leads. `savedFilters.ts`: serialize/parse with the existing `pick(...)` helper. `LeadTable.tsx`: add an "Ad tags" `<select aria-label="Ad tags">` in the More filters block (`Any` / `Has ad tags` / `Checked, none found`), and append ` · Ad tags` to the `sub` line under the website when `r.adTags?.length` (title: "Tags on the site. Doesn't prove ads are running now.").

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS (only the known `billing-flow` flake may fail under load; rerun it alone to confirm).

- [ ] **Step 5: Commit**

```bash
git add src test
git commit -m "feat(client): filter and mark leads that have ad tags"
```

---

## Not in this plan (parked, decide later)

- Automated "is it running ads right now" lookup against the Google Ads Transparency Center, via the roadmap 7c spike. Meta's Ad Library API returns commercial ads only for the EU and UK, so Facebook stays a manual check unless the spike finds a permitted source.
- TikTok and LinkedIn tags (they are in the CRO audit's pixel list; add here only if wanted).
- A bulk "re-audit to fill ad tags" action for existing leads (single-lead re-audit already works).
- Using ad tags as a lead-score signal. Decide after you have used the flag on real leads for a few weeks.
