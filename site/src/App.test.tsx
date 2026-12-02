import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { PublicSite } from './api';
import Countdown from './components/Countdown';
import { compactRupees, initials, rankLabel, timeUntil, whatsappLink } from './format';

const day = 86_400_000;
// Half an hour of slack keeps "3 days, 4 hours" stable however long the test takes.
const future = new Date(Date.now() + 3 * day + 4.5 * 3_600_000).toISOString();
const past = new Date(Date.now() - 30 * day).toISOString();

function makeSite(overrides: Partial<PublicSite> = {}): PublicSite {
  return {
    contact: { organizerName: 'Lakshmi Chits', organizerSubtitle: null, logoUpdatedAt: null, contactPhone: '+919876543210', whatsappNumber: '+91 98765 43210', contactEmail: 'hello@lakshmi.example', joinNote: 'Call us to join.' },
    committee: [],
    rules: [],
    campaign: { name: 'Diwali Circle', status: 'ACTIVE', durationMonths: 3, drawCount: 3, perDrawAmountPaise: 30_000, totalAmountPaise: 90_000 },
    stats: { members: 120, drawsCompleted: 1, totalDraws: 3, winners: 2, prizeUnits: 5, prizeValuePaise: 1_250_000_00 },
    draws: [
      { id: 'd1', drawNumber: 1, scheduledAt: past, status: 'COMPLETED', prizeCount: 2, roundsCompleted: 2, totalRounds: 2, prizes: [
        { id: 'gold', name: 'Gold coin', description: null, rank: 1, valuePaise: 500_000, quantity: 1, imageUpdatedAt: '2026-10-01T00:00:00.000Z' },
      ] },
      { id: 'd2', drawNumber: 2, scheduledAt: future, status: 'UPCOMING', prizeCount: 2, roundsCompleted: 0, totalRounds: null, prizes: [
        { id: 'scooter', name: 'Electric scooter', description: 'With helmet', rank: 1, valuePaise: 9_000_000, quantity: 1, imageUpdatedAt: null },
        { id: 'phone', name: 'Smartphone', description: null, rank: 2, valuePaise: null, quantity: 2, imageUpdatedAt: null },
      ] },
    ],
    nextDraw: { id: 'd2', drawNumber: 2, scheduledAt: future, status: 'UPCOMING', prizeCount: 2, roundsCompleted: 0, totalRounds: null },
    complimentaryOptions: [{ id: 'dinner', name: 'Dinner set', description: '24 pieces', valuePaise: null, imageUpdatedAt: null }],
    recentWinners: [
      { id: 'w2', round: 2, name: 'Asha R.', participantNumber: 1001, prize: { name: 'Gold coin', rank: 1 }, drawNumber: 1, drawnAt: past },
      { id: 'w1', round: 1, name: 'Bala', participantNumber: 1002, prize: { name: 'Silver coin', rank: 2 }, drawNumber: 1, drawnAt: past },
    ],
    pastResults: [{ drawNumber: 1, scheduledAt: past, heldAt: past, winners: [
      { id: 'w1', round: 1, name: 'Bala', participantNumber: 1002, prize: { name: 'Silver coin', rank: 2 }, drawNumber: 1, drawnAt: past },
      { id: 'w2', round: 2, name: 'Asha R.', participantNumber: 1001, prize: { name: 'Gold coin', rank: 1 }, drawNumber: 1, drawnAt: past },
    ] }],
    ...overrides,
  };
}

const fetchMock = vi.fn();
const respond = (body: unknown, ok = true) => fetchMock.mockResolvedValueOnce({ ok, status: ok ? 200 : 500, json: async () => body });

