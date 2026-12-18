// The two fields every report carries: why, and an optional note. Imports
// only the engine's check, so unit tests load it directly.
import { requireThat } from '../game/engine.ts';

export const REPORT_REASONS = [
  'harassment',
  'hate',
  'sexual',
  'spam',
  'cheating',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function reasonOf(value: unknown): ReportReason {
  requireThat(
    REPORT_REASONS.includes(value as ReportReason),
    'Choose a reason for the report.',
  );
  return value as ReportReason;
}
export function noteOf(value: unknown) {
  const note = typeof value === 'string' ? value.trim() : '';
  requireThat(note.length <= 500, 'Keep the note under 500 characters.');
  return note;
}
