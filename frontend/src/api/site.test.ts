import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPublicBrand, siteLogoUrl } from './site';

afterEach(() => vi.unstubAllGlobals());

describe('organizer brand API (AC-PUB-17/18)', () => {
  it('builds a cache-busting logo URL from the version', () => {
    expect(siteLogoUrl('2026-11-25T08:56:35.000Z')).toMatch(/\/public\/site-logo\?v=2026-11-25T08%3A56%3A35.000Z$/);
  });

  it('has no logo URL without a version', () => {
    expect(siteLogoUrl(null)).toBeNull();
    expect(siteLogoUrl(undefined)).toBeNull();
    expect(siteLogoUrl('')).toBeNull();
  });

  it('reads the public brand without credentials and bypasses the HTTP cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ organizerName: 'CSI Ayira', organizerSubtitle: null, logoUpdatedAt: null }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(getPublicBrand()).resolves.toEqual({ organizerName: 'CSI Ayira', organizerSubtitle: null, logoUpdatedAt: null });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/public\/brand$/);
    expect(init).toEqual({ cache: 'no-store' });
  });

  it('fails when the brand cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    await expect(getPublicBrand()).rejects.toThrow();
  });
});
