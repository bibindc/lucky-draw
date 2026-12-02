import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { brandQueryKey, getPublicBrand, siteLogoUrl } from '../api/site';

export const productName = 'Lucky Draw';

// The defaults from index.html, restored when the brand is cleared (AC-PUB-21).
const defaultTitle = (typeof document === 'undefined' ? '' : document.title) || 'Lucky Draw | Campaign desk';
const brandIconId = 'organizer-favicon';

/** Points the tab title and favicon at the organizer brand, or back at the defaults (AC-PUB-21). */
function applyToDocument(name: string | null, logoUrl: string | null) {
  document.title = name ? `${name} | ${productName}` : defaultTitle;
  const existing = document.getElementById(brandIconId) as HTMLLinkElement | null;
  if (!logoUrl) {
    existing?.remove();
    return;
  }
  const link = existing ?? Object.assign(document.createElement('link'), { id: brandIconId, rel: 'icon' });
  link.href = logoUrl;
  if (!existing) document.head.appendChild(link);
}

/**
 * The organizer brand for the sign-in page and the sidebar (AC-PUB-18). Loading or failing both give
 * empty values, so callers render the default mark and "Lucky Draw" and signing in is never blocked (AC-PUB-20).
 */
export function useBrand() {
  const query = useQuery({ queryKey: brandQueryKey, queryFn: getPublicBrand, staleTime: 5 * 60_000, retry: false });
  const name = query.data?.organizerName ?? null;
  const subtitle = query.data?.organizerSubtitle ?? null;
  const logoUrl = siteLogoUrl(query.data?.logoUpdatedAt);

  useEffect(() => {
    if (query.isSuccess) applyToDocument(name, logoUrl);
  }, [query.isSuccess, name, logoUrl]);

  return { name, subtitle, logoUrl };
}
