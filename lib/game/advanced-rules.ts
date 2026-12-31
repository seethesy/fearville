// The Advanced Rules page as data: what to read to new players, the rulings
// that hold for everybody, a card for each role with its exact rules, and the
// curses. The public page and a table's Rules tab render from this, and the
// section list and the search read the same sections.
//
// Everything here says what the game does. A line that names a role shows only
// where that role can be dealt, so a Standard table never reads about a Plus
// role, and one script never about the other's.
import {
  curseAnchor,
  cursesId,
  referenceRoles,
  referenceTeams,
  teamAnchor,
  type ReferenceScript,
  type ReferenceSection,
  type TextLookup,
} from './rules-reference.ts';
import { HMS_RULINGS } from './hms/rulings.ts';
import { HOF_RULINGS } from './hof/rulings.ts';
import { inRoleOrder } from './role-order.ts';
import type { RoleRulings } from './rulings.ts';
import { ALL_ROLES, CURSES, type Curse, type RoleDef } from './types.ts';

/** The public page. At a table the same content opens in the Rules tab. */
export const ADVANCED_PATH = '/rules/advanced';

/** The exact rules of each script's roles, by role id. A role with no entry
 * has no card. */
const ROLE_RULINGS: Record<ReferenceScript, Record<string, RoleRulings>> = {
  horrors: HOF_RULINGS,
  holyMoonStars: HMS_RULINGS,
};

export const READ_ALOUD_TITLE = 'Read to new players';
export const readAloudId = (script: ReferenceScript) => `read-${script}`;
export const READ_ALOUD: Record<ReferenceScript, string[]> = {
  horrors: [
    'Welcome to Fearville. Each of you has a secret role. Most of you are Good, and you are looking for the Horror hiding among you. A few of you are Evil: the Horror, and the Haunts who protect it.',
    'At night, some of you use your abilities in secret, and someone may not live to see the morning. By day, you talk, share what you know or lie about it, then vote on who to execute.',
    'Good wins when the Horror dies. Evil wins when only two players are left alive. If you die, stay with us: you can still talk, you have one last vote, and you still win with your team.',
    'Not everything you learn will be true. Keep your screen to yourself, and if you are ever unsure, ask me.',
  ],
  holyMoonStars: [
    'Welcome to Divine Celestials. Each of you has a secret role. Most of you are Good Villagers looking for the Horror among you. The Horror and the Haunts who help it are Evil.',
    'At night, some of you use your abilities in secret. By day, you can share what you learned, hide it or lie about it. Together you vote on who to execute.',
    'Good wins when the Horror dies. Evil wins if the Horror is still alive with only two players left. If you die, stay with us. You can still talk, cast one last vote and win with your team.',
    'A curse can change what your ability does. You may learn something false. Keep your screen to yourself, and ask me if you’re unsure.',
  ],
};

/** A ruling every script has, or one for a single script, or one that only
 * matters where one of these roles can be dealt. */
type Ruling =
  | string
  | { text: string; script?: ReferenceScript; needs?: string[] };
const horrors = (text: string): Ruling => ({ text, script: 'horrors' });
const celestials = (text: string): Ruling => ({
  text,
  script: 'holyMoonStars',
});
/** Said without naming the role it depends on. */
const where =
  (...needs: string[]) =>
  (text: string): Ruling => ({ text, needs });
/** Only these roles move a visit to somebody else. */
const redirected = where('bodydouble', 'vayu');
/** Only this role skips a night. */
const skipped = where('amaterasu');

