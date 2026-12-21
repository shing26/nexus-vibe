import { Check, Loader2 } from 'lucide-react';
import { useEffect, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'motion/react';
import { REVIEW_STEPS, type ReviewStepStatus } from './reviewSteps';

interface ReviewStepStripProps {
  /**
   * `replay` reveals the steps of a finished run in order, confirming each one as it goes:
   * `completed` counts how many are done (0..4).
   *
   * `running` is the honest opposite - a review really is in flight, so exactly one step
   * shows a spinner and none is ever confirmed, because the UI only knows REVIEWING and not
   * which stage the worker is standing in.
   */
  mode: 'replay' | 'running';
  completed?: number;
  className?: string;
  /** A single row of icon-sized step pills for the 300px detail rail. */
  compact?: boolean;
}

const RUNNING_CYCLE_MS = 1400;

const rowStyles: Record<ReviewStepStatus, string> = {
  waiting: 'border-vibe-border/60 bg-vibe-card/60 text-vibe-muted',
  active: 'border-vibe-accent/40 bg-vibe-card text-vibe-accent',
  done: 'border-vibe-border bg-vibe-card text-vibe-text',
};

export const ReviewStepStrip: FC<ReviewStepStripProps> = ({ mode, completed = 0, className = '', compact = false }) => {
  const { t } = useTranslation('post');
  const reduceMotion = useReducedMotion();
  const [cycling, setCycling] = useState(0);

  useEffect(() => {
    if (mode !== 'running' || reduceMotion) return;
    const timer = setInterval(() => setCycling((i) => (i + 1) % REVIEW_STEPS.length), RUNNING_CYCLE_MS);
    return () => clearInterval(timer);
  }, [mode, reduceMotion]);

  const statusFor = (index: number): ReviewStepStatus => {
    if (mode === 'replay') {
      if (index < completed) return 'done';
      return index === completed ? 'active' : 'waiting';
    }
    return index === (reduceMotion ? 0 : cycling) ? 'active' : 'waiting';
  };

  if (compact) {
    return (
      <ol className={'flex items-center gap-1 ' + className} aria-label={t('review.steps.aria')}>
        {REVIEW_STEPS.map((step, index) => {
          const status = statusFor(index);
          const StepIcon = step.icon;
          const label = t('review.steps.' + step.key);
          return (
            <li
              key={step.key}
              data-step={step.key}
              data-state={status}
              title={label}
              className={'flex min-w-0 flex-1 items-center justify-center rounded border px-1 py-1 transition-colors ' + rowStyles[status]}
            >
              {status === 'done' ? (
                <Check className="h-3 w-3 shrink-0 text-vibe-success" />
              ) : status === 'active' ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin motion-reduce:animate-none" />
              ) : (
                <StepIcon className="h-3 w-3 shrink-0 opacity-50" />
              )}
              <span className="sr-only">{label}</span>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol className={'space-y-1 ' + className} aria-label={t('review.steps.aria')}>
      {REVIEW_STEPS.map((step, index) => {
        const status = statusFor(index);
        const StepIcon = step.icon;
        const label = t('review.steps.' + step.key);
        return (
          <li
            key={step.key}
            data-step={step.key}
            data-state={status}
            className={'flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors ' + rowStyles[status]}
          >
            <span className="w-4 shrink-0 text-xs tabular-nums text-vibe-faint">
              {String(index + 1).padStart(2, '0')}
            </span>
            {status === 'done' ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-vibe-success" />
            ) : status === 'active' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
            ) : (
              <StepIcon className="h-3.5 w-3.5 shrink-0 opacity-50" />
            )}
            <span className="min-w-0 flex-1 truncate text-xs">{label}</span>
            {status === 'done' && <span className="shrink-0 text-xs text-vibe-success">{t('review.steps.ok')}</span>}
            {status === 'active' && mode === 'running' && (
              <span className="shrink-0 text-xs text-vibe-muted">{t('review.steps.inProgress')}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
};
