// The Oracle's questions as the Storyteller's page and the server both read
// them: the bank, each question in words, and what a night's three must keep
// to. Which of them can be asked, and every answer, is worked out from the game
// in lib/game/hms/oracle-bank.ts.
import { curseDef, role } from './types.ts';

/** A question with its blanks filled in; a named player is empty until the
 * Storyteller picks them. */
export type OracleQuestion = {
  id: string;
  role?: string;
  curse?: string;
  count?: string;
  player?: string;
  other?: string;
};
export type OracleBlank = Exclude<keyof OracleQuestion, 'id'>;

/** The first night each question may be asked on. */
export type QuestionNight = 1 | 2 | 4;

type Entry = {
  from: QuestionNight;
  text: string;
  /** Its two players may be named in either order. */
  pair?: true;
};
/** Every question there is. `{a role}` brings its own article. */
export const ORACLE_BANK: Record<string, Entry> = {
  inGame: { from: 1, text: 'Is there {a role} in the game?' },

  feared: {
    from: 2,
    text: 'Were {count} or more Villagers feared last night?',
  },
  curse: { from: 2, text: 'Is there a Villager with the {curse} curse?' },
  traveler: { from: 2, text: 'Is there {a role} in the game?' },
  neighborEvil: { from: 2, text: 'Is one of your living neighbors Evil?' },
  evilPair: {
    from: 2,
    text: 'Do any two Evil players sit next to each other?',
  },
  horrorVote: { from: 2, text: 'Did the Horror vote yes today?' },
  cursed: { from: 2, text: 'Is {player} cursed?' },
  lastExecuted: { from: 2, text: 'Was the last player executed Good?' },
  hauntDied: { from: 2, text: 'Has any Haunt died?' },
  evilVisitor: {
    from: 2,
    text: 'Did an Evil player visit one of your neighbors last night?',
  },

  evil: { from: 4, text: 'Is {player} Evil?' },
  isRole: { from: 4, text: 'Is {player} the {role}?' },
  horrorOneOf: {
    from: 4,
    text: 'Is the Horror one of {player} and {other}?',
    pair: true,
  },
  sameTeam: {
    from: 4,
    text: 'Are {player} and {other} on the same team?',
    pair: true,
  },
  visited: { from: 4, text: 'Did {player} visit {other} last night?' },
  horrorNear: { from: 4, text: 'Is the Horror within 2 seats of you?' },
};

/** A night with no question submitted, where a question's key would stand. */
export const NO_QUESTION = 'none';

/** The blanks a question has, in the order they are read. */
export const blanksOf = (id: string): OracleBlank[] =>
  [...(ORACLE_BANK[id]?.text ?? '').matchAll(/\{(?:a )?(\w+)\}/g)].map(
    (m) => m[1] as OracleBlank,
  );

/** One key for a question with its blanks filled in: the same question about
 * another player is another question. */
export function questionKey(q: OracleQuestion): string {
  const values = blanksOf(q.id).map((b) => q[b] ?? '');
  if (ORACLE_BANK[q.id]?.pair) values.sort();
  // A Traveler role is asked about in the same words as any other.
  return [q.id === 'traveler' ? 'inGame' : q.id, ...values].join('/');
}

/** The question in words; a blank still to fill in is an ellipsis. */
export function questionText(
  q: OracleQuestion,
  nameOf: (player: string) => string,
): string {
  const word = (blank: OracleBlank) => {
    const value = q[blank];
    if (!value) return '…';
    if (blank === 'role') return role(value)?.name ?? value;
    if (blank === 'curse') return curseDef(value)?.name ?? value;
    return blank === 'count' ? value : nameOf(value);
  };
  return (ORACLE_BANK[q.id]?.text ?? '').replace(
    /\{(a )?(\w+)\}/g,
    (_, article: string | undefined, blank: OracleBlank) => {
      const text = word(blank);
      return article ? `${/^[AEIOU]/.test(text) ? 'an' : 'a'} ${text}` : text;
    },
  );
}

/** One Oracle's questions for the coming night. Storyteller only. */
export type OracleSheet = {
  player: string;
  night: number;
  /** The Storyteller has approved these three. */
  approved: boolean;
  questions: OracleQuestion[];
  /** What may be asked that night, with the blanks the app fills in. */
  kinds: OracleQuestion[];
  /** The roles a question may name. */
  roles: { id: string; side: 'good' | 'evil' | 'neutral'; inPlay: boolean }[];
  /** The players a question may name. */
  players: string[];
  /** How many of the three must be of the newest kind. */
  need: { from: QuestionNight; count: number };
  /** The questions they have been shown before, by `questionKey`. */
  asked: string[];
};

/** Why these three can't be approved, or '' when they can. */
export function questionsProblem(
  sheet: OracleSheet,
  questions: readonly OracleQuestion[],
  nameOf: (player: string) => string,
): string {
  if (questions.length !== 3) return 'Choose three questions.';
  const { night, kinds, roles, players, need, asked } = sheet;
  const sideOf = (id: string | undefined) => roles.find((r) => r.id === id);
  for (const [i, q] of questions.entries()) {
    const nth = `question ${i + 1}`;
    if (!kinds.some((k) => k.id === q.id))
      return `Choose another ${nth}: it can’t be asked tonight.`;
    for (const blank of blanksOf(q.id)) {
      const value = q[blank];
      if (!value)
        return blank === 'player' || blank === 'other'
          ? `Pick every player in ${nth}.`
          : `Fill in ${nth}.`;
      const known =
        blank === 'role'
          ? (sideOf(value)?.side === 'neutral') === (q.id === 'traveler')
          : blank === 'curse'
            ? !!curseDef(value)
            : blank === 'count'
              ? ['2', '3', '4'].includes(value)
              : players.includes(value);
      if (!known) return `Choose something else in ${nth}.`;
    }
    if (q.other && q.other === q.player)
      return `Name two different players in ${nth}.`;
    if (asked.includes(questionKey(q)))
      return `They have been shown “${questionText(q, nameOf)}” before.`;
    if (questions.slice(0, i).some((x) => questionKey(x) === questionKey(q)))
      return `“${questionText(q, nameOf)}” is there twice.`;
  }
  if (night === 1) {
    const named = questions.map((q) => sideOf(q.role)!);
    if (named.filter((r) => r.side === 'evil').length !== 1)
      return 'On night 1, ask about one Haunt or Horror role and two Villager roles.';
    if (new Set(named.map((r) => r.inPlay)).size < 2)
      return 'On night 1, one or two of the three answers must be yes.';
  }
  const newest = questions.filter(
    (q) => ORACLE_BANK[q.id].from === need.from,
  ).length;
  return newest < need.count
    ? `At least ${need.count === 1 ? 'one' : 'two'} of the three must be ${need.count === 1 ? 'a question' : 'questions'} from night ${need.from}.`
    : '';
}
