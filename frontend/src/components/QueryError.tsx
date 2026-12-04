import { AlertCircle, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { serverErrorMessage } from '../api/serverErrorMessage';

interface QueryErrorProps {
  message: string;
  error?: unknown;
  onRetry: () => void;
  className?: string;
}

/**
 * A failure surface that replaces one query's data, not the page. It exists so
 * a failed read cannot fall through to the same copy as a successful empty
 * result, and its retry is wired to that query's own `refetch`.
 */
export default function QueryError({ message, error, onRetry, className = '' }: QueryErrorProps) {
  const { t } = useTranslation();
  const detail = error ? serverErrorMessage(error, message) : null;

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-lg border border-vibe-danger/40 bg-vibe-danger/5 p-4 ${className}`}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-medium text-vibe-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {message}
        </p>
        {detail && <p className="mt-1 pl-6 text-xs text-vibe-danger/80">{detail}</p>}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-vibe-danger/30 bg-vibe-danger/10 px-2 py-1.5 text-xs text-vibe-danger transition-colors hover:bg-vibe-danger/20"
      >
        <RotateCw className="h-3.5 w-3.5" />
        {t('common:retry')}
      </button>
    </div>
  );
}
