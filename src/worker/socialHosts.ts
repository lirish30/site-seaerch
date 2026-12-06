// Hosts that are a social profile, listing or free-site builder rather than the business's own website. Dependency-free so client code can import it.
export const SOCIAL_ONLY = /(^|\.)(facebook\.com|fb\.com|instagram\.com|yelp\.com|linktr\.ee|business\.site|nextdoor\.com|twitter\.com|x\.com|tiktok\.com|square\.site|google\.com)$/i;

export function isSocialOnlyHost(hostname: string): boolean {
  return SOCIAL_ONLY.test(hostname.toLowerCase().replace(/^www\./, ""));
}
