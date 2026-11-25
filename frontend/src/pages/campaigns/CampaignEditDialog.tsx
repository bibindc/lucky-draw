import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, LockKeyhole, Pencil, X } from 'lucide-react';
import {
  CampaignApiError,
  patchCampaign,
  type Campaign,
  type CampaignChanges,
  type StructureLockReason,
} from '../../api/campaigns';
import { spreadDrawDates } from '../../utils/drawSchedule';
import { indiaDateTimeToIso, indiaDateTimeValue } from '../../utils/indiaTime';

const maxDrawCount = 60;

const lockReasonText: Record<StructureLockReason, string> = {
  PAYMENTS_EXIST: 'payments have been recorded',
  PAYMENT_REQUESTS_PENDING: 'agent payment requests are pending',
  DRAWS_STARTED: 'draws have started',
};

type ScheduleField = { dateTime: string; prizeCount: string };
type EditForm = {
  name: string;
  durationMonths: string;
  drawCount: string;
  totalAmount: string;
  perDrawAmount: string;
  draws: ScheduleField[];
};

function rupees(amountPaise: number) {
  return String(amountPaise / 100);
}

/** Field errors keyed by path ("name", "draws.2.scheduledAt"); anything else is a general message. */
function errorsOf(error: unknown): { fields: Record<string, string>; general: string[] } {
  if (!(error instanceof CampaignApiError) || !Array.isArray(error.details)) {
    return { fields: {}, general: [error instanceof Error ? error.message : 'Campaign could not be saved.'] };
  }
  const fields: Record<string, string> = {};
  const general: string[] = [];
  for (const issue of error.details as { path?: (string | number)[]; message?: string }[]) {
    const key = issue.path?.join('.');
    const message = issue.message ?? 'Invalid value';
    if (key) fields[key] ??= message;
    else general.push(message);
  }
  return { fields, general };
}

