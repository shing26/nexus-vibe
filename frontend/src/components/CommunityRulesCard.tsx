import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { COMMUNITY_RULES_URL } from '../links';

/**
 * The community's rules card. Every rule here describes behaviour that already
 * exists in the product (review eligibility, re-review on edit, critical-word
 * audit holds, evidence quotes) — no promises the backend does not keep.
 */
export default function CommunityRulesCard() {
  const { t } = useTranslation('home');
  const rules = [
    t('rules.rule1'),
    t('rules.rule2'),
    t('rules.rule3'),
    t('rules.rule4'),
    t('rules.rule5'),
    t('rules.rule6'),
  ];
  return (
    <section
      data-testid="community-rules-card"
      className="rounded-lg border border-vibe-border bg-vibe-surface"
    >
      <div className="flex items-start gap-2.5 border-b border-vibe-border px-3 py-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-vibe-border bg-vibe-card">
          <ShieldCheck className="h-4 w-4 text-vibe-accent" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-vibe-text">{t('rules.title')}</h2>
          <p className="mt-0.5 text-[11px] leading-snug text-vibe-muted">{t('rules.subtitle')}</p>
        </div>
      </div>
      <ol className="space-y-1 px-3 py-2 text-[11px] leading-snug text-vibe-muted">
        {rules.map((rule, index) => (
          <li key={index} className="flex gap-2">
            <span className="shrink-0 font-mono text-vibe-faint">{index + 1}.</span>
            <span>{rule}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 border-t border-vibe-border px-3 py-1.5">
        <p className="text-[10px] leading-snug text-vibe-faint">{t('rules.footer')}</p>
        <a
          href={COMMUNITY_RULES_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-vibe-accent hover:underline"
        >
          {t('rules.full')}
        </a>
      </div>
    </section>
  );
}