function renderSite() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}><App /></QueryClientProvider>);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('public website', () => {
  it('AC-PUB-3..8, 11, 12 shows the featured campaign end to end', async () => {
    respond(makeSite());
    const user = userEvent.setup();
    renderSite();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Your chance to win big, every draw.');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/public\/site$/));
    expect(screen.getByText('Diwali Circle', { selector: '.hero-kicker' })).toBeInTheDocument();
    expect(screen.getByText('Lakshmi Chits', { selector: '.hero-organizer-copy strong' })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAccessibleName(/^3 days, 4 hours and \d+ minutes to go$/);
    expect(screen.getByText(/NEXT DRAW · 02/)).toBeInTheDocument();
    expect(screen.getByText('DRAW 02 · 1ST PRIZE')).toBeInTheDocument();

    const figures = within(screen.getByRole('region', { name: 'Lucky draw in numbers' }));
    expect(figures.getByText('120')).toBeInTheDocument();
    expect(figures.getByText('1 / 3')).toBeInTheDocument();
    expect(figures.getByText('₹12.5 L')).toBeInTheDocument();

    const calendar = within(screen.getByRole('region', { name: 'Draw calendar' }));
    expect(calendar.getByText('Completed')).toBeInTheDocument();
    expect(calendar.getByText('Upcoming')).toBeInTheDocument();

    // Prizes open on the next draw; the tabs switch draws.
    const prizes = within(screen.getByRole('region', { name: 'What you can win' }));
    expect(prizes.getByRole('button', { name: /Draw 02/ })).toHaveAttribute('aria-pressed', 'true');
    expect(prizes.getByText('Electric scooter')).toBeInTheDocument();
    expect(prizes.getByText('× 2')).toBeInTheDocument();
    await user.click(prizes.getByRole('button', { name: /Draw 01/ }));
    expect(prizes.getByRole('img', { name: 'Gold coin' })).toHaveAttribute('src', expect.stringContaining('/public/prizes/gold/image?v='));
    expect(prizes.queryByText('Electric scooter')).not.toBeInTheDocument();

    expect(within(screen.getByRole('region', { name: 'Complimentary gifts' })).getByText('Dinner set')).toBeInTheDocument();
    const winners = within(screen.getByRole('region', { name: 'Recent winners' })).getAllByRole('listitem');
    expect(winners[0]).toHaveTextContent('Asha R.Serial #1001Gold coin');

    const results = within(screen.getByRole('region', { name: 'Past draw results' }));
    // AC-DMV-3: past results never name the draw type.
    expect(results.queryByText(/Manual draw|Automatic draw/)).not.toBeInTheDocument();
    expect(results.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['01Bala#1002Silver coin 2nd prize', '02Asha R.#1001Gold coin 1st prize']);

    const how = within(screen.getByRole('region', { name: 'Simple, fair and transparent' }));
    expect(how.getByText('Pay ₹300 per draw')).toBeInTheDocument();
    expect(how.getByText('3 draws over 3 months — ₹900 in all.')).toBeInTheDocument();

    const contact = within(screen.getByRole('region', { name: 'Ready to be our next winner?' }));
    expect(contact.getByText('Call us to join.')).toBeInTheDocument();
    expect(contact.getByRole('link', { name: /Call us/ })).toHaveAttribute('href', 'tel:+919876543210');
    expect(contact.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/919876543210');
    expect(contact.getByRole('link', { name: /Email us/ })).toHaveAttribute('href', 'mailto:hello@lakshmi.example');
    expect(screen.getByRole('link', { name: 'Join now' })).toHaveAttribute('href', '#contact');
  });

  it('P1 shows a coming-soon page with contact details when nothing is featured', async () => {
    respond(makeSite({ campaign: null, stats: null, draws: [], nextDraw: null, complimentaryOptions: [], recentWinners: [], pastResults: [], contact: { organizerName: null, organizerSubtitle: null, logoUpdatedAt: null, contactPhone: '+919876543210', whatsappNumber: null, contactEmail: null, joinNote: null } }));
    renderSite();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Our next lucky draw is coming soon');
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'What you can win' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Call us/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  it('AC-PUB-6 never spotlights a prize that was already drawn', async () => {
    const site = makeSite();
    // The next draw has no prizes yet; only draw 01 (completed) has one.
    site.draws[1].prizes = [];
    respond(site);
    renderSite();

    expect(await screen.findByText('LATEST WINNER')).toBeInTheDocument();
    expect(screen.getByText('Asha R. · #1001')).toBeInTheDocument();
    expect(screen.queryByText(/DRAW 02 · 1ST PRIZE/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'What you can win' })).getByText('Gold coin')).toBeInTheDocument();
  });

  it('AC-PUB-12 hides the contact section when nothing is set', async () => {
    respond(makeSite({ contact: { organizerName: null, organizerSubtitle: null, logoUpdatedAt: null, contactPhone: null, whatsappNumber: null, contactEmail: null, joinNote: null } }));
    renderSite();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: 'Ready to be our next winner?' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Join now' })).not.toBeInTheDocument();
  });

  it('AC-PUB-5 shows a draw in progress, results coming soon, or all draws done', async () => {
    respond(makeSite({ nextDraw: { id: 'd2', drawNumber: 2, scheduledAt: past, status: 'IN_PROGRESS', prizeCount: 3, roundsCompleted: 1, totalRounds: 3 } }));
    renderSite();
    expect(await screen.findByText('Draw 02 is happening now')).toBeInTheDocument();
    expect(screen.getByText('1 of 3 winners drawn so far')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('AC-PUB-5 says results are coming once the time has passed, and thanks everyone at the end', async () => {
    respond(makeSite({ nextDraw: { id: 'd2', drawNumber: 2, scheduledAt: past, status: 'RESULTS_SOON', prizeCount: 2, roundsCompleted: 0, totalRounds: null } }));
    renderSite();
    expect(await screen.findByText('Draw 02 results coming soon')).toBeInTheDocument();
  });

  it('AC-PUB-5 thanks everyone once every draw is completed', async () => {
    respond(makeSite({ nextDraw: null }));
    renderSite();
    expect(await screen.findByText('All draws completed — thank you!')).toBeInTheDocument();
  });

  it('AC-PUB-14 offers a retry instead of a blank page when the API is down', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    respond(makeSite());
    const user = userEvent.setup();
    renderSite();

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load the latest draw details');
    await user.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByText(/Your chance to/)).toBeInTheDocument();
  });

  it('opens and closes the menu on small screens', async () => {
    respond(makeSite());
    const user = userEvent.setup();
    renderSite();

    const toggle = await screen.findByRole('button', { name: 'Open menu' });
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name: 'Prizes' }));
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('countdown', () => {
  afterEach(() => vi.useRealTimers());

  it('AC-PUB-13 ticks down and asks for fresh data once it reaches zero', async () => {
    vi.useFakeTimers();
    const onElapsed = vi.fn();
    render(<Countdown onElapsed={onElapsed} target={new Date(Date.now() + 2_500).toISOString()} />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('0 days, 0 hours and 0 minutes to go');
    expect(screen.getByText('02')).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(3_000); });
    expect(onElapsed).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText('00')).toHaveLength(3);
    await act(async () => { vi.advanceTimersByTime(5_000); });
    expect(onElapsed).toHaveBeenCalledTimes(1);
  });
});

describe('formatting', () => {
  it('formats figures, ranks, initials and WhatsApp links', () => {
    expect(timeUntil(1_000 + 90_061_000, 1_000)).toEqual({ done: false, days: 1, hours: 1, minutes: 1, seconds: 1 });
    expect(timeUntil(0, 5_000).done).toBe(true);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(rankLabel)).toEqual(['1st prize', '2nd prize', '3rd prize', '4th prize', '11th prize', '12th prize', '13th prize', '21st prize', '22nd prize']);
    expect(compactRupees(1_250_000_00)).toBe('₹12.5 L');
    expect(compactRupees(2_00_00_000_00)).toBe('₹2 Cr');
    expect(compactRupees(50_000_00)).toBe('₹50,000');
    expect(initials('Asha R.')).toBe('AR');
    expect(initials('Bala')).toBe('B');
    expect(whatsappLink('+91 98765-43210')).toBe('https://wa.me/919876543210');
  });
});

describe('organizer brand (AC-PUB-19..21)', () => {
  const logoVersion = '2026-11-25T08:56:35.000Z';
  const branded = { organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese', logoUpdatedAt: logoVersion, contactPhone: '+919876543210', whatsappNumber: null, contactEmail: null, joinNote: null };

  beforeEach(() => {
    document.title = 'Lucky Draw | Prizes, draws and winners';
    document.head.querySelector('link[rel="icon"]')?.remove();
    document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }));
  });

  it('AC-PUB-19 shows the logo with the name in the header, hero and footer', async () => {
    respond(makeSite({ contact: branded }));
    renderSite();

    await screen.findByRole('heading', { level: 1 });
    const logos = screen.getAllByRole('img', { name: 'CSI Ayira logo' });
    expect(logos).toHaveLength(3);
    for (const logo of logos) expect(logo.getAttribute('src')).toMatch(/\/public\/site-logo\?v=2026-11-25T08%3A56%3A35.000Z$/);
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'CSI Ayira' })).toBeInTheDocument();
    expect(screen.getByText('South Kerala Diocese', { selector: '.hero-organizer-copy span' })).toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).getByText(/CSI Ayira/, { selector: '.footer-brand' })).toBeInTheDocument();
  });

  it('AC-PUB-19 keeps the brand on the coming-soon page', async () => {
    respond(makeSite({ campaign: null, stats: null, draws: [], nextDraw: null, complimentaryOptions: [], recentWinners: [], pastResults: [], contact: branded }));
    renderSite();

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Our next lucky draw is coming soon');
    expect(screen.getAllByRole('img', { name: 'CSI Ayira logo' })).toHaveLength(3);
    expect(screen.getByText('South Kerala Diocese')).toBeInTheDocument();
  });

  it('AC-PUB-20 shows the ticket mark and "Lucky Draw" with no empty subtitle when nothing is set', async () => {
    respond(makeSite({ contact: { ...branded, organizerName: null, organizerSubtitle: null, logoUpdatedAt: null } }));
    const { container } = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);

    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Lucky Draw' })).toBeInTheDocument();
    expect(container.querySelector('.hero-organizer')).toBeNull();
  });

  it('AC-PUB-20 falls back to the ticket mark when the logo fails to load', async () => {
    respond(makeSite({ contact: branded }));
    renderSite();

    await screen.findByRole('heading', { level: 1 });
    for (const logo of screen.getAllByRole('img', { name: 'CSI Ayira logo' })) fireEvent.error(logo);
    expect(screen.queryByRole('img', { name: 'CSI Ayira logo' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'CSI Ayira' })).toBeInTheDocument();
  });

  it('AC-PUB-21 uses the organizer name and logo for the title and favicon', async () => {
    respond(makeSite({ contact: branded }));
    renderSite();

    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(document.title).toBe('CSI Ayira | Lucky Draw'));
    expect(document.head.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href).toMatch(/\/public\/site-logo\?v=/);
  });

  it('AC-PUB-21 keeps the default title and favicon when no brand is set', async () => {
    respond(makeSite({ contact: { ...branded, organizerName: null, organizerSubtitle: null, logoUpdatedAt: null } }));
    renderSite();

    await screen.findByRole('heading', { level: 1 });
    expect(document.title).toBe('Lucky Draw | Prizes, draws and winners');
    expect(document.head.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe('/favicon.svg');
  });
});

