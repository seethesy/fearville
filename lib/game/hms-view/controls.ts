// Storyteller and player controls for Divine Celestials.
import { type Game, type Actor, type Field, type Option } from '../types.ts';
import { actsAs, livingNeighbors, stActor, team } from '../hms.ts';
import { isHof } from '../hof.ts';
import { hofControls, declarationControls } from '../hof-view.ts';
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
  if (isHof(g)) return hofControls(g, a, ps, add);
  // The Vengeful curse's declaration (FEAR-88).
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
      const prophets = g.players.filter((p) => p.role === 'prophet' && p.alive);
      if (prophets.length)
        add(
          'prophetReveal',
          'Prophet revealed their information',
          'Queue the Prophet and a living neighbor of your choice to die tonight. Protection can still save them.',
          [
            select(
              'player',
              'Prophet',
              ps.filter((o) => prophets.some((p) => p.id === o.value)),
              prophets[0].id,
              true,
            ),
            select(
              'neighbor',
              'Neighbor who also dies (your choice)',
              none.concat(
                ps.filter((o) =>
                  livingNeighbors(g, prophets[0]).some((p) => p.id === o.value),
                ),
              ),
              '',
              livingNeighbors(g, prophets[0]).length > 0,
            ),
          ],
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
          'Reap marked players (Storyteller’s Grim Reaper)',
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
  // FEAR-92: the Polestar's public declaration, before the vote closes.
  if (
    me.role === 'polestar' &&
    me.alive &&
    !me.used &&
    day &&
    g.phase !== 'dayReview'
  )
    add(
      'polestar',
      'Polestar: shield a player from execution',
      'Once per game. Everyone sees your declaration. The player can’t be executed today.',
      [
        select(
          'target',
          'Player',
          ps.filter((o) => g.players.some((p) => p.id === o.value && p.alive)),
          '',
          true,
        ),
        ...confirm('Declare it to everyone'),
      ],
      true,
    );
  if (actsAs(me) === 'fateweaver' && me.alive && !me.used)
    add(
      'fateweaverPref',
      'Fateweaver: choose a redirect',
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
