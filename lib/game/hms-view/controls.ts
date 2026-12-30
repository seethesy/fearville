// Storyteller and player controls for Divine Celestials.
import { type Game, type Actor, type Field, type Option } from '../types.ts';
import { actsAs, stActor, team } from '../rules/shared.ts';
import { holdsClaim } from '../rules/claims.ts';
import { declarationControls } from '../rules/fields.ts';
import { eclipsedToday } from '../hms/solar-eclipse.ts';
import { check, select, none } from './fields.ts';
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
      const eclipsed = eclipsedToday(g);
      if (eclipsed)
        add(
          'eclipseFalls',
          `${eclipsed.name} dies now`,
          `The Solar Eclipse visited ${eclipsed.name} last night, and they die during this Discovery. Choose the moment. Everyone hears who died, not why. If you start Discussion first, they die before it opens.`,
          [],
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
  if (me.role === 'astrophage' && me.alive && !me.used && day && living > 4)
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
  if (
    me.role === 'grimreaper' &&
    me.alive &&
    day &&
    g.players.some((p) => p.marked && p.alive)
  )
    add(
      'reap',
      'Reap your marks',
      `Marked: ${g.players
        .filter((p) => p.marked && p.alive)
        .map((p) => p.name)
        .join(
          ', ',
        )}. Every marked player dies now and all marks clear. Nobody learns it was you.`,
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
