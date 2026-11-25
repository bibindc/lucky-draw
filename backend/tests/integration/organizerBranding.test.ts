import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import { createTestDatabase } from './testDatabase';

let cleanup: (() => void) | undefined;
let prisma: PrismaClient;
let app: Express;
let adminCookie: string;
let agentCookie: string;

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(64, 3)]);

beforeAll(async () => {
  ({ cleanup } = createTestDatabase('organizer-branding'));
  const secret = 'a-test-secret-with-more-than-32-characters!!';
  process.env.JWT_SECRET = secret;
  ({ prisma } = await import('../../src/lib/prisma'));
  ({ app } = await import('../../src/app'));
  const { authCookieName, createAuthToken } = await import('../../src/utils/authToken');

  const admin = await prisma.admin.create({ data: { email: 'admin@example.com', name: 'Admin Person', passwordHash: 'x' } });
  const agent = await prisma.agent.create({ data: { agentCode: 'AG-1000', name: 'Agent', email: 'agent@example.com', mobile: '9876543210', passwordHash: 'x' } });
  adminCookie = `${authCookieName}=${createAuthToken(admin.id, secret, Date.now(), 'SUPER_ADMIN')}`;
  agentCookie = `${authCookieName}=${createAuthToken(agent.id, secret, Date.now(), 'AGENT')}`;
}, 60_000);

afterAll(async () => {
  await prisma?.$disconnect();
  cleanup?.();
});

const uploadLogo = (body: Buffer, contentType = 'image/png', cookie: string | null = adminCookie) => {
  const call = request(app).put('/api/v1/site-settings/logo').set('Content-Type', contentType);
  return (cookie ? call.set('Cookie', cookie) : call).send(body);
};

