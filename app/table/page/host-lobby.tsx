'use client';
import { useId } from 'react';
import { CircleCheck, Moon, TriangleAlert } from 'lucide-react';
import { GlossaryText } from '@/components/glossary-text';
import { ShareInvite } from '@/components/share-invite';
import { InviteFriends } from '@/components/social/invite-friends';
import { StorytellerAppearance } from '@/components/storyteller-appearance';
import { TablePlayers } from '@/components/table-players';
import { seatedText, unseatedText } from '@/lib/game/seat-order';
import { useRemoteSwitches } from '@/components/remote-switches';
import { offeredPatterns } from '@/lib/flags/catalog';
import { PATTERN_SHORT, movePlans, vigilNames } from '@/lib/rite/types';
import { cn } from '@/lib/utils';
import { type TableContext } from './display.tsx';
import { ActionLabel } from '@/components/action-label';
import { checksByStep, summary, type SetupStep } from './setup-steps.ts';

// Sandbox seat controls: secondary actions in the Players card.
const DUMMY_ACTIONS = ['addDummy', 'removeDummy'];
// Controls that live in the Setup tab's steps, or in this tab's own rows.
const STEP_ACTIONS = [
  'setScript',
  'setRoleDistribution',
  'resetRoleDistribution',
  'saveSetup',
  'start',
];
/** The start command alone: the setup picks are saved in the Setup step. */
const START = { confirmSetup: true };

/**
 * The Storyteller's Lobby tab. It leads with the players: who has joined,
 * where they sit and who still needs a seat, with the seat order, removing a
 * player, the invite and the Sandbox's dummy seats. "Ready to start?" follows:
 * one row per setup step, marked while the server reports something left to
 * do there, each opening its step, and the start of the first night, disabled
 * while any row is marked or anyone has no seat.
 */
