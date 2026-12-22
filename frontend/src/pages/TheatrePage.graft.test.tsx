import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import TheatrePage from './TheatrePage';
import { apiClient } from '../api/client';

vi.stubGlobal('matchMedia', (query: string) => ({
  matches: true,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiClient: { get: vi.fn() },
}));

const get = vi.mocked(apiClient.get);

const SCENARIO = {
  id: 'fix-challenge',
  title: 'Apply the fix yourself',
  subtitle: 'A divide-by-zero slips through.',
  lesson: 'The verdict moves because the code moved.',
  sampleCode: 'public int divide(int value, int divisor) {\n    return value / divisor;\n}',
  promptPreview: '---BEGIN CODE---\nint x = 1;',
  rawOutput: '{"score": 30}',
  repairedJson: '{"score": 30}',
  score: 30,
  severity: 'high',
  approved: false,
  modelAttempts: 1,
  durationMs: '20',
  failClosed: false,
  steps: [
    { id: 'input', title: 'Input accepted', detail: 'd', mode: 'REAL', outcome: 'OK', payload: null, offsetMs: '0' },
    { id: 'verdict', title: 'Verdict recorded', detail: 'd', mode: 'REAL', outcome: 'OK', payload: null, offsetMs: '400' },
  ],
  adr: 'docs/adr/0012-the-review-pipeline-is-pluggable-at-two-seams.md',
  fixedCode: 'if (divisor == 0) { throw new IllegalArgumentException("no"); }',
  afterScore: 90,
  afterSeverity: 'low',
  afterApproved: true,
  afterSteps: [
    { id: 'input', title: 'Fixed input accepted', detail: 'd', mode: 'REAL', outcome: 'OK', payload: null, offsetMs: '0' },
  ],
  counterfactual: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TheatrePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TheatrePage graft: agent observations as an entry card', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('en');
    get.mockReset();
    get.mockImplementation(async (url: string) => {
      if (url === '/demo/chaos-scenarios') {
        return { data: { code: 200, data: [SCENARIO] } } as never;
      }
      throw new Error('unexpected request: ' + url);
    });
  });

  it('keeps the five-exhibit theatre body and adds an agent-observation entry card linking to the live channel', async () => {
    renderPage();

    const card = await screen.findByTestId('agent-observation-card');
    expect(card).toHaveAttribute('href', '/channel/agents');
    expect(within(card).getByText('Agent observations')).toBeInTheDocument();
    expect(within(card).getByText(/Agent Practice channel/i)).toBeInTheDocument();

    // The stats row still owns exactly its three cells; the entry card sits outside it.
    const stats = screen.getByTestId('theatre-stats');
    expect(stats.children).toHaveLength(3);
    expect(within(stats).queryByTestId('agent-observation-card')).not.toBeInTheDocument();

    // The playable exhibit rail is still the main body.
    const rail = screen.getByTestId('case-rail');
    expect(within(rail).getByRole('button', { name: /Apply the fix yourself/ })).toBeInTheDocument();
    const verdictRow = screen.getByTestId('verdict-row');
    expect(within(verdictRow).getByTestId('apply-fix')).toBeInTheDocument();
  });
});
