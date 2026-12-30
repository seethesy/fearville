// Storyteller and player controls for Divine Celestials.
import { type Game, type Actor, type Field, type Option } from '../types.ts';
import { actsAs, marksOf, stActor, team } from '../rules/shared.ts';
import { mayReap } from '../hms/actions.ts';
import { holdsClaim } from '../rules/claims.ts';
import { declarationControls } from '../rules/fields.ts';
import { eclipsedToday } from '../hms/solar-eclipse.ts';
import { choosing, undecided } from '../hms/red-tulip.ts';
import { isisFields, overLimit } from '../hms/isis.ts';
import { awaitingLover } from '../hms/star-crossed.ts';
import { curseLabel } from '../rules/curses.ts';
import { nameOf } from '../engine/shared.ts';
import { check, select, none } from './fields.ts';
const curseField = (curses: string[]) =>
  select(
    'curse',
    'Curse to break',
    curses.map((id) => ({ value: id, label: curseLabel(id) })),
    '',
    true,
  );
export function hmsControls(
  g: Game,
  a: Actor,
  ps: Option[],
  add: (
    action: string,
    title: string,
    description: string,
    fields?: Field[],
    danger?: boolean,
  ) => void,
) {
  // The Vengeful curse's declaration.
  declarationControls(g, a, ps, add);
  const s = g.hms;
  const running = g.phase !== 'lobby' && g.phase !== 'ended';
  const day = [
    'discovery',
    'discussion',
    'nomination',
    'defense',
    'voting',
    'dayReview',
  ].includes(g.phase);
  const living = g.players.filter((p) => p.alive).length;
  const confirm = (label: string) => [
    { ...check('confirm', label), required: true },
  ];
  if (a.host) {
    if (running) {
      const tulip = choosing(g);
      if (tulip)
        add(
          'redTulip',
          `Break a curse for ${nameOf(g, tulip.player)}`,
          `The Horror killed ${nameOf(g, tulip.player)} (Red Tulip). Their page asks which curse to break, until the next dawn. Enter it here if they tell you.${tulip.fails ? ' They are impaired: nothing breaks.' : ''}`,
          [
            { key: 'player', label: '', type: 'hidden', value: tulip.player },
            curseField(tulip.curses),
          ],
        );
      const waits = undecided(g);
      if (waits?.among.length)
        add(
          'tulipHolder',
          `Choose whose ${curseLabel(waits.curse)} breaks`,
          `The Red Tulip chose ${curseLabel(waits.curse)}. Whoever you pick is no longer cursed with it. Nobody is told.`,
          [
            select(
              'holder',
              `Living Villager who is ${curseLabel(waits.curse)}`,
              ps.filter((o) => waits.among.some((p) => p.id === o.value)),
              '',
              true,
            ),
          ],
        );
      const lovers = awaitingLover(g);
      if (lovers && g.phase !== 'night')
        add(
          'newLover',
          `Choose a lover for ${lovers.p.name}`,
          `${lovers.p.name} is the Star-crossed now. Pick another Villager as their lover: they can’t die while that player lives. They learn it tonight, and the lover is not told.`,
          [
            select(
              'lover',
              `${lovers.p.name}’s lover`,
              ps.filter((o) => lovers.among.some((p) => p.id === o.value)),
              '',
              true,
            ),
          ],
        );
      const over = overLimit(g);
      if (over)
        add(
          'isisRevives',
          `Choose who ${over.p.name} revives`,
          `More players died at the same time than ${over.p.name} (Isis) can bring back. Those you pick are alive again at the next dawn. The others stay dead.`,
          isisFields(g, over),
        );
      for (const eclipsed of eclipsedToday(g))
        add(
          'eclipseFalls',
          `${eclipsed.name} dies now`,
          `The Solar Eclipse visited ${eclipsed.name} last night, and they die during this Discovery. Choose the moment. Everyone hears who died, not why. If you start Discussion first, they die before it opens.`,
          [{ key: 'player', label: '', type: 'hidden', value: eclipsed.id }],
          true,
        );
      if (
        g.players.some(
          (p) =>
            (team(p.role) === 'outsider' &&
              p.shown !== p.role &&
              p.role !== 'lostsoul') ||
            (p.role === 'lostsoul' && p.shown !== 'lostsoul'),
        )
      )
        add(
          'soberFools',
          'Sober up the Fools',
          'Every Fool learns their real character. Dazed and Lost Soul abilities still do not work.',
          confirm('Reveal real characters to the Fools'),
          true,
        );
      const st = stActor(g);
      if (st?.role === 'astrophage' && !s?.stUsed && day && living > 4)
        add(
          'astrophage',
          'End the day early (Storyteller’s Astrophage)',
          'Nominations stop at once and the night begins.',
          confirm('End the day now'),
          true,
        );
      if (
        st?.role === 'grimreaper' &&
        day &&
        g.players.some((p) => p.marked && p.alive)
      )
        add(
          'reap',
          'Reap marked players (Storyteller’s Shinigami)',
          'Every marked player dies now.',
          confirm('Kill every marked player'),
          true,
        );
    }
    return;
  }
  const me = g.players.find((p) => p.id === a.id);
  if (!me || !running) return;
  const tulip = choosing(g, me.id);
  if (tulip)
    add(
      'redTulip',
      'Break a curse',
      'The Horror killed you. These curses are in play. Choose one to break before the next dawn.',
      [curseField(tulip.curses)],
    );
  if (day && living > 4 && holdsClaim(g, me, 'astrophage'))
    add(
      'astrophage',
      'End the day early',
      'Once per game. Nominations stop at once and the night begins. Everyone hears that the day ended, but not who ended it.',
      confirm('End the day now'),
      true,
    );
  if (day && holdsClaim(g, me, 'amaterasu'))
    add(
      'amaterasu',
      'Skip tonight',
      'Once per game. Nobody acts tonight and dawn comes at once. Everyone sees that the night was skipped, but not who did it. You can’t take it back.',
      confirm('Skip tonight'),
      true,
    );
  // Whom they chose, not where another role's power sent the visit.
  const marked = day && mayReap(g, me) ? marksOf(g, me) : [];
  if (marked.length)
    add(
      'reap',
      'Reap your marks',
      `Marked: ${[...new Set(marked.map((m) => m.known.name))].join(
        ', ',
      )}. Every marked player dies now and all marks clear. Nobody learns it was you.${me.role === 'wukong' ? ' It is the one ability you may use today.' : ''}`,
      confirm('Kill every marked player'),
      true,
    );
  // An Amnesiac never sees their role's name, so their controls stay generic.
  const amnesiac = me.curse === 'amnesiac';
  if (actsAs(me) === 'fateweaver' && me.alive && !me.used)
    add(
      'fateweaverPref',
      amnesiac ? 'Choose a redirect' : 'Fateweaver: choose a redirect',
      'If one of your living neighbors dies, you ask the Storyteller to move the death to this player.',
      [
        select(
          'target',
          'Redirect to',
          none.concat(ps.filter((o) => o.value !== me.id)),
          me.pref ?? '',
        ),
      ],
    );
}
