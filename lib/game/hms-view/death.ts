// Storyteller and player controls for Divine Celestials.
import {
  CURSES,
  type Game,
  type DeathItem,
  type Player,
  type Field,
  type Option,
} from '../types.ts';
import { nameOf, healthy } from '../engine/shared.ts';
import { hms } from '../rules/shared.ts';

import { fateweaverFor } from '../rules/death.ts';
import { redGiantOptions } from '../hms/death.ts';
import { AURORA_FIELD, auroraCount, auroraDeath } from '../hms/aurora.ts';
import { celestialDrunkOptions, isWorkingCelestial } from '../hms/celestial.ts';
import { isisSaves, livesHeld } from '../hms/isis.ts';
import { listKey, tulipDeath } from '../hms/red-tulip.ts';

import { select, none, check, roleList, yesNo } from './fields.ts';
export function celestialDeathFields(
  g: Game,
  d: DeathItem,
  v: Player,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const s = hms(g);
  const weaver = !d.redirected ? fateweaverFor(g, v) : undefined;
  if (weaver)
    fields.push(
      select(
        'fateweaver',
        `Fateweaver ${weaver.name}: redirect to${healthy(weaver) ? '' : ' (impaired)'}`,
        none.concat(
          ps.filter(
            (o) =>
              o.value !== v.id &&
              g.players.some((p) => p.id === o.value && p.alive),
          ),
        ),
        weaver.pref && weaver.pref !== v.id ? weaver.pref : '',
      ),
    );
  const con = s.constellation;
  if (con?.linked && con.members.includes(v.id))
    for (const m of con.members)
      if (m !== v.id && g.players.some((p) => p.id === m && p.alive))
        fields.push(
          check('link_' + m, `Constellation link: ${nameOf(g, m)} also dies`),
        );
  if (v.role === 'zealot')
    fields.push(
      select(
        'zealotRole',
        'Zealot: ability the Storyteller gains',
        none.concat(roleList(g)),
        '',
        true,
      ),
    );
  if (d.cause === 'execution' && isWorkingCelestial(g, v))
    fields.push(
      select(
        'celestialDrunk',
        'Celestial: uncursed Villager who becomes Drunk',
        none.concat(
          ps.filter((o) =>
            celestialDrunkOptions(g, v).some((p) => p.id === o.value),
          ),
        ),
        '',
        celestialDrunkOptions(g, v).length > 0,
      ),
    );
  // The executed Red Giant tells the Storyteller their pick.
  if (v.role === 'redgiant' && d.cause === 'execution')
    fields.push(
      select(
        'redGiantFear',
        'Red Giant: living player they fear until the next dawn (their private pick)',
        none.concat(
          ps.filter((o) => redGiantOptions(g, v).some((p) => p.id === o.value)),
        ),
        '',
        healthy(v) && redGiantOptions(g, v).length > 0,
      ),
    );
  if (tulipDeath(g, v, d) === 'fails') {
    for (const curse of CURSES)
      fields.push(
        select(
          listKey(curse.id),
          `Red Tulip: does their list show ${curse.name}?`,
          yesNo,
          '',
          true,
        ),
      );
    notes.push(
      'The Red Tulip is impaired. Choose the curses their page lists: whichever they pick, nothing breaks. With none, they are told that no living Villager is cursed.',
    );
  }
  const aurora = auroraDeath(g, v, d);
  const count = aurora && auroraCount(g, v);
  if (count && aurora === 'works')
    notes.push(
      `Everyone will hear that ${v.name} was the Aurora and that ${count.evil} of those who voted for them ${count.evil === 1 ? 'is' : 'are'} Evil.`,
    );
  if (count && aurora === 'fails' && count.yes) {
    fields.push(
      select(
        AURORA_FIELD,
        'Aurora: how many Evil players does everyone hear voted for them?',
        Array.from({ length: count.yes + 1 }, (_, n) => ({
          value: String(n),
          label: String(n),
        })),
        '',
        true,
      ),
    );
    notes.push(
      `The Aurora is impaired, so the number is yours to choose. The true one is ${count.evil}.`,
    );
  }
  const held = v.role === 'isis' ? livesHeld(g, v) : [];
  if (held.length)
    notes.push(
      `${held.map((p) => p.name).join(', ')} came back to life through ${v.name} (Isis)${healthy(v) ? ' and will die too' : ', who is impaired, so they live on'}.`,
    );
  if (weaver)
    notes.push(
      `${weaver.name} is the Fateweaver next to them and may redirect this death once.`,
    );
}
/** What else follows if this death happens. */
export function celestialDeathNotes(
  g: Game,
  d: DeathItem,
  v: Player,
  notes: string[],
) {
  if (v.role === 'nightmare' && d.cause === 'execution')
    notes.push('An executed Nightmare haunts a player from the next night.');
  if (tulipDeath(g, v, d) === 'works')
    notes.push(
      `${v.name} (Red Tulip) will be told which curses are in play and choose one to break.`,
    );
  for (const p of g.players)
    if (p.role === 'starcrossed' && p.charge === v.id && p.alive)
      notes.push(
        `${v.name} is the lover of ${p.name} (Star-crossed), who can be killed once they are gone.`,
      );
  for (const p of isisSaves(g, v))
    notes.push(
      `${p.name} (Isis) brings ${v.name} back at the next dawn${healthy(p) ? '' : ', but they are impaired now, so they don’t'}.`,
    );
  // The Guardian Angel's ward returns once.
  const angel = g.players.find(
    (q) =>
      q.role === 'guardianangel' && q.charge === v.id && q.alive && !q.used,
  );
  if (angel)
    notes.push(
      `${angel.name} (Guardian Angel) watches over ${v.name}: if they die, they return at the next dawn${healthy(angel) ? '' : ' (the Angel is impaired, so they don’t)'}.`,
    );
}