export function HostLobby({
  game,
  core,
  refresh,
  button,
  flash,
  submit,
  controlPending,
  socket,
  openSetupStep,
}: Pick<
  TableContext,
  | 'game'
  | 'refresh'
  | 'core'
  | 'button'
  | 'flash'
  | 'submit'
  | 'controlPending'
  | 'socket'
  | 'openSetupStep'
>) {
  const titleId = useId();
  const readyId = useId();
  const reasonId = useId();
  const addDummy = core.find((c) => c.action === 'addDummy');
  const start = core.find((c) => c.action === 'start');
  const save = core.find((c) => c.action === 'saveSetup');
  const other = core.filter(
    (c) =>
      !STEP_ACTIONS.includes(c.action) && !DUMMY_ACTIONS.includes(c.action),
  );
  const unseated = unseatedText(game.players);
  const by = checksByStep(game.setupChecks);
  // With the Night Rite off nothing here mentions it; its step turns it on.
  const rite = game.rite?.host && game.rite.enabled ? game.rite : null;
  // The puzzles the game will start with: one that is off is left out then.
  const patterns = offeredPatterns(
    useRemoteSwitches(),
    rite?.config.patterns ?? [],
  );
  // A table with no pick to make (no curses, masks or targets) has no row
  // for them.
  const decisions =
    by.setup.length > 0 ||
    !!save?.fields.some((f) => f.type !== 'hidden' && f.key !== 'override');
  const rows: { step: SetupStep; title: string; left: string[] }[] = [
    { step: 'roles', title: 'Roles and curses chosen', left: by.roles },
    {
      step: 'seats',
      title: 'Roles and curses placed on seats',
      // Players without a seat have their own row below.
      left: by.seats.filter((text) => text !== unseated),
    },
    ...(decisions
      ? [
          {
            step: 'setup' as const,
            title: 'Setup decisions made',
            left: by.setup,
          },
        ]
      : []),
    ...(rite
      ? [{ step: 'rite' as const, title: 'Everyone in a vigil', left: by.rite }]
      : []),
  ];
  const blocked = !!unseated || (game.setupChecks ?? []).length > 0;
  const pending = start ? controlPending(start, START) : 'idle';
  return (
    <div className="host-lobby">
      <section
        className="panel players-panel"
        aria-labelledby={titleId}
        data-tutorial="host-players"
      >
        <div className="players-heading">
          <h2 id={titleId}>Players</h2>
          <span className="players-count">{seatedText(game.players)}</span>
        </div>
        <TablePlayers game={game} refresh={refresh} mode="manage" />
        <StorytellerAppearance game={game} refresh={refresh} />
        <div className="players-invite" data-tutorial="session-code">
          {!game.sandboxHost && (
            <p className="muted">
              Players join on their own phones with the code {game.code}.
            </p>
          )}
          <div className="actions">
            {!game.sandboxHost && <ShareInvite code={game.code} />}
            {addDummy && button(addDummy)}
          </div>
          {!game.sandboxHost && (
            <div data-tutorial="invite-friends">
              <InviteFriends code={game.code} />
            </div>
          )}
        </div>
      </section>
      <section
        className={cn('panel flow-panel lobby-ready', flash && 'rite-flash')}
        aria-labelledby={readyId}
        data-tutorial="flow-panel"
      >
        <h2 id={readyId}>Ready to start?</h2>
        <ul className="ready-rows">
          {rows.map(({ step, title, left }) => (
            <li
              key={step}
              className="ready-row"
              data-marked={left.length > 0 || undefined}
            >
              {left.length ? (
                <TriangleAlert className="ready-mark" aria-hidden="true" />
              ) : (
                <CircleCheck className="ready-mark" aria-hidden="true" />
              )}
              <span className="ready-text">
                <strong>{title}</strong>
                <span className="sr-only">
                  {left.length ? ': something left to do.' : ': done.'}
                </span>
                {left.length > 0 && (
                  <span className="ready-left">
                    <GlossaryText text={summary(left)} />
                  </span>
                )}
              </span>
              <button
                type="button"
                className={left.length ? 'secondary' : 'ready-edit'}
                onClick={() => openSetupStep(step)}
              >
                {left.length ? 'Fix' : 'Edit'}
                <span className="sr-only"> {title.toLowerCase()}</span>
              </button>
            </li>
          ))}
          {unseated && (
            <li className="ready-row" data-marked>
              <TriangleAlert className="ready-mark" aria-hidden="true" />
              <span className="ready-text">
                <strong>Everyone seated</strong>
                <span className="ready-left">{unseated}</span>
              </span>
            </li>
          )}
          {rite && (
            <li className="ready-row">
              <Moon className="ready-mark" aria-hidden="true" />
              <span className="ready-text">
                <strong>Night Rite</strong>
                <span className="ready-left">
                  {patterns.length
                    ? 'On · ' +
                      (rite.plans.length
                        ? vigilNames(movePlans(rite.plans, patterns), true)
                        : patterns.map((p) => PATTERN_SHORT[p])
                      ).join(', ')
                    : 'Every puzzle is turned off right now.'}
                </span>
              </span>
              <button
                type="button"
                className="ready-edit"
                onClick={() => openSetupStep('rite')}
              >
                Edit<span className="sr-only"> the Night Rite</span>
              </button>
            </li>
          )}
        </ul>
        {other.length > 0 && (
          <div className="actions">{other.map((c) => button(c))}</div>
        )}
        {start && (
          <div className="actions" data-tutorial="flow-actions">
            <button
              type="button"
              className={cn(
                'primary',
                pending === 'sending' && 'action-pending',
              )}
              disabled={blocked || !socket.connected || pending !== 'idle'}
              aria-describedby={blocked ? reasonId : undefined}
              aria-busy={pending === 'sending' || undefined}
              onClick={() => void submit(start, START)}
            >
              <ActionLabel state={pending}>{start.title}</ActionLabel>
            </button>
          </div>
        )}
        {start && blocked && (
          <p className="hint" id={reasonId}>
            Fix the marked steps to start.
          </p>
        )}
      </section>
    </div>
  );
}