const bhagyadharaRules = [
  'The ₹3,000 coupon amount can be paid at once or in 10 instalments of ₹300.',
  'All members who pay the full amount and do not win a prize will get a consolation prize.',
  'The scheme starts on 6 Dec 2026 and ends on 18 Apr 2027.',
  'A person who wins a prize need not pay any further instalments.',
  'Pay the ₹300 instalment before 4:00 PM on each draw Sunday.',
  'Payments can be made at the office or through authorised office-bearers.',
  'Draws are held at 5:00 PM on the draw dates at the church.',
  'The bumper car is given at showroom price only.',
  "The committee's decision is final.",
];
const committee = [
  { role: 'Convener', name: 'Liju S. Raj', phone: '9497875494' },
  { role: 'Joint Convener', name: 'Anilkumar T.', phone: '9497849307' },
  { role: 'Joint Convener', name: 'Saritha G. L.', phone: '8301032937' },
  { role: 'Accountant', name: 'Shijin R.', phone: '8281479919' },
  { role: 'President', name: 'Rev. D. Shaji David', phone: '9495719048' },
  { role: 'Secretary', name: 'Shibu N. S.', phone: '9447242632' },
];
const noContact = { organizerName: null, organizerSubtitle: null, logoUpdatedAt: null, contactPhone: null, whatsappNumber: null, contactEmail: null, joinNote: null };

