/**
 * Drivolt brand. The mark is a lightning bolt (drive + volt) with a dashed
 * lane marking running through it. Two colours: night blue and volt amber.
 *   - company mark: night-blue bolt on a light tile, amber lane marking
 *   - student app:  amber tile, night-blue bolt, white lane marking
 *   - instructor app: night-blue tile, amber bolt, night-blue lane marking
 */
export const BRAND = {
  asphalt: "#0B1B3F",
  amber: "#F5B000",
  paper: "#FFFFFF",
} as const;

export type MarkVariant = "company" | "student" | "instructor";

/** The bolt, in a 512-unit box. */
export const BOLT_PATH = "M292 61 L138 287 H241 L200 451 L374 205 H266 Z";
/** The dashed lane marking inside the bolt. */
export const LANE_PATH = "M286 128 L222 236 M250 326 L230 398";

export const MARK_COLORS: Record<MarkVariant, { tile: string; bolt: string; lane: string }> = {
  company: { tile: BRAND.paper, bolt: BRAND.asphalt, lane: BRAND.amber },
  student: { tile: BRAND.amber, bolt: BRAND.asphalt, lane: BRAND.paper },
  instructor: { tile: BRAND.asphalt, bolt: BRAND.amber, lane: BRAND.asphalt },
};

/** The bolt and lane marking (no tile), for any SVG that uses the 512-unit box. */
export function markShapes(bolt: string, lane: string): string {
  return `<path d="${BOLT_PATH}" fill="${bolt}" stroke="${bolt}" stroke-width="28" stroke-linejoin="round"/><path d="${LANE_PATH}" fill="none" stroke="${lane}" stroke-width="18" stroke-linecap="round" stroke-dasharray="26 28"/>`;
}

export function markSvg(variant: MarkVariant, size = 512): string {
  const c = MARK_COLORS[variant];
  const border = variant === "company" ? `<rect x="8" y="8" width="496" height="496" rx="112" fill="none" stroke="#E4E6EA" stroke-width="16"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512" role="img" aria-label="Drivolt"><rect width="512" height="512" rx="120" fill="${c.tile}"/>${border}${markShapes(c.bolt, c.lane)}</svg>`;
}

/** Horizontal lockup: mark + "drivolt" wordmark (text uses the system UI font). */
export function lockupSvg(dark = false): string {
  const ink = dark ? BRAND.paper : BRAND.asphalt;
  const mark = markSvg(dark ? "instructor" : "company", 120).replace("<svg ", '<svg x="0" y="0" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120" viewBox="0 0 400 120" role="img" aria-label="Drivolt">${mark}<text x="148" y="80" font-family="-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="64" font-weight="800" letter-spacing="-2" fill="${ink}">dri<tspan fill="${ink}" opacity="0.55">volt</tspan></text><rect x="150" y="96" width="44" height="8" rx="4" fill="${BRAND.amber}"/></svg>`;
}
