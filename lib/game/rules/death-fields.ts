import { rulesFor } from '../engine/script.ts';
// Storyteller and player controls for Divine Celestials.
import {
  role,
  type Game,
  type Field,
  type Control,
  type Option,
} from '../types.ts';

import { team } from '../rules/shared.ts';
import { pendingDeath } from '../rules/night.ts';
import { preventedBy } from '../rules/death.ts';

import { select } from './fields.ts';
export function deathControl(g: Game, ps: Option[]): Control | null {
  const d = pendingDeath(g);
  if (!d) return null;
  if (d.bodyguard && d.bodyguard.decision === undefined) return null;
  const v = g.players.find((p) => p.id === d.player)!;
  const reason = preventedBy(g, d);
  const fields: Field[] = [
    select(
      'death',
      'Death',
      [{ value: d.id, label: `${v.name} · ${d.cause}` }],
      d.id,
      true,
    ),
    select('outcome', 'Outcome', [
      {
        value: '',
        label: `Use suggested result (${reason ? 'survives: ' + reason : 'dies'})`,
      },
      { value: 'kill', label: 'Dies (override if needed)' },
      { value: 'spare', label: 'Survives (override if needed)' },
    ]),
  ];
  const notes = [`${v.name} (${role(v.role)?.name}) · ${d.cause}.`];
  if (reason)
    notes.push(
      reason === d.spare ? `They live: ${reason}.` : `Prevented by ${reason}.`,
    );
  rulesFor(g).deathFields(g, d, v, ps, fields, notes);
  rulesFor(g).deathNotes(g, d, v, notes);
  if (team(v.role) === 'demon') notes.push('The Horror dying means good wins.');
  return {
    action: 'resolveDeath',
    title: 'Resolve death · ' + v.name,
    description: notes.join(' '),
    fields,
    danger: true,
  };
}
