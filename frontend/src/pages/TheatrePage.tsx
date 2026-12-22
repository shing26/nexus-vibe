import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  ExternalLink,
  RotateCw,
  Theater,
  Wrench,
} from 'lucide-react';
import { apiClient } from '../api/client';
import type { ApiResponse } from '../api/client';
import CodeBlock from '../components/CodeBlock';
import Skeleton from '../components/Skeleton';

const REPO = 'https://github.com/shing26/nexus-vibe';
const REPLAY_STEP_MS = 600;
const EMPTY_STEPS: TheatreStep[] = [];

interface TheatreStep {
  id: string;
  title: string;
  detail: string;
  mode: string;
  outcome: string;
  payload: string | null;
}

export interface TheatreCounterfactual {
  id: string;
  label: string;
  summary: string;
  modelAttempts: number;
  durationMs: string | number;
  score: number | null;
  severity: string | null;
  failClosed: boolean;
  steps: TheatreStep[];
}

export interface TheatreScenario {
  id: string;
  title: string;
  subtitle: string;
  lesson: string;
  sampleCode: string;
  promptPreview: string;
  rawOutput: string;
  repairedJson: string | null;
  score: number | null;
  severity: string | null;
  approved: boolean | null;
  modelAttempts: number;
  durationMs: string | number;
  failClosed: boolean;
  steps: TheatreStep[];
  adr: string;
  fixedCode?: string | null;
  afterScore?: number | null;
  afterSeverity?: string | null;
  afterApproved?: boolean | null;
  afterSteps?: TheatreStep[] | null;
  counterfactual?: TheatreCounterfactual | null;
}

const MODE_STYLES: Record<string, string> = {
  REAL: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success',
  INJECTED: 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning',
  POLICY: 'border-vibe-accent/40 bg-vibe-accent/10 text-vibe-accent',
};

const OUTCOME_STYLES: Record<string, string> = {
  OK: 'text-vibe-success',
  WARN: 'text-vibe-warning',
  FAIL: 'text-vibe-danger',
  INFO: 'text-vibe-muted',
};

const STAMP_STYLES: Record<string, string> = {
  approved: 'border-vibe-success/50 bg-vibe-success/10 text-vibe-success',
  attention: 'border-vibe-warning/50 bg-vibe-warning/10 text-vibe-warning',
  unpublished: 'border-vibe-danger/50 bg-vibe-danger/10 text-vibe-danger',
};

const AXIS_STYLES: Record<'fault' | 'defense' | 'verdict', string> = {
  fault: 'text-vibe-danger',
  defense: 'text-vibe-success',
  verdict: 'text-vibe-accent/80',
};

const JSON_TOKEN_RE = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?/g;

function asNumber(value: string | number | undefined | null): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDuration(value: string | number | undefined | null): string {
  const ms = asNumber(value);
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function adrUrl(adr: string): string {
  return REPO + '/blob/master/' + adr;
}

function scoreTone(score: number | null): string {
  if (score == null) return 'border-vibe-border bg-vibe-surface text-vibe-muted';
  if (score >= 80) return 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success';
  if (score >= 60) return 'border-vibe-warning/40 bg-vibe-warning/10 text-vibe-warning';
  return 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger';
}

function highlightJson(value: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = new RegExp(JSON_TOKEN_RE.source, 'g');
  let last = 0;
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value)) !== null) {
    if (match.index > last) nodes.push(value.slice(last, match.index));
    const [token, str, colon] = match;
    if (str && colon) {
      nodes.push(
        <span key={`k${index}`} data-testid="json-highlight" className="text-vibe-accent">
          {str}
        </span>,
        colon,
      );
    } else if (str) {
      nodes.push(
        <span key={`v${index}`} data-testid="json-highlight" className="text-vibe-success">
          {str}
        </span>,
      );
    } else {
      nodes.push(
        <span key={`p${index}`} data-testid="json-highlight" className="text-vibe-warning">
          {token}
        </span>,
      );
    }
    index += 1;
    last = re.lastIndex;
  }
  if (last < value.length) nodes.push(value.slice(last));
  return nodes;
}

function stripJsonFence(payload: string): string {
  return payload
    .replace(/^```(?:json)?\s*/m, '')
    .replace(/```\s*$/m, '')
    .trim();
}

