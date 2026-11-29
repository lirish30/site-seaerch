import { describe, it, expect } from "vitest";
import { parse } from "node-html-parser";
import { detectAdTags, MAX_SCRIPT_CHARS, MAX_SCRIPTS } from "../src/worker/crawler/adTags";

// Same options extractPage uses for its main parse (script/style/noscript text is not kept).
const tags = (html: string) => detectAdTags(parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false } }), html);

const META_INLINE = `<script>!function(f,b,e,v){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '123');fbq('track','PageView');</script>`;
const META_BODY = `!function(f,b,e,v){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '123');fbq('track','PageView');`;
const GADS_SRC = `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-1234567890"></script>`;

describe("detectAdTags", () => {
  it("detects the standard Meta Pixel snippet", () => {
    expect(tags(`<html><head>${META_INLINE}</head><body></body></html>`)).toEqual(["meta_pixel"]);
  });

  it("detects Meta Pixel from a script src", () => {
    expect(tags(`<script async src="https://connect.facebook.net/en_US/fbevents.js"></script>`)).toEqual(["meta_pixel"]);
  });

  it("detects a Google Ads conversion tag from the gtag src and from inline config", () => {
    expect(tags(GADS_SRC)).toEqual(["google_ads"]);
    expect(tags(`<script>window.dataLayer=[];function gtag(){}gtag('config', 'AW-1234567890');</script>`)).toEqual(["google_ads"]);
  });

  it("detects googleadservices and doubleclick scripts", () => {
    expect(tags(`<script src="https://www.googleadservices.com/pagead/conversion.js"></script>`)).toEqual(["google_ads"]);
    expect(tags(`<script src="https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123/"></script>`)).toEqual(["google_ads"]);
  });

  it("detects the Meta tracking pixel image", () => {
    expect(tags(`<img height="1" width="1" src="https://www.facebook.com/tr?id=123&ev=PageView&noscript=1"/>`)).toEqual(["meta_pixel"]);
  });

  it("returns both, de-duplicated, in a stable order", () => {
    const html = `${META_INLINE}${META_INLINE}${GADS_SRC}${GADS_SRC}`;
    expect(tags(html)).toEqual(["google_ads", "meta_pixel"]);
  });

  it("GA4-only and GTM-only pages return []", () => {
    expect(tags(`<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"></script><script>gtag('config', 'G-ABC123');</script>`)).toEqual([]);
    expect(tags(`<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-XXXX"></script>`)).toEqual([]);
  });

  it("ignores visible text and links that merely mention the tags", () => {
    const html = `<p>Add fbq('init') to your site and gtag('config', 'AW-1234567890')</p><a href="https://facebook.com/acme">Facebook</a><a href="https://connect.facebook.net/en_US/fbevents.js">docs</a>`;
    expect(tags(html)).toEqual([]);
  });

  it("stays bounded on huge inline scripts", () => {
    const html = `<html><script>${"var a=1;".repeat(250_000)}</script><body>x</body></html>`;
    const t0 = performance.now();
    expect(tags(html)).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  describe("misalignment-safe scanning", () => {
    it("still finds a Meta snippet after many characters whose lower-case form is longer", () => {
      expect(tags(`<p>${"\u0130".repeat(50)}</p>${META_INLINE}`)).toEqual(["meta_pixel"]);
      expect(tags(`<p>${"\u0130".repeat(50)}</p><script>fbq('init','123')</script>`)).toEqual(["meta_pixel"]);
    });
  });

  describe("inline false positives", () => {
    it("ignores an AW- id in JSON-LD", () => {
      expect(tags(`<script type="application/ld+json">{"sku":"AW-1001"}</script>`)).toEqual([]);
      expect(tags(`<script type="Application/LD+JSON; charset=utf-8">{"sku":"AW-1001"}</script>`)).toEqual([]);
    });

    it("ignores a quoted AW- id in a data blob without gtag", () => {
      expect(tags(`<script>window.__DATA__={"model":"AW-2200"}</script>`)).toEqual([]);
    });

    it("ignores template and json script types", () => {
      expect(tags(`<script type="text/template">fbq('init','1')</script>`)).toEqual([]);
      expect(tags(`<script type="application/json">fbq('init','1')</script>`)).toEqual([]);
    });

    it("ignores scripts inside HTML comments", () => {
      expect(tags(`<!-- <script>fbq('init','1')</script> -->`)).toEqual([]);
      expect(tags(`<!-- <script>fbq('init','1')</script> --><p>x</p>${GADS_SRC}`)).toEqual(["google_ads"]);
    });

    it("keeps real pixels parked as text/plain by consent managers", () => {
      expect(tags(`<script type="text/plain" data-consent="marketing">fbq('init','1')</script>`)).toEqual(["meta_pixel"]);
      expect(tags(`<script type="text/javascript">fbq('init','1')</script>`)).toEqual(["meta_pixel"]);
    });

    it("still detects the standard gtag AW config", () => {
      expect(tags(`<script>gtag('config','AW-1234567890')</script>`)).toEqual(["google_ads"]);
    });
  });

  describe("scan bounds", () => {
    it("misses a snippet that starts after MAX_SCRIPT_CHARS of one script, finds one just inside", () => {
      const pad = (n: number) => "var a=1;".repeat(Math.ceil(n / 8)).slice(0, n);
      expect(tags(`<script>${pad(MAX_SCRIPT_CHARS + 100)}${META_BODY}</script>`)).toEqual([]);
      expect(tags(`<script>${pad(MAX_SCRIPT_CHARS - 1000)}${META_BODY}</script>`)).toEqual(["meta_pixel"]);
    });

    it("misses a snippet in script number MAX_SCRIPTS + 1, finds one in script number MAX_SCRIPTS", () => {
      const harmless = (n: number) => "<script>var a=1;</script>".repeat(n);
      expect(tags(`${harmless(MAX_SCRIPTS)}${META_INLINE}`)).toEqual([]);
      expect(tags(`${harmless(MAX_SCRIPTS - 1)}${META_INLINE}`)).toEqual(["meta_pixel"]);
    });
  });
});
