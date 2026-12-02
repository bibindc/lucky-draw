import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SiteSettingsPage from './SiteSettingsPage';
import { CampaignApiError, listCampaigns } from '../../api/campaigns';
import { brandQueryKey, getSiteSettings, removeSiteLogo, saveSiteSettings, uploadSiteLogo } from '../../api/site';

vi.mock('../../api/campaigns', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/campaigns')>()),
  listCampaigns: vi.fn(),
}));
vi.mock('../../api/site', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/site')>()),
  getSiteSettings: vi.fn(),
  saveSiteSettings: vi.fn(),
  uploadSiteLogo: vi.fn(),
  removeSiteLogo: vi.fn(),
}));

const empty = { featuredCampaignId: null, organizerName: null, organizerSubtitle: null, contactPhone: null, whatsappNumber: null, contactEmail: null, joinNote: null, schemeRules: [] as string[], committeeMembers: [] as { role: string; name: string; phone: string }[], logoUpdatedAt: null, updatedAt: null };
const logoVersion = '2026-11-25T08:56:35.000Z';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  render(<QueryClientProvider client={queryClient}><SiteSettingsPage /></QueryClientProvider>);
  return { invalidate };
}

const brandInvalidated = (invalidate: ReturnType<typeof renderPage>['invalidate']) =>
  invalidate.mock.calls.some(([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(brandQueryKey));

describe('public website settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCampaigns).mockResolvedValue([
      { id: 'diwali', name: 'Diwali Circle', durationMonths: 3, drawCount: 3, totalAmountPaise: 90_000, perDrawAmountPaise: 30_000, status: 'ACTIVE' },
    ]);
    vi.mocked(getSiteSettings).mockResolvedValue(empty);
  });

  it('AC-PUB-1 features a campaign and saves contact details', async () => {
    vi.mocked(saveSiteSettings).mockImplementation(async (input) => ({ ...input, contactPhone: '+919876543210', logoUpdatedAt: null, updatedAt: '2026-10-06T10:00:00.000Z' }));
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('No campaign is featured')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open public website/ })).toHaveAttribute('target', '_blank');
    await user.selectOptions(screen.getByLabelText('Featured campaign'), 'diwali');
    expect(screen.getByText('Diwali Circle', { selector: 'strong' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Organiser name'), 'Lakshmi Chits');
    await user.type(screen.getByLabelText('Phone'), '+91 98765 43210');
    await user.type(screen.getByLabelText('How to join'), 'Call us.');
    expect(screen.getByText('8/600')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(saveSiteSettings).toHaveBeenCalledWith({
      featuredCampaignId: 'diwali', organizerName: 'Lakshmi Chits', organizerSubtitle: null, contactPhone: '+91 98765 43210', whatsappNumber: null, contactEmail: null, joinNote: 'Call us.', schemeRules: [], committeeMembers: [],
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved. The public website shows the change within a minute.');
    expect(screen.getByLabelText('Phone')).toHaveValue('+919876543210');
  });

  it('shows field messages from the server', async () => {
    vi.mocked(saveSiteSettings).mockRejectedValue(new CampaignApiError('Public website settings are invalid.', [
      { path: ['contactEmail'], message: 'Enter a valid email address.' },
    ], 400));
    const user = userEvent.setup();
    renderPage();

    // Passes the browser's email check but not the server's.
    await user.type(await screen.findByLabelText('Email'), 'a@b');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Public website settings are invalid.');
  });

  it('AC-PUB-15/18 saves the organiser subtitle and refreshes the brand', async () => {
    vi.mocked(saveSiteSettings).mockImplementation(async (input) => ({ ...input, logoUpdatedAt: null, updatedAt: '2026-11-25T10:00:00.000Z' }));
    const user = userEvent.setup();
    const { invalidate } = renderPage();

    await user.type(await screen.findByLabelText('Organiser name'), 'CSI Ayira');
    await user.type(screen.getByLabelText('Organiser subtitle'), 'South Kerala Diocese');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(saveSiteSettings).toHaveBeenCalledWith(expect.objectContaining({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese' }));
    await screen.findByRole('status');
    expect(brandInvalidated(invalidate)).toBe(true);
  });

  it('AC-PUB-15 shows a server error on the subtitle', async () => {
    vi.mocked(saveSiteSettings).mockRejectedValue(new CampaignApiError('Public website settings are invalid.', [
      { path: ['organizerSubtitle'], message: 'Use at most 120 characters.' },
    ], 400));
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText('Organiser subtitle'), 'South Kerala Diocese');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Use at most 120 characters.')).toBeInTheDocument();
    expect(screen.getByLabelText('Organiser subtitle')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('rules and committee editors (AC-PUB-24)', () => {
  const convener = { role: 'Convener', name: 'Liju S. Raj', phone: '9497875494' };
  const accountant = { role: 'Accountant', name: 'Shijin R.', phone: '8281479919' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCampaigns).mockResolvedValue([]);
    vi.mocked(saveSiteSettings).mockImplementation(async (input) => ({ ...input, logoUpdatedAt: null, updatedAt: '2026-12-01T10:00:00.000Z' }));
  });

  it('AC-PUB-24 adds, reorders and removes rows, then saves them in one request', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue({ ...empty, organizerName: 'CSI Ayira', contactPhone: '9497875494', committeeMembers: [convener, accountant] });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Add rule' }));
    await user.type(screen.getByLabelText('Rule 1'), 'Pay before 4:00 PM.');
    expect(screen.getByText('19/400')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add rule' }));
    await user.type(screen.getByLabelText('Rule 2'), 'The committee decides.');
    await user.click(screen.getByRole('button', { name: 'Move rule 2 up' }));
    expect(screen.getByLabelText('Rule 1')).toHaveValue('The committee decides.');
    expect(screen.getByRole('button', { name: 'Move rule 1 up' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Remove member 1' }));
    expect(screen.getByLabelText('Member 1 name')).toHaveValue('Shijin R.');
    await user.click(screen.getByRole('button', { name: 'Add member' }));
    await user.type(screen.getByLabelText('Member 2 role'), 'Secretary');
    await user.type(screen.getByLabelText('Member 2 name'), 'Shibu N. S.');
    await user.type(screen.getByLabelText('Member 2 phone'), '94472 42632');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(saveSiteSettings).toHaveBeenCalledTimes(1);
    expect(saveSiteSettings).toHaveBeenCalledWith(expect.objectContaining({
      organizerName: 'CSI Ayira',
      contactPhone: '9497875494',
      schemeRules: ['The committee decides.', 'Pay before 4:00 PM.'],
      committeeMembers: [accountant, { role: 'Secretary', name: 'Shibu N. S.', phone: '94472 42632' }],
    }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
  });

  it('AC-PUB-24 disables adding at the limits', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue({ ...empty, schemeRules: Array.from({ length: 20 }, (_, i) => `Rule ${i}`), committeeMembers: Array(12).fill(convener) });
    renderPage();
    expect(await screen.findByRole('button', { name: 'Add rule' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add member' })).toBeDisabled();
  });

  it('AC-PUB-24 shows a server error on the right row and keeps unsaved edits', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue({ ...empty, schemeRules: ['Rule one'], committeeMembers: [convener, accountant] });
    vi.mocked(saveSiteSettings).mockRejectedValue(new CampaignApiError('Public website settings are invalid.', [
      { path: ['committeeMembers', 1, 'phone'], message: 'Enter 7 to 15 digits, optionally starting with +.' },
    ], 400));
    const user = userEvent.setup();
    renderPage();

    const phone = await screen.findByLabelText('Member 2 phone');
    await user.clear(phone);
    await user.type(phone, '12ab');
    await user.type(screen.getByLabelText('Rule 1'), ' edited');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));

    expect(await screen.findByText('Enter 7 to 15 digits, optionally starting with +.')).toBeInTheDocument();
    expect(screen.getByLabelText('Member 2 phone')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Member 1 phone')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByLabelText('Member 2 phone')).toHaveValue('12ab');
    expect(screen.getByLabelText('Rule 1')).toHaveValue('Rule one edited');
  });
});

describe('organizer logo (AC-PUB-16)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCampaigns).mockResolvedValue([]);
    vi.mocked(getSiteSettings).mockResolvedValue({ ...empty, organizerName: 'CSI Ayira' });
  });

  it('AC-PUB-16 uploads a logo right away, shows it and refreshes the brand', async () => {
    vi.mocked(uploadSiteLogo).mockResolvedValue({ ...empty, organizerName: 'CSI Ayira', logoUpdatedAt: logoVersion });
    const user = userEvent.setup();
    const { invalidate } = renderPage();

    expect(await screen.findByText('No logo')).toBeInTheDocument();
    const file = new File([new Uint8Array(64)], 'logo.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Organizer logo'), file);

    expect(uploadSiteLogo).toHaveBeenCalledWith(file, expect.anything());
    expect(await screen.findByRole('img', { name: 'CSI Ayira logo' })).toHaveAttribute('src', expect.stringContaining('/public/site-logo?v='));
    expect(screen.getByText('Replace logo')).toBeInTheDocument();
    expect(saveSiteSettings).not.toHaveBeenCalled();
    await waitFor(() => expect(brandInvalidated(invalidate)).toBe(true));
  });

  it('AC-PUB-16 rejects the wrong type or a file over 2 MB before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderPage();

    await user.upload(await screen.findByLabelText('Organizer logo'), new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a JPG, PNG or WebP image.');
    await user.upload(screen.getByLabelText('Organizer logo'), new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Images can be at most 2 MB.');
    expect(uploadSiteLogo).not.toHaveBeenCalled();
  });

  it('AC-PUB-16 shows the server message when the file is not really an image', async () => {
    vi.mocked(uploadSiteLogo).mockRejectedValue(new CampaignApiError('Upload a JPG, PNG or WebP image.', undefined, 415));
    const user = userEvent.setup();
    renderPage();

    await user.upload(await screen.findByLabelText('Organizer logo'), new File(['not an image'], 'logo.png', { type: 'image/png' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload a JPG, PNG or WebP image.');
    expect(screen.getByText('No logo')).toBeInTheDocument();
  });

  it('AC-PUB-16 removes the logo and goes back to "No logo"', async () => {
    vi.mocked(getSiteSettings).mockResolvedValue({ ...empty, organizerName: 'CSI Ayira', logoUpdatedAt: logoVersion });
    vi.mocked(removeSiteLogo).mockResolvedValue({ ...empty, organizerName: 'CSI Ayira' });
    const user = userEvent.setup();
    const { invalidate } = renderPage();

    expect(await screen.findByRole('img', { name: 'CSI Ayira logo' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(await screen.findByText('No logo')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'CSI Ayira logo' })).not.toBeInTheDocument();
    await waitFor(() => expect(brandInvalidated(invalidate)).toBe(true));
  });
});