type Topic = { id: string; title: string; rulings: Ruling[] };
const TOPICS: Topic[] = [
  {
    id: 'visits',
    title: 'Visits',
    rulings: [
      'A player who chooses somebody with an ability at night visits them.',
      'An ability that chooses nobody visits nobody. A declaration is not a visit.',
      'A feared or Drunk player still visits, even though their ability fails.',
      horrors(
        'You are not told who visits you. You can only notice what the visit does.',
      ),
      celestials(
        'You are not told who visits you, unless your ability tells you, as the Insomniac’s does. You can only notice what the visit does.',
      ),
      celestials(
        'The Black Hole’s choice is not a visit. Neither is a mark the Shinigami places on a player who was brought back.',
      ),
    ],
  },
  {
    id: 'fear',
    title: 'Fear',
    rulings: [
      'A feared player’s ability fails. What they learn may be false, and what they do has no effect.',
      'Nobody is told that they are feared.',
      'An ability used once per game is spent even if fear made it fail.',
      'Fear does not change a player’s team, their votes or how they win.',
      horrors(
        'Fear ends at dawn, so nobody is feared by day. Fear never stops a declaration.',
      ),
      horrors(
        'If the player who caused the fear dies that night, the fear stays until dawn.',
      ),
      celestials(
        'Fear ends at dawn, except when it comes from the Solar Eclipse. That player is feared until they die in Discovery, so a declaration they make before that fails.',
      ),
    ],
  },
  {
    id: 'saves',
    title: 'Saves',
    rulings: [
      horrors(
        'A saved player cannot die that night, however many times they are attacked.',
      ),
      horrors('No player is told that a save stopped a death.'),
      horrors(
        'A save works at night only. It does not stop an execution or a declaration.',
      ),
      horrors('A saved player can still be feared or cursed.'),
    ],
  },
  {
    id: 'kept-alive',
    title: 'Staying alive',
    rulings: [
      celestials(
        'The Celestial keeps every other Good player alive by day, but nobody at night.',
      ),
      'The Star-crossed cannot die while their lover is alive, by day or by night.',
      'An extra life that Wukong gained prevents one death of any kind.',
      where('starcrossed')(
        'If more than one of these could keep a player alive, only one is used: the lover first, then the Celestial, then an extra life.',
      ),
      celestials('Nobody is told why a player did not die.'),
      celestials(
        'A player who is brought back returns at dawn as the same role with the same curse. An ability they had used stays used.',
      ),
    ],
  },
  {
    id: 'redirected',
    title: 'Redirected visits',
    rulings: [
      redirected(
        'A redirected visit lands on the new player, and what it does happens to them.',
      ),
      redirected(
        'Abilities that learn about visits show the player it landed on, not the one who was chosen.',
      ),
      redirected('Nobody is told, not even the player who visits.'),
      'Only the Body Double redirects visits, and only those of Evil players.',
      'Only Vayu redirects visits, and only those made to Vayu.',
    ],
  },
  {
    id: 'night-deaths',
    title: 'Deaths at night',
    rulings: [
      'Deaths come last, after every other ability of the night. A player who dies tonight still visits, learns and acts tonight.',
      'At dawn everybody learns who died, but not how or why. Their role stays secret.',
      horrors(
        'If a player is saved, or a Pastor protects them, or their killer is feared, they do not die.',
      ),
      'If nothing else stops a death, the Guardian dies in their ward’s place.',
      celestials(
        'The Shinigami and the Solar Eclipse kill by day, not at night.',
      ),
    ],
  },
  {
    id: 'first-visit',
    title: 'The Horror’s first visit',
    rulings: [
      celestials(
        'If 8 or more players started the game, the Horror visits from Night 1. With 7 or fewer, the first visit is on Night 2.',
      ),
      celestials(
        'What counts is how many started. A player who dies or leaves changes nothing.',
      ),
      'The Dreameater always starts on Night 2.',
    ],
  },
  {
    id: 'skipped-night',
    title: 'A skipped night',
    rulings: [
      'If the Amaterasu skips a night, nobody chooses, visits, learns or dies in it.',
      skipped(
        'What was due at its dawn still happens. A player who was to return does, and a gained ability is gained.',
      ),
      skipped(
        'It counts as a night, so the number of the next day is one higher.',
      ),
      'A Loki’s choice, the Oracle’s questions and a Night Rite wait for the next night when the Amaterasu skips one.',
      skipped('“Last night” then means the last night that was played.'),
    ],
  },
  {
    id: 'day-deaths',
    title: 'Deaths by day',
    rulings: [
      'A player who is executed, or killed by a declaration, dies at once. Their role stays secret.',
      'At most one player is executed each day.',
      'A death by a declaration is not an execution. Somebody can still be executed that day.',
      celestials(
        'The same is true of a reap by the Shinigami and of the death the Solar Eclipse brings. Everybody hears who died, but not why.',
      ),
    ],
  },
  {
    id: 'declarations',
    title: 'Declarations',
    rulings: [
      'Any player can make any declaration in the game, living or dead, and it can be a lie. Each player can make each one once per game.',
      'It does not matter whether the role is in play.',
      'Everybody hears the declaration and what comes of it. If it is false or fails, they hear only “Nothing happens.”',
      'Only the Storyteller learns whether it was true, and a player’s ability is spent as soon as they truly declare it.',
      'Declarations are settled in the order they were made. Nobody is executed while one is waiting.',
      'If a player says a declaration aloud, the Storyteller can make it for them. It counts as that player’s own.',
      'If your table completes a Night Rite, everybody can declare again.',
    ],
  },
  {
    id: 'votes',
    title: 'Votes',
    rulings: [
      'Each living player can nominate once a day, and each living player can be nominated once a day.',
      'The nominated player does not vote on their own nomination.',
      'An execution needs yes votes from at least half of the living players, rounded up. With seven alive, that is four.',
      'The player with the most yes votes is executed, if they have enough. A tie for the most executes nobody.',
      'A dead player has one yes vote left for the rest of the game. A no does not spend it.',
      'Travelers count as living players.',
    ],
  },
  {
    id: 'end',
    title: 'The last players and the end',
    rulings: [
      'Good wins once no Horror is alive. This comes first, so Good wins even if only two players are left.',
      'Evil wins when two players or fewer are alive and one of them is the Horror.',
      'Dead players win and lose with their team.',
      horrors(
        'A Traveler who met their goal wins beside the winning team. A Jester wins alone.',
      ),
      celestials('A Traveler who met their goal wins beside the winning team.'),
      'Travelers count as living players here too, so the Horror and a Traveler are the last two.',
    ],
  },
];

