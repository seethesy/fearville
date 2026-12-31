// Storyteller and player controls for Divine Celestials.
import {
  tableRoles,
  type Game,
  type Field,
  type NightChoice,
  type Option,
} from '../types.ts';
export const select = (
  key: string,
  label: string,
  options: Option[],
  value = '',
  required = false,
): Field => ({ key, label, type: 'select', options, value, required });
export const check = (key: string, label: string, value = false): Field => ({
  key,
  label,
  type: 'checkbox',
  value,
});
export const text = (
  key: string,
  label: string,
  value = '',
  hint = '',
): Field => ({
  key,
  label,
  type: 'textarea',
  value,
  ...(hint ? { hint } : {}),
});
/** Whether an ability its player only confirms is used: their answer stands,
 * and with none the Storyteller records it. */
export const usedField = (
  label: string,
  choice: NightChoice | null | undefined,
): Field =>
  select(
    'invoke',
    label,
    [
      { value: 'yes', label: 'Used' },
      { value: 'no', label: 'Not used' },
    ],
    choice && !choice.pass ? 'yes' : 'no',
  );
export const none = [{ value: '', label: 'None' }];
export const yesNo = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];
/** The roles somebody at this table may have, as a list to pick from. */
export const roleList = (
  g: Game,
  filter: (id: string) => boolean = () => true,
) =>
  tableRoles(g)
    .filter((r) => filter(r.id))
    .map((r) => ({ value: r.id, label: r.name }));