/** Edit campaign dialog (AC-CAM-16): name and duration always, draw count and amounts while unlocked. */
export default function CampaignEditDialog({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const queryClient = useQueryClient();
  const lock = campaign.structureLock ?? { locked: false, reasons: [] };
  const draws = campaign.draws ?? [];
  const firstDraw = draws[0] ? indiaDateTimeValue(draws[0].scheduledAt) : '';
  const [form, setForm] = useState<EditForm>({
    name: campaign.name,
    durationMonths: String(campaign.durationMonths),
    drawCount: String(campaign.drawCount),
    totalAmount: rupees(campaign.totalAmountPaise),
    perDrawAmount: rupees(campaign.perDrawAmountPaise),
    draws: [],
  });
  const drawCountChanged = Number(form.drawCount) !== campaign.drawCount;

  const mutation = useMutation({
    mutationFn: (changes: CampaignChanges) => patchCampaign(campaign.id, changes),
    onSuccess: async () => {
      await Promise.all(
        [['campaigns'], ['campaign-draws'], ['campaign-dashboard'], ['site-settings']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      onClose();
    },
  });
  const { fields, general } = mutation.isError ? errorsOf(mutation.error) : { fields: {}, general: [] };

  /** A changed draw count proposes an even schedule from the current first draw (AC-CAM-9), keeping prize counts. */
  function withSchedule(next: EditForm): EditForm {
    const count = Math.max(1, Math.min(maxDrawCount, Number(next.drawCount) || 1));
    if (count === campaign.drawCount) return { ...next, draws: [] };
    const dates = spreadDrawDates(firstDraw, Math.max(1, Number(next.durationMonths) || 1), count);
    const prizeCount = (index: number) => next.draws[index]?.prizeCount ?? String(draws[index]?.prizeCount ?? draws.at(-1)?.prizeCount ?? 1);
    return { ...next, draws: dates.map((dateTime, index) => ({ dateTime, prizeCount: prizeCount(index) })) };
  }

  function update(field: keyof Omit<EditForm, 'draws'>, value: string) {
    setForm((current) => (field === 'drawCount' || (field === 'durationMonths' && current.draws.length > 0)
      ? withSchedule({ ...current, [field]: value })
      : { ...current, [field]: value }));
  }

  function updateDraw(index: number, field: keyof ScheduleField, value: string) {
    setForm((current) => ({ ...current, draws: current.draws.map((draw, i) => (i === index ? { ...draw, [field]: value } : draw)) }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes: CampaignChanges = { name: form.name, durationMonths: Number(form.durationMonths) };
    if (!lock.locked) {
      changes.drawCount = Number(form.drawCount);
      changes.totalAmountPaise = Math.round(Number(form.totalAmount) * 100);
      changes.perDrawAmountPaise = Math.round(Number(form.perDrawAmount) * 100);
      if (drawCountChanged) {
        changes.draws = form.draws.map((draw) => ({ scheduledAt: indiaDateTimeToIso(draw.dateTime), prizeCount: Number(draw.prizeCount) }));
      }
    }
    mutation.mutate(changes);
  }

  const fieldError = (key: string) => fields[key] && <span className="field-error" role="alert">{fields[key]}</span>;
  const drawsError = fields.draws;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form aria-labelledby="campaign-edit-title" aria-modal="true" className="draw-edit-dialog campaign-edit-dialog" onSubmit={save} role="dialog">
        <div className="draw-edit-heading"><span className="form-icon"><Pencil size={17} /></span><button className="dots-button" aria-label="Close campaign editor" onClick={onClose} type="button"><X size={16} /></button></div>
        <div className="section-kicker">CAMPAIGN</div>
        <h2 id="campaign-edit-title">Edit campaign</h2>
        <p className="draw-edit-caption">Rename the campaign or correct its terms.</p>
        <label>Campaign name<input aria-label="Campaign name" onChange={(event) => update('name', event.target.value)} required value={form.name} />{fieldError('name')}</label>
        <label>Duration (months)<input aria-label="Duration (months)" min="1" onChange={(event) => update('durationMonths', event.target.value)} required type="number" value={form.durationMonths} />{fieldError('durationMonths')}</label>
        {lock.locked && <p className="campaign-lock-note"><LockKeyhole size={12} /> Draws and amounts are locked because {lock.reasons.map((reason) => lockReasonText[reason]).join(' and ')}.</p>}
        <label>Number of draws<input aria-label="Number of draws" disabled={lock.locked} max={maxDrawCount} min="1" onChange={(event) => update('drawCount', event.target.value)} required type="number" value={form.drawCount} />{fieldError('drawCount')}</label>
        <label>Total amount (₹)<input aria-label="Total amount (₹)" disabled={lock.locked} min="1" onChange={(event) => update('totalAmount', event.target.value)} required type="number" value={form.totalAmount} />{fieldError('totalAmountPaise')}</label>
        <label>Per-draw amount (₹)<input aria-label="Per-draw amount (₹)" disabled={lock.locked} min="1" onChange={(event) => update('perDrawAmount', event.target.value)} required type="number" value={form.perDrawAmount} />{fieldError('perDrawAmountPaise')}</label>
        {!lock.locked && drawCountChanged && form.draws.length > 0 && <div className="campaign-edit-schedule">
          <div className="schedule-form-heading"><div><h3>New draw schedule</h3><p>Spread evenly from the first draw. Draws that stay keep their prizes.</p></div><span>{form.draws.length} draws</span></div>
          {drawsError && <span className="field-error" role="alert">{drawsError}</span>}
          <div className="schedule-inputs">
            {form.draws.map((draw, index) => <div className="schedule-input-row" key={index}>
              <span className="draw-number">{String(index + 1).padStart(2, '0')}</span>
              <label>Date and time (IST)<input aria-label={`Draw ${index + 1} date and time`} onChange={(event) => updateDraw(index, 'dateTime', event.target.value)} required type="datetime-local" value={draw.dateTime} />{fieldError(`draws.${index}.scheduledAt`)}</label>
              <label>Prizes<input aria-label={`Draw ${index + 1} prizes`} min="1" onChange={(event) => updateDraw(index, 'prizeCount', event.target.value)} required type="number" value={draw.prizeCount} />{fieldError(`draws.${index}.prizeCount`)}</label>
            </div>)}
          </div>
        </div>}
        {general.length > 0 && <div className="campaign-error-list" role="alert">{general.map((message) => <p key={message}>{message}</p>)}</div>}
        {!drawCountChanged && drawsError && <div className="campaign-error-list" role="alert"><p>{drawsError}</p></div>}
        <div className="draw-confirm-actions"><button className="quiet-button" onClick={onClose} type="button"><X size={14} /> Cancel</button><button className="primary-button" disabled={mutation.isPending} type="submit"><Check size={14} />{mutation.isPending ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </div>
  );
}
