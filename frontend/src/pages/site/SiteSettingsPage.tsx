import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, ExternalLink, Globe, Plus, ShieldCheck, TicketCheck, Trash2 } from 'lucide-react';
import { listCampaigns } from '../../api/campaigns';
import { imageProblem } from '../../api/images';
import {
  brandQueryKey,
  getSiteSettings,
  maxCommitteeMembers,
  maxRuleLength,
  maxRules,
  publicSiteUrl,
  removeSiteLogo,
  saveSiteSettings,
  siteLogoUrl,
  uploadSiteLogo,
  type CommitteeMember,
  type SiteSettings,
  type SiteSettingsInput,
} from '../../api/site';

type TextField = Exclude<keyof SiteSettingsInput, 'schemeRules' | 'committeeMembers'>;
type Form = Record<TextField, string> & { schemeRules: string[]; committeeMembers: CommitteeMember[] };
/** Server field messages keyed by issue path, e.g. "contactEmail", "schemeRules.3", "committeeMembers.1.phone". */
type Errors = Record<string, string>;
const toForm = (settings: SiteSettings): Form => ({
  featuredCampaignId: settings.featuredCampaignId ?? '',
  organizerName: settings.organizerName ?? '',
  organizerSubtitle: settings.organizerSubtitle ?? '',
  contactPhone: settings.contactPhone ?? '',
  whatsappNumber: settings.whatsappNumber ?? '',
  contactEmail: settings.contactEmail ?? '',
  joinNote: settings.joinNote ?? '',
  schemeRules: [...(settings.schemeRules ?? [])],
  committeeMembers: (settings.committeeMembers ?? []).map((member) => ({ ...member })),
});

const joinNoteLimit = 600;

/** Field messages from a VALIDATION_ERROR's Zod issues. */
function fieldErrors(details: unknown): Errors {
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.map((issue: { path?: unknown[]; message?: string }) => [(issue.path ?? []).join('.'), issue.message ?? 'Check this field.']));
}

