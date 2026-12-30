// The Red Tulip: a Horror's ability that kills them shows them which curses
// the living carry, and they choose one to break for good. Whose curse it was
// is the Storyteller's to know: no holder is told, the player it leaves
// included. What each Red Tulip came to is kept in `HmsState.tulips`.
import { log, nameOf, person, requireThat, tell } from '../engine/shared.ts';
import { listed } from '../listed.ts';
import { messageCard, words } from '../message-card.ts';
import { curseLabel } from '../rules/curses.ts';
import { preventedBy } from '../rules/death.ts';
import { roleNow } from '../rules/identity.ts';
import { clean, hms, team } from '../rules/shared.ts';
import {
  CURSES,
  type CardPart,
  type Command,
  type DeathItem,
  type Game,
  type Player,
  type Tulip,
} from '../types.ts';
import { wellButEclipsed } from './solar-eclipse.ts';

/** The deaths a Horror's own ability brings. */
const KILLS = ['reaped', 'Solar Eclipse', 'Dreameater'];

/**
 * What a death sets off: nothing, their ability, or an ability that fails
 * because they are Drunk, feared by something else, or have the role only as a
 * Fractured player's other one. It works once, a second life included.
 */
export function tulipDeath(
  g: Game,
  v: Player,
  d: DeathItem,
): '' | 'works' | 'fails' {
  if (roleNow(g, v) !== 'redtulip' || !KILLS.includes(d.cause)) return '';
  if (g.hms?.tulips?.some((t) => t.player === v.id)) return '';
  return v.role === 'redtulip' && wellButEclipsed(g, v) ? 'works' : 'fails';
}

/** The death form's answer for one curse of a list that may be untrue. */
export const listKey = (curse: string) => 'tulip_' + curse;
/** Why an impaired Red Tulip's death can't be settled yet, or ''. */
export const missingList = (c: Command) =>
  CURSES.every((k) => ['yes', 'no'].includes(clean(c[listKey(k.id)])))
    ? ''
    : 'Choose which curses the Red Tulip’s list shows.';

/** Whether a living Black Hole chose them. Its fear only lifts the curse for a
 * while, so that Sinful still counts and can still be broken. */
const pulled = (g: Game, p: Player, gone: readonly string[]) =>
  !!g.hms?.blackHoles?.some(
    ({ player, targets }) =>
      targets.includes(p.id) &&
      g.players.some(
        (q) =>
          q.id === player &&
          q.role === 'blackhole' &&
          q.alive &&
          !q.departed &&
          !gone.includes(q.id),
      ),
  );
/** The living Villagers who carry a curse. Those in `gone` are as good as dead. */
export const holders = (g: Game, curse: string, gone: readonly string[] = []) =>
  g.players.filter(
    (p) =>
      p.alive &&
      !p.departed &&
      !gone.includes(p.id) &&
      team(p.role) === 'townsfolk' &&
      (p.curse === curse || (curse === 'sinful' && pulled(g, p, gone))),
  );
/** The curses in play. Those who die by the same act don't count as living. */
function inPlay(g: Game) {
  const dying = hms(g)
    .deathQueue.filter((d) => d.ready && !preventedBy(g, d))
    .map((d) => d.player);
  return CURSES.filter((k) => holders(g, k.id, dying).length).map((k) => k.id);
}

/** A Red Tulip has died. By day they are asked at once, by night at dawn,
 * when the deaths are announced. */
export function tulipDied(
  g: Game,
  v: Player,
  d: DeathItem,
  c: Command,
  now: number,
) {
  const how = tulipDeath(g, v, d);
  if (!how) return;
  const tulip: Tulip = {
    player: v.id,
    state: 'killed',
    curses:
      how === 'fails'
        ? CURSES.filter((k) => clean(c[listKey(k.id)]) === 'yes').map(
            (k) => k.id,
          )
        : [],
    ...(how === 'fails' && { fails: true }),
  };
  (hms(g).tulips ??= []).push(tulip);
  if (!d.night) ask(g, tulip, now);
}

/** Shows them the curses in play. One whose ability fails reads the same. */
function ask(g: Game, tulip: Tulip, now: number) {
  if (!tulip.fails) tulip.curses = inPlay(g);
  tulip.state = tulip.curses.length ? 'asked' : 'done';
  const names = listed(tulip.curses.map(curseLabel));
  const killed = 'The Horror killed you.';
  const none = 'No living Villager is cursed.';
  const choose = 'Choose one to break before the next dawn.';
  tell(
    g,
    tulip.player,
    names
      ? `${killed} Curses in play: ${names}. ${choose}`
      : `${killed} ${none}`,
    messageCard(
      'The Horror killed you',
      names
        ? [
            words('Curses in play:'),
            ...tulip.curses.map((curse): CardPart => ({
              kind: 'curse',
              curse,
            })),
            words(choose),
          ]
        : [words(none)],
    ),
    now,
  );
  log(
    g,
    `${nameOf(g, tulip.player)} (Red Tulip) is shown ${names ? `these curses: ${names}` : 'that no living Villager is cursed'}.${tulip.fails ? ' They are impaired: nothing breaks.' : ''}`,
    now,
  );
}

