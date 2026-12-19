'use client';
// A player's Game tab at night: one Tonight card first (their night choice,
// or a card of the same shape while they wait), then their vigil's card or a
// way into the Puzzle Room, then their own character. The vigil's puzzle
// opens on its own screen. Every player gets this layout whatever their role,
// so a glance at a screen does not show who acts tonight.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { ArrowLeft, Eye, Hourglass, Puzzle } from 'lucide-react';
import AppLink from '@/components/app-link';
import { RoleRevealCard } from '@/components/role-reveal-card';
import { NightRite } from '@/components/rite/night-rite';
import { RoleTipsPanel } from '@/components/role-tips';
import {
  ChoiceHead,
  ReopenNightChoice,
  TableNightChoice,
} from '@/components/table-night-choice';
import { playCue } from '@/components/hub/audio';
import type { GameView } from '@/lib/game/view';
import { choiceClock, tonightState, type Prompt } from './tonight.ts';
import { useDeeperPage } from '@/hooks/use-page-motion';

type PlayerRite = Extract<NonNullable<GameView['rite']>, { host: false }>;

/** The Tonight card's state and the puzzle screen, kept while the player
 * moves between tabs and reset each night. */
export function useTonight(game: GameView, now: number) {
  const night = game.phase === 'night' && !game.host;
  const scope = `${game.code}:${game.me}:${game.gameStartedAt}:${game.night}`;
  const current = night ? game.nightChoice : null;
  const [last, setLast] = useState<{ scope: string; prompt: Prompt } | null>(
    null,
  );
  useEffect(() => {
    // Remember the choice after the view drops it, for the card's end state.
    // oxlint-disable-next-line react/react-compiler
    if (current) setLast({ scope, prompt: current });
  }, [scope, current]);
  const [puzzle, setPuzzle] = useState('');
  // The choice this device sent, by night, round and task.
  const [sent, setSent] = useState('');
  const remembered = last?.scope === scope ? last.prompt : null;
  const prompt = current ?? remembered;
  const sentKey = (p: Prompt) => `${scope}:${p.round}:${p.task}`;
  const state = night
    ? tonightState(
        current,
        remembered,
        now,
        !!prompt && sent === sentKey(prompt),
      )
    : ('quiet' as const);
  return {
    state,
    prompt,
    /** A choice is open and nothing has been sent yet. */
    waiting: state === 'choosing' && !current?.choice,
    /** Record that this device sent `p`. */
    onSent: (p: Prompt) => setSent(sentKey(p)),
    puzzleOpen: night && puzzle === scope && !!playerRite(game),
    setPuzzleOpen: (open: boolean) => setPuzzle(open ? scope : ''),
  };
}
export type Tonight = ReturnType<typeof useTonight>;

const playerRite = (game: GameView): PlayerRite | null =>
  game.rite && !game.rite.host ? game.rite : null;