/** A copy of the list with item `index` moved one place up (-1) or down (+1). */
function moved<T>(list: T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function RowControls({ label, index, count, onMove, onRemove }: { label: string; index: number; count: number; onMove: (step: -1 | 1) => void; onRemove: () => void }) {
  return (
    <div className="site-list-controls">
      <button aria-label={`Move ${label} up`} className="quiet-button" disabled={index === 0} onClick={() => onMove(-1)} type="button"><ArrowUp size={13} /></button>
      <button aria-label={`Move ${label} down`} className="quiet-button" disabled={index === count - 1} onClick={() => onMove(1)} type="button"><ArrowDown size={13} /></button>
      <button aria-label={`Remove ${label}`} className="quiet-button" onClick={onRemove} type="button"><Trash2 size={13} /></button>
    </div>
  );
}

/** AC-PUB-24: ordered scheme rules, saved with the other settings. */
function RulesEditor({ rules, errors, onChange }: { rules: string[]; errors: Errors; onChange: (rules: string[]) => void }) {
  return (
    <div className="site-settings-fields site-list-editor">
      {rules.length === 0 && <p className="field-help site-settings-wide">No rules yet. The public website shows the rules section once you add one.</p>}
      <ol className="site-list site-settings-wide">
        {rules.map((rule, index) => {
          const error = errors[`schemeRules.${index}`];
          return (
            <li className="site-list-row" key={index}>
              <label>Rule {index + 1} <span className="optional-label">{rule.length}/{maxRuleLength}</span>
                <textarea aria-invalid={Boolean(error)} aria-label={`Rule ${index + 1}`} maxLength={maxRuleLength} onChange={(event) => onChange(rules.map((item, at) => (at === index ? event.target.value : item)))} rows={2} value={rule} />
                {error && <small className="field-error">{error}</small>}
              </label>
              <RowControls count={rules.length} index={index} label={`rule ${index + 1}`} onMove={(step) => onChange(moved(rules, index, step))} onRemove={() => onChange(rules.filter((_, at) => at !== index))} />
            </li>
          );
        })}
      </ol>
      {errors.schemeRules && <small className="field-error site-settings-wide">{errors.schemeRules}</small>}
      <div className="site-settings-wide site-list-footer">
        <button className="quiet-button site-list-add" disabled={rules.length >= maxRules} onClick={() => onChange([...rules, ''])} type="button"><Plus size={13} /> Add rule</button>
        <small className="field-help">{rules.length}/{maxRules} rules</small>
      </div>
    </div>
  );
}

/** AC-PUB-24: ordered committee contacts, saved with the other settings. */
function CommitteeEditor({ members, errors, onChange }: { members: CommitteeMember[]; errors: Errors; onChange: (members: CommitteeMember[]) => void }) {
  const edit = (index: number, key: keyof CommitteeMember, value: string) => onChange(members.map((member, at) => (at === index ? { ...member, [key]: value } : member)));
  const input = (index: number, key: keyof CommitteeMember, label: string, props: { maxLength?: number; inputMode?: 'tel'; placeholder?: string }) => {
    const error = errors[`committeeMembers.${index}.${key}`];
    return (
      <label>{label}
        <input aria-invalid={Boolean(error)} aria-label={`Member ${index + 1} ${label.toLowerCase()}`} onChange={(event) => edit(index, key, event.target.value)} value={members[index][key]} {...props} />
        {error && <small className="field-error">{error}</small>}
      </label>
    );
  };
  return (
    <div className="site-settings-fields site-list-editor">
      {members.length === 0 && <p className="field-help site-settings-wide">No committee members yet. Each one shows on the public website with a tap-to-call number.</p>}
      <ol className="site-list site-settings-wide">
        {members.map((_, index) => (
          <li className="site-list-row" key={index}>
            <div className="site-member-fields">
              {input(index, 'role', 'Role', { maxLength: 60, placeholder: 'e.g. Convener' })}
              {input(index, 'name', 'Name', { maxLength: 80, placeholder: 'e.g. Liju S. Raj' })}
              {input(index, 'phone', 'Phone', { inputMode: 'tel', placeholder: '94978 75494' })}
            </div>
            <RowControls count={members.length} index={index} label={`member ${index + 1}`} onMove={(step) => onChange(moved(members, index, step))} onRemove={() => onChange(members.filter((__, at) => at !== index))} />
          </li>
        ))}
      </ol>
      {errors.committeeMembers && <small className="field-error site-settings-wide">{errors.committeeMembers}</small>}
      <div className="site-settings-wide site-list-footer">
        <button className="quiet-button site-list-add" disabled={members.length >= maxCommitteeMembers} onClick={() => onChange([...members, { role: '', name: '', phone: '' }])} type="button"><Plus size={13} /> Add member</button>
        <small className="field-help">{members.length}/{maxCommitteeMembers} members</small>
      </div>
    </div>
  );
}

/** Upload, replace or remove the organizer logo right away, apart from the settings form (AC-PUB-16). */
function SiteLogoField({ settings, organizerName }: { settings: SiteSettings; organizerName: string }) {
  const queryClient = useQueryClient();
  const [problem, setProblem] = useState('');
  const onSaved = (next: SiteSettings) => {
    // Only the logo version changes; unsaved edits in the form below stay as they are.
    queryClient.setQueryData(['site-settings'], next);
    void queryClient.invalidateQueries({ queryKey: brandQueryKey });
  };
  const uploadMutation = useMutation({ mutationFn: uploadSiteLogo, onSuccess: onSaved });
  const removeMutation = useMutation({ mutationFn: removeSiteLogo, onSuccess: onSaved });
  const busy = uploadMutation.isPending || removeMutation.isPending;
  const failure = uploadMutation.error ?? removeMutation.error;
  const logoUrl = siteLogoUrl(settings.logoUpdatedAt);

  function choose(file: File | undefined) {
    if (!file) return;
    const issue = imageProblem(file);
    setProblem(issue);
    removeMutation.reset();
    if (!issue) uploadMutation.mutate(file);
  }

  return (
    <div className="site-logo-field site-settings-wide">
      <span className="prize-image-label">Organizer logo <span className="optional-label">OPTIONAL · JPG, PNG OR WEBP, UP TO 2 MB</span></span>
      <div className="prize-image-row">
        <span className="site-logo-preview">
          {logoUrl ? <img alt={`${organizerName.trim() || 'Organizer'} logo`} src={logoUrl} /> : <><TicketCheck size={22} /><small>No logo</small></>}
        </span>
        <div className="prize-image-actions">
          <label className={`quiet-button prize-image-upload ${busy ? 'disabled' : ''}`}>{uploadMutation.isPending ? 'Uploading…' : logoUrl ? 'Replace logo' : 'Upload logo'}
            <input accept="image/jpeg,image/png,image/webp" aria-label="Organizer logo" disabled={busy} onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ''; }} type="file" />
          </label>
          {logoUrl && <button className="quiet-button" disabled={busy} onClick={() => { setProblem(''); uploadMutation.reset(); removeMutation.mutate(); }} type="button">{removeMutation.isPending ? 'Removing…' : 'Remove logo'}</button>}
          <small className="field-help">A square PNG with a transparent background works best. It shows on the public website, the sign-in page and the sidebar, and changes there as soon as it is uploaded.</small>
        </div>
      </div>
      {(problem || failure) && <p className="payment-error" role="alert">{problem || failure?.message}</p>}
    </div>
  );
}

