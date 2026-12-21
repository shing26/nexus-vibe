import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, ClipboardCheck, ShieldAlert } from 'lucide-react';
import { evaluatePrecheck, precheckBand, type PrecheckCheck } from '../lib/precheck';

interface PrecheckBarProps {
  title: string;
  content: string;
  postType: 'post' | 'prompt';
}

const CHECK_KEYS: Record<PrecheckCheck['key'], { label: string; ok: string; warn: string }> = {
  title: { label: 'checkTitleLabel', ok: 'checkTitleOk', warn: 'checkTitleWarn' },
  body: { label: 'checkBodyLabel', ok: 'checkBodyOk', warn: 'checkBodyWarn' },
  code: { label: 'checkCodeLabel', ok: 'checkCodeOk', warn: 'checkCodeWarn' },
  prompt: { label: 'checkPromptLabel', ok: 'checkPromptOk', warn: 'checkPromptWarn' },
  safety: { label: 'checkSafetyLabel', ok: 'checkSafetyOk', warn: 'checkSafetyWarn' },
  funds: { label: 'checkFundsLabel', ok: 'checkFundsOk', warn: 'checkFundsWarn' },
};

/**
 * The publish-page pre-check strip. Everything is computed locally from the
 * draft text — no request is made — and the copy says plainly that the score is
 * an estimate, not the model's verdict. Warnings use plain regions, not
 * role="alert": the editor's validation errors own that role.
 */
export default function PrecheckBar({ title, content, postType }: PrecheckBarProps) {
  const { t } = useTranslation('editor');
  const result = useMemo(
    () => evaluatePrecheck({ title, content, postType }),
    [title, content, postType],
  );
  const band = precheckBand(result.score);
  const bandClass =
    band === 'high'
      ? 'text-vibe-success'
      : band === 'mid'
        ? 'text-vibe-warning'
        : 'text-vibe-danger';

  return (
    <section
      data-testid="precheck-bar"
      aria-label={t('precheck.title')}
      className="mb-4 rounded-lg border border-vibe-border bg-vibe-surface"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vibe-border px-3 py-2.5">
        <div className="flex min-w-0 items-start gap-2">
          <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-vibe-accent" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-vibe-text">{t('precheck.title')}</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-vibe-muted">
              {t('precheck.caption')}
            </p>
          </div>
        </div>
        <div
          data-testid="precheck-score"
          data-band={band}
          className="flex shrink-0 items-baseline gap-1.5 rounded-md border border-vibe-border bg-vibe-bg px-2.5 py-1.5"
        >
          <span className="text-[11px] text-vibe-muted">{t('precheck.estimatedLabel')}</span>
          <span className={'font-mono text-sm font-semibold tabular-nums ' + bandClass}>
            {result.score}
          </span>
          <span className="font-mono text-xs text-vibe-muted">/100</span>
          <span className={'text-[11px] ' + bandClass}>{t('precheck.band.' + band)}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 px-3 py-2.5">
        {result.checks.map((check) => {
          const keys = CHECK_KEYS[check.key];
          const ok = check.status === 'ok';
          const Icon = ok ? CheckCircle2 : AlertTriangle;
          return (
            <span
              key={check.key}
              data-testid={'precheck-check-' + check.key}
              data-status={check.status}
              className={
                'inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] leading-snug ' +
                (ok
                  ? 'border-vibe-border bg-vibe-card text-vibe-muted'
                  : 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning')
              }
            >
              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="font-medium">{t('precheck.' + keys.label)}</span>
              <span className={ok ? 'text-vibe-faint' : undefined}>
                {t('precheck.' + (ok ? keys.ok : keys.warn))}
              </span>
            </span>
          );
        })}
      </div>

      {result.funds && (
        <div
          data-testid="funds-gate-warning"
          role="status"
          className="mx-3 mb-3 rounded-md border border-vibe-danger/40 bg-vibe-danger/10 px-3 py-2.5 text-xs"
        >
          <p className="flex items-center gap-1.5 font-semibold text-vibe-danger">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('precheck.fundsTitle')}
          </p>
          <p className="mt-1 leading-relaxed text-vibe-text">{t('precheck.fundsBody')}</p>
          <p className="mt-1 font-mono text-[11px] text-vibe-danger">
            {t('precheck.matchedWords', { words: result.fundsWords.join(', ') })}
          </p>
        </div>
      )}

      {(result.criticalWords.length > 0 || result.injection) && (
        <div
          data-testid="safety-warning"
          role="status"
          className="mx-3 mb-3 rounded-md border border-vibe-warning/50 bg-vibe-warning/10 px-3 py-2.5 text-xs"
        >
          {result.criticalWords.length > 0 && (
            <>
              <p className="flex items-center gap-1.5 font-semibold text-vibe-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('precheck.safetyTitle')}
              </p>
              <p className="mt-1 leading-relaxed text-vibe-text">
                {t('precheck.safetyBody', { words: result.criticalWords.join(', ') })}
              </p>
            </>
          )}
          {result.injection && (
            <>
              <p className="mt-1.5 flex items-center gap-1.5 font-semibold text-vibe-warning">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('precheck.injectionTitle')}
              </p>
              <p className="mt-1 leading-relaxed text-vibe-text">
                {t('precheck.injectionBody')}
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
