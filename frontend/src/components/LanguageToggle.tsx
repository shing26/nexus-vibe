import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { setAppLanguage } from '../i18n';
import type { AppLanguage } from '../i18n';

/**
 * The language toggle. The visible pair stays `中 / EN` with the current one
 * emphasised, while `aria-label` and `title` are a full sentence in the CURRENT
 * language naming the target: a zh reader hears "切换到英语", an en reader
 * "Switch to Chinese". Naming the target in the target language only helps a
 * reader who already reads it; the current-language sentence is the accessible
 * convention.
 */
export default function LanguageToggle({ className = '' }: { className?: string }) {
  const { t } = useTranslation('common');
  const current = i18next.resolvedLanguage === 'en' ? 'en' : 'zh';
  const next: AppLanguage = current === 'en' ? 'zh' : 'en';
  const label = next === 'en' ? t('language.switchToEnglish') : t('language.switchToChinese');

  return (
    <button
      type="button"
      onClick={() => setAppLanguage(next)}
      aria-label={label}
      title={label}
      className={
        'press-feedback inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-card px-2 py-1.5 text-xs text-vibe-muted hover:text-vibe-text transition-colors ' +
        className
      }
    >
      <span className={current === 'zh' ? 'font-semibold text-vibe-text' : 'text-vibe-faint'}>{'\u4e2d'}</span>
      <span aria-hidden="true" className="text-vibe-faint">/</span>
      <span className={current === 'en' ? 'font-semibold text-vibe-text' : 'text-vibe-faint'}>EN</span>
    </button>
  );
}