/** Super admin settings for the public showcase website (AC-PUB-1, 07-public-website.md §7). */
export default function SiteSettingsPage() {
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ['site-settings'], queryFn: getSiteSettings });
  const campaignsQuery = useQuery({ queryKey: ['campaigns'], queryFn: listCampaigns });
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (settingsQuery.data && !form) setForm(toForm(settingsQuery.data));
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: (input: SiteSettingsInput) => saveSiteSettings(input),
    onSuccess: (settings) => {
      queryClient.setQueryData(['site-settings'], settings);
      // AC-PUB-18: the sidebar brand follows the saved name and subtitle without a reload.
      void queryClient.invalidateQueries({ queryKey: brandQueryKey });
      setForm(toForm(settings));
      setSaved(true);
    },
  });

  function update<K extends keyof Form>(field: K, value: Form[K]) {
    setForm((current) => current && { ...current, [field]: value });
    setSaved(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const blank = (value: string) => value.trim() || null;
    saveMutation.mutate({
      featuredCampaignId: form.featuredCampaignId || null,
      organizerName: blank(form.organizerName),
      organizerSubtitle: blank(form.organizerSubtitle),
      contactPhone: blank(form.contactPhone),
      whatsappNumber: blank(form.whatsappNumber),
      contactEmail: blank(form.contactEmail),
      joinNote: blank(form.joinNote),
      schemeRules: form.schemeRules.map((rule) => rule.trim()),
      committeeMembers: form.committeeMembers.map(({ role, name, phone }) => ({ role: role.trim(), name: name.trim(), phone: phone.trim() })),
    });
  }

  const errors = saveMutation.isError ? fieldErrors((saveMutation.error as { details?: unknown }).details) : {};
  const featured = campaignsQuery.data?.find((campaign) => campaign.id === form?.featuredCampaignId);
  const field = (name: TextField, label: string, props: { type?: string; inputMode?: 'tel' | 'email'; placeholder?: string; maxLength?: number } = {}) => (
    <label>{label} <span className="optional-label">OPTIONAL</span>
      <input aria-invalid={Boolean(errors[name])} aria-label={label} onChange={(event) => update(name, event.target.value)} value={form?.[name] ?? ''} {...props} />
      {errors[name] && <small className="field-error">{errors[name]}</small>}
    </label>
  );

  return (
    <section className="site-settings-page">
      <div className="campaign-page-heading">
        <div><div className="section-kicker">SHOWCASE</div><h1>Public website</h1><p>Choose what the public sees: one featured campaign and how to reach you.</p></div>
        <a className="quiet-button site-open-link" href={publicSiteUrl} rel="noreferrer" target="_blank"><ExternalLink size={14} /> Open public website</a>
      </div>

      {settingsQuery.isPending || !form ? <div className="campaign-loading">Loading settings…</div> : settingsQuery.isError ? <div className="campaign-error" role="alert">{settingsQuery.error.message}</div> : (
        <div className="site-settings-layout">
          <form aria-label="Public website settings" className="participant-history-panel site-settings-form" onSubmit={submit}>
            <div className="participant-panel-heading"><h2>Featured campaign</h2></div>
            <div className="site-settings-fields">
              <label className="site-settings-wide">Campaign shown on the website
                <select aria-label="Featured campaign" onChange={(event) => update('featuredCampaignId', event.target.value)} value={form.featuredCampaignId}>
                  <option value="">None — the website shows only contact details</option>
                  {campaignsQuery.data?.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name} · {campaign.status.toLowerCase()}</option>)}
                </select>
                {errors.featuredCampaignId && <small className="field-error">{errors.featuredCampaignId}</small>}
              </label>
            </div>

            <div className="participant-panel-heading"><h2>Organizer</h2></div>
            <div className="site-settings-fields">
              {field('organizerName', 'Organiser name', { maxLength: 120, placeholder: 'e.g. CSI Ayira' })}
              {field('organizerSubtitle', 'Organiser subtitle', { maxLength: 120, placeholder: 'e.g. South Kerala Diocese' })}
              {settingsQuery.data && <SiteLogoField organizerName={form.organizerName} settings={settingsQuery.data} />}
            </div>

            <div className="participant-panel-heading"><h2>Contact and joining</h2></div>
            <div className="site-settings-fields">
              {field('contactEmail', 'Email', { type: 'email', inputMode: 'email', maxLength: 160, placeholder: 'hello@example.com' })}
              {field('contactPhone', 'Phone', { inputMode: 'tel', placeholder: '+91 98765 43210' })}
              {field('whatsappNumber', 'WhatsApp number', { inputMode: 'tel', placeholder: '+91 98765 43210' })}
              <label className="site-settings-wide">How to join <span className="optional-label">{form.joinNote.length}/{joinNoteLimit}</span>
                <textarea aria-invalid={Boolean(errors.joinNote)} aria-label="How to join" maxLength={joinNoteLimit} onChange={(event) => update('joinNote', event.target.value)} placeholder="e.g. Contact your area agent or call us to join the next campaign." rows={4} value={form.joinNote} />
                {errors.joinNote && <small className="field-error">{errors.joinNote}</small>}
              </label>
            </div>

            <div className="participant-panel-heading"><h2>Rules of the scheme</h2></div>
            <RulesEditor errors={errors} onChange={(rules) => update('schemeRules', rules)} rules={form.schemeRules} />

            <div className="participant-panel-heading"><h2>Committee contacts</h2></div>
            <CommitteeEditor errors={errors} members={form.committeeMembers} onChange={(members) => update('committeeMembers', members)} />

            {saveMutation.isError && <p className="payment-error site-settings-message" role="alert">{saveMutation.error.message}</p>}
            {saved && <p className="site-settings-saved site-settings-message" role="status"><Check size={14} /> Saved. The public website shows the change within a minute.</p>}
            <div className="draw-confirm-actions site-settings-actions">
              <button className="primary-button" disabled={saveMutation.isPending} type="submit">{saveMutation.isPending ? 'Saving…' : 'Save settings'}</button>
            </div>
          </form>

          <aside className="participant-history-panel site-settings-aside" aria-label="What the public sees">
            <div className="participant-panel-heading"><h2>What the public sees</h2></div>
            <div className="site-settings-summary">
              <p className={`site-status ${featured ? 'live' : ''}`}><Globe size={15} />{featured ? <>Showcasing <strong>{featured.name}</strong></> : 'No campaign is featured'}</p>
              <ul>
                <li>Next draw with a live countdown</li>
                <li>Every draw and its prizes, with images</li>
                <li>Active complimentary gifts</li>
                <li>Recent winners and past results</li>
                <li>How it works, using the campaign’s amounts</li>
                <li>The rules of the scheme, once a campaign is featured</li>
                <li>Your organizer logo, name and contact details, the join note and the committee with tap-to-call numbers</li>
              </ul>
              <p className="site-privacy"><ShieldCheck size={15} /><span>Winners appear as first name and last initial with their serial number (e.g. “Asha R. · #1042”). Phone numbers, emails, addresses, agents and payments are never shown.</span></p>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
