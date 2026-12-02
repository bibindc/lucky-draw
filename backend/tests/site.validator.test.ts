import { describe, expect, it } from 'vitest';
import { siteSettingsSchema } from '../src/validators/site.validator';

const base = { featuredCampaignId: null };
const issuePaths = (input: unknown) => {
  const result = siteSettingsSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('site settings: scheme rules', () => {
  it('AC-PUB-22 keeps rules in the order given, trimmed', () => {
    const parsed = siteSettingsSchema.parse({ ...base, schemeRules: [' Pay ₹3,000 at once. ', 'Pay before 4:00 PM.', 'The committee decides.'] });
    expect(parsed.schemeRules).toEqual(['Pay ₹3,000 at once.', 'Pay before 4:00 PM.', 'The committee decides.']);
  });

  it('AC-PUB-22 treats omitted or empty rules as none', () => {
    expect(siteSettingsSchema.parse(base).schemeRules).toEqual([]);
    expect(siteSettingsSchema.parse({ ...base, schemeRules: [] }).schemeRules).toEqual([]);
  });

  it('AC-PUB-22 rejects a blank rule at its position', () => {
    expect(issuePaths({ ...base, schemeRules: ['One', '   '] })).toEqual(['schemeRules.1']);
  });

  it('AC-PUB-22 rejects a rule longer than 400 characters', () => {
    expect(siteSettingsSchema.safeParse({ ...base, schemeRules: ['x'.repeat(400)] }).success).toBe(true);
    expect(issuePaths({ ...base, schemeRules: ['x'.repeat(401)] })).toEqual(['schemeRules.0']);
  });

  it('AC-PUB-22 rejects more than 20 rules', () => {
    expect(siteSettingsSchema.safeParse({ ...base, schemeRules: Array.from({ length: 20 }, (_, i) => `Rule ${i}`) }).success).toBe(true);
    expect(issuePaths({ ...base, schemeRules: Array.from({ length: 21 }, (_, i) => `Rule ${i}`) })).toEqual(['schemeRules']);
  });
});

describe('site settings: committee members', () => {
  const convener = { role: 'Convener', name: 'Liju S. Raj', phone: '94978 75494' };

  it('AC-PUB-23 keeps members in order and normalises phones', () => {
    const parsed = siteSettingsSchema.parse({ ...base, committeeMembers: [convener, { role: ' Accountant ', name: 'Shijin R.', phone: '82814-79919' }] });
    expect(parsed.committeeMembers).toEqual([
      { role: 'Convener', name: 'Liju S. Raj', phone: '9497875494' },
      { role: 'Accountant', name: 'Shijin R.', phone: '8281479919' },
    ]);
    expect(siteSettingsSchema.parse(base).committeeMembers).toEqual([]);
  });

  it('AC-PUB-23 rejects a member without a phone, at that member', () => {
    expect(issuePaths({ ...base, committeeMembers: [convener, { role: 'Secretary', name: 'Shibu N. S.' }] })).toEqual(['committeeMembers.1.phone']);
  });

  it('AC-PUB-23 rejects an invalid phone with the contact-phone message', () => {
    const result = siteSettingsSchema.safeParse({ ...base, committeeMembers: [{ ...convener, phone: '12ab' }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path: ['committeeMembers', 0, 'phone'], message: 'Enter 7 to 15 digits, optionally starting with +.' });
  });

  it('AC-PUB-23 rejects blank or overlong role and name', () => {
    expect(issuePaths({ ...base, committeeMembers: [{ ...convener, role: ' ', name: 'x'.repeat(81) }] }).sort()).toEqual(['committeeMembers.0.name', 'committeeMembers.0.role']);
    expect(issuePaths({ ...base, committeeMembers: [{ ...convener, role: 'x'.repeat(61) }] })).toEqual(['committeeMembers.0.role']);
  });

  it('AC-PUB-23 rejects more than 12 members', () => {
    expect(siteSettingsSchema.safeParse({ ...base, committeeMembers: Array(12).fill(convener) }).success).toBe(true);
    expect(issuePaths({ ...base, committeeMembers: Array(13).fill(convener) })).toEqual(['committeeMembers']);
  });

  it('AC-PUB-23 rejects unknown member fields', () => {
    expect(siteSettingsSchema.safeParse({ ...base, committeeMembers: [{ ...convener, email: 'a@b.example' }] }).success).toBe(false);
  });
});