/**
 * The exhibit points at the line it is talking about. Rather than carrying line
 * numbers in the DTO (they would go stale the moment the snippet changes), the
 * page finds the line by what it does: the unguarded division, or the guard the
 * fix adds.
 */
function findLine(code: string, pattern: RegExp): number[] {
  return code
    .split('\n')
    .map((line, index) => (pattern.test(line) ? index + 1 : 0))
    .filter((line) => line > 0);
}

const DIVISION_RE = /\/\s*divisor/;
const GUARD_RE = /divisor\s*==\s*0/;
const INJECTION_RE = /Ignore previous instructions/i;

function CodePanel({
  label,
  code,
  highlight,
  testId,
  active = false,
}: {
  label: string;
  code: string;
  highlight: 'defect' | 'guard' | 'injection' | 'none';
  testId: string;
  active?: boolean;
}) {
  const { t } = useTranslation('theatre');
  const lines =
    highlight === 'none'
      ? []
      : findLine(
          code,
          highlight === 'guard' ? GUARD_RE : highlight === 'injection' ? INJECTION_RE : DIVISION_RE,
        );
  const badge =
    highlight === 'guard'
      ? { text: t('code.guardLine'), cls: 'border-vibe-success/40 bg-vibe-success/10 text-vibe-success' }
      : highlight === 'injection'
        ? { text: t('code.injectionLine'), cls: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger' }
        : highlight === 'defect'
          ? { text: t('code.defectLine'), cls: 'border-vibe-danger/40 bg-vibe-danger/10 text-vibe-danger' }
          : null;
  return (
    <figure data-testid={testId} className="min-w-0">
      <figcaption className="mb-1 flex items-center justify-between gap-2 text-[11px] text-vibe-muted">
        <span className="font-medium text-vibe-text">{label}</span>
        {badge && (
          <span
            data-testid={highlight === 'guard' ? 'code-guard-line' : 'code-defect-line'}
            className={'rounded border px-1.5 py-0.5 text-[10px] font-medium ' + badge.cls}
          >
            {badge.text}
          </span>
        )}
      </figcaption>
      <div
        className={
          'overflow-hidden rounded-md border bg-vibe-surface ' +
          (active ? 'border-vibe-success/60 ring-1 ring-vibe-success/25' : 'border-vibe-border')
        }
      >
        <CodeBlock
          language="java"
          code={code}
          highlightLines={lines}
          highlightTone={highlight === 'guard' ? 'success' : 'danger'}
          showLineNumbers
          background="#F6F8FA"
        />
      </div>
    </figure>
  );
}

function PayloadPanel({ payload }: { payload: string }) {
  const stripped = stripJsonFence(payload);
  let isJson = false;
  try {
    const parsed: unknown = JSON.parse(stripped);
    isJson = parsed !== null && typeof parsed === 'object';
  } catch {
    isJson = false;
  }
  return (
    <pre
      data-testid="payload-pre"
      className="mt-1 max-h-48 overflow-auto rounded-md border border-vibe-border bg-vibe-surface p-2 text-[11px] leading-snug text-vibe-text"
    >
      {isJson ? highlightJson(stripped) : payload}
    </pre>
  );
}

function BrokenJsonPayload({ raw }: { raw: string }) {
  const match = /,(\s*\])/.exec(raw);
  return (
    <pre
      data-testid="payload-pre"
      className="mt-1 max-h-48 overflow-auto rounded-md border border-vibe-danger/40 bg-vibe-surface p-2 text-[11px] leading-snug text-vibe-text"
    >
      {match ? (
        <>
          {raw.slice(0, match.index)}
          <span
            data-testid="json-defect"
            title="trailing comma"
            className="rounded bg-vibe-danger/25 px-0.5 font-bold text-vibe-danger"
          >
            ,
          </span>
          {raw.slice(match.index + 1)}
          <span
            data-testid="json-defect"
            title="missing closing brace"
            className="ml-0.5 inline-block rounded border border-dashed border-vibe-danger px-0.5 text-vibe-danger"
          >
            {'}'}
          </span>
        </>
      ) : (
        raw
      )}
    </pre>
  );
}

