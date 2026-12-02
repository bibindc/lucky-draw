import { CampaignApiError } from './campaigns';

export type CommitteeMember = { role: string; name: string; phone: string };

/** Limits mirrored from the backend validator (AC-PUB-22, AC-PUB-23). */
export const maxRules = 20;
export const maxRuleLength = 400;
export const maxCommitteeMembers = 12;

export type SiteSettings = {
  featuredCampaignId: string | null;
  organizerName: string | null;
  organizerSubtitle: string | null;
  contactPhone: string | null;
  whatsappNumber: string | null;
  contactEmail: string | null;
  joinNote: string | null;
  /** Ordered scheme rules shown on the public site (AC-PUB-22). */
  schemeRules: string[];
  /** Ordered committee contacts shown on the public site (AC-PUB-23). */
  committeeMembers: CommitteeMember[];
  /** Logo version (AC-PUB-16); null when no logo is stored. Read-only: set by uploading or removing the logo. */
  logoUpdatedAt: string | null;
  updatedAt: string | null;
};

export type SiteSettingsInput = Omit<SiteSettings, 'updatedAt' | 'logoUpdatedAt'>;

/** The organizer identity anyone may read (AC-PUB-17). */
export type PublicBrand = {
  organizerName: string | null;
  organizerSubtitle: string | null;
  logoUpdatedAt: string | null;
};

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';
/** Where the public website runs (07-public-website.md §7). */
export const publicSiteUrl = import.meta.env.VITE_SITE_URL ?? 'http://localhost:5180';

async function request<T>(init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}/site-settings`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const body = (await response.json().catch(() => null)) as (T & { error?: { message?: string; details?: unknown } }) | null;
  if (!response.ok) {
    throw new CampaignApiError(body?.error?.message ?? 'The public website settings request could not be completed.', body?.error?.details, response.status);
  }
  return body as T;
}

export async function getSiteSettings() {
  return (await request<{ settings: SiteSettings }>()).settings;
}

export async function saveSiteSettings(input: SiteSettingsInput) {
  return (await request<{ settings: SiteSettings }>({ method: 'PUT', body: JSON.stringify(input) })).settings;
}

export const brandQueryKey = ['brand'] as const;

/** AC-PUB-17/18: public, so it works on the sign-in page and for agents. Never served from the HTTP cache, so a save shows at once. */
export async function getPublicBrand(): Promise<PublicBrand> {
  const response = await fetch(`${apiBaseUrl}/public/brand`, { cache: 'no-store' });
  if (!response.ok) throw new Error('The organizer brand could not be loaded.');
  return (await response.json()) as PublicBrand;
}

/** Public logo URL that changes whenever the logo does, so caches never serve a stale copy. */
export function siteLogoUrl(version: string | null | undefined): string | null {
  return version ? `${apiBaseUrl}/public/site-logo?v=${encodeURIComponent(version)}` : null;
}

async function logoRequest(init: RequestInit, fallback: string): Promise<SiteSettings> {
  const response = await fetch(`${apiBaseUrl}/site-settings/logo`, { ...init, credentials: 'include' });
  const body = (await response.json().catch(() => null)) as { settings?: SiteSettings; error?: { message?: string } } | null;
  if (!response.ok || !body?.settings) throw new CampaignApiError(body?.error?.message ?? fallback, undefined, response.status);
  return body.settings;
}

/** AC-PUB-16: the raw file is the request body, as for prize images. */
export function uploadSiteLogo(file: File) {
  return logoRequest({ method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file }, 'The logo could not be uploaded.');
}

export function removeSiteLogo() {
  return logoRequest({ method: 'DELETE' }, 'The logo could not be removed.');
}
