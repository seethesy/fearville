// Storyteller and player controls for Divine Celestials.
import {
  role,
  type Game,
  type Player,
  type Field,
  type Option,
} from '../types.ts';
import { nameOf, healthy } from '../engine/shared.ts';
import {
  hms,
  actorOf,
  ST,
  team,
  livingNeighbors,
  isMoon,
  werewolfCap,
  actsAs,
  registersEvil,
  ok,
  type Task,
} from '../rules/shared.ts';
import {
  suggestions,
  astrologistSuggestion,
  haloReport,
  insomniacReport,
} from '../hms/suggestions.ts';

import { fracturedFields, curseVisitFields } from '../rules/fields.ts';
import { select, none, roleList, text } from './fields.ts';
// One Villager role a night. The true answer stands ready for a player whose
// ability works; a player who may be told something false gets no role
// filled in.
function astrologistFields(
  g: Game,
  t: Task,
  p: Player | null,
  fields: Field[],
  notes: string[],
) {
  const sug = astrologistSuggestion(g, t);
  fields.push(
    select(
      'reveal1',
      'Villager role to show',
      none.concat({ value: 'none', label: 'Show nothing' }, roleList()),
      p && ok(p) ? sug || 'none' : '',
    ),
  );
  notes.push(
    sug
      ? 'Show a Villager role in play, not their own and not shown before.'
      : 'No Villager role is left to show, so the stars show nothing.',
  );
}
// An Angel whose ability fails may be told another Villager role.
function guardianAngelFields(
  g: Game,
  p: Player | null,
  fields: Field[],
  notes: string[],
) {
  const ward = g.players.find((q) => q.id === p?.charge);
  if (!ward || !p) return;
  if (!ok(p))
    fields.push(
      select(
        'reveal',
        'Role to name as the ward’s',
        none.concat(roleList((id) => team(id) === 'townsfolk')),
        '',
        true,
      ),
    );
  notes.push(`The ward is ${ward.name}, the ${role(ward.role)?.name}.`);
}
const namesOr = (ps: Player[]) => ps.map((q) => q.name).join(', ') || 'nobody';
// The living neighbors behind the number the Insomniac or the Halo is told.
function countedNeighbors(
  g: Game,
  r: string,
  p: Player | null,
  target: string | undefined,
): string[] {
  if (r === 'insomniac' && p) {
    const { near, out } = insomniacReport(g, p);
    return [
      `Living neighbors: ${namesOr(near)}. Visited someone: ${namesOr(out)}.`,
    ];
  }
  const q = r === 'halo' && g.players.find((x) => x.id === target);
  if (!q) return [];
  const { near, evil } = haloReport(g, q);
  return [
    `Living neighbors of ${q.name}: ${namesOr(near)}. Evil: ${namesOr(evil)}.`,
  ];
}
export function celestialFields(
  g: Game,
  t: Task,
  ps: Option[],
  fields: Field[],
  notes: string[],
  chosen: (string | undefined)[],
) {
  const s = hms(g),
    choice = g.nightChoices?.[t.key],
    r = t.role,
    p = t.player ? actorOf(g, t.player) : null,
    count = chosen.length;
  switch (r) {
    case 'astrologist':
      astrologistFields(g, t, p, fields, notes);
      break;
    case 'stargazer':
      if (count) break;
    // falls through: later nights learn who visited the watched player
    case 'quasar':
    case 'oracle':
    case 'halo':
    case 'comet':
    case 'astronaut':
    case 'insomniac': {
      const sug = suggestions(g, t, choice);
      fields.push(
        text(
          'info',
          'Information (blank uses the calculation)',
          '',
          sug ? 'Calculated: ' + sug : '',
        ),
      );
      if (sug) notes.push('Calculated: ' + sug);
      notes.push(...countedNeighbors(g, r, p, chosen[0]));
      break;
    }
    case 'guardianangel':
      guardianAngelFields(g, p, fields, notes);
      break;
    case 'asterism': {
      // The Storyteller picks the three players.
      const others = ps.filter((o) => o.value !== p?.id);
      for (const [i, key] of ['star1', 'star2', 'star3'].entries())
        fields.push(
          select(key, `Constellation player ${i + 1}`, none.concat(others), ''),
        );
      const evil = g.players
        .filter((q) => q.id !== p?.id && registersEvil(g, q))
        .map((q) => q.name);
      notes.push(
        `Registering as Evil: ${evil.join(', ') || 'nobody'}. The true answer has exactly one of them.`,
        'Pick three other players. An impaired Constellation may be shown any three.',
      );
      break;
    }
    case 'nova': {
      // The player's choice decides, as for the Prophet.
      const invoked = !!choice && !choice.pass;
      fields.push(
        select(
          'invoke',
          'Nova used',
          [
            { value: 'yes', label: 'Used' },
            { value: 'no', label: 'Not used' },
          ],
          invoked ? 'yes' : 'no',
        ),
      );
      const near = p && p.id !== ST ? livingNeighbors(g, p) : [];
      notes.push(
        `Saves ${near.map((q) => q.name).join(' and ') || 'nobody'} from tonight’s deaths. The use is spent even if impaired.`,
      );
      break;
    }
    case 'supernova':
      notes.push(
        p?.used
          ? 'One kill tonight; the second kill is spent.'
          : 'One kill, or two once per game (the second is spent when chosen, even if impaired).',
      );
      break;
    case 'prophet': {
      // The player's choice decides; with no phone answer the
      // Storyteller records it. The Storyteller picks the neighbor.
      const invoked = !!choice && !choice.pass;
      fields.push(
        select(
          'invoke',
          'Prophecy invoked',
          [
            { value: 'yes', label: 'Invoked' },
            { value: 'no', label: 'Not invoked' },
          ],
          invoked ? 'yes' : 'no',
        ),
      );
      const near = p && p.id !== ST ? livingNeighbors(g, p) : [];
      fields.push(
        select(
          'neighbor',
          'Neighbor who also faces death on Night 2 (your choice)',
          none.concat(ps.filter((o) => near.some((q) => q.id === o.value))),
          '',
        ),
      );
      const sug = suggestions(g, t, choice);
      fields.push(
        text(
          'info',
          'Information (blank uses the calculation)',
          '',
          'Calculated: ' + sug,
        ),
      );
      notes.push(
        choice
          ? choice.pass
            ? 'The Prophet chose not to invoke: they learn nothing and face no cost.'
            : 'The Prophet invoked the prophecy.'
          : 'The Prophet has not answered: record whether they invoke.',
        `Calculated: ${sug}.`,
        p && healthy(p)
          ? 'If invoked, the Prophet and the neighbor you choose each face a night death on Night 2 (the Eclipse can save them).'
          : 'The Prophet is impaired: you may give false information, and no cost is scheduled.',
      );
      break;
    }
    // The use is spent on submission; the wrong kind of dead
    // player means nothing happens.
    case 'priest':
      notes.push(
        'A dead Villager returns at dawn as themselves. Anyone else: nothing happens.',
      );
      break;
    case 'necromancer':
      notes.push(
        'A dead Haunt returns at dawn as themselves. Anyone else: nothing happens.',
      );
      break;
    case 'gravedigger':
      notes.push(
        'At dawn the Gravedigger adopts a dead Villager’s night information or protection ability, or the Polestar’s, and stays the Gravedigger. Any other pick: nothing happens.',
      );
      break;
    case 'medium':
      notes.push(
        'Once per game. A dead Villager gets a private chat and, if their ability is a night information or protection ability that isn’t spent, may use it tonight. Anyone else: nothing happens.',
      );
      break;
    case 'illomen':
      curseVisitFields(
        g,
        g.players.find((q) => q.id === chosen[0]),
        choice?.pick ?? '',
        'Ill Omen',
        roleList((id) => team(id) === 'townsfolk'),
        fields,
        notes,
      );
      break;
    case 'fractured':
      fracturedFields(p ?? undefined, fields, notes);
      break;
    case 'dreameater': {
      // One guess per night.
      const rows = 1;
      for (let i = 0; i < rows; i++) {
        const x = choice?.guesses?.[i];
        fields.push(
          select(
            `g${i + 1}player`,
            `Guess ${i + 1}: player`,
            none.concat(ps),
            x?.player ?? '',
          ),
          select(
            `g${i + 1}role`,
            `Guess ${i + 1}: character`,
            none.concat(roleList()),
            x?.role ?? '',
          ),
        );
      }
      const misses = g.players.find((q) => q.id === t.player)?.misses ?? 0;
      notes.push(
        `Wrong guesses so far: ${misses}. One guess, judged against the actual character (not a Curse, mask or adopted ability). A correct guess can be saved; the third wrong guess kills the Dreameater.`,
      );
      break;
    }
    case 'plague':
      notes.push(
        `${nameOf(g, s.infected?.target ?? '')} faces the plague with tonight’s deaths (the Eclipse can save them), and their living Good neighbors are feared tonight either way.`,
      );
      break;
    case 'deaths':
      notes.push(
        `${s.deathQueue.length} queued death${s.deathQueue.length === 1 ? '' : 's'}: ${s.deathQueue.map((d) => `${nameOf(g, d.player)} (${d.cause})`).join(', ') || 'none'}.`,
      );
      break;
    case 'werewolf':
      notes.push(`Full moon: up to ${isMoon(g) ? werewolfCap(g) : 3} players.`);
      break;
    case 'nightmare': {
      // A haunted Werewolf's visits are numbered; pick which moves.
      const bound = g.players.find((q) => q.id === s.nightmare?.bound);
      if (bound && actsAs(bound) === 'werewolf' && isMoon(g))
        fields.push(
          select(
            'pick',
            'Which of their visits',
            Array.from({ length: werewolfCap(g) }, (_, i) => ({
              value: String(i + 1),
              label: ['First', 'Second', 'Third'][i] + ' visit',
            })),
            choice?.pick ?? '1',
          ),
        );
      notes.push(
        s.nightmare?.bound
          ? `Once per game: where ${nameOf(g, s.nightmare.bound)}’s visit goes tonight. Nobody tonight keeps the redirect for later.`
          : 'If the chosen player picks players at night, the Nightmare and the Horror learn who they are and their role; otherwise the Nightmare picks again next night.',
      );
      break;
    }
  }
}
