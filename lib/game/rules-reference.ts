// The rules reference as data: the sections every script shares, then one
// script's, and the items inside them, with the text each item is searched by.
// The public Rules page and the in-game Rules tab render from this, and the
// section index and its search read the same sections, so what the index lists
// is what the page shows.
import {
  CURSES,
  SCRIPTS,
  catalogScript,
  role,
  scriptRoles,
  plusScript,
  type RoleDef,
} from './types.ts';
import { inRoleOrder } from './role-order.ts';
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
  includePlus?: boolean;
  // Night Rite patterns whose guides the shared rules include.
  riteGuides?: string[];
};

export type RuleArticle = { id: string; title: string; body: string };

export const HOW_TO_PLAY: RuleArticle[] = [
  {
    id: 'rule-two-teams',
    title: 'Good vs. Evil',
    body: 'The Villagers of Fearville lived peacefully, until the Haunts and Horrors arrived. Good wins by killing the Horror. Evil usually wins when only two players are left alive during the day. Travelers will sometimes pass through with motives of their own.',
  },
  {
    id: 'rule-day-night',
    title: 'Day and night',
    body: 'By day, talk, share information, and deceive. At night, follow the Storyteller’s private instructions, you may play an important role in the story.',
  },
  {
    id: 'rule-nominations',
    title: 'Nominations and execution',
    body: 'Each living player may nominate once a day, and each player can be nominated once. An execution needs votes from at least half the living players. The highest vote is executed. A tie executes nobody.',
  },
  {
    id: 'rule-death',
    title: 'Death is not the end',
    body: "Dead players still talk and still win with their team. They can't nominate, but they have one yes vote left to cast. Most abilities stop at death.",
  },
  {
    id: 'rule-wrong-information',
    title: 'Information can be wrong',
    body: 'Some abilities and curses may distort what appears to be true and false. Never trust individual information, even your own, always verify with others.',
  },
  {
    id: 'rule-fair',
    title: 'Keep the game fair',
    body: 'Lying about your role is welcome; peeking at private screens is not. Respect the other players and ask the neutral Storyteller for help if you need.',
  },
];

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
    id: 'traveler',
    name: 'Travelers',
    alignment: 'Neutral',
    description:
      'Neither good nor evil. Each wins in their own way, beside the team that wins, except the Jester, who wins alone.',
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
export const referenceRoles = (script: string, includePlus = true) =>
  scriptRoles(includePlus ? plusScript(script) : catalogScript(script));
/** The teams a script has, in reference order. */
export const referenceTeams = (script: string) =>
  TEAMS.filter((team) =>
    referenceRoles(script).some((r) => r.team === team.id),
  );
export const teamAnchor = (script: string, team: string) =>
  `roles-${catalogScript(script)}-${team}`;
export const curseAnchor = (script: ReferenceScript, curse: string) =>
  script === 'horrors' ? `curse-${curse}` : `dc-curse-${curse}`;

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
  nightRite: 'night-rite',
} as const;
export const cursesId = (script: ReferenceScript) =>
  script === 'horrors' ? 'hof-curses' : 'dc-curses';

/** Bookmarks into the rules land on the closest surviving card. */
export function referenceTarget(id: string) {
  if (id.startsWith('using-')) return SECTION_IDS.howToPlay;
  const match = /^(hof|dc)-(?:rules?|night-order|counts)(?:-|$)/.exec(id);
  return match
    ? cursesId(match[1] === 'hof' ? 'horrors' : 'holyMoonStars')
    : id;
}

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
export type ReferenceSide = RoleDef['team'] | 'curse' | 'plus';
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

/** One script's sections, in page order. */
export function scriptSections(
  script: ReferenceScript,
  text: TextLookup = bundled,
  includePlus = true,
): ReferenceSection[] {
  const roles = inRoleOrder(referenceRoles(script, includePlus), (r) => r.id);
  const roleItem = (r: RoleDef) => ({
    id: `role-${r.id}`,
    text: `${text(`role.${r.id}.name`, r.name)} ${text(`role.${r.id}.ability`, r.description)}`,
  });
  const plus = TEAMS.flatMap((team) =>
    roles.filter((r) => r.plus && r.team === team.id),
  );
  return [
    ...referenceTeams(script).map((team) => ({
      id: teamAnchor(script, team.id),
      title: `${team.name} · ${team.alignment}`,
      side: team.id,
      items: roles.filter((r) => !r.plus && r.team === team.id).map(roleItem),
    })),
    {
      id: cursesId(script),
      title: 'Curses',
      side: 'curse',
      items: CURSES.map((c) => ({
        id: curseAnchor(script, c.id),
        text: `${c.name} ${c.description}`,
      })),
    },
    ...(plus.length
      ? [
          {
            id: teamAnchor(script, 'plus'),
            title: 'Plus roles',
            side: 'plus' as const,
            items: plus.map(roleItem),
          },
        ]
      : []),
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
  ...scriptSections(view.script, text, view.includePlus),
];

/** The tiles' filter: every side of a script, by its own name, with how many
 * roles or curses it has. The first is all of them. */
export function referenceSides(sections: ReferenceSection[]) {
  const sides = sections.flatMap(({ side, items }) =>
    side ? [{ id: side, name: sideName(side), count: items.length }] : [],
  );
  const count = sides.reduce((n, side) => n + side.count, 0);
  return [{ id: 'all' as const, name: 'All', count }, ...sides];
}
const sideName = (side: ReferenceSide) =>
  side === 'plus'
    ? 'Plus'
    : side === 'curse'
      ? 'Curses'
      : TEAMS.find(({ id }) => id === side)!.name;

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
export const scriptOf = (id: string, includePlus = true) =>
  REFERENCE_SCRIPTS.find(({ id: script }) =>
    sectionOf(scriptSections(script, bundled, includePlus), id),
  )?.id;
