import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CampaignsPage from './CampaignsPage';
import { CampaignApiError, getCampaign, listCampaigns, patchCampaign, patchDraw, type Campaign } from '../../api/campaigns';

vi.mock('../../api/campaigns', () => ({
  CampaignApiError: class CampaignApiError extends Error {
    details: unknown;
    constructor(message: string, details?: unknown) {
      super(message);
      this.details = details;
    }
  },
  createCampaign: vi.fn(),
  getCampaign: vi.fn(),
  listCampaigns: vi.fn(),
  patchCampaign: vi.fn(),
  patchDraw: vi.fn(),
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <CampaignsPage />
    </QueryClientProvider>,
  );
}

describe('campaign management screen', () => {
  beforeEach(() => vi.clearAllMocks());

  it('offers campaign creation when the list is empty', async () => {
    vi.mocked(listCampaigns).mockResolvedValue([]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'No campaigns yet' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create campaign' }));

    expect(screen.getByRole('heading', { name: 'New campaign' })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Date and time')).toHaveLength(10);
  });

  it('spreads the draw schedule evenly across the duration from the first draw (AC-CAM-9)', async () => {
    vi.mocked(listCampaigns).mockResolvedValue([]);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Create campaign' }));

    const dates = () => screen.getAllByLabelText('Date and time').map((input) => (input as HTMLInputElement).value);
    await user.clear(screen.getByLabelText('First draw'));
    await user.type(screen.getByLabelText('First draw'), '2027-01-15T18:30');
    await user.clear(screen.getByLabelText('Number of draws'));
    await user.type(screen.getByLabelText('Number of draws'), '5');

    expect(dates()).toEqual(['2027-01-15T18:30', '2027-02-15T18:30', '2027-03-15T18:30', '2027-04-15T18:30', '2027-05-15T18:30']);

    await user.clear(screen.getAllByLabelText('Prizes')[1]);
    await user.type(screen.getAllByLabelText('Prizes')[1], '8');
    await user.clear(screen.getByLabelText('Duration (months)'));
    await user.type(screen.getByLabelText('Duration (months)'), '10');

    expect(dates()).toEqual(['2027-01-15T18:30', '2027-03-15T18:30', '2027-05-15T18:30', '2027-07-15T18:30', '2027-09-15T18:30']);
    expect(screen.getAllByLabelText('Prizes')[1]).toHaveValue(8);
  });

  it('edits a scheduled draw date and prize count', async () => {
    const draw = {
      id: 'draw-id',
      drawNumber: 1,
      scheduledAt: '2026-10-20T13:00:00.000Z',
      prizeCount: 3,
      status: 'SCHEDULED' as const,
    };
    vi.mocked(listCampaigns).mockResolvedValue([{
      id: 'campaign-id',
      name: 'Autumn Circle',
      durationMonths: 5,
      drawCount: 1,
      totalAmountPaise: 30_000,
      perDrawAmountPaise: 30_000,
      status: 'ACTIVE',
    }]);
    vi.mocked(getCampaign).mockResolvedValue({
      id: 'campaign-id',
      name: 'Autumn Circle',
      durationMonths: 5,
      drawCount: 1,
      totalAmountPaise: 30_000,
      perDrawAmountPaise: 30_000,
      status: 'ACTIVE',
      draws: [draw],
    });
    vi.mocked(patchDraw).mockResolvedValue({
      ...draw,
      scheduledAt: '2026-10-21T13:45:00.000Z',
      prizeCount: 4,
    });

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'View Autumn Circle' }));
    await user.click(await screen.findByRole('button', { name: 'Edit draw 1' }));

    expect(screen.getByLabelText('Draw date and time')).toHaveValue('2026-10-20T18:30');
    expect(screen.getByLabelText('Prize count')).toHaveValue(3);
    await user.clear(screen.getByLabelText('Draw date and time'));
    await user.type(screen.getByLabelText('Draw date and time'), '2026-10-21T19:15');
    await user.clear(screen.getByLabelText('Prize count'));
    await user.type(screen.getByLabelText('Prize count'), '4');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(patchDraw).toHaveBeenCalledWith('draw-id', {
      scheduledAt: '2026-10-21T13:45:00.000Z',
      prizeCount: 4,
    });
  });
});

