import type { PackageKey } from "../db/packages";
import { BUILD_KEYS } from "../documents/schedule";
import { PLAN_KEY } from "../plan/terms";
import type { ItemKind, NewItem, OnboardingKind } from "../db/onboardings";

/** The questions and the things a client is asked to send, and the checks on what they type. Pure: no database, no clock. */

export interface Question {
  id: string; label: string; help?: string; type: "short" | "long" | "choice"; options?: string[]; required: boolean; kinds: OnboardingKind[];
}

const BOTH: OnboardingKind[] = ["build", "light"], BUILD: OnboardingKind[] = ["build"];

/**
 * The first six and `how_found` go to every client; the rest are for site builds. The order is the order the form shows them: the business and the
 * customer, what the site has to do, how it should look, then the details that go on it.
 */
export const QUESTIONS: Question[] = [
  { id: "business", label: "What does your business do, and who do you do it for?", help: "Two or three sentences, as you would explain it to a new neighbor.", type: "long", required: true, kinds: BOTH },
  { id: "top_services", label: "Which three services make you the most money?", help: "Put the biggest first. Your best sellers are the ones the site should push.", type: "long", required: true, kinds: BOTH },
  { id: "service_area", label: "Where do you work?", help: "Cities, counties or a radius from your shop.", type: "short", required: true, kinds: BOTH },
  { id: "different", label: "What makes you different from the other shops in your area?", help: "Think about why customers pick you and why they come back.", type: "long", required: true, kinds: BOTH },
  { id: "sites_you_like", label: "Name three websites you like, and say what you like about each.", help: "They do not have to be in your industry. A link and a few words each is plenty.", type: "long", required: true, kinds: BOTH },
  { id: "voice_words", label: "Which three or four words should the site sound like?", help: "For example: friendly, plain-spoken, careful, fast.", type: "short", required: true, kinds: BOTH },
  { id: "ideal_customer", label: "Who is your best customer?", help: "What do they look like, and what do they need when they call you? If there is a kind of customer or job you would rather not get, say so here too.", type: "long", required: true, kinds: BUILD },
  { id: "supporting_services", label: "Which smaller services should be on the site without much emphasis?", help: "Things you do but do not want to be known for. A short list is fine.", type: "long", required: false, kinds: BUILD },
  { id: "proof_stats", label: "Are there any numbers worth showing?", help: "Years in business, jobs completed, licenses, awards, a warranty. Only what is true and easy to check.", type: "long", required: false, kinds: BUILD },
  { id: "customer_questions", label: "What do customers ask you most before they hire you?", help: "These make good answers for the site itself.", type: "long", required: false, kinds: BUILD },
  { id: "visitor_actions", label: "When someone lands on your site, what do you want them to do?", help: "Call, request a quote, book, order or fill in a form. If there is more than one, put them in order. This sets the main button on every page.", type: "long", required: true, kinds: BUILD },
  { id: "key_info", label: "What should a visitor be able to find without calling you?", help: "For example hours, a service area map, pricing, past work, financing or certifications.", type: "long", required: false, kinds: BUILD },
  { id: "pages_wanted", label: "Which pages do you want on the site?", help: "For example Home, About, a page for each main service, and Contact. Starter is up to 5 pages and Growth is up to 12. Extra pages are quoted separately.", type: "long", required: true, kinds: BUILD },
  { id: "update_pages", label: "Which parts of the site will change often?", help: "A project gallery, specials, a blog, job openings, a menu. If nothing will change much, say so.", type: "long", required: false, kinds: BUILD },
  { id: "who_updates", label: "Who will update the site after it launches?", type: "choice", options: ["I will", "Someone on my team", "I would like you to do it", "I am not sure yet"], required: true, kinds: BUILD },
  { id: "competitor_sites", label: "Name two or three competitor sites in your area. What do you like about each, and what would you change?", help: "A link and a sentence each is plenty. Complaints are welcome here.", type: "long", required: true, kinds: BUILD },
  { id: "look_and_feel", label: "How would you describe the look you want?", help: "For example clean and simple, bold and colorful, traditional and trustworthy, or warm and local. Words or a comparison to something you have seen both work.", type: "long", required: true, kinds: BUILD },
  { id: "brand_assets", label: "Do you already have a logo and brand colors?", type: "choice", options: ["Yes, both", "A logo only", "Colors only", "No, I have neither"], required: true, kinds: BUILD },
  { id: "brand_notes", label: "Any colors or styles you love or want to avoid?", type: "short", required: false, kinds: BUILD },
  { id: "avoid", label: "Is there anything you do not want on the site?", help: "A word, a photo style, a service you no longer offer, a competitor you do not want to look like.", type: "long", required: false, kinds: BUILD },
  { id: "public_details", label: "Which business details should show on the site?", help: "Your business name as it should appear, your public address (or say service area only), the phone number customers should call, the email address customers should write to, and your hours. Add 24/7 emergency if that applies.", type: "long", required: true, kinds: BUILD },
  { id: "domain_owner", label: "Who registered your domain name?", help: "A name only, such as the company or person you paid. Do not type any login or password.", type: "short", required: false, kinds: BUILD },
  { id: "business_emails", label: "Do you have business email on your domain?", help: "For example you@yourbusiness.com. Say yes, no or not sure, and which company runs it. Do not type any login or password.", type: "short", required: false, kinds: BUILD },
  { id: "launch_date", label: "Is there a date the site has to be live by?", help: "Leave this blank if there is no deadline.", type: "short", required: false, kinds: BUILD },
  { id: "contact_times", label: "When is the best time to reach you?", help: "Days and hours, and whether you prefer a call, a text or an email.", type: "short", required: true, kinds: BUILD },
  { id: "how_found", label: "How did you hear about me?", help: "Optional. It helps me know who to thank.", type: "short", required: false, kinds: BOTH },
];

