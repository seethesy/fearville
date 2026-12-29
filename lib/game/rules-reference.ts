// The rules reference as data: the sections every script shares, then one
// script's, and the items inside them, with the text each item is searched by.
// The public Rules page and the in-game Rules tab render from this, and the
// section index and its search read the same sections, so what the index lists
// is what the page shows.
import {
  CURSES,
  DC_COUNTS,
  HMS_FIRST,
  HMS_OTHER,
  HMS_ROLES,
  HOF_COUNTS,
  HOF_FIRST,
  HOF_OTHER,
  HOF_RETIRED_ROLES,
  HOF_ROLES,
  SCRIPTS,
  catalogScript,
  playerRange,
  role,
  scriptRoles,
  plusScript,
  type RoleDef,
} from './types.ts';
import { GLOSSARY } from './glossary.ts';
import { tutorial } from '../tutorials/content.ts';

/** A script's catalog: Standard and Plus share one, with Plus roles marked. */
export type ReferenceScript = 'horrors' | 'holyMoonStars';
/** The scripts of the reference, one shop sign each. */
export const REFERENCE_SCRIPTS: { id: ReferenceScript; label: string }[] = [
  { id: 'horrors', label: SCRIPTS.horrors },
  { id: 'holyMoonStars', label: SCRIPTS.holyMoonStars },
];

/** What the reference holds: the shared rules, then one script. */
export type ReferenceView = {
  script: ReferenceScript;
  // Night Rite patterns whose guides the shared rules include.
  riteGuides?: string[];
};

// A titled rule with its text. `glossary` marks text whose key terms open
// their definitions.
export type RuleArticle = {
  id: string;
  title: string;
  body: string;
  glossary?: boolean;
};

export const HOW_TO_PLAY: RuleArticle[] = [
  {
    id: 'rule-two-teams',
    title: 'Two teams, one hidden Horror',
    body: 'Good aims to kill the Horror. Evil usually wins when only two players remain alive. Character abilities can change these outcomes; the Storyteller resolves them.',
  },
  {
    id: 'rule-day-night',
    title: 'Day and night',
    body: 'By day, talk, share information, and deceive. At night, follow the Storyteller’s private instructions. Some characters act only on the first night or when a condition is met.',
  },
  {
    id: 'rule-nominations',
    title: 'Nominations and execution',
    body: 'Living players may nominate once each day; each player may be nominated once. Votes need at least half the living players, rounded up. The highest qualifying tally leads to execution; a tie means no execution.',
  },
  {
    id: 'rule-death',
    title: 'Death is not the end',
    body: 'Dead players still talk and win with their team. They cannot nominate and have one remaining vote. Abilities usually stop on death unless they say otherwise.',
  },
  {
    id: 'rule-wrong-information',
    title: 'Information can be wrong',
    body: 'Drunkenness and fear disable abilities without telling their owners. Information may be false. Ask the Storyteller privately when unsure.',
  },
  {
    id: 'rule-fair',
    title: 'Keep the game fair',
    body: 'Lying about your role is welcome; peeking at private screens is not. Respect the other players and ask the neutral Storyteller for help.',
  },
];

// Steps for using the app at a table. The first names the player counts of
// the game's script, or of every script outside a game.
export const usingFearville = (script?: string): RuleArticle[] => [
  {
    id: 'using-join',
    title: 'Join and prepare.',
    body: `One Storyteller creates a room for ${script ? playerRange(script) : '5–20'} players (Horrors of Fearville and Divine Celestials: Standard 5–10, Plus 8–20). They choose the roles in play (by hand, from a preset or drawn at random) and place each one on a seat, then choose every setup pick themselves (such as curses, targets, wards and masks). They review setup and start the game. Your character stays hidden until you reveal it on your own screen.`,
  },
  {
    id: 'using-game-flow',
    title: 'Follow the Game tab.',
    body: 'Discovery, discussion, nominations, defense, and voting use shared timers. At night, a choice you have to make appears in the Tonight card on your Game tab; it goes only to the Storyteller, who resolves abilities. In the iPhone app, the Storyteller asks in Messages and you reply there.',
  },
  {
    id: 'using-vote',
    title: 'Vote openly.',
    body: 'Choose Yes, No or Abstain on the Game tab (the vote dialog starts on Abstain); everyone can see your answer. At this table, the nominee does not vote. Voting closes when all eligible players answer or the timer ends, whichever comes first. You can change your ballot until then. A counted Yes spends a dead player’s remaining vote; No does not. The Storyteller confirms the day’s outcome.',
  },
  {
    id: 'using-seat',
    title: 'Keep your seat.',
    body: 'Closing a tab does not leave the game. Return from the home page in the same browser. Sign in and save your seat to your account to return from another device.',
  },
];

