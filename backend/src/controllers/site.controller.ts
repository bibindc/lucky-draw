import type { Request, Response } from 'express';
import { z } from 'zod';
import { ImageError } from '../services/image.service';
import {
  SiteError,
  getPublicBrand,
  getPublicSite,
  getSiteSettings,
  loadPublicOptionImage,
  loadPublicPrizeImage,
  loadSiteLogo,
  removeSiteLogo,
  saveSiteLogo,
  saveSiteSettings,
} from '../services/site.service';
import { siteSettingsSchema } from '../validators/site.validator';

type StoredImage = { mimeType: string; data: Uint8Array; size: number };

export async function readSiteSettings(_request: Request, response: Response) {
  return response.json({ settings: await getSiteSettings() });
}

export async function updateSiteSettings(request: Request, response: Response) {
  const parsed = siteSettingsSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Public website settings are invalid.', details: parsed.error.issues } });
  }
  try {
    const settings = await saveSiteSettings(parsed.data, request.adminId);
    return response.json({ settings });
  } catch (error) {
    if (error instanceof SiteError) return response.status(error.status).json({ error: { code: error.code, message: error.message } });
    throw error;
  }
}

/** AC-PUB-16: upload or replace the organizer logo (same rules and error codes as prize images). */
export async function uploadSiteLogo(request: Request, response: Response) {
  try {
    const settings = await saveSiteLogo(Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0), request.adminId);
    return response.json({ settings });
  } catch (error) {
    if (error instanceof ImageError) return response.status(error.status).json({ error: { code: error.code, message: error.message } });
    throw error;
  }
}

export async function deleteSiteLogo(request: Request, response: Response) {
  return response.json({ settings: await removeSiteLogo(request.adminId) });
}

/** AC-PUB-2: cached for at most a minute so settings and new winners show up quickly. */
export async function publicSite(_request: Request, response: Response) {
  const site = await getPublicSite();
  response.set('Cache-Control', 'public, max-age=60');
  return response.json(site);
}

/** AC-PUB-17: organizer name, subtitle and logo version for the sign-in page, the admin sidebar and the site. */
export async function publicBrand(_request: Request, response: Response) {
  response.set('Cache-Control', 'public, max-age=60');
  return response.json(await getPublicBrand());
}

function sendImage(response: Response, image: StoredImage | null) {
  if (!image) return response.status(404).json({ error: { code: 'NOT_FOUND', message: 'There is no image.' } });
  // URLs carry ?v=<version>, so a cached copy is never stale.
  response.set({ 'Content-Type': image.mimeType, 'Content-Length': String(image.size), 'Cache-Control': 'public, max-age=86400' });
  return response.send(Buffer.from(image.data));
}

function publicImage(load: (id: string) => Promise<StoredImage | null>) {
  return async (request: Request, response: Response) => {
    const parsed = z.uuid().safeParse(request.params.id);
    return sendImage(response, parsed.success ? await load(parsed.data) : null);
  };
}

export const publicPrizeImage = publicImage(loadPublicPrizeImage);
export const publicOptionImage = publicImage(loadPublicOptionImage);

export async function publicSiteLogo(_request: Request, response: Response) {
  return sendImage(response, await loadSiteLogo());
}
