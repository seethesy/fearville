// The Oracle: every night they are shown three yes or no questions, submit
// one and learn its answer. The app proposes the three before the night and
// the Storyteller approves them; once shown, none of the three comes back.
import { dealtBefore, fitsTable } from '../types/setup.ts';
import {
  tableRoles,
  type Command,
  type Game,
  type HmsState,
  type Player,
} from '../types.ts';
import type { ResolveAbilityContext } from '../engine/script.ts';
import { ruledToday } from '../engine/ruling.ts';
import { log, nameOf, person, requireThat } from '../engine/shared.ts';
import { mayBeWoken } from '../rules/curses.ts';
import { hash, nextRole } from '../rules/identity.ts';
import { skipsNight } from '../rules/nightfall.ts';
import { settledAnswer } from '../rules/answers.ts';
import { actsAs, clean, hms, seats, type Task } from '../rules/shared.ts';
import type { ChoiceSpec } from '../rules/choices.ts';
import { answerPart, words } from '../message-card.ts';
import {
  blanksOf,
  NO_QUESTION,
  ORACLE_BANK,
  questionKey,
  questionsProblem,
  questionText,
  type OracleBlank,
  type OracleQuestion,
  type OracleSheet,
} from '../oracle.ts';
import {
  askableCurses,
  canAsk,
  fearedCount,
  trueAnswer,
} from './oracle-bank.ts';

const isFractured = (p: Player) => p.curse === 'fractured' && !!p.fractured;
/** The player has the ability on the night about to begin. A Fractured
 * player's role for it is picked at the same time, so either of theirs counts. */
const willAsk = (g: Game, p: Player) =>
  p.alive
    ? [actsAs(p), isFractured(p) && p.fractured, p.copy?.role].includes(
        'oracle',
      )
    : [p.role, isFractured(p) && p.fractured].includes('oracle') &&
      mayBeWoken(g, p);

/** Whose questions the Storyteller approves before the night: the living, and
 * a dead one a Medium in play may wake. */
export const oracles = (g: Game) => seats(g).filter((p) => willAsk(g, p));

const inOrder = <T>(items: readonly T[], salt: string, of: (x: T) => string) =>
  items
    .map((x) => ({ x, k: hash(`${of(x)}|${salt}`) }))
    .sort((a, b) => a.k - b.k)
    .map(({ x }) => x);

/** The roles a question may name: never one the Oracle knows to be theirs. */
function askableRoles(g: Game, p: Player): OracleSheet['roles'] {
  const own = [p.role, p.fractured, p.copy?.role, 'oracle'];
  return tableRoles(g)
    .filter((r) => fitsTable(r, g.players.length) && !own.includes(r.id))
    .map((r) => ({
      id: r.id,
      side:
        r.team === 'traveler'
          ? 'neutral'
          : r.team === 'minion' || r.team === 'demon'
            ? 'evil'
            : 'good',
      inPlay: g.players.some((q) => q.role === r.id),
    }));
}

/** Everything a question of this kind may still be, its players left empty
 * where nobody is named yet. */
function fillings(
  g: Game,
  id: string,
  sheet: Pick<OracleSheet, 'roles' | 'asked'>,
): OracleQuestion[] {
  const values: Partial<Record<OracleBlank, string[]>> = {
    role: sheet.roles
      .filter((r) => (r.side === 'neutral') === (id === 'traveler'))
      .map((r) => r.id),
    curse: askableCurses(),
    count: [fearedCount(g.players.length)],
  };
  let all: OracleQuestion[] = [{ id }];
  for (const blank of blanksOf(id))
    if (values[blank])
      all = all.flatMap((q) =>
        values[blank]!.map((v) => ({ ...q, [blank]: v })),
      );
  return all.filter((q) => !sheet.asked.includes(questionKey(q)));
}

/** Night 1's three: an Evil role and two Villager roles, some of them in the
 * game and some not. */
function firstThree(roles: OracleSheet['roles'], salt: string) {
  const mixed = (side: string) =>
    inOrder(
      roles.filter((r) => r.side === side),
      salt,
      (r) => r.id,
    );
  const [evil, good] = [mixed('evil'), mixed('good')];
  const threes = evil.flatMap((e) =>
    good.flatMap((a, i) => good.slice(i + 1).map((b) => [e, a, b])),
  );
  const three = inOrder(
    threes.filter((x) => new Set(x.map((r) => r.inPlay)).size > 1),
    salt,
    (x) => x.map((r) => r.id).join(),
  )[0];
  return inOrder(three ?? [], salt, (r) => r.id).map((r) => ({
    id: 'inGame',
    role: r.id,
  }));
}

