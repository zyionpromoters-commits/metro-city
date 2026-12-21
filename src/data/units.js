// Unit conversions and number formatting. Layout geometry is in metres.
export const SQFT_PER_M2 = 10.7639;
export const FT_PER_M = 3.28084;
export const SQFT_PER_CENT = 435.6;

export const sqft = m2 => m2 * SQFT_PER_M2;
export const cents = m2 => sqft(m2) / SQFT_PER_CENT;
export const ft = m => m * FT_PER_M;

const IN = new Intl.NumberFormat('en-IN');
export const fmtInt = v => IN.format(Math.round(v));
export const fmt1 = v => (Math.round(v * 10) / 10).toFixed(1);

const IN2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/** "1,334 sq.ft · 3.06 cents" for an area in m². With the client's figures (plot-sheet.json) they are shown as
 *  given: "1,691.25 sq.ft · 3.883 cents". */
export function areaText(m2, sqftOverride, centOverride) {
  if (sqftOverride != null && centOverride != null) return `${IN2.format(sqftOverride)} sq.ft · ${centOverride} cents`;
  const s = sqftOverride ?? sqft(m2);
  return `${fmtInt(s)} sq.ft · ${(s / SQFT_PER_CENT).toFixed(2)} cents`;
}

/** Fill {key} placeholders in a template string. */
export const fill = (tpl, vars) => String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? '').toString()).replace(/\s+$/, '');
