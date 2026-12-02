import { z } from 'zod';

// Empty strings clear a field, so the form can send every field on save.
const blankToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullable().optional());

const phone = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{7,15}$/, 'Enter 7 to 15 digits, optionally starting with +.'));

export const maxRules = 20;
export const maxRuleLength = 400;
export const maxCommitteeMembers = 12;

const committeeMemberSchema = z
  .object({
    role: z.string().trim().min(1, 'Enter a role.').max(60, 'Use at most 60 characters.'),
    name: z.string().trim().min(1, 'Enter a name.').max(80, 'Use at most 80 characters.'),
    phone,
  })
  .strict();

export type CommitteeMember = z.infer<typeof committeeMemberSchema>;

/** 07-public-website.md §4: everything a super admin can set for the public site (AC-PUB-1). */
export const siteSettingsSchema = z
  .object({
    featuredCampaignId: z.preprocess(blankToNull, z.uuid('Choose a campaign.').nullable()),
    organizerName: optional(z.string().trim().max(120, 'Use at most 120 characters.')),
    // AC-PUB-15: second brand line, e.g. "South Kerala Diocese".
    organizerSubtitle: optional(z.string().trim().max(120, 'Use at most 120 characters.')),
    contactPhone: optional(phone),
    whatsappNumber: optional(phone),
    contactEmail: optional(z.string().trim().max(160, 'Use at most 160 characters.').pipe(z.email('Enter a valid email address.'))),
    joinNote: optional(z.string().trim().max(600, 'Use at most 600 characters.')),
    // AC-PUB-22: ordered scheme rules; omitted means none.
    schemeRules: z
      .array(z.string().trim().min(1, 'Enter the rule text or remove this rule.').max(maxRuleLength, `Use at most ${maxRuleLength} characters.`))
      .max(maxRules, `Add at most ${maxRules} rules.`)
      .default([]),
    // AC-PUB-23: ordered committee members; omitted means none.
    committeeMembers: z.array(committeeMemberSchema).max(maxCommitteeMembers, `Add at most ${maxCommitteeMembers} committee members.`).default([]),
  })
  .strict();

export type SiteSettingsInput = z.infer<typeof siteSettingsSchema>;
