import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// AC-THM-4: the public site's palette meets WCAG 2.1 AA. Reads the real tokens, so a retune below AA fails CI.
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

function contrast(foreground: string, background: string) {
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe('public site palette contrast (AC-THM-4)', () => {
  it.each([
    ['--ink', '--cream', 'body text on the page background'],
    ['--ink-soft', '--white', 'secondary text on cards'],
    ['--white', '--green-900', 'hero text'],
    ['--white', '--green-950', 'footer text'],
    ['--white', '--green-800', 'text on primary green'],
    ['--green-950', '--gold-400', 'gold button text'],
    ['--ink', '--gold-500', 'dark text on gold highlights'],
    ['--gold-700', '--white', 'gold text (section kickers)'],
    ['--gold-700', '--gold-50', 'gold text on gold tint'],
    ['--crimson-600', '--crimson-50', '"Happening now" chip'],
    ['--white', '--crimson-600', 'winner avatar initials'],
    ['--danger-700', '--danger-50', 'error text'],
  ])('AC-THM-4 %s on %s (%s) meets 4.5:1', (foreground, background) => {
    expect(contrast(resolve(foreground), resolve(background))).toBeGreaterThanOrEqual(4.5);
  });

  it('AC-THM-1 uses the logo colours and no leftover emerald tokens', () => {
    expect(resolve('--green-800')).toBe('#04692f');
    expect(resolve('--gold-500')).toBe('#fdb913');
    expect(resolve('--crimson-600')).toBe('#b81e41');
    expect(css).not.toContain('emerald');
  });

  it('AC-THM-1 keeps every colour literal inside the token block', () => {
    const outside = css.replace(/^:root\s*\{[^}]*\}/m, '');
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? []).toEqual([]);
  });
});
