import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getPublicBrand } from '../../api/site';
import LoginPage from './LoginPage';

vi.mock('../../api/site', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/site')>()),
  getPublicBrand: vi.fn(),
}));

describe('sign-in page brand (AC-PUB-18)', () => {
  it('AC-PUB-18 shows the organizer brand before anyone signs in, in both layouts', async () => {
    vi.mocked(getPublicBrand).mockResolvedValue({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese', logoUpdatedAt: '2026-11-25T08:56:35.000Z' });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><LoginPage /></QueryClientProvider>);

    // Desktop aside and the mobile header each carry the brand; CSS shows one of them per layout.
    expect(await screen.findAllByRole('img', { name: 'CSI Ayira logo' })).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'CSI Ayira, South Kerala Diocese, Lucky Draw' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /sign in/i })).toBeEnabled();
  });

  it('AC-PUB-20 still lets people sign in when the brand cannot be loaded', async () => {
    vi.mocked(getPublicBrand).mockRejectedValue(new TypeError('Failed to fetch'));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><LoginPage /></QueryClientProvider>);

    expect(await screen.findAllByRole('link', { name: 'Lucky Draw' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /sign in/i })).toBeEnabled();
  });
});