describe('organizer logo (AC-PUB-16)', () => {
  // Runs first: no settings row exists yet, so the upload must create it.
  it('AC-PUB-16 accepts a logo before any settings were saved', async () => {
    expect(await prisma.siteSettings.count()).toBe(0);
    const response = await uploadLogo(png);
    expect(response.status).toBe(200);
    expect(response.body.settings.logoUpdatedAt).toEqual(expect.any(String));
    expect(response.body.settings.organizerName).toBeNull();
  });

  it('AC-PUB-16 replacing the logo changes its version', async () => {
    const before = (await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.logoUpdatedAt;
    await new Promise((resolve) => setTimeout(resolve, 5));
    const replaced = await uploadLogo(webp, 'image/webp');
    expect(replaced.status).toBe(200);
    expect(replaced.body.settings.logoUpdatedAt).not.toBe(before);
    const served = await request(app).get('/api/v1/public/site-logo');
    expect(served.headers['content-type']).toBe('image/webp');
  });

  it('AC-PUB-16 rejects files that are not images and keeps the old logo', async () => {
    const before = (await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.logoUpdatedAt;
    const fake = await uploadLogo(Buffer.from('<svg>not allowed</svg>'), 'image/png');
    expect(fake.status).toBe(415);
    expect(fake.body.error.code).toBe('INVALID_IMAGE');
    expect((await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.logoUpdatedAt).toBe(before);
    expect((await request(app).get('/api/v1/public/site-logo')).status).toBe(200);
  });

  it('AC-PUB-16 rejects logos over 2 MB', async () => {
    const huge = await uploadLogo(Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]));
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe('IMAGE_TOO_LARGE');
  });

  it('AC-PUB-16 lets only super admins upload or remove the logo', async () => {
    expect((await uploadLogo(png, 'image/png', agentCookie)).status).toBe(403);
    expect((await uploadLogo(png, 'image/png', null)).status).toBe(401);
    expect((await request(app).delete('/api/v1/site-settings/logo').set('Cookie', agentCookie)).status).toBe(403);
    expect((await request(app).delete('/api/v1/site-settings/logo')).status).toBe(401);
    expect((await request(app).get('/api/v1/public/site-logo')).status).toBe(200);
  });

  it('AC-PUB-16 saving the other settings keeps the logo', async () => {
    const before = (await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.logoUpdatedAt;
    const saved = await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, organizerName: 'CSI Ayira', contactPhone: '+919876543210' });
    expect(saved.status).toBe(200);
    expect(saved.body.settings.logoUpdatedAt).toBe(before);
    expect((await request(app).get('/api/v1/public/site-logo')).status).toBe(200);
  });

  it('AC-PUB-16 rejects a logoUpdatedAt sent with the settings form', async () => {
    const response = await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, logoUpdatedAt: null });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('organizer subtitle (AC-PUB-15)', () => {
  it('AC-PUB-15 saves and returns the name and subtitle, trimmed', async () => {
    const saved = await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, organizerName: ' CSI Ayira ', organizerSubtitle: ' South Kerala Diocese ' });
    expect(saved.status).toBe(200);
    expect(saved.body.settings).toMatchObject({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese' });
    const read = await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie);
    expect(read.body.settings).toMatchObject({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese' });
  });

  it('AC-PUB-15 rejects a subtitle over 120 characters and saves nothing', async () => {
    const response = await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, organizerName: 'Changed', organizerSubtitle: 'x'.repeat(121) });
    expect(response.status).toBe(400);
    expect(response.body.error.details.map((issue: { path: string[] }) => issue.path[0])).toEqual(['organizerSubtitle']);
    expect((await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.organizerName).toBe('CSI Ayira');
  });

  it('AC-PUB-15 a blank subtitle clears it', async () => {
    const response = await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, organizerName: 'CSI Ayira', organizerSubtitle: '   ' });
    expect(response.body.settings.organizerSubtitle).toBeNull();
    await request(app).put('/api/v1/site-settings').set('Cookie', adminCookie).send({ featuredCampaignId: null, organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese' });
  });

  it('AC-PUB-15 agents cannot change the subtitle', async () => {
    const response = await request(app).put('/api/v1/site-settings').set('Cookie', agentCookie).send({ featuredCampaignId: null, organizerSubtitle: 'Hijacked' });
    expect(response.status).toBe(403);
    expect((await request(app).get('/api/v1/site-settings').set('Cookie', adminCookie)).body.settings.organizerSubtitle).toBe('South Kerala Diocese');
  });
});

describe('public brand (AC-PUB-17)', () => {
  it('AC-PUB-17 returns only the organizer identity, without a session and with no featured campaign', async () => {
    const response = await request(app).get('/api/v1/public/brand').set('Origin', 'https://www.example.org');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(response.headers['access-control-allow-origin']).toBe('*');
    expect(Object.keys(response.body).sort()).toEqual(['logoUpdatedAt', 'organizerName', 'organizerSubtitle']);
    expect(response.body).toMatchObject({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese', logoUpdatedAt: expect.any(String) });
  });

  it('AC-PUB-17 serves the logo publicly with public caching', async () => {
    const response = await request(app).get('/api/v1/public/site-logo');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=86400');
    expect(Buffer.compare(response.body as Buffer, webp)).toBe(0);
  });

  it('AC-PUB-17 the public site summary carries the subtitle and logo version', async () => {
    const site = (await request(app).get('/api/v1/public/site')).body;
    expect(site.campaign).toBeNull();
    expect(site.contact).toMatchObject({ organizerName: 'CSI Ayira', organizerSubtitle: 'South Kerala Diocese', logoUpdatedAt: expect.any(String) });
  });

  it('AC-PUB-17 brand responses carry no admin data', async () => {
    for (const path of ['/api/v1/public/brand', '/api/v1/public/site']) {
      const raw = (await request(app).get(path)).text;
      for (const secret of ['admin@example.com', 'Admin Person', 'updatedByAdminId', 'AG-1000', 'agent@example.com']) {
        expect(raw, `${path} leaks ${secret}`).not.toContain(secret);
      }
    }
    expect((await request(app).get('/api/v1/public/brand')).text).not.toContain('9876543210');
  });

  it('AC-PUB-16/17 removing the logo returns 404 and a null version', async () => {
    const removed = await request(app).delete('/api/v1/site-settings/logo').set('Cookie', adminCookie);
    expect(removed.status).toBe(200);
    expect(removed.body.settings.logoUpdatedAt).toBeNull();
    const missing = await request(app).get('/api/v1/public/site-logo');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    expect((await request(app).get('/api/v1/public/brand')).body.logoUpdatedAt).toBeNull();
  });
});
