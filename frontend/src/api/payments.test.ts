import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportPayments, ledgerQuery, listPayments } from './payments';

afterEach(() => vi.unstubAllGlobals());

describe('payments API client (AC-PMT-4)', () => {
  it('AC-PMT-4 turns set filters into query parameters and leaves empty ones out', () => {
    expect(ledgerQuery({ serial: ' 1042 ', name: '', drawId: undefined, agent: 'office', from: '2026-11-18', to: '' }, { page: 2, pageSize: 50 }))
      .toBe('serial=1042&agent=office&from=2026-11-18&page=2&pageSize=50');
    expect(ledgerQuery({})).toBe('');
  });

  it('sends the session cookie and the filters to the list endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ payments: [], pagination: { page: 1, pageSize: 25, total: 0, pageCount: 0 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await listPayments('c1', { name: 'asha' }, 1, 25);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/campaigns\/c1\/payments\?name=asha&page=1&pageSize=25$/);
    expect(init).toEqual({ credentials: 'include' });
  });

  it('AC-PMT-10 raises the server message, such as EXPORT_TOO_LARGE', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'EXPORT_TOO_LARGE', message: '12000 payments match these filters; narrow them.' } }), { status: 422 })));
    await expect(exportPayments('c1', {})).rejects.toThrow('12000 payments match these filters; narrow them.');
  });
});
