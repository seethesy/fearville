import { type Field, type Option } from '../types.ts';
export const select = (
  key: string,
  label: string,
  options: Option[],
  value = '',
  required = false,
): Field => ({ key, label, type: 'select', options, value, required });
export const input = (
  key: string,
  label: string,
  value = '',
  type: Field['type'] = 'text',
): Field => ({ key, label, type, value });
export const check = (key: string, label: string, value = false): Field => ({
  key,
  label,
  type: 'checkbox',
  value,
});
export const num = (
  key: string,
  label: string,
  value: number,
  min = 1,
  max = 3600,
): Field => ({ key, label, type: 'number', value, min, max, required: true });
export const optional = [{ value: '', label: 'None' }];
/** The answer that a death is not moved to anybody, where one is required. */
export const NOBODY = 'none';
export const overrideFields: Field[] = [
  check('override', 'Override standard rules'),
];
export type AddControl = (
  action: string,
  title: string,
  description: string,
  fields?: Field[],
  danger?: boolean,
) => void;
/** Vote dialog value for a player: their recorded vote, else Abstain ('null'). */
export const voteChoice = (
  votes: Record<string, boolean | null> | undefined,
  player: string | undefined,
) =>
  String(
    player && votes && Object.hasOwn(votes, player) ? votes[player] : null,
  );