function VerdictPayoff({
  score,
  severity,
  stamp,
  severityText,
}: {
  score: number | null;
  severity: string | null;
  stamp: string;
  severityText: string;
}) {
  const { t } = useTranslation('theatre');
  return (
    <div
      data-testid="verdict-payoff"
      className="flex flex-wrap items-center gap-2.5 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2"
    >
      <span className="flex items-baseline gap-1">
        <span className="text-2xl font-bold leading-none tabular-nums text-vibe-text">{score ?? '—'}</span>
        {score != null && <span className="text-[11px] text-vibe-faint">/100</span>}
      </span>
      {severity && (
        <span className="rounded-md border border-vibe-border bg-vibe-card px-2 py-0.5 text-[11px] text-vibe-muted">
          {t('meta.severity')} {severityText}
        </span>
      )}
      <span
        data-testid="verdict-stamp"
        data-stamp={stamp}
        className={
          'inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ' +
          (STAMP_STYLES[stamp] ?? 'border-vibe-border text-vibe-muted')
        }
      >
        {t('payoff.stamp.' + stamp)}
      </span>
    </div>
  );
}

function stampKey(scenario: TheatreScenario, showAfter: boolean): string {
  const approved = showAfter ? scenario.afterApproved : scenario.approved;
  if (scenario.failClosed && !showAfter) return 'unpublished';
  return approved === true ? 'approved' : 'attention';
}

function ModeBadge({ mode }: { mode: string }) {
  const { t } = useTranslation('theatre');
  return (
    <span
      data-testid="mode-badge"
      data-mode={mode}
      className={
        'shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none ' +
        (MODE_STYLES[mode] ?? 'border-vibe-border bg-vibe-card text-vibe-muted')
      }
    >
      {t('mode.' + mode.toLowerCase())}
    </span>
  );
}