describe('edit campaign dialog (AC-CAM-16)', () => {
  beforeEach(() => vi.clearAllMocks());

  // Five monthly draws at 18:30 IST from 15 Jan 2027, ₹300 each.
  function campaignWith(overrides: Partial<Campaign> = {}): Campaign {
    return {
      id: 'campaign-id',
      name: 'Autumn Circle',
      durationMonths: 5,
      drawCount: 5,
      totalAmountPaise: 150_000,
      perDrawAmountPaise: 30_000,
      status: 'ACTIVE',
      draws: [0, 1, 2, 3, 4].map((index) => ({
        id: `draw-${index + 1}`,
        drawNumber: index + 1,
        scheduledAt: new Date(Date.UTC(2027, index, 15, 13, 0)).toISOString(),
        prizeCount: 3,
        status: 'SCHEDULED' as const,
      })),
      structureLock: { locked: false, reasons: [] },
      ...overrides,
    };
  }

  async function openEditor(campaign: Campaign) {
    vi.mocked(listCampaigns).mockResolvedValue([campaign]);
    vi.mocked(getCampaign).mockResolvedValue(campaign);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'View Autumn Circle' }));
    await user.click(await screen.findByRole('button', { name: 'Edit campaign' }));
    return user;
  }

  it('opens prefilled and discards edits on cancel', async () => {
    const user = await openEditor(campaignWith());

    expect(screen.getByLabelText('Campaign name')).toHaveValue('Autumn Circle');
    expect(screen.getByLabelText('Per-draw amount (₹)')).toHaveValue(300);
    await user.clear(screen.getByLabelText('Campaign name'));
    await user.type(screen.getByLabelText('Campaign name'), 'Typo');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(patchCampaign).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Edit campaign' }));
    expect(screen.getByLabelText('Campaign name')).toHaveValue('Autumn Circle');
  });

  it('shows draw count and amounts read-only with the lock reason, and saves only name and duration', async () => {
    vi.mocked(patchCampaign).mockResolvedValue(campaignWith({ name: 'Diwali Circle' }));
    const user = await openEditor(campaignWith({ structureLock: { locked: true, reasons: ['PAYMENTS_EXIST'] } }));

    expect(screen.getByText(/locked because payments have been recorded/)).toBeInTheDocument();
    expect(screen.getByLabelText('Number of draws')).toBeDisabled();
    expect(screen.getByLabelText('Total amount (₹)')).toBeDisabled();
    expect(screen.getByLabelText('Per-draw amount (₹)')).toBeDisabled();
    expect(screen.getByLabelText('Campaign name')).toBeEnabled();
    expect(screen.getByLabelText('Duration (months)')).toBeEnabled();

    await user.clear(screen.getByLabelText('Campaign name'));
    await user.type(screen.getByLabelText('Campaign name'), 'Diwali Circle');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(patchCampaign).toHaveBeenCalledWith('campaign-id', { name: 'Diwali Circle', durationMonths: 5 });
  });

  it('proposes an even schedule when the draw count changes, keeping prize counts', async () => {
    vi.mocked(patchCampaign).mockResolvedValue(campaignWith());
    const user = await openEditor(campaignWith());

    expect(screen.queryByLabelText('Draw 1 date and time')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Number of draws'));
    await user.type(screen.getByLabelText('Number of draws'), '10');

    const dates = Array.from({ length: 10 }, (_, index) => (screen.getByLabelText(`Draw ${index + 1} date and time`) as HTMLInputElement).value);
    expect(dates[0]).toBe('2027-01-15T18:30');
    expect(dates[2]).toBe('2027-02-15T18:30');
    expect(new Set(dates).size).toBe(10);
    expect(screen.getByLabelText('Draw 1 prizes')).toHaveValue(3);
    expect(screen.getByLabelText('Draw 10 prizes')).toHaveValue(3);

    await user.clear(screen.getByLabelText('Total amount (₹)'));
    await user.type(screen.getByLabelText('Total amount (₹)'), '3000');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    const [, changes] = vi.mocked(patchCampaign).mock.calls[0];
    expect(changes).toEqual(expect.objectContaining({ drawCount: 10, totalAmountPaise: 300_000, perDrawAmountPaise: 30_000 }));
    expect(changes.draws).toHaveLength(10);
    expect(changes.draws?.[0]).toEqual({ scheduledAt: '2027-01-15T13:00:00.000Z', prizeCount: 3 });
  });

  it('keeps entered values and shows server field errors beside their fields', async () => {
    vi.mocked(patchCampaign).mockRejectedValue(new CampaignApiError('Campaign configuration is invalid.', [
      { path: ['durationMonths'], message: 'Every existing draw must fall within the duration from the first draw.' },
    ]));
    const user = await openEditor(campaignWith());

    await user.clear(screen.getByLabelText('Duration (months)'));
    await user.type(screen.getByLabelText('Duration (months)'), '2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Every existing draw must fall within the duration from the first draw.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Duration (months)')).toHaveValue(2);
  });
});