/** One Oracle's questions for the coming night: the three approved, or the
 * three proposed. Proposals follow from the game, so they stay the same until
 * it changes. */
export function oracleSheet(g: Game, p: Player): OracleSheet {
  const night = g.phase === 'lobby' ? 1 : g.night + 1;
  const mine = g.hms?.oracle?.[p.id];
  const next = mine?.next;
  const roles = askableRoles(g, p);
  // What an earlier game showed them doesn't count.
  const asked = g.phase === 'lobby' ? [] : (mine?.asked ?? []);
  const salt = `${g.code}|${night}|${p.id}|${g.players.map((q) => q.role).join()}|${asked.length}`;
  const kinds = Object.keys(ORACLE_BANK)
    .filter((id) => {
      const { from } = ORACLE_BANK[id];
      return from === 1 || (from <= night && night > 1 && canAsk(g, id));
    })
    .flatMap((id) =>
      inOrder(fillings(g, id, { roles, asked }), salt, questionKey).slice(0, 1),
    );
  const from = night === 1 ? 1 : night < 4 ? 2 : 4;
  const of = (newest: boolean) =>
    inOrder(
      kinds.filter((k) => (ORACLE_BANK[k.id].from === from) === newest),
      salt,
      (k) => k.id,
    );
  const count = night === 1 ? 3 : night < 4 ? 1 : 2;
  const sheet: OracleSheet = {
    player: p.id,
    night,
    approved: false,
    questions: [],
    kinds,
    roles,
    players: seats(g)
      .filter((q) => q.id !== p.id)
      .map((q) => q.id),
    need: {
      from,
      count: night === 1 ? count : Math.min(count, of(true).length),
    },
    asked,
  };
  if (
    next?.night === night &&
    !questionsProblem(sheet, next.questions, (id) => nameOf(g, id))
  )
    return { ...sheet, approved: true, questions: next.questions };
  // Two of the newest kind and one of an older kind, as far as there are any.
  const [newest, older] = [of(true), of(false)];
  const proposed =
    night === 1
      ? firstThree(roles, salt)
      : [...newest.slice(0, 2), ...older.slice(0, 1), ...newest.slice(2)];
  const spare = kinds.length
    ? inOrder(fillings(g, 'inGame', { roles, asked }), salt, questionKey)
    : [];
  return {
    ...sheet,
    questions: [
      ...new Map(
        [...proposed, ...spare].map((q) => [questionKey(q), q]),
      ).values(),
    ].slice(0, 3),
  };
}

/** The sheets the Storyteller works on now: with the setup picks, and once
 * the day is ruled on. */
export const questionSheets = (g: Game) =>
  g.phase === 'lobby' ||
  (g.phase === 'dayReview' && ruledToday(g) && !skipsNight(g))
    ? oracles(g).map((p) => oracleSheet(g, p))
    : [];

/** Why the coming night can't begin yet, or ''. */
export function questionsWaiting(g: Game): string {
  const names = oracles(g)
    .filter((p) => !oracleSheet(g, p).approved)
    .map((p) => p.name);
  return names.length
    ? `Approve tonight’s questions for ${names.join(' and ')} (Oracle) first.`
    : '';
}