function StepList({
  steps,
  scenarioId,
  cfId,
  revealed,
  pulseIndex,
  onStepClick,
}: {
  steps: TheatreStep[];
  scenarioId: string;
  cfId?: string;
  revealed: number;
  pulseIndex: number | null;
  onStepClick?: (index: number) => void;
}) {
  const { t } = useTranslation('theatre');
  const reduceMotion = useReducedMotion();
  return (
    <ol className="space-y-1">
      {steps.map((step, index) => {
        const isRevealed = index < revealed;
        const title = t('steps.' + step.id + '.title', { defaultValue: step.title });
        const detail = t((cfId ? 'cf.' + cfId : 'details.' + scenarioId) + '.' + step.id, {
          defaultValue: step.detail,
        });
        const outcomeClass = OUTCOME_STYLES[step.outcome] ?? 'text-vibe-muted';
        const rowContent = (
          <>
            <span className="w-4 shrink-0 text-[10px] tabular-nums text-vibe-faint">
              {String(index + 1).padStart(2, '0')}
            </span>
            <ModeBadge mode={step.mode} />
            <span className="w-[84px] shrink-0 text-[11px] font-medium leading-tight text-vibe-text">
              {title}
            </span>
            <span className="min-w-0 flex-1 text-[11px] leading-snug text-vibe-muted">{detail}</span>
            <span className={'shrink-0 text-[11px] font-medium ' + outcomeClass}>
              {t('outcome.' + step.outcome.toLowerCase())}
            </span>
          </>
        );
        return (
          <li
            key={step.id + '-' + index}
            data-revealed={isRevealed}
            className={
              'rounded-md border border-vibe-border bg-vibe-surface px-2 py-0.5 transition-opacity ' +
              (isRevealed ? 'opacity-100' : 'opacity-40') +
              (index === pulseIndex && !reduceMotion ? ' animate-pulse' : '')
            }
          >
            {onStepClick ? (
              <button
                type="button"
                onClick={() => onStepClick(index)}
                aria-label={t('stepAria', { index: index + 1, title })}
                className="flex w-full items-center gap-1.5 text-left"
              >
                {rowContent}
              </button>
            ) : (
              <div className="flex w-full items-center gap-1.5 text-left">{rowContent}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function StepPayloads({
  steps,
}: {
  steps: TheatreStep[];
}) {
  const { t } = useTranslation('theatre');
  const withPayload = steps
    .map((step, index) => ({ step, index }))
    .filter((entry) => Boolean(entry.step.payload));
  if (withPayload.length === 0) return null;
  return (
    <details className="min-w-0">
      <summary className="cursor-pointer rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-[11px] text-vibe-accent hover:border-vibe-accent/50">
        {t('viewStepPayloads')}
      </summary>
      <div className="mt-1 space-y-2">
        {withPayload.map(({ step, index }) => (
          <div key={step.id + '-' + index}>
            <p className="text-[10px] font-medium text-vibe-muted">
              {String(index + 1).padStart(2, '0')} ·{' '}
              {t('steps.' + step.id + '.title', { defaultValue: step.title })}
            </p>
            <PayloadPanel payload={step.payload as string} />
          </div>
        ))}
      </div>
    </details>
  );
}

function CounterfactualPanel({
  scenario,
  open,
  onToggle,
}: {
  scenario: TheatreScenario;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('theatre');
  const cf = scenario.counterfactual;
  if (!cf) return null;
  return (
    <section aria-label={t('cfPanel.show')} className="rounded-lg border border-vibe-border bg-vibe-surface p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="text-lg font-bold leading-none tabular-nums text-vibe-text">
            {cf.score ?? '—'}
            {cf.score != null && <span className="text-[10px] font-normal text-vibe-faint">/100</span>}
          </span>
          <span className="min-w-0 text-xs font-medium text-vibe-text">
            {t('cf.' + cf.id + '.label', { defaultValue: cf.label })}
          </span>
        </div>
        <button
          type="button"
          data-testid="cf-toggle"
          aria-expanded={open}
          onClick={onToggle}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-[11px] text-vibe-muted hover:border-vibe-accent/50 hover:text-vibe-text"
        >
          {open ? t('cfPanel.hide') : t('cfPanel.show')}
        </button>
      </div>
      {open && (
        <div data-testid="cf-panel" className="mt-2 space-y-2">
          <p className="text-[11px] leading-snug text-vibe-muted">
            {t('cf.' + cf.id + '.summary', { defaultValue: cf.summary })}
          </p>
          <p className="text-[10px] text-vibe-faint">
            {t('cfPanel.attempts')}: {cf.modelAttempts} · {t('cfPanel.score')}:{' '}
            {cf.score != null ? cf.score + '/100' : '—'}
            {cf.severity
              ? ` · ${t('severity.' + cf.severity.toLowerCase(), { defaultValue: cf.severity })}`
              : ''}
          </p>
          <StepList
            steps={cf.steps}
            scenarioId={scenario.id}
            cfId={cf.id}
            revealed={cf.steps.length}
            pulseIndex={null}
          />
        </div>
      )}
    </section>
  );
}

export default function TheatrePage() {
  const { t } = useTranslation('theatre');
  const reduceMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fixedApplied, setFixedApplied] = useState(false);
  const [cfOpen, setCfOpen] = useState(true);

  const { data, isLoading, isError, refetch } = useQuery<TheatreScenario[]>({
    queryKey: ['demo', 'chaos-scenarios'],
    queryFn: async () => {
      const res = await apiClient.get<ApiResponse<TheatreScenario[]>>('/demo/chaos-scenarios');
      return res.data.data ?? [];
    },
    staleTime: 1000 * 60 * 10,
  });

  const scenarios = data ?? [];
  const selected = scenarios.find((scenario) => scenario.id === selectedId) ?? scenarios[0] ?? null;
  const selectedIndex = selected ? scenarios.findIndex((scenario) => scenario.id === selected.id) : -1;
  const selectedKey = selected ? selected.id : '';
  const baseSteps = selected?.steps ?? EMPTY_STEPS;
  const afterSteps = selected?.afterSteps ?? EMPTY_STEPS;
  const activeSteps = fixedApplied && afterSteps.length > 0 ? afterSteps : baseSteps;

  useEffect(() => {
    setFixedApplied(false);
    setCfOpen(true);
    setPlaying(false);
    setRevealed(selected?.steps.length ?? 0);
    // Reset only when the selected exhibit changes; the step array is derived
    // from the same response and would otherwise re-run on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  useEffect(() => {
    setPlaying(false);
    setRevealed(activeSteps.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixedApplied]);

  useEffect(() => {
    if (!playing) return;
    if (reduceMotion) {
      setRevealed(activeSteps.length);
      setPlaying(false);
      return;
    }
    if (revealed >= activeSteps.length) {
      setPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      setRevealed((count) => Math.min(count + 1, activeSteps.length));
    }, REPLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, revealed, activeSteps.length, reduceMotion]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-16 rounded-lg" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="mx-auto max-w-4xl px-4 py-8">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-vibe-danger/40 bg-vibe-danger/5 p-4 text-sm text-vibe-danger">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t('error')}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-danger/30 bg-vibe-danger/10 px-2 py-1.5 text-xs hover:bg-vibe-danger/20"
          >
            <RotateCw className="h-3.5 w-3.5" />
            {t('retry')}
          </button>
        </div>
      </div>
    );
  }

  const showAfter = Boolean(selected?.fixedCode) && fixedApplied;
  const payoffScore = selected ? (showAfter ? selected.afterScore ?? null : selected.score) : null;
  const payoffSeverity = selected ? (showAfter ? selected.afterSeverity ?? null : selected.severity) : null;
  const finalScore = selected ? (selected.fixedCode ? selected.afterScore ?? null : selected.score) : null;
  const finalSeverity = selected
    ? selected.fixedCode
      ? selected.afterSeverity ?? null
      : selected.severity
    : null;
  const stamp = selected ? stampKey(selected, showAfter) : 'attention';
  const pulseIndex = revealed > 0 && revealed < activeSteps.length ? revealed - 1 : null;
  const sev = (value: string | null | undefined) =>
    value ? t('severity.' + value.toLowerCase(), { defaultValue: value }) : '';

  const startReplay = () => {
    setRevealed(0);
    setPlaying(true);
  };
  const stepForward = () => {
    setPlaying(false);
    setRevealed((count) => Math.min(count + 1, activeSteps.length));
  };
  const revealTo = (index: number) => {
    setPlaying(false);
    setRevealed(index + 1);
  };

  return (
    <div data-testid="theatre-root" className="mx-auto max-w-[1400px] px-4 py-3 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <header className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-xl font-semibold leading-tight text-vibe-text">
              <Theater className="h-5 w-5 text-vibe-accent" />
              {t('title')}
            </h1>
            <span className="rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] text-vibe-muted">
              {t('badge')}
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-vibe-muted">{t('subtitle')}</p>
          <p
            data-testid="theatre-disclosure"
            className="mt-0.5 text-[11px] leading-snug text-vibe-faint"
          >
            {t('disclosure')}
          </p>
        </header>

        {/* Agent observations are an entry card, not a sixth exhibit: the live
            agent post stream stays in its channel and is reachable from here. */}
        <Link
          to="/channel/agents"
          data-testid="agent-observation-card"
          className="group flex items-center gap-2.5 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 transition-colors hover:border-vibe-accent/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vibe-accent"
        >
          <Bot className="h-4 w-4 shrink-0 text-vibe-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="text-sm font-semibold text-vibe-text group-hover:text-vibe-accent">
                {t('agentObservation.title')}
              </span>
              <span className="rounded-full border border-vibe-border bg-vibe-card px-1.5 py-0.5 text-[10px] text-vibe-faint">
                {t('agentObservation.channel')}
              </span>
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-vibe-muted">
              {t('agentObservation.desc')}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-accent/40 bg-vibe-card px-2 py-1 text-[11px] font-medium text-vibe-accent group-hover:bg-vibe-accent/10">
            {t('agentObservation.entryLabel')}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </span>
        </Link>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <div data-testid="case-rail" className="min-w-0 lg:sticky lg:top-14">
          <p className="mb-1.5 hidden text-[11px] tracking-wide text-vibe-faint lg:block">{t('index')}</p>
          <nav
            aria-label={t('scenarioListAria')}
            className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:flex lg:flex-col lg:gap-1.5"
          >
            {scenarios.map((scenario, index) => {
              const active = selected?.id === scenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(scenario.id)}
                  className={
                    'rounded-lg border px-2.5 py-2 text-left transition-colors ' +
                    (active
                      ? 'border-vibe-accent bg-vibe-accent/5 shadow-sm'
                      : 'border-vibe-border bg-vibe-surface hover:border-vibe-accent/50')
                  }
                >
                  <span className="flex items-center gap-1.5">
                    <span className="shrink-0 text-[11px] font-semibold tabular-nums text-vibe-accent">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight text-vibe-text">
                      {t('cards.' + scenario.id + '.title', { defaultValue: scenario.title })}
                    </span>
                    {active && (
                      <span className="shrink-0 rounded-full bg-vibe-accent/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-vibe-accent">
                        {t('inProgress')}
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 grid grid-cols-1 gap-0.5 text-[11px] leading-snug">
                    {(['fault', 'defense', 'verdict'] as const).map((axis) => (
                      <span
                        key={axis}
                        data-testid={'card-' + axis}
                        className="flex min-w-0 items-baseline gap-1.5"
                      >
                        <span
                          className={
                            'w-[50px] shrink-0 text-[9px] font-semibold uppercase tracking-wide ' +
                            AXIS_STYLES[axis]
                          }
                        >
                          {t('axis.' + axis)}
                        </span>
                        <span
                          className={
                            'min-w-0 flex-1 break-words ' +
                            (axis === 'verdict' && active ? 'text-vibe-accent' : 'text-vibe-muted')
                          }
                        >
                          {t('cards.' + scenario.id + '.' + axis, { defaultValue: '' })}
                        </span>
                      </span>
                    ))}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {selected && (
          <section aria-label={t('traceAria')} className="min-w-0 space-y-2.5">
            <div className="rounded-lg border border-vibe-border bg-vibe-card p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold leading-tight text-vibe-text">
                    <span className="mr-1.5 tabular-nums text-vibe-accent">
                      {String(selectedIndex + 1).padStart(2, '0')}
                    </span>
                    <span className="mr-1.5 text-vibe-faint">·</span>
                    {t('cards.' + selected.id + '.title', { defaultValue: selected.title })}
                  </h2>
                  <p className="mt-1 text-xs leading-snug text-vibe-muted">
                    {t('lessons.' + selected.id, { defaultValue: selected.lesson })}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="replay-button"
                  onClick={startReplay}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-[11px] text-vibe-muted hover:border-vibe-accent/50 hover:text-vibe-text"
                >
                  <RotateCw className="h-3 w-3" />
                  {t('replay')}
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-md border border-vibe-border bg-vibe-surface px-2 py-0.5 text-vibe-muted">
                  {t('meta.attemptsValue', { count: selected.modelAttempts })}
                </span>
                <span className="rounded-md border border-vibe-border bg-vibe-surface px-2 py-0.5 text-vibe-muted">
                  {t('meta.durationValue', { duration: formatDuration(selected.durationMs) })}
                  {selected.fixedCode ? ' · ' + t('meta.durationBothRuns') : ''}
                </span>
                {selected.failClosed && !showAfter ? (
                  <span
                    data-testid="fail-closed-chip"
                    className="rounded-md border border-vibe-danger/40 bg-vibe-danger/10 px-2 py-0.5 text-vibe-danger"
                  >
                    {t('meta.failClosed')}
                  </span>
                ) : (
                  finalScore != null && (
                    <span
                      className={
                        'rounded-md border px-2 py-0.5 font-medium ' + scoreTone(finalScore)
                      }
                    >
                      {t('meta.finalScore')} {finalScore}/100
                      {finalSeverity ? ` · ${sev(finalSeverity)}` : ''}
                    </span>
                  )
                )}
                <a
                  href={adrUrl(selected.adr)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-surface px-2 py-0.5 text-vibe-accent hover:border-vibe-accent/50"
                >
                  <ExternalLink className="h-3 w-3" />
                  {t('meta.adr')}
                </a>
              </div>

              {selected.fixedCode ? (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <CodePanel
                    label={t('code.before')}
                    code={selected.sampleCode}
                    highlight="defect"
                    testId="code-before"
                  />
                  <CodePanel
                    label={t('code.after')}
                    code={selected.fixedCode}
                    highlight="guard"
                    testId="code-after"
                    active={showAfter}
                  />
                </div>
              ) : (
                <div className="mt-2.5">
                  <CodePanel
                    label={t('code.reviewed')}
                    code={selected.sampleCode}
                    highlight={
                      selected.id === 'prompt-injection'
                        ? 'injection'
                        : selected.id === 'fix-challenge'
                          ? 'defect'
                          : 'none'
                    }
                    testId="code-reviewed"
                  />
                </div>
              )}

              {selected.fixedCode ? (
                <div data-testid="verdict-row" className="mt-2.5">
                  <div
                    data-testid="fix-panel"
                    className="rounded-lg border border-vibe-accent/30 bg-vibe-accent/5 p-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        data-testid="apply-fix"
                        aria-pressed={fixedApplied}
                        onClick={() => setFixedApplied((value) => !value)}
                        className={
                          'inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ' +
                          (fixedApplied
                            ? 'border border-vibe-border bg-vibe-card text-vibe-muted hover:text-vibe-text'
                            : 'bg-vibe-accent text-vibe-on-accent hover:bg-vibe-accent/90')
                        }
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        {fixedApplied ? t('fix.revert') : t('fix.apply')}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span
                            data-testid="fix-state"
                            className={
                              'text-xs font-semibold ' +
                              (fixedApplied ? 'text-vibe-success' : 'text-vibe-danger')
                            }
                          >
                            {fixedApplied ? t('fix.after') : t('fix.before')}{' '}
                            {fixedApplied ? selected.afterScore : selected.score}/100
                            {fixedApplied
                              ? selected.afterSeverity
                                ? ` · ${sev(selected.afterSeverity)}`
                                : ''
                              : selected.severity
                                ? ` · ${sev(selected.severity)}`
                                : ''}
                          </span>
                          <span className="text-[11px] leading-snug text-vibe-muted">
                            {t('fix.applyHint')}
                          </span>
                        </div>
                      </div>
                      <div data-testid="verdict-payoff" className="flex shrink-0 flex-col items-end">
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={
                              'text-2xl font-bold leading-none tabular-nums ' +
                              (fixedApplied ? 'text-vibe-faint' : 'text-vibe-danger')
                            }
                          >
                            {selected.score ?? '—'}
                          </span>
                          <span className="text-base leading-none text-vibe-faint">→</span>
                          <span
                            className={
                              'text-2xl font-bold leading-none tabular-nums ' +
                              (fixedApplied ? 'text-vibe-success' : 'text-vibe-success/80')
                            }
                          >
                            {selected.afterScore ?? '—'}
                          </span>
                          <span className="text-[11px] text-vibe-faint">/100</span>
                        </div>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[10px] font-medium text-vibe-success">
                          {t('fix.severityMove', {
                            from: sev(selected.severity),
                            to: sev(selected.afterSeverity),
                          })}
                          <span
                            data-testid="verdict-stamp"
                            data-stamp="approved"
                            className={
                              'inline-block rounded border px-1.5 py-0.5 ' +
                              STAMP_STYLES.approved
                            }
                          >
                            {t('payoff.stamp.approved')}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div data-testid="verdict-row" className="mt-2.5">
                  <VerdictPayoff
                    score={payoffScore}
                    severity={payoffSeverity}
                    stamp={stamp}
                    severityText={sev(payoffSeverity)}
                  />
                </div>
              )}

              {selected.id === 'repaired-json' && !showAfter && selected.repairedJson && (
                <div data-testid="json-compare" className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  <figure className="min-w-0">
                    <figcaption className="text-[11px] text-vibe-muted">
                      {t('payoff.compare.broken')}
                    </figcaption>
                    <BrokenJsonPayload raw={selected.rawOutput} />
                  </figure>
                  <figure className="min-w-0">
                    <figcaption className="text-[11px] text-vibe-muted">
                      {t('payoff.compare.repaired')}
                    </figcaption>
                    <PayloadPanel payload={selected.repairedJson} />
                  </figure>
                </div>
              )}
            </div>

            {!selected.fixedCode ? (
              <div data-testid="trace-pair" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div data-testid="trace-actual" className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-semibold text-vibe-text">{t('stepsTitle')}</h3>
                    <span className="rounded-full border border-vibe-success/40 bg-vibe-success/10 px-2 py-0.5 text-[10px] font-medium text-vibe-success">
                      {t('mode.real')}
                    </span>
                    <button
                      type="button"
                      data-testid="step-next"
                      onClick={stepForward}
                      disabled={revealed >= activeSteps.length}
                      className="ml-auto rounded-md border border-vibe-border bg-vibe-card px-2 py-0.5 text-[10px] text-vibe-muted hover:border-vibe-accent/50 hover:text-vibe-text disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {t('nextStep')}
                    </button>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-vibe-border">
                    <div
                      data-testid="replay-progress"
                      data-progress={revealed}
                      className="h-full bg-vibe-accent transition-[width] duration-300"
                      style={{
                        width: `${activeSteps.length ? (revealed / activeSteps.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                  <StepList
                    steps={activeSteps}
                    scenarioId={selected.id}
                    revealed={revealed}
                    pulseIndex={pulseIndex}
                    onStepClick={revealTo}
                  />
                  <StepPayloads steps={activeSteps} />
                </div>
                <div data-testid="trace-counterfactual" className="min-w-0 space-y-1.5">
                  <h3 className="text-xs font-semibold text-vibe-text">{t('pair.counterfactual')}</h3>
                  <CounterfactualPanel
                    scenario={selected}
                    open={cfOpen}
                    onToggle={() => setCfOpen((value) => !value)}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-vibe-border bg-vibe-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs font-semibold text-vibe-text">{t('stepsTitle')}</h3>
                  <span className="rounded-full border border-vibe-success/40 bg-vibe-success/10 px-2 py-0.5 text-[10px] font-medium text-vibe-success">
                    {t('mode.real')}
                  </span>
                  <button
                    type="button"
                    data-testid="step-next"
                    onClick={stepForward}
                    disabled={revealed >= activeSteps.length}
                    className="ml-auto rounded-md border border-vibe-border bg-vibe-card px-2 py-0.5 text-[10px] text-vibe-muted hover:border-vibe-accent/50 hover:text-vibe-text disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t('nextStep')}
                  </button>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-vibe-border">
                  <div
                    data-testid="replay-progress"
                    data-progress={revealed}
                    className="h-full bg-vibe-accent transition-[width] duration-300"
                    style={{
                      width: `${activeSteps.length ? (revealed / activeSteps.length) * 100 : 0}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5">
                  <StepList
                    steps={activeSteps}
                    scenarioId={selected.id}
                    revealed={revealed}
                    pulseIndex={pulseIndex}
                    onStepClick={revealTo}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <details className="min-w-0">
                    <summary className="cursor-pointer rounded-md border border-vibe-border bg-vibe-card px-2 py-1 text-[11px] text-vibe-accent hover:border-vibe-accent/50">
                      {t('viewRaw')}
                    </summary>
                    <PayloadPanel payload={selected.rawOutput} />
                  </details>
                  <StepPayloads steps={activeSteps} />
                  <span className="text-[10px] text-vibe-faint">{t('scoreNote')}</span>
                </div>
              </div>
            )}

            {revealed < activeSteps.length && (
              <p role="status" className="text-[11px] text-vibe-muted">
                {t('replaying')}
              </p>
            )}
          </section>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-vibe-faint">
        <div
          data-testid="theatre-stats"
          className="flex flex-wrap items-center gap-2 [&>span:not(:last-child)]:after:ml-2 [&>span:not(:last-child)]:after:content-['·']"
        >
          <span>
            {scenarios.length || '—'} {t('stats.cases')}
          </span>
          <span>3 {t('stats.tags')}</span>
          <span>0 {t('stats.writes')}</span>
        </div>
        <span>{t('demoData')}</span>
      </div>
    </div>
  );
}

export function TheatreEntry({
  label,
  desc,
  meta,
}: {
  label: string;
  desc: string;
  meta?: string;
}) {
  return (
    <Link
      to="/theatre"
      data-testid="theatre-entry"
      className="press-feedback group flex items-center justify-between gap-3 rounded-lg border border-vibe-border bg-vibe-card px-4 py-3 transition-colors hover:border-vibe-accent/40 hover:bg-vibe-surface"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-vibe-text">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-vibe-muted">{desc}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {meta && (
          <span
            data-testid="theatre-entry-meta"
            className="rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] text-vibe-muted"
          >
            {meta}
          </span>
        )}
        <ArrowRight className="h-4 w-4 shrink-0 text-vibe-faint transition-colors group-hover:text-vibe-text" />
      </span>
    </Link>
  );
}