/** A Red Tulip who still has to choose, for the Storyteller or themselves. */
export const choosing = (g: Game, id?: string) =>
  g.hms?.tulips?.find(
    (t) => t.state === 'asked' && (id === undefined || t.player === id),
  );
/** The choice that waits for the Storyteller to say whose curse it breaks. */
export const undecided = (g: Game) => {
  const tulip = g.hms?.tulips?.find((t) => t.state === 'chosen');
  return tulip && { curse: tulip.chosen!, among: holders(g, tulip.chosen!) };
};
/** Why the night or the dawn has to wait for that, or ''. */
export const holderWaits = (g: Game) => {
  const waits = undecided(g);
  return waits?.among.length
    ? `Choose whose ${curseLabel(waits.curse)} breaks first.`
    : '';
};

/** Takes the curse off for good. The holder's own page stops showing it. */
function breakCurse(g: Game, q: Player, curse: string, now: number) {
  const s = hms(g);
  if (q.curse === curse) delete q.curse;
  if (curse === 'fractured') {
    delete q.fractured;
    delete q.fracturedNext;
    delete q.fracturedTonight;
    delete s.dayRoles?.[q.id];
  }
  if (curse === 'sinful')
    for (const hole of s.blackHoles ?? [])
      hole.targets = hole.targets.filter((id) => id !== q.id);
  log(g, `${q.name}’s ${curseLabel(curse)} is broken (Red Tulip).`, now);
}

/** Breaks the chosen curse, or leaves it to the Storyteller to say whose. */
function settle(g: Game, tulip: Tulip, now: number) {
  const curse = tulip.chosen!;
  const [holder, another] = tulip.fails ? [] : holders(g, curse);
  tulip.state = another ? 'chosen' : 'done';
  if (another) return;
  if (holder) breakCurse(g, holder, curse, now);
  else
    log(
      g,
      tulip.fails
        ? 'The Red Tulip is impaired: nothing breaks.'
        : `Nobody living carries ${curseLabel(curse)} any more: nothing breaks.`,
      now,
    );
}

/** The choice, by the Red Tulip or by the Storyteller for them. They are told
 * what they chose, never whether it worked. */
export function chooseCurse(
  g: Game,
  actor: { id: string; host: boolean },
  c: Command,
  now: number,
): string {
  const tulip = choosing(g, actor.host ? clean(c.player) : actor.id);
  requireThat(tulip, 'There is no curse to choose now.');
  const curse = clean(c.curse);
  requireThat(tulip.curses.includes(curse), 'Choose a curse from the list.');
  tulip.chosen = curse;
  const chose = `You chose to break ${curseLabel(curse)}.`;
  tell(
    g,
    tulip.player,
    chose,
    messageCard('Your choice', [
      words('You chose to break:'),
      { kind: 'curse', curse },
    ]),
    now,
  );
  log(
    g,
    `${nameOf(g, tulip.player)} (Red Tulip) chooses to break ${curseLabel(curse)}${actor.host ? ', entered by the Storyteller' : ''}.`,
    now,
  );
  settle(g, tulip, now);
  return chose;
}

/** The Storyteller says which of its holders loses the chosen curse. */
export function chooseHolder(g: Game, c: Command, now: number): string {
  const tulip = g.hms?.tulips?.find((t) => t.state === 'chosen');
  requireThat(tulip, 'No curse waits to be broken.');
  const q = person(g, clean(c.holder));
  requireThat(
    holders(g, tulip.chosen!).includes(q),
    `Choose a living Villager who is ${curseLabel(tulip.chosen!)}.`,
  );
  tulip.state = 'done';
  breakCurse(g, q, tulip.chosen!, now);
  return `${q.name} is no longer ${curseLabel(tulip.chosen!)}.`;
}

/** Dawn has come: a choice nobody made is gone. One whose holders have since
 * died settles by itself. */
export function lapseTulips(g: Game, now: number) {
  for (const tulip of g.hms?.tulips ?? []) {
    if (tulip.state === 'chosen') settle(g, tulip, now);
    if (tulip.state !== 'asked') continue;
    tulip.state = 'done';
    log(
      g,
      `${nameOf(g, tulip.player)} (Red Tulip) chose no curse before dawn: nothing breaks.`,
      now,
    );
  }
}
/** Those a Horror killed in the night are asked as the deaths are announced. */
export function askAtDawn(g: Game, now: number) {
  for (const tulip of g.hms?.tulips ?? [])
    if (tulip.state === 'killed') ask(g, tulip, now);
}
