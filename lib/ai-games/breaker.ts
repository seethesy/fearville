// The moves a Breaker tries that the rules forbid: late, repeated, out of
// turn, from a dead seat, at somebody who cannot be chosen, or the
// Storyteller's own. Each is built from what the Breaker's page and the
// table show, like any other choice, and each must be refused. It is tried
// on a copy of the game, so one that is wrongly accepted changes nothing.
import { pickOne } from '../game/cpu/draw.ts';
import { isDead, nameIn } from '../game/cpu/record.ts';
import type { Draw, Sight } from '../game/cpu/types.ts';
import type { Command } from '../game/types.ts';

export type Attempt = {
  /** What is tried, after the player's name: "nominates again". */
  tried: string;
  why: string;
  command: Command;
  /** It takes the moment into account, so it is worth trying more often. */
  apt: boolean;
};

/** A night choice or a ballot of this seat's that has since closed. */
export type Spent = {
  night?: { task: string; round: string; target: string };
  ballot?: { id: string; target: string };
};

const STORYTELLER = [
  ['finishDay', 'ends the day'],
  ['advance', 'ends this part of the day'],
  ['dawn', 'brings on the dawn'],
  ['clearVote', 'clears a vote'],
] as const;

/** Every forbidden move open to the Breaker now. */
export function attempts(sight: Sight, spent: Spent, draw: Draw): Attempt[] {
  const { view, open, mind } = sight;
  const me = mind.seat;
  const name = nameIn(open);
  const others = open.seats.map((s) => s.id).filter((id) => id !== me);
  const alive = others.filter((id) => !isDead(open, id));
  const dead = others.filter((id) => isDead(open, id));
  const gone = isDead(open, me);
  const own = view.players.find((p) => p.id === me)!;
  const list: Attempt[] = [];
  const add = (tried: string, why: string, command: Command, apt = true) =>
    list.push({ tried, why, command, apt });
  const someone = pickOne(alive, draw('at')) ?? me;

  const day = view.phase !== 'night';
  if (view.phase === 'nomination') {
    if (own.hasNominated)
      add('nominates again', 'One nomination a day is all a player has.', {
        action: 'nominate',
        target: someone,
      });
    else if (gone)
      add(
        `nominates ${name(someone)} from the dead`,
        'The dead cannot nominate.',
        {
          action: 'nominate',
          target: someone,
        },
      );
    else {
      const corpse = pickOne(dead, draw('corpse'));
      if (corpse)
        add(
          `nominates ${name(corpse)}, who is dead`,
          'Only the living can be nominated.',
          {
            action: 'nominate',
            target: corpse,
          },
        );
      const twice = pickOne(
        view.players
          .filter((p) => p.nominated && p.id !== me && alive.includes(p.id))
          .map((p) => p.id),
        draw('twice'),
      );
      if (twice)
        add(
          `nominates ${name(twice)} a second time today`,
          'Nobody is nominated twice in a day.',
          {
            action: 'nominate',
            target: twice,
          },
        );
      add(
        'nominates somebody who is not at the table',
        'Only a player at the table can be nominated.',
        {
          action: 'nominate',
          target: 'nobody',
        },
      );
    }
  } else
    add(
      `nominates ${name(someone)} out of turn`,
      'Nominations are not open.',
      { action: 'nominate', target: someone },
      false,
    );

  if (view.phase === 'voting' && view.active) {
    if (view.active.target === me)
      add(
        'votes on their own nomination',
        'A nominee does not vote on themselves.',
        {
          action: 'vote',
          yes: false,
          ballot: view.active.id,
        },
      );
    else if (gone && !own.ghost)
      add(
        'votes a second time from the dead',
        'The dead have one yes vote a game.',
        {
          action: 'vote',
          yes: true,
          ballot: view.active.id,
        },
      );
    else
      add('votes “maybe”', 'A vote is yes, no or nothing.', {
        action: 'vote',
        yes: 'maybe',
        ballot: view.active.id,
      });
  } else
    add(
      'votes with no vote open',
      'There is nothing to vote on.',
      {
        action: 'vote',
        yes: true,
        ...(view.active && { ballot: view.active.id }),
      },
      false,
    );
  if (spent.ballot && view.active?.id !== spent.ballot.id)
    add(
      `votes on ${name(spent.ballot.target)} too late`,
      'That vote has closed.',
      {
        action: 'vote',
        yes: true,
        ballot: spent.ballot.id,
      },
    );

  const card = view.nightChoice;
  if (card && card.count) {
    const barred = card.options.filter((o) => !o.eligible).map((o) => o.id);
    const wrong = pickOne(barred, draw('barred'));
    add(
      wrong
        ? `chooses ${wrong === me ? 'themselves' : name(wrong)}, who cannot be chosen`
        : 'chooses somebody who is not at the table',
      'The ability cannot reach them.',
      {
        action: 'nightChoice',
        task: card.task,
        round: card.round,
        target: wrong ?? 'nobody',
        ...(card.count > 1 && { target2: wrong ?? 'nobody' }),
        ...(card.pick && { pick: card.pick.options[0]?.value }),
      },
    );
    add('answers for somebody else’s ability', 'It is not theirs to answer.', {
      action: 'nightChoice',
      task: 'monster:' + someone,
      round: card.round,
      target: someone,
    });
  }
  if (spent.night && (day || gone))
    add(
      gone && !day
        ? 'uses their ability from the dead'
        : 'sends their night choice after the night',
      gone && !day ? 'The dead have no ability.' : 'The night is over.',
      {
        action: 'nightChoice',
        task: spent.night.task,
        round: spent.night.round,
        target: spent.night.target,
      },
    );
  const [action, words] = pickOne(STORYTELLER, draw('storyteller'));
  add(words, 'Only the Storyteller may.', { action }, false);
  return list;
}
/** The move a Breaker tries now: one that fits the moment, more often. */
export function attempt(sight: Sight, spent: Spent, draw: Draw): Attempt {
  const list = attempts(sight, spent, draw);
  const apt = list.filter((a) => a.apt);
  return apt.length && draw('apt') < 0.7
    ? pickOne(apt, draw('which'))
    : pickOne(list, draw('which'));
}
