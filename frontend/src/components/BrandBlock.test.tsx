import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublicBrand, type PublicBrand } from '../api/site';
import BrandBlock from './BrandBlock';

vi.mock('../api/site', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/site')>()),
  getPublicBrand: vi.fn(),
}));

const fullBrand: PublicBrand = { organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese', logoUpdatedAt: '2026-11-25T08:56:35.000Z' };
const emptyBrand: PublicBrand = { organizerName: null, organizerSubtitle: null, logoUpdatedAt: null };

function renderBrand(variant: 'full' | 'compact' = 'full') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}><BrandBlock href="#overview" variant={variant} /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(getPublicBrand).mockReset();
  document.title = 'Lucky Draw | Campaign desk';
  document.getElementById('organizer-favicon')?.remove();
});

describe('brand block (AC-PUB-18, AC-PUB-20)', () => {
  it('AC-PUB-18 shows the logo, name, subtitle and the Lucky Draw label', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue(fullBrand);
    renderBrand();

    const logo = await screen.findByRole('img', { name: 'CSI Ayira logo' });
    expect(logo.getAttribute('src')).toMatch(/\/public\/site-logo\?v=/);
    expect(screen.getByText('CSI Ayira')).toBeInTheDocument();
    expect(screen.getByText('South Kerala Diocese')).toBeInTheDocument();
    expect(screen.getByText('Lucky Draw')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CSI Ayira, South Kerala Diocese, Lucky Draw' })).toHaveAttribute('title', 'CSI Ayira, South Kerala Diocese, Lucky Draw');
  });

  it('AC-PUB-18 keeps the Lucky Draw label on the compact sign-in brand', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue(fullBrand);
    renderBrand('compact');
    expect(await screen.findByText('Lucky Draw')).toBeInTheDocument();
  });

  it('AC-PUB-18 keeps the full text of a 120-character name as the accessible name', async () => {
    const name = 'A'.repeat(120);
    const subtitle = 'B'.repeat(120);
    vi.mocked(getPublicBrand).mockResolvedValue({ organizerName: name, organizerSubtitle: subtitle, logoUpdatedAt: null });
    renderBrand();
    expect(await screen.findByRole('link', { name: `${name}, ${subtitle}, Lucky Draw` })).toBeInTheDocument();
  });

  it('AC-PUB-20 shows the default mark next to the name when there is no logo', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue({ ...fullBrand, logoUpdatedAt: null });
    renderBrand();
    expect(await screen.findByText('CSI Ayira')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('AC-PUB-20 shows "Lucky Draw" and no subtitle line when nothing is set', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue(emptyBrand);
    const { container } = renderBrand();
    await waitFor(() => expect(getPublicBrand).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Lucky Draw' })).toBeInTheDocument();
    expect(screen.getAllByText('Lucky Draw')).toHaveLength(1);
    expect(container.querySelector('.brand-subtitle')).toBeNull();
  });

  it('AC-PUB-20 falls back to "Lucky Draw" when the brand cannot be fetched', async () => {
    vi.mocked(getPublicBrand).mockRejectedValue(new TypeError('Failed to fetch'));
    renderBrand();
    await waitFor(() => expect(getPublicBrand).toHaveBeenCalled());
    expect(screen.getByRole('link', { name: 'Lucky Draw' })).toBeInTheDocument();
    expect(document.title).toBe('Lucky Draw | Campaign desk');
  });

  it('AC-PUB-20 falls back to the default mark when the logo fails to load', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue(fullBrand);
    renderBrand();
    fireEvent.error(await screen.findByRole('img', { name: 'CSI Ayira logo' }));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('CSI Ayira')).toBeInTheDocument();
  });

  it('AC-PUB-19 names "Lucky Draw" in the alt text when no organizer name is set', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue({ ...emptyBrand, logoUpdatedAt: fullBrand.logoUpdatedAt });
    renderBrand();
    expect(await screen.findByRole('img', { name: 'Lucky Draw' })).toBeInTheDocument();
  });
});

describe('page title and favicon (AC-PUB-21)', () => {
  it('AC-PUB-21 uses the organizer name and logo when set', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue(fullBrand);
    renderBrand();
    await waitFor(() => expect(document.title).toBe('CSI Ayira | Lucky Draw'));
    const icon = document.getElementById('organizer-favicon') as HTMLLinkElement;
    expect(icon.rel).toBe('icon');
    expect(icon.href).toMatch(/\/public\/site-logo\?v=/);
  });

  it('AC-PUB-21 goes back to the default title and icon when the brand is cleared', async () => {
    document.title = 'CSI Ayira | Lucky Draw';
    document.head.appendChild(Object.assign(document.createElement('link'), { id: 'organizer-favicon', rel: 'icon', href: 'http://x/logo' }));
    vi.mocked(getPublicBrand).mockResolvedValue(emptyBrand);
    renderBrand();
    await waitFor(() => expect(document.getElementById('organizer-favicon')).toBeNull());
    expect(document.title).not.toContain('CSI Ayira');
  });
});
