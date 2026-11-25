import { useState } from 'react';
import { TicketCheck } from 'lucide-react';
import { productName, useBrand } from '../hooks/useBrand';

type BrandBlockProps = {
  className?: string;
  href: string;
  /** `compact` is the mobile sign-in header: a smaller mark and type. */
  variant?: 'full' | 'compact';
};

/** Organizer logo, name, subtitle and the "Lucky Draw" label (AC-PUB-18), with the ticket-mark fallback (AC-PUB-20). */
export default function BrandBlock({ className = '', href, variant = 'full' }: BrandBlockProps) {
  const { name, subtitle, logoUrl } = useBrand();
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const showLogo = Boolean(logoUrl) && failedLogo !== logoUrl;
  const fullText = [name ?? productName, subtitle, name ? productName : null].filter(Boolean).join(', ');

  return (
    <a className={`brand ${variant === 'compact' ? 'brand-compact' : ''} ${className}`.trim()} href={href} aria-label={fullText} title={fullText}>
      {showLogo ? (
        <span className="brand-logo">
          <img alt={name ? `${name} logo` : productName} onError={() => setFailedLogo(logoUrl)} src={logoUrl!} />
        </span>
      ) : (
        <span className="brand-mark"><TicketCheck size={variant === 'compact' ? 20 : 21} strokeWidth={2.2} /></span>
      )}
      <span className="brand-copy">
        <span className="brand-name">{name ?? productName}</span>
        {subtitle && <span className="brand-subtitle">{subtitle}</span>}
        {name && <span className="brand-product">{productName}</span>}
      </span>
    </a>
  );
}
