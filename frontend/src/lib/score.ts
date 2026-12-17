/**
 * The single place that clamps a stored review score to the 0-100 domain
 * every surface prints.
 *
 * <p>Scores are stored on 0-100 across the API, seed data and model prompts.
 * There is no 0-10 compatibility branch: a legacy row is data to migrate, not
 * something the UI silently guesses at.</p>
 */
export function normalizeReviewScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(100, Math.max(0, Math.round(score)));
}