/** What a curse does in the unusual cases, in either script. */
const CURSE_RULINGS: Record<Curse, Ruling[]> = {
  drunk: [
    'It works like fear that never ends: your ability fails by night and by day.',
    'You are not told. Only the Storyteller knows.',
    'Drunk is not fear, so the Lamplighter does not find it.',
    'You still visit, and an ability used once per game is still spent.',
    'An ability you do nothing for fails too. A Drunk Pastor protects nobody.',
    'If the Hunter is Drunk, no Haunt dies with them.',
    'If the Exorcist breaks the curse, your ability works from then on. You are not told.',
    'If the Red Tulip breaks the curse, your ability works from then on. You are not told.',
  ],
  vengeful: [
    'You must declare a player, whatever killed you. You declare once per game.',
    'A death at night waits until morning. A death by day is declared at once.',
    'If they are Good, they die at once. If nobody dies, for any reason, everybody hears only that no one died, and nobody learns why.',
    'A Sinful player is not Good for this, so they do not die.',
    'It works even if you are feared.',
    'It is a death by day, so neither the Doctor nor a Pastor stops it.',
    'If they are the Guardian’s ward, the Guardian dies in their place.',
    'If the Celestial is alive, the Good player you declare lives.',
    'If the Exorcist breaks the curse before you die, you do not declare.',
  ],
  sinful: [
    'You are not told. Only the Storyteller knows.',
    'You are still a Good Villager. You win with Good, and your own ability works.',
    'An ability that checks your alignment always learns that you are Evil.',
    'The Detective can learn either answer from you. The Storyteller decides each time, unless you were made Sinful for the Detective at the start.',
    'The Judge learns that you are the same alignment as a Haunt or a Horror.',
    'The Carpenter counts you as an Evil player.',
    'The Body Double redirects your visits.',
    'The Celestial still keeps you alive by day.',
    'The Black Hole can make you Sinful even if you have another curse. You then have both.',
    'The Mayor can still learn your role as a Good player’s.',
  ],
  fractured: [
    'The Storyteller tells you at nightfall which role you have tonight. You use it that night.',
    'On a night you have the role that is not yours, you act as if you were feared.',
    'Tonight’s role is also yours for the next day. A true declaration needs your own role on that day.',
    'Abilities that learn a role show the one you were dealt.',
    'The Mortician learns the role you had on the night you visited.',
    'The Mayor can learn either of your roles.',
    'If the Exorcist breaks the curse, you keep the role you were dealt.',
  ],
  amnesiac: [
    'Your ability works. You are only never told what it is.',
    'You learn an answer without the question, such as “Yes” or a number.',
    'You can declare any role. If you name your own, it works.',
    'If the Exorcist breaks the curse, you learn which role you have.',
  ],
};

const plain = (ruling: Ruling) =>
  typeof ruling === 'string' ? { text: ruling } : ruling;

// Role names, longest first, so that "Guardian Angel" is not read as the
// Guardian.
const NAMES = [...new Set(ALL_ROLES.map((r) => r.name))].sort(
  (a, b) => b.length - a.length,
);
const ANY_NAME = new RegExp(`\\b(${NAMES.join('|')})\\b`, 'g');
/** The roles a text names. "Drunk" is the curse wherever it stands. */
export const rolesNamed = (text: string) => [
  ...new Set(
    (text.match(ANY_NAME) ?? []).filter(
      (name) => !CURSES.some((c) => c.name === name),
    ),
  ),
];

