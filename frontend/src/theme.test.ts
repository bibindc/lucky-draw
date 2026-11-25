import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AC-THM-4: the palette's text/background pairs meet WCAG 2.1 AA. Reads the real tokens, so a retune below AA fails CI.
const css = readFileSync(join(__dirname, 'styles.css'), 'utf8');
const root = css.match(/^:root\s*\{([^}]*)\}/m)?.[1] ?? '';
const tokens = Object.fromEntries([...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));

function resolve(name: string): string {
  const value = tokens[name];
  if (!value) throw new Error(`Missing token ${name}`);
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  return reference ? resolve(reference[1]) : value;
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(foreground: string, background: string) {
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe('admin palette contrast (AC-THM-4)', () => {
  it.each([
    ['--ink', '--paper', 'body text'],
    ['--paper', '--green-800', 'white text on primary buttons'],
    ['--paper', '--green-700', 'white text on hovered primary buttons'],
    ['--green-800', '--paper', 'links and active navigation'],
    ['--crimson-600', '--paper', 'organizer name'],
    ['--crimson-600', '--crimson-50', 'winner badges and live-draw pills'],
    ['--gold-700', '--paper', 'gold text'],
    ['--ink', '--gold-500', 'dark text on gold highlights'],
    ['--danger-700', '--danger-50', 'error messages'],
    ['--danger-700', '--paper', 'field errors'],
  ])('AC-THM-4 %s on %s (%s) meets 4.5:1', (foreground, background) => {
    expect(contrast(resolve(foreground), resolve(background))).toBeGreaterThanOrEqual(4.5);
  });

  it('AC-THM-1 uses the logo colours as the primary, highlight and accent', () => {
    expect(resolve('--green-800')).toBe('#04692f');
    expect(resolve('--gold-500')).toBe('#fdb913');
    expect(resolve('--crimson-600')).toBe('#b81e41');
  });

  it('AC-THM-3 keeps the danger colour clearly apart from the crimson accent', () => {
    // Different hue families: terracotta leans orange, crimson leans blue-red.
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const h = max === r ? ((g - b) / (max - min)) * 60 : max === g ? (2 + (b - r) / (max - min)) * 60 : (4 + (r - g) / (max - min)) * 60;
      return (h + 360) % 360;
    };
    const gap = Math.abs(hue(resolve('--danger-700')) - hue(resolve('--crimson-600')));
    expect(Math.min(gap, 360 - gap)).toBeGreaterThanOrEqual(20);
  });

  it('AC-THM-2 keeps primary buttons on the leaf green', () => {
    expect(css).toMatch(/\.primary-button \{[^}]*background: var\(--green-800\)/);
    expect(css).toMatch(/\.login-submit \{[^}]*background: var\(--green-800\)/);
  });
});