/** The six access items are keyed `access_<site access key>`: hosting, dns, registrar, admin, gbp, analytics. */
export const ACCESS_ITEM_PREFIX = "access_";

export interface ItemTemplate {
  key: string; label: string; instructions: string; kind: ItemKind; phase: 1 | 2; appliesTo: (keys: PackageKey[]) => boolean;
}

const isBuild = (keys: PackageKey[]) => keys.some((k) => BUILD_KEYS.includes(k));
const has = (k: PackageKey) => (keys: PackageKey[]) => keys.includes(k);
/** Every package that is a job (a build, Care, a quick fix, SEO, reviews). Hourly work and the client-hosted surcharge alone are not: they come with no site of ours to get into. */
const JOB_KEYS: PackageKey[] = [...BUILD_KEYS, "care", "care_plus", "care_fallback", PLAN_KEY, "quick_fix", "local_seo", "local_seo_growth", "reviews_addon"];
const isJob = (keys: PackageKey[]) => keys.some((k) => JOB_KEYS.includes(k));

/** In the order they are asked. Phase 1 is what the design starts from; phase 2 is what fills it in. */
export const ITEM_TEMPLATES: ItemTemplate[] = [
  { key: "logo_files", label: "Logo files", kind: "files", phase: 1, appliesTo: isBuild,
    instructions: "Upload your logo. A vector file (SVG, AI, EPS or PDF) is best. If all you have is a PNG or JPG, send the largest one you can find." },
  { key: "brand_text", label: "Brand colors and fonts", kind: "text", phase: 1, appliesTo: isBuild,
    instructions: "Type your brand colors (hex codes if you have them, plain names if not) and any fonts you use. If you have none, write \"none\" and I will suggest some." },
  { key: "homepage_text", label: "Homepage text", kind: "text", phase: 1, appliesTo: isBuild,
    instructions: "Write what you would want a first-time visitor to read: who you are, what you do, where you work, and what you want them to do next. Rough notes are fine." },
  { key: "homepage_photos", label: "Homepage photos", kind: "files", phase: 1, appliesTo: isBuild,
    instructions: "Upload three to six photos of your real work, your shop or your truck. Photos from your own phone are fine if they are sharp and in good light." },
  { key: "service_page_text", label: "Text for your first service page", kind: "text", phase: 1, appliesTo: isBuild,
    instructions: "Pick your best-selling service. Describe what it is, who it is for, how it works, what it costs or how you price it, and what a customer should do to get started." },
  { key: "service_photos", label: "Photos for that service", kind: "files", phase: 1, appliesTo: isBuild,
    instructions: "Upload photos that show that service being done or finished, ideally with a before and after." },
  { key: "access_hosting", label: "Who hosts your website?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "Tell me the company that hosts your website, for example GoDaddy, Bluehost, WP Engine or Squarespace. If you are not sure, say so and I will help you find out. Can you add Logan as a user on that account? If so, say yes and tell me which email to invite. Do not send any password." },
  { key: "access_dns", label: "Where are your domain's settings managed?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "This is the company you sign in to when you want your web address to point at your website. It is often the same company as your host or where you bought your domain. Name the company if you know it, or write \"not sure\". Can you add Logan as a user there? Do not send any password." },
  { key: "access_registrar", label: "Where did you buy your domain name?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "Your domain name is your web address, such as yourbusiness.com. Name the company you bought it from (GoDaddy, Namecheap, Google Domains, Squarespace and so on) and whose name it is registered in. Can you add Logan as a user on that account? Do not send any password." },
  { key: "access_admin", label: "How do you sign in to edit your website?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "Tell me the name of the website builder or system you use (WordPress, Wix, Squarespace, Shopify and so on) and the web address of its sign-in page. Can you add Logan as an administrator user? If so, say yes and tell me which email to invite. Do not send any password." },
  { key: "access_gbp", label: "Do you have a Google Business Profile?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "This is the listing that shows up on Google Maps. Tell me whether you have one, and which Google account owns it. Can you add Logan as a manager on that profile? If so, say yes. Do not send any password." },
  { key: "access_analytics", label: "Do you use Google Analytics or Search Console?", kind: "text", phase: 1, appliesTo: isJob,
    instructions: "These show how many people visit your site and what they search for. Tell me which of them you use, and which Google account they belong to. Can you add Logan as a user on them? If you do not use either, write \"none\". Do not send any password." },
  { key: "about_text", label: "About text", kind: "text", phase: 2, appliesTo: isBuild,
    instructions: "Tell your story: how you started, how long you have been at it, and what you care about. Add licenses, certifications or awards you hold." },
  { key: "team_photos", label: "Team photos", kind: "files", phase: 2, appliesTo: isBuild,
    instructions: "Upload a photo of you, and of anyone else who works with customers. Name each person in the file name." },
  { key: "reviews_text", label: "Customer reviews", kind: "text", phase: 2, appliesTo: isBuild,
    instructions: "Paste three to six reviews or kind notes from customers, with the first name and town of each person if they would not mind." },
  { key: "service_area_text", label: "Cities and areas you serve", kind: "text", phase: 2, appliesTo: has("growth_site"),
    instructions: "List every city, town or neighborhood you want to be found in. Mark the three most important ones, and add a line about what you do there." },
  { key: "extra_pages_text", label: "Text for your other pages", kind: "text", phase: 2, appliesTo: has("starter_site"),
    instructions: "Write a short description for each of the other pages on your site, such as contact or a second service. A paragraph each is enough." },
  { key: "faq_text", label: "Common questions and answers", kind: "text", phase: 2, appliesTo: isBuild,
    instructions: "List the questions customers ask you again and again, with your answer to each. Five to ten is a good number." },
  { key: "social_links_text", label: "Social media links", kind: "text", phase: 2, appliesTo: isBuild,
    instructions: "Paste the web address of each business page you want linked from the site (Facebook, Instagram, Google Business Profile and so on). Skip any you do not use." },
];

/** A site build when any of its keys is a build package; everything else (a quick fix, care alone) is a light onboarding, which still gets the six access items. Unknown keys count for nothing. */
export const onboardingKindOf = (keys: PackageKey[]): OnboardingKind => (isBuild(keys) ? "build" : "light");

export const questionsFor = (kind: OnboardingKind): Question[] => QUESTIONS.filter((q) => q.kinds.includes(kind));

/** The checklist for these packages: every template that applies, in order. Any job brings the six access items; only a build brings the content items. */
export function itemsFor(keys: PackageKey[]): NewItem[] {
  return ITEM_TEMPLATES.filter((t) => t.appliesTo(keys)).map(({ key, label, instructions, kind, phase }) => ({ key, label, instructions, kind, phase }));
}

const CAP = { short: 300, long: 3000 } as const;

/**
 * Text a client typed, made safe to store and show: C0 controls (except newline and tab), DEL, C1 controls and every format character (bidi overrides,
 * zero-width marks) removed, trimmed, then cut to `max` without leaving half of a surrogate pair.
 */
export function cleanText(s: string, max: number): string {
  let out = String(s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, "").replace(/\p{Cf}/gu, "").trim();
  if (out.length > max) {
    out = out.slice(0, Math.max(0, max));
    if (/[\uD800-\uDBFF]$/.test(out)) out = out.slice(0, -1);
    out = out.trimEnd();
  }
  return out;
}

/** Whether the text reads like someone typing a login: "password: ...", "api key = ...". The answer is refused; the form says never to send these. */
export const looksLikeCredential = (s: string): boolean => /\b(pass(word|code|phrase)?|pwd|login|api[ _-]?key|secret|token)\s*[:=]/i.test(s);

/**
 * What is wrong with these answers, by question id only: a problem never repeats what the client typed. With `requireAll` (the submit) a required question
 * must have an answer; a saved draft need not. An answer for a question the kind does not ask is an unknown id.
 */
export function validateAnswers(kind: OnboardingKind, answers: Record<string, string>, o: { requireAll: boolean }): { problems: string[] } {
  const problems: string[] = [];
  const questions = new Map(questionsFor(kind).map((q) => [q.id, q] as const));
  for (const [id, raw] of Object.entries(answers)) {
    const q = questions.get(id);
    if (!q) { problems.push("An answer was sent for a question that is not on this form."); continue; }
    if (typeof raw !== "string") { problems.push(`${id}: the answer must be text.`); continue; }
    const text = cleanText(raw, raw.length);
    if (!text) continue; // blank: nothing to check (a missing required answer is reported below)
    if (q.type === "choice") {
      if (!q.options?.includes(text)) problems.push(`${id}: pick one of the choices shown.`);
    } else if (text.length > CAP[q.type]) {
      problems.push(`${id}: the answer is longer than ${CAP[q.type]} characters.`);
    } else if (looksLikeCredential(text)) {
      problems.push(`${id}: this looks like a login or password. Please never send those here; remove it.`);
    }
  }
  if (o.requireAll) {
    for (const q of questions.values()) {
      const a = answers[q.id];
      if (q.required && (typeof a !== "string" || !cleanText(a, a.length))) problems.push(`${q.id}: this question needs an answer.`);
    }
  }
  return { problems };
}