export const SCRIPT_RULES: Record<ReferenceScript, RuleArticle[]> = {
  horrors: [
    {
      id: 'hof-rule-fear',
      title: 'Fear, visits and saves',
      body: 'Choosing a player at night visits them. A feared player’s ability malfunctions without them knowing. A saved player cannot die that night.',
      glossary: true,
    },
    {
      id: 'hof-rule-declarations',
      title: 'Declarations',
      body: 'The Vigilante, the Magistrate and a dead Vengeful player act by declaring publicly during the day, from their Controls. The Storyteller rules on the outcome.',
      glossary: true,
    },
    {
      id: 'hof-rule-travelers',
      title: 'Travelers',
      body: 'Executioner, Drifter, Guardian and Juror are neutral. They register as neither good nor evil and win in addition to whichever team wins.',
    },
    {
      id: 'hof-rule-death',
      title: 'How a death resolves',
      body: 'A save or an impaired killer prevents a night death. The Guardian may die for their ward. Death triggers then apply to whoever dies.',
    },
  ],
  holyMoonStars: [
    {
      id: 'dc-rule-fear',
      title: 'Fear, visits and curses',
      body: 'Choosing a player at night visits them. A feared or Drunk player’s ability fails or gives false information without them knowing. The Storyteller places curses on some Villagers at setup, and the Ill Omen can place one during play.',
      glossary: true,
    },
    {
      id: 'dc-rule-horrors',
      title: 'Five Horrors',
      body: 'Standard always uses the Grim Reaper, who marks and reaps by day, or the Miasma, who spreads a plague. Plus adds the Werewolf (up to two kills on Nights 3, 6, 9…, three at 11 or more players), the Dreameater, who guesses roles, and the Supernova. There is no Horror succession.',
    },
    {
      id: 'dc-rule-death',
      title: 'How a death resolves',
      body: 'Redirects first (the Nightmare), then prevention (the Eclipse, the Nova and protection at night, an Extra Life, the Celestial’s once-per-game day shield), and only then do death triggers happen (the Guardian Angel, an executed Celestial, Nightmare or Red Giant, the Vengeful curse).',
    },
    {
      id: 'dc-rule-dawn',
      title: 'Dawn',
      body: 'Revivals from the Priest, the Necromancer and the Guardian Angel, the Gravedigger’s adopted ability, Grim Reaper marks and Ill Omen curses take effect at dawn. The Comet’s reading is announced to everyone, and the Medium’s chat closes.',
    },
  ],
};

export type ReferenceTeam = {
  id: RoleDef['team'];
  name: string;
  alignment: string;
  description: string;
};
const TEAMS: ReferenceTeam[] = [
  {
    id: 'townsfolk',
    name: 'Villagers',
    alignment: 'Good',
    description: 'Abilities that help the town find evil.',
  },
  {
    id: 'outsider',
    name: 'Fools',
    alignment: 'Good',
    description: 'Good players whose abilities complicate the town’s work.',
  },
  {
    id: 'traveler',
    name: 'Travelers',
    alignment: 'Neutral',
    description:
      'Neither good nor evil. Each has a personal win condition, won alongside the team result.',
  },
  {
    id: 'minion',
    name: 'Haunts',
    alignment: 'Evil',
    description: 'Support the Horror and mislead the town.',
  },
  {
    id: 'demon',
    name: 'Horrors',
    alignment: 'Evil',
    description: 'The town’s hidden enemy.',
  },
];