const readQuestions = (x: unknown): OracleQuestion[] =>
  (Array.isArray(x) ? x : []).slice(0, 3).map((raw: unknown) => {
    const given = (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      unknown
    >;
    const id = clean(given.id);
    return {
      id,
      ...Object.fromEntries(blanksOf(id).map((b) => [b, clean(given[b])])),
    };
  });

/** The Storyteller approves one Oracle's three questions. */
export function approveQuestions(g: Game, c: Command, now: number): string {
  requireThat(
    g.phase === 'lobby' || g.phase === 'dayReview',
    'The questions are approved before a night begins.',
  );
  const p = person(g, c.player);
  requireThat(oracles(g).includes(p), 'This player has no questions to ask.');
  const sheet = oracleSheet(g, p);
  const questions = readQuestions(c.questions);
  const problem = questionsProblem(sheet, questions, (id) => nameOf(g, id));
  requireThat(!problem, problem);
  const s = hms(g);
  const mine = ((s.oracle ??= {})[p.id] ??= { asked: [] });
  mine.next = { night: sheet.night, questions };
  log(
    g,
    `Night ${sheet.night} questions for ${p.name}: ${questions.map((q) => questionText(q, (id) => nameOf(g, id))).join(' ')}`,
    now,
  );
  return `Approve ${p.name}’s three questions for night ${sheet.night}.`;
}

/** Starts the game with the questions approved in the lobby, and nothing an
 * earlier game left. */
export function keepApproved(g: Game, before: HmsState['oracle']) {
  for (const [id, { next }] of Object.entries(before ?? {}))
    if (next?.night === 1) (hms(g).oracle ??= {})[id] = { asked: [], next };
}

/** Shows an Oracle the questions approved for tonight. They are gone for good
 * from here on, whichever is submitted. */
export function showQuestions(g: Game, p: Player) {
  const mine = g.hms?.oracle?.[p.id];
  if (!mine?.next || mine.next.night !== g.night) return;
  mine.tonight = mine.next;
  delete mine.next;
  mine.asked.push(...mine.tonight.questions.map(questionKey));
}
/** As the night begins, each living player with the ability sees theirs. */
export function openQuestions(g: Game) {
  for (const p of seats(g)) {
    const has =
      p.alive &&
      [isFractured(p) ? nextRole(p) : actsAs(p), p.copy?.role].includes(
        'oracle',
      );
    if (has) showQuestions(g, p);
  }
}
/** The three this Oracle chooses from tonight. A table saved in a night before
 * they were approved has none, so it gets three about the roles in the game. */
export const tonightsQuestions = (g: Game, p: Player): OracleQuestion[] => {
  const oracle = g.hms?.oracle;
  const tonight = oracle?.[p.id]?.tonight;
  if (tonight?.night === g.night) return tonight.questions;
  return !oracle && dealtBefore(g)
    ? firstThree(askableRoles(g, p), `${g.code}|${g.night}|${p.id}`)
    : [];
};

/** The questions this step may answer: the three an Oracle is asked to choose
 * from, or for Wukong, who asks nothing, any the bank has for tonight. One that
 * names two players, or a player and a role, is left out. */
export function questionsFor(g: Game, t: Task, p: Player): OracleQuestion[] {
  if (!t.from) return tonightsQuestions(g, p);
  const sheet = { roles: askableRoles(g, p), asked: [] };
  const others = seats(g).filter((q) => q.id !== p.id);
  return Object.keys(ORACLE_BANK)
    .filter((id) => ORACLE_BANK[id].from <= g.night && canAsk(g, id))
    .flatMap((id) => fillings(g, id, sheet))
    .flatMap((q) => {
      const blanks = blanksOf(q.id);
      if (!blanks.includes('player')) return [q];
      return blanks.length > 1
        ? []
        : others.map((o) => ({ ...q, player: o.id }));
    });
}

export function oracleSpec(
  g: Game,
  me: Player,
  base: Omit<ChoiceSpec, 'label' | 'eligible'>,
): ChoiceSpec | null {
  const questions = tonightsQuestions(g, me);
  if (!questions.length) return null;
  return {
    ...base,
    label:
      'Choose one question to have answered. You never see any of the three again.',
    pick: {
      label: 'Choose a question',
      open: true,
      options: questions.map((q) => ({
        value: questionKey(q),
        label: questionText(q, (id) => nameOf(g, id)),
      })),
    },
    eligible: () => false,
  };
}

export function resolveOracle(
  g: Game,
  t: Task,
  c: Command,
  context: ResolveAbilityContext,
): string {
  const { p, fine, send } = context;
  const picked =
    clean(c.question) || context.choice?.pick || (t.from ? '' : NO_QUESTION);
  if (picked === NO_QUESTION) {
    context.came?.({ answer: 'No question' });
    const text = 'You asked no question tonight, so you learn nothing.';
    send(text, [words(text)]);
    return 'Oracle asked nothing.';
  }
  const q = questionsFor(g, t, p).find((x) => questionKey(x) === picked);
  requireThat(
    q,
    t.from
      ? 'Choose the question they get an answer to.'
      : 'Choose one of tonight’s three questions.',
  );
  const text = questionText(q, (id) => nameOf(g, id));
  const truth = trueAnswer(g, p, q);
  const told = settledAnswer(g, p, fine, c, {
    truth: truth ?? '',
    differs: 'This differs from the true answer.',
    open: !truth,
  });
  requireThat(told === 'Yes' || told === 'No', `Choose yes or no: “${text}”`);
  context.came?.({
    answer: `${text} ${told}`,
    untrue: !!truth && told !== truth,
  });
  send(`${text} ${told}.`, [answerPart(told, text)]);
  return `${t.from ? `${p.name} learns` : 'Oracle asks'} “${text}”: ${told}.`;
}
