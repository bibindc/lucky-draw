import { useState } from 'react';
import { TicketCheck } from 'lucide-react';
import { siteLogoUrl } from '../api';

type OrganizerMarkProps = {
  name: string | null;
  logoUpdatedAt: string | null;
  /** `plate` puts the logo on a white disc so the green wreath reads on the dark hero (design D4). */
  className: string;
  iconSize?: number;
};

/** The organizer logo, or the ticket mark when there is none or it fails to load (AC-PUB-19, AC-PUB-20). */
export default function OrganizerMark({ name, logoUpdatedAt, className, iconSize = 19 }: OrganizerMarkProps) {
  const url = siteLogoUrl(logoUpdatedAt);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (url && failedUrl !== url) {
    return <span className={`organizer-logo ${className}`}><img alt={name ? `${name} logo` : 'Lucky Draw'} onError={() => setFailedUrl(url)} src={url} /></span>;
  }
  return <span aria-hidden="true" className={`brand-mark ${className}`}><TicketCheck size={iconSize} strokeWidth={2.2} /></span>;
}
