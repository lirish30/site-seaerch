/** The Siteline plan's fixed terms. Nothing else spells these out. */
export const PLAN_KEY = "siteline_plan" as const;
export const FOUNDING_SPOTS = 10;
export const FOUNDING_PRICE_CENTS = 12900;
export const STANDARD_PRICE_CENTS = 19900;

/** True when a list of package keys is exactly the plan. */
export const isPlanKeys = (keys: readonly string[]): boolean => keys.length === 1 && keys[0] === PLAN_KEY;
