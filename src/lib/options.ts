/**
 * Product option rules shared by the browser and the server.
 *  - Option prices: extra cost per unit for a chosen option, stored on a product as text like
 *    "Uniform (Top + Shorts)=12, Long Sleeve=3".
 *  - Gender sizes: youth sizes start with "Y" (YS, YM...). Youth only gets youth sizes; Men's and Women's only adult sizes.
 */
export type OptionPrices = Record<string, number>;

export function parseOptionPrices(text?: string | null): OptionPrices {
  const out: OptionPrices = {};
  for (const part of String(text || "").split(/[,;\n]+/)) {
    const i = part.lastIndexOf("=");
    if (i < 1) continue;
    const name = part.slice(0, i).trim().toLowerCase();
    const n = Number(part.slice(i + 1).trim().replace(/^\+?\$?/, ""));
    if (name && Number.isFinite(n) && n > 0 && n < 10000) out[name] = Math.round(n * 100) / 100;
  }
  return out;
}

export const formatOptionPrices = (o: OptionPrices) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(", ");

/** "Gender: Youth, Size: YM" -> ["Youth", "YM"]; also accepts a selection map. */
export function selectedValues(sel: string | Record<string, string> | undefined): string[] {
  if (!sel) return [];
  if (typeof sel !== "string") return Object.values(sel).filter(Boolean);
  return sel.split(",").map((p) => p.split(":").slice(1).join(":").trim()).filter(Boolean);
}

export function optionCharge(prices: OptionPrices | undefined, values: string[]) {
  if (!prices) return 0;
  return Math.round(values.reduce((n, v) => n + (prices[v.trim().toLowerCase()] || 0), 0) * 100) / 100;
}

export const isYouthSize = (size: string) => /^Y/i.test(size.trim());
export const isYouthGender = (g?: string) => /youth|kids?|niñ/i.test(g || "");

/** Sizes that fit the chosen gender. With no gender chosen (or no youth/adult split) all sizes are shown. */
export function sizesForGender(sizes: string[], gender?: string) {
  if (!gender) return sizes;
  const youth = sizes.filter(isYouthSize), adult = sizes.filter((s) => !isYouthSize(s));
  if (!youth.length || !adult.length) return sizes;
  return isYouthGender(gender) ? youth : adult;
}
