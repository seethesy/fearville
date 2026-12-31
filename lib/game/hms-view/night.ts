// Storyteller and player controls for Divine Celestials.
import {
  role,
  type Game,
  type Player,
  type Field,
  type NightChoice,
  type Option,
} from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import {
  hms,
  actorOf,
  ST,
  team,
  livingNeighbors,
  isMoon,
  freeMarks,
  knownMarks,
  marksOf,
  werewolfCap,
  actsAs,
  registersEvil,
  ok,
  type Task,
} from '../rules/shared.ts';
import { loverOf } from '../hms/star-crossed.ts';
import {
  suggestions,
  astrologistSuggestion,
  haloReport,
  insomniacReport,
} from '../hms/suggestions.ts';

import { MISSES } from '../hms/dreameater.ts';
import { landing, sentNotes } from '../hms/vayu.ts';
import { vayuFields } from './vayu.ts';
import { fracturedFields, curseVisitFields } from '../rules/fields.ts';
import { check, select, none, roleList, text, usedField } from './fields.ts';
import { oracleFields } from './oracle.ts';
import { prophetFields } from './prophet.ts';
import { taughtFields, wukongFields } from './wukong.ts';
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
      none.concat({ value: 'none', label: 'Show nothing' }, roleList(g)),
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
        none.concat(roleList(g, (id) => team(id) === 'townsfolk')),
        '',
        true,
      ),
    );
  notes.push(`The ward is ${ward.name}, the ${role(ward.role)?.name}.`);
}
// A Star-crossed player whose ability fails may be told anyone, and any role.
function starCrossedFields(
  g: Game,
  p: Player | null,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  if (!p) return;
  const lover = loverOf(g, p);
  if (!ok(p))
    fields.push(
      select(
        'lover',
        'Player to name as their lover',
        none.concat(ps.filter((o) => o.value !== p.id)),
        '',
        true,
      ),
      select(
        'reveal',
        'Role to name as the lover’s',
        none.concat(roleList(g, (id) => team(id) === 'townsfolk')),
        '',
        true,
      ),
    );
  notes.push(
    lover
      ? `The lover is ${lover.name}, the ${role(lover.role)?.name}. They are not told.`
      : 'No lover was picked for them.',
  );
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
/** The Shinigami's marks so far, and a switch for each revived player they may
 * mark without a visit. */
function markFields(
  g: Game,
  p: Player | null,
  choice: NightChoice | undefined,
  fields: Field[],
  notes: string[],
) {
  for (const q of freeMarks(g, p))
    fields.push(
      check(
        'also_' + q.id,
        `Also mark ${q.name}, who was revived. This is no visit.`,
        !!choice?.also?.includes(q.id),
      ),
    );
  const marked = marksOf(g, p).map(({ player: { name }, free }) =>
    free ? `${name} (free)` : name,
  );
  if (marked.length)
    notes.push(`Marked already: ${[...new Set(marked)].join(', ')}.`);
  const believed = knownMarks(g, p).filter(
    (q) => !marksOf(g, p).some((m) => m.player === q),
  );
  if (p && believed.length)
    notes.push(
      `Not marked, though ${p.name} believes so: ${namesOr(believed)}.`,
    );
}
// A row for each guess the Dreameater sent. The page adds more from the first.
function dreameaterFields(
  g: Game,
  t: Task,
  choice: NightChoice | undefined,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const sent = choice?.guesses ?? [];
  for (let i = 0; i < Math.max(sent.length, 1); i++) {
    const x = sent[i];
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
        none.concat(roleList(g)),
        x?.role ?? '',
      ),
    );
  }
  const misses = g.players.find((q) => q.id === t.player)?.misses ?? 0;
  notes.push(
    `Wrong guesses so far: ${misses} of ${MISSES}. A guess is right when it names their real role, whatever curse, mask or adopted ability they have.`,
  );
}
// What the Storyteller reads beside a visit to a dead player. The use is spent
// as it is sent in; the wrong kind of dead player means nothing happens.
const DEAD_VISITS: Record<string, string> = {
  priest:
    'A dead Villager returns at dawn as themselves. Anyone else: nothing happens.',
  necromancer:
    'A dead Haunt returns at dawn as themselves. Anyone else: nothing happens.',
  gravedigger:
    'From dawn they also have a dead Villager’s ability, if it is one that tells them something at night, or the Sunlight’s or Amaterasu’s. Any other pick: nothing happens.',
  medium:
    'Once per game. A dead Villager gets a private chat and, if their ability is a night information or protection ability that isn’t spent, may use it tonight. Anyone else: nothing happens.',
};
/** The Storyteller picks the three players. */
function constellationFields(
  g: Game,
  p: Player | null,
  ps: Option[],
  fields: Field[],
  notes: string[],
) {
  const others = ps.filter((o) => o.value !== p?.id);
  for (const [i, key] of ['star1', 'star2', 'star3'].entries())
    fields.push(
      select(key, `Constellation player ${i + 1}`, none.concat(others), ''),
    );
  const evil = g.players
    .filter((q) => q.id !== p?.id && registersEvil(g, q))
    .map((q) => q.name);
  notes.push(
    `Players who count as Evil: ${evil.join(', ') || 'nobody'}. The true answer has exactly one of them.`,
    'Pick three other players. An impaired Constellation may be shown any three.',
  );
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
  if (p) sentNotes(g, p, r, chosen, notes);
  // An answer is read from the player the visit reaches.
  const lands = p ? landing(g, p, r, chosen) : chosen;
  if (DEAD_VISITS[r]) notes.push(DEAD_VISITS[r]);
  switch (r) {
    case 'vayu':
      if (p) vayuFields(g, t, p, choice, fields, notes);
      break;
    case 'astrologist':
      astrologistFields(g, t, p, fields, notes);
      break;
    case 'stargazer':
      if (count) break;
    // falls through: later nights learn who visited the watched player
    case 'halo':
    case 'comet':
    case 'astronaut':
    case 'insomniac': {
      const sug = suggestions(
        g,
        t,
        choice && { ...choice, target: lands[0] ?? '' },
      );
      fields.push(
        text(
          'info',
          'Information (blank uses the calculation)',
          '',
          sug ? 'Calculated: ' + sug : '',
        ),
      );
      if (sug) notes.push('Calculated: ' + sug);
      notes.push(...countedNeighbors(g, r, p, lands[0]));
      break;
    }
    case 'guardianangel':
      guardianAngelFields(g, p, fields, notes);
      break;
    case 'starcrossed':
      starCrossedFields(g, p, ps, fields, notes);
      break;
    case 'asterism':
      constellationFields(g, p, ps, fields, notes);
      break;
    case 'quasar':
      if (!t.lesson) {
        fields.push(usedField('Quasar used', choice));
        notes.push('Once per game. The use is spent even if impaired.');
      }
      fields.push(text('info', 'Visits'));
      break;
    case 'nova': {
      fields.push(usedField('Nova used', choice));
      const near = p && p.id !== ST ? livingNeighbors(g, p) : [];
      notes.push(
        `Saves ${near.map((q) => q.name).join(' and ') || 'nobody'} from tonight’s deaths. The use is spent even if impaired.`,
      );
      break;
    }
    case 'grimreaper':
      markFields(g, p, choice, fields, notes);
      break;
    case 'supernova':
      notes.push(
        p?.used
          ? 'One kill tonight; the second kill is spent.'
          : 'One kill, or two once per game (the second is spent when chosen, even if impaired).',
      );
      break;
    case 'oracle':
      if (p) oracleFields(g, t, p, choice, fields, notes);
      break;
    case 'prophet':
      if (t.lesson) taughtFields(g, p, ps, fields);
      else if (p) prophetFields(g, p, choice, ps, fields, notes);
      break;
    case 'wukong':
      if (p) wukongFields(g, p, choice, lands[0], fields, notes);
      break;
    case 'loki':
      notes.push(
        `At dawn ${p?.name ?? 'Loki'} becomes this player’s role, with its team, ability and win. Nobody is told but them, and the Evil team if they join it at a table of 7 or more.`,
      );
      break;
    case 'illomen':
      curseVisitFields(
        g,
        g.players.find((q) => q.id === chosen[0]),
        choice?.pick ?? '',
        'Ill Omen',
        roleList(g, (id) => team(id) === 'townsfolk'),
        fields,
        notes,
      );
      break;
    case 'fractured':
      fracturedFields(p ?? undefined, fields, notes);
      break;
    case 'dreameater':
      dreameaterFields(g, t, choice, ps, fields, notes);
      break;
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