describe('rules of the scheme (AC-PUB-26)', () => {
  it('AC-PUB-26 lists the rules in order after "How it works", with a header link', async () => {
    respond(makeSite({ rules: bhagyadharaRules }));
    renderSite();

    const section = await screen.findByRole('region', { name: 'Rules of the scheme' });
    const items = within(section).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(bhagyadharaRules);
    expect(within(section).getByRole('list').tagName).toBe('OL');
    const how = screen.getByRole('region', { name: 'Simple, fair and transparent' });
    expect(how.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name: 'Rules' })).toHaveAttribute('href', '#rules');
  });

  it('AC-PUB-26 shows neither the section nor the link without rules', async () => {
    respond(makeSite({ rules: [] }));
    renderSite();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: 'Rules of the scheme' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Sections' })).queryByRole('link', { name: 'Rules' })).not.toBeInTheDocument();
  });

  it('AC-PUB-26 shows rules as plain text, not markup or links', async () => {
    respond(makeSite({ rules: ['Read <b>this</b> at https://example.org'] }));
    renderSite();
    const section = await screen.findByRole('region', { name: 'Rules of the scheme' });
    expect(within(section).getByRole('listitem')).toHaveTextContent('Read <b>this</b> at https://example.org');
    expect(section.querySelector('b')).toBeNull();
    expect(within(section).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('committee contacts (AC-PUB-27)', () => {
  it('AC-PUB-27 shows a tap-to-call card per member, in order', async () => {
    respond(makeSite({ committee }));
    renderSite();

    const list = await screen.findByRole('list', { name: 'Committee' });
    const cards = within(list).getAllByRole('link');
    expect(cards).toHaveLength(6);
    expect(cards[0]).toHaveAccessibleName('Call Liju S. Raj, Convener');
    expect(cards[0]).toHaveAttribute('href', 'tel:9497875494');
    expect(cards[0]).toHaveTextContent('Convener');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(committee.map(({ phone }) => `tel:${phone}`));
  });

  it('AC-PUB-27 shows the contact section and "Join now" for committee-only settings', async () => {
    respond(makeSite({ contact: noContact, committee: committee.slice(0, 1) }));
    renderSite();
    expect(await screen.findByRole('region', { name: 'Ready to be our next winner?' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call Liju S. Raj, Convener' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join now' })).toHaveAttribute('href', '#contact');
  });

  it('AC-PUB-27 keeps the committee on the coming-soon page', async () => {
    respond(makeSite({ campaign: null, stats: null, draws: [], nextDraw: null, complimentaryOptions: [], recentWinners: [], pastResults: [], rules: [], contact: noContact, committee }));
    renderSite();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Our next lucky draw is coming soon');
    expect(within(screen.getByRole('list', { name: 'Committee' })).getAllByRole('link')).toHaveLength(6);
  });

  it('AC-PUB-27 shows no committee heading without members', async () => {
    respond(makeSite({ committee: [] }));
    renderSite();
    await screen.findByRole('region', { name: 'Ready to be our next winner?' });
    expect(screen.queryByRole('heading', { name: 'Committee' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Committee' })).not.toBeInTheDocument();
  });
});