/** Leaves out what does not matter to these roles. */
const readerOf = (script: ReferenceScript, roles: RoleDef[]) => {
  const names = new Set(roles.map((r) => r.name));
  return (rulings: Ruling[]) =>
    rulings
      .map(plain)
      .filter(
        (r) =>
          (!r.script || r.script === script) &&
          (!r.needs || roles.some(({ id }) => r.needs!.includes(id))) &&
          rolesNamed(r.text).every((name) => names.has(name)),
      )
      .map((r) => r.text);
};

export type RulingTopic = { id: string; title: string; rulings: string[] };
export type RoleCard = { role: RoleDef; rules: RoleRulings };
export type CurseCard = {
  curse: (typeof CURSES)[number];
  rulings: string[];
};
export type AdvancedRules = {
  topics: RulingTopic[];
  /** The roles that have exact rules, by team. */
  teams: { id: RoleDef['team']; name: string; cards: RoleCard[] }[];
  curses: CurseCard[];
};

/** What the page says of a script, without a Plus role where there is none. */
export function advancedRules(
  script: ReferenceScript,
  includePlus = true,
): AdvancedRules {
  const roles = inRoleOrder(referenceRoles(script, includePlus), (r) => r.id);
  const shown = readerOf(script, roles);
  const card = (role: RoleDef): RoleCard[] => {
    const rules = ROLE_RULINGS[script][role.id];
    return rules
      ? [{ role, rules: { ...rules, rulings: shown(rules.rulings) } }]
      : [];
  };
  return {
    topics: TOPICS.map(({ id, title, rulings }) => ({
      id: rulingAnchor(id),
      title,
      rulings: shown(rulings),
    })).filter((topic) => topic.rulings.length),
    teams: referenceTeams(script)
      .map((team) => ({
        id: team.id,
        name: `${team.name} · ${team.alignment}`,
        cards: roles.filter((r) => r.team === team.id).flatMap(card),
      }))
      .filter((team) => team.cards.length),
    curses: CURSES.map((curse) => ({
      curse,
      rulings: shown(CURSE_RULINGS[curse.id]),
    })),
  };
}

export const SHARED_RULINGS = 'Shared rulings';
export const SHARED_RULINGS_ID = 'rulings';
const rulingAnchor = (topic: string) => `ruling-${topic}`;

/** The rows of "How it works", in order, with the words that lead each. */
export const howItWorks = ({ when, choice, does }: RoleRulings) => [
  { label: 'When', text: when },
  ...(choice ? [{ label: 'Choice', text: choice }] : []),
  { label: 'Result', text: does },
];

/** The page's sections, in order, with the text each item is searched by. */
export function advancedSections(
  { script, includePlus }: { script: ReferenceScript; includePlus?: boolean },
  text: TextLookup = (_key, bundled) => bundled,
): ReferenceSection[] {
  const { topics, teams, curses } = advancedRules(script, includePlus);
  return [
    {
      id: readAloudId(script),
      title: READ_ALOUD_TITLE,
      items: [
        {
          id: `${readAloudId(script)}-text`,
          text: READ_ALOUD[script].join(' '),
        },
      ],
    },
    {
      id: SHARED_RULINGS_ID,
      title: SHARED_RULINGS,
      shared: true,
      items: topics.map((topic) => ({
        id: topic.id,
        text: [topic.title, ...topic.rulings].join(' '),
      })),
    },
    ...teams.map((team) => ({
      id: teamAnchor(script, team.id),
      title: team.name,
      cards: true as const,
      items: team.cards.map(({ role: r, rules }) => ({
        id: `role-${r.id}`,
        text: [
          text(`role.${r.id}.name`, r.name),
          r.plus ? 'Plus' : '',
          text(`role.${r.id}.ability`, r.description),
          ...howItWorks(rules).map((row) => row.text),
          ...rules.rulings,
        ].join(' '),
      })),
    })),
    {
      id: cursesId(script),
      title: 'Curses',
      cards: true,
      items: curses.map(({ curse, rulings }) => ({
        id: curseAnchor(script, curse.id),
        text: [curse.name, curse.description, ...rulings].join(' '),
      })),
    },
  ];
}
