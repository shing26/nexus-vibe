import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, ShieldAlert, Sparkles } from 'lucide-react';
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
  const [ranAt, setRanAt] = useState<string | null>(null);
  const bandClass =
    band === 'high'
      ? 'text-vibe-success'
      : band === 'mid'
        ? 'text-vibe-warning'
        : 'text-vibe-danger';

  const warnChecks = result.checks.filter((check) => check.status === 'warn');
  const evidenceWarnCount = warnChecks.filter((check) => check.key !== 'funds' && check.key !== 'safety').length;

  return (
    <section
      data-testid="precheck-bar"
      aria-label={t('precheck.title')}
      className="rounded-lg border border-vibe-warning/50 bg-vibe-warning/15 px-4 py-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-xs font-semibold text-vibe-text">{t('precheck.title')}</span>
            <span
              data-testid="precheck-score"
              data-band={band}
              className="inline-flex items-baseline gap-1 font-mono text-xs font-semibold tabular-nums text-vibe-text"
            >
              <span className="font-sans text-xs font-medium">{t('precheck.estimatedLabel')}</span>
              <span className={bandClass}>{result.score}</span>
              <span className="text-vibe-muted">/100</span>
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-vibe-muted">{t('precheck.caption')}</p>
          <ul className="mt-1.5 space-y-1 text-xs text-vibe-text">
            {evidenceWarnCount > 0 && (
              <li data-testid="precheck-evidence-hint" className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-vibe-warning" aria-hidden="true" />
                <span>
                  {t('precheck.hintCount', { count: evidenceWarnCount })}：
                  {warnChecks
                    .filter((check) => check.key !== 'funds' && check.key !== 'safety')
                    .map((check) => t('precheck.' + CHECK_KEYS[check.key].warn))
                    .join('；')}
                </span>
              </li>
            )}
            {result.funds && (
              <li
                data-testid="funds-gate-warning"
                role="status"
                className="flex items-start gap-1.5 font-medium text-vibe-danger"
              >
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <span className="sr-only">{t('precheck.fundsTitleLegacy')}</span>
                  {t('precheck.fundsTitle', { words: result.fundsWords.join(', ') })}
                </span>
              </li>
            )}
            {(result.criticalWords.length > 0 || result.injection) && (
              <li data-testid="safety-warning" role="status" className="flex items-start gap-1.5 text-vibe-warning">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t('precheck.safetyTitle')}
                  {result.criticalWords.length > 0 &&
                    ' · ' + t('precheck.safetyBody', { words: result.criticalWords.join(', ') })}
                  {result.injection && (
                    <>
                      {' · '}
                      <span className="sr-only">{t('precheck.injectionTitle')}</span>
                      {t('precheck.injectionBody')}
                    </>
                  )}
                </span>
              </li>
            )}
            {warnChecks.length === 0 && !result.funds && !result.injection && (
              <li className="flex items-center gap-1.5 text-vibe-success">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('precheck.allClear')}</span>
              </li>
            )}
          </ul>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setRanAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }))}
            className="inline-flex items-center gap-1 rounded-md bg-vibe-accent px-3 py-1.5 text-xs font-medium text-vibe-on-accent transition-colors hover:opacity-90"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {t('precheck.runButton')}
          </button>
          <span className="text-right text-[11px] text-vibe-muted">
            {ranAt ? t('precheck.ranAt', { time: ranAt }) : t('precheck.degradeHint')}
          </span>
        </div>
      </div>

      {/* Compact local check ledger: keeps every heuristic status inspectable. */}
      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-vibe-warning/30 pt-2">
        {result.checks.map((check) => {
          const keys = CHECK_KEYS[check.key];
          const ok = check.status === 'ok';
          return (
            <span
              key={check.key}
              data-testid={'precheck-check-' + check.key}
              data-status={check.status}
              className={
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] leading-snug ' +
                (ok
                  ? 'border-vibe-border bg-vibe-card/70 text-vibe-muted'
                  : 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning')
              }
            >
              {ok ? (
                <CheckCircle2 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              )}
              <span>{t('precheck.' + keys.label)}</span>
              <span className="sr-only">{t('precheck.' + (ok ? keys.ok : keys.warn))}</span>
            </span>
          );
        })}
      </div>
    </section>
  );
}