/** Every role of both versions of a script; Plus-only roles carry `plus`. */
export const referenceRoles = (script: string) =>
  scriptRoles(plusScript(script));
/** The teams a script has, in reference order. */
export const referenceTeams = (script: string) =>
  TEAMS.filter((team) =>
    referenceRoles(script).some((r) => r.team === team.id),
  );
export const teamAnchor = (script: string, team: string) =>
  `roles-${catalogScript(script)}-${team}`;
export const curseAnchor = (script: ReferenceScript, curse: string) =>
  script === 'horrors' ? `curse-${curse}` : `dc-curse-${curse}`;

const STEP_NAMES: Record<string, string> = {
  fractured: 'Fractured players learn which of their two roles they have',
  minioninfo: 'Haunts learn the Horror (7+ players)',
  demoninfo: 'Horror learns Haunts and Horror masks (7+ players)',
  plague:
    'Last night’s plague: the victim’s Good neighbors are feared and the victim faces death',
  nightmare: 'An executed Nightmare redirects a haunted player’s visit',
  nightmarediscovery: 'An executed Nightmare looks for a player to haunt',
  deaths: 'Queued deaths resolve',
  fear: 'Banshee and Monster fear takes effect',
  sphinx: 'Nightstalker (automatic glimpse during the choice timer)',
};
const stepName = (id: string) => STEP_NAMES[id] ?? role(id)?.name ?? id;
// Retired roles stay in the night order only for tables saved mid-game.
const retired = (id: string) => HOF_RETIRED_ROLES.some((r) => r.id === id);

/** The steps of each night, by id, without the ones nobody needs to know. */
const nightSteps = (script: ReferenceScript) =>
  script === 'holyMoonStars'
    ? { first: HMS_FIRST, other: HMS_OTHER }
    : {
        first: HOF_FIRST.filter((id) => id !== 'deaths' && !retired(id)),
        other: HOF_OTHER.filter((id) => !retired(id)),
      };
/** First-night and other-night steps, as the reference lists them. */
export function nightOrder(script: ReferenceScript) {
  const { first, other } = nightSteps(script);
  return { first: first.map(stepName), other: other.map(stepName) };
}

// Whose steps the ones not named after a role are: roles, teams or a curse.
const STEP_OWNERS: Record<string, string[]> = {
  fractured: ['fractured'],
  minioninfo: ['minion'],
  demoninfo: ['demon'],
  plague: ['miasma'],
  nightmare: ['nightmare'],
  nightmarediscovery: ['nightmare'],
  fear: ['banshee', 'monster'],
};
export type NightPlace = {
  night: 'First night' | 'Other nights';
  /** The step's number, and how many that night has. */
  step: number;
  of: number;
  /** What happens then, where it is not simply the role's turn. */
  text?: string;
};
/** Where a role or a curse stands in the script's night order. */
export function nightPlaces(script: ReferenceScript, id: string): NightPlace[] {
  const { first, other } = nightSteps(script);
  const team = role(id)?.team;
  const places = (night: NightPlace['night'], steps: readonly string[]) =>
    steps.flatMap((step, i) => {
      const owners = STEP_OWNERS[step] ?? [step];
      if (!owners.includes(id) && !(team && owners.includes(team))) return [];
      const text = STEP_NAMES[step];
      return [{ night, step: i + 1, of: steps.length, ...(text && { text }) }];
    });
  return [...places('First night', first), ...places('Other nights', other)];
}

/** Whether a text names this role or curse of the script. A role whose longer
 * name ends in this one is another role: the Voodoo Doctor is not the Doctor. */
export function namesIt(script: ReferenceScript, name: string, text: string) {
  const alone = referenceRoles(script)
    .map((r) => r.name)
    .filter((other) => other.endsWith(` ${name}`))
    .reduce((left, other) => left.replaceAll(other, ''), text);
  return new RegExp(`\\b${name}s?\\b`).test(alone);
}
/** The script's rules that name a role or a curse. */
export const rulingsOn = (script: ReferenceScript, name: string) =>
  SCRIPT_RULES[script].filter((rule) =>
    namesIt(script, name, `${rule.title} ${rule.body}`),
  );

