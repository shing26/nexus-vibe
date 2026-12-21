import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, X } from 'lucide-react';
import { useDegradedCapabilities } from '../api/useCapabilities';
import { ExternalLink } from './ui/ExternalLink';
import { ADR_0007_URL } from '../links';

/**
 * Says which optional capability is running limited, in the visitor's terms.
 *
 * <p>It renders only when the server has something to report, so a healthy deployment looks
 * exactly as it did before this existed. The capability keys come from the endpoint rather
 * than being reconstructed here: the server owns the closed vocabulary, and a second copy
 * in the SPA is how the two drift. The visible sentence is resolved through the dictionary
 * when the key is known and falls back to the server's own impact sentence otherwise, so
 * a new capability still renders honestly before a translation exists.</p>
 *
 * <p>Dismissal is per session and keyed by capability, not a single boolean. If the banner is
 * dismissed while search is down and review later degrades too, the new key is not in the
 * dismissed set and the banner returns with only that new consequence - a dismissal covers what
 * the reader actually saw.</p>
 */

const DISMISSED_KEY = 'nexus.degraded-capabilities.dismissed';

function readDismissed(): string[] {
  try {
    const raw = sessionStorage.getItem(DISMISSED_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    // Storage can be unavailable (private mode, disabled quota). Treat it as "nothing dismissed".
    return [];
  }
}

function writeDismissed(keys: string[]): void {
  try {
    sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(keys));
  } catch {
    // A failed write only costs the dismissal; the banner can reappear, which is the safe side.
  }
}

interface DegradationBannerProps {
  /** Positioning (margins / page width) applied only when the banner is actually shown. */
  className?: string;
  /**
   * Number of posts waiting for review while the review capability is degraded.
   * `null`/`undefined` means the count could not be read; the copy then names the
   * queue without inventing a number.
   */
  queueCount?: number | null;
}

export default function DegradationBanner({ className = '', queueCount }: DegradationBannerProps) {
  const { t } = useTranslation('common');
  const { data } = useDegradedCapabilities();
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);

  const capabilities = Array.isArray(data) ? data : [];
  const visible = capabilities.filter((capability) => !dismissed.includes(capability.key));
  if (visible.length === 0) return null;

  const dismiss = () => {
    const next = Array.from(new Set([...dismissed, ...visible.map((capability) => capability.key)]));
    setDismissed(next);
    writeDismissed(next);
  };

  const impactFor = (capability: { key: string; impact: string }) => {
    // `defaultValue` keeps the server's sentence for keys with no translation yet.
    return t(`degradation.capability.${capability.key}`, { defaultValue: capability.impact });
  };

  const reviewDegraded = visible.some((capability) => capability.key === 'ai-review');
  const otherCapabilities = visible.filter((capability) => capability.key !== 'ai-review');

  return (
    <div className={className}>
      <div
        role="status"
        data-testid="degradation-banner"
        className="flex items-start gap-3 rounded-md border border-vibe-warning/40 bg-vibe-warning/10 px-3 py-2 text-vibe-warning"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          {reviewDegraded ? (
            <>
              <p className="text-[13px] font-medium leading-snug">{t('degradation.reviewMain')}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-vibe-muted">
                {typeof queueCount === 'number' && Number.isFinite(queueCount) && (
                  <>
                    <span data-testid="degradation-queue">
                      {t('degradation.queue', { count: queueCount })}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{t('degradation.publishedUnaffected')}</span>
                <span aria-hidden="true">·</span>
                <ExternalLink href={ADR_0007_URL} title={t('degradation.adrTitle')}>
                  {t('degradation.why')}
                </ExternalLink>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide">
                {t('degradation.heading')}
              </p>
              <ul className="mt-0.5 space-y-0.5">
                {otherCapabilities.map((capability) => (
                  <li key={capability.key} className="text-xs text-vibe-muted">
                    {impactFor(capability)}
                  </li>
                ))}
              </ul>
              <ExternalLink href={ADR_0007_URL} title={t('degradation.adrTitle')}>
                {t('degradation.why')}
              </ExternalLink>
            </>
          )}
          {reviewDegraded && otherCapabilities.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {otherCapabilities.map((capability) => (
                <li key={capability.key} className="text-xs text-vibe-muted">
                  {impactFor(capability)}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('degradation.dismissAria')}
          className="mt-0.5 shrink-0 rounded-md p-1 text-vibe-warning/80 transition-colors hover:bg-vibe-warning/10 hover:text-vibe-warning focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
