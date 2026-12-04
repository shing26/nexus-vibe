import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import QueryError from './QueryError';

describe('QueryError', () => {
  it('announces the failed query and retries through its own handler', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <QueryError
        message="Failed to load held comments"
        error={new Error('network down')}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load held comments');
    expect(screen.getByText('network down')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry/i }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