/** Role counts per table size. Cursed Villagers count among the Villagers. */
export function roleCounts(script: ReferenceScript) {
  if (script === 'holyMoonStars')
    return {
      columns: ['Villagers', 'Cursed', 'Haunts', 'Horror'],
      rows: Object.entries(DC_COUNTS).map(([players, counts]) => ({
        players: Number(players),
        counts: [...counts],
      })),
    };
  return {
    columns: ['Villagers', 'Cursed', 'Travelers', 'Haunts', 'Horror'],
    rows: Object.entries(HOF_COUNTS).map(([players, counts]) => ({
      players: Number(players),
      counts: [...counts],
    })),
  };
}

/** The sentence that says which player counts each version covers. */
export function versionSummary(script: ReferenceScript) {
  const all = script === 'horrors' ? HOF_ROLES : HMS_ROLES;
  const standard = script === 'horrors' ? 'horrors' : 'holyMoonStars';
  const plus = script === 'horrors' ? 'horrorsPlus' : 'celestialsPlus';
  return {
    roles: all.length,
    standardRange: playerRange(standard),
    standardRoles: scriptRoles(standard).length,
    plusRange: playerRange(plus),
    plusRoles: all.filter((r) => r.plus).length,
  };
}

/** The Night Rite guides of these patterns, with the steps for the web. */
export const guidesOf = (patterns: string[]) =>
  patterns.flatMap((pattern) => {
    const guide = tutorial(`guide.${pattern}`);
    if (!guide) return [];
    const steps = guide.steps.filter(
      (s) => !s.platforms || s.platforms.includes('web'),
    );
    return [{ pattern, guide: { ...guide, steps } }];
  });
export const riteGuideAnchor = (pattern: string) => `guide-${pattern}`;

// Section ids are the page's anchors: keep them stable, links point at them.
export const SECTION_IDS = {
  howToPlay: 'how-to-play',
  glossary: 'glossary',
  usingFearville: 'using-fearville',
  nightRite: 'night-rite',
} as const;
export const scriptSectionIds = (script: ReferenceScript) => {
  const p = script === 'horrors' ? 'hof' : 'dc';
  return {
    rules: `${p}-rules`,
    nightOrder: `${p}-night-order`,
    curses: `${p}-curses`,
    counts: `${p}-counts`,
  };
};

/** One searchable entry: a role card, a term, a curse or a rule. */
export type ReferenceItem = { id: string; text: string };
export type ReferenceSection = {
  id: string;
  title: string;
  items: ReferenceItem[];
  /** A team's roles, or the curses: tiles that open a popup, under a filter by
   * this side. The other sections are cards. */
  side?: ReferenceSide;
};
export type ReferenceSide = RoleDef['team'] | 'curse';
/** Live text for a registry key, with the bundled text as fallback. */
export type TextLookup = (key: string, fallback: string) => string;
const bundled: TextLookup = (_key, fallback) => fallback;

const ruleItems = (articles: RuleArticle[]) =>
  articles.map((a) => ({ id: a.id, text: `${a.title} ${a.body}` }));

/** The sections every script shares, in page order. */
export function sharedSections(
  riteGuides: string[] = [],
  text: TextLookup = bundled,
): ReferenceSection[] {
  const guides = guidesOf(riteGuides);
  return [
    {
      id: SECTION_IDS.howToPlay,
      title: 'How to Play',
      items: ruleItems(HOW_TO_PLAY),
    },
    {
      id: SECTION_IDS.usingFearville,
      title: 'Using Fearville',
      items: ruleItems(usingFearville()),
    },
    {
      id: SECTION_IDS.glossary,
      title: 'Glossary',
      items: GLOSSARY.map((t) => ({
        id: `glossary-${t.id}`,
        text: `${text(`glossary.${t.id}.term`, t.term)} ${text(
          `glossary.${t.id}.definition`,
          t.definition,
        )}`,
      })),
    },
    ...(guides.length
      ? [
          {
            id: SECTION_IDS.nightRite,
            title:
              guides.length === 1 ? 'Your vigil’s puzzle' : 'Puzzle guides',
            items: guides.map(({ pattern, guide }) => ({
              id: riteGuideAnchor(pattern),
              text: [
                guide.title,
                guide.summary,
                ...guide.steps.flatMap((s) => [s.title, s.body]),
              ].join(' '),
            })),
          },
        ]
      : []),
  ];
}

