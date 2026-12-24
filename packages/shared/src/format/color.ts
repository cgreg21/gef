import { clamp } from '../geometry/clamp.js';

/** A colour, each channel from 0 to 1 as Cairo takes them. */
export interface Rgba {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;
}

const WHITE: Rgba = { red: 1, green: 1, blue: 1, alpha: 1 };

/** Reads `#rgb`, `#rrggbb` or `#rrggbbaa`; `fallback` for any other text. */
export function parseColor(text: string, fallback: Rgba = WHITE): Rgba {
  const hex = text.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return fallback;
  const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
  const channel = (index: number): number => Number.parseInt(full.slice(index, index + 2), 16) / 255;
  return { red: channel(0), green: channel(2), blue: channel(4), alpha: full.length === 8 ? channel(6) : 1 };
}

/** The same colour for a style, as `rgba(255, 69, 58, 0.5)`: its alpha is multiplied by `opacity`, from 0 to 100. */
export function cssColor(text: string, opacity = 100): string {
  const { red, green, blue, alpha } = parseColor(text);
  const channels = [red, green, blue].map((channel) => Math.round(channel * 255));
  return `rgba(${channels.join(', ')}, ${Math.round(alpha * clamp(opacity, 0, 100)) / 100})`;
}