/** Focus the Tonight card (which scrolls it into view) once it is shown. */
function showTonight(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function PlayerNight({
  game,
  tonight,
  now,
  refresh,
  hints,
  actions,
  revealed,
  setRevealed,
  flash = false,
}: {
  game: GameView;
  tonight: Tonight;
  /** Server time. */
  now: number;
  refresh: () => Promise<void>;
  hints: ReactNode;
  actions: ReactNode;
  revealed: boolean;
  setRevealed: (revealed: boolean) => void;
  /** A refused action: the card falters, as the Night Rite does. */
  flash?: boolean;
}) {
  const cardId = useId();
  const peek = useRef<HTMLButtonElement>(null);
  const rite = playerRite(game);
  // The vigil's puzzle is a deeper page: it slides in, and Back slides the
  // night screen in again with focus on Open puzzle.
  const screen = useRef<HTMLDivElement>(null);
  useDeeperPage(tonight.puzzleOpen && !!rite, () => screen.current, {
    returnTo: () =>
      screen.current?.querySelector<HTMLElement>('.vigil-card .primary'),
  });
  const deadline = tonight.prompt?.deadline ?? null;
  const clock =
    tonight.state === 'choosing' && deadline !== null
      ? choiceClock(deadline, now, game.timerLength)
      : null;
  if (tonight.puzzleOpen && rite)
    return (
      <PuzzleScreen
        screen={screen}
        game={game}
        waiting={tonight.waiting}
        onBack={() => tonight.setPuzzleOpen(false)}
        onTonight={() => {
          tonight.setPuzzleOpen(false);
          showTonight(cardId);
        }}
      />
    );
  return (
    <div className="night-screen" ref={screen}>
      <section
        id={cardId}
        className={'panel tonight-card' + (flash ? ' rite-flash' : '')}
        aria-label="Tonight"
        data-state={game.automatic?.reopen ? 'ended' : tonight.state}
        data-urgent={clock?.urgent || undefined}
        data-tutorial="flow-panel"
        tabIndex={-1}
      >
        {game.automatic?.reopen ? (
          <ReopenNightChoice game={game} refresh={refresh} />
        ) : tonight.state === 'choosing' && tonight.prompt ? (
          <TableNightChoice
            key={tonight.prompt.round + tonight.prompt.task}
            game={game}
            clock={clock}
            prompt={tonight.prompt}
            refresh={refresh}
            onSent={tonight.onSent}
          />
        ) : tonight.state === 'sent' ? (
          <>
            <h2>Your night choice</h2>
            <p className="muted">
              {game.automatic
                ? 'Choice sent.'
                : 'Choice sent. The Storyteller will confirm your action.'}
            </p>
          </>
        ) : tonight.state === 'ended' ? (
          <>
            <ChoiceHead clock={{ seconds: 0, share: 0, urgent: false }} />
            <p className="choice-ended">
              <Hourglass aria-hidden="true" />
              <span>
                {game.automatic
                  ? 'The night choice timer has ended.'
                  : 'The night choice timer has ended. The Storyteller will decide.'}
              </span>
            </p>
          </>
        ) : tonight.state === 'closed' ? (
          <>
            <h2>Your night choice</h2>
            <p className="muted">
              {game.automatic
                ? 'Wait for dawn.'
                : 'The Storyteller will decide.'}
            </p>
          </>
        ) : (
          <>
            <h2>No choice tonight</h2>
            <p className="muted">
              {rite?.puzzle &&
              !['done', 'locked', 'day'].includes(rite.puzzle.phase)
                ? 'Solve the puzzle with your vigil until dawn.'
                : 'Wait for dawn.'}
            </p>
          </>
        )}
        {game.automatic?.waiting &&
          !game.automatic.reopen &&
          tonight.state !== 'choosing' && (
            <output className="muted">
              The night has paused. You do not need to do anything.
            </output>
          )}
        {hints}
        {actions}
      </section>
      <div className="night-side">
        {rite ? (
          <VigilCard
            game={game}
            rite={rite}
            onOpen={() => tonight.setPuzzleOpen(true)}
          />
        ) : (
          <AppLink href="/puzzles" className="panel puzzle-room-row">
            <span className="puzzle-room-icon" aria-hidden="true">
              <Puzzle />
            </span>
            <strong>Puzzle Room</strong>
            <span className="puzzle-room-open">Open</span>
          </AppLink>
        )}
        {game.character && (
          <section className="panel night-character">
            <div className="night-character-row">
              <Eye aria-hidden="true" />
              <strong>Your character</strong>
              <button
                type="button"
                className="secondary"
                data-tutorial="character-reveal"
                ref={peek}
                aria-label="Reveal my character"
                aria-haspopup="dialog"
                aria-expanded={revealed}
                onClick={() => setRevealed(true)}
              >
                Reveal
              </button>
            </div>
            <RoleRevealCard
              character={game.character}
              open={revealed}
              onClose={() => setRevealed(false)}
              trigger={peek}
            />
            <RoleTipsPanel
              tips={game.character.tips}
              script={game.script}
              roleId={game.character.id}
            />
          </section>
        )}
      </div>
    </div>
  );
}

/** What the player's vigil is doing, for its card. */
function vigilStatus(rite: PlayerRite): string {
  const p = rite.puzzle;
  if (rite.status === 'complete') return 'The Rite is complete.';
  if (!p) return rite.redealing ? 'Preparing your puzzle.' : '';
  if (p.vote && !p.vote.answered && p.vote.canVote)
    return 'Your vigil is voting.';
  switch (p.phase) {
    case 'lock':
      return 'Opens after the night choices.';
    case 'wait':
      return 'Waiting for your turn.';
    case 'turn':
      return 'Your turn.';
    case 'locked':
      return 'Sealed until dawn.';
    case 'done':
      return 'Solved tonight.';
    default:
      return '';
  }
}

function VigilCard({
  game,
  rite,
  onOpen,
}: {
  game: GameView;
  rite: PlayerRite;
  onOpen: () => void;
}) {
  const titleId = useId();
  const others = rite.squad.members
    .filter((m) => m.id !== game.me)
    .map((m) => m.name);
  const members = others.length ? `${others.join(', ')} and you` : 'Just you';
  const status = vigilStatus(rite);
  // The turn cue sounds here too, so a player waiting on this screen hears it.
  const phase = rite.puzzle?.phase;
  const previous = useRef(phase);
  useEffect(() => {
    if (phase === 'turn' && previous.current === 'wait') playCue();
    previous.current = phase;
  }, [phase]);
  return (
    <section className="panel vigil-card" aria-labelledby={titleId}>
      <span
        className="vigil-scene"
        data-pattern={rite.squad.kind}
        aria-hidden="true"
      />
      <div className="vigil-text">
        <h2 id={titleId}>{rite.squad.title}</h2>
        <p className="muted vigil-members">{members}</p>
        {status && (
          <p className="vigil-status" data-turn={phase === 'turn' || undefined}>
            {status}
          </p>
        )}
      </div>
      <button type="button" className="primary" onClick={onOpen}>
        Open puzzle
      </button>
    </section>
  );
}

/** The vigil's puzzle on its own screen, with Back to the night screen. */
function PuzzleScreen({
  screen,
  game,
  waiting,
  onBack,
  onTonight,
}: {
  screen: Ref<HTMLDivElement>;
  game: GameView;
  waiting: boolean;
  onBack: () => void;
  onTonight: () => void;
}) {
  return (
    <div className="vigil-screen" ref={screen}>
      <button type="button" className="secondary vigil-back" onClick={onBack}>
        <ArrowLeft aria-hidden="true" />
        Back
      </button>
      {waiting && (
        <output className="night-choice-notice">
          <strong>Your night choice is waiting.</strong>
          <button type="button" className="primary" onClick={onTonight}>
            Go to Tonight
          </button>
        </output>
      )}
      <NightRite key={`${game.code}:${game.me}:play`} game={game} />
    </div>
  );
}