/** One script's sections, in page order. */
export function scriptSections(
  script: ReferenceScript,
  text: TextLookup = bundled,
): ReferenceSection[] {
  const ids = scriptSectionIds(script);
  const order = nightOrder(script);
  const roles = referenceRoles(script);
  return [
    ...referenceTeams(script).map((team) => ({
      id: teamAnchor(script, team.id),
      title: `${team.name} · ${team.alignment}`,
      side: team.id,
      items: roles
        .filter((r) => r.team === team.id)
        .map((r) => ({
          id: `role-${r.id}`,
          text: `${text(`role.${r.id}.name`, r.name)} ${text(`role.${r.id}.ability`, r.description)}`,
        })),
    })),
    {
      id: ids.curses,
      title: 'Curses',
      side: 'curse',
      items: CURSES.map((c) => ({
        id: curseAnchor(script, c.id),
        text: `${c.name} ${c.description}`,
      })),
    },
    {
      id: ids.rules,
      title: 'Script rules',
      items: ruleItems(SCRIPT_RULES[script]),
    },
    {
      id: ids.nightOrder,
      title: 'Night order',
      items: [
        {
          id: `${ids.nightOrder}-first`,
          text: ['First night', ...order.first].join(' '),
        },
        {
          id: `${ids.nightOrder}-other`,
          text: ['Other nights', ...order.other].join(' '),
        },
      ],
    },
    { id: ids.counts, title: 'Role counts', items: [] },
  ];
}

/**
 * Every section of a view, in page order, with the items search filters.
 * Roles are searched by name and ability, curses by name and text, glossary
 * entries by term and definition, and everything else by its heading and
 * text.
 */
export const referenceSections = (
  view: ReferenceView,
  text: TextLookup = bundled,
): ReferenceSection[] => [
  ...sharedSections(view.riteGuides, text),
  ...scriptSections(view.script, text),
];

/** The tiles' filter: every side of a script, by its own name, with how many
 * roles or curses it has. The first is all of them. */
export function referenceSides(script: ReferenceScript) {
  const sides = scriptSections(script).flatMap(({ side, items }) =>
    side ? [{ id: side, name: sideName(side), count: items.length }] : [],
  );
  const count = sides.reduce((n, side) => n + side.count, 0);
  return [{ id: 'all' as const, name: 'All', count }, ...sides];
}
const sideName = (side: ReferenceSide) =>
  side === 'curse' ? 'Curses' : TEAMS.find(({ id }) => id === side)!.name;

/** The role or curse of a tile's anchor id. */
export function entryOf(anchor: string) {
  const [, kind, id] = /^(?:dc-)?(role|curse)-(.+)$/.exec(anchor) ?? [];
  if (kind === 'curse') {
    const curse = CURSES.find((c) => c.id === id);
    return curse && { curse };
  }
  const known = kind && role(id);
  return known ? { role: known } : undefined;
}

/** The section that holds an anchor id, or undefined. */
export function sectionOf(sections: ReferenceSection[], id: string) {
  return sections.find(
    (s) =>
      s.id === id ||
      id.startsWith(`${s.id}-`) ||
      s.items.some((item) => item.id === id),
  );
}

/** The script whose sections hold an anchor id; undefined for an anchor every
 * script shares, or an unknown one. */
export const scriptOf = (id: string) =>
  REFERENCE_SCRIPTS.find(({ id: script }) =>
    sectionOf(scriptSections(script), id),
  )?.id;
