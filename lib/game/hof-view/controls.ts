import { declarationControls } from '../rules/fields.ts';
export { declarationControls } from '../rules/fields.ts';
// Storyteller and player controls for Horrors of Fearville.
import { type Game, type Actor, type Field, type Option } from '../types.ts';
import { nameOf } from '../engine/shared.ts';
import { awaitingTarget, lostHow, targetField } from '../rules/target.ts';
import { DAY, select, none, roles } from './fields.ts';
export function hofControls(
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
  const s = g.hms;
  const day = DAY.includes(g.phase);
  const running = g.phase !== 'lobby' && g.phase !== 'ended';
  const living = (except = '') =>
    ps.filter((o) =>
      g.players.some(
        (q) => q.id === o.value && q.alive && !q.departed && q.id !== except,
      ),
    );
  const offer = s?.deathQueue.find(
    (d) => d.ready && d.bodyguard && d.bodyguard.decision === undefined,
  );
  if (offer && (a.host || a.id === offer.bodyguard?.player)) {
    const victim = nameOf(g, offer.player);
    const fields: Field[] = [
      { key: 'death', label: '', type: 'hidden', value: offer.id },
    ];
    add(
      'bodyguardAccept',
      'Die in ' + victim + '’s place',
      `The Storyteller confirmed that ${victim} will die tonight. Take their place?`,
      fields,
      true,
    );
    add(
      'bodyguardDecline',
      'Let ' + victim + ' die',
      `Decline to take ${victim}’s place.`,
      fields,
    );
  }
  const researchFields = (except: string) =>
    [1, 2, 3].flatMap((i) => [
      select(
        'player' + i,
        `Player ${i}`,
        none.concat(living(except)),
        '',
        true,
      ),
      select('role' + i, `Role ${i}`, none.concat(roles()), '', true),
    ]);
  if (a.host) {
    if (!running) return;
    // Retired Researcher: only on tables saved mid-game.
    const researchers = g.players.filter(
      (q) => q.role === 'researcher' && !q.used,
    );
    if (day && researchers.length)
      add(
        'researcherDeclare',
        'Record a Researcher declaration',
        'Once per game. Only you learn whether it is correct; the Researcher finds out at the end of the game.',
        [
          select(
            'player',
            'Researcher',
            ps.filter((o) => researchers.some((q) => q.id === o.value)),
            researchers[0].id,
            true,
          ),
          ...researchFields(''),
        ],
      );
    declarationControls(g, a, ps, add);
    for (const p of awaitingTarget(g))
      add(
        'newTarget',
        `New target for ${p.name}`,
        `${nameOf(g, p.charge!)}, the target of ${p.name} (Executioner), ${lostHow(g, p)}. Only ${p.name} is told who comes next.`,
        [
          { key: 'player', label: '', type: 'hidden', value: p.id },
          targetField(g, p),
        ],
      );
    return;
  }
  const me = g.players.find((q) => q.id === a.id);
  if (!me || !running) return;
  if (day && me.role === 'researcher' && !me.used)
    add(
      'researcherDeclare',
      'Declare three roles (Researcher)',
      'Once per game. Your declaration is public. You learn whether you were right at the end of the game.',
      researchFields(me.id),
    );
  declarationControls(g, a, ps, add);
}
